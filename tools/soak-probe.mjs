#!/usr/bin/env node
// 0.11.75：挂机稳定性探针（不进 CI，发布前手动跑一次）。
// 目的：长时间刷怪时确认三件事——①JS 堆不涨 ②DOM 节点数不涨 ③没有 pageerror / 请求失败。
// 用法：
//   python3 tools/serve_static.py 4174 game &      # 先起静态服务
//   ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium node tools/soak-probe.mjs --minutes=6
// 输出：dist/soak-<时间戳>.json（每次采样一行）+ 终端摘要。判定阈值写死在这里，方便和下一轮对比。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { browserLaunchOptions } from "../tests/browser-options.cjs";

const args = process.argv.slice(2);
const minutes = Number(args.find((a) => a.startsWith("--minutes="))?.split("=")[1] || 6);
// 0.11.76：支持深层挂机。主城挂机只压「掉落/日志/飘字」，深层还会持续压「危害生成、装备缓存、祝福叠层、
// 余波对象」，泄漏只会出现在这一档，所以两条线都要量。
const mode = args.find((a) => a.startsWith("--mode="))?.split("=")[1] || "campaign";
const floor = Number(args.find((a) => a.startsWith("--floor="))?.split("=")[1] || 120);
// --descend：清层后自动按 T 下楼。深层真正的泄漏风险在「换层」——每层都要重建实体数组、
// 危害池、地图底图与目标卡，只在一层站着不动，节点不动说明不了什么。
const descend = args.includes("--descend");
const intervalSec = 30;
const url = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1&fast=1";
const HEAP_GROWTH_LIMIT_MB = 5; // 6 分钟内容忍的堆增长
const NODE_GROWTH_LIMIT = 40;

const browser = await chromium.launch(browserLaunchOptions());
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
const page = await context.newPage();
const errors = [];
const failed = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("requestfailed", (request) => failed.push(`${request.url()} ${request.failure()?.errorText}`));

if (mode === "abyss") {
  const save = JSON.parse(readFileSync("saves/taoist-100-complete.json", "utf8"));
  save.currentMapId = `abyss-F${floor}`;
  save.abyssFloor = floor;
  save.abyssBest = Math.max(floor, Number(save.abyssBest) || 0);
  save.player.x = 480;
  save.player.y = 780;
  save.abyssRun = { seed: 20261214, blessings: [] };
  save.mapProgress = save.mapProgress || {};
  save.mapProgress[`abyss-F${floor}`] = { kills: 0, need: 999, bossDefeated: false, completed: false };
  await context.addInitScript(
    ({ key, seed }) => {
      if (sessionStorage.getItem("__soakSeeded")) return;
      localStorage.setItem(key, JSON.stringify(seed));
      sessionStorage.setItem("__soakSeeded", "1");
    },
    { key: "oneknife999-prototype-save-v4", seed: save }
  );
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction((f) => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === `abyss-F${f}`, floor, { timeout: 20000 });
  await page.bringToFront();
  await page.waitForTimeout(250);
  await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.renderAll());
} else {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator('[data-class="warrior"]').click();
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.player, null, { timeout: 20000 });
}
// 先热身 60s：首屏懒包、掉落表、日志面板都在前 1 分钟才补齐（实测节点 471→496），
// 热身完再取基线，否则会把「一次性的初始化」当成泄漏。
await page.waitForTimeout(60000);

const sample = () =>
  page.evaluate(() => ({
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
    nodes: document.querySelectorAll("*").length,
    logEntries: document.querySelector("#eventLog")?.children.length ?? null,
    floats: document.querySelectorAll(".float-text").length,
    level: window.__ONEKNIFE_E2E__?.snapshot?.()?.player?.level ?? null,
    abyssFloor: window.__ONEKNIFE_E2E__?.testApi?.state?.()?.abyssFloor ?? 0,
    hp: Math.round(window.__ONEKNIFE_E2E__?.testApi?.state?.()?.player?.hp ?? 0),
    alive: window.__ONEKNIFE_E2E__.testApi.state().entities.filter((e) => e.alive && !e.friendly && !e.npc).length,
    kills: (() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      return st.mapProgress?.[st.currentMapId]?.kills ?? null;
    })()
  }));

