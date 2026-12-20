// 0.10.20：F321–F330 实验层封存守卫。
// 目的：这两件事任何一个被静默改掉都要让测试红，逼着改动者显式更新封存名单与 README。
import test from "node:test";
import assert from "node:assert/strict";
import {
  ABYSS_OPEN_MAX_FLOOR,
  ABYSS_SEALED_FLOORS,
  ABYSS_SEALED_LABEL,
  isAbyssFloorSealed,
  canEnterAbyssFloor,
  isAbyssBossFloor,
  abyssMultipliers
} from "../../game/src/endgame.js";
import { buildAbyssMap } from "../../game/src/maps.js";

test("F321–F330 封存名单完整且连续", () => {
  assert.equal(ABYSS_SEALED_LABEL, "实验层·未开放");
  assert.equal(ABYSS_OPEN_MAX_FLOOR, 320, "当前可玩上限必须是 F320");
  assert.deepEqual(
    [...ABYSS_SEALED_FLOORS],
    Array.from({ length: 10 }, (_, i) => 321 + i),
    "封存名单必须是 F321–F330"
  );
});

test("入口判定：1–320 放行，F321 起与非法层一律拒绝", () => {
  for (const floor of [1, 2, 100, 300, 319, 320]) {
    assert.equal(canEnterAbyssFloor(floor), true, `F${floor} 应允许进入`);
    assert.equal(isAbyssFloorSealed(floor), false, `F${floor} 不应在封存名单`);
  }
  for (let floor = 321; floor <= 330; floor += 1) {
    assert.equal(canEnterAbyssFloor(floor), false, `F${floor} 是实验层，必须拒绝`);
    assert.equal(isAbyssFloorSealed(floor), true, `F${floor} 必须在封存名单`);
  }
  for (const floor of [331, 400, 0, -1, Number.NaN, undefined, null]) {
    assert.equal(canEnterAbyssFloor(floor), false, `非法层 ${String(floor)} 必须拒绝`);
  }
});

test("F321–F330 没有档位表：仍是默认档，回响单次承伤超过满血（一击墙）", () => {
  // 满血 1,583 是当前深层的定版血量；默认档回响攻击 1,713，单次承伤 1,578 × 0.9 上限口径之外，
  // 这里用「攻击 ≥ 满血」表达不可玩，防止有人补表后忘了解封。
  for (let floor = 321; floor <= 330; floor += 1) {
    const map = buildAbyssMap(floor);
    assert.deepEqual(map.normalTuning, { hp: 1, attack: 1, defense: 1 }, `F${floor} 普通怪不应有档位表`);
    // 回响档位缺省时不挂字段（undefined），挂了就必须是 1/1/1，不能有真实档位。
    assert.ok(
      map.bossTuning === undefined || JSON.stringify(map.bossTuning) === JSON.stringify({ hp: 1, attack: 1, defense: 1 }),
      `F${floor} 回响不应有档位表，实际 ${JSON.stringify(map.bossTuning)}`
    );
    const bossAttack = Math.round(map.boss.attack * abyssMultipliers(floor).attack);
    assert.ok(bossAttack >= 1583, `F${floor} 未调档时攻击 ${bossAttack} 应仍是一击墙；若这里变红，说明有人补了表，需同步解封与文档`);
    assert.equal(isAbyssBossFloor(floor), floor % 10 === 0, `F${floor} 首领层判定应保持每 10 层一次`);
  }
});
