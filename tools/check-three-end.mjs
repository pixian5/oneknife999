#!/usr/bin/env node
// 三端 Git 一致性检查：本地 / GitCode / GitHub 只读镜像。
// - GitCode 是源：与本地比较 HEAD 距离；不一致时给出谁落后几个提交。
// - GitHub 是 orphan 镜像：不要求 HEAD sha 相同，只检查 VERSION 一致且树内 workflow 文件数=0。
// - tag 列表：只校验当前 VERSION 对应的 tag 及更新版本；backup/* 与旧版本 tag 视为历史 tag，不参与门禁。
// 末行固定：THREE-END | gitcode <sha> | github <sha> | local <sha> | version ok/diff | tags ok/local-miss<n>/miss<n>/extra<n> | drift <n>
// drift 计分：GitCode 与本地提交距离 + VERSION 不一致 + 缺失/多余 tag 数 + GitHub workflow 非 0。
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { evaluateTags } from "./three-end-tags.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LOCAL_REF = "HEAD";
const REMOTE_REF = "refs/heads/main";
// 默认本地开发：gitcode 指向 GitCode 源、origin 指向 GitHub 镜像。
// CI 环境可通过环境变量换名：GitCode Actions 的 origin 是 GitCode，需另加 github 远端。
const GITCODE = process.env.THREE_END_GITCODE_REMOTE || "gitcode";
const GITHUB = process.env.THREE_END_GITHUB_REMOTE || "origin";

function fail(message) {
  console.error(`THREE-END FAIL: ${message}`);
  process.exit(1);
}

function short(sha) {
  return sha ? sha.slice(0, 7) : "?";
}

function git(args) {
  const result = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (result.error || result.status !== 0) {
    const detail = (result.stderr || result.stdout || result.error?.message || "").trim();
    throw new Error(`${args.join(" ")}：${detail || `exit ${result.status}`}`);
  }
  return result.stdout.trim();
}

function gitTry(args) {
  return spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

function fetchHead(remote, extraArgs = []) {
  const result = gitTry(["fetch", "--no-tags", "--quiet", ...extraArgs, remote, REMOTE_REF]);
  if (result.error || result.status !== 0) {
    const detail = (result.stderr || result.stdout || result.error?.message || "").trim();
    throw new Error(`fetch ${remote}：${detail || `exit ${result.status}`}`);
  }
  return git(["rev-parse", "FETCH_HEAD"]);
}

function remoteVersion(sha) {
  const result = gitTry(["show", `${sha}:VERSION`]);
  return result.status === 0 ? result.stdout.trim() : "ERR";
}

function remoteTags(remote) {
  const result = gitTry(["ls-remote", "--tags", remote]);
  if (result.error || result.status !== 0) {
    throw new Error(`ls-remote --tags ${remote}`);
  }
  return new Set(
    result.stdout
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/))
      .filter((parts) => parts[1]?.startsWith("refs/tags/") && !parts[1].endsWith("^{}"))
      .map((parts) => parts[1].slice("refs/tags/".length))
  );
}

function localTags() {
  return new Set(git(["tag", "-l"]).split(/\r?\n/).filter(Boolean));
}

function commitDistance(localSha, remoteSha) {
  const base = gitTry(["merge-base", localSha, remoteSha]);
  if (base.status !== 0) return { unrelated: true, ahead: 0, behind: 0 };
  const [ahead, behind] = git(["rev-list", "--left-right", "--count", `${localSha}...${remoteSha}`])
    .split(/\s+/)
    .map((value) => Number(value));
  return { unrelated: false, ahead, behind };
}

function printTagDiff(label, diff) {
  for (const tag of diff.missing) console.log(`[three-end] ${label} 缺少 tag：${tag}`);
  for (const tag of diff.extra) console.log(`[three-end] ${label} 多出 tag：${tag}`);
}

