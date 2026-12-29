// 《一刀999》真实速度数值模拟器（无快进、无浏览器）。
// 目的：在正式速度下（不乘 25 倍伤害）验证百图数值平衡——每关死亡次数、清关耗时、
// 药水消耗、装备更换与强化收益，识别「前期过难 / 后期碾压 / 装备无效」等问题。
// 复用 game/src 纯逻辑模块：combat.js（伤害/承伤）、maps.js（地图/成长）、
// drops.js（掉落/词缀）、config.js（职业/装备），与浏览器实现共享同一套公式。
// 运行：npm run balance   （可选：node tests/balance-sim.mjs --classes=warrior,mage）
// 0.10.97 口径：
// - 默认把正式地图的精英（每图至少 1 只、最多 3 只，HP×1.8 / 攻×1.15）纳入模拟；
// - 默认按 monster-abilities 的攻击形态（多段 / 重击 / 远程 / 冲锋 / 横扫 / 拖拽）与
//   packHunt / lowHpDamageUp / enrageLowHp / poison 被动结算，不再只看裸 attack；
// - 承伤改为真实「前摇 → 出手 → 全局闸门 → 单怪冷却」，不再每帧掷骰；
// - 战前/死亡回城自动补药到 5 瓶（金币不足则买得起几瓶买几瓶）；
// - 前 3 图无武器时，首杀保底掉一把本图武器；
// - `--legacy` 回退到 0.10.95 的旧口径（无精英、无技能、随机承伤、无补给/保底），用于 A/B。
// 随机数用 mulberry32 种子注入，输出可复现。

import { MAPS, MAP_ORDER, MAP_CLEAR_RULES, campaignGrowth, aggroRangeFor } from "../game/src/maps.js";
import {
  COMMON_DROPS,
  ENHANCE_RULES,
  EQUIPMENT_SLOTS,
  effectiveItemPower,
  equipmentHpBonus,
  equipmentDefenseBonus
} from "../game/src/config.js";
import { applyAbyssAffixValue, capDeepHit } from "../game/src/endgame.js";
import { enhanceInheritQuote } from "../game/src/enhance-inherit.js";
import { CLASSES } from "../game/src/class-data.js";
import { addBlessing, drawBlessingChoices, summarizeBlessings, BASE_BLESSING_STATS } from "../game/src/abyss-blessings.js";
import { advanceMonsterAttack, applyRangeWard, computeDamage, computeIncomingDamage, MONSTER_ATTACK_RULES } from "../game/src/combat.js";
import {
  ELITE_TUNING,
  GUARDIAN_RANGE,
  GUARDIAN_RATIO,
  echoDamageMult,
  enrageGateMult,
  hasAffix,
  hoardDamageMult,
  huntSpeedMult,
  rollElite,
  seededRandom
} from "../game/src/elite.js";
import {
  applyDefensePassives,
  attackShapeConfig,
  enrageMultiplier,
  lowHpDamageMultiplier,
  packHuntMultiplier,
  packHuntRange,
  reflectDamage,
  resolveAbilities,
  resolveLethalSave,
  rollPassive
} from "../game/src/monster-abilities.js";
import { isEquipmentDrop, rollAffixes, rollDropItem, rollDropCount, rollDropCountFor } from "../game/src/drops.js";
// 0.11.238：灰烬档「专属词缀池」——此前模拟器没接，等于把灰烬的掉落奖励当成常规档来测。
import { ASHEN_AFFIX_POOL } from "../game/src/config.js";
import { buyShopItem, reforgeQuote, reforgeAffix } from "../game/src/shop.js";
import { computeHazardDamage } from "./lib/hazard-damage.mjs";
// 0.11.24：地图威胁（0.8.80 上线的 heat/storm/rot/dust/tide）此前模拟器整块没建模，
// 而它按 mapThreatFor(stageNo) 均匀铺满 100 关（每类各 20 关）。这里直接复用线上纯函数，
// 保证「5 秒灼烧 / 8 秒雷暴 / 腐雾压低药水回复 / 矿尘压低输出」的口径不是手抄的。
import { THREAT_RULES, advanceThreat, createThreatRuntime, threatDamageMultiplier, threatPotionMultiplier } from "../game/src/threat.js";
import { mapThreatFor } from "../game/src/maps.js";
// 0.11.210：难度档口径对齐。此前模拟器完全不建模难度档（灰烬档的怪物 ×2.2 生命 / ×1.9 攻击、
// 精英率 0.30 / 上限 4、后段药水回复减半、首领残血 ×1.2 全部缺席），
// 于是「灰烬档法师 3 瓶够不够」这类判断其实跑在常规档怪物数值上。这里直接复用线上纯函数，常数不手抄。
import {
  potionRules as tierPotionRules,
  applyDropQuality,
  applyAbyssDropPower,
  abyssQualityBonus,
  abyssEntrySupplyGain,
  resolveDifficulty,
  // 0.11.347：深层难度档金币系数（与线上同源，实测口径必须一致）。
  deepGoldMult,
  bossPhaseAttackMult,
  abyssMultipliers,
  capAbyssBossAttack
} from "../game/src/endgame.js";
import { engageRange } from "./lib/engage-range.mjs";
import { clamp, distance } from "../game/src/util.js";
import { writeFileSync } from "node:fs";

// 0.11.11 承伤口径自检的收集器：关末核对不通过时记录，跑完统一报错。
const HP_ACCOUNT_MISMATCHES = [];

// ---------- 可复现随机 ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 玩家状态 ----------
// 0.11.210 难度档口径：DIFFICULTY=ashen 用灰烬档（怪物 ×2.2 生命 / ×1.9 攻击、精英 0.30/4、
// 后段药水回复 ×0.5 且按职业限带、首领残血 ×1.2、首领 F51+ 追击）。默认 normal = 与历史数据同口径。
// resolveDifficulty 传「百图通关 + 深层 10 层」，否则灰烬档会因未解锁退回常规。
// 0.11.213 接力口径（TIER_CARRY=N）：难度档可中途切换，所以 DIFFICULTY_ID / tier / TIER_* 必须是可变的。
// 起因：线上 setDifficulty() 只换倍率，**保留**等级 / 装备 / 金币 / 技能；灰烬档还要求常规档通关百图才解锁。
// 也就是说「Lv.1 空手从第 1 关跑灰烬档」是一条线上不存在的路径——
// 0.11.210~0.11.212 三轮调值全部用这条路径量难度，结论需要重测。
let DIFFICULTY_ID = process.env.DIFFICULTY || "normal";
let tier = resolveDifficulty(DIFFICULTY_ID, 100, 10);
// 0.11.210 拆解开关：灰烬档一次加了六层差异，要单独量每一层的贡献才能知道该砍哪一层。
//   TIER_NO_MONSTER=1 关掉怪物/首领数值缩放
//   TIER_NO_ELITE=1   关掉精英率/上限加成
//   TIER_NO_POTION=1  关掉后段药水收紧（回复减半 + 上限）
//   TIER_NO_PHASE=1   关掉首领残血形态
//   TIER_NO_CHASE=1   关掉首领追击
const TIER_NO_MONSTER = process.env.TIER_NO_MONSTER === "1";
const TIER_NO_ELITE = process.env.TIER_NO_ELITE === "1";
const TIER_NO_POTION = process.env.TIER_NO_POTION === "1";
const TIER_NO_PHASE = process.env.TIER_NO_PHASE === "1";
const TIER_NO_CHASE = process.env.TIER_NO_CHASE === "1";
// TIER_HP / TIER_ATK 直接覆盖档位缩放倍数，用于给灰烬档找「可通关但仍最难」的新值。
const TIER_HP_OVERRIDE = Number(process.env.TIER_HP || 0);
const TIER_ATK_OVERRIDE = Number(process.env.TIER_ATK || 0);
let TIER_MONSTER_HP = TIER_NO_MONSTER ? 1 : TIER_HP_OVERRIDE > 0 ? TIER_HP_OVERRIDE : tier?.hpMult || 1;
let TIER_MONSTER_ATK = TIER_NO_MONSTER ? 1 : TIER_ATK_OVERRIDE > 0 ? TIER_ATK_OVERRIDE : tier?.atkMult || 1;
// ELITE_CHANCE=x 直接覆盖档位精英率，用于给灰烬档找不崩法师的精英密度。
const ELITE_CHANCE_ENV = Number(process.env.ELITE_CHANCE || 0);
// 0.11.226：深层内档位倍率保留比例（ABYSS_TIER_KEEP=0.35 之类），默认 0 与 0.11.223 行为等价。
const ABYSS_TIER_KEEP = Math.max(0, Math.min(1, Number(process.env.ABYSS_TIER_KEEP || 0)));
let TIER_ELITE_CHANCE = TIER_NO_ELITE ? 0 : ELITE_CHANCE_ENV > 0 ? ELITE_CHANCE_ENV : tier?.eChance || 0;
let TIER_ELITE_CAP = TIER_NO_ELITE ? 0 : tier?.eCap || 0;
// 接力口径开关：>0 表示「先用常规档跑这么多关」。三档里只有常规档是真实起点
// （烬火要百图通关、灰烬要百图 + 深层 10 层），所以前置段恒用常规档。
const TIER_CARRY = Math.max(0, Math.floor(Number(process.env.TIER_CARRY) || 0));
// 目标档必须在切档前存下来：applyTier 会改写 DIFFICULTY_ID。
const TARGET_TIER = DIFFICULTY_ID;
// 0.11.227：模板档分离 —— 用 A 档刷百图拿到起点装备，再按 B 档规则继续跑（深层）。
// 用来回答「深层变难是规则造成的，还是玩家装备更差造成的」（0.11.226 档位倒挂的归因工具）。
// 只影响模拟器的百图段，段末会切回目标档；线上不进产物。
const TEMPLATE_TIER = String(process.env.TEMPLATE_TIER || "");
// TIER_SKIP=N：接力口径下第 2 段跳过前 N 关（不模拟、不统计）。
// 玩家切到灰烬档后真正会打的是后段（已通关的 F51–100）与深层，不是从 F1 重刷——
// TIER_CARRY=100 TIER_SKIP=50 才是「满装 Lv.41 打灰烬后段」的口径。
const TIER_SKIP = Math.max(0, Math.floor(Number(process.env.TIER_SKIP) || 0));
// 重算档位派生值：切换档位时必须整体刷新，否则怪物缩放 / 精英率 / 药水规则会串档。
function applyTier(tierId) {
  DIFFICULTY_ID = tierId;
  tier = resolveDifficulty(tierId, 100, 10);
  TIER_MONSTER_HP = TIER_NO_MONSTER ? 1 : TIER_HP_OVERRIDE > 0 ? TIER_HP_OVERRIDE : tier?.hpMult || 1;
  TIER_MONSTER_ATK = TIER_NO_MONSTER ? 1 : TIER_ATK_OVERRIDE > 0 ? TIER_ATK_OVERRIDE : tier?.atkMult || 1;
  TIER_ELITE_CHANCE = TIER_NO_ELITE ? 0 : ELITE_CHANCE_ENV > 0 ? ELITE_CHANCE_ENV : tier?.eChance || 0;
  TIER_ELITE_CAP = TIER_NO_ELITE ? 0 : tier?.eCap || 0;
}

// 0.11.209：后段药水硬上限支持「按职业」——`LATE_POTION_CAP_BY_CLASS="mage:3"`。
// 依据 0.11.208 的 100 种子数据：全局 1 瓶会把法师打到 364 死（F99 99 / F95 92），
// 而法师后段承伤是「杂兵+红圈+追击首领」三层叠加，和战士吃首领单体完全不是一个模型。
// 未列出的职业回落到 LATE_POTION_CAP（-1 = 不限）。
const LATE_POTION_CAP_BY_CLASS = (() => {
  const out = {};
  for (const pair of String(process.env.LATE_POTION_CAP_BY_CLASS || "").split(",")) {
    const [key, value] = pair.split(":");
    if (!key || value === undefined) continue;
    const n = Number(value);
    if (Number.isFinite(n) && n >= 0) out[key.trim()] = n;
  }
  return out;
})();
function latePotionCap(player) {
  // 0.11.210：先按难度档取（灰烬档 = 法师 3 / 其他 1，第 51 关起），
  // 再用实验开关覆盖——这样「不设任何 env」跑出来就是线上常规档口径。
  const stageNo = player.stageNo || player.completedMaps + 1;
  // 0.11.236：整份档位规则直接当上限用——烬火/常规档主线仍回落到 -1（没配 potionMax），
  // 但深层会带出 deepCapByClass（法师/道士 3 瓶），与线上 potionRules 同源。
  const tierCap = tierRulesFor(player, stageNo).cap;
  const own = LATE_POTION_CAP_BY_CLASS[player.classId];
  if (own !== undefined) return own;
  const env = process.env.LATE_POTION_CAP;
  if (env !== undefined) return Number(env || -1);
  return tierCap;
}
function tierRulesFor(player, stageNo, abyssFloor = 0) {
  // 0.11.223：第 6 参 abyssFloor —— 深层内药水回落到常规档（与 main.js 同源）。
  const floor = abyssFloor || player.abyssFloor || 0;
  const rules = tierPotionRules(DIFFICULTY_ID, 100, 10, stageNo, player.classId, floor);
  if (TIER_NO_POTION) rules.cap = -1;
  if (TIER_NO_POTION) rules.healMult = 1;
  if (TIER_NO_CHASE) rules.chase = 0;
  return rules;
}

function createPlayer(classId) {
  const hero = CLASSES[classId];
  const equipment = Object.fromEntries(Object.keys(EQUIPMENT_SLOTS).map((key) => [key, null]));
  const player = {
    classId,
    hero,
    x: 0,
    y: 0,
    level: 1,
    exp: 0,
    nextExp: 100,
    gold: 40,
    marks: 0,
    potion: 3,
    deaths: 0,
    hp: 0,
    resource: hero.resource,
    charge: 0,
    attackTimer: 0,
    cooldowns: [0, 0, 0, 0],
    invulnerable: 0,
    // 0.10.97：真实出手闸门。任意怪物出手后所有怪物都要等 gate 秒；
    // 单怪另有前摇 windup 与冷却 attackCooldown，三者都由 takeHits 推进。
    attackGate: 0,
    elapsed: 0,
    lastStrikeAt: null,
    // 0.10.98：回响词缀要看“距上次放技能几秒”。正式 main.js 用 99 表示很久没放，
    // 每帧 +dt，成功放技能时归零。
    lastSkillAge: 99,
    burstStrikes: 0,
    guaranteedWeaponPending: false,
    stage7PotionsGranted: false,
    equipment,
    inventory: [],
    skillPoints: 0,
    skillLevels: [0, 0, 0, 0],
    sin: 0,
    totalKills: 0,
    poison: 0,
    poisonTimer: 0,
    poisonSource: "normal",
    completedMaps: 0,
    mapProgress: {},
    // 0.10.96 承伤归因：普通怪 / 精英 / 首领三个互斥桶，CSV 每关输出增量。
    // 0.11.26：首领地面危险区（红圈）从「首领普攻」桶拆出来单列 hazard —— 线上
    // spawnHazard 走的是独立伤害路径（先乘 hazardMult、按 hazardCapRatio 封顶、再减防御），
    // 与普攻的 attack*形状倍率完全两套算法，混在一个桶里没法区分「被首领打死」和「踩红圈死」。
    damageBuckets: { normal: 0, elite: 0, boss: 0, summon: 0, hazard: 0, threat: 0 },
    hitBuckets: { normal: 0, elite: 0, boss: 0, summon: 0, hazard: 0, threat: 0 },
    // 0.11.338：承伤 byName 账本。hitBuckets 只有分类（普/精/首/召唤/危险区/威胁），
    // 无法回答「同一承伤桶里是哪种怪打的」——F305 的 `普伤 3,610` 到底是单只高攻怪还是 6 只摊，
    // 直接决定该改单层怪档位还是改全局承伤预算，所以这里单独记一份按怪名的累计。
    hitBucketsByName: {},
    // 统计
    potionUsed: 0,
    // 0.11.335：喝药/死亡按「清层段 / 首领战段」拆开记账。全局死因只回答「谁打死的」，
    // 回答不了「哪一段被打死的」；0.11.334 重测发现深层承伤 65–73% 来自首领桶，
    // 但药水是清层就喝光、还是首领战里被逼着灌，完全决定该调「首领战时长」还是「清层难度」。
    potionUsedClear: 0,
    potionUsedBoss: 0,
    // 首领战是否已开始（阶段二）。死亡统计据此分桶，清层段/首领战段互不污染。
    inBossPhase: false,
    // 0.11.13 回血口径：道士治疗技能等非药水回血单列，承伤口径自检必须把它算进去，
    // 否则「伤 > 起血 + 药回」会误报（seed 4 道士黑岩矿洞即为此类假警报）。
    healBySkill: 0,
    // 0.11.14 仇恨诊断：被击杀时从未进入仇恨的怪计为「打靶击杀」（远程站射程边缘的典型症状）。
    passiveKills: 0,
    mobKills: 0,
    itemsPicked: 0,
    itemsEquipped: 0,
    enhanceCount: 0,
    reforgeScroll: 0,
    materials: 0,
    // 0.8.10：经济链路统计（商店/重铸）
    goldSpent: 0,
    shopPurchases: 0,
    reforgeCount: 0,
    reforgeCost: 0
  };
  player.hp = maxHp(player);
  const __CAP = latePotionCap(player);
  if (__CAP >= 0 && player.completedMaps >= 50) player.potion = Math.min(player.potion, __CAP);
  return player;
}

// 0.11.228：深层祈福（abyss-blessings）接入 —— 之前模拟器完全没有建模，等于把「满祝福的深层」
// 当成「零祝福」来测，死亡数被系统性高估（上限时 DPS ×2.1、有效生命 ×1.77）。
// 默认开启；NO_ABYSS_BLESSINGS=1 可复现旧口径。祝福汇总挂在 player.abyssStats 上。
const NO_ABYSS_BLESSINGS = process.env.NO_ABYSS_BLESSINGS === "1";
// 0.11.229 口径核查：逐项对齐 main.js / runtime.js 后，两个字段**故意不接**：
// - moveSpeedMult：线上收益来自风筝走位，模拟器的「玩家移动」只有「超出攻击距离就靠近」，
//   接上只会让角色更快贴脸 → 承伤上升。实测接入后灰烬法师 F311 从 0 死变 8 死，是伪影，必须不接。
// - expMult / goldMult：单层模拟不结算跨层成长（经验、金币买装都在 runClass 之前完成），接了也无效果。
function abyssBlessStats(player) {
  return NO_ABYSS_BLESSINGS ? BASE_BLESSING_STATS : player.abyssStats || BASE_BLESSING_STATS;
}

// 0.11.228：深层祝福的「每 5 秒回复 regenPctPer5s 最大生命」。
function advanceBlessingRegen(player) {
  const bless = abyssBlessStats(player);
  if (!bless.regenPctPer5s) return;
  // 模拟固定步长 1/30 秒（与 simulateMap 内的 DT 同值，这里不能直接引用其局部常量）。
  const cap = maxHp(player);
  // 与 main.js「0.10.81 回春」同口径：满血时清零计时，残血才累计，避免残血瞬间连跳。
  if (player.hp <= 0 || player.hp >= cap) {
    player.blessRegenTimer = 0;
    return;
  }
  player.blessRegenTimer = (player.blessRegenTimer || 0) + 1 / 30;
  if (player.blessRegenTimer < 5) return;
  player.blessRegenTimer -= 5;
  player.hp = Math.min(cap, player.hp + Math.max(1, Math.round(cap * bless.regenPctPer5s)));
}

function maxHp(player) {
  const bonus = Object.keys(EQUIPMENT_SLOTS).reduce((sum, slotKey) => sum + equipmentHpBonus(player.equipment[slotKey], slotKey), 0);
  return Math.round((player.hero.hp + player.level * 18 + bonus) * abyssBlessStats(player).maxHpMult);
}

function playerDefense(player) {
  const base = Object.keys(EQUIPMENT_SLOTS).reduce(
    (sum, slotKey) => sum + equipmentDefenseBonus(player.equipment[slotKey]),
    player.hero.defense
  );
  return Math.round(base * abyssBlessStats(player).defenseMult);
}

function playerWeaponPower(player) {
  return Object.values(player.equipment).reduce((sum, item) => sum + effectiveItemPower(item), 0);
}

// 只算武器槽有效战力；第 7 关保底看的是“武器”而不是全身装备。
function weaponSlotPower(player) {
  return player.equipment.weapon ? effectiveItemPower(player.equipment.weapon) : 0;
}

// 装备可用性判断：非材料/消耗品/货币的物品可以穿戴。
const WEARABLE_SLOTS = new Set([
  "weapon",
  "helmet",
  "neck",
  "armor",
  "braceletL",
  "braceletR",
  "ringL",
  "ringR",
  "belt",
  "boots",
  "medal",
  "talisman"
]);

