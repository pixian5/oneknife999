#!/usr/bin/env node
// 一键发版：bump → build → preflight → ship（tag push）→ verify。
// 断点续跑：每步成功后写 release/.all-state.json；--resume 跳过已完成步骤；全部成功后删除。
// --dry-run 只预览：不写版本、不写 state、不打 tag、不推送。
// --stop-after <step> 在指定步骤成功后停下，便于测试续跑。
// 任一步失败立即停止，打印 ALL ABORTED at <step>，exit 1；每步打印耗时。
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const VERSION_PATH = resolve(ROOT, "VERSION");
const STATE_DIR = resolve(ROOT, "release");
const STATE_PATH = resolve(STATE_DIR, ".all-state.json");
const STATE_REL = "release/.all-state.json";
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const STEPS = ["bump", "build", "preflight", "ship", "verify"];
const argv = process.argv.slice(2);
const dryRun = argv.includes("--dry-run");
const skipUi = argv.includes("--skip-ui");
const strictThreeEnd = argv.includes("--strict-three-end");
const resume = argv.includes("--resume");
const abort = argv.includes("--abort");
let stopAfter = null;
const positional = [];
const knownFlags = new Set(["--dry-run", "--skip-ui", "--strict-three-end", "--resume", "--abort", "--stop-after"]);

for (let index = 0; index < argv.length; index += 1) {
  const arg = argv[index];
  if (arg === "--stop-after") {
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) failArgs("--stop-after 需要步骤名");
    stopAfter = next;
    index += 1;
    continue;
  }
  if (arg.startsWith("--stop-after=")) {
    stopAfter = arg.slice("--stop-after=".length);
    continue;
  }
  if (arg.startsWith("--")) {
    if (!knownFlags.has(arg)) failArgs(`未知参数 ${arg}`);
    continue;
  }
  positional.push(arg);
}

if (abort && resume) failArgs("--abort 与 --resume 不能同时使用");
if (abort) {
  if (positional.length > 0) failArgs("--abort 不接受版本参数");
  const cleared = clearState();
  console.log(cleared ? `ALL ABORT OK: state cleared（${STATE_REL}）` : `ALL ABORT OK: no state（${STATE_REL}）`);
  process.exit(0);
}
if (resume) {
  if (positional.length > 0) failArgs("--resume 不接受版本参数");
} else if (positional.length !== 1 || positional[0].startsWith("--")) {
  failArgs("usage: release:all <version> [--dry-run] [--skip-ui] [--strict-three-end] [--stop-after <step>] | --resume | --abort");
}
if (stopAfter && !STEPS.includes(stopAfter)) failArgs(`--stop-after 只能是 ${STEPS.join(" / ")}`);

let version = resume ? null : positional[0];
let fromVersion = resume ? null : readFileSync(VERSION_PATH, "utf8").trim();
const totalStart = performance.now();
let state = resume ? loadState() : null;

if (resume) {
  const currentVersion = readFileSync(VERSION_PATH, "utf8").trim();
  if (state.completed.bump && currentVersion !== state.version) {
    failState(`VERSION ${currentVersion} != state.version ${state.version}`);
  }
  fromVersion = state.fromVersion;
  version = state.version;
  console.log(`[release-all] RESUME：${fromVersion} -> ${version}（${STATE_REL}）`);
} else if (existsSync(STATE_PATH)) {
  failState("存在未完成的 state，请使用 --resume 继续或 --abort 清除");
}

if (dryRun) console.log("[release-all] DRY-RUN：不写版本、不写 state、不打 tag、不推送");

function failArgs(message) {
  console.error(`ALL ABORTED at args（${message}）`);
  process.exit(1);
}

function failState(message) {
  console.error(`ALL ABORTED at state（${message}）`);
  process.exit(1);
}

function now() {
  return new Date().toISOString();
}

function gitHead() {
  const result = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : null;
}

function clearState() {
  if (!existsSync(STATE_PATH)) return false;
  unlinkSync(STATE_PATH);
  return true;
}

