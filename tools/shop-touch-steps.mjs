#!/usr/bin/env node
// 手机端「进店 → 一键买满 → 关店」触控步数实测（只读探针，不改游戏）。
//
// 0.11.426 的买满入口（`[data-buy-full="potion"]`）只在桌面门禁里量过点击次数（30 → 3），手机端一直没量：
// 商店卡在小屏上要不要横向滑动、买满按钮会不会被挤出可视区、中心点会不会被别的元素挡住、
// 触控高度是否达到 44px 的可点标准。这个脚本走真实入口（stage_100 按 T 进深层 → 站进补给点按 F），
// 然后用真实触控点一次买满，输出「步数 / 是否首屏可见 / 是否被遮挡 / 触控尺寸 / 药水增量」。
//
// 用法：node tools/shop-touch-steps.mjs [--viewport 390x844] [--url URL] [--shots]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { browserLaunchOptions } from "../tests/browser-options.cjs";
import { enterGame, ensureDeferredCss } from "../tests/game-entry.cjs";
import payload from "../saves/mage-100-complete.json" with { type: "json" };

const args = process.argv.slice(2);
const opt = { url: process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1", w: 390, h: 844, shots: false };
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === "--url") opt.url = args[(i += 1)];
  else if (a === "--viewport") {
    const [w, h] = args[(i += 1)].split("x").map(Number);
    opt.w = w;
    opt.h = h;
  } else if (a === "--shots") opt.shots = true;
  else if (a === "--help" || a === "-h") {
    console.log("用法：node tools/shop-touch-steps.mjs [--viewport 390x844] [--url URL] [--shots]");
    process.exit(0);
  }
}

const SAVE_KEY = "oneknife999-prototype-save-v4";
const log = (...a) => console.log("[shop-touch]", ...a);

// 夹具：满图通关档 + 站进灰烬村外城里（商店只认 nearTown），药水 3 瓶、金币 3000。
function makeSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  save.player.x = 300;
  save.player.y = 1080;
  save.player.gold = 3000;
  save.player.potion = 3;
  save.player.potionCap = -1;
  return save;
}

const steps = [];
const step = async (name, fn) => {
  const t0 = Date.now();
  const out = await fn();
  steps.push({ name, ms: Date.now() - t0 });
  log(`${steps.length}. ${name} ${Date.now() - t0}ms`);
  return out;
};

const browser = await chromium.launch({ ...browserLaunchOptions() });
const context = await browser.newContext({
  viewport: { width: opt.w, height: opt.h },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
  serviceWorkers: "block"
});
await context.addInitScript(({ key, seed }) => localStorage.setItem(key, JSON.stringify(seed)), {
  key: SAVE_KEY,
  seed: makeSave()
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e?.message || e)));
await enterGame(page, opt.url);
await ensureDeferredCss(page);
await page.waitForTimeout(400);

await step("准备深层入口", async () => {
  await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const cat = await api.catalog();
    const st = api.testApi.state();
    st.mapProgress = st.mapProgress || {};
    for (const entry of cat.maps || cat) {
      const need = entry.need || 5;
      st.mapProgress[entry.id] = Object.assign({}, st.mapProgress[entry.id], {
        kills: need,
        need,
        bossDefeated: true,
        completed: true,
        rewardClaimed: true,
        completionAnnounced: true,
        killAnnounced: true
      });
    }
    st.abyssFloor = 0;
    st.abyssBest = 0;
    st.difficulty = "ember";
    st.player.potion = 1;
    api.testApi.loadMap("stage_100", st.player.x, st.player.y);
    api.testApi.renderAll();
  });
  await page.waitForTimeout(600);
});

await step("按 T 进深层", async () => {
  await page.keyboard.press("KeyT");
  await page.waitForTimeout(1400);
});
const mapId = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
log(`当前地图 ${mapId}`);

// 夹具副作用：把 100 图标成通关会弹出「百图征途完成」覆盖层（z-index 60，盖住整屏）。
// 它不是本条要量的对象，先关掉；否则测到的是「面板挡着」，不是「按钮点不中」。
await step("关闭百图完成层", async () => {
  const has = await page.evaluate(() => Boolean(document.getElementById("campaignClear")));
  if (!has) return;
  await page
    .locator("#campaignClearClose")
    .tap({ timeout: 4000 })
    .catch(async () => {
      await page.keyboard.press("Escape");
    });
  await page.waitForTimeout(500);
  const still = await page.evaluate(() => Boolean(document.getElementById("campaignClear")));
  log(`百图完成层：${still ? "⚠ 没关掉" : "已关闭"}`);
});

