#!/usr/bin/env node
// 一键发版：bump → build → preflight → commit → ship（tag push）→ verify → history → push（源分支）→ mirror。
// push：把 history 后的 HEAD 推到 GitCode main，部署机才能按 commit 对齐；mirror 只负责 GitHub 只读镜像。
// mirror：用当前 HEAD 的树生成无父 orphan 提交，剔除 .github/workflows，强推 GitHub main。
// 断点续跑：每步成功后写 release/.all-state.json；--resume 跳过已完成步骤；全部成功后删除。
// --dry-run 只预览：不写版本、不写 state、不打 tag、不推送。
// --stop-after <step> 在指定步骤成功后停下，便于测试续跑。
// 任一步失败立即停止，打印 ALL ABORTED at <step>，exit 1；每步打印耗时。
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const VERSION_PATH = resolve(ROOT, "VERSION");
const STATE_DIR = resolve(ROOT, "release");
const STATE_PATH = resolve(STATE_DIR, ".all-state.json");
const STATE_REL = "release/.all-state.json";
const HISTORY_PATH = resolve(ROOT, "release-history.tsv");
const ROLLBACK_DIR = resolve(ROOT, "release", "rollback");
// bump 会改这 7 个文件；回滚点必须记录它们在 bump 前的 SHA-256。
const ROLLBACK_FILES = [
  "VERSION",
  "package.json",
  "package-lock.json",
  "game/src/main.js",
  "game/sw.js",
  "game/asset-packs.json",
  "CHANGELOG.md"
];
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
// commit 把 bump/build 产物固化成可打 tag 的提交；history 把 verify 追加的记录落盘。
// push 必须放在 history 之后：history 也是发版 HEAD 的一部分，部署机要对齐完整提交。
const STEPS = ["bump", "build", "preflight", "commit", "ship", "verify", "history", "push", "mirror"];
const SOURCE_REMOTE = process.env.RELEASE_SOURCE_REMOTE || "gitcode";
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
} else if (dryRun) {
  if (positional.length > 1) failArgs("--dry-run 最多接受一个目标版本");
} else if (positional.length !== 1 || positional[0].startsWith("--")) {
  failArgs(
    "usage: release:all <version> [--dry-run] [--skip-ui] [--strict-three-end] [--stop-after <step>] | --dry-run [version] | --resume | --abort"
  );
}
if (stopAfter && !STEPS.includes(stopAfter)) failArgs(`--stop-after 只能是 ${STEPS.join(" / ")}`);

let version = resume ? null : (positional[0] ?? null);
let fromVersion = resume ? null : readFileSync(VERSION_PATH, "utf8").trim();
let rollbackPoint = null;

// 全链路 dry-run：五步只做计划与只读校验，不写文件、不打 tag、不推送。
// 放在 state / assertClean 之前，避免 dry-run 被历史 state 或工作区状态阻断。
if (dryRun && !resume) {
  const target = positional[0] ?? nextPatch(fromVersion);
  process.exit(runDryRunPlan(fromVersion, target));
}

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
if (!resume && !dryRun) {
  assertClean();
  rollbackPoint = createRollbackPoint(version);
} else if (resume && !dryRun) {
  rollbackPoint = loadRollbackPoint(version);
}

function failArgs(message) {
  console.error(`ALL ABORTED at args（${message}）`);
  process.exit(1);
}

function failState(message) {
  console.error(`ALL ABORTED at state（${message}）`);
  printRollbackHint();
  process.exit(1);
}

function failStep(name, message, elapsed = null) {
  if (elapsed !== null) console.error(`[release-all] ${name} FAIL ${(elapsed / 1000).toFixed(1)}s`);
  else console.error(`[release-all] ${name} FAIL`);
  if (message) console.error(`[release-all] ${message}`);
  // 失败时把原因写进回滚清单，release:rollback 可直接打印；只写本地忽略文件。
  markRollbackFailure(name);
  console.error(`ALL ABORTED at ${name}`);
  printRollbackHint();
  process.exit(1);
}

