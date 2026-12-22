// 0.11.188：首屏「已通关多少张」与图鉴总数都必须在数据未就绪时如实说话。
// 现场：首屏只装 4 张手工图种子，96 张生成图在 chunks/maps.js 懒加载；
// 终局条原来直接按已加载的地图算，地图包没到时写「图鉴 0/4」——玩家会以为图鉴只有 4 种。
// 本用例守两件：
//   A. 地图未就绪时终局条写「图鉴 载入中」，且不出现「0/4」这种残卷；
//   B. 地图包到位后终局条必须自己变成「x/106」——HUD 的图鉴全集缓存要跟着「已就绪」这一维失效，
//      否则会永远停在「图鉴 0/4」（线上 0.11.188 实测到的残留问题）。
// （「通关数按存档算」的纯函数口径由 tests/unit/cleared-map-count.test.mjs 覆盖。）
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
// 闸门：扣住地图包，读一次 HUD，再放行。
let releaseMaps = () => {};
const mapsGate = new Promise((resolve) => {
  releaseMaps = resolve;
});

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.route("**/chunks/maps.js*", async (route) => {
      await mapsGate;
      await route.continue().catch(() => {});
    });

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    // 等终局条被 HUD 画出来（HUD 是首帧后空闲回调里动态加载的）。
    await page.waitForFunction(() => /难度/.test(document.querySelector("#endgameLine")?.textContent || ""), null, {
      timeout: 15000
    });

    const loading = await page.evaluate(() => ({
      text: (document.querySelector("#endgameLine")?.textContent || "").trim(),
      mapsReady: window.__ONEKNIFE_E2E__.maps.ready === true
    }));
    assert.equal(loading.mapsReady, false, "地图包应还被闸门扣住（否则测不出未就绪窗口）");
    assert.match(loading.text, /图鉴 载入中/, `未就绪时图鉴段应写「载入中」，实际「${loading.text}」`);
    assert.doesNotMatch(loading.text, /图鉴 0\/4/, `未就绪时不应出现残卷 0/4，实际「${loading.text}」`);

    // B. 放行地图包：终局条要自己补齐到 x/106，不许停在 0/4。
    releaseMaps();
    await page.waitForFunction(() => /图鉴 \d+\/106/.test(document.querySelector("#endgameLine")?.textContent || ""), null, {
      timeout: 20000
    });
    const ready = await page.evaluate(() => (document.querySelector("#endgameLine")?.textContent || "").trim());
    assert.match(ready, /图鉴 \d+\/106/, `地图就绪后图鉴总数应是 106，实际「${ready}」`);

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    console.log(`PASS 终局条未就绪「${loading.text}」→ 就绪「${ready}」`);
    await context.close();
  } finally {
    releaseMaps();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
