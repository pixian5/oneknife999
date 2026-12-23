// 0.11.238 品质终于进结算：档位 desc 里的「品质 +1/+2 档」此前只是光束颜色，
// 现在每提一档按 1 / 1.06 / 1.12 / 1.2 放大装备 base power。
// 契约五件事：
//   1. 提档顺序与封顶不变（white → blue → purple → orange，橙封顶）；
//   2. power 按 from→to 的比值缩放（白→橙 = ×1.2，蓝→紫 = 1.12/1.06）；
//   3. 没有 power 的条目（金币 / 药水 / 材料）不被污染；
//   4. 同一次掉落不会被放大两次（applyDropQuality 只按当前 quality 与目标档比较）；
//   5. 线上 spawnDrop 与模拟器 handleDrops 都走同一个入口（不能各写一套系数）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const { applyDropQuality, qualityPowerMult, upgradeQuality } = await import("../../game/src/endgame.js");

test("品质系数单调递增且橙封顶", () => {
  assert.deepEqual(
    ["white", "blue", "purple", "orange", "unknown"].map((q) => qualityPowerMult(q)),
    [1, 1.06, 1.12, 1.2, 1],
    "未知品质必须回落到 1，否则旧存档里的怪品质会把战力放大"
  );
  assert.equal(upgradeQuality("white", 9), "orange");
  assert.equal(upgradeQuality("blue", 1), "purple");
});

test("提档同时放大 power，比值按 from→to 计算", () => {
  const white = applyDropQuality({ quality: "white", power: 100 }, 3);
  assert.equal(white.quality, "orange");
  assert.equal(white.power, 120, "白 → 橙应为 ×1.2");
  const blue = applyDropQuality({ quality: "blue", power: 106 }, 1);
  assert.equal(blue.quality, "purple");
  assert.equal(blue.power, Math.round((106 * 1.12) / 1.06), "蓝 → 紫按 1.12/1.06 缩放");
  const capped = applyDropQuality({ quality: "orange", power: 120 }, 2);
  assert.equal(capped.power, 120, "已在橙档时不得再次放大");
});

test("无 power 的条目不受影响", () => {
  const gold = applyDropQuality({ kind: "gold", quality: "white", amount: 40 }, 2);
  assert.equal(gold.quality, "purple", "白 +2 档 = 紫（一档一档提，不会跳档）");
  assert.equal(gold.amount, 40);
  assert.equal(gold.power, undefined);
});

test("线上与模拟器共用同一入口", () => {
  assert.match(main, /applyDropQuality\(item, difficulty\.qBonus \+ abyssBonus\)/);
  assert.match(sim, /applyDropQuality\(item, bonus\)/);
  assert.ok(!/item\.quality = upgradeQuality\(/.test(main), "线上不能再绕过 applyDropQuality 单独提档");
});
