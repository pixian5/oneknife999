#!/usr/bin/env node
// 0.11.221：深层（abyss-F*）可玩性模拟入口。
//
// 背景：0.11.220 把可玩上限推到 F330，但当时只有 `tools/abyss_stats.mjs` 的「单次承伤」静态表，
// 无法回答「F321–F330 到底能不能通」。本脚本复用 `tests/balance-sim.mjs` 的 simulateMap
// （同一套攻击/承伤/技能/药水/首领阶段状态机），把百图跑完的 41 级玩家接着往深里推。
//
// 用法：
//   node tools/abyss-play-sim.mjs --from=311 --to=330 --tier=ashen --classes=warrior   ← 0.11.249 起
//   DIFFICULTY=ashen TIER_CARRY=100 TIER_SKIP=50 node tools/abyss-play-sim.mjs --from=321 --to=330
//   node tools/abyss-play-sim.mjs --from=321 --to=330 --classes=warrior
//
// 口径说明（与线上一致的部分）：
//   - 深层怪物 = buildAbyssMap 的档位表 × abyssMultipliers(层) × 难度档（模拟器内 TIER_MONSTER_*）；
//   - 首领攻击乘完后过 capAbyssBossAttack（F231+ 上限 1,500），由 balance-sim 的 abyss 分支处理；
//   - 每层清怪需求按线上深层规则取 5 只 + 击破回响。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// 仓库根：按本文件位置推导，禁止用工作目录当仓库根（从子目录跑会读错文件，单测 775 有守卫）。
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
import { buildAbyssMap } from "../game/src/maps.js";
import { abyssMultipliers } from "../game/src/endgame.js";
import { addBlessing, drawBlessingChoices, summarizeBlessings } from "../game/src/abyss-blessings.js";
import { effectiveItemPower } from "../game/src/config.js";

// 0.11.242：DETAIL 模式下打印当前装备总战力（跨层携带后这一列是「越来越肥」的唯一证据）。
const gearPower = (player) =>
  Math.round(Object.values(player.equipment || {}).reduce((sum, item) => (item ? sum + effectiveItemPower(item) : sum), 0));

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
// 0.11.249：`--tier=` 必须在**导入 balance-sim 之前**写进 env —— 它按 process.env.DIFFICULTY
// 在模块顶层就解析出 DIFFICULTY_ID / tier / TIER_*，静态 import 会把「写 env」挤到解析之后，
// 于是 `--tier=ashen` 会静默跑成常规档。改成动态 import 才能真正量到烬火/灰烬深层。
const TIER_ARG = argValue("tier", "");
// 0.11.438：`--save=` / `SAVE=` 用真实存档起跑（见下方 template 注入）。
const SAVE_ARG = argValue("save", process.env.SAVE || "");
if (TIER_ARG) process.env.DIFFICULTY = TIER_ARG;
const { runClass, simulateMap, maxHp, setRngSeed, wilsonInterval, meanInterval, POTION_BASE_HEAL_RATIO } =
  await import("../tests/balance-sim.mjs");

// 0.11.343：把某一职业的结果落盘（JSON / CSV 可选）。路径按 `--json` / `--csv` 给，
// 文件名自动追加职业后缀，避免多职业互相覆盖（`sim.json` → `sim-warrior.json`）。
function writeArtifacts(classId, rows, extra) {
  const jsonPath = argValue("json", "");
  const csvPath = argValue("csv", "");
  if (!jsonPath && !csvPath) return;
  const withClass = (target) => target.replace(/(\.[^.]+)$/, `-${classId}$1`);
  const meta = {
    tool: "abyss-play-sim",
    generatedAt: new Date().toISOString(),
    from: FROM,
    to: TO,
    tier: TIER_ARG || process.env.DIFFICULTY || "normal",
    classId,
    seeds: SEEDS,
    baseSeed: BASE_SEED,
    runSeed: RUN_SEED,
    carry: CARRY,
    blessings: !NO_BLESSINGS,
    // 药水回复口径必须跟着结果一起存，否则过几轮没人说得清当时的供给算式。
    potionBaseHealRatio: POTION_BASE_HEAL_RATIO,
    rangeProb: extra?.rangeProb ? { p: extra.rangeProb.p, lo: extra.rangeProb.lo, hi: extra.rangeProb.hi, n: extra.rangeProb.n } : null,
    walls: rows.filter((row) => row.probLo >= 0.5).map((row) => row.floor),
    rows
  };
  if (jsonPath) {
    const target = withClass(jsonPath);
    mkdirSync(dirname(resolve(target)), { recursive: true });
    writeFileSync(target, `${JSON.stringify(meta, null, 2)}\n`);
    realLog(`[abyss-play-sim] 已写出 ${target}`);
  }
  if (csvPath) {
    const target = withClass(csvPath);
    const columns = Object.keys(rows[0] || {});
    const lines = [columns.join(",")];
    for (const row of rows) {
      lines.push(columns.map((key) => (typeof row[key] === "number" ? Number(row[key].toFixed(3)) : row[key])).join(","));
    }
    mkdirSync(dirname(resolve(target)), { recursive: true });
    writeFileSync(target, `${lines.join("\n")}\n`);
    realLog(`[abyss-play-sim] 已写出 ${target}`);
  }
}

