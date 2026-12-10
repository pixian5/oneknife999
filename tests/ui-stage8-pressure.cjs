// 0.11.1 第 8 关局部加压回归：只抬高第 8 关普通怪与首领本体攻击，
// 第 7/9 关保持原值。用 testApi.loadMap 直接切图，读实体攻击字段，
// 不依赖走图与随机战斗，避免把平衡波动误判成配置错误。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "warrior-100-complete.json");

function completeSave() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "stage_008";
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
      { key: SAVE_KEY, save: completeSave() }
    );
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "stage_008");
    await page.waitForTimeout(220);

    const result = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      // 只读普通怪（不含精英）与首领，避免精英词缀的额外倍率干扰邻关对比。
      const read = (id) => {
        api.testApi.loadMap(id, 480, 780, true);
        const state = api.testApi.state();
        const boss = state.entities.find((entity) => entity.boss);
        const normal = state.entities.filter((entity) => entity.id?.startsWith("mob-") && !entity.elite);
        return {
          bossAttack: boss?.attack ?? 0,
          maxNormalAttack: Math.max(0, ...normal.map((entity) => entity.attack || 0))
        };
      };
      return { stage7: read("stage_007"), stage8: read("stage_008"), stage9: read("stage_009") };
    });

    // 第 8 关 Boss 与普通怪都应约为邻关的 1.3 倍；第 7/9 关必须保持同一水平。
    assert.equal(
      result.stage8.bossAttack,
      Math.round(result.stage9.bossAttack * 1.3),
      `第 8 关首领攻击应约为第 9 关 1.3 倍：${JSON.stringify(result)}`
    );
    assert.ok(
      result.stage8.maxNormalAttack > result.stage9.maxNormalAttack * 1.25,
      `第 8 关普通怪攻击应明显高于第 9 关：${JSON.stringify(result)}`
    );
    // 第 7/9 关保持各自原值（基础攻击本就相差 1 点），只要求第 8 关明显高于两侧。
    assert.ok(
      result.stage8.bossAttack > result.stage7.bossAttack && result.stage8.bossAttack > result.stage9.bossAttack,
      `第 8 关首领攻击应高于第 7/9 关：${JSON.stringify(result)}`
    );
    assert.ok(result.stage8.maxNormalAttack > result.stage7.maxNormalAttack, `第 8 关普通怪攻击应高于第 7 关：${JSON.stringify(result)}`);

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    console.log(
      `0.11.1 第8关局部加压通过：Boss ${result.stage7.bossAttack}/${result.stage8.bossAttack}/${result.stage9.bossAttack}，普通怪峰值 ${result.stage7.maxNormalAttack}/${result.stage8.maxNormalAttack}/${result.stage9.maxNormalAttack}`
    );
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
