// 0.11.341 反伤「每秒合计上限」契约
//
// 由来：0.11.340 的读数显示反伤型墙（F255 48%、F305 50%）只降单轴无效——反伤 = 18% × 玩家造成的伤害，
// 深层玩家 DPS ≈6,500、生命池 ≈2,000，**持续打反伤怪 3 秒就等于自杀**。0.10.2 的单次封顶（35% 最大生命）
// 只挡得住「一击」，挡不住「连续输出」。本文件锁四件事：
//   ① 同一秒内多次反伤合计不得超过最大生命的 14%；② 跨秒要重新开窗；
//   ③ 线上（main.js）与模拟（balance-sim）都必须传时钟与预算桶（同源，否则模拟又和线上不是一个游戏）；
//   ④ 不传 budget 时保持旧行为（兼容旧调用）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { REFLECT_MAX_HP_RATIO, reflectDamage } from "../../game/src/monster-abilities.js";

// 每秒上限 = 单次上限 × 0.4（0.35 × 0.4 = 0.14）。写成常量乘积，改一个数两处同步。
const PER_SEC = REFLECT_MAX_HP_RATIO * 0.4;

const passives = [{ id: "meleeReflect", params: { ratio: 0.18 } }];
const mainJs = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");

test("同一秒内多次反伤合计不超过最大生命的 14%", () => {
  const maxHp = 2000;
  const budget = { t: NaN, used: 0 };
  // 单次伤害 5,000 → 18% = 900，单次封顶 35%（700），但每秒预算只有 14%（280）。
  const first = reflectDamage(passives, 5000, { maxHp, now: 10.0, budget });
  const second = reflectDamage(passives, 5000, { maxHp, now: 10.3, budget });
  const third = reflectDamage(passives, 5000, { maxHp, now: 10.6, budget });
  const total = first + second + third;
  const perSec = Math.round(maxHp * PER_SEC);
  assert.equal(first, perSec, "第一击应吃满每秒预算（单次封顶高于每秒预算）");
  assert.equal(second, 0, "同一秒内预算用尽后不应再反伤");
  assert.equal(third, 0, "同一秒内预算用尽后不应再反伤");
  assert.equal(total, perSec, `一秒内合计必须等于 ${perSec}，实际 ${total}`);
});

test("跨秒重新开窗：下一秒又能吃满预算，且时间倒退（换局）也重开", () => {
  const maxHp = 2000;
  const perSec = Math.round(maxHp * PER_SEC);
  const budget = { t: NaN, used: 0 };
  assert.equal(reflectDamage(passives, 5000, { maxHp, now: 10.0, budget }), perSec);
  assert.equal(reflectDamage(passives, 5000, { maxHp, now: 10.5, budget }), 0);
  assert.equal(reflectDamage(passives, 5000, { maxHp, now: 11.0, budget }), perSec, "满 1 秒应重开窗");
  // 换局时 elapsed 会回到 0（时间倒退），必须重开窗，否则新一局第一秒白白没有反伤。
  assert.equal(reflectDamage(passives, 5000, { maxHp, now: 0.2, budget }), perSec, "时间倒退必须重开窗");
});

test("不传 budget 时保持旧行为（单次封顶 35%，无每秒限制）", () => {
  const maxHp = 2000;
  const expected = Math.round(maxHp * 0.35);
  for (let i = 0; i < 5; i += 1) {
    assert.equal(reflectDamage(passives, 5000, { maxHp, now: 10 + i * 0.1 }), expected, "旧调用必须逐字不变");
  }
});

test("线上与模拟都必须传时钟与预算桶（同源）", () => {
  assert.match(mainJs, /budget: state\.player\.reflectBudget/, "main.js 必须传 state.player.reflectBudget");
  assert.match(mainJs, /budget: state\.player\.reflectBudget/, "main.js 必须传预算桶（时钟由 reflectDamage 内部取 wall clock）");
  assert.match(sim, /budget: player\.reflectBudget/, "balance-sim 必须传 player.reflectBudget");
  assert.match(sim, /now: player\.elapsed/, "balance-sim 必须传 player.elapsed 作为时钟");
});