function printRollbackHint() {
  if (!rollbackPoint) return;
  console.error(`[release-all] 回滚点：${rollbackPoint.tag} -> ${short(rollbackPoint.head)}（仅本地，7 files）`);
  console.error(`[release-all] 回滚指令（不自动执行）：`);
  console.error(`  npm run release:rollback -- --to ${rollbackPoint.tag}`);
  console.error(`[release-all] 动作：删 ${rollbackPoint.tag}、checkout 恢复 7 文件、删 v${rollbackPoint.target}`);
}

function now() {
  return new Date().toISOString();
}

function gitText(gitArgs) {
  return spawnSync("git", gitArgs, { cwd: ROOT, encoding: "utf8" });
}

function gitHead() {
  const result = gitText(["rev-parse", "HEAD"]);
  return result.status === 0 ? result.stdout.trim() : null;
}

function short(sha) {
  return sha ? sha.slice(0, 7) : "?";
}

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

// 记录远端基线：GitHub main 和双远端目标 tag。失败注入/晚回滚时据此恢复。
function remoteRef(remote, ref) {
  const result = gitText(["ls-remote", remote, ref]);
  if (result.status !== 0) {
    console.warn(`[release-all] 远端基线读取失败：${remote} ${ref}（${(result.stderr || "").trim()}）`);
    return { ok: false, sha: null };
  }
  const line = result.stdout
    .split(/\r?\n/)
    .map((item) => item.trim().split(/\s+/))
    .find((parts) => parts[1] === ref);
  return { ok: true, sha: line ? line[0] : null };
}

// 在 bump 前固定一份可回滚现场：本地 tag + 7 个文件的 SHA-256 清单。
// 不推远端；清单放在 release/rollback/（已 gitignore），不污染工作区。
function createRollbackPoint(target) {
  const tag = `backup/pre-${target}`;
  const head = gitHead();
  if (!head) failState("无法解析 HEAD，不能创建回滚点");

  const existing = gitText(["rev-parse", "-q", "--verify", `refs/tags/${tag}^{commit}`]);
  if (existing.status === 0) {
    if (existing.stdout.trim() !== head) {
      failState(`回滚点 ${tag} 已存在且不指向 HEAD（${short(existing.stdout.trim())} != ${short(head)}），请先执行 release:rollback`);
    }
    console.log(`[release-all] 回滚点复用：${tag} -> ${short(head)}（仅本地）`);
  } else {
    const tagged = gitText(["tag", "-a", tag, "-m", `release:all 回滚点 pre-${target}`, "HEAD"]);
    if (tagged.status !== 0) failState(`创建回滚点 tag ${tag} 失败：${(tagged.stderr || "").trim()}`);
    console.log(`[release-all] 回滚点：${tag} -> ${short(head)}（仅本地）`);
  }

  mkdirSync(ROLLBACK_DIR, { recursive: true });
  const remoteTagRef = `refs/tags/v${target}`;
  const remotes = {
    originMain: remoteRef("origin", "refs/heads/main"),
    tags: {
      origin: remoteRef("origin", remoteTagRef),
      gitcode: remoteRef("gitcode", remoteTagRef)
    }
  };
  const manifest = {
    point: tag,
    target,
    fromVersion: readFileSync(VERSION_PATH, "utf8").trim(),
    head,
    createdAt: now(),
    failure: null,
    remotes,
    files: ROLLBACK_FILES.map((file) => {
      const full = resolve(ROOT, file);
      if (!existsSync(full)) failState(`回滚清单缺文件 ${file}`);
      return { path: file, sha256: sha256File(full) };
    })
  };
  const manifestPath = resolve(ROLLBACK_DIR, `pre-${target}.json`);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`[release-all] 回滚清单：release/rollback/pre-${target}.json（${manifest.files.length} files）`);
  console.log(
    `[release-all] 远端基线：GitHub main ${short(remotes.originMain.sha)} | v${target} origin ${short(remotes.tags.origin.sha)} / gitcode ${short(remotes.tags.gitcode.sha)}`
  );
  return { tag, target, head, manifestPath, files: manifest.files, remotes, failure: null };
}

