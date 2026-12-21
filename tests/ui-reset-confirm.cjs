// 0.11.183：重置存档的两段式确认。
// 现场：`resetGame()` 直接 clearStorage + 回选职业页，原来单击「重置」就执行，
// 顶栏和设置面板两处入口都可能误触；0.11.182 又把存档行提到设置面板首屏，风险更高。
// 本用例守四件事：
//   A. 第一次点重置**不清档**，按钮进确认态（两个入口一起变样）并给提示；
//   B. 窗口内不点，自动撤销（回普通态，存档还在）；
//   C. 第二次点击才真的清档（回选职业页 + 存档清空）；
//   D. 设置面板入口与顶栏入口共用状态：面板点一次 → 顶栏按钮也进确认态，顶栏点第二次即可清档。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

const saveBytes = (page) => page.evaluate((key) => (localStorage.getItem(key) || "").length, SAVE_KEY);
const armed = (page) =>
  page.evaluate(() => ({
    top: document.querySelector("#resetBtn").classList.contains("confirming"),
    panel: document.querySelector('[data-save-action="reset"]').classList.contains("confirming")
  }));

(async () => {
  const { browser, page, errors } = await (async () => {
    const browser = await chromium.launch(browserLaunchOptions());
    const context = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error && error.message ? error.message : error)));
    return { browser, page, errors };
  })();
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);

  const before = await saveBytes(page);
  assert.ok(before > 0, "前置条件：选完职业应已有存档");

  // A. 设置面板入口：第一次点击只进确认态。
  await page.locator("#settingsBtn").click();
  await page.waitForFunction(() => !document.querySelector("#settingsModal").classList.contains("hidden"));
  await page.locator('[data-save-action="reset"]').click();
  await page.waitForTimeout(150);
  assert.equal(await saveBytes(page), before, "第一次点重置就清了存档（确认态失效）");
  assert.deepEqual(await armed(page), { top: true, panel: true }, "第一次点重置后两个入口没有一起进确认态");
  assert.equal(await page.evaluate(() => document.body.classList.contains("class-pending")), false, "第一次点重置就把玩家踢回了选职业页");

  // B. 等确认窗口过去（CONFIRM_WINDOW_MS = 5000），确认态自动撤销。
  await page.waitForTimeout(5400);
  assert.deepEqual(await armed(page), { top: false, panel: false }, "确认窗口过后按钮没回到普通态");
  assert.equal(await saveBytes(page), before, "确认窗口过后存档被动过");

  // C. 面板入口：确认窗口已过，第一次点击只重新进确认态，第二次才清档。
  await page.locator('[data-save-action="reset"]').click();
  await page.waitForTimeout(120);
  assert.equal((await armed(page)).panel, true, "确认窗口过后第一次点击应只进确认态");
  assert.equal(await saveBytes(page), before, "确认态期间存档被动过");
  await page.locator('[data-save-action="reset"]').click();
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => document.body.classList.contains("class-pending")), "第二次点重置没有回到选职业页");
  assert.equal(await saveBytes(page), 0, "第二次点重置后存档没清空");

  // D. 顶栏入口：重新开局后点顶栏「重置」，同样要两段式。
  await page.waitForFunction(() => !document.querySelector("#classModal").classList.contains("hidden"), { timeout: 8000 });
  await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 20000 });
  await page.waitForTimeout(600);
  const fresh = await saveBytes(page);
  assert.ok(fresh > 0, "重新开局后应有新存档");
  await page.evaluate(() => document.querySelector("#resetBtn").click());
  await page.waitForTimeout(150);
  assert.equal(await saveBytes(page), fresh, "顶栏第一次点重置就清了存档");
  assert.deepEqual(await armed(page), { top: true, panel: true }, "顶栏点重置后两个入口没有一起进确认态");
  await page.evaluate(() => document.querySelector("#resetBtn").click());
  await page.waitForTimeout(400);
  assert.equal(await saveBytes(page), 0, "顶栏第二次点重置后存档没清空");

  assert.deepEqual(errors, [], `页面报错：${JSON.stringify(errors)}`);
  console.log(`PASS 重置两段式确认：首次 ${before}B 未清档 → 5s 自动撤销 → 二次清档 0B → 顶栏入口同规则（新档 ${fresh}B）`);
  await browser.close();
})();
