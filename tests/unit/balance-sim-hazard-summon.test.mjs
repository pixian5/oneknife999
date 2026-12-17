// 0.11.26 源码契约：首领红圈单列 + 阶段 1 召唤建模。
// 这两处都是「模拟器漏算/混算线上路径」的修补，必须钉住关键事实，防止后续重构悄悄回退。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const sweep = readFileSync(new URL("../../tools/seed-sweep.mjs", import.meta.url), "utf8");

test("承伤桶同时有 summon 与 hazard 两列", () => {
  assert.match(sim, /damageBuckets: \{ normal: 0, elite: 0, boss: 0, summon: 0, hazard: 0, threat: 0 \}/);
  assert.match(sim, /hitBuckets: \{ normal: 0, elite: 0, boss: 0, summon: 0, hazard: 0, threat: 0 \}/);
});

test("首领红圈记 hazard，不再记 boss", () => {
  assert.match(sim, /player\.damageBuckets\.hazard \+= actual;/);
  assert.match(sim, /player\.hitBuckets\.hazard \+= 1;/);
});

test("召唤物走 summon 桶，优于 boss/elite 判定", () => {
  assert.match(sim, /if \(attacker\.summoned\) return "summon";/);
});

test("召唤只在阶段 1 触发，且计时初值等于 summonInterval", () => {
  assert.match(sim, /bossBase\.summonMob !== undefined && boss\.phase === 1/);
  assert.match(sim, /let summonTimer = bossBase\.summonInterval \|\| 0;/);
  // 存活上限与线上一致：summonMax + 8
  assert.match(sim, /aliveMobs < \(bossBase\.summonMax \|\| 0\) \+ 8/);
});

test("NO_SUMMON=1 是回归开关，且召唤块整段受它保护", () => {
  assert.match(sim, /const NO_SUMMON = process\.env\.NO_SUMMON === "1";/);
  assert.match(sim, /if \(!NO_SUMMON && bossBase\.summonMob !== undefined/);
});

test("范围技能只顺手清召唤物，不碰同场残活普通怪（否则对照组随机链被改写）", () => {
  assert.match(sim, /mobsNear\.filter\(\(entity\) => entity\.summoned\)\.slice\(0, 4\)/);
});

test("CSV 新列齐全，且承伤口径自检把召唤与红圈算进总和", () => {
  for (const col of ["bossDamage", "summonDamage", "hazardDamage", "bossHits", "summonHits", "hazardHits", "bossPhase1", "summonCount"]) {
    assert.ok(sim.includes(col), `CSV 缺列 ${col}`);
  }
  assert.match(sim, /damage\.normal \+ damage\.elite \+ damage\.boss \+ damage\.summon \+ damage\.hazard \+ damage\.threat/);
});

test("巡检工具的峰值承伤必须把 summon/hazard/threat 都加上", () => {
  assert.match(sweep, /idx\.summonDamage === undefined \? 0 : Number\(cells\[idx\.summonDamage\]\)/);
  assert.match(sweep, /idx\.hazardDamage === undefined \? 0 : Number\(cells\[idx\.hazardDamage\]\)/);
  assert.match(sweep, /idx\.threatDamage === undefined \? 0 : Number\(cells\[idx\.threatDamage\]\)/);
});
