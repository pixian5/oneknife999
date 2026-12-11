import test from "node:test";
import assert from "node:assert/strict";
import {
  ABYSS_BLESSINGS,
  ABYSS_BLESSING_CAPS,
  BASE_BLESSING_STATS,
  addBlessing,
  drawBlessingChoices,
  getBlessing,
  hashBlessingSeed,
  listBlessings,
  sanitizeBlessings,
  summarizeBlessings
} from "../../game/src/abyss-blessings.js";

// 0.10.79 深层祝福卡池：只测纯函数，不依赖 DOM 与游戏全局状态。
// 覆盖卡池完整性、叠层上限、确定性抽卡、存档净化与汇总截断。

test("卡池：10 张、id 唯一、三类都有、上限与 caps 对齐", () => {
  assert.equal(ABYSS_BLESSINGS.length, 10);
  assert.equal(new Set(ABYSS_BLESSINGS.map((card) => card.id)).size, 10);
  assert.deepEqual(new Set(ABYSS_BLESSINGS.map((card) => card.category)), new Set(["offense", "defense", "utility"]));
  for (const card of ABYSS_BLESSINGS) {
    const cap = ABYSS_BLESSING_CAPS[card.effect.stat];
    assert.ok(cap, `${card.id} 的效果 ${card.effect.stat} 必须有 caps`);
    const maxValue = BASE_BLESSING_STATS[card.effect.stat] + card.effect.perStack * card.maxStacks;
    assert.ok(maxValue >= cap.min - 1e-9, `${card.id} 最大叠层不能低于 cap.min`);
    assert.ok(maxValue <= cap.max + 1e-9, `${card.id} 最大叠层不能超过 cap.max`);
  }
});

test("getBlessing / listBlessings：未知 id 返回 null，列表是副本", () => {
  assert.equal(getBlessing("edge")?.name, "锋锐");
  assert.equal(getBlessing("nope"), null);
  const copy = listBlessings();
  copy.pop();
  assert.equal(ABYSS_BLESSINGS.length, 10);
});

test("sanitizeBlessings：合并重复、截断上限、丢弃未知与 0 层", () => {
  const clean = sanitizeBlessings([
    { id: "edge", stacks: 2 },
    { id: "edge", stacks: 9 },
    { id: "nope", stacks: 3 },
    { id: "haste", stacks: 0 },
    { id: "focus", stacks: 1.9 },
    "greed"
  ]);
  assert.deepEqual(clean, [
    { id: "edge", stacks: 3 },
    { id: "focus", stacks: 1 },
    { id: "greed", stacks: 1 }
  ]);
});

test("sanitizeBlessings：兼容对象形态 { id: stacks }", () => {
  assert.deepEqual(sanitizeBlessings({ edge: 2, haste: 1, nope: 4 }), [
    { id: "edge", stacks: 2 },
    { id: "haste", stacks: 1 }
  ]);
});

test("addBlessing：不修改入参、叠层封顶、未知卡与 0 层不改", () => {
  const original = [{ id: "edge", stacks: 2 }];
  const next = addBlessing(original, "edge", 5);
  assert.deepEqual(original, [{ id: "edge", stacks: 2 }]);
  assert.deepEqual(next, [{ id: "edge", stacks: 3 }]);
  assert.deepEqual(addBlessing(next, "nope", 1), next);
  assert.deepEqual(addBlessing(next, "haste", 0), next);
  assert.deepEqual(addBlessing([], "haste", 1), [{ id: "haste", stacks: 1 }]);
});

test("hashBlessingSeed：同输入同输出，不同层不同种子", () => {
  assert.equal(hashBlessingSeed(42, 5), hashBlessingSeed(42, 5));
  assert.notEqual(hashBlessingSeed(42, 5), hashBlessingSeed(42, 6));
  assert.notEqual(hashBlessingSeed(42, 5), hashBlessingSeed(43, 5));
});

test("drawBlessingChoices：同种子同层确定性、3 张不重复", () => {
  const first = drawBlessingChoices({ runSeed: 42, floor: 5 });
  const second = drawBlessingChoices({ runSeed: 42, floor: 5 });
  assert.deepEqual(first, second);
  assert.equal(first.length, 3);
  assert.equal(new Set(first).size, 3);
  for (const id of first) assert.ok(getBlessing(id));
});

test("drawBlessingChoices：满层卡不再进候选，全部满层返回空", () => {
  const maxed = ABYSS_BLESSINGS.map((card) => ({ id: card.id, stacks: card.maxStacks }));
  assert.deepEqual(drawBlessingChoices({ runSeed: 7, floor: 5, blessings: maxed }), []);
  const onlyPouch = maxed.filter((entry) => entry.id !== "pouch");
  assert.deepEqual(drawBlessingChoices({ runSeed: 7, floor: 5, blessings: onlyPouch }), ["pouch"]);
});

test("summarizeBlessings：空卡池是基准值，明细为空", () => {
  const summary = summarizeBlessings([]);
  for (const [stat, value] of Object.entries(BASE_BLESSING_STATS)) assert.equal(summary[stat], value);
  assert.deepEqual(summary.active, []);
});

test("summarizeBlessings：乘法/加法正确，最大叠层被 caps 截断", () => {
  const maxed = [
    { id: "edge", stacks: 3 },
    { id: "haste", stacks: 3 },
    { id: "focus", stacks: 2 },
    { id: "tough", stacks: 3 },
    { id: "iron", stacks: 3 },
    { id: "regen", stacks: 2 },
    { id: "greed", stacks: 3 },
    { id: "insight", stacks: 3 },
    { id: "swift", stacks: 2 },
    { id: "pouch", stacks: 2 }
  ];
  const summary = summarizeBlessings(maxed);
  assert.equal(summary.damageMult, 1.3);
  assert.equal(summary.cooldownMult, 0.76);
  assert.equal(summary.skillDamageMult, 1.24);
  assert.equal(summary.maxHpMult, 1.36);
  assert.equal(summary.defenseMult, 1.3);
  assert.equal(summary.regenPctPer5s, 0.04);
  assert.equal(summary.goldMult, 1.45);
  assert.equal(summary.expMult, 1.45);
  assert.equal(summary.moveSpeedMult, 1.12);
  assert.equal(summary.potionDropMult, 1.2);
  assert.equal(summary.active.length, 10);
});

test("summarizeBlessings：未知 id 被忽略，active 只保留有效卡", () => {
  const summary = summarizeBlessings([
    { id: "edge", stacks: 1 },
    { id: "nope", stacks: 99 }
  ]);
  assert.equal(summary.damageMult, 1.1);
  assert.equal(summary.active.length, 1);
  assert.equal(summary.active[0].name, "锋锐");
});