// ---------- 战斗结算（与 main.js 同一公式） ----------
function damageBucket(attacker) {
  // 0.11.26：首领召唤物单列 summon，避免「首领召出来的小怪」被算进清怪段的普通怪，
  // 否则 F3 的「普通怪占比」会把召唤伤害也算进去，归因失真。
  if (attacker.summoned) return "summon";
  return attacker.boss ? "boss" : attacker.elite ? "elite" : "normal";
}

// 0.10.98：守财/护卫是精英词缀，不随 --no-abilities 关闭；抽成独立函数，
// 保证“关怪物主动技能”时词缀仍然生效。
function applyAffixDefense(player, target, damage, entities) {
  if (NO_AFFIXES || damage <= 0) return damage;
  // 守财：精英离刷新点 140px 外受伤 -40%，与 main.js 的 hoardDamageMult 同源。
  if (target.elite) {
    const away = Math.hypot(target.x - (target.spawnX ?? target.x), target.y - (target.spawnY ?? target.y));
    const mult = hoardDamageMult(target, away);
    if (mult < 1) damage = Math.max(1, Math.round(damage * mult));
  }
  // 护卫：Boss 挨打时，附近带 guardian 的精英代扛 30%，会掉血、会死。
  // 与 main.js 一致：先由护卫分摊，再进入 lethalSave；护卫死亡不额外触发分裂/毒爆（模拟器未建模）。
  if (target.boss) {
    const guardian = entities.find(
      (entity) =>
        entity.alive && !entity.friendly && !entity.boss && hasAffix(entity, "guardian") && distance(entity, target) <= GUARDIAN_RANGE
    );
    if (guardian) {
      const shared = Math.min(damage, Math.max(1, Math.round(damage * GUARDIAN_RATIO)));
      guardian.hp = Math.max(0, guardian.hp - shared);
      damage -= shared;
      if (guardian.hp <= 0) guardian.alive = false;
    }
  }
  return damage;
}

// 0.11.233：线上法师普攻要 8 点法力（不足则整次出手被拒绝）。MANA_GATE=0 可关掉做二分对照。
function manaReady(player) {
  if (!MANA_GATE) return true;
  if (player.classId !== "mage") return true;
  return player.resource >= MAGE_BASIC_COST;
}

function attackTarget(player, target, multiplier, kind, entities = []) {
  let { damage } = computeDamage({
    target,
    hero: player.hero,
    player,
    multiplier,
    kind,
    fastForward: false,
    random: RNG
  });
  // 0.11.24：矿尘（dust）图玩家造成的伤害 ×0.92（线上 threatDamageMultiplier，安全区内不压）。
  // 效果不是直接扣血，而是清怪变慢 → 怪物出手窗口变长 → 承伤上升，必须乘在伤害上才算得对。
  damage *= player.threatDamageMult || 1;
  // 0.11.228：深层祝福 —— 全局伤害与技能伤害分开（与线上 abyssStat("damageMult") / skillDamageMult 同口径）。
  {
    const bless = abyssBlessStats(player);
    damage *= bless.damageMult || 1;
    if (kind !== "普通" && kind !== "火球" && kind !== "道符") damage *= bless.skillDamageMult || 1;
  }
  // 0.11.3：与 main.js 同源的距离衰减。0.11.5 起模拟玩家会按力场边界走到 195，
  // 但这一层仍必须接：防止未来站位逻辑回退，也让非法/边界距离按真实规则结算。
  damage = applyRangeWard(damage, distance(player, target), target.rangeWard);
  // 0.11.224：按「出手类型」累计对首领的实伤与次数（战士 破甲/范围/冲锋/普通/爆发，
  // 法师 火球/炎弹/范围/穿透/爆发）。上一版只有总实伤，无法回答「法师是伤害低还是出手少」。
  if (target.boss) {
    player.byKind = player.byKind || {};
    const slot = (player.byKind[kind] = player.byKind[kind] || { d: 0, n: 0 });
    slot.d += damage;
    slot.n += 1;
  }
  if (NO_ABILITIES) {
    damage = applyAffixDefense(player, target, damage, entities);
    target.hp = Math.max(0, target.hp - damage);
  } else {
    // 0.10.96：把怪物的防御被动纳入 TTK。以前只扣裸伤害，带 firstHitReduce /
    // lowHpReduce / lethalSave 的精英会被明显低估坦度。
    const passives = target.abilities?.passives || [];
    const defended = applyDefensePassives({
      passives,
      damage,
      ctx: {
        hpRatio: target.hp / Math.max(1, target.maxHp),
        firstHit: !target.firstHitSeen,
        melee: player.hero.range <= 100
      },
      random: RNG
    });
    damage = defended.damage;
    if (defended.consumed.includes("firstHitReduce")) target.firstHitSeen = true;
    damage = applyAffixDefense(player, target, damage, entities);
    const saved = resolveLethalSave({
      passives,
      hp: target.hp,
      maxHp: target.maxHp,
      damage,
      usedLethalSave: target.usedLethalSave
    });
    target.hp = Math.max(0, saved.hp);
    if (saved.saved) target.usedLethalSave = true;
  }
  // 0.11.223 首领 DPS 诊断：只记「打到首领身上的实伤」，用来解释「法师首领战耗时是战士 2.4 倍」。
  if (target.boss && damage > 0) {
    player.bossDamageDealt = (player.bossDamageDealt || 0) + damage;
    player.bossHitsDealt = (player.bossHitsDealt || 0) + 1;
  }
  // 0.11.15 与 main.js 同源：普通怪/精英挨了实伤立刻仇恨（补上「远程打靶不还手」的漏洞）。
  if (damage > 0 && !target.boss && target.hp > 0) target.aggro = true;
  player.charge = clamp(player.charge + (target.boss ? 7 : 10), 0, 100);
  // 0.11.23 反伤补全：此前模拟器只算「怪掉血」，完全没算「带 meleeReflect 的怪把伤害反噬给玩家」
  // （main.js resolveDamage 的 reflectDamage 分支）。带反伤的怪分布在苍月群岛 / 龙脉地宫 /
  // 烬火魔域 / 神魔战场四章，战士道士每关都在近战砍，等于长期少记一块承伤。
  // 口径完全照线上：只对 kind 为 普通/破甲/冲锋 的命中结算（法师普攻线上走火球 kind="火球"，不触发），
  // 入场无敌期间不反（reflectDamage 内部判断），单次封顶 35% 最大生命。
  if (damage > 0 && !NO_REFLECT) {
    const meleeKind = kind === "普通" || kind === "破甲" || kind === "冲锋";
    if (meleeKind) {
      // 0.11.341：与线上同源——带时钟与每秒反伤预算桶（`state.player.reflectBudget` 的镜像）。
      if (!player.reflectBudget) player.reflectBudget = { t: NaN, used: 0 };
      const reflected = reflectDamage(target.abilities?.passives || [], damage, {
        invulnerable: player.invulnerable,
        maxHp: maxHp(player),
        now: player.elapsed,
        budget: player.reflectBudget
      });
      if (reflected > 0) {
        player.hp = Math.max(0, player.hp - reflected);
        // 反伤记到「反你的那只怪」的桶里，保证 CSV 三列之和仍等于本关真实承伤（自检才不会误报）。
        const reflectBucket = damageBucket(target);
        player.damageBuckets[reflectBucket] += reflected;
        player.hitBuckets[reflectBucket] += 1;
        player.reflectTaken = (player.reflectTaken || 0) + reflected;
        if (player.hp <= 0) player.lastKiller = `${target.name}·反伤`;
      }
    }
  }
  // 0.11.233：火球灼烧。线上 updateFireballs 在结算后立刻挂 3 秒灼烧（每跳 8% 实伤，刷新取较高值）。
  // 只对「火球类」出手生效：法师普攻 kind="火球"、炎弹术 kind="炎弹"；战士/道士没有这个 debuff。
  if (!NO_BURN && damage > 0 && target.hp > 0 && (kind === "火球" || kind === "炎弹")) {
    const tick = Math.max(1, Math.round(damage * MAGE_BURN_RATIO));
    target.burnDamage = target.burnTimer > 0 ? Math.max(target.burnDamage || 1, tick) : tick;
    target.burnTimer = MAGE_BURN_SECONDS;
    target.burnTick = 1;
  }
  if (target.hp <= 0) target.alive = false; // 血量归零即死亡，与主循环 defeat 一致
  return target.hp <= 0;
}

// 0.10.95 旧口径：每帧只取最近一个攻击者，普通怪 dt*0.32、Boss dt*0.6。
// 保留为 --legacy 的严格对照组，不参与默认结算。
function takeHitsLegacy(player, entities, dt) {
  if (player.invulnerable > 0) return false;
  const attacker = entities
    .filter((entity) => entity.alive && distance(player, entity) < entity.radius + 70)
    .sort((a, b) => distance(player, a) - distance(player, b))[0];
  if (!attacker) return false;
  if (RNG() <= dt * (attacker.boss ? 0.6 : 0.32)) {
    let amount = computeIncomingDamage({
      attack: attacker.attack,
      attackerLevel: attacker.level,
      defense: playerDefense(player)
    });
    // 0.11.219 诊断（legacy 路径）：道士专属承伤倍率，跟随档位或 env 覆盖。
    const legacyMult = DMG_TAOIST_OVERRIDE || player.incomingMult || 1;
    if (legacyMult !== 1 && player.classId === "taoist") amount = Math.max(1, Math.round(amount * legacyMult));
    player.hp = Math.max(0, player.hp - amount);
    const bucket = damageBucket(attacker);
    player.damageBuckets[bucket] += amount;
    player.hitBuckets[bucket] += 1;
    if (attacker.boss && attacker.poisonStacks) {
      player.poison = clamp(player.poison + 1, 0, 5);
      player.poisonSource = bucket;
    }
    return player.hp <= 0;
  }
  return false;
}

// 0.10.97 默认承伤：复刻 main.js 的「前摇 → 出手 → 全局闸门 → 单怪冷却」。
// 旧 v2 虽然注释写了闸门，但实际仍是每帧掷骰，首领能在 0.1–0.4 秒内连打两下；
// 这里改为显式状态机，并把攻击形态、多段、重击后摇、同类增伤、残血增伤与毒被动保留。
// 注意：--no-abilities 仍走本函数，只是 abilities 为空，避免把「关技能」和「回旧口径」混为一谈。
function resolveMonsterStrike(player, attacker, entities, shape) {
  const passives = attacker.abilities?.passives || [];
  const bucket = damageBucket(attacker);
  const packRange = packHuntRange(passives);
  const allyCount = entities.filter(
    (entity) =>
      entity.alive &&
      !entity.friendly &&
      !entity.boss &&
      entity.name === attacker.name &&
      entity.id !== attacker.id &&
      distance(attacker, entity) <= packRange
  ).length;
  let attackPower = attacker.attack * shape.damageMult;
  // 灰烬形态二阶段：首领残血 ≤50% 后攻击力放大（只影响打死首领那一段）。
  // 0.11.210：灰烬档自带 phaseMult 1.2，默认跟随档位；BOSS_ASHEN_PHASE 环境变量仍可覆盖。
  const phaseMult = TIER_NO_PHASE ? Math.max(BOSS_ASHEN_PHASE, 1) : Math.max(BOSS_ASHEN_PHASE, tier?.phaseMult || 1);
  if (attacker.boss && phaseMult > 1 && attacker.hp <= attacker.maxHp * 0.5) attackPower *= phaseMult;
  attackPower *= packHuntMultiplier(passives, allyCount);
  attackPower *= lowHpDamageMultiplier(passives, attacker.hp / Math.max(1, attacker.maxHp));
  attackPower *= enrageMultiplier(passives, player.hp / Math.max(1, maxHp(player)));
  // 0.10.98 回响：玩家 3 秒内放过技能，这次命中附带余波伤害。
  if (!NO_AFFIXES) attackPower *= echoDamageMult(attacker, player.lastSkillAge ?? 99);
  // 0.11.258 诊断：近战对首领蓄力普攻的 hit&run 躲避（默认关闭，仅模拟器）。
  if (!ENGAGE_MELEE && MELEE_KITE > 0 && attacker.boss && player.classId === "warrior" && RNG() < MELEE_KITE) {
    player.kiteCount = (player.kiteCount || 0) + 1;
    return false;
  }
  // 0.11.260 诊断：远程拉开距离（道士/法师射程 185/220 均在首领 reach 之外）。
  if (!ENGAGE_MELEE && RANGED_KITE > 0 && attacker.boss && player.classId !== "warrior" && RNG() < RANGED_KITE) {
    player.kiteCount = (player.kiteCount || 0) + 1;
    return false;
  }
  // 0.11.261 诊断：精英普攻的同一层失真。精英 reach 与首领同源（radius+70），
  // 远程玩家同样站不进去；0.11.260 只修了首领这一路，A 段「精英普攻」死因仍是站桩口径。
  if (RANGED_KITE_ELITE > 0 && attacker.elite && player.classId !== "warrior" && RNG() < RANGED_KITE_ELITE) {
    player.kiteEliteCount = (player.kiteEliteCount || 0) + 1;
    return false;
  }
  // 法师保命工具（诊断）：闪避先判定（完全免伤），护盾再按就绪状态吃一刀。
  if (player.classId === "mage" && MAGE_BLINK > 0 && RNG() < MAGE_BLINK) {
    player.dodgeCount = (player.dodgeCount || 0) + 1;
    return false;
  }
  let shieldMult = 1;
  if (player.classId === "mage" && MAGE_SHIELD > 0 && (player.shieldCd || 0) <= 0) {
    shieldMult = 1 - MAGE_SHIELD;
    player.shieldCd = MAGE_SHIELD_CD;
    player.shieldCount = (player.shieldCount || 0) + 1;
  }
  const hits = Math.max(1, shape.multiHit);
  let total = 0;
  for (let hitIndex = 0; hitIndex < hits; hitIndex += 1) {
    total += incomingAmount({
      attack: attackPower / hits,
      attackerLevel: attacker.level,
      defense: playerDefense(player),
      boss: attacker.boss
    });
  }
  total *= shieldMult;
  // 0.11.257 诊断开关（只在本模拟器生效，不进产物）：前 10 关单次受击上限。
  // 假设：战士 A 段死于「首领一刀占掉半个血池」，封顶比降怪物攻击更精准——
  // 降攻击会破坏 4→5 关的手工图/生成图衔接（单测 405 明令禁止），封顶不动怪物曲线。
  if (EARLY_HIT_CAP > 0 && (player.stageNo || 0) <= 10 && (player.abyssFloor || 0) === 0) {
    total = Math.min(total, Math.max(1, Math.round(maxHp(player) * EARLY_HIT_CAP)));
  }
  // 0.11.219：线上口径的「按职业承伤倍率」（灰烬档道士 ×1.08），进图时写进 player.incomingMult；
  // DMG_TAOIST 是扫描用的覆盖开关（0 = 跟随档位）。
  const dmgMult = DMG_TAOIST_OVERRIDE || player.incomingMult || 1;
  if (dmgMult !== 1) total = Math.max(1, Math.round(total * dmgMult));
  // 0.11.247：深层单次受击封顶（与线上 capDeepHit 同源）。
  total = capDeepHit(total, maxHp(player), player.abyssFloor || 0);
  player.hp = Math.max(0, player.hp - total);
  // 0.11.200：记录致死来源，用于回答「到底是谁打死的」——没有这个，所有护盾/闪避调整都只能靠猜。
  if (player.hp <= 0) {
    player.lastKiller = attacker.boss ? "首领普攻" : attacker.elite ? "精英普攻" : "杂兵普攻";
    applyLethalGuard(player);
  }
  player.damageBuckets[bucket] += total;
  player.hitBuckets[bucket] += 1;
  // 0.11.338：按怪名分桶（只记怪打玩家的量，不含危险区/威胁）。
  {
    const who = attacker.boss ? `${attacker.name || "首领"}` : `${attacker.name || "未知怪"}${attacker.elite ? "（精英）" : ""}`;
    player.hitBucketsByName[who] = (player.hitBucketsByName[who] || 0) + total;
  }
  if (attacker.boss && attacker.poisonStacks) {
    player.poison = clamp(player.poison + 1, 0, 5);
    player.poisonSource = bucket;
  } else {
    const poison = rollPassive(passives, "poison", RNG);
    if (poison.triggered) {
      player.poison = clamp(player.poison + (poison.params?.stacks || 1), 0, 5);
      player.poisonSource = bucket;
    }
  }
  return player.hp <= 0;
}

// 0.11.17 章节规则解析：把 "51:3,71:2" 解析成 [{at:51,value:3},{at:71,value:2}]（按关卡升序）。
function parseChapterRules(raw) {
  return (raw || "")
    .split(",")
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const [at, value] = pair.split(":").map(Number);
      return { at, value };
    })
    .filter((rule) => Number.isFinite(rule.at) && Number.isFinite(rule.value))
    .sort((a, b) => a.at - b.at);
}

// 0.11.17 首领可及距离按章节放开（只测方案，不改线上数值）：
// 线上 Boss reach=(radius+70)*形状倍数≈110，法师 220 / 道士 185 永远在范围外。
// BOSS_REACH_BY_CHAPTER="51:2.4" → 第 51 关起 ×2.4（≈264，覆盖法师射程），前 50 关保持线上口径；
// BOSS_REACH 仍是全局倍率，两者相乘。这样测出来的才是「只改后段」的方案，而不是把前期也一起改坏。
const BOSS_REACH_GLOBAL = Math.max(1, Number(process.env.BOSS_REACH) || 1);
// 0.11.18 首领追击诊断：BOSS_CHASE = 首领移动速度相对玩家速度的倍率（0 = 线上口径，首领完全静止）。
// 线上 updateBoss 没有任何移动逻辑，远程站 220/185 永远不会被贴脸；
// "让首领走过去"比"把手臂拉长到 242"手感自然，这里把两种改法放在同一口径下对比。
const BOSS_CHASE = Math.max(0, Number(process.env.BOSS_CHASE) || 0);
// 0.11.194 §4-4 诊断：BOSS_CHASE_FROM=51 表示只让第 51 关及之后的首领追击。
// 线上 BOSS_CHASE 只是一个 URL 开关（全关生效），「只对后段生效」必须先在这里验证收益/风险，才值得改线上。
const BOSS_CHASE_FROM = Math.max(0, Number(process.env.BOSS_CHASE_FROM) || 0);
// 0.11.222 深层诊断：ABYSS_CHASE = 深层（abyss-F*）首领的基础追击倍率。
// 背景：常规档 chase=0，法师 220 射程站在仇恨圈外，首领战 dmgBoss 恒为 0（零风险）。
// 这里用来量「给首领加追击后远程会不会真的挨打」；实测 1.02 更差、1.10 与基线持平 → 该方向已证伪。
const ABYSS_CHASE = Math.max(0, Number(process.env.ABYSS_CHASE) || 0);
// 0.11.23 反伤诊断开关：NO_REFLECT=1 回到 0.11.22 口径（模拟器完全不结算 meleeReflect 反噬），
// 用来做「加反伤前 / 后」的干净对照，也方便未来怀疑反伤记账时一键关掉。
const NO_REFLECT = process.env.NO_REFLECT === "1";
// 0.11.195 §4-5：道士普攻线上已改成 kind="道符"（不再按近战吃 meleeReflect 反噬），
// 模拟器默认跟随线上；TAOIST_KIND=普通 是改动前的回退口径，用于对照反伤占比（11.1% → 0%）。
const TAOIST_KIND = process.env.TAOIST_KIND || "道符";
// 0.11.217：治疗口径对齐线上。线上「生息法阵」是 4 秒 × 8% 最大生命（站满 = 32%），
// 而模拟器一直用「0.28 × 基础生命（hero.hp）」—— 道士基础生命 280 → 78 点，满装最大生命约 1,390 时只有 5.6%，
// 把治疗强度低估了 5 倍，导致所有道士相关结论都偏「更容易死」（0.11.213 关号口径之后第二处建模偏差）。
// 默认按满额 32%（上限假设：玩家站满法阵）；TAOIST_HEAL_PCT=0 可回退旧口径做历史对照。
const TAOIST_HEAL_PCT = Math.min(1, Math.max(0, Number(process.env.TAOIST_HEAL_PCT ?? 0.32) || 0));
// 0.11.219 诊断：道士承伤倍率（灰烬档「道士专属压力」候选旋钮）。
// 0.11.217/0.11.218 的归因显示道士每关承伤 997，比战士 1346 低 26%、比法师 1394 低 29%，
// 根因是远程站位 + 骨卫挡刀，压治疗/压药水都无效（治疗 5%→32% 只让死亡 73→50）。
// 这里给一个只对道士生效的承伤倍率，用来验证「按职业加压」能不能把它拉回 3.0–4.0 死/卷。
// 默认 1 = 完全不影响现有结论。
// 0 = 跟随档位配置（线上 byClass[职业][2]）；> 0 = 诊断覆盖。
// 0.11.257 诊断：前 10 关单次受击上限（占最大生命比例，0 = 关闭）。
const EARLY_HIT_CAP = (() => {
  const raw = Number(process.env.EARLY_HIT_CAP || 0);
  return Number.isFinite(raw) && raw > 0 ? Math.min(1, raw) : 0;
})();

