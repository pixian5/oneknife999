// 0.11.256：按段死因统计的边界自检。
// 存在的理由：0.11.255 发现「战士 48% 死亡在前 10 关、道士反而在 61–100 关」，
// 但全局死因汇总不出段，无法定旋钮。这里把段边界钉死，避免以后改关数时静默错位。
import test from "node:test";
import assert from "node:assert/strict";
import { stageSegment, STAGE_SEGMENTS } from "../balance-sim.mjs";

test("段边界：A 1–10 / B 11–30 / C 31–60 / D 61–100", () => {
  assert.deepEqual(
    STAGE_SEGMENTS.map((seg) => [seg.key, seg.from, seg.to]),
    [
      ["A", 1, 10],
      ["B", 11, 30],
      ["C", 31, 60],
      ["D", 61, 100]
    ]
  );
  const cases = [
    [1, "A"],
    [10, "A"],
    [11, "B"],
    [30, "B"],
    [31, "C"],
    [60, "C"],
    [61, "D"],
    [100, "D"]
  ];
  for (const [stageNo, key] of cases) {
    assert.equal(stageSegment(stageNo)?.key, key, `第 ${stageNo} 关应落在 ${key} 段`);
  }
});

test("段外：深层与越界关号不归任何段（不能污染 A–D 的死因）", () => {
  assert.equal(stageSegment(0), null, "0 关（未进图）不归段");
  assert.equal(stageSegment(101), null, "101 关超出百图");
  assert.equal(stageSegment(311), null, "深层 F311 不属于主线任何段");
  assert.equal(stageSegment(undefined), null, "undefined 不抛错");
});
