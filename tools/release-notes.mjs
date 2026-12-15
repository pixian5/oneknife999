#!/usr/bin/env node
// 发版变更清单：读取上一 tag..HEAD 的 git log，生成 release/notes-<version>.md。
// 分类 feat/fix/perf/chore，统计文件数、首屏字节与 bundle 变化，并给出三端影响面与回滚命令。
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const NOTES_DIR = resolve(ROOT, "release");
const VERSION_PATH = resolve(ROOT, "VERSION");
const args = process.argv.slice(2);
if (args.length !== 1 || args[0].startsWith("--")) {
  fail("usage: release:notes <version>");
}
const targetVersion = args[0];
const target = parseSemver(targetVersion);
if (!target) fail(`invalid semver: ${targetVersion}`);

function fail(message) {
  console.error(`NOTES FAIL: ${message}`);
  process.exit(1);
}

function parseSemver(value) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

function compareSemver(left, right) {
  for (const key of ["major", "minor", "patch"]) {
    if (left[key] !== right[key]) return left[key] - right[key];
  }
  return 0;
}

function git(gitArgs, options = {}) {
  const result = spawnSync("git", gitArgs, { cwd: ROOT, encoding: "utf8", ...options });
  if (result.error || result.status !== 0) {
    fail(`git ${gitArgs.join(" ")} 失败${result.stderr ? `：${result.stderr.trim()}` : ""}`);
  }
  return result.stdout;
}

function short(sha) {
  return sha.slice(0, 7);
}

function findPreviousTag() {
  const tags = git(["tag", "--list", "v*", "--merged", "HEAD"])
    .split(/\r?\n/)
    .map((tag) => tag.trim())
    .filter((tag) => tag.startsWith("v"))
    .map((tag) => ({ tag, version: parseSemver(tag.slice(1)) }))
    .filter((item) => item.version && compareSemver(item.version, target) < 0)
    .sort((left, right) => compareSemver(right.version, left.version));
  return tags[0] || null;
}

function readCommitLog(range) {
  const raw = git(["log", range, "--format=%H%x09%s%x1f%b%x1e"]);
  const commits = [];
  for (const record of raw.split("\x1e")) {
    const trimmed = record.trim();
    if (!trimmed) continue;
    const [header, ...bodyParts] = trimmed.split("\x1f");
    const [hash, subject = ""] = header.split("\t");
    const body = bodyParts.join("\x1f");
    const match = subject.match(/^([a-zA-Z]+)(?:\([^)]*\))?(!)?:\s*/);
    const rawType = match?.[1]?.toLowerCase() || "chore";
    const type = ["feat", "fix", "perf"].includes(rawType) ? rawType : "chore";
    const breaking = Boolean(match?.[2]) || /BREAKING[ -]CHANGE/i.test(body);
    commits.push({
      hash,
      subject: match ? subject.slice(match[0].length) : subject,
      rawSubject: subject,
      type,
      breaking
    });
  }
  return commits;
}

function readChangedFiles(range) {
  return git(["diff", "--name-only", range])
    .split(/\r?\n/)
    .map((file) => file.trim())
    .filter(Boolean);
}

function readBr(root, rel) {
  try {
    return statSync(join(root, rel)).size;
  } catch {
    return null;
  }
}

function readBootBytes(root) {
  const result = spawnSync(process.execPath, ["tools/check-boot-budget.mjs"], {
    cwd: root,
    encoding: "utf8"
  });
  const text = `${result.stdout || ""}\n${result.stderr || ""}`;
  const match = text.match(/实测\s+(\d+)B/);
  return match ? Number(match[1]) : null;
}

function readMetrics(root) {
  return {
    boot: readBootBytes(root),
    main: readBr(root, "game/main.js.br"),
    vendor: readBr(root, "game/vendor.js.br"),
    start: readBr(root, "game/chunks/start-map.js.br")
  };
}

function baselineMetrics(previousTag) {
  if (!previousTag) return null;
  const worktree = mkdtempSync(join(tmpdir(), "oneknife999-notes-"));
  try {
    git(["worktree", "add", "--detach", worktree, previousTag.tag]);
    const nodeModules = join(ROOT, "node_modules");
    if (existsSync(nodeModules)) symlinkSync(nodeModules, join(worktree, "node_modules"), "dir");
    const build = spawnSync(NPM, ["run", "build"], {
      cwd: worktree,
      env: process.env,
      encoding: "utf8"
    });
    if (build.status !== 0) return null;
    return readMetrics(worktree);
  } catch {
    return null;
  } finally {
    try {
      git(["worktree", "remove", "--force", worktree]);
    } catch {
      try {
        rmSync(worktree, { recursive: true, force: true });
        spawnSync("git", ["worktree", "prune"], { cwd: ROOT, encoding: "utf8" });
      } catch {
        // 清理失败不阻塞报告生成。
      }
    }
  }
}

function formatDelta(before, after) {
  if (before === null || after === null) return "n/a";
  const delta = after - before;
  return `${before}B → ${after}B（${delta >= 0 ? "+" : ""}${delta}B）`;
}

