// 0.10.89：法师第 5 技能「炎弹术」配置与键位契约。
import test from "node:test";
import assert from "node:assert/strict";
import mage from "../../game/src/classes/mage.js";
import { DEFAULT_KEYBINDS, KEYBIND_ACTIONS } from "../../game/src/keybinds.js";
import { normalizeSkillSlots } from "../../game/src/runtime.js";

test("法师炎弹术：追加在第 5 槽，数值按设计表 1.0 倍 / 1.2 秒 / 8 法力", () => {
  assert.equal(mage.skills.length, 5, "法师应有 5 个已实现主动技能");
  assert.equal(mage.slotCount, 6, "法师技能栏应预留 6 槽");
  const skill = mage.skills[4];
  assert.equal(skill.name, "炎弹术");
  assert.equal(skill.kind, "炎弹");
  assert.equal(skill.damage, 1.0);
  assert.equal(skill.cd, 1.2);
  assert.equal(skill.cost, 8);
  assert.equal(skill.range, 260);
  assert.match(skill.desc, /灼烧/);
});

test("第五技能键位：默认 5，且设置面板有对应行", () => {
  assert.equal(DEFAULT_KEYBINDS.skill5, "5");
  assert.equal(DEFAULT_KEYBINDS.skill6, "6", "第六槽也应有独立默认键");
  assert.ok(KEYBIND_ACTIONS.some((entry) => entry.id === "skill5" && entry.label === "技能 5"));
  assert.ok(KEYBIND_ACTIONS.some((entry) => entry.id === "skill6" && entry.label === "技能 6"));
});

test("旧 5 项冷却/等级数组：读档时补到 6 槽，前 5 项不移位", () => {
  assert.deepEqual(normalizeSkillSlots([0, 1, 2, 3, 4], 6), [0, 1, 2, 3, 4, 0]);
  assert.deepEqual(normalizeSkillSlots(undefined, 6), [0, 0, 0, 0, 0, 0]);
});
