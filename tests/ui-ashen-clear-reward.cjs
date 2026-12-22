// 0.11.201 灰烬档第六层差异：通关「灰烬抽取」（每次通关额外 240 金币 + 1 件必带专属词缀的装备）。
// 三条断言（e2e 桥直接调生产 checkMapCompletion，不走点画布）：
//   1. 灰烬档通关：金币 +300（240 抽取 + 60 通关奖励）、地面掉落 +1 且是装备、词缀里有「收割/爆裂」、日志出现「灰烬抽取」；
//   2. 常规档同图通关：金币只 +60、掉落不增加、日志没有「灰烬抽取」——证明奖励只在灰烬档；
//   3. 灰烬档但深层只有 9 层（未解锁）：按常规档口径发奖，仍没有抽取。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE = path.join(__dirname, "..", "saves", "warrior-100-complete.json");

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await gotoWithSave(page, BASE_URL, SAVE_KEY, JSON.parse(fs.readFileSync(SAVE, "utf8")));
    await enterGame(page, BASE_URL);

    const result = await page.evaluate(async () => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      const runtime = api.modules.runtime;
      const main = api.modules.main;
      // 一次采样：进图 → 把本图进度做成「已清怪 + 首领已倒」→ 真跑一次通关结算 → 记金币/掉落/日志。
      const sample = async (difficulty, abyssBest, mapId) => {
        st.difficulty = difficulty;
        st.abyssBest = abyssBest;
        api.testApi.loadMap(mapId, 480, 400, true);
        for (let i = 0; i < 40 && st.entities.length === 0; i += 1) {
          // eslint-disable-next-line no-await-in-loop
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        const progress = runtime.mapProgress();
        progress.kills = progress.need;
        progress.bossDefeated = true;
        progress.completionAnnounced = false;
        progress.rewardClaimed = false;
        const before = { gold: st.player.gold, drops: st.drops.length, deaths: st.player.deaths };
        // 每次采样前清空结构化事件流，日志断言只针对本次通关，不被上一次采样污染。
        api.clearTimeline();
        main.checkMapCompletion();
        await new Promise((resolve) => setTimeout(resolve, 120));
        const fresh = st.drops.slice(before.drops);
        return {
          goldDelta: st.player.gold - before.gold,
          dropsAdded: st.drops.length - before.drops,
          equipment: fresh.filter((item) => Boolean(item.slot) && !["consumable", "currency", "material"].includes(item.slot)),
          affixLabels: fresh.flatMap((item) => (item.affixes || []).map((affix) => affix.label)),
          logs: api
            .timeline(80)
            .map((entry) => JSON.stringify(entry))
            .join(" ")
        };
      };
      return {
        ashen: await sample("ashen", 10, "stage_010"),
        normal: await sample("normal", 10, "stage_011"),
        ashenLocked: await sample("ashen", 9, "stage_012")
      };
    });

    // 1. 灰烬档：240（抽取）+ 60（通关奖励）
    assert.equal(result.ashen.goldDelta, 300, `灰烬档通关金币应为 +300（实际 ${result.ashen.goldDelta}）`);
    assert.equal(result.ashen.dropsAdded, 1, `灰烬抽取应额外掉 1 件（实际 ${result.ashen.dropsAdded}）`);
    assert.equal(result.ashen.equipment.length, 1, "灰烬抽取掉的必须是装备，不能是药水/金币袋");
    assert.ok(
      result.ashen.affixLabels.some((label) => label === "收割" || label === "爆裂"),
      `灰烬抽取的装备必带专属词缀（实际 ${result.ashen.affixLabels.join("/") || "无"}）`
    );
    assert.match(result.ashen.logs, /灰烬抽取/, "日志应出现「灰烬抽取」");

    // 2. 常规档：只有 60 通关奖励
    assert.equal(result.normal.goldDelta, 60, `常规档通关只应 +60（实际 ${result.normal.goldDelta}）`);
    assert.equal(result.normal.dropsAdded, 0, `常规档不应有通关掉落（实际 ${result.normal.dropsAdded}）`);
    assert.equal(/灰烬抽取/.test(result.normal.logs), false, "常规档日志不应出现「灰烬抽取」");

    // 3. 灰烬当参数但深层不到 10 层：未解锁，按常规口径发奖
    assert.equal(result.ashenLocked.goldDelta, 60, `灰烬未解锁时只应 +60（实际 ${result.ashenLocked.goldDelta}）`);
    assert.equal(result.ashenLocked.dropsAdded, 0, "灰烬未解锁时不应有通关掉落");

    assert.deepEqual(errors, [], `页面不应有未捕获异常：${errors.join(" | ")}`);
    console.log("UI PASS 灰烬档通关抽取：灰烬 +300 金币且必掉专属词缀装备 / 常规 +60 无掉落 / 未解锁按常规发奖");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
