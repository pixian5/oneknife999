import test from "node:test";
import assert from "node:assert/strict";
import { ensureClassConfig } from "../../game/src/config.js";
import { createState, playerDefense, playerMaxHp, setState, state } from "../../game/src/runtime.js";
import { rollDropItem } from "../../game/src/drops.js";
import { ABYSS_BLESSINGS, summarizeBlessings } from "../../game/src/abyss-blessings.js";

// 0.10.81 深层祝福数值接入：汇总上限、掉落权重、生命/防御三个接入点。
// 伤害/冷却/移速/回春/金币的运行时行为由 tests/ui-abyss-stats.cjs 在真实页面验证。

test("summarizeBlessings：10 张卡满层汇总与上限完全一致", () => {
  const cards = ABYSS_BLESSINGS.map((card) => ({ id: card.id, stacks: card.maxStacks }));
  const stats = summarizeBlessings(cards);
  assert.deepEqual(
    {
      damageMult: stats.damageMult,
      cooldownMult: stats.cooldownMult,
      skillDamageMult: stats.skillDamageMult,
      maxHpMult: stats.maxHpMult,
      defenseMult: stats.defenseMult,
      regenPctPer5s: stats.regenPctPer5s,
      goldMult: stats.goldMult,
      expMult: stats.expMult,
      moveSpeedMult: stats.moveSpeedMult,
      potionDropMult: stats.potionDropMult
    },
    {
      damageMult: 1.3,
      cooldownMult: 0.76,
      skillDamageMult: 1.24,
      maxHpMult: 1.36,
      defenseMult: 1.3,
      regenPctPer5s: 0.04,
      goldMult: 1.45,
      expMult: 1.45,
      moveSpeedMult: 1.12,
      potionDropMult: 1.2
    }
  );
  assert.equal(stats.active.length, 10);
});

test("rollDropItem：药囊只放大药水权重，不改变其他权重", () => {
  const healthPotion = {
    name: "生命药水",
    kind: "health_potion",
    slot: "consumable",
    weight: 36
  };
  const gold = { name: "金币袋", kind: "gold", slot: "currency", weight: 20 };
  const source = { name: "测试怪", boss: false, x: 0, y: 0, level: 1 };
  const roll = (potionDropMult) =>
    rollDropItem({
      source,
      mapDrops: [gold],
      commonDrops: [healthPotion, gold],
      random: () => 0.5,
      now: 1,
      roll: 0,
      potionDropMult
    });
  assert.equal(roll(1).kind, "gold");
  assert.equal(roll(2).kind, "health_potion");
});

test("rollDropItem：猎金放大地面金币袋数量", () => {
  const gold = { name: "金币袋", kind: "gold", slot: "currency", weight: 20 };
  const source = { name: "测试怪", boss: false, x: 0, y: 0, level: 1 };
  const item = rollDropItem({
    source,
    mapDrops: [gold],
    commonDrops: [gold],
    random: () => 0.5,
    now: 1,
    roll: 0,
    goldMult: 1.45
  });
  assert.equal(item.kind, "gold");
  assert.equal(item.amount, 33);
});

test("playerMaxHp / playerDefense：读取 abyssRun.stats 并在离开深层后回落", async () => {
  await ensureClassConfig("warrior");
  setState(createState("warrior"));
  const baseHp = playerMaxHp();
  const baseDefense = playerDefense();
  state.abyssRun = { seed: 1, blessings: [], stats: { maxHpMult: 1.36, defenseMult: 1.3 } };
  assert.equal(playerMaxHp(), Math.round(baseHp * 1.36));
  assert.equal(playerDefense(), Math.round(baseDefense * 1.3));
  state.abyssRun = null;
  assert.equal(playerMaxHp(), baseHp);
  assert.equal(playerDefense(), baseDefense);
});
