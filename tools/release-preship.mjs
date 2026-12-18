#!/usr/bin/env node
// 发版前 30 秒自检：六项硬门禁，任一不过直接 exit 1。
// 默认检查“当前版本的下一个 patch”能否发版；也可用 --target 指定目标版本。
// 六项：工作区干净、VERSION/package.json 一致、CHANGELOG 当前版本条目、
//       目标 tag 在本地与双远端均不存在、双远端与本地同步、最近一次 E2E/CI 绿。
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SEMVER = /^\d+\.\d+\.\d+$/;
const CI_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function git(args) {
  return spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

function gitOk(args) {
  const result = git(args);
  if (result.error || result.status !== 0) {
    throw new Error(`${args.join(" ")}：${(result.stderr || result.stdout || result.error?.message || "").trim()}`);
  }
  return result.stdout;
}

function readText(path) {
  return readFileSync(resolve(ROOT, path), "utf8");
}

function parseTarget(raw, current) {
  if (!SEMVER.test(raw)) throw new Error(`目标版本格式不合法：${raw}（应形如 0.10.64）`);
  const cmp = (a, b) => {
    const pa = a.split(".").map(Number);
    const pb = b.split(".").map(Number);
    for (let i = 0; i < 3; i += 1) {
      if (pa[i] !== pb[i]) return pa[i] - pb[i];
    }
    return 0;
  };
  if (cmp(raw, current) <= 0) throw new Error(`目标版本 ${raw} 必须大于当前 VERSION ${current}`);
  return raw;
}

function nextPatch(version) {
  const [major, minor, patch] = version.split(".").map(Number);
  return `${major}.${minor}.${patch + 1}`;
}

function short(sha) {
  return sha ? sha.slice(0, 7) : "?";
}

function remoteExists(name) {
  const result = git(["remote", "get-url", name]);
  return result.status === 0 && result.stdout.trim() !== "";
}

function remoteMain(name) {
  const result = git(["ls-remote", name, "refs/heads/main"]);
  if (result.status !== 0) {
    throw new Error(`${name} main 读取失败：${(result.stderr || "").trim()}`);
  }
  const line = result.stdout.trim().split(/\r?\n/).find(Boolean);
  return line ? line.split(/\s+/)[0] : null;
}

function remoteTag(name, tag) {
  const result = git(["ls-remote", "--tags", name, `refs/tags/${tag}`]);
  if (result.status !== 0) {
    throw new Error(`${name} tag 读取失败：${(result.stderr || "").trim()}`);
  }
  return result.stdout.trim() !== "";
}

function localTag(tag) {
  return git(["rev-parse", "-q", "--verify", `refs/tags/${tag}`]).status === 0;
}

// 读取本地 HEAD 与 GitHub mirror 的树；镜像会剔除 .github/workflows，比较时同步剔除。
function treeEntries(rev) {
  const output = gitOk(["ls-tree", "-r", "--full-tree", rev]);
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => {
      const path = line.split("\t")[1] || "";
      return path !== ".github/workflows" && !path.startsWith(".github/workflows/");
    })
    .join("\n");
}

function checkWorkspace() {
  const dirty = gitOk(["status", "--porcelain", "--untracked-files=all"]).trim();
  if (!dirty) return { ok: true, detail: "clean" };
  return {
    ok: false,
    detail: `未提交或未跟踪文件：\n${dirty}`,
    fix: 'git add -A && git commit -m "chore: 发版前整理"'
  };
}

function checkVersion() {
  const version = readText("VERSION").trim();
  const pkg = JSON.parse(readText("package.json"));
  const lockPath = resolve(ROOT, "package-lock.json");
  const lock = existsSync(lockPath) ? JSON.parse(readText("package-lock.json")) : null;
  const problems = [];
  if (pkg.version !== version) problems.push(`package.json=${pkg.version}`);
  if (lock && lock.version !== version) problems.push(`package-lock.json=${lock.version}`);
  if (problems.length > 0) {
    return {
      ok: false,
      detail: `VERSION=${version}，但 ${problems.join("，")}`,
      fix: `把 VERSION、package.json、package-lock.json 统一成 ${version}`
    };
  }
  return { ok: true, detail: version, version };
}

