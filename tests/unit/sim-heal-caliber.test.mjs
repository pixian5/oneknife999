// 0.11.217 模拟器治疗口径契约（对齐线上「生息法阵」）。
// 背景：线上法阵是 4 秒 × 每秒 8% 最大生命（站满 32%），模拟器此前用「0.28 × 基础生命」——
// 道士基础生命 280 → 78 点，满装最大生命约 1,390 时仅 5.6%，把治疗低估约 5 倍。
// 契约四件事：
//   1. 默认按最大生命百分比回血（TAOIST_HEAL_PCT 默认 0.32）；
//   2. 仍可用 TAOIST_HEAL_PCT=0 回退旧口径（历史数据对照）；
//   3. 治疗分支必须先把差值记进 healBySkill（承伤口径自检依赖它）；
//   4. 只有「治疗」类技能走这条路径，战士 / 法师的技能不受影响。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");

test("默认按最大生命 32% 回血（对齐线上法阵 4 秒 × 8%）", () => {
  assert.match(sim, /process\.env\.TAOIST_HEAL_PCT \?\? 0\.32/, "默认值必须是 0.32");
  assert.match(sim, /Math\.round\(maxHp\(player\) \* TAOIST_HEAL_PCT\)/, "按最大生命百分比回血");
});

test("可回退旧口径（0.28 × 基础生命）", () => {
  assert.match(sim, /Math\.round\(hero\.hp \* 0\.28\)/, "旧口径必须保留在 else 分支");
  assert.match(sim, /TAOIST_HEAL_PCT > 0 \?/, "0 值应走旧口径");
});

test("治疗分支仍记 healBySkill（承伤口径自检依赖）", () => {
  assert.match(
    sim,
    /player\.healBySkill = \(player\.healBySkill \|\| 0\) \+ \(player\.hp - __beforeHeal\)/,
    "治疗量必须累加进 healBySkill"
  );
});

test("只有治疗类技能走这条路", () => {
  const healBranch = sim.slice(sim.indexOf('if (skill.kind === "治疗")'));
  const head = healBranch.slice(0, 400);
  assert.match(head, /TAOIST_HEAL_PCT/, "TAOIST_HEAL_PCT 必须在治疗分支内使用");
});
