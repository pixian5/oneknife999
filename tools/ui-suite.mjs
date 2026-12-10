#!/usr/bin/env node
// 0.11.29：一次跑完所有 test:ui* 脚本的套件运行器。
// 背景：UI 回归散在 40+ 个 npm 脚本里，此前每轮只跑 test:ui 单条，其余长期没人执行；
// 而且它们依赖本地静态服务与可用的 Chromium，环境一缺就整批跳过。这里统一：
//   1) 起服务（已有 4174 就直接用，结束时只关自己起的那个）
//   2) 挑浏览器（system Chrome → PATH 里的 chromium → Playwright 自带）
//   3) 串行执行、单条超时、失败保留末尾日志、最后汇总
// 用法：
//   node tools/ui-suite.mjs                  跑全部
//   node tools/ui-suite.mjs --list           只列脚本
//   node tools/ui-suite.mjs --only=abyss     只跑名字含 abyss 的（可多次）
//   node tools/ui-suite.mjs --timeout=300    单条超时秒数（默认 240）
//   node tools/ui-suite.mjs --json           末尾追加一行 JSON 汇总
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = 4174;
const BASE = `http://127.0.0.1:${PORT}/`;
const args = process.argv.slice(2);
const only = args.filter((arg) => arg.startsWith("--only=")).map((arg) => arg.slice("--only=".length));
const timeoutArg = args.find((arg) => arg.startsWith("--timeout="));
const timeoutMs = (Number(timeoutArg?.slice("--timeout=".length)) || 240) * 1000;
// 首屏懒包与地图包都靠 waitForFunction 等，整套连跑时偶发首次导航没挂上桥；
// 默认失败重试一次，重试通过记为 FLAKY（仍可见，但不判整批失败）。
const retryArg = args.find((arg) => arg.startsWith("--retries="));
const retries = Math.max(0, Number(retryArg?.slice("--retries=".length)) || 1);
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
  if (await serverAlive()) return null;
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

const { env, source } = resolveBrowserEnv();
console.log(`[ui-suite] ${names.length} 条 · 浏览器 ${source} · 单条超时 ${timeoutMs / 1000}s`);
let server = null;
try {
  server = await ensureServer();
} catch (error) {
  console.error(`[ui-suite] ${error.message}`);
  process.exit(1);
}
if (server) console.log(`[ui-suite] 已启动静态服务 ${BASE}（结束后关闭）`);

const results = [];
for (const [index, name] of names.entries()) {
  let attempts = 0;
  let run = null;
  let seconds = 0;
  while (attempts <= retries) {
    attempts += 1;
    const startedAt = Date.now();
    run = spawnSync("npm", ["run", name], { cwd: ROOT, env, encoding: "utf8", timeout: timeoutMs });
    seconds += Math.round((Date.now() - startedAt) / 100) / 10;
    if (run.status === 0) break;
  }
  const ok = run.status === 0;
  const flaky = ok && attempts > 1;
  const output = `${run.stdout || ""}${run.stderr || ""}`;
  results.push({ name, ok, flaky, attempts, seconds, output });
  const label = ok ? (flaky ? "FLAKY" : "PASS") : "FAIL";
  console.log(
    `${label} ${String(index + 1).padStart(2, "0")}/${names.length} ${name} ${seconds}s${flaky ? `（重试 ${attempts - 1} 次后通过）` : ""}`
  );
  if (!ok) console.log(tail(output));
}

const failed = results.filter((item) => !item.ok);
const flaky = results.filter((item) => item.flaky);
console.log(
  `\n[ui-suite] 通过 ${results.length - failed.length}/${results.length}，用时 ${Math.round(results.reduce((sum, item) => sum + item.seconds, 0))}s`
);
if (flaky.length) console.log(`[ui-suite] 重试后通过（首跑失败）：${flaky.map((item) => item.name).join("、")}`);
if (failed.length) console.log(`[ui-suite] 失败：${failed.map((item) => item.name).join("、")}`);
if (json)
  console.log(
    `[ui-suite:json] ${JSON.stringify(results.map(({ name, ok, flaky: retried, attempts, seconds }) => ({ name, ok, flaky: retried, attempts, seconds })))}`
  );

if (server) {
  try {
    process.kill(-server.pid);
  } catch {
    // 服务可能已被外部回收，忽略。
  }
}
process.exit(failed.length ? 1 : 0);
