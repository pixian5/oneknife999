// 0.11.532 回归：怪物图鉴 / 设置面板的快捷键（默认 B / O，可在键位设置里改键）。
//
// 背景：图鉴、设置此前只能点顶栏按钮，键盘玩家没有直达入口；0.11.532 把两者纳入可改键动作表。
// 本用例在真实页面里验：
//   ① 职业选择页（state 为空）：B / O 能开合图鉴与设置，不要求先选职业；
//   ② 游戏内：B 开图鉴并暂停、再按 B 关闭并恢复；O 开设置并暂停、再按 O 关闭并恢复；
//   ③ 顶栏按钮 refactor 后仍照常开关；
//   ④ 改键：把图鉴改到 Y 后，旧键 B 不再打开、新键 Y 生效，顶栏 title 同步；
//   ⑤ 商店开着按 O：沿用设置按钮口径，先收店再由设置接管暂停；
//   ⑥ 深层三选一盖着时按 O / B 被拒并提示先选祝福，不能把设置叠上去接管暂停。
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
const waitText = (page, selector, needle, label) =>
  page
    .waitForFunction(
      ({ sel, text }) => (document.querySelector(sel)?.innerText || "").includes(text),
      { sel: selector, text: needle },
      { timeout: 4000 }
    )
    .catch(() => {
      throw new Error(`${label}：${selector} 没有出现「${needle}」`);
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
    // ① 职业选择页（无存档、state 为空）：B / O 也要能开关。
    const titleContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const titlePage = await titleContext.newPage();
    const titleErrors = [];
    titlePage.on("pageerror", (error) => titleErrors.push(error.message));
    await titlePage.goto(BASE_URL, { waitUntil: "load", timeout: 20000 });
    await titlePage.waitForFunction(() => window.__oneknifeGameBooted === true && Boolean(window.__ONEKNIFE_E2E__), null, {
      timeout: 30000
    });
    await titlePage.keyboard.press("b");
    await waitModal(titlePage, "bestiaryModal", true, "title 按 B");
    await titlePage.keyboard.press("b");
    await waitModal(titlePage, "bestiaryModal", false, "title 再按 B");
    await titlePage.keyboard.press("o");
    await waitModal(titlePage, "settingsModal", true, "title 按 O");
    await titlePage.keyboard.press("o");
    await waitModal(titlePage, "settingsModal", false, "title 再按 O");
    assert.equal(titleErrors.length, 0, `title 页报错：${titleErrors.join(" | ")}`);
    await titleContext.close();

    // ② 游戏内：真实读档进入城镇附近，HUD 懒包就绪后再验。
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const save = makeSave();
    await context.addInitScript(
      ({ key, value }) => {
        if (sessionStorage.getItem("__shortcutSeeded")) return;
        localStorage.setItem(key, JSON.stringify(value));
        sessionStorage.setItem("__shortcutSeeded", "1");
      },
      { key: SAVE_KEY, value: save }
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await page.waitForFunction(() => document.documentElement.dataset.hudPanels === "1", null, { timeout: 15000 });

    const titles = await page.evaluate(() => ({
      bestiary: document.getElementById("bestiaryBtn")?.title || "",
      settings: document.getElementById("settingsBtn")?.title || ""
    }));
    assert.ok(titles.bestiary.includes("B"), `图鉴按钮 title 应提示默认 B：${titles.bestiary}`);
    assert.ok(titles.settings.includes("O"), `设置按钮 title 应提示默认 O：${titles.settings}`);

    // B 开图鉴：暂停并显示；再按 B 关闭并恢复。
    await page.keyboard.press("b");
    await waitModal(page, "bestiaryModal", true, "游戏内按 B");
    await waitPaused(page, true, "B 开图鉴");
    await page.keyboard.press("b");
    await waitModal(page, "bestiaryModal", false, "游戏内再按 B");
    await waitPaused(page, false, "关闭图鉴");

    // O 开设置：暂停、键位表包含两个新动作且默认显示 B / O；再按 O 关闭并恢复。
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", true, "游戏内按 O");
    await waitPaused(page, true, "O 开设置");
    await page.waitForFunction(() => document.querySelectorAll("#keybindList .keybind-row").length >= 15, null, { timeout: 8000 });
    const rows = await page.evaluate(() => ({
      count: document.querySelectorAll("#keybindList .keybind-row").length,
      bestiary: document.querySelector('[data-keybind-action="bestiary"]')?.textContent?.trim() || "",
      settings: document.querySelector('[data-keybind-action="settings"]')?.textContent?.trim() || "",
      pause: document.querySelector('[data-keybind-action="pause"]')?.textContent?.trim() || ""
    }));
    assert.equal(rows.count, 15, `键位表应有 15 行动作（原 12 + 图鉴 + 设置 + 暂停），实际 ${rows.count}`);
    assert.equal(rows.bestiary, "B", `图鉴默认键应为 B，实际 ${rows.bestiary}`);
    assert.equal(rows.settings, "O", `设置默认键应为 O，实际 ${rows.settings}`);
    assert.equal(rows.pause, "P", `暂停默认键应为 P，实际 ${rows.pause}`);
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", false, "游戏内再按 O");
    await waitPaused(page, false, "关闭设置");

    // ③ 顶栏按钮入口重构后仍照常开关（浮层盖住顶栏，关闭走浮层自己的「关闭」按钮）。
    await page.locator("#bestiaryBtn").click();
    await waitModal(page, "bestiaryModal", true, "点图鉴按钮");
    await page.locator("[data-close-bestiary]").click();
    await waitModal(page, "bestiaryModal", false, "点图鉴关闭按钮");
    await waitPaused(page, false, "点关闭后图鉴暂停解除");
    await page.locator("#settingsBtn").click();
    await waitModal(page, "settingsModal", true, "点设置按钮");
    await page.locator("[data-close-settings]").click();
    await waitModal(page, "settingsModal", false, "点设置关闭按钮");
    await waitPaused(page, false, "点关闭后设置暂停解除");

    // ④ 改键：图鉴改绑 Y 后旧键 B 失效、新键 Y 生效，且按钮 title 跟着同步。
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", true, "改键前按 O");
    await page.locator('[data-keybind-action="bestiary"]').click();
    await waitText(page, '[data-keybind-action="bestiary"]', "按任意键", "进入改键捕获");
    await page.keyboard.press("y");
    await waitText(page, '[data-keybind-action="bestiary"]', "Y", "图鉴改绑 Y");
    await waitTitle(page, "#bestiaryBtn", "快捷键 Y", "图鉴按钮 title 同步");
    await page.keyboard.press("Escape");
    await waitModal(page, "settingsModal", false, "改键后 Esc 关设置");
    await waitPaused(page, false, "改键后 Esc");
    await page.keyboard.press("b");
    await page.waitForTimeout(200);
    assert.equal(await modalOpen(page, "bestiaryModal"), false, "图鉴改绑 Y 后旧键 B 仍打开了图鉴");
    await page.keyboard.press("y");
    await waitModal(page, "bestiaryModal", true, "按新键 Y 开图鉴");
    await waitPaused(page, true, "按 Y 开图鉴");
    await page.keyboard.press("y");
    await waitModal(page, "bestiaryModal", false, "再按 Y 关图鉴");
    await waitPaused(page, false, "关图鉴恢复");

    // ⑤ 商店开着按 O：与点设置按钮同口径，先收店，再由设置接管暂停，关闭设置后世界恢复、商店不回来。
    await page.keyboard.press("f");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(150);
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", true, "商店上按 O");
    await page.waitForFunction(() => document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 4000 });
    assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused), true, "商店上按 O 后世界被解冻了");
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", false, "关闭压在商店上的设置");
    await waitPaused(page, false, "关闭设置后恢复");
    assert.equal(await modalOpen(page, "shopCard"), false, "关闭设置后商店又冒出来了");

    // ⑥ 深层三选一盖着时 B / O 被拒：设置不能叠上来接管暂停，提示要教玩家先选祝福。
    await page.evaluate(() => document.getElementById("abyssBlessingModal").classList.remove("hidden"));
    await page.keyboard.press("o");
    await page.waitForTimeout(250);
    assert.equal(await modalOpen(page, "settingsModal"), false, "祝福面板盖着时 O 仍把设置叠了上来");
    // toast 是 1.8s × 最多 5 条的队列，前面面板开合提示最多要排 ~10s 才轮到这条。
    await page
      .waitForFunction(() => (document.getElementById("toast")?.textContent || "").includes("先选一张深层祝福"), null, { timeout: 15000 })
      .catch(() => {
        throw new Error("祝福守卫提示没有出现（toast 队列里未排到「先选一张深层祝福」）");
      });
    await page.keyboard.press("b");
    await page.waitForTimeout(200);
    assert.equal(await modalOpen(page, "bestiaryModal"), false, "祝福面板盖着时 B 仍把图鉴叠了上来");
    await page.evaluate(() => document.getElementById("abyssBlessingModal").classList.add("hidden"));

    assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
    console.log(`ui-panel-shortcuts: PASS 图鉴 B / 设置 O · 键位表 ${rows.count} 行 · 改键 Y 生效且 title 同步 · 商店叠层与祝福守卫正常`);
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
