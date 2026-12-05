#!/usr/bin/env node
// 发版后独立校验：本地 tag 指向 HEAD、origin/gitcode tag sha 一致、三端不回退。
// 全过追加 release-history.tsv 并打印 SHIP VERIFY OK；--dry-run 只打印 would-verify 清单。
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const VERSION = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")).version;
const TAG = `v${VERSION}`;
const HISTORY_PATH = resolve(ROOT, "release-history.tsv");
const args = process.argv.slice(2);
const unknown = args.filter((arg) => arg !== "--dry-run");
if (unknown.length > 0) {
  console.error(`SHIP VERIFY FAIL: args（未知参数：${unknown.join(" ")}）`);
  process.exit(1);
}
const dryRun = args.includes("--dry-run");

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

function shanghaiTimestamp(date = new Date()) {
  const local = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return `${local.toISOString().slice(0, 19)}+08:00`;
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

function printVerifyPreview() {
  console.log("[release-verify] would verify:");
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

  appendHistory();
  console.log(`SHIP VERIFY OK | tag ${TAG} -> ${short(tagCommitSha)} | origin OK | gitcode OK | three-end OK`);
}

if (dryRun) {
  printVerifyPreview();
  console.log("SHIP VERIFY PREVIEW OK");
} else {
  verifyShip();
}
