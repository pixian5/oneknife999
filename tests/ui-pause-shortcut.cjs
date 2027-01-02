// 0.11.533 回归：暂停 / 继续快捷键（默认 P，可在键位设置里改键）。
//
// 背景：暂停原先只能点画布上的暂停键，且按钮 title 写「暂停（Esc）」但 Esc 实际只负责恢复；
// 0.11.533 补上可改键的暂停动作（默认 P），未改键时 P 在战斗态开/关暂停。
// 本用例在真实页面里验：
//   ① 暂停键 title 提示默认 P；P 开暂停（遮罩可见、aria-pressed=true）、再 P 恢复；
//   ② 设置面板 / 图鉴开着时按 P 被拒并提示当前层退路（不越层解冻）；
//   ③ 商店开着按 P：与暂停键同口径，先收店并恢复世界；
//   ④ 把暂停改绑 U 后：旧键 P 失效、新键 U 开合并恢复，暂停键 title 同步。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");
const payload = require("../saves/mage-100-complete.json");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

function makeSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  save.player.x = 300;
  save.player.y = 1080;
  return save;
}

const modalOpen = (page, id) => page.evaluate((modalId) => !document.getElementById(modalId).classList.contains("hidden"), id);
const waitModal = (page, id, want, label) =>
  page
    .waitForFunction(
      ({ modalId, expected }) => !document.getElementById(modalId).classList.contains("hidden") === expected,
      { modalId: id, expected: want },
      { timeout: 4000 }
    )
    .catch(() => {
      throw new Error(`${label}：${id} 没有按预期${want ? "打开" : "关闭"}`);
    });
const waitPaused = (page, want, label) =>
  page
    .waitForFunction((expected) => window.__ONEKNIFE_E2E__.meta().paused === expected, want, { timeout: 4000 })
    .catch(() => {
      throw new Error(`${label}：世界暂停态没有变成 ${want}`);
    });
const waitTitle = (page, selector, needle, label) =>
  page
    .waitForFunction(
      ({ sel, text }) => (document.querySelector(sel)?.title || "").includes(text),
      { sel: selector, text: needle },
      { timeout: 4000 }
    )
    .catch(() => {
      throw new Error(`${label}：${selector} 的 title 没有出现「${needle}」`);
    });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const save = makeSave();
    await context.addInitScript(
      ({ key, value }) => {
        if (sessionStorage.getItem("__pauseShortcutSeeded")) return;
        localStorage.setItem(key, JSON.stringify(value));
        sessionStorage.setItem("__pauseShortcutSeeded", "1");
      },
      { key: SAVE_KEY, value: save }
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await page.waitForFunction(() => document.documentElement.dataset.hudPanels === "1", null, { timeout: 15000 });

    // ① title 提示默认 P + 战斗态 P 开 / 关暂停。
    await waitTitle(page, "#pauseBtn", "快捷键 P", "暂停键初始 title");
    await page.keyboard.press("p");
    await waitPaused(page, true, "按 P 暂停");
    await page.waitForFunction(() => !document.getElementById("pauseOverlay").classList.contains("hidden"), null, { timeout: 4000 });
    assert.equal(await page.locator("#pauseBtn").getAttribute("aria-pressed"), "true", "P 暂停后 aria-pressed 应为 true");
    await page.keyboard.press("p");
    await waitPaused(page, false, "再按 P 恢复");
    await page.waitForFunction(() => document.getElementById("pauseOverlay").classList.contains("hidden"), null, { timeout: 4000 });
    assert.equal(await page.locator("#pauseBtn").getAttribute("aria-pressed"), "false", "P 恢复后 aria-pressed 应为 false");

    // ② 设置 / 图鉴开着时按 P 被拒：面板不被越层关掉，世界保持暂停，提示说清退路。
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", true, "按 O 开设置");
    await waitPaused(page, true, "设置暂停");
    await page.keyboard.press("p");
    await page.waitForTimeout(250);
    assert.equal(await modalOpen(page, "settingsModal"), true, "设置开着时 P 不应把设置面板关掉");
    assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused), true, "设置开着时 P 不应解冻世界");
    await page
      .waitForFunction(() => (document.getElementById("toast")?.textContent || "").includes("键位设置开着"), null, { timeout: 12000 })
      .catch(() => {
        throw new Error("设置开着按 P 没有提示「键位设置开着」");
      });
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", false, "再按 O 关设置");
    await waitPaused(page, false, "关设置恢复");

    await page.keyboard.press("b");
    await waitModal(page, "bestiaryModal", true, "按 B 开图鉴");
    await waitPaused(page, true, "图鉴暂停");
    await page.keyboard.press("p");
    await page.waitForTimeout(250);
    assert.equal(await modalOpen(page, "bestiaryModal"), true, "图鉴开着时 P 不应把图鉴关掉");
    assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused), true, "图鉴开着时 P 不应解冻世界");
    await page.keyboard.press("b");
    await waitModal(page, "bestiaryModal", false, "再按 B 关图鉴");
    await waitPaused(page, false, "关图鉴恢复");

    // ③ 商店开着按 P：等同暂停键，先收店并恢复世界（不让商店卡留在画面上）。
    await page.keyboard.press("f");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(150);
    await waitPaused(page, true, "开店暂停");
    await page.keyboard.press("p");
    await page.waitForFunction(() => document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 4000 });
    await waitPaused(page, false, "商店开着按 P 后恢复");

    // ④ 改键为 U：旧键 P 失效、新键 U 生效，暂停键 title 同步。
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", true, "改键前按 O");
    await page.locator('[data-keybind-action="pause"]').click();
    await page.waitForFunction(
      () => (document.querySelector('[data-keybind-action="pause"]')?.textContent || "").includes("任意键"),
      null,
      { timeout: 4000 }
    );
    await page.keyboard.press("u");
    await page.waitForFunction(() => (document.querySelector('[data-keybind-action="pause"]')?.textContent || "").trim() === "U", null, {
      timeout: 4000
    });
    await waitTitle(page, "#pauseBtn", "快捷键 U", "暂停键 title 同步");
    await page.keyboard.press("Escape");
    await waitModal(page, "settingsModal", false, "改键后 Esc 关设置");
    await waitPaused(page, false, "改键后 Esc 恢复");
    await page.keyboard.press("p");
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused), false, "暂停改绑 U 后旧键 P 仍把游戏暂停了");
    await page.keyboard.press("u");
    await waitPaused(page, true, "按新键 U 暂停");
    await page.keyboard.press("u");
    await waitPaused(page, false, "再按 U 恢复");

    assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
    console.log("ui-pause-shortcut: PASS 暂停默认 P 可改键 · 设置/图鉴守卫提示 · 商店收店恢复 · 改键 U 生效且 title 同步");
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
