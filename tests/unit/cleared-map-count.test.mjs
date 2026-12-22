// 0.11.188：clearedMapCount 必须只认存档里的 completed，与地图数据是否已加载无关。
import test from "node:test";
import assert from "node:assert/strict";
import { clearedMapCount } from "../../game/src/endgame.js";

test("clearedMapCount：空值 / 非法输入按 0 处理", () => {
  assert.equal(clearedMapCount(undefined), 0);
  assert.equal(clearedMapCount(null), 0);
  assert.equal(clearedMapCount({}), 0);
  assert.equal(clearedMapCount("x"), 0);
});

test("clearedMapCount：只数 completed，未通关与缺字段都不算", () => {
  const progress = {
    a: { completed: true },
    b: { completed: false },
    c: {},
    d: null,
    e: { completed: 1 }
  };
  assert.equal(clearedMapCount(progress), 2, "a 与 e（真值时也算完成）应计入");
});

test("clearedMapCount：假 id 也计入 —— 这就是与 MAP_ORDER.filter 的关键区别", () => {
  // 首屏只有 4 张手工图种子，96 张生成图在懒包里；老档的通关记录里全是 stage_XXX 这类 id。
  const progress = {};
  for (let i = 5; i <= 100; i += 1) progress[`stage_${String(i).padStart(3, "0")}`] = { completed: true };
  assert.equal(clearedMapCount(progress), 96, "96 张 stage_XXX 都应计入，不能因为地图没加载而丢");
  assert.equal(clearedMapCount({ ...progress, ash_outskirts: { completed: true } }), 97);
});
