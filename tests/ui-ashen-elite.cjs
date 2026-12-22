// 0.11.196 灰烬档第二层差异：精英更密（常规 1.61 只/图 → 灰烬 3.27 只/图）。
//   A. 常规难度下同一批地图的精英数作为基线（受 ELITE_TUNING 上限 3 约束）；
//   B. 切到灰烬（abyssBest 10 解锁）后重新进同一批地图，精英总数必须显著更多、每图不超过 4；
//   C. 逐图不得比常规更少（确定性种子下灰烬是「同一批判定 + 更高概率」，不应该反向变少）。
// 地图取 5 张中等关，覆盖「专属精英地图」与普通地图两种上限路径。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE = path.join(__dirname, "..", "saves", "taoist-100-complete.json");
const MAP_IDS = ["stage_025", "stage_040", "stage_055", "stage_070", "stage_085"];

async function countElites(page, difficulty) {
  return page.evaluate(
    async ({ ids, tier }) => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      st.difficulty = tier;
      st.abyssBest = 10;
      const result = {};
      for (const id of ids) {
        api.testApi.loadMap(id, 480, 780, true);
        // 换图首帧只画地面，实体下一帧补齐；等实体数量稳定下来再数。
        for (let i = 0; i < 40 && st.entities.length === 0; i += 1) {
          // eslint-disable-next-line no-await-in-loop
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        const elites = st.entities.filter((entity) => entity.elite);
        result[id] = {
          total: elites.length,
          exclusive: elites.filter((entity) => entity.elite.exclusive).length,
          doubleAffix: elites.filter((entity) => (entity.elite.affixes || []).length >= 2).length
        };
      }
      return result;
    },
    { ids: MAP_IDS, tier: difficulty }
  );
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await gotoWithSave(page, BASE_URL, SAVE_KEY, JSON.parse(fs.readFileSync(SAVE, "utf8")));
    await enterGame(page, BASE_URL);

    const normal = await countElites(page, "normal");
    const ashen = await countElites(page, "ashen");

    const sum = (rows) => Object.values(rows).reduce((acc, row) => acc + row.total, 0);
    const normalTotal = sum(normal);
    const ashenTotal = sum(ashen);

    // A. 常规基线：每图 1–3 只（ELITE_TUNING.maxPerMap = 3）。
    //    专属精英（map.exclusiveElite）是地图数据自带、与难度无关，所以只卡总数上限。
    for (const [id, row] of Object.entries(normal)) {
      assert.ok(row.total >= 1 && row.total <= 3, `${id} 常规精英数应在 1–3，实际 ${row.total}`);
    }
    // B. 灰烬：总数更多、每图不超过 4（有专属精英的图上限 3）。
    assert.ok(ashenTotal > normalTotal, `灰烬精英总数应多于常规，实际 ${ashenTotal} vs ${normalTotal}`);
    // 上限口径：专属精英也占名额 → 总数 ≤ 4，其中普通精英 ≤ 3（专属在场时 4-1）。
    for (const [id, row] of Object.entries(ashen)) {
      assert.ok(row.total <= 4, `${id} 灰烬精英总数应 ≤ 4，实际 ${row.total}`);
      const normalCap = row.exclusive > 0 ? 3 : 4;
      assert.ok(row.total - row.exclusive <= normalCap, `${id} 灰烬普通精英应 ≤ ${normalCap}，实际 ${row.total - row.exclusive}`);
      assert.ok(row.total >= normal[id].total, `${id} 灰烬精英不应少于常规（${row.total} vs ${normal[id].total}）`);
    }
    // C. 灰烬档的精英必须带双词缀（常规前 20 关后同样 2 条，但这里额外锁「不是空词缀」）。
    for (const [id, row] of Object.entries(ashen)) {
      if (row.total === 0) continue;
      assert.equal(row.doubleAffix, row.total, `${id} 灰烬精英应全部带双词缀，实际 ${row.doubleAffix}/${row.total}`);
    }

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    const detail = MAP_IDS.map((id) => `${id}:${normal[id].total}→${ashen[id].total}`).join(" ");
    console.log(`PASS 灰烬精英更密：常规合计 ${normalTotal} → 灰烬合计 ${ashenTotal}（${detail}）`);
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
