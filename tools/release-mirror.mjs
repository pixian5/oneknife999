#!/usr/bin/env node
// GitHub 只读镜像同步：
//   1) 读取当前 HEAD 的树；
//   2) 在临时 index 中剔除 .github/workflows（不修改工作树）；
//   3) 用 git commit-tree 生成无父 orphan 提交；
//   4) 直接把这个 commit 强推到 origin/main，不创建临时分支/ref。
// 说明：镜像推送使用 --no-verify，避免 pre-push 再次执行 release:e2e 造成递归；
//       正常 main 的本地门禁仍由 release:all / pre-push 负责。
// 用法：node tools/release-mirror.mjs [--dry-run]
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const REMOTE = "origin";
const REMOTE_REF = "refs/heads/main";
const DRY_RUN = process.argv.slice(2).includes("--dry-run");
const unknown = process.argv.slice(2).filter((arg) => arg !== "--dry-run");

function fail(message) {
  console.error(`MIRROR FAIL: ${message}`);
  process.exit(1);
}

function short(sha) {
  return sha ? sha.slice(0, 7) : "?";
}

function git(args, options = {}) {
  const result = spawnSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    ...options
  });
  if (result.error || result.status !== 0) {
    const detail = (result.stderr || result.stdout || result.error?.message || "").trim();
    throw new Error(`${args.join(" ")}：${detail || `exit ${result.status}`}`);
  }
  return result;
}

function listTree(treeish) {
  return git(["ls-tree", "-r", "--name-only", treeish])
    .stdout.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function main() {
  if (unknown.length > 0) fail(`未知参数：${unknown.join(" ")}`);

  const head = git(["rev-parse", "HEAD"]).stdout.trim();
  const remoteUrl = git(["remote", "get-url", REMOTE]).stdout.trim();
  if (!remoteUrl) fail(`未配置 ${REMOTE} 远端`);

  const dirty = git(["status", "--porcelain"]).stdout.trim();
  if (dirty) console.warn("[mirror] 警告：工作区有未提交改动，镜像只取 HEAD 的树");

  const beforeLine = git(["ls-remote", REMOTE, REMOTE_REF]).stdout.trim();
  const beforeSha = beforeLine ? beforeLine.split(/\s+/)[0] : null;

  const tempDir = mkdtempSync(join(tmpdir(), "oneknife999-mirror-"));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(tempDir, "index") };
    git(["read-tree", head], { env });
    // 只剔除 workflow 目录，保留 .github 下可能存在的其他文件。
    git(["rm", "-r", "--cached", "--ignore-unmatch", ".github/workflows"], { env });
    const tree = git(["write-tree"], { env }).stdout.trim();
    const treeFiles = listTree(tree);
    const workflowFiles = treeFiles.filter((file) => file.startsWith(".github/workflows/"));
    if (workflowFiles.length > 0) {
      fail(`镜像树仍含 workflow：${workflowFiles.join(", ")}`);
    }

    const message = `chore: GitHub 只读镜像 ${short(head)}（不含 workflow）`;
    const commit = git(["-c", "user.name=oneknife999-release", "-c", "user.email=release@oneknife999.invalid", "commit-tree", tree], {
      env,
      input: `${message}\n`
    }).stdout.trim();
    const body = git(["cat-file", "-p", commit]).stdout;
    if (/^parent /m.test(body)) fail(`镜像提交 ${short(commit)} 不应有 parent`);

    console.log(`[mirror] HEAD ${short(head)} -> orphan ${short(commit)}`);
    console.log(`[mirror] tree workflow files: 0 / ${treeFiles.length}`);
    console.log(`[mirror] GitHub main: ${beforeSha ? short(beforeSha) : "missing"} -> ${short(commit)}`);

    if (DRY_RUN) {
      console.log(`MIRROR DRY-RUN | github main ${short(commit)} | workflow files 0 | auto yes`);
      return;
    }

    const pushed = spawnSync("git", ["push", "--no-verify", "--force", REMOTE, `${commit}:${REMOTE_REF}`], {
      cwd: ROOT,
      stdio: "inherit",
      env: process.env
    });
    if (pushed.error || pushed.status !== 0) {
      fail(`push ${REMOTE}/${REMOTE_REF} 失败`);
    }

    const afterLine = git(["ls-remote", REMOTE, REMOTE_REF]).stdout.trim();
    const afterSha = afterLine ? afterLine.split(/\s+/)[0] : null;
    if (afterSha !== commit) fail(`远端 main 回读 ${short(afterSha)} != 镜像 ${short(commit)}`);

    // 再从远端取一次树，确认 GitHub 上实际收到的镜像不含 workflow。
    git(["fetch", "--no-tags", REMOTE, REMOTE_REF]);
    const remoteWorkflowFiles = listTree("FETCH_HEAD").filter((file) => file.startsWith(".github/workflows/"));
    if (remoteWorkflowFiles.length > 0) {
      fail(`远端镜像仍含 workflow：${remoteWorkflowFiles.join(", ")}`);
    }

    // 0.11.15：镜像此前只同步 main、不推 tag，导致 `check-three-end` 永久报「GitHub 缺少 tag」drift≥1。
    // 镜像 commit 是重写过的 orphan（sha 与本地不同），所以 tag 只能指向镜像 commit；
    // 校验器按 tag 名比对，不比对 sha，因此这样能把 drift 归零。
    const versionLine = git(["show", `${head}:VERSION`]).stdout.trim();
    if (/^\d+\.\d+\.\d+$/.test(versionLine)) {
      const tagName = `v${versionLine}`;
      const tagPushed = spawnSync("git", ["push", "--no-verify", "--force", REMOTE, `${commit}:refs/tags/${tagName}`], {
        cwd: ROOT,
        stdio: "inherit",
        env: process.env
      });
      if (tagPushed.error || tagPushed.status !== 0) fail(`push ${REMOTE} tag ${tagName} 失败`);
      console.log(`MIRROR TAG | github ${tagName} -> ${short(commit)}`);
    }

    console.log(`MIRROR SYNC | github main ${short(commit)} | workflow files 0 | auto yes`);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  fail(error.message);
}
