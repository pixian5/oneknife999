// 0.11.262：蓄力预警读的「形态 → 可及倍率」表必须与 combat-data 的 ATTACK_SHAPES 逐形状一致。
// 背景：懒加载 HUD chunk 不能 import monster-abilities（会把主包模块拆成共用 chunk，
// build-bundles 直接报「main.js 静态依赖应为 vendor + start-map」），因此只镜像 rangeMult 一列。
// 这张单测就是那条约束的守卫：新增形态、或改动某个形态的 rangeMult 忘记同步，这里必红。
// 预警宁可少报也不能错报——错报会让玩家在真正挨打时以为自己是安全的。
import assert from "node:assert/strict";
import test from "node:test";
import { ATTACK_SHAPES } from "../../game/src/combat-data.js";
import { SHAPE_RANGE_MULT, monsterReach } from "../../game/src/shape-range-mult.js";

test("每个攻击形态的 rangeMult 与 combat-data 完全一致", () => {
  for (const [id, shape] of Object.entries(ATTACK_SHAPES)) {
    assert.equal(
      SHAPE_RANGE_MULT[id],
      Number(shape.rangeMult) || 1,
      `形态 ${id} 的 rangeMult 漂移：预警表 ${SHAPE_RANGE_MULT[id]}，线上 ${shape.rangeMult}`
    );
  }
  for (const id of Object.keys(SHAPE_RANGE_MULT)) {
    assert.ok(ATTACK_SHAPES[id], `预警表多了线上不存在的形态：${id}`);
  }
});

test("可及距离与线上口径 (半径 + 70) * 倍率 同源", () => {
  // 首领半径 40 时：普通 110、远程 176、拖拽 220（与 docs 里首领 reach≈110 的记录一致）。
  assert.equal(monsterReach(40, "normal"), 110);
  assert.equal(monsterReach(40, "ranged"), 176);
  assert.equal(monsterReach(40, "pull"), 220);
  // 未知形态 / 缺字段按普通处理，不能返回 NaN —— NaN 会让「在范围内」恒假，预警永远不出现。
  assert.equal(monsterReach(undefined, undefined), 70);
  assert.equal(monsterReach(40, "no-such-shape"), 110);
  assert.equal(monsterReach("40", "ranged"), 176);
});
