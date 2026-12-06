#!/usr/bin/env node
// 一键发版胶水：release:all（到 history）→ mirror → 部署 Instabox →（可选部署 HF）→ postship。
// 默认 --dry：只打印六步计划，不执行任何发布/部署命令；真跑必须显式 --go。
// --channel instabox：只走 Instabox 腿，完全跳过 HF_TOKEN / HF 部署 / HF 版本检查。
// 不修改版本号、不打 tag；版本由 release:all 自己 bump。
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VERSION_PATH = resolve(ROOT, "VERSION");
const PACKAGE_PATH = resolve(ROOT, "package.json");
const STATE_PATH = resolve(ROOT, "release/.all-state.json");
const INSTABOX_RUN_DEFAULT = "/home/user/instabox-run.js";
const GUARD_COUNT = 7;

const argv = process.argv.slice(2);
let target = null;
let dry = true;
let seenDry = false;
let seenGo = false;
let channel = "all";

for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === "--go") {
    seenGo = true;
  } else if (arg === "--dry") {
    seenDry = true;
  } else if (arg === "--channel") {
    channel = argv[i + 1];
    i += 1;
    if (!["all", "instabox"].includes(channel)) {
      console.error("[ship-full] --channel 只能是 all 或 instabox");
      process.exit(2);
    }
  } else if (arg.startsWith("--channel=")) {
    channel = arg.slice("--channel=".length);
    if (!["all", "instabox"].includes(channel)) {
      console.error("[ship-full] --channel 只能是 all 或 instabox");
      process.exit(2);
    }
  } else if (arg === "--instabox-only") {
    channel = "instabox";
  } else if (arg === "--help" || arg === "-h") {
    console.log("用法：npm run release:ship:full -- <x.y.z> [--dry|--go] [--channel all|instabox]");
    console.log("  默认 --dry：只打印六步计划，不执行任何命令。");
    console.log("  --go：真正执行；默认全链路 all → mirror → Instabox → HF → postship。");
    console.log("  --channel instabox：只走 Instabox 六步，不读取、不要求 HF_TOKEN。");
    process.exit(0);
  } else if (arg.startsWith("--")) {
    console.error(`[ship-full] 未知参数：${arg}`);
    process.exit(2);
  } else if (target === null) {
    target = arg;
  } else {
    console.error(`[ship-full] 只接受一个目标版本，多余参数：${arg}`);
    process.exit(2);
  }
}

if (seenDry && seenGo) {
  console.error("[ship-full] --dry 与 --go 不能同时使用");
  process.exit(2);
}
dry = !seenGo;
const instaboxOnly = channel === "instabox";

const version = readFileSync(VERSION_PATH, "utf8").trim();
const pkg = JSON.parse(readFileSync(PACKAGE_PATH, "utf8"));

function parseVersion(value) {
  if (!/^\d+\.\d+\.\d+$/.test(value)) return null;
  return value.split(".").map(Number);
}

function compareVersion(a, b) {
  const av = parseVersion(a);
  const bv = parseVersion(b);
  if (!av || !bv) return null;
  for (let i = 0; i < 3; i += 1) {
    if (av[i] !== bv[i]) return av[i] - bv[i];
  }
  return 0;
}

function short(sha) {
  return String(sha || "").slice(0, 7);
}

function git(args, options = {}) {
  return spawnSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    ...options
  });
}