// 0.11.258 诊断：近战 hit&run 躲避率（只对首领蓄力普攻生效，默认 0 = 线上口径）。
// 背景：战士 range 70 < 首领 reach ≈110，模拟器里近战玩家可以完全不挨打，
// 而首领 windup 0.6s × 战士移速 218 = 可后撤 130px > 距离差 40px，真实玩家理论上能躲掉大部分首领普攻。
// 所以「战士 A 段 16 死」里有多少是建模失真，只有把这一层建出来才知道。
const MELEE_KITE = Math.min(0.95, Math.max(0, Number(process.env.MELEE_KITE) || 0));

// 0.11.260 诊断：远程「站桩失真」修正率（只对法师/道士 + 首领普攻生效，默认 0 = 线上口径）。
// 背景：道士普攻射程 185、法师 220，都远大于首领 reach ≈110，真实玩家会站在环外输出，
// 只有被追到贴身时才会挨首领普攻；而模拟器里远程玩家从不移动，一旦被 chase 贴上就 100% 吃刀。
// RANGED_KITE=x 让每次首领普攻有 x 概率「玩家已重新拉开距离 → 落空」，用来量化 D 段远程死亡里
// 有多少是建模失真、有多少是真实必死。
const RANGED_KITE = Math.min(0.95, Math.max(0, Number(process.env.RANGED_KITE) || 0));
// 0.11.261 诊断：精英普攻的远程躲避率（默认 0 = 线上口径）。
const RANGED_KITE_ELITE = Math.min(0.95, Math.max(0, Number(process.env.RANGED_KITE_ELITE) || 0));
// 0.11.440：`ENGAGE=melee` —— 模拟「会按技能、把自己送进近战」的打法。
// 真机实测（deep:anchor）：站射程只普攻 46/秒承伤；按 1/2/3 技能后距离 220→1，承伤 129/秒（全来自首领普攻 430/次）。
// 模拟器只会第一种打法，所以深层永远 0 死。这个开关让首领普攻无视距离/风筝直接命中，用来量第二种打法。
// 支持 `ENGAGE=melee`（100% 贴脸）或 `ENGAGE=0.5`（一半时间贴脸）——「玩家有时贴脸」的混合打法。
const ENGAGE_P = (() => {
  const raw = String(process.env.ENGAGE || "").trim();
  if (raw === "melee") return 1;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
})();
const ENGAGE_MELEE = ENGAGE_P > 0;

const DMG_TAOIST_OVERRIDE = Math.min(3, Math.max(0, Number(process.env.DMG_TAOIST ?? 0) || 0));
// 0.11.24 地图威胁开关：NO_THREAT=1 回到 0.11.23 口径（完全不结算 heat/storm/rot/dust），
// 用于逐位复现上一版数字、证明本轮变化只来自威胁这一层。
const NO_THREAT = process.env.NO_THREAT === "1";
// 0.11.26 首领召唤开关：NO_SUMMON=1 回到 0.11.25 口径（坑道尸皇阶段 1 不召任何小怪）。
// 坑道尸皇是 100 关里唯一带 summonMob 的首领，这个开关是用来做「建模前/后」干净对照的。
const NO_SUMMON = process.env.NO_SUMMON === "1";
// 0.11.24 单类归因：THREAT_ONLY="heat" 只让灼热图生效、其余威胁图当作无威胁，
// 用来把「战士死亡 9→18」拆到具体机制上，避免只看合计。
const THREAT_ONLY = process.env.THREAT_ONLY ? new Set(process.env.THREAT_ONLY.split(",").map((s) => s.trim())) : null;
// LEGACY 也要整层关掉，否则 0.10.95 旧口径的对照数字会被 0.8.80 的威胁污染。
const threatEnabledFor = (threat) => !LEGACY && !NO_THREAT && !(THREAT_ONLY && !THREAT_ONLY.has(threat.id));
const BOSS_REACH_BY_CHAPTER = parseChapterRules(process.env.BOSS_REACH_BY_CHAPTER);
// 0.11.27 危险区躲避率参数化：模拟器把「红圈是否命中」抽象成一个固定概率，
// 默认近战躲 40%（命中 60%）、远程躲 80%（命中 20%）。但线上 spawnHazard 的四种形态
// 落点完全不同：logs 在玩家附近 ±100 随机落（半径 50）、sting 直接落在玩家脚下、
// devour/crack 落在首领前方 80–200（半径 70/55）。同一个躲避率不可能同时描述这四种，
// 所以把它做成可调参数，只用来量「结论对这条假设有多敏感」，不改默认手感。
const hazardDodge = (raw, fallback) => {
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(0.99, Math.max(0, value));
};
const HAZARD_DODGE_MELEE = hazardDodge(process.env.HAZARD_DODGE_MELEE, 0.4);
const HAZARD_DODGE_RANGE = hazardDodge(process.env.HAZARD_DODGE_RANGE, 0.8);
// 0.11.27 危险区改「几何落点」：线上 spawnHazard 按 specialKind 决定落点与半径——
// logs 在玩家附近 ±100 随机落（半径 50）、sting 直接落在玩家脚下（半径 55）、
// devour/crack 落在首领前方随机角度 80–200 处（半径 70/55）。
// 旧口径用一个固定躲避率同时描述四种形态，等于把「站桩会不会被覆盖」和「看到预警会不会走出圈」
// 混成一个数；现在把两件事拆开：几何部分按 main.js 逐字重放（零自由参数），
// 反应部分由 HAZARD_REACT 显式表达，0 = 站桩上界（默认，与「不风筝」假设一致）、1 = 完美走位。
// 默认 0.8：玩家注意到 1.2s 预警就会走出圈，20% 因贪输出/没注意被覆盖。
// 这个数没有实测依据，所以它被显式做成参数：HAZARD_REACT=0 是站桩上界、=1 是完美走位下界，
// 结论必须放在这条区间里读（0.11.27 文档给了 0/0.6/0.8/1 四档）。
const HAZARD_REACT = hazardDodge(process.env.HAZARD_REACT, 0.8);
const HAZARD_LEGACY = process.env.HAZARD_LEGACY === "1";
// 0.11.198 §4-8 诊断：BOSS_ARMOR_PIERCE=0.6 → 第 BOSS_ARMOR_PIERCE_FROM 关（默认 51）起的首领攻击
// 有 60% 比例无视防御减免（破甲）。这条只存在于模拟器里，线上没有实现——先用数据回答
// 「破甲能不能撬动战士后段零死，而对低防御的法师影响多大」，再决定要不要做进游戏。
const BOSS_ARMOR_PIERCE = Math.min(1, Math.max(0, Number(process.env.BOSS_ARMOR_PIERCE) || 0));
const BOSS_ARMOR_PIERCE_FROM = Math.max(1, Number(process.env.BOSS_ARMOR_PIERCE_FROM) || 51);
// 0.11.199 §4-9 诊断：BOSS_ASHEN_PHASE=1.2 → 首领生命 ≤50% 后攻击力 ×1.2（灰烬形态二阶段的上界候选）。
// 首领残血才有变化，所以它只影响「能不能打死首领」这一段，不会像破甲那样被防御减免吃掉。
const BOSS_ASHEN_PHASE = Math.min(3, Math.max(1, Number(process.env.BOSS_ASHEN_PHASE) || 1));
// 0.11.200 §4-10 诊断：法师保命工具（只对 classId=mage 生效，其它职业逐字不变）。
// MAGE_SHIELD=0.4 → 护盾就绪时这次承伤减免 40%（一次护盾吃一刀，冷却 MAGE_SHIELD_CD 秒）；
// MAGE_BLINK=0.25 → 每次受击有 25% 概率完全闪避（等效位移/翻滚）。
// 两条都只改「承伤侧」，不碰输出与站位，用来回答「法师前段 25 死是不是缺一个保命键」。
const MAGE_SHIELD = Math.min(1, Math.max(0, Number(process.env.MAGE_SHIELD) || 0));
const MAGE_SHIELD_CD = Math.max(1, Number(process.env.MAGE_SHIELD_CD) || 8);
const MAGE_BLINK = Math.min(0.9, Math.max(0, Number(process.env.MAGE_BLINK) || 0));
// 0.11.207 口径修正：法师「余烬护体」0.11.200 已上线（game/src/classes/mage.js 的 emberGuard.cooldown=45，
// 致命一击留 1 血 + 驱散中毒），但模拟器默认还是 0（= 不建模）——于是 §3 基线与所有「对照组」
// 都跑在「线上没有这个被动」的旧世界里，法师死亡被系统性高估（20 种子实测 25 → 18）。
// 现在默认值直接取线上职业配置，只有显式 MAGE_LASTSTAND_CD=0 才关掉；
// 对照组（matrix 的 baseline 留空 env）从此真的等于线上口径。
// 用法：MAGE_LASTSTAND_CD=12 可压低冷却做敏感性对照；MAGE_LASTSTAND_CLEAN=0 可关掉驱毒。
const LIVE_EMBER_GUARD_CD = Math.max(0, Number(CLASSES.mage?.emberGuard?.cooldown) || 0);
const MAGE_LASTSTAND_CD =
  process.env.MAGE_LASTSTAND_CD === undefined ? LIVE_EMBER_GUARD_CD : Math.max(0, Number(process.env.MAGE_LASTSTAND_CD) || 0);
// 线上护体同时驱毒（否则留 1 血会被下一跳毒立刻补死），默认跟随线上；MAGE_LASTSTAND_CLEAN=0 可关。
const MAGE_LASTSTAND_CLEAN = process.env.MAGE_LASTSTAND_CLEAN !== "0";
// POISON_CAP_RATIO=0.12 → 中毒单跳伤害不超过最大生命的 12%（0 = 关闭）。
// 死因统计里中毒是法师第二死因（5/25），而战士生命 350 时毒 5 层单跳 20 只占 5.7%——封顶只压低生命职业。
// 0.11.233 口径补全（法师专有两处，此前模拟器全缺）：
// ① 法力门槛：线上 main.js normalAttack 里 normalAttackCost = classId === "mage" ? 8 : 0，
//    法力不足直接 return——不放技能、不进冷却、不扣任何东西。模拟器旧版只把 resource 减到 0 仍然照打，
//    等于让法师「无蓝也能连射」，法师的出手频率与 DPS 一直被高估。
// ② 火球灼烧：线上 updateFireballs 命中后挂 3 秒灼烧（每跳 = round(实伤 × 0.08)，每秒一跳，刷新取较高值，
//    main.js:2670-2674 / 2699-2709）。模拟器旧版完全没有灼烧，法师的实伤被低估。
// 两者方向相反，必须一起补，否则任何一个方向的结论都是假的。MANA_GATE=0 / NO_BURN=1 只用于二分对照。
// 0.11.233：线上 main.js 的 MAGE_BASIC_COST 已改为 0（法师普攻不耗蓝），模拟器默认跟随；
// 环境变量仍可覆盖，用于复现「0.11.232 及以前」的旧口径或做二分对照。
const MAGE_BASIC_COST = Number.isFinite(Number(process.env.MAGE_BASIC_COST)) ? Number(process.env.MAGE_BASIC_COST) : 0;
const MANA_GATE = process.env.MANA_GATE !== "0";
const MAGE_BURN_RATIO = 0.08;
const MAGE_BURN_SECONDS = 3;
const NO_BURN = process.env.NO_BURN === "1";
// 诊断旋钮：MAGE_RESOURCE_MULT 放大法师法力上限（回复按上限比例，故同比例上升），
// 用来回答「法力随成长要放大多少倍，法师首领战才回到战士量级」。默认 1 = 线上现状。
const MAGE_RESOURCE_MULT = Math.max(0.1, Number(process.env.MAGE_RESOURCE_MULT) || 1);
// 诊断旋钮：MAGE_HIT_RESOURCE = 法师每次出手的回蓝（0.11.234 线上默认 2，与战士 +6 / 道士 +4 同构）。
// 用途：法师此前是唯一没有「出手回资源」的职业（只有 1.92/s 固定回复），深层技能吞吐只有战士 1/5；
// 这个旋钮用来量化「出手回蓝」要多少才够，而不是先改线上再猜。
const MAGE_HIT_RESOURCE = Number.isFinite(Number(process.env.MAGE_HIT_RESOURCE)) ? Math.max(0, Number(process.env.MAGE_HIT_RESOURCE)) : 2;

// 0.11.235：深层首领「震地追踪」口径（线上 main.js 的 WAVE_RULES 同源，由 sim-audit 第 12 项核对）。
// interval 3.2s / damageMult 0.5 / 封顶沿用 hazardCapRatio（默认 70% 生命）。
const WAVE_INTERVAL = Number(process.env.WAVE_INTERVAL) || 3.2;
// 0.11.251：默认 0.5 → 0.35，与 main.js WAVE_RULES.damageMult 同源（远程死因 79–89% 是震波，见该处注释）。
const WAVE_DAMAGE_MULT = process.env.WAVE_DAMAGE_MULT === undefined ? 0.35 : Number(process.env.WAVE_DAMAGE_MULT);
// 落点在脚下、1.2s 预警：原地上约一半能走出去。WAVE_HIT=1 关闭躲避（看最坏情况），=0 完全关闭震波（旧口径对照）。
const WAVE_HIT = process.env.WAVE_HIT === undefined ? 0.5 : Number(process.env.WAVE_HIT);

const POISON_CAP_RATIO = Math.max(0, Number(process.env.POISON_CAP_RATIO) || 0);
// 当前正在模拟的关号（simulateMap 里写入），供破甲口径判断「第 51 关起」。
let CURRENT_STAGE_NO = 0;

// 首领承伤：防御减免按 (1 - pierce) 缩放后再算，等价于「攻击值里有 pierce 比例是真伤」。
function incomingAmount({ attack, attackerLevel, defense, boss }) {
  const base = computeIncomingDamage({ attack, attackerLevel, defense });
  if (!boss || BOSS_ARMOR_PIERCE <= 0 || CURRENT_STAGE_NO < BOSS_ARMOR_PIERCE_FROM) return base;
  const reduction = defense / (defense + 100 + Math.max(0, attackerLevel) * 5);
  return Math.max(1, Math.round(attack * (1 - reduction * (1 - BOSS_ARMOR_PIERCE))));
}

// 0.11.213：参数从「通关数」改成「当前关号」——重打 / 接力口径下通关数恒为 100，
// 拿它当门槛会让所有章节规则在开局就全部生效（线上用的是 stageNumber）。
function bossReachMultiplier(stageNo) {
  let mult = BOSS_REACH_GLOBAL;
  for (const rule of BOSS_REACH_BY_CHAPTER) {
    if (stageNo >= rule.at) mult = BOSS_REACH_GLOBAL * Math.max(1, rule.value);
  }
  return Math.max(1, mult);
}

function takeHits(player, entities, dt, aggroRange = 190) {
  if (LEGACY) return takeHitsLegacy(player, entities, dt);
  // 0.11.23：已经死透就不再推进怪物前摇，避免死后继续记账把承伤抬高。
  if (player.hp <= 0) return true;
  // 全局闸门只在这一处递减；takeHits 每帧调用一次，与 main.js 的 update 节奏一致。
  player.attackGate = Math.max(0, (player.attackGate || 0) - dt);
  let windingUp = 0;
  const readyToWindup = [];
  for (const entity of entities) {
    if (!entity.alive || entity.friendly) continue;
    const rules = entity.boss ? MONSTER_ATTACK_RULES.boss : MONSTER_ATTACK_RULES.normal;
    const step = advanceMonsterAttack(
      { windup: entity.windup, windupTotal: entity.windupTotal, cooldown: entity.attackCooldown },
      dt,
      rules
    );
    entity.windup = step.windup;
    entity.windupTotal = step.windupTotal;
    entity.attackCooldown = step.cooldown;
    const shape = attackShapeConfig(entity.abilities?.attack || "normal", {
      hpRatio: entity.hp / Math.max(1, entity.maxHp),
      rageStacks: entity.rageStacks || 0
    });
    // 0.11.16/0.11.17 Boss 远程威胁诊断：bossReachMultiplier 放大首领普攻可及距离
    // （默认 1 = 线上口径），用于验证「法师 220 / 道士 185 打 Boss，而 Boss reach≈110 根本够不着」。
    const reach = (entity.radius + 70) * (entity.boss ? bossReachMultiplier(player.stageNo) : 1) * shape.rangeMult;
    if (distance(player, entity) <= aggroRange) entity.aggro = true;
    // 0.11.440：ENGAGE=melee 时，首领普攻视为「玩家已贴到身边」——直接判定在范围内，
    // 用来模拟真机上「按技能 ⇒ 距离 220→1 ⇒ 吃首领普攻 430/次」那种打法。
    const inRange = ENGAGE_MELEE && entity.boss && (ENGAGE_P >= 1 || RNG() < ENGAGE_P) ? true : distance(player, entity) <= reach;
    if (step.strike) {
      // 出手即锁全局闸门，不论命中还是落空；狂怒精英在 20% 血以下闸门 ×0.75。
      player.attackGate = rules.gate * shape.gateMult * enrageGateMult(entity);
      // 诊断用：真实闸门下不应再出现 0.5 秒内的连续出手。
      if (player.lastStrikeAt != null && player.elapsed - player.lastStrikeAt < 0.5) player.burstStrikes += 1;
      if (TRACE_STRIKES) {
        console.log(
          `[strike] t=${player.elapsed.toFixed(2)} ${entity.id}/${entity.name} gate=${player.attackGate.toFixed(2)} ` +
            `windup=${entity.windup.toFixed(2)} cd=${entity.attackCooldown.toFixed(2)} inRange=${inRange}`
        );
      }
      player.lastStrikeAt = player.elapsed;
      if (inRange && player.invulnerable <= 0) {
        if (resolveMonsterStrike(player, entity, entities, shape)) return true;
      }
      continue;
    }
    if (step.windup > 0) {
      windingUp += 1;
      continue;
    }
    if (!NO_COOLDOWN && (entity.attackCooldown || 0) > 0) continue;
    if ((entity.boss || entity.aggro) && inRange && player.invulnerable <= 0 && player.attackGate <= 0) {
      readyToWindup.push({ entity, shape, rules });
    }
  }
  // 与 main.js 的 MAX_WINDUP_ATTACKERS=1 一致：同一时间只允许最近的一只怪进入前摇。
  if (readyToWindup.length && windingUp < 1 && player.attackGate <= 0 && player.invulnerable <= 0) {
    const closest = readyToWindup.sort((a, b) => distance(player, a.entity) - distance(player, b.entity))[0];
    const windup = closest.rules.windup * (closest.shape.windupMult || 1);
    closest.entity.windup = windup;
    closest.entity.windupTotal = windup;
    if (TRACE_STRIKES) {
      console.log(
        `[windup] t=${player.elapsed.toFixed(2)} ${closest.entity.id}/${closest.entity.name} ` +
          `winding=${windingUp} gate=${player.attackGate.toFixed(2)} windup=${windup.toFixed(2)}`
      );
    }
  }
  return false;
}

// 毒层持续伤害：每 1.2 秒 poison*4。
// 0.11.200：致命一击保护（法师「残血护体」方向验证）。返回 true 表示这次本该致死被拦下，改成留 1 血。
function applyLethalGuard(player) {
  if (player.hp > 0) return false;
  if (player.classId !== "mage" || MAGE_LASTSTAND_CD <= 0) return false;
  if ((player.lastStandCd || 0) > 0) return false;
  player.hp = 1;
  player.lastStandCd = MAGE_LASTSTAND_CD;
  // 护体同时驱散中毒（否则留 1 血下一跳毒立刻补死，等于白救）；默认与线上一致，可 CLEAN=0 关。
  if (MAGE_LASTSTAND_CLEAN) {
    player.poison = 0;
    player.poisonTimer = 0;
  }
  player.lastStandUsed = (player.lastStandUsed || 0) + 1;
  return true;
}

function tickPoison(player, dt) {
  if (player.poison <= 0) return false;
  player.poisonTimer = (player.poisonTimer || 0) - dt;
  if (player.poisonTimer <= 0) {
    player.poisonTimer = 1.2;
    const before = player.hp;
    const cap = POISON_CAP_RATIO > 0 ? Math.max(1, Math.round(maxHp(player) * POISON_CAP_RATIO)) : Infinity;
    // 0.11.348：毒跳伤乘以深层按职业承伤系数（与 main.js 同源；非深层 incomingMult = 1）。
    const poisonRaw = Math.round(player.poison * 4 * (player.incomingMult || 1));
    player.hp = Math.max(0, player.hp - Math.min(poisonRaw, cap));
    const actual = Math.max(0, before - player.hp);
    if (actual > 0) {
      const bucket = player.poisonSource || "normal";
      player.damageBuckets[bucket] += actual;
      player.hitBuckets[bucket] += 1;
    }
    if (player.hp <= 0) {
      player.lastKiller = "中毒";
      if (applyLethalGuard(player)) return false;
      return true;
    }
  }
  return false;
}

