// 0.11.197 灰烬档第三层差异：精英必掉 + 掉落装备必带专属词缀。
//   1. 灰烬档 4 只精英逐个用生产 defeat() 结算，每只至少掉 1 件（42% 概率在精英身上已被保底覆盖）；
//   2. 掉出来的每件装备都必须带「收割 / 爆裂」之一（guaranteeExtraAffix 的补齐逻辑）；
//   3. 至少要有 1 件装备样本，否则第 2 条是空断言（真出现 4 只精英全掉药水才允许放过）。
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
const ASHEN_KEYS = ["killHeal", "killBurst"];

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await gotoWithSave(page, BASE_URL, SAVE_KEY, JSON.parse(fs.readFileSync(SAVE, "utf8")));
    await enterGame(page, BASE_URL);

    const result = await page.evaluate(async (ashenKeys) => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      st.difficulty = "ashen";
      st.abyssBest = 10;
      // 一张图只有 4 只精英、掉出装备本身是概率事件，单图跑出 0 件装备是正常波动；
      // 扫多张图累样本，只为拿到「至少 1 件装备」的可断言样本。
      // 0.11.212：灰烬档精英率 0.30→0.22（每图 3.27→约 2.4 只），5 张图的样本量落到 0 件装备的
      // 概率变高（实测首跑 18 只精英全掉药水/材料 → flaky）。改成 9 张图（约 22 只）恢复稳定。
      const MAP_IDS = ["stage_020", "stage_030", "stage_040", "stage_050", "stage_055", "stage_070", "stage_085", "stage_095", "stage_099"];
      const perElite = [];
      const equipment = [];
      const elites = [];
      // 0.11.291：单趟 9 张图仍有概率一件装备都不掉（0.11.291 首跑就是 29 只精英全掉非装备 → flaky）。
      // 装备掉落是概率事件，断言却不能靠运气：扫多趟，拿到 1 件装备样本就停（最多 3 趟），
      // 失败概率从 p 降到 p³。「精英必掉 ≥1 件」这条在每个样本上照样逐只校验。
      for (let round = 0; round < 3 && equipment.length === 0; round += 1) {
        elites.length = 0;
        for (const mapId of MAP_IDS) {
          api.testApi.loadMap(mapId, 480, 780, true);
          for (let i = 0; i < 40 && st.entities.length === 0; i += 1) {
            // eslint-disable-next-line no-await-in-loop
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          elites.push(...st.entities.filter((entity) => entity.alive && entity.elite && !entity.boss));
        }
        for (const elite of elites) {
          const before = st.drops.length;
          elite.hp = 0;
          api.modules.main.defeat(elite);
          const fresh = st.drops.slice(before);
          perElite.push({ name: elite.elite?.title || elite.name, drops: fresh.length });
          for (const item of fresh) {
            const isEquipment = Boolean(item.slot) && !["consumable", "currency", "material"].includes(item.slot);
            if (!isEquipment) continue;
            const keys = (item.affixes || []).map((row) => row.key);
            equipment.push({ name: item.name, keys, hasAshen: keys.some((key) => ashenKeys.includes(key)) });
          }
        }
      }
      return { difficulty: st.difficulty, eliteCount: perElite.length, perElite, equipment };
    }, ASHEN_KEYS);

    assert.ok(result.eliteCount >= 12, `一趟 9 张图灰烬档应有 ≥12 只精英样本，实际 ${result.eliteCount}`);
    for (const row of result.perElite) {
      assert.ok(row.drops >= 1, `${row.name} 作为灰烬档精英必须至少掉 1 件，实际 ${row.drops}`);
    }
    assert.ok(result.equipment.length >= 1, `本段需要至少 1 件装备样本，实际 0（${JSON.stringify(result.perElite)}）`);
    for (const item of result.equipment) {
      assert.ok(item.hasAshen, `${item.name} 的装备必须带专属词缀（收割/爆裂），实际 ${item.keys.join(",") || "无词缀"}`);
    }

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    const drops = result.perElite.map((row) => `${row.name}:${row.drops}`).join(" ");
    console.log(
      `PASS 灰烬精英必掉 + 装备必带专属词缀：${result.eliteCount} 只精英（${drops}）· 装备样本 ${result.equipment.length} 件全部带收割/爆裂`
    );
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
