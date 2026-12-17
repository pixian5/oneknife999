// 0.10.89：法师第 5 技能「炎弹术」配置与键位契约。
import test from "node:test";
import assert from "node:assert/strict";
import mage from "../../game/src/classes/mage.js";
import { DEFAULT_KEYBINDS, KEYBIND_ACTIONS } from "../../game/src/keybinds.js";
import { normalizeSkillSlots } from "../../game/src/runtime.js";

test("法师技能：前 5 槽保持，雷狱进第 6 槽，数值按设计表", () => {
  assert.equal(mage.skills.length, 6, "法师应有 6 个已实现主动技能");
  assert.equal(mage.slotCount, 6, "法师技能栏应有 6 槽");
  const yandan = mage.skills[4];
  assert.equal(yandan.name, "炎弹术");
  assert.equal(yandan.kind, "炎弹");
  assert.equal(yandan.damage, 1.0);
  assert.equal(yandan.cd, 1.2);
  assert.equal(yandan.cost, 8);
  assert.equal(yandan.range, 260);
  assert.match(yandan.desc, /灼烧/);
  const thunder = mage.skills[5];
  assert.equal(thunder.name, "雷狱");
  assert.equal(thunder.kind, "范围");
  assert.equal(thunder.damage, 0.8);
  assert.equal(thunder.cd, 9);
  assert.equal(thunder.cost, 30);
  assert.equal(thunder.range, 150);
  assert.equal(thunder.area, 150);
  assert.equal(thunder.paralyze, true);
  assert.match(thunder.desc, /精英 0\.6 秒/);
  assert.match(thunder.desc, /首领 0\.3 秒/);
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
