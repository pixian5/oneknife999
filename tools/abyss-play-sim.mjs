#!/usr/bin/env node
// 0.11.221：深层（abyss-F*）可玩性模拟入口。
//
// 背景：0.11.220 把可玩上限推到 F330，但当时只有 `tools/abyss_stats.mjs` 的「单次承伤」静态表，
// 无法回答「F321–F330 到底能不能通」。本脚本复用 `tests/balance-sim.mjs` 的 simulateMap
// （同一套攻击/承伤/技能/药水/首领阶段状态机），把百图跑完的 41 级玩家接着往深里推。
//
// 用法：
//   DIFFICULTY=ashen TIER_CARRY=100 TIER_SKIP=50 node tools/abyss-play-sim.mjs --from=321 --to=330
//   node tools/abyss-play-sim.mjs --from=321 --to=330 --classes=warrior
//
// 口径说明（与线上一致的部分）：
//   - 深层怪物 = buildAbyssMap 的档位表 × abyssMultipliers(层) × 难度档（模拟器内 TIER_MONSTER_*）；
//   - 首领攻击乘完后过 capAbyssBossAttack（F231+ 上限 1,500），由 balance-sim 的 abyss 分支处理；
//   - 每层清怪需求按线上深层规则取 5 只 + 击破回响。
import { runClass, simulateMap, maxHp } from "../tests/balance-sim.mjs";
import { buildAbyssMap } from "../game/src/maps.js";
import { abyssMultipliers } from "../game/src/endgame.js";

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const FROM = Math.max(1, Math.floor(Number(argValue("from", "321")) || 321));
const TO = Math.max(FROM, Math.floor(Number(argValue("to", "330")) || 330));
const CLASS_IDS = String(argValue("classes", "warrior,mage,taoist"))
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
// 线上深层每层清怪需求（main.js 的深层清层规则）。
const CLEAR_KILLS = 5;

// runClass 会把百图逐关明细全打出来，深层跑批时先把这些噪音静音；
// 只保留本脚本自己的行（用原生的 process.stdout.write）。
const realLog = console.log;
const quiet = () => {
  console.log = () => {};
};
const loud = () => {
  console.log = realLog;
};
const print = (line) => process.stdout.write(`${line}\n`);

print(`[abyss-play-sim] F${FROM}–F${TO} · 职业 ${CLASS_IDS.join("/")} · 每层清怪 ${CLEAR_KILLS} 只 + 回响`);
quiet();
const runners = CLASS_IDS.map((classId) => ({ classId, result: runClass(classId) }));
loud();

for (const { classId, result } of runners) {
  const player = result.player;
  const stats = {
    deaths: 0,
    itemsPicked: 0,
    itemsEquipped: 0,
    enhanceCount: 0,
    stuckMaps: 0,
    goldSpent: 0,
    shieldBlocked: 0,
    dodgeCount: 0
  };
  print(
    `\n===== ${classId} 起点：Lv.${player.level} 生命 ${maxHp(player)} 防御 ${player.defense ?? "-"} 金色 ${Math.round(player.gold)} =====`
  );
  const rows = [];
  for (let floor = FROM; floor <= TO; floor += 1) {
    const map = buildAbyssMap(floor);
    const before = stats.deaths;
    const detail = simulateMap(player, map, { kills: CLEAR_KILLS }, stats, () => {});
    const mult = abyssMultipliers(floor);
    rows.push({
      floor,
      deaths: stats.deaths - before,
      clear: Math.round(detail.clearTime ?? 0),
      boss: Math.round(detail.bossTime ?? 0),
      total: Math.round(detail.totalTime ?? 0),
      hp: maxHp(player),
      weapon: Math.round(detail.weaponPower ?? 0),
      mult: mult.attack
    });
  }
  const totalDeaths = rows.reduce((sum, row) => sum + row.deaths, 0);
  for (const row of rows) {
    print(`F${row.floor} 死${row.deaths} 清${row.clear}s Boss${row.boss}s 总${row.total}s 生命${row.hp} 层倍率${row.mult.toFixed(2)}`);
  }
  print(`${classId}：F${FROM}–F${TO} 累计死亡 ${totalDeaths} 次（每层最多 10 分钟上限）`);
}
