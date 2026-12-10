import test from "node:test";
import assert from "node:assert/strict";
import { CURRENT_SAVE_VERSION, migrateSave, sanitizeAbyssRun, serializeGame } from "../../game/src/persist.js";
import { createState, setState, state } from "../../game/src/runtime.js";

// 0.10.80 深层祝福行程存档：只测纯函数与序列化，不依赖 DOM。
// 重点覆盖：旧档兼容、seed 必填、叠层/条数封顶、重复合并、非法 id 丢弃、刷新回读。

test("sanitizeAbyssRun：无 seed / 非法 seed 返回 null", () => {
  assert.equal(sanitizeAbyssRun(null), null);
  assert.equal(sanitizeAbyssRun("edge"), null);
  assert.equal(sanitizeAbyssRun({}), null);
  assert.equal(sanitizeAbyssRun({ seed: 0 }), null);
  assert.equal(sanitizeAbyssRun({ seed: Number.NaN }), null);
});

test("sanitizeAbyssRun：合并重复、单卡最多 3 层、丢弃非法 id", () => {
  const run = sanitizeAbyssRun({
    seed: 42,
    blessings: [
      { id: "edge", stacks: 9 },
      { id: "edge", stacks: 2 },
      { id: "haste", stacks: 2 },
      "focus",
      { id: "BAD ID", stacks: 1 },
      { id: "<svg>", stacks: 1 },
      null
    ]
  });
  assert.equal(run.seed, 42);
  assert.deepEqual(run.blessings, [
    { id: "edge", stacks: 3 },
    { id: "haste", stacks: 2 },
    { id: "focus", stacks: 1 }
  ]);
});

test("sanitizeAbyssRun：最多保留 10 张卡、seed 钳制到 32 位", () => {
  const blessings = Array.from({ length: 12 }, (_, index) => ({ id: `card${index}`, stacks: 1 }));
  const run = sanitizeAbyssRun({ seed: 4294967296, blessings });
  assert.equal(run.seed, 0xffffffff);
  assert.equal(run.blessings.length, 10, "超过 10 张只保留前 10 张");
});

test("migrateSave：v4 旧档没有 abyssRun 时补 null，不破坏原有字段", () => {
  const result = migrateSave({
    saveVersion: CURRENT_SAVE_VERSION,
    classId: "warrior",
    currentMapId: "abyss-F5",
    player: { level: 40 },
    abyssBest: 5,
    abyssFloor: 5
  });
  assert.ok(result);
  assert.equal(result.saved.abyssRun, null);
  assert.equal(result.saved.abyssFloor, 5);
});

test("migrateSave：已有 abyssRun 时按存档净化规则回读", () => {
  const result = migrateSave({
    saveVersion: CURRENT_SAVE_VERSION,
    classId: "mage",
    player: { level: 20 },
    abyssRun: {
      seed: 7,
      blessings: [
        { id: "edge", stacks: 9 },
        { id: "NOPE", stacks: 1 }
      ]
    }
  });
  assert.deepEqual(result.saved.abyssRun, { seed: 7, blessings: [{ id: "edge", stacks: 3 }] });
});

test("sanitizeAbyssRun：offerFloor 只保留正整数并封顶 9999", () => {
  assert.equal(sanitizeAbyssRun({ seed: 7, offerFloor: 0 }).offerFloor, undefined);
  assert.equal(sanitizeAbyssRun({ seed: 7, offerFloor: -5 }).offerFloor, undefined);
  assert.equal(sanitizeAbyssRun({ seed: 7, offerFloor: 12.9 }).offerFloor, 12);
  assert.equal(sanitizeAbyssRun({ seed: 7, offerFloor: 99999 }).offerFloor, 9999);
  assert.equal(sanitizeAbyssRun({ seed: 7, offerFloor: "15" }).offerFloor, 15);
});

test("serializeGame：offerFloor 落盘，运行时 stats 不落盘", () => {
  setState(createState("warrior"));
  state.abyssRun = {
    seed: 12345,
    blessings: [{ id: "edge", stacks: 2 }],
    offerFloor: 5,
    stats: { damageMult: 1.2, active: [{ id: "edge", stacks: 2 }] }
  };
  const saved = JSON.parse(serializeGame());
  assert.deepEqual(saved.abyssRun, { seed: 12345, blessings: [{ id: "edge", stacks: 2 }], offerFloor: 5 });
  assert.equal("stats" in saved.abyssRun, false);
});

test("serializeGame：当前行程写入存档，空行程写 null", () => {
  setState(createState("warrior"));
  state.abyssRun = { seed: 12345, blessings: [{ id: "edge", stacks: 2 }] };
  const saved = JSON.parse(serializeGame());
  assert.deepEqual(saved.abyssRun, { seed: 12345, blessings: [{ id: "edge", stacks: 2 }] });

  state.abyssRun = null;
  const empty = JSON.parse(serializeGame());
  assert.equal(empty.abyssRun, null);
});
