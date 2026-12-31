// 0.10.89 回归：法师第 5 技能「炎弹术」走独立弹道，命中后挂 3 秒灼烧。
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
    api.setPaused(false, "yandan");
    state.player.level = 30;
    state.player.invulnerable = 999;
    state.player.resource = 240;
    state.player.cooldowns = [0, 0, 0, 0, 0, 0];
    state.player.skillLevels = [0, 0, 0, 0, 0, 0];
    state.player.targetId = null;
    const target = state.entities.find((entity) => entity.alive && !entity.boss && !entity.npc && !entity.friendly);
    if (!target) throw new Error("灰烬村外没有可用测试怪");
    target.hp = target.maxHp = 100000;
    target.attackTimer = 999;
    target.aggro = false;
    state.player.x = target.x - 215;
    state.player.y = target.y;
    state.player.targetId = target.id;
    return { id: target.id, hp: target.hp, name: target.name };
  });
}

async function read(page, id) {
  return page.evaluate((targetId) => {
    const state = window.__ONEKNIFE_E2E__.testApi.state();
    const target = state.entities.find((entity) => entity.id === targetId);
    const chip = document.querySelector("#statusBurn");
    return {
      hp: target.hp,
      burn: target.burnTimer || 0,
      resource: state.player.resource,
      cooldown: state.player.cooldowns[4] || 0,
      chipVisible: Boolean(chip && !chip.classList.contains("hidden")),
      skillCount: document.querySelectorAll("#skillBar [data-skill]").length,
      emptyCount: document.querySelectorAll("#skillBar .skill-empty").length,
      skillText: document.querySelector("#skillBar")?.innerText || ""
    };
  }, id);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await enterMage(page);
    const target = await prepare(page);
    const initial = await read(page, target.id);
    assert.equal(initial.skillCount, 6, `法师应有 6 个技能按钮，实际 ${initial.skillCount}`);
    assert.equal(initial.emptyCount, 0, "第 6 槽雷狱已启用，不应再有空槽");
    assert.match(initial.skillText, /炎弹术/);

    await page.keyboard.press("5");
    const pressed = await read(page, target.id);
    assert.equal(pressed.hp, target.hp, "炎弹按下瞬间不应立即扣血，必须先飞");
    assert.ok(Math.abs(pressed.resource - 232) <= 1, `炎弹应消耗 8 法力，实际 ${pressed.resource}`);
    assert.ok(pressed.cooldown > 0 && pressed.cooldown <= 1.2, `炎弹应进入 1.2 秒冷却，实际 ${pressed.cooldown}`);

    // 0.11.499：弹道飞行 + 命中判定改用条件等待（2 核并行跑时固定 sleep(700) 会偶发抢不到帧）。
    await page.waitForFunction(
      (id) => {
        const st = window.__ONEKNIFE_E2E__.testApi.state();
        const t = st.entities.find((e) => e.id === id);
        return Boolean(t && (t.burnTimer || 0) > 0);
      },
      target.id,
      { timeout: 15000, polling: 50 }
    );
    const hit = await read(page, target.id);
    const dealt = target.hp - hit.hp;
    assert.ok(dealt > 0, "炎弹飞行后必须命中并扣血");
    assert.ok(hit.burn > 0 && hit.burn <= 3, `命中后应挂 3 秒灼烧，实际 ${hit.burn}`);
    assert.ok(hit.chipVisible, "目标状态条应显示灼烧 chip");

    // 0.11.499：灼烧三跳改成「等状态收敛」而不是固定 sleep(3500)。
    // 并行负载下定时器会被推迟，固定等 3.5s 有时只吃到两跳（实测 28 ≠ 42），是假红不是数值错。
    await page.waitForFunction(
      (id) => {
        const st = window.__ONEKNIFE_E2E__.testApi.state();
        const t = st.entities.find((e) => e.id === id);
        return Boolean(t && !((t.burnTimer || 0) > 0));
      },
      target.id,
      { timeout: 20000, polling: 100 }
    );
    const ended = await read(page, target.id);
    const burnTotal = hit.hp - ended.hp;
    const expectedBurn = 3 * Math.max(1, Math.round(dealt * 0.08));
    assert.equal(burnTotal, expectedBurn, `灼烧三跳应共 ${expectedBurn}，实际 ${burnTotal}`);
    assert.ok(ended.burn <= 0, `灼烧应已结束，实际剩余 ${ended.burn}`);
    console.log(`YANDAN PASS：${target.name} 命中 ${dealt}，灼烧 ${burnTotal}（${expectedBurn}），法力 ${pressed.resource}`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
