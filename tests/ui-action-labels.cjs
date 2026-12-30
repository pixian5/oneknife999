// 0.11.487 契约：列表里「多行同文案」的可操作按钮，必须能被读屏分出是哪一个。
//
// 背景：技能面板六个升级按钮原来全写「升级（1 点）」，屏幕阅读器逐行念过去只有一串一样的词，
// 玩家听不出升的是哪个技能（0.11.486 已修）。商店是同一类缺口：
//   - 商品行按钮只写「90 金币」，五件商品价格相同时读屏完全一样；
//   - 印记兑换行只写「800 印记」，八件绑定橙装读起来一模一样。
// 本用例在真实商店里验：每个购买 / 兑换按钮都有 aria-label、含对象名、且互不相同。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function enterTown(page) {
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  const entry = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog()))[0];
  await page.evaluate((payload) => window.__ONEKNIFE_E2E__.testApi.loadMap(payload.id, payload.x, payload.y, true), {
    id: entry.id,
    x: entry.safePoint.x,
    y: entry.safePoint.y
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    api.state().player.gold = 500;
    api.state().player.marks = 1600;
    api.renderAll();
  });
}

const readRows = (page) =>
  page.evaluate(() => {
    const pick = (sel, key) =>
      [...document.querySelectorAll(sel)].map((btn) => ({
        key: btn.getAttribute(key) || "",
        text: (btn.textContent || "").trim(),
        aria: btn.getAttribute("aria-label") || "",
        disabled: Boolean(btn.disabled)
      }));
    return { goods: pick("#shopGoods [data-buy]", "data-buy"), marks: pick("#shopGoods [data-buy-marks]", "data-buy-marks") };
  });

function assertLabelled(rows, label) {
  assert.ok(rows.length > 1, `${label}应有至少两行才谈得上「分不清」：${JSON.stringify(rows)}`);
  for (const row of rows) {
    assert.ok(row.aria, `${label}「${row.text}」没有 aria-label（读屏只会念按钮文字）`);
  }
  const uniq = new Set(rows.map((row) => row.aria));
  assert.equal(uniq.size, rows.length, `${label}各行 aria-label 必须互不相同：${JSON.stringify([...uniq])}`);
  // 名字要真的进标签里：把按钮文字去掉后，标签仍应有信息量（避免只把价格重复一遍）
  for (const row of rows) {
    assert.ok(row.aria.length > row.text.length, `${label}「${row.aria}」没有比按钮文字「${row.text}」多出对象名`);
  }
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await enterTown(page);
    await page.keyboard.press("f");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(300);
    const rows = await readRows(page);
    assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
    assertLabelled(rows.goods, "商品行");
    assertLabelled(rows.marks, "印记兑换行");
    console.log(`ui-action-labels: PASS 商品 ${rows.goods.length} 行 · 印记 ${rows.marks.length} 行，aria-label 全部可区分`);
    console.log(`  例：${rows.goods[0].text} → 「${rows.goods[0].aria}」｜${rows.marks[0].text} → 「${rows.marks[0].aria}」`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
