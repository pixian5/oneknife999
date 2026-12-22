// 0.11.195 §4-5 真实战斗回归：道士普攻在 185 射程出手，不能再按近战吃 meleeReflect 反伤。
//   A. 道士：站 120px 打带 meleeReflect 的怪 → 怪掉血、玩家一滴不掉；
//   B. 战士（同场景对照）：站 60px 近距离打同一只怪 → 玩家被反噬（证明「反伤机制本身没被关掉」）；
//   C. 正向控制必须成立，否则 A 段的「不挨反伤」可能只是因为反伤整条路径死了。
// 反伤比例来自 monster-abilities：18%，单次封顶 35% 最大生命；用例只断言「有/无」，不去卡具体点数。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave, reseedAndReload } = require("./seed-save.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const TAOIST_SAVE = path.join(__dirname, "..", "saves", "taoist-100-complete.json");
const WARRIOR_SAVE = path.join(__dirname, "..", "saves", "warrior-100-complete.json");

function loadSave(file, patch) {
  const save = JSON.parse(fs.readFileSync(file, "utf8"));
  save.player.hp = save.player.hp || 500;
  return { ...save, ...patch };
}

// 在页面里摆一个「只有它在近处」的反伤怪，然后驱动一次真实普攻。
async function strikeReflectMonster(page, distancePx) {
  return page.evaluate((gap) => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const player = st.player;
    // 清掉可能残留的入场无敌与攻击冷却：无敌期反伤恒为 0，会把 A 段变成假绿。
    player.invulnerable = 0;
    player.attackTimer = 0;
    const monsters = st.entities.filter((entity) => entity.alive && !entity.friendly && !entity.npc && !entity.boss);
    if (!monsters.length) return { error: "场上没有可攻击的普通怪" };
    const target = monsters[0];
    // 其余怪全部推远，保证 findTarget() 只会选到这一只（自动索敌取 310 内最近的）。
    monsters.slice(1).forEach((entity, index) => {
      entity.x = Math.max(60, player.x - 800 - index * 30);
      entity.y = Math.max(60, player.y - 800);
    });
    target.x = player.x + gap;
    target.y = player.y;
    target.alive = true;
    target.hp = 100000;
    target.maxHp = 100000;
    target.abilities = { ...(target.abilities || {}), passives: [{ id: "meleeReflect", params: { ratio: 0.18 } }] };
    player.targetId = target.id;
    api.testApi.renderAll();
    const hpBefore = player.hp;
    const targetHpBefore = target.hp;
    api.testApi.normalAttack();
    return {
      classId: st.classId,
      hpBefore,
      hpAfter: player.hp,
      targetHpBefore,
      targetHpAfter: target.hp,
      distance: Math.round(Math.hypot(target.x - player.x, target.y - player.y))
    };
  }, distancePx);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await gotoWithSave(page, BASE_URL, SAVE_KEY, loadSave(TAOIST_SAVE));
    await enterGame(page, BASE_URL);

    // A. 道士：185 射程内（120px）出手，不该吃近战反伤。
    const taoist = await strikeReflectMonster(page, 120);
    assert.equal(taoist.error, undefined, taoist.error);
    assert.equal(taoist.classId, "taoist", `本段应在道士存档下运行，实际 ${taoist.classId}`);
    assert.ok(taoist.targetHpAfter < taoist.targetHpBefore, `道士普攻应打掉怪血，实际 ${taoist.targetHpBefore}→${taoist.targetHpAfter}`);
    assert.equal(taoist.hpAfter, taoist.hpBefore, `道士远程普攻不应吃近战反伤，实际掉血 ${taoist.hpBefore}→${taoist.hpAfter}`);

    // B. 战士对照：贴近到 60px 打同一只带反伤的怪，必须被反噬。
    await reseedAndReload(page, SAVE_KEY, loadSave(WARRIOR_SAVE));
    await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
    await page.waitForTimeout(400);
    const warrior = await strikeReflectMonster(page, 60);
    assert.equal(warrior.error, undefined, warrior.error);
    assert.equal(warrior.classId, "warrior", `对照段应在战士存档下运行，实际 ${warrior.classId}`);
    assert.ok(warrior.targetHpAfter < warrior.targetHpBefore, "战士普攻应打掉怪血");
    assert.ok(warrior.hpAfter < warrior.hpBefore, `战士近战必须被反噬，实际 ${warrior.hpBefore}→${warrior.hpAfter}`);

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    console.log(
      `PASS 道士远程不吃反伤：道士 ${taoist.hpBefore}→${taoist.hpAfter}（距离 ${taoist.distance}px 不掉血）· ` +
        `战士对照 ${warrior.hpBefore}→${warrior.hpAfter}（距离 ${warrior.distance}px 被反噬）`
    );
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
