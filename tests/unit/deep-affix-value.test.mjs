// 0.11.353：深层词缀数值按层/档放大。
// 背景：`applyAbyssDropPower` 从 0.11.241 起只改 `item.power`，词缀数值一直按百图章节等级缩放
// （F240 攻击词缀≈12、F330≈11），而 power 已被 ×1.37–1.93 放大到数百 ⇒ 词缀只占有效战力 2–5%，
// 深层重铸（花金币换一条 attack 词缀）等于没价值。本版把词缀也接进同一套层数/档位倍率，再乘一个固定基数。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ABYSS_AFFIX_DEEP_BONUS,
  applyAbyssAffixValue,
  scaleAbyssAffixValue,
  abyssDropPowerMult,
  deepDropPowerMult
} from "../../game/src/endgame.js";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");

const mk = () => ({
  name: "斩骨刀",
  power: 300,
  affixes: [
    { group: "主属性", key: "attack", label: "攻击", value: 12 },
    { group: "生存", key: "hp", label: "生命", value: 40 },
    { group: "资源", key: "regen", label: "恢复", value: 3, percent: true }
  ]
});

test("深层基数额外放大固定为 2（与 power 同倍率之外的那一档）", () => {
  assert.equal(ABYSS_AFFIX_DEEP_BONUS, 2);
});

test("主线（floor ≤ 0）逐字不变：值与原对象都不动", () => {
  const item = mk();
  const out = applyAbyssAffixValue(item, 0, "ashen");
  assert.equal(out, item, "主线必须原样返回（引用相同）");
  assert.deepEqual(
    item.affixes.map((a) => a.value),
    [12, 40, 3]
  );
});

test("深层按「层数倍率 × 档位倍率 × 基数」放大绝对值词缀", () => {
  const item = mk();
  const floor = 300;
  const mult = abyssDropPowerMult(floor) * deepDropPowerMult("ashen") * ABYSS_AFFIX_DEEP_BONUS;
  applyAbyssAffixValue(item, floor, "ashen");
  assert.equal(item.affixes[0].value, Math.max(1, Math.round(12 * mult)));
  // 生命词缀不放大：hp 按层放大会直接抬生命池、把深层死亡整体压掉（实测抹平九格梯度）。
  assert.equal(item.affixes[1].value, 40, "hp 词缀必须保持原值");
  assert.ok(item.affixes[0].value > 12, "深层攻击词缀必须真的变大");
});

test("百分比词缀（regen 恢复%）不参与放大，避免变成隐藏乘区", () => {
  const item = mk();
  applyAbyssAffixValue(item, 330, "ashen");
  const regen = item.affixes.find((a) => a.key === "regen");
  assert.equal(regen.value, 3);
  assert.equal(regen.percent, true);
});

test("档位更高放大更多；无词缀/无 affixes 字段原样返回", () => {
  const normal = mk();
  const ashen = mk();
  applyAbyssAffixValue(normal, 300, "normal");
  applyAbyssAffixValue(ashen, 300, "ashen");
  assert.ok(ashen.affixes[0].value > normal.affixes[0].value, "灰烬档词缀必须比常规大");
  const bare = { name: "破布", power: 10 };
  assert.equal(applyAbyssAffixValue(bare, 300, "ashen"), bare);
  const empty = { name: "空词缀", power: 10, affixes: [] };
  assert.equal(applyAbyssAffixValue(empty, 300, "ashen"), empty);
});

test("线上与模拟器同源：两处都在深层分支里调用", () => {
  assert.match(main, /if \(state\.abyssFloor > 0\) applyAbyssAffixValue\(item, state\.abyssFloor, difficulty\.id\)/);
  assert.match(sim, /applyAbyssAffixValue\(item, map\.abyssFloor, DIFFICULTY_ID\)/);
  // 与战力放大相邻，谁也不能只做一半（0.11.350 的成对原则）。
  assert.match(main, /applyAbyssDropPower\(item, state\.abyssFloor, difficulty\.id\);\s*\n\s*\/\/ 0\.11\.353/);
});

test("单条放大（重铸路径）与批量放大（掉落路径）逐字同源", () => {
  const single = scaleAbyssAffixValue({ key: "attack", label: "攻击", value: 12 }, 300, "ashen");
  const item = mk();
  applyAbyssAffixValue(item, 300, "ashen");
  assert.equal(single.value, item.affixes[0].value, "同一层同一档，单条与批量必须给出同一个数");
  assert.equal(scaleAbyssAffixValue({ key: "attack", value: 12 }, 0, "ashen").value, 12, "主线单条也不动");
  assert.equal(scaleAbyssAffixValue({ key: "hp", value: 40 }, 330, "ashen").value, 40, "hp 单条同样不放大");
  assert.equal(scaleAbyssAffixValue({ key: "regen", value: 3, percent: true }, 330, "ashen").value, 3, "percent 单条同样不放大");
});

test("深层重铸走同源放大（shop-ui 的重铸落地不能只滚原值）", () => {
  const src = readFileSync(new URL("../../game/src/shop-ui.js", import.meta.url), "utf8");
  assert.match(src, /scaleAbyssAffixValue\(result\.newAffix, state\.abyssFloor, state\.difficulty\)/, "重铸后必须调 scaleAbyssAffixValue");
  assert.match(src, /state\.abyssFloor > 0/, "必须带深层守卫，主线重铸逐字不变");
});