// 0.11.198 §4-9 诊断：LATE_POTION_HEAL=0.5 → 第 51 关起每瓶药只回一半（0.32 生命池 → 0.16）。
// 破甲矩阵证明「减伤侧」撬不动战士后段（防御减免只有 ~10%），于是把怀疑挪到「回复侧」：
// 战士后段能不能活，靠的是药水兑付；这条旋钮就是量「药水回复打折」能把后段压到什么程度。
const LATE_POTION_HEAL = Math.min(3, Math.max(0, Number(process.env.LATE_POTION_HEAL ?? 1)));
// 0.11.343：每瓶药的**基础**回复比例（占最大生命）。0.11.341/342 的文档口径错误（写成 100%）就是
// 因为工具表里看不到这个数，只能凭印象。这里显式导出，工具直接打在表尾注里。
export const POTION_BASE_HEAL_RATIO = 0.32;
// 后段（第 51 关起）药水实际回复比例：基础 0.32 × 后段倍率。
// 0.11.212 诊断：HEAL_MAGE=x 覆盖法师在灰烬档的后段回复倍率（其余职业仍读档位）。
const HEAL_MAGE = Math.min(3, Math.max(0, Number(process.env.HEAL_MAGE || 0)));
function potionHealRatio(player) {
  const late = player.completedMaps >= 50 ? LATE_POTION_HEAL : 1;
  // 0.11.210：灰烬档第 51 关起每瓶只回 50%（线上 healMult），默认 1 = 常规档不变。
  let tierHeal = tierRulesFor(player, player.stageNo || player.completedMaps + 1).healMult;
  if (HEAL_MAGE > 0 && player.classId === "mage" && (player.stageNo || player.completedMaps + 1) >= 51) tierHeal = HEAL_MAGE;
  return POTION_BASE_HEAL_RATIO * late * tierHeal;
}

// 使用药水：生命低于 45% 且背包有药水。
function maybeUsePotion(player) {
  if (player.potion <= 0 || player.hp >= maxHp(player) * 0.45) return;
  player.potion -= 1;
  player.potionUsed += 1;
  if (player.inBossPhase) player.potionUsedBoss += 1;
  else player.potionUsedClear += 1;
  // 0.11.24：腐雾（rot）图药水回复 ×0.72（线上 threatPotionMultiplier，安全区内不压）。
  // 模拟器全程按野外处理，所以腐雾 20 关的药水实际回血低于 32% 生命池。
  const potionMult = player.potionMult || 1;
  const before = player.hp;
  player.hp = clamp(player.hp + Math.round(maxHp(player) * potionHealRatio(player) * potionMult), 0, maxHp(player));
  // 0.11.198：实际回血量单独记账，HP ACCOUNT 校验不再假设「每瓶固定 32%」。
  player.potionHealed = (player.potionHealed || 0) + Math.max(0, player.hp - before);
}

// 0.11.24 地图威胁结算：与 main.js 的 updateThreat 同源（advanceThreat 推进计时）。
// - heat：每 5 秒扣 2% 最大生命，线上 main.js 用 Math.max(1, ...) 夹到 1 血，永不直接致死；
// - storm：每 8 秒在玩家脚下落预警圈（7% 最大生命，走 computeIncomingDamage 防御减免），可致死；
// - tide：只减速不改结算数值，模拟器不建模（会拉长走位时间，属手感层，已在文档标注）；
// - dust / rot 不是事件，分别在 attackTarget（输出 ×0.92）与 maybeUsePotion（回复 ×0.72）里生效。
// safe 恒为 false：清怪/首领段玩家都在野外，按 F 买药在关间、不占用关内计时。
function tickThreat(player, threatRuntime, dt, hero) {
  if (!threatRuntime) return false;
  const events = advanceThreat(threatRuntime, dt, {
    safe: false,
    maxHp: maxHp(player),
    playerX: player.x,
    playerY: player.y
  });
  for (const event of events) {
    if (event.kind === "heat") {
      const before = player.hp;
      player.hp = Math.max(1, player.hp - capDeepHit(event.amount, maxHp(player), player.abyssFloor || 0)); // 线上保底 1 血：灼热只把人烤到残血，收尾还得靠怪
      const actual = Math.max(0, Math.round(before - player.hp));
      if (actual > 0) {
        player.damageBuckets.threat += actual;
        player.hitBuckets.threat += 1;
      }
      continue;
    }
    if (event.kind === "storm") {
      // 线上先 push 一个 1.2s 预警的危险区，再走通用危险区结算；模拟器按一步结算 + 躲避率近似。
      // 躲避率沿用首领红圈同一套假设（近战 40% / 远程 80%），脚下落圈比首领红圈更难躲。
      const dodge = hero.range > 100 ? 0.8 : 0.4;
      if (RNG() <= dodge) continue;
      const amount = computeIncomingDamage({
        attack: event.damage,
        attackerLevel: player.level,
        defense: playerDefense(player)
      });
      const before = player.hp;
      player.hp = Math.max(0, player.hp - amount);
      const actual = Math.max(0, before - player.hp);
      if (actual > 0) {
        player.damageBuckets.threat += actual;
        player.hitBuckets.threat += 1;
      }
      if (player.hp <= 0) player.lastKiller = "雷暴";
      continue;
    }
    // tide：减速 1.6s 到 65%，只影响走位不产生伤害，这里不建模。
  }
  return player.hp <= 0;
}

// 0.10.97 战前/回城补给：真实玩家不会带着 1 瓶药反复冲红沙。
// 只在城镇补到目标瓶数；金币不足时买得起几瓶买几瓶，并计入商店支出。
// 0.11.16 章节递减补给（只测方案，不改线上）：
//   SUPPLY_BY_CHAPTER="51:3,71:2" → 第 51 关起补给上限 3 瓶、第 71 关起 2 瓶。
// 用来把「按章节递减」这个提案原样跑一遍，而不是拿一个全局 --supply 近似。
const SUPPLY_BY_CHAPTER = parseChapterRules(process.env.SUPPLY_BY_CHAPTER);

function supplyTargetFor(stageNo) {
  let target = SUPPLY_TARGET;
  for (const rule of SUPPLY_BY_CHAPTER) {
    if (stageNo >= rule.at) target = rule.value;
  }
  return target;
}

function restockPotions(player, stats, target = supplyTargetFor(player.stageNo)) {
  if (LEGACY || NO_SUPPLY || target <= 0) return 0;
  let bought = 0;
  while ((player.potion || 0) < target) {
    const result = buyShopItem("potion", { gold: player.gold });
    if (!result.ok) break;
    player.gold -= result.price;
    player.potion = (player.potion || 0) + 1;
    stats.goldSpent = (stats.goldSpent || 0) + result.price;
    stats.shopPurchases = (stats.shopPurchases || 0) + 1;
    stats.potionsBought = (stats.potionsBought || 0) + 1;
    bought += 1;
  }
  return bought;
}

// 0.11.256：死亡按段归因。全局死因只能回答「谁打死的」，回答不了「哪一段被打死的」——
// 0.11.255 发现灰烬主线战士 48% 死亡集中在 1–10 关、道士反而集中在 61–100 关，
// 但两段的死因混在一个总数里，无法判断是首领普攻还是杂兵围杀，也就无法定旋钮。
const STAGE_SEGMENTS = [
  { key: "A", name: "1-10关", from: 1, to: 10 },
  { key: "B", name: "11-30关", from: 11, to: 30 },
  { key: "C", name: "31-60关", from: 31, to: 60 },
  { key: "D", name: "61-100关", from: 61, to: 100 }
];
function stageSegment(stageNo) {
  const n = Number(stageNo) || 0;
  return STAGE_SEGMENTS.find((seg) => n >= seg.from && n <= seg.to) || null;
}

// 死亡：回营地 55% 生命 + 3 秒无敌，关卡进度保留。
function handleDeath(player, map, stats, totals = stats) {
  player.deaths += 1;
  stats.deaths += 1;
  // 0.11.200 死因分布：每条路径致死时写 player.lastKiller，这里汇总后立刻清空，避免串到下一次死亡。
  const cause = player.lastKiller || "未知";
  // 0.11.335：死亡也分两段记账（复活后 inBossPhase 不清零，仍算首领战段）。
  if (player.inBossPhase) stats.deathsBoss = (stats.deathsBoss || 0) + 1;
  else stats.deathsClear = (stats.deathsClear || 0) + 1;
  totals.deathCauses = totals.deathCauses || {};
  totals.deathCauses[cause] = (totals.deathCauses[cause] || 0) + 1;
  // 0.11.256：同一份死因再按段记一份（深层 abyssFloor > 0 的关号不落在 A–D 任何一段，自然不计）。
  const seg = stageSegment(player.stageNo);
  if (seg) {
    totals.deathCausesBySeg = totals.deathCausesBySeg || {};
    const bucket = (totals.deathCausesBySeg[seg.key] = totals.deathCausesBySeg[seg.key] || {});
    bucket[cause] = (bucket[cause] || 0) + 1;
  }
  player.lastKiller = null;
  // 0.11.343：死亡瞬间背包里还剩几瓶药 —— 0.11.342 的供需算式「供给 = 1.0 + 药 × 32%」只有
  // 「死时药已喝光」才成立。若死时包里还有药，说明是瞬间爆发/来不及喝（模拟器没有喝药冷却，
  // 所以这里一有药就会喝），那么加供给完全无效。这个数决定下一步该加供给还是削爆发。
  player.deathPotionSum = (player.deathPotionSum || 0) + (player.potion || 0);
  // 0.11.230 口径修正：线上 die() 直接 loadMap(mapId, …, true, true)，复活是**满血 + 满资源 + 3 秒无敌 + 清毒**；
  // 「55% 血 / 45% 资源」是 0.4.4 就已删除的死代码，模拟器却一直沿用 —— 复活血少 → 更容易再死 → 死亡数被高估。
  // DEATH_HEAL=0 可退回旧口径（0.55 / 0.45）做对照。
  const deathHeal = process.env.DEATH_HEAL === "0" ? 0.55 : 1;
  player.hp = Math.round(maxHp(player) * deathHeal);
  player.resource = player.hero.resource * (deathHeal === 1 ? 1 : 0.45);
  player.invulnerable = 3;
  player.poison = 0;
  player.poisonTimer = 0;
  // 0.11.24：死亡回城等于重新进关，威胁计时也重来（线上 loadMap 会重建 state.threat）。
  {
    const __threat = mapThreatFor(player.stageNo);
    player.threatRuntime = threatEnabledFor(__threat) ? createThreatRuntime(__threat) : null;
  }
  player.x = map.townRect.x + map.townRect.w / 2;
  player.y = map.townRect.y + map.townRect.h / 2;
  // 死亡回城也是一次补给窗口；不补的话死亡循环会被“没药”无限放大。
  restockPotions(player, totals);
}

// 0.10.97 前 3 图武器保底：不是改游戏掉落表，而是模拟“如果正式版加了保底会怎样”。
// 只在前 3 图、玩家仍未装备武器、第一只普通怪死亡时触发，避免把后期掉落也一起放大。
function grantGuaranteedWeapon(player, source, map, stats) {
  if (LEGACY || NO_GUARANTEE || source.boss || !player.guaranteedWeaponPending) return;
  if (player.equipment.weapon) {
    player.guaranteedWeaponPending = false;
    return;
  }
  const template = map.drops.find((entry) => entry.slot === "weapon") || COMMON_DROPS.find((entry) => entry.slot === "weapon");
  if (!template) return;
  const affixes = rollAffixes({ level: source.level, random: RNG });
  const item = {
    ...template,
    id: `guarantee-${player.completedMaps}-${player.totalKills}-${Math.floor(RNG() * 1e6)}`,
    x: source.x,
    y: source.y,
    source: source.name
  };
  if (affixes.length) item.affixes = affixes;
  if (player.inventory.length >= 12) {
    const weakest = player.inventory.reduce((worst, entry) => (effectiveItemPower(entry) < effectiveItemPower(worst) ? entry : worst));
    player.inventory = player.inventory.filter((entry) => entry.id !== weakest.id);
  }
  player.inventory.push(item);
  stats.itemsPicked += 1;
  stats.guaranteedWeapons = (stats.guaranteedWeapons || 0) + 1;
  tryEquip(player, "weapon", stats);
  player.guaranteedWeaponPending = false;
  if (TRACE_STRIKES) console.log(`[保底] ${map.id} 首杀 ${source.name} 掉落 ${item.name}`);
}

// 第 7 关武器保底试验：进关时武器槽战力低于阈值，就在本图首只普通怪死亡时补一把本图武器。
// 与“前 3 图空手保底”分开，避免改变前期节奏；只在显式传 --stage7-guarantee=N 时启用。
function grantStage7Guarantee(player, source, map, stats) {
  if (LEGACY || !STAGE7_GUARANTEE || source.boss || !player.stage7GuaranteePending) return;
  if (weaponSlotPower(player) >= STAGE7_GUARANTEE) {
    player.stage7GuaranteePending = false;
    return;
  }
  const template = map.drops.find((entry) => entry.slot === "weapon") || COMMON_DROPS.find((entry) => entry.slot === "weapon");
  if (!template) return;
  const affixes = rollAffixes({ level: source.level, random: RNG });
  const item = {
    ...template,
    id: `stage7-guarantee-${player.totalKills}-${Math.floor(RNG() * 1e6)}`,
    x: source.x,
    y: source.y,
    source: source.name
  };
  if (affixes.length) item.affixes = affixes;
  if (player.inventory.length >= 12) {
    const weakest = player.inventory.reduce((worst, entry) => (effectiveItemPower(entry) < effectiveItemPower(worst) ? entry : worst));
    player.inventory = player.inventory.filter((entry) => entry.id !== weakest.id);
  }
  player.inventory.push(item);
  stats.itemsPicked += 1;
  stats.guaranteedWeapons = (stats.guaranteedWeapons || 0) + 1;
  stats.stage7GuaranteedWeapons = (stats.stage7GuaranteedWeapons || 0) + 1;
  tryEquip(player, "weapon", stats);
  player.stage7GuaranteePending = false;
  if (TRACE_STRIKES) console.log(`[第7关保底] ${map.id} 首杀 ${source.name} 掉落 ${item.name}，武器战力 ${weaponSlotPower(player)}`);
}

// 掉落结算：与 main.js defeat → spawnDrop → collectDrops 的收益一致。
function handleDrops(player, source, map, stats) {
  grantGuaranteedWeapon(player, source, map, stats);
  grantStage7Guarantee(player, source, map, stats);
  // 0.11.238：掉落次数走与线上同一个函数——灰烬档精英至少掉 1 次（旧版模拟器用裸 rollDropCount，
  // 灰烬精英空手被当成常态，等于低估了「打得更难但更肥」里的后半句）。
  const rolls = rollDropCountFor({ source, difficultyId: DIFFICULTY_ID, random: RNG });
  for (let roll = 0; roll < rolls; roll += 1) {
    const item = rollDropItem({
      source,
      mapDrops: map.drops,
      commonDrops: COMMON_DROPS,
      random: RNG,
      now: Date.now(),
      roll,
      // 0.11.229：药囊祝福（potionDropMult）与旧 LATE_POTION_DROP 复选，口径同 main.js。
      potionDropMult: Number(process.env.LATE_POTION_DROP || 1) * abyssBlessStats(player).potionDropMult,
      // 0.11.238：灰烬档专属词缀池 + 精英必带一条专属词缀（线上 spawnDrop 同口径）。
      affixExtraPool: DIFFICULTY_ID === "ashen" ? ASHEN_AFFIX_POOL : [],
      guaranteeExtraAffix: DIFFICULTY_ID === "ashen" && Boolean(source?.elite)
    });
    // 0.11.351：装备词缀条数读数——深层装备的词缀规则与百图完全相同（35% 概率有词缀、其中 30% 是 2 条、
    // 同组最多 1 条），所以「深层品质轴」的最后一段余量就在这里。累加到 player 账本，样本按关求差。
    if (isEquipmentDrop(item)) {
      player.equipDrops = (player.equipDrops || 0) + 1;
      player.affixSum = (player.affixSum || 0) + (item.affixes?.length || 0);
    }
    if (item.quality) {
      // 0.11.238：品质提档 + 战力按档放大（与线上 applyDropQuality 同源）。Q_POWER_SCALE=0 可复现旧口径。
      // 0.11.351：与线上同源——**只对装备提档**，金币袋/药水不再被提成橙（线上 0.11.351 同改）。
      if (isEquipmentDrop(item)) {
        const bonus = NO_Q_SCALE ? 0 : (tier?.qBonus || 0) + (map.abyssFloor > 0 ? abyssQualityBonus(map.abyssFloor) : 0);
        if (bonus > 0) applyDropQuality(item, bonus);
      }
      // 提档之后再统计，否则「橙装」永远记成提档前的颜色。
      stats.qualityCounts = stats.qualityCounts || {};
      stats.qualityCounts[item.quality] = (stats.qualityCounts[item.quality] || 0) + 1;
      if (isEquipmentDrop(item)) {
        stats.equipQuality = stats.equipQuality || {};
        stats.equipQuality[item.quality] = (stats.equipQuality[item.quality] || 0) + 1;
      }
    }
    // 0.11.241：深层「越深越肥」——装备战力随层数放大（与线上 applyAbyssDropPower 同源）。
    // ABYSS_POWER=0 复现 0.11.240 之前的口径，供配对 A/B 用。
    if (map.abyssFloor > 0 && !NO_ABYSS_POWER) {
      // 0.11.242：掉落表已在 maps.js 归一化过「章节锯齿」，这里默认沿用；
      // ABYSS_DROP_NORM=0 时反归一化，用来对照「归一化到底值多少」。
      if (NO_ABYSS_DROP_NORM && map.dropPowerMult > 1) item.power = Math.max(1, Math.round(item.power / map.dropPowerMult));
      // 0.11.350：档位参与战力放大（与线上第三参同源）。
      applyAbyssDropPower(item, map.abyssFloor, DIFFICULTY_ID);
      // 0.11.353：词缀数值同倍率放大（与线上 applyAbyssAffixValue 同源）。
      applyAbyssAffixValue(item, map.abyssFloor, DIFFICULTY_ID);
    }
    if (item.kind === "gold") {
      player.gold += item.amount || 0;
      // 0.11.347：毛收入账本（不扣强化/重铸开销），只作收益读数。
      player.goldIncome = (player.goldIncome || 0) + (item.amount || 0);
    } else if (item.kind === "health_potion") {
      player.potion += 1;
    } else if (item.kind === "resource_potion") {
      player.resource = clamp(player.resource + Math.round(player.hero.resource * 0.35), 0, player.hero.resource);
    } else if (item.kind === "marks") {
      player.marks += 3;
    } else if (WEARABLE_SLOTS.has(item.slot)) {
      // 装备进背包 → 穿戴策略：有效战力更高才换装；背包满时丢弃最差装备
      // （真实玩家自动整理，避免旧强化装备占满背包导致后续掉落全部丢失）。
      if (player.inventory.length >= 12) {
        const weakest = player.inventory.reduce((worst, entry) => (effectiveItemPower(entry) < effectiveItemPower(worst) ? entry : worst));
        player.inventory = player.inventory.filter((entry) => entry.id !== weakest.id);
      }
      player.inventory.push(item);
      stats.itemsPicked += 1;
      tryEquip(player, item.slot, stats);
    }
  }
}

// 穿戴策略（0.11.244 起）：强化继承上线后，比较只看「基础战力」（power + 攻击词缀），
// 强化等级跟着部位走 —— 旧逻辑里武器按 1.8 倍折算（假设换装要重新练强化），那是
// 「强化绑定单件」时代的悲观口径：装备一强化过，之后所有掉落都不可能「更值」，
// 深层的成长在模拟器和真实游戏里同时不可见。
function slotBasePower(item) {
  if (!item) return 0;
  const affixAttack = (item.affixes || []).filter((affix) => affix.key === "attack").reduce((sum, affix) => sum + affix.value, 0);
  return (item.power || 0) + affixAttack;
}

// 0.11.244：LEGACY_EQUIP=1 复现旧「强化绑定单件」口径（武器按 1.8 倍折算、不继承强化），
// 用来量化「强化继承」到底值多少条命；不设该变量时走新口径。
const LEGACY_EQUIP = process.env.LEGACY_EQUIP === "1";