// 0.11.346：默认窗口从 F321 改成 F240 —— 321 起跑是 0.11.331 之前的窄层段遗留，
// 不显式传 --from 时会得到伪影读数（0.11.343 的「远程深层 0 死」就是这么来的）。
// 现在默认与标准窗口一致（240–330），并在表头打印本次窗口，让读数自带上下文。
const FROM = Math.max(1, Math.floor(Number(argValue("from", "240")) || 240));
const TO = Math.max(FROM, Math.floor(Number(argValue("to", "330")) || 330));
const CLASS_IDS = String(argValue("classes", "warrior,mage,taoist"))
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
// 线上深层每层清怪需求（main.js 的深层清层规则）。
const CLEAR_KILLS = 5;
// 0.11.222：深层死亡数对随机序列极敏感（同一层一次 54 死、换个种子只 8 死），
// 单 seed 数据不能当结论，必须多种子取均值/区间。
// 0.11.331：上限 20 → 48。8 种子下单层「死 1 次」与「死 2 次」的差别落在抽样噪声里，
// 要让 ±0.1 死/层、±10% 死亡概率可信，重复次数必须上 30（30+ 才谈区间）。
const SEEDS = Math.max(1, Math.min(48, Math.floor(Number(argValue("seeds", "1")) || 1)));
const BASE_SEED = Math.floor(Number(argValue("seed", "20261022")) || 20261022);
const DETAIL = args.includes("--detail");
// 0.11.228：深层祝福（三选一）。线上每 5 层给一次，从 F5 一路累积到当前层；
// 之前模拟器完全没建模，等于拿「零祝福」去测深层，死亡数被系统性高估（上限时 DPS ×2.1、有效生命 ×1.77）。
// 选卡启发式：生存与输出交替（伤害 → 生命 → 冷却 → 技能 → 防御 → 回复 → 其余），
// 用 --run-seed 可换一套抽卡序列；NO_ABYSS_BLESSINGS=1 时退化为零祝福（复现旧口径）。
const RUN_SEED = Math.floor(Number(argValue("run-seed", "20261022")) || 20261022);
const BLESSING_PREFER = ["edge", "tough", "haste", "focus", "iron", "regen", "greed", "insight", "swift", "pouch"];
const NO_BLESSINGS = process.env.NO_ABYSS_BLESSINGS === "1";
// 0.11.242：跨层携带。默认开启（每个种子走完整一趟，装备/金币/药水累积）；
// ABYSS_CARRY=0 复现 0.11.241 及以前「每层都从百图模板 clone」的旧口径。
const CARRY = process.env.ABYSS_CARRY !== "0";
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

