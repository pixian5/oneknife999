// 0.11.460：夜间档聚合的判据与编排契约。
// 判据只看退出码（数字由各工具自己判），所以这里重点是「0/2/其它」三种语义不能混。
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { judgeNight, pickSummary } from "../../tools/deep-night.mjs";

const item = (code, seconds = 10) => ({ name: `x${code}`, label: `用例 ${code}`, code, seconds });

test("全 0 → PASS，且无 warning", () => {
  const out = judgeNight([item(0), item(0)]);
  assert.equal(out.ok, true);
  assert.deepEqual(out.problems, []);
  assert.deepEqual(out.warnings, []);
});

test("退出码 1 → FAIL", () => {
  const out = judgeNight([item(0), item(1)]);
  assert.equal(out.ok, false);
  assert.match(out.problems[0], /用例 1/);
});

test("退出码 2 → 只记 WARN，不判失败（deep:band 无信号档）", () => {
  const out = judgeNight([item(0), item(2)]);
  assert.equal(out.ok, true, "2 是不可判定，不是失败");
  assert.equal(out.warnings.length, 1);
});

test("空编排 / 缺退出码 都要红", () => {
  assert.equal(judgeNight([]).ok, false);
  const out = judgeNight([{ name: "y", label: "被中断", code: undefined, seconds: 1 }]);
  assert.equal(out.ok, false);
  assert.match(out.problems[0], /没有退出码/);
});

test("单条超时只警告，不判失败", () => {
  const out = judgeNight([item(0, 999)], { maxTotalSeconds: 600 });
  assert.equal(out.ok, true);
  assert.match(out.warnings[0], /抢 CPU/);
});

test("summary 能从 BOSS-RUN / MATRIX 行里抽成一句话", () => {
  const boss = pickSummary('noise\nBOSS-RUN {"floor":100,"killed":true,"killSeconds":80.9,"deaths":2,"incomingPerSecond":90}', 0);
  assert.match(boss, /F100 80\.9s · 死 2 · 承伤 90/);
  const matrix = pickSummary('noise\nMATRIX {"rows":[{"floor":60,"killSeconds":58.5,"deaths":2}],"problems":[]}', 0);
  assert.match(matrix, /F60 58\.5s\/2死/);
  const anchor = pickSummary(
    'noise\nANCHOR {"floor":40,"dealtPerSecond":1470,"incomingPerSecond":161,"swingsPerSecond":1.13,"endDist":50,"setup":{"startDist":50}}',
    0
  );
  assert.match(anchor, /F40 输出 1470\/s · 承伤 161\/s · 1\.13 手\/秒 · 距 50→50/);
  // 0.11.462：锚点升级成双距离对照，汇总列要能把「保留几分之几」直接说出来。
  const pair = pickSummary(
    'noise\nPAIR {"near":50,"far":220,"inNear":160,"inFar":96,"outNear":1928,"outFar":1810,"keep":0.6,"dpsKeep":0.94}',
    0
  );
  assert.match(pair, /50px 承伤 160\/s → 220px 96\/s（保留 0\.6）· 输出 1928→1810\/s/);
  // 0.11.463：三行矩阵要能在同一句里说出「走位那一档」的承伤保留与输出代价。
  const trio = pickSummary(
    'noise\nPAIR {"near":50,"far":220,"inNear":160,"inFar":161,"outNear":1862,"outFar":2003,"keep":1.01,"kite":{"inKite":57,"keep":0.35,"dpsKeep":0.85}}',
    0
  );
  assert.match(trio, /同距走位 承伤 57\/s（保留 0\.35）\/ 输出保留 0\.85/);
});

test("编排表：精简 5 条、全量再加 3 条，且都用 npm 脚本（不复刻测量逻辑）", () => {
  const src = readFileSync(new URL("../../tools/deep-night.mjs", import.meta.url), "utf8");
  const plan = [...src.matchAll(/npm: "([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(plan.slice(0, 4), ["deep:boss:stall", "deep:boss", "deep:boss:matrix:dodge", "deep:band:fast"]);
  // 0.11.461/462：第 5 条是口径对照（真机锚点，0.11.462 起双距离），它在 lite 里，full 的三条排在它后面。
  assert.equal(plan[4], "deep:anchor:matrix:json", "lite 要带真机锚点三行矩阵（贴脸/拉距/走位）做口径对照");
  assert.deepEqual(plan.slice(5), ["deep:boss:matrix", "deep:boss:matrix:full:dodge", "deep:band:night"]);
  assert.doesNotMatch(src, /playwright|deep-boss-run\.cjs/, "聚合脚本不得自己起浏览器（口径只能有一份）");
});

test("npm 脚本接线", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  assert.ok(pkg.scripts["deep:night"], "要有 deep:night");
  assert.match(pkg.scripts["deep:night:full"], /--full/);
  assert.match(pkg.scripts["deep:boss:matrix:full:dodge"], /DODGE=1/, "六层风筝矩阵要透传 DODGE");
});

test("0.11.464：quick 档只留「能判红绿的最小集」，不重复 lite/full 的对照项", () => {
  const src = readFileSync(new URL("../../tools/deep-night.mjs", import.meta.url), "utf8");
  const plan = [...src.matchAll(/npm: "([^"]+)"/g)].map((match) => match[1]);
  // QUICK_PLAN 由 PLAN 的下标组合而成：站桩回归 + 风筝主闸门 + 梯度带。
  assert.match(src, /const QUICK_PLAN = \[PLAN\[0\], PLAN\[1\], PLAN\[3\]\]/);
  assert.deepEqual([plan[0], plan[1], plan[3]], ["deep:boss:stall", "deep:boss", "deep:band:fast"], "quick 三件套必须是这三条");
  assert.ok(!/QUICK_PLAN[\s\S]{0,80}anchor/.test(src), "quick 不跑锚点（那是解释用的，不是判红绿用的）");
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.scripts["deep:night:quick"], "node tools/deep-night.mjs --quick");
});

test("0.11.464：三档互斥且 mode 如实上报", () => {
  const src = readFileSync(new URL("../../tools/deep-night.mjs", import.meta.url), "utf8");
  assert.match(src, /const QUICK = process\.argv\.includes\("--quick"\) \|\| process\.env\.NIGHT_TIER === "quick"/);
  assert.match(src, /const plan = QUICK \? QUICK_PLAN : FULL \? \[\.\.\.PLAN, \.\.\.FULL_EXTRA\] : PLAN/);
  assert.match(src, /const mode = QUICK \? "quick" : FULL \? "full" : "lite"/);
  assert.match(src, /mode,/);
});