function tryEquip(player, slotKey, stats) {
  const candidate = player.inventory.find((entry) => entry.slot === slotKey);
  if (!candidate) return;
  const current = player.equipment[slotKey];
  if (LEGACY_EQUIP) {
    const legacyBetter =
      slotKey === "weapon"
        ? (candidate.power || 0) * 1.8 > effectiveItemPower(current || { power: 0 })
        : effectiveItemPower(candidate) > effectiveItemPower(current);
    if (!current || legacyBetter) {
      player.equipment[slotKey] = candidate;
      player.inventory = player.inventory.filter((entry) => entry.id !== candidate.id);
      if (current) player.inventory.push(current);
      stats.itemsEquipped += 1;
    }
    return;
  }
  // 强化继承只在深层生效（与线上 equipItem 同源）：主线逐关校准过，不能被继承削弱。
  if ((player.abyssFloor || 0) <= 0) {
    const mainlineBetter =
      slotKey === "weapon"
        ? (candidate.power || 0) * 1.8 > effectiveItemPower(current || { power: 0 })
        : effectiveItemPower(candidate) > effectiveItemPower(current);
    if (!current || mainlineBetter) {
      player.equipment[slotKey] = candidate;
      player.inventory = player.inventory.filter((entry) => entry.id !== candidate.id);
      if (current) player.inventory.push(current);
      stats.itemsEquipped += 1;
    }
    return;
  }
  const better = slotBasePower(candidate) > slotBasePower(current);
  if (!current || better) {
    // 强化继承：与线上 equipItem 同源（enhanceInheritQuote 判金币、扣工费、旧件归零）。
    const quote = current && current !== candidate ? enhanceInheritQuote(current, candidate, player.gold) : null;
    if (quote?.canInherit) {
      player.gold -= quote.fee;
      candidate.enhance = Math.max(candidate.enhance || 0, quote.level);
      current.enhance = 0;
      stats.goldSpent += quote.fee;
      stats.enhanceInherits = (stats.enhanceInherits || 0) + 1;
    }
    player.equipment[slotKey] = candidate;
    player.inventory = player.inventory.filter((entry) => entry.id !== candidate.id);
    if (current) player.inventory.push(current);
    stats.itemsEquipped += 1;
  }
}

// 强化策略：每关通关后用金币强化武器（+1~+5 必成优先，+6~+8 用 70% 概率，失败不降级）。
function maybeEnhance(player, stats) {
  const weapon = player.equipment.weapon;
  if (!weapon) return;
  const current = weapon.enhance || 0;
  if (current >= ENHANCE_RULES.max) return;
  const target = current + 1;
  // 成功率直接取线上 ENHANCE_RULES.rates，避免两处手抄档位漂移（0.11.245 起）。
  const rule = ENHANCE_RULES.rates.find((entry) => target >= entry.from && target <= entry.to) || ENHANCE_RULES.rates.at(-1);
  // 深层封顶价与线上 enhanceQuote 同源：abyssFloor>0 时不超过 ENHANCE_RULES.abyssCostCap。
  const tier = { rate: rule.rate, cost: Math.round(70 * Math.pow(1.5, target)) };
  if (player.gold < tier.cost) return;
  // 0.8.10：+8 起强化消耗 1 件黑铁矿石（与游戏内规则一致）。
  if (target > 8) {
    if ((player.materials || 0) < 1) return;
    player.materials -= 1;
    stats.materialsUsed = (stats.materialsUsed || 0) + 1;
  }
  player.gold -= Math.round(tier.cost);
  stats.goldSpent = (stats.goldSpent || 0) + Math.round(tier.cost);
  if (RNG() < tier.rate) {
    weapon.enhance = target;
    stats.enhanceCount += 1;
  }
  // 失败不降级不销毁（祝福值机制对 +6 以上影响后续尝试，此处简化为直接重试成本）
}

// 0.8.10：商店与重铸经济模型。此前 balance-sim 只统计掉落与强化，没有金币消耗侧，
// 导致「后期金币无限堆积」无法被模拟发现。策略贴近真实玩家：药水低于 2 瓶补货、
// 武器词缀不足 2 条时买卷轴并重铸、+8 以上强化补矿石。
function maybeShop(player, stats) {
  const weapon = player.equipment.weapon;
  const buy = (goodId, field, amount = 1) => {
    const result = buyShopItem(goodId, { gold: player.gold });
    if (!result.ok) return false;
    player.gold -= result.price;
    player[field] = (player[field] || 0) + amount;
    stats.goldSpent += result.price;
    stats.shopPurchases += 1;
    return true;
  };
  if ((player.potion || 0) < 2) buy("potion", "potion");
  if (weapon && (weapon.affixes?.length || 0) < 2 && (player.reforgeScroll || 0) < 1) {
    const quote = reforgeQuote(weapon, { gold: player.gold - 200, scrolls: 1 });
    if (player.gold >= 200 + quote.cost) buy("scroll", "reforgeScroll");
  }
  if (weapon && (weapon.enhance || 0) >= 8 && (player.materials || 0) < 1) buy("material", "materials");
}

function maybeReforge(player, stats) {
  const weapon = player.equipment.weapon;
  if (!weapon || (weapon.affixes?.length || 0) >= 3) return;
  const quote = reforgeQuote(weapon, { gold: player.gold, scrolls: player.reforgeScroll || 0 });
  if (!quote.canReforge) return;
  player.gold -= quote.cost;
  player.reforgeScroll -= quote.scrollNeeded;
  const result = reforgeAffix(weapon, { level: player.level, random: RNG });
  player.equipment.weapon = result.item;
  stats.reforgeCount += 1;
  stats.reforgeCost += quote.cost;
  stats.goldSpent += quote.cost;
}

// ---------- 单关模拟 ----------
let RNG = mulberry32(1);

// 0.10.96：复刻 main.js createEntities 的精英判定（位置 / 词缀确定性同源）。
// --legacy / --no-elite 时返回全 null，保证旧口径可严格复现。
function buildEliteFlags(map) {
  if (NO_ELITE) return map.monsterSpawns.map(() => null);
  const order = MAP_ORDER.indexOf(map.id) + 1;
  const flags = map.monsterSpawns.map((_, index) =>
    rollElite({
      mapId: map.id,
      index,
      monsterCount: map.monsterSpawns.length,
      order,
      random: seededRandom(`${map.id}:${index}`),
      // 0.11.210：灰烬档精英率 0.30（线上 0.11.196），normal / 裂隙口径不变。
      forceChance: Math.max(map.riftFloor ? 0.3 : ELITE_TUNING.chance, TIER_ELITE_CHANCE)
    })
  );
  if (map.monsterSpawns.length >= ELITE_TUNING.minMonsters && !flags.some(Boolean)) {
    const forced = Math.floor(map.monsterSpawns.length / 2);
    flags[forced] = rollElite({
      mapId: map.id,
      index: forced,
      monsterCount: map.monsterSpawns.length,
      order,
      random: seededRandom(`${map.id}:${forced}:force`),
      force: true
    });
  }
  if (map.exclusiveElite?.spawnIndex != null && map.monsterSpawns[map.exclusiveElite.spawnIndex]) {
    const index = map.exclusiveElite.spawnIndex;
    flags[index] = {
      affixes: [...map.exclusiveElite.affixes],
      reward: map.exclusiveElite.reward || "material",
      exclusive: true,
      title: map.exclusiveElite.name
    };
  }
  let normalEliteCount = 0;
  // 0.11.210：灰烬档 eCap 4（线上 0.11.196），normal 仍 3。
  const eCapMax = Math.max(ELITE_TUNING.maxPerMap, TIER_ELITE_CAP);
  const cap = map.exclusiveElite ? eCapMax - 1 : eCapMax;
  flags.forEach((flag, index) => {
    if (!flag || flag.exclusive) return;
    normalEliteCount += 1;
    if (normalEliteCount > cap) flags[index] = null;
  });
  return flags;
}

// 0.11.27：按 main.js spawnHazard 重放一次危险区落点，回答「玩家站桩会不会被这一圈覆盖」。
// 返回 true 表示命中。落点全部用与线上相同的 rand 区间：
//   logs   → 玩家 ±100 的方形内均匀落点，半径 50
//   sting  → 正好落在玩家坐标上，半径 55（深层有 hazardRadius 覆盖）
//   其他   → 首领为圆心、随机角度、距离 80–200，半径 70（devour）/55（crack）
// 覆盖之后再按 (1 - HAZARD_REACT) 决定玩家有没有在预警时间里走出圈。
function hazardHitsPlayer(boss, player, bossBase) {
  const kind = bossBase.specialKind || "other";
  const radius = Number(bossBase.hazardRadius) || (kind === "logs" ? 50 : kind === "devour" ? 70 : 55);
  let cx;
  let cy;
  if (kind === "logs") {
    cx = player.x + (RNG() * 200 - 100);
    cy = player.y + (RNG() * 200 - 100);
  } else if (kind === "sting") {
    cx = player.x;
    cy = player.y;
  } else {
    const angle = RNG() * Math.PI * 2;
    const dist = 80 + RNG() * 120;
    cx = boss.x + Math.cos(angle) * dist;
    cy = boss.y + Math.sin(angle) * dist;
  }
  // 线上引爆判定是 `distance(player, h) < h.r`（严格小于），这里保持一致。
  const covered = distance(player, { x: cx, y: cy }) < radius;
  if (!covered) return false;
  return RNG() >= HAZARD_REACT;
}

