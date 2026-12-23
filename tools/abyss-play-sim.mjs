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
import { runClass, simulateMap, maxHp, setRngSeed } from "../tests/balance-sim.mjs";
import { buildAbyssMap } from "../game/src/maps.js";
import { abyssMultipliers } from "../game/src/endgame.js";
import { addBlessing, drawBlessingChoices, summarizeBlessings } from "../game/src/abyss-blessings.js";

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
// 0.11.222：深层死亡数对随机序列极敏感（同一层一次 54 死、换个种子只 8 死），
// 单 seed 数据不能当结论，必须多种子取均值/区间。
const SEEDS = Math.max(1, Math.min(20, Math.floor(Number(argValue("seeds", "1")) || 1)));
const BASE_SEED = Math.floor(Number(argValue("seed", "20261022")) || 20261022);
const DETAIL = args.includes("--detail");
// 0.11.228：深层祝福（三选一）。线上每 5 层给一次，从 F5 一路累积到当前层；
// 之前模拟器完全没建模，等于拿「零祝福」去测深层，死亡数被系统性高估（上限时 DPS ×2.1、有效生命 ×1.77）。
// 选卡启发式：生存与输出交替（伤害 → 生命 → 冷却 → 技能 → 防御 → 回复 → 其余），
// 用 --run-seed 可换一套抽卡序列；NO_ABYSS_BLESSINGS=1 时退化为零祝福（复现旧口径）。
const RUN_SEED = Math.floor(Number(argValue("run-seed", "20261022")) || 20261022);
const BLESSING_PREFER = ["edge", "tough", "haste", "focus", "iron", "regen", "greed", "insight", "swift", "pouch"];
const NO_BLESSINGS = process.env.NO_ABYSS_BLESSINGS === "1";
const pickBlessing = (blessings, floor) => {
  const choices = drawBlessingChoices({ runSeed: RUN_SEED, floor, blessings });
  if (!choices.length) return blessings;
  const pick = BLESSING_PREFER.find((id) => choices.includes(id)) || choices[0];
  return addBlessing(blessings, pick);
};
// 进 FROM 层之前已经把前面的楼层祝福吃满（线上口径），之后每 5 层再抽一次。
let blessings = [];
if (!NO_BLESSINGS) {
  for (let floor = 5; floor < FROM; floor += 5) blessings = pickBlessing(blessings, floor);
}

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

// 玩家状态深拷贝：模板只读，每次抽样都在副本上跑，避免上一层的死亡/掉落污染下一层。
// （player 是纯数据对象：hero/abilities 都是配置对象，没有函数与循环引用。）
const clonePlayer = (player) => JSON.parse(JSON.stringify(player));
const freshStats = () => ({
  deaths: 0,
  itemsPicked: 0,
  itemsEquipped: 0,
  enhanceCount: 0,
  stuckMaps: 0,
  goldSpent: 0,
  shieldBlocked: 0,
  dodgeCount: 0
});
const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

