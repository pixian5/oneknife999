#!/usr/bin/env node
// 0.11.30：一次跑完所有 test:ui* 脚本的套件运行器。
// 背景：UI 回归散在 40+ 个 npm 脚本里，此前每轮只跑 test:ui 单条，其余长期没人执行；
// 而且它们依赖本地静态服务与可用的 Chromium，环境一缺就整批跳过。这里统一：
//   1) 起服务（已有 4174 就直接用，结束时只关自己起的那个）
//   2) 挑浏览器（system Chrome → PATH 里的 chromium → Playwright 自带）
//   3) 串行执行、单条超时、失败保留日志、最后汇总
// 0.11.30 起失败必须可考古：任何一次失败的尝试都落盘完整 stdout/stderr（不再只打印末尾 12 行）；
// 加 --keep 时另开 tests/failure-artifacts.cjs 的采集（整页截图 + 页面 console + pageerror）。
// 这两类「首次失败现场」正是重试后通过（FLAKY）时最容易被丢掉的证据。
// 用法：
//   node tools/ui-suite.mjs                  跑全部
//   node tools/ui-suite.mjs --list           只列脚本
//   node tools/ui-suite.mjs --only=abyss     只跑名字含 abyss 的（可多次）
//   node tools/ui-suite.mjs --timeout=300    单条超时秒数（默认 240）
//   node tools/ui-suite.mjs --retries=0      关闭失败重试（默认 1 次）
//   node tools/ui-suite.mjs --repeat=6       整套重复 6 遍（抓偶发用，配合 --only）
//   node tools/ui-suite.mjs --keep           每个尝试都采集截图/console（排查偶发用）
//   node tools/ui-suite.mjs --artifacts=DIR  覆盖取证根目录（默认 .test-artifacts/ui-suite/<时间戳>）
//   node tools/ui-suite.mjs --json           末尾追加一行 JSON 汇总
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkServerVersion } from "./server-version-check.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
// 本地版本：`VERSION` 文件是唯一事实源（release:bump 会同步到 package.json / sw 等）。
function localVersion() {
  try {
    return readFileSync(join(ROOT, "VERSION"), "utf8").trim();
  } catch {
    return "";
  }
}

const PORT = 4174;
const BASE = `http://127.0.0.1:${PORT}/`;
const args = process.argv.slice(2);
const only = args.filter((arg) => arg.startsWith("--only=")).map((arg) => arg.slice("--only=".length));
const timeoutArg = args.find((arg) => arg.startsWith("--timeout="));
const timeoutMs = (Number(timeoutArg?.slice("--timeout=".length)) || 240) * 1000;
// 首屏懒包与地图包都靠 waitForFunction 等，整套连跑时偶发首次导航没挂上桥；
// 默认失败重试一次，重试通过记为 FLAKY（仍可见，但不判整批失败）。
const retryArg = args.find((arg) => arg.startsWith("--retries="));
const retryValue = Number(retryArg?.slice("--retries=".length));
// 注意 `Number("0") || 1` 会把显式的 --retries=0 吃成 1，排查偶发时就不能「失败即失败」了。
const retries = retryArg && Number.isFinite(retryValue) ? Math.max(0, Math.trunc(retryValue)) : 1;
const repeatArg = args.find((arg) => arg.startsWith("--repeat="));
const repeat = Math.max(1, Number(repeatArg?.slice("--repeat=".length)) || 1);
const keep = args.includes("--keep");
const artifactsArg = args.find((arg) => arg.startsWith("--artifacts="));
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "").replace("T", "-");
const artifactsDir = resolve(artifactsArg ? artifactsArg.slice("--artifacts=".length) : join(ROOT, ".test-artifacts", "ui-suite", stamp));
const json = args.includes("--json");
const listOnly = args.includes("--list");

const scripts = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")).scripts || {};
const names = Object.keys(scripts)
  .filter((name) => name === "test:ui" || name.startsWith("test:ui:"))
  .filter((name) => name !== "test:ui:all") // 运行器自己不能进列表，否则递归
  .filter((name) => !only.length || only.some((keyword) => name.includes(keyword)));

if (!names.length) {
  console.error(`[ui-suite] 没有匹配的 test:ui 脚本${only.length ? `（--only=${only.join(",")}）` : ""}`);
  process.exit(1);
}
if (listOnly) {
  for (const name of names) console.log(name);
  process.exit(0);
}

// 浏览器：默认 system Chrome；容器里通常没有，就退回 PATH 里的 chromium。
function resolveBrowserEnv() {
  const env = { ...process.env };
  if (env.ONEKNIFE_CHROMIUM_PATH) return { env, source: `ONEKNIFE_CHROMIUM_PATH=${env.ONEKNIFE_CHROMIUM_PATH}` };
  if (env.ONEKNIFE_CHANNEL) return { env, source: `ONEKNIFE_CHANNEL=${env.ONEKNIFE_CHANNEL}` };
  if (existsSync("/opt/google/chrome/chrome")) return { env, source: "system chrome" };
  const found = spawnSync("which", ["chromium"], { encoding: "utf8" });
  const file = found.status === 0 ? found.stdout.trim() : "";
  if (file) {
    env.ONEKNIFE_CHROMIUM_PATH = file;
    return { env, source: `chromium ${file}` };
  }
  return { env, source: "playwright bundled" };
}