function simulateMap(player, map, rule, stats, logLine) {
  const hero = player.hero;
  // 0.11.221：深层（abyss-F*）与线上 createEntities 同口径——怪物先乘层数成长，再乘难度档；
  // 首领攻击乘完后过 capAbyssBossAttack（F231+ 上限 1,500）。普通地图 abyssMult 为 null，行为逐字不变。
  // 0.11.350：档位也放大深层怪物攻击（与线上 abyssMultipliers 第二参同源）。
  const abyssMult = map.abyssFloor ? abyssMultipliers(map.abyssFloor, DIFFICULTY_ID) : null;
  const abyssHp = abyssMult?.hp ?? 1;
  const abyssAtk = abyssMult?.attack ?? 1;
  // 0.11.223：与 main.js 的 fightDifficulty 同源——深层内难度档不再叠怪物生命/攻击。
  // 0.11.226：深层内保留多少档位倍率（0 = 现状完全抹平，1 = 完全按档）。
  // 起因：抹平后奖励更高的灰烬档装备更好，导致深层「烬火比灰烬更难」的档位倒挂。
  const tierHp = map.abyssFloor ? 1 + (TIER_MONSTER_HP - 1) * ABYSS_TIER_KEEP : TIER_MONSTER_HP;
  const tierAtk = map.abyssFloor ? 1 + (TIER_MONSTER_ATK - 1) * ABYSS_TIER_KEEP : TIER_MONSTER_ATK;
  const eliteFlags = buildEliteFlags(map);
  const eliteCount = eliteFlags.filter(Boolean).length;
  // 生成实体：普通怪（spawn 点，含精英）+ 首领。
  const entities = map.monsterSpawns.map((spawn, index) => {
    // 0.10.96：正式地图用 roster 映射刷怪档位，不能再直接拿 spawn[2] 索引 9 种怪。
    // --legacy 保留旧索引，保证 0.10.95 数字可严格复现。
    const roster = map.monsterRoster;
    const typeIndex = LEGACY ? spawn[2] : roster ? roster[spawn[2] % roster.length] : spawn[2];
    const baseType = map.monsterTypes[typeIndex];
    const elite = eliteFlags[index];
    const type = elite
      ? {
          ...baseType,
          hp: Math.round(baseType.hp * ELITE_TUNING.hpMult),
          attack: Math.round(baseType.attack * ELITE_TUNING.attackMult)
        }
      : baseType;
    const level = clamp(map.levelMin + spawn[2] * 2 + (index % 3), map.levelMin, map.levelMax);
    return {
      id: `mob-${index}`,
      name: type.name,
      level,
      x: spawn[0],
      y: spawn[1],
      spawnX: spawn[0],
      spawnY: spawn[1],
      // 0.11.210：难度档缩放（灰烬 ×2.2 生命 / ×1.9 攻击）；normal 档两者都是 1，历史数据不变。
      maxHp: Math.round(type.hp * abyssHp * tierHp),
      hp: Math.round(type.hp * abyssHp * tierHp),
      attack: Math.round(type.attack * abyssAtk * tierAtk),
      defense: type.defense,
      radius: type.radius,
      alive: true,
      boss: false,
      elite: elite || null,
      controlTier: elite ? "elite" : "normal",
      abilities: NO_ABILITIES ? null : resolveAbilities(type.name),
      aggro: false,
      // 0.10.97：与 createEntities 一致，普通怪初始冷却 1.2–2.9 秒；legacy 不消耗 RNG。
      attackCooldown: LEGACY ? 0 : 1.2 + RNG() * 1.7,
      windup: 0,
      windupTotal: 0,
      wander: RNG() * 6,
      gold: type.gold
    };
  });
  const bossBase = map.boss;
  // 0.11.6：模拟器不再硬编码 190，按关卡 difficulty.aggroMult 读取，
  // 与 main.js 的 createEntities/aggroRangeFor 保持同一事实源。
  // 0.11.14 仇恨诊断开关：AGGRO_MULT 放大/缩小仇恨半径（默认 1 = 线上口径），
  // 用于验证「法师射程 220 > 仇恨 190 是否导致站桩打靶不还手」。
  const AGGRO_MULT = Math.max(0.1, Number(process.env.AGGRO_MULT) || 1);
  // 0.11.22 诊断开关：NO_BOSS_POISON=1 把首领毒叠层关掉，单独看毒对承伤的贡献。
  // 0.11.21 查明红沙大漠是唯一死亡关、且它是第一个带 poisonStacks 的首领，需要把毒从攻击里拆出来。
  const NO_BOSS_POISON = process.env.NO_BOSS_POISON === "1";
  // 0.11.22 诊断开关：BOSS_ATK_BY_STAGE="4:78" 按关覆盖首领普攻，用来单独看「攻击档位跃迁」的贡献。
  const BOSS_ATK_BY_STAGE = new Map(
    (process.env.BOSS_ATK_BY_STAGE || "")
      .split(",")
      .filter(Boolean)
      .map((pair) => pair.split(":").map(Number))
      .filter(([stage, atk]) => Number.isFinite(stage) && Number.isFinite(atk))
  );
  // 深层地图不在 MAP_ORDER 里，用 buildAbyssMap 自带的 stageNumber（100+层）。
  const __stageNo = map.abyssFloor ? map.stageNumber : MAP_ORDER.indexOf(map.id) + 1;
  // 破甲口径要按关号判断，先把当前关号写给承伤函数。
  CURRENT_STAGE_NO = __stageNo;
  // 0.11.213：关号也写给 player —— 药水收紧 / 章节补给 / 首领追击都以「当前是第几关」为准，
  // 与线上 potionRules(..., stageNo, ...) 同口径；重打与接力时通关数不再等价于关号。
  player.stageNo = __stageNo;
  player.abyssFloor = map.abyssFloor || 0; // 0.11.223：药水规则要能判断「这是不是深层层」
  // 0.11.219：按职业的怪物普攻倍率（线上 state.incomingMult），与档位规则同源。
  player.incomingMult = tierRulesFor(player, __stageNo).dmg ?? 1;
  const aggroRange = aggroRangeFor(map.difficulty) * AGGRO_MULT;
  // 0.11.5：模拟玩家看到「禁门力场」会主动走进 200 内再打，而不是永远停在 220。
  // 只改模拟站位，不改游戏运行时的射程、力场倍率或 Boss 数值。
  const bossEngageRange = engageRange(hero.range, bossBase);
  const boss = {
    id: bossBase.id,
    name: bossBase.name,
    level: map.levelMax + 2,
    x: bossBase.x,
    y: bossBase.y,
    maxHp: Math.round(bossBase.hp * abyssHp * tierHp),
    hp: Math.round(bossBase.hp * abyssHp * tierHp),
    attack: BOSS_ATK_BY_STAGE.has(__stageNo)
      ? BOSS_ATK_BY_STAGE.get(__stageNo)
      : capAbyssBossAttack(map.abyssFloor || 0, Math.round(bossBase.attack * abyssAtk * tierAtk)),
    defense: bossBase.defense,
    radius: bossBase.radius,
    gold: bossBase.gold,
    alive: true,
    boss: true,
    phase: 1,
    // 0.10.97：首领初始冷却 0.6 秒；legacy 保持旧口径。
    attackCooldown: LEGACY ? 0 : 0.6,
    windup: 0,
    windupTotal: 0,
    specialKind: bossBase.specialKind,
    poisonStacks: NO_BOSS_POISON ? false : bossBase.poisonStacks || false,
    specialTimer: bossBase.specialInterval,
    // 0.11.3：把第 8 关禁门力场带到模拟 Boss 实体，attackTarget 才能按距离结算。
    rangeWard: bossBase.rangeWard || null
  };
  entities.push(boss);

  // 玩家从安全营地出发：进新图前先在营地站桩回满血（真实玩家行为）。
  player.x = map.townRect.x + map.townRect.w / 2;
  player.y = map.townRect.y + map.townRect.h / 2;
  // 0.11.13 实验开关（仅模拟器，不改线上玩法）：
  //   HP_ENTRY_CAP=0.6  进关血量上限 = 最大生命 × 60%
  //   HP_CARRY=1        额外沿用上一关结束时的血量（与上限取小），模拟「按比例保留」
  // 默认 cap=1 且不沿用 → 满血重开，与线上 main.js:616 现状一致。
  {
    const cap = Math.min(1, Math.max(0.05, Number(process.env.HP_ENTRY_CAP) || 1));
    const entryCap = Math.max(1, Math.round(maxHp(player) * cap));
    const carried = process.env.HP_CARRY === "1" ? Math.max(1, player.hp) : entryCap;
    player.hp = Math.min(entryCap, carried);
  }
  // 0.11.11 承伤口径自检：记录本关起始血量与喝药次数，关末核对「承伤是否被消化掉」。
  const __hpStart = player.hp;
  const __potStart = player.potionUsed;
  const __potHealStart = player.potionHealed || 0;
  const __skillHealStart = player.healBySkill || 0;
  // 0.11.24：本关地图威胁（mapThreatFor 按关号均匀铺满 100 关，每类 20 关）。
  // 直接复用线上 createThreatRuntime / threatPotionMultiplier / threatDamageMultiplier，
  // 常数不手抄；NO_THREAT=1 时整层关闭（回到 0.11.23 口径）。
  {
    const __threat = mapThreatFor(player.stageNo);
    player.threatRuntime = threatEnabledFor(__threat) ? createThreatRuntime(__threat) : null;
  }
  player.potionMult = NO_THREAT ? 1 : threatPotionMultiplier(player.threatRuntime, false);
  player.threatDamageMult = NO_THREAT ? 1 : threatDamageMultiplier(player.threatRuntime, false);
  player.invulnerable = 3;
  player.poison = 0;
  player.poisonTimer = 0;
  player.attackTimer = 0;
  // 0.11.225：首领实伤/命中/出手是「本图」指标，玩家对象在百图之间复用，
  // 此前不清零导致 0.11.223/0.11.224 的 Boss 伤其实是全百图累计（F311 恰好接近单层体量，掩盖了错误）。
  player.bossDamageDealt = 0;
  player.bossHitsDealt = 0;
  player.bossAttacks = 0;
  player.byKind = {};
  player.cooldowns = [0, 0, 0, 0];
  player.attackGate = 0;
  player.elapsed = 0;
  player.lastStrikeAt = null;
  // 前 3 图（completedMaps 0/1/2）且没有武器时，首杀保底一把本图武器。
  player.guaranteedWeaponPending = !NO_GUARANTEE && player.completedMaps < 3 && !player.equipment.weapon;
  // 第 7 关（completedMaps=6）进关战力不足时，首杀补一把本图武器；由 --stage7-guarantee=N 开启。
  player.stage7GuaranteePending =
    !LEGACY && STAGE7_GUARANTEE > 0 && player.completedMaps === 6 && weaponSlotPower(player) < STAGE7_GUARANTEE;
  // 第 7 关入口补药：只在第一次进第 7 关时发，和正式版 visitedMaps 一次性标记对齐。
  if (!LEGACY && STAGE7_POTIONS > 0 && player.completedMaps === 6 && !player.stage7PotionsGranted) {
    player.potion += STAGE7_POTIONS;
    player.stage7PotionsGranted = true;
    stats.stage7EntryPotions = (stats.stage7EntryPotions || 0) + STAGE7_POTIONS;
  }
  if (TRACE_STRIKES && map.id === "stage_007") {
    console.log(
      `[stage7] completedMaps=${player.completedMaps} weaponPower=${weaponSlotPower(player)} threshold=${STAGE7_GUARANTEE} pending=${player.stage7GuaranteePending}`
    );
  }
  // 0.11.237：深层每层入口补给（线上 abyssEntrySupplyGain：每层首访 +1，整十层 +5）。
  // 此前模拟器完全没建模，等于每层少给 1 瓶——对不限携带的战士，死亡数被系统性高估。
  // 必须排在下面的削瓶之前：线上也是「先补后削」，顺序反了会得到「限 3 瓶却带 4 瓶」。
  if (!LEGACY && map.abyssFloor > 0) {
    const supply = abyssEntrySupplyGain(map.id, map.abyssFloor, true);
    if (supply > 0) {
      player.potion += supply;
      stats.abyssEntryPotions = (stats.abyssEntryPotions || 0) + supply;
    }
  }
  // 0.11.16 章节递减补给的关键：先按本章上限封顶携带量，再补货。
  // 只改补货目标没用——药水主要靠掉落积累，背包早就顶到 5 瓶，补货逻辑根本不会触发。
  if (SUPPLY_BY_CHAPTER.length > 0) {
    const chapterTarget = supplyTargetFor(player.stageNo);
    if ((player.potion || 0) > chapterTarget) player.potion = chapterTarget;
  }
  restockPotions(player, stats);
  // 0.11.13 修正：LATE_POTION_CAP 原来只在 createPlayer 里生效一次，后段等于没开。
  // 现在每关进关都按上限封顶（F51+），用于「后段一瓶药都没有」的极限对照。
  {
    const lateCap = latePotionCap(player);
    if (lateCap >= 0 && player.completedMaps >= 50) player.potion = Math.min(player.potion || 0, lateCap);
  }

  const startHp = player.hp;
  // 0.11.343：死亡瞬间药水数是按关统计的账本，必须每关清零（否则会跨层累计，读数全废）。
  player.deathPotionSum = 0;
  // 0.11.347：收益账本（金币/等级/装备品质）也按关快照求差——回答「这一层打完到底肥了多少」。
  // 之前只有跨层累计的 player.gold，三档收益对比只能靠期末余额，被「花掉多少强化」污染成噪声。
  const goldStart = player.gold;
  const goldIncomeStart = player.goldIncome || 0;
  const levelStart = player.level;
  // 0.11.350：战力账本——全身装备有效战力（含强化/词缀）的按关快照，
  // 回答「深层越深越肥」到底让玩家变强了多少（此前只有武器战力，且只在日志里）。
  const powerStart = playerWeaponPower(player);
  // 0.11.351：词缀条数账本同口径按关快照（跨层累计会污染成噪声）。
  const equipStart = player.equipDrops || 0;
  const affixStart = player.affixSum || 0;
  const qStart = { ...(stats.qualityCounts || {}) };
  // 0.11.351：装备品质单独按关快照——`qualityCounts` 含金币袋/药水，不能用来算「橙装率」。
  const eqQStart = { ...(stats.equipQuality || {}) };
  const stats0 = { ...stats, deaths: 0 };
  const damageStart = { ...player.damageBuckets };
  // 0.11.195：反伤单列。reflected 目前已经并进 normal/elite/boss 桶（保证三列和=真实承伤），
  // 这里再单独记一份差值，用于 §4-5「道士普攻按近战吃反伤」到底占多少。
  const reflectStart = player.reflectTaken || 0;
  const hitStart = { ...player.hitBuckets };
  // 0.11.338：byName 也是跨层累计账本，同样按关快照求差。
  const hitByNameStart = { ...player.hitBucketsByName };
  let kills = 0;
  let elapsed = 0;
  const DT = 1 / 30; // 30 帧步进，约 33ms

  // 0.11.233：清怪击杀结算抽成局部函数——灼烧跳死也必须走同一条路（金币 / 掉落 / 清怪计数），
  // 否则「灼烧多杀一只」会白杀。原来这段在两个循环里各写一份，行为一致。
  const settleMobKill = (entity) => {
    player.mobKills = (player.mobKills || 0) + 1;
    if (!entity.aggro) player.passiveKills = (player.passiveKills || 0) + 1;
    // 0.11.347：深层按难度档放大击杀金币（与 main.js 的 goldGain 同源，主线恒 1）。
    const killGold = Math.round(entity.gold * (map.abyssFloor > 0 ? deepGoldMult(map.abyssFloor, DIFFICULTY_ID) : 1));
    player.gold += killGold;
    player.goldIncome = (player.goldIncome || 0) + killGold;
    player.totalKills += 1;
    handleDrops(player, entity, map, stats);
    kills += 1;
  };
  // 0.11.233：灼烧逐帧结算（对齐 main.js:2699-2709：每 1 秒一跳，直接扣血，不走防御/反伤）。
  // 首领不在这里结算掉落——首领循环自己会在 alive=false 后统一结算，避免双计。
  const tickBurns = () => {
    if (NO_BURN) return;
    for (const entity of entities) {
      if (!entity.alive || !(entity.burnTimer > 0)) continue;
      entity.burnTimer -= DT;
      entity.burnTick = (entity.burnTick || 1) - DT;
      if (entity.burnTick > 0) continue;
      entity.burnTick += 1;
      const burn = entity.burnDamage || 1;
      entity.hp = Math.max(0, entity.hp - burn);
      player.burnDealt = (player.burnDealt || 0) + burn;
      if (entity.boss) player.bossDamageDealt = (player.bossDamageDealt || 0) + burn;
      if (entity.hp <= 0 && entity.alive) {
        entity.alive = false;
        if (!entity.boss) settleMobKill(entity);
      }
    }
  };
  const MAX_TIME = 600; // 单关上限 10 分钟，防死循环

  // 目标选择（聚怪策略）：仅对范围技能收益大的远程职业（法师/道士，range>100）启用，
  // 优先选「被其他怪包围」的怪，让范围技能一次命中多只；
  // 但聚怪只在目标距离 ≤320px 时生效（一次走位可到达，避免为远处小怪堆长途奔袭，
  // 走位成本超过范围技能收益）；战士近战（range 70）聚怪收益小、深入怪群风险大，
  // 仍按最近怪单杀。
  const wantsAoE = hero.range > 100; // 法师 220 / 道士 185 / 战士 70
  const nearestMob = () => {
    const mobs = entities.filter((entity) => entity.alive && !entity.boss);
    if (!mobs.length) return null;
    const byDist = mobs.sort((a, b) => distance(player, a) - distance(player, b));
    if (!wantsAoE) return byDist[0];
    const best = mobs
      .map((mob) => {
        const around = mobs.filter((other) => other !== mob && distance(mob, other) < 240).length;
        return { mob, around, dist: distance(player, mob) };
      })
      .sort((a, b) => b.around - a.around || a.dist - b.dist)[0];
    return best.around > 0 && best.dist <= 320 ? best.mob : byDist[0];
  };

  // ---------- 阶段一：清怪（need 只） ----------
  // 0.11.12 关内最低血量探针：记录本关 hp 最低点（占最大生命比例）及发生时刻，
  // 用于判断「后段 0 死」到底是伤害不够，还是踩到危险区后被回血/满血重开抹平。
  let minHpRatio = 1;
  let minHpAt = 0;
  const sampleHp = () => {
    const ratio = player.hp / Math.max(1, maxHp(player));
    if (ratio < minHpRatio) {
      minHpRatio = ratio;
      minHpAt = elapsed;
    }
  };
  let clearTime = 0;
  const clearStart = elapsed;
  while (kills < rule.kills && elapsed < MAX_TIME) {
    const target = nearestMob();
    if (!target) break;
    // 玩家移动：超出攻击距离则靠近（玩家速度 hero.speed）。
    if (distance(player, target) > hero.range) {
      const dx = target.x - player.x;
      const dy = target.y - player.y;
      const length = Math.hypot(dx, dy) || 1;
      player.x = clamp(player.x + (dx / length) * hero.speed * DT, 55, map.width - 55);
      player.y = clamp(player.y + (dy / length) * hero.speed * DT, 55, map.height - 55);
    }
    // 0.11.6：仇恨判定与追击从「玩家移动分支」里拆出来，并按真实 AI 移动所有已仇恨的普通怪。
    // 旧写法只有玩家还在赶路时才让「当前目标」追；法师停在 220 射程边缘后，
    // 目标即使已仇恨也永远不前压，仇恨倍率因此完全失效。
    // 注意：这里仍不做全场绕障/分散，只复刻 main.js 的直线前压与 46px 停步。
    for (const entity of entities) {
      if (entity.boss || !entity.alive) continue;
      if (!entity.aggro && distance(player, entity) < aggroRange) entity.aggro = true;
      if (!entity.aggro) continue;
      // 0.10.98 追猎：常驻 +15%，玩家半血以下 +30%，与 main.js 的 huntSpeedMult 同源。
      const chaseSpeed =
        !NO_AFFIXES && hasAffix(entity, "hunt") ? 132 * huntSpeedMult(entity, player.hp / Math.max(1, maxHp(player))) : 132;
      // 距玩家 46 处停住（与 updateMonsterAI 一致）。
      const stopAt = Math.max(0, distance(player, entity) - 46);
      if (stopAt > 4) {
        const tdx = player.x - entity.x;
        const tdy = player.y - entity.y;
        const tlen = Math.hypot(tdx, tdy) || 1;
        entity.x = clamp(entity.x + (tdx / tlen) * chaseSpeed * DT, 55, map.width - 55);
        entity.y = clamp(entity.y + (tdy / tlen) * chaseSpeed * DT, 55, map.height - 55);
      }
    }
    // 攻击循环：一刀时刻 → 技能 → 普攻。目标可能刚追进射程，同一帧即可出手。
    if (distance(player, target) <= hero.range) {
      if (player.charge >= 100) {
        const mult = player.classId === "warrior" ? 3.2 : player.classId === "mage" ? 2.7 : 2.35;
        player.charge = 0;
        attackTarget(player, target, mult, "爆发", entities);
      } else if (!trySkills(player, target, entities)) {
        if (player.attackTimer <= 0 && manaReady(player)) {
          player.attackTimer = hero.cooldown * (abyssBlessStats(player).cooldownMult || 1);
          player.resource = clamp(
            player.resource + (player.classId === "warrior" ? 6 : player.classId === "taoist" ? 4 : MAGE_HIT_RESOURCE - MAGE_BASIC_COST),
            0,
            hero.resource
          );
          // 0.11.23：与线上对齐——法师普攻走 launchFireball（kind="火球"），
          // 只有战士/道士是 kind="普通"。此前一律传 "普通"，补反伤后会把法师也算成近战挨反噬。
          const basicKind = player.classId === "mage" ? "火球" : player.classId === "taoist" ? TAOIST_KIND : "普通";
          attackTarget(player, target, 1, basicKind, entities);
        }
      }
      if (!target.alive) settleMobKill(target);
    }
    // 0.11.233：灼烧在本帧行动之后结算（线上 updateEntities 先跑 AI/攻击，再推进 debuff）。
    tickBurns();
    // 玩家承伤 / 毒 / 药水 / 死亡。
    player.elapsed = elapsed;
    // 0.11.23：死亡判定前置。反伤在 attackTarget 里就可能把玩家打到 0，
    // 若只靠 takeHits/tickPoison 的返回值，hp=0 会继续打到本关结束（和 0.11.17 红圈漏判同一类问题）。
    const died =
      tickThreat(player, player.threatRuntime, DT, hero) ||
      player.hp <= 0 ||
      takeHits(player, entities, DT, aggroRange) ||
      tickPoison(player, DT);
    sampleHp();
    if (died) {
      handleDeath(player, map, stats0, stats);
      continue;
    }
    maybeUsePotion(player);
    elapsed += DT;
    player.invulnerable = Math.max(0, player.invulnerable - DT);
    player.shieldCd = Math.max(0, (player.shieldCd || 0) - DT);
    player.lastStandCd = Math.max(0, (player.lastStandCd || 0) - DT);
    player.attackTimer = Math.max(0, player.attackTimer - DT);
    player.cooldowns = player.cooldowns.map((cd) => Math.max(0, cd - DT));
    player.lastSkillAge = Math.min(99, (player.lastSkillAge ?? 99) + DT);
    player.resource = clamp(player.resource + hero.resource * 0.008 * DT, 0, hero.resource);
    advanceBlessingRegen(player);
  }
  clearTime = elapsed - clearStart;

  // ---------- 阶段二：Boss 战 ----------
  let bossTime = 0;
  const bossStart = elapsed;
  // 0.11.335：分段记账开关——之后喝的药、死的人都算首领战段（复活后仍是同一段的续战）。
  player.inBossPhase = true;
  let hazardTimer = bossBase.specialInterval;
  // 0.11.26：记录首领「阶段 1」实际持续时长。坑道尸皇的召唤只在阶段 1 生效
  // （线上 updateBoss：`def.summonMob !== undefined && boss.phase === 1`），
  // 而 summonTimer 初始化就是 summonInterval（8 秒）——阶段 1 撑不到 8 秒就一只都不会出。
  // 先把「召唤到底会不会发生」用数据钉死，再决定要不要为它建模。
  let phase1Time = null;
  // 0.11.26：坑道尸皇阶段 1 召唤（对齐线上 main.js updateBoss 的召唤块）。
  // 线上口径：summonTimer 初值 = summonInterval（8s），只在 boss.phase === 1 时递减；
  // 每次召 1 只 map.monsterTypes[summonMob]（黑岩矿工 hp320/atk48/r18），
  // 落点 boss ± (80,60)，存活非首领实体 < summonMax+8（=12）才召。
  // 召唤物一旦出生就一直在场（阶段 2/3 只是不再新增），会追人、会占全局前摇闸门。
  const summons = [];
  let summonTimer = bossBase.summonInterval || 0;
  let summonCount = 0;
  while (boss.alive && elapsed < MAX_TIME) {
    // 阶段转换：按血量比例（与 updateBoss 一致）。
    const hpRatio = boss.hp / boss.maxHp;
    const newPhase =
      bossBase.phases >= 3
        ? hpRatio > bossBase.phase1Trigger
          ? 1
          : hpRatio > bossBase.phase2Trigger
            ? 2
            : 3
        : hpRatio > bossBase.phase1Trigger
          ? 1
          : 2;
    if (newPhase !== boss.phase) {
      if (phase1Time == null && boss.phase === 1 && newPhase >= 2) phase1Time = elapsed - bossStart;
      boss.phase = newPhase;
    }
    // 0.11.26 召唤：只在阶段 1、按 summonInterval 计时，与线上 updateBoss 完全同源。
    if (!NO_SUMMON && bossBase.summonMob !== undefined && boss.phase === 1) {
      summonTimer -= DT;
      if (summonTimer <= 0) {
        summonTimer = bossBase.summonInterval;
        const aliveMobs = entities.filter((entity) => entity.alive && !entity.boss).length;
        if (aliveMobs < (bossBase.summonMax || 0) + 8) {
          const type = map.monsterTypes[bossBase.summonMob];
          const mob = {
            id: `summon-${summonCount}`,
            name: type.name,
            level: map.levelMax,
            x: clamp(boss.x + (RNG() * 160 - 80), 55, map.width - 55),
            y: clamp(boss.y + (RNG() * 120 - 60), 55, map.height - 55),
            maxHp: type.hp,
            hp: type.hp,
            attack: type.attack,
            defense: type.defense,
            radius: type.radius,
            alive: true,
            boss: false,
            aggro: true,
            attackCooldown: 0.5,
            windup: 0,
            windupTotal: MONSTER_ATTACK_RULES.normal.windup,
            gold: type.gold,
            summoned: true
          };
          summonCount += 1;
          summons.push(mob);
          entities.push(mob);
        }
      }
    }
    // 召唤物追击：与清怪段的追击同源（132 速度、距玩家 46 停步）。
    for (const mob of summons) {
      if (!mob.alive) continue;
      const stopAt = Math.max(0, distance(player, mob) - 46);
      if (stopAt > 4) {
        const sdx = player.x - mob.x;
        const sdy = player.y - mob.y;
        const slen = Math.hypot(sdx, sdy) || 1;
        mob.x = clamp(mob.x + (sdx / slen) * 132 * DT, 55, map.width - 55);
        mob.y = clamp(mob.y + (sdy / slen) * 132 * DT, 55, map.height - 55);
      }
    }
    // 危险区：阶段 2 起按间隔生成；玩家走位躲避（近战 40% / 远程 80% 躲避率，
    // 近战被红圈覆盖率高、需走位回来，远程离得远更易躲，贴近真实走位成本）。
    if (boss.phase >= 2) {
      hazardTimer -= DT;
      if (hazardTimer <= 0) {
        hazardTimer = Math.max(2, bossBase.specialInterval - boss.phase * 0.8);
        // 0.11.27：默认走几何落点；HAZARD_LEGACY=1 回到 0.11.26 的固定躲避率，用于逐位对照。
        const hit = HAZARD_LEGACY
          ? RNG() > (hero.range > 100 ? HAZARD_DODGE_RANGE : HAZARD_DODGE_MELEE)
          : hazardHitsPlayer(boss, player, bossBase);
        if (hit) {
          // 0.11.2：危险区口径对齐 main.js 的 spawnHazard：
          // 先乘关卡 hazardMult 与单层 hazardDamageMult，再按最大生命 capRatio（默认 70%）封顶，
          // 最后才走 computeIncomingDamage 的防御减免。此前只算 boss.attack*1.4，
          // 导致 hazardMult / hazardDamageMult / 封顶在模拟器里全部失效。
          const cappedHazardDamage = computeHazardDamage({
            bossAttack: boss.attack,
            hazardMult: map.difficulty?.hazardMult || 1,
            hazardDamageMult: Number(bossBase.hazardDamageMult) || 1,
            capRatio: Number(bossBase.hazardCapRatio) || 0.7,
            playerMaxHp: maxHp(player)
          });
          const amount = computeIncomingDamage({
            attack: cappedHazardDamage,
            attackerLevel: boss.level,
            defense: playerDefense(player)
          });
          const before = player.hp;
          player.hp = Math.max(0, player.hp - capDeepHit(amount, maxHp(player), player.abyssFloor || 0));
          const actual = Math.max(0, before - player.hp);
          if (actual > 0) {
            player.damageBuckets.hazard += actual;
            player.hitBuckets.hazard += 1;
          }
          // 0.11.17 修正：危险区把血打到 0 必须算死亡（线上 main.js 每帧 `if (hp<=0) die()`）。
          // 之前这里只扣血不判死，血量停在 0 还能继续输出、下一关又回满，等于白送一条命；
          // 这也是 HP ACCOUNT FAIL 的唯一来源（seed 6 法师 stage_091：伤 2353 > 起血 1201 + 药回 1092）。
          if (player.hp <= 0) {
            player.lastKiller = "地面危险区";
            if (applyLethalGuard(player)) continue;
            handleDeath(player, map, stats0, stats);
            continue;
          }
        }
      }
    }
    // 0.11.18 首领追击：走到刚好进入普攻可及距离就停，避免站到玩家身上。
    const chaseStageNo = map.abyssFloor ? map.stageNumber : MAP_ORDER.indexOf(map.id) + 1;
    // 0.11.210：默认跟随档位（灰烬 F51+ 1.15）；BOSS_CHASE / BOSS_CHASE_FROM 环境变量仍可覆盖。
    const chaseMult = BOSS_CHASE > 0 ? BOSS_CHASE : Math.max(tierRulesFor(player, chaseStageNo).chase, map.abyssFloor ? ABYSS_CHASE : 0);
    const chaseFrom = BOSS_CHASE > 0 ? BOSS_CHASE_FROM || 1 : 1;
    if (chaseMult > 0 && chaseStageNo >= chaseFrom) {
      // 0.11.235：停步口径对齐线上 updateBoss —— live 是 `(radius+70) * chaseShape.rangeMult * 0.92`。
      // 旧版这里停在自己的攻击距离 100% 处，于是 `distance <= reach` 只差浮点误差（实测 dist=104.0000…/
      // reach=104）：法师整场 0 首领承伤、道士靠误差侥幸吃到 13340 —— 远程职业的危险度全靠机器精度决定。
      const chaseShape = attackShapeConfig(boss.abilities?.attack || "normal", {
        hpRatio: boss.hp / Math.max(1, boss.maxHp),
        rageStacks: boss.rageStacks || 0
      });
      const stopAt = (boss.radius + 70) * bossReachMultiplier(player.stageNo) * (chaseShape.rangeMult || 1) * 0.92;
      const gap = distance(player, boss);
      // 0.11.330：把「被追」这件事量化成秒数，死亡数才有归因可言。
      // 深层死亡数是 0/1 二值（首领普攻命中与否决定生死），±0.3 死/层的差异无法据此调参；
      // 但「首领有多少秒在移动追人」「玩家有多少秒处在普攻可及距离内」是连续量，不受二值噪声影响。
      if (gap > stopAt) stats.chaseSec = (stats.chaseSec || 0) + DT;
      // stopAt = reach × 0.92，所以 gap ≤ stopAt / 0.92 等价于「已经进到 reach 内」。
      if (gap <= stopAt / 0.92) stats.inReachSec = (stats.inReachSec || 0) + DT;
      if (gap > stopAt) {
        const dx = player.x - boss.x;
        const dy = player.y - boss.y;
        const len = Math.hypot(dx, dy) || 1;
        const move = Math.min(hero.speed * chaseMult * DT, gap - stopAt);
        boss.x = clamp(boss.x + (dx / len) * move, 55, map.width - 55);
        boss.y = clamp(boss.y + (dy / len) * move, 55, map.height - 55);
      }
    }
    // 0.11.235 深层首领「震地追踪」：玩家停在首领普攻可及距离之外时，首领落地一圈追踪伤害。
    // 线上只在无尽深层生效（state.abyssFloor > 0），百图主线 100 张图不受影响。
    if (map.abyssFloor > 0 && boss.alive && player.hp > 0) {
      const waveShape = attackShapeConfig(boss.abilities?.attack || "normal", {
        hpRatio: boss.hp / Math.max(1, boss.maxHp),
        rageStacks: boss.rageStacks || 0
      });
      const waveReach = (boss.radius + 70) * (waveShape.rangeMult || 1);
      if (distance(player, boss) > waveReach) {
        boss.waveTimer = (boss.waveTimer ?? WAVE_INTERVAL) - DT;
        if (boss.waveTimer <= 0) {
          boss.waveTimer = WAVE_INTERVAL;
          if (RNG() < WAVE_HIT) {
            const cappedWaveDamage = computeHazardDamage({
              bossAttack: boss.attack,
              hazardMult: map.difficulty?.hazardMult || 1,
              hazardDamageMult: (Number(bossBase.hazardDamageMult) || 1) * WAVE_DAMAGE_MULT,
              capRatio: Number(bossBase.hazardCapRatio) || 0.7,
              playerMaxHp: maxHp(player)
            });
            const incoming = computeIncomingDamage({
              attack: cappedWaveDamage,
              attackerLevel: boss.level,
              defense: playerDefense(player)
            });
            // 0.11.442：与 main.js 同源 —— 深层按职业承伤系数同样作用于震地追踪。
            const amount =
              player.incomingMult && player.incomingMult !== 1 ? Math.max(1, Math.round(incoming * player.incomingMult)) : incoming;
            const before = player.hp;
            player.hp = Math.max(0, player.hp - capDeepHit(amount, maxHp(player), player.abyssFloor || 0));
            const actual = Math.max(0, before - player.hp);
            if (actual > 0) {
              player.damageBuckets.hazard += actual;
              player.hitBuckets.hazard += 1;
            }
            if (player.hp <= 0) {
              player.lastKiller = "震地追踪";
              if (applyLethalGuard(player)) continue;
              handleDeath(player, map, stats0, stats);
              continue;
            }
          }
        }
      } else if (boss.waveTimer !== undefined) {
        boss.waveTimer = Math.min(WAVE_INTERVAL, boss.waveTimer + DT * 2);
      }
    }
    // 移动与攻击：带力场的 Boss 走到边界内侧（0.11.5），其余仍按职业射程。
    if (distance(player, boss) > bossEngageRange) {
      const dx = boss.x - player.x;
      const dy = boss.y - player.y;
      const length = Math.hypot(dx, dy) || 1;
      player.x = clamp(player.x + (dx / length) * hero.speed * DT, 55, map.width - 55);
      player.y = clamp(player.y + (dy / length) * hero.speed * DT, 55, map.height - 55);
    } else if (player.charge >= 100) {
      const mult = player.classId === "warrior" ? 3.2 : player.classId === "mage" ? 2.7 : 2.35;
      player.charge = 0;
      attackTarget(player, boss, mult, "爆发", entities);
    } else if (!trySkills(player, boss, entities)) {
      if (player.attackTimer <= 0 && manaReady(player)) {
        player.bossAttacks = (player.bossAttacks || 0) + 1;
        player.attackTimer = hero.cooldown * (abyssBlessStats(player).cooldownMult || 1);
        player.resource = clamp(
          player.resource + (player.classId === "warrior" ? 6 : player.classId === "taoist" ? 4 : MAGE_HIT_RESOURCE - MAGE_BASIC_COST),
          0,
          hero.resource
        );
        attackTarget(player, boss, 1, player.classId === "mage" ? "火球" : player.classId === "taoist" ? TAOIST_KIND : "普通", entities);
      }
    }
    tickBurns();
    if (!boss.alive) {
      // 0.11.347：首领击杀金币同样吃深层难度档系数（线上 boss 也走同一条 goldGain 结算）。
      const bossGold = Math.round(boss.gold * (map.abyssFloor > 0 ? deepGoldMult(map.abyssFloor, DIFFICULTY_ID) : 1));
      player.gold += bossGold;
      player.goldIncome = (player.goldIncome || 0) + bossGold;
      player.totalKills += 1;
      handleDrops(player, boss, map, stats);
    }
    player.elapsed = elapsed;
    // 0.11.23：死亡判定前置。反伤在 attackTarget 里就可能把玩家打到 0，
    // 若只靠 takeHits/tickPoison 的返回值，hp=0 会继续打到本关结束（和 0.11.17 红圈漏判同一类问题）。
    const died =
      tickThreat(player, player.threatRuntime, DT, hero) ||
      player.hp <= 0 ||
      takeHits(player, entities, DT, aggroRange) ||
      tickPoison(player, DT);
    sampleHp();
    if (died) {
      handleDeath(player, map, stats0, stats);
      continue;
    }
    maybeUsePotion(player);
    elapsed += DT;
    player.invulnerable = Math.max(0, player.invulnerable - DT);
    player.shieldCd = Math.max(0, (player.shieldCd || 0) - DT);
    player.lastStandCd = Math.max(0, (player.lastStandCd || 0) - DT);
    player.attackTimer = Math.max(0, player.attackTimer - DT);
    player.cooldowns = player.cooldowns.map((cd) => Math.max(0, cd - DT));
    player.lastSkillAge = Math.min(99, (player.lastSkillAge ?? 99) + DT);
    player.resource = clamp(player.resource + hero.resource * 0.008 * DT, 0, hero.resource);
    advanceBlessingRegen(player);
  }
  // 0.11.226：per-map 自检 —— 单层首领实伤不可能超过本层血量太多。
  // 0.11.225 的「全百图累计」bug 就是分子分母错位却一路静默跑到底，这里让它当场炸掉。
  if (player.bossDamageDealt > boss.maxHp * 3) {
    throw new Error(
      `[balance-sim] 首领实伤疑似跨图累计：bossDamageDealt=${Math.round(player.bossDamageDealt)} > maxHp×3=${Math.round(boss.maxHp * 3)}（${map.id}）`
    );
  }
  bossTime = elapsed - bossStart;
  stats.deaths += stats0.deaths;

  // ---------- 通关结算 ----------
  // 超时未清完怪或 Boss 未击杀 → 记录为卡关（模拟器单关上限 10 分钟）。
  if (kills < rule.kills || boss.alive) stats.stuckMaps += 1;
  player.completedMaps += 1;
  player.gold += 60;
  player.goldIncome = (player.goldIncome || 0) + 60;
  player.marks += 8;
  // 升级：等级/经验由通关数驱动（与 syncCampaignGrowth 一致）。
  const growth = campaignGrowth(player.completedMaps);
  const previousLevel = player.level;
  player.level = growth.level;
  player.exp = growth.exp;
  player.nextExp = growth.nextExp;
  if (growth.level > previousLevel) {
    player.skillPoints = (player.skillPoints || 0) + 1;
    player.hp = maxHp(player);
    player.resource = hero.resource;
  }
  // 技能点投放：优先主爆发技能满 10 级，再投第一个技能（贴近真实玩家点法）。
  const burstIndex = hero.skills.findIndex((skill) => skill.kind === "爆发");
  const primary = burstIndex >= 0 ? burstIndex : 0;
  const secondary = primary === 0 ? Math.min(1, hero.skills.length - 1) : 0;
  while (!NO_SKILL && player.skillPoints > 0) {
    const idx = player.skillLevels[primary] < 10 ? primary : secondary;
    if (player.skillLevels[idx] >= 10) break;
    player.skillLevels[idx] += 1;
    player.skillPoints -= 1;
  }
  // 通关后强化武器。
  if (!NO_ENHANCE) maybeEnhance(player, stats);
  maybeShop(player, stats);
  maybeReforge(player, stats);

  const weapon = player.equipment.weapon;
  const weaponPower = weapon ? effectiveItemPower(weapon) : 0;
  const damage = {
    normal: player.damageBuckets.normal - damageStart.normal,
    elite: player.damageBuckets.elite - damageStart.elite,
    boss: player.damageBuckets.boss - damageStart.boss,
    // 0.11.26：首领召唤物单列。
    summon: player.damageBuckets.summon - (damageStart.summon || 0),
    // 0.11.26：首领地面危险区单列，不再混进 boss 桶。
    hazard: player.damageBuckets.hazard - (damageStart.hazard || 0),
    // 0.11.24：地图威胁（灼热/雷暴）的承伤单列，不进怪物三桶，避免污染「首领占承伤」归因。
    threat: player.damageBuckets.threat - (damageStart.threat || 0)
  };
  const hits = {
    normal: player.hitBuckets.normal - hitStart.normal,
    elite: player.hitBuckets.elite - hitStart.elite,
    boss: player.hitBuckets.boss - hitStart.boss,
    summon: player.hitBuckets.summon - (hitStart.summon || 0),
    hazard: player.hitBuckets.hazard - (hitStart.hazard || 0),
    threat: player.hitBuckets.threat - (hitStart.threat || 0)
  };
  // 0.11.11：单关承伤若超过「起始血量 + 本关药水回复」，却没有死亡，说明统计或回复路径有漏记。
  {
    // 0.11.24：威胁承伤必须计入总和，否则「三列之和 = 真实承伤」的口径会被雷暴/灼烧打破。
    const __dmgSum = damage.normal + damage.elite + damage.boss + damage.summon + damage.hazard + damage.threat;
    // 0.11.198：改成读实际回血（LATE_POTION_HEAL 打折后每瓶不再是固定 32%）。
    const __healByPotion = (player.potionHealed || 0) - __potHealStart;
    const __healBySkill = (player.healBySkill || 0) - __skillHealStart;
    // 0.11.20：容差从 1 提到「2% 生命池」。每次扣血/回血都各自 Math.round，
    // 一关几十刀累积下来会出现十几点级别的取整漂移（实测 seed8 法师 stage_091：
    // 伤 1604 vs 起血 1216 + 药回 368 = 1584，末血 1 却没死——20 点全是取整）。
    // 只放宽容差、不放宽判定方向：真漏判（末血 0 却记 0 死）差距远大于 2% 生命池。
    const __hpTolerance = Math.max(1, Math.round(player.maxHp * 0.02));
    if (__dmgSum > __hpStart + __healByPotion + __healBySkill + __hpTolerance && stats0.deaths === 0) {
      HP_ACCOUNT_MISMATCHES.push({
        classId: player.classId,
        mapId: map.id,
        damage: Math.round(__dmgSum),
        hpStart: Math.round(__hpStart),
        potionHeal: Math.round(__healByPotion),
        skillHeal: Math.round(__healBySkill),
        endHp: Math.round(player.hp)
      });
    }
  }
  logLine(
    `${String(player.completedMaps).padStart(3, "0")} ${map.id} Lv.${player.level} 死亡+${stats0.deaths} ` +
      `清${clearTime.toFixed(0)}s Boss${bossTime.toFixed(0)}s 总${elapsed.toFixed(0)}s ` +
      `药${player.potionUsed} 装${stats.itemsEquipped} 强+${weapon?.enhance || 0} 武${weaponPower} ` +
      `词缀${weapon?.affixes?.length || 0} 重铸${stats.reforgeCount} 金${player.gold} ` +
      `精英${eliteCount} 杂伤${damage.normal + damage.elite} Boss伤${damage.boss} ` +
      `威胁${player.threatRuntime ? player.threatRuntime.id : "-"}:${Math.round(damage.threat)}`
  );
  return {
    mapId: map.id,
    index: player.completedMaps - 1,
    level: player.level,
    clearTime,
    bossTime,
    // 0.11.330：首领战里「被追」的两个连续量（秒），配 bossTime 算占比。
    chaseSec: Math.round((stats.chaseSec || 0) * 10) / 10,
    inReachSec: Math.round((stats.inReachSec || 0) * 10) / 10,
    totalTime: elapsed,
    deaths: stats0.deaths,
    // 0.11.343：死亡瞬间背包剩余药水（每图死亡均值，无死亡记 0）。
    deathPotion: stats0.deaths > 0 ? (player.deathPotionSum || 0) / stats0.deaths : 0,
    potionUsed: player.potionUsed,
    // 0.11.335：分段账本——清层段 / 首领战段各自喝了几瓶、死了几次（detail 层逐层透出）。
    deathsClear: stats0.deathsClear || 0,
    deathsBoss: stats0.deathsBoss || 0,
    potionUsedClear: player.potionUsedClear || 0,
    potionUsedBoss: player.potionUsedBoss || 0,
    weaponPower,
    // 0.11.223：首领战实伤与命中次数（配合 bossTime 算 DPS，用于定位远程首领战过慢）。
    bossDealt: Math.round(player.bossDamageDealt || 0),
    bossDealtHits: player.bossHitsDealt || 0,
    // 0.11.225：普攻出手次数（与上面的「伤害事件数」区分，后者一次普攻可产生多段）。
    bossAttacks: player.bossAttacks || 0,
    gold: Math.round(player.gold),
    // 0.11.347：本关净收益（金币增量 / 升级数 / 新掉装备数 / 橙装数）。
    // 只用于「三档收益对比」，不参与任何平衡判定——收益是结果，不是旋钮。
    goldGain: Math.round(player.gold - goldStart),
    goldEarn: Math.round((player.goldIncome || 0) - goldIncomeStart),
    levelGain: player.level - levelStart,
    // 0.11.351：口径修正——`qualityCounts` 统计的是「带品质字段的掉落物」，金币袋（white）与药水也有品质，
    // 所以旧 `qDrops` 被标成「新装件/层」是错的（深层实测 4.05 件/层，真实装备只有 0.8 件/层，高估 5 倍）。
    // 现在拆成两列：`qDrops`（带品质掉落物，含金币/药水，只作参考）与 `qEquip`（真装备件数，收益判断用它）。
    qDrops: Object.entries(stats.qualityCounts || {}).reduce((sum, [q, n]) => sum + (n - (qStart[q] || 0)), 0),
    qEquip: (player.equipDrops || 0) - equipStart,
    // 0.11.351：橙装数改用装备账本（旧口径把橙品质金币袋也算成橙装）。
    qOrange: (stats.equipQuality?.orange || 0) - (eqQStart.orange || 0),
    // 0.11.350：本关全身装备战力增量（可负：换了更弱的装备或重铸掉词缀）。
    powerGain: Math.round(playerWeaponPower(player) - powerStart),
    powerNow: Math.round(playerWeaponPower(player)),
    // 0.11.353：全身 attack 词缀占有效战力比（‰）——判「词缀到底值不值钱」的唯一读数。
    affixShare: (() => {
      let affixSum = 0;
      for (const slot of Object.keys(EQUIPMENT_SLOTS)) {
        const equipped = player.equipment?.[slot];
        if (!equipped?.affixes) continue;
        affixSum += equipped.affixes.filter((row) => row.key === "attack").reduce((sum, row) => sum + (Number(row.value) || 0), 0);
      }
      const power = playerWeaponPower(player) || 1;
      return Math.round((affixSum / power) * 1000);
    })(),
    // 0.11.355：全身 hp 词缀占最大生命比（‰）——判「生存词缀在深层是不是陷阱属性」的唯一读数。
    // 0.11.353 起 hp 词缀刻意不参与按层放大（放大等于直接抬生命池、抹平难度梯度），
    // 于是它相对 attack 词缀的性价比取决于这个比值：低于 attack 的 1/3 就等于「重铸到 hp 是亏」。
    hpAffixShare: (() => {
      let hpSum = 0;
      for (const slot of Object.keys(EQUIPMENT_SLOTS)) {
        const equipped = player.equipment?.[slot];
        if (!equipped?.affixes) continue;
        hpSum += equipped.affixes.filter((row) => row.key === "hp").reduce((sum, row) => sum + (Number(row.value) || 0), 0);
      }
      const pool = maxHp(player) || 1;
      return Math.round((hpSum / pool) * 1000);
    })(),
    // 0.11.351：本关装备掉落件数与词缀条数合计（比值 = 每件装备平均词缀条数）。
    equipDrops: (player.equipDrops || 0) - equipStart,
    affixSum: (player.affixSum || 0) - affixStart,
    eliteCount,
    damage,
    hits,
    // 0.11.338：本关承伤 top3 来源怪（按怪名求差，回答「这个承伤桶到底是哪种怪打的」）。
    topHitters: (() => {
      const delta = {};
      for (const [name, amount] of Object.entries(player.hitBucketsByName || {})) {
        const before = hitByNameStart[name] || 0;
        const diff = amount - before;
        if (diff > 0) delta[name] = Math.round(diff);
      }
      return Object.entries(delta)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, amount]) => ({ name, amount }));
    })(),
    reflect: Math.max(0, Math.round((player.reflectTaken || 0) - reflectStart)),
    // 0.11.26：首领阶段 1 实耗秒数（进入阶段 2/3 或直接击杀时为 null → 记 bossTime）。
    bossPhase1: Math.round(phase1Time == null ? bossTime : phase1Time),
    summonCount,
    threatId: player.threatRuntime ? player.threatRuntime.id : "",
    // 0.11.9：补最大生命与关末血量，避免再用「裸装生命」误判承伤占比。
    maxHp: Math.round(maxHp(player)),
    endHp: Math.round(player.hp),
    // 0.11.12：关内最低血量（占最大生命比例，0~1）与发生时刻（秒）。
    minHpRatio: Math.round(minHpRatio * 1000) / 1000,
    minHpAt: Math.round(minHpAt)
  };
}

