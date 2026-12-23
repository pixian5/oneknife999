// 0.11.209 灰烬档按职业给药水上限 + 首领追击（只作用于最高难度档）。
// 契约五件事：
//   1. 灰烬档 byClass 三职业都有第三位承伤倍率（0.11.255：战 0.85 / 法 1.2 / 道 1.08）；
//      战士 [1, 0.23] 与道士 [1, 0.23] 的前两位沿用 potionMax / healMult；
//   2. 不传 classId 时行为必须与 0.11.198 逐字一致（cap=1），保护旧调用点；
//   3. 常规 / 烬火档任何职业都不受限，且灰烬未解锁时按常规解析（规则不生效）；
//   4. chaseRateMult 只在灰烬档第 51 关起返回 1.15，其他档 / 其他关数返回 0（追击段完全不执行）；
//   5. 线上必须真的接到调用点：入场传 state.classId、updateBoss 读 chaseRateMult，且 ?chaseRate 调试开关优先。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const { DIFFICULTY_TIERS, potionRules } = await import("../../game/src/endgame.js");

const tier = (id) => DIFFICULTY_TIERS.find((row) => row.id === id);

test("灰烬档按职业药水上限：法师 3 瓶 / 回复 70%，战/道 1 瓶 / 50%", () => {
  assert.deepEqual(tier("ashen").byClass, { warrior: [1, 0.23, 0.85], mage: [3, 0.7, 1.2], taoist: [1, 0.23, 1.08] });
  // 0.11.212 的 0.7 + 0.11.209 的 3 瓶，0.11.218 合并成同一行；战士 / 道士仍 1 瓶 / 0.23。
  assert.deepEqual(potionRules("ashen", 100, 10, 51, "mage"), { healMult: 0.7, cap: 3, chase: 1.15, dmg: 1.2 });
  assert.deepEqual(potionRules("ashen", 100, 10, 51, "warrior"), { healMult: 0.23, cap: 1, chase: 1.15, dmg: 0.85 });
  assert.deepEqual(potionRules("ashen", 100, 10, 51, "taoist"), { healMult: 0.23, cap: 1, chase: 1.15, dmg: 1.08 });
});

test("不传 classId 时与 0.11.198 逐字一致（保护旧调用点）", () => {
  assert.deepEqual(potionRules("ashen", 100, 10, 51), { healMult: 0.23, cap: 1, chase: 1.15, dmg: 1 });
});

test("按职业上限只在该档、该关数生效", () => {
  assert.deepEqual(potionRules("ashen", 100, 10, 50, "mage"), { healMult: 1, cap: -1, chase: 0, dmg: 1 }, "第 50 关仍在门槛前");
  for (const id of ["normal", "ember"]) {
    assert.deepEqual(potionRules(id, 100, 99, 60, "mage"), { healMult: 1, cap: -1, chase: 0, dmg: 1 }, `${id} 档法师不该受限`);
  }
  assert.deepEqual(potionRules("ashen", 100, 9, 60, "mage"), { healMult: 1, cap: -1, chase: 0, dmg: 1 }, "灰烬未解锁时按常规解析");
});

test("首领追击只在灰烬档第 51 关起生效（与药水规则同一门槛 capFrom）", () => {
  assert.equal(tier("ashen").chaseRate, 1.15);
  assert.equal(potionRules("ashen", 100, 10, 51).chase, 1.15);
  assert.equal(potionRules("ashen", 100, 10, 100).chase, 1.15);
  assert.equal(potionRules("ashen", 100, 10, 50).chase, 0, "第 50 关首领不得开始追人");
  for (const id of ["normal", "ember"]) {
    for (const stage of [1, 51, 100]) assert.equal(potionRules(id, 100, 99, stage).chase, 0, `${id} @ 第 ${stage} 关`);
  }
  assert.equal(potionRules("ashen", 100, 9, 60).chase, 0, "灰烬未解锁时不得追击");
});

test("线上调用点真的接上（只加纯函数不改调用点等于没改）", () => {
  // 0.11.223：第 6 参 abyssFloor 接在 classId 之后，类名仍在调用里（顺序不能换，否则药水/追击全错位）。
  assert.match(
    main,
    /state\.classId,\s*\n\s*\/\/ 0\.11\.223[\s\S]{0,60}map\.abyssFloor \|\| 0\s*\n\s*\);/,
    "potionRules 调用必须传 state.classId 与 map.abyssFloor"
  );
  assert.match(main, /state\.chaseRate = potionRule\.chase;/, "进图时必须把档位追击倍率存到 state.chaseRate");
  assert.match(main, /const chaseMult = BOSS_CHASE \|\| state\.chaseRate \|\| 0;/, "?chaseRate 调试开关必须优先于档位配置");
  assert.match(main, /activeHero\(\)\.speed \* chaseMult \* dt/, "追击步长必须用 chaseMult");
});

// 0.11.218：0.11.212 的 healByClass 从来没生效过——喝药调用点漏传第 5 参 classId，
// 法师线上一直按 healMult 0.23 回药，而模拟器（tierRulesFor 传了 classId）按 0.7 回药。
// 这条契约钉住「线上喝药也按职业取倍率」，防止调用点再断线。
test("线上喝药调用点必须传 classId（否则 healByClass 是死配置）", () => {
  const potionCall = main.slice(main.indexOf("const healMult = potionRules("));
  const call = potionCall.slice(0, potionCall.indexOf(").healMult"));
  assert.match(call, /state\.classId/, "喝药时 potionRules 必须传 state.classId");
});

test("同一档位下三职业的药水倍率按配置区分（法师 0.7 / 战道 0.23）", () => {
  const mage = potionRules("ashen", 100, 10, 60, "mage").healMult;
  const warrior = potionRules("ashen", 100, 10, 60, "warrior").healMult;
  assert.equal(mage, 0.7);
  assert.equal(warrior, 0.23);
  assert.ok(mage > warrior, "法师回药必须比近战宽");
});
