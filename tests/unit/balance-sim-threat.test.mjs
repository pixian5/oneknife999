// 0.11.24 模拟器地图威胁契约：0.8.80 上线的 heat/storm/rot/dust/tide 五类威胁
// 按 mapThreatFor 均匀铺满 100 关（每类各 20 关），此前 balance-sim 一类都没建模，
// 等于 80 关的环境承伤整块漏记。这里锁住四件事：模拟器复用线上纯函数而不是手抄常数、
// 灼热必须夹到 1 血（线上语义：不直接致死）、威胁承伤要进桶与自检总和、
// 腐雾的药水倍率与矿尘的输出倍率真的接到结算里。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const threat = readFileSync(new URL("../../game/src/threat.js", import.meta.url), "utf8");
const maps = readFileSync(new URL("../../game/src/maps.js", import.meta.url), "utf8");
const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");

test("模拟器复用线上 threat.js（createThreatRuntime / advanceThreat / 两个倍率），常数不手抄", () => {
  assert.match(
    sim,
    /import \{[^}]*advanceThreat[^}]*createThreatRuntime[^}]*threatDamageMultiplier[^}]*threatPotionMultiplier[^}]*\} from "\.\.\/game\/src\/threat\.js";/s
  );
  assert.match(sim, /player\.threatRuntime = threatEnabledFor\(__threat\) \? createThreatRuntime\(__threat\) : null;/);
  assert.match(sim, /advanceThreat\(threatRuntime, dt, \{/);
});

test("关号→威胁的映射与线上同一函数（mapThreatFor），不是手写表", () => {
  // 0.11.213：关号不再用「已通关数 + 1」（重打/接力时会全错），改用当前地图关号 player.stageNo。
  assert.match(sim, /player\.stageNo = __stageNo;/);
  assert.match(sim, /mapThreatFor\(player\.stageNo\)/);
  assert.match(maps, /export function mapThreatFor\(stageNumber\) \{/);
  assert.match(maps, /return MAP_THREATS\[\(chapterIndex \* 2 \+ Math\.floor\(slot \/ 2\)\) % MAP_THREATS\.length\];/);
});

test("灼热在模拟器里同样夹到 1 血：线上 heat 用 Math.max(1, ...) 永不直接致死", () => {
  // 0.11.247：两侧都套了深层单次受击封顶（capDeepHit），只需断言「保底 1 血」仍在。
  assert.match(main, /state\.player\.hp = Math\.max\(1, state\.player\.hp - capDeepHit\(event\.amount/);
  assert.match(sim, /player\.hp = Math\.max\(1, player\.hp - capDeepHit\(event\.amount/);
});

test("威胁承伤必须进桶并计入自检总和，否则 HP ACCOUNT 会把雷暴/灼烧当成漏记", () => {
  assert.match(sim, /player\.damageBuckets\.threat \+= actual;/);
  assert.match(sim, /player\.hitBuckets\.threat \+= 1;/);
  // 0.11.26 起承伤桶扩到五类（summon / hazard 拆出来后），总和口径同步扩展。
  assert.match(sim, /damage\.normal \+ damage\.elite \+ damage\.boss \+ damage\.summon \+ damage\.hazard \+ damage\.threat/);
  assert.match(sim, /threat: player\.damageBuckets\.threat - \(damageStart\.threat \|\| 0\)/);
});

test("腐雾压药水回复、矿尘压玩家输出都接在真实结算点上", () => {
  // 腐雾：药水回复必须乘 threatPotionMultiplier 的结果（player.potionMult），不能写死 32%。
  assert.match(sim, /const potionMult = player\.potionMult \|\| 1;/);
  // 0.11.198：回复公式改成 0.32 × potionHealRatio(player) × potionMult（后段药水回复可打折），
  // 威胁倍率仍然必须乘在真实结算点上。
  assert.match(sim, /function potionHealRatio\(player\)/);
  assert.match(sim, /Math\.round\(maxHp\(player\) \* potionHealRatio\(player\) \* potionMult\)/);
  // 矿尘：伤害乘 player.threatDamageMult，且必须在扣怪血之前。
  assert.match(sim, /damage \*= player\.threatDamageMult \|\| 1;/);
  assert.match(threat, /dust: \{ damageMult: 0\.92 \}/);
  assert.match(threat, /rot: \{ potionMult: 0\.72, healMult: 0\.72 \}/);
});

test("威胁规则常数未被改动（灼热 5s/2%、雷暴 8s/7%、潮汐 7s）", () => {
  assert.match(threat, /heat: \{ interval: 5, hpRatio: 0\.02 \}/);
  assert.match(threat, /storm: \{ interval: 8, radius: 110, hpRatio: 0\.07 \}/);
  assert.match(threat, /tide: \{ interval: 7, duration: 1\.6, factor: 0\.65 \}/);
});