function loadRollbackPoint(target) {
  const tag = `backup/pre-${target}`;
  const manifestPath = resolve(ROLLBACK_DIR, `pre-${target}.json`);
  if (!existsSync(manifestPath)) failState(`缺少回滚清单 release/rollback/pre-${target}.json，不能 resume`);
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    failState(`回滚清单解析失败：${error.message}`);
  }
  if (manifest.point !== tag || !Array.isArray(manifest.files) || manifest.files.length === 0) {
    failState(`回滚清单不完整：${manifestPath}`);
  }
  const head = gitText(["rev-parse", "-q", "--verify", `refs/tags/${tag}^{commit}`]);
  if (head.status !== 0) failState(`回滚点 tag ${tag} 不存在，不能 resume`);
  return {
    tag,
    target,
    head: head.stdout.trim(),
    manifestPath,
    files: manifest.files,
    remotes: manifest.remotes || null,
    failure: manifest.failure || null
  };
}

function markRollbackFailure(step) {
  if (!rollbackPoint) return;
  const injected = process.env.RELEASE_INJECT_FAIL;
  const failure = injected ? `injected ${injected}` : `${step}-fail`;
  try {
    const manifest = JSON.parse(readFileSync(rollbackPoint.manifestPath, "utf8"));
    manifest.failure = failure;
    manifest.failedAt = now();
    writeFileSync(rollbackPoint.manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    rollbackPoint.failure = failure;
  } catch (error) {
    console.error(`[release-all] 回滚清单失败原因写入失败：${error.message}`);
  }
}

function nextPatch(current) {
  const match = current.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) failState(`无法从 VERSION=${current} 推导下一个补丁版本`);
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}

function runDryRunPlan(fromVersion, target) {
  let blocked = 0;
  if (!/^\d+\.\d+\.\d+$/.test(target)) {
    console.error(`[dry-run] blocker：目标版本 ${target} 不是 x.y.z`);
    blocked += 1;
  }

  // 只调用 bump 的 dry-run：会读取并校验所有版本文件，但不写入。
  const bump = spawnSync(process.execPath, ["tools/release-bump.mjs", target, "--dry-run"], {
    cwd: ROOT,
    encoding: "utf8"
  });
  if (bump.status !== 0) {
    blocked += 1;
    console.error(`[dry-run] blocker：release-bump 预检失败（${(bump.stderr || bump.stdout || "").trim()}）`);
  }

  const status = gitText(["status", "--porcelain"]);
  if (status.status !== 0 || status.stdout.trim()) {
    blocked += 1;
    console.error("[dry-run] blocker：工作区不干净，真实发版会被拒绝");
  }

  const head = gitHead();
  if (!head) {
    blocked += 1;
    console.error("[dry-run] blocker：无法解析 HEAD");
  }

  const tagName = `v${target}`;
  const localTag = gitText(["tag", "-l", tagName]);
  if (localTag.status !== 0 || localTag.stdout.trim()) {
    blocked += 1;
    console.error(`[dry-run] blocker：本地已存在 tag ${tagName}`);
  }

  const preflightFlags = [skipUi ? "--skip-ui" : "", strictThreeEnd ? "--strict-three-end" : ""].filter(Boolean).join(" ");
  const preflightArgs = `npm run release:preflight${preflightFlags ? ` -- ${preflightFlags}` : ""}`;
  const actions = [1, 7, 1, 3, 1, 1];
  const totalActions = actions.reduce((sum, value) => sum + value, 0);

  console.log("[release-all] DRY-RUN 全链路：preflight → bump → tag → ship → push → mirror");
  console.log(
    `[dry-run] 1/6 preflight | would run ${preflightArgs} | artifacts RELEASE PREFLIGHT OK（syntax/lint、deploy-version、budget） | eta 12s | actions ${actions[0]}`
  );
  console.log(
    `[dry-run] 2/6 bump | would run node tools/release-bump.mjs ${target} --dry-run | artifacts VERSION、package.json、package-lock.json、game/src/main.js、game/sw.js、game/asset-packs.json、CHANGELOG.md | eta 0.2s | actions ${actions[1]}`
  );
  console.log(
    `[dry-run] 3/6 tag | would create annotated tag ${tagName} -> ${short(head)} | artifacts refs/tags/${tagName} | eta 0.1s | actions ${actions[2]}`
  );
  console.log(
    `[dry-run] 4/6 ship | would run node tools/release-ship.mjs --skip-preflight --no-history --dry-run | artifacts origin refs/tags/${tagName}、gitcode refs/tags/${tagName}、SHIP DRY-RUN OK | eta 0.8s | actions ${actions[3]}`
  );
  console.log(
    `[dry-run] 5/6 push | would run git push ${SOURCE_REMOTE} HEAD:refs/heads/main | artifacts ${SOURCE_REMOTE} main = HEAD、预推送 release:e2e | eta 45s | actions ${actions[4]}`
  );
  console.log(
    `[dry-run] 6/6 mirror | would run node tools/release-mirror.mjs --dry-run | artifacts GitHub main orphan commit（workflow files 0） | eta 0.3s | actions ${actions[5]}`
  );
  console.log(`RELEASE DRYRUN | steps 6/6 | next ${target} | tag ${tagName} | actions ${totalActions} | blocked ${blocked}`);
  return blocked > 0 ? 1 : 0;
}

