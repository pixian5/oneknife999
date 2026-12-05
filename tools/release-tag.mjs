#!/usr/bin/env node
// 发版 tag 闭环：
//   1) 先跑三端版本一致性检查，失败不打 tag。
//   2) 生成 v<VERSION> annotated tag，打印三端 ref 与 tag 指向。
//   3) tag 已存在则拒绝；只有 --push 才推 origin + gitcode。
//   4) --dry-run 只预览，不创建、不推送。
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const VERSION = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")).version;
const TAG = `v${VERSION}`;
const args = process.argv.slice(2);
const unknown = args.filter((arg) => !["--dry-run", "--push", "--allow-existing-tag"].includes(arg));
if (unknown.length > 0) {
  console.error(`RELEASE TAG FAIL: args（未知参数：${unknown.join(" ")}）`);
  process.exit(1);
}
const dryRun = args.includes("--dry-run");
const push = args.includes("--push");
const allowExistingTag = args.includes("--allow-existing-tag");

function fail(message) {
  console.error(`RELEASE TAG FAIL: ${message}`);
  process.exit(1);
}

function git(gitArgs, options = {}) {
  return spawnSync("git", gitArgs, { cwd: ROOT, encoding: "utf8", ...options });
}

function short(commit) {
  return commit.slice(0, 7);
}

function checkThreeEnd() {
  const result = spawnSync(process.execPath, ["tools/check-three-end-version.mjs"], {
    cwd: ROOT,
    encoding: "utf8"
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) fail("three-end");

  const refs = [];
  for (const line of (result.stdout || "").split(/\r?\n/)) {
    const match = line.match(/^\[three-end\]\s+(.+?)\s+(\d+\.\d+\.\d+)\s+\((.+)\)$/);
    if (match) refs.push({ label: match[1].trim(), version: match[2], source: match[3] });
  }
  return refs;
}

function localTagCommit(tag) {
  const result = git(["rev-parse", "-q", "--verify", `${tag}^{commit}`]);
  return result.status === 0 ? result.stdout.trim() : null;
}

function remoteTagExists(remote, tag) {
  const result = git(["ls-remote", "--exit-code", "--tags", remote, `refs/tags/${tag}`]);
  if (result.status === 0) return true;
  if (result.status === 2) return false;
  fail(`检查 ${remote} 远端 tag 失败`);
}

const refs = checkThreeEnd();
const refText = refs.length > 0 ? refs.map((ref) => `${ref.label}=${ref.version}`).join(" | ") : `本地=${VERSION}`;
const head = git(["rev-parse", "HEAD"]).stdout.trim();
const existingCommit = localTagCommit(TAG);

console.log(`[release-tag] three-end refs: ${refText}`);
console.log(`[release-tag] tag ref: refs/tags/${TAG}`);
console.log(`[release-tag] HEAD: ${short(head)} (${head})`);

const sameAsHead = existingCommit === head;

if (existingCommit && allowExistingTag) {
  if (!sameAsHead) {
    fail(`tag ${TAG} 已存在但未指向 HEAD（tag ${short(existingCommit)} != HEAD ${short(head)}）`);
  }
  console.log(`TAG REUSED ${TAG} -> ${short(existingCommit)}`);
  if (dryRun) {
    console.log("[release-tag] DRY-RUN：复用现有 tag，不创建、不推送");
    console.log(`[release-tag] push: ${push ? "would push origin + gitcode" : "no（仅 --push 才推双远端）"}`);
    process.exit(0);
  }
  if (push) {
    for (const remote of ["origin", "gitcode"]) {
      const pushed = git(["push", remote, `refs/tags/${TAG}`], { stdio: "inherit" });
      if (pushed.status !== 0) fail(`push ${remote}`);
    }
    console.log("[release-tag] pushed: origin + gitcode");
  } else {
    console.log("[release-tag] not pushed（仅 --push 才推双远端）");
  }
  process.exit(0);
}

if (dryRun) {
  console.log("[release-tag] DRY-RUN：不创建、不推送");
  if (existingCommit) {
    console.log(`[release-tag] tag exists: yes -> ${short(existingCommit)}（真实执行会拒绝）`);
    console.log(`[release-tag] would target: ${short(head)}（HEAD）`);
  } else {
    console.log("[release-tag] tag exists: no");
    console.log(`[release-tag] would target: ${short(head)}（HEAD）`);
  }
  console.log(`[release-tag] push: ${push ? "would push origin + gitcode" : "no（仅 --push 才推双远端）"}`);
  process.exit(0);
}

if (existingCommit) fail(`tag ${TAG} 已存在（tag ${short(existingCommit)} != HEAD ${short(head)}）`);
for (const remote of ["origin", "gitcode"]) {
  if (remoteTagExists(remote, TAG)) fail(`tag ${TAG} 已存在于 ${remote}`);
}

const created = git(["tag", "-a", TAG, "-m", `${VERSION} 发布（本地）`, "HEAD"], { stdio: "inherit" });
if (created.status !== 0) fail("tag");
const target = localTagCommit(TAG);
if (!target) fail("tag 创建后无法解析");
console.log(`[release-tag] tag created: refs/tags/${TAG} -> ${short(target)} (${target})`);

// 仅测试用：在本地 tag 已建、尚未推送时注入失败，验证 release:all 回滚点。
if (process.env.RELEASE_INJECT_FAIL === "ship-fail") {
  console.error("[release-tag] INJECTED FAIL: ship-fail（本地 tag 已建，未推送）");
  process.exit(1);
}

if (push) {
  for (const remote of ["origin", "gitcode"]) {
    const pushed = git(["push", remote, `refs/tags/${TAG}`], { stdio: "inherit" });
    if (pushed.status !== 0) fail(`push ${remote}`);
  }
  console.log("[release-tag] pushed: origin + gitcode");
} else {
  console.log("[release-tag] not pushed（仅 --push 才推双远端）");
}
