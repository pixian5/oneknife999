#!/usr/bin/env node
// 长局稳定性质检（只读探针，不改游戏）：连续在深层打 10~20 分钟，每 30 秒采样一次
// 「JS 堆 / 贴图缓存 / 实体与掉落数量 / 帧时间分位」，用来回答「越玩越卡、越玩越吃内存」。
//
// 为什么需要它：现有门禁都只覆盖短会话（UI 单条 5–20 秒、perf 采样 8 秒、hunt-bot 300 秒），
// 长会话里才会暴露的问题（贴图缓存只增不减、掉落/粒子不回收、层数越深实体越多导致掉帧）
// 从来没有被量化过，只能靠玩家反馈。
//
// 用法：
//   node tools/soak-play.mjs                        # 默认深层 F30、720 秒、每 30 秒采样
//   node tools/soak-play.mjs --secs 300 --abyss 40
//   node tools/soak-play.mjs --url http://43.142.248.245/?e2e=1   # 对线上（需 e2e 桥）
//
// 判据（默认，可用 --strict 收紧）：
//   · pageerror / consoleError 必须为 0
//   · JS 堆增长 ≤ 30MB、贴图缓存增长 ≤ 20MB（线性增长即视为泄漏）
//   · 末段 p95 帧时间不得比首段高出 6ms 以上（掉帧回归）
import { chromium } from "playwright";
import { browserLaunchOptions } from "../tests/browser-options.cjs";
import { enterGame, ensureDeferredCss } from "../tests/game-entry.cjs";
import payload from "../saves/mage-100-complete.json" with { type: "json" };

const args = process.argv.slice(2);
const opt = { url: process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1", secs: 720, abyss: 30, interval: 30, strict: false };
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === "--url") opt.url = args[(i += 1)];
  else if (a === "--secs") opt.secs = Number(args[(i += 1)]);
  else if (a === "--abyss") opt.abyss = Number(args[(i += 1)]);
  else if (a === "--interval") opt.interval = Number(args[(i += 1)]);
  else if (a === "--strict") opt.strict = true;
  else if (a === "--help" || a === "-h") {
    console.log("用法：node tools/soak-play.mjs [--url URL] [--secs 720] [--abyss 30] [--interval 30] [--strict]");
    process.exit(0);
  }
}

const SAVE_KEY = "oneknife999-prototype-save-v4";
const log = (...a) => console.log("[soak]", ...a);
const round1 = (value) => Math.round(Number(value) * 10) / 10;

// 夹具：百图通关档（等级/装备足够撑深层），进 F30，药水与金币按真人中局给足。
function makeSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = `abyss-F${opt.abyss}`;
  save.abyssFloor = opt.abyss;
  save.abyssBest = Math.max(opt.abyss, save.abyssBest || 0);
  save.difficulty = "ember";
  save.player.potion = 12;
  save.player.potionCap = -1;
  save.player.gold = 50000;
  return save;
}

const heapMB = (bytes) => (bytes ? round1(bytes / 1048576) : 0);

// 页面内常驻：rAF 帧间隔采集器（只记时间，不做别的，避免自己拖慢采样）。
async function installFrameProbe(page) {
  await page.evaluate(() => {
    window.__SOAK__ = { frames: [], running: true };
    let last = performance.now();
    const loop = (ts) => {
      window.__SOAK__.frames.push(ts - last);
      last = ts;
      if (window.__SOAK__.running) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}

// 取「自上次取样以来」新增帧的 p50/p95/最长帧，然后推进游标。
async function takeFrames(page, cursor) {
  return page.evaluate((from) => {
    const all = window.__SOAK__.frames;
    const slice = all.slice(from).filter((value) => value > 0);
    const sorted = [...slice].sort((a, b) => a - b);
    const at = (ratio) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * ratio)))];
    const gc = window.gc || (() => {});
    gc();
    return {
      cursor: all.length,
      frames: slice.length,
      p50: Math.round(at(0.5) * 10) / 10,
      p95: Math.round(at(0.95) * 10) / 10,
      worst: Math.round(sorted.at(-1) * 10) / 10,
      heapMB: window.performance?.memory ? Math.round((performance.memory.usedJSHeapSize / 1048576) * 10) / 10 : null
    };
  }, cursor);
}

// 一次采样：帧 + 贴图缓存 + 场上规模 + 本地存档大小。
async function sample(page, cursor) {
  const frames = await takeFrames(page, cursor);
  const rest = await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const sprites = api.spriteStats();
    let saveBytes = 0;
    try {
      saveBytes = (localStorage.getItem("oneknife999-prototype-save-v4") || "").length;
    } catch (error) {
      saveBytes = -1;
    }
    return {
      sprites: sprites.sprites,
      spriteMB: sprites.spriteMB,
      tints: sprites.tints,
      tintMB: sprites.tintMB,
      entities: st.entities.filter((e) => e.alive).length,
      drops: (st.drops || []).length,
      particles: (st.particles || []).length,
      mapId: st.currentMapId,
      floor: st.abyssFloor,
      hp: Math.round(st.player.hp),
      potion: st.player.potion,
      gold: st.player.gold,
      saveBytes
    };
  });
  return { ...frames, ...rest };
}

