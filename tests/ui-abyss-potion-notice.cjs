// 0.11.433 回归：深层入场被「限带」削瓶时，层号 toast 必须把瓶数变化说清楚。
// 旧文案只说「限带 4 瓶」，法师带 9 瓶进层后会静默变 4 瓶——玩家读成「药水凭空消失、金币白花」。
// 这条用例走真实键盘 T（下潜）路径，不直接调内部函数，确保测的是线上行为。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "mage-100-complete.json");

function abyssSave() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  // 烬火档 + 法师 = 深层携带上限 4 瓶（endgame.js deepCapByClass）；带 9 瓶进层必然被削。
  save.difficulty = "ember";
  save.currentMapId = "abyss-F2";
  save.abyssFloor = 2;
  save.abyssBest = 2;
  save.player.potion = 9;
  save.player.x = 240;
  save.player.y = 705;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F2"] = {
    kills: 5,
    need: 5,
    bossDefeated: true,
    completed: true,
    rewardClaimed: true,
    completionAnnounced: true,
    resourceClaimed: false,
    siteClaimed: false,
    killAnnounced: true
  };
  return save;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await gotoWithSave(page, BASE_URL, SAVE_KEY, abyssSave());
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F2");
    await page.waitForTimeout(600);
    await page.keyboard.press("t");
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F3", null, { timeout: 10000 });
    await page.waitForTimeout(400);
    const read = () =>
      page.evaluate(() => ({
        toasts: Array.from(document.querySelectorAll("#toast, .toast"))
          .map((node) => node.textContent.trim())
          .filter(Boolean),
        potion: window.__ONEKNIFE_E2E__.snapshot()?.player?.potion,
        cap: window.__ONEKNIFE_E2E__.modules.runtime.state?.potionCap
      }));
    let out = await read();
    // toast 文本留存在 DOM 里，但可能已被下一条覆盖；轮询 3 秒直到拿到层号那条。
    for (let i = 0; i < 15 && !out.toasts.some((text) => text.includes("深层第 3 层")); i += 1) {
      await page.waitForTimeout(200);
      out = await read();
    }
    const line = out.toasts.find((text) => text.includes("深层第 3 层")) || "";
    assert.ok(line, `没有拿到层号 toast：${JSON.stringify(out.toasts)}`);
    const match = /限带 4 瓶（带 (\d+) → 4）/.exec(line);
    assert.ok(match, `削瓶文案没说清瓶数变化：${line}`);
    assert.ok(Number(match[1]) > 4, `削瓶前瓶数应大于 4：${line}`);
    assert.equal(out.potion, 4, `进层后药水应被削到 4 瓶，实际 ${out.potion}`);
    assert.equal(out.cap, 4, `本层携带上限应为 4，实际 ${out.cap}`);
    assert.deepEqual(errors, [], `出现页面错误：${errors.join("; ")}`);
    console.log(`PASS 按 T 下潜削瓶文案：${line}`);

    // 第二个场景：直接读档停在深层（刷新 / 重开浏览器）同样会被削瓶，boot 是静默 loadMap，
    // 旧版刷新后玩家只会看到药水变少。这里必须也能读到同口径的量化提示。
    await context.close();
    const context2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page2 = await context2.newPage();
    const errors2 = [];
    page2.on("pageerror", (error) => errors2.push(error.message));
    const seed = abyssSave();
    seed.player.potion = 9;
    await gotoWithSave(page2, BASE_URL, SAVE_KEY, seed);
    // 整套 UI 连跑时首帧偶发慢（本地静态服务 + 多个 Chromium 抢核），读档场景多给一倍时间。
    await page2.waitForLoadState("domcontentloaded");
    await page2.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F2", null, { timeout: 30000 });
    let bootToasts = [];
    for (let i = 0; i < 20; i += 1) {
      bootToasts = await page2.evaluate(() =>
        Array.from(document.querySelectorAll("#toast, .toast"))
          .map((node) => node.textContent.trim())
          .filter(Boolean)
      );
      if (bootToasts.some((text) => /限带 4 瓶（带 \d+ → 4）/.test(text))) break;
      await page2.waitForTimeout(200);
    }
    const bootLine = bootToasts.find((text) => /限带 4 瓶（带 \d+ → 4）/.test(text)) || "";
    assert.ok(bootLine, `读档进深层没有量化削瓶提示：${JSON.stringify(bootToasts)}`);
    assert.deepEqual(errors2, [], `读档场景出现页面错误：${errors2.join("; ")}`);
    console.log(`PASS 读档进深层削瓶文案：${bootLine}`);
    await context2.close();
  } finally {
    await context.close();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
