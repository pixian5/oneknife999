// 0.11.203：极矮竖屏画布（≤400 宽 and ≤680 高）里「画布浮键不吃战斗区」的回归。
//
// 改前实测（320×480，画布 302×69）：
//   · #combatHint「J 普攻 · F 拾取 · 目标卡换图」25 高 → 压住画布 17.3%（触屏上全是键盘键位，冗余）；
//   · #pauseBtn 40×38 @ bottom:52、#interactBtn 48×44 @ bottom:50 → 顶部 25~27px 被
//     .canvas-wrap 的 overflow:hidden 裁掉（既挡视线、又只在画布内那半截能点）。
// 改后：≤680 档隐藏 combatHint；画布矮到放不下浮键的 ≤560 高档再把两键贴到底部一行
//       （暂停 34×30、交互 44×44、间距 14），完整落在画布内。交互键的 44×44 是触摸下限，不能缩。
//
// 本用例锁四件事：
//   ① 本档 #combatHint 必须 display:none；
//   ② #pauseBtn / #interactBtn 完整落在画布矩形内（越界 ≤0.5px）；暂停键 ≥32×28、交互键守 44×44；
//   ③ 两键互不重叠，与可见的引导条 / 完成态「出口 ▶」浮键也不重叠；
//   ④ 全程无 pageerror、页面不溢出。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const payload = require("../saves/mage-100-complete.json");

const VIEWPORTS = [
  { width: 320, height: 480 },
  { width: 360, height: 640 }
];

function seedSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.player.x = 300;
  save.player.y = 700;
  return save;
}

