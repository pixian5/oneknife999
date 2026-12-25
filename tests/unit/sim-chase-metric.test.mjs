// 0.11.330 模拟器「被追占比」契约：深层死亡数是 0/1 二值（首领普攻命中与否决定生死），
// ±0.3 死/层的差异无法据此调参。这里锁住两个**连续量**的存在与口径：
//   追% = 首领在移动追人的秒数 / 首领阶段秒数；
//   贴% = 玩家处在首领普攻可及距离内的秒数 / 首领阶段秒数。
// 四件事：① 两个累加量只在追击分支里记；② detail 必须透出（否则工具算不了占比）；
// ③ 工具输出必须带追%/贴% 两列；④ 「贴」的判据必须由 stopAt（= reach × 0.92）反推，不能另写一个 reach。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const tool = readFileSync(new URL("../../tools/abyss-play-sim.mjs", import.meta.url), "utf8");

test("两个累加量只在首领追击分支里按 DT 累加", () => {
  assert.match(sim, /if \(gap > stopAt\) stats\.chaseSec = \(stats\.chaseSec \|\| 0\) \+ DT;/, "chaseSec 必须按 DT 累加");
  assert.match(
    sim,
    /if \(gap <= stopAt \/ 0\.92\) stats\.inReachSec = \(stats\.inReachSec \|\| 0\) \+ DT;/,
    "inReachSec 必须由 stopAt（= reach × 0.92）反推，另写 reach 会与停步口径漂移"
  );
  // 累加点必须在 chaseMult 分支之后（没有追击的档位不该产出这两个量）。
  const chaseBranchAt = sim.indexOf("if (chaseMult > 0 && chaseStageNo >= chaseFrom) {");
  const metricAt = sim.indexOf("stats.chaseSec");
  assert.ok(chaseBranchAt > 0 && metricAt > chaseBranchAt, "累加必须落在「有追击」的分支内");
});

test("detail 透出两个秒数，且每图重置（stats 是每图 freshStats 生成的）", () => {
  assert.match(sim, /chaseSec: Math\.round\(\(stats\.chaseSec \|\| 0\) \* 10\) \/ 10,/);
  assert.match(sim, /inReachSec: Math\.round\(\(stats\.inReachSec \|\| 0\) \* 10\) \/ 10,/);
  // freshStats 在工具里（每次模拟一层新建一个 stats），跨层累计会把占比摊平。
  assert.match(tool, /const freshStats = \(\) => \(\{/, "必须仍由 freshStats 造每图 stats，避免跨层累计");
  assert.match(tool, /const stats = freshStats\(\);/, "每层必须新建 stats");
});

test("工具输出两列占比，并且分母是首领阶段秒数", () => {
  assert.match(
    tool,
    /chasePct: Math\.round\(\(avg\(samples\.map\(\(item\) => \(item\.bossSec > 0 \? item\.chase \/ item\.bossSec : 0\)\)\) \|\| 0\) \* 100\)/
  );
  assert.match(
    tool,
    /reachPct: Math\.round\(\(avg\(samples\.map\(\(item\) => \(item\.bossSec > 0 \? item\.inReach \/ item\.bossSec : 0\)\)\) \|\| 0\) \* 100\)/
  );
  assert.match(tool, /追%\/贴%/, "表头必须写明两列含义");
});
