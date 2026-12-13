// 0.10.94 回归：雷狱第 6 槽真实施法，普通/真实精英/首领分级麻痹 1 / 0.6 / 0.3 秒。
// 精英不再由普通怪手动补字段，直接读取地图确定性生成的真实精英，避免夹具自证。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const ROOT = BASE_URL.split("?")[0].replace(/\/$/, "");

async function enterMage(page) {
  await page.goto(`${ROOT}/?e2e=1`, { waitUntil: "load", timeout: 20000 });
  await page.waitForSelector('[data-class="mage"]', { timeout: 15000 });
  await page.evaluate(() => document.querySelector('[data-class="mage"]')?.click());
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), { timeout: 15000 });
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
}

async function prepare(page, tier) {
  return page.evaluate((targetTier) => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const state = api.state();
    api.loadMap("ash_outskirts", 100, 100, true);
    api.setPaused(false, `thunder-${targetTier}`);
    state.player.level = 30;
    state.player.invulnerable = 999;
    state.player.resource = 240;
    state.player.cooldowns.fill(0);
    state.player.skillLevels.fill(0);
    state.player.targetId = null;

    let target;
    if (targetTier === "elite") {
      // 0.10.94：直接选地图真实生成、仍带 elite 词缀的怪物；不再把普通怪手动改成精英。
      target = state.entities.find((entity) => entity.alive && entity.elite && !entity.boss && !entity.npc && !entity.friendly);
    } else if (targetTier === "boss") {
      target = state.entities.find((entity) => entity.boss && entity.alive);
    } else {
      // 普通档必须排除真实精英，否则会把精英手动降级后再断言普通，等于夹具自证。
      target = state.entities.find((entity) => entity.alive && !entity.boss && !entity.npc && !entity.friendly && !entity.elite);
    }
    if (!target) throw new Error(`灰烬村外没有可用的 ${targetTier} 目标`);
    const spawnedTier = target.controlTier || null;

    // 0.10.93：统一控制分级；普通/首领夹具同步写 controlTier，精英保留地图生成的真实字段。
    if (targetTier === "normal") {
      target.elite = null;
      target.controlTier = "normal";
    } else if (targetTier === "boss") {
      target.boss = true;
      target.controlTier = "boss";
    }
    target.hp = target.maxHp = 100000;
    target.alive = true;
    target.aggro = false;
    target.attackCooldown = 999;
    target.windup = 0;
    target.paralyzedTimer = 0;
    state.player.x = target.x - 100;
    state.player.y = target.y;
    state.player.targetId = target.id;
    return {
      id: target.id,
      name: target.name,
      elite: Boolean(target.elite),
      boss: Boolean(target.boss),
      controlTier: target.controlTier,
      spawnedTier
    };
  }, tier);
}

async function castThunder(page, id) {
  return page.evaluate((targetId) => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const state = api.state();
    const target = state.entities.find((entity) => entity.id === targetId);
    const before = { hp: target.hp, resource: state.player.resource };
    api.castSkill(5);
    return {
      hpBefore: before.hp,
      hpAfter: target.hp,
      resourceBefore: before.resource,
      resourceAfter: state.player.resource,
      cooldown: state.player.cooldowns[5] || 0,
      paralyzed: (target.paralyzedTimer || 0) > 0,
      timer: target.paralyzedTimer || 0,
      source: target.paralyzedSource || null
    };
  }, id);
}

