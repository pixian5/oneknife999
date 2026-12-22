// 0.11.187：图鉴在地图懒包未就绪时的「载入中」状态。
// 现场：图鉴分组读 MAP_ORDER，首屏只有 4 张手工图种子（第 1 章 4 种），96 张生成图要等 chunks/maps.js。
// 实测（localhost）：打开图鉴瞬间是「第1章 · 灰烬边境 0/4」、统计「0 / 4（0%）」，约 1.6 秒后才变成 10 章 106 种；
// 弱网更久——这段时间玩家会以为图鉴只有 4 种，且面板里没有任何「还在加载」的提示。
// 本用例守三件事：
//   A. 地图未就绪时打开图鉴：统计写「载入中…」、列表给状态行（不是先给一张假的 0/4 图鉴）；
//   B. 点图鉴会主动触发地图加载（不等启动定时器），载入完成后自动补齐；
//   C. 补齐后是 10 章、统计「0 / 106（0%）」，且状态行消失。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
// 把地图懒包压慢 2.5 秒，稳定复现「未就绪就要看图鉴」的窗口，且不依赖真实弱网。
const MAPS_DELAY_MS = 2500;

const readPanel = (page) =>
  page.evaluate(() => {
    const list = document.querySelector("#bestiaryList");
    return {
      stats: document.querySelector("#bestiaryStats").textContent.trim(),
      loadingText: (list.querySelector(".bestiary-loading")?.textContent || "").trim(),
      chapters: document.querySelectorAll("#bestiaryList .bestiary-chapter-head").length
    };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error && error.message ? error.message : error)));

  // 只压慢地图包，其它请求不受影响。
  let mapRequests = 0;
  await page.route("**/chunks/maps.js*", async (route) => {
    mapRequests += 1;
    await new Promise((resolve) => setTimeout(resolve, MAPS_DELAY_MS));
    await route.continue().catch(() => {});
  });

  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);

  // A. 地图未就绪就打开图鉴：必须是「载入中」，不能是「0/4」的假图鉴。
  await page.click("#bestiaryBtn");
  await page.waitForFunction(() => !document.querySelector("#bestiaryModal").classList.contains("hidden"));
  const loading = await readPanel(page);
  assert.equal(loading.chapters, 0, `地图未就绪时不应渲染章节列表，实际 ${loading.chapters} 章`);
  assert.match(loading.stats, /载入中/, `地图未就绪时统计应写「载入中…」，实际「${loading.stats}」`);
  assert.match(loading.loadingText, /加载中/, `地图未就绪时应给状态行，实际「${loading.loadingText}」`);

  // B/C. 载入完成后自动补齐：10 章、统计 0 / 106。
  await page.waitForFunction(() => document.querySelectorAll("#bestiaryList .bestiary-chapter-head").length === 10, null, {
    timeout: 15000
  });
  const ready = await readPanel(page);
  assert.equal(ready.chapters, 10, `载入完成后应是 10 章，实际 ${ready.chapters}`);
  assert.equal(ready.loadingText, "", "载入完成后状态行应消失");
  assert.match(ready.stats, /106/, `载入完成后统计应含 106，实际「${ready.stats}」`);
  assert.ok(mapRequests >= 1, "地图懒包没有被请求");

  // 面板关掉再开：直接是完整图鉴（不应回退回载入中）。
  await page.locator("#bestiaryModal .modal-close").click();
  await page.waitForTimeout(150);
  await page.click("#bestiaryBtn");
  await page.waitForTimeout(250);
  const reopened = await readPanel(page);
  assert.equal(reopened.chapters, 10, `重开图鉴应为 10 章，实际 ${reopened.chapters}`);
  assert.doesNotMatch(reopened.stats, /载入中/, "地图已就绪后重开图鉴又显示载入中");

  assert.deepEqual(errors, [], `页面报错：${JSON.stringify(errors)}`);
  console.log(
    `PASS 图鉴载入中：未就绪「${loading.stats}」→ 补齐 ${ready.chapters} 章「${ready.stats}」` +
      `（地图请求 ${mapRequests} 次，重开仍 ${reopened.chapters} 章）`
  );
  await browser.close();
})();
