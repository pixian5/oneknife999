// 0.11.206：常规竖屏（画布够大的那四档）目标卡必须压成两行、完成态只留「标题 + 前往出口」。
// 现场（0.11.205）：390×844 / 412×915 / 430×932 / 600×960 走手机档（宽 208、描述已隐去），
// 卡内仍是「步骤 1/3」「清剿区域怪物」「三项勾选」三段竖排 + 上下 7px 内边距 = 208×66，
// 在 374×407 画布上占 9.0%（412 档 7.3%、600 档 4.5%）；完成态还会多一行 44 高按钮，撑到 208×87（11.9%）。
// 0.11.94 注释里的「390 档 16.3%」是宽度压成 208 之前的老数据，已纠正。
// 本用例按档位预期分三组（只量 390 一档守不住：360/320 走停靠、本来就 14 高）：
//   A. 大画布组 390/412/600：常态高 ≤ 44 且占画布 ≤ 6.5%；
//   B. 同组完成态：卡高 ≤ 62、占画布 ≤ 9%，「前往出口」≥44 高且完整落在卡内（不能靠隐藏按钮省高度）；
//   C. 停靠组 360/320：卡仍在画布顶部地图栏内（高 ≤ 16），出口是 46×44 的画布浮键、不在卡内。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const BIG_CANVAS = [
  { name: "390x844", width: 390, height: 844 },
  { name: "412x915", width: 412, height: 915 },
  { name: "600x960", width: 600, height: 960 }
];
const DOCKED = [
  { name: "360x640", width: 360, height: 640 },
  { name: "320x480", width: 320, height: 480 }
];

const readObjective = (page, complete) =>
  page.evaluate((markComplete) => {
    const wrap = document.querySelector(".canvas-wrap");
    const card = document.querySelector("#mapObjective");
    const travel = document.querySelector("#travelBtn");
    if (!wrap || !card || !travel) return null;
    if (markComplete) {
      card.classList.add("complete");
      travel.classList.remove("hidden");
    }
    const wr = wrap.getBoundingClientRect();
    const cr = card.getBoundingClientRect();
    const tr = travel.getBoundingClientRect();
    const travelVisible = getComputedStyle(travel).display !== "none" && !travel.classList.contains("hidden");
    return {
      canvas: { w: Math.round(wr.width), h: Math.round(wr.height) },
      card: { w: Math.round(cr.width), h: Math.round(cr.height), top: Math.round(cr.top - wr.top), bottom: Math.round(cr.bottom - wr.top) },
      pct: +(((cr.width * cr.height) / (wr.width * wr.height)) * 100).toFixed(1),
      travel: travelVisible
        ? { w: Math.round(tr.width), h: Math.round(tr.height), insideCard: tr.top >= cr.top - 1 && tr.bottom <= cr.bottom + 1 }
        : "hidden"
    };
  }, complete);

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of [...BIG_CANVAS, ...DOCKED]) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: true,
        isMobile: true
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));

      await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
      await enterGame(page, BASE_URL);
      await waitForDeferredCss(page);
      await page.waitForTimeout(700);

      const isBig = BIG_CANVAS.some((item) => item.name === viewport.name);
      const normal = await readObjective(page, false);
      assert.ok(normal, `${viewport.name}：找不到 .canvas-wrap / #mapObjective / #travelBtn`);

      if (isBig) {
        assert.ok(normal.card.h <= 44, `${viewport.name}：常态目标卡必须是两行（高 ≤44），实际 ${normal.card.w}×${normal.card.h}`);
        assert.ok(
          normal.pct <= 6.5,
          `${viewport.name}：常态目标卡占画布 ${normal.pct}%（${normal.card.w}×${normal.card.h} / ${normal.canvas.w}×${normal.canvas.h}），应 ≤6.5%`
        );
        assert.ok(
          normal.card.bottom <= normal.canvas.h,
          `${viewport.name}：目标卡越出画布下沿（bottom ${normal.card.bottom} > 画布 ${normal.canvas.h}）`
        );

        const done = await readObjective(page, true);
        assert.ok(done.card.h <= 62, `${viewport.name}：完成态卡高应 ≤62，实际 ${done.card.w}×${done.card.h}`);
        assert.ok(done.pct <= 9, `${viewport.name}：完成态占画布 ${done.pct}%，应 ≤9%`);
        assert.notEqual(done.travel, "hidden", `${viewport.name}：完成态必须露出「前往出口」`);
        assert.ok(done.travel.h >= 44, `${viewport.name}：「前往出口」高 ${done.travel.h}，不得低于 44 触摸下限`);
        assert.ok(done.travel.insideCard, `${viewport.name}：「前往出口」必须完整落在目标卡内`);
        console.log(
          `PASS ${viewport.name}：常态 ${normal.card.w}×${normal.card.h} / ${normal.pct}%，完成态 ${done.card.w}×${done.card.h} / ${done.pct}%（出口 ${done.travel.w}×${done.travel.h}）`
        );
      } else {
        assert.ok(normal.card.h <= 16, `${viewport.name}：停靠档目标卡应是地图栏内单行（高 ≤16），实际 ${normal.card.w}×${normal.card.h}`);
        assert.ok(normal.card.top < 0, `${viewport.name}：停靠档目标卡不应留在画布内（top ${normal.card.top}）`);
        const done = await readObjective(page, true);
        assert.notEqual(done.travel, "hidden", `${viewport.name}：停靠档完成态必须有出口入口`);
        assert.ok(done.travel.h >= 44, `${viewport.name}：停靠档浮键高 ${done.travel.h}，不得低于 44`);
        assert.equal(done.travel.insideCard, false, `${viewport.name}：停靠档出口应是画布浮键，不应塞进 14 高的小卡`);
        console.log(`PASS ${viewport.name}：停靠 ${normal.card.w}×${normal.card.h}，出口浮键 ${done.travel.w}×${done.travel.h}`);
      }

      assert.deepEqual(errors, [], `${viewport.name}：页面异常 ${errors.join(" | ")}`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