print(
  `[abyss-play-sim] F${FROM}–F${TO} · 职业 ${CLASS_IDS.join("/")} · 难度档 ${process.env.DIFFICULTY || "normal"} · 每层清怪 ${CLEAR_KILLS} 只 + 回响`
);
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
  // 0.11.438：真实存档起跑。深层平衡归因卡在「模拟器玩家每手 2,970 / 真机 803」上，唯一没定的是
  // 「模拟器把 F40 角色练得太肥」还是「深层曲线对 12 件装的毕业角色过陡」——把存档原样喂进模拟器跑同一层，
  // 每手伤害回到 ~800 就说明模拟器没问题（要调深层），仍 2,200+ 就说明模拟器装备生成过强（要调模拟器）。
  if (SAVE_ARG) {
    const save = JSON.parse(readFileSync(resolve(REPO_ROOT, SAVE_ARG), "utf8"));
    if (save.classId && save.classId !== classId) {
      print(`  ! --save=${SAVE_ARG} 的 classId=${save.classId} 与本次职业 ${classId} 不符，跳过注入（每轮只跑一个职业）`);
    } else {
      const sp = save.player || {};
      if (Number(sp.level) > 0) template.level = Number(sp.level);
      if (save.equipment && typeof save.equipment === "object") template.equipment = JSON.parse(JSON.stringify(save.equipment));
      if (Number(sp.gold) >= 0) template.gold = Number(sp.gold);
      if (Number(sp.potion) >= 0) template.potion = Number(sp.potion);
      if (Number(sp.completedMaps) > 0) template.completedMaps = Number(sp.completedMaps);
      if (Number(save.abyssFloor) > 0) template.abyssFloor = Number(save.abyssFloor);
      template.hp = maxHp(template);
      template.xp = template.xp || 0;
      print(
        `  · 已按存档起跑：${SAVE_ARG}（Lv.${template.level} 生命 ${maxHp(template)} 装备 ${gearPower(template)} 战力 ` +
          `${Object.values(template.equipment || {}).filter(Boolean).length} 件）`
      );
    }
  }
  print(
    `\n===== ${classId} 起点：Lv.${template.level} 生命 ${maxHp(template)} 防御 ${template.defense ?? "-"} 金色 ${Math.round(template.gold)} · 种子 ${SEEDS} 个${CARRY ? " · 跨层携带" : " · 每层重置(旧口径)"} =====`
  );
  // 0.11.242：祝福按层预计算（与种子无关：RUN_SEED + floor 决定），跨层口径下每层只抽一次。
  const blessingsByFloor = new Map();
  {
    let running = blessings;
    const offered = new Set();
    for (let floor = FROM; floor <= TO; floor += 1) {
      // 每 5 层三选一（线上 floor % 5 === 0 触发）：抽到就先记上，再按新汇总跑这一层。
      if (!NO_BLESSINGS && floor % 5 === 0 && !offered.has(floor)) {
        offered.add(floor);
        running = pickBlessing(running, floor);
        print(`  · F${floor} 抽取祝福 → 当前 ${running.map((e) => `${e.id}×${e.stacks}`).join(" ")}`);
      }
      blessingsByFloor.set(floor, running);
    }
  }
  const mapsByFloor = new Map();
  const mapsFor = (floor) => {
    if (!mapsByFloor.has(floor)) mapsByFloor.set(floor, buildAbyssMap(floor));
    return mapsByFloor.get(floor);
  };
  // 0.11.242：种子在外层、层在内层。
  // 旧口径（ABYSS_CARRY=0）每层都从模板 clone，深层掉落/换装/金币完全不跨层 ——
  // 任何「掉落侧」改动（品质、词缀、战力系数）在配对里都会恒等于 0 效果。
  // 新口径让每个种子走完整一趟 F311→F330：装备、金币、药水、材料逐层累积，种子之间仍同起点。
  // 0.11.248：死因与承伤桶占比。死亡数是总量，不能回答「谁打死的」——
  // 战士深层 1.4 死/层要靠死因占比才能判断是「承伤总量超池」还是「某一类集中」。
  const causeTotals = new Map();
  const bucketTotals = new Map();
  // 0.11.338：按怪名累计承伤，配 topHitters 输出「谁打的最多」。
  const hitterTotals = new Map();
  const samplesByFloor = new Map();
  for (let i = 0; i < SEEDS; i += 1) {
    const carried = clonePlayer(template);
    // 0.11.334：`detail.potionUsed` 是**该玩家对象累计**的喝药数（跨层携带时不归零），
    // 直接取会把前 300 层的总量当成本层的量（实测 F303 显示 291 瓶/层）。这里按种子记基线求差。
    let potionBase = carried.potionUsed || 0;
    // 0.11.335：分段药水同样是玩家对象上的累计值，单独记基线求差。
    let potionClearBase = carried.potionUsedClear || 0;
    let potionBossBase = carried.potionUsedBoss || 0;
    // 承伤/被击账本的逐层快照基线（与 potionBase 同理）
    const bucketBase = new Map(Object.entries(carried.damageBuckets || {}).map(([k, v]) => [k, Math.round(v)]));
    const hitBase = new Map(Object.entries(carried.hitBuckets || {}).map(([k, v]) => [k, Math.round(v)]));
    for (let floor = FROM; floor <= TO; floor += 1) {
      const map = mapsFor(floor);
      const player = CARRY ? carried : clonePlayer(template);
      player.abyssStats = summarizeBlessings(blessingsByFloor.get(floor));
      setRngSeed(BASE_SEED + floor * 131 + i * 7919);
      const stats = freshStats();
      const detail = simulateMap(player, map, { kills: CLEAR_KILLS }, stats, () => {});
      for (const [cause, count] of Object.entries(stats.deathCauses || {})) {
        causeTotals.set(cause, (causeTotals.get(cause) || 0) + count);
      }
      // 0.11.334：`damageBuckets` / `hitBuckets` 也是玩家对象上**跨层累计**的账本，
      // 逐层取快照求差才是「本层承伤 / 本层被击」；求差同时把口径统一成「每种子每层」。
      for (const [bucket, amount] of Object.entries(player.damageBuckets || {})) {
        const delta = Math.round(amount) - (bucketBase.get(bucket) || 0);
        bucketBase.set(bucket, Math.round(amount));
        bucketTotals.set(bucket, (bucketTotals.get(bucket) || 0) + Math.max(0, delta));
      }
      const dmg = detail.damage || {};
      const potionNow = detail.potionUsed ?? 0;
      const potionThisFloor = Math.max(0, potionNow - potionBase);
      potionBase = potionNow;
      // 0.11.335：清层段 / 首领战段各喝几瓶（同样是差值口径）。
      const potionClearNow = detail.potionUsedClear ?? 0;
      const potionBossNow = detail.potionUsedBoss ?? 0;
      const potionClearThis = Math.max(0, potionClearNow - potionClearBase);
      const potionBossThis = Math.max(0, potionBossNow - potionBossBase);
      potionClearBase = potionClearNow;
      potionBossBase = potionBossNow;
      const sample = {
        deaths: detail.deaths ?? 0,
        potion: potionThisFloor,
        potionClear: potionClearThis,
        potionBoss: potionBossThis,
        // 死亡分段是每图独立统计（stats0 逐图新建），不需要求差。
        deathClear: detail.deathsClear ?? 0,
        deathBoss: detail.deathsBoss ?? 0,
        // 0.11.343：死亡瞬间背包剩余药水（无死亡记 0）。0 才是「供给不足」；>0 说明是瞬间爆发。
        deathPotion: detail.deathPotion ?? 0,
        // 0.11.347：本层收益读数（simulateMap 内部已按关求差，这里直取）。
        goldGain: detail.goldGain ?? 0,
        goldEarn: detail.goldEarn ?? 0,
        levelGain: detail.levelGain ?? 0,
        qDrops: detail.qDrops ?? 0,
        qOrange: detail.qOrange ?? 0,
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
        bossAttacks: Math.round(detail.bossAttacks ?? 0),
        // 0.11.246：死亡数看不出「0 死但一直在崩」的临界态——远程职业深层恒 0 死，
        // 究竟是「很稳」还是「靠药水吊命」，只能看每层最低血量比例。
        minHp: Math.round((detail.minHpRatio ?? 1) * 100),
        // 0.11.330：首领战「被追秒数 / 贴身秒数」与首领阶段总秒数，用来算占比。
        // 死亡数是 0/1 二值，这两个是连续量：F305–F311 到底是不是「一直在被追着打」，看这列。
        chase: detail.chaseSec ?? 0,
        inReach: detail.inReachSec ?? 0,
        bossSec: detail.bossTime ?? 0,
        // 0.11.339：本关最大生命、反伤承伤与总承伤。0.11.338 证明深层死因是「承伤总量
        // 超过本层生命池」，所以把「承伤/池」与「反伤占比」直接做成列，不再靠人肉换算。
        maxHp: Math.round(detail.maxHp ?? 0),
        reflect: Math.round(detail.reflect ?? 0),
        dmgTotal: Math.round(dmg.normal ?? 0) + Math.round(dmg.boss ?? 0) + Math.round(dmg.hazard ?? 0) + Math.round(dmg.elite ?? 0),
        // 0.11.350：全身装备有效战力（本关增量 / 期末值），「越深越肥」有没有落到玩家身上看这两列。
        powerGain: Math.round(detail.powerGain ?? 0),
        powerNow: Math.round(detail.powerNow ?? 0),
        // 0.11.351：本关装备掉落件数 / 词缀条数合计，比值 = 每件装备平均词缀条数。
        equipDrops: detail.equipDrops ?? 0,
        // 0.11.351：真装备件数（样本必须手抄一份，否则 rows 侧静默读 0）。
        qEquip: detail.qEquip ?? 0,
        // 0.11.353：全身 attack 词缀占有效战力比（‰）。
        affixShare: detail.affixShare ?? 0,
        hpAffixShare: detail.hpAffixShare ?? 0,
        affixSum: detail.affixSum ?? 0,
        // 0.11.338：本关承伤 top3 来源怪（byName 差值）。
        topHitters: detail.topHitters ?? []
      };
      for (const hitter of sample.topHitters) {
        hitterTotals.set(hitter.name, (hitterTotals.get(hitter.name) || 0) + hitter.amount);
      }
      if (!samplesByFloor.has(floor)) samplesByFloor.set(floor, []);
      samplesByFloor.get(floor).push(sample);
      if (DETAIL) {
        const kinds = Object.entries(player.byKind || {})
          .map(([kind, slot]) => `${kind} ${Math.round(slot.d)}×${slot.n}`)
          .join(" / ");
        print(
          `  · F${floor} seed#${i} 死${sample.deaths} 药${sample.potion} 总${sample.total}s 伤 普${sample.dmgNormal} 回${sample.dmgBoss} 危${sample.dmgHazard} 精${sample.dmgElite} | 战力${gearPower(player)} 金${Math.round(player.gold)} | elapsed=${Math.round(player.elapsed)}s | 对 Boss 按出手：${kinds}`
        );
      }
    }
  }
  const rows = [];
  for (let floor = FROM; floor <= TO; floor += 1) {
    const samples = samplesByFloor.get(floor) || [];
    const mult = abyssMultipliers(floor);
    const deaths = samples.map((item) => item.deaths);
    // 0.11.331：两个带区间的量——死亡**概率**（至少死一次，Wilson）与死亡**次数**均值（95%）。
    // 只有下界也 ≥ 50% 的层才算「墙」，否则和 0.11.330 证明的噪声没区别。
    const deathProb = wilsonInterval(deaths.filter((n) => n > 0).length, deaths.length);
    const deathMean = meanInterval(deaths);
    rows.push({
      floor,
      prob: deathProb.p,
      probLo: deathProb.lo,
      probHi: deathProb.hi,
      probK: deathProb.n - deaths.filter((n) => n === 0).length,
      probN: deathProb.n,
      meanHw: deathMean.hw,
      avgDeaths: avg(deaths),
      minDeaths: Math.min(...deaths),
      maxDeaths: Math.max(...deaths),
      deathFree: deaths.filter((n) => n === 0).length,
      clear: Math.round(avg(samples.map((item) => item.clear))),
      boss: Math.round(avg(samples.map((item) => item.boss))),
      total: Math.round(avg(samples.map((item) => item.total))),
      potion: avg(samples.map((item) => item.potion)),
      potionClear: avg(samples.map((item) => item.potionClear)),
      potionBoss: avg(samples.map((item) => item.potionBoss)),
      deathClear: avg(samples.map((item) => item.deathClear)),
      deathBoss: avg(samples.map((item) => item.deathBoss)),
      // 0.11.343：死亡时背包剩余药水均值（无死亡为 0）。
      deathPotion: avg(samples.map((item) => item.deathPotion)),
      // 0.11.347：每层收益读数（金币增量 / 升级数 / 新掉装备数 / 橙装数）。
      // 存在的意义：0.11.344/345 把深层三档都清成「无墙」之后，档位差异只剩收益，
      // 而之前只有期末金币余额，被强化开销污染，无法判「灰烬深层到底值不值得刷」。
      goldGain: avg(samples.map((item) => item.goldGain ?? 0)),
      goldEarn: avg(samples.map((item) => item.goldEarn ?? 0)),
      levelGain: avg(samples.map((item) => item.levelGain ?? 0)),
      qDrops: avg(samples.map((item) => item.qDrops ?? 0)),
      // 0.11.351：真装备件数（旧 qDrops 含金币袋/药水，不能当「新装件」用）。
      qEquip: avg(samples.map((item) => item.qEquip ?? 0)),
      affixShare: avg(samples.map((item) => item.affixShare ?? 0)),
      hpAffixShare: avg(samples.map((item) => item.hpAffixShare ?? 0)),
      qOrange: avg(samples.map((item) => item.qOrange ?? 0)),
      // 0.11.350：战力读数（每层装备有效战力增量 / 期末战力）。
      // 「反馈-战力」这条线是深层唯一的成长感，此前只有武器战力散在日志里，不能按层看。
      powerGain: avg(samples.map((item) => item.powerGain ?? 0)),
      powerNow: avg(samples.map((item) => item.powerNow ?? 0)),
      // 0.11.351：每层装备件数与词缀条数（用来算「每件平均几条词缀」）。
      equipDrops: avg(samples.map((item) => item.equipDrops ?? 0)),
      affixSum: avg(samples.map((item) => item.affixSum ?? 0)),
      dmgNormal: Math.round(avg(samples.map((item) => item.dmgNormal))),
      dmgBoss: Math.round(avg(samples.map((item) => item.dmgBoss))),
      dmgHazard: Math.round(avg(samples.map((item) => item.dmgHazard))),
      dmgElite: Math.round(avg(samples.map((item) => item.dmgElite))),
      hits: Math.round(avg(samples.map((item) => item.hits))),
      // 池 = 本层总承伤 ÷ 本层最大生命（几个生命池）；反% = 其中反伤占比。
      pool: avg(samples.map((item) => (item.maxHp > 0 ? item.dmgTotal / item.maxHp : 0))),
      // 0.11.340：首领段承伤 ÷ 本层最大生命（几「条命」被首领打掉）。
      // 0.11.339 证明深层死亡 80% 来自首领普攻段，单看整层池会被普通怪段稀释。
      bossPool: avg(samples.map((item) => (item.maxHp > 0 ? item.dmgBoss / item.maxHp : 0))),
      reflectPct: Math.round((avg(samples.map((item) => (item.dmgTotal > 0 ? item.reflect / item.dmgTotal : 0))) || 0) * 100),
      bossDealt: Math.round(avg(samples.map((item) => item.bossDealt))),
      bossDealtHits: Math.round(avg(samples.map((item) => item.bossDealtHits))),
      bossAttacks: Math.round(avg(samples.map((item) => item.bossAttacks))),
      minHp: Math.round(avg(samples.map((item) => item.minHp))),
      // 追% = 首领在移动追人的秒数 / 首领阶段秒数；贴% = 玩家处在普攻可及距离内的秒数 / 首领阶段秒数。
      chasePct: Math.round((avg(samples.map((item) => (item.bossSec > 0 ? item.chase / item.bossSec : 0))) || 0) * 100),
      reachPct: Math.round((avg(samples.map((item) => (item.bossSec > 0 ? item.inReach / item.bossSec : 0))) || 0) * 100),
      mult: mult.attack
    });
  }
  const totalAvg = rows.reduce((sum, row) => sum + row.avgDeaths, 0);
  // 0.11.343：`--json=<path>` / `--csv=<path>` 落盘，供 tools/abyss-diff.mjs 做前后对照。
  // 之前每次 A/B 都靠人眼看日志、手抄数字，抄错口径出过一次事故（0.11.341 的 100%/32%）。
  // 落盘内容带 meta（层段、档位、职业、种子数、药水回复口径），diff 时可以核验「是不是同一个实验」。
  // 0.11.334：列名纠错——`Boss伤` 一直是「**玩家打首领**的实伤」，被误读过一次（0.11.333 的文档
  // 把它当成「首领打玩家」，算出「3.5k 每击一击必死」的假结论）。现在显式拆成两列：
  //   `打首领`= bossDealt（玩家对首领伤害，≈首领血量）/ `吃首`= dmgBoss（首领对玩家伤害，受 DEEP_HIT_CAP 封顶）。
  // 同时补 `药`（每层喝掉几瓶）——药水耗尽才是深层真正的死因形态，之前这个数只存在 detail 里没上表。
  print(
    `层  死均±    死%±  区间  零死  清/Boss/总(s)    药  药清/药首 死清/死首 死药   伤 普/回/危/精        命中  最低血  追%/贴%   池  首池  反%  层倍率  打首领(击/手)`
  );
  print(
    `注：药＝每层喝掉几瓶，深层每瓶回复 ${Math.round(POTION_BASE_HEAL_RATIO * 100)}% 最大生命；` +
      `死药＝死亡瞬间背包剩余药水（0 = 真缺供给，>0 = 瞬间爆发来不及喝）`
  );
  for (const row of rows) {
    print(
      `F${row.floor} ${row.avgDeaths.toFixed(1)}±${row.meanHw.toFixed(1)}  ` +
        `${String(Math.round(row.prob * 100)).padStart(3)}±${String(Math.round(Math.max(row.prob - row.probLo, row.probHi - row.prob) * 100)).padStart(2)}  ` +
        `${String(row.minDeaths)}-${String(row.maxDeaths)}  ` +
        `${row.deathFree}/${SEEDS}  ${String(row.clear).padStart(3)}/${String(row.boss).padStart(3)}/${String(row.total).padStart(3)}  ` +
        `${row.potion.toFixed(1).padStart(4)}  ` +
        `${row.potionClear.toFixed(1).padStart(4)}/${row.potionBoss.toFixed(1).padStart(4)}  ` +
        `${row.deathClear.toFixed(1).padStart(4)}/${row.deathBoss.toFixed(1).padStart(4)}  ` +
        `${row.deathPotion.toFixed(1).padStart(4)}  ` +
        `${String(row.dmgNormal).padStart(5)}/${String(row.dmgBoss).padStart(5)}/${String(row.dmgHazard).padStart(5)}/${String(row.dmgElite).padStart(4)}  ` +
        `${String(row.hits).padStart(4)}  ${String(row.minHp).padStart(4)}%  ${String(row.chasePct).padStart(3)}/${String(row.reachPct).padStart(3)}  ` +
        `${row.pool.toFixed(1).padStart(4)} ${row.bossPool.toFixed(1).padStart(4)}  ${String(row.reflectPct).padStart(3)}  ${row.mult.toFixed(2)}  ` +
        `打首领${String(row.bossDealt).padStart(7)}(${String(row.bossDealtHits).padStart(3)}击/${String(row.bossAttacks).padStart(3)}手)`
    );
  }
  const causeSum = [...causeTotals.values()].reduce((a, b) => a + b, 0);
  if (causeSum > 0) {
    const top = [...causeTotals.entries()].sort((a, b) => b[1] - a[1]);
    print(`  死因占比（共 ${causeSum} 死）：${top.map(([k, v]) => `${k} ${Math.round((v / causeSum) * 100)}%`).join(" / ")}`);
  }
  // 0.11.338：承伤 top5 来源怪——回答「F305 那 3,610 普伤是哪只怪打的」。
  if (hitterTotals.size) {
    const topHitters = [...hitterTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    print(`  承伤 top5 来源怪：${topHitters.map(([name, amount]) => `${name} ${Math.round(amount)}`).join(" / ")}`);
  }
  const bucketSum = [...bucketTotals.values()].reduce((a, b) => a + b, 0);
  if (bucketSum > 0) {
    const top = [...bucketTotals.entries()].sort((a, b) => b[1] - a[1]);
    print(`  承伤桶占比：${top.map(([k, v]) => `${k} ${Math.round((v / bucketSum) * 100)}%`).join(" / ")}`);
  }
  const worstMin = rows.reduce((a, r) => (r.minHp < a.minHp ? r : a), rows[0]);
  print(
    `${classId}：F${FROM}–F${TO} 平均每层死亡 ${(totalAvg / rows.length).toFixed(1)} 次（${SEEDS} 种子均值，单层上限 10 分钟）· 最低血最差 F${worstMin.floor} ${worstMin.minHp}%`
  );
  // 0.11.331：区间合计 —— 整段 F 区间的「至少死一次」概率，配置改动（旋钮/祝福/难度）用它比。
  const rangeProb = wilsonInterval(
    rows.reduce((sum, row) => sum + row.probK, 0),
    rows.reduce((sum, row) => sum + row.probN, 0)
  );
  print(
    `  ${classId} 区间死亡概率 ${Math.round(rangeProb.p * 100)}%（95%CI ${Math.round(rangeProb.lo * 100)}–${Math.round(rangeProb.hi * 100)}%，n=${rangeProb.n}）`
  );
  // 判「墙」的口径：概率**下界** ≥ 50% 才算稳定墙；只看均值会被 0/1 抽样骗。
  const walls = rows.filter((row) => row.probLo >= 0.5);
  print(
    `  ${classId} 疑墙（至少死一次的下界 ≥50%）：${walls.length ? walls.map((row) => `F${row.floor}(${Math.round(row.probLo * 100)}%)`).join(" ") : "无"}`
  );
  // 0.11.347：收益读数汇总。三档「墙都清完」之后，档位差异只剩收益——
  // 这一行是判「灰烬深层值不值得刷」的唯一读数，之前没有任何工具输出。
  // 收益指数 = 金/层 + 升级/层×3000 + 橙装/层×5000（换算常量只为排序，不是游戏内定价）；
  // 收益÷死 = 收益指数 ÷ max(死/层, 0.01)，死为 0 时按 0.01 封底，避免除零炸成天文数字。
  const avgOf = (key) => rows.reduce((sum, row) => sum + (row[key] ?? 0), 0) / (rows.length || 1);
  const goldPerFloor = avgOf("goldEarn");
  const lvlPerFloor = avgOf("levelGain");
  // 0.11.351：`新装件/层` 改用真装备件数（qEquip）；`qDrops` 只作「品质掉落物」参考数。
  const dropPerFloor = avgOf("qEquip");
  const qualityDropPerFloor = avgOf("qDrops");
  const orangePerFloor = avgOf("qOrange");
  const deathPerFloor = avgOf("avgDeaths");
  // 0.11.350：战力读数——每层全身装备战力增量（powerGain）与期末战力（powerNow）。
  // 回答「深层越深越肥」到底有没有落到玩家身上：增量 ≤0 说明这一层的掉落全被丢掉/替换成更弱的。
  const powerPerFloor = avgOf("powerGain");
  const powerLast = rows.length ? (rows[rows.length - 1].powerNow ?? 0) : 0;
  const yieldIndex = goldPerFloor + lvlPerFloor * 3000 + orangePerFloor * 5000;
  // 死为 0 的窗口（深层常见）不做除法：比值会炸成百万级、毫无意义。
  // 只有死亡 ≥0.2%/层 才输出比值，否则打「—」。三档深层死亡率都在 3–4% 附近，
  // 此时「收益÷死」与「收益指数」排序一致，死亡极低时反而说明不需要补偿。
  const yieldPerDeath = deathPerFloor >= 0.002 ? yieldIndex / deathPerFloor : null;
  print(
    `  收益：金${Math.round(goldPerFloor)}/层 升级${lvlPerFloor.toFixed(2)}/层 新装${dropPerFloor.toFixed(2)}件/层(橙${orangePerFloor.toFixed(2)}) ` +
      `品质物${qualityDropPerFloor.toFixed(2)}/层 ` +
      `死${deathPerFloor.toFixed(3)}/层 收益指数${Math.round(yieldIndex)} ` +
      `收益÷死${yieldPerDeath === null ? "—(无死亡)" : Math.round(yieldPerDeath)}`
  );
  print(`  战力：装${powerPerFloor.toFixed(1)}/层 期末${Math.round(powerLast)}`);
  // 0.11.351：词缀读数——深层装备与百图同词缀规则，这条用来判「品质轴最后一段（词缀条数）还有多少余量」。
  const equipPerFloor = avgOf("equipDrops");
  const affixPerFloor = avgOf("affixSum");
  const affixPerItem = equipPerFloor > 0 ? affixPerFloor / equipPerFloor : 0;
  // 0.11.353：词缀占战力比——「词缀值不值钱」的直接读数（0.11.352 时深层只有 2–5%）。
  const affixShareAvg = avgOf("affixShare");
  // 0.11.355：hp 词缀占最大生命的比（‰）——与上一行的攻击占比对照，判 hp 词缀是不是「陷阱属性」。
  const hpAffixShareAvg = avgOf("hpAffixShare");
  print(
    `  词缀：装${equipPerFloor.toFixed(2)}件/层 合计${affixPerFloor.toFixed(2)}条/层 → 平均${affixPerItem.toFixed(2)}条/件 ` +
      `占战力${affixShareAvg.toFixed(0)}‰ 生命占比${hpAffixShareAvg.toFixed(0)}‰`
  );
  writeArtifacts(classId, rows, { rangeProb, yieldIndex, yieldPerDeath, powerPerFloor, powerLast, affixPerItem });
}
