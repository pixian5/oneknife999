// 0.11.236 深层药水预算：烬火档深层按职业收携带量（0.11.348 起 法师 4 / 道士 2，战士不限）。
// 契约四件事：
//   1. 烬火档深层（abyssFloor > 0）法师 4 / 道士 2、战士 -1，回复恒 34%（0.11.344 起 healMult 1.0625，基准 32%）；
//   2. 这条上限必须在 capFrom 早退之前生效——烬火 / 常规档没有 capFrom，早退会把整段跳过；
//   3. 灰烬档深层行为逐字不变（cap -1 + 追击 1.15 + 道士承受 ×1.08），常规档深层也不限；
//   4. 线上真的接上了：进图按 cap 削瓶，且深层用独立文案（不能给玩家发「灰烬档」的提示）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const { DIFFICULTY_TIERS, potionRules } = await import("../../game/src/endgame.js");

const tier = (id) => DIFFICULTY_TIERS.find((row) => row.id === id);

test("烬火档深层：法师 4 / 道士 2、战士不限，回复 34%（0.11.344 起，0.11.348 法师 3→4）", () => {
  assert.deepEqual(tier("ember").deepCapByClass, { mage: 4, taoist: 2 });
  // 0.11.442：烬火远程加了承伤系数 0.6（原来只靠药水上限，远程必吃震地追踪，反而比最高档更难）。
  assert.deepEqual(potionRules("ember", 100, 10, 313, "mage", 313), { healMult: 1.0625, cap: 4, chase: 0, dmg: 0.6 });
  assert.deepEqual(potionRules("ember", 100, 10, 313, "taoist", 313), { healMult: 1.0625, cap: 2, chase: 0, dmg: 0.6 });
  // 0.11.249：烬火深层战士另有承伤系数 0.4（死亡 97% 来自首领普攻，见 deep-dmg-by-class 单测）。
  assert.deepEqual(potionRules("ember", 100, 10, 313, "warrior", 313), { healMult: 1.0625, cap: -1, chase: 0, dmg: 0.36 });
});

test("深层上限不看 stageNo：F311 与 F330 一致（capFrom 早退不能吃掉这段）", () => {
  assert.equal(potionRules("ember", 100, 10, 311, "mage", 311).cap, 4);
  assert.equal(potionRules("ember", 100, 10, 330, "mage", 330).cap, 4);
  // 主线（abyssFloor = 0）仍然是完全不限，保护烬火档百图节奏。
  assert.equal(potionRules("ember", 100, 10, 330, "mage").cap, -1);
});

test("灰烬 / 常规档深层的药水与追击口径不变（承伤系数另由 deep-dmg-by-class 看守）", () => {
  // 0.11.249：灰烬深层加了按职业承伤系数（法 / 道 / 战），
  // 但 cap 仍是不限、chase 仍是 1.15 —— 药水口径这一层必须逐字不动。
  // 0.11.442：法师 0.28 → 0.7、道士 0.62 → 1.0（旧值让最高档比中间档更软，档位梯度倒挂）。
  assert.deepEqual(potionRules("ashen", 100, 10, 320, "mage", 320), { healMult: 1.0625, cap: -1, chase: 1.15, dmg: 0.7 });
  assert.deepEqual(potionRules("ashen", 100, 10, 320, "taoist", 320), {
    healMult: 1.0625,
    cap: -1,
    chase: 1.15,
    // 深层系数优先：道士 1.0 已经内含「比战士吃得多」的相对关系，主线 1.08 不再叠加。
    dmg: 1
  });
  assert.deepEqual(potionRules("normal", 100, 10, 320, "mage", 320), { healMult: 1.0625, cap: -1, chase: 0, dmg: 1 });
});

test("线上与模拟器同源接入", () => {
  // 线上：进图按 cap 削瓶，且深层单独一条文案。
  assert.match(main, /const deepCap = \(map\.abyssFloor \|\| 0\) > 0;/);
  assert.match(main, /深层药水预算<\/b>：本层入场最多携带/);
  assert.ok(main.includes("map.abyssFloor || 0"), "进图必须把 abyssFloor 传给 potionRules");
  // 模拟器：深层上限直接取档位规则的 cap（不再只看 potionMax 是否存在）。
  assert.match(sim, /const tierCap = tierRulesFor\(player, stageNo\)\.cap;/);
});
