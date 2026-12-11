// 0.10.80 深层祝福行程存档实测：读档保 seed、手动保存、离开深层清空、重进新 seed。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

function abyssSave() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "abyss-F5";
  save.abyssFloor = 5;
  save.abyssBest = 5;
  save.player.x = 240;
  save.player.y = 705;
  save.abyssRun = { seed: 424242, blessings: [{ id: "edge", stacks: 2 }] };
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F5"] = {
    kills: 0,
    need: 5,
    bossDefeated: false,
    completed: false,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: false,
    siteClaimed: false,
    killAnnounced: false,
    echoEarlyDefeated: false,
    bossMarksAwarded: false
  };
  return save;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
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
      { key: SAVE_KEY, save: abyssSave() }
    );
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F5");
    await page.waitForTimeout(200);

    const read = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), SAVE_KEY);
    const runState = () => page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().abyssRun);
    // 运行时 stats 是派生缓存，不落盘；比较存档时只取持久字段。
    const persisted = (run) =>
      run ? { seed: run.seed, blessings: run.blessings, ...(run.offerFloor ? { offerFloor: run.offerFloor } : {}) } : null;

    const loaded = await runState();
    assert.deepEqual(persisted(loaded), { seed: 424242, blessings: [{ id: "edge", stacks: 2 }] }, "读档应恢复 seed 与祝福");
    const afterLoadSave = await read();
    assert.deepEqual(afterLoadSave.abyssRun, persisted(loaded), "停在深层读档后应立即落盘");

    await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      state.abyssRun.blessings.push({ id: "haste", stacks: 1 });
      document.querySelector("#saveBtn").click();
    });
    await page.waitForTimeout(100);
    const afterManual = await read();
    assert.deepEqual(
      afterManual.abyssRun,
      {
        seed: 424242,
        blessings: [
          { id: "edge", stacks: 2 },
          { id: "haste", stacks: 1 }
        ]
      },
      "手动保存应写入新增祝福"
    );

    await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.loadMap("ash_outskirts", 480, 780, true));
    await page.evaluate(() => document.querySelector("#saveBtn").click());
    await page.waitForTimeout(100);
    assert.equal(await runState(), null, "离开深层后内存应清空");
    assert.equal((await read()).abyssRun, null, "离开深层后存档应为 null");

    await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.loadMap("abyss-F5", 240, 705, true));
    const fresh = await runState();
    assert.ok(fresh && fresh.seed > 0 && Array.isArray(fresh.blessings) && fresh.blessings.length === 0, "重进深层应生成新 seed 与空祝福");
    assert.notEqual(fresh.seed, 424242, "重进不应复用上一轮 seed");
    await page.evaluate(() => document.querySelector("#saveBtn").click());
    await page.waitForTimeout(100);
    assert.deepEqual((await read()).abyssRun, fresh, "重进深层的新 run 应落盘");

    // 旧 0.10.79 深层档没有 abyssRun：读档应补 seed，刷新后保持同一个 seed。
    await context.close();
    const legacyContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const legacyPage = await legacyContext.newPage();
    legacyPage.on("pageerror", (error) => errors.push(error.message));
    await legacyPage.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    const legacySave = abyssSave();
    delete legacySave.abyssRun;
    await legacyPage.evaluate(
      ({ key, save }) => {
        localStorage.setItem(key, JSON.stringify(save));
        location.reload();
      },
      { key: SAVE_KEY, save: legacySave }
    );
    await legacyPage.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F5");
    await legacyPage.waitForTimeout(200);
    const legacySeed = await legacyPage.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().abyssRun?.seed);
    assert.ok(legacySeed > 0, "无 abyssRun 的旧深层档应补 seed");
    await legacyPage.reload({ waitUntil: "domcontentloaded" });
    await legacyPage.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F5");
    await legacyPage.waitForTimeout(200);
    const legacySeedReload = await legacyPage.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().abyssRun?.seed);
    assert.equal(legacySeedReload, legacySeed, "旧档补出的 seed 刷新后不应重 roll");
    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    await legacyContext.close();
    console.log(`ABYSS RUN SAVE | seed=${fresh.seed} | reload/clear/reenter/legacy PASS`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
