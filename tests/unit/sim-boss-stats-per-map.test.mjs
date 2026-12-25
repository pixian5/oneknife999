// 0.11.226 模拟器首领统计 per-map 契约：0.11.225 之前 `bossDamageDealt` / `bossHitsDealt` / `byKind`
// 从不清零，而 `player` 对象在 `runClass` 里百图复用 → `abyss-play-sim --detail` 的「Boss 伤」是全百图累计，
// 分母却是单层首领秒数，直接让 0.11.223 / 0.11.224 两轮 DPS 结论全部作废。
// 这里锁四件事：① 四个累计量必须在 `simulateMap` 内按图清零；② 首领普攻必须单独记「出手次数」；
// ③ detail 必须把出手次数透出给工具；④ 单层结束时要有运行时自检，超量直接抛错而不是静默产出脏数据。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const tool = readFileSync(new URL("../../tools/abyss-play-sim.mjs", import.meta.url), "utf8");

test("首领统计四项在 simulateMap 内按图清零，与 elapsed 同级重置", () => {
  // 顺序无关，但四个都必须出现在「每图重置段」里：紧跟 elapsed 重置之后的一段。
  assert.match(sim, /player\.elapsed = 0;/, "每图重置段必须仍然存在");
  for (const field of ["bossDamageDealt", "bossHitsDealt", "bossAttacks"]) {
    assert.match(sim, new RegExp(`player\\.${field} = 0;`), `${field} 必须在 simulateMap 每图重置段清零，否则又是全百图累计`);
  }
  assert.match(sim, /player\.byKind = \{\};/, "byKind 是每图按出手类型的分布，同样必须清零");
});

test("清零点必须落在 simulateMap 内、且只有一处（防止再被复制到别处或只改一半）", () => {
  const resetBlock = sim.match(/player\.bossDamageDealt = 0;/g) || [];
  assert.equal(resetBlock.length, 1, "清零语句应恰好一处，出现多处说明有人复制了重置段");
  // 清零点必须早于首领循环（否则首领已经打完才清零）。
  const resetAt = sim.indexOf("player.bossDamageDealt = 0;");
  const bossLoopAt = sim.indexOf("while (boss.alive && elapsed < MAX_TIME)");
  assert.ok(resetAt > 0 && bossLoopAt > resetAt, "清零必须发生在首领循环之前");
});

test("首领普攻出手次数单独计数：只在 boss 循环的普攻分支自增", () => {
  const bumps = sim.match(/player\.bossAttacks = \(player\.bossAttacks \|\| 0\) \+ 1;/g) || [];
  assert.equal(bumps.length, 1, "bossAttacks 只应该在首领循环的普攻分支自增一次");
  // 自增点必须紧贴 attackTimer 置 cooldown 的那一行（说明它记的是「真的出手」而不是伤害事件）。
  // 0.11.228：普攻冷却现在还会乘深层祝福的 cooldownMult，这里只要求「紧接着重置冷却」，
  // 不再锁定 `hero.cooldown;` 的精确写法（否则一接祝福就误报）。
  assert.match(sim, /player\.bossAttacks = \(player\.bossAttacks \|\| 0\) \+ 1;\s*\n\s*player\.attackTimer = hero\.cooldown[^\n]*;/);
});

test("detail 透出 bossAttacks，工具输出把「击（伤害事件）」与「手（出手）」分开显示", () => {
  assert.match(sim, /bossAttacks: player\.bossAttacks \|\| 0,/);
  assert.match(tool, /bossAttacks: Math\.round\(detail\.bossAttacks \?\? 0\)/);
  assert.match(tool, /bossAttacks: Math\.round\(avg\(samples\.map\(\(item\) => item\.bossAttacks\)\)\)/);
  // 0.11.334：列名改为无歧义的「打首领」，且加了 padStart 对齐
  assert.match(
    tool,
    /打首领\$\{String\(row\.bossDealt\)\.padStart\(\d+\)\}\(\$\{String\(row\.bossDealtHits\)\.padStart\(\d+\)\}击\/\$\{String\(row\.bossAttacks\)\.padStart\(\d+\)\}手\)/
  );
});

