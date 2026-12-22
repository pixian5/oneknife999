// 0.11.195 §4-5：道士普攻从 185 射程出手，kind 必须是「道符」（远程语义），
// 否则会按近战命中吃 meleeReflect 反伤。模拟器 20 种子实测：改前道士反伤占总承伤 11.1%，改后 0%。
// 本契约锁四件事，任何一条被改回去都要立刻红：
//   1. 线上普攻传 kind 时按职业区分（道士 → 道符），不是一律「普通」；
//   2. 近战反伤判定集合只有 普通/破甲/冲锋，道符不在其中（也不允许改成「按距离判断」）；
//   3. 深层倍率豁免包含道符——否则改 kind 顺手把道士普攻放大成技能伤害；
//   4. 模拟器默认口径跟随线上（TAOIST_KIND 缺省为道符）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");

test("线上普攻按职业给 kind：道士是道符，战士是普通", () => {
  assert.match(main, /resolveDamage\(target, 1, "普攻", state\.classId === "taoist" \? "道符" : "普通"\);/);
});

test("近战反伤判定不含道符，且没有退化成按距离判断", () => {
  assert.match(main, /const meleeHit = kind === "普通" \|\| kind === "破甲" \|\| kind === "冲锋";/);
  assert.doesNotMatch(main, /const meleeHit = [^\n]*道符/);
  // 距离判断会让「战士贴脸打」变成不吃反伤，等于把机制整体废掉；这里显式禁止。
  assert.doesNotMatch(main, /const meleeHit = [^\n]*distance\(/);
});

test("深层技能倍率豁免包含道符（普攻不能被当技能放大）", () => {
  assert.match(main, /kind === "普通" \|\| kind === "火球" \|\| kind === "道符" \? 1 : abyssStat\("skillDamageMult"\)/);
});

test("模拟器默认口径跟随线上：缺省道符，普通只作回退对照", () => {
  assert.match(sim, /const TAOIST_KIND = process\.env\.TAOIST_KIND \|\| "道符";/);
  // 两个普攻调用点（小怪 / 首领）都必须走 TAOIST_KIND，只改一处会漏掉一半样本。
  const hits = sim.match(/player\.classId === "taoist" \? TAOIST_KIND/g) || [];
  assert.equal(hits.length, 2, `模拟器应有两处普攻按职业给 kind，实际 ${hits.length} 处`);
});
