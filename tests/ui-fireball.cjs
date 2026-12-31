// 0.10.85 回归：法师普攻是真实火球弹道，不是即时伤害。
// 覆盖「飞行延迟 → 命中扣血 → 挂 3 秒灼烧 → HUD 倒计时 → 三跳后消失」完整链路。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const ROOT = BASE_URL.split("?")[0];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function enterMage(page) {
  await page.goto(`${ROOT}/?e2e=1`, { waitUntil: "load", timeout: 20000 });
  await page.waitForSelector('[data-class="mage"]', { timeout: 15000 });
  await page.evaluate(() => document.querySelector('[data-class="mage"]')?.click());
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), { timeout: 15000 });
  // 0.10.28：100 图在选职业后懒加载；真实地图用例先等包落地。
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
}

async function prepare(page) {
  return page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const state = api.state();
    api.loadMap("ash_outskirts", 100, 100, true);
    api.setPaused(false, "fireball");
    state.player.level = 30;
    state.player.invulnerable = 999; // 只测火球，不让怪物反打干扰采样
    state.player.attackTimer = 0;
    // 0.11.234：法师普攻改为「出手回法力 2」，这里刻意不拉满，才能看出来回蓝。
    state.player.resource = 200;
    state.player.autoAttackId = null;
    const target = state.entities.find((entity) => entity.alive && !entity.boss && !entity.npc && !entity.friendly);
    if (!target) throw new Error("灰烬村外没有可用测试怪");
    // 拉高血量，保证三跳灼烧完整跑完，不会中途死亡跳过计时。
    target.hp = target.maxHp = 100000;
    target.attackTimer = 999;
    target.aggro = false;
    // 射程 220，摆在 215：弹道约 0.38 秒，足以区分「按下瞬间」和「命中之后」。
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
      burnDamage: target.burnDamage || 0,
      resource: state.player.resource,
      chipVisible: Boolean(chip && !chip.classList.contains("hidden")),
      chipText: document.querySelector("#statusBurnCount")?.textContent || "",
      armorChipVisible: Boolean(
        document.querySelector("#statusArmorBreak") && !document.querySelector("#statusArmorBreak").classList.contains("hidden")
      )
    };
  }, id);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // 0.11.500：并行跑时被判成后台页 → RAF 被节流，游戏时间几乎不推进（实测 3.5 秒墙钟只走 0.15 秒
  // 游戏时间，灼烧三跳只跳一跳）。进前台再测，计时口径才和单跑一致。
  await page.bringToFront();
  try {
    await enterMage(page);
    const target = await prepare(page);
    await page.click("#normalAttackBtn");
    // 0.11.81：原先 click 返回后立刻读资源。全量串行跑时偶发「法力 240」——点击事件还没被处理，
    // 断言读到的是攻击前的状态。等法力真被扣（= 攻击已发起）再读，语义与原来一致：
    // 这一刻火球还在飞，目标不该掉血。
    // 0.11.233：法师普攻不再扣法力，原来的「等法力 < 240」判据失效。
    // 改为等「普攻真的发起了」——attackTimer 已在倒计时（冷却 0.76s），语义仍是「火球刚出手」。
    await page.waitForFunction(
      () => {
        const st = window.__ONEKNIFE_E2E__?.testApi?.state?.();
        return Boolean(st && st.player && st.player.attackTimer > 0);
      },
      null,
      { timeout: 3000 }
    );

    const pressed = await read(page, target.id);
    assert.equal(pressed.hp, target.hp, "火球按下瞬间不应立即扣血，必须先飞");
    // 0.11.233：法师普攻不耗法力（法力只约束技能）。
    // 0.11.234：法师改为「出手回法力 2」（此前是唯一没有出手回资源的职业，深层技能吞吐只有战士 1/5）。
    assert.ok(Math.abs(pressed.resource - 202) <= 1, `法师普攻应回 2 点法力且不耗蓝，实际 ${pressed.resource}`);

    // 0.11.500：固定 sleep(700) 等「火球飞到命中」在满载时不够（实测读到没扣血）。
    // 改成等目标真的掉血（飞行 + 命中都在这一条上），语义不变。
    await page
      .waitForFunction(
        ({ targetId, hp }) => {
          const snapshot = window.__ONEKNIFE_E2E__?.snapshot?.();
          const target = snapshot?.entities?.find((entity) => entity.id === targetId);
          return Boolean(target) && target.hp < hp;
        },
        { targetId: target.id, hp: pressed.hp },
        { timeout: 15000 }
      )
      .catch(() => {});
    const hit = await read(page, target.id);
    const dealt = target.hp - hit.hp;
    assert.ok(dealt > 0, "火球飞行后必须命中并扣血");
    assert.ok(hit.burn > 0 && hit.burn <= 3, `命中后应挂 3 秒灼烧，实际 ${hit.burn}`);
    assert.ok(hit.chipVisible, "目标状态条应显示灼烧 chip");
    assert.ok(!hit.armorChipVisible, "没有破甲的目标不应残留破甲 chip");
    assert.match(hit.chipText, /^[123]s$/, `灼烧倒计时应为 1–3s，实际 ${hit.chipText}`);

    // 0.11.500：固定 sleep(3500) 在 2 核满载时只够走一跳（实测「灼烧三跳应共 36，实际 12」）——
    // 游戏按帧推进，负载高时帧间隔被拉长。改成等灼烧真的走完（burn 归零），语义不变。
    await page
      .waitForFunction(
        (targetId) => {
          // 注意字段名是 burnTimer（快照里没有 burn，写成 burn 会让判据恒真、立刻放行）。
          const entities = window.__ONEKNIFE_E2E__?.testApi?.state?.()?.entities || [];
          const target = entities.find((entity) => entity.id === targetId);
          return Boolean(target) && !(target.burnTimer > 0);
        },
        target.id,
        { timeout: 20000 }
      )
      .catch(() => {});
    await sleep(200);
    const ended = await read(page, target.id);
    const burnTotal = hit.hp - ended.hp;
    const expectedBurn = 3 * Math.max(1, Math.round(dealt * 0.08));
    assert.equal(burnTotal, expectedBurn, `灼烧三跳应共 ${expectedBurn}，实际 ${burnTotal}`);
    assert.ok(ended.burn <= 0, `灼烧应已结束，实际剩余 ${ended.burn}`);
    assert.ok(!ended.chipVisible, "灼烧结束后 HUD chip 应隐藏");
    console.log(`FIREBALL PASS：${target.name} 命中 ${dealt}，灼烧 ${burnTotal}（${expectedBurn}），法力 ${pressed.resource}`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
