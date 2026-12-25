#!/usr/bin/env node
// 0.11.336：深层「首领战时间预算表」（只读工具，不改任何数值）。
//
// 背景（0.11.335 的分段实测）：F303–F307/ashen/warrior 的 `药清=0.0`、`死清=0.0`
// ——每一瓶药、每一次死都在**首领战段**；首领战 45–51 秒需要灌 9–14 瓶，而携带上限只有 5 瓶。
// 也就是说，深层墙的唯一有效旋钮不是怪池、不是普攻、不是药水数值，而是「首领战有多长」。
//
// 于是重标定必须先有一个只读口径：给定「每秒对首领伤害（DPS）」和「首领战时长预算」，
// 反推每层该有的 `bossTuning[f].hp` 系数，再去动 `game/src/maps.js` 的分段表。
// 本脚本只做这一步换算，不写文件、不改数值，跑多少次都不会影响出包。
//
// 用法：
//   node tools/abyss-boss-seconds.mjs                          # F231–F330，默认 DPS 6500 / 预算 35s
//   node tools/abyss-boss-seconds.mjs --from=295 --to=330
//   node tools/abyss-boss-seconds.mjs --dps=7000 --target=32   # 换参考 DPS 与时长预算
//   node tools/abyss-boss-seconds.mjs --from=303 --to=307 --detail
//
// 输出列：
//   层        层号
//   系数      当前 `bossScale`（= `bossTuning[f].hp ?? 公式默认值`，从实测 HP 反解，只用于对账）
//   表HP      `buildAbyssMap(f).boss.hp`（未乘深渊成长）
//   实体HP    表HP × `abyssMultipliers(f).hp`
//   秒@DPS    实体HP / DPS —— 当前配置下首领战的理论时长
//   建议系数  把时长压到预算所需的新 `bossTuning[f].hp`
//   表攻/实体攻  `boss.attack` 表值与乘完成长、并过 `ABYSS_BOSS_ATTACK_CAP` 后的实体值
//
// 口径提醒（踩过的坑）：
//   1. `表攻` 不是玩家承伤。玩家实际每击承伤还要过 `computeIncomingDamage` 的职业倍率与
//      `capDeepHit`（`DEEP_HIT_CAP = 0.3`），且 F231 起 `ABYSS_BOSS_ATTACK_CAP = 1500` 已经在生效前压顶。
//   2. `秒@DPS` 里的 DPS 是**净对首领伤害**（已扣首领防御、已含暴击与技能），
//      取自 `node tools/abyss-play-sim.mjs --detail` 的 `打首领 / 首领战时长`，不要拿普攻面板反推。
//   3. 本脚本**不做全局系数**（例如「整段 ×0.75」）。历史教训：全局系数会一次性推翻
//      `tests/unit/abyss-terrain.test.mjs` 里 39 条逐层钉死的回响 HP 断言，等于把标定整批作废；
//      正确做法是逐层写 `bossTuning[f].hp`，让每层可单独归因。
import { buildAbyssMap } from "../game/src/maps.js";
import { abyssMultipliers, ABYSS_BOSS_ATTACK_CAP } from "../game/src/endgame.js";

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const from = Math.max(1, Math.floor(Number(argValue("from", 231)) || 231));
const to = Math.max(from, Math.floor(Number(argValue("to", 330)) || 330));
const dps = Math.max(1, Number(argValue("dps", 6500)) || 6500);
const target = Math.max(1, Number(argValue("target", 35)) || 35);
const detail = args.includes("--detail");

const CHAPTER_COUNT = 10;
// 与 maps.js 内 anchored(3000, 67.5) 同源：锚点 = 主题章首张生成图（chapterIndex*10+5）。
const bossBaseHp = (floor) => {
  const chapterIndex = (floor - 1) % CHAPTER_COUNT;
  const baseStage = chapterIndex * 10 + 5;
  return Math.round(3000 + (baseStage - 4) * 67.5);
};
const attackCapFrom = 231;
const pad = (value, width) => String(value).padStart(width);
const padEnd = (value, width) => String(value).padEnd(width);

const rows = [];
for (let floor = from; floor <= to; floor += 1) {
  const map = buildAbyssMap(floor);
  const mult = abyssMultipliers(floor);
  const tableHp = map.boss.hp;
  const tableAttack = map.boss.attack;
  const entityHp = Math.round(tableHp * mult.hp);
  const entityAttack = Math.min(Math.round(tableAttack * mult.attack), floor >= attackCapFrom ? ABYSS_BOSS_ATTACK_CAP : Infinity);
  const base = bossBaseHp(floor);
  const currentScale = tableHp / base;
  const seconds = entityHp / dps;
  // 目标：实体HP 压到 target*dps，再除回深渊成长与本章表底，即得到应写入的 bossTuning[f].hp。
  const wantEntityHp = target * dps;
  const wantTableHp = Math.round(wantEntityHp / mult.hp);
  const wantScale = wantTableHp / base;
  rows.push({
    floor,
    currentScale,
    tableHp,
    entityHp,
    seconds,
    wantTableHp,
    wantScale,
    tableAttack,
    entityAttack,
    overBudget: seconds > target
  });
}

const showAll = detail || rows.length <= 60;
const header = [
  padEnd("层", 5),
  pad("系数", 7),
  pad("表HP", 9),
  pad("实体HP", 10),
  pad("秒@DPS", 8),
  pad("建议系数", 9),
  pad("建议表HP", 10),
  pad("表攻", 6),
  pad("实体攻", 7),
  "  标记"
].join("");
console.log(
  `[boss-seconds] F${from}–F${to} · 参考 DPS ${dps} · 时长预算 ${target}s · 攻击上限 F${attackCapFrom}+ = ${ABYSS_BOSS_ATTACK_CAP}`
);
console.log(header);
for (const row of rows) {
  if (!showAll && !row.overBudget) continue;
  const flag = row.overBudget ? `超预算 ${(row.seconds / target).toFixed(2)}×` : "OK";
  console.log(
    [
      padEnd(`F${row.floor}`, 5),
      pad(row.currentScale.toFixed(2), 7),
      pad(row.tableHp, 9),
      pad(row.entityHp, 10),
      pad(row.seconds.toFixed(1), 8),
      pad(row.wantScale.toFixed(3), 9),
      pad(row.wantTableHp, 10),
      pad(row.tableAttack, 6),
      pad(row.entityAttack, 7),
      `  ${flag}`
    ].join("")
  );
}

const over = rows.filter((row) => row.overBudget);
const avgSeconds = rows.reduce((sum, row) => sum + row.seconds, 0) / rows.length;
const worst = rows.reduce((a, b) => (b.seconds > a.seconds ? b : a));
console.log("");
console.log(
  `[boss-seconds] 区间平均 ${avgSeconds.toFixed(1)}s · 最长 F${worst.floor} ${worst.seconds.toFixed(1)}s · 超预算 ${over.length}/${rows.length} 层`
);
if (over.length) {
  const ratioLo = Math.min(...over.map((row) => row.wantScale));
  const ratioHi = Math.max(...over.map((row) => row.wantScale));
  console.log(
    `[boss-seconds] 若只压超预算层，建议系数区间 ${ratioLo.toFixed(3)}–${ratioHi.toFixed(3)}（逐层写 bossTuning[f].hp，不要用全局系数）`
  );
}
if (!showAll) console.log("[boss-seconds] 仅列出超预算层；要看全部请加 --detail");