// 技能循环：返回 true 表示本帧放了一个技能（优先单目标高倍率，范围技能在多怪/Boss 时使用）。
// 0.11.438 诊断开关：NO_SKILLS=1 关掉技能循环，只靠普攻，用于和 deep:anchor（真机只按 X 普攻）做同口径对照。
const NO_SKILLS = process.env.NO_SKILLS === "1";
function trySkills(player, target, entities) {
  if (NO_SKILLS) return false;
  const hero = player.hero;
  for (let index = 0; index < hero.skills.length; index += 1) {
    const skill = hero.skills[index];
    if (player.cooldowns[index] > 0 || player.resource < skill.cost) continue;
    if (skill.kind === "治疗") {
      // 道士治疗：生命低于 60% 时使用。
      if (player.hp < maxHp(player) * 0.6 && distance(player, target) <= Math.max(skill.range, 120)) {
        player.resource -= skill.cost;
        player.cooldowns[index] = skill.cd;
        const __beforeHeal = player.hp;
        const __healAmount = TAOIST_HEAL_PCT > 0 ? Math.round(maxHp(player) * TAOIST_HEAL_PCT) : Math.round(hero.hp * 0.28);
        player.hp = clamp(player.hp + __healAmount, 0, maxHp(player));
        player.healBySkill = (player.healBySkill || 0) + (player.hp - __beforeHeal);
        player.charge = clamp(player.charge + 18, 0, 100);
        player.lastSkillAge = 0;
        return true;
      }
      continue;
    }
    if (skill.kind === "召唤") continue;
    if (skill.kind === "范围") {
      const mobsNear = entities.filter((entity) => entity.alive && !entity.boss && distance(player, entity) < skill.range);
      if (target.boss || mobsNear.length >= 2) {
        if (distance(player, target) > skill.range && !target.boss) continue;
        player.resource -= skill.cost;
        player.cooldowns[index] = skill.cd;
        const multiplier = skill.damage * (1 + 0.06 * (player.skillLevels[index] || 0));
        // 0.11.26：打首领时，范围技能要顺手清掉贴近的召唤物（线上同一发技能同时命中圈内敌人）。
        // 只收「召唤物」，不收同场残活的普通怪 —— 否则 NO_SUMMON 对照组会多打几只怪、
        // 多消耗随机数，整条随机链被改写，就没法做「建模前/后」的干净对照了。
        const targets = target.boss ? [target, ...mobsNear.filter((entity) => entity.summoned).slice(0, 4)] : mobsNear.slice(0, 5);
        targets.forEach((entity) => attackTarget(player, entity, multiplier, "范围", entities));
        player.lastSkillAge = 0;
        return true;
      }
      continue;
    }
    if (distance(player, target) <= skill.range) {
      player.resource -= skill.cost;
      player.cooldowns[index] = skill.cd;
      const multiplier = skill.damage * (1 + 0.06 * (player.skillLevels[index] || 0));
      attackTarget(player, target, multiplier, skill.kind, entities);
      player.lastSkillAge = 0;
      return true;
    }
  }
  return false;
}

