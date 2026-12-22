// 0.11.205：首领情报卡在横屏矮画布上必须收成单行徽章，不能压住出生区。
// 现场（0.11.204）：`#bossAlert` 固定 239×66（含 44px 立绘），横屏 844×390 的画布只有 828×194，
// 这张卡占 9.8%，而且落在画布左上 top75/left25 —— 正好是玩家从左侧出生点往右走的必经区域；
// ≤760 窄屏早已 display:none（画布顶部地图栏自带「… · 碎碑领主 · 最终结算」），
// 但 844 宽不命中 760 档，于是横屏这一档是唯一还被整块压住的视口。
// 本用例按「有没有画布内 boss 卡」分两组量（只量 844 一档守不住：320–480 本来就是隐藏，会假绿）：
//   A. 窄屏 320/360/390/412/480：卡必须不显示（信息由地图栏承担，画布只剩 117–478 高，留不出 66px）；
//   B. 横屏 844×390：卡必须在画布内、高 ≤ 26（单行）、面积占比 ≤ 4%（0.11.204 是 9.8%）；
//   C. 桌面 1440×900：保留完整卡，占比 ≤ 3%（大画布 1048×605，66px 不算遮挡）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  { name: "phone-xs-320x480", width: 320, height: 480, touch: true, expect: "hidden" },
  { name: "phone-360x640", width: 360, height: 640, touch: true, expect: "hidden" },
  { name: "phone-390x844", width: 390, height: 844, touch: true, expect: "hidden" },
  { name: "phone-412x915", width: 412, height: 915, touch: true, expect: "hidden" },
  { name: "landscape-480x320", width: 480, height: 320, touch: true, expect: "hidden" },
  { name: "landscape-844x390", width: 844, height: 390, touch: true, expect: "slim" },
  { name: "desktop-1440", width: 1440, height: 900, touch: false, expect: "full" }
];

const readBossAlert = (page) =>
  page.evaluate(() => {
    const wrap = document.querySelector(".canvas-wrap");
    const alert = document.querySelector("#bossAlert");
    if (!wrap || !alert) return null;
    const wr = wrap.getBoundingClientRect();
    const style = getComputedStyle(alert);
    // 判定「真的看得见」：自身与画布容器都要有盒、且没被 .hidden / display:none 收掉
    const visible = style.display !== "none" && !alert.classList.contains("hidden") && wr.width > 0 && wr.height > 0;
    const r = alert.getBoundingClientRect();
    return {
      canvas: { w: Math.round(wr.width), h: Math.round(wr.height), top: +wr.top.toFixed(1), bottom: +wr.bottom.toFixed(1) },
      visible,
      box: {
        w: Math.round(r.width),
        h: Math.round(r.height),
        top: +r.top.toFixed(1),
        bottom: +r.bottom.toFixed(1),
        left: Math.round(r.left)
      },
      pct: visible ? +(((r.width * r.height) / (wr.width * wr.height)) * 100).toFixed(1) : 0,
      text: (alert.textContent || "").replace(/\s+/g, " ").trim()
    };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.touch,
        isMobile: viewport.touch
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));

      await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
      await enterGame(page, BASE_URL);
      await waitForDeferredCss(page);
      await page.waitForFunction(() => document.querySelector("#bossAlert"), null, { timeout: 20000 });
      await page.waitForTimeout(600);

      const info = await readBossAlert(page);
      assert.ok(info, `${viewport.name}：找不到 .canvas-wrap 或 #bossAlert`);

      if (viewport.expect === "hidden") {
        assert.equal(
          info.visible,
          false,
          `${viewport.name}：画布只有 ${info.canvas.w}×${info.canvas.h}，首领情报卡应隐藏（信息由地图栏承担），实际 ${JSON.stringify(info.box)}`
        );
        console.log(`PASS ${viewport.name}：画布 ${info.canvas.w}×${info.canvas.h}，首领卡已隐藏`);
      } else if (viewport.expect === "slim") {
        assert.equal(info.visible, true, `${viewport.name}：横屏档首领卡应保留（压成单行徽章），实际未显示`);
        const inside = info.box.top >= info.canvas.top - 0.5 && info.box.bottom <= info.canvas.bottom + 0.5;
        assert.ok(
          inside,
          `${viewport.name}：首领卡越出画布上下沿 ${JSON.stringify(info.box)}，画布 ${info.canvas.top}–${info.canvas.bottom}`
        );
        assert.ok(info.box.h <= 26, `${viewport.name}：横屏档首领卡必须是单行（高 ≤ 26），实际 ${info.box.w}×${info.box.h}`);
        assert.ok(
          info.pct <= 4,
          `${viewport.name}：首领卡占画布 ${info.pct}%（画布 ${info.canvas.w}×${info.canvas.h}，卡 ${info.box.w}×${info.box.h}），应 ≤ 4%`
        );
        console.log(`PASS ${viewport.name}：首领卡收成单行 ${info.box.w}×${info.box.h}，占画布 ${info.pct}%，且在画布内`);
      } else {
        assert.equal(info.visible, true, `${viewport.name}：桌面档首领卡应完整显示`);
        assert.ok(info.box.h >= 56, `${viewport.name}：桌面档首领卡应保留完整形态（高 ≥ 56），实际 ${info.box.w}×${info.box.h}`);
        assert.ok(info.pct <= 3, `${viewport.name}：首领卡占画布 ${info.pct}%，应 ≤ 3%`);
        console.log(`PASS ${viewport.name}：首领卡完整 ${info.box.w}×${info.box.h}，占画布 ${info.pct}%`);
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
