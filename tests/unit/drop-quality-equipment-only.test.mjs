// 0.11.351：品质提档只能作用于装备。
// 起因：金币袋（quality: "white"）与药水也带 quality 字段，深层 F20 起 abyssQualityBonus 会把它们一路提成橙——
// 玩家追着「橙光」跑过去只捡到一袋金币；更致命的是 `qualityCounts.orange` 因此虚高，
// 「橙装 4.92 件/层」其实是「橙品质掉落物 4.92 件/层」，真实装备只有 0.84 件/层（高估近 5 倍）。
// 这份看守锁三件事：① 线上调用点必须带 isEquipmentDrop 守卫；② 模拟器同源；③ 装备橙装率改用装备账本。
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { applyDropQuality } from "../../game/src/endgame.js";
import { isEquipmentDrop } from "../../game/src/drops.js";

const main = await readFile(new URL("../../game/src/main.js", import.meta.url), "utf8");
const sim = await readFile(new URL("../balance-sim.mjs", import.meta.url), "utf8");

test("applyDropQuality 本身仍是「原地提档 + 按品质比放大 power」，不含装备判断", () => {
  const item = { quality: "white", power: 100 };
  applyDropQuality(item, 3);
  assert.equal(item.quality, "orange");
  // 装备判断放在调用方：函数保持纯粹，模拟器与线上才能共用同一入口。
  assert.ok(!/isEquipmentDrop/.test(applyDropQuality.toString()), "函数内不应出现装备判断");
});

test("isEquipmentDrop 的判定口径：金币袋 / 药水 / 材料都不是装备", () => {
  assert.equal(isEquipmentDrop({ slot: "currency", kind: "gold" }), false);
  assert.equal(isEquipmentDrop({ slot: "consumable", kind: "health_potion" }), false);
  assert.equal(isEquipmentDrop({ slot: "material" }), false);
  assert.equal(isEquipmentDrop({ slot: "weapon" }), true);
  assert.equal(isEquipmentDrop({}), false);
});

test("线上 spawnDrop 的品质提档必须被 isEquipmentDrop 守卫", () => {
  assert.match(main, /if \(item\.quality && isEquipmentDrop\(item\)\) \{/, "金币袋/药水不能被品质提档（否则深层会掉「橙光金币袋」）");
  // 提档入口不许被绕过：仍必须走 applyDropQuality 统一入口。
  assert.match(main, /applyDropQuality\(item, difficulty\.qBonus \+ abyssBonus\)/);
  assert.ok(!/item\.quality = upgradeQuality\(/.test(main), "线上不能再绕过 applyDropQuality 单独提档");
});

test("模拟器同源：提档同样只对装备生效", () => {
  assert.match(sim, /if \(isEquipmentDrop\(item\)\) \{\s*\n\s*const bonus = NO_Q_SCALE/, "模拟器提档必须包在装备判断里");
  assert.match(sim, /if \(bonus > 0\) applyDropQuality\(item, bonus\)/);
});

test("橙装率只能取装备账本，不能取含金币袋的 qualityCounts", () => {
  assert.match(sim, /qOrange: \(stats\.equipQuality\?\.orange \|\| 0\) - \(eqQStart\.orange \|\| 0\)/);
  assert.ok(!/qOrange: \(stats\.qualityCounts\?\.orange/.test(sim), "旧口径（含橙品质金币袋）不许回来");
  assert.match(
    sim,
    /stats\.equipQuality\[item\.quality\] = \(stats\.equipQuality\[item\.quality\] \|\| 0\) \+ 1/,
    "装备品质账本必须在提档之后累加"
  );
});
