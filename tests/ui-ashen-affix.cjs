// 0.11.194 灰烬档专属词缀（收割 / 爆裂）：
//   A. 难度面板把差异写在文案里，并且灰烬行的「切换」按钮真的可点（不是画了个解锁样子）；
//   B. 收割：击杀后按装备词缀回血，且受最大生命封顶；
//   C. 爆裂：击杀瞬间对周围敌人溅射固定伤害，伤害值取装备词缀合计；
//   D. 掉落池接线：灰烬难度滚出的装备能带专属词缀，切回普通档后同一入口再也滚不出来。
// 之所以把 D 也放进 UI 用例：词缀池注入点在 spawnDrop（main.js），单测只能覆盖 drops.js，
// 少接一次 spawnDrop 参数，线上就是「一百件灰烬装备一件都没有新词缀」，单测全绿也发现不了。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "warrior-100-complete.json");

const ASHEN_KEYS = new Set(["killHeal", "killBurst"]);

// 百图通关 + 深层 10 层 → 灰烬档解锁。玩家停在 stage_100，不再读图就切换难度，
// 避免难度切换触发 loadMap 把刚造好的怪物局面冲掉。
function ashenSave() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.difficulty = "ashen";
  save.abyssBest = Math.max(10, save.abyssBest || 0);
  save.player.hp = 600;
  return save;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await gotoWithSave(page, BASE_URL, SAVE_KEY, ashenSave());
    await enterGame(page, BASE_URL);

    // A. 难度面板：灰烬行写明专属词缀，且可选。
    await page.click("#difficultyBtn");
    const panel = await page.evaluate(() => {
      const list = document.querySelector("#difficultyList");
      const button = document.querySelector('[data-pick-difficulty="ashen"]');
      return {
        text: list?.textContent || "",
        ashenDisabled: button ? button.disabled : true
      };
    });
    assert.ok(panel.text.includes("收割"), `难度面板灰烬行应写明专属词缀「收割」，实际：${panel.text}`);
    assert.ok(panel.text.includes("爆裂"), `难度面板灰烬行应写明专属词缀「爆裂」，实际：${panel.text}`);
    assert.equal(panel.ashenDisabled, true, "当前已是灰烬档，按钮应为 disabled（状态=当前）");
    await page.click("[data-close-difficulty]");

    // B + C：击杀一次，同时验证回血与溅射。
    const combat = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      // 装备两处词缀：武器收割 60、护甲爆裂 45（分别落在不同部位，顺带验证跨部位聚合）。
      st.player.equipment.weapon = {
        id: "e2e-ashen-sword",
        slot: "weapon",
        name: "灰烬收割者",
        quality: "orange",
        color: "#f0a26b",
        power: 200,
        enhance: 0,
        affixes: [{ group: "灰烬", key: "killHeal", label: "收割", value: 60 }]
      };
      st.player.equipment.armor = {
        id: "e2e-ashen-armor",
        slot: "armor",
        name: "灰烬荆衣",
        quality: "orange",
        color: "#f0a26b",
        power: 160,
        enhance: 0,
        affixes: [{ group: "灰烬", key: "killBurst", label: "爆裂", value: 45 }]
      };
      const monsters = st.entities.filter((entity) => !entity.boss && !entity.friendly && !entity.npc);
      if (monsters.length < 2) return { error: `可击杀怪不足 2 只（实际 ${monsters.length}）` };
      const victim = monsters[0];
      const splash = monsters[1];
      // 目标摆到玩家左侧一击必杀；溅射靶摆在 40px 内并抬高血量，才能读出差值而不是「被打死」。
      victim.alive = true;
      victim.hp = 1000;
      victim.maxHp = 1000;
      victim.x = st.player.x + 60;
      victim.y = st.player.y;
      splash.alive = true;
      splash.hp = 100000;
      splash.maxHp = 100000;
      splash.x = victim.x + 40;
      splash.y = victim.y;
      st.player.hp = 200;
      api.testApi.renderAll();
      const hpBefore = st.player.hp;
      const splashBefore = splash.hp;
      const killed = api.strike(victim.id, 99999);
      return {
        killed,
        victimAlive: victim.alive,
        hpBefore,
        hpAfter: st.player.hp,
        splashBefore,
        splashAfter: splash.hp,
        splashAlive: splash.alive
      };
    });
    assert.equal(combat.error, undefined, combat.error);
    assert.equal(combat.killed, true, "e2e 应能击杀目标怪");
    assert.equal(combat.victimAlive, false, "目标怪应已死亡");
    assert.equal(combat.hpAfter - combat.hpBefore, 60, `收割应回血 60，实际 ${combat.hpBefore}→${combat.hpAfter}`);
    assert.equal(combat.splashBefore - combat.splashAfter, 45, `爆裂应溅射 45，实际 ${combat.splashBefore}→${combat.splashAfter}`);
    assert.equal(combat.splashAlive, true, "溅射靶血量充足，不应被这一次溅射打死");

    // D. 掉落池接线：灰烬档能滚出专属词缀，普通档一条都没有。
    const pools = await page.evaluate(
      (ashenKeys) => {
        const api = window.__ONEKNIFE_E2E__;
        const st = api.testApi.state();
        // 逐次滚逐次看：地面掉落有 200 件上限，一次性滚完再扫会被截断，
        // 结果依赖「先滚到的是消耗品还是装备」，同一个种子能跑出 0 或 3。
        const scan = (times) => {
          st.drops.length = 0;
          const hit = { count: 0, keys: new Set(), equipCount: 0 };
          for (let index = 0; index < times; index += 1) {
            api.spawnDrop(0);
            const item = st.drops[st.drops.length - 1];
            if (!item?.slot || ["consumable", "currency", "material"].includes(item.slot)) continue;
            hit.equipCount += 1;
            for (const affix of item.affixes || []) {
              if (ashenKeys.includes(affix.key)) {
                hit.count += 1;
                hit.keys.add(affix.key);
              }
            }
            st.drops.length = 0;
          }
          return { count: hit.count, keys: [...hit.keys], equipCount: hit.equipCount };
        };
        st.difficulty = "ashen";
        const ashen = scan(400);
        st.difficulty = "normal";
        const normal = scan(400);
        st.drops.length = 0;
        return { ashen, normal };
      },
      [...ASHEN_KEYS]
    );
    assert.ok(pools.ashen.equipCount > 0, `灰烬档 120 次掉落应至少滚出若干带词缀的装备，实际 ${JSON.stringify(pools.ashen)}`);
    assert.ok(pools.ashen.count > 0, `灰烬档掉落应出现收割 / 爆裂词缀，实际 ${JSON.stringify(pools.ashen)}`);
    assert.equal(pools.normal.count, 0, `普通档掉落不应出现灰烬专属词缀，实际 ${JSON.stringify(pools.normal)}`);

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    console.log(
      `PASS 灰烬专属词缀：收割 +${combat.hpAfter - combat.hpBefore}HP（${combat.hpBefore}→${combat.hpAfter}）· 爆裂 ${combat.splashBefore - combat.splashAfter} 溅射 · 灰烬掉落 ${pools.ashen.count} 条 / 普通掉落 ${pools.normal.count} 条`
    );
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
