// 0.11.202：极矮画布档的「目标卡停靠」回归。
//
// 改动前的实测（存档为已通关灰烬村外，目标卡带 44 高「前往出口」按钮）：
//   · 320×480：画布 302×69，目标卡 290×67.6 → 压住画布 87.7%；
//   · 360×640：330×67.6 → 35.3%；
//   · 480×320：286×83 → 42.2%；
//   · 844×390：402×64 → 16.2%。
// 玩家、怪、掉落全在这块被盖住的位置。改法：断点内把目标卡搬到 .map-header 单行，
// 完成态的「前往出口」按钮搬到画布右下角 46×44 浮键；断点外原样还原。
//
// 本用例锁五件事：
//   ① 断点内（320×480 / 360×640 / 480×320 / 640×360 / 844×390）目标卡在 .map-header、
//      高 ≤18、与画布矩形交集 0；
//   ② 断点外（390×844）目标卡还原到 .canvas-wrap、absolute、无 objective-docked；
//   ③ 旋转/改窗口来回迁移幂等：320×480 → 480×320 → 390×844 → 320×480 各段结论都对；
//   ④ 完成态「前往出口」浮键 46×44、完全在画布内、不压暂停键；
//   ⑤ 全程无 pageerror，页面不溢出。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const payload = require("../saves/mage-100-complete.json");

// 断点内档位（与 game/src/objective-dock.js 的两条查询一一对应）
const DOCKED_VIEWPORTS = [
  { width: 320, height: 480 },
  { width: 360, height: 640 },
  { width: 480, height: 320 },
  { width: 640, height: 360 },
  { width: 844, height: 390 }
];

function seedSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.player.x = 300;
  save.player.y = 700;
  return save;
}

