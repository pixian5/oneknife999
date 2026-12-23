// 0.11.200 回归：法师「余烬护体」被动（致命一击留 1 血 + 驱散中毒 + 45 秒冷却）。
// 覆盖三件事：
//   1. 法师被致命伤害打到 0 血 → 留 1 血、中毒清零、冷却开始，日志出现「余烬护体」；
//   2. 冷却未结束时再被致命伤害 → 真的死亡（被动不能无限续命）；
//   3. 战士（无此被动）同样被打到 0 血 → 直接死亡，说明被动只挂在法师职业配置上。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const ROOT = BASE_URL.split("?")[0];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 选职业进游戏：100 图在选完职业后懒加载，本用例进 ash_outskirts 只需等地图包落地。
async function enterClass(page, classId) {
  await page.goto(`${ROOT}/?e2e=1`, { waitUntil: "load", timeout: 20000 });
  await page.waitForSelector(`[data-class="${classId}"]`, { timeout: 15000 });
  await page.evaluate((id) => document.querySelector(`[data-class="${id}"]`)?.click(), classId);
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), { timeout: 15000 });
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
}

// 把玩家摆到一个安静的位置，血量拉满，方便手动把 hp 置 0 来模拟「任意来源的致命一击」。
async function resetPlayer(page) {
  await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    api.testApi.loadMap("ash_outskirts", 100, 100, true);
    api.testApi.setPaused(false, "ember-guard");
    for (let i = 0; i < 40 && st.entities.length === 0; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    // 摆到地图中部的野外：城镇安全区每帧回血，会把「hp 置 0」立刻抬回 1，测不出护体。
    const map = api.modules.runtime.activeMap();
    st.player.x = Math.round(map.width * 0.62);
    st.player.y = Math.round(map.height * 0.62);
    st.player.level = 30;
    st.player.hp = st.player.maxHp;
    st.player.invulnerable = 0;
    st.player.poison = 3;
    st.player.poisonTimer = 5;
    st.player.emberGuardCd = 0;
    st.player.emberGuardUsed = 0;
    st.player.deaths = 0;
  });
}

