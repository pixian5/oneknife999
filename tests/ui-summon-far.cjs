// 0.10.88 回归：玩家离目标 260px 时，双弱两只骨卫都必须接敌。
// 旧实现按骨卫自身到目标的距离判定 300px，左槽出生在玩家 x-42，
// 到 Boss 约 302px，会留在原地；修复后按玩家到目标判定。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1&realcast=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.locator('[data-class="taoist"]').click();
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__);
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());

  const setup = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const catalog = await api.catalog();
    const map = catalog.find((entry) => entry.id === "stage_030");
    const state = api.testApi.state();
    state.player.level = 24;
    state.player.hp = 100000;
    state.player.resource = 1000;
    state.player.runes = { summon: "twin" };
    api.testApi.loadMap("stage_030", map.bossPoint.x - 260, map.bossPoint.y, true);
    const loaded = api.testApi.state();
    loaded.player.level = 24;
    loaded.player.hp = 100000;
    loaded.player.resource = 1000;
    loaded.player.invulnerable = 120;
    loaded.player.cooldowns = [0, 0, 0, 0];
    loaded.player.runes = { summon: "twin" };
    // 隔离木桩：只留 Boss，避免最后三只杂兵抢仇恨。
    loaded.entities = loaded.entities.filter((entity) => entity.boss || entity.friendly || entity.npc || entity.summoned);
    const boss = loaded.entities.find((entity) => entity.boss);
    return { bossHp: boss.hp, bossId: boss.id, playerX: loaded.player.x, bossX: boss.x };
  });
  assert.ok(setup.bossX - setup.playerX >= 255, "测试站位应接近 260px");

  await page.keyboard.press("2");
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().entities.filter((entity) => entity.summoned).length === 2, {
    timeout: 3000
  });
  await page.waitForTimeout(2600);

  const result = await page.evaluate(() => {
    const state = window.__ONEKNIFE_E2E__.testApi.state();
    const boss = state.entities.find((entity) => entity.boss);
    return {
      bossHp: boss.hp,
      guards: state.entities
        .filter((entity) => entity.summoned)
        .map((guard) => ({
          id: guard.id,
          distBoss: Math.round(Math.hypot(guard.x - boss.x, guard.y - boss.y))
        }))
    };
  });

  assert.equal(result.guards.length, 2, "双弱应召出 2 只");
  assert.ok(setup.bossHp - result.bossHp > 0, "双弱应造成伤害");
  for (const guard of result.guards) {
    assert.ok(guard.distBoss < 120, `骨卫 ${guard.id} 未接敌，距 Boss ${guard.distBoss}px`);
  }
  assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);

  process.stdout.write(`SUMMON-FAR PASS 260px 双弱两只均接敌，2.6 秒伤害 ${setup.bossHp - result.bossHp}\n`);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
