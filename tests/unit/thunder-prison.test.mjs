// 0.10.92：雷狱分级麻痹时长与状态契约。
// 0.10.93：分级统一读 controlTier，补显式字段与旧字段回退测试。
import test from "node:test";
import assert from "node:assert/strict";
import mage from "../../game/src/classes/mage.js";
import { CONTROL_TIERS, controlTierFor, normalizeControlTier } from "../../game/src/control-tier.js";
import { PARALYSIS_RULES, applyParalysis, paralysisDurationFor, tickParalysis } from "../../game/src/paralysis.js";

test("控制分级：boss 保底、显式 controlTier 优先于 elite 对象、旧字段可回退", () => {
  assert.equal(controlTierFor({}), CONTROL_TIERS.normal);
  assert.equal(controlTierFor({ controlTier: "normal" }), CONTROL_TIERS.normal);
  assert.equal(controlTierFor({ controlTier: "elite" }), CONTROL_TIERS.elite);
  assert.equal(controlTierFor({ controlTier: "boss" }), CONTROL_TIERS.boss);

  // 统一字段优先于旧的 elite 对象：内容侧写 normal 就不会再被精英词条带偏。
  assert.equal(controlTierFor({ controlTier: "normal", elite: { title: "旧精英" } }), CONTROL_TIERS.normal);
  // 首领标记是行为硬约束，不能被错误的 controlTier=normal 降级。
  assert.equal(controlTierFor({ controlTier: "normal", boss: true, elite: {} }), CONTROL_TIERS.boss);
  // 缺失/拼错时回退旧字段，保证 0.10.92 的测试夹具仍可读。
  assert.equal(controlTierFor({ controlTier: "bogus", boss: true, elite: {} }), CONTROL_TIERS.boss);
  assert.equal(controlTierFor({ controlTier: "bogus", elite: {} }), CONTROL_TIERS.elite);
  assert.equal(controlTierFor({ controlTier: "bogus" }), CONTROL_TIERS.normal);

  assert.equal(normalizeControlTier("elite"), CONTROL_TIERS.elite);
  assert.equal(normalizeControlTier("bogus"), null);
  assert.equal(normalizeControlTier(null), null);
});

test("雷狱：普通 1 秒、精英 0.6 秒、首领 0.3 秒", () => {
  assert.equal(paralysisDurationFor({}), PARALYSIS_RULES.tierDurations.normal);
  assert.equal(paralysisDurationFor({ controlTier: "normal" }), PARALYSIS_RULES.tierDurations.normal);
  assert.equal(paralysisDurationFor({ controlTier: "elite" }), PARALYSIS_RULES.tierDurations.elite);
  assert.equal(paralysisDurationFor({ controlTier: "boss" }), PARALYSIS_RULES.tierDurations.boss);
  // 显式 normal 优先于旧 elite 对象，避免 0.10.92 的布尔字段再次分叉。
  assert.equal(paralysisDurationFor({ controlTier: "normal", elite: { title: "旧精英" } }), PARALYSIS_RULES.tierDurations.normal);
  // 首领即使带 elite 字段也按首领时长，避免双强化目标被误判成精英。
  assert.equal(paralysisDurationFor({ boss: true, elite: {} }), PARALYSIS_RULES.tierDurations.boss);
  assert.equal(PARALYSIS_RULES.tierDurations.normal, 1);
  assert.equal(PARALYSIS_RULES.tierDurations.elite, 0.6);
  assert.equal(PARALYSIS_RULES.tierDurations.boss, 0.3);
});

test("雷狱：技能参数固定为 0.8 倍 / 9 秒 / 30 蓝 / 近身 150", () => {
  const skill = mage.skills[5];
  assert.equal(skill.name, "雷狱");
  assert.equal(skill.damage, 0.8);
  assert.equal(skill.cd, 9);
  assert.equal(skill.cost, 30);
  assert.equal(skill.range, 150);
  assert.equal(skill.area, 150);
  assert.equal(skill.paralyze, true);
});

test("雷狱麻痹：按分级时长挂上并可完整走完计时", () => {
  const normal = { alive: true, name: "普通", controlTier: "normal", windup: 0.4, attackCooldown: 0 };
  const elite = { alive: true, name: "精英", controlTier: "elite", elite: {}, windup: 0.4, attackCooldown: 0 };
  const boss = { alive: true, name: "首领", controlTier: "boss", boss: true, windup: 0.4, attackCooldown: 0 };

  assert.equal(applyParalysis(normal, paralysisDurationFor(normal), "雷狱"), 1);
  assert.equal(applyParalysis(elite, paralysisDurationFor(elite), "雷狱"), 0.6);
  assert.equal(applyParalysis(boss, paralysisDurationFor(boss), "雷狱"), 0.3);
  assert.equal(normal.windup, 0, "麻痹应打断前摇");
  assert.ok(normal.attackCooldown >= PARALYSIS_RULES.wakeCooldown, "醒来要有最小攻击冷却");
  assert.equal(tickParalysis(boss, 0.3), 0, "首领 0.3 秒后应解除");
  assert.equal(boss.paralyzedSource, null, "计时归零应清来源");
});
