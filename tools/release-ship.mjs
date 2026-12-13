#!/usr/bin/env node
// 发版串行入口：release:preflight 全绿后，才执行 release:tag --push。
//   --dry-run  只让 tag 步骤走 dry-run；preflight 默认仍完整执行（--skip-preflight 时跳过）。
//   --skip-ui  透传给 preflight，跳过 UI smoke。
//   --allow-existing-tag  允许复用已指向 HEAD 的 tag；指向别处仍拒绝。
//   --skip-preflight  跳过 preflight；仅供 release:all 复用。
//   --no-history  不追加 release-history.tsv；仅供 release:all 在 verify 步骤统一追加。
//   --verify  发版后核对本地 tag、双远端 tag sha 与三端不回退；dry-run 只打印清单。
//   --history [N]  只打印最近 N 条发版记录（默认 10），不跑发版流程。
// 任一步失败立即停止，打印 SHIP ABORTED at <步骤>，exit 1；preflight 失败时不会触碰 tag。
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const rawArgs = process.argv.slice(2);
let historyCount = null;
const args = [];
for (let index = 0; index < rawArgs.length; index += 1) {
  const arg = rawArgs[index];
  if (arg === "--history") {
    const next = rawArgs[index + 1];
    if (next && /^-?\d+$/.test(next)) {
      historyCount = Number(next);
      index += 1;
    } else {
      historyCount = 10;
    }
    continue;
  }
  if (arg.startsWith("--history=")) {
    historyCount = Number(arg.slice("--history=".length));
    continue;
  }
  args.push(arg);
}
const unknown = args.filter(
  (arg) => !["--dry-run", "--skip-ui", "--allow-existing-tag", "--verify", "--skip-preflight", "--no-history"].includes(arg)
);
if (unknown.length > 0) {
  console.error(`SHIP ABORTED at args（未知参数：${unknown.join(" ")}）`);
  process.exit(1);
}
const dryRun = args.includes("--dry-run");
const skipUi = args.includes("--skip-ui");
const allowExistingTag = args.includes("--allow-existing-tag");
const verify = args.includes("--verify");
const skipPreflight = args.includes("--skip-preflight");
const noHistory = args.includes("--no-history");
const VERSION = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")).version;
const TAG = `v${VERSION}`;
const HISTORY_PATH = resolve(ROOT, "release-history.tsv");

function shanghaiTimestamp(date = new Date()) {
  const local = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return `${local.toISOString().slice(0, 19)}+08:00`;
}

function printHistory(limit) {
  let content = "";
  try {
    content = readFileSync(HISTORY_PATH, "utf8");
  } catch {
    console.log("[release-history] empty");
    return;
  }
  const lines = content.split(/\r?\n/).filter(Boolean);
  const recent = lines.slice(-limit);
  if (recent.length === 0) {
    console.log("[release-history] empty");
    return;
  }
  for (const line of recent) console.log(line);
}

function appendHistory() {
  const head = gitText(["rev-parse", "HEAD"]);
  const tagObject = gitText(["rev-parse", `refs/tags/${TAG}`]);
  if (head.status !== 0 || tagObject.status !== 0) {
    console.error("SHIP HISTORY FAIL: 无法解析 commit/tag sha");
    process.exit(1);
  }
  const commit = head.stdout.trim();
  const tagSha = tagObject.stdout.trim();
  let existing = "";
  try {
    existing = readFileSync(HISTORY_PATH, "utf8");
  } catch {
    // 首次发版，文件尚不存在。
  }
  const duplicated = existing.split(/\r?\n/).some((line) => {
    const columns = line.split("\t");
    return columns[1] === VERSION && columns[2] === commit;
  });
  if (duplicated) {
    console.log(`[release-history] 已存在 ${VERSION} @ ${short(commit)}，跳过追加`);
    return;
  }
  const row = `${shanghaiTimestamp()}\t${VERSION}\t${commit}\t${tagSha}\tOK`;
  const prefix = existing && !existing.endsWith("\n") ? "\n" : "";
  try {
    appendFileSync(HISTORY_PATH, `${prefix}${row}\n`, "utf8");
  } catch (error) {
    console.error(`SHIP HISTORY FAIL: ${error.message}`);
    process.exit(1);
  }
  console.log(`[release-history] appended: ${row}`);
}

