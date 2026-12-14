// 0.11.2 危险区口径自检：锁住 main.js spawnHazard 的乘序与 70% 生命封顶。
// 只测纯函数，不跑整局；整局回归另见 tests/balance-sim.mjs 的 stage75 A/B。
import test from "node:test";
import assert from "node:assert/strict";
import { computeHazardDamage } from "../lib/hazard-damage.mjs";

test("危险区基础伤害 = 首领攻击 × 1.4，四舍五入", () => {
  assert.equal(computeHazardDamage({ bossAttack: 100, playerMaxHp: 10_000 }), 140);
  assert.equal(computeHazardDamage({ bossAttack: 101, playerMaxHp: 10_000 }), 141);
});

test("危险区先乘 hazardMult 与 hazardDamageMult", () => {
  assert.equal(
    computeHazardDamage({
      bossAttack: 100,
      hazardMult: 3,
      hazardDamageMult: 0.5,
      playerMaxHp: 10_000
    }),
    210
  );
});

test("危险区按最大生命 70% 封顶", () => {
  assert.equal(
    computeHazardDamage({
      bossAttack: 1_000,
      playerMaxHp: 500
    }),
    350
  );
});

test("危险区封顶可被单层 capRatio 覆盖", () => {
  assert.equal(
    computeHazardDamage({
      bossAttack: 1_000,
      capRatio: 0.5,
      playerMaxHp: 500
    }),
    250
  );
});

test("危险区封顶在倍率之后计算", () => {
  assert.equal(
    computeHazardDamage({
      bossAttack: 1_000,
      hazardMult: 3,
      hazardDamageMult: 0.5,
      capRatio: 0.25,
      playerMaxHp: 1_580
    }),
    395
  );
});
