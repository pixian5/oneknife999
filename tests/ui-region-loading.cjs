// 0.11.192：区域导航在关卡数据未就绪时不能拿残缺的 MAP_ORDER 摆窗口。
// 现场（0.11.191 闸门实测）：懒包未到位时 MAP_ORDER 只有 4 张种子图，6 格窗口凑不满——
// 列表只剩 1 个节点（当前图），提示行却照写「第 1 / 100 关」，看起来像正常但其实是残卷；
// 若当前图本身在懒包里，idx=-1 还会算出「第 0 / 100 关」。
// 本用例守：
//   A. 未就绪：提示「载入中」、只有 1 个占位节点、不出现残缺关卡编号；
//   B. 放行后：自动补成 6 格窗口，提示回到「第 N / 100 关」，当前图在窗口内。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
let releaseMaps = () => {};
const mapsGate = new Promise((resolve) => {
  releaseMaps = resolve;
});

const readRegion = (page) =>
  page.evaluate(() => ({
    tip: (document.querySelector(".region-tip")?.textContent || "").trim(),
    nodes: [...document.querySelectorAll("#regionList .region-node")].map((node) =>
      node.textContent.replace(/\s+/g, " ").trim()
    ),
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
    await page.waitForFunction(() => Boolean(document.querySelector(".region-tip")?.textContent.trim()), null, {
      timeout: 15000
    });

    const loading = await readRegion(page);
    assert.equal(loading.mapsReady, false, "地图包应还被闸门扣住");
    assert.match(loading.tip, /载入中/, `未就绪时提示应写「载入中」，实际「${loading.tip}」`);
    assert.equal(loading.nodes.length, 1, `未就绪时只应有一个占位节点，实际 ${loading.nodes.length} 个`);
    assert.doesNotMatch(loading.tip, /第 \d+\s*\/\s*100 关/, `未就绪时不应写残缺关号，实际「${loading.tip}」`);
    assert.ok(
      loading.nodes.every((text) => !/\d{3} · /.test(text)),
      `未就绪时不应渲染残缺关卡条，实际 ${JSON.stringify(loading.nodes)}`
    );

    releaseMaps();
    await page.waitForFunction(() => document.querySelectorAll("#regionList .region-node").length === 6, null, {
      timeout: 20000
    });
    const ready = await readRegion(page);
    assert.match(ready.tip, /^第 \d+ \/ 100 关$/, `补齐后提示应回到关号，实际「${ready.tip}」`);
    assert.ok(
      ready.nodes.some((text) => text.includes("灰烬村外")),
      `补齐后窗口应包含当前图，实际 ${JSON.stringify(ready.nodes)}`
    );

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    console.log(
      `PASS 区域导航未就绪：「${loading.tip}」1 个占位 → 补齐 ${ready.nodes.length} 格「${ready.tip}」`
    );
    await context.close();
  } finally {
    releaseMaps();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