async function boot(context) {
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  await page.goto(BASE_URL, { waitUntil: "load", timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
  await waitForDeferredCss(page);
  await page.waitForFunction(() => !document.body.classList.contains("class-revealing"), { timeout: 10000 });
  // 停靠逻辑在懒包里，等它挂上再量（首屏预算只剩 ~190B，不能进 main）。
  await page.waitForFunction(() => document.documentElement.dataset.objectiveDock === "1", { timeout: 5000 });
  await page.waitForTimeout(300);
  return { page, pageErrors };
}

// 读取停靠状态与几何
function readDock(page) {
  return page.evaluate(() => {
    const card = document.getElementById("mapObjective");
    const btn = document.getElementById("travelBtn");
    const canvas = document.getElementById("gameCanvas");
    const pause = document.getElementById("pauseBtn");
    const header = document.querySelector(".map-header");
    const wrap = document.querySelector(".canvas-wrap");
    const rect = (node) => {
      const b = node.getBoundingClientRect();
      return {
        left: Number(b.left.toFixed(1)),
        top: Number(b.top.toFixed(1)),
        right: Number(b.right.toFixed(1)),
        bottom: Number(b.bottom.toFixed(1)),
        width: Number(b.width.toFixed(1)),
        height: Number(b.height.toFixed(1))
      };
    };
    const cardRect = rect(card);
    const canvasRect = rect(canvas);
    const overlapX = Math.max(0, Math.min(cardRect.right, canvasRect.right) - Math.max(cardRect.left, canvasRect.left));
    const overlapY = Math.max(0, Math.min(cardRect.bottom, canvasRect.bottom) - Math.max(cardRect.top, canvasRect.top));
    const btnVisible = getComputedStyle(btn).display !== "none" && !btn.classList.contains("hidden");
    const btnRect = btnVisible ? rect(btn) : null;
    const pauseRect = rect(pause);
    const btnPauseOverlap = btnRect
      ? Math.max(0, Math.min(btnRect.right, pauseRect.right) - Math.max(btnRect.left, pauseRect.left)) *
        Math.max(0, Math.min(btnRect.bottom, pauseRect.bottom) - Math.max(btnRect.top, pauseRect.top))
      : 0;
    return {
      docked: card.classList.contains("objective-docked"),
      cardParentIsHeader: card.parentElement === header,
      cardParentIsWrap: card.parentElement === wrap,
      cardPosition: getComputedStyle(card).position,
      card: cardRect,
      canvas: canvasRect,
      overlapArea: Math.round(overlapX * overlapY),
      btn: btnRect,
      btnParentIsWrap: btn.parentElement === wrap,
      btnInsideCanvas: Boolean(
        btnRect &&
        btnRect.left >= canvasRect.left - 0.5 &&
        btnRect.top >= canvasRect.top - 0.5 &&
        btnRect.right <= canvasRect.right + 0.5 &&
        btnRect.bottom <= canvasRect.bottom + 0.5
      ),
      btnPauseOverlap: Math.round(btnPauseOverlap),
      scroll: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
      viewport: { width: innerWidth, height: innerHeight }
    };
  });
}

function assertDocked(layout, label) {
  assert.equal(layout.docked, true, `${label}：目标卡应带 objective-docked`);
  assert.equal(layout.cardParentIsHeader, true, `${label}：目标卡应被搬进 .map-header`);
  assert.ok(layout.card.height <= 18, `${label}：停靠后目标卡高 ${layout.card.height}，单行应 ≤18`);
  assert.equal(layout.overlapArea, 0, `${label}：目标卡与画布重叠 ${layout.overlapArea}px²，停靠后必须为 0`);
  assert.ok(layout.card.left >= -0.5 && layout.card.right <= layout.viewport.width + 0.5, `${label}：目标卡水平出屏`);
  assert.equal(layout.scroll.width, layout.viewport.width, `${label}：横向溢出 ${layout.scroll.width}`);
  assert.equal(layout.scroll.height, layout.viewport.height, `${label}：纵向溢出 ${layout.scroll.height}`);
}

function assertRestored(layout, label) {
  assert.equal(layout.docked, false, `${label}：断点外目标卡不应带 objective-docked`);
  assert.equal(layout.cardParentIsWrap, true, `${label}：断点外目标卡应回到 .canvas-wrap`);
  assert.equal(layout.cardPosition, "absolute", `${label}：断点外目标卡应回到绝对定位，实际 ${layout.cardPosition}`);
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    // ① 断点内五个档：停靠 + 零遮挡
    for (const vp of DOCKED_VIEWPORTS) {
      const context = await browser.newContext({
        viewport: vp,
        hasTouch: true,
        isMobile: true,
        serviceWorkers: "block"
      });
      try {
        await context.addInitScript(({ key, seed }) => localStorage.setItem(key, JSON.stringify(seed)), {
          key: SAVE_KEY,
          seed: seedSave()
        });
        const { page, pageErrors } = await boot(context);
        const label = `${vp.width}×${vp.height}`;
        const layout = await readDock(page);
        assertDocked(layout, label);
        assert.deepEqual(pageErrors, [], `${label}：页面异常 ${JSON.stringify(pageErrors)}`);
        console.log(
          `[objective-dock] ${label} PASS：目标卡 ${layout.card.width}×${layout.card.height} @ 地图栏、` +
            `遮挡画布 ${layout.overlapArea}px²、画布 ${layout.canvas.width}×${layout.canvas.height}`
        );
      } finally {
        await context.close();
      }
    }

    // ② / ③ 来回迁移 + 完成态浮键（同一页内旋转）
    const context = await browser.newContext({
      viewport: { width: 320, height: 480 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: "block"
    });
    try {
      await context.addInitScript(({ key, seed }) => localStorage.setItem(key, JSON.stringify(seed)), {
        key: SAVE_KEY,
        seed: seedSave()
      });
      const { page, pageErrors } = await boot(context);

      await page.setViewportSize({ width: 480, height: 320 });
      await page.waitForTimeout(350);
      assertDocked(await readDock(page), "320×480→480×320");
      console.log("[objective-dock] 旋转 320×480→480×320 PASS：仍停靠、零遮挡");

      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(350);
      assertRestored(await readDock(page), "480×320→390×844");
      console.log("[objective-dock] 旋转 480×320→390×844 PASS：目标卡已还原到画布内");

      await page.setViewportSize({ width: 320, height: 480 });
      await page.waitForTimeout(350);
      assertDocked(await readDock(page), "390×844→320×480");
      console.log("[objective-dock] 旋转 390×844→320×480 PASS：再次停靠");

      // ④ 完成态：出口按钮变成画布右下角浮键
      await page.evaluate(() => {
        document.getElementById("mapObjective").classList.add("complete");
        document.getElementById("travelBtn").classList.remove("hidden");
      });
      await page.waitForTimeout(200);
      const done = await readDock(page);
      assert.ok(done.btn, "完成态：找不到 #travelBtn 或它仍隐藏");
      assert.equal(done.btnParentIsWrap, true, "完成态：出口按钮应搬到 .canvas-wrap");
      assert.ok(done.btn.width >= 44 && done.btn.height >= 44, `完成态：出口浮键 ${done.btn.width}×${done.btn.height}，命中区应 ≥44`);
      assert.ok(done.btnInsideCanvas, "完成态：出口浮键不在画布矩形内");
      assert.equal(done.btnPauseOverlap, 0, `完成态：出口浮键压住暂停键 ${done.btnPauseOverlap}px²`);
      assert.ok(done.card.height <= 18, `完成态：目标卡被出口按钮撑高到 ${done.card.height}`);
      assert.equal(done.overlapArea, 0, `完成态：目标卡与画布重叠 ${done.overlapArea}px²`);
      assert.deepEqual(pageErrors, [], `完成态：页面异常 ${JSON.stringify(pageErrors)}`);
      console.log(
        `[objective-dock] 完成态 320×480 PASS：出口浮键 ${done.btn.width}×${done.btn.height} 在画布内、目标卡 ${done.card.height} 高`
      );
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
