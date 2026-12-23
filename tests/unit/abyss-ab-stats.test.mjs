// 0.11.239：深层配对 A/B 工具的统计口径单测。
// 背景：0.11.238 用「6 种子均值」比出 ember 2.6 / ashen 2.1 就声称跨档倒挂，后来发现深层模拟对随机序列
// 极敏感（代码一改就换 RNG 序列），组间均值差 0.5 完全可能是噪声。配对 + 符号检验就是为此加的，
// 它的实现本身必须有测试，否则「结论工具」自己出错会把后续所有归因带偏。
import assert from "node:assert/strict";
import { test } from "node:test";

const { parseEnvSpec, signTestP, summarizePairs } = await import("../../tools/abyss-ab.mjs");

test("环境串解析：只认 K=V，忽略空串与孤立词", () => {
  assert.deepEqual(parseEnvSpec("DIFFICULTY=ember Q_POWER_SCALE=0"), {
    DIFFICULTY: "ember",
    Q_POWER_SCALE: "0"
  });
  assert.deepEqual(parseEnvSpec("  NO_REFLECT=1   junk "), { NO_REFLECT: "1" });
  assert.deepEqual(parseEnvSpec(""), {});
  assert.deepEqual(parseEnvSpec("=1 A="), {});
});

test("符号检验：全胜/全负都极显著，平局不算样本", () => {
  assert.ok(signTestP(12, 0) < 0.001, "12 胜 0 负必须显著");
  assert.equal(signTestP(0, 0), 1, "没有样本时不能声称显著");
  assert.equal(signTestP(3, 3), 1, "完全对称时 p 必须是 1");
  // 8 胜 4 负：双侧精确二项 p ≈ 0.388，不能算显著。
  assert.ok(signTestP(8, 4) > 0.05, `8/4 不该显著，实际 ${signTestP(8, 4)}`);
  // 11 胜 1 负：p ≈ 0.0064。
  assert.ok(signTestP(11, 1) < 0.05, `11/1 应当显著，实际 ${signTestP(11, 1)}`);
});

test("配对汇总：均值、标准误、胜负平", () => {
  const pairs = [
    { a: 3, b: 2 },
    { a: 2, b: 2 },
    { a: 1, b: 2 }
  ];
  const s = summarizePairs(pairs);
  assert.equal(s.n, 3);
  assert.equal(s.meanA, 2);
  assert.equal(s.meanB, 2);
  assert.ok(Math.abs(s.diff) < 1e-9, "差值为 0");
  assert.equal(s.wins, 1);
  assert.equal(s.losses, 1);
  assert.equal(s.ties, 1);
  assert.equal(s.p, 1, "一胜一负 → p=1");
});

test("配对能抵掉「同一条随机序列」的整体漂移（这是它比组间均值可靠的原因）", () => {
  // 每个种子都差 0.4，但绝对水平随种子在 2.0–4.0 之间乱跳：组间均值差仍是 0.4，配对差也是 0.4，
  // 关键差别是配对后「符号」全一致，符号检验才敢下结论。
  const pairs = [3.4, 2.7, 3.9, 2.4, 4.0, 2.9, 3.6, 2.5].map((a) => ({ a, b: a - 0.4 }));
  const s = summarizePairs(pairs);
  assert.equal(s.wins, 8, "8 个种子全部 A 更差");
  assert.equal(s.losses, 0);
  assert.ok(Math.abs(s.diff - 0.4) < 1e-9);
  assert.ok(s.p < 0.01, `8:0 必须显著，实际 ${s.p}`);
});
