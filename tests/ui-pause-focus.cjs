// 0.11.476：暂停时焦点交给遮罩。
// 注意本作的口径：**Esc 只恢复、不暂停**（input.js 里 Esc = 关面板 + setPaused(false)），
// 暂停入口是画布上的「Ⅱ暂停」按钮（click / 键盘 Enter）。
// 契约：焦点在「F 交互」时点暂停 → 焦点自动进 #pauseOverlay（键盘直接 Enter/空格继续）；
//      再按 Esc → 焦点还回暂停前的「F 交互」，世界恢复跑动。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

const snapshot = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return {
      id: el?.id || "",
      inOverlay: Boolean(document.getElementById("pauseOverlay")?.contains(el)),
      paused: document.body.classList.contains("paused"),
      overlayHidden: Boolean(document.getElementById("pauseOverlay")?.classList.contains("hidden"))
    };
  });

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
  const save = JSON.parse(JSON.stringify(require("../saves/mage-100-complete.json")));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  save.player.x = 300;
  save.player.y = 1080;
  save.player.hp = save.player.maxHp;
  await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save });
  const page = await context.newPage();
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.waitForTimeout(500);

  // 先把焦点放到画布上的「F 交互」键，再点「Ⅱ暂停」——模拟键盘用户在战斗中暂停。
  await page.evaluate(() => document.getElementById("interactBtn")?.focus());
  const before = await snapshot(page);

  await page.evaluate(() => document.getElementById("pauseBtn")?.click());
  await page.waitForTimeout(250);
  const paused = await snapshot(page);

  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  const resumed = await snapshot(page);

  await browser.close();

  assert.equal(before.id, "interactBtn", `准备阶段焦点没到交互键，实际「${before.id}」`);
  assert.ok(paused.paused, "点暂停按钮后 body 没进 paused 态");
  assert.ok(paused.inOverlay, `暂停后焦点应进遮罩，实际「${paused.id}」`);
  assert.ok(!resumed.paused, "再按 Esc 没继续游戏");
  assert.equal(resumed.id, "interactBtn", `继续后焦点应还回交互键，实际「${resumed.id}」`);
  assert.ok(resumed.overlayHidden, "继续后遮罩应隐藏");
  console.log("PASS 暂停焦点：暂停时焦点自动进遮罩；Esc 继续后还回 F 交互键，世界恢复跑动");
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