function assertClean() {
  const result = gitText(["status", "--porcelain"]);
  if (result.status !== 0) failState(`无法读取 git status：${result.stderr?.trim() || "unknown"}`);
  if (result.stdout.trim()) {
    console.error("[release-all] 工作区不干净，拒绝发版：");
    console.error(result.stdout.trimEnd());
    console.error("ALL ABORTED at clean（先提交或 stash，再发版）");
    process.exit(1);
  }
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
    failStep(name, result.error?.message || null, elapsed);
  }
  console.log(`[release-all] ${name} OK ${(elapsed / 1000).toFixed(1)}s`);
}

function runCommitStep() {
  console.log("[release-all] step: commit");
  const started = performance.now();
  const status = gitText(["status", "--porcelain"]);
  if (status.status !== 0) failStep("commit", "无法读取工作区状态", performance.now() - started);
  if (!status.stdout.trim()) {
    const headVersion = gitText(["show", "HEAD:VERSION"]);
    if (headVersion.status !== 0 || headVersion.stdout.trim() !== version) {
      failStep("commit", `工作区干净但 HEAD VERSION 不是 ${version}`, performance.now() - started);
    }
    console.log("[release-all] COMMIT OK | 已是干净提交，跳过");
    return;
  }

  const added = spawnSync("git", ["add", "-A"], { cwd: ROOT, stdio: "inherit" });
  if (added.status !== 0) failStep("commit", "git add -A 失败", performance.now() - started);
  const staged = gitText(["diff", "--cached", "--quiet"]);
  if (staged.status === 0) failStep("commit", "没有可提交的变更", performance.now() - started);
  if (staged.status !== 1) failStep("commit", "无法检查暂存区", performance.now() - started);

  const committed = spawnSync("git", ["commit", "-m", `chore: 发布 v${version}`], {
    cwd: ROOT,
    stdio: "inherit"
  });
  if (committed.status !== 0) failStep("commit", "git commit 失败", performance.now() - started);

  const headVersion = gitText(["show", "HEAD:VERSION"]);
  if (headVersion.status !== 0 || headVersion.stdout.trim() !== version) {
    failStep("commit", `提交后 HEAD VERSION 不是 ${version}`, performance.now() - started);
  }
  const remaining = gitText(["status", "--porcelain"]);
  if (remaining.status !== 0 || remaining.stdout.trim()) {
    failStep("commit", "提交后仍有未提交改动", performance.now() - started);
  }
  console.log(`[release-all] COMMIT OK | ${short(gitHead())} ${(performance.now() - started) / 1000}s`);
}

