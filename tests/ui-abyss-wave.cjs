// 0.11.235：深层首领「震地追踪」回归。
// 起因此前是「玩家站桩在首领射程外，首领一直干瞪眼」——烬火档没有追击（chase 0），
// 首领 reach ≈ 104、法师射程 220，于是远程整场零首领伤害。本用例守住三点：
//   1) 站得远（> bossReach）时会生成 kind=wave 的危险区，且落点压在玩家脚下；
//   2) 站得近（贴脸）时不生成 wave，避免把近战职业一起惩罚；
//   3) 百图主线（非深层）不生成 wave——这条只在无尽深层生效。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

function saveAt(mapId, floor) {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = mapId;
  save.abyssFloor = floor;
  save.abyssBest = Math.max(floor, Number(save.abyssBest) || 0);
  save.player.hp = 0; // 0 = 让运行时按最大生命补满
  return save;
}

// 把玩家摆到离首领指定距离处，并关掉无敌（要真的看承伤，不只是看红圈）。
async function parkAwayFromBoss(page, gap) {
  return page.evaluate((wantGap) => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const state = api.state();
    const boss = state.entities.find((entity) => entity.boss && entity.alive);
    if (!boss) throw new Error("当前地图没有存活首领");
    boss.waveTimer = undefined;
    state.player.invulnerable = 999;
    state.player.hp = 1000000; // 只验证「有没有震波」，不让血量干扰
    const dir = boss.x > state.width / 2 ? -1 : 1;
    state.player.x = boss.x + wantGap * dir;
    state.player.y = boss.y;
    const maxX = (state.map && state.map.width ? state.map.width : 4000) - 60;
    state.player.x = Math.max(60, Math.min(maxX, state.player.x));
    return { bossX: boss.x, bossY: boss.y, playerX: state.player.x, gap: Math.abs(state.player.x - boss.x) };
  }, gap);
}

function readWaves(page) {
  return page.evaluate(() => {
    const state = window.__ONEKNIFE_E2E__.testApi.state();
    const waves = (state.hazards || []).filter((h) => h.kind === "wave");
    return {
      count: waves.length,
      atPlayer: waves.length > 0 ? Math.hypot(waves[0].x - state.player.x, waves[0].y - state.player.y) < 1.5 : false,
      radius: waves.length > 0 ? waves[0].r : 0
    };
  });
}

async function waitWave(page, timeout) {
  await page.waitForFunction(
    () => {
      const state = window.__ONEKNIFE_E2E__?.testApi?.state?.();
      return Boolean(state && (state.hazards || []).some((h) => h.kind === "wave"));
    },
    null,
    { timeout }
  );
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const errors = [];
  try {
    // 一、深层站远：必须出 wave，且落点在玩家脚下、半径 70。
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await gotoWithSave(page, BASE_URL, SAVE_KEY, saveAt("abyss-F311", 311));
      await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F311", null, { timeout: 20000 });
      await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
      await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.setPaused(false, "wave"));
      const parked = await parkAwayFromBoss(page, 400);
      assert.ok(parked.gap > 300, `玩家应停在首领射程外，实际间距 ${Math.round(parked.gap)}`);
      await waitWave(page, 8000);
      const wave = await readWaves(page);
      assert.ok(wave.count >= 1, "站得远时应生成震地追踪（kind=wave）");
      assert.equal(wave.radius, 70, `震波半径应为 70，实际 ${wave.radius}`);
      assert.ok(wave.atPlayer, "震波落点必须压在玩家脚下（atPlayer），不是随机撒点");
      console.log(`WAVE PASS：间距 ${Math.round(parked.gap)}px → 生成 ${wave.count} 个 wave 危险区（落点在脚下）`);

      // 二、贴脸时不生成 wave：把玩家摆到首领身边，等 5 秒应没有任何新 wave。
      await page.evaluate(() => {
        const state = window.__ONEKNIFE_E2E__.testApi.state();
        state.hazards = (state.hazards || []).filter((h) => h.kind !== "wave");
      });
      await parkAwayFromBoss(page, 20);
      await page.waitForTimeout(5000);
      const close = await readWaves(page);
      assert.equal(close.count, 0, `贴脸时不应有震波，实际 ${close.count}`);
      console.log("WAVE PASS：贴脸 5 秒无震波");
    } finally {
      await context.close();
    }

    // 三、百图主线不出 wave：同样的「站远」摆位，在 ash_outskirts（非深层）等 6 秒必须没有 wave。
    const context2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page2 = await context2.newPage();
    page2.on("pageerror", (error) => errors.push(error.message));
    try {
      await gotoWithSave(page2, BASE_URL, SAVE_KEY, saveAt("ash_outskirts", 0));
      await page2.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "ash_outskirts", null, { timeout: 20000 });
      await page2.evaluate(() => window.__ONEKNIFE_E2E__?.maps?.load?.());
      await page2.evaluate(() => window.__ONEKNIFE_E2E__.testApi.setPaused(false, "wave-main"));
      await parkAwayFromBoss(page2, 400);
      await page2.waitForTimeout(6000);
      const mainline = await readWaves(page2);
      assert.equal(mainline.count, 0, `百图主线不应生成震波（污染主线数值），实际 ${mainline.count}`);
      console.log("WAVE PASS：ash_outskirts 站远 6 秒无震波（只在无尽深层生效）");
    } finally {
      await context2.close();
    }

    assert.deepEqual(errors, [], `页面出现异常：${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
