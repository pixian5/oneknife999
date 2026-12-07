// 0.10.81 深层祝福数值实测：读档补算汇总，验证生命、普攻、技能、冷却、回春与击杀金币。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

const ALL_CARDS = [
  { id: "edge", stacks: 3 },
  { id: "haste", stacks: 3 },
  { id: "focus", stacks: 2 },
  { id: "tough", stacks: 3 },
  { id: "iron", stacks: 3 },
  { id: "regen", stacks: 2 },
  { id: "greed", stacks: 3 },
  { id: "insight", stacks: 3 },
  { id: "swift", stacks: 2 },
  { id: "pouch", stacks: 2 }
];

function abyssSave(blessings) {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "abyss-F5";
  save.abyssFloor = 5;
  save.abyssBest = 5;
  save.player.x = 480;
  save.player.y = 780;
  // 该用例只测数值，不测三选一；offerFloor=5 表示本层已处理，避免读档弹窗暂停战斗。
  save.abyssRun = { seed: 424242, blessings, offerFloor: 5 };
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F5"] = {
    kills: 5,
    need: 5,
    bossDefeated: true,
    completed: true,
    rewardClaimed: true,
    completionAnnounced: true,
    resourceClaimed: true,
    siteClaimed: true,
    killAnnounced: true,
    echoEarlyDefeated: false,
    bossMarksAwarded: true
  };
  return save;
}

async function bootCase(browser, blessings) {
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
    { key: SAVE_KEY, save: abyssSave(blessings) }
  );
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F5");
  if (blessings.length) {
    await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.testApi.state()?.abyssRun?.stats));
  }
  await page.waitForTimeout(200);
  return { context, page, errors };
}

async function measureCase(browser, blessings) {
  const { context, page, errors } = await bootCase(browser, blessings);
  try {
    const loaded = await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      const maxHp = window.__ONEKNIFE_E2E__.snapshot().player.maxHp;
      return {
        maxHp,
        stats: state.abyssRun?.stats
          ? {
              damageMult: state.abyssRun.stats.damageMult,
              cooldownMult: state.abyssRun.stats.cooldownMult,
              skillDamageMult: state.abyssRun.stats.skillDamageMult,
              maxHpMult: state.abyssRun.stats.maxHpMult,
              defenseMult: state.abyssRun.stats.defenseMult,
              regenPctPer5s: state.abyssRun.stats.regenPctPer5s,
              goldMult: state.abyssRun.stats.goldMult,
              expMult: state.abyssRun.stats.expMult,
              moveSpeedMult: state.abyssRun.stats.moveSpeedMult,
              potionDropMult: state.abyssRun.stats.potionDropMult
            }
          : null
      };
    });

    // 回春：离开安全区、半血，等 5.2 秒看是否按最大生命百分比回复。
    const regenBefore = await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      state.player.x = 100;
      state.player.y = 100;
      state.player.hp = Math.round(state.player.maxHp / 2);
      state.player.abyssRegenTimer = 4.9;
      return { hp: state.player.hp, maxHp: state.player.maxHp };
    });
    await page.waitForTimeout(600);
    const regenAfter = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.hp);

    const combat = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      const state = api.state();
      state.player.x = 480;
      state.player.y = 780;
      state.player.attackTimer = 0;
      state.player.cooldowns = [0, 0, 0, 0];
      state.player.skillLock = 0;
      state.player.charge = 0;
      state.player.resource = 160;
      state.player.targetId = "dummy";
      const dummy = {
        id: "dummy",
        name: "木桩",
        x: state.player.x + 20,
        y: state.player.y,
        hp: 1e9,
        maxHp: 1e9,
        defense: 0,
        alive: true,
        friendly: false,
        npc: false,
        boss: false,
        phase: 0,
        level: 1,
        gold: 0,
        abilities: { passives: [] },
        shieldValue: 0,
        tookFirstHit: false
      };
      state.entities = [dummy];
      // 固定随机波动，确保两组用例的普攻/技能伤害可直接比较。
      Math.random = () => 0.5;

      const hpBeforeNormal = dummy.hp;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "x" }));
      const normalDamage = hpBeforeNormal - dummy.hp;
      const attackTimer = state.player.attackTimer;

      dummy.hp = 1e9;
      dummy.maxHp = 1e9;
      dummy.alive = true;
      state.player.attackTimer = 0;
      state.player.cooldowns = [0, 0, 0, 0];
      state.player.skillLock = 0;
      state.player.charge = 0;
      state.player.resource = 160;
      state.player.targetId = "dummy";
      const hpBeforeSkill = dummy.hp;
      api.castSkill(0);
      const skillDamage = hpBeforeSkill - dummy.hp;

      // 猎金：让木桩只掉 100 金币，确认击杀金币按 1.45 倍结算。
      state.player.gold = 1000;
      state.player.attackTimer = 0;
      state.player.charge = 0;
      state.player.targetId = "dummy";
      dummy.hp = 1;
      dummy.maxHp = 1;
      dummy.alive = true;
      dummy.gold = 100;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "x" }));
      return { normalDamage, skillDamage, attackTimer, goldGain: state.player.gold - 1000 };
    });

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    return { ...loaded, regenBefore, regenAfter, ...combat };
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const base = await measureCase(browser, []);
    const buff = await measureCase(browser, ALL_CARDS);

    assert.equal(base.stats, null, "无祝福时不应生成汇总");
    assert.deepEqual(buff.stats, {
      damageMult: 1.3,
      cooldownMult: 0.76,
      skillDamageMult: 1.24,
      maxHpMult: 1.36,
      defenseMult: 1.3,
      regenPctPer5s: 0.04,
      goldMult: 1.45,
      expMult: 1.45,
      moveSpeedMult: 1.12,
      potionDropMult: 1.2
    });
    assert.equal(buff.maxHp, Math.round(base.maxHp * 1.36), "坚韧应按 1.36 倍抬高最大生命");
    assert.ok(
      Math.abs(buff.normalDamage / base.normalDamage - 1.3) < 0.02,
      `锋锐普攻倍率异常：${base.normalDamage} -> ${buff.normalDamage}`
    );
    assert.ok(
      Math.abs(buff.skillDamage / base.skillDamage - 1.3 * 1.24) < 0.02,
      `破势+锋锐技能倍率异常：${base.skillDamage} -> ${buff.skillDamage}`
    );
    assert.ok(Math.abs(buff.attackTimer / base.attackTimer - 0.76) < 0.01, `疾风冷却倍率异常：${base.attackTimer} -> ${buff.attackTimer}`);
    assert.equal(buff.goldGain, 145, "猎金应把 100 金币变成 145");
    assert.equal(base.regenAfter, base.regenBefore.hp, "无回春时半血不应自动回复");
    const regenHeal = buff.regenAfter - buff.regenBefore.hp;
    assert.ok(regenHeal >= Math.floor(buff.regenBefore.maxHp * 0.035), `回春回复不足：${regenHeal}`);

    console.log(
      `ABYSS STATS | maxHp ${base.maxHp}->${buff.maxHp} | normal ${base.normalDamage}->${buff.normalDamage} | skill ${base.skillDamage}->${buff.skillDamage} | cd ${base.attackTimer.toFixed(3)}->${buff.attackTimer.toFixed(3)} | regen +${regenHeal} | gold +${buff.goldGain}`
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