function readKeys(page) {
  return page.evaluate(() => {
    const rect = (node) => {
      if (!node) return null;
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
    const overlap = (a, b) => {
      if (!a || !b) return 0;
      const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return Math.round(x * y);
    };
    const canvas = rect(document.getElementById("gameCanvas"));
    const pause = rect(document.getElementById("pauseBtn"));
    const interact = rect(document.getElementById("interactBtn"));
    const hint = document.getElementById("combatHint");
    const guide = document.getElementById("guideBanner");
    const travel = document.getElementById("travelBtn");
    const guideVisible = guide && !guide.classList.contains("hidden") && getComputedStyle(guide).display !== "none";
    const travelVisible = travel && !travel.classList.contains("hidden") && getComputedStyle(travel).display !== "none";
    const inside = (r) =>
      Boolean(
        r && r.left >= canvas.left - 0.5 && r.top >= canvas.top - 0.5 && r.right <= canvas.right + 0.5 && r.bottom <= canvas.bottom + 0.5
      );
    // 0.11.391：getBoundingClientRect 只反应视觉盒子，::after 扩出来的可点区不算——
    // 暂停键视觉上只有 34×30 / 40×38，靠伪元素扩到 ≥44。这里用 elementFromPoint 从中心
    // 四周探边界，量真实能点中的尺寸，防止有人删掉伪元素后回归。
    const hitBox = (node) => {
      if (!node) return null;
      const b = node.getBoundingClientRect();
      const own = (x, y) => {
        const e = document.elementFromPoint(x, y);
        return Boolean(e) && (e === node || node.contains(e));
      };
      const cx = b.left + b.width / 2;
      const cy = b.top + b.height / 2;
      if (!own(cx, cy)) return null;
      const ext = (dx, dy) => {
        let d = 0;
        for (let i = 1; i <= 80; i += 1) {
          const x = cx + dx * i;
          const y = cy + dy * i;
          if (x < 1 || y < 1 || x > innerWidth - 1 || y > innerHeight - 1) break;
          if (!own(x, y)) break;
          d = i;
        }
        return d;
      };
      return { width: ext(-1, 0) + ext(1, 0) + 1, height: ext(0, -1) + ext(0, 1) + 1 };
    };
    return {
      canvas,
      pause,
      interact,
      pauseHit: hitBox(document.getElementById("pauseBtn")),
      interactHit: hitBox(document.getElementById("interactBtn")),
      pauseInside: inside(pause),
      interactInside: inside(interact),
      hintDisplay: hint ? getComputedStyle(hint).display : "missing",
      guideVisible,
      guideRect: guideVisible ? rect(guide) : null,
      travelRect: travelVisible ? rect(travel) : null,
      pauseInteract: overlap(pause, interact),
      // 0.11.396：两键的标签原来在 320×480 被压到 8px（约 1.75mm），抬到 9px；顺手钉住不溢出。
      pauseLabelFs: (() => {
        const el = document.querySelector("#pauseBtn span");
        return el ? parseFloat(getComputedStyle(el).fontSize) : 0;
      })(),
      interactLabelFs: (() => {
        const el = document.querySelector("#interactBtn span");
        return el ? parseFloat(getComputedStyle(el).fontSize) : 0;
      })(),
      pauseGuide: overlap(pause, guideVisible ? rect(guide) : null),
      interactGuide: overlap(interact, guideVisible ? rect(guide) : null),
      pauseTravel: overlap(pause, travelVisible ? rect(travel) : null),
      interactTravel: overlap(interact, travelVisible ? rect(travel) : null),
      scroll: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
      viewport: { width: innerWidth, height: innerHeight }
    };
  });
}

function assertKeys(layout, label) {
  assert.equal(layout.hintDisplay, "none", `${label}：极矮档应隐藏 #combatHint（触屏键位提示冗余），实际 ${layout.hintDisplay}`);
  assert.ok(layout.pause, `${label}：找不到 #pauseBtn`);
  assert.ok(layout.interact, `${label}：找不到 #interactBtn`);
  assert.ok(layout.pauseInside, `${label}：暂停键 ${JSON.stringify(layout.pause)} 没完整落在画布 ${JSON.stringify(layout.canvas)} 内`);
  assert.ok(
    layout.interactInside,
    `${label}：交互键 ${JSON.stringify(layout.interact)} 没完整落在画布 ${JSON.stringify(layout.canvas)} 内`
  );
  assert.ok(layout.pause.height >= 28 && layout.pause.width >= 32, `${label}：暂停键 ${layout.pause.width}×${layout.pause.height} 太小`);
  assert.ok(
    layout.interact.height >= 28 && layout.interact.width >= 32,
    `${label}：交互键 ${layout.interact.width}×${layout.interact.height} 太小`
  );
  assert.equal(layout.pauseInteract, 0, `${label}：暂停键与交互键重叠 ${layout.pauseInteract}px²`);
  // 0.11.396：极矮档「暂停」「交互」标签 ≥9px，否则手机上看不出是什么键。
  assert.ok(layout.pauseLabelFs >= 9, `${label}：暂停键标签 ${layout.pauseLabelFs}px < 9px`);
  assert.ok(layout.interactLabelFs >= 9, `${label}：交互键标签 ${layout.interactLabelFs}px < 9px`);
  // 0.11.391：视觉盒子可以小（画布只有 69 高），但真实能点中的尺寸必须 ≥40（宽松触摸线）、交互键守 44。
  assert.ok(
    layout.pauseHit && Math.min(layout.pauseHit.width, layout.pauseHit.height) >= 40,
    `${label}：暂停键真实命中区 ${JSON.stringify(layout.pauseHit)} 不足 40px（伪元素扩区被删或被裁？）`
  );
  assert.ok(
    layout.interactHit && Math.min(layout.interactHit.width, layout.interactHit.height) >= 44,
    `${label}：交互键真实命中区 ${JSON.stringify(layout.interactHit)} 不足 44px`
  );
  assert.equal(layout.pauseGuide, 0, `${label}：暂停键压住引导条 ${layout.pauseGuide}px²`);
  assert.equal(layout.interactGuide, 0, `${label}：交互键压住引导条 ${layout.interactGuide}px²`);
  assert.equal(layout.scroll.width, layout.viewport.width, `${label}：横向溢出 ${layout.scroll.width}`);
  assert.equal(layout.scroll.height, layout.viewport.height, `${label}：纵向溢出 ${layout.scroll.height}`);
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    // ① 新档（引导条可见）两档：提示隐藏 + 两键完整 + 互不重叠 + 不压引导条
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: vp,
        hasTouch: true,
        isMobile: true,
        serviceWorkers: "block"
      });
      try {
        const page = await context.newPage();
        const pageErrors = [];
        page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
        await page.goto(BASE_URL, { waitUntil: "load", timeout: 30000 });
        await page.waitForFunction(() => document.querySelectorAll("#classModal:not(.hidden) .class-option").length === 3, {
          timeout: 30000
        });
        await page.evaluate(() => document.querySelector('[data-class="mage"]')?.click());
        await page.waitForFunction(
          () => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()?.player) && !document.body.classList.contains("class-revealing"),
          { timeout: 30000 }
        );
        await waitForDeferredCss(page);
        await page.waitForFunction(() => document.documentElement.dataset.objectiveDock === "1", { timeout: 5000 });
        await page.waitForTimeout(300);
        const label = `${vp.width}×${vp.height} 新档`;
        const layout = await readKeys(page);
        assertKeys(layout, label);
        assert.deepEqual(pageErrors, [], `${label}：页面异常 ${JSON.stringify(pageErrors)}`);
        console.log(
          `[canvas-keys] ${label} PASS：combatHint 隐藏、暂停 ${layout.pause.width}×${layout.pause.height}` +
            `（命中区 ${layout.pauseHit.width}×${layout.pauseHit.height}）、` +
            `交互 ${layout.interact.width}×${layout.interact.height}（命中区 ${layout.interactHit.width}×${layout.interactHit.height}）` +
            ` 都在画布内（引导条${layout.guideVisible ? "可见" : "隐藏"}）`
        );
      } finally {
        await context.close();
      }
    }

    // ② 完成态存档：出口浮键「出口 ▶」与本档两键同样不能重叠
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
      const page = await context.newPage();
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
      await page.goto(BASE_URL, { waitUntil: "load", timeout: 30000 });
      await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
      await waitForDeferredCss(page);
      await page.waitForFunction(() => !document.body.classList.contains("class-revealing"), { timeout: 10000 });
      await page.waitForFunction(() => document.documentElement.dataset.objectiveDock === "1", { timeout: 5000 });
      await page.evaluate(() => document.getElementById("travelBtn")?.classList.remove("hidden"));
      await page.waitForTimeout(250);
      const layout = await readKeys(page);
      assertKeys(layout, "320×480 完成态");
      assert.ok(layout.travelRect, "完成态：出口浮键应可见");
      assert.ok(
        layout.travelRect.width >= 44 && layout.travelRect.height >= 44,
        `完成态：出口浮键 ${layout.travelRect.width}×${layout.travelRect.height} 应 ≥44`
      );
      assert.equal(layout.pauseTravel, 0, `完成态：出口浮键压住暂停键 ${layout.pauseTravel}px²`);
      assert.equal(layout.interactTravel, 0, `完成态：出口浮键压住交互键 ${layout.interactTravel}px²`);
      assert.deepEqual(pageErrors, [], `完成态：页面异常 ${JSON.stringify(pageErrors)}`);
      console.log(`[canvas-keys] 320×480 完成态 PASS：出口浮键 ${layout.travelRect.width}×${layout.travelRect.height} 与暂停/交互键零重叠`);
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