await step("站进补给点", async () => {
  await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const cat = await api.catalog();
    const info = (cat.maps || cat).find((entry) => entry.id === api.snapshot().currentMapId);
    const st = api.testApi.state();
    // 药水归一到 3 瓶：入口补给只在首访发一次，这里要量的是「买满」那一步
    st.player.potion = 3;
    st.player.gold = 3000;
    if (info?.safePoint) {
      st.player.x = info.safePoint.x;
      st.player.y = info.safePoint.y;
    }
    api.testApi.renderAll();
  });
  await page.waitForTimeout(300);
});

await step("按 F 开店", async () => {
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(900);
});
const shopOpen = await page.evaluate(() => Boolean(window.__ONEKNIFE_E2E__.testApi.state().shopOpen));
log(`商店已开 ${shopOpen}`);

// 买满按钮的几何：是否在视口内、中心点命中谁、触控尺寸
const btnInfo = await page.evaluate(() => {
  const el = document.querySelector('[data-buy-full="potion"]');
  if (!el) return { exists: false };
  const r = el.getBoundingClientRect();
  const vw = innerWidth;
  const vh = innerHeight;
  const cx = Math.min(Math.max(r.left + r.width / 2, 1), vw - 1);
  const cy = Math.min(Math.max(r.top + r.height / 2, 1), vh - 1);
  const hit = document.elementFromPoint(cx, cy);
  const card = document.getElementById("shopCard");
  const list = document.getElementById("shopGoods");
  return {
    exists: true,
    text: el.innerText.trim(),
    disabled: el.disabled,
    rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    inView: r.top >= 0 && r.left >= 0 && r.right <= vw && r.bottom <= vh,
    hitSelf: hit === el || el.contains(hit),
    hitTag: hit ? `${hit.tagName}.${String(hit.className || "").split(" ")[0]}` : null,
    touchPx: Math.round(Math.min(r.width, r.height)),
    cardScrollW: card ? card.scrollWidth : null,
    cardClientW: card ? card.clientWidth : null,
    listScrollW: list ? list.scrollWidth : null,
    listClientW: list ? list.clientWidth : null,
    docScrollW: document.documentElement.scrollWidth,
    docClientW: document.documentElement.clientWidth
  };
});
log("买满按钮：", JSON.stringify(btnInfo));

if (opt.shots) {
  mkdirSync("dist/shots", { recursive: true });
  await page.screenshot({ path: `dist/shots/shop-touch-${opt.w}x${opt.h}.png` });
}

let potionBefore = null;
let potionAfter = null;
let tapOk = true;
if (btnInfo.exists) {
  potionBefore = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.potion);
  await step("触控点「买满」", async () => {
    await page
      .locator('[data-buy-full="potion"]')
      .tap({ timeout: 5000 })
      .catch((e) => {
        tapOk = false;
        log("tap 失败：", String(e).split("\n")[0]);
      });
    await page.waitForTimeout(500);
  });
  potionAfter = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.potion);
}

await step("按 F 关店", async () => {
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(400);
});

log(
  `药水 ${potionBefore} → ${potionAfter}；总步数 ${steps.length}；总耗时 ${steps.reduce((s, x) => s + x.ms, 0)}ms；pageerror ${errors.length}`
);
const verdict = !btnInfo.exists
  ? "⚠ 买满按钮未渲染"
  : [
      btnInfo.inView ? "按钮首屏可见（无需滚动）" : "⚠ 按钮不在首屏，需要滚动/滑动才点得到",
      btnInfo.hitSelf ? "中心点可命中" : `⚠ 中心点被 ${btnInfo.hitTag} 挡住`,
      btnInfo.touchPx >= 44 ? `触控高度 ${btnInfo.touchPx}px 达标` : `⚠ 触控高度仅 ${btnInfo.touchPx}px（<44px 可点标准）`,
      tapOk ? "触控点中成功" : "⚠ 触控点不中"
    ].join("；");
log(`结论：${verdict}`);
if (errors.length) log("pageerror 明细：", errors.slice(0, 3).join(" | "));
await browser.close();
