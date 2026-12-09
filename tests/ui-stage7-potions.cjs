// 0.11.0 第 7 关入口补药回归：首次进关 +2 瓶；重复进图、死亡复活不再补。
// 用 testApi.loadMap 直接切图，不依赖真实走图；存档只改 visitedMaps/potion，避免受旧档影响。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "warrior-100-complete.json");

function stage7Save() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "stage_007";
  save.player.potion = 0;
  save.player.visitedMaps = save.player.visitedMaps || {};
  // 模拟第一次到第 7 关：清掉首访标记，loadMap 才会发入口补给。
  save.player.visitedMaps.stage_007 = false;
  return save;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.evaluate(
      ({ key, save }) => {
        localStorage.setItem(key, JSON.stringify(save));
        location.reload();
      },
      { key: SAVE_KEY, save: stage7Save() }
    );
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "stage_007");
    await page.waitForTimeout(220);

    const result = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const initial = api.testApi.state();
      const firstVisitPotion = initial.player.potion;
      const firstVisitMarked = Boolean(initial.player.visitedMaps?.stage_007);

      api.testApi.loadMap("stage_007", 480, 780, true);
      const reenterPotion = api.testApi.state().player.potion;

      api.testApi.state().player.potion = 0;
      api.testApi.loadMap("stage_007", 480, 780, true, true);
      const revivePotion = api.testApi.state().player.potion;

      return { firstVisitPotion, firstVisitMarked, reenterPotion, revivePotion };
    });

    assert.equal(result.firstVisitPotion, 2, `首次进第 7 关应 +2 瓶：${JSON.stringify(result)}`);
    assert.equal(result.firstVisitMarked, true, "首次进关后应写入 visitedMaps");
    assert.equal(result.reenterPotion, 2, `重复进图不应再补：${result.reenterPotion}`);
    assert.equal(result.revivePotion, 0, `死亡复活不应再补：${result.revivePotion}`);

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    console.log("0.11.0 第7关入口补药通过：首访 +2、重复进图不补、死亡复活不补");
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