function main() {
  const localSha = git(["rev-parse", LOCAL_REF]);
  const localVersion = readFileSync(`${ROOT}/VERSION`, "utf8").trim();
  const localTagSet = localTags();

  const gitcodeSha = fetchHead(GITCODE);
  const gitcodeVersion = remoteVersion(gitcodeSha);
  const gitcodeTagSet = remoteTags(GITCODE);

  // GitHub 是只读 orphan 镜像：只拿 commit/tree 就够，VERSION 单文件按需取；
  // blobless 抓取避免 2100+ 文件在慢链路上超时。
  const githubSha = fetchHead(GITHUB, ["--filter=blob:none"]);
  const githubVersion = remoteVersion(githubSha);
  const githubTagSet = remoteTags(GITHUB);
  const githubFiles = git(["ls-tree", "-r", "--name-only", githubSha]).split(/\r?\n/).filter(Boolean);
  const githubWorkflowFiles = githubFiles.filter((file) => file.startsWith(".github/workflows/"));

  // 纯函数区统一算 tag 门禁：历史 tag 忽略、当前 tag 必存、未来 tag 三端同步。
  const tagView = evaluateTags({
    currentVersion: localVersion,
    localTags: localTagSet,
    gitcodeTags: gitcodeTagSet,
    githubTags: githubTagSet
  });
  const { currentTag, localMissingCurrentTag, gitcodeDiff, githubDiff } = tagView;
  const { missingTags, extraTags, tagsOk, tagDrift } = tagView;

  const distance = commitDistance(localSha, gitcodeSha);
  const versionOk = localVersion === gitcodeVersion && localVersion === githubVersion;

  console.log(
    `[three-end] 历史 tag 忽略：local ${tagView.local.ignored} / gitcode ${tagView.gitcode.ignored} / github ${tagView.github.ignored}（只校验 ${currentTag} 及更新版本）`
  );
  console.log(`[three-end] local   ${short(localSha)} VERSION=${localVersion} tags=${localTagSet.size}`);
  console.log(`[three-end] gitcode ${short(gitcodeSha)} VERSION=${gitcodeVersion} tags=${gitcodeTagSet.size}`);
  console.log(
    `[three-end] github  ${short(githubSha)} VERSION=${githubVersion} workflow=${githubWorkflowFiles.length} tags=${githubTagSet.size}`
  );

  if (gitcodeSha === localSha) {
    console.log("[three-end] gitcode HEAD == local");
  } else if (distance.unrelated) {
    console.log("[three-end] gitcode/local 历史无共同祖先（unrelated）");
  } else if (distance.ahead > 0) {
    console.log(`[three-end] gitcode 落后 local ${distance.ahead} 个提交`);
  } else if (distance.behind > 0) {
    console.log(`[three-end] local 落后 gitcode ${distance.behind} 个提交`);
  }

  if (githubSha !== localSha) {
    console.log("[three-end] github 为 orphan 镜像，sha 与 local 不同（按规则不比较 HEAD）");
  }
  if (localMissingCurrentTag) {
    console.log(`[three-end] local 缺少当前 tag：${currentTag}`);
  }
  if (!versionOk) {
    console.log(`[three-end] VERSION 不一致：local=${localVersion} gitcode=${gitcodeVersion} github=${githubVersion}`);
  }
  if (githubWorkflowFiles.length > 0) {
    console.log(`[three-end] github 镜像含 workflow：${githubWorkflowFiles.join(", ")}`);
  }
  printTagDiff("gitcode", gitcodeDiff);
  printTagDiff("github", githubDiff);

  let drift = distance.unrelated ? 1 : distance.ahead + distance.behind;
  if (!versionOk) drift += 1;
  drift += tagDrift;
  if (githubWorkflowFiles.length > 0) drift += 1;

  const versionLabel = versionOk ? "ok" : "diff";
  const tagsLabel = tagView.tagsLabel;
  console.log(
    `THREE-END | gitcode ${short(gitcodeSha)} | github ${short(githubSha)} | local ${short(localSha)} | version ${versionLabel} | tags ${tagsLabel} | drift ${drift}`
  );

  if (drift > 0) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  fail(error.message);
}
