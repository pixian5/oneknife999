// 0.11.220：深层开放边界守卫（F321–F330 已解封）。
// 原因：F321–F330 在 0.10.20 因「默认档 = 一击墙」被封存；0.11.220 补齐逐层档位表后解除封存，
// 可玩上限从 F320 推到 F330。F331 起仍是未设计层，必须继续被闸门挡住。
// 目的：任何一次「上限/封存名单/档位表」的静默改动都要让测试红，逼着改动者同步 README 与文档。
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

test("开放上限推进到 F330，封存名单清空", () => {
  assert.equal(ABYSS_SEALED_LABEL, "实验层·未开放");
  assert.equal(ABYSS_OPEN_MAX_FLOOR, 330, "当前可玩上限必须是 F330");
  assert.deepEqual([...ABYSS_SEALED_FLOORS], [], "F321–F330 已开放，封存名单应为空");
});

test("入口判定：1–330 放行，F331 起与非法层一律拒绝", () => {
  for (const floor of [1, 2, 100, 300, 320, 321, 325, 330]) {
    assert.equal(canEnterAbyssFloor(floor), true, `F${floor} 应允许进入`);
    assert.equal(isAbyssFloorSealed(floor), false, `F${floor} 不应在封存名单`);
  }
  for (const floor of [331, 340, 400, 0, -1, Number.NaN, undefined, null]) {
    assert.equal(canEnterAbyssFloor(floor), false, `非法层 ${String(floor)} 必须拒绝`);
  }
});

test("F321–F330 已挂档位表，回响不再是一击墙；F331 仍是默认档", () => {
  const DEFAULT = JSON.stringify({ hp: 1, attack: 1, defense: 1 });
  for (let floor = 321; floor <= 330; floor += 1) {
    const map = buildAbyssMap(floor);
    assert.notEqual(JSON.stringify(map.normalTuning), DEFAULT, `F${floor} 必须有自己的普通怪档位表`);
    const bossAttack = Math.round(map.boss.attack * abyssMultipliers(floor).attack);
    assert.ok(bossAttack < 1583, `F${floor} 回响攻击 ${bossAttack} 必须低于满血 1,583，解除一击墙`);
    assert.equal(isAbyssBossFloor(floor), floor % 10 === 0, `F${floor} 首领层判定应保持每 10 层一次`);
  }
  assert.equal(JSON.stringify(buildAbyssMap(331).normalTuning), DEFAULT, "F331 是未设计层，必须仍是默认档（由闸门挡住，不允许误开）");
});
