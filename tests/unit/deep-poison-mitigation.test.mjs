// 0.11.348：中毒跳伤必须吃「深层按职业承伤系数」（state.incomingMult / player.incomingMult）。
// 记这三条是因为：
// ① 改前毒是**唯一**完全绕开承伤系数的伤害来源（monster 近战乘了、hazard 走 computeIncomingDamage、
//    只有毒是裸 poison×4），导致灰烬法师 F255 死因 100% 中毒、死药恒 0 —— 补偿对毒一跳都不生效；
// ② 线上与模拟器必须同源，否则「模拟器清了墙、线上还有墙」这种分裂已经发生过一次；
// ③ 系数必须乘在 Math.round 里且带 `|| 1` 兜底，非深层（incomingMult 未设/为 1）主线行为逐字不变。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");

test("线上：毒跳伤乘 state.incomingMult，且带 || 1 兜底", () => {
  assert.match(
    main,
    /const amount = Math\.round\(state\.player\.poison \* 4 \* \(state\.incomingMult \|\| 1\)\);/,
    "main.js 的毒跳伤必须写成 Math.round(poison*4*(incomingMult||1))"
  );
});

test("模拟器：毒跳伤乘 player.incomingMult（与线上同源）", () => {
  assert.match(
    sim,
    /const poisonRaw = Math\.round\(player\.poison \* 4 \* \(player\.incomingMult \|\| 1\)\);/,
    "balance-sim 的 tickPoison 必须与线上同一口径"
  );
  // 乘完再与封顶取 min，不能反过来（否则封顶会把系数效果吃掉）。
  assert.match(sim, /Math\.min\(poisonRaw, cap\)/, "模拟器毒跳伤封顶必须对乘过系数后的值生效");
});

test("非深层兜底：incomingMult 缺省时等价于 poison×4", () => {
  // 源码层面确认兜底为 1（行为层面：主线拿不到 potionRules 的深层分支，incomingMult 恒 1）。
  assert.ok(main.includes("(state.incomingMult || 1)"), "线上缺省必须回退 1");
  assert.ok(sim.includes("(player.incomingMult || 1)"), "模拟器缺省必须回退 1");
});
