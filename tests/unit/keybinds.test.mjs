// 纯函数单元测试：键位配置（keybinds.js）。运行方式：npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_KEYBINDS,
  KEYBIND_ACTIONS,
  isBindableKey,
  validateKeybindChange,
  sanitizeKeybinds,
  actionForKey,
  keybinds,
  keyLabel,
  setKeybind,
  resetKeybinds
} from "../../game/src/keybinds.js";
import { reviveExitText } from "../../game/src/death-cause.js";

test("默认键位：普攻为 X，紧邻技能键 1-6", () => {
  assert.equal(DEFAULT_KEYBINDS.attack, "x");
  assert.deepEqual(
    [
      DEFAULT_KEYBINDS.skill1,
      DEFAULT_KEYBINDS.skill2,
      DEFAULT_KEYBINDS.skill3,
      DEFAULT_KEYBINDS.skill4,
      DEFAULT_KEYBINDS.skill5,
      DEFAULT_KEYBINDS.skill6
    ],
    ["1", "2", "3", "4", "5", "6"]
  );
  assert.equal(KEYBIND_ACTIONS.length, Object.keys(DEFAULT_KEYBINDS).length, "设置面板应覆盖全部可改动作");
});

test("isBindableKey：单字母 / 数字 / F1-F12 可绑定，移动键与组合键拒绝", () => {
  assert.equal(isBindableKey("x"), true);
  assert.equal(isBindableKey("7"), true);
  assert.equal(isBindableKey("F12"), true);
  assert.equal(isBindableKey("w"), false, "移动键保留");
  assert.equal(isBindableKey("arrowup"), false);
  assert.equal(isBindableKey("escape"), false);
  assert.equal(isBindableKey("shift+a"), false);
  assert.equal(isBindableKey(""), false);
});

test("validateKeybindChange：拒绝保留键、未知动作与其他动作已占用的键", () => {
  const bindings = { ...DEFAULT_KEYBINDS };
  assert.equal(validateKeybindChange(bindings, "attack", "w").ok, false);
  assert.equal(validateKeybindChange(bindings, "not-exist", "z").ok, false);
  assert.equal(validateKeybindChange(bindings, "attack", "1").error, "该键已被「技能 1」使用");
  assert.deepEqual(validateKeybindChange(bindings, "attack", "Z"), { ok: true, key: "z" });
});

test("sanitizeKeybinds：非法与重复键回退默认，且动作之间不冲突", () => {
  const result = sanitizeKeybinds({ attack: "w", skill1: "2", skill2: "2", potion: "花" });
  assert.equal(result.attack, "x", "保留键回退默认");
  assert.equal(result.skill1, "2", "先出现的合法自定义键保留");
  assert.notEqual(result.skill2, "2", "重复键被改到未被占用的候补键");
  assert.equal(result.potion, "q");
  const used = Object.values(result);
  assert.equal(new Set(used).size, used.length, "规范化后不应存在重复绑定");
});

test("sanitizeKeybinds：空输入得到完整默认键位", () => {
  assert.deepEqual(sanitizeKeybinds(null), { ...DEFAULT_KEYBINDS });
});

