// 0.11.23 模拟器反伤口径契约：`meleeReflect` 是玩家真实承伤路径，曾经整条漏算。
// 背景：main.js 的 resolveDamage 里有一条 `reflectDamage(...)` 分支，近战打到带
// meleeReflect 的怪会被反噬 18%（单次封顶 35% 最大生命）；而 balance-sim 的
// attackTarget 只扣怪血、从不算玩家掉血，战士 F1–100 承伤因此少记 5.3%、F51+ 少记 2.6%。
// 这里用源码契约锁住三件事：模拟器确实调用同一个 reflectDamage、判定口径与线上一致、
// 法师普攻不会被误算成近战（线上法师走火球，kind="火球"）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const abilities = readFileSync(new URL("../../game/src/monster-abilities.js", import.meta.url), "utf8");

test("线上仍然存在近战反伤分支，且只在 普通/破甲/冲锋 三种 kind 下触发", () => {
  assert.match(main, /const meleeHit = kind === "普通" \|\| kind === "破甲" \|\| kind === "冲锋";/);
  // 0.11.339：线上调用改成分行并补传 maxHp（此前漏传导致封顶只在模拟器生效），这里按结构断言。
  assert.match(main, /const reflected = meleeHit\s*\? reflectDamage\(target\.abilities\?\.passives, damage, \{/);
  assert.match(main, /maxHp: playerMaxHp\(\)/);
  assert.match(main, /state\.player\.hp = Math\.max\(0, state\.player\.hp - reflected\);/);
  assert.match(main, /recordDamage\("反伤", reflected, "reflect"\)/);
});

test("模拟器复用线上 reflectDamage，而不是自己写一份反伤公式", () => {
  assert.match(sim, /^\s*reflectDamage,$/m, "balance-sim 必须 import reflectDamage");
  assert.match(sim, /const reflected = reflectDamage\(target\.abilities\?\.passives \|\| \[\], damage, \{/);
  assert.match(sim, /maxHp: maxHp\(player\)/);
  // 判定口径必须跟线上同一组 kind，不能改用射程判断（道士射程 185 但线上 kind 是「普通」）。
  assert.match(sim, /const meleeKind = kind === "普通" \|\| kind === "破甲" \|\| kind === "冲锋";/);
});

test("反伤必须记账到承伤桶，否则 HP ACCOUNT 自检会把差额当成漏记", () => {
  assert.match(sim, /player\.damageBuckets\[reflectBucket\] \+= reflected;/);
  assert.match(sim, /player\.hitBuckets\[reflectBucket\] \+= 1;/);
  assert.match(sim, /const reflectBucket = damageBucket\(target\);/);
});

test("法师普攻在模拟器里是火球 kind，不会被算成近战挨反噬", () => {
  // 0.11.195：两个普攻调用点（打小怪 / 打首领）都必须按职业给 kind，
  // 只改一处的后果是「打小怪不吃反伤、打首领照样吃」，实测会漏掉一半样本。
  assert.match(sim, /const basicKind = player\.classId === "mage" \? "火球" : player\.classId === "taoist" \? TAOIST_KIND : "普通";/);
  assert.match(
    sim,
    /attackTarget\(player, boss, 1, player\.classId === "mage" \? "火球" : player\.classId === "taoist" \? TAOIST_KIND : "普通", entities\);/
  );
  // 线上法师普攻走 launchFireball 后直接 return，不会进 resolveDamage 的「普通」分支。
  assert.match(main, /if \(state\.classId === "mage"\) \{\s*launchFireball\(target\);\s*return;\s*\}/);
});

test("反伤数值口径（18% / 单次封顶 35% 最大生命）没有被改动", () => {
  assert.match(abilities, /meleeReflect: \{ ratio: 0\.18 \}/);
  assert.match(abilities, /export const REFLECT_MAX_HP_RATIO = 0\.35;/);
});
