// 0.11.242：深层掉落「章节锯齿」归一化的回归护栏。
// 背景：深层每 10 层循环回到第 1 章，掉落表原本跟着回到新手档（power 37–58），
// 而第 10 章档是 96–202 —— F311 掉新手档、F320 掉终章档、F321 又跌回新手档。
// 归一化后：任何一层掉的装备，按「本章均值 → 终章均值」抬高，再乘层数系数，均值应随层数单调不降。
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAbyssMap, generatedMap } from "../../game/src/maps.js";
import { applyAbyssDropPower } from "../../game/src/endgame.js";

const equipment = (map) => map.drops.filter((item) => item.slot && item.slot !== "material" && item.power > 0);

// 掉落表已在 maps.js 归一化（power 已抬到终章档），这里再叠层数系数，得到「玩家实际看到的战力」。
const normalisedMean = (floor) => {
  const map = buildAbyssMap(floor);
  const items = equipment(map);
  assert.ok(items.length > 0, `F${floor} 应有装备掉落`);
  const sum = items.reduce((acc, item) => {
    const copy = { ...item };
    applyAbyssDropPower(copy, floor);
    return acc + copy.power;
  }, 0);
  return sum / items.length;
};

test("深层掉落归一化系数：非终章层 > 1，终章层 = 1，且每轮回落后仍被抬回同一档", () => {
  const f311 = buildAbyssMap(311);
  const f320 = buildAbyssMap(320);
  const f321 = buildAbyssMap(321);
  assert.ok(f311.dropPowerMult > 2, `F311 归一化系数应 > 2，实际 ${f311.dropPowerMult}`);
  assert.equal(f320.dropPowerMult, 1);
  // F321 循环回第 1 章，系数必须与 F311 相同 —— 这正是「消除锯齿」的关键。
  assert.equal(f321.dropPowerMult, f311.dropPowerMult);
});

test("F311→F330 有效掉落均值单调不降（允许 1% 抖动）", () => {
  let prev = 0;
  for (let floor = 311; floor <= 330; floor += 1) {
    const mean = normalisedMean(floor);
    assert.ok(mean >= prev * 0.99, `F${floor} 均值 ${mean.toFixed(1)} 低于前一层 ${prev.toFixed(1)}（锯齿回归）`);
    prev = mean;
  }
});

test("归一化后的深层掉落进得了装备栏：F311 均值至少是第 1 章原始档的 2 倍", () => {
  // 对照必须取「未归一化」的原件：generatedMap(5) 就是第 1 章基准关的真实掉落表。
  const rawItems = generatedMap(5).drops.filter((item) => item.slot && item.slot !== "material" && item.power > 0);
  const raw = rawItems.reduce((acc, item) => acc + item.power, 0) / rawItems.length;
  const mean = normalisedMean(311);
  assert.ok(mean > raw * 2, `F311 归一化后均值 ${mean.toFixed(1)} 应 > 第 1 章原始 ${raw.toFixed(1)} 的 2 倍`);
  // 归一化不能污染 generatedMap 的原件（否则百图掉落会被连带抬高）。
  const afterItems = generatedMap(5).drops.filter((item) => item.slot && item.slot !== "material" && item.power > 0);
  assert.deepEqual(
    afterItems.map((item) => item.power),
    rawItems.map((item) => item.power)
  );
});
