// 0.11.247：深层单次受击封顶。
// 记这两条是因为它同时决定了「深层尖峰」与「主线零污染」两件事：
// ① 主线（abyssFloor=0）必须原样返回——百图逐关校准过，任何封顶都会改写死亡基线；
// ② 深层内单发不得超过 30% 最大生命，否则法师又回到「一发从 60% 压到 4%」的悬崖。
import test from "node:test";
import assert from "node:assert/strict";
import { DEEP_HIT_CAP, capDeepHit } from "../../game/src/endgame.js";

test("主线（abyssFloor=0）原样返回，不做任何封顶", () => {
  assert.equal(capDeepHit(9999, 350, 0), 9999);
  assert.equal(capDeepHit(9999, 350, undefined), 9999);
});

test("深层单发不超过 30% 最大生命", () => {
  const maxHp = 1000;
  assert.equal(capDeepHit(5000, maxHp, 311), Math.round(maxHp * DEEP_HIT_CAP));
  assert.equal(capDeepHit(120, maxHp, 311), 120);
  assert.equal(DEEP_HIT_CAP, 0.3);
});

test("最大生命异常时不炸（0 / 负数退回原值），且封顶值至少 1", () => {
  assert.equal(capDeepHit(500, 0, 311), 500);
  assert.equal(capDeepHit(500, -10, 311), 500);
  assert.equal(capDeepHit(500, 2, 311), 1);
});