async function serverAlive() {
  try {
    const res = await fetch(BASE, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await serverAlive()) {
    // 0.11.125：复用前确认版本，避免拿旧进程/别的 checkout 当被测站点。
    const verdict = await checkServerVersion({ baseUrl: BASE, localVersion: localVersion() });
    if (verdict.status === "mismatch") console.warn(`[ui-suite] 警告：${verdict.message}`);
    else if (verdict.status === "unknown") console.warn(`[ui-suite] 提示：无法读取服务端 /VERSION（${verdict.reason}），跳过版本核对`);
    return null;
  }
  const child = spawn("python3", ["tools/serve_static.py", String(PORT), "game"], {
    cwd: ROOT,
    detached: true,
    stdio: "ignore"
  });
  child.unref();
  for (let i = 0; i < 40; i += 1) {
    await new Promise((done) => setTimeout(done, 250));
    if (await serverAlive()) return child;
  }
  throw new Error(`静态服务未在 10s 内就绪：${BASE}`);
}

function tail(text, lines = 12) {
  const rows = String(text || "")
    .trimEnd()
    .split("\n");
  return rows.slice(-lines).join("\n");
}

function safeName(value) {
  return String(value || "ui-test").replace(/[^a-zA-Z0-9._-]+/g, "-");
}

// 每次尝试一份独立目录：重试不能覆盖首次失败的现场。
function attemptArtifactDir(index, name, round, attempt) {
  return join(artifactsDir, `${String(index).padStart(2, "0")}-${safeName(name)}-r${round}a${attempt}`);
}

const { env, source } = resolveBrowserEnv();
console.log(
  `[ui-suite] ${names.length} 条 · 重复 ${repeat} 遍 · 浏览器 ${source} · 单条超时 ${timeoutMs / 1000}s${keep ? " · 采集截图" : ""}`
);
let server = null;
try {
  server = await ensureServer();
} catch (error) {
  console.error(`[ui-suite] ${error.message}`);
  process.exit(1);
}
if (server) console.log(`[ui-suite] 已启动静态服务 ${BASE}（结束后关闭）`);

// 用独立进程组跑每条用例：失败/超时时按组收尸。
// 原来的 spawnSync 超时只杀 npm 自己，Playwright 拉起的 chromium 会变成孤儿常驻；
// 一套 45 条跑下来越跑越慢（4GB / 2 核容器里尤其明显），后段用例就更容易超时。
function reap(pid, signal = "SIGKILL") {
  if (!pid) return;
  try {
    process.kill(-pid, signal);
  } catch {
    // 进程组已退出
  }
}

function runAttempt(name, attemptEnv) {
  return new Promise((done) => {
    const child = spawn("npm", ["run", name], {
      cwd: ROOT,
      env: attemptEnv,
      detached: true, // 让 npm 成为进程组长，-pid 就是整组（npm + node + chromium）
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    let timer = null;
    const finish = (status, signal) => {
      if (timer) clearTimeout(timer);
      reap(child.pid);
      done({ status, signal, stdout, stderr });
    };
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      stderr += `\n${error}`;
    });
    child.on("close", (status, signal) => finish(status, signal));
    timer = setTimeout(() => {
      stderr += `\n[ui-suite] 超时 ${timeoutMs}ms，整个进程组终止\n`;
      reap(child.pid);
    }, timeoutMs);
  });
}

const results = [];
const suiteStartedAt = Date.now();
// 0.11.483：可选并行。串行跑 147 条约 1315s，其中每条约 1–2s 花在 node 启动 + chromium 冷启，
// 2 核机器上开 2 个 worker 能把这段开销重叠掉。默认仍 1（保守），因为 60fps / 首帧 / longtask
// 这类用例量的是真实渲染节奏，并行会互相抢核。
const workersArg = args.find((arg) => arg.startsWith("--workers="));
// 0.11.484：默认并行 2（实测 147 条墙钟 1315s → 约 960s），但「量真实渲染节奏」的用例放进串行巷：
// 它们要独占 CPU 才有意义（首帧骨架、首屏绘制、时间线、布局几何、面板滚动、读档启动、长任务门禁）。
// 串行巷逐条先跑完，再开并行池——这样并行池永远不会和它们抢核。
const SERIAL_LANE = [
  "test:ui:first-frame-skeleton",
  "test:ui:boot-paint",
  "test:ui:timeline",
  "test:ui:layout",
  "test:ui:panel-scroll",
  "test:ui:real-save-boot",
  "test:ui:boot-first-paint",
  "test:ui:longtask"
];
const isSerialLane = (name) => SERIAL_LANE.some((pattern) => name === pattern || name.startsWith(pattern));
// 0.11.484 起默认 2（两次 147/147 实测墙钟 960s / 759s，远快于串行 1315s）；要纯串行用 --workers=1。
const DEFAULT_WORKERS = 2;
const workers = Math.min(4, Math.max(1, Math.round(Number(workersArg?.slice("--workers=".length)) || DEFAULT_WORKERS)));
if (workers > 1) console.log(`[ui-suite] 并行 ${workers} 个 worker · 串行巷 ${SERIAL_LANE.length} 组先独占跑（CPU 敏感用例）`);

async function runOne(index, name, round) {
  {
    let attempts = 0;
    let run = null;
    let seconds = 0;
    let lastLogPath = null;
    while (attempts <= retries) {
      attempts += 1;
      const startedAt = Date.now();
      const attemptEnv = { ...env };
      if (keep) {
        attemptEnv.ONEKNIFE_CAPTURE_ARTIFACTS = "1";
        attemptEnv.ONEKNIFE_TEST_NAME = name;
        attemptEnv.ONEKNIFE_ARTIFACT_DIR = attemptArtifactDir(index + 1, name, round, attempts);
      }
      run = await runAttempt(name, attemptEnv);
      seconds += Math.round((Date.now() - startedAt) / 100) / 10;
      // 不管成败都留档：FLAKY 的首跑输出此前是直接丢掉的，等于把唯一现场扔了。
      if (run.status !== 0 || keep) {
        const logDir = join(artifactsDir, "logs");
        mkdirSync(logDir, { recursive: true });
        lastLogPath = join(logDir, `${String(index).padStart(2, "0")}-${safeName(name)}-r${round}a${attempts}.log`);
        const header = [
          `test: ${name}`,
          `round: ${round}/${repeat}`,
          `attempt: ${attempts}/${retries + 1}`,
          `exit: ${run.status}${run.signal ? ` signal=${run.signal}` : ""}`,
          `seconds: ${seconds}`,
          `timeout: ${timeoutMs}ms`,
          `browser: ${source}`,
          `at: ${new Date().toISOString()}`,
          ""
        ].join("\n");
        writeFileSync(lastLogPath, `${header}${run.stdout || ""}${run.stderr || ""}`);
      }
      if (run.status === 0) break;
    }
    const ok = run.status === 0;
    const flaky = ok && attempts > 1;
    const output = `${run.stdout || ""}${run.stderr || ""}`;
    results.push({ name, ok, flaky, attempts, seconds, output, round, logPath: lastLogPath });
    const label = ok ? (flaky ? "FLAKY" : "PASS") : "FAIL";
    console.log(
      `${label} ${round > 1 ? `R${round} ` : ""}${String(index + 1).padStart(2, "0")}/${names.length} ${name} ${seconds}s${
        flaky ? `（重试 ${attempts - 1} 次后通过）` : ""
      }${lastLogPath ? ` · ${lastLogPath}` : ""}`
    );
    if (!ok) console.log(tail(output));
  }
}

for (let round = 1; round <= repeat; round += 1) {
  // 先跑串行巷（独占机器），再开并行池跑其余。
  const laneIdx = names.map((name, index) => ({ name, index })).filter(({ name }) => workers > 1 && isSerialLane(name));
  const poolIdx = names.map((name, index) => ({ name, index })).filter(({ name }) => workers === 1 || !isSerialLane(name));
  if (workers > 1 && laneIdx.length) console.log(`[ui-suite] 串行巷 ${laneIdx.length} 条：${laneIdx.map((x) => x.name).join("、")}`);
  for (const { name, index } of laneIdx) await runOne(index, name, round);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, workers) }, async () => {
      for (;;) {
        const slot = cursor;
        cursor += 1;
        if (slot >= poolIdx.length) return;
        const { name, index } = poolIdx[slot];
        await runOne(index, name, round);
      }
    })
  );
}

