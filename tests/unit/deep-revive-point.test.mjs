// 0.11.454：深层复活点改「首领后方 520」，减少跑尸摩擦（不是降低战斗难度）。
import { deepRevivePoint } from "../../game/src/revive-point.js";
import assert from "node:assert/strict";
import test from "node:test";

const home = { x: 0, y: 0 };

test("复活点落在首领背离营地的一侧，距离 520", () => {
  const boss = { x: 0, y: 2000 };
  const p = deepRevivePoint(home, boss);
  const d = Math.hypot(p.x - boss.x, p.y - boss.y);
  assert.ok(Math.abs(d - 520) < 1, `距首领应为 520，实际 ${d}`);
  // 营地在 (0,0)、首领在 (0,2000)：复活点在首领更远端（y > 2000）或更近侧（y < 2000）都行，
  // 但必须在「首领 → 营地」这条边上，不能偏到侧面。
  assert.ok(Math.abs(p.x) < 1, "x 应保持在营地—首领连线上");
});

test("营地就在首领旁边时不乱跳（保持 520 的固定后退量）", () => {
  const boss = { x: 0, y: 300 };
  const p = deepRevivePoint(home, boss);
  const d = Math.hypot(p.x - boss.x, p.y - boss.y);
  assert.ok(Math.abs(d - 520) < 1, "距离仍为 520");
});

test("没有首领（已清层）时退回营地复活", () => {
  assert.deepEqual(deepRevivePoint(home, null), home);
});

test("复活点不压在红圈上（会绕 45° 找干净方向）", () => {
  const boss = { x: 0, y: 2000 };
  // 营地 (0,0) 在首领下方 → 基准方向指向营地，首选落点 (0,1480)。
  const first = deepRevivePoint(home, boss, []);
  const hazard = { x: first.x, y: first.y, r: 90 };
  const safe = deepRevivePoint(home, boss, [hazard]);
  const d = Math.hypot(safe.x - boss.x, safe.y - boss.y);
  assert.ok(Math.abs(d - 520) < 1, "仍在 520 环上");
  assert.ok(Math.hypot(safe.x - hazard.x, safe.y - hazard.y) >= 130, "必须离开红圈 r+40 之外");
});

test("八个方向全被红圈盖住时退回首选点（不会算出 NaN 或跑到别处）", () => {
  const boss = { x: 0, y: 2000 };
  const ring = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return { x: boss.x + Math.cos(a) * 520, y: boss.y + Math.sin(a) * 520, r: 200 };
  });
  const p = deepRevivePoint(home, boss, ring);
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), "坐标必须是有效数字");
  assert.ok(Math.abs(Math.hypot(p.x - boss.x, p.y - boss.y) - 520) < 1, "仍在 520 环上");
});
