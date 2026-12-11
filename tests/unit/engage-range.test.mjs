// 0.11.5 模拟器「走近力场」站位自检。
import test from "node:test";
import assert from "node:assert/strict";
import { engageRange, WARD_STANDOFF } from "../lib/engage-range.mjs";

const WARD = { maxDistance: 200, damageMult: 0.55 };

test("无禁门力场时保持职业射程", () => {
  assert.equal(engageRange(220, null), 220);
  assert.equal(engageRange(185, { rangeWard: null }), 185);
  assert.equal(engageRange(70, {}), 70);
});

test("有禁门力场时走到边界内 5px", () => {
  assert.equal(engageRange(220, { rangeWard: WARD }), 195);
  assert.equal(engageRange(185, { rangeWard: WARD }), 185, "道士射程本来就在 200 内");
  assert.equal(engageRange(70, { rangeWard: WARD }), 70, "战士不应被拉远");
});

test("力场边界小于职业射程时仍取边界内侧", () => {
  assert.equal(engageRange(220, { rangeWard: { maxDistance: 120 } }), 115);
  assert.equal(engageRange(220, { rangeWard: { maxDistance: 5 } }), 0);
});

test("非法配置回退职业射程", () => {
  assert.equal(engageRange(220, { rangeWard: { maxDistance: "x" } }), 220);
  assert.equal(engageRange(220, { rangeWard: { maxDistance: 0 } }), 220);
  assert.equal(engageRange(Number.NaN, WARD), 0);
  assert.equal(WARD_STANDOFF, 5);
});
