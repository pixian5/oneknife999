// 0.11.198 灰烬档第四层差异：后段药水资源收紧（第 51 关起每瓶只回 50%、每关入场最多带 1 瓶）。
// 契约四件事：
//   1. 只有灰烬档带 healMult / potionMax / capFrom，常规 / 烬火档必须不带；
//   2. potionRules 按当前地图 stageNumber 判断：第 50 关及以前不限制，第 51 关起才收紧；
//   3. 未解锁灰烬（abyssBest < 10）时按常规档解析，规则不得生效——否则存档没解锁也能吃到收紧；
//   4. 线上 main.js 的喝药与入场必须真的接到 potionRules 上（只加纯函数不改调用点等于没改）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const { DIFFICULTY_TIERS, potionRules, potionHealPercent, POTION_HEAL_BASE } = await import("../../game/src/endgame.js");

const tier = (id) => DIFFICULTY_TIERS.find((row) => row.id === id);

test("只有灰烬档带后段药水规则字段", () => {
  const ashen = tier("ashen");
  assert.equal(ashen.healMult, 0.23);
  assert.equal(ashen.potionMax, 1);
  assert.equal(ashen.capFrom, 51);
  for (const id of ["normal", "ember"]) {
    const row = tier(id);
    assert.equal(row.healMult, undefined, `${id} 档不该有 healMult`);
    assert.equal(row.potionMax, undefined, `${id} 档不该有 potionMax`);
    assert.equal(row.capFrom, undefined, `${id} 档不该有 capFrom`);
  }
});

test("灰烬档：第 50 关及以前不收紧，第 51 关起限 1 瓶 + 回复 50%", () => {
  // 灰烬档要求百图通关，clearedMaps 恒为 100，门槛只能看 stageNumber。
  assert.deepEqual(potionRules("ashen", 100, 10, 1), { healMult: 1, cap: -1, chase: 0, dmg: 1 });
  assert.deepEqual(potionRules("ashen", 100, 10, 50), { healMult: 1, cap: -1, chase: 0, dmg: 1 }, "第 50 关仍在门槛前");
  assert.deepEqual(potionRules("ashen", 100, 10, 51), { healMult: 0.23, cap: 1, chase: 1.15, dmg: 1 }, "第 51 关必须收紧");
  assert.deepEqual(potionRules("ashen", 100, 10, 100), { healMult: 0.23, cap: 1, chase: 1.15, dmg: 1 });
});

test("常规 / 烬火任何关数都不收紧", () => {
  for (const id of ["normal", "ember"]) {
    for (const stage of [1, 50, 51, 100]) {
      assert.deepEqual(potionRules(id, 100, 99, stage), { healMult: 1, cap: -1, chase: 0, dmg: 1 }, `${id} @ 第 ${stage} 关`);
    }
  }
});

test("灰烬未解锁（深层 < 10）时回退常规，规则不生效", () => {
  assert.deepEqual(potionRules("ashen", 100, 0, 60), { healMult: 1, cap: -1, chase: 0, dmg: 1 });
  assert.deepEqual(potionRules("ashen", 100, 9, 60), { healMult: 1, cap: -1, chase: 0, dmg: 1 });
  assert.deepEqual(potionRules("ashen", 100, 10, 60), { healMult: 0.23, cap: 1, chase: 1.15, dmg: 1 });
});

test("线上喝药与入场都接到 potionRules", () => {
  assert.match(main, /const healMult = potionRules\(/, "喝药回复必须读 potionRules");
  assert.match(main, /maxHp \* POTION_HEAL_BASE \* healMult/, "回复公式必须乘 healMult");
  assert.match(main, /if \(potionRule\.cap >= 0 && \(state\.player\.potion \|\| 0\) > potionRule\.cap\)/, "入场必须按 cap 截断");
});

test("规则不能写回难度档 desc（640×360 面板已顶满，再加一句就会框内滚动）", () => {
  assert.doesNotMatch(tier("ashen").desc, /药水/, "灰烬 desc 里不该再出现药水规则，改用进图 toast + 日志告知");
});

test("potionHealPercent：药水说明/进图提示的回复百分比与实际 healMult 同源", () => {
  assert.equal(POTION_HEAL_BASE, 0.32);
  assert.equal(potionHealPercent(1), 32);
  assert.equal(potionHealPercent(1.0625), 34, "深层实际 34%");
  assert.equal(potionHealPercent(0.7), 22, "灰烬法师 22%");
  assert.equal(potionHealPercent(0.23), 7, "灰烬战士/道士 7%");
  assert.equal(potionHealPercent(undefined), 32, "缺省倍率按基础 32%");
  assert.match(main, /potionHealPercent\(potionRule\.healMult\)/, "灰烬进图提示必须使用同源百分比");
  assert.doesNotMatch(main, /每瓶回复减半/, "灰烬后段已不是减半（法师 70% / 其他 23%），不能再写减半");
  assert.match(
    readFileSync(new URL("../../game/src/render-hud-panels.js", import.meta.url), "utf8"),
    /potionHealPercent\(/,
    "商店药水说明必须使用同源百分比"
  );
});
