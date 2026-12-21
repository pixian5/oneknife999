// 0.11.184：导入存档两段式确认。
// 现场：`$("importBtn").click() → $("importFile").click()`，选完文件 `importSave(file)` 会**覆盖**当前存档。
// 与重置同级（旧存档被覆盖后找不回来），但原来单击就开文件选择框、选完即覆盖，没有任何确认。
// 本用例守三件事：
//   A. 第一次点导入**不弹文件框**，按钮进确认态（顶栏 + 设置面板一起变样）并给提示；
//   B. 窗口内不点 → 自动撤销，仍然不弹文件框；
//   C. 第二次点击才真的拉起文件选择框（顶栏入口同规则）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const armed = (page) =>
  page.evaluate(() => ({
    top: document.querySelector("#importBtn").classList.contains("confirming"),
    panel: document.querySelector('[data-save-action="import"]').classList.contains("confirming")
  }));

// 点一下并观察 800ms 内有没有 filechooser —— 有就返回 true（= 直接开了文件框，说明没拦住）。
const clickAndWatchFileChooser = async (page, click) => {
  const chooser = page
    .waitForEvent("filechooser", { timeout: 800 })
    .then(() => true)
    .catch(() => false);
  await click();
  return chooser;
};

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error && error.message ? error.message : error)));
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);

  await page.locator("#settingsBtn").click();
  await page.waitForFunction(() => !document.querySelector("#settingsModal").classList.contains("hidden"));

  // A. 面板入口第一次点击：只进确认态，不弹文件框。
  const firstOpened = await clickAndWatchFileChooser(page, () => page.locator('[data-save-action="import"]').click());
  assert.equal(firstOpened, false, "第一次点导入就弹出了文件选择框（确认态没拦住）");
  assert.deepEqual(await armed(page), { top: true, panel: true }, "第一次点导入后两个入口没有一起进确认态");

  // B. 等确认窗口过去（CONFIRM_WINDOW_MS = 5000），确认态撤销、仍然不弹。
  await page.waitForTimeout(5400);
  assert.deepEqual(await armed(page), { top: false, panel: false }, "确认窗口过后导入按钮没回到普通态");
  const afterTimeoutOpened = await clickAndWatchFileChooser(page, () => page.locator('[data-save-action="import"]').click());
  assert.equal(afterTimeoutOpened, false, "确认窗口过后第一次点击仍直接弹出了文件框");
  assert.deepEqual((await armed(page)).panel, true, "确认窗口过后第一次点击应只进确认态");

  // C. 同一次确认窗口内第二次点击：才真正拉起文件选择框。
  const secondOpened = await clickAndWatchFileChooser(page, () => page.locator('[data-save-action="import"]').click());
  assert.equal(secondOpened, true, "第二次点导入没有拉起文件选择框");
  assert.deepEqual(await armed(page), { top: false, panel: false }, "导入执行后按钮应回到普通态");

  // D. 顶栏入口同规则。
  await page.locator("#settingsModal [data-close-settings]").click();
  await page.waitForTimeout(200);
  const topFirst = await clickAndWatchFileChooser(page, () => page.evaluate(() => document.querySelector("#importBtn").click()));
  assert.equal(topFirst, false, "顶栏第一次点导入就弹出了文件框");
  assert.deepEqual(await armed(page), { top: true, panel: true }, "顶栏点导入后两个入口没有一起进确认态");
  const topSecond = await clickAndWatchFileChooser(page, () => page.evaluate(() => document.querySelector("#importBtn").click()));
  assert.equal(topSecond, true, "顶栏第二次点导入没有拉起文件选择框");

  assert.deepEqual(errors, [], `页面报错：${JSON.stringify(errors)}`);
  console.log("PASS 导入两段式确认：首点不弹框 + 两入口同状态 → 5s 撤销 → 二次才拉起文件框（顶栏同规则）");
  await browser.close();
})();
