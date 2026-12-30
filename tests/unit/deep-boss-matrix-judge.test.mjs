// 0.11.456：深层首领可完成性矩阵闸门的判据（纯函数）。
import { judgeMatrix } from "../../tools/deep-boss-matrix.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const row = (floor, killSeconds, deaths, killed = true, pctEnd = 100) => ({ floor, killSeconds, deaths, killed, pctEnd });

test("单调健康曲线通过", () => {
  assert.deepEqual(judgeMatrix([row(60, 59.4, 3), row(100, 78.5, 4), row(200, 120.1, 7)]), []);
});

test("任何一层没击杀就报", () => {
  const problems = judgeMatrix([row(60, 59.4, 3), row(100, null, 9, false, 43)]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /F100 未击杀/);
});

test("更深的层反而更快要报（层数越深越轻松＝断崖倒挂）", () => {
  const problems = judgeMatrix([row(60, 100, 2), row(200, 40, 1)]);
  assert.ok(
    problems.some((item) => item.includes("反而越轻松")),
    `实际：${problems.join(" / ")}`
  );
});

test("死亡数倒挂要报，但 1 次容差内放过", () => {
  assert.deepEqual(judgeMatrix([row(100, 70, 4), row(200, 100, 3)]), [], "差 1 次在容差内");
  const problems = judgeMatrix([row(100, 70, 6), row(200, 100, 2)]);
  assert.ok(
    problems.some((item) => item.includes("死亡")),
    `实际：${problems.join(" / ")}`
  );
});

test("空读数直接报", () => {
  assert.deepEqual(judgeMatrix([]), ["没有可用读数"]);
});
