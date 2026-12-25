// 0.11.331 模拟器「死亡概率」契约：深层死亡数是 0/1/2 的小整数，8 种子下「1.0 死/层」与
// 「2.0 死/层」分不清是真差距还是抽样噪声（0.11.330 已踩过）。这里锁住三件事：
//   ① wilsonInterval：P(至少死一次) 的二项区间，全 0 / 全 1 也不能给宽度 0 的假结论；
//   ② meanInterval：死亡**次数**均值的 95% 半宽，n=1 与空数组要安全；
//   ③ 工具必须真的用到它们、并把种子上限放到 30+（否则区间名存实亡）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const { wilsonInterval, meanInterval } = await import("../balance-sim.mjs");
const tool = readFileSync(new URL("../../tools/abyss-play-sim.mjs", import.meta.url), "utf8");

test("wilsonInterval：比例落在区间内，全死/全活仍有真实不确定度", () => {
  const all = wilsonInterval(32, 32);
  assert.equal(all.p, 1);
  assert.equal(all.hi, 1);
  // 32/32 全死 ≠ 100% 必死：下界必须明显低于 1（Wilson 约 0.89）。
  assert.ok(all.lo > 0.8 && all.lo < 0.95, `全死的下界应约 0.89，实际 ${all.lo}`);

  const none = wilsonInterval(0, 32);
  assert.equal(none.p, 0);
  assert.equal(none.lo, 0);
  assert.ok(none.hi > 0.05 && none.hi < 0.15, `全活的上界应约 0.11，实际 ${none.hi}`);

  // 中间值：对称、包含 p。
  const half = wilsonInterval(16, 32);
  assert.ok(Math.abs(half.p - 0.5) < 1e-9);
  assert.ok(half.lo < 0.5 && half.hi > 0.5);
  assert.ok(Math.abs(half.p - half.lo - (half.hi - half.p)) < 1e-9, "p=0.5 时两侧应等宽");

  // 退化输入不能抛错，也不能给出「0 个样本却 0% 必死」的假确定结论。
  const empty = wilsonInterval(0, 0);
  assert.deepEqual(empty, { p: 0, lo: 0, hi: 1, n: 0 });
  // 越界截断（k > n / 负数）仍然安全。
  assert.equal(wilsonInterval(9, 3).p, 1);
  assert.equal(wilsonInterval(-2, 3).p, 0);
});

test("meanInterval：均值 95% 半宽，n=1 与空数组安全", () => {
  const flat = meanInterval([1, 1, 1, 1]);
  assert.equal(flat.mean, 1);
  assert.equal(flat.hw, 0, "全相同值半宽应为 0");

  const mix = meanInterval([0, 2, 0, 2]);
  assert.equal(mix.mean, 1);
  assert.ok(mix.hw > 0 && mix.lo < 1 && mix.hi > 1);

  const one = meanInterval([2]);
  assert.deepEqual({ mean: one.mean, hw: one.hw }, { mean: 2, hw: 0 });

  const empty = meanInterval([]);
  assert.equal(empty.n, 0);
  assert.equal(empty.mean, 0);
});

test("工具必须用区间量、并放开种子上限（30+ 才谈置信区间）", () => {
  assert.match(tool, /wilsonInterval,\s*\n?\s*meanInterval|wilsonInterval/, "工具要 import wilsonInterval");
  assert.match(
    tool,
    /const SEEDS = Math\.max\(1, Math\.min\((4[0-9]|[3-9][0-9]), /,
    "种子上限必须 ≥30（0.11.330 前是 20，20 种子给出的区间太宽，等于没测）"
  );
  assert.doesNotMatch(tool, /Math\.min\(20, /, "不允许退回 20 上限");
  // 每层的死亡概率与均值区间都要落到 row 上，且「墙」的判据只看**下界**。
  assert.match(tool, /const deathProb = wilsonInterval\(deaths\.filter\(\(n\) => n > 0\)\.length, deaths\.length\)/);
  assert.match(tool, /const deathMean = meanInterval\(deaths\)/);
  assert.match(tool, /const walls = rows\.filter\(\(row\) => row\.probLo >= 0\.5\)/, "判墙必须用概率下界，不能用均值");
  assert.match(tool, /疑墙（至少死一次的下界 ≥50%）/, "输出必须显式给出疑墙结论");
});
