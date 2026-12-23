// 0.11.241：深层掉落战力随层数放大（「越深越肥」）的纯函数守卫。
// 背景：深层只有怪物在长，玩家装备的词缀数值按章节等级封顶、品质加成在 F20 就顶到橙，
// 导致 F20 之后往下打除了经验没有任何变强理由。这里锁住系数口径与「哪些掉落不该被放大」。
import { test } from "node:test";
import assert from "node:assert/strict";
import { ABYSS_DROP_POWER_PER_FLOOR, abyssDropPowerMult, applyAbyssDropPower } from "../../game/src/endgame.js";

test("层数系数：F0/F1 起线性增长，每层 +0.06%", () => {
  assert.equal(abyssDropPowerMult(0), 1);
  assert.ok(Math.abs(abyssDropPowerMult(1) - (1 + ABYSS_DROP_POWER_PER_FLOOR)) < 1e-12);
  assert.ok(Math.abs(abyssDropPowerMult(100) - 1.06) < 1e-12);
  assert.ok(Math.abs(abyssDropPowerMult(311) - (1 + 311 * 0.0006)) < 1e-12);
  assert.ok(Math.abs(abyssDropPowerMult(330) - (1 + 330 * 0.0006)) < 1e-12);
  // 非法入参一律按「没有深层」处理，避免 NaN 污染装备战力。
  assert.equal(abyssDropPowerMult(undefined), 1);
  assert.equal(abyssDropPowerMult(-5), 1);
  assert.equal(abyssDropPowerMult("abc"), 1);
});

test("装备：战力按系数取整放大，其余字段不动", () => {
  const item = { name: "裂碑余烬", slot: "weapon", quality: "orange", power: 100, desc: "攻击 +90" };
  applyAbyssDropPower(item, 311);
  assert.equal(item.power, Math.round(100 * (1 + 311 * 0.0006)));
  assert.equal(item.name, "裂碑余烬");
  assert.equal(item.quality, "orange");
  assert.equal(item.desc, "攻击 +90");
});

test("非装备掉落原样返回：药水/金币/材料不会被塞进 power", () => {
  const potion = { kind: "health_potion", name: "生命药水" };
  applyAbyssDropPower(potion, 311);
  assert.equal("power" in potion, false);
  const gold = { kind: "gold", name: "金币", amount: 40 };
  applyAbyssDropPower(gold, 300);
  assert.equal("power" in gold, false);
  const material = { kind: "material", name: "黑铁矿石", slot: "material", count: 1 };
  applyAbyssDropPower(material, 300);
  assert.equal("power" in material, false);
});

test("单调：层数越高战力越大，且不会把低战力装备放大成 0", () => {
  let last = 0;
  for (const floor of [1, 10, 50, 100, 200, 311, 330]) {
    const item = { name: "x", power: 10 };
    applyAbyssDropPower(item, floor);
    assert.ok(item.power >= last, `F${floor} 战力 ${item.power} 不应低于前一层 ${last}`);
    last = item.power;
  }
  const tiny = { name: "y", power: 1 };
  applyAbyssDropPower(tiny, 2);
  assert.equal(tiny.power, 1);
});
