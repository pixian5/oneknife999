// 0.11.272：深层层均历史最好（recordAbyssPace）。
// 口径三条必须在单测里钉死，否则表现层改了数字也没人发现：
//   ① 本趟已清 <5 层一律不记录（3 层样本太短，首层 30 秒就能造出假纪录）
//   ② 第一次记录只写字段，返回 {prev:0}（main.js 据此不弹「新纪录」）
//   ③ 不比已有纪录更快时不覆盖，返回 null
import test from "node:test";
import assert from "node:assert/strict";
import { ABYSS_PACE_MIN_FLOORS, recordAbyssPace } from "../../game/src/abyss-pace.js";

const player = (floors, sec, extra = {}) => ({ abyssFloors: floors, abyssSec: sec, ...extra });

test("层数不足 5 层不记录（短行程层均没有参考价值）", () => {
  for (const floors of [0, 1, 3, 4]) {
    const p = player(floors, 100 * Math.max(1, floors));
    assert.equal(recordAbyssPace(p), null, `${floors} 层不该记录`);
    assert.equal(p.bestPaceSec, undefined, `${floors} 层不该写 bestPaceSec`);
  }
  assert.equal(ABYSS_PACE_MIN_FLOORS, 5);
});

test("首次记录写入 bestPaceSec / bestPaceFloors，且 prev 为 0", () => {
  const p = player(10, 2500);
  assert.deepEqual(recordAbyssPace(p), { avg: 250, prev: 0, floors: 10 });
  assert.equal(p.bestPaceSec, 250);
  assert.equal(p.bestPaceFloors, 10);
});

test("更快才覆盖：慢于纪录返回 null 且不改字段", () => {
  const p = player(10, 3000, { bestPaceSec: 250, bestPaceFloors: 10 });
  assert.equal(recordAbyssPace(p), null, "300 秒/层 慢于 250，不该覆盖");
  assert.equal(p.bestPaceSec, 250);
  assert.equal(p.bestPaceFloors, 10);
});

test("更快时覆盖并带回原纪录，供「新纪录」提示", () => {
  const p = player(20, 3000, { bestPaceSec: 250, bestPaceFloors: 10 });
  assert.deepEqual(recordAbyssPace(p), { avg: 150, prev: 250, floors: 20 });
  assert.equal(p.bestPaceSec, 150);
  assert.equal(p.bestPaceFloors, 20);
});

test("耗时 0 或脏数据不记录（避免 0 秒/层把纪录锁死）", () => {
  for (const sec of [0, -5, Number.NaN]) {
    const p = player(10, sec);
    assert.equal(recordAbyssPace(p), null, `sec=${sec} 不该记录`);
    assert.equal(p.bestPaceSec, undefined);
  }
  assert.equal(recordAbyssPace(null), null, "player 缺失时返回 null");
});
