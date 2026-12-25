#!/usr/bin/env node
// 0.11.333：深层「怪池功率预算表」。
//
// 背景（0.11.331 的结论）：深层死亡不是按层号分布的，而是被**同层出场怪组合**决定的抽签
// ——同一层 `buildAbyssMap(f)` 从主题章 9 种怪里挑 5~7 种，而每种怪的攻/血档位由它在章内的
// **原始索引** typeIndex 决定（attack = 70 + typeIndex*2.785，hp = 480 + typeIndex*17.5），
// 于是「挑到哪 5~7 种」直接决定该层均值功率：全是高索引怪，整层硬一档；全是低索引怪，整层软一档。
// 实测层间摆动 1.35×（等效池索引 12.0–16.3 处仍在摆），而层数倍率每层只涨 1.2%
// ——抽签噪声远大于设计成长，这才是「某些层莫名必死」的根因。
//
// 本脚本不做任何改动，只把「每层抽到了什么、池功率多少、普通怪最大攻击离两击必死线还有多远」
// 摊成预算表，给「怪池功率归一化」定口径：先看清分布，再决定怎么固定功率。
//
// 用法：
//   node tools/abyss-power-table.mjs                     # F1–F330 汇总 + 越线/极端池清单
//   node tools/abyss-power-table.mjs --from=295 --to=330 # 某段逐层明细（≤60 层自动明细）
//   node tools/abyss-power-table.mjs --detail            # 全量逐层明细（330 行）
//
// 输出列：
//   层  出怪  池和  池均值  深渊怪   普攻 min–max   普血 min–max   回响攻/血   标记
// 「池和 / 池均值」= 出场普通怪 typeIndex 的和/均值（章内中位是 4.00，越大越硬），**这是归一化要固定的量**；
// 「普攻/普血」= 已乘该层 normalTuning 与章基础档的实体值；
// 标记：`攻!` 普通怪最大攻击 > 791（满血 1,583 的两击必死线）、`池高` / `池低` 池均值偏离 4.0 超过 0.75。
import { buildAbyssMap, CHAPTERS } from "../game/src/maps.js";
import { abyssMultipliers } from "../game/src/endgame.js";

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const FROM = Math.max(1, Math.floor(Number(argValue("from", "1")) || 1));
const TO = Math.max(FROM, Math.floor(Number(argValue("to", "330")) || 330));
const DETAIL = args.includes("--detail");
// 满血玩家 1,583 血：单次 ≥792 就是两击必死（线上 F300+ 的通用红线，历史 tuning 都按它收口）。
const ATTACK_DEATH_LINE = 791;
const POOL_BAND = 0.75;

// 从 monsterTypes 的名字反查章内原始索引（buildAbyssMap 会加章前缀，深渊化再加「深渊」前缀）。
// 注意：章内本来就有以章名前缀开头的怪（如「幽冥」章的「幽冥骑士」），不能一律砍前缀，
// 否则会砍成「骑士」查不到 —— 先直查，砍不到再砍章名前缀。
const indexOfName = (chapter, rawName) => {
  const bare = rawName.startsWith("深渊") ? rawName.slice(2) : rawName;
  const direct = chapter.monsters.indexOf(bare);
  if (direct >= 0) return direct;
  return bare.startsWith(chapter.short) ? chapter.monsters.indexOf(bare.slice(chapter.short.length)) : -1;
};

