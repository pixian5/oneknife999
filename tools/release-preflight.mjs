#!/usr/bin/env node
// 发版前一键验收：syntax/lint → 三端版本 → 首屏字节预算 → UI smoke（可用 --skip-ui 跳过）。
// 三端默认方向性检查（本地可领先线上，待部署）；--strict-three-end 要求三端严格相等。
// 设计约束：
//   1) 子步骤串行，任一失败立即停止；子进程输出原样继承，便于看现场。
//   2) 成功只打印一行汇总；失败只打印 RELEASE PREFLIGHT FAIL: <步骤> 并 exit 1。
//   3) UI 默认自起临时静态服务（ONEKNIFE_URL 已设置时直接复用），退出时清理。
//   4) 预算检查读取当前 game/ 构建产物；发版前应先完成构建。
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const args = process.argv.slice(2);
const unknown = args.filter((arg) => !["--skip-ui", "--strict-three-end"].includes(arg));
if (unknown.length > 0) {
  console.error(`RELEASE PREFLIGHT FAIL: args（未知参数：${unknown.join(" ")}）`);
  process.exit(1);
}
const skipUi = args.includes("--skip-ui");
const strictThreeEnd = args.includes("--strict-three-end");

function seconds(value) {
  return `${(value / 1000).toFixed(1)}s`;
}

function run(command, commandArgs, env = process.env) {
  return new Promise((resolve) => {
    const child = spawn(command, commandArgs, { cwd: ROOT, env, stdio: "inherit" });
    child.on("error", (error) => {
      console.error(`[release-preflight] 启动失败：${command} ${error.message}`);
      resolve(1);
    });
    child.on("close", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

async function runStep(name, commands) {
  const started = performance.now();
  for (const command of commands) {
    const code = await run(command.command, command.args, command.env);
    if (code !== 0) return { ok: false, name, elapsed: performance.now() - started };
  }
  return { ok: true, name, elapsed: performance.now() - started };
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, child, timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (child.exitCode !== null) throw new Error(`静态服务提前退出：${child.exitCode}`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {
      // 服务尚未就绪，继续等。
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`静态服务 ${timeoutMs}ms 内未就绪：${url}`);
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([new Promise((resolve) => child.once("exit", resolve)), new Promise((resolve) => setTimeout(resolve, 2000))]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

async function startUiServer() {
  if (process.env.ONEKNIFE_URL) {
    return { url: process.env.ONEKNIFE_URL, child: null };
  }
  const port = await getFreePort();
  if (!port) throw new Error("找不到空闲端口");
  const child = spawn("python3", ["tools/serve_static.py", String(port), "game"], {
    cwd: ROOT,
    env: process.env,
    stdio: ["ignore", "ignore", "ignore"]
  });
  const url = `http://127.0.0.1:${port}/?e2e=1`;
  try {
    await waitForServer(`http://127.0.0.1:${port}/`, child);
  } catch (error) {
    await stopServer(child);
    throw error;
  }
  return { url, child };
}

const syntax = await runStep("syntax/lint", [
  { command: NPM, args: ["run", "check"] },
  { command: NPM, args: ["run", "format:check"] }
]);
if (!syntax.ok) {
  console.error("RELEASE PREFLIGHT FAIL: syntax/lint");
  process.exit(1);
}

const threeEndArgs = ["run", "check:deploy-version"];
if (strictThreeEnd) threeEndArgs.push("--", "--strict");
const threeEnd = await runStep("three-end", [{ command: NPM, args: threeEndArgs }]);
if (!threeEnd.ok) {
  console.error("RELEASE PREFLIGHT FAIL: three-end");
  process.exit(1);
}

const budget = await runStep("budget", [{ command: NPM, args: ["run", "check:boot-budget"] }]);
if (!budget.ok) {
  console.error("RELEASE PREFLIGHT FAIL: budget");
  process.exit(1);
}

// 0.11.443：深层档位梯度的两套正式口径都要过。
//   ① 默认（站射程只普攻）= 主力打法；② ENGAGE=0.5（一半时间贴脸）= 真实玩家的混合打法。
// 100% 贴脸（`deep:band:bound`）是病态上界，只作观察，不进闸门（它必然在低档更狠，说明的是补偿设计而非难度）。
const deepBand = await runStep("deep-band", [
  { command: NPM, args: ["run", "deep:band"] },
  { command: NPM, args: ["run", "deep:band:mix"] }
]);
if (!deepBand.ok) {
  console.error("RELEASE PREFLIGHT FAIL: deep-band");
  process.exit(1);
}

let ui = { ok: true, elapsed: 0 };
let server = null;
let uiFailure = null;
if (!skipUi) {
  try {
    const started = performance.now();
    server = await startUiServer();
    const code = await run(NPM, ["run", "test:ui"], { ...process.env, ONEKNIFE_URL: server.url });
    ui = { ok: code === 0, elapsed: performance.now() - started };
    if (!ui.ok) uiFailure = "ui";
  } catch (error) {
    uiFailure = `ui（${error.message}）`;
  } finally {
    await stopServer(server?.child);
  }
  if (uiFailure) {
    console.error(`RELEASE PREFLIGHT FAIL: ${uiFailure}`);
    process.exit(1);
  }
}

const parts = [
  `syntax/lint ${seconds(syntax.elapsed)}`,
  `three-end${strictThreeEnd ? "(strict)" : ""} ${seconds(threeEnd.elapsed)}`,
  `budget ${seconds(budget.elapsed)}`,
  skipUi ? "ui skipped" : `ui ${seconds(ui.elapsed)}`
];
console.log(`RELEASE PREFLIGHT OK | ${parts.join(" | ")}`);