if (historyCount !== null) {
  if (!Number.isInteger(historyCount) || historyCount < 1) {
    console.error("SHIP ABORTED at args（--history 需要正整数）");
    process.exit(1);
  }
  printHistory(historyCount);
  process.exit(0);
}

function short(sha) {
  return sha.slice(0, 7);
}

function gitText(gitArgs) {
  return spawnSync("git", gitArgs, { cwd: ROOT, encoding: "utf8" });
}

function failVerify(item) {
  console.error(`SHIP VERIFY FAIL: ${item}`);
  process.exit(1);
}

function printVerifyPreview() {
  console.log("[release-ship] would verify:");
  console.log(`  - 本地 tag ${TAG} -> HEAD`);
  console.log(`  - origin refs/tags/${TAG} == 本地 tag sha`);
  console.log(`  - gitcode refs/tags/${TAG} == 本地 tag sha`);
  console.log("  - three-end 三端版本不回退");
}

function verifyShip() {
  const head = gitText(["rev-parse", "HEAD"]);
  if (head.status !== 0) failVerify("local");
  const tagObject = gitText(["rev-parse", `refs/tags/${TAG}`]);
  if (tagObject.status !== 0) failVerify("local");
  const tagCommit = gitText(["rev-parse", `${TAG}^{commit}`]);
  if (tagCommit.status !== 0) failVerify("local");
  const headSha = head.stdout.trim();
  const tagCommitSha = tagCommit.stdout.trim();
  const localTagSha = tagObject.stdout.trim();
  if (tagCommitSha !== headSha) failVerify("local");

  for (const remote of ["origin", "gitcode"]) {
    const result = gitText(["ls-remote", "--tags", remote, `refs/tags/${TAG}`]);
    if (result.status !== 0) failVerify(remote);
    const line = result.stdout
      .split(/\r?\n/)
      .map((item) => item.trim().split(/\s+/))
      .find((parts) => parts[1] === `refs/tags/${TAG}`);
    if (!line || line[0] !== localTagSha) failVerify(remote);
  }

  const threeEnd = spawnSync(NPM, ["run", "check:deploy-version"], {
    cwd: ROOT,
    env: process.env,
    stdio: "inherit"
  });
  if (threeEnd.status !== 0) failVerify("three-end");

  if (!noHistory) appendHistory();
  console.log(`SHIP VERIFY OK | tag ${TAG} -> ${short(tagCommitSha)} | origin OK | gitcode OK | three-end OK`);
}

function runStep(name, npmArgs) {
  console.log(`[release-ship] step: ${name}`);
  const result = spawnSync(NPM, npmArgs, {
    cwd: ROOT,
    env: process.env,
    stdio: "inherit"
  });
  if (result.error) {
    console.error(`[release-ship] 启动失败：${result.error.message}`);
    return false;
  }
  return result.status === 0;
}

if (dryRun) {
  console.log(skipPreflight ? "[release-ship] DRY-RUN：tag 仅预览" : "[release-ship] DRY-RUN：preflight 全跑，tag 仅预览");
}

if (!skipPreflight) {
  const preflightArgs = ["run", "release:preflight"];
  if (skipUi) preflightArgs.push("--", "--skip-ui");
  if (!runStep(`preflight${skipUi ? "（--skip-ui）" : ""}`, preflightArgs)) {
    console.error("SHIP ABORTED at preflight");
    process.exit(1);
  }
  console.log("[release-ship] preflight OK");
}

const tagArgs = ["run", "release:tag", "--"];
if (dryRun) tagArgs.push("--dry-run");
if (allowExistingTag) tagArgs.push("--allow-existing-tag");
tagArgs.push("--push");
if (!runStep(`tag${dryRun ? "（--dry-run --push）" : "（--push）"}`, tagArgs)) {
  console.error("SHIP ABORTED at tag");
  process.exit(1);
}

if (verify) {
  if (dryRun) {
    printVerifyPreview();
    console.log(`SHIP DRY-RUN OK | ${skipPreflight ? "tag" : "preflight + tag"} preview + verify preview`);
  } else {
    verifyShip();
  }
} else {
  if (!dryRun && !noHistory) appendHistory();
  const scope = skipPreflight ? "tag" : "preflight + tag";
  console.log(dryRun ? `SHIP DRY-RUN OK | ${scope} preview` : `SHIP OK | ${scope} pushed`);
}
