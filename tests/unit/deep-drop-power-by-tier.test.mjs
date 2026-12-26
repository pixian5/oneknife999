// 0.11.350：深层「高难档更肥」的成对数值（掉落战力↑ + 怪物攻击↑）。
// 背景：0.11.347 只把金币按档放大（1/1.15/1.4），装备战力三档完全相同——
// 深层 F20 就顶橙，品质提档在深层等于没有，于是高难档「多挨打、不多变强」。
// 但单加战力会把灰烬直接打软（实测 1.25 倍：战/法/道 4/6/7% → 1/3/1%），
// 所以必须与「怪物攻击按档放大」成对出现，语义才是高风险高回报。
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEEP_DROP_POWER_BY_TIER,
  DEEP_MONSTER_ATK_BY_TIER,
  deepDropPowerMult,
  deepMonsterAtkMult,
  abyssMultipliers,
  applyAbyssDropPower,
  abyssDropPowerMult
} from "../../game/src/endgame.js";

test("深层掉落战力档位：三档为 1 / 1.06 / 1.2（0.11.350 标定值）", () => {
  assert.deepEqual({ ...DEEP_DROP_POWER_BY_TIER }, { normal: 1, ember: 1.06, ashen: 1.2 });
});

test("深层怪物攻击档位：三档为 1 / 1.05 / 1.11（与战力成对，配对值不许单独改）", () => {
  // 0.11.353：烬火 1.02 → 1.05（词缀数值按层放大后供给侧变强，攻击要跟着抬）；
  // 灰烬仍 1.11——1.15 会出 F249 68% 墙、1.20 出 F249 53% 双墙（实测），这是硬上界。
  assert.deepEqual({ ...DEEP_MONSTER_ATK_BY_TIER }, { normal: 1, ember: 1.05, ashen: 1.11 });
});

test("查表：常规档恒 1，未知档位回退 1（老存档 / 缺字段不能让数值飞掉）", () => {
  assert.equal(deepDropPowerMult("normal"), 1);
  assert.equal(deepDropPowerMult(undefined), 1);
  assert.equal(deepDropPowerMult("nightmare"), 1);
  assert.equal(deepMonsterAtkMult("normal"), 1);
  assert.equal(deepMonsterAtkMult(null), 1);
});

test("applyAbyssDropPower：第三参缺省时与 0.11.349 之前逐字一致（主线与旧调用点不变）", () => {
  const item = { power: 100 };
  applyAbyssDropPower(item, 330);
  assert.equal(item.power, Math.round(100 * abyssDropPowerMult(330)));
});

test("applyAbyssDropPower：传档位时在层数倍率上再乘档位倍率（灰烬比烬火更肥）", () => {
  const base = Math.round(100 * abyssDropPowerMult(240));
  const ember = { power: 100 };
  const ashen = { power: 100 };
  applyAbyssDropPower(ember, 240, "ember");
  applyAbyssDropPower(ashen, 240, "ashen");
  assert.equal(ember.power, Math.round(base * 1.06));
  assert.equal(ashen.power, Math.round(base * 1.2));
  assert.ok(ashen.power > ember.power, "灰烬深层掉落必须比烬火更肥");
});

test("applyAbyssDropPower：没有 power 的掉落原样返回（药水/金币/材料不造空壳字段）", () => {
  const potion = { kind: "health_potion" };
  applyAbyssDropPower(potion, 330, "ashen");
  assert.equal(potion.power, undefined);
});

test("abyssMultipliers：第二参缺省时攻击倍率不变，传档位时灰烬 > 烬火 > 常规", () => {
  const plain = abyssMultipliers(330);
  const normal = abyssMultipliers(330, "normal");
  const ember = abyssMultipliers(330, "ember");
  const ashen = abyssMultipliers(330, "ashen");
  assert.equal(normal.attack, plain.attack, "常规档必须与不带档位完全一致");
  assert.ok(ember.attack > normal.attack, "烬火深层怪必须更痛");
  assert.ok(ashen.attack > ember.attack, "灰烬深层怪必须比烬火更痛");
  // 生命与经验不吃档位（0.11.223：深层不再叠档位生命，会直接不可玩）
  assert.equal(ashen.hp, plain.hp);
  assert.equal(ashen.exp, plain.exp);
});
