// 0.11.27 源码契约：首领危险区从「固定躲避率」改成「按形态几何落点 + 显式反应率」。
// 这层改动的风险不在玩法，而在把四种形态（logs / sting / devour / crack）的落点写法
// 复制错了——一旦和 main.js 的 spawnHazard 漂移，F3/F4 的承伤结论会整体失真。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");

test("危险区命中判定是独立函数，默认走几何而非固定躲避率", () => {
  assert.match(sim, /function hazardHitsPlayer\(boss, player, bossBase\)/);
  assert.match(sim, /: hazardHitsPlayer\(boss, player, bossBase\);/);
});

test("四种形态的落点与 main.js spawnHazard 一致", () => {
  // logs：玩家附近 ±100 的方形随机落点
  assert.match(sim, /cx = player\.x \+ \(RNG\(\) \* 200 - 100\);/);
  assert.match(sim, /cy = player\.y \+ \(RNG\(\) \* 200 - 100\);/);
  // sting：直接落在玩家脚下
  assert.match(sim, /cx = player\.x;\n    cy = player\.y;/);
  // devour / crack：以首领为圆心、随机角度、距离 80–200
  assert.match(sim, /const angle = RNG\(\) \* Math\.PI \* 2;/);
  assert.match(sim, /const dist = 80 \+ RNG\(\) \* 120;/);
});

test("半径与形态对应：logs 50 / devour 70 / 其他 55，且允许单图 hazardRadius 覆盖", () => {
  assert.match(sim, /Number\(bossBase\.hazardRadius\) \|\| \(kind === "logs" \? 50 : kind === "devour" \? 70 : 55\)/);
});

test("引爆判定用严格小于，和线上 distance(player, h) < h.r 对齐", () => {
  assert.match(sim, /const covered = distance\(player, \{ x: cx, y: cy \}\) < radius;/);
});

test("反应率是显式参数，默认 0.8，可用 HAZARD_REACT 覆盖", () => {
  assert.match(sim, /const HAZARD_REACT = hazardDodge\(process\.env\.HAZARD_REACT, 0\.8\);/);
});

test("HAZARD_LEGACY=1 保留固定躲避率口径，用于逐位回归", () => {
  assert.match(sim, /const HAZARD_LEGACY = process\.env\.HAZARD_LEGACY === "1";/);
  assert.match(sim, /const hit = HAZARD_LEGACY\s*\n?\s*\? RNG\(\) > \(hero\.range > 100 \? HAZARD_DODGE_RANGE : HAZARD_DODGE_MELEE\)/);
});

test("旧躲避率参数仍在（回归对照需要），默认 0.4 / 0.8", () => {
  assert.match(sim, /const HAZARD_DODGE_MELEE = hazardDodge\(process\.env\.HAZARD_DODGE_MELEE, 0\.4\);/);
  assert.match(sim, /const HAZARD_DODGE_RANGE = hazardDodge\(process\.env\.HAZARD_DODGE_RANGE, 0\.8\);/);
});