for (const { classId, result } of runners) {
  const template = clonePlayer(result.player);
  // 0.11.228：把「进 FROM 层前已累积的祝福」挂到模板上，之后每 5 层再补一次。
  let currentBlessings = blessings;
  const offeredFloors = new Set();
  template.abyssStats = summarizeBlessings(currentBlessings);
  print(
    `\n===== ${classId} 起点：Lv.${template.level} 生命 ${maxHp(template)} 防御 ${template.defense ?? "-"} 金色 ${Math.round(template.gold)} · 种子 ${SEEDS} 个 =====`
  );
  const rows = [];
  for (let floor = FROM; floor <= TO; floor += 1) {
    // 每 5 层三选一（线上 floor % 5 === 0 触发）：抽到就先记上，再按新汇总跑这一层。
    if (!NO_BLESSINGS && floor % 5 === 0 && !offeredFloors.has(floor)) {
      offeredFloors.add(floor);
      currentBlessings = pickBlessing(currentBlessings, floor);
      template.abyssStats = summarizeBlessings(currentBlessings);
      print(`  · F${floor} 抽取祝福 → 当前 ${currentBlessings.map((e) => `${e.id}×${e.stacks}`).join(" ")}`);
    }
    const map = buildAbyssMap(floor);
    const mult = abyssMultipliers(floor);
    const samples = [];
    for (let i = 0; i < SEEDS; i += 1) {
      const player = clonePlayer(template);
      setRngSeed(BASE_SEED + floor * 131 + i * 7919);
      const detail = simulateMap(player, map, { kills: CLEAR_KILLS }, freshStats(), () => {});
      const dmg = detail.damage || {};
      samples.push({
        deaths: detail.deaths ?? 0,
        potion: detail.potionUsed ?? 0,
        clear: Math.round(detail.clearTime ?? 0),
        boss: Math.round(detail.bossTime ?? 0),
        total: Math.round(detail.totalTime ?? 0),
        dmgNormal: Math.round(dmg.normal ?? 0),
        dmgBoss: Math.round(dmg.boss ?? 0),
        dmgHazard: Math.round(dmg.hazard ?? 0),
        dmgElite: Math.round(dmg.elite ?? 0),
        hits: Math.round(detail.hits?.total ?? 0),
        // 0.11.223：对首领的实伤 / 命中数，DPS = bossDealt / boss 秒数。
        bossDealt: Math.round(detail.bossDealt ?? 0),
        bossDealtHits: Math.round(detail.bossDealtHits ?? 0),
        bossAttacks: Math.round(detail.bossAttacks ?? 0)
      });
      if (DETAIL) {
        const one = samples[samples.length - 1];
        const kinds = Object.entries(player.byKind || {})
          .map(([kind, slot]) => `${kind} ${Math.round(slot.d)}×${slot.n}`)
          .join(" / ");
        print(
          `  · F${floor} seed#${i} 死${one.deaths} 药${one.potion} 总${one.total}s 伤 普${one.dmgNormal} 回${one.dmgBoss} 危${one.dmgHazard} 精${one.dmgElite} | elapsed=${Math.round(player.elapsed)}s | 对 Boss 按出手：${kinds}`
        );
      }
    }
    const deaths = samples.map((item) => item.deaths);
    rows.push({
      floor,
      avgDeaths: avg(deaths),
      minDeaths: Math.min(...deaths),
      maxDeaths: Math.max(...deaths),
      deathFree: deaths.filter((n) => n === 0).length,
      clear: Math.round(avg(samples.map((item) => item.clear))),
      boss: Math.round(avg(samples.map((item) => item.boss))),
      total: Math.round(avg(samples.map((item) => item.total))),
      potion: avg(samples.map((item) => item.potion)),
      dmgNormal: Math.round(avg(samples.map((item) => item.dmgNormal))),
      dmgBoss: Math.round(avg(samples.map((item) => item.dmgBoss))),
      dmgHazard: Math.round(avg(samples.map((item) => item.dmgHazard))),
      dmgElite: Math.round(avg(samples.map((item) => item.dmgElite))),
      hits: Math.round(avg(samples.map((item) => item.hits))),
      bossDealt: Math.round(avg(samples.map((item) => item.bossDealt))),
      bossDealtHits: Math.round(avg(samples.map((item) => item.bossDealtHits))),
      bossAttacks: Math.round(avg(samples.map((item) => item.bossAttacks))),
      mult: mult.attack
    });
  }
  const totalAvg = rows.reduce((sum, row) => sum + row.avgDeaths, 0);
  print(`层  平均死 区间   零死  清/Boss/总(s)      伤 普/回/危/精        命中  层倍率`);
  for (const row of rows) {
    print(
      `F${row.floor} ${row.avgDeaths.toFixed(1).padStart(5)}  ${String(row.minDeaths)}-${String(row.maxDeaths)}  ` +
        `${row.deathFree}/${SEEDS}  ${String(row.clear).padStart(3)}/${String(row.boss).padStart(3)}/${String(row.total).padStart(3)}  ` +
        `${String(row.dmgNormal).padStart(5)}/${String(row.dmgBoss).padStart(5)}/${String(row.dmgHazard).padStart(5)}/${String(row.dmgElite).padStart(4)}  ` +
        `${String(row.hits).padStart(4)}  ${row.mult.toFixed(2)}  Boss伤${row.bossDealt}(${row.bossDealtHits}击/${row.bossAttacks}手)`
    );
  }
  print(`${classId}：F${FROM}–F${TO} 平均每层死亡 ${(totalAvg / rows.length).toFixed(1)} 次（${SEEDS} 种子均值，单层上限 10 分钟）`);
}