const failed = results.filter((item) => !item.ok);
const flaky = results.filter((item) => item.flaky);
const sumSeconds = Math.round(results.reduce((sum, item) => sum + item.seconds, 0));
const wallSeconds = Math.round((Date.now() - suiteStartedAt) / 1000);
console.log(
  `\n[ui-suite] 通过 ${results.length - failed.length}/${results.length}，用时 ${sumSeconds}s${
    workers > 1 ? `（墙钟 ${wallSeconds}s，${workers} workers 并行，单条耗时含互相抢占）` : `（墙钟 ${wallSeconds}s）`
  }`
);
if (flaky.length) console.log(`[ui-suite] 重试后通过（首跑失败）：${flaky.map((item) => item.name).join("、")}`);
if (failed.length) console.log(`[ui-suite] 失败：${failed.map((item) => item.name).join("、")}`);
const logged = results.filter((item) => item.logPath);
if (logged.length) console.log(`[ui-suite] 失败/采集日志 ${logged.length} 份：${artifactsDir}`);
if (json)
  console.log(
    `[ui-suite:json] ${JSON.stringify(
      results.map(({ name, ok, flaky: retried, attempts, seconds, round, logPath }) => ({
        name,
        round,
        ok,
        flaky: retried,
        attempts,
        seconds,
        logPath
      }))
    )}`
  );

if (server) {
  try {
    process.kill(-server.pid);
  } catch {
    // 服务可能已被外部回收，忽略。
  }
}
process.exit(failed.length ? 1 : 0);
