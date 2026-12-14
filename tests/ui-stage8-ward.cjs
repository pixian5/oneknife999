// 0.11.6 第 8 关禁门力场 UI 回归：
// 1) Boss 实体必须带 rangeWard 配置；
// 2) 玩家距 Boss 220px 时目标栏出现“禁门力场 -45%”；
// 3) 玩家走到 195px 时提示消失，避免 200px 边界显示错位；
// 4) 真实普攻 220px 伤害必须是 195px 的 0.55 倍，防止只改 HUD 没改结算。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "mage-100-complete.json");

function stage8Save() {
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
    await gotoWithSave(page, BASE_URL, SAVE_KEY, stage8Save());
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "stage_008");
    await page.waitForTimeout(260);

    const setup = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      api.testApi.setPaused(true, "stage8-ward");
      api.testApi.loadMap("stage_008", 480, 780, true);
      const state = api.testApi.state();
      const boss = state.entities.find((entity) => entity.boss);
      state.player.targetId = boss.id;
      api.testApi.renderAll();
      return { ward: boss.rangeWard, bossId: boss.id };
    });
    // renderAll 的 HUD 走空闲队列，必须等一帧再读 targetHint，不能在同一次 evaluate 里立刻取。
    const readAt = async (gap) => {
      await page.evaluate(
        ({ gap }) => {
          const api = window.__ONEKNIFE_E2E__;
          const state = api.testApi.state();
          const boss = state.entities.find((entity) => entity.boss);
          state.player.targetId = boss.id;
          state.player.x = boss.x + gap;
          state.player.y = boss.y;
          api.testApi.renderAll();
        },
        { gap }
      );
      await page.waitForTimeout(80);
      return page.evaluate(() => document.querySelector("#targetHint")?.textContent || "");
    };
    const result = {
      ward: setup.ward,
      outside: await readAt(220),
      inside: await readAt(195)
    };

    // 真实普攻：同一套 Boss 配置下，220px 的伤害必须正好是 195px 的 0.55 倍。
    const hitAt = async (gap) => {
      const before = await page.evaluate(
        ({ gap }) => {
          const api = window.__ONEKNIFE_E2E__;
          api.testApi.setPaused(false);
          api.testApi.loadMap("stage_008", 480, 780, true);
          const state = api.testApi.state();
          const boss = state.entities.find((entity) => entity.boss);
          state.player.targetId = boss.id;
          state.player.x = boss.x - gap;
          state.player.y = boss.y;
          state.player.cooldowns[0] = 0;
          state.player.attackTimer = 0;
          state.player.attackGate = 0;
          state.player.invulnerable = 999;
          boss.speed = 0;
          boss.attackTimer = 999;
          boss.specialTimer = 999;
          boss.hp = boss.maxHp;
          return boss.hp;
        },
        { gap }
      );
      // 解除暂停后要等一帧战斗循环恢复，否则第一次按键会被暂停态吞掉。
      await page.waitForTimeout(120);
      // 0.11.81：原先按一次 x 再死等 700ms。全量串行跑时偶发「伤害 0」——那一次按键被吞掉，
      // 于是 220px 的伤害算出 0、整条断言全错。改成按到 boss 掉血为止（最多 3 次），
      // 每次用 waitForFunction 等结算而不是睡固定时长。
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await page.keyboard.press("x");
        const landed = await page
          .waitForFunction(
            (beforeHp) => {
              const state = window.__ONEKNIFE_E2E__?.testApi?.state?.();
              const boss = state?.entities?.find((entity) => entity.boss);
              return Boolean(boss && boss.hp < beforeHp);
            },
            before,
            { timeout: 900 }
          )
          .then(() => true)
          .catch(() => false);
        if (landed) break;
      }
      const after = await page.evaluate(() => {
        const state = window.__ONEKNIFE_E2E__.testApi.state();
        const boss = state.entities.find((entity) => entity.boss);
        return boss.hp;
      });
      return before - after;
    };
    const outsideDamage = await hitAt(220);
    const insideDamage = await hitAt(195);

    assert.deepEqual(result.ward, { maxDistance: 200, damageMult: 0.55 }, `Boss 未带禁门力场：${JSON.stringify(result)}`);
    assert.match(result.outside, /禁门力场 -45%/, `220px 应显示禁门力场：${result.outside}`);
    assert.doesNotMatch(result.inside, /禁门力场/, `195px 不应显示禁门力场：${result.inside}`);
    assert.ok(insideDamage > 0, `195px 普攻未造成伤害：${insideDamage}`);
    assert.equal(outsideDamage, Math.round(insideDamage * 0.55), `220px 伤害 ${outsideDamage} 不是 195px ${insideDamage} 的 0.55 倍`);
    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    console.log(
      `0.11.6 第8关禁门力场 UI 通过：220px="${result.outside}" 伤害 ${outsideDamage} / 195px="${result.inside}" 伤害 ${insideDamage}`
    );
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
