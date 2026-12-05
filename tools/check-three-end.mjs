#!/usr/bin/env node
// 三端 Git 一致性检查：本地 / GitCode / GitHub 只读镜像。
// - GitCode 是源：与本地比较 HEAD 距离；不一致时给出谁落后几个提交。
// - GitHub 是 orphan 镜像：不要求 HEAD sha 相同，只检查 VERSION 一致且树内 workflow 文件数=0。
// - tag 列表：以本地为基准列出两端缺失/多余的 tag。
// 末行固定：THREE-END | gitcode <sha> | github <sha> | local <sha> | version ok/diff | tags ok/miss<n> | drift <n>
// drift 计分：GitCode 与本地提交距离 + VERSION 不一致 + 缺失/多余 tag 数 + GitHub workflow 非 0。
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LOCAL_REF = "HEAD";
const REMOTE_REF = "refs/heads/main";
const GITCODE = "gitcode";
const GITHUB = "origin";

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

function fetchHead(remote) {
  const result = gitTry(["fetch", "--no-tags", "--quiet", remote, REMOTE_REF]);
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

function tagDiff(reference, actual) {
  const missing = [...reference].filter((tag) => !actual.has(tag)).sort();
  const extra = [...actual].filter((tag) => !reference.has(tag)).sort();
  return { missing, extra };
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

  const githubSha = fetchHead(GITHUB);
  const githubVersion = remoteVersion(githubSha);
  const githubTagSet = remoteTags(GITHUB);
  const githubFiles = git(["ls-tree", "-r", "--name-only", githubSha]).split(/\r?\n/).filter(Boolean);
  const githubWorkflowFiles = githubFiles.filter((file) => file.startsWith(".github/workflows/"));

  const distance = commitDistance(localSha, gitcodeSha);
  const gitcodeDiff = tagDiff(localTagSet, gitcodeTagSet);
  const githubDiff = tagDiff(localTagSet, githubTagSet);
  const missingTags = gitcodeDiff.missing.length + githubDiff.missing.length;
  const extraTags = gitcodeDiff.extra.length + githubDiff.extra.length;
  const versionOk = localVersion === gitcodeVersion && localVersion === githubVersion;
  const tagsOk = missingTags === 0 && extraTags === 0;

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
  drift += missingTags + extraTags;
  if (githubWorkflowFiles.length > 0) drift += 1;

  const versionLabel = versionOk ? "ok" : "diff";
  const tagsLabel = tagsOk ? "ok" : `miss${missingTags}`;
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
