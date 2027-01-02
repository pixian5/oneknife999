// 0.11.183：重置存档的两段式确认。
// 现场：`resetGame()` 直接 clearStorage + 回选职业页，原来单击「重置」就执行，
// 顶栏和设置面板两处入口都可能误触；0.11.182 又把存档行提到设置面板首屏，风险更高。
// 本用例守四件事：
//   A. 第一次点重置**不清档**，按钮进确认态（两个入口一起变样）并给提示；
//   B. 窗口内不点，自动撤销（回普通态，存档还在）；
//   C. 第二次点击才真的清档（回选职业页 + 存档清空）；
//   D. 设置面板入口与顶栏入口共用状态：面板点一次 → 顶栏按钮也进确认态，顶栏点第二次即可清档。
// 0.11.564 追加 E：桌面端（≥761px，side-panel/game-layout 不在 class-pending 下隐藏）清档后，
// 旧局的引导条 #guideBanner 与首领情报卡 #bossAlert 不能隔着 0.9 透明度职业弹窗留在背后；
// 重新选职业开局后两者必须恢复显示（引导条回到 1/3）。测试见 runDesktopResidualHud()。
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

// 0.11.564 E：桌面端清档后检查画布上两块瞬时提示（引导条 / 首领情报卡）。
async function runDesktopResidualHud(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error && error.message ? error.message : error)));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  // 切到首图城镇安全点：确保引导条与首领情报卡都处于显示态。
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  const entry = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog()))[0];
  await page.evaluate((payload) => window.__ONEKNIFE_E2E__.testApi.loadMap(payload.id, payload.x, payload.y, true), {
    id: entry.id,
    x: entry.safePoint.x,
    y: entry.safePoint.y
  });
  await page.waitForFunction(
    () => {
      const guide = document.querySelector("#guideBanner");
      const boss = document.querySelector("#bossAlert");
      return Boolean(guide && !guide.classList.contains("hidden") && boss && !boss.classList.contains("hidden"));
    },
    null,
    { timeout: 15000 }
  );
  const readHud = () =>
    page.evaluate((key) => {
      const guide = document.querySelector("#guideBanner");
      const boss = document.querySelector("#bossAlert");
      return {
        guideHidden: guide.classList.contains("hidden"),
        guideDisplay: getComputedStyle(guide).display,
        guideText: guide.textContent.trim(),
        guideStep: document.querySelector("#guideStep")?.textContent.trim() || "",
        bossHidden: boss.classList.contains("hidden"),
        bossDisplay: getComputedStyle(boss).display,
        bossText: boss.textContent.trim(),
        classHidden: document.querySelector("#classModal").classList.contains("hidden"),
        paused: document.body.classList.contains("paused"),
        save: localStorage.getItem(key) || ""
      };
    }, SAVE_KEY);

  // 两段确认重置清档。
  await page.locator("#resetBtn").click();
  await page.waitForFunction(() => document.querySelector("#resetBtn")?.classList.contains("confirming"), null, {
    timeout: 4000
  });
  await page.locator("#resetBtn").click();
  await page.waitForFunction(() => document.body.classList.contains("class-pending"), null, { timeout: 5000 });
  await page.waitForTimeout(350);
  const afterReset = await readHud();
  assert.equal(afterReset.classHidden, false, "E1 清档后应回到职业选择页");
  assert.equal(afterReset.guideHidden, true, `E2 清档后旧引导条仍留在职业选择页背后：${afterReset.guideText}`);
  assert.equal(afterReset.guideDisplay, "none", `E3 旧引导条应 computed display=none，实际 ${afterReset.guideDisplay}`);
  assert.equal(afterReset.bossHidden, true, `E4 清档后旧首领情报卡仍留在职业选择页背后：${afterReset.bossText}`);
  assert.equal(afterReset.bossDisplay, "none", `E5 旧首领情报卡应 computed display=none，实际 ${afterReset.bossDisplay}`);
  assert.equal(afterReset.paused, false, "E6 清档回职业选择页后不能残留暂停态");
  assert.equal(afterReset.save, "", "E7 清档后存档应清空");

  // 重选职业开新档：引导条应重新显示 1/3，首领情报卡恢复显示。
  await page.locator('[data-class="warrior"]').click();
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), null, { timeout: 20000 });
  await page.waitForFunction(
    () => {
      const guide = document.querySelector("#guideBanner");
      const boss = document.querySelector("#bossAlert");
      return Boolean(
        guide && !guide.classList.contains("hidden") && guide.textContent.includes("1/3") && boss && !boss.classList.contains("hidden")
      );
    },
    null,
    { timeout: 15000 }
  );
  const afterStart = await readHud();
  assert.equal(afterStart.guideHidden, false, "E8 新开档后引导条没有重新显示");
  assert.equal(afterStart.guideDisplay, "flex", `E9 新开档后引导条 display 应恢复 flex，实际 ${afterStart.guideDisplay}`);
  assert.equal(afterStart.guideStep, "1/3", `E10 新开档后引导条应回到 1/3，实际 ${afterStart.guideStep}`);
  assert.equal(afterStart.bossHidden, false, "E11 新开档后首领情报卡没有恢复显示");
  assert.equal(afterStart.bossDisplay, "flex", `E12 新开档后首领情报卡 display 应恢复 flex，实际 ${afterStart.bossDisplay}`);
  assert.deepEqual(errors, [], `E：页面报错 ${JSON.stringify(errors)}`);
  console.log("[reset-confirm] E 桌面端清档残留提示 OK：旧引导条/首领情报卡立即收起，新档恢复 1/3 与首领卡");
  await context.close();
}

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
  await page.context().close();
  await runDesktopResidualHud(browser);
  await browser.close();
})();
