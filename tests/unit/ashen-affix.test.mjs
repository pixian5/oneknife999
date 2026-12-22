// 0.11.194 灰烬专属词缀：池子本身、抽取注入、击杀效果聚合。
// 这三块是「灰烬档和普通档到底差在哪」的全部可测面，任何一块漏测都会变成
// 「线上刷了一百件装备，却一件带收割」的静默失效。
import test from "node:test";
import assert from "node:assert/strict";
import { ASHEN_AFFIX_POOL, AFFIX_POOL, killHealBonus, killBurstBonus } from "../../game/src/config.js";
import { rollAffixes } from "../../game/src/drops.js";

// 确定性骰子：按给定序列循环取值，避免用 Math.random 写出会偶发红的用例。
function sequence(values) {
  let index = 0;
  return () => {
    const value = values[index % values.length];
    index += 1;
    return value;
  };
}

test("灰烬词缀池：两条专属词缀，key 与基础池不冲突", () => {
  assert.equal(ASHEN_AFFIX_POOL.length, 2);
  const keys = ASHEN_AFFIX_POOL.map((affix) => affix.key);
  assert.deepEqual(keys.sort(), ["killBurst", "killHeal"]);
  const baseKeys = new Set(AFFIX_POOL.map((affix) => affix.key));
  for (const affix of ASHEN_AFFIX_POOL) {
    assert.equal(baseKeys.has(affix.key), false, `${affix.key} 不应与基础池重名`);
    assert.equal(affix.ashenOnly, true);
    assert.ok(affix.label.length > 0);
    assert.ok(affix.base > 0);
  }
});

test("rollAffixes：不传 extraPool 时永远抽不到灰烬词缀", () => {
  for (let i = 0; i < 300; i += 1) {
    const affixes = rollAffixes({ level: 20, count: 2, random: Math.random });
    const ashenKeys = new Set(ASHEN_AFFIX_POOL.map((affix) => affix.key));
    assert.equal(
      affixes.some((affix) => ashenKeys.has(affix.key)),
      false
    );
  }
});

test("rollAffixes：传入 extraPool 后能抽到灰烬词缀，且数值按关号缩放", () => {
  // count=1 只滚一次；random 序列 [0.999, 0.5]：
  //   0.999 → 落点 floor(0.999 * 6) = 5，即基础池 4 条之后追加的第一条灰烬词缀（爆裂）；
  //   0.5   → 数值倍率 0.7 + 0.5 * 0.6 = 1.0，正好等于缩放后的固定值，方便断言。
  const level = 50;
  const affixes = rollAffixes({ level, count: 1, random: sequence([0.999, 0.5]), extraPool: ASHEN_AFFIX_POOL });
  assert.equal(affixes.length, 1);
  const picked = affixes[0];
  const def = ASHEN_AFFIX_POOL[ASHEN_AFFIX_POOL.length - 1];
  assert.equal(picked.key, def.key);
  assert.equal(picked.label, def.label);
  assert.equal(picked.group, def.group);
  assert.equal(picked.value, Math.max(1, Math.round(def.base + def.perStage * (level - 1))));
  // 关号越大数值越高（灰烬档掉落都是后段关号，这条保证词缀不会停在 1 点伤害）。
  const low = rollAffixes({ level: 1, count: 1, random: sequence([0.999, 0.5]), extraPool: ASHEN_AFFIX_POOL });
  assert.ok(affixes[0].value > low[0].value);
});

test("灰烬词缀聚合：跨部位累加、只认自己的 key、空装备为 0", () => {
  const equipment = {
    weapon: {
      affixes: [
        { key: "killHeal", value: 20 },
        { key: "attack", value: 9 }
      ]
    },
    armor: {
      affixes: [
        { key: "killHeal", value: 15 },
        { key: "killBurst", value: 30 }
      ]
    },
    boots: { affixes: [{ key: "killBurst", value: 12 }] },
    ring: null
  };
  assert.equal(killHealBonus(equipment), 35);
  assert.equal(killBurstBonus(equipment), 42);
  assert.equal(killHealBonus({}), 0);
  assert.equal(killBurstBonus({}), 0);
  // 负值 / 脏数据不得变成「击杀掉血」。
  assert.equal(killHealBonus({ weapon: { affixes: [{ key: "killHeal", value: -50 }] } }), 0);
});
