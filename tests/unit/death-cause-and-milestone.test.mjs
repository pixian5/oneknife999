// 0.11.275：死因归并（death-cause.js）与深层里程碑文案（abyss-pace.js announceAbyssMilestone）。
// 为什么单独钉：
//   ① 死因归并现在是**唯一实现**，章末字幕 / 设置面板战绩 / 深层里程碑行三处共用，
//      口径一旦漂移（谁多算一条、谁没 trim），三个界面就会互相打脸；
//   ② 里程碑文案从主包搬到懒包，`spanText`/`paceText` 也一起搬走了，格式化口径必须守住。
import test from "node:test";
import assert from "node:assert/strict";
import { topDeathCause } from "../../game/src/death-cause.js";
import { announceAbyssMilestone, notifyPaceRecord } from "../../game/src/abyss-pace.js";

test("topDeathCause：取出现次数最多的一条；并列时取先出现的（Map 插入序）", () => {
  assert.deepEqual(topDeathCause([{ killer: "中毒" }, { killer: "裂碑领主" }, { killer: "中毒" }]), { label: "中毒", count: 2 });
  assert.deepEqual(topDeathCause([{ killer: "A" }, { killer: "B" }]), { label: "A", count: 1 });
});

test("topDeathCause：空值 / 脏数据不参与计数，全脏时返回 null", () => {
  assert.equal(topDeathCause([]), null);
  assert.equal(topDeathCause(null), null);
  assert.equal(topDeathCause(undefined), null);
  assert.equal(topDeathCause([{ killer: "" }, { killer: "   " }, {}, null]), null);
  assert.deepEqual(topDeathCause([{ killer: " 中毒 " }, { killer: "中毒" }]), { label: "中毒", count: 2 });
});

test("announceAbyssMilestone：日志写清层数、层均与最深纪录；toast 只报层均", () => {
  const logs = [];
  const toasts = [];
  announceAbyssMilestone({
    player: { abyssSec: 1800, abyssFloors: 5, abyssT0: 0 },
    floor: 40,
    ps: 3000,
    best: 41,
    log: (text, kind) => logs.push({ text, kind }),
    toast: (text) => toasts.push(text)
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].kind, "loot");
  assert.match(logs[0].text, /深层里程碑<\/b>：第 40 层首通/);
  assert.match(logs[0].text, /层均 6\.0 分/);
  assert.match(logs[0].text, /本轮 50 分/);
  assert.match(logs[0].text, /最深纪录 41 层/);
  assert.equal(toasts.length, 1);
  assert.match(toasts[0], /^深层里程碑：第 40 层首通 · 层均 6\.0 分$/);
});

test("announceAbyssMilestone：层均不足 90 秒报秒；floor 为 0 时整条不触发", () => {
  const logs = [];
  announceAbyssMilestone({
    player: { abyssSec: 200, abyssFloors: 4, abyssT0: 0 },
    floor: 10,
    ps: 200,
    best: 0,
    log: (text) => logs.push(text)
  });
  assert.match(logs[0], /层均 50 秒/);
  assert.match(logs[0], /最深纪录 10 层/, "best 为 0 时应回落到当前层");
  const silent = [];
  announceAbyssMilestone({ player: {}, floor: 0, ps: 0, best: 0, log: (t) => silent.push(t) });
  assert.equal(silent.length, 0);
});

test("notifyPaceRecord：只在有 prev 时写日志，缺回调不报错", () => {
  const logs = [];
  notifyPaceRecord({ avg: 160, prev: 200, floors: 5 }, (text, kind) => logs.push({ text, kind }));
  assert.equal(logs.length, 1);
  assert.equal(logs[0].kind, "warn");
  assert.match(logs[0].text, /层均新纪录<\/b>：层均 2\.7 分（本趟 5 层，上次 层均 3\.3 分）/);
  assert.doesNotThrow(() => notifyPaceRecord(null, () => {}));
  assert.doesNotThrow(() => notifyPaceRecord({ avg: 160, prev: 200, floors: 5 }, null));
});