function gitText(args) {
  const result = git(args);
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} 失败：${(result.stderr || result.stdout || "").trim()}`);
  }
  return result.stdout.trim();
}

function localTagExists(tag) {
  return git(["rev-parse", "-q", "--verify", `refs/tags/${tag}`]).status === 0;
}

function remoteTagExists(remote, tag) {
  const result = git(["ls-remote", "--tags", remote, `refs/tags/${tag}`]);
  if (result.status !== 0) {
    throw new Error(`无法查询 ${remote} 的 tag ${tag}：${(result.stderr || result.stdout || "").trim()}`);
  }
  return Boolean(result.stdout.trim());
}

function worktreeClean() {
  const result = git(["status", "--porcelain", "--untracked-files=all"]);
  if (result.status !== 0) {
    throw new Error(`git status 失败：${(result.stderr || result.stdout || "").trim()}`);
  }
  return result.stdout.trim() === "";
}

function resolveChromiumEnv() {
  if (process.env.ONEKNIFE_CHROMIUM_PATH) return process.env.ONEKNIFE_CHROMIUM_PATH;
  if (existsSync("/opt/google/chrome/chrome")) return null;
  if (existsSync("/usr/local/bin/chromium")) return "/usr/local/bin/chromium";
  return null;
}

function requiredFiles() {
  const files = [
    "tools/release-all.mjs",
    "tools/release-mirror.mjs",
    "tools/deploy-instabox.sh",
    "tools/release-postship.mjs",
    "tools/check-three-end-version.mjs"
  ];
  if (!instaboxOnly) files.push("scripts/deploy-hf.py");
  return files;
}

function staticGuard() {
  const issues = [];
  if (!target) {
    issues.push("缺少目标版本；用法：npm run release:ship:full -- 0.10.73 --dry");
  } else {
    const cmp = compareVersion(target, version);
    if (cmp === null) issues.push(`目标版本 ${target} 不是 x.y.z`);
    else if (cmp <= 0) issues.push(`目标版本 ${target} 必须大于当前 VERSION ${version}`);
  }
  if (pkg.version !== version) {
    issues.push(`VERSION ${version} 与 package.json ${pkg.version} 不一致`);
  }
  if (existsSync(STATE_PATH)) {
    issues.push("存在未完成的 release/.all-state.json；先 --resume 或 npm run release:all -- --abort");
  }
  for (const file of requiredFiles()) {
    if (!existsSync(resolve(ROOT, file))) issues.push(`缺少脚本：${file}`);
  }
  const chromium = resolveChromiumEnv();
  if (process.platform === "linux" && !chromium && !process.env.ONEKNIFE_CHROMIUM_PATH) {
    issues.push("Linux 未找到 Chrome/Chromium；设置 ONEKNIFE_CHROMIUM_PATH");
  }
  return { issues, chromium };
}

function guardReal() {
  const issues = [];
  const { issues: staticIssues, chromium } = staticGuard();
  issues.push(...staticIssues);

  try {
    if (!worktreeClean()) {
      issues.push("工作区不干净（含未跟踪文件）；先提交或 stash");
    }
    const currentTag = `v${version}`;
    if (!localTagExists(currentTag)) {
      issues.push(`VERSION=${version} 但本地没有 tag ${currentTag}；版本与 tag 不一致`);
    } else if (git(["merge-base", "--is-ancestor", `refs/tags/${currentTag}`, "HEAD"]).status !== 0) {
      issues.push(`tag ${currentTag} 不是 HEAD 的祖先；版本与 tag 不一致`);
    }
    const targetTag = `v${target}`;
    if (localTagExists(targetTag)) {
      issues.push(`目标 tag ${targetTag} 已存在；拒绝重复发版`);
    }
    for (const remote of ["origin", "gitcode"]) {
      if (remoteTagExists(remote, targetTag)) {
        issues.push(`${remote} 已存在 ${targetTag}；拒绝重复发版`);
      }
    }
  } catch (error) {
    issues.push(error.message);
  }

  if (!instaboxOnly && !process.env.HF_TOKEN) {
    issues.push("缺少 HF_TOKEN，部署 HF 会失败；先设置写权限 token；只走 Instabox 可加 --channel instabox");
  }
  const instaboxRun = process.env.INSTABOX_RUN || INSTABOX_RUN_DEFAULT;
  if (!existsSync(instaboxRun)) {
    issues.push(`找不到 Instabox 辅助脚本 ${instaboxRun}；设置 INSTABOX_RUN`);
  }
  if (issues.length > 0) {
    console.error(`[ship-full] GUARD FAIL | ${issues.length} 个问题`);
    for (const issue of issues) console.error(`[ship-full]   - ${issue}`);
    process.exit(1);
  }
  console.log(`[ship-full] GUARD OK | 7/7 | chromium=${chromium || "系统默认"}`);
  return { chromium, instaboxRun };
}

function runStep(number, name, command, args, env = {}) {
  const shown = `${command} ${args.join(" ")}`;
  console.log(`[ship-full] ${number}/6 ${name} | ${shown}`);
  const started = Date.now();
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...env }
  });
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  if (result.error) {
    console.error(`[ship-full] ${number}/6 ${name} FAIL | ${result.error.message}`);
    throw new Error(`${name} 启动失败`);
  }
  if (result.status !== 0) {
    console.error(`[ship-full] ${number}/6 ${name} FAIL | exit ${result.status} | ${elapsed}s`);
    throw new Error(`${name} 退出码 ${result.status}`);
  }
  console.log(`[ship-full] ${number}/6 ${name} OK | ${elapsed}s`);
}

// Instabox 部署脚本要求 HEAD 是 origin/main 的祖先；GitHub 是 orphan 镜像。
// 只临时改本地 remote-tracking ref，绝不删、绝不 push；无论成功失败都恢复旧 sha。
let originMainBackup = null;
function restoreOriginMain() {
  if (originMainBackup === null) return;
  const result = git(["update-ref", "refs/remotes/origin/main", originMainBackup]);
  if (result.status === 0) {
    console.log(`[ship-full] origin/main 已恢复：${short(originMainBackup)}`);
  } else {
    console.error(`[ship-full] origin/main 恢复失败；旧值 ${originMainBackup}`);
  }
  originMainBackup = null;
}

process.on("exit", restoreOriginMain);
process.on("SIGINT", () => {
  restoreOriginMain();
  process.exit(130);
});
process.on("SIGTERM", () => {
  restoreOriginMain();
  process.exit(143);
});

function deployInstabox(instaboxRun, stepNumber = 4) {
  originMainBackup = gitText(["rev-parse", "--verify", "refs/remotes/origin/main"]);
  console.log(`[ship-full] origin/main 临时：${short(originMainBackup)} -> HEAD（只改本地 ref）`);
  const update = git(["update-ref", "refs/remotes/origin/main", "HEAD"], { stdio: "inherit" });
  if (update.status !== 0) {
    originMainBackup = null;
    throw new Error("无法临时更新 refs/remotes/origin/main");
  }
  try {
    runStep(stepNumber, "deploy-instabox", "bash", ["tools/deploy-instabox.sh"], {
      INSTABOX_RUN: instaboxRun
    });
  } finally {
    restoreOriginMain();
  }
}

function runCredsStep() {
  const prefix = instaboxOnly ? "1/6" : "0/6";
  const extra = instaboxOnly ? ["--channel", "instabox"] : [];
  console.log(`[ship-full] ${prefix} creds | npm run release:preflight:creds${instaboxOnly ? " -- --channel instabox" : ""}`);
  const result = spawnSync("npm", ["run", "release:preflight:creds", ...(extra.length ? ["--", ...extra] : [])], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env
  });
  if (result.status !== 0) {
    console.error(`[ship-full] ${prefix} creds FAIL | 缺项见上；拒绝进入发版`);
    if (!instaboxOnly) console.error("[ship-full] HF_TOKEN 配置步骤：docs/hf-token-runbook.md");
    process.exit(1);
  }
  console.log(`[ship-full] ${prefix} creds OK`);
}

if (dry) {
  const { issues, chromium } = staticGuard();
  if (issues.length > 0) {
    console.error(`[ship-full] DRY FAIL | ${issues.length} 个静态问题`);
    for (const issue of issues) console.error(`[ship-full]   - ${issue}`);
    process.exit(1);
  }
  console.log(`[ship-full] MODE dry | channel ${channel} | current ${version} | target ${target} | guard ${GUARD_COUNT} planned`);
  if (instaboxOnly) {
    console.log("[ship-full] 1/6 creds | would run npm run release:preflight:creds -- --channel instabox（仅查 Instabox/PUSH）");
    console.log("[ship-full] 2/6 guard | 静态检查：VERSION/package、state、脚本与环境；不检查 HF_TOKEN");
    console.log(`[ship-full] 3/6 release:all | would run npm run release:all -- ${target} --stop-after history`);
    console.log("[ship-full] 4/6 mirror | would run npm run release:mirror");
    console.log("[ship-full] 5/6 deploy-instabox | would run bash tools/deploy-instabox.sh（临时 origin/main=HEAD，finally 恢复）");
    console.log(
      `[ship-full] 6/6 postship-instabox | would run npm run release:postship -- --expect ${target} --channel instabox；npm run release:all -- --abort`
    );
    console.log(`[ship-full] chromium=${chromium || "系统默认"} | instabox=${process.env.INSTABOX_RUN || INSTABOX_RUN_DEFAULT}`);
    console.log("[ship-full] DRY PASS | steps 6 | channel instabox | needs-hf n | push-count 0");
  } else {
    console.log("[ship-full] 0/6 creds | would run npm run release:preflight:creds（仅 --go 执行）");
    console.log("[ship-full] 1/6 guard | 静态检查：VERSION/package、state、脚本与环境；工作区/tag/远端探针留到 --go");
    console.log(`[ship-full] 2/6 release:all | would run npm run release:all -- ${target} --stop-after history`);
    console.log("[ship-full] 3/6 mirror | would run npm run release:mirror");
    console.log("[ship-full] 4/6 deploy-instabox | would run bash tools/deploy-instabox.sh（临时 origin/main=HEAD，finally 恢复）");
    console.log("[ship-full] 5/6 deploy-hf | would run python3 scripts/deploy-hf.py（需要 HF_TOKEN）");
    console.log(
      `[ship-full] 6/6 postship | would run npm run release:postship -- --expect ${target}；npm run check:deploy-version -- --strict；npm run release:all -- --abort`
    );
    console.log(`[ship-full] chromium=${chromium || "系统默认"} | instabox=${process.env.INSTABOX_RUN || INSTABOX_RUN_DEFAULT}`);
    console.log(`[ship-full] DRY PASS | steps 6 | guard ${GUARD_COUNT} planned | push-count 0`);
  }
  process.exit(0);
}

const pre = staticGuard();
if (pre.issues.length > 0) {
  console.error(`[ship-full] PREFLIGHT FAIL | ${pre.issues.length} 个静态问题`);
  for (const issue of pre.issues) console.error(`[ship-full]   - ${issue}`);
  process.exit(1);
}
runCredsStep();
if (instaboxOnly) console.log("[ship-full] 2/6 guard | 工作区/tag/远端探针；不检查 HF_TOKEN");
const { chromium, instaboxRun } = guardReal();
const runEnv = {
  ...(chromium ? { ONEKNIFE_CHROMIUM_PATH: chromium } : {}),
  ...(instaboxOnly ? { ONEKNIFE_CHANNEL: "instabox" } : {})
};

try {
  console.log(`[ship-full] MODE go | channel ${channel} | current ${version} | target ${target} | guard ${GUARD_COUNT}/7`);
  if (instaboxOnly) {
    runStep(3, "release:all", "npm", ["run", "release:all", "--", target, "--stop-after", "history"], runEnv);
    runStep(4, "mirror", "npm", ["run", "release:mirror"]);
    deployInstabox(instaboxRun, 5);
    runStep(6, "postship-instabox", "npm", ["run", "release:postship", "--", "--expect", target, "--channel", "instabox"]);
  } else {
    runStep(2, "release:all", "npm", ["run", "release:all", "--", target, "--stop-after", "history"], runEnv);
    runStep(3, "mirror", "npm", ["run", "release:mirror"]);
    deployInstabox(instaboxRun);
    runStep(5, "deploy-hf", "python3", ["scripts/deploy-hf.py"]);
    runStep(6, "postship", "npm", ["run", "release:postship", "--", "--expect", target]);
    runStep(6, "three-end", "npm", ["run", "check:deploy-version", "--", "--strict"]);
  }

  // release:all 用 --stop-after history 会留下 state；整条链成功后才清理，失败时保留便于诊断。
  const cleanup = spawnSync("npm", ["run", "release:all", "--", "--abort"], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...runEnv }
  });
  if (cleanup.status !== 0) {
    throw new Error("release:all --abort 失败，state 未清理");
  }

  const next = instaboxOnly
    ? `npm run release:postship -- --expect ${target} --channel instabox`
    : `npm run release:postship -- --expect ${target}`;
  console.log(
    `[ship-full] ALL OK | ${version} -> ${target} | steps 6 | channel ${channel} | guard ${GUARD_COUNT}/7 | needs-hf ${instaboxOnly ? "n" : "y"} | next ${next}`
  );
} catch (error) {
  restoreOriginMain();
  console.error(`[ship-full] FULL FAIL | ${error.message}`);
  process.exit(1);
}
