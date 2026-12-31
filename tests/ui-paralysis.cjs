// 0.10.91 回归：怪物麻痹期间停走、前摇打断、目标 HUD 显示，结束后恢复行动。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const ROOT = BASE_URL.split("?")[0].replace(/\/$/, "");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function enterMage(page) {
  await page.goto(`${ROOT}/?e2e=1`, { waitUntil: "load", timeout: 20000 });
  await page.waitForSelector('[data-class="mage"]', { timeout: 15000 });
  await page.evaluate(() => document.querySelector('[data-class="mage"]')?.click());
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), { timeout: 15000 });
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
}

async function prepare(page) {
  return page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const state = api.state();
    api.loadMap("ash_outskirts", 100, 100, true);
    api.setPaused(false, "paralysis");
    state.player.level = 30;
    state.player.invulnerable = 999;
    state.player.resource = 240;
    state.player.targetId = null;
    const target = state.entities.find((entity) => entity.alive && !entity.boss && !entity.npc && !entity.friendly);
    if (!target) throw new Error("灰烬村外没有可用测试怪");
    target.hp = target.maxHp = 100000;
    target.aggro = true;
    target.windup = 0.8;
    target.windupTotal = 1.2;
    target.attackCooldown = 0.01;
    target.speed = Math.max(70, Number(target.speed) || 0);
    state.player.x = target.x - 280;
    state.player.y = target.y;
    state.player.targetId = target.id;
    return { id: target.id, name: target.name };
  });
}

async function prepareBoss(page) {
  return page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const state = api.state();
    api.loadMap("ash_outskirts", 100, 100, true);
    api.setPaused(false, "paralysis-boss");
    state.player.level = 30;
    state.player.invulnerable = 999;
    const boss = state.entities.find((entity) => entity.boss && entity.alive);
    if (!boss) throw new Error("灰烬村外没有首领");
    boss.hp = boss.maxHp = 100000;
    boss.windup = 0.6;
    boss.windupTotal = 1;
    boss.attackCooldown = 0.2;
    boss.specialTimer = 0.9;
    boss.summonTimer = 0.7;
    state.player.x = boss.x - 280;
    state.player.y = boss.y;
    state.player.targetId = boss.id;
    return { id: boss.id, name: boss.name };
  });
}

async function readBoss(page, id) {
  return page.evaluate((bossId) => {
    const live = window.__ONEKNIFE_E2E__.testApi.state().entities.find((entity) => entity.id === bossId);
    const snapshot = window.__ONEKNIFE_E2E__.snapshot();
    const target = snapshot.entities.find((entity) => entity.id === bossId);
    const chip = document.querySelector("#statusParalysis");
    return {
      paralyzed: target.paralyzed,
      timer: target.paralyzedTimer,
      windup: live.windup,
      specialTimer: live.specialTimer,
      summonTimer: live.summonTimer,
      chipVisible: Boolean(chip && !chip.classList.contains("hidden"))
    };
  }, id);
}

