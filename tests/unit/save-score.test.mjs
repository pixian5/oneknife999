// 0.11.29 契约：多标签存档守卫的进度评分只数主线通关，深层进度单独计分。
// 背景：persistGame 序列化会剔除历史深层层（只保留当前层），旧评分口径把 abyss-* 的
// completed 也算进 cleared，于是旧档里每多一个「已通关深层层」，远端就凭空高 1e6，
// 进下一层时被判成「其他标签进度更靠前」而拒绝落盘（实测 F90→F91 刷新退回 F90）。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clearedMainMaps, progressScore } from "../../game/src/save-score.js";

const saveSyncSrc = readFileSync(new URL("../../game/src/save-sync.js", import.meta.url), "utf8");

function mainMaps(completed = 100) {
  const mapProgress = {};
  for (let i = 1; i <= completed; i += 1) mapProgress[`stage_${String(i).padStart(3, "0")}`] = { completed: true };
  return mapProgress;
}

function save(overrides = {}) {
  return { player: { level: 41 }, mapProgress: mainMaps(100), abyssBest: 0, abyssFloor: 0, ...overrides };
}

test("深层层不计入主线通关数", () => {
  const withAbyss = save({ mapProgress: { ...mainMaps(100), "abyss-F90": { completed: true }, "abyss-F91": { completed: false } } });
  assert.equal(clearedMainMaps(withAbyss), 100);
  assert.equal(clearedMainMaps(save()), 100);
  assert.equal(clearedMainMaps({}), 0);
});

test("核心回归：F90 已完成 → 进入 F91 后本地分数必须高于旧档，落盘不被拒", () => {
  const remote = save({ mapProgress: { ...mainMaps(100), "abyss-F90": { completed: true } }, abyssBest: 90, abyssFloor: 90 });
  // 序列化后的本地档：历史深层层被剔除，只保留当前层（未完成）
  const local = save({ mapProgress: { ...mainMaps(100), "abyss-F91": { completed: false } }, abyssBest: 91, abyssFloor: 91 });
  assert.ok(progressScore(local) > progressScore(remote), `${progressScore(local)} 应大于 ${progressScore(remote)}`);
});

test("真正更靠后的另一标签仍判为领先（深层最高层优先于当前层）", () => {
  const other = save({ abyssBest: 95, abyssFloor: 95 });
  const me = save({ abyssBest: 92, abyssFloor: 92 });
  assert.ok(progressScore(other) > progressScore(me));
});

test("等级 > 主线通关数 > 深层最高层（当前层不参与）", () => {
  assert.ok(progressScore(save({ player: { level: 42 }, abyssBest: 0 })) > progressScore(save({ player: { level: 41 }, abyssBest: 9999 })));
  assert.ok(progressScore(save({ mapProgress: mainMaps(99) })) > progressScore(save({ mapProgress: mainMaps(98), abyssBest: 999 })));
  assert.ok(progressScore(save({ abyssBest: 2 })) > progressScore(save({ abyssBest: 1, abyssFloor: 999 })));
  // 0.11.317：同最高层下「当前层更深」不算进度——离开深层会把当前层归 0，不能因此判成落后。
  assert.equal(progressScore(save({ abyssBest: 2, abyssFloor: 2 })), progressScore(save({ abyssBest: 2, abyssFloor: 0 })));
});

test("空档/脏数据不抛错，保底按 1 级计分", () => {
  assert.equal(progressScore(null), 1e9);
  assert.equal(progressScore({}), 1e9);
  assert.equal(progressScore({ player: { level: "x" }, mapProgress: null, abyssBest: "y", abyssFloor: -3 }), 1e9);
});

test("save-sync 复用该评分函数，不再自己数 Object.values(completed)", () => {
  assert.match(saveSyncSrc, /import \{ progressScore \} from "\.\/save-score\.js"/);
  assert.doesNotMatch(saveSyncSrc, /Object\.values\(save\?\.mapProgress/);
  assert.doesNotMatch(saveSyncSrc, /Object\.values\(state\.mapProgress/);
});

test("核心回归：离开深层（当前层归 0、最深纪录不变）分数不能下降，否则落盘被拒", () => {
  const inAbyss = save({ abyssBest: 27, abyssFloor: 27 });
  const left = save({ abyssBest: 27, abyssFloor: 0 });
  assert.equal(progressScore(left), progressScore(inAbyss), "离开深层不算进度倒退");
  assert.ok(progressScore(left) >= progressScore(inAbyss));
});