const rows = [];
for (let f = FROM; f <= TO; f += 1) {
  const chapter = CHAPTERS[(f - 1) % CHAPTERS.length];
  const map = buildAbyssMap(f);
  const types = map.monsterTypes;
  const normal = types.filter((type) => !type.deepTuned);
  const deep = types.filter((type) => type.deepTuned);
  const normalIdx = normal.map((type) => indexOfName(chapter, type.name));
  const sum = normalIdx.reduce((acc, idx) => acc + idx, 0);
  const mean = normalIdx.length ? sum / normalIdx.length : 0;
  // 实体攻击 = 档位表值 × 层数倍率（abyssMultipliers），这才是玩家挨的那一下。
  const entityAttack = abyssMultipliers(f).attack;
  const normalAttacks = normal.map((type) => Math.round(type.attack * entityAttack));
  const normalHps = normal.map((type) => type.hp);
  const maxNormalAttack = normalAttacks.length ? Math.max(...normalAttacks) : 0;
  const boss = map.boss || {};
  const flags = [];
  if (normalIdx.some((idx) => idx < 0)) flags.push("解析!");
  if (maxNormalAttack > ATTACK_DEATH_LINE) flags.push("攻!");
  if (mean - 4 > POOL_BAND) flags.push("池高");
  if (4 - mean > POOL_BAND) flags.push("池低");
  rows.push({
    f,
    count: types.length,
    sum,
    mean,
    normalIdx,
    normalAttacks,
    normalHps,
    maxNormalAttack,
    deep: deep.length,
    bossAttack: boss.attack || 0,
    bossHp: boss.hp || 0,
    flags
  });
}

const print = (row) =>
  console.log(
    [
      String(row.f).padStart(4),
      String(row.count).padStart(4),
      String(row.sum).padStart(4),
      row.mean.toFixed(2).padStart(6),
      String(row.deep).padStart(6),
      `${Math.min(...row.normalAttacks)}–${row.maxNormalAttack}`.padStart(12),
      `${Math.min(...row.normalHps)}–${Math.max(...row.normalHps)}`.padStart(15),
      `${Math.min(...row.normalAttacks)}–${row.maxNormalAttack}`.padStart(13),
      `${row.bossAttack}/${row.bossHp}`.padStart(13),
      row.flags.join(",")
    ].join("  ")
  );

if (DETAIL || TO - FROM <= 60) {
  console.log("  层  出怪  池和  池均值  深渊怪   档位攻 min–max    档位血 min–max    实体普攻   回响攻/血     标记");
  rows.forEach(print);
}

const means = rows.map((row) => row.mean);
const min = Math.min(...means);
const max = Math.max(...means);
const mean = means.reduce((sum, v) => sum + v, 0) / means.length;
const sd = Math.sqrt(means.reduce((sum, v) => sum + (v - mean) ** 2, 0) / means.length);
const maxAttacks = rows.map((row) => row.maxNormalAttack);
console.log("");
console.log(`[power] 层段 F${FROM}–F${TO}，共 ${rows.length} 层（只读预算表，不改任何数值）`);
console.log(
  `[power] 池均值（等效档位）：均值 ${mean.toFixed(2)}、标准差 ${sd.toFixed(2)}、区间 ${min.toFixed(2)}–${max.toFixed(2)}（4.00 = 章内中位）`
);
console.log(
  `[power] 层间池功率摆动 ${(max / Math.max(0.01, min)).toFixed(2)}×，普通怪最大攻击 ${Math.min(...maxAttacks)}–${Math.max(...maxAttacks)}`
);
const overLine = rows.filter((row) => row.maxNormalAttack > ATTACK_DEATH_LINE);
const unparsed = rows.filter((row) => row.flags.includes("解析!"));
const high = rows.filter((row) => row.flags.includes("池高"));
const low = rows.filter((row) => row.flags.includes("池低"));
console.log(
  `[power] 普通怪越过两击必死线（>${ATTACK_DEATH_LINE}）的层：${overLine.length} 层 ${overLine.map((row) => `F${row.f}(${row.maxNormalAttack})`).join(" ")}`
);
console.log(`[power] 池高（均值 > ${(4 + POOL_BAND).toFixed(2)}）：${high.length} 层 ${high.map((row) => row.f).join(" ")}`);
console.log(`[power] 池低（均值 < ${(4 - POOL_BAND).toFixed(2)}）：${low.length} 层 ${low.map((row) => row.f).join(" ")}`);
if (unparsed.length) console.log(`[power] 名字解析失败的层（工具问题，不是游戏问题）：${unparsed.map((row) => row.f).join(" ")}`);