function checkChangelog(version) {
  const changelog = readText("CHANGELOG.md");
  const headings = [...changelog.matchAll(/^##\s+\[([^\]]+)\]\s+-\s+(\d{4}-\d{2}-\d{2})\s*$/gm)];
  if (headings.length === 0) {
    return {
      ok: false,
      detail: "CHANGELOG.md 没有 ## [x.y.z] - YYYY-MM-DD 条目",
      fix: `在 CHANGELOG.md 顶部添加 ## [${version}] - ${new Date().toISOString().slice(0, 10)}`
    };
  }
  const [first] = headings;
  if (first[1] !== version) {
    return {
      ok: false,
      detail: `顶部条目是 ${first[1]}，当前 VERSION 是 ${version}`,
      fix: `把 ## [${version}] 条目放到 CHANGELOG.md 顶部，或修正 VERSION`
    };
  }
  const start = first.index + first[0].length;
  const next = headings[1]?.index ?? changelog.length;
  const body = changelog.slice(start, next).trim();
  if (!body) {
    return {
      ok: false,
      detail: `## [${version}] 条目为空`,
      fix: `补齐 ## [${version}] 的发布内容`
    };
  }
  return { ok: true, detail: version };
}

function checkTags(target) {
  const tag = `v${target}`;
  const hits = [];
  if (localTag(tag)) hits.push("local");
  for (const remote of ["origin", "gitcode"]) {
    if (!remoteExists(remote)) {
      return {
        ok: false,
        detail: `缺少远端 ${remote}`,
        fix: `git remote add ${remote} <url>`
      };
    }
    try {
      if (remoteTag(remote, tag)) hits.push(remote);
    } catch (error) {
      return {
        ok: false,
        detail: error.message,
        fix: `检查网络与 ${remote} 远端后重跑`
      };
    }
  }
  if (hits.length > 0) {
    const fixes = [];
    if (hits.includes("local")) fixes.push(`git tag -d ${tag}`);
    for (const remote of ["origin", "gitcode"]) {
      if (hits.includes(remote)) fixes.push(`git push ${remote} :refs/tags/${tag}`);
    }
    return {
      ok: false,
      detail: `${tag} 已存在：${hits.join(", ")}`,
      fix: fixes.join(" && ")
    };
  }
  return { ok: true, detail: `${tag} 空闲` };
}

function checkRemoteSync(head) {
  if (!remoteExists("gitcode")) {
    return {
      ok: false,
      detail: "缺少 gitcode 远端",
      fix: "git remote add gitcode <url>"
    };
  }
  let gitcodeMain;
  try {
    gitcodeMain = remoteMain("gitcode");
  } catch (error) {
    return { ok: false, detail: error.message, fix: "检查 gitcode 远端后重跑" };
  }
  if (gitcodeMain !== head) {
    return {
      ok: false,
      detail: `GitCode main ${short(gitcodeMain)} != 本地 HEAD ${short(head)}`,
      fix: "git push gitcode main"
    };
  }

  if (!remoteExists("origin")) {
    return {
      ok: false,
      detail: "缺少 origin（GitHub mirror）远端",
      fix: "git remote add origin <url>"
    };
  }
  const fetched = git(["fetch", "--no-tags", "origin", "refs/heads/main"]);
  if (fetched.status !== 0) {
    return {
      ok: false,
      detail: `GitHub mirror 读取失败：${(fetched.stderr || "").trim()}`,
      fix: "检查 origin 网络后重跑"
    };
  }
  const mirror = gitOk(["rev-parse", "FETCH_HEAD"]).trim();
  const localTree = treeEntries(head);
  const mirrorTree = treeEntries(mirror);
  if (localTree !== mirrorTree) {
    return {
      ok: false,
      detail: `GitHub mirror ${short(mirror)} 的树与 HEAD ${short(head)} 不一致（已忽略 workflow）`,
      fix: "npm run release:mirror"
    };
  }
  return { ok: true, detail: `gitcode ${short(gitcodeMain)} / mirror ${short(mirror)}` };
}

// CI 绿：pre-push / release:e2e 成功后写入 .git/release-preship-ci.json。
// GitCode Actions 的列表接口需要网页登录态，PAT 无法直接查；本机以同一套 E2E 结果作为发版门禁凭据。
function checkCi(head) {
  let gitDir;
  try {
    gitDir = gitOk(["rev-parse", "--absolute-git-dir"]).trim();
  } catch {
    gitDir = resolve(ROOT, ".git");
  }
  const statusPath = resolve(gitDir, "release-preship-ci.json");
  if (!existsSync(statusPath)) {
    return {
      ok: false,
      detail: `缺少 ${statusPath}`,
      fix: "bash tools/release-e2e.sh（成功后会写入 CI 凭据）"
    };
  }
  let status;
  try {
    status = JSON.parse(readFileSync(statusPath, "utf8"));
  } catch (error) {
    return {
      ok: false,
      detail: `CI 凭据无法解析：${error.message}`,
      fix: "bash tools/release-e2e.sh"
    };
  }
  if (status.sourceHead !== head) {
    return {
      ok: false,
      detail: `CI 凭据属于 ${short(status.sourceHead)}，不是当前 HEAD ${short(head)}`,
      fix: "bash tools/release-e2e.sh"
    };
  }
  if (status.result !== "E2E OK" || status.dirty) {
    return {
      ok: false,
      detail: `最近一次 E2E 结果：${status.result || "unknown"}${status.dirty ? "（工作区脏）" : ""}`,
      fix: "提交后重跑 bash tools/release-e2e.sh"
    };
  }
  const at = Date.parse(status.at || "");
  if (!Number.isFinite(at) || Date.now() - at > CI_MAX_AGE_MS) {
    return {
      ok: false,
      detail: `CI 凭据过期或时间无效：${status.at || "missing"}`,
      fix: "bash tools/release-e2e.sh"
    };
  }
  return { ok: true, detail: `E2E OK @ ${short(head)}` };
}

function printFailure(name, result) {
  console.error(`[preship] FAIL ${name}: ${result.detail}`);
  if (result.fix) console.error(`[preship] fix: ${result.fix}`);
}

function main() {
  const args = process.argv.slice(2);
  let targetArg = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      console.log("用法：npm run release:preship -- [--target 0.10.64]");
      return;
    }
    if (arg === "--target") {
      targetArg = args[i + 1];
      i += 1;
      if (!targetArg) throw new Error("--target 缺少版本号");
      continue;
    }
    if (arg.startsWith("--target=")) {
      targetArg = arg.slice("--target=".length);
      continue;
    }
    throw new Error(`未知参数：${arg}`);
  }

  const versionResult = checkVersion();
  const current = versionResult.version || readText("VERSION").trim();
  const target = parseTarget(targetArg || nextPatch(current), current);

  const checks = [
    ["ws", checkWorkspace()],
    ["ver", versionResult],
    ["changelog", checkChangelog(current)],
    ["tag-free", checkTags(target)],
    ["remote-sync", checkRemoteSync(gitOk(["rev-parse", "HEAD"]).trim())],
    ["ci green", checkCi(gitOk(["rev-parse", "HEAD"]).trim())]
  ];

  let allOk = true;
  for (const [name, result] of checks) {
    if (result.ok) {
      console.log(`[preship] ${name}: ok（${result.detail}）`);
    } else {
      allOk = false;
      printFailure(name, result);
    }
  }

  const flag = (name) => (checks.find(([key]) => key === name)[1].ok ? "y" : "n");
  console.log(
    `PRESHIP GATE | ws ${flag("ws")} | ver ${current} | changelog ${flag("changelog")} | tag-free ${flag("tag-free")} | remote-sync ${flag("remote-sync")} | ci green ${flag("ci green")} | verdict ${allOk ? "GO" : "NO-GO"}`
  );
  process.exit(allOk ? 0 : 1);
}

try {
  main();
} catch (error) {
  console.error(`[preship] ERROR: ${error.message}`);
  console.log(`PRESHIP GATE | ws n | ver ? | changelog n | tag-free n | remote-sync n | ci green n | verdict NO-GO`);
  process.exit(1);
}
