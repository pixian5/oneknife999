// 0.10.67 多标签存档回归：两个真实标签共享 localStorage，交替写 20 次。
// 规则：等级高的进度赢；旧标签在落后时必须拒绝覆盖，最终存档不能倒退。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const KEY = "oneknife999-prototype-save-v4";
const SLOTS = ["weapon", "helmet", "neck", "armor", "braceletL", "braceletR", "ringL", "ringR", "belt", "boots", "medal", "talisman"];
const equipment = Object.fromEntries(SLOTS.map((slot) => [slot, null]));

function initialSave() {
  return JSON.stringify({
    saveVersion: 4,
    classId: "warrior",
    currentMapId: "ash_outskirts",
    player: { x: 480, y: 780, level: 1, gold: 100, hp: 999, resource: 100, equipment, skillPoints: 0, skillLevels: [0, 0, 0, 0] },
    inventory: [],
    equipment,
    mapProgress: { ash_outskirts: { kills: 0, need: 8, bossDefeated: false, completed: false } }
  });
}

async function boot(page) {
  await page.waitForFunction(() => window.__oneknifeGameBooted === true && window.__oneknifeSaveSyncReady === true, null, {
    timeout: 15000
  });
}

async function currentSave(page) {
  return JSON.parse(await page.evaluate((key) => localStorage.getItem(key), KEY));
}

async function setLevelAndSave(page, level) {
  return page.evaluate(
    ({ level }) => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      runtime.state.player.level = level;
      return window.__ONEKNIFE_E2E__.modules.persist.persistGame();
    },
    { level }
  );
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const a = await context.newPage();
  const b = await context.newPage();
  const errors = [];
  for (const page of [a, b]) page.on("pageerror", (error) => errors.push(error.message));
  try {
    await a.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await a.waitForFunction(() => window.__oneknifeGameBooted === true, null, { timeout: 15000 });
    await a.evaluate(
      ({ key, raw }) => {
        localStorage.clear();
        localStorage.setItem(key, raw);
      },
      { key: KEY, raw: initialSave() }
    );
    await a.reload({ waitUntil: "domcontentloaded" });
    await boot(a);
    await b.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await boot(b);

    let maxLevel = 1;
    for (let i = 1; i <= 20; i += 1) {
      const writer = i % 2 === 1 ? a : b;
      const other = writer === a ? b : a;
      const ok = await setLevelAndSave(writer, i);
      assert.equal(ok, true, `第 ${i} 次写入应成功`);
      await writer.waitForTimeout(8);
      const saved = await currentSave(writer);
      assert.equal(saved.player.level, i, `第 ${i} 次写入后主档应为 level ${i}`);
      assert.ok(saved.player.level >= maxLevel, `第 ${i} 次写入不能倒退`);
      maxLevel = saved.player.level;
      // 让另一标签也完成 storage 事件处理，模拟交替操作而不是串行独占。
      await other.waitForTimeout(2);
    }

    // 进度合并：A 写入更高的等级并标记首图完成，B 应通过 storage 事件合并完成标记。
    await a.evaluate(() => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      runtime.state.player.level = 21;
      // 完成标记由 runtime.mapProgress() 根据 kills/bossDefeated 重算，必须写入一份自洽的完成记录。
      const ash = runtime.state.mapProgress.ash_outskirts;
      ash.kills = ash.need;
      ash.bossDefeated = true;
      ash.completed = true;
      window.__ONEKNIFE_E2E__.modules.persist.persistGame();
    });
    // Playwright 同一 context 的多 page 不派发浏览器原生 storage 事件；手动投递同形状事件，
    // 验证监听器本身；真实浏览器会由 storage 事件自动触发。
    const latestRaw = await a.evaluate((key) => localStorage.getItem(key), KEY);
    await b.evaluate(({ key, raw }) => window.dispatchEvent(new StorageEvent("storage", { key, newValue: raw })), {
      key: KEY,
      raw: latestRaw
    });
    await b.waitForTimeout(80);
    const merged = await b.evaluate(() => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      return { completed: runtime.state.mapProgress.ash_outskirts?.completed, level: runtime.state.player.level };
    });
    assert.equal(merged.completed, true, "较靠前的远程存档应合并地图完成标记");

    // 旧标签（B 的 level 仍落后）尝试写 level 5，必须被守卫拒绝，不能覆盖 21。
    const stale = await setLevelAndSave(b, 5);
    assert.equal(stale, false, "落后标签的写入应被拒绝");
    const finalSave = await currentSave(a);
    assert.equal(finalSave.player.level, 21, "最终存档必须保持在最高进度 21");
    assert.ok(finalSave.saveRevision > 0, "存档应带单调修订号");
    assert.ok(Number(finalSave.savedAt) > 0, "存档应带 savedAt 时间戳");
    assert.equal(errors.length, 0, `页面不应有异常：${errors.join(" | ")}`);
    console.log("MULTI TAB PASS | writes 20 | final 21 | stale blocked y | merge map y");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("MULTI TAB FAIL |", error.message);
  process.exitCode = 1;
});