// 把 hp 置 0，等主循环收口结算（每帧末尾 `if (hp <= 0)`）。返回稳定后的快照。
async function forceLethal(page) {
  return page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const before = { deaths: st.player.deaths, hp: st.player.hp };
    st.player.hp = 0;
    for (let i = 0; i < 40; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 50));
      if (st.player.hp > 0 && st.player.hp < before.hp) break;
      if (st.player.deaths > before.deaths) break;
    }
    return {
      hp: st.player.hp,
      poison: st.player.poison,
      used: st.player.emberGuardUsed || 0,
      cd: st.player.emberGuardCd || 0,
      deaths: st.player.deaths,
      invulnerable: st.player.invulnerable || 0
    };
  });
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));

    // —— 法师：第一次致命一击被护体兜住 ——
    await enterClass(page, "mage");
    await resetPlayer(page);
    const first = await forceLethal(page);
    assert.equal(first.deaths, 0, "第一次致命一击不应计入死亡");
    assert.equal(first.hp, 1, `余烬护体应留 1 血（实际 ${first.hp}）`);
    assert.equal(first.poison, 0, "余烬护体应同时驱散中毒");
    assert.equal(first.used, 1, "余烬护体应记 1 次触发");
    assert.ok(first.cd > 40 && first.cd <= 45, `冷却应接近 45 秒（实际 ${first.cd.toFixed(1)}）`);
    assert.ok(first.invulnerable > 0, "护体后应给一段短无敌，避免同帧多段伤害补死");

    const firstLogs = (await page.evaluate(() => window.__ONEKNIFE_E2E__.timeline(80))).map((entry) => JSON.stringify(entry)).join(" ");
    assert.match(firstLogs, /余烬护体/, "日志应出现「余烬护体」");

    // —— 0.11.261：护体冷却必须在玩家状态条上可见（此前只有一行日志，玩家无从判断还剩几秒） ——
    const chipState = () =>
      page.evaluate(() => {
        const chip = document.querySelector("#statusGuard");
        const strip = document.querySelector("#playerStatusStrip");
        return {
          exists: Boolean(chip),
          hidden: chip ? chip.classList.contains("hidden") : null,
          text: chip ? chip.textContent.trim() : "",
          title: chip ? chip.getAttribute("title") || "" : "",
          stripHidden: strip ? strip.classList.contains("hidden") : null
        };
      });
    const onCd = await chipState();
    assert.equal(onCd.exists, true, "状态条应懒创建护体徽标");
    assert.equal(onCd.hidden, false, "冷却中护体徽标应可见");
    assert.equal(onCd.stripHidden, false, "只有护体冷却时状态条也应展开");
    assert.match(onCd.text, /^护\d+s$/, `徽标应显示「护 + 剩余秒数」，实际：${onCd.text}`);
    assert.match(onCd.title, /余烬护体/, "徽标 title 应说明余烬护体");

    // —— 冷却未结束：第二次致命一击直接死亡 ——
    const second = await forceLethal(page);
    assert.equal(second.deaths, 1, "冷却中再次致命应真的死亡");
    assert.equal(second.used, 1, "冷却中不应再次触发护体");

    // —— 冷却清零后可以再次兜住 ——
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      const map = api.modules.runtime.activeMap();
      // 死亡会把玩家送回城镇（安全区每帧回血），第三次必须先挪回野外才能测到护体。
      st.player.x = Math.round(map.width * 0.62);
      st.player.y = Math.round(map.height * 0.62);
      st.player.emberGuardCd = 0;
      st.player.hp = st.player.maxHp;
      st.player.invulnerable = 0;
    });
    const third = await forceLethal(page);
    assert.equal(third.used, 2, "冷却结束后应能再次触发");
    assert.equal(third.deaths, 1, "再次兜住不应增加死亡数");

    // —— 冷却清零后徽标与状态条一起收起（不常驻占位、不残留旧秒数） ——
    await page.evaluate(async () => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.player.emberGuardCd = 0;
      st.player.poison = 0;
      st.player.slowTimer = 0;
      st.player.stunTimer = 0;
      st.player.blindTimer = 0;
      await new Promise((resolve) => setTimeout(resolve, 260));
    });
    const offCd = await chipState();
    assert.equal(offCd.hidden, true, "护体就绪后徽标应收起");
    assert.equal(offCd.stripHidden, true, "没有其它状态时状态条应一并收起");

    assert.deepEqual(errors, [], `页面不应有未捕获异常：${errors.join(" | ")}`);
    await context.close();

    // —— 战士对照：没有这个被动，同样 0 血就直接死 ——
    const wContext = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const wPage = await wContext.newPage();
    await enterClass(wPage, "warrior");
    await resetPlayer(wPage);
    const warrior = await forceLethal(wPage);
    assert.equal(warrior.deaths, 1, "战士没有余烬护体，致命一击应直接死亡");
    assert.equal(warrior.used, 0, "战士不应触发余烬护体");
    const warriorLogs = (await wPage.evaluate(() => window.__ONEKNIFE_E2E__.timeline(80))).map((entry) => JSON.stringify(entry)).join(" ");
    assert.equal(/余烬护体/.test(warriorLogs), false, "战士日志不应出现「余烬护体」");
    const warriorChip = await wPage.evaluate(() => {
      const chip = document.querySelector("#statusGuard");
      return { exists: Boolean(chip), hidden: chip ? chip.classList.contains("hidden") : null };
    });
    // 徽标是懒创建的：战士也会建一个空壳，但必须永远隐藏，不能凭空显示一个不存在的被动。
    assert.notEqual(warriorChip.hidden, false, "战士不应显示护体徽标");
    await wContext.close();

    console.log("UI PASS 法师余烬护体：致命一击兜底 / 冷却徽标可见可收 / 冷却中不再兜底 / 战士对照无被动");
    await sleep(10);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