async function read(page, id) {
  return page.evaluate((targetId) => {
    const snapshot = window.__ONEKNIFE_E2E__.snapshot();
    const live = window.__ONEKNIFE_E2E__.testApi.state().entities.find((entity) => entity.id === targetId);
    const target = snapshot.entities.find((entity) => entity.id === targetId);
    const chip = document.querySelector("#statusParalysis");
    return {
      x: target.x,
      y: target.y,
      paralyzed: target.paralyzed,
      timer: target.paralyzedTimer,
      windup: live.windup,
      cooldown: live.attackCooldown,
      hp: target.hp,
      chipVisible: Boolean(chip && !chip.classList.contains("hidden")),
      chipText: chip?.innerText?.trim() || "",
      targetStatusHidden: Boolean(document.querySelector("#targetStatus")?.classList.contains("hidden"))
    };
  }, id);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // 0.11.500：并行跑时后台页 RAF 被节流，游戏时间推进远慢于墙钟；进前台再测。
  await page.bringToFront();
  try {
    await enterMage(page);
    const target = await prepare(page);

    const applied = await page.evaluate(({ id }) => {
      const remaining = window.__ONEKNIFE_E2E__.paralyzeTarget(id, 1.5);
      return { remaining };
    }, target);
    assert.ok(applied.remaining >= 1.4 && applied.remaining <= 1.5, `麻痹应挂 1.5 秒，实际 ${applied.remaining}`);

    // 等懒加载的 HUD 面板接管；首帧后 status chunk 才加载。
    await sleep(700);
    const start = await read(page, target.id);
    assert.equal(start.paralyzed, true, "施加后快照应标记麻痹");
    assert.equal(start.windup, 0, "麻痹应打断当前前摇");
    assert.ok(start.cooldown >= 0.35, `醒来冷却至少 0.35 秒，实际 ${start.cooldown}`);
    assert.ok(start.chipVisible, "目标状态条应显示麻痹 chip");
    assert.equal(start.targetStatusHidden, false, "有麻痹时目标状态条不能隐藏");

    await sleep(450);
    const frozen = await read(page, target.id);
    const movedWhileParalyzed = Math.hypot(frozen.x - start.x, frozen.y - start.y);
    assert.ok(movedWhileParalyzed < 2, `麻痹期间不能移动，实际位移 ${movedWhileParalyzed.toFixed(1)}`);
    assert.ok(frozen.timer < start.timer && frozen.timer > 0.2, `麻痹应持续计时，实际剩余 ${frozen.timer}`);
    assert.ok(Math.abs(frozen.cooldown - start.cooldown) < 0.06, "麻痹期间攻击冷却应冻结");
    assert.equal(frozen.windup, 0, "麻痹期间不能重新起手");

    // 0.11.500：固定 sleep(1250) 在满载时会读到还没到点的麻痹（实测「1.5 秒后应解除麻痹」：
    // 游戏按帧推进，帧被拉长时同样的墙钟时间推进的游戏时间更少）。改成等麻痹真的解除。
    await page
      .waitForFunction(
        (targetId) => {
          const snapshot = window.__ONEKNIFE_E2E__?.snapshot?.();
          const target = snapshot?.entities?.find((entity) => entity.id === targetId);
          return Boolean(target) && !target.paralyzed;
        },
        target.id,
        { timeout: 15000 }
      )
      .catch(() => {});
    await sleep(150);
    const awake = await read(page, target.id);
    assert.equal(awake.paralyzed, false, "1.5 秒后应解除麻痹");
    assert.equal(awake.timer, 0, "解除后计时归零");
    assert.equal(awake.chipVisible, false, "解除后目标状态条应隐藏麻痹 chip");
    assert.equal(awake.targetStatusHidden, true, "没有其他 debuff 时目标状态条应隐藏");

    await sleep(500);
    const resumed = await read(page, target.id);
    const movedAfterWake = Math.hypot(resumed.x - awake.x, resumed.y - awake.y);
    assert.ok(movedAfterWake > 2, `醒来后应恢复追击，实际位移 ${movedAfterWake.toFixed(1)}`);
    console.log(
      `PARALYSIS PASS：${target.name} 麻痹 1.5s，冻结位移 ${movedWhileParalyzed.toFixed(1)}，醒来位移 ${movedAfterWake.toFixed(1)}`
    );

    // BOSS：麻痹同样要冻结特殊技能/召唤计时与前摇，而不是只停普通怪。
    const boss = await prepareBoss(page);
    await page.evaluate(({ id }) => window.__ONEKNIFE_E2E__.paralyzeTarget(id, 1.5), boss);
    await sleep(150);
    const bossStart = await readBoss(page, boss.id);
    assert.equal(bossStart.paralyzed, true, "首领应能进入麻痹");
    assert.equal(bossStart.windup, 0, "首领麻痹应打断前摇");
    assert.ok(bossStart.specialTimer > 0.8 && bossStart.specialTimer <= 0.9, `首领特殊技能计时初值异常：${bossStart.specialTimer}`);
    assert.ok(bossStart.summonTimer > 0.6 && bossStart.summonTimer <= 0.7, `首领召唤计时初值异常：${bossStart.summonTimer}`);
    assert.ok(bossStart.chipVisible, "首领身上也应显示麻痹 chip");

    await sleep(500);
    const bossFrozen = await readBoss(page, boss.id);
    assert.ok(Math.abs(bossFrozen.specialTimer - bossStart.specialTimer) < 0.05, `首领特殊技能计时应冻结，实际 ${bossFrozen.specialTimer}`);
    assert.ok(Math.abs(bossFrozen.summonTimer - bossStart.summonTimer) < 0.05, `首领召唤计时应冻结，实际 ${bossFrozen.summonTimer}`);
    assert.equal(bossFrozen.windup, 0, "首领麻痹期间不能重新起手");
    console.log(
      `PARALYSIS BOSS PASS：${boss.name} 特殊/召唤计时冻结 ${bossFrozen.specialTimer.toFixed(2)}s / ${bossFrozen.summonTimer.toFixed(2)}s`
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
