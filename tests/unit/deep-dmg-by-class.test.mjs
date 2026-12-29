// 0.11.248：深层近战承伤补偿（DEEP_DMG_BY_CLASS）。
// 记这几条是因为它同时管三件事：
// ① 战士深层承伤降到 0.45（归因：死亡 89% 来自首领普攻、boss 桶 74%，近战必须贴身吃每一发）；
// ② 三档各配各的（常规只给战士 0.45；烬火只给战士 0.36；灰烬三职业），别互相串；
// ③ 主线与远程职业必须原样返回，百图校准不能被这次补偿污染。
import test from "node:test";
import assert from "node:assert/strict";
import { DEEP_DMG_BY_CLASS, potionRules } from "../../game/src/endgame.js";

test("战士常规档深层吃到 0.45 承伤系数", () => {
  assert.equal(DEEP_DMG_BY_CLASS.normal.warrior, 0.45);
  assert.equal(potionRules("normal", 100, 10, 320, "warrior", 311).dmg, 0.45);
});

test("远程职业深层承伤恒为 1（补偿只给近战）", () => {
  assert.equal(potionRules("normal", 100, 10, 320, "mage", 311).dmg, 1);
  assert.equal(potionRules("normal", 100, 10, 320, "taoist", 311).dmg, 1);
});

test("烬火近战 0.36、远程 0.6（0.11.442 起，远程不再靠药水上限硬扛）", () => {
  assert.equal(potionRules("ember", 100, 10, 320, "warrior", 311).dmg, 0.36);
  // 0.11.442：烬火远程拿到 0.6 承伤系数，配合本档药水上限（法师 4 / 道士 2）。
  assert.equal(potionRules("ember", 100, 10, 320, "mage", 311).dmg, 0.6);
  assert.equal(potionRules("ember", 100, 10, 320, "taoist", 311).dmg, 0.6);
  assert.equal(potionRules("ember", 100, 10, 320, "mage", 311).cap, 4);
});

test("灰烬三职业都有系数（首领追击抹平射程，没有药水税可收）", () => {
  assert.equal(potionRules("ashen", 100, 10, 320, "warrior", 311).dmg, 0.45);
  // 0.11.442：法师 0.28 → 0.70、道士 0.62 → 1.0。旧值让「最高档」比中间档更软（档位梯度倒挂）；
  // 新值配合「危险区也吃 incomingMult」后，F311–F330 默认与 ENGAGE=0.5 两套口径都单调（ashen > ember > normal）。
  assert.equal(potionRules("ashen", 100, 10, 320, "mage", 311).dmg, 0.7);
  assert.equal(potionRules("ashen", 100, 10, 320, "taoist", 311).dmg, 1.0);
  // 灰烬深层没有 deepCapByClass → 不限携带，难度靠系数而不是药水。
  assert.equal(potionRules("ashen", 100, 10, 320, "mage", 311).cap, -1);
});

test("深层系数不污染主线：主线走 byClass 第三位（0.11.255 起三职业都配了）", () => {
  assert.equal(potionRules("normal", 0, 0, 3, "warrior", 0).dmg, 1);
  // 主线灰烬第 60 关：战士减负 0.85（深层同职业是 0.45，两者互不覆盖）。
  assert.equal(potionRules("ashen", 100, 10, 60, "warrior", 0).dmg, 0.85);
  assert.equal(potionRules("ashen", 100, 10, 60, "mage", 0).dmg, 1.2);
  // 同职业同档，深层仍按 DEEP_DMG_BY_CLASS 取值。
  assert.equal(potionRules("ashen", 100, 10, 60, "warrior", 311).dmg, 0.45);
});
