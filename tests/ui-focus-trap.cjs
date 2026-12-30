// 0.11.470：浮层焦点陷阱（键盘可达性）。
// 断言三件事，任何一条破了都说明「模态」只剩了个 aria 属性：
//   1. 浮层打开后按 Tab，焦点始终留在浮层内（不会窜到顶栏「设置/音效/导出/导入」）。
//   2. Shift+Tab 反向同样不逃出。
//   3. Escape 关闭后焦点回到触发它的那颗按钮（键盘用户不会「丢位置」）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

const active = (page, modalId) =>
  page.evaluate((id) => {
    const modal = document.getElementById(id);
    const el = document.activeElement;
    return {
      inside: Boolean(modal && el && (modal === el || modal.contains(el))),
      id: el?.id || "",
      text: (el?.textContent || "").trim().slice(0, 12)
    };
  }, modalId);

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
  await context.addInitScript(
    ({ key, save }) => {
      localStorage.setItem(key, JSON.stringify(save));
    },
    { key: SAVE_KEY, save }
  );
  const page = await context.newPage();
  await enterGame(page, BASE_URL);
  await page.waitForTimeout(600);

  const cases = [
    { button: "#bestiaryBtn", modal: "bestiaryModal" },
    { button: "#settingsBtn", modal: "settingsModal" },
    { button: "#skillBtn", modal: "skillModal" },
    { button: "#difficultyBtn", modal: "difficultyModal" }
  ];
  const results = [];
  for (const item of cases) {
    await page.click(item.button);
    await page.waitForFunction((id) => !document.getElementById(id)?.classList.contains("hidden"), item.modal, { timeout: 8000 });
    await page.waitForTimeout(250);
    const forward = [];
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("Tab");
      forward.push(await active(page, item.modal));
    }
    const backward = [];
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press("Shift+Tab");
      backward.push(await active(page, item.modal));
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    const restored = await page.evaluate(() => document.activeElement?.id || "");
    results.push({ ...item, forward, backward, restored });
  }
  await browser.close();

  for (const row of results) {
    const escaped = [...row.forward, ...row.backward].filter((step) => !step.inside);
    assert.equal(escaped.length, 0, `${row.modal} 按 Tab 时焦点逃出浮层：${JSON.stringify(escaped.slice(0, 2))}`);
    assert.equal(row.restored, row.button.slice(1), `${row.modal} 关闭后焦点没回到触发按钮，实际「${row.restored}」`);
  }
  console.log(
    `PASS 浮层焦点陷阱：${results.length} 个浮层 Tab/Shift+Tab 都不逃出，Escape 关闭后焦点回到触发按钮（${results
      .map((row) => row.modal)
      .join(" / ")}）`
  );
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
