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

// 解析 vX.Y.Z；非发布 tag（如 backup/*）返回 null。
function parseReleaseTag(tag) {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  return match ? match.slice(1).map(Number) : null;
}

// 逐段比较版本号，返回 -1 / 0 / 1。
function compareVersion(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

// 历史 tag 不参与门禁：backup/*、无法解析的 tag、低于当前 VERSION 的发布 tag。
// 只保留当前版本及更新版本的 tag，防止旧环境缺 tag 长期把门禁打红。
function filterHistoricalTags(tags, currentVersion) {
  const current = parseReleaseTag(`v${currentVersion}`);
  if (!current) throw new Error(`VERSION 不是 x.y.z：${currentVersion}`);
  const kept = new Set();
  let ignored = 0;
  for (const tag of tags) {
    const version = parseReleaseTag(tag);
    if (tag.startsWith("backup/") || !version || compareVersion(version, current) < 0) {
      ignored += 1;
      continue;
    }
    kept.add(tag);
  }
  return { kept, ignored };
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
  const currentTag = `v${localVersion}`;

  const gitcodeSha = fetchHead(GITCODE);
  const gitcodeVersion = remoteVersion(gitcodeSha);
  const gitcodeTagSet = remoteTags(GITCODE);

  const githubSha = fetchHead(GITHUB);
  const githubVersion = remoteVersion(githubSha);
  const githubTagSet = remoteTags(GITHUB);
  const githubFiles = git(["ls-tree", "-r", "--name-only", githubSha]).split(/\r?\n/).filter(Boolean);
  const githubWorkflowFiles = githubFiles.filter((file) => file.startsWith(".github/workflows/"));

  // 只把当前版本及更新版本的 tag 纳入门禁；backup/* 和旧版本 tag 属于历史，不参与。
  const localTagView = filterHistoricalTags(localTagSet, localVersion);
  const gitcodeTagView = filterHistoricalTags(gitcodeTagSet, localVersion);
  const githubTagView = filterHistoricalTags(githubTagSet, localVersion);
  // 参考集合始终包含当前 tag，保证两端也必须保有；本地自身缺当前 tag 另由 localMissingCurrentTag 报出。
  const referenceTags = new Set([...localTagView.kept, currentTag]);
  const localMissingCurrentTag = !localTagSet.has(currentTag);

  const distance = commitDistance(localSha, gitcodeSha);
  const gitcodeDiff = tagDiff(referenceTags, gitcodeTagView.kept);
  const githubDiff = tagDiff(referenceTags, githubTagView.kept);
  const missingTags = gitcodeDiff.missing.length + githubDiff.missing.length;
  const extraTags = gitcodeDiff.extra.length + githubDiff.extra.length;
  const versionOk = localVersion === gitcodeVersion && localVersion === githubVersion;
  const tagsOk = !localMissingCurrentTag && missingTags === 0 && extraTags === 0;

  console.log(
    `[three-end] 历史 tag 忽略：local ${localTagView.ignored} / gitcode ${gitcodeTagView.ignored} / github ${githubTagView.ignored}（只校验 ${currentTag} 及更新版本）`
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
  drift += missingTags + extraTags;
  if (localMissingCurrentTag) drift += 1;
  if (githubWorkflowFiles.length > 0) drift += 1;

  const versionLabel = versionOk ? "ok" : "diff";
  const tagsLabel = tagsOk
    ? "ok"
    : [localMissingCurrentTag ? "local-miss1" : "", missingTags ? `miss${missingTags}` : "", extraTags ? `extra${extraTags}` : ""]
        .filter(Boolean)
        .join("+");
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
