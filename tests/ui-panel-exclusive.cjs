// 0.11.556 回归：只读面板（技能 / 图鉴 / 难度）与设置互斥，同一时刻台前只保留最上面那一个。
// 缺口现场：
//   图鉴开着按 K → 技能面板开在背后（被图鉴盖住，画面毫无反应）；再按 B 关图鉴 → 技能面板突然露出来；
//   设置开着按 B → 图鉴开在设置背后，按 O 关设置后反而停在「图鉴 + 暂停」；
//   难度面板开着按 K / B → 同样在背后叠一层，关掉难度后才冒头。
// 预期：按另一个面板的快捷键 = 直接切过去（旧面板收起、暂停 reason 仍为 panel）；
// 按 O / 设置按钮 = 收起只读面板再由 settings 接管；从设置里按 B / K 也能直接切到对应面板。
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

const PANEL_IDS = ["skillModal", "bestiaryModal", "difficultyModal", "settingsModal"];
const visiblePanels = (page) =>
  page.evaluate((ids) => ids.filter((id) => !document.getElementById(id).classList.contains("hidden")), PANEL_IDS);
const pausedNow = (page) => page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused);
const waitPanels = (page, want, label) =>
  page
    .waitForFunction(
      ({ ids, expected }) =>
        JSON.stringify(ids.filter((id) => !document.getElementById(id).classList.contains("hidden"))) === JSON.stringify(expected),
      { ids: PANEL_IDS, expected: want },
      { timeout: 4000 }
    )
    .catch(async () => {
      const now = await visiblePanels(page);
      throw new Error(`${label}：期望台前面板=${JSON.stringify(want)}，实际=${JSON.stringify(now)}`);
    });
const waitPaused = (page, want, label) =>
  page
    .waitForFunction((expected) => window.__ONEKNIFE_E2E__.meta().paused === expected, want, { timeout: 4000 })
    .catch(async () => {
      throw new Error(`${label}：世界暂停态期望 ${want}，实际 ${await pausedNow(page)}`);
    });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const save = makeSave();
    await context.addInitScript(
      ({ key, value }) => {
        if (sessionStorage.getItem("__panelExclusiveSeeded")) return;
        localStorage.setItem(key, JSON.stringify(value));
        sessionStorage.setItem("__panelExclusiveSeeded", "1");
      },
      { key: SAVE_KEY, value: save }
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await page.waitForFunction(() => document.documentElement.dataset.hudPanels === "1", null, { timeout: 15000 });

    // A：图鉴开着按 K → 直接切到技能面板，不能两层同时可见。
    await page.keyboard.press("b");
    await waitPanels(page, ["bestiaryModal"], "A1 按 B 开图鉴");
    await waitPaused(page, true, "A1 图鉴暂停");
    await page.keyboard.press("k");
    await waitPanels(page, ["skillModal"], "A2 图鉴开着按 K 应切到技能面板（不能留图鉴在背后）");
    await waitPaused(page, true, "A2 技能面板仍暂停");
    await page.keyboard.press("k");
    await waitPanels(page, [], "A3 再按 K 关技能面板");
    await waitPaused(page, false, "A3 关技能面板恢复");

    // B：技能面板开着按 B → 切到图鉴。
    await page.keyboard.press("k");
    await waitPanels(page, ["skillModal"], "B1 按 K 开技能面板");
    await page.keyboard.press("b");
    await waitPanels(page, ["bestiaryModal"], "B2 技能面板开着按 B 应切到图鉴（不能留技能在背后）");
    await waitPaused(page, true, "B2 图鉴暂停");
    await page.keyboard.press("b");
    await waitPanels(page, [], "B3 再按 B 关图鉴");
    await waitPaused(page, false, "B3 关图鉴恢复");

    // C：图鉴开着按 O → 收起图鉴、设置接管；再按 O 关闭设置后直接恢复运行。
    await page.keyboard.press("b");
    await waitPanels(page, ["bestiaryModal"], "C1 按 B 开图鉴");
    await page.keyboard.press("o");
    await waitPanels(page, ["settingsModal"], "C2 图鉴开着按 O 应只留设置面板");
    await waitPaused(page, true, "C2 设置暂停");
    await page.keyboard.press("o");
    await waitPanels(page, [], "C3 再按 O 关设置（不能退回图鉴）");
    await waitPaused(page, false, "C3 关设置后恢复运行");

    // D：设置开着按 K / B → 直接切到对应面板，settings 必须收起。
    await page.keyboard.press("o");
    await waitPanels(page, ["settingsModal"], "D1 按 O 开设置");
    await page.keyboard.press("k");
    await waitPanels(page, ["skillModal"], "D2 设置开着按 K 应切到技能面板");
    await waitPaused(page, true, "D2 技能面板暂停");
    await page.keyboard.press("o");
    await waitPanels(page, ["settingsModal"], "D3 技能面板开着按 O 应切回设置");
    await page.keyboard.press("b");
    await waitPanels(page, ["bestiaryModal"], "D4 设置开着按 B 应切到图鉴");
    await waitPaused(page, true, "D4 图鉴暂停");
    await page.keyboard.press("Escape");
    await waitPanels(page, [], "D5 Esc 关图鉴");
    await waitPaused(page, false, "D5 Esc 恢复运行");

    // E：难度面板开着按 K → 切到技能面板；随后 Esc 全清。
    await page.locator("#difficultyBtn").click();
    await waitPanels(page, ["difficultyModal"], "E1 点顶栏开难度面板");
    await waitPaused(page, true, "E1 难度面板暂停");
    await page.keyboard.press("k");
    await waitPanels(page, ["skillModal"], "E2 难度面板开着按 K 应切到技能面板");
    await waitPaused(page, true, "E2 技能面板暂停");
    await page.keyboard.press("Escape");
    await waitPanels(page, [], "E3 Esc 关技能面板");
    await waitPaused(page, false, "E3 Esc 恢复运行");

    assert.deepEqual(errors, [], `页面不应报错：${errors.join(" | ")}`);
    console.log("PASS ui-panel-exclusive A1-A3 B1-B3 C1-C3 D1-D5 E1-E3");
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL ui-panel-exclusive", error.message);
  process.exit(1);
});