const rows = [];
const rounds = Math.floor((minutes * 60) / intervalSec);
rows.push({ t: 0, ...(await sample()) });
// 每 2 秒动作一次：普攻打怪 + 交替左右走位。只在采样点按一下的话，深层怪离得远、
// 30 秒才出一次手，采样全程是「站着不动」，节点不动只是因为什么都没发生——那不是稳定性证据。
const keys = ["x", "x", "ArrowLeft", "x", "ArrowRight"];
let keyIndex = 0;
let descended = 0;
for (let i = 1; i <= rounds; i += 1) {
  for (let tick = 0; tick < intervalSec; tick += 2) {
    await page.keyboard.press(keys[keyIndex++ % keys.length]);
    await page.waitForTimeout(2000);
    if (descend) {
      // 清层会先弹深层祝福三选一（`#abyssBlessingModal`，打开即暂停）：不选卡就永远停在原层，
      // 按 T 也无效。所以顺序是「选卡（键盘 1）→ 再按 T 下楼」。
      const before = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().abyssFloor);
      const modalOpen = await page.evaluate(() => {
        const modal = document.querySelector("#abyssBlessingModal");
        return Boolean(modal && !modal.classList.contains("hidden") && getComputedStyle(modal).display !== "none");
      });
      if (modalOpen) {
        await page.keyboard.press("1");
        await page.waitForTimeout(500);
      }
      const info = await page.evaluate(() => {
        const api = window.__ONEKNIFE_E2E__;
        const st = api.testApi.state();
        const progress = st.mapProgress?.[st.currentMapId];
        const enemies = st.entities.filter((e) => e.alive && !e.friendly && !e.npc && !e.boss).length;
        return { completed: Boolean(progress?.completed), kills: progress?.kills ?? 0, need: progress?.need ?? 0, enemies };
      });
      if (info.completed) {
        await page.keyboard.press("t");
        await page.waitForTimeout(1200);
        const after = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().abyssFloor);
        if (after > before) descended += 1;
      } else if (info.kills >= info.need && info.enemies === 0) {
        // 普通怪按真实手感打；只剩首领/回响时用 e2e 的 strike 处决（99999 才够，深层怪血厚，
        // 999 那一档连皮都擦不破——实测 kills 卡在 need 不动）。
        await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const st = api.testApi.state();
          for (const e of st.entities.filter((x) => x.alive && !x.friendly && !x.npc)) api.strike(e.id, 99999);
        });
        await page.waitForTimeout(700);
      }
    }
  }
  rows.push({ t: i * intervalSec, ...(await sample()) });
}
await browser.close();

const first = rows[0];
const last = rows.at(-1);
// kills 是「本层进度」，换层就归零，直接拿末值减首值会永远为 0。按换层边界分段累加才是总击杀。
const totalKills = rows.reduce((sum, row, index) => {
  const prev = rows[index - 1];
  const next = rows[index + 1];
  if (!prev) return sum + (row.kills ?? 0);
  if (next && next.abyssFloor !== row.abyssFloor) return sum + (row.kills ?? 0);
  return sum;
}, 0);
const heapGrowth = last.heapMB - first.heapMB;
const nodeGrowth = last.nodes - first.nodes;
const problems = [];
if (heapGrowth > HEAP_GROWTH_LIMIT_MB) problems.push(`堆增长 ${heapGrowth}MB > ${HEAP_GROWTH_LIMIT_MB}MB`);
if (nodeGrowth > NODE_GROWTH_LIMIT) problems.push(`DOM 节点增长 ${nodeGrowth} > ${NODE_GROWTH_LIMIT}`);
if (errors.length) problems.push(`pageerror ${errors.length} 条`);
// 深层样本要能证明「真的在打」：全程零击杀 = 玩家早就躺了，节点不动没有意义。
if (mode === "abyss" && totalKills < 5 && descended === 0) {
  problems.push(`全程只击杀 ${totalKills} 只、换层 0 次，深层样本没跑起来（换低楼层或抬装备）`);
}
if (failed.length) problems.push(`请求失败 ${failed.length} 条`);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
mkdirSync("dist", { recursive: true });
const report = { url, mode, floor, descended, totalKills, minutes, intervalSec, rows, errors, failed, problems, ok: problems.length === 0 };
writeFileSync(`dist/soak-${stamp}.json`, `${JSON.stringify(report, null, 2)}\n`);
console.log(
  `[soak] ${mode === "abyss" ? `深层 F${floor}` : "主城"} ${minutes} 分钟 ${rows.length} 次采样：堆 ${first.heapMB}→${last.heapMB}MB（Δ${heapGrowth}），节点 ${first.nodes}→${last.nodes}（Δ${nodeGrowth}），` +
    `累计击杀 ${totalKills}、换层 ${descended} 次，pageerror ${errors.length}，请求失败 ${failed.length} → ${report.ok ? "PASS" : `FAIL：${problems.join("；")}`}`
);
process.exitCode = report.ok ? 0 : 1;
