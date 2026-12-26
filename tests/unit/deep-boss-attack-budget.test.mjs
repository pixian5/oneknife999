// 0.11.340 首领「承伤池预算」契约（attack 轴，第一次动这条轴）
//
// 背景：0.11.336/337 只按「时长预算」改过 bossTuning.hp，attack 一直走默认档
// （整十层 0.85 / 其他 0.65）。工具 0.11.339 加了 `池`、0.11.340 加了 `首池`
// （首领段承伤 ÷ 本层最大生命）后，F240–F330/8 种子基线显示首池中位 1.4，
// 而 F240/F249/F250/F259 是 4.7/3.3/4.7/2.6 且死亡 100% —— 说明这几层不是血量问题，
// 是攻击轴从没标定过。这里锁三件事：
//   ① F231–F270 必须存在 attack 轴的表，且四层系数被压到 ≤0.5（防止被后续轮次改回默认）；
//   ② 两张新表只能挂在查询链尾部（更低优先），不能盖掉 271+ 已经精细标定过的层；
//   ③ 工具输出必须继续带 `首池` 列，否则本轮结论无法复算。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { buildAbyssMap } from "../../game/src/maps.js";

const maps = readFileSync(new URL("../../game/src/maps.js", import.meta.url), "utf8");
const tool = readFileSync(new URL("../../tools/abyss-play-sim.mjs", import.meta.url), "utf8");

// 本轮按「首池 ≈2.0」反算出来的四层（迭代两轮后的最终值）。
const RETUNED = [
  [240, 0.28],
  // 0.11.353：0.3 → 0.26。词缀按层放大后 F249 成为全段第二高承伤尖峰，软化它才拿到无墙九格。
  [249, 0.26],
  [250, 0.22],
  [259, 0.42]
];

test("F231–F270 存在 attack 轴标定表，四层系数都压在默认档之下", () => {
  assert.match(maps, /const bossTuning231to240 = \{/, "F231–F240 段必须有自己的首领 attack 表");
  assert.match(maps, /const bossTuning241to270 = \{/, "F241–F270 段必须有自己的首领 attack 表");
  for (const [floor, scale] of RETUNED) {
    const table = floor <= 240 ? "bossTuning231to240" : "bossTuning241to270";
    assert.match(
      maps,
      new RegExp(`${table.replace(/[0-9]/g, (d) => d)}[\\s\\S]{0,900}?${floor}: \\{ attack: ${scale} \\}`),
      `F${floor} 的 attack 必须仍是 ${scale}（本轮实测值，改了就重跑 baseline）`
    );
    assert.ok(scale <= 0.5, `F${floor} 的 attack 系数 ${scale} 必须显著低于默认档 0.65/0.85`);
  }
});

test("两张新表挂在查询链尾部：不能盖掉 271+ 已精细标定的层", () => {
  const chainOrder = [
    "bossTuning321to330",
    "bossTuning311to320",
    "bossTuning301to310",
    "bossTuning291to300",
    "bossTuning281to290",
    "bossTuning271to280",
    "bossTuning241to270",
    "bossTuning231to240"
  ];
  let last = -1;
  for (const name of chainOrder) {
    const at = maps.indexOf(`${name}[f]`);
    assert.ok(at > last, `${name} 在 bossTuning 查询链里的位置被改乱了`);
    last = at;
  }
});

test("四层实体首领攻击确实落到表里（不是写了表但没接上）", () => {
  for (const [floor] of RETUNED) {
    const map = buildAbyssMap(floor);
    const neighbors = [floor - 1, floor + 1].filter((f) => f > 0 && f <= 330);
    const neighborMax = Math.max(...neighbors.map((f) => buildAbyssMap(f).boss.attack));
    // 削过 attack 的层不该再比相邻层高（相邻层走的是默认档，指数曲线本身近似线性）。
    assert.ok(map.boss.attack <= neighborMax, `F${floor} 实体首领攻击 ${map.boss.attack} 仍高于相邻层的 ${neighborMax}，说明表没接上`);
  }
});

test("工具输出保留 `首池` 列，表头与行同源", () => {
  assert.match(tool, /首池/, "工具表头必须带 `首池`（首领段承伤 ÷ 本层最大生命）");
  assert.match(tool, /bossPool/, "行数据必须有 bossPool 字段，否则表头是死字");
  assert.match(tool, /item\.dmgBoss\s*\/\s*item\.maxHp/, "bossPool 必须由 dmgBoss/maxHp 算出，不能手工换算");
});

test("0.11.342：F255 也补了 attack 标定（唯一残留墙，供需正好打平层）", () => {
  // F255 的反伤被 0.11.341 的每秒上限压下去后，剩下的是「供给 3.2 池 = 需求 3.2 池」的平衡层，
  // 回响段 3,891（1.95 池）是最大单项，压到 0.55 后死亡 100%→75%。再往下压是过度削首领（0.45 时死%不变），
  // 所以这里锁住「必须仍然是 0.55 且不得低于 0.5」——低于 0.5 说明有人又开始盲削。
  assert.match(maps, /255: \{ attack: 0\.55 \}/, "F255 的 attack 必须仍是 0.55");
  const map = buildAbyssMap(255);
  assert.ok(map.boss.attack > 0, "F255 实体首领攻击必须存在");
  const f254 = buildAbyssMap(254).boss.attack;
  assert.ok(map.boss.attack < f254, `F255(${map.boss.attack}) 应低于相邻 F254(${f254})，否则表没接上`);
});