const browser = await chromium.launch({
  ...browserLaunchOptions(),
  args: [...(browserLaunchOptions().args || []), "--js-flags=--expose-gc"]
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
await context.addInitScript(({ key, seed }) => localStorage.setItem(key, JSON.stringify(seed)), { key: SAVE_KEY, seed: makeSave() });
const page = await context.newPage();
const errors = [];
const consoleErrors = [];
page.on("pageerror", (e) => errors.push(String(e?.message || e)));
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200));
});

const startedAt = Date.now();
await enterGame(page, opt.url);
await ensureDeferredCss(page);
await page.waitForTimeout(500);
await installFrameProbe(page);
const first = await sample(page, 0);
log(
  `开局 map=${first.mapId} floor=${first.floor} 贴图 ${first.sprites} 张/${first.spriteMB}MB 实体 ${first.entities} 堆 ${first.heapMB}MB 药 ${first.potion}`
);

// 机器人：朝最近的活怪走、按 x 出手、血 <40% 喝药、打不动就换方向绕一下。
const keys = ["KeyD", "KeyS", "KeyA", "KeyW"];
let cursor = first.frames ? Number(await page.evaluate(() => window.__SOAK__.frames.length)) : 0;
const rows = [];
let step = 0;
const sampleEvery = Math.max(5, opt.interval);
let nextSampleAt = Date.now() + sampleEvery * 1000;

while (Date.now() - startedAt < opt.secs * 1000) {
  const info = await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const p = st.player;
    let best = null;
    for (const e of st.entities) {
      if (!e.alive || e.friendly || e.npc) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (!best || d < best.d) best = { d, x: e.x, y: e.y, boss: Boolean(e.boss) };
    }
    return { hp: p.hp, maxHp: p.maxHp, potion: p.potion, nearest: best, mapId: st.currentMapId };
  });
  if (info.hp < info.maxHp * 0.4 && info.potion > 0) {
    await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.usePotion());
  }
  // 朝最近怪移动 + 出手：一步只按一个方向键，保持「真人打带跑」的节奏。
  let key = keys[step % keys.length];
  if (info.nearest) {
    const dx = info.nearest.x - (await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.x));
    const dy = info.nearest.y - (await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.y));
    if (Math.abs(dx) > Math.abs(dy)) key = dx > 0 ? "KeyD" : "KeyA";
    else key = dy > 0 ? "KeyS" : "KeyW";
  }
  await page.keyboard.down(key);
  await page.waitForTimeout(180);
  await page.keyboard.press("KeyX");
  await page.waitForTimeout(120);
  await page.keyboard.up(key);
  step += 1;

  if (Date.now() >= nextSampleAt) {
    const row = await sample(page, cursor);
    cursor = row.cursor;
    const t = Math.round((Date.now() - startedAt) / 1000);
    rows.push({ ...row, t });
    log(
      `+${t}s map=${row.mapId} 帧${row.frames} p50 ${row.p50}ms p95 ${row.p95}ms 最差 ${row.worst}ms | ` +
        `贴图 ${row.sprites}/${row.spriteMB}MB tint ${row.tintMB}MB | 堆 ${row.heapMB}MB | 实体 ${row.entities} 掉落 ${row.drops} 粒子 ${row.particles} | ` +
        `hp ${row.hp} 药 ${row.potion} 金 ${row.gold}`
    );
    nextSampleAt = Date.now() + sampleEvery * 1000;
  }
}

const last = rows.at(-1);
const firstRow = rows[0];
const verdict = [];
if (errors.length) verdict.push(`pageerror ${errors.length} 条`);
if (consoleErrors.length) verdict.push(`consoleError ${consoleErrors.length} 条`);
const heapDrift = last.heapMB != null && firstRow.heapMB != null ? round1(last.heapMB - firstRow.heapMB) : null;
const spriteDrift = round1(last.spriteMB - firstRow.spriteMB);
const p95Drift = round1(last.p95 - firstRow.p95);
const heapLimit = opt.strict ? 15 : 30;
const spriteLimit = opt.strict ? 10 : 20;
const p95Limit = opt.strict ? 3 : 6;
if (heapDrift != null && heapDrift > heapLimit) verdict.push(`JS 堆增长 ${heapDrift}MB > ${heapLimit}MB`);
if (spriteDrift > spriteLimit) verdict.push(`贴图缓存增长 ${spriteDrift}MB > ${spriteLimit}MB`);
if (p95Drift > p95Limit) verdict.push(`末段 p95 帧时间 +${p95Drift}ms > +${p95Limit}ms`);

console.log(
  `SOAK ${JSON.stringify({
    url: opt.url,
    secs: opt.secs,
    abyss: opt.abyss,
    samples: rows.length,
    heapDrift,
    spriteDrift,
    p95Drift,
    errors: errors.slice(0, 3),
    consoleErrors: consoleErrors.slice(0, 3),
    rows
  })}`
);
log(verdict.length ? `不合格：${verdict.join(" / ")}` : "合格：长局无泄漏、无掉帧、无报错");
await browser.close();
process.exit(verdict.length ? 1 : 0);
