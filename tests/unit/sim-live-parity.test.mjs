// 0.11.207：模拟器的「对照组」必须等于线上口径。
//
// 事故：0.11.200 给法师上线了「余烬护体」（致命一击留 1 血 + 驱毒，45s 冷却，
// 配置在 game/src/classes/mage.js 的 emberGuard.cooldown），但 tests/balance-sim.mjs 里
// MAGE_LASTSTAND_CD 默认还是 0（= 不建模）。于是 HANDOFF §3 的「法师 100 种子 192 死 / F4 152」
// 以及之后所有以「法师 25 死」为对照的结论，都跑在「线上没这个被动」的旧世界里，系统性高估法师难度。
// 20 种子实测：25 → 18 死、F4 19 → 13。
//
// 这里守两件事，防止再次漂移：
//   A. 模拟器默认冷却必须从线上职业配置读（不是硬编码数字，也不是 0）；
//   B. 驱毒必须默认开启（否则留 1 血会被下一跳毒立刻补死，等于没建模），只允许显式 =0 关闭。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CLASSES } from "../../game/src/class-data.js";

const SIM = readFileSync("tests/balance-sim.mjs", "utf8");
const MAGE_SRC = readFileSync("game/src/classes/mage.js", "utf8");

test("线上法师确实有「余烬护体」，且冷却取自职业配置", () => {
  assert.ok(
    Number(CLASSES.mage?.emberGuard?.cooldown) > 0,
    `线上法师缺 emberGuard.cooldown（实际 ${JSON.stringify(CLASSES.mage?.emberGuard)}）`
  );
  assert.match(MAGE_SRC, /emberGuard:\s*\{\s*cooldown:\s*\d+\s*\}/, "职业配置里找不到 emberGuard 的冷却声明");
});

test("模拟器默认冷却跟随线上配置，而不是 0 或硬编码", () => {
  assert.match(
    SIM,
    /LIVE_EMBER_GUARD_CD\s*=\s*Math\.max\(0,\s*Number\(CLASSES\.mage\?\.emberGuard\?\.cooldown\)/,
    "模拟器必须从 CLASSES.mage.emberGuard.cooldown 读取线上冷却"
  );
  assert.match(
    SIM,
    /process\.env\.MAGE_LASTSTAND_CD === undefined/,
    "模拟器必须用「未设置环境变量时取线上值」的写法，否则又会在默认分支丢掉护体"
  );
  assert.doesNotMatch(
    SIM,
    /MAGE_LASTSTAND_CD\s*=\s*Math\.max\(0,\s*Number\(process\.env\.MAGE_LASTSTAND_CD\)\s*\|\|\s*0\)/,
    "模拟器默认冷却被写回 0：线上有护体、对照组却没有，历史基线会再次失真"
  );
});

test("模拟器默认驱毒，且只允许显式 =0 关闭", () => {
  assert.match(
    SIM,
    /MAGE_LASTSTAND_CLEAN\s*=\s*process\.env\.MAGE_LASTSTAND_CLEAN !== "0"/,
    "驱毒必须默认开启（线上行为），只允许 MAGE_LASTSTAND_CLEAN=0 显式关闭"
  );
  assert.match(SIM, /if \(MAGE_LASTSTAND_CLEAN\)/, "护体判定里必须真的按这个开关驱毒");
});

test("致命伤路径上真的会调用护体（不是只有常量）", () => {
  const guards = SIM.match(/if \(applyLethalGuard\(player\)\)/g) || [];
  assert.ok(guards.length >= 2, `致死结算处调用护体的次数偏少：${guards.length}（普通/毒/危险区都该兜一次）`);
});