test("单层结束时有运行时自检：首领实伤超过本层血量 3 倍就抛错，不静默产出脏数据", () => {
  assert.match(
    sim,
    /if \(player\.bossDamageDealt > boss\.maxHp \* 3\) \{\s*\n\s*throw new Error\(/,
    "缺少 per-map 自检（0.11.225 的跨图累计 bug 就是靠这个才能第一时间暴露）"
  );
});

test("0.11.334：`Boss伤` 列名废止（它一直是「玩家打首领」，被误读成「首领打我」）", () => {
  assert.ok(!/Boss伤\$\{row/.test(tool), "工具输出不应再用歧义列名 Boss伤");
  assert.match(tool, /打首领/);
});

test("0.11.334：药/层取逐层差值，不吃跨层累计的 potionUsed", () => {
  assert.match(tool, /potionBase/, "缺少 potionBase 快照");
  assert.match(tool, /potionThisFloor = Math\.max\(0, potionNow - potionBase\)/);
  assert.match(tool, /bucketBase/, "承伤账本也要按层求差");
});

test("0.11.335：喝药与死亡按「清层段 / 首领战段」分桶，开关点在阶段二入口", () => {
  // 开关必须落在「阶段二：Boss 战」的 bossStart 之后，否则清层段的喝药会被误记成首领战段。
  assert.match(sim, /const bossStart = elapsed;\s*\n[^\n]*\n\s*player\.inBossPhase = true;/);
  // 喝药按开关分桶
  assert.match(sim, /if \(player\.inBossPhase\) player\.potionUsedBoss \+= 1;\s*\n\s*else player\.potionUsedClear \+= 1;/);
  // 死亡按开关分桶（stats 是逐图对象，天然就是本层口径）
  assert.match(
    sim,
    /if \(player\.inBossPhase\) stats\.deathsBoss = \(stats\.deathsBoss \|\| 0\) \+ 1;\s*\n\s*else stats\.deathsClear = \(stats\.deathsClear \|\| 0\) \+ 1;/
  );
  // detail 透出四个分段字段
  assert.match(sim, /deathsClear: stats0\.deathsClear \|\| 0,/);
  assert.match(sim, /deathsBoss: stats0\.deathsBoss \|\| 0,/);
  assert.match(sim, /potionUsedClear: player\.potionUsedClear \|\| 0,/);
  assert.match(sim, /potionUsedBoss: player\.potionUsedBoss \|\| 0,/);
});

test("0.11.335：工具输出把分段账本上表（药清/药首、死清/死首），且药水求差值", () => {
  assert.match(tool, /药清\/药首/);
  assert.match(tool, /死清\/死首/);
  assert.match(tool, /potionClearBase/);
  assert.match(tool, /potionBossBase/);
  assert.match(tool, /potionClearThis = Math\.max\(0, potionClearNow - potionClearBase\)/);
});

test("0.11.338：承伤 byName 账本存在且逐关求差、工具输出 top5 来源怪", () => {
  // 背景：hitBuckets 只有分类，回答不了「F305 那 3,610 普伤是哪只怪打的」。
  // 这条契约守三件事：账本挂在 player 上、detail 透出 topHitters、工具打印 top5。
  // balance-sim 是脚本（顶层执行，import 会真跑一遍模拟），所以这里只读源码断言结构。
  assert.ok(/hitBucketsByName:\s*\{\}/.test(sim), "player 上应有 hitBucketsByName 账本");
  assert.ok(/player\.hitBucketsByName\[who\]/.test(sim), "resolveMonsterStrike 里应按怪名累加");
  assert.ok(/const hitByNameStart = \{ \.\.\.player\.hitBucketsByName \}/.test(sim), "byName 必须按关快照求差");
  assert.ok(/topHitters:/.test(sim), "detail 必须透出 topHitters");
  assert.ok(/承伤 top5 来源怪/.test(tool), "工具应打印承伤 top5 来源怪");
});

// 0.11.339：「承伤/池」与「反伤占比」两列。
// 由来：0.11.338 的结论「F305 承伤 ≈3.8 个生命池」是人工拿总数除生命得出的，
// 下一层要判断「还有哪些层靠药水吊命」，必须让工具直接算，否则每轮都要重复人肉换算。
test("模拟器工具：承伤池与反伤占比是列不是人工换算", () => {
  assert.ok(/maxHp: Math\.round\(detail\.maxHp/.test(tool), "sample 必须带本层最大生命");
  assert.ok(/reflect: Math\.round\(detail\.reflect/.test(tool), "sample 必须带本层反伤承伤");
  assert.ok(/dmgTotal:/.test(tool), "sample 必须带本层总承伤");
  assert.ok(/pool: avg\(/.test(tool), "行汇总必须算 pool（承伤÷最大生命）");
  assert.ok(/reflectPct: Math\.round\(/.test(tool), "行汇总必须算 reflectPct（反伤占比）");
  assert.ok(/\s池\s+首池\s+反%/.test(tool), "表头必须有「池」「首池」「反%」三列（0.11.340 加首池）");
});
