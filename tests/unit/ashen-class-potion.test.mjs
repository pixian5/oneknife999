// 0.11.209 灰烬档按职业给药水上限 + 首领追击（只作用于最高难度档）。
// 契约五件事：
//   1. 灰烬档 capByClass 只有法师 3 瓶；战士 / 道士仍走 potionMax=1；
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
  assert.deepEqual(tier("ashen").capByClass, { mage: 3 });
  // 0.11.212：法师后段回复单独放宽到 70%（healByClass），战士 / 道士仍 50%。
  assert.deepEqual(potionRules("ashen", 100, 10, 51, "mage"), { healMult: 0.7, cap: 3, chase: 1.15 });
  assert.deepEqual(potionRules("ashen", 100, 10, 51, "warrior"), { healMult: 0.23, cap: 1, chase: 1.15 });
  assert.deepEqual(potionRules("ashen", 100, 10, 51, "taoist"), { healMult: 0.23, cap: 1, chase: 1.15 });
});

test("不传 classId 时与 0.11.198 逐字一致（保护旧调用点）", () => {
  assert.deepEqual(potionRules("ashen", 100, 10, 51), { healMult: 0.23, cap: 1, chase: 1.15 });
});

test("按职业上限只在该档、该关数生效", () => {
  assert.deepEqual(potionRules("ashen", 100, 10, 50, "mage"), { healMult: 1, cap: -1, chase: 0 }, "第 50 关仍在门槛前");
  for (const id of ["normal", "ember"]) {
    assert.deepEqual(potionRules(id, 100, 99, 60, "mage"), { healMult: 1, cap: -1, chase: 0 }, `${id} 档法师不该受限`);
  }
  assert.deepEqual(potionRules("ashen", 100, 9, 60, "mage"), { healMult: 1, cap: -1, chase: 0 }, "灰烬未解锁时按常规解析");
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
  assert.match(main, /state\.classId\s*\n?\s*\);/, "potionRules 调用必须传 state.classId");
  assert.match(main, /state\.chaseRate = potionRule\.chase;/, "进图时必须把档位追击倍率存到 state.chaseRate");
  assert.match(main, /const chaseMult = BOSS_CHASE \|\| state\.chaseRate \|\| 0;/, "?chaseRate 调试开关必须优先于档位配置");
  assert.match(main, /activeHero\(\)\.speed \* chaseMult \* dt/, "追击步长必须用 chaseMult");
});
