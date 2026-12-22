// 0.11.190：任务链在关卡数据未就绪时不能拿残缺数组算章节进度。
// 现场（0.11.189）：地图懒包未到位时 #questChainTip 写「0/1 完成」、任务链只有 1 个节点，
// 而这一章其实有 10 关；地图到位后也不会自动纠正（签名里没有「数据完整度」这一维）。
// 本用例守：
//   A. 未就绪：标题「任务链」、提示「载入中」、0 个节点，不出现「0/1」；
//   B. 放行后：自动补成 10 个节点、提示「x/10 完成」。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
let releaseMaps = () => {};
const mapsGate = new Promise((resolve) => {
  releaseMaps = resolve;
});

const readChain = (page) =>
  page.evaluate(() => ({
    title: (document.querySelector("#questChainTitle")?.textContent || "").trim(),
    tip: (document.querySelector("#questChainTip")?.textContent || "").trim(),
    nodes: document.querySelectorAll("#questChainList .quest-chain-node").length,
    mapsReady: window.__ONEKNIFE_E2E__.maps.ready === true
  }));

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
    await page.waitForFunction(() => Boolean(document.querySelector("#questChainTip")?.textContent.trim()), null, {
      timeout: 15000
    });

    const loading = await readChain(page);
    assert.equal(loading.mapsReady, false, "地图包应还被闸门扣住");
    assert.match(loading.tip, /载入中/, `未就绪时提示应写「载入中」，实际「${loading.tip}」`);
    assert.equal(loading.nodes, 0, `未就绪时不应渲染节点，实际 ${loading.nodes} 个`);
    assert.doesNotMatch(loading.tip, /\/1 完成/, `未就绪时不应出现残缺的「x/1 完成」，实际「${loading.tip}」`);

    releaseMaps();
    await page.waitForFunction(() => document.querySelectorAll("#questChainList .quest-chain-node").length === 10, null, {
      timeout: 20000
    });
    const ready = await readChain(page);
    assert.match(ready.tip, /\d+\/10 完成/, `补齐后提示应是 x/10 完成，实际「${ready.tip}」`);

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    console.log(`PASS 任务链未就绪：「${loading.title}/${loading.tip}」→ 补齐 ${ready.nodes} 节点「${ready.tip}」`);
    await context.close();
  } finally {
    releaseMaps();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