async function read(page, id) {
  return page.evaluate((targetId) => {
    const state = window.__ONEKNIFE_E2E__.testApi.state();
    const target = state.entities.find((entity) => entity.id === targetId);
    const chip = document.querySelector("#statusParalysis");
    const button = document.querySelector('.skill-button[data-skill="5"]');
    const icon = button?.querySelector("img");
    return {
      timer: target?.paralyzedTimer || 0,
      chipVisible: Boolean(chip && !chip.classList.contains("hidden")),
      chipText: chip?.innerText?.trim() || "",
      targetStatusHidden: Boolean(document.querySelector("#targetStatus")?.classList.contains("hidden")),
      buttonText: button?.innerText?.replace(/\s+/g, " ").trim() || "",
      iconLoaded: Boolean(icon && icon.complete && icon.naturalWidth > 0),
      logs: state.logs.slice(-8).map((entry) => entry.message)
    };
  }, id);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await enterMage(page);
    const normal = await prepare(page, "normal");
    assert.equal(normal.spawnedTier, "normal", "地图生成的小怪应带 controlTier=normal");
    assert.equal(normal.controlTier, "normal", "普通夹具 controlTier 应为 normal");
    const normalCast = await castThunder(page, normal.id);
    assert.ok(normalCast.hpAfter < normalCast.hpBefore, "雷狱应造成伤害");
    assert.equal(normalCast.resourceAfter, normalCast.resourceBefore - 30, "雷狱应消耗 30 法力");
    assert.ok(normalCast.cooldown > 8.5 && normalCast.cooldown <= 9, `雷狱冷却应约 9 秒，实际 ${normalCast.cooldown}`);
    assert.equal(normalCast.paralyzed, true, "普通怪应被麻痹");
    assert.ok(normalCast.timer > 0.9 && normalCast.timer <= 1, `普通怪麻痹应约 1 秒，实际 ${normalCast.timer}`);
    assert.equal(normalCast.source, "雷狱", "麻痹来源应记录为雷狱");

    // HUD 面板是懒加载 chunk：等它接管后确认 chip 出现，再等 1 秒结束隐藏。
    await page.waitForFunction(
      () => {
        const chip = document.querySelector("#statusParalysis");
        return Boolean(chip && !chip.classList.contains("hidden"));
      },
      { timeout: 1200 }
    );
    const shown = await read(page, normal.id);
    assert.ok(shown.chipVisible, "雷狱命中后目标状态条应显示麻痹 chip");
    assert.equal(shown.targetStatusHidden, false, "有麻痹时目标状态条不能隐藏");
    assert.ok(shown.buttonText.includes("雷狱"), "第 6 槽按钮应显示雷狱");
    assert.ok(shown.iconLoaded, "第 6 槽图标应加载成功");
    assert.ok(
      shown.logs.some((line) => line.includes("雷狱") && line.includes("麻痹")),
      "事件日志应记录雷狱麻痹"
    );

    await page.waitForFunction(
      () => {
        const chip = document.querySelector("#statusParalysis");
        return Boolean(chip && chip.classList.contains("hidden"));
      },
      { timeout: 1600 }
    );
    const gone = await read(page, normal.id);
    assert.equal(gone.chipVisible, false, "普通怪 1 秒后麻痹 chip 应隐藏");

    const elite = await prepare(page, "elite");
    assert.equal(elite.spawnedTier, "elite", "地图真实生成的精英应带 controlTier=elite");
    assert.equal(elite.elite, true, "真实精英应保留 elite 词缀对象");
    assert.equal(elite.controlTier, "elite", "真实精英 controlTier 应为 elite");
    const eliteCast = await castThunder(page, elite.id);
    assert.equal(eliteCast.paralyzed, true, "精英应被麻痹");
    assert.ok(eliteCast.timer > 0.5 && eliteCast.timer <= 0.6, `精英麻痹应约 0.6 秒，实际 ${eliteCast.timer}`);

    const boss = await prepare(page, "boss");
    assert.equal(boss.spawnedTier, "boss", "地图生成的首领应带 controlTier=boss");
    assert.equal(boss.controlTier, "boss", "首领夹具 controlTier 应为 boss");
    const bossCast = await castThunder(page, boss.id);
    assert.equal(bossCast.paralyzed, true, "首领应被麻痹");
    assert.ok(bossCast.timer > 0.2 && bossCast.timer <= 0.3, `首领麻痹应约 0.3 秒，实际 ${bossCast.timer}`);

    console.log(
      `THUNDER PASS：${normal.name} ${normalCast.timer.toFixed(2)}s / ${elite.name} ${eliteCast.timer.toFixed(2)}s / ${boss.name} ${bossCast.timer.toFixed(2)}s，冷却 ${normalCast.cooldown.toFixed(2)}s`
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