test("0.11.532 快捷键：图鉴 B / 设置 O 默认可改键，旧存档缺字段自动补默认值", () => {
  assert.equal(DEFAULT_KEYBINDS.bestiary, "b");
  assert.equal(DEFAULT_KEYBINDS.settings, "o");
  assert.ok(KEYBIND_ACTIONS.some((entry) => entry.id === "bestiary" && entry.label === "怪物图鉴"));
  assert.ok(KEYBIND_ACTIONS.some((entry) => entry.id === "settings" && entry.label === "设置面板"));
  // 旧版保存的键位只有原先 12 个动作：读取后两个新动作应拿到默认 B / O，而不是 undefined。
  const legacy = { ...DEFAULT_KEYBINDS };
  delete legacy.bestiary;
  delete legacy.settings;
  const migrated = sanitizeKeybinds(legacy);
  assert.equal(migrated.bestiary, "b");
  assert.equal(migrated.settings, "o");
  // 老玩家已把 B 绑给别的动作时，新动作自动让位到未占用候补键，不能出现重复绑定。
  const oldPlayer = { ...legacy, attack: "b" };
  const conflicted = sanitizeKeybinds(oldPlayer);
  assert.equal(conflicted.attack, "b", "既有自定义键保留");
  assert.notEqual(conflicted.bestiary, "b", "新动作不得抢占已有键");
  assert.equal(new Set(Object.values(conflicted)).size, KEYBIND_ACTIONS.length, "规范化后不应存在重复绑定");
  // 校验层同样拦住「把设置改到图鉴已占用的 B」这种冲突。
  assert.equal(validateKeybindChange(DEFAULT_KEYBINDS, "settings", "b").ok, false);
});

test("0.11.533 暂停快捷键：默认 P 可改键，旧存档缺字段补 P 且不抢已有键", () => {
  assert.equal(DEFAULT_KEYBINDS.pause, "p");
  assert.ok(KEYBIND_ACTIONS.some((entry) => entry.id === "pause" && entry.label === "暂停 / 继续"));
  // 旧版保存的键位没有 pause：读取后自动补默认 P，而不是 undefined。
  const legacy = { ...DEFAULT_KEYBINDS };
  delete legacy.pause;
  const migrated = sanitizeKeybinds(legacy);
  assert.equal(migrated.pause, "p");
  // 老玩家已把 P 绑给别的动作时，暂停自动让位到未占用候补键，不能出现重复绑定。
  const oldPlayer = { ...legacy, attack: "p" };
  const conflicted = sanitizeKeybinds(oldPlayer);
  assert.equal(conflicted.attack, "p", "既有自定义键保留");
  assert.notEqual(conflicted.pause, "p", "新动作不得抢占已有键");
  assert.equal(new Set(Object.values(conflicted)).size, KEYBIND_ACTIONS.length, "规范化后不应存在重复绑定");
  assert.equal(validateKeybindChange(DEFAULT_KEYBINDS, "pause", "x").ok, false, "已被普攻占用的 X 应拒绝");
  assert.equal(validateKeybindChange(DEFAULT_KEYBINDS, "pause", "escape").ok, false, "Esc 保留键应拒绝");
  resetKeybinds();
  assert.equal(actionForKey("p"), "pause", "默认 P 查表到 pause");
});

test("setKeybind / actionForKey：改键后反向查表立即生效，恢复默认可还原", () => {
  resetKeybinds();
  assert.equal(actionForKey("x"), "attack");
  const changed = setKeybind("attack", "z");
  assert.equal(changed.ok, true);
  assert.equal(keybinds.attack, "z");
  assert.equal(actionForKey("z"), "attack");
  assert.equal(actionForKey("x"), null);
  resetKeybinds();
  assert.equal(keybinds.attack, "x");
  assert.equal(actionForKey("1"), "skill1");
});

test("0.11.534 改键后复活出口提示同步：拾取改绑 G 后「按 F 买药」变「按 G 买药」", () => {
  resetKeybinds();
  try {
    assert.equal(keyLabel("pickup"), "F");
    assert.equal(reviveExitText({ gold: 200 }), "按 F 买药");
    assert.equal(setKeybind("pickup", "g").ok, true);
    assert.equal(keyLabel("pickup"), "G");
    assert.equal(reviveExitText({ gold: 200 }), "按 G 买药");
    assert.equal(reviveExitText({ gold: 0 }), "打怪攒药钱", "买不起药时仍不该催玩家按键");
  } finally {
    resetKeybinds();
  }
  assert.equal(reviveExitText({ gold: 200 }), "按 F 买药", "恢复默认后提示回到 F");
});
