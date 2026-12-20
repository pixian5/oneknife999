// 0.10.91：麻痹底层单测。只测纯计时/打断契约，不启动浏览器。
import test from "node:test";
import assert from "node:assert/strict";
import { PARALYSIS_RULES, applyParalysis, isParalyzed, tickParalysis } from "../../game/src/paralysis.js";

test("麻痹：默认 1 秒，打断前摇并留醒来冷却", () => {
  const target = { alive: true, windup: 0.8, windupTotal: 1.2, attackCooldown: 0, moving: true };
  const remaining = applyParalysis(target);
  assert.equal(remaining, PARALYSIS_RULES.defaultDuration);
  assert.equal(target.paralyzedTimer, 1);
  assert.equal(target.windup, 0, "麻痹必须打断当前前摇");
  assert.equal(target.windupTotal, 0);
  assert.ok(target.attackCooldown >= PARALYSIS_RULES.wakeCooldown, "醒来不能同一帧立刻出手");
  assert.equal(target.moving, false);
  assert.equal(isParalyzed(target), true);
});

test("麻痹：重复施加取较长剩余，不叠层；短控制不覆盖长控制来源", () => {
  const target = { alive: true };
  assert.equal(applyParalysis(target, 2, "长控"), 2);
  assert.equal(applyParalysis(target, 0.6, "短控"), 2);
  assert.equal(target.paralyzedSource, "长控");
  assert.equal(applyParalysis(target, 3, "刷新"), 3);
  assert.equal(target.paralyzedSource, "刷新");
});

test("麻痹：非法/零时长不改状态，死亡目标不吃控制", () => {
  const alive = { alive: true, paralyzedTimer: 0 };
  assert.equal(applyParalysis(alive, 0), 0);
  assert.equal(applyParalysis(alive, Number.NaN), 0);
  assert.equal(applyParalysis({ alive: false }, 1), 0);
  assert.equal(applyParalysis(null, 1), 0);
});

test("麻痹：单次控制封顶 10 秒，计时归零清来源", () => {
  const target = { alive: true };
  assert.equal(applyParalysis(target, 999), PARALYSIS_RULES.maxDuration);
  assert.equal(tickParalysis(target, 4), 6);
  assert.equal(isParalyzed(target), true);
  assert.equal(tickParalysis(target, 10), 0);
  assert.equal(isParalyzed(target), false);
  assert.equal(target.paralyzedSource, null);
});
