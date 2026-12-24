// 0.11.262：攻击形态的「可及距离倍率」轻量表。
// 为什么不直接用 monster-abilities.attackShapeConfig：那是主包模块，懒加载的 HUD 面板 chunk
// 一旦 import 它，rollup 会把 monster-abilities 拆成 main 与懒包共用的新 chunk，
// build-bundles 的「main.js 静态依赖只有 vendor + start-map」约束当场报错（实测已复现）。
// rangeMult 是纯形态常量（不受等级、残血、狂怒层数影响），所以只镜像这一列即可，
// 由 tests/unit/shape-range-mult.test.mjs 逐形状与 combat-data 对齐，改形态忘同步必红。
export const SHAPE_RANGE_MULT = {
  normal: 1,
  multi: 1,
  multi3: 1,
  heavy: 1.1,
  ranged: 1.6,
  charge: 1.35,
  sweep: 1.5,
  pull: 2.0
};

// 与 updateMonsters 的 reach 同源：怪物普攻可及距离 = (半径 + 70) * 形态倍率。
export const monsterReach = (radius, shapeId) => ((Number(radius) || 0) + 70) * (SHAPE_RANGE_MULT[shapeId] || 1);
