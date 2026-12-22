// 0.11.199 灰烬档第五层差异：首领残血「灰烬形态」（生命 ≤50% 后攻击 ×1.2）。
// 契约四条：
//   1. 只有灰烬档带 bossPhaseMult，常规 / 烬火必须不带（否则默认口径会被无声改掉）；
//   2. 门槛是「生命 ≤50%」：51% 不放大、50% 放大，且残血越低恒为同一倍率；
//   3. 未解锁灰烬（深层 < 10）回退常规，倍率必须为 1；
//   4. 线上出手路径真的接了 bossPhaseAttackMult（只加纯函数不接线等于没改），且带一次性提示。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const { DIFFICULTY_TIERS, bossPhaseAttackMult } = await import("../../game/src/endgame.js");

const tier = (id) => DIFFICULTY_TIERS.find((row) => row.id === id);

test("只有灰烬档带首领灰烬形态倍率", () => {
  assert.equal(tier("ashen").bossPhaseMult, 1.2);
  for (const id of ["normal", "ember"]) {
    assert.equal(tier(id).bossPhaseMult, undefined, `${id} 档不该有 bossPhaseMult`);
  }
});

test("灰烬档：51% 不放大，50% 起 ×1.2", () => {
  assert.equal(bossPhaseAttackMult("ashen", 510, 1000, 100, 10), 1);
  assert.equal(bossPhaseAttackMult("ashen", 500, 1000, 100, 10), 1.2);
  assert.equal(bossPhaseAttackMult("ashen", 120, 1000, 100, 10), 1.2);
  assert.equal(bossPhaseAttackMult("ashen", 1, 1000, 100, 10), 1.2);
});

test("常规 / 烬火任何血量都不放大", () => {
  for (const id of ["normal", "ember"]) {
    for (const hp of [1000, 500, 10]) {
      assert.equal(bossPhaseAttackMult(id, hp, 1000, 100, 99), 1, `${id} @ ${hp}`);
    }
  }
});

test("灰烬未解锁时回退常规，倍率恒 1", () => {
  assert.equal(bossPhaseAttackMult("ashen", 100, 1000, 100, 9), 1);
  assert.equal(bossPhaseAttackMult("ashen", 100, 1000, 100, 10), 1.2);
});

test("线上出手路径接了倍率并只提示一次", () => {
  assert.match(main, /if \(attacker\.boss\) \{\n\s+attackPower \*= bossPhaseAttackMult\(/, "首领出手必须乘 bossPhaseAttackMult");
  assert.match(main, /if \(!attacker\.ashPhase && attacker\.hp <= attacker\.maxHp \* 0\.5/, "提示必须按 ashPhase 只触发一次");
  assert.match(main, /首领进入灰烬形态/, "首次进入灰烬形态必须有可见提示");
});
