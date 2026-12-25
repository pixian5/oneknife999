// 0.11.347：深层难度档金币系数（DEEP_GOLD_BY_TIER / deepGoldMult）。
// 记这几条是因为它同时管三件事：
// ① 深层三档金币必须拉开梯度（改前实测 2097 / 2098 / 2099，三档完全一样）；
// ② 主线（abyssFloor=0）必须原样返回 1，百图经济一分不能动；
// ③ 未知档位/脏输入必须回退 1，绝不能让 NaN 混进金币结算。
import test from "node:test";
import assert from "node:assert/strict";
import { DEEP_GOLD_BY_TIER, deepGoldMult } from "../../game/src/endgame.js";

test("深层金币系数三档取值（0.11.347 标定）", () => {
  assert.equal(DEEP_GOLD_BY_TIER.normal, 1);
  assert.equal(DEEP_GOLD_BY_TIER.ember, 1.15);
  assert.equal(DEEP_GOLD_BY_TIER.ashen, 1.4);
});

test("主线（层号 0 / 负数 / 非数字）恒返回 1", () => {
  assert.equal(deepGoldMult(0, "ashen"), 1);
  assert.equal(deepGoldMult(-5, "ashen"), 1);
  assert.equal(deepGoldMult("x", "ember"), 1);
});

test("深层按档位返回，标准层号（含 F240/F330）生效", () => {
  assert.equal(deepGoldMult(240, "normal"), 1);
  assert.equal(deepGoldMult(240, "ember"), 1.15);
  assert.equal(deepGoldMult(330, "ashen"), 1.4);
});

test("未知档位回退 1（不能让 undefined 变成 NaN 金币）", () => {
  assert.equal(deepGoldMult(300, "unknown"), 1);
  assert.equal(deepGoldMult(300, undefined), 1);
});