function threeEndVersions() {
  const local = readFileSync(VERSION_PATH, "utf8").trim();
  const result = spawnSync(process.execPath, ["tools/check-three-end-version.mjs"], {
    cwd: ROOT,
    encoding: "utf8"
  });
  const text = `${result.stdout || ""}\n${result.stderr || ""}`;
  const versions = { 本地: local };
  for (const match of text.matchAll(/^\[three-end\]\s+(.+?)\s+(\d+\.\d+\.\d+)\s+\(/gm)) {
    versions[match[1].trim()] = match[2];
  }
  return versions;
}

function deploymentLine(versions) {
  const targetParsed = target;
  const local = versions.本地 && parseSemver(versions.本地);
  const online = ["HF", "Instabox"]
    .map((label) => ({ label, version: versions[label] }))
    .filter((item) => item.version && parseSemver(item.version));
  if (online.length === 0) return "未知（三端线上版本查询失败）";
  const behind = online.filter((item) => compareSemver(targetParsed, parseSemver(item.version)) > 0);
  if (behind.length > 0 || (local && compareSemver(targetParsed, local) > 0)) {
    const parts = [];
    if (local && compareSemver(targetParsed, local) > 0) parts.push(`本地 bump ${versions.本地} → ${targetVersion}`);
    if (behind.length > 0) parts.push(`${behind.map((item) => `${item.label} ${item.version}`).join(" / ")} → ${targetVersion}`);
    return `需要（${parts.join("；")}）`;
  }
  if (
    online.every((item) => item.version === targetVersion) &&
    local &&
    local.major === targetParsed.major &&
    local.minor === targetParsed.minor &&
    local.patch === targetParsed.patch
  ) {
    return `不需要（三端已 ${targetVersion}）`;
  }
  return `不需要（目标 ${targetVersion} 不高于线上，禁止回退）`;
}

const previous = findPreviousTag();
const range = previous ? `${previous.tag}..HEAD` : "HEAD";
const commits = readCommitLog(range);
const changedFiles = readChangedFiles(previous ? `${previous.tag}..HEAD` : "HEAD");
const current = readMetrics(ROOT);
const gameChanged = changedFiles.some((file) => file.startsWith("game/"));
const previousMetrics = gameChanged ? baselineMetrics(previous) : current;
const versions = threeEndVersions();
const groups = { feat: [], fix: [], perf: [], chore: [] };
for (const commit of commits) groups[commit.type].push(commit);
const breaking = commits.filter((commit) => commit.breaking);
const head = git(["rev-parse", "HEAD"]).trim();
const previousSha = previous ? git(["rev-parse", `${previous.tag}^{commit}`]).trim() : null;

const lines = [
  `# ${targetVersion} 发版变更清单`,
  "",
  `- 基线：${previous ? `${previous.tag}（${short(previousSha)}）` : "无上一 tag"} → HEAD ${short(head)}`,
  `- 提交：${commits.length} 个；涉及文件：${changedFiles.length} 个`,
  `- 首屏字节变化：${formatDelta(previousMetrics?.boot ?? null, current.boot)}`,
  `- bundle 大小变化：main ${formatDelta(previousMetrics?.main ?? null, current.main)}；vendor ${formatDelta(previousMetrics?.vendor ?? null, current.vendor)}；start-map ${formatDelta(previousMetrics?.start ?? null, current.start)}`,
  `- 破坏性变更：${breaking.length > 0 ? `${breaking.length} 个（见下）` : "无"}`,
  "",
  "## 变更分类"
];

for (const type of ["feat", "fix", "perf", "chore"]) {
  lines.push(`### ${type}（${groups[type].length}）`);
  if (groups[type].length === 0) {
    lines.push("- 无");
  } else {
    for (const commit of groups[type]) {
      lines.push(`- ${commit.breaking ? "[BREAKING] " : ""}${short(commit.hash)} ${commit.subject}`);
    }
  }
  lines.push("");
}

lines.push("## 破坏性变更");
if (breaking.length === 0) {
  lines.push("- 无");
} else {
  for (const commit of breaking) lines.push(`- ${short(commit.hash)} ${commit.rawSubject}`);
}
lines.push("");
lines.push("## 发版影响面");
lines.push(
  `- 三端当前版本：本地 ${versions.本地 || "unknown"}；HF ${versions.HF || "unknown"}；Instabox ${versions.Instabox || "unknown"}`
);
lines.push(`- 本次部署：${deploymentLine(versions)}`);
lines.push(
  `- 回滚命令：${previous ? `\`npm run release:rollback -- --to ${previous.version.major}.${previous.version.minor}.${previous.version.patch} --yes\`` : "n/a（无上一 tag）"}`
);
lines.push("");

mkdirSync(NOTES_DIR, { recursive: true });
const notesPath = resolve(NOTES_DIR, `notes-${targetVersion}.md`);
writeFileSync(notesPath, `${lines.join("\n").trimEnd()}\n`, "utf8");
console.log(`NOTES OK | ${targetVersion} | ${notesPath}`);
console.log(`NOTES RANGE | ${previous ? previous.tag : "root"}..HEAD | commits ${commits.length} | files ${changedFiles.length}`);