function writeState(nextState) {
  if (dryRun) return;
  nextState.updatedAt = now();
  mkdirSync(STATE_DIR, { recursive: true });
  const tempPath = `${STATE_PATH}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(nextState, null, 2)}\n`, "utf8");
  renameSync(tempPath, STATE_PATH);
}

function loadState() {
  if (!existsSync(STATE_PATH)) failState(`未找到 ${STATE_REL}`);
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(STATE_PATH, "utf8"));
  } catch (error) {
    failState(`state 解析失败：${error.message}`);
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    typeof parsed.version !== "string" ||
    typeof parsed.fromVersion !== "string" ||
    !parsed.completed ||
    typeof parsed.completed !== "object"
  ) {
    failState("state 字段不完整");
  }
  for (const name of Object.keys(parsed.completed)) {
    if (!STEPS.includes(name)) failState(`state 含未知步骤 ${name}`);
  }
  return parsed;
}

function makeRecord(name, stepVersion) {
  return {
    at: now(),
    commit: gitHead(),
    tag: name === "ship" || name === "verify" ? `v${stepVersion}` : null
  };
}

function runStep(name, command, scriptArgs) {
  console.log(`[release-all] step: ${name}`);
  const started = performance.now();
  const result = spawnSync(command, scriptArgs, {
    cwd: ROOT,
    env: process.env,
    stdio: "inherit"
  });
  const elapsed = performance.now() - started;
  if (result.error || result.status !== 0) {
    console.error(`[release-all] ${name} FAIL ${(elapsed / 1000).toFixed(1)}s`);
    console.error(`ALL ABORTED at ${name}`);
    process.exit(1);
  }
  console.log(`[release-all] ${name} OK ${(elapsed / 1000).toFixed(1)}s`);
}

function stepArgs(name) {
  switch (name) {
    case "bump":
      return ["tools/release-bump.mjs", version, ...(dryRun ? ["--dry-run"] : [])];
    case "build":
      return ["run", "build"];
    case "preflight":
      return ["tools/release-preflight.mjs", ...(skipUi ? ["--skip-ui"] : []), ...(strictThreeEnd ? ["--strict-three-end"] : [])];
    case "ship":
      return [
        "tools/release-ship.mjs",
        "--skip-preflight",
        "--no-history",
        ...(resume ? ["--allow-existing-tag"] : []),
        ...(dryRun ? ["--dry-run"] : [])
      ];
    case "verify":
      return ["tools/release-verify.mjs", ...(dryRun ? ["--dry-run"] : [])];
    default:
      failState(`未知步骤 ${name}`);
  }
}

function stopHere(name) {
  if (!dryRun) console.log(`[release-all] state: ${STATE_REL}`);
  console.log(`ALL ${dryRun ? "DRY-RUN " : ""}STOPPED after ${name} | ${fromVersion} -> ${version}`);
  process.exit(0);
}

if (!state) {
  state = {
    version,
    fromVersion,
    startedAt: now(),
    updatedAt: now(),
    completed: {}
  };
}

for (const name of STEPS) {
  if (state.completed[name]) {
    console.log(`[release-all] SKIP (done): ${name}`);
    if (name === stopAfter) stopHere(name);
    continue;
  }

  if (name === "build" && dryRun) {
    console.log("[release-all] SKIP (dry-run): build");
  } else {
    runStep(name, name === "build" ? NPM : process.execPath, stepArgs(name));
  }
  if (!dryRun) {
    state.completed[name] = makeRecord(name, version);
    writeState(state);
    console.log(`[release-all] state updated: ${name}`);
  }
  if (name === stopAfter) stopHere(name);
}

if (!dryRun) {
  clearState();
  console.log("[release-all] state cleared");
}

const totalSeconds = ((performance.now() - totalStart) / 1000).toFixed(1);
console.log(`ALL ${dryRun ? "DRY-RUN " : ""}OK | ${fromVersion} -> ${version} | total ${totalSeconds}s`);
