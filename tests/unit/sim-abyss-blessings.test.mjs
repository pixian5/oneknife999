// 0.11.228 深层祝福接入契约：0.11.223–0.11.227 四轮一直用「零祝福」口径判定深层可玩性，
// 导致烬火/灰烬深层被读成 8–11 死/层（“不可通关”）。线上每 5 层三选一，满祝福上限时
// 伤害 ×1.3、技能伤害 ×1.24、冷却 ×0.76、最大生命 ×1.36、防御 ×1.3、每 5 秒回 3.6% 血 —— 缺这一层建模，
// 死亡数会被系统性高估。这里锁住接入点，防止后续再把祝福从模拟器里弄丢。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { BASE_BLESSING_STATS } from "../../game/src/abyss-blessings.js";
import { maxHp, playerDefense } from "../balance-sim.mjs";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const tool = readFileSync(new URL("../../tools/abyss-play-sim.mjs", import.meta.url), "utf8");

// 只带最小字段的假玩家：maxHp/playerDefense 只读 hero.level/hero.hp/hero.defense/equipment。
function fakePlayer(extra = {}) {
  return { hero: { hp: 500, defense: 40 }, level: 10, equipment: {}, ...extra };
}

test("默认（无祝福汇总）与线上 BASE_BLESSING_STATS 同口径：不改变生命与防御", () => {
  const player = fakePlayer();
  const baseHp = player.hero.hp + player.level * 18;
  assert.equal(maxHp(player), baseHp);
  assert.equal(playerDefense(player), player.hero.defense);
  assert.equal(BASE_BLESSING_STATS.maxHpMult, 1);
  assert.equal(BASE_BLESSING_STATS.defenseMult, 1);
});

test("祝福汇总挂在 player.abyssStats 上即生效：生命与防御按倍率放大", () => {
  const player = fakePlayer({
    abyssStats: { ...BASE_BLESSING_STATS, maxHpMult: 1.36, defenseMult: 1.3 }
  });
  const baseHp = player.hero.hp + player.level * 18;
  assert.equal(maxHp(player), Math.round(baseHp * 1.36));
  assert.equal(playerDefense(player), Math.round(player.hero.defense * 1.3));
});

test("伤害与冷却接在正确的入口：attackTarget 乘 damageMult/skillDamageMult，普攻冷却乘 cooldownMult", () => {
  assert.match(sim, /damage \*= bless\.damageMult \|\| 1;/);
  assert.match(sim, /damage \*= bless\.skillDamageMult \|\| 1;/);
  const cooldowns = sim.match(/player\.attackTimer = hero\.cooldown \* \(abyssBlessStats\(player\)\.cooldownMult \|\| 1\);/g) || [];
  assert.equal(cooldowns.length, 2, "普攻冷却重置点在清怪段与首领段各一处，两处都要接祝福");
  assert.match(sim, /function advanceBlessingRegen\(player\)/);
  assert.match(sim, /player\.hp = Math\.min\(cap, player\.hp \+ Math\.max\(1, Math\.round\(cap \* bless\.regenPctPer5s\)\)\);/);
});

test("回春与药囊口径对齐 main.js：满血清零计时、最少回 1 点、potionDropMult 复选", () => {
  // main.js:2403 起「0.10.81 回春」：满血时把计时器清零，残血才累计。
  assert.match(sim, /if \(player\.hp <= 0 \|\| player\.hp >= cap\) \{\s*\n\s*player\.blessRegenTimer = 0;/);
  assert.match(sim, /Math\.max\(1, Math\.round\(cap \* bless\.regenPctPer5s\)\)/);
  assert.match(sim, /potionDropMult: Number\(process\.env\.LATE_POTION_DROP \|\| 1\) \* abyssBlessStats\(player\)\.potionDropMult/);
});

test("moveSpeedMult 故意不接：模拟器没有风筝走位，接上会制造悲观伪影", () => {
  const used = sim
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .filter((line) => line.includes("moveSpeedMult"));
  assert.equal(used.length, 0, "非注释行不应使用 moveSpeedMult");
});

test("退化为零祝福的开关存在，且默认不退化", () => {
  assert.match(sim, /const NO_ABYSS_BLESSINGS = process\.env\.NO_ABYSS_BLESSINGS === "1";/);
  assert.match(sim, /return NO_ABYSS_BLESSINGS \? BASE_BLESSING_STATS : player\.abyssStats \|\| BASE_BLESSING_STATS;/);
});

// 0.11.242：改成「按层预计算祝福」——种子在外层、层在内层，跨层口径下每层只能抽一次，
// 所以先把 FROM..TO 每层的祝福汇总算成表，再让每个种子按层取用。
test("工具侧：从 FROM 层起每 5 层三选一，预计算成按层表，种子循环按层取用（run-seed）", () => {
  assert.match(tool, /let running = blessings;/);
  assert.match(tool, /for \(let floor = FROM; floor <= TO; floor \+= 1\)/);
  assert.match(tool, /if \(!NO_BLESSINGS && floor % 5 === 0 && !offered\.has\(floor\)\)/);
  assert.match(tool, /running = pickBlessing\(running, floor\);/);
  assert.match(tool, /blessingsByFloor\.set\(floor, running\);/);
  assert.match(tool, /drawBlessingChoices\(\{ runSeed: RUN_SEED, floor, blessings \}\)/);
  assert.match(tool, /player\.abyssStats = summarizeBlessings\(blessingsByFloor\.get\(floor\)\);/);
});
