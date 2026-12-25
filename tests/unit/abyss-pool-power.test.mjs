// 0.11.333 怪池功率归一化（只削峰）契约。
//
// 背景：深层每层从主题章 9 种怪里取 5~7 种，怪档位由章内原始索引决定，因此
// 「出场组合的索引和」= 该层池功率。纯随机时它会在中位上下乱跳（层间 2.5×），
// 抽到全高索引怪的那层就是 0.11.331 量到的「必死层」（F305 warrior/mage/taoist 全 100%）。
// 本轮把「高于中位」的组合改写成中位档组合，且保证只降不升。
//
// 这里守四件事：
//   1) 每层仍是 5~7 种、不重复、全部来自本章怪池（结构不变）；
//   2) 非深渊层的池和不得超过中位（削峰生效）；
//   3) F305 这个历史必死层：普通怪实体攻击回到 791 两击必死线以内；
//   4) 同层两次构建结果一致（可复现），且池和分布不再出现「中位以上」的极端（非深渊层）。
import test from "node:test";
import assert from "node:assert/strict";
import { buildAbyssMap, CHAPTERS } from "../../game/src/maps.js";
import { abyssMultipliers } from "../../game/src/endgame.js";

const indexOfName = (chapter, rawName) => {
  const bare = rawName.startsWith("深渊") ? rawName.slice(2) : rawName;
  const direct = chapter.monsters.indexOf(bare);
  if (direct >= 0) return direct;
  return bare.startsWith(chapter.short) ? chapter.monsters.indexOf(bare.slice(chapter.short.length)) : -1;
};

test("怪池归一化：结构不变（5~7 种、不重复、来自本章）", () => {
  for (let f = 1; f <= 330; f += 1) {
    const chapter = CHAPTERS[(f - 1) % CHAPTERS.length];
    const types = buildAbyssMap(f).monsterTypes;
    const names = types.map((type) => type.name);
    assert.equal(new Set(names).size, names.length, `F${f} 出场怪不得重复`);
    assert.ok(types.length >= 5 && types.length <= 9, `F${f} 出场怪数量应在 5~9（5~7 普通 + 最多 2 深渊）`);
    for (const type of types) {
      assert.ok(indexOfName(chapter, type.name) >= 0, `F${f} 的 ${type.name} 必须来自本章 ${chapter.short}`);
    }
  }
});

test("怪池归一化：非深渊层的池和不超过章内中位（削峰生效）", () => {
  const over = [];
  for (let f = 1; f <= 330; f += 1) {
    if (f % 3 === 0) continue; // 出深渊化怪的层不动（深渊怪取自 leftovers，耦合见 maps.js 注释）
    const chapter = CHAPTERS[(f - 1) % CHAPTERS.length];
    const normal = buildAbyssMap(f).monsterTypes.filter((type) => !type.deepTuned);
    const sum = normal.reduce((acc, type) => acc + indexOfName(chapter, type.name), 0);
    const target = ((chapter.monsters.length - 1) / 2) * normal.length;
    if (sum > target) over.push(`F${f}(${sum}>${target})`);
  }
  assert.deepEqual(over, [], `这些层仍抽到中位以上的怪组合：${over.join(" ")}`);
});

test("怪池归一化：F305 这个历史必死层回到两击必死线以内", () => {
  const map = buildAbyssMap(305);
  const normalAttack = map.monsterTypes
    .filter((type) => !type.deepTuned)
    .map((type) => Math.round(type.attack * abyssMultipliers(305).attack));
  assert.ok(
    Math.max(...normalAttack) <= 791,
    `F305 普通怪实体攻击上限 ${Math.max(...normalAttack)} 必须 ≤ 791（0.11.331 实测该层三职业 100% 必死）`
  );
});

test("怪池归一化：同层可复现", () => {
  for (const f of [1, 99, 126, 252, 305, 330]) {
    const a = buildAbyssMap(f).monsterTypes.map((type) => type.name);
    const b = buildAbyssMap(f).monsterTypes.map((type) => type.name);
    assert.deepEqual(a, b, `F${f} 同层两次构建出场怪必须一致`);
  }
});
