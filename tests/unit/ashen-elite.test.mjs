// 0.11.196 灰烬档第二层差异：精英更密（精英率 0.12→0.30、每图上限 3→4，百图平均 1.61→3.27 只/图）。
// 本契约锁四件事：
//   1. 难度档带 eliteChance / eliteCap 字段，且常规/烬火档不带（否则默认值会被无声改掉）；
//   2. createEntities 取「深层裂隙层 0.3 与难度值里更高的那个」，且 eliteCap 至少是 ELITE_TUNING.maxPerMap；
//   3. 专属精英仍占名额（灰烬档 4 → 专属在场时普通精英最多 3）；
//   4. 模拟器只跑常规百图，不得出现难度精英字段（否则「模拟器口径＝线上常规口径」不再成立）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const endgame = readFileSync(new URL("../../game/src/endgame.js", import.meta.url), "utf8");
const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const { DIFFICULTY_TIERS } = await import("../../game/src/endgame.js");
const { ELITE_TUNING } = await import("../../game/src/elite.js");

const tier = (id) => DIFFICULTY_TIERS.find((row) => row.id === id);

test("灰烬档带精英密度字段，常规/烬火档不带", () => {
  const ashen = tier("ashen");
  assert.equal(ashen.eliteChance, 0.3);
  assert.equal(ashen.eliteCap, 4);
  assert.ok(ashen.eliteCap > ELITE_TUNING.maxPerMap, "灰烬上限必须高于常规每图上限，否则等于没改");
  assert.ok(ashen.eliteChance > ELITE_TUNING.chance, "灰烬精英率必须高于常规 0.12");
  for (const id of ["normal", "ember"]) {
    assert.equal(tier(id).eliteChance, undefined, `${id} 不应带 eliteChance`);
    assert.equal(tier(id).eliteCap, undefined, `${id} 不应带 eliteCap`);
  }
});

test("createEntities：两层门槛取更高值，上限不低于常规值", () => {
  assert.match(main, /const eliteChance = Math\.max\(map\.riftFloor \? 0\.3 : ELITE_TUNING\.chance, difficulty\.eliteChance \|\| 0\);/);
  assert.match(main, /const eliteCap = Math\.max\(ELITE_TUNING\.maxPerMap, difficulty\.eliteCap \|\| 0\);/);
  assert.match(main, /forceChance: eliteChance,/);
});

test("专属精英仍占名额：灰烬档普通精英上限 = 4 - 1", () => {
  assert.match(main, /const normalEliteCap = map\.exclusiveElite \? eliteCap - 1 : eliteCap;/);
});

test("模拟器只跑常规百图，不出现难度精英字段", () => {
  assert.doesNotMatch(sim, /eliteChance/, "模拟器出现 eliteChance 说明口径已偏离常规难度");
  assert.doesNotMatch(sim, /eliteCap/, "模拟器出现 eliteCap 说明口径已偏离常规难度");
});