// ---------- 入口 ----------
const args = process.argv.slice(2);
const argValue = (name, fallback = null) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  if (!hit) return fallback;
  return hit.slice(name.length + 3);
};
const classArg = argValue("classes", "warrior,mage,taoist");
const classes = classArg
  .split(",")
  .map((name) => name.trim())
  .filter((name) => CLASSES[name]);
// 敏感性验证开关：--no-skill 关闭技能点投放，--no-enhance 关闭装备强化。
const NO_SKILL = args.includes("--no-skill");
const NO_ENHANCE = args.includes("--no-enhance");
const TRACE_STRIKES = args.includes("--trace-strikes");
// 0.10.97 口径开关：
// --legacy = 0.10.95 旧口径（无精英、无技能、随机承伤、无补给/保底），用于严格 A/B；
// --no-elite / --no-abilities 只关其中一层，便于单变量归因；
// --no-supply / --no-guarantee 只关补给/武器保底，便于看单项影响。
const LEGACY = args.includes("--legacy");
const NO_ELITE = LEGACY || args.includes("--no-elite");
// 0.10.98 诊断用：只关本轮新增的四条词缀（hunt/echo/guardian/hoard），
// enrage 仍保留，便于和 0.10.97 的旧口径逐字节对比。
const NO_AFFIXES = args.includes("--no-affixes");
const NO_ABILITIES = LEGACY || args.includes("--no-abilities");
const NO_SUPPLY = LEGACY || args.includes("--no-supply");
const NO_GUARANTEE = LEGACY || args.includes("--no-guarantee");
// 第 7 关武器保底试验：--stage7-guarantee=30 表示进第 7 关时武器槽战力低于 30 就补一把本图武器。
const stage7Arg = Number(argValue("stage7-guarantee", "0"));
// 说明：--no-guarantee 只关“前 3 图空手保底”，第 7 关保底是显式 opt-in，不受它影响。
const STAGE7_GUARANTEE = LEGACY ? 0 : Number.isFinite(stage7Arg) ? Math.max(0, Math.floor(stage7Arg)) : 0;
// 第 7 关入口补药试验：--stage7-potions=2 表示首次进第 7 关补 2 瓶；默认关。
const stage7PotionsArg = Number(argValue("stage7-potions", "0"));
// 0.11.238：品质 → 战力缩放的实验开关（Q_POWER_SCALE=0 复现 0.11.237 之前「品质纯视觉」的口径）。
const NO_Q_SCALE = process.env.Q_POWER_SCALE === "0";
// 0.11.241：关掉「深层战力随层数放大」，用于与线上新口径做配对对照。
const NO_ABYSS_POWER = process.env.ABYSS_POWER === "0";
// 0.11.242：关掉深层掉落「章节锯齿归一化」，回到 F311=新手档 的旧口径（只做对照）。
const NO_ABYSS_DROP_NORM = process.env.ABYSS_DROP_NORM === "0";
const STAGE7_POTIONS = LEGACY ? 0 : Number.isFinite(stage7PotionsArg) ? Math.max(0, Math.floor(stage7PotionsArg)) : 0;
// main.js 当前 readyToWindup 没有检查 attackCooldown；--no-cooldown 用于对齐线上现状，
// 默认仍按 combat.js 注释的「前摇 + 冷却」设计口径。
const NO_COOLDOWN = args.includes("--no-cooldown");
const supplyArg = Number(argValue("supply", "5"));
const SUPPLY_TARGET = Number.isFinite(supplyArg) ? Math.max(0, Math.floor(supplyArg)) : 5;
// 诊断用：--seed=N 固定种子；--maps=N 只跑前 N 图；--out=path 避免覆盖全量 CSV。
const seedArg = Number(argValue("seed", ""));
const seedOverride = Number.isFinite(seedArg) && seedArg > 0 ? Math.floor(seedArg) : null;
const mapsArg = Number(argValue("maps", ""));
const MAX_MAPS = Math.min(MAP_ORDER.length, Math.max(1, Number.isFinite(mapsArg) && mapsArg > 0 ? Math.floor(mapsArg) : MAP_ORDER.length));
const CSV_PATH = argValue("out", MAX_MAPS < MAP_ORDER.length ? "tests/balance-out-partial.csv" : "tests/balance-out.csv");

function runClass(classId) {
  // 0.11.227：模板档与目标档可以不同（见 TEMPLATE_TIER）。
  if (TEMPLATE_TIER && TEMPLATE_TIER !== TARGET_TIER) applyTier(TEMPLATE_TIER);
  const seed = seedOverride ?? 20261022 + (classId === "warrior" ? 1 : classId === "mage" ? 2 : 3);
  RNG = mulberry32(seed);
  const player = createPlayer(classId);
  if (classId === "mage" && MAGE_RESOURCE_MULT !== 1) {
    player.hero.resource = Math.round(player.hero.resource * MAGE_RESOURCE_MULT);
    player.resource = player.hero.resource;
  }
  const stats = {
    deaths: 0,
    itemsPicked: 0,
    itemsEquipped: 0,
    enhanceCount: 0,
    stuckMaps: 0,
    goldSpent: 0,
    shopPurchases: 0,
    reforgeCount: 0,
    reforgeCost: 0,
    materialsUsed: 0,
    potionsBought: 0,
    guaranteedWeapons: 0,
    stage7GuaranteedWeapons: 0,
    stage7EntryPotions: 0
  };
  const rows = [];
  const details = [];
  if (TIER_CARRY > 0) {
    // 阶段 1：常规档通关（解锁烬火 / 灰烬的真实前提），这一段不计入统计。
    applyTier("normal");
    const carryStats = { deaths: 0, itemsPicked: 0, itemsEquipped: 0, enhanceCount: 0, stuckMaps: 0, goldSpent: 0 };
    const carryMaps = Math.min(TIER_CARRY, MAP_ORDER.length);
    for (let index = 0; index < carryMaps; index += 1) {
      const mapId = MAP_ORDER[index];
      simulateMap(player, MAPS[mapId], MAP_CLEAR_RULES[mapId], carryStats, () => {});
    }
    // 阶段 2：切档。线上 setDifficulty 保留等级 / 装备 / 金币 / 技能 / 背包，
    // 只把「当前进度」归零（玩家切档后是进图列表从头重打，关卡号也从头算，
    // 否则灰烬档 F51+ 的后段药水收紧会在开局就生效）。
    applyTier(TARGET_TIER);
    // 进度不清零：线上重打已通关的图时 clearedMaps 仍是 100（等级保持 Lv.41），
    // 关卡号由当前地图决定，所以后段收紧只会在 F51+ 生效。
    player.deaths = 0;
    player.potion = 3;
    console.log(
      `[接力] 阶段 1 常规档 ${carryMaps} 关通关：Lv.${player.level} 金币 ${Math.round(player.gold)} ` +
        `武器战力 ${weaponSlotPower(player)} 死亡 ${carryStats.deaths} 次（不计入统计）`
    );
  }
  console.log(`\n===== ${CLASSES[classId].name}（${classId}）真实速度百图模拟 seed=${seed} maps=${MAX_MAPS} =====`);
  for (let index = TIER_CARRY > 0 ? Math.min(TIER_SKIP, MAX_MAPS) : 0; index < MAX_MAPS; index += 1) {
    const mapId = MAP_ORDER[index];
    const map = MAPS[mapId];
    const rule = MAP_CLEAR_RULES[mapId];
    const detail = simulateMap(player, map, rule, stats, (line) => {
      rows.push(line);
    });
    details.push(detail);
  }
  // 汇总：每 10 关死亡/耗时聚合。
  console.log("--- 逐关明细 ---");
  rows.forEach((line) => console.log(line));
  console.log("--- 汇总 ---");
  console.log(
    `${CLASSES[classId].name}: 总死亡 ${stats.deaths}，卡关 ${stats.stuckMaps}，` +
      `拾取 ${stats.itemsPicked} 件装备、换装 ${stats.itemsEquipped} 次、强化成功 ${stats.enhanceCount} 次，` +
      `用药 ${player.potionUsed} 瓶（其中补货 ${stats.potionsBought} 瓶）、买货 ${stats.shopPurchases} 次、重铸 ${stats.reforgeCount} 次，` +
      `武器保底 ${stats.guaranteedWeapons} 把（其中第7关 ${stats.stage7GuaranteedWeapons || 0} 把），第7关入口药 ${stats.stage7EntryPotions || 0} 瓶，异常连击 ${player.burstStrikes} 次，` +
      `累计金币消耗 ${Math.round(stats.goldSpent)}（强化+商店+重铸），最终 Lv.${player.level} 金币 ${Math.round(player.gold)}，` +
      `打靶击杀 ${player.passiveKills}/${player.mobKills}（${player.mobKills ? ((player.passiveKills / player.mobKills) * 100).toFixed(1) : "0.0"}% 未还手）`
  );
  // 0.11.200 死因分布单独一行：不做归因就没法判断「护盾/闪避该不该做」。
  const __causes = Object.entries(stats.deathCauses || {}).sort((x, y) => y[1] - x[1]);
  if (__causes.length) console.log(`死因分布: ${__causes.map(([k, v]) => `${k}×${v}`).join(" / ")}`);
  // 0.11.256：按段死因。没有这一行，「A 段为什么难」只能靠猜是首领还是杂兵。
  const __segCauses = stats.deathCausesBySeg || {};
  for (const seg of STAGE_SEGMENTS) {
    const bucket = __segCauses[seg.key];
    if (!bucket) continue;
    const rowsSeg = Object.entries(bucket).sort((x, y) => y[1] - x[1]);
    const totalSeg = rowsSeg.reduce((sum, [, v]) => sum + v, 0);
    console.log(`死因·${seg.key}段(${seg.name}, 共${totalSeg}死): ${rowsSeg.map(([k, v]) => `${k}×${v}`).join(" / ")}`);
  }
  // 0.11.227：百图段结束，把档位切回目标档，后续深层按 DIFFICULTY 的规则跑。
  if (TEMPLATE_TIER && TEMPLATE_TIER !== TARGET_TIER) applyTier(TARGET_TIER);
  return { classId, stats, player, rows, details };
}

function main() {
  console.log(
    `[难度档] ${DIFFICULTY_ID}（怪物生命 ×${TIER_MONSTER_HP} / 攻击 ×${TIER_MONSTER_ATK} / 精英率 ${Math.max(
      ELITE_TUNING.chance,
      TIER_ELITE_CHANCE
    )}、上限 ${Math.max(ELITE_TUNING.maxPerMap, TIER_ELITE_CAP)} / 后段药水 ${tier.healMult ?? 1} 倍·上限 ${tier.potionMax ?? "-1"}${
      tier.byClass
        ? `（${Object.entries(tier.byClass)
            .map(([k, [cap, heal]]) => `${k} ${cap}瓶/${heal}倍`)
            .join("、")}）`
        : ""
    } / 首领追击 ${tier.chaseRate || 0} / 残血形态 ×${tier.phaseMult ?? 1}）`
  );
  console.log(
    `[口径] ${
      LEGACY
        ? "legacy（0.10.95：无精英/无技能/随机承伤/无补给/无保底）"
        : `v3-hardgate（精英${NO_ELITE ? "关" : "开"} / 技能${NO_ABILITIES ? "关" : "开"} / ` +
          `前摇+全局闸门开 / 冷却${NO_COOLDOWN ? "关（对齐 main 现状）" : "开"} / ` +
          `补给${NO_SUPPLY ? "关" : `到${SUPPLY_TARGET}瓶`} / 武器保底${NO_GUARANTEE ? "关" : "开"}` +
          ` / 第7关武器保底${STAGE7_GUARANTEE ? `到${STAGE7_GUARANTEE}战力` : "关"}` +
          ` / 第7关入口补药${STAGE7_POTIONS ? `+${STAGE7_POTIONS}` : "关"}）`
    }`
  );
  const results = classes.map(runClass);
  // 每 10 关死亡分布（从 details 统计）。
  console.log("\n===== 每 10 关死亡次数分布（死亡 > 3 次/关 为过难信号） =====");
  for (const { classId, details } of results) {
    const buckets = Array.from({ length: 10 }, () => 0);
    const worst = [];
    details.forEach((detail) => {
      buckets[Math.floor(detail.index / 10)] += detail.deaths;
      if (detail.deaths > 3) worst.push(`${MAP_ORDER[detail.index]}(${detail.deaths})`);
    });
    console.log(
      `${CLASSES[classId].name}: [${buckets.map((b) => String(b).padStart(2, "0")).join(" ")}] ` +
        (worst.length ? `过难关：${worst.join(" ")}` : "无单关死亡>3")
    );
  }
  // 阶段汇总：按升级曲线分段 A(1-10) B(11-30) C(31-60) D(61-100)。
  console.log("\n===== 阶段汇总（死亡 / 平均清怪 / 平均Boss / 平均总耗时 / 武器战力末值） =====");
  const segments = [
    { label: "A 1-10关(Lv.1-11)", from: 0, to: 10 },
    { label: "B 11-30关(Lv.11-21)", from: 10, to: 30 },
    { label: "C 31-60关(Lv.21-31)", from: 30, to: 60 },
    { label: "D 61-100关(Lv.31-41)", from: 60, to: 100 }
  ];
  for (const { classId, details } of results) {
    const line = segments
      .map((seg) => {
        const part = details.filter((d) => d.index >= seg.from && d.index < seg.to);
        const deaths = part.reduce((sum, d) => sum + d.deaths, 0);
        const avg = (key) => (part.length ? (part.reduce((sum, d) => sum + d[key], 0) / part.length).toFixed(0) : 0);
        const last = part[part.length - 1];
        return `${seg.label} 死${deaths} 清${avg("clearTime")}s/Boss${avg("bossTime")}s/总${avg("totalTime")}s 武${last?.weaponPower || 0}`;
      })
      .join(" | ");
    console.log(`${CLASSES[classId].name}: ${line}`);
  }
  console.log("\n===== D 段（61–100）承伤归因（普通 / 精英 / 首领） =====");
  for (const { classId, details } of results) {
    const part = details.filter((d) => d.index >= 60);
    const sum = (path) => part.reduce((total, d) => total + path(d), 0);
    const normal = sum((d) => d.damage.normal);
    const elite = sum((d) => d.damage.elite);
    const boss = sum((d) => d.damage.boss);
    const total = normal + elite + boss;
    const pct = (value) => (total ? ((value / total) * 100).toFixed(1) : "0.0");
    console.log(
      `${CLASSES[classId].name}: 普通 ${normal}（${pct(normal)}%）/ 精英 ${elite}（${pct(elite)}%）/ 首领 ${boss}（${pct(boss)}%）`
    );
  }
  console.log("\n===== D 段（61–100）关内最低血量（跌破 25% 视为真正危险） =====");
  for (const { classId, details } of results) {
    const part = details.filter((d) => d.index >= 60);
    const below25 = part.filter((d) => d.minHpRatio < 0.25).length;
    const below50 = part.filter((d) => d.minHpRatio < 0.5).length;
    const worst = part.reduce((a, b) => (b.minHpRatio < a.minHpRatio ? b : a), part[0]);
    console.log(
      `${CLASSES[classId].name}: 跌破25% ${below25}/${part.length} 关，跌破50% ${below50}/${part.length} 关，` +
        `最低 ${(worst ? worst.minHpRatio * 100 : 0).toFixed(1)}%（${worst ? MAP_ORDER[worst.index] : "-"} @${worst ? worst.minHpAt : 0}s）`
    );
  }

  // 总耗时与 CSV 导出。
  const csvPath = CSV_PATH;
  const lines = [
    "classId,index,mapId,level,clearTime,bossTime,totalTime,deaths,potionUsed,weaponPower,gold,eliteCount,normalDamage,eliteDamage,bossDamage,summonDamage,hazardDamage,normalHits,eliteHits,bossHits,summonHits,hazardHits,maxHp,endHp,minHpPct,minHpAt,threatId,threatDamage,bossPhase1,summonCount,reflectDamage",
    ...results.flatMap(({ classId, details }) =>
      details.map((d) =>
        [
          classId,
          d.index,
          d.mapId,
          d.level,
          d.clearTime.toFixed(0),
          d.bossTime.toFixed(0),
          d.totalTime.toFixed(0),
          d.deaths,
          d.potionUsed,
          d.weaponPower,
          d.gold,
          d.eliteCount,
          Math.round(d.damage.normal),
          Math.round(d.damage.elite),
          Math.round(d.damage.boss),
          Math.round(d.damage.summon || 0),
          Math.round(d.damage.hazard || 0),
          d.hits.normal,
          d.hits.elite,
          d.hits.boss,
          d.hits.summon || 0,
          d.hits.hazard || 0,
          d.maxHp,
          d.endHp,
          (d.minHpRatio * 100).toFixed(1),
          d.minHpAt,
          d.threatId || "",
          Math.round(d.damage.threat || 0),
          d.bossPhase1,
          d.summonCount || 0,
          Math.round(d.reflect || 0)
        ].join(",")
      )
    )
  ];
  writeFileSync(csvPath, lines.join("\n"), "utf8");
  console.log(`\n逐关明细已导出：${csvPath}`);
  for (const { classId, details } of results) {
    const total = details.reduce((sum, d) => sum + d.totalTime, 0);
    console.log(`${CLASSES[classId].name} 百图游戏内总耗时：${Math.round(total / 60)} 分钟（${Math.round(total)}s）`);
  }
  // 闸门自检：默认口径下 0.5 秒内连续出手应为 0；出现即说明前摇/闸门状态机退化。
  const gateFailures = results.filter(({ player }) => !LEGACY && player.burstStrikes > 0);
  if (gateFailures.length) {
    console.error(`\nGATE FAIL：${gateFailures.map(({ classId, player }) => `${classId}=${player.burstStrikes}`).join(" ")}`);
    process.exitCode = 1;
  }
  // 0.11.11 承伤口径自检：承伤被消化却不死，说明统计或回复路径漏记。
  if (HP_ACCOUNT_MISMATCHES.length) {
    const sample = HP_ACCOUNT_MISMATCHES.slice(0, 6)
      .map((m) => `${m.classId}/${m.mapId} 伤${m.damage} 起血${m.hpStart} 药回${m.potionHeal} 末血${m.endHp}`)
      .join(" | ");
    console.error(`\nHP ACCOUNT FAIL：${HP_ACCOUNT_MISMATCHES.length} 关承伤超过可用生命却没有死亡。${sample}`);
    process.exitCode = 1;
  }
}

// 0.11.221：被 `tools/abyss-play-sim.mjs` import 时不要执行百图主跑（否则一 import 就跑 40 分钟）。
const __isMainEntry = process.argv[1] ? process.argv[1].endsWith("balance-sim.mjs") : false;
if (__isMainEntry) main();

// 0.11.222：深层多种子跑批需要在同一进程里重置随机序列（每层 × 种子独立抽签）。
function setRngSeed(seed) {
  RNG = mulberry32(seed);
}

// 0.11.331：把「每层死 0/1/2 次」这种离散计数变成**带区间的概率**，否则 8 种子下的
// 「1.0 死/层」与「2.0 死/层」到底是真差距还是抽样噪声，谁也没法判断（0.11.330 的教训）。
// ① wilsonInterval：P(至少死一次) 的二项比例区间。样本全 0 或全 1 时普通正态区间会给出
//    宽度为 0 的假结论（8/8 全死 ≠ 100% 必死），Wilson 上下界仍给真实不确定度。
// ② meanInterval：死亡**次数**均值的 95% 区间（t 近似用 1.96，n≥30 足够）。
function wilsonInterval(successes, total, z = 1.96) {
  const n = Math.max(0, Math.floor(total));
  const k = Math.min(Math.max(0, Math.floor(successes)), n);
  if (!n) return { p: 0, lo: 0, hi: 1, n: 0 };
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { p, lo: Math.max(0, center - half), hi: Math.min(1, center + half), n };
}

function meanInterval(values, z = 1.96) {
  const n = values.length;
  if (!n) return { mean: 0, lo: 0, hi: 0, hw: 0, n: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  if (n === 1) return { mean, lo: mean, hi: mean, hw: 0, n };
  const variance = values.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1);
  const hw = (z * Math.sqrt(variance)) / Math.sqrt(n);
  return { mean, lo: mean - hw, hi: mean + hw, hw, n };
}

export {
  simulateMap,
  runClass,
  createPlayer,
  applyTier,
  maxHp,
  playerDefense,
  setRngSeed,
  wilsonInterval,
  meanInterval,
  stageSegment,
  STAGE_SEGMENTS,
  TIER_MONSTER_ATK,
  TIER_MONSTER_HP
};
