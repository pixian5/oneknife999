// 0.11.196 灰烬档第二层差异：精英更密（精英率 0.12→0.30、每图上限 3→4，百图平均 1.61→3.27 只/图）。
// 0.11.211 精英率 0.30→0.22：只降法师承压（20 种子 481→359），战士/道士在噪声内。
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
  assert.equal(ashen.eliteChance, 0.22);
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

test("模拟器默认按常规档跑，难度精英字段只从档位读取", () => {
  // 0.11.210 起模拟器支持 DIFFICULTY 建模，不再禁止出现 eliteChance；
  // 但默认口径必须是 normal（否则历史百图数据全部不可比），且精英率必须取自 tier 而不是写死。
  assert.match(sim, /const DIFFICULTY_ID = process\.env\.DIFFICULTY \|\| "normal";/);
  assert.match(sim, /const TIER_ELITE_CHANCE = [^;]*tier\?\.eliteChance \|\| 0;/, "精英率必须取自 tier（ELITE_CHANCE 仅实验覆盖）");
  assert.doesNotMatch(sim, /eliteChance: 0\.3/, "禁止把灰烬档精英率手抄进模拟器");
});
