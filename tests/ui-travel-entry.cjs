// 0.11.62 完成态的「前往出口」：0.8.55 起出口不再自动触发（走入金色出口无效），
// 换图只认 T 键——触屏没有键盘，等于打完一关永远卡在本图。目标卡完成态补的
// #travelBtn 走 runTravelAction()，与 T 同一段判断。
//
// 这个用例锁四件事：
//   1. 未完成时按钮不出现（不能让人提前按、只会弹「前进出口尚未开启」）；
//   2. 完成态按钮出现，且竖屏 ≥44 高、紧凑横屏 ≥36 高（该档卡片只有 23 高）；
//   3. 按钮真的可点（卡片本身 pointer-events:none，按钮必须单独打开）；
//   4. 点一次真的换到下一张图（currentMapId 变化），不是只弹 toast。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  { name: "phone-xs-320", width: 320, height: 568, minHeight: 44 },
  { name: "landscape-480x320", width: 480, height: 320, minHeight: 36 }
];

async function audit(browser, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);

  // 1) 未完成：按钮必须藏着
  const before = await page.evaluate(() => {
    const btn = document.querySelector("#travelBtn");
    return { hidden: btn.classList.contains("hidden"), display: getComputedStyle(btn).display };
  });
  assert.equal(before.hidden, true, `${viewport.name}：未完成时「前往出口」就露出来了`);
  assert.equal(before.display, "none");

  // 2) 手动把当前图标记为已完成，按钮应露出
  // 首屏只装了 4 张种子图，`ash_outskirts` 的种子版 `exits: []`（出口在懒包里）；
  // 真实玩家走到通关早就过了启动 2.5s 的懒加载，这里显式 load 一次再点，否则 primaryExit() 为空。
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready === true, null, { timeout: 5000 });
  const mapId = await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const s = api.testApi.state();
    const p = api.modules.runtime.mapProgress();
    p.kills = p.need;
    p.bossDefeated = true;
    p.completed = true;
    // 等级差 ≥3 会先弹「确认进入」层（那条链路另有测试），这里只验按钮本身，先把等级抬开。
    s.player.level = Math.max(s.player.level, 12);
    api.testApi.renderAll();
    return s.currentMapId;
  });
  const geo = await page.evaluate(() => {
    const R = (el) => {
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height, l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    const btn = document.querySelector("#travelBtn");
    const wrap = document.querySelector("#canvasWrap");
    const canvasRect = R(wrap);
    const btnRect = R(btn);
    return {
      btn: btnRect,
      card: R(document.querySelector("#mapObjective")),
      canvas: canvasRect,
      hidden: btn.classList.contains("hidden"),
      // 0.11.202：极矮档（竖屏 ≤400×≤680 / 横屏 ≤1000×≤520）按钮被搬到画布右下角做 46×44 浮键，
      // 不再铺满卡片——这两种形态用不同断言。
      floating: btn.classList.contains("travel-float"),
      insideCanvas:
        btnRect.l >= canvasRect.l - 0.5 &&
        btnRect.t >= canvasRect.t - 0.5 &&
        btnRect.r <= canvasRect.r + 0.5 &&
        btnRect.b <= canvasRect.b + 0.5
    };
  });
  assert.equal(geo.hidden, false, `${viewport.name}：完成后「前往出口」没有出现`);
  assert.ok(geo.btn.h >= viewport.minHeight, `${viewport.name}：按钮只有 ${Math.round(geo.btn.h)}px 高`);
  if (geo.floating) {
    // 停靠档：46×44 浮键，必须落在画布矩形内（不再要求铺满卡片）
    assert.ok(geo.btn.w >= 44, `${viewport.name}：出口浮键只有 ${Math.round(geo.btn.w)}px 宽（应 ≥44）`);
    assert.ok(geo.insideCanvas, `${viewport.name}：出口浮键不在画布矩形内`);
  } else {
    assert.ok(geo.btn.w >= geo.card.w - 30, `${viewport.name}：按钮 ${Math.round(geo.btn.w)}px 宽没铺满卡片`);
  }
  assert.ok(geo.btn.b <= geo.canvas.b + 1, `${viewport.name}：按钮探出画布底部`);

  // 3) 点它必须真换图
  await page.click("#travelBtn");
  await page.waitForFunction((prev) => window.__ONEKNIFE_E2E__.testApi.state().currentMapId !== prev, mapId, { timeout: 5000 });
  const after = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().currentMapId);
  assert.notEqual(after, mapId, `${viewport.name}：点「前往出口」没有换图`);
  assert.equal(errors.length, 0, `${viewport.name}：页面报错 ${errors.join(" | ")}`);
  await context.close();
  return { name: viewport.name, from: mapId, to: after, btn: `${Math.round(geo.btn.w)}×${Math.round(geo.btn.h)}` };
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const results = [];
  for (const viewport of VIEWPORTS) results.push(await audit(browser, viewport));
  await browser.close();
  console.log(JSON.stringify({ ok: true, results }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