function runHistoryStep() {
  console.log("[release-all] step: history");
  const started = performance.now();
  const status = gitText(["status", "--porcelain"]);
  if (status.status !== 0) failStep("history", "无法读取工作区状态", performance.now() - started);
  const lines = status.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    if (!existsSync(HISTORY_PATH)) failStep("history", "release-history.tsv 不存在", performance.now() - started);
    console.log("[release-all] HISTORY OK | 记录已提交，跳过");
    return;
  }
  const unexpected = lines.filter((line) => !line.endsWith("release-history.tsv"));
  if (unexpected.length > 0) {
    failStep("history", `存在非 history 改动：${unexpected.join("；")}`, performance.now() - started);
  }

  const added = spawnSync("git", ["add", "release-history.tsv"], { cwd: ROOT, stdio: "inherit" });
  if (added.status !== 0) failStep("history", "git add release-history.tsv 失败", performance.now() - started);
  const committed = spawnSync("git", ["commit", "-m", `chore: 记录发版 v${version}`], {
    cwd: ROOT,
    stdio: "inherit"
  });
  if (committed.status !== 0) failStep("history", "git commit 失败", performance.now() - started);
  const remaining = gitText(["status", "--porcelain"]);
  if (remaining.status !== 0 || remaining.stdout.trim()) {
    failStep("history", "记录提交后仍有未提交改动", performance.now() - started);
  }
  console.log(`[release-all] HISTORY OK | ${short(gitHead())} ${(performance.now() - started) / 1000}s`);
}

// 把发版 HEAD 推到源仓库 main。部署机按 commit 对齐，只有 tag 不够：
// tag 可能已经推上去，但 main 仍停在旧提交，deploy-instabox.sh 会报 Could not parse object。
function runPushStep() {
  console.log("[release-all] step: push");
  const started = performance.now();
  const head = gitHead();
  if (!head) failStep("push", "无法解析 HEAD", performance.now() - started);
  const branch = gitText(["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch.status !== 0 || branch.stdout.trim() !== "main") {
    failStep("push", `当前分支不是 main（${(branch.stdout || "").trim() || "unknown"}），拒绝推源分支`, performance.now() - started);
  }

  // 走正常 pre-push：main 推送会先跑 release:e2e；不用 --no-verify 绕过门禁。
  const pushed = spawnSync("git", ["push", SOURCE_REMOTE, "HEAD:refs/heads/main"], {
    cwd: ROOT,
    stdio: "inherit",
    // 显式标记 release:all 发起的 push；pre-push 只在这种情况下复用工具链 E2E 缓存。
    env: { ...process.env, ONEKNIFE_RELEASE_ALL: "1" }
  });
  if (pushed.error || pushed.status !== 0) {
    failStep("push", `推 ${SOURCE_REMOTE} main 失败（exit ${pushed.status ?? "error"}）`, performance.now() - started);
  }

  const remote = gitText(["ls-remote", SOURCE_REMOTE, "refs/heads/main"]);
  if (remote.status !== 0) {
    failStep("push", `回读 ${SOURCE_REMOTE} main 失败`, performance.now() - started);
  }
  const line = remote.stdout
    .split(/\r?\n/)
    .map((item) => item.trim().split(/\s+/))
    .find((parts) => parts[1] === "refs/heads/main");
  if (!line || line[0] !== head) {
    failStep("push", `${SOURCE_REMOTE} main ${short(line?.[0])} != HEAD ${short(head)}`, performance.now() - started);
  }
  console.log(`[release-all] PUSH OK | ${SOURCE_REMOTE} main ${short(head)} | ${(performance.now() - started) / 1000}s`);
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

  if (dryRun && (name === "build" || name === "commit" || name === "history" || name === "push" || name === "mirror")) {
    console.log(`[release-all] SKIP (dry-run): ${name}`);
  } else if (name === "commit") {
    runCommitStep();
  } else if (name === "history") {
    runHistoryStep();
  } else if (name === "push") {
    runPushStep();
  } else if (name === "mirror") {
    runStep(name, process.execPath, ["tools/release-mirror.mjs"]);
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
