#!/usr/bin/env node
// 0.11.75：挂机稳定性探针（不进 CI，发布前手动跑一次）。
// 目的：长时间刷怪时确认三件事——①JS 堆不涨 ②DOM 节点数不涨 ③没有 pageerror / 请求失败。
// 用法：
//   python3 tools/serve_static.py 4174 game &      # 先起静态服务
//   ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium node tools/soak-probe.mjs --minutes=6
// 输出：dist/soak-<时间戳>.json（每次采样一行）+ 终端摘要。判定阈值写死在这里，方便和下一轮对比。
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { browserLaunchOptions } from "../tests/browser-options.cjs";

const args = process.argv.slice(2);
const minutes = Number(args.find((a) => a.startsWith("--minutes="))?.split("=")[1] || 6);
const intervalSec = 30;
const url = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1&fast=1";
const HEAP_GROWTH_LIMIT_MB = 5; // 6 分钟内容忍的堆增长
const NODE_GROWTH_LIMIT = 40;

const browser = await chromium.launch(browserLaunchOptions());
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
const failed = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("requestfailed", (request) => failed.push(`${request.url()} ${request.failure()?.errorText}`));

await page.goto(url, { waitUntil: "domcontentloaded" });
await page.locator('[data-class="warrior"]').click();
await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.player, null, { timeout: 20000 });
// 先热身 60s：首屏懒包、掉落表、日志面板都在前 1 分钟才补齐（实测节点 471→496），
// 热身完再取基线，否则会把「一次性的初始化」当成泄漏。
await page.waitForTimeout(60000);

const sample = () =>
  page.evaluate(() => ({
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
    nodes: document.querySelectorAll("*").length,
    logEntries: document.querySelector("#eventLog")?.children.length ?? null,
    floats: document.querySelectorAll(".float-text").length,
    level: window.__ONEKNIFE_E2E__?.snapshot?.()?.player?.level ?? null
  }));

const rows = [];
const rounds = Math.floor((minutes * 60) / intervalSec);
rows.push({ t: 0, ...(await sample()) });
for (let i = 1; i <= rounds; i += 1) {
  await page.keyboard.press("x"); // 持续普攻，逼出掉落/日志/飘字
  await page.waitForTimeout(intervalSec * 1000);
  rows.push({ t: i * intervalSec, ...(await sample()) });
}
await browser.close();

const first = rows[0];
const last = rows.at(-1);
const heapGrowth = last.heapMB - first.heapMB;
const nodeGrowth = last.nodes - first.nodes;
const problems = [];
if (heapGrowth > HEAP_GROWTH_LIMIT_MB) problems.push(`堆增长 ${heapGrowth}MB > ${HEAP_GROWTH_LIMIT_MB}MB`);
if (nodeGrowth > NODE_GROWTH_LIMIT) problems.push(`DOM 节点增长 ${nodeGrowth} > ${NODE_GROWTH_LIMIT}`);
if (errors.length) problems.push(`pageerror ${errors.length} 条`);
if (failed.length) problems.push(`请求失败 ${failed.length} 条`);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
mkdirSync("dist", { recursive: true });
const report = { url, minutes, intervalSec, rows, errors, failed, problems, ok: problems.length === 0 };
writeFileSync(`dist/soak-${stamp}.json`, `${JSON.stringify(report, null, 2)}\n`);
console.log(
  `[soak] ${minutes} 分钟 ${rows.length} 次采样：堆 ${first.heapMB}→${last.heapMB}MB（Δ${heapGrowth}），节点 ${first.nodes}→${last.nodes}（Δ${nodeGrowth}），` +
    `pageerror ${errors.length}，请求失败 ${failed.length} → ${report.ok ? "PASS" : `FAIL：${problems.join("；")}`}`
);
process.exitCode = report.ok ? 0 : 1;
