// 0.11.3 第 8 关「禁门力场」距离衰减自检。
// 锁住三个边界：200px 整吃满、>200px 才衰减、任何衰减后至少 1 点伤害。
import test from "node:test";
import assert from "node:assert/strict";
import { applyRangeWard } from "../../game/src/combat.js";

const WARD = { maxDistance: 200, damageMult: 0.75 };

test("禁门力场：距离正好 200px 不衰减", () => {
  assert.equal(applyRangeWard(100, 200, WARD), 100);
  assert.equal(applyRangeWard(101, 199, WARD), 101);
});

test("禁门力场：距离超过 200px 按 0.75 结算并四舍五入", () => {
  assert.equal(applyRangeWard(100, 201, WARD), 75);
  assert.equal(applyRangeWard(101, 201, WARD), 76);
  assert.equal(applyRangeWard(220, 220, WARD), 165);
});

test("禁门力场：衰减后至少保留 1 点伤害", () => {
  assert.equal(applyRangeWard(1, 260, WARD), 1);
  assert.equal(applyRangeWard(0, 260, WARD), 0);
});

test("禁门力场：无配置、非法距离或倍率 >=1 时原样返回", () => {
  assert.equal(applyRangeWard(100, 260, null), 100);
  assert.equal(applyRangeWard(100, Number.NaN, WARD), 100);
  assert.equal(applyRangeWard(100, 260, { maxDistance: 200, damageMult: 1 }), 100);
  assert.equal(applyRangeWard(100, 260, { maxDistance: 200 }), 100);
});

test("禁门力场：负倍率按 0 处理，仍保留 1 点", () => {
  assert.equal(applyRangeWard(100, 260, { maxDistance: 200, damageMult: -1 }), 1);
});
