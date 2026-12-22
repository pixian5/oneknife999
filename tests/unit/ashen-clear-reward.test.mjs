// 0.11.201 单测：灰烬档第六层差异「通关抽取」。
// 覆盖三件事：
//   1. 只有灰烬档配置了 clearReward（240 金币 + 1 件装备），常规/烬火恒为 0；
//   2. 灰烬未解锁（深层未到 10 层）时 resolveDifficulty 回退常规，奖励也必须为 0；
//   3. drops.rollDropItem 的 forceEquipment 真的只会抽装备（不会掉成药水/金币袋）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clearRewardFor, DIFFICULTY_TIERS } from "../../game/src/endgame.js";
import { rollDropItem, isEquipmentDrop } from "../../game/src/drops.js";

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const main = read("game/src/main.js");

test("灰烬档声明通关抽取：240 金币 + 1 件装备", () => {
  const ashen = DIFFICULTY_TIERS.find((tier) => tier.id === "ashen");
  assert.deepEqual(ashen.clearReward, { gold: 240, drops: 1 });
});

test("常规与烬火档没有通关抽取", () => {
  const normal = DIFFICULTY_TIERS.find((tier) => tier.id === "normal");
  const ember = DIFFICULTY_TIERS.find((tier) => tier.id === "ember");
  assert.equal(normal.clearReward, undefined, "常规档不应配置 clearReward");
  assert.equal(ember.clearReward, undefined, "烬火档不应配置 clearReward");
  assert.deepEqual(clearRewardFor("normal", 100, 10), { gold: 0, drops: 0 });
  assert.deepEqual(clearRewardFor("ember", 100, 10), { gold: 0, drops: 0 });
});

test("灰烬解锁时给奖励，未解锁（深层不足）时回退为 0", () => {
  assert.deepEqual(clearRewardFor("ashen", 100, 10), { gold: 240, drops: 1 });
  assert.deepEqual(clearRewardFor("ashen", 100, 9), { gold: 0, drops: 0 }, "深层不到 10 层时灰烬未解锁");
  assert.deepEqual(clearRewardFor("ashen", 99, 10), { gold: 0, drops: 0 }, "百图未通关时灰烬未解锁");
});

test("主循环把通关抽取接在通关奖励之后，并强制给装备", () => {
  const claim = main.indexOf("progress.rewardClaimed = true");
  const extra = main.indexOf("clearRewardFor(state.difficulty");
  assert.ok(claim > 0, "应保留通关奖励分支");
  assert.ok(extra > claim, "通关抽取必须接在通关奖励之后，避免与 rewardClaimed 的幂等逻辑打架");
  assert.match(main, /spawnDrop\(\{ name: "灰烬抽取" \}, roll, true\)/, "通关抽取必须强制给装备（第三个参数 true）");
  assert.match(main, /guaranteeExtraAffix: difficulty\.id === "ashen" && Boolean\(source\?\.elite \|\| forceEquipment\)/);
});

test("rollDropItem 的 forceEquipment 只抽装备", () => {
  const mapDrops = [
    { name: "铁剑", slot: "weapon", kind: "equipment", quality: "white", glyph: "刃", color: "#fff", power: 10 },
    { name: "皮甲", slot: "armor", kind: "equipment", quality: "white", glyph: "甲", color: "#fff", power: 8 },
    { name: "生命药水", slot: "consumable", kind: "health_potion", quality: "blue", glyph: "药", color: "#fff", weight: 999 }
  ];
  const commonDrops = [{ name: "生命药水", slot: "consumable", kind: "health_potion", quality: "blue", weight: 999 }];
  // 骰子固定为 0.0：不加 forceEquipment 时会抽到池子第一位/药水，加了之后必须是装备。
  for (let i = 0; i < 20; i += 1) {
    const item = rollDropItem({
      source: { name: "灰烬抽取", level: 60, x: 100, y: 100 },
      mapDrops,
      commonDrops,
      random: () => 0,
      now: 1,
      roll: i,
      forceEquipment: true
    });
    assert.equal(isEquipmentDrop(item), true, `第 ${i} 次 forceEquipment 抽到了非装备：${item.name}`);
  }
  const plain = rollDropItem({
    source: { name: "杂兵", level: 1, x: 0, y: 0 },
    mapDrops,
    commonDrops,
    random: () => 0.99,
    now: 2,
    roll: 0
  });
  assert.equal(plain.slot, "consumable", "不传 forceEquipment 时仍走原权重池（对照组）");
});
