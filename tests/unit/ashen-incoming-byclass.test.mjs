// 0.11.219 灰烬档「按职业承伤倍率」契约。
// 背景：0.11.217/0.11.218 归因出道士每关承伤 997，比战士 1346 低 26%、比法师 1394 低 29%
//（远程站位 + 骨卫挡刀），压治疗与压药水都无效。这里用 byClass 第三位给道士单独加压。
// 契约五件事：
//   1. 只有灰烬档第 51 关起生效：道士 1.08（加压）、战士 0.85（减负）、法师 1.2（加压，
//      0.11.255 主线基线实测：百图 3 种子 战 23.7 / 法 6.7 / 道 7.3 死，法师主线几乎不死）；
//   2. 门槛前（第 50 关及以前）与其它档位一律 1；
//   3. 线上进图必须写 state.incomingMult，受击时必须真的乘上去（接线，不只看纯函数）；
//   4. 倍率只作用怪物普攻结算，不混进药水回复与追击倍率；
//   5. 模拟器必须与线上同源（读档位而不是写死）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const { DIFFICULTY_TIERS, potionRules } = await import("../../game/src/endgame.js");

const tier = (id) => DIFFICULTY_TIERS.find((row) => row.id === id);

test("灰烬档按职业承伤：道士 1.08 / 战士 0.85 / 法师 1.2", () => {
  assert.equal(tier("ashen").byClass.taoist[2], 1.08);
  assert.equal(tier("ashen").byClass.warrior[2], 0.85);
  assert.equal(tier("ashen").byClass.mage[2], 1.2);
  assert.equal(potionRules("ashen", 100, 10, 51, "taoist").dmg, 1.08);
  assert.equal(potionRules("ashen", 100, 10, 51, "warrior").dmg, 0.85);
  assert.equal(potionRules("ashen", 100, 10, 51, "mage").dmg, 1.2);
});

test("门槛前与其它档位一律 ×1", () => {
  assert.equal(potionRules("ashen", 100, 10, 50, "taoist").dmg, 1);
  for (const id of ["normal", "ember"]) {
    for (const classId of ["taoist", "warrior", "mage"]) {
      assert.equal(potionRules(id, 100, 99, 60, classId).dmg, 1, `${id} 档不该改 ${classId} 承伤`);
    }
  }
  assert.equal(potionRules("ashen", 100, 9, 60, "taoist").dmg, 1, "灰烬未解锁时不该加压");
  assert.equal(potionRules("ashen", 100, 10, 50, "warrior").dmg, 1, "第 50 关不该减负");
  assert.equal(potionRules("ashen", 100, 10, 50, "mage").dmg, 1, "第 50 关不该加压");
});

test("线上必须接线：进图写 incomingMult、受击乘上去", () => {
  assert.match(main, /state\.incomingMult = potionRule\.dmg;/, "进图必须写 state.incomingMult");
  const hit = main.slice(main.indexOf("if (state.incomingMult && state.incomingMult !== 1)"));
  assert.match(hit.slice(0, 200), /total \* state\.incomingMult/, "受击必须真的乘上倍率");
});

test("倍率不混进药水回复与追击", () => {
  const rule = potionRules("ashen", 100, 10, 51, "taoist");
  assert.equal(rule.healMult, 0.23, "道士药水回复仍是 0.23");
  assert.equal(rule.chase, 1.15, "追击倍率不因职业变化");
  assert.ok(!/"dmg"\]\?\.\(/.test(sim), "模拟器不该另写一套承伤倍率");
});

test("模拟器与线上同源（读档位 dmg，而不是写死 1.08）", () => {
  assert.match(sim, /player\.incomingMult = tierRulesFor\(player, __stageNo\)\.dmg/, "模拟器必须从档位读 dmg");
  assert.match(sim, /const dmgMult = DMG_TAOIST_OVERRIDE \|\| player\.incomingMult \|\| 1;/, "诊断覆盖应保留但默认跟随档位");
});
