#!/usr/bin/env node
// 发版回滚：从 release-history.tsv 找到指定版本的 commit 与 tag sha。
// 默认 dry-run 只打印计划；带 --yes 才把本地 tag 恢复到历史 tag sha，并 force push 双远端。
// 成功回滚后追加一条 status=ROLLBACK 的 history 记录并本地提交，便于审计。
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const HISTORY_PATH = resolve(ROOT, "release-history.tsv");
const REMOTES = ["origin", "gitcode"];
const args = process.argv.slice(2);
let to = null;
let yes = false;
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--to") {
    const next = args[index + 1];
    if (!next || next.startsWith("--")) fail("--to <version> required");
    to = next;
    index += 1;
  } else if (arg.startsWith("--to=")) {
    to = arg.slice("--to=".length);
  } else if (arg === "--yes") {
    yes = true;
  } else {
    fail(`args（未知参数：${arg}）`);
  }
}
if (!to) fail("--to <version> required");

const version = to.startsWith("v") ? to.slice(1) : to;
const tag = `v${version}`;

function fail(message) {
  console.error(`ROLLBACK FAIL: ${message}`);
  process.exit(1);
}

function short(sha) {
  return sha.slice(0, 7);
}

function git(gitArgs, options = {}) {
  return spawnSync("git", gitArgs, { cwd: ROOT, encoding: "utf8", ...options });
}

function shanghaiTimestamp(date = new Date()) {
  const local = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return `${local.toISOString().slice(0, 19)}+08:00`;
}

function historyRows() {
  let content = "";
  try {
    content = readFileSync(HISTORY_PATH, "utf8");
  } catch {
    return [];
  }
  return content
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const columns = line.split("\t");
      return {
        time: columns[0],
        version: columns[1],
        commit: columns[2],
        tagSha: columns[3],
        status: columns[4]
      };
    })
    .filter((row) => row.version && row.commit && row.tagSha && row.status === "OK");
}

function appendRollbackHistory(row) {
  const record = `${shanghaiTimestamp()}\t${version}\t${row.commit}\t${row.tagSha}\tROLLBACK`;
  const existing = readFileSync(HISTORY_PATH, "utf8");
  const prefix = existing && !existing.endsWith("\n") ? "\n" : "";
  appendFileSync(HISTORY_PATH, `${prefix}${record}\n`, "utf8");
  const added = git(["add", "release-history.tsv"]);
  if (added.status !== 0) fail("history add");
  const committed = git(["commit", "-m", `chore: 记录回滚 v${version}`], { stdio: "inherit" });
  if (committed.status !== 0) fail("history commit");
  console.log(`[rollback] history: ${record}`);
}

const row = historyRows()
  .filter((item) => item.version === version)
  .at(-1);
if (!row) fail(`${version} not in history`);

const commitCheck = git(["cat-file", "-e", `${row.commit}^{commit}`]);
if (commitCheck.status !== 0) fail(`commit ${short(row.commit)} not found`);
const tagType = git(["cat-file", "-t", row.tagSha]);
if (tagType.status !== 0) fail(`tag ${short(row.tagSha)} not found`);
const tagCommit = git(["rev-parse", `${row.tagSha}^{commit}`]);
if (tagCommit.status !== 0 || tagCommit.stdout.trim() !== row.commit) {
  fail(`tag/commit mismatch（tag ${short(row.tagSha)} / commit ${short(row.commit)}）`);
}

const current = git(["rev-parse", "-q", "--verify", `refs/tags/${tag}`]);
const currentSha = current.status === 0 ? current.stdout.trim() : null;

console.log(`[rollback] history: ${row.time} ${version} commit ${short(row.commit)} tag ${short(row.tagSha)}`);
if (currentSha) {
  console.log(`[rollback] current tag: ${tag} -> ${short(currentSha)}`);
} else {
  console.log(`[rollback] current tag: ${tag} 不存在`);
}
console.log(`[rollback] plan: tag ${tag} -> ${short(row.tagSha)}（tag sha，commit ${short(row.commit)}）`);
console.log(`[rollback] plan: force push ${REMOTES.join(" + ")}`);

if (!yes) {
  console.log("[rollback] dry-run：未修改 tag、未推送（加 --yes 才执行）");
  console.log(`ROLLBACK DRY-RUN | tag ${tag} -> ${short(row.tagSha)} | commit ${short(row.commit)} | force push ${REMOTES.join(" + ")}`);
  process.exit(0);
}

const updated = git(["update-ref", `refs/tags/${tag}`, row.tagSha]);
if (updated.status !== 0) fail("tag");
console.log(`[rollback] tag updated: ${tag} -> ${short(row.tagSha)}`);

for (const remote of REMOTES) {
  const pushed = git(["push", "--force", remote, `refs/tags/${tag}`], { stdio: "inherit" });
  if (pushed.status !== 0) fail(`push ${remote}`);
}
console.log(`[rollback] pushed: ${REMOTES.join(" + ")}`);
appendRollbackHistory(row);
console.log(`ROLLBACK OK | tag ${tag} -> ${short(row.tagSha)} | commit ${short(row.commit)} | history ROLLBACK`);
