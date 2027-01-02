import {
  CLASSES,
  ensureClassConfig,
  COMMON_DROPS,
  TEST_MODE,
  FAST_FORWARD,
  ABILITIES_ENABLED,
  CAST_TIMING_ENABLED,
  ATTACK_SHAPES_ENABLED,
  PASSIVES_ENABLED,
  DEATH_EFFECTS_ENABLED,
  STORAGE_KEY,
  EQUIPMENT_SLOT_KEYS,
  effectiveItemPower,
  POTION_PRICE,
  DEEP_POTION_PRICE,
  dropPowerCompare,
  SKILL_UPGRADE,
  PK_RULES,
  QUEST_REWARD,
  ASHEN_AFFIX_POOL,
  killHealBonus,
  killBurstBonus
} from "./config.js";
import { MAPS, MAP_ORDER, MAP_CLEAR_RULES, loadMaps, mapsLoaded, ensureAbyssMap, mapsStats } from "./maps-store.js";
import { campaignGrowth, ABYSS_MAP_PREFIX, abyssFloorFromId, aggroRangeFor } from "./maps-core.js";
import { $, clamp, distance, rand, fmtCount } from "./util.js";
import { deepRevivePoint } from "./revive-point.js";
import {
  state,
  setState,
  createState,
  skillSlotCount,
  normalizeSkillSlots,
  createDiagnostics,
  keys,
  joystick,
  pointer,
  moveTarget,
  setMoveTarget,
  activeMap,
  activeHero,
  mapProgress,
  abyssRespawnTrashLimit,
  isForwardExit,
  playerMaxHp,
  playerDefense,
  previewEquipStats,
  restoreDamagedBoss,
  nearWaterWell,
  nearRestPoint,
  nearTown,
  isRedName,
  setBonuses,
  pauseState,
  keybindCapture,
  fx,
  clearHostileStatus,
  abyssCachePotionGain
} from "./runtime.js";
import { COMBO_RULES, advanceCombo, registerComboKill } from "./feedback.js";
import { applyParalysis, isParalyzed, paralysisDurationFor, tickParalysis } from "./paralysis.js";
import {
  canvas,
  canvasSized,
  resizeCanvas,
  syncCanvasSize,
  scheduleResize,
  getViewScale,
  worldView,
  getViewZoom,
  getCamera,
  showToast,
  log,
  textAt,
  traceEvents,
  clearTraceEvents,
  floatYAboveNameplate,
  floatYAbovePlayer,
  spark,
  renderAll,
  renderKeybindPanel,
  renderTarget,
  renderPlayer,
  renderInventory,
  renderTravelConfirm,
  spriteCacheStats,
  spriteHeight,
  isRenderReady,
  loadRender
} from "./render-lazy.js";
// 0.11.346：重试条模块（load-retry-banner.js，5.7KB 源码）原来被 main.js / render-lazy.js 静态 import，
// 每局首屏都要背它，而它只在「懒包加载失败」这条路径上才会用到。改成动态 import：
// 首屏少一整块；真失败时模块一般早已在缓存里。若动态 import 自己也失败，就只剩 toast
// （等于 0.11.160 之前的行为），不至于把重试路径彻底断掉。
let retryBannerPromise = null;
function retryBannerModule() {
  retryBannerPromise ||= import("./load-retry-banner.js");
  return retryBannerPromise;
}
function showLoadRetryBanner(message, retry) {
  retryBannerModule()
    .then((mod) => mod.showLoadRetryBanner(message, retry))
    .catch(() => {});
}
function hideLoadRetryBanner() {
  if (!retryBannerPromise) return; // 没加载过就没有条可收
  void retryBannerPromise.then((mod) => mod.hideLoadRetryBanner()).catch(() => {});
}
import {
  persistGame,
  serializeGame,
  setBeforeSaveWrite,
  setSaveFailureHandler,
  readSavedGame,
  takeSaveReadIssue,
  clearStorage,
  sanitizeAbyssRun,
  migrateSave,
  CURRENT_SAVE_VERSION
} from "./persist.js";
import {
  castTiming,
  computeDamage,
  computeKillReward,
  computeIncomingDamage,
  applyExperience,
  advanceMonsterAttack,
  applyRangeWard,
  MONSTER_ATTACK_RULES
} from "./combat.js";
import {
  SKILL_RULES,
  applyArmorBreak,
  tickArmorBreak,
  pickPierceTargets,
  resolveChargePoint,
  resolveKnockback,
  createSummonGuards,
  buildSummonedMob,
  pickSummonTarget,
  advanceHealZone
} from "./skills.js";
import {
  rollDropItem,
  rollDropCountFor,
  rollAffixes,
  computePickup,
  computeSiteEffect,
  stackMaterial,
  equipmentSlotCount,
  normalizeInventory,
  isEquipmentDrop,
  pickRedNameDrop,
  RED_NAME_SOURCE
} from "./drops.js";
import {
  resolveDifficulty,
  scaleForDifficulty,
  applyAbyssAffixValue,
  applyDropQuality,
  applyAbyssDropPower,
  capDeepHit,
  recordBestiary,
  unlockedDifficulties,
  difficultyUnlocked,
  difficultyLockHint,
  potionRules,
  POTION_HEAL_BASE,
  potionHealPercent,
  bossPhaseAttackMult,
  rewardFor,
  DIFFICULTY_TIERS,
  abyssMultipliers,
  capAbyssBossAttack,
  abyssQualityBonus,
  abyssDropPowerMult,
  deepGoldMult,
  isAbyssBossFloor,
  ABYSS_OPEN_MAX_FLOOR,
  ABYSS_SEALED_LABEL,
  canEnterAbyssFloor,
  abyssResumeFloor,
  abyssEntrySupplyGain,
  shouldDeferAbyssBossVictory,
  clearedMapCount
} from "./endgame.js";
// 0.10.26 二包方案：战斗规则作为入口包的静态依赖一起下发。
// 0.10.24 的懒加载在 4G 上要额外等一次 5KB chunk 的 RTT（实测 250–330ms），
// 选职业后的等待比它省下的首屏字节更贵；合并后首屏仍只有 vendor + main 两个 JS。
import * as COMBAT_PACK from "./combat-pack.js";
// 0.10.25 冷启动分段：所有同步依赖已求值，main.js 正文从这里开始执行。
if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:main-body");
// 0.10.24 首屏瘦身：战斗/首领规则（怪物行为、精英词缀结算、地图威胁）改为按需 chunk。
// 主菜单只显示职业卡，不需要这些规则；选职业或读档前由 ensureCombatPack() 一次性拉齐。
// 这里保留同名 let 绑定，正文数百处调用点无需改名。
let resolveAbilities,
  attackShapeConfig,
  rollPassive,
  rollBlindMiss,
  applyDefensePassives,
  reflectDamage,
  resolveLethalSave,
  packHuntMultiplier,
  packHuntRange,
  lowHpDamageMultiplier,
  enrageMultiplier,
  enrageSpeedMultiplier,
  resolveOnDeath,
  PASSIVE_PARAMS;
let ELITE_TUNING,
  GUARDIAN_RANGE,
  GUARDIAN_RATIO,
  SPLIT_TUNING,
  echoDamageMult,
  enrageGateMult,
  hasAffix,
  hoardDamageMult,
  huntSpeedMult,
  rollElite,
  seededRandom;
let createThreatRuntime, advanceThreat, threatDamageMultiplier, threatPotionMultiplier, threatHealMultiplier;
import { PASSIVE_FX, SKILL_FX, ULTIMATE_FX } from "./assets.js";
import { sfx } from "./audio.js";
import { setupInput } from "./input.js";
// 0.11.239：滚动提示只服务四个信息弹窗，首帧不需要，见下方 initScrollHints 的懒加载调用。
// 0.11.202：极矮画布档把目标卡停靠到地图栏，画布区域不再被浮层压住。
import { keyLabel } from "./keybinds.js";
import {
  logDebug,
  logInfo,
  logWarn,
  logError,
  logThrottled,
  setLogContext,
  installGlobalErrorHooks,
  exposeLogConsole,
  dumpLogs,
  logsText,
  logStats,
  clearLogs,
  loggerConfig,
  configureLogger
} from "./logger.js";

// 战斗规则已并入入口包：保留单例 Promise 形状，调用点无需从 await 改成同步。
let combatPackPromise = null;
function ensureCombatPack() {
  if (combatPackPromise) return combatPackPromise;
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:combat-fetch-start");
  combatPackPromise = Promise.resolve().then(() => {
    ({
      resolveAbilities,
      attackShapeConfig,
      rollPassive,
      rollBlindMiss,
      applyDefensePassives,
      reflectDamage,
      resolveLethalSave,
      packHuntMultiplier,
      packHuntRange,
      lowHpDamageMultiplier,
      enrageMultiplier,
      enrageSpeedMultiplier,
      resolveOnDeath,
      PASSIVE_PARAMS
    } = COMBAT_PACK);
    ({
      ELITE_TUNING,
      GUARDIAN_RANGE,
      GUARDIAN_RATIO,
      SPLIT_TUNING,
      echoDamageMult,
      enrageGateMult,
      hasAffix,
      hoardDamageMult,
      huntSpeedMult,
      rollElite,
      seededRandom
    } = COMBAT_PACK);
    ({ createThreatRuntime, advanceThreat, threatDamageMultiplier, threatPotionMultiplier, threatHealMultiplier } = COMBAT_PACK);
    if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:combat-fetch-end");
  });
  return combatPackPromise;
}

// 0.10.81 深层祝福数值：卡池与汇总函数留在懒包，入口只拿一个纯数值对象。
// 这样 10 张卡的名称 / 描述不会挤进首屏；深层读档或未来选卡后再按需加载汇总。
let abyssBlessingPromise = null;

// 从当前 blessings 重算汇总并写回 state.abyssRun.stats；返回 null 表示已离开深层或行程被替换。
// 首次补算时按「已损失生命不变」抬高当前生命，避免读旧档后最大生命涨了、血条却显得更空。
export async function refreshAbyssRunStats() {
  const run = state?.abyssRun;
  if (!run) return null;
  // 0.11.158：失败必须清缓存，不能把 rejected promise 留到会话结束。
  abyssBlessingPromise ||= import("./abyss-blessings.js").catch((error) => {
    abyssBlessingPromise = null;
    throw error;
  });
  const module = await abyssBlessingPromise;
  if (state?.abyssRun !== run) return null;
  const beforeMaxHp = playerMaxHp();
  const beforeHp = state.player.hp;
  run.stats = module.summarizeBlessings(run.blessings);
  const afterMaxHp = playerMaxHp();
  if (beforeHp > 0) state.player.hp = Math.min(afterMaxHp, beforeHp + Math.max(0, afterMaxHp - beforeMaxHp));
  return run.stats;
}

// 0.10.82 深层三选一：触发与 UI 全部在 HUD 懒包 / 祝福面板懒包中，主包不再新增入口。

// 祝福汇总读取器：没有深层行程或汇总尚未补算时，按无加成处理。
function abyssStat(key) {
  return state?.abyssRun?.stats?.[key] || 1;
}

// 《一刀999》入口与主逻辑：地图流程、战斗、掉落、输入、主循环与 E2E 接口。
// 应用版本（与 VERSION 文件同步，供 SW 缓存键使用——发布时随 VERSION 一起更新）。
const CURRENT_APP_VERSION = "0.11.569";

// 0.11.19 首领追击调试开关（默认关闭，线上行为不变）。
// 线上首领 updateBoss 一直没有位移：它站在原地挥刀，法师站 220、道士站 185 永远打不到。
// 打开后首领朝玩家走，走到「自己普攻可及距离的 92%」就停，不会叠到玩家身上。
// 用法：浏览器地址后加 ?chaseRate=1.15（1.0 = 与玩家基础移速同速，慢于玩家等于没改）。
// 默认 0 时下面 updateBoss 的追击段完全不执行，逻辑与 0.11.18 一致。
const BOSS_CHASE = (() => {
  if (typeof location === "undefined") return 0;
  const n = Number(new URLSearchParams(location.search).get("chaseRate"));
  return Number.isFinite(n) && n > 0 ? Math.min(2, n) : 0;
})();

// 主循环计时与出口确认的模块内状态
let lastTime = 0;
// 0.8.43：实际喝药次数（只统计成功扣药；与库存净变化分开，供 run-full-playthrough 记录）
let potionsUsed = 0;
let pendingTravel = null;
// 0.11.328：上一次 loadMap 因深层携带上限削掉的瓶数上限（0 = 没削）。
// 削瓶本身发生在静默 loadMap 里，玩家看到的只是「9 瓶变 3 瓶」；由 enterAbyss 的层号 toast 说明原因。
let lastPotionCap = 0;
// 0.11.433：同一次削瓶前玩家实际带着的瓶数（配合 lastPotionCap 拼「带 9 → 3」）。
let lastPotionCut = 0;
// 0.3.4 围攻上限：同一时刻只允许 1 只怪蓄力。旧实现每帧只判定「最近的一只」敌人，
// 因此被 6 只怪围住时承伤并不会翻 6 倍；固定前摇节奏必须显式保留这个特性，否则百图会陷入死亡循环。
const MAX_WINDUP_ATTACKERS = 1;

// 0.7.3 细粒度行为开关：把「攻击形态 / 被动 / 亡语」分开消融，便于定位具体元凶。
// 生产环境三个开关恒为 true，走进来等价于原样返回（不复制对象，避免额外分配）。
function gateAbilities(abilities) {
  if (ATTACK_SHAPES_ENABLED && PASSIVES_ENABLED && DEATH_EFFECTS_ENABLED) return abilities;
  return {
    attack: ATTACK_SHAPES_ENABLED ? abilities.attack : "normal",
    passives: PASSIVES_ENABLED ? abilities.passives : [],
    onDeath: DEATH_EFFECTS_ENABLED ? abilities.onDeath : null
  };
}

// 0.8.6 承伤诊断写入（只读统计，不参与结算）：
// 按来源累加伤害与命中次数，供探针判定「这一关的痛点是普通怪、红圈还是毒」。
function recordDamage(source, amount, bucket = source) {
  if (!state.diagnostics) state.diagnostics = createDiagnostics();
  const diag = state.diagnostics;
  const rounded = Math.max(0, Math.round(amount));
  // 0.8.6 旧口径：monster / hazard / poison 总数保持不变，避免已有探针读数断裂。
  diag.damage[source] = (diag.damage[source] || 0) + rounded;
  diag.hits[source] = (diag.hits[source] || 0) + 1;
  // 0.8.88 互斥归因桶：普通图小怪 / 深层小怪 / 首领普攻 / 首领特殊技 / 其他危险区 / 毒 / 反伤 / 热浪。
  // 这些桶相加等于真实总承伤，不再让「首领普攻」和「深层杂兵」都混在 monster 里。
  diag.damageSources[bucket] = (diag.damageSources[bucket] || 0) + rounded;
  diag.sourceHits[bucket] = (diag.sourceHits[bucket] || 0) + 1;
}

// 危险区分型统计：spawned 记录生成数，hit / damage 在引爆命中时累加。
function recordHazard(kind, field, amount = 0) {
  if (!state.diagnostics) state.diagnostics = createDiagnostics();
  const bucket = (state.diagnostics.hazards[kind] ||= { spawned: 0, detonated: 0, hit: 0, damage: 0 });
  bucket[field] += amount;
}

export function createEntities(map) {
  const result = [];
  // 0.6.0 P2：难度模式对怪物生命 / 攻击的缩放（常规难度倍率恒为 1，行为完全不变）。
  // 无尽深层（abyssFloor > 0）在难度倍率之上再叠一层层数成长。
  const difficulty = resolveDifficulty(state?.difficulty, clearedMapCount(state?.mapProgress), state?.abyssBest || 0);
  // 0.11.350：深层数值倍率带档位（灰烬深层怪更痛，与掉落战力成对）。
  const abyss = state?.abyssFloor > 0 ? abyssMultipliers(state.abyssFloor, state.difficulty) : { hp: 1, attack: 1, exp: 1 };
  // 0.11.223：深层内难度档不再叠怪物生命/攻击——层数倍率（F330 已 ×24）足够，
  // 再乘灰烬 1.6/1.4 会把回响单次推到 954（玩家 1,474 血两击死），实测每层 35–37 死＝档位在深层不可玩。
  // 只对「怪物战斗数值」生效：经验、掉落、精英率、药水等其他档位规则照旧。
  const fightTier = state?.abyssFloor > 0 ? { hpMult: 1, atkMult: 1 } : difficulty;
  // 0.8.13 精英：每张图最多 3 只，位置与词缀由「地图 id + 刷怪点序号」确定性生成，
  // 玩家重进关卡不会看到精英换位（e2e / 探针也能复现）。
  const order = MAP_ORDER.indexOf(map.id) + 1;
  // 先一次性算出所有刷怪点是否精英：概率刷不出来时补一只（每图至少 1 只），上限见 eCap。
  // 0.8.34 深层裂隙层（每 5 层）：精英概率 0.12→0.3 且词缀翻倍（riftFloor 由 buildAbyssMap 标记）。
  // 0.11.196 灰烬档：难度自己带 eChance 0.42 / eCap 4——两层门槛取「更高」的那一层，
  // 深层里开灰烬（理论上）不会把裂隙层的加成反向压掉。常规难度两个字段都是 undefined，
  // 走 ELITE_TUNING 原值（0.12 / 3），行为与旧版逐字一致。
  const eChance = Math.max(map.riftFloor ? 0.3 : ELITE_TUNING.chance, difficulty.eChance || 0);
  const eCap = Math.max(ELITE_TUNING.maxPerMap, difficulty.eCap || 0);
  const eliteFlags = map.monsterSpawns.map((_, index) =>
    rollElite({
      mapId: map.id,
      index,
      monsterCount: map.monsterSpawns.length,
      order,
      forceChance: eChance,
      affixCount: map.riftFloor ? 2 : undefined,
      random: seededRandom(`${map.id}:${index}`)
    })
  );
  if (map.monsterSpawns.length >= ELITE_TUNING.minMonsters && !eliteFlags.some(Boolean)) {
    const forced = Math.floor(map.monsterSpawns.length / 2);
    eliteFlags[forced] = rollElite({
      mapId: map.id,
      index: forced,
      monsterCount: map.monsterSpawns.length,
      order,
      random: seededRandom(`${map.id}:${forced}:force`),
      force: true
    });
  }
  // 0.8.80：地图专属精英强制占据本图最高档刷怪点；先放它，再压普通精英数量。
  if (map.exclusiveElite?.spawnIndex != null && map.monsterSpawns[map.exclusiveElite.spawnIndex]) {
    const index = map.exclusiveElite.spawnIndex;
    eliteFlags[index] = {
      affixes: [...map.exclusiveElite.affixes],
      reward: map.exclusiveElite.reward || "material",
      exclusive: true,
      title: map.exclusiveElite.name
    };
  }
  // 专属精英也占名额：灰烬档上限同样优先（4 → 专属在场时普通精英最多 3）。
  const normalEliteCap = map.exclusiveElite ? eCap - 1 : eCap;
  let normalEliteCount = 0;
  eliteFlags.forEach((flag, index) => {
    if (!flag || flag.exclusive) return;
    normalEliteCount += 1;
    if (normalEliteCount > normalEliteCap) eliteFlags[index] = null;
  });
  map.monsterSpawns.forEach((spawn, index) => {
    // 0.8.79：生成图只实际派出 4~6 种怪；spawn[2] 仍是布局档位（0..8），
    // 这里映射到本图阵容，档位继续用于等级差，不会把 9 种全放出来。
    const roster = map.monsterRoster;
    const typeIndex = roster ? roster[spawn[2] % roster.length] : spawn[2];
    const baseType = map.monsterTypes[typeIndex];
    const scaled = scaleForDifficulty({ hp: baseType.hp * abyss.hp, attack: baseType.attack * abyss.attack }, fightTier);
    const type = { ...baseType, hp: scaled.hp, attack: scaled.attack };
    const level = clamp(map.levelMin + spawn[2] * 2 + (index % 3), map.levelMin, map.levelMax);
    // 0.8.90：深渊化怪（deepTuned）已经自带 HP×1.6；若再叠精英 HP×1.8，
    // 会得到 2.88 倍的“双强化”怪。F108 的深渊焦焰飞龙因此变成 48,602 HP、
    // 且落在离出生点 411 的营位，机器人 120 次循环只清到 4/5。深层化与精英
    // 只能二选一：保留深渊化形态，不再给它挂精英词缀。
    const elite = eliteFlags[index] && !type.deepTuned ? eliteFlags[index] : null;
    if (elite) {
      type.hp = Math.round(type.hp * ELITE_TUNING.hpMult);
      type.attack = Math.round(type.attack * ELITE_TUNING.attackMult);
    }
    // 0.8.80：专属精英只改铭牌称号，不改 entity.name / 行为解析 / 图鉴键，
    // 避免新名字绕过 resolveAbilities 和全图鉴统计。
    const eliteTitle = elite?.title || null;
    result.push({
      id: `mob-${index}`,
      ...type,
      level,
      elite: elite ? { ...elite, title: eliteTitle } : null,
      // 0.10.93：控制分级唯一事实源；雷狱等控制技能只读此字段，不再根据 elite/boss 猜。
      controlTier: elite ? "elite" : "normal",
      exp: elite ? Math.round((type.exp || 0) * ELITE_TUNING.expMult) : type.exp,
      gold: elite ? Math.round((type.gold || 0) * ELITE_TUNING.goldMult) : type.gold,
      x: spawn[0],
      y: spawn[1],
      maxHp: type.hp,
      respawn: 0,
      alive: true,
      hitFlash: 0,
      wander: Math.random() * 6,
      poisonTimer: 0,
      morph: spawn[2] % 4,
      spawnX: spawn[0],
      spawnY: spawn[1],
      patrolRadius: 55 + Math.random() * 50,
      aggro: false,
      // 0.8.39：仇恨半径此前硬编码 190，烬火章 41–50 登记的 aggroMult 从未被消费。
      aggroRange: aggroRangeFor(map.difficulty),
      friendly: false,
      // 0.6.0 P0 怪物行为：把 config 里 56 种怪的行为描述落成可执行配置（见 monster-abilities.js）。
      // 0.7.3 gateAbilities 再按细粒度开关裁剪：noabilities 总闸关闭时三个开关全 false，
      // 等价于旧的「回落普通行为」；noabishapes / noabipassives / noabideath 只关对应一类。
      abilities: gateAbilities(resolveAbilities(type.name)),
      usedLethalSave: false,
      shieldValue: 0,
      rageStacks: 0,
      // 0.3.4 攻击前摇：初始冷却按一个完整周期随机错开，避免玩家一进圈就被整群怪同时抬手。
      attackCooldown: rand(1.2, 2.9),
      windup: 0,
      windupTotal: MONSTER_ATTACK_RULES.normal.windup,
      armorBreakTimer: 0
    });
  });
  const b = map.boss;
  const bossScaled = scaleForDifficulty({ hp: b.hp * abyss.hp, attack: b.attack * abyss.attack }, fightTier);
  // 0.9.4：F231 起深层回响普攻硬上限 1,500。此前 F237 已到 1,583、F240 到 2,278，
  // 任何命中都等于秒杀，5 瓶药水也无法覆盖；1,500 让满血吃一发剩 83，可喝药后再战。
  bossScaled.attack = capAbyssBossAttack(state?.abyssFloor, bossScaled.attack);
  result.push({
    id: b.id,
    name: b.name,
    level: map.levelMax + 2,
    color: b.color,
    hp: bossScaled.hp,
    maxHp: bossScaled.hp,
    attack: bossScaled.attack,
    defense: b.defense,
    exp: b.exp,
    gold: b.gold,
    radius: b.radius,
    x: b.x,
    y: b.y,
    alive: true,
    boss: true,
    controlTier: "boss",
    friendly: false,
    hitFlash: 0,
    phase: 1,
    respawn: 0,
    phaseTimer: 0,
    attackCooldown: 0.6,
    windup: 0,
    windupTotal: MONSTER_ATTACK_RULES.boss.windup,
    armorBreakTimer: 0,
    specialTimer: FAST_FORWARD ? 0.25 : b.specialInterval,
    summonTimer: b.summonInterval || 0,
    // 0.11.3：第 8 关「禁门力场」；其他 Boss 为 null，不产生任何分支开销。
    rangeWard: b.rangeWard || null
  });
  // PK 单机演示（docs/05）：危险/绝地地图固定刷 1 名白名流浪武者；
  // 20 级前不能主动攻击，被攻击后会反击，击杀会累积罪恶值。
  if (map.danger === "danger" || map.danger === "desolate") {
    const worst = [...map.monsterTypes].sort((a, b) => b.attack - a.attack)[0];
    const tough = [...map.monsterTypes].sort((a, b) => b.hp - a.hp)[0];
    const spot = {
      x: clamp((map.townRect.x + b.x) / 2 + 120, 400, 2000),
      y: clamp((map.townRect.y + b.y) / 2, 200, 1300)
    };
    result.push({
      id: "npc-wanderer",
      npc: true,
      controlTier: "normal",
      name: "流浪武者",
      level: map.levelMax,
      color: "#d8e8dc",
      hp: Math.round(tough.hp * 1.6),
      maxHp: Math.round(tough.hp * 1.6),
      attack: Math.round(worst.attack * 0.85),
      defense: tough.defense,
      exp: 0,
      gold: Math.round(worst.gold * 1.5),
      radius: 18,
      x: spot.x,
      y: spot.y,
      spawnX: spot.x,
      spawnY: spot.y,
      patrolRadius: 70,
      alive: true,
      hitFlash: 0,
      wander: Math.random() * 6,
      hostile: false,
      aggro: false,
      friendly: false,
      attackCooldown: 0.8,
      windup: 0,
      windupTotal: MONSTER_ATTACK_RULES.normal.windup,
      armorBreakTimer: 0,
      respawn: 0
    });
  }
  return result;
}

// 第 7 关武器保底：进关时武器槽有效战力低于该值，就在营地补一把本图武器。
// 只补武器、不改掉落表；已在装备/背包/地面上有保底武器时不重复生成。
const STAGE7_WEAPON_GUARANTEE = 30;
// 第 7 关入口补给：首次进关补 2 瓶生命药水，只发一次，死亡复活/重复进图不再发。
const STAGE7_ENTRY_POTIONS = 2;

function maybeStage7EntryPotions(map, firstVisit) {
  if (!map || map.stageNumber !== 7 || !firstVisit) return false;
  state.player.potion = (state.player.potion || 0) + STAGE7_ENTRY_POTIONS;
  log(`<b>第7关军需补给</b>：生命药水 +${STAGE7_ENTRY_POTIONS}（当前 ${state.player.potion} 瓶）。`, "loot");
  showToast(`第7关军需补给：生命药水 +${STAGE7_ENTRY_POTIONS}`);
  logInfo("map", "stage7EntryPotions", {
    gain: STAGE7_ENTRY_POTIONS,
    total: state.player.potion
  });
  return true;
}

function bestInventoryWeaponPower() {
  const equipped = state.player?.equipment?.weapon;
  const carried = (state.inventory || []).filter((item) => item?.slot === "weapon");
  return [equipped, ...carried].reduce((best, item) => Math.max(best, effectiveItemPower(item)), 0);
}

function hasStage7GuaranteeItem() {
  const inEquipment = Object.values(state.player?.equipment || {}).some((item) => String(item?.id || "").startsWith("stage7-guarantee-"));
  const inInventory = (state.inventory || []).some((item) => String(item?.id || "").startsWith("stage7-guarantee-"));
  const onGround = (state.drops || []).some((item) => String(item?.id || "").startsWith("stage7-guarantee-"));
  return inEquipment || inInventory || onGround;
}

function maybeStage7WeaponGuarantee(map) {
  if (!map || map.stageNumber !== 7) return false;
  if (bestInventoryWeaponPower() >= STAGE7_WEAPON_GUARANTEE) return false;
  if (hasStage7GuaranteeItem()) return false;
  const template = (map.drops || []).find((entry) => entry.slot === "weapon");
  if (!template) return false;
  const town = map.townRect;
  const item = {
    ...template,
    id: `stage7-guarantee-${map.id}-${Date.now()}`,
    x: town.x + town.w / 2 + 48,
    y: town.y + town.h / 2,
    source: "第7关军需保底"
  };
  const guaranteeDifficulty = resolveDifficulty(state.difficulty, clearedMapCount(state.mapProgress), state.abyssBest || 0);
  const affixes = rollAffixes({
    level: Math.max(1, map.levelMin || 1),
    random: Math.random,
    extraPool: guaranteeDifficulty.id === "ashen" ? ASHEN_AFFIX_POOL : []
  });
  if (affixes.length) item.affixes = affixes;
  state.drops.push(item);
  log(
    `<b>第7关武器保底</b>：武器战力低于 ${STAGE7_WEAPON_GUARANTEE}，营地已放置 <b style="color:${item.color}">${item.name}</b>，按 ${keyLabel("pickup")} 拾取。`,
    "loot"
  );
  showToast("第7关武器保底：营地已放置一把本图武器");
  logInfo("map", "stage7WeaponGuarantee", {
    item: item.name,
    power: effectiveItemPower(item),
    weaponPower: bestInventoryWeaponPower(),
    x: Math.round(item.x),
    y: Math.round(item.y)
  });
  return true;
}

export function loadMap(mapId, spawnX, spawnY, silent, keepBossHp = false) {
  // 0.10.34：换图后的第一帧只画地面/玩家，实体与铭牌下一帧补齐，避免换图长任务。
  gameplayFrame = 0;
  lastPotionCap = 0;
  lastPotionCut = 0;
  // 0.10.26：读档会先于首帧进入 loadMap，这里补一次画布初始化；新档首帧已做过则跳过。
  if (!canvas.width) resizeCanvas();
  const map = MAPS[mapId];
  // 0.8.7：进图前后各一条 info。进图失败、坐标异常、首领血量丢失都能从上下文直接看出来。
  if (!map) {
    logError("map", "loadMissing", { mapId });
    throw new Error(`未知地图：${mapId}`);
  }
  logInfo("map", "loadStart", {
    mapId,
    stage: map.stageNumber,
    chapter: map.chapter,
    keepBossHp,
    silent: Boolean(silent),
    spawn: { x: Math.round(spawnX), y: Math.round(spawnY) },
    difficulty: map.difficulty || null,
    boss: map.boss?.name || null,
    bossAttack: map.boss?.attack ?? null,
    bossHp: map.boss?.hp ?? null
  });
  // 0.4.2 复活保留首领已损失生命：死亡复活会走 loadMap → createEntities，首领被重建为满血，
  // 玩家一次失误就要把整条首领血条重打一遍（难度探针的 0/1/5 死波动也源于此）。
  // 只在「同图复活」时记录并回填；换图与首次进入仍按满血刷新。
  const previousEntities = state.entities;
  state.currentMapId = mapId;
  // 0.10.80：深层祝福行程随地图切换管理；非深层地图立即清空，深层首次进入生成并固定 seed。
  // 0.10.81：旧档只有 blessings 没有 stats 时异步补算，补完前先按无加成结算。
  if (mapId.startsWith(ABYSS_MAP_PREFIX)) {
    // 0.11.268：进层打点。新行程（进深层时上个行程被清空）连清层计时一起归零，
    // 重进同一层或复活只更新时间戳——「本趟」指从首次进层到现在的整段深入。
    if (!state.abyssRun) {
      state.abyssRun = { seed: Date.now() >>> 0 || 1, blessings: [] };
      state.player.abyssT0 = state.player.abyssSec = state.player.abyssFloors = 0;
      // 0.11.274：本趟起点死亡数快照——设置面板据此算「本趟深层主要死因」。
      state.player.abyssDeathsAt = state.player.deaths || 0;
    }
    if (state.abyssRun.blessings?.length && !state.abyssRun.stats) void refreshAbyssRunStats();
    const ps = Number(state.player.playSeconds) || 0;
    if (!state.player.abyssT0) state.player.abyssT0 = ps;
    state.player.abyssFloorAt = ps;
  } else state.abyssRun = null;
  state.player.x = spawnX;
  state.player.y = spawnY;
  // Each map entry starts in a protected buffer so a death never creates an unrecoverable low-health loop.
  state.player.hp = playerMaxHp();
  state.player.resource = activeHero().resource;
  state.player.targetId = null;
  setMoveTarget(null);
  state.player.invulnerable = 3;
  state.player.poison = 0;
  // 0.8.75：状态计时是场景瞬态，换图/复活不能把上一场的减速、致盲、眩晕带进来。
  state.player.poisonTimer = 0;
  state.player.slowTimer = 0;
  state.player.slowFactor = 1;
  state.player.stunTimer = 0;
  state.player.blindTimer = 0;
  state.player.blindMissChance = 0;
  // 换图 / 复活清空上一场伤害来源，避免 state 快照把旧命中者误当成本场命中。
  state.player.lastKiller = null;
  // 换图 / 复活时清空出手闸门，避免带着上一场的节奏进入新场景。
  state.player.attackGate = 0;
  state.threat = createThreatRuntime(map.threat);
  state.entities = createEntities(map);
  // 0.8.60：已通关的深层读档时不再生成敌怪。否则 HUD 写着“本层已通关”，
  // 场景里却站着满血回响和普通怪，玩家停在原地会被直接击杀。
  if (map.id.startsWith(ABYSS_MAP_PREFIX) && mapProgress(map.id).completed) {
    state.entities = state.entities.filter((entity) => entity.friendly || entity.npc);
  }
  // 0.4.2：同图复活时回填受伤首领的生命（普通怪默认满血重置），阶段由 updateBoss 重新判定。
  if (keepBossHp) restoreDamagedBoss(state.entities, previousEntities);
  // 0.8.88：F100 清完 5 只后的回响阶段，死亡复活最多重建最后 3 只杂兵；
  // 避免每次死亡都把 5 只任务怪全部重建、让玩家从营地重新穿怪。首次进层与 F91–F99 不受影响。
  const respawnTrashLimit = abyssRespawnTrashLimit(map.id, mapProgress(map.id), keepBossHp);
  if (Number.isFinite(respawnTrashLimit)) {
    const keep = state.entities.filter((entity) => entity.boss || entity.friendly || entity.npc);
    const trash = state.entities.filter((entity) => !entity.boss && !entity.friendly && !entity.npc);
    state.entities = keep.concat(trash.slice(-respawnTrashLimit));
  }
  state.drops = [];
  // 0.10.99：第 7 关进关武器保底。只在真正进新图时生成，死亡复活不重复补。
  if (!keepBossHp) maybeStage7WeaponGuarantee(map);
  state.particles = [];
  state.texts = [];
  state.hazards = [];
  state.hazardsSpawned = 0;
  // 0.8.4：危险区引爆 / 命中计数。只在「真正进入新场景」时重置——死亡复活（keepBossHp=true）
  // 会走同一个 loadMap，若一并清零，探针就会把「死亡前的引爆」丢掉，算出 6% 这种假命中率。
  if (!keepBossHp) state.hazardStats = { detonated: 0, hit: 0 };
  // 0.8.6：承伤来源诊断同样只在「真正进入新场景」时重置；复活保留，否则死亡前的来源占比会被清零。
  if (!keepBossHp) state.diagnostics = createDiagnostics();
  // 生息法阵属于当前场景的瞬态区域：换图 / 复活时清空，避免在营地继续回血。
  state.healZones = [];
  // 杂货商面板只在城镇内有效，换图 / 复活时收起，避免跨场景残留。
  // 0.11.552：切难度等路径会在商店暂停期间重载地图；只把 shopOpen 置 false 会让世界停在
  // 「商店已关、暂停遮罩又被 shop 豁免」的假死态。关店后立即交给 setPaused 按当前浮层重新认领。
  state.shopOpen = false;
  if (pauseState.reason === "shop") setPaused(false);
  state.hoveredEntityId = null;
  // 换图 / 死亡复活时清空瞬时打击反馈，避免连击数与震屏跨场景残留。
  fx.combo = 0;
  fx.comboTimer = 0;
  fx.shake = 0;
  fx.levelUp = 0;
  fx.fireballs = [];
  fx.skillFx = [];
  state.quest = mapProgress(mapId);
  // 0.11.198 灰烬档第四层差异：第 51 关起每关入场最多带 1 瓶药水（多买的按补给上限丢弃）。
  // 只对明确配置了 capFrom 的档位生效，常规 / 烬火 cap = -1 完全不进这段，行为逐字不变。
  const potionRule = potionRules(
    state.difficulty,
    clearedMapCount(state.mapProgress),
    state.abyssBest || 0,
    map.stageNumber || 0,
    state.classId,
    // 0.11.223：深层第 6 参 → 深层内药水回落到常规档。
    map.abyssFloor || 0
  );
  // 0.11.209：首领追击倍率随档位规则一起算好，updateBoss 每帧直接读（不重复解析难度档）。
  state.chaseRate = potionRule.chase;
  // 0.11.219：灰烬档「道士专属压力」——按职业的怪物普攻倍率，进图时算一次，受击时直接乘。
  state.incomingMult = potionRule.dmg;
  // 0.11.329：携带上限随地图算一次就存进 state，HUD 药水格直接读（复制一份 potionRules 参数会更贵且易漂移）。
  state.potionCap = potionRule.cap;
  // 0.8.81：深层每层入口一次性补给。必须在写 visitedMaps 之前判断首访；
  // 死亡复活（keepBossHp=true）不会重新领，刷新 / 重进也不重复领。
  const abyssEntryFirstVisit = map.id.startsWith(ABYSS_MAP_PREFIX) && !keepBossHp && !state.player.visitedMaps[mapId];
  const stage7EntryFirstVisit = map.stageNumber === 7 && !keepBossHp && !state.player.visitedMaps[mapId];
  if (stage7EntryFirstVisit) maybeStage7EntryPotions(map, true);
  state.player.visitedMaps[mapId] = true;
  if (abyssEntryFirstVisit) {
    const supply = abyssEntrySupplyGain(mapId, map.abyssFloor, true);
    if (supply > 0) {
      state.player.potion += supply;
      log(`深层补给：生命药水 +${supply}（每层首次发放，死亡保留）。`, "loot");
    }
  }
  // 0.11.236：削瓶必须排在入口补给之后——先补再削，玩家看到的是「本层最多带 N 瓶」的最终数，
  // 否则「限 3 瓶」的提示后面还会 +1 层补给，实际带 4 瓶，与日志自相矛盾。
  if (potionRule.cap >= 0 && (state.player.potion || 0) > potionRule.cap) {
    // 上限有两个来源：灰烬档主线后段（每瓶回复按职业乘 healMult）与烬火档深层（回复 100%，只收远程的携带量）。
    // 文案必须分开，否则深层会收到一条「灰烬档」的提示。
    const deepCap = (map.abyssFloor || 0) > 0;
    const cut = `${state.player.potion} → ${potionRule.cap}`;
    log(
      deepCap
        ? `<b>深层药水预算</b>：本层入场最多携带 ${potionRule.cap} 瓶生命药水（${cut}）。`
        : `<b>灰烬 · 后段补给限制</b>：本关入场最多携带 ${potionRule.cap} 瓶生命药水（${cut}）。`,
      "loot"
    );
    // 0.11.328：深层只能经静默 loadMap 进入，这条 toast 在深层不会播（见 0.11.327 记录）。
    // 深层改为把上限记下来，由 enterAbyss 的层号 toast 说明「9 瓶为什么只剩 3 瓶」。
    if (deepCap) {
      lastPotionCap = potionRule.cap;
      // 0.11.433：只说「限带 N 瓶」玩家不知道自己被削了几瓶（9 瓶变 3 瓶像药水凭空消失）。
      // 把进层前后的瓶数一起记住，由 enterAbyss 的层号 toast 拼成「带 9 → 3」。
      lastPotionCut = state.player.potion;
    } else if (!silent)
      // 0.11.434：主线灰烬后段此前只报上限，不说被削了几瓶——与深层同一处伤口，统一带「带 9 → 4」。
      // 0.11.552：回复提示不再写死「减半」，由 potionHealPercent 按当前职业 healMult 计算（法师 22% / 其他 7%）。
      showToast(
        `灰烬后段：本关入场限带 ${potionRule.cap} 瓶药水（带 ${state.player.potion} → ${potionRule.cap}，第 51 关起每瓶回复 ${potionHealPercent(potionRule.healMult)}%）`
      );
    state.player.potion = potionRule.cap;
  }
  // 0.11.453：深层死亡复活补给 2 瓶。
  // 依据（0.11.452 真机读数）：F40 烬火法师带 4 瓶、90 秒 → 剩 9% / 2 死；同一配置跑 180 秒 → 剩 26% / 7 死。
  // 也就是「第一次死得早 ⇒ 药水耗尽 ⇒ 复活后裸奔 ⇒ 再死」的死亡螺旋：首领不因死亡回血
  // （loadMap 走 restoreDamagedBoss），但玩家一瓶药都没有，跑回首领的路上就被磨死，时间越长越差。
  // 补给只到 2 瓶、且不超过本层上限，跑尸/时间/金币的死亡代价都还在，不属于把难度调软。
  if (keepBossHp && (map.abyssFloor || 0) > 0) {
    const revivePotion = potionRule.cap >= 0 ? Math.min(2, potionRule.cap) : 2;
    if ((state.player.potion || 0) < revivePotion) {
      const gained = revivePotion - (state.player.potion || 0);
      state.player.potion = revivePotion;
      log(`<b>复活补给</b>：生命药水 +${gained}（当前 ${revivePotion} 瓶）。`, "loot");
    }
  }
  if (!silent) {
    log(`进入 <b>${map.name}</b>：推荐 Lv.${map.levelMin}-${map.levelMax}，${map.dangerLabel}。`, "loot");
    log(`<b>${map.story.chapterTitle} · ${map.story.beatTitle}</b>：${map.story.summary}`, "loot");
    if (map.threat) log(`地图威胁 <b>${map.threat.label}</b>：${map.threat.desc}。`, "warn");
    log(`${map.story.speaker}：${map.story.dialogue}`);
    showToast(`${map.name} · ${map.subtitle}（Lv.${map.levelMin}-${map.levelMax}）`);
    if (map.danger === "danger" || map.danger === "desolate")
      log(`本区为<b style="color:#ee9b91">危险区</b>：实际游戏会按规则结算 PK 爆装。`, "warn");
    const progress = mapProgress(mapId);
    if (!progress.completed) log(`目标：击败 <b>${progress.need} 只小怪</b>并击破<b>${MAP_CLEAR_RULES[mapId].boss}</b>。`, "loot");
  }
  const bossEntity = state.entities.find((entity) => entity.boss);
  logInfo("map", "loadReady", {
    mapId,
    entities: state.entities.length,
    monsters: state.entities.filter((entity) => !entity.boss && !entity.friendly).length,
    bossHp: bossEntity ? Math.round(bossEntity.hp) : null,
    bossMaxHp: bossEntity ? Math.round(bossEntity.maxHp) : null,
    playerHp: Math.round(state.player.hp),
    playerMaxHp: playerMaxHp()
  });
  // 0.10.29：首图绘制约 100ms（390×844、实体全量），不能塞在「点职业 → 首怪出现」的同步路径里。
  // 主循环每帧都会 renderAll，这里交给下一帧；loadGame 路径也会在底部统一启动 RAF。
  // 0.10.36：进图 3 秒后空闲预取下一章底图，首屏带宽不被挤占。
  // 0.11.303：这段「预取下一章」的实现（1.2KB 源码）本身也移出主包——它要做的正是等 3 秒后发请求，
  // 现取现用完全不影响时机；失败静默（预取失败最多是下一章多等一次加载）。
  void import("./asset-packs.js")
    .then((module) => module.prefetchNextChapter(map.chapter, { compact: (window.innerWidth || 0) > 0 && window.innerWidth <= 760 }))
    .catch(() => {});
}

// 0.10.29：新档首图只需要 4 张手工图种子；96 张生成图在首帧渲染后再懒加载，
// 避免把 45ms 左右的地图生成放在「点职业 → 第一只怪出现」的关键路径上。
let lazyMapsTimer = null;
function scheduleLazyMapsLoad(delayMs = 2500) {
  if (mapsLoaded() || lazyMapsTimer) return;
  lazyMapsTimer = setTimeout(() => {
    lazyMapsTimer = null;
    if (mapsLoaded()) return;
    if (typeof performance !== "undefined" && performance.mark) performance.mark("maps_init_start");
    loadMaps()
      .then(() => {
        if (typeof performance !== "undefined" && performance.mark) performance.mark("maps_init_end");
        logInfo("boot", "mapsReady", mapsStats());
        // 0.11.189：地图到位后补一次 HUD。玩家站着不动时主循环会跳过重绘，
        // 终局条会一直停在「图鉴 载入中」（线上 0.11.187/188 实测到）。
        renderAll();
      })
      .catch((error) => {
        logError("boot", "mapsLoadFailed", { message: String(error?.message || error) });
      });
  }, delayMs);
}

// 0.10.35：手机首屏在选职业遮罩下先不给侧栏做布局；选完职业/读档后恢复。
let firstFrameGateOpen = true;
function releaseClassPending() {
  if (typeof document === "undefined") return;
  const body = document.body;
  body.classList.remove("class-pending");
  body.classList.add("class-revealing");
  // 0.10.35：点击职业的持久化/布局/画布测量曾落在同一个 RunTask（最坏 384ms）。
  // 首帧推迟一个宏任务，并在那个任务里同步量画布再开闸；选职业点击任务只做落盘。
  // 无论菜单阶段是否已有 rAF，这里都先关门：必须先量准画布，不能让旧尺寸先画一帧再被
  // ResizeObserver 纠正成空白。
  firstFrameGateOpen = false;
  setTimeout(() => {
    // 此时游戏区已显示，同步量一次画布；首帧直接用正确尺寸绘制，observer 不再清空。
    syncCanvasSize();
    // 0.10.39 修复：syncCanvasSize() 可能重设 canvas.width/height 并清空位图；
    // 若懒绘制层已经先画过一帧，这里必须补画，否则移动端会停在空白画布直到下一次 UI 重绘。
    renderAll();
    firstFrameGateOpen = true;
  }, 16);
  // 0.10.35：侧栏留到首帧之后再显示，把手机首屏/选职业后的整页布局拆成两段。
  function revealSide() {
    // 0.10.68：首帧只说明绘制层已接管，底图/地标可能还在解码；状态线多留 800ms，
    // 覆盖“HUD 已出现、画布仍是纯色”的空窗，再撤掉侧栏/状态线。
    setTimeout(() => body.classList.remove("class-revealing"), 800);
  }
  if (frameCount > 0) revealSide();
  else window.addEventListener("oneknife:first-frame", revealSide, { once: true });
}
// 0.11.37：手机横屏矮视口的顶部引导条已经显示当前步骤，底部 Toast 只会重复同一步文案，
// 还会正好压住 58px 玩家状态条（bottom:100px 落在 186–244 的玩家条上）。
// 引导类 Toast 在该视口直接不弹，步骤推进仍写战斗日志；派生的普通 Toast 由 CSS 移到地图栏。

// 0.11.86：这里原本按「紧凑横屏」查询决定要不要弹引导 Toast——只有横屏不弹。
// 但竖屏手机同样会同时看到顶部引导条和底部 Toast，同一句话出现两遍（390×844 实测
// 「第一步：拖动左下摇杆…」在引导条与 Toast 里各一份），而底部 Toast 还会盖住技能栏
// 第 3/4 槽。既然 1–3 步一律由 #guideBanner 承载，就直接全部不弹；只有完成（99 步）
// 引导条已收起时才用 Toast 做收尾反馈。main.js 因此不再需要任何视口判断。

function showGuideToast(message, step) {
  if (step !== 99) return;
  showToast(message);
}

export async function chooseClass(classId) {
  logInfo("boot", "chooseClass", { classId, name: CLASSES[classId]?.name || null });
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:choose-start");
  // 0.10.65：绘制层与职业配置互不依赖，先同时拉，少付一波串行等待。
  // 0.10.39：绘制层在选职业后才拉取，不阻塞 main.js / 首图实体创建；加载完成后自动接管画布。
  loadRender().catch(() => {});
  // 0.11.101：deferred CSS 也和它们并行开始拉（旧流程要等首帧后 700ms，空窗期一屏裸样式）。
  loadDeferredCss();
  // 0.10.45：只加载当前职业的完整数值/技能配置；非当前职业不进首屏。
  await ensureClassConfig(classId);
  // 0.10.29：只等战斗规则；地图包已由 seeds 提供首图，完整 100 图稍后后台加载。
  await ensureCombatPack();
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:combat-ready");
  setState(createState(classId));
  // 0.10.34：玩家状态已就绪就恢复侧栏；测试与玩家都能在首屏后看到 HUD。
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:state-ready");
  // 0.4.3：仅新档开启三步引导。
  state.player.guideStep = 1;
  loadMap("ash_outskirts", 480, 780, true);
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:map-ready");
  $("classModal").classList.add("hidden");
  releaseClassPending();
  // 0.8.6：选完职业立即落盘。此前只在升级/通关/拾取等事件才 persistGame，
  // 玩家选完职业立刻刷新会退回职业选择，等于白选一次。
  persistGame();
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:persist-end");
  log(`你选择了 <b>${CLASSES[classId].name}</b>，矿道深处传来石碑碎裂声。`);
  log("百图征途开启：每关都要完成<b>普通怪清剿</b>并击破<b>区域首领</b>。", "loot");
  log("前 10 关每图提升一级，后期逐步变为每 2、3、4 图提升一级。", "loot");
  log("出城后会自动记录目标，点击怪物即可锁定");
  // 0.4.4 修复：引导 toast 原先弹在中间、被 4 行之后的「自动记录目标」toast 覆盖（单例 toast 后写覆盖前写），
  // 从未真正显示。目标提示降级为日志，让最重要的第一步引导最后弹出。
  // 0.11.37：横屏矮视口交给顶部引导条，避免底部 Toast 重复并压住玩家条。
  showGuideToast("新手引导 1/3：用 WASD / 摇杆移动，走出营地一段距离", 1);
  // 0.10.29：同上，首帧绘制交给主循环，避免把 100ms 级 renderAll 算进可交互时间。
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:choose-rendered");
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:render-end");
  // 0.10.42：完整地图包从 1.2s 推迟到 2.5s。首图由种子提供，2.5s 内足够玩家走出营地；
  // 这样 48KB 地图下载与 45ms 生成不会落进 P95 的「点击职业 + 首帧 + 移动」采样窗口。
  // 2.5s 仍远早于玩家抵达首个出口，功能不受影响。
  scheduleLazyMapsLoad();
}

export function findTarget() {
  if (state.player.targetId) {
    const current = state.entities.find((entity) => entity.id === state.player.targetId && entity.alive);
    // 0.8.31：友军 / NPC 不可锁定；旧档里残留的 friendly targetId 必须丢弃。
    if (current && !current.friendly && !current.npc && distance(state.player, current) < 330) return current;
  }
  // 自动索敌不锁定流浪武者：PK 必须显式点击目标（docs/05 主动攻击规则）。
  return (
    state.entities
      .filter((entity) => entity.alive && !entity.npc && !entity.friendly && distance(state.player, entity) < 310)
      .sort((a, b) => distance(state.player, a) - distance(state.player, b))[0] || null
  );
}

export function selectTarget(entity) {
  // 召唤物是友军：点击不锁定，避免玩家普攻指向自己的骨卫。
  if (entity?.friendly) {
    logDebug("input", "selectIgnored", { reason: "friendly", id: entity.id });
    return;
  }
  // 20 级前不能主动攻击玩家（docs/05 PK 保护）。
  if (entity?.npc && state.player.level < PK_RULES.minLevelToAttack) {
    logDebug("input", "selectIgnored", { reason: "pkProtect", id: entity.id, level: state.player.level });
    showToast(`Lv.${PK_RULES.minLevelToAttack} 前不能主动攻击其他玩家（PK 保护）`);
    return;
  }
  state.player.targetId = entity ? entity.id : null;
  setMoveTarget(null);
  if (entity) {
    logDebug("input", "selectTarget", {
      id: entity.id,
      name: entity.name,
      boss: Boolean(entity.boss),
      dist: Math.round(distance(state.player, entity)),
      hp: Math.round(entity.hp)
    });
    const targetLabel = entity.elite?.title ? `${entity.elite.title}·${entity.name}` : entity.name;
    log(`锁定目标：<b>${targetLabel}</b>${entity.boss ? ` · 阶段 ${entity.phase}/${activeMap().boss.phases}` : ""}`);
    showToast(`${targetLabel} 已锁定，按 ${keyLabel("attack")} 或点击普攻攻击`);
  } else {
    logDebug("input", "clearTarget");
  }
  renderTarget();
}

// 伤害结算：纯计算交给 combat.js，这里只负责写回实体状态与打击反馈。
// 0.6.0 P0：结算前先过怪物行为被动（首击减伤 / 残血减伤 / 致命保留），近战命中带反伤的怪会反噬玩家。
export function resolveDamage(target, multiplier, skillName, kind, fxKey = null) {
  const hero = activeHero();
  if (target.npc) target.hostile = true;
  // 0.8.80 矿尘：野外玩家造成的伤害 -8%，安全区不受影响。
  const threatDamageMult = threatDamageMultiplier(state.threat, nearTown() || nearWaterWell() || nearRestPoint());
  if (threatDamageMult < 1) logThrottled("threat-dust", 5000, "debug", "threat", "dustDamage", { mult: threatDamageMult });
  // 0.7.1 致盲（无名雾 / 雪隐）：被致盲期间玩家出手按 missChance 落空，不结算伤害。
  if (rollBlindMiss({ blindTimer: state.player.blindTimer, missChance: state.player.blindMissChance })) {
    sfx.hit();
    textAt("未命中", target.x, floatYAboveNameplate(target, 6), "#8b98a5", 12);
    if (skillName) log(`${skillName} 落空：<b>${target.name}</b> 隐于雾中。`);
    return 0;
  }
  const {
    damage: computedDamage,
    critical,
    chargeGain
  } = computeDamage({
    target,
    hero,
    player: state.player,
    // 0.10.81 深层祝福：锋锐放大所有玩家伤害，破势只放大非普通攻击（技能/一刀时刻）。
    multiplier:
      multiplier *
      threatDamageMult *
      abyssStat("damageMult") *
      // 0.11.195：道符是道士普攻（kind 只为区分远近战语义），必须和普通/火球一样不吃技能倍率，
      // 否则改 kind 会顺手把道士深层普攻放大成技能伤害。
      (kind === "普通" || kind === "火球" || kind === "道符" ? 1 : abyssStat("skillDamageMult")),
    kind,
    fastForward: FAST_FORWARD,
    setAttack: setBonuses().attack
  });
  // 0.11.3：第 8 关「禁门力场」在防御被动之前按真实距离削伤害。
  // 只对带 rangeWard 的 Boss 生效；200px 边界吃满，>200px 才衰减。
  const wardGap = target.rangeWard ? distance(state.player, target) : 0;
  const rawDamage = applyRangeWard(computedDamage, wardGap, target.rangeWard);
  if (rawDamage !== computedDamage) {
    logThrottled("range-ward", 4000, "debug", "combat", "rangeWard", {
      gap: Math.round(wardGap),
      from: computedDamage,
      to: rawDamage
    });
  }
  if (target.npc) target.hostile = true;
  sfx.hit();
  // 防御被动结算：firstHit 只在第一次受击生效，lowHpReduce 按目标当前生命比判定。
  const hpBefore = target.hp;
  const hpRatioBefore = hpBefore / Math.max(1, target.maxHp);
  const defended = applyDefensePassives({
    passives: target.abilities?.passives,
    damage: rawDamage,
    ctx: { hpRatio: hpRatioBefore, firstHit: !target.tookFirstHit, melee: kind === "普通" || kind === "破甲" }
  });
  let damage = defended.damage;
  // 0.8.13 守财词缀：离刷新点 140px 之外受伤 -40%，逼玩家在怪的领地里打完。
  if (target.elite && damage > 0) {
    const away = Math.hypot(target.x - (target.spawnX ?? target.x), target.y - (target.spawnY ?? target.y));
    const mult = hoardDamageMult(target, away);
    if (mult < 1) {
      damage = Math.max(1, Math.round(damage * mult));
      if (!target.hoardShown) {
        target.hoardShown = true;
        textAt("守财：离开地盘后减伤", target.x, floatYAboveNameplate(target, 30), "#e7c66b", 10);
      }
    }
  }
  // 0.8.13 护卫词缀：首领挨打时，附近护卫精英代为承受 30%——护卫会掉血、会死，
  // 死亡时它自己的分裂 / 毒爆词缀照常触发（先杀护卫是设计给玩家的反制）。
  if (target.boss && damage > 0) {
    const guardian = state.entities.find(
      (e) => e.alive && !e.friendly && !e.boss && hasAffix(e, "guardian") && distance(e, target) <= GUARDIAN_RANGE
    );
    if (guardian) {
      const shared = Math.min(damage, Math.max(1, Math.round(damage * GUARDIAN_RATIO)));
      guardian.hp = Math.max(0, guardian.hp - shared);
      guardian.hitFlash = 0.12;
      damage -= shared;
      textAt(`护卫 -${shared}`, guardian.x, floatYAboveNameplate(guardian, 20), "#78b6ec", 11);
      if (guardian.hp <= 0) defeat(guardian);
    }
  }
  // 0.6.0 P0 吸收盾：先扣盾，溢出部分才扣血（寒甲 / 协议护盾 / 堕神甲）。
  if ((target.shieldValue || 0) > 0) {
    const absorbed = Math.min(target.shieldValue, damage);
    target.shieldValue -= absorbed;
    damage -= absorbed;
    if (absorbed > 0) textAt(`盾 -${absorbed}`, target.x, floatYAboveNameplate(target, 26), "#78b6ec", 11);
  }
  if (defended.consumed.includes("firstHitReduce")) target.tookFirstHit = true;
  else if (target.tookFirstHit === undefined) target.tookFirstHit = false;
  // 致命保留：血量足以被打空时，带 lethalSave 且未用过的怪保留少量生命。
  const lethal = resolveLethalSave({
    passives: target.abilities?.passives,
    hp: hpBefore,
    maxHp: target.maxHp,
    damage,
    usedLethalSave: target.usedLethalSave
  });
  if (lethal.saved) {
    target.usedLethalSave = true;
    textAt("残军意志", target.x, floatYAboveNameplate(target, 20), "#e7b36b", 12);
  }
  target.hp = Math.max(0, lethal.hp);
  target.hitFlash = 0.12;
  // 0.11.15 受击仇恨：此前全代码只有 updateMonsterAI 里「玩家进入 aggroRange(190)」一条仇恨路径，
  // 怪物挨了远程攻击也不会还手；法师射程 220 > 190，于是站在射程边缘把怪当靶子打（模拟器实测 95% 的怪
  // 直到被打死都没仇恨）。这里补上「挨了实伤即仇恨」，只对普通怪/精英生效，首领本来常驻战斗。
  if (damage > 0 && target.alive && !target.friendly && !target.npc && !target.boss && !target.aggro) {
    target.aggro = true;
  }
  state.player.charge = clamp(state.player.charge + chargeGain, 0, 100);
  // 近战反伤：只有普通 / 破甲 / 冲锋等近战命中才反噬，远程与范围技能不触发。
  const meleeHit = kind === "普通" || kind === "破甲" || kind === "冲锋";
  // 0.11.339：补传 maxHp——0.10.2 设计的「单次反伤封顶 35% 最大生命」此前**只在模拟器里生效**，
  // 线上这里漏传 maxHp，reflectDamage 走「缺省不封顶」分支：深层玩家一击 3k+ ×18% 就能反掉
  // 大半条命甚至秒杀（0.11.338 F305 死因里反伤占 14%，线上实际更狠）。补上后线上与模拟口径一致。
  // 0.11.341：再传「每秒反伤上限」需要的时钟与预算桶。单次封顶只挡一击，
  // 攻速流持续输出仍会在 3 秒内被反死（深层 18% × 6,500 DPS ≈ 每秒 58% 生命池）。
  state.player.reflectBudget ??= { t: NaN, used: 0 };
  const reflected = meleeHit
    ? reflectDamage(target.abilities?.passives, damage, {
        invulnerable: state.player.invulnerable,
        maxHp: playerMaxHp(),
        budget: state.player.reflectBudget
      })
    : 0;
  if (reflected > 0) {
    state.player.hp = Math.max(0, state.player.hp - reflected);
    // 0.8.23：反伤单独记账并写击杀者——此前该路径既不进承伤来源也不记 lastKiller，
    // 探针里表现为「未知」致死，0.8.22 轮为此多花了一整轮归因才定位到反伤。
    recordDamage("反伤", reflected, "reflect");
    if (state.player.hp <= 0) state.player.lastKiller = `${target.name}·反伤`;
    textAt(`-${reflected}`, state.player.x, floatYAbovePlayer(6), "#f16d66", 11);
  }
  // 0.3.3 打击感：满破势爆发（含一刀时刻）触发短促震屏，让高倍率结算有重量感。
  if (critical) {
    fx.shake = 0.22;
    fx.shakePower = 5;
  }
  spark(target.x, target.y, hero.color, kind === "范围" ? 14 : 7);
  // 0.8.29 技能特效贴图：命中点一次渐隐闪光（life 0.28s，渲染层 drawWorld 绘制）。
  if (fxKey) fx.skillFx.push({ key: fxKey, x: target.x, y: target.y - 12, life: 0.28, total: 0.28 });
  textAt(`${damage}`, target.x, floatYAboveNameplate(target, 6), kind === "爆发" ? "#e7b36b" : "#eff4ef", kind === "爆发" ? 18 : 13);
  if (skillName) log(`${skillName} 命中 <b>${target.name}</b>，造成 ${damage} 点伤害。`);
  if (target.hp <= 0) defeat(target);
  return damage;
}

function nearestTargets(range, limit = 1) {
  return state.entities
    .filter(
      (entity) =>
        entity.alive &&
        !entity.friendly &&
        (!entity.npc || state.player.level >= PK_RULES.minLevelToAttack) &&
        distance(state.player, entity) <= range
    )
    .sort((a, b) => distance(state.player, a) - distance(state.player, b))
    .slice(0, limit);
}

// 0.8.47：自动接近只对“点普攻时选中的那只怪”生效，手动走位/换目标立即取消。

function tickAutoAttack() {
  if (!state || pauseState.paused) return;
  const id = state.player.autoAttackId;
  if (!id) return;
  const target = state.entities.find((entity) => entity.id === id && entity.alive);
  if (!target || state.player.targetId !== id) {
    state.player.autoAttackId = null;
    return;
  }
  if (distance(state.player, target) <= activeHero().range && state.player.attackTimer <= 0) {
    state.player.autoAttackId = null;
    normalAttack();
  }
}

export function normalAttack() {
  if (pauseState.paused) return; // 0.8.45 暂停期间不接任何战斗动作
  if (!state) return;
  const hero = activeHero();
  if (state.player.attackTimer > 0) {
    return;
  }
  const target = findTarget();
  if (!target) {
    state.player.autoAttackId = null; // 0.8.47：没有目标就撤销自动接近意图

    // 0.8.43：不再只弹“附近没有目标”。把最近的敌人距离报出来，玩家才知道该往哪走。
    const nearest = state.entities
      .filter((entity) => entity.alive && !entity.friendly && !entity.npc)
      .sort((a, b) => distance(state.player, a) - distance(state.player, b))[0];
    if (nearest) {
      const dist = Math.round(distance(state.player, nearest));
      showToast(`附近没有可攻击目标：最近的 ${nearest.name} 距离 ${dist}（射程 ${hero.range}），先靠近`);
    } else {
      // 0.11.536：空格是保留键（只阻止滚动，不触发任何动作），旧文案「按 Space 搜索」会骗玩家空按；
      // 改为指向真正的普攻键（随改键同步），并保留主线寻路提示。
      showToast(`附近没有可攻击目标：往东侧主路走，遇到怪物后按 ${keyLabel("attack")} 攻击`);
    }
    return;
  }
  if (distance(state.player, target) > hero.range) {
    state.player.targetId = target.id;
    // 0.8.47：点一次普攻 = 走近并在进入射程后自动打一次，不再让玩家反复点。
    // 提示里不再写死点击瞬间的距离，避免角色走到跟前了还残留“距离 289”。
    state.player.autoAttackId = target.id;
    setMoveTarget({ x: target.x, y: target.y });

    return;
  }
  state.player.autoAttackId = null; // 已经在射程内，手动这一下直接打
  // 0.11.233：法师普攻耗蓝 8 → 0。
  // 依据：0.11.233 把线上真实的「法力门槛」接进模拟器后，法师在 F321 首领战直接打满 600 秒上限
  // （8 法力/发，战斗中回复 1.92/s ⇒ 持久出手 0.24 发/s，DPS 只有战士的 1/8）。
  // 普攻是「没有目标也要能按」的保底输出，不该被资源卡死；法力改为只约束技能，
  // 法师的差异化仍在（技能耗蓝、法力上限固定、回元露仍是续航来源）。
  // 实测：耗蓝 8 → 首领战 571s 超时；耗蓝 0 → 117s 可通关。
  const normalAttackCost = state.classId === "mage" ? MAGE_BASIC_COST : 0;
  if (normalAttackCost > 0 && state.player.resource < normalAttackCost) {
    showToast(`${hero.resourceName}不足，普攻需 ${normalAttackCost} 点`);
    return;
  }

  // 0.10.81：疾风只缩短普攻冷却，技能冷却仍按各自 cd，避免一张卡同时改变整套技能循环。
  state.player.attackTimer = hero.cooldown * abyssStat("cooldownMult");
  state.player.resource = clamp(
    state.player.resource + (state.classId === "warrior" ? 6 : state.classId === "taoist" ? 4 : MAGE_HIT_RESOURCE - normalAttackCost),
    0,
    hero.resource
  );
  // 0.10.85 法师普攻改为真实火球弹道：命中后才结算，并附加 3 秒灼烧；其他职业仍是即时结算。
  if (state.classId === "mage") {
    launchFireball(target);
    return;
  }
  // 0.11.195：道士普攻从 185 射程出手，却一直沿用 kind="普通"（近战语义）——
  // 结果是「远程打怪、按近战吃 meleeReflect 反伤」，模拟器 20 种子实测反伤占道士总承伤 11.1%。
  // 改用专属 kind "道符"：只影响「是否算近战命中」（反伤、近战减伤类被动），伤害公式与冷却都不变。
  // 注意必须同时在 resolveDamage 的深层倍率豁免里加上 "道符"，否则灰烬/深层会把普攻当技能放大。
  resolveDamage(target, 1, "普攻", state.classId === "taoist" ? "道符" : "普通");
}

// 火球从玩家飞向锁定目标；目标移动时追踪，命中后由 updateFireballs 结算。
// 0.10.89：炎弹术复用同一套弹道；mult / name / kind / fxKey 缺省时就是普攻火球。
function launchFireball(target, options = {}) {
  fx.fireballs.push({
    x: state.player.x,
    y: state.player.y - 18,
    target,
    mult: options.mult || 1,
    name: options.name || "火球",
    kind: options.kind || "火球",
    fxKey: options.fxKey,
    size: options.size || 34
  });
}

// 0.8.35 施法生命周期（docs/02「技能释放生命周期」）：真实玩家起手 → 生效 → 后摇；
// e2e 默认 fastcast（跳过前摇，探针与全部既有回归节奏不变），&realcast=1 测真实链路。
// 起手期是零损承诺：资源未扣、冷却未启；被打断（stun）/目标死亡/失距时取消无损失。
export function castSkill(index) {
  if (pauseState.paused) return; // 0.8.45 暂停期间不接任何战斗动作
  if (!state) return;
  const hero = activeHero();
  const skill = hero.skills[index];
  // 空槽兜底：当前职业的 slotCount 大于已实现技能数时，按键给一次明确提示。
  if (!skill) {
    if (index < (Number(hero.slotCount) || hero.skills.length)) showToast(`第 ${index + 1} 槽尚未开放`);
    return;
  }
  if (state.player.cooldowns[index] > 0 || (state.player.skillLock || 0) > 0) return;
  if ((state.player.castWindup || 0) > 0 || (state.player.recovery || 0) > 0) {
    // 前摇/后摇中不能再起手（docs/02：recovery 期间不能施法）。

    return;
  }
  if (state.player.resource < skill.cost) return; // 交给结算路径出提示，这里只挡重复起手
  if (CAST_TIMING_ENABLED) {
    const timing = castTiming(skill);
    // 0.10.87：召唤与治疗一样不要求锁定目标；此前只排除治疗，真实前摇下空手召唤会被“先锁定目标”挡住。
    const needTarget = skill.kind !== "治疗" && skill.kind !== "召唤";
    const target = needTarget ? findTarget() : null;
    if (needTarget && !target) {
      showToast("先锁定一个目标");
      return;
    }
    state.player.castWindup = timing.windup;
    state.player.castTimer = timing.windup; // 施法动作帧与真实前摇对齐
    state.player.pendingSkill = index;
    logInfo("skill", "castStart", { skill: skill.name, windup: timing.windup });
    return;
  }
  resolveSkillCast(index);
}

// 前摇结束的生效入口：目标复查（死亡/失距 → 取消），通过则进入原结算。
function finishCastWindup() {
  const index = state.player.pendingSkill;
  state.player.pendingSkill = null;
  const skill = activeHero().skills[index];
  if (!skill) return;
  // 0.10.87：召唤与治疗一样不做目标复查；否则起手结束会被判「施法落空」。
  if (skill.kind !== "治疗" && skill.kind !== "召唤") {
    const target = findTarget();
    if (!target || !target.alive || distance(state.player, target) > skill.range * 1.25) {
      textAt("施法落空", state.player.x, floatYAbovePlayer(26), "#8d9ca0", 12);
      logInfo("skill", "castCancelled", { skill: skill.name, reason: "lostTarget" });
      return;
    }
  }
  const timing = castTiming(skill);
  state.player.recovery = timing.recovery;
  resolveSkillCast(index);
}

// 打断取消（怪物 stun 命中玩家时由 applyOnHitPassives 调用）：零损取消 + 复述原因。
function interruptCast(reason) {
  if ((state.player.castWindup || 0) <= 0 || state.player.pendingSkill === null || state.player.pendingSkill === undefined) return false;
  const skill = activeHero().skills[state.player.pendingSkill];
  state.player.castWindup = 0;
  state.player.castTimer = 0;
  state.player.pendingSkill = null;
  textAt("施法被打断", state.player.x, floatYAbovePlayer(26), "#f16d66", 12);
  logInfo("skill", "castCancelled", { skill: skill?.name, reason });
  return true;
}

// 0.8.35 生效结算：原 castSkill 逐字节保留（fastcast 路径 = 旧行为；真实路径前摇结束后进入）。
// 扣费与冷却都在各分支内完成——前摇期是「零损承诺」，打断/失距取消时无损失（docs/02 返还区间 0~50% 取 0 端）。
function resolveSkillCast(index) {
  const hero = activeHero();
  const skill = hero.skills[index];
  if (!skill) {
    logWarn("skill", "castMissing", { index, classId: state.classId });
    return;
  }
  if (state.player.cooldowns[index] > 0) {
    return;
  }
  // 0.6.0 P0 技能封锁（镇国符）：被封锁期间不能施法。
  if ((state.player.skillLock || 0) > 0) {
    showToast(`技能被封锁（剩余 ${state.player.skillLock.toFixed(1)} 秒）`);
    return;
  }
  if (state.player.resource < skill.cost) {
    showToast(`${hero.resourceName}不足，击杀怪物或使用药水恢复`);
    return;
  }
  const target = findTarget();
  // 生息法阵（0.3.4）：在脚下展开 4 秒持续回复区，每秒回 8% 最大生命，离开立即失效。
  if (skill.kind === "治疗") {
    logInfo("skill", "cast", { skill: skill.name, kind: skill.kind, hp: Math.round(state.player.hp), maxHp: playerMaxHp() });
    state.player.resource -= skill.cost;
    state.player.cooldowns[index] = skill.cd;
    // 0.8.31：只有真正扣费并进入冷却的施法才算「最近一次施法」；此前写在目标校验之前，
    // 空放一次就会让精英「回响」的下一次命中增伤 40%。
    state.player.lastSkillAge = 0;
    state.healZones = [
      {
        x: state.player.x,
        y: state.player.y,
        radius: skill.area || SKILL_RULES.healZone.radius,
        life: SKILL_RULES.healZone.duration,
        tick: SKILL_RULES.healZone.tick
      }
    ];
    state.player.charge = clamp(state.player.charge + 18, 0, 100);
    // 0.8.30：治疗分支不走 resolveDamage，特效在此显式挂载（脚下法阵展开）。
    fx.skillFx.push({ key: SKILL_FX[skill.name], x: state.player.x, y: state.player.y - 20, life: 0.4, total: 0.4 });
    log(
      `生息法阵：${SKILL_RULES.healZone.duration} 秒内每秒回 ${Math.round(SKILL_RULES.healZone.perSecond * 100)}% 生命，离开失效。`,
      "loot"
    );
    showToast("生息法阵展开：留在阵中持续回复，离开失效");
    return;
  }
  // 召唤骨卫（0.8.9）：无需锁定目标，在玩家脚下召唤，与 README「在身边召唤」口径一致。
  if (skill.kind === "召唤") {
    state.player.resource -= skill.cost;
    state.player.cooldowns[index] = skill.cd;
    // 0.8.31：只有真正扣费并进入冷却的施法才算「最近一次施法」；此前写在目标校验之前，
    // 空放一次就会让精英「回响」的下一次命中增伤 40%。
    state.player.lastSkillAge = 0;
    state.player.castTimer = 0.35;
    // 0.10.86：召唤符文二选一——单强 1 只，双弱 2 只；旧档缺省按单强。
    const rune = state.player.runes?.summon === "twin" ? "twin" : "single";
    const guards = createSummonGuards({
      player: state.player,
      hero,
      level: state.player.level,
      id: `bone-guard-${Date.now()}`,
      rune
    });
    state.entities.push(...guards);
    state.player.charge = clamp(state.player.charge + 12, 0, 100);
    // 0.8.30：召唤分支不走 resolveDamage，特效在骨卫出生点显式挂载。
    guards.forEach((guard) => fx.skillFx.push({ key: SKILL_FX[skill.name], x: guard.x, y: guard.y - 14, life: 0.4, total: 0.4 }));
    log(`骨卫在场景中现身：${guards.length} 只，${guards[0].summonLife} 秒内自动索敌。`, "loot");
    showToast(`骨卫×${guards.length} 已现身：${guards[0].summonLife} 秒内自动索敌`);
    renderAll();
    return;
  }
  if (!target) {
    showToast("先锁定一个目标");
    return;
  }
  if (distance(state.player, target) > skill.range) {
    setMoveTarget({ x: target.x, y: target.y });

    showToast(`正在进入 ${skill.name} 的施法距离`);
    return;
  }
  logInfo("skill", "cast", {
    skill: skill.name,
    kind: skill.kind,
    target: target.id,
    targetName: target.name,
    dist: Math.round(distance(state.player, target)),
    resource: Math.round(state.player.resource - skill.cost)
  });
  state.player.resource -= skill.cost;
  state.player.cooldowns[index] = skill.cd;
  // 0.8.31：只有真正扣费并进入冷却的施法才算「最近一次施法」；此前写在目标校验之前，
  // 空放一次就会让精英「回响」的下一次命中增伤 40%。
  state.player.lastSkillAge = 0;
  // 0.6.0 P1：施法动作帧窗口（cast 动作在 render 里按 castTimer > 0 选取）。
  state.player.castTimer = 0.35;
  // 技能升级（docs/02 原型简化）：每级 +6% 技能倍率。
  const skillLevel = state.player.skillLevels?.[index] || 0;
  const multiplier = skill.damage * (1 + SKILL_UPGRADE.multiplierPerLevel * skillLevel);
  // 震地冲（0.3.4）：向目标突进 140px、击退目标并获得 0.2 秒无敌，替代原地结算。
  if (skill.kind === "冲锋") {
    const point = resolveChargePoint({ from: state.player, to: target, stopGap: (target.radius || 0) + 16 });
    const map = activeMap();
    state.player.x = clamp(point.x, 55, map.width - 55);
    state.player.y = clamp(point.y, 55, map.height - 55);
    state.player.invulnerable = Math.max(state.player.invulnerable, SKILL_RULES.charge.invulnerable);
    resolveDamage(target, multiplier, skill.name, skill.kind, SKILL_FX[skill.name]);
    if (target.alive) {
      const knocked = resolveKnockback({
        origin: state.player,
        target,
        bounds: { minX: 55, maxX: map.width - 55, minY: 55, maxY: map.height - 55 }
      });
      target.x = knocked.x;
      target.y = knocked.y;
    }
    log(`震地冲：突进 ${Math.round(point.travel)}px 并击退，${SKILL_RULES.charge.invulnerable.toFixed(1)} 秒无敌。`, "loot");
    showToast(`震地冲：突进 ${Math.round(point.travel)}px，击退目标`);
    return;
  }
  // 炎弹术（0.10.89）：发射带技能倍率的火球，命中后由 updateFireballs 结算并挂灼烧。
  if (skill.kind === "炎弹") {
    launchFireball(target, { mult: multiplier, name: skill.name, kind: skill.kind, fxKey: SKILL_FX[skill.name], size: 44 });
    log(`<b>${skill.name}</b> 射出，命中后附加 3 秒灼烧。`, "loot");
    return;
  }
  // 破甲斩（0.10.84）：每层防御 -4%，最多 3 层，持续 4 秒；3 秒 CD 留 1 秒叠层余量。
  if (skill.kind === "破甲") {
    resolveDamage(target, multiplier, skill.name, skill.kind, SKILL_FX[skill.name]);
    if (target.alive) {
      const stacks = applyArmorBreak(target);
      log(`破甲：<b>${target.name}</b> ${stacks} 层，${SKILL_RULES.armorBreak.duration} 秒。`, "loot");
      showToast(`破甲 ${stacks} 层`);
    }
    return;
  }
  // 雷矛术（0.3.4）：沿锁定方向穿透，最多命中直线上的 3 个目标。
  if (skill.kind === "穿透") {
    const hits = pickPierceTargets({
      origin: state.player,
      aim: target,
      entities: state.entities,
      range: skill.range,
      maxTargets: SKILL_RULES.pierce.maxTargets
    });
    const list = hits.length ? hits : [target];
    list.forEach((entity) => resolveDamage(entity, multiplier, null, skill.kind, SKILL_FX[skill.name]));
    fx.pierce = { x1: state.player.x, y1: state.player.y, x2: target.x, y2: target.y, life: 0.18 };
    log(`<b>${skill.name}</b> 穿透 ${list.length} 个目标（上限 ${SKILL_RULES.pierce.maxTargets}）。`, "loot");
    if (list.length > 1) showToast(`${skill.name} 穿透 ${list.length} 个目标`);
    return;
  }
  // 雷狱（0.10.92）：以自身为中心的范围雷伤 + 分级麻痹。
  // 必须放在通用「范围」分支之前，否则只结算伤害、不会挂控制。
  if (skill.paralyze) {
    const list = nearestTargets(skill.range, 5);
    const paralyzed = [];
    list.forEach((entity) => {
      resolveDamage(entity, multiplier, skill.name, skill.kind, SKILL_FX[skill.name]);
      // 怪物/NPC 只对非友方、非玩家替身生效；被这一发打死的目标不再挂麻痹。
      if (!entity.alive || entity.friendly || entity.npc) return;
      const seconds = paralysisDurationFor(entity);
      applyParalysis(entity, seconds, skill.name);
      // 0.10.93：结构化日志同时记录统一控制分级，排障时不用再反推 boss/elite 组合。
      paralyzed.push({ id: entity.id, name: entity.name, controlTier: entity.controlTier || null, seconds });
    });
    fx.skillFx.push({ key: SKILL_FX[skill.name], x: state.player.x, y: state.player.y - 20, life: 0.4, total: 0.4 });
    logInfo("skill", "thunderPrison", {
      hit: list.length,
      paralyzed,
      resource: Math.round(state.player.resource)
    });
    if (paralyzed.length) {
      const summary = paralyzed.map((entry) => `${entry.name} ${entry.seconds}s`).join("、");
      log(`<b>${skill.name}</b> 命中 ${list.length} 个目标，麻痹：${summary}。`, "loot");
      showToast(`${skill.name}：${paralyzed.length} 个目标被麻痹`);
    } else {
      log(`<b>${skill.name}</b> 命中 ${list.length} 个目标。`, "loot");
      showToast(`${skill.name}：命中 ${list.length} 个目标`);
    }
    return;
  }
  if (skill.kind === "范围") {
    nearestTargets(skill.range, 5).forEach((entity) => resolveDamage(entity, multiplier, skill.name, skill.kind, SKILL_FX[skill.name]));
  } else resolveDamage(target, multiplier, skill.name, skill.kind, SKILL_FX[skill.name]);
}

export function oneMoment() {
  if (pauseState.paused) return; // 0.8.45 暂停期间不接任何战斗动作
  if (!state || state.player.charge < 100) {
    showToast("破势槽未满，先用职业行为积累一刀时刻");
    return;
  }
  const target = findTarget();
  if (!target || distance(state.player, target) > 330) {
    showToast("锁定一个目标再释放一刀时刻");
    return;
  }
  logInfo("skill", "oneMoment", { target: target.id, name: target.name, classId: state.classId });
  state.player.charge = 0;
  // 0.8.40 一刀时刻专属爆发特效（金色圣剑光柱，0.45s 渐隐——标志性时刻的视觉锚）。
  fx.skillFx.push({ key: ULTIMATE_FX, x: target.x, y: target.y - 14, life: 0.45, total: 0.45 });
  const firstDisplay = !state.player.oneMomentUsed;
  state.player.oneMomentUsed = true;
  const actual = resolveDamage(target, state.classId === "warrior" ? 3.2 : state.classId === "mage" ? 2.7 : 2.35, "一刀时刻", "爆发");
  if (firstDisplay) {
    textAt("999", target.x, floatYAboveNameplate(target, 34), "#e7b36b", 25);
    log("<b>一刀时刻</b>首次触发：剧情飘字显示 999，实际结算仍为服务器伤害。", "loot");
  } else log(`一刀时刻完成真实结算：${actual} 点伤害。`, "loot");
  showToast("一刀时刻：下一次核心爆发已命中");
}

// 当前关卡的等级上限：主线曲线等级 + 1（0.3.2 击杀升级）。
// 只允许在关内领先主线一级，避免刷怪无限升级；通关时 syncCampaignGrowth 不会把已获得的等级降回去。
// 原型最高 41 级（第 100 关通关），所以上限再夹到 41，防止终局刷到 42。
export function currentLevelCap() {
  const cleared = clearedMapCount(state.mapProgress);
  return Math.min(41, campaignGrowth(cleared).level + 1);
}

// 击杀获得经验并结算升级：升级时补满生命与职业资源、发放技能点并播放音效。
// 返回本次提升的等级数（0 表示未升级）。
function gainExperience(amount) {
  const result = applyExperience({
    level: state.player.level,
    exp: state.player.exp,
    nextExp: state.player.nextExp,
    expGain: amount,
    levelCap: currentLevelCap()
  });
  state.player.level = result.level;
  state.player.exp = result.exp;
  state.player.nextExp = result.nextExp;
  if (!result.levelsGained) return 0;
  state.player.skillPoints = (state.player.skillPoints || 0) + SKILL_UPGRADE.pointsPerLevel * result.levelsGained;
  state.player.hp = playerMaxHp();
  state.player.resource = activeHero().resource;
  sfx.levelup();
  // 0.3.3 升级反馈：金色粒子爆发 + 短暂震屏 + 世界内升级光环（render.js 读取 fx.levelUp）。
  fx.levelUp = 1.1;
  fx.shake = 0.2;
  fx.shakePower = 4;
  spark(state.player.x, state.player.y, "#e7b36b", 26);
  textAt("LEVEL UP", state.player.x, floatYAbovePlayer(26), "#e7b36b", 20);
  log(
    `<b>等级提升</b>：Lv.${state.player.level}，技能点 +${SKILL_UPGRADE.pointsPerLevel * result.levelsGained}（点右上「技能」升级），上限 Lv.${currentLevelCap()}。`,
    "loot"
  );
  showToast(`升级：Lv.${state.player.level}，技能点 +${result.levelsGained}（点右上「技能」升级）`);
  return result.levelsGained;
}

// 击杀结算：收益数值来自 combat.js，这里负责写回进度、日志与掉落触发。
// 0.8.13 精英死亡词缀：毒爆留毒区、分裂出两只弱体。
// 分裂体继承本体名字与行为被动（便于玩家识别来源），但清空亡语与精英词缀，避免无限分裂。
function handleEliteDeath(target) {
  if (!target?.elite) return;
  if (hasAffix(target, "toxic")) {
    state.hazards.push({
      x: target.x,
      y: target.y,
      r: 80,
      damage: Math.max(6, Math.round(target.attack * 0.35)),
      life: 1.2,
      telegraph: 1.2,
      snap: false,
      fade: 0.5,
      attackerLevel: target.level
    });
    state.hazardsSpawned = (state.hazardsSpawned || 0) + 1;
    textAt("毒爆", target.x, floatYAboveNameplate(target, 20), "#8fc7a2", 12);
  }
  if (hasAffix(target, "split") && !target.splitling) {
    const map = activeMap();
    for (let i = 0; i < SPLIT_TUNING.count; i += 1) {
      const angle = (Math.PI * 2 * i) / SPLIT_TUNING.count + rand(-0.3, 0.3);
      const maxHp = Math.max(1, Math.round(target.maxHp * SPLIT_TUNING.hpRatio));
      state.entities.push({
        id: `${target.id}-split-${i}`,
        name: target.name,
        level: target.level,
        color: target.color,
        hp: maxHp,
        maxHp,
        attack: Math.max(1, Math.round(target.attack * SPLIT_TUNING.attackRatio)),
        defense: target.defense,
        exp: Math.round((target.exp || 0) * 0.4),
        gold: Math.round((target.gold || 0) * 0.4),
        radius: Math.max(10, Math.round(target.radius * 0.75)),
        x: clamp(target.x + Math.cos(angle) * 46, 55, map.width - 55),
        y: clamp(target.y + Math.sin(angle) * 46, 55, map.height - 55),
        alive: true,
        friendly: false,
        splitling: true,
        elite: null,
        controlTier: "normal",
        hitFlash: 0,
        wander: Math.random() * 6,
        poisonTimer: 0,
        morph: 0,
        spawnX: target.x,
        spawnY: target.y,
        patrolRadius: 40,
        aggro: true,
        abilities: { ...target.abilities, onDeath: null },
        usedLethalSave: false,
        shieldValue: 0,
        rageStacks: 0,
        attackCooldown: rand(0.8, 1.6),
        windup: 0,
        windupTotal: MONSTER_ATTACK_RULES.normal.windup,
        armorBreakTimer: 0
      });
    }
    textAt("分裂", target.x, floatYAboveNameplate(target, 28), "#e7b36b", 12);
  }
}

// 0.11.194 灰烬专属词缀的击杀结算：收割回血 + 爆裂溅射。
// 为什么放在 defeat() 而不是命中点：两条词缀的语义都是「本次击杀的奖励」，多段 AOE 一次杀 3 只就应当结算 3 次；
// 挂在命中点会让同一只怪被多段技能重复结算，回血与溅射都会翻倍。
// 防递归：爆裂打死旁边的怪会再次进 defeat()，这里用深度上限 1 掐断连锁，
// 否则密集怪堆里一次击杀会沿着「A 炸 B、B 炸 C」递归到底，帧率和伤害都会失控。
let ashenBurstDepth = 0;
const ASHEN_BURST_RADIUS = 110;

function applyAshenKillAffixes(target) {
  const equipment = state.player?.equipment || {};
  const heal = killHealBonus(equipment);
  if (heal > 0 && (state.player.hp || 0) > 0) {
    const maxHp = playerMaxHp();
    const before = state.player.hp;
    state.player.hp = Math.min(maxHp, before + heal);
    const gained = Math.round(state.player.hp - before);
    if (gained > 0) textAt(`+${gained}`, state.player.x, floatYAbovePlayer(18), "#8fe0a6", 12);
  }
  const burst = killBurstBonus(equipment);
  if (burst <= 0 || ashenBurstDepth >= 1) return;
  const victims = state.entities.filter(
    (entity) =>
      entity &&
      entity !== target &&
      entity.alive &&
      !entity.friendly &&
      !entity.npc &&
      Math.hypot(entity.x - target.x, entity.y - target.y) <= ASHEN_BURST_RADIUS
  );
  if (!victims.length) return;
  ashenBurstDepth += 1;
  try {
    for (const victim of victims) {
      victim.hp = Math.max(0, victim.hp - burst);
      victim.hitFlash = 0.12;
      textAt(`-${burst}`, victim.x, floatYAboveNameplate(victim, 14), "#f0a26b", 12);
      if (victim.hp <= 0) defeat(victim);
    }
    textAt("爆裂", target.x, floatYAboveNameplate(target, 34), "#f0a26b", 12);
  } finally {
    ashenBurstDepth -= 1;
  }
}

export function defeat(target) {
  // 0.8.31：友军（骨卫）与 NPC 不参与击杀结算，避免误伤友军仍加击杀/经验/掉落。
  if (!target || target.friendly) return;
  // 0.6.0 P0 亡语：残星复起（死亡后短暂复原一次，一次副本内只触发一次）。
  const onDeath = resolveOnDeath(target.abilities?.onDeath, { entity: target });
  if (onDeath.revive && !target.revivedOnce) {
    target.revivedOnce = true;
    target.hp = Math.max(1, Math.round(target.maxHp * onDeath.revive.hpRatio));
    target.hitFlash = 0.2;
    textAt("残星复起", target.x, floatYAboveNameplate(target, 20), "#a88ce3", 13);
    log(`<b>${target.name}</b> 残星复起：从濒死中短暂复原。`, "warn");
    return;
  }
  if (onDeath.hazard) {
    state.hazards.push(onDeath.hazard);
    state.hazardsSpawned = (state.hazardsSpawned || 0) + 1;
    textAt("孢子爆裂", target.x, floatYAboveNameplate(target, 20), "#8fc7a2", 12);
  }
  target.alive = false;
  // 0.8.26 击败 Boss 后给主角 3 秒胜利动作帧窗口（victory）。
  if (target.boss) state.player.victoryTimer = 3;
  // 0.8.43：普通怪 11–20 秒重生太快，玩家刚清掉又看到同一只站起来，清剿进度感混乱。
  // 放宽到 28–45 秒（首领 42、NPC 90 不变）。
  target.respawn = target.boss ? 42 : target.npc ? 90 : rand(28, 45);
  target.hp = target.maxHp;
  // 0.8.13 精英死亡词缀：毒爆 / 分裂。必须在 alive=false 之后跑，
  // 否则分裂体可能在目标还没判死时就被同一发伤害波及。
  handleEliteDeath(target);
  if (target.npc) {
    // 击杀白名武者：罪恶值 +100，红名阈值 300（docs/05）；不影响关卡进度与掉落。
    state.player.sin = (state.player.sin || 0) + PK_RULES.sinPerKill;
    const red = state.player.sin >= PK_RULES.redNameThreshold;
    log(`<b>罪恶 +${PK_RULES.sinPerKill}</b>：击杀白名，当前 ${state.player.sin}${red ? "，红名" : ""}。`, "warn");
    sfx.redName();
    if (red) showToast("你已红名：死亡将掉落穿戴装备");
    state.player.targetId = null;
    setMoveTarget(null);
    return;
  }
  if (target.boss) sfx.bossKill();
  else sfx.kill();
  // 0.8.81 F90 回响 B：先判定这次死亡是“提前击破”还是“最终击破”，
  // 奖励结算必须看到 echoEarlyDefeated，才能避免提前击破发一次印记、最终击破又发一次。
  const echoDeferred = Boolean(
    target.boss && shouldDeferAbyssBossVictory(activeMap().echoVictoryRule, state.quest.kills, state.quest.need)
  );
  if (target.boss) state.quest.echoEarlyDefeated = echoDeferred;
  const hero = activeHero();
  const reward = computeKillReward({ target, quest: state.quest, rule: MAP_CLEAR_RULES[state.currentMapId] });
  // 0.3.2：经验真实结算并可升级（本关上限 = 主线等级 +1），不再把经验截断在 99。
  // 0.6.0 P2 图鉴：记录击杀过的怪物种类（覆盖 106 种，驱动收集感）。
  state.bestiary = recordBestiary(state.bestiary || {}, target.name);
  // 0.6.0 P2 难度模式：烬火 / 灰烬难度下击杀经验加成。
  const difficulty = resolveDifficulty(state.difficulty, clearedMapCount(state.mapProgress), state.abyssBest || 0);
  const abyssExp = state.abyssFloor > 0 ? abyssMultipliers(state.abyssFloor).exp : 1;
  // 0.8.31：精英 expMult 此前从未进入结算，导致 ELITE_TUNING.expMult 成为死配置。
  const eliteExp = target.elite ? ELITE_TUNING.expMult : 1;
  // 0.10.81 深层祝福：悟道放大经验，猎金放大击杀金币；两者都只在本轮深层内生效。
  const expGain = Math.round(reward.expGain * eliteExp * (1 + difficulty.expB) * abyssExp * abyssStat("expMult"));
  const goldMult = abyssStat("goldMult");
  // 0.11.347：深层按难度档放大金币（烬火 ×1.15 / 灰烬 ×1.4，主线恒 1）。
  // 改前深层三档金币完全相同，高难度等于「只多挨打不多拿钱」。
  const tierGold = state.abyssFloor > 0 ? deepGoldMult(state.abyssFloor, difficulty.id) : 1;
  const goldGain = Math.round((target.gold || 0) * goldMult * tierGold);
  gainExperience(expGain);
  state.player.gold += goldGain;
  state.player.totalKills += 1;
  state.player.kills += 1;
  if (!target.boss) state.quest.kills = Math.min(state.quest.need, state.quest.kills + 1);
  state.player.resource = clamp(state.player.resource + hero.resource * reward.resourceGainRatio, 0, hero.resource);
  state.player.charge = clamp(state.player.charge + reward.chargeGain, 0, 100);
  // 0.11.194 灰烬专属词缀：击杀即结算（收割回血 / 爆裂溅射）。放在经验金币之后、掉落之前，
  // 让「爆裂清掉的怪」按正常顺序结算掉落，日志时间线仍是「击杀 → 奖励 → 掉落」。
  applyAshenKillAffixes(target);
  // 0.3.3 连击：3 秒内连续击杀累计连击，每 5 连击额外金币；只加金币不改经验曲线。
  const combo = registerComboKill({ count: fx.combo, timer: fx.comboTimer });
  fx.combo = combo.count;
  fx.comboTimer = combo.timer;
  if (combo.count >= 2) textAt(`${combo.count} 连击`, state.player.x, floatYAbovePlayer(32), "#e7b36b", 13 + Math.min(7, combo.count));
  if (combo.milestone) {
    const bonusGold = Math.round(combo.bonusGold * goldMult);
    state.player.gold += bonusGold;
    log(`<b>${combo.count} 连击</b>：额外 ${fmtCount(bonusGold)} 金币（每 ${COMBO_RULES.bonusEvery} 连击一次）。`, "loot");
  }
  if (target.boss) {
    // 首领倒下给一次更强的震屏，强调里程碑。
    fx.shake = 0.32;
    fx.shakePower = 7;
    state.player.marks += reward.marksGain;
    if (reward.marksGain > 0) {
      log(`<b>首领击破</b>：${target.name} 倒下，印记 +${reward.marksGain}。`, "loot");
    }
    // 0.8.81：F90 提前击破不置 bossDefeated，也不清空周边小怪。
    // 否则玩家 AOE 先杀回响，系统再把 5 只“击杀数”清掉，B 方案会变成无解。
    if (echoDeferred) {
      state.quest.bossDefeated = false;
      state.quest.bossMarksAwarded = false;
      state.quest.completionAnnounced = false;
      log(`<b>回响提前击破</b>：${target.name} 42 秒后重生；先清 5 只小怪再击破才算通关。`, "warn");
      showToast("回响提前击破：先清完普通怪，回响会重生再战");
    } else {
      state.quest.bossDefeated = true;
      // 只有 F90 的 clear-first 回响需要“印记一局一次”；普通图 / 旧整十层保持旧规则（重复击杀仍给印记）。
      if (activeMap().echoVictoryRule === "clear-first") state.quest.bossMarksAwarded = true;
      showToast("首领结算完成：贡献快照已锁定");
      // 0.8.55 真实试玩：首领倒下时玩家只剩 64 HP，残存小怪立刻把玩家打死，胜利结算后多记 1 次死亡。
      // 首领余波清空 260px 内普通怪（不结算经验/金币），避免“刚赢就被杂兵补刀”。
      const arenaAdds = state.entities.filter(
        (entity) =>
          entity.alive && !entity.boss && !entity.friendly && !entity.npc && Math.hypot(entity.x - target.x, entity.y - target.y) < 260
      );
      for (const add of arenaAdds) {
        add.alive = false;
        add.hp = add.maxHp;
        add.respawn = Math.max(add.respawn || 0, 42);
      }
      if (arenaAdds.length) log(`首领余波清空附近 ${arenaAdds.length} 只小怪。`, "loot");
    }
  } else {
    log(`${target.name} 被击败，获得 ${fmtCount(expGain)} 经验与 ${fmtCount(goldGain)} 金币。`);
    advanceGuide(3);
    // 罪恶值只在危险区杀怪时下降（docs/05），安全区挂机不下降。
    if ((activeMap().danger === "danger" || activeMap().danger === "desolate") && state.player.sin > 0)
      state.player.sin = Math.max(0, state.player.sin - PK_RULES.sinDecayPerDangerKill);
  }
  spark(target.x, target.y, target.boss ? "#e7b36b" : "#d8e8dc", target.boss ? 30 : 16);
  // 0.8.43：新手引导第 3 步要求“过去拾取”，但普通怪只有 42% 掉落。
  // 首杀若空手，引导会指向不存在的光柱；这里为首杀保底 1 次掉落。
  const guideFirstKill = state.player.guideStep === 3 && (state.player.guideKillDrop || 0) < 1;
  if (guideFirstKill) state.player.guideKillDrop = (state.player.guideKillDrop || 0) + 1;
  // 0.11.197：灰烬档精英保底至少掉 1 次（见 rollDropCountFor）；常规档与旧口径一致。
  const dropRolls = rollDropCountFor({ source: target, difficultyId: difficulty.id, guideFirstKill });
  // 0.8.7：击杀结算写日志——「为什么经验 / 金币没涨」时可直接对照 reward 与难度加成。
  logInfo("combat", "kill", {
    target: target.id,
    name: target.name,
    boss: Boolean(target.boss),
    exp: expGain,
    gold: goldGain,
    marks: reward.marksGain,
    difficulty: difficulty.id || state.difficulty || "normal",
    level: state.player.level,
    drops: dropRolls
  });
  for (let roll = 0; roll < dropRolls; roll += 1) spawnDrop(target, roll);
  const mapJustCompleted = checkMapCompletion();
  if (mapJustCompleted) autoSaveProgress(activeMap().name);
  state.player.targetId = null;
  setMoveTarget(null);
}

export function checkMapCompletion() {
  // 0.11.558：清层/通关会异步加载懒包写日志、弹横幅；等待期间可能重置新档，落笔前必须复核仍是同一份状态。
  const s = state;
  const map = activeMap();
  const rule = MAP_CLEAR_RULES[map.id];
  const progress = mapProgress();
  // 0.8.33 深层地图：不走百图通关结算（不发通关文案/奖励、不误报「百图征途完成」）。
  // 0.8.59：但仍要返回 true 触发一次 autoSaveProgress，否则首领刚倒下就刷新会丢 bossDefeated。
  // 深层 completed 只表示“本层可深入”，不参与主线 100/100 计数。
  if (rule?.abyss) {
    if (progress.kills >= progress.need && !progress.killAnnounced) {
      progress.killAnnounced = true;
      if (!progress.bossDefeated) {
        // 0.8.90：深层清完 5 只后，第六个营位的巡逻杂兵不再参与回响战。
        // 必须放在 abyss 分支内——深层在这里就 return，放普通图分支永远不会执行。
        clearAbyssApproachTrash();
        log(`本层清剿完成：点目标卡或按 ${keyLabel("travel")} 深入下一层，或挑战守门者${rule.boss}。`, "loot");
      }
    }
    progress.completed = progress.kills >= progress.need && progress.bossDefeated;
    if (progress.completed && !progress.completionAnnounced) {
      progress.completionAnnounced = true;
      const floor = Math.max(0, Number(state.abyssFloor) || 0);
      log(`<b>深层第 ${floor} 层清层</b>：本层已锁定，怪物不再重生；点目标卡或按 ${keyLabel("travel")} 深入下一层。`, "loot");
      // 0.11.268：清层计时——累计本趟已清层数与耗时，里程碑处报「本轮/层均」，让深入节奏可见。
      const ps = Number(state.player.playSeconds) || 0;
      const p = state.player;
      p.abyssSec = (Number(p.abyssSec) || 0) + Math.max(0, ps - (Number(p.abyssFloorAt) || ps));
      p.abyssFloorAt = ps;
      p.abyssFloors = (Number(p.abyssFloors) || 0) + 1;
      // 0.11.272：层均刷新历史最好（≥5 层才评比）。首次记录只写存档不打断节奏，
      // 破纪录才提示——否则每趟第一次进深层都弹「新纪录」，「新」就失去意义。
      // 0.11.275：纪录与文案全在懒包 abyss-pace.js，主包只传 player 与 log。
      if ((p.abyssFloors || 0) >= 5)
        void import("./abyss-pace.js")
          .then((m) => {
            if (state !== s) return;
            const rec = m.recordAbyssPace(p);
            if (rec?.prev) m.notifyPaceRecord(rec, log);
          })
          .catch(console.error);
      // 0.8.60：每 10 层为首领层，清层时给一次首通里程碑反馈；不做额外经济奖励，避免深层通胀。
      // 0.11.275：文案拼装下沉懒包（顺带把 spanText/paceText 移出主包），主包只传数据与回调。
      if (floor > 0 && floor % 10 === 0)
        void import("./abyss-pace.js")
          .then((m) => {
            if (state !== s) return;
            return m.announceAbyssMilestone({
              player: p,
              floor,
              ps,
              best: state.abyssBest || floor,
              // 0.11.292：卡层统计要死亡上下文（`mapId` 已是 abyss-Fn）；没有诊断数据时退化成不报卡层。
              deaths: state.diagnostics?.deaths,
              log,
              toast: showToast
            });
          })
          .catch(console.error);
      // 首领死亡时可能仍有召唤物 / 远处小怪 / 毒池；清层后统一收尾。
      clearAbyssResiduals();
      return true;
    }
    return false;
  }
  if (progress.kills >= progress.need && !progress.killAnnounced) {
    progress.killAnnounced = true;
    if (!progress.bossDefeated) {
      log(`清剿完成：下一步击败区域首领 <b>${rule.boss}</b>。`, "loot");
      showToast(`清剿完成，下一步：击败 ${rule.boss}`);
    }
  }
  progress.completed = progress.kills >= progress.need && progress.bossDefeated;
  if (!progress.completed || progress.completionAnnounced) return false;
  progress.completionAnnounced = true;
  if (!progress.rewardClaimed) {
    progress.rewardClaimed = true;
    state.player.gold += QUEST_REWARD.gold;
    state.player.marks += QUEST_REWARD.marks;
  }
  // 0.11.201 灰烬档第六层差异：每次通关额外给「灰烬抽取」——金币 + 1 件必带专属词缀的装备。
  const clearExtra = rewardFor(state.difficulty, clearedMapCount(state.mapProgress), state.abyssBest || 0);
  if (clearExtra.gold > 0 || clearExtra.drops > 0) {
    state.player.gold += clearExtra.gold;
    for (let roll = 0; roll < clearExtra.drops; roll += 1) spawnDrop({ name: "灰烬抽取" }, roll, true);
    log(`<b>灰烬抽取</b>：金币 +${fmtCount(clearExtra.gold)}，装备 ${clearExtra.drops} 件。`, "loot");
  }
  syncCampaignGrowth();
  // 0.11.268：章末节奏——每 10 关记一次本章用时（真实难度反馈，比事后看死亡数直观）。
  // 按「已通关图数」分章，与 clearMapCount 同源；chapterAt 随 player 落盘，中途刷新不断章。
  // 0.11.280：计时/增量/日志/横幅调度整体下沉懒包 chapter-end.js（每 10 关才跑一次，不该占首屏）。
  const done = clearedMapCount(state.mapProgress);
  // 0.11.269：同时弹一条非阻塞横幅（日志只留 8 条，记不住章末），带本章击杀/死亡增量。
  if (done % 10 === 0)
    void import("./chapter-end.js")
      .then((module) => {
        if (state !== s) return;
        return module.announceChapterEnd({
          player: state.player,
          done,
          title: map.story.chapterTitle,
          log,
          causes: state.diagnostics?.deaths || []
        });
      })
      .catch(console.error);
  // 0.11.294：剧情揭示 / 通关指引 / 百图征途完成 / 深层解锁四条文案每张图只跑一次，
  // 下沉懒包 clear-announce.js 回收首屏字节。奖励与横幅已在此前同步发完，懒包只负责文案。
  void import("./clear-announce.js")
    .then((module) => {
      if (state !== s) return;
      return module.announceMapClear({
        mapName: map.name,
        reveal: map.story.reveal,
        exitText: rule.exit,
        nextName: rule.next ? MAPS[rule.next].name : "",
        gold: QUEST_REWARD.gold,
        marks: QUEST_REWARD.marks,
        log,
        showToast
      });
    })
    .catch(console.error);
  return true;
}

// 掉落生成：物品与随机都来自 drops.js，这里只把结果放进场景并写日志。
export function spawnDrop(source, roll = 0, forceEquipment = false) {
  const map = activeMap();
  // 0.11.194：灰烬档的掉落可以带专属词缀（收割 / 爆裂）。难度必须在滚词缀**之前**定下来，
  // 否则同一件装备会出现「品质按灰烬提档、词缀却还是基础池」的撕裂状态。
  const difficulty = resolveDifficulty(state.difficulty, clearedMapCount(state.mapProgress), state.abyssBest || 0);
  const item = rollDropItem({
    source,
    mapDrops: map.drops,
    commonDrops: COMMON_DROPS,
    roll,
    // 0.10.81：药囊提高药水在掉落池中的权重，猎金让地面金币袋同步变厚。
    potionDropMult: abyssStat("potionDropMult"),
    goldMult: abyssStat("goldMult"),
    affixExtraPool: difficulty.id === "ashen" ? ASHEN_AFFIX_POOL : [],
    // 0.11.197：灰烬档精英掉出的装备必带一条专属词缀（补齐逻辑在 drops.rollAffixes 里）。
    guaranteeExtraAffix: difficulty.id === "ashen" && Boolean(source?.elite || forceEquipment),
    forceEquipment
  });
  // 0.6.0 P2 难度模式：烬火 / 灰烬难度掉落的品质整体提档（docs/03 高品质地面表现随之变化）。
  // 0.11.238：品质提档 + 战力按档位放大（统一入口，模拟器同源）。
  // 0.11.351：**只对装备提档**——金币袋（white）与药水也带 quality 字段，深层 F20+ 的品质加成会把它们
  // 一路提成橙：玩家追着「橙光」跑过去只捡到一袋金币，同时让「橙装件/层」读数虚高（深层实测 4.92 件，
  // 真实装备只有 0.84 件/层，高估近 5 倍，收益判断全建立在这个错数上）。
  if (item.quality && isEquipmentDrop(item)) {
    const abyssBonus = state.abyssFloor > 0 ? abyssQualityBonus(state.abyssFloor) : 0;
    applyDropQuality(item, difficulty.qBonus + abyssBonus);
  }
  // 0.11.241：深层「越深越肥」——装备基础战力随层数线性放大（与模拟器 applyAbyssDropPower 同源）。
  // 0.11.350：档位参与战力放大（与怪物攻击的档位放大成对）。
  if (state.abyssFloor > 0) applyAbyssDropPower(item, state.abyssFloor, difficulty.id);
  // 0.11.353：词缀数值同倍率放大（此前只放大 item.power，深层词缀一直是百图水平 = 装饰）。
  if (state.abyssFloor > 0) applyAbyssAffixValue(item, state.abyssFloor, difficulty.id);
  // 0.8.31：普通怪与首领可无限刷新，装备又必须手动拾取；不设上限时同图长刷会让 drops 无界增长，
  // 每帧绘制与渐变创建成本线性上升。这里只保留最近 200 件（旧掉落优先淘汰）。
  const MAX_GROUND_DROPS = 200;
  state.drops.push(item);
  if (state.drops.length > MAX_GROUND_DROPS) state.drops.splice(0, state.drops.length - MAX_GROUND_DROPS);
  // 0.8.7：掉落生成只记 debug，避免每只怪都刷 info；带来源、品质、槽位与战力。
  logDebug("drop", "spawn", {
    from: source.name,
    item: item.name,
    quality: item.quality || null,
    slot: item.slot || null,
    power: item.power ?? null,
    roll,
    groundDrops: state.drops.length
  });
  // 0.4.4：自动拾取上线后只有装备需要按 F，消耗品 / 货币 / 材料走近即自动入账，文案按类型区分。
  // 0.11.246：深层掉落卡片标出档位倍率。此前玩家只看到「深层掉的装备和百图差不多」，
  // 「越深越肥」这条设计在掉落侧完全不可感知（背包装备 tooltip 已有一份，这里补掉落瞬间）。
  const tier = state.abyssFloor > 0 && isEquipmentDrop(item) ? `（深层档位 ×${abyssDropPowerMult(state.abyssFloor).toFixed(2)}）` : "";
  // 0.11.351：装备掉落瞬间补上「词缀 N 条」——0.11.351 实测深层装备平均只有 0.46 条词缀（灰烬 0.7 条），
  // 而深层全部是橙、颜色已经不带信息；玩家要判断「这件值不值得按 F」，词缀条数比颜色有用。
  const affixCount = isEquipmentDrop(item) ? item.affixes?.length || 0 : 0;
  const affixTag = affixCount ? `（词缀 ${affixCount} 条）` : "";
  // 0.11.355：再补一条「比当前 ±M」——深层全橙、平均 0.46 条词缀，颜色与条数都不足以判断值不值得捡，
  // 战力差才是玩家真正要的答案（背包格里的 ±N 必须捡起来才看得到）。
  const powerTag = isEquipmentDrop(item) ? dropPowerCompare(item, state.player.equipment?.[item.slot]) : "";
  log(
    `${source.name} 掉落 <b style="color:${item.color}">${item.name}</b>${tier}${affixTag}${powerTag}，${isEquipmentDrop(item) ? `按 ${keyLabel("pickup")} 拾取` : "走近自动拾取"}。`,
    "loot"
  );
}

// 战术节点激活：效果计算交给 drops.js，这里只负责写回、反馈与存档。
function activateSitePoint(point) {
  if (!point || point.kind !== "site") return false;
  const progress = mapProgress();
  if (progress.siteClaimed) {
    const message = point.name + "已经激活过了";
    showToast(message);
    log(message + "。", "system");
    return true;
  }
  const effect = computeSiteEffect(point, { player: state.player, hero: activeHero(), entities: state.entities, maxHp: playerMaxHp() });
  Object.assign(state.player, effect.patch);
  if (effect.clearHazards) state.hazards = [];
  if (effect.retarget) setMoveTarget(null);
  const result = effect.result;
  progress.siteClaimed = true;
  spark(point.x, point.y, "#b99bea", 22);
  textAt("已激活", point.x, point.y - 30, "#d8c5ff", 14);
  log("<b>" + point.name + "</b>已激活：" + result + "。", "loot");
  logInfo("map", "siteActivated", { point: point.name, effect: point.effect, result });
  showToast(point.name + "：" + result);
  persistGame();
  renderAll();
  return true;
}

// 0.4.3 自动拾取（P1-5）：走过掉落点即自动拾取非装备类物品（药水/回元露/金币/印记/材料）；
// 装备仍需按 F 手动拾取，保留 12 格背包的管理决策。材料走 stackMaterial 与手动拾取同规则。
function autoPickupPass() {
  if (!state || !state.drops.length) return;
  const nearby = state.drops.filter((drop) => distance(state.player, drop) < 60 && drop.slot && !EQUIPMENT_SLOT_KEYS.includes(drop.slot));
  if (!nearby.length) return;
  const hero = activeHero();
  for (const drop of nearby) {
    state.drops = state.drops.filter((entry) => entry.id !== drop.id);
    const pickup = computePickup(drop, { player: state.player, hero });
    if (pickup.toInventory) {
      if (drop.slot === "material") state.inventory = stackMaterial(state.inventory || [], drop);
      else if ((state.inventory || []).length < 12) state.inventory.push(drop);
    } else Object.assign(state.player, pickup.patch);
  }
  sfx.pickup();
  logInfo("drop", "autoPickup", { count: nearby.length, items: nearby.map((drop) => drop.name) });
  log(`自动拾取 ${nearby.length} 件消耗品 / 材料 / 货币（装备仍需按 ${keyLabel("pickup")}）。`, "loot");
  advanceGuide(99);
  persistGame();
  renderPlayer();
  renderInventory();
}

// 0.4.3 三步新手引导（P1-6）：移动 → 击败 1 只怪 → 拾取。
// guideStep 存档持久化：1/2/3 进行中，99 完成；仅新档触发（chooseClass 初始化）。
export function advanceGuide(nextStep) {
  const step = state?.player?.guideStep;
  // nextStep=99（完成）的前置是第 3 步；其余步骤按顺序推进。
  const expected = nextStep === 99 ? 3 : nextStep - 1;
  if (!step || step >= 99 || step !== expected) return;
  state.player.guideStep = nextStep;
  const texts = {
    2: `第一步完成。第二步：靠近怪物按 ${keyLabel("attack")} 普攻（或点击怪物锁定），击败 1 只。`,
    3: `战斗完成。第三步：靠近掉落光柱拾取（消耗品自动拾取，装备按 ${keyLabel("pickup")}）。`,
    99: "引导完成：清剿普通怪并击败区域首领，前进出口即开启。"
  };
  // 0.11.37：横屏矮视口由顶部引导条同步步骤，不再弹重复 Toast。
  if (texts[nextStep]) showGuideToast(texts[nextStep], nextStep);
  log(`<b>新手引导${nextStep === 99 ? "完成" : `第 ${nextStep}/3 步`}</b>：${texts[nextStep]}`, "loot");
  persistGame();
  renderAll();
}

export function collectDrops() {
  // 0.11.171：商店打开时世界是暂停的（reason="shop"），但 F / 「交互」仍是玩家最顺手的关店入口，
  // 这一路要放行——此时按 F 的语义是「关店」，不是拾取。其它暂停原因（手动/后台/设置）照旧拒绝。
  if (pauseState.paused) {
    if (pauseState.reason === "shop" && state && nearTown()) toggleShop();
    return;
  }
  const nearby = state.drops.filter((drop) => distance(state.player, drop) < 85);
  if (!nearby.length) {
    const cache = (activeMap().tacticalPoints || []).find(
      (point) => point.kind === "resource" && distance(state.player, point) < point.radius
    );
    const progress = mapProgress();
    if (cache && !progress.resourceClaimed) {
      progress.resourceClaimed = true;
      const gold = 80 + activeMap().stageNumber * 4;
      // 0.8.65：深层 F31 以后补给箱给 2 瓶，缓解回响战的药水缺口；普通图仍 1 瓶。
      const potions = abyssCachePotionGain(state.currentMapId, state.abyssFloor);
      state.player.gold += gold;
      state.player.potion += potions;
      state.player.marks += 2;
      log(`<b>${cache.name}</b>已搜索：生命药水 +${potions}、金币 +${fmtCount(gold)}、首领印记 +2。`, "loot");
      showToast(`${cache.name}已开启，奖励已自动保存`);
      persistGame();
      renderAll();
      return;
    }
    const site = (activeMap().tacticalPoints || []).find((point) => point.kind === "site" && distance(state.player, point) < point.radius);
    if (site) {
      activateSitePoint(site);
      return;
    }
    // 0.3.5：城镇内没有可拾取物时，F 改为与杂货商交易（开 / 关面板）。
    if (nearTown()) {
      toggleShop();
      return;
    }
    // 0.8.57：篝火是「停留被动恢复」，按 F 原本没有任何反馈；补一条明确提示。
    // 不改变恢复规则，只让玩家知道不需要按键，避免误以为篝火坏了。
    if (nearRestPoint()) {
      showToast(`篝火：停留即可恢复生命与符力，无需按 ${keyLabel("pickup")}`);
      return;
    }
    // 0.8.7：拾取失败的现场（附近掉落数、背包格数、是否在城镇）写日志，
    // 排查「按 F 没反应」时不必再复现操作。
    logDebug("drop", "collectMiss", {
      groundDrops: state.drops.length,
      inventory: (state.inventory || []).length,
      nearestDrop: state.drops.length ? Math.round(Math.min(...state.drops.map((drop) => distance(state.player, drop)))) : null,
      inTown: nearTown()
    });
    showToast(cache ? "秘藏补给箱已被搜索" : "附近没有可拾取物品");
    return;
  }
  state.inventory = state.inventory || [];
  let collected = 0;
  // 0.8.55：12 格只统计装备，材料与魂核不占装备格。
  // 此前用 inventory.length 判断，材料会把背包塞满，导致玩家站在掉落上按 F
  // 永远拾取失败，只剩日志里一行“背包已满”。
  let equipmentCount = equipmentSlotCount(state.inventory);
  nearby.forEach((drop) => {
    if (!drop.kind && drop.slot !== "material" && equipmentCount >= 12) {
      // 0.11.301：原来只写「请先穿戴或整理」——「整理」在手机上根本不是个动作（格内「拆」
      // 在触屏被隐藏，拆解要走长按详情条），玩家站在原地反复按 F 也腾不出格子。改成两个真动作。
      log(`<b>${drop.name}</b> 未拾取：装备栏已满，先拆解或穿戴一件腾格。`, "warn");
      return;
    }
    state.drops = state.drops.filter((entry) => entry.id !== drop.id);
    collected += 1;
    if (drop.slot !== "material") equipmentCount += 1;
    sfx.pickup();
    const pickup = computePickup(drop, { player: state.player, hero: activeHero() });
    // 0.11.302：五条拾取日志共用同一个「拾取 <名字>，」前缀。原来每条各写一遍模板串，
    // 首屏只剩几百字节时这就是纯浪费——提到外面只留一份。
    const head = `拾取 <b style="color:${drop.color}">${drop.name}</b>，`;
    if (pickup.toInventory) {
      if (drop.slot === "material") {
        // 材料堆叠：同名材料合并 count，基础材料不占满 12 格背包。
        state.inventory = stackMaterial(state.inventory, drop);
        const merged = state.inventory.find((entry) => entry.name === drop.name && entry.slot === "material");
        log(`${head}×${merged?.count || 1}（已堆叠）。`, "loot");
      } else {
        state.inventory.push(drop);
        log(`${head}点击背包查看属性。`, "loot");
      }
      return;
    }
    Object.assign(state.player, pickup.patch);
    if (pickup.log.type === "health_potion") log(`${head}生命药水数量 +1。`, "loot");
    else if (pickup.log.type === "resource_potion") log(`${head}恢复 ${pickup.log.amount} ${activeHero().resourceName}。`, "loot");
    else if (pickup.log.type === "gold") log(`${head}获得 ${fmtCount(pickup.log.amount)} 金币。`, "loot");
    else log(`${head}首领印记 +3。`, "loot");
  });
  // 0.11.301：同上——只报症状（满了、留在地上）不给动作，玩家会以为拾取坏了。
  if (!collected) showToast("背包已满：拆解或穿戴后再拾取");
  if (collected) {
    logInfo("drop", "collect", {
      count: collected,
      items: nearby.map((drop) => drop.name),
      inventory: state.inventory.length,
      gold: state.player.gold,
      potion: state.player.potion
    });
    advanceGuide(99);
    persistGame();
  }
  renderPlayer();
  renderInventory();
}

let equipRuleHinted = false;

export function equipItem(item) {
  if (!item || item.slot === "material") {
    showToast("材料可交易或用于铸魂，暂不能穿戴");
    return;
  }
  const previous = state.player.equipment[item.slot];
  // 0.11.312：穿戴是全局最高频的动作，但换完只看得到「战力 N」——玩家想知道的是「这趟换完我强在哪」。
  // 用与详情条/桌面 title 同源的 previewEquipStats 在换装前取一次 before/after，再把净变化写进同一条日志。
  const preview = previewEquipStats(item);
  // 0.11.244：深层换装继承旧件的强化等级（按部位），只收线性工费 150×等级。
  // 强化原本绑单件，+10 以上的装备永远换不掉，深层掉落等于不存在。
  // 主线 F1–F100 逐关校准，不允许继承（否则第 4/5/6/7 关的死亡基线整条塌）。
  state.player.equipment[item.slot] = item;
  state.inventory = (state.inventory || []).filter((entry) => entry.id !== item.id);
  if (previous) state.inventory.push(previous);
  const lv = state.abyssFloor > 0 && previous && previous !== item ? Math.min(15, Number(previous.enhance) || 0) : 0;
  if (lv > (Number(item.enhance) || 0)) {
    const fee = 150 * lv;
    const paid = state.player.gold >= fee;
    if (paid) {
      item.enhance = lv;
      previous.enhance = 0;
      state.player.gold -= fee;
    }
    log(
      paid
        ? `<b>强化继承</b>：+${lv} → ${item.name}（工费 ${fmtCount(fee)}）`
        : `<b>强化未继承</b>：金币不足，+${lv} 需 ${fmtCount(fee)}（缺 ${fmtCount(fee - (state.player.gold || 0))}）`,
      paid ? "loot" : "warn"
    );
  }
  sfx.pickup();
  // 只写真正变了的那几项：三项都写「+0」等于没说，还把一行日志撑到两行。
  const gainText = preview
    ? [
        ["攻击", preview.before.attack, preview.after.attack],
        ["生命", preview.before.hp, preview.after.hp],
        ["防御", preview.before.defense, preview.after.defense]
      ]
        .filter(([, before, after]) => before !== after)
        .map(([label, before, after]) => `${label} ${after > before ? "+" : "−"}${Math.abs(after - before)}`)
        .join(" · ")
    : "";
  log(
    `穿戴 <b style="color:${item.color}">${item.name}</b>，战力 ${effectiveItemPower(item)}${item.affixes?.length ? `（含 ${item.affixes.length} 条词缀）` : ""}${gainText ? `，${gainText}` : ""}。`,
    "loot"
  );
  logInfo("equipment", "equip", {
    slot: item.slot,
    item: item.name,
    power: effectiveItemPower(item),
    replaced: previous?.name || null,
    affixes: item.affixes?.length || 0
  });
  // 0.11.312：那句「死亡掉落资格仍按绑定与区域规则判定」原来每次穿戴都念一遍，是本作最高频的
  // 一句文案，却只在第一次有意义（后续纯噪音，还容易被读成「我刚穿的东西要掉」）。
  // 改为每局第一次给全提示，之后只说「已装备」。
  showToast(equipRuleHinted ? `${item.name} 已装备` : `${item.name} 已装备，死亡掉落资格仍按绑定与区域规则判定`);
  equipRuleHinted = true;
  persistGame();
  renderAll();
}

export function syncCampaignGrowth(silent = false) {
  const completedMaps = clearedMapCount(state.mapProgress);
  const growth = campaignGrowth(completedMaps);
  const previousLevel = state.player.level;
  const migrationFloor = Math.max(0, Number(state.player.migrationLevelFloor) || 0);
  const floorActive = migrationFloor > growth.level;
  // 0.3.2：击杀升级允许领先主线 1 级；通关同步时取「主线等级 / 已获得等级（上限 +1）/ 迁移下限」的最大值，
  // 因此不会把玩家刚刷出来的等级降回去，也不会让刷怪无限超出百图成长曲线。
  const earnedLevel = Math.min(Math.max(0, Number(state.player.level) || 0), growth.level + 1);
  state.player.level = floorActive ? migrationFloor : Math.max(growth.level, earnedLevel);
  // 经验始终对齐主线曲线（0/50/100），保证跨刷新恢复与百图 e2e 的成长断言一致。
  state.player.exp = floorActive ? 0 : growth.exp;
  state.player.nextExp = growth.nextExp;
  if (!floorActive && migrationFloor) delete state.player.migrationLevelFloor;
  if (growth.level > previousLevel && !silent) {
    state.player.skillPoints = (state.player.skillPoints || 0) + SKILL_UPGRADE.pointsPerLevel;
    state.player.hp = playerMaxHp();
    state.player.resource = activeHero().resource;
    sfx.levelup();
    log(`<b>等级提升</b>：百图 Lv.${growth.level}，每 ${growth.mapsPerLevel} 图一级，技能点 +1。`, "loot");
    logInfo("level", "up", {
      from: previousLevel,
      to: growth.level,
      completedMaps,
      mapsPerLevel: growth.mapsPerLevel,
      skillPoints: state.player.skillPoints
    });
    showToast(`升级成功：Lv.${growth.level}（技能点 +1，点右上「技能」升级）`);
  }
}

// 0.6.0 P0 命中玩家后的怪物被动结算：中毒 / 减速 / 打断 / 资源压制 / 药水封锁 / 技能封锁 / 攻速叠加。
// 只改状态与日志，不重复扣血（伤害已在出手段按段结算）。
export function applyOnHitPassives(attacker, damage) {
  const passives = attacker.abilities?.passives || [];
  if (!passives.length) return;
  // 中毒叠加：每层 +1，上限 5 层（与首领毒层共用同一字段）。
  const poison = rollPassive(passives, "poison");
  if (poison.triggered) {
    state.player.poison = clamp(state.player.poison + (poison.params?.stacks || 1), 0, 5);
    textAt("中毒", state.player.x, floatYAbovePlayer(24), "#a88ce3", 12);
  }
  // 减速：写入玩家减速计时与系数，由 movePlayer 读取。
  const slow = rollPassive(passives, "slow");
  if (slow.triggered) {
    state.player.slowTimer = Math.max(state.player.slowTimer || 0, slow.params?.duration || 2);
    state.player.slowFactor = slow.params?.factor ?? 0.55;
    textAt("减速", state.player.x, floatYAbovePlayer(30), "#78b6ec", 12);
    fx.skillFx.push({ key: PASSIVE_FX.slow, x: state.player.x, y: state.player.y - 20, life: 0.4, total: 0.4 });
  }
  // 打断：清空普攻计时器，让玩家多等一个冷却。
  const stun = rollPassive(passives, "stun");
  if (stun.triggered) {
    state.player.attackTimer = Math.max(state.player.attackTimer, stun.params?.duration || 0.5);
    // 0.8.75：attackTimer 同时承担普攻冷却，不能直接拿来判断“眩晕”；单独记一份短计时给 HUD。
    state.player.stunTimer = Math.max(state.player.stunTimer || 0, stun.params?.duration || 0.5);
    // 0.8.35 施法打断：起手期被控制命中 → 取消释放（docs/02 interrupt_level 规则）。
    interruptCast("interrupted");
    textAt("打断", state.player.x, floatYAbovePlayer(36), "#f16d66", 12);
    fx.skillFx.push({ key: PASSIVE_FX.stun, x: state.player.x, y: state.player.y - 20, life: 0.4, total: 0.4 });
  }
  // 资源压制：按比例抽走当前职业资源。
  const drain = rollPassive(passives, "resourceDrain");
  if (drain.triggered) {
    const lost = Math.round(state.player.resource * (drain.params?.ratio ?? 0.4));
    state.player.resource = Math.max(0, state.player.resource - lost);
    textAt(`-${lost} 资源`, state.player.x, floatYAbovePlayer(42), "#78b6ec", 11);
  }
  // 药水封锁 / 技能封锁：写入计时，由 usePotion / castSkill 检查。
  const potionLock = rollPassive(passives, "potionLock");
  if (potionLock.triggered) state.player.potionLock = Math.max(state.player.potionLock || 0, potionLock.params?.duration || 3);
  const skillLock = rollPassive(passives, "skillLock");
  if (skillLock.triggered) state.player.skillLock = Math.max(state.player.skillLock || 0, skillLock.params?.duration || 2);
  // 致盲（无名雾 / 雪隐）：写入致盲计时与失手概率，出手术在 resolveDamage 里判定。
  const blind = rollPassive(passives, "blind");
  if (blind.triggered) {
    state.player.blindTimer = Math.max(state.player.blindTimer || 0, blind.params?.duration || 2);
    state.player.blindMissChance = blind.params?.missChance ?? 0.3;
    textAt("致盲", state.player.x, floatYAbovePlayer(48), "#a88ce3", 12);
  }
  // 攻速叠加：怪物每次命中自增一层，加快后续前摇。
  if (passives.some((p) => p.id === "rageStack")) {
    const cap = PASSIVE_PARAMS.rageStack.max;
    attacker.rageStacks = Math.min(cap, (attacker.rageStacks || 0) + 1);
  }
}

// 击退玩家（冲锋 / 击退形态）：沿怪物→玩家方向推开，落地后夹在地图内。
function pushPlayerAway(attacker, amount) {
  const map = activeMap();
  const dx = state.player.x - attacker.x;
  const dy = state.player.y - attacker.y;
  const len = Math.hypot(dx, dy) || 1;
  state.player.x = clamp(state.player.x + (dx / len) * amount, 55, map.width - 55);
  state.player.y = clamp(state.player.y + (dy / len) * amount, 55, map.height - 55);
}

// 拉近玩家（锁链拖拽形态）：把玩家拉向怪物，保留 40px 间距避免重叠。
function pullPlayerToward(attacker) {
  const map = activeMap();
  const dx = attacker.x - state.player.x;
  const dy = attacker.y - state.player.y;
  const len = Math.hypot(dx, dy) || 1;
  const travel = Math.max(0, len - 40);
  state.player.x = clamp(state.player.x + (dx / len) * travel, 55, map.width - 55);
  state.player.y = clamp(state.player.y + (dy / len) * travel, 55, map.height - 55);
}

// 冲锋形态的位移：沿怪物→玩家方向前进，夹在地图边界内。
function dashMonsterToward(attacker, amount) {
  const map = activeMap();
  const dx = state.player.x - attacker.x;
  const dy = state.player.y - attacker.y;
  const len = Math.hypot(dx, dy) || 1;
  attacker.x = clamp(attacker.x + (dx / len) * amount, 55, map.width - 55);
  attacker.y = clamp(attacker.y + (dy / len) * amount, 55, map.height - 55);
}

export function playerDamage(dt) {
  const atWell = nearWaterWell();
  const atRestPoint = nearRestPoint();
  const atSanctuary = atWell || atRestPoint || nearTown();
  // 0.3.4 攻击前摇：每个存活敌人独立推进「蓄力 → 出手」节奏。
  // 蓄力期间 updateMonsterAI 会让怪物停步；前摇结束时玩家若已拉开距离 / 处于无敌，攻击落空。
  // 全局闸门 attackGate：任意一只怪出手后，所有怪物都要等 gate 秒才能再次抬手，
  // 这样「被 6 只怪围住」的承伤速率与旧实现（每帧只判定最近一只怪）持平，不会随怪物数量线性爆炸。
  const readyToWindup = [];
  let windingUp = 0;
  state.entities.forEach((attacker) => {
    if (!attacker.alive || attacker.friendly) return;
    // 0.10.91：麻痹期间不推进攻击前摇/冷却，也不消耗全局出手闸门。
    // 醒来后从冻结的节奏继续，不会因为麻痹白送一次抬手。
    if (isParalyzed(attacker)) return;
    const rules = attacker.boss ? MONSTER_ATTACK_RULES.boss : MONSTER_ATTACK_RULES.normal;
    // attacker 上就是这三个字段，直接传它可以省掉一份字面量（首屏字节）。
    const step = advanceMonsterAttack(attacker, dt, rules);
    // 0.11.259：首领第一次抬手的时机教一次「蓄力可躲」。依据：战士射程 70 < 首领可及 110，
    // 近战只能贴着打；而蓄力 0.6s 够后撤脱离（sim 给 hit&run 建模后战士 14.2→0.8 死），
    // 所以「玩家不知道能躲」比数值更致命。只提示一次，不占存档。TIPTEXT
    if (attacker.boss && !state.tipB && !step.strike && step.windup > 0) {
      state.tipB = 1;
      showToast("蓄力可后撤躲避");
    }
    attacker.windup = step.windup;
    attacker.windupTotal = step.windupTotal;
    attacker.attackCooldown = step.cooldown;
    // 0.6.0 P0：攻击距离随行为形态放大（数值以 monster-abilities.js 的 ATTACK_SHAPES 为准，
    // 0.7.5 已整体下调一档：远程 1.6 倍、横扫 1.5 倍、冲锋 1.35 倍，其余 1 倍）。
    // 形态配置同时提供多段段数、伤害倍率与击退，出手时复用同一个 shape。
    const shape = attackShapeConfig(attacker.abilities?.attack || "normal", {
      hpRatio: attacker.hp / Math.max(1, attacker.maxHp),
      rageStacks: attacker.rageStacks || 0
    });
    // 0.8.13 狂怒词缀：生命 20% 以下时出手更密（闸门 ×0.75）。
    shape.gateMult *= enrageGateMult(attacker);
    const reach = (attacker.radius + 70) * shape.rangeMult;
    const inRange = !atSanctuary && distance(state.player, attacker) <= reach;
    // 只有已进入战斗的敌人才会抬手（首领视为始终接战）：避免路过时被一圈未反应过来的巡逻怪同时围攻。
    const engaged = Boolean(attacker.boss || attacker.aggro);
    if (step.strike) {
      // 出手即锁定全局闸门：不论命中还是落空，下一次怪物抬手都要重新等待。
      // 0.7.5：重形态（重击 / 远程 / 冲锋 / 横扫 / 拖拽）后摇更长，持续 DPS 随之下调。
      state.player.attackGate = rules.gate * shape.gateMult;
      const playerMax = playerMaxHp();
      const playerHpRatio = state.player.hp / Math.max(1, playerMax);
      if (inRange && state.player.invulnerable <= 0) {
        // 冲锋形态：出手瞬间向玩家突进一段，制造位移压力。
        if (shape.dash > 0) dashMonsterToward(attacker, shape.dash);
        // 承伤公式与 docs/11 基线一致：减伤随攻击者等级衰减，后期不再恒定封顶。
        // 防御取「职业基础 + 装备防御词缀」（0.3.7 起装备防御真正参与结算）。
        // 0.6.0：叠加怪物行为修正——同类增伤 / 自身残血增伤 / 玩家残血增伤 / 多段分摊。
        // 0.8.12：同类搜索半径改为读 packHunt.range（此前硬编码 260，配置不可覆盖）。
        const packRange = packHuntRange(attacker.abilities?.passives);
        const allyCount = state.entities.filter(
          (e) => e.alive && !e.friendly && !e.boss && e.name === attacker.name && e.id !== attacker.id && distance(attacker, e) <= packRange
        ).length;
        let attackPower = attacker.attack * shape.damageMult;
        attackPower *= packHuntMultiplier(attacker.abilities?.passives, allyCount);
        attackPower *= lowHpDamageMultiplier(attacker.abilities?.passives, attacker.hp / attacker.maxHp);
        attackPower *= enrageMultiplier(attacker.abilities?.passives, playerHpRatio);
        // 0.8.13 回响词缀：玩家 3 秒内放过技能，这次命中附带余波伤害。
        const echoMult = echoDamageMult(attacker, state.player.lastSkillAge ?? 99);
        attackPower *= echoMult;
        // 0.11.199 灰烬档第五层差异：首领残血 ≤50% 进入灰烬形态，攻击 ×1.2（其它档恒 1）。
        // 放在最后一步、只在真正出手时算，避免每帧重复解析难度档。
        if (attacker.boss) {
          attackPower *= bossPhaseAttackMult(
            state.difficulty,
            attacker.hp,
            attacker.maxHp,
            clearedMapCount(state.mapProgress),
            state.abyssBest || 0
          );
          if (!attacker.ashPhase && attacker.hp <= attacker.maxHp * 0.5 && attackPower > attacker.attack) {
            attacker.ashPhase = true;
            showToast("首领进入灰烬形态：攻击力提升");
            log("<b>灰烬形态</b>：首领残血，攻击力 ×1.2。", "loot");
          }
        }
        // 多段连击：按段数均分攻击力，逐段独立结算（可被护盾 / 无敌分段吃掉）。
        const hits = Math.max(1, shape.multiHit);
        let total = 0;
        for (let hitIndex = 0; hitIndex < hits; hitIndex += 1) {
          const per = computeIncomingDamage({ attack: attackPower / hits, attackerLevel: attacker.level, defense: playerDefense() });
          total += per;
          attacker.attackFlash = 0.18;
          textAt(`-${per}`, state.player.x + rand(-10, 10), floatYAbovePlayer(6 + hitIndex * 12), "#f16d66", 13);
        }
        // 护盾 / 反伤等防御被动（怪物侧）在玩家攻击时结算，此处只处理控制类。
        if (TEST_MODE) console.info(`[dmg] ${attacker.id} ${total} hits=${hits}`);
        // 0.11.219：按职业的承伤倍率（灰烬档道士 ×1.08），其余档位 / 职业恒 1，行为逐字不变。
        if (state.incomingMult && state.incomingMult !== 1) total = Math.max(1, Math.round(total * state.incomingMult));
        // 0.11.247：深层单次受击封顶（≤35% 最大生命），去掉「一击从 60% 打到 4%」的尖峰。
        total = capDeepHit(total, playerMaxHp(), state.abyssFloor);
        state.player.hp = Math.max(0, state.player.hp - total);
        state.player.hitFlash = 0.2;
        // 0.8.26 受击瞬间叠加短促格挡姿态（guard），与 hitFlash 叠加但不覆盖其优先级。
        state.player.guardTimer = 0.35;
        // 0.8.6：按来源累计承伤，探针据此给出「普通怪 / 首领本体」的占比。
        // 0.8.88：同时写入互斥归因桶，首领普攻与深层杂兵不再共用 monster。
        const damageBucket = attacker.boss ? "bossNormal" : state.abyssFloor > 0 ? "abyssMob" : "normalMob";
        recordDamage("monster", total, damageBucket);
        // 0.7.6 诊断：记录最近一次伤害来源，死亡时它就是「致死怪」。
        // 只服务难度探针的死因统计，不参与结算，也不写入存档。
        state.player.lastKiller = attacker.name;
        spark(state.player.x, state.player.y, "#f16d66", 4);
        // 0.8.13 回响提示：只在真的吃到余波时冒字，避免铭牌信息过载。
        if (echoMult > 1) textAt("回响", state.player.x, floatYAbovePlayer(34), "#c79bf0", 12);
        // 0.8.13 净化词缀：命中时驱散破势并延后技能冷却，6 秒一次（不是每次普攻都净化）。
        if (hasAffix(attacker, "purge") && (attacker.purgeCooldown || 0) <= 0) {
          attacker.purgeCooldown = 6;
          state.player.charge = 0;
          state.player.cooldowns = state.player.cooldowns.map((cd) => (cd > 0 ? Math.min(cd + 1.5, 20) : cd));
          textAt("净化", state.player.x, floatYAbovePlayer(46), "#dff3ff", 12);
        }
        applyOnHitPassives(attacker, total);
        // 冲锋 / 击退形态：把玩家推开，制造位移压力。
        if (shape.knockback > 0) pushPlayerAway(attacker, shape.knockback);
        if (shape.pulls) pullPlayerToward(attacker);
        if (activeMap().boss.poisonStacks && attacker.boss) {
          state.player.poison = clamp(state.player.poison + 1, 0, 5);
          if (state.player.poison >= 5) showToast("毒层已满，靠近水井净化");
        }
      } else if (!atSanctuary) {
        // 落空：只保留视觉提示，不造成伤害。
        attacker.attackFlash = 0.12;
        textAt("落空", attacker.x, floatYAboveNameplate(attacker, 6), "#8d9ca0", 11);
      }
      return;
    }
    if (step.windup > 0) {
      windingUp += 1;
      return;
    }
    // 只有闸门空闲、已接战、玩家在范围内时才进入前摇；无敌期间不进入，避免空转。
    if (engaged && inRange && state.player.invulnerable <= 0 && state.player.attackGate <= 0) readyToWindup.push(attacker);
  });
  // 闸门空闲时把前摇名额给最近的一只怪（与旧实现「只判定最近一只」一致）。
  if (readyToWindup.length && MAX_WINDUP_ATTACKERS > windingUp) {
    const closest = readyToWindup.sort((a, b) => distance(state.player, a) - distance(state.player, b))[0];
    const rules = closest.boss ? MONSTER_ATTACK_RULES.boss : MONSTER_ATTACK_RULES.normal;
    // 0.8.31：前摇必须与伤害阶段使用同一套形态参数，否则「修罗怒」的攻速层数完全不生效。
    const shape = attackShapeConfig(closest.abilities?.attack || "normal", {
      hpRatio: closest.hp / Math.max(1, closest.maxHp),
      rageStacks: closest.rageStacks || 0
    });
    const windup = rules.windup * (shape.windupMult || 1);
    closest.windup = windup;
    closest.windupTotal = windup;
  }
  // 危险区地面危险区伤害（BOSS阶段二以上）
  state.hazards.forEach((h) => {
    if (h.snap) return;
    h.life -= dt;
    if (h.life <= 0) {
      h.snap = true;
      // 0.8.4 诊断：统计「引爆次数」与「命中次数」，用于区分「危险区刷得多」与「玩家躲不掉」。
      // 只读计数，不参与结算；难度探针据此判断近战的痛点是频率还是走位空间。
      state.hazardStats = state.hazardStats || { detonated: 0, hit: 0 };
      state.hazardStats.detonated += 1;
      recordHazard(h.kind || "other", "detonated", 1);
      if (!atSanctuary && state.player.invulnerable <= 0 && distance(state.player, h) < h.r) {
        state.hazardStats.hit += 1;
        // 0.11.442：危险区同样吃「深层按职业承伤系数」（state.incomingMult）。
        // 事实：深层远程站在射程外（185/220）时，首领的震地追踪必然落在脚下，是他们的主要死因；
        // 而这条路径此前唯一不乘 incomingMult，导致 DEEP_DMG_BY_CLASS 对远程最致命的伤害完全无效。
        let hazardAmount = computeIncomingDamage({ attack: h.damage, attackerLevel: h.attackerLevel, defense: playerDefense() });
        if (state.incomingMult && state.incomingMult !== 1) hazardAmount = Math.max(1, Math.round(hazardAmount * state.incomingMult));
        const amount = capDeepHit(hazardAmount, playerMaxHp(), state.abyssFloor);
        state.player.hp = Math.max(0, state.player.hp - amount);
        // 0.8.6：危险区承伤按「来源」与「形态」双记，用于区分 sting（跟脚落地）
        // 与 logs / devour（随机落点）哪一种才是真正的痛点。
        recordDamage("hazard", amount, h.bossHazard ? "bossSpecial" : "hazard");
        recordHazard(h.kind || "other", "hit", 1);
        recordHazard(h.kind || "other", "damage", amount);
        logDebug("hazard", "hit", {
          kind: h.kind || "other",
          amount,
          hp: Math.round(state.player.hp),
          poison: state.player.poison || 0
        });
        if (state.player.hp <= 0) state.player.lastKiller = "地面危险区";
        textAt(`-${amount}`, state.player.x, floatYAbovePlayer(6), "#f16d66", 14);
        spark(state.player.x, state.player.y, "#f16d66", 6);
      }
    }
  });
  state.hazards = state.hazards.filter((h) => !h.snap || h.fade > 0);
  state.hazards.forEach((h) => {
    if (h.snap) h.fade -= dt;
  });
  // 中毒持续伤害（无敌期间只保留毒层，不结算伤害）
  if (state.player.poison > 0 && !atSanctuary && state.player.invulnerable <= 0) {
    state.player.poisonTimer = (state.player.poisonTimer || 0) - dt;
    if (state.player.poisonTimer <= 0) {
      state.player.poisonTimer = 1.2;
      // 0.11.348：中毒跳伤也吃「深层按职业承伤系数」（state.incomingMult）。
      // 改前它是唯一完全绕开该系数的伤害来源：法师 F255 死因 100% 是中毒、死药恒 0，
      // 而 0.35 的承伤补偿对毒一跳都不生效 —— 等于深层给法师的补偿被毒吃掉一截。
      // 非深层 incomingMult === 1，主线逐字不变。
      const amount = Math.round(state.player.poison * 4 * (state.incomingMult || 1));
      state.player.hp = Math.max(0, state.player.hp - amount);
      recordDamage("poison", amount);

      if (state.player.hp <= 0) state.player.lastKiller = "中毒";
      textAt(`-${amount}`, state.player.x, floatYAbovePlayer(6), "#a88ce3", 12);
    }
  } else if (atSanctuary && state.player.poison > 0) {
    state.player.poison = Math.max(0, state.player.poison - Math.max(1, Math.ceil(dt * (atWell ? 2 : 1))));
    state.player.poisonTimer = 1.2;
    textAt(atWell ? "净化" : atRestPoint ? "篝火" : "安全区", state.player.x, floatYAbovePlayer(14), atWell ? "#5a7090" : "#62d5c6", 14);
  }
  if (atSanctuary && state.player.hp < playerMaxHp()) {
    state.player.hp = clamp(state.player.hp + Math.max(1, Math.round(playerMaxHp() * 0.1 * dt)), 0, playerMaxHp());
    state.player.resource = clamp(
      state.player.resource + Math.max(1, Math.round(activeHero().resource * 0.08 * dt)),
      0,
      activeHero().resource
    );
  }
  // 0.10.81 回春：每满 5 秒回复一次最大生命百分比；满血时重置计时，避免残血瞬间连跳多次。
  const abyssRegen = state?.abyssRun?.stats?.regenPctPer5s || 0;
  if (abyssRegen > 0 && state.player.hp > 0 && state.player.hp < playerMaxHp()) {
    state.player.abyssRegenTimer = (state.player.abyssRegenTimer || 0) + dt;
    if (state.player.abyssRegenTimer >= 5) {
      state.player.abyssRegenTimer -= 5;
      const heal = Math.max(1, Math.round(playerMaxHp() * abyssRegen));
      state.player.hp = clamp(state.player.hp + heal, 0, playerMaxHp());
      textAt(`+${heal}`, state.player.x, floatYAbovePlayer(6), "#7fd6a0", 12);
    }
  } else state.player.abyssRegenTimer = 0;
  // 0.11.200 法师「余烬护体」：致命一击先由它兜一次底，兜住就不进 die()。
  if (state.player.hp <= 0) tryEmberGuard();
  if (state.player.hp <= 0) die();
}

// 0.11.200 余烬护体：冷却时长取职业配置，缺省 0（其他职业没有这个被动）。
export function emberGuardCooldown() {
  return Math.max(0, Number(activeHero()?.emberGuard?.cooldown) || 0);
}

// 0.11.200 余烬护体判定：返回 true 表示这次本该致死被打断，玩家留 1 血。
// 三条设计约束（来自模拟器死因数据）：
// 1) 必须覆盖「地面危险区 / 中毒 / 普攻」全部致死来源，所以挂在唯一收口 `if (hp<=0) die()` 之前；
// 2) 必须顺带清中毒，否则留 1 血下一跳毒立刻补死，等于白触发；
// 3) 必须给一段短无敌，否则同帧多段伤害（多段普攻、连跳毒）会在 0 血状态下继续结算。
export function tryEmberGuard() {
  const cd = emberGuardCooldown();
  if (cd <= 0) return false;
  if ((state.player.emberGuardCd || 0) > 0) return false;
  const before = Math.round(state.player.hp);
  state.player.hp = 1;
  state.player.poison = 0;
  state.player.poisonTimer = 0;
  state.player.invulnerable = Math.max(state.player.invulnerable || 0, 1);
  state.player.emberGuardCd = cd;
  state.player.emberGuardUsed = (state.player.emberGuardUsed || 0) + 1;
  state.player.lastKiller = null;
  textAt("余烬护体", state.player.x, floatYAbovePlayer(18), "#f1c46b", 15);
  log(`<b>余烬护体</b>：致命一击被焰护住，留 1 血并驱散中毒（冷却 ${cd} 秒）。`, "loot");
  showToast("余烬护体：致命一击被挡下");
  logDebug("emberGuard", "trigger", { beforeHp: before, cd });
  return true;
}

export function die() {
  const mapId = state.currentMapId;
  const t = activeMap().townRect;
  const home = { x: t.x + t.w / 2, y: t.y + t.h / 2 };
  const liveBoss = (state.entities || []).find((entity) => entity.boss && entity.alive);
  const safeSpawn = state.abyssFloor > 0 && liveBoss ? deepRevivePoint(home, liveBoss, state.hazards) : home;
  state.player.deaths = ~~state.player.deaths + 1;
  // 0.8.6 死亡上下文诊断：只记录「死亡瞬间玩家看到的世界」，用于回答
  // 「为什么死」——是首领残血阶段的爆发、毒层叠满，还是脚下正好有红圈。
  state.diagnostics ||= createDiagnostics();
  const lastKiller = state.player.lastKiller || "未知";
  // 0.11.517：killerBoss 与上方 liveBoss 是同一条只读查询，复用 liveBoss，避免同帧查两遍白占首屏字节。
  const killerBoss = liveBoss;
  const liveHazards = (state.hazards || []).filter((hazard) => !hazard.snap);
  const underfootHazard = liveHazards.find((hazard) => distance(state.player, hazard) < hazard.r);
  state.diagnostics.deaths.push({
    // 0.11.282：「连死 N 次」必须同图统计，所以死亡上下文要带上是哪张图（老存档没这字段，退回旧口径）。
    mapId,
    killer: lastKiller,
    maxHp: playerMaxHp(),
    bossHpPct: killerBoss ? Math.round((killerBoss.hp / Math.max(1, killerBoss.maxHp)) * 100) : null,
    bossPhase: killerBoss?.phase || null,
    distanceToBoss: killerBoss ? Math.round(distance(state.player, killerBoss)) : null,
    poison: state.player.poison || 0,
    hazardsActive: liveHazards.length,
    underfoot: underfootHazard?.kind || null,
    level: state.player.level
  });
  // 0.9.2：此前只保留最后 20 条死亡上下文，F195 报 +33 只录 20、F210 报 +54 只录 20，
  // 探针会误判“诊断丢失”。改为最多 500 条，足够单层长战；仍设上限避免极端挂机无限增长。
  if (state.diagnostics.deaths.length > 500) state.diagnostics.deaths.shift();
  // 0.11.296：跨行程卡层记录改成一个扁平数组 `[层号, 怪名]`（0.11.293/294 的两张嵌套表合并）。
  // 两张表（层号→次数、层号→{怪名:次数}）在 die() 与 persist 净化里各占十几行，归并成本比省下的字节更贵；
  // 数组版只 push + 截断，统计（最卡几层 / 该层多死于谁）全交给懒包 abyss-pace.js。
  // 上限 400 条：够覆盖 F1–F330 每层一条，且第三方存档塞再大也撑不爆面板。
  const diedFloor = abyssFloorFromId(mapId);
  if (diedFloor) {
    const list = (state.player.abyssDeathLog ||= []);
    list.push([diedFloor, lastKiller.slice(0, 24)]);
    if (list.length > 400) list.shift();
  }
  // 0.8.7：死亡上下文同时写日志，dump 时不用再去翻 diagnostics 结构。
  logWarn("death", "player", state.diagnostics.deaths[state.diagnostics.deaths.length - 1]);
  sfx.death();
  // 红名死亡爆装（docs/05：掉落是地面实体，保护期后可拾取；单机原型即跑尸拾回）。
  // 0.4.4 修复 P2：此前 push 进 drops 后被下方 loadMap 的场景重置（state.drops = []）清空，
  // 装备凭空销毁且日志谎称「掉落在倒下位置」。现在先抽件，loadMap 完成后回填到新场景。
  // 0.11.302：同图再死会重新 loadMap，把**上一轮**倒在同图地上的红名装备一起清空——
  // 玩家跑尸途中再死一次，那件装备就静默消失（旧代码只回填本轮新掉的这一件）。
  // 红名掉落本来就该留在倒下位置，这里先把地上的红名掉落抽出来，复活后与本轮新掉的一起回填。
  const redLeftovers = (state.drops || []).filter((drop) => drop.source === RED_NAME_SOURCE);
  const redDrop = isRedName() ? pickRedNameDrop(state.player.equipment, { x: state.player.x, y: state.player.y }) : null;
  if (redDrop) {
    state.player.equipment[redDrop.slotKey] = null;
    log(`<b>红名爆装</b>：<b style="color:${redDrop.drop.color}">${redDrop.drop.name}</b> 掉在倒下位置。`, "warn");
  }
  // 复活血量 / 资源 / 免疫 / 毒层 / 目标由 loadMap 统一满额重置（防低血量复活死循环的有意设计，
  // 见 loadMap 内注释），此处不再单独赋值——原先的 55% 血量 / 45% 资源从未生效，属误导性死代码（0.4.4 移除）。
  setMoveTarget(null);
  // 0.11.208：死因回述。diagnostics.deaths 里刚 push 的那条已经有 killer / 首领剩余血 / 毒层 /
  // 脚下危险区，但此前只进日志文件与诊断、玩家界面只说「已复活」——死了不知道为什么死。
  // 这里零新采集，只把已有字段拼成一句话同时给日志与 toast。
  const recap = state.diagnostics.deaths[state.diagnostics.deaths.length - 1];
  const cause = [
    recap.killer,
    recap.bossHpPct != null && `首领 ${recap.bossHpPct}%`,
    recap.poison && `毒 ${recap.poison} 层`,
    recap.underfoot && "脚下危险区"
  ]
    .filter(Boolean)
    .join(" · ");
  log(`<b>你在野外倒下</b>（${cause}），已返回${activeMap().name}安全营地；当前关卡进度保留。`, "warn");
  // 0.11.278：复活提示补一句「照做就行」的极短解法（中毒 → 备解毒药）。
  // 文案在懒包 death-cause.js（标题期已随 HUD 面板预取，死亡时几乎不额外等待）；
  // 拉不到就退化成原来的提示，绝不拖慢死亡反馈——日志行已经同步写出。
  // 0.11.285：toast 前缀收短、并去掉「首领 xx%」——横屏手机的 toast 是 `white-space: nowrap` + 省略号，
  // 文案一长，被裁掉的正是末尾那句最该看的出口建议（0.11.289 起是「按 F 买药」）。完整死因仍原样进日志行。
  const brief = [recap.killer, recap.poison && `毒 ${recap.poison} 层`, recap.underfoot && "脚下危险区"].filter(Boolean).join(" · ");
  const head = `已复活：${brief}`;
  // 第 2 参插队：复活提示要立刻顶掉队列里的旧提示（进层/继续游戏等）。
  const revive = (tip) => showToast(tip ? `${head} · ${tip}` : head, true);
  // 0.11.288：预算按**整条 toast**算——怪名长（「裂碑领主·反伤」）时前缀自己就吃掉一截，后缀要知道还剩多少字，
  // 否则又回到「靠省略号裁掉动作」的老路；分隔符 ` · ` 的 3 字也计入。
  // 0.11.295：第 5 参传当前地图——买不起药时文案要报「还差几只」（单只金币来自本图怪表）。
  // 0.11.447：复活同样走静默 loadMap，深层「限带」会把药水削掉（例如层内买到 7 瓶、上限 3 瓶），
  // 而复活提示只说死因，玩家只看到药水无声变少。这里把削瓶结论拼进复活提示，与进层/读档同口径。
  // 注：import() 解析至少跨一个宏任务，`then` 里读到的 lastPotionCap 已是下面 loadMap 写下的本层上限。
  const cutNote = () => (lastPotionCap ? `限带 ${lastPotionCap} 瓶（带 ${lastPotionCut} → ${lastPotionCap}）` : "");
  // 0.11.558：复活提示懒包加载期间若重置新档，旧死亡的 toast 不能再弹进新档。
  const s = state;
  void import("./death-cause.js")
    .then((m) => {
      if (state !== s) return;
      const note = cutNote();
      // 削瓶结论要占字数，先扣掉它再决定死因建议能写多长（横屏 toast 会被省略号裁尾）。
      const budget = m.REVIVE_TIP_MAX - head.length - 3 - (note ? note.length + 3 : 0);
      const tip = m.reviveTip(state.diagnostics.deaths, state.player, state.inventory, budget, activeMap());
      revive([tip, note].filter(Boolean).join(" · "));
    })
    .catch(() => {
      if (state === s) revive(cutNote());
    });
  loadMap(mapId, safeSpawn.x, safeSpawn.y, true, true);
  // loadMap 第 5 参 keepBossHp=true（合并自远程 0.4.2 分支）：同图复活保留首领已损失生命。
  // 场景重置完成后回填爆装掉落：装备不会被 autoPickupPass 自动拾取，玩家需跑尸按 F 捡回。
  if (redDrop) redLeftovers.push(redDrop.drop);
  state.drops.push(...redLeftovers);
  // 0.8.52：死亡本身也要落盘。此前只在击杀/升级等事件 persistGame，
  // 死完直接关浏览器会丢死亡数、金币与复活位置，下次读档像没死过。
  persistGame();
}

export function movePlayer(dt) {
  const hero = activeHero();
  const map = activeMap();
  let dx = 0,
    dy = 0;
  if (keys.w || keys.arrowup) dy -= 1;
  if (keys.s || keys.arrowdown) dy += 1;
  if (keys.a || keys.arrowleft) dx -= 1;
  if (keys.d || keys.arrowright) dx += 1;
  if (dx || dy) {
    setMoveTarget(null);
    state.player.autoAttackId = null; // 0.8.47：手动移动优先，撤销自动接近
  }
  // 键盘优先；没有键盘输入时读虚拟摇杆，推力大小按摇杆偏移量缩放（键盘与点击寻路保持全速）。
  let intensity = 1;
  if (!dx && !dy && joystick.active && (joystick.x || joystick.y)) {
    dx = joystick.x;
    dy = joystick.y;
    intensity = Math.min(1, Math.hypot(dx, dy));
    setMoveTarget(null);
    state.player.autoAttackId = null; // 0.8.47：摇杆移动优先，撤销自动接近
  }
  if (!dx && !dy && moveTarget) {
    dx = moveTarget.x - state.player.x;
    dy = moveTarget.y - state.player.y;
    if (Math.hypot(dx, dy) < 8) setMoveTarget(null);
  }
  const length = Math.hypot(dx, dy) || 1;
  if (dx || dy) {
    // 0.6.0 P0 减速（蛛网 / 霜牙 / 冻刃 / 潮刃）：slowTimer 生效期间移速打折。
    const moveFactor = state.player.slowTimer > 0 ? state.player.slowFactor || 1 : 1;
    // 0.10.81：疾行只放大基础移速；减速仍按乘法叠加，避免祝福把控制效果吃掉。
    const speed = hero.speed * abyssStat("moveSpeedMult") * intensity * moveFactor * dt;
    state.player.moving = true;
    state.player.x += (dx / length) * speed;
    state.player.y += (dy / length) * speed;
  }
  state.player.x = clamp(state.player.x, 55, map.width - 55);
  state.player.y = clamp(state.player.y, 55, map.height - 55);
  // 0.8.55：出口不再自动触发。此前玩家走进出口矩形就会被强制换图，
  // 与 HUD“按 T 前往目标出口”的提示冲突，首领区东侧误触后还会导致首领回满。
  // 现在只由 T 键主动换图，避免探索时被意外打断。
}

export function tryTravel(exit) {
  if (pendingTravel && pendingTravel.target === exit.target) return;
  if (isForwardExit(exit) && !mapProgress().completed) {
    const rule = MAP_CLEAR_RULES[state.currentMapId];
    const progress = mapProgress();
    const missing = [];
    if (progress.kills < progress.need) missing.push(`再击败 ${progress.need - progress.kills} 只普通怪物`);
    if (!progress.bossDefeated) missing.push(`击败 ${rule.boss}`);
    const message = `前进出口尚未开启：${missing.join("，")}`;
    logThrottled("travel-locked", 1000, "info", "travel", "blocked", {
      from: state.currentMapId,
      to: exit.target,
      kills: progress.kills,
      need: progress.need,
      bossDefeated: Boolean(progress.bossDefeated)
    });
    showToast(message);
    log(message, "warn");
    state.player.x = exit.x < activeMap().width / 2 ? exit.x + exit.w + 70 : exit.x - 70;
    return;
  }
  const target = MAPS[exit.target];
  if (state.player.level < target.levelMin - 2) {
    // 低等级进入高压图：游戏内确认弹层（替代阻塞主线程的 window.confirm）。
    pendingTravel = exit;
    logInfo("travel", "confirmOpen", {
      from: state.currentMapId,
      to: exit.target,
      level: state.player.level,
      targetLevelMin: target.levelMin
    });
    renderTravelConfirm({ exit, target });
    // 0.11.565：换图确认层是模态对话框，打开期间世界必须暂停（旧版玩家读弹窗时怪还在打人，
    // 按 D / X / 技能也照样生效）。暂停原因单独记 travel，遮罩本身盖住画面，不再叠暂停遮罩。
    setPaused(true, "travel");
    return;
  }
  doTravel(exit, target);
}

// 0.11.301：换图会清空地面掉落（loadMap 里的 `state.drops = []`），此前玩家只有走到新图、
// 想回头捡时才「发现」刚才那件装备没了——掉落是本作最主要的变强来源，静默销毁是最伤的一类损失。
// 只挂在两个「玩家主动换图」的入口（走出口 doTravel / 深层下楼 enterAbyss）：复活（keepBossHp）
// 与读档不是玩家主动放弃，提示只会变成噪音。材料 / 金币袋也计入「件」，它们同样会一起消失。
function warnLeftoverDrops(toast = true) {
  const left = (state.drops || []).length;
  if (!left) return;
  // 一条文案两处用（日志 + toast）：首屏余量只剩几百字节，中文串是按字节算的。
  // 0.11.302：地上有红名倒下的装备时要点明——那件是身上扒下来的，比普通掉落值钱得多。
  const red = (state.drops || []).some((drop) => drop.source === RED_NAME_SOURCE);
  const msg = `换图清空：还有 ${left} 件掉落没捡${red ? "（含倒下的装备）" : ""}`;
  log(msg, "warn");
  // 深层下楼紧跟着要报「深层第 N 层」，同一条 toast 槽位会被它立刻覆盖，那就不抢了（只留日志）。
  if (toast) showToast(msg);
}

function doTravel(exit, target) {
  pendingTravel = null;
  warnLeftoverDrops();
  sfx.travel();
  logInfo("travel", "enter", {
    from: state.currentMapId,
    to: exit.target,
    name: target.name,
    stage: target.stageNumber,
    spawn: { x: Math.round(exit.spawn.x), y: Math.round(exit.spawn.y) }
  });
  log(`通过出口前往 <b>${target.name}</b>……`, "loot");
  loadMap(exit.target, exit.spawn.x, exit.spawn.y);
  // 0.8.40 F1：换图后立即落盘。loadMap() 只 renderAll()，此前全靠 update→advanceGuide 偶然补写，
  // guideStep=99 的老档整图白走（新图内的击杀/掉落也一起丢）。
  persistGame();
}

export function confirmTravel() {
  if (!pendingTravel) return;
  const exit = pendingTravel;
  logInfo("travel", "confirmAccept", { to: exit.target, level: state.player.level });
  // 0.11.560：doTravel 只切图不收确认层；不在这里关掉，遮罩会留在新地图上挡死整屏点击。
  renderTravelConfirm(null);
  // 0.11.565：确认层收起后同步解除 travel 暂停（render-hud.renderTravelConfirm(null) 已立即摘 DOM）。
  setPaused(false);
  doTravel(exit, MAPS[exit.target]);
}

export function cancelTravel() {
  if (!pendingTravel) return;
  const exit = pendingTravel;
  logInfo("travel", "confirmCancel", { to: exit.target });
  pendingTravel = null;
  renderTravelConfirm(null);
  // 0.11.565：同确认路径，收起确认层就解除 travel 暂停，否则取消后世界永远冻住。
  setPaused(false);
  // 把玩家弹回安全方向
  state.player.x = Math.max(60, exit.x - 80);
  showToast("已取消进入");
}

// 0.8.90：深层 5 只任务怪清完后，第六个营位的“巡逻压力”仍会在回响战里追打玩家。
// F109 的 25 次死亡中 10 次死在离首领 462–735px 的 `神魔魔血骑`；F110 旧档同样
// 有大量死亡发生在远离首领的杂兵位。清完任务怪时清掉未召唤的普通杂兵，只保留
// 首领与首领召唤物，让回响战回到“玩家 vs 首领”。
function clearAbyssApproachTrash() {
  let cleared = 0;
  for (const entity of state.entities) {
    if (entity.boss || entity.friendly || entity.npc || entity.summoned) continue;
    // 0.8.90 修正：不能只处理 alive 的杂兵。若第五只任务怪倒下时第六只正处于
    // 死亡倒计时，它的 respawn 仍是 28–45s，回响战中途会原地复活并追打玩家。
    // 这里对所有非首领杂兵统一置死并把 respawn 设为 Infinity，彻底退出本层战斗。
    entity.alive = false;
    entity.hp = entity.maxHp;
    entity.respawn = Infinity;
    cleared += 1;
  }
  if (cleared > 0) log(`清剿完成：${cleared} 只残余杂兵退散，首领战开始。`, "loot");
}

// 0.8.60：深层清层后清空残余。首领的召唤物、远处未死的小怪、地面 Hazard
// 不会随着 bossDefeated 自动消失；玩家停在“本层已通关”的场景里仍会被追打。
function clearAbyssResiduals() {
  for (const entity of state.entities) {
    if (entity.friendly || entity.npc || entity.summoned) continue;
    entity.alive = false;
    entity.hp = entity.maxHp;
    entity.respawn = 0;
  }
  state.hazards = [];
  // 0.8.64：只清怪和地面危险区还不够。F35 实测清层后毒层仍在，玩家在“已通关”
  // 场景里继续每秒掉血并死亡；清层时同步清掉玩家身上的中毒/减速/眩晕节奏。
  clearHostileStatus(state.player);
}

// 火球逐帧追踪目标：进入命中半径后结算伤害并挂灼烧；目标死亡或超时则消失。
function updateFireballs(dt) {
  if (!fx.fireballs?.length) return;
  fx.fireballs = fx.fireballs.filter((ball) => {
    const target = ball.target;
    if (!target?.alive) return false;
    const dx = target.x - ball.x;
    const dy = target.y - ball.y;
    const gap = Math.hypot(dx, dy) || 1;
    const step = 560 * dt;
    if (gap <= step + (Number(target.radius) || 0)) {
      const dealt = resolveDamage(target, ball.mult || 1, ball.name || "火球", ball.kind || "火球", ball.fxKey);
      if (target.alive && dealt > 0) {
        const tick = Math.max(1, Math.round(dealt * 0.08));
        // 0.10.89：普攻火球与炎弹术共用灼烧；刷新时保留更高的每跳伤害，避免后到的低倍率命中把灼烧打弱。
        target.burnDamage = target.burnTimer > 0 ? Math.max(target.burnDamage || 1, tick) : tick;
        target.burnTimer = 3;
        target.burnTick = 1;
      }
      return false;
    }
    ball.x += (dx / gap) * step;
    ball.y += (dy / gap) * step;
    return true;
  });
}

export function updateEntities(dt) {
  const map = activeMap();
  const abyssFloorCleared = map.id.startsWith(ABYSS_MAP_PREFIX) && mapProgress(map.id).completed;
  if (abyssFloorCleared) clearAbyssResiduals();
  // 0.8.53：首领战期间冻结首领周围普通怪的复活计时。
  // 真人试玩清完小怪后，28–45s 的重生周期会在首领战中途重新塞回 1–2 只小怪，
  // 玩家刚把首领打掉一点血又被围死。首领未交战（满血且未仇恨）时不冻结。
  const liveBoss = state.entities.find((entity) => entity.boss && entity.alive);
  const bossFight = Boolean(liveBoss && (liveBoss.aggro || liveBoss.hp < liveBoss.maxHp));
  state.entities.forEach((entity) => {
    entity.hitFlash = Math.max(0, entity.hitFlash - dt);
    entity.attackFlash = Math.max(0, (entity.attackFlash || 0) - dt);
    // 破甲计时对所有可受击目标生效；过期后 computeDamage 自动恢复原防御。
    if (entity.armorBreakTimer > 0) tickArmorBreak(entity, dt);
    // 火球灼烧：每秒跳一次，直接扣血并走正常死亡结算；不触发防御/反伤。
    if (entity.alive && entity.burnTimer > 0) {
      entity.burnTimer -= dt;
      entity.burnTick = (entity.burnTick || 1) - dt;
      if (entity.burnTick <= 0) {
        entity.burnTick += 1;
        const burn = entity.burnDamage || 1;
        entity.hp = Math.max(0, entity.hp - burn);
        entity.hitFlash = 0.12;
        textAt(`${burn}`, entity.x, floatYAboveNameplate(entity, 22), "#f0a35e", 11);
        if (entity.hp <= 0) defeat(entity);
      }
    }
    // 0.10.91：麻痹是硬控，但只冻结行动，不冻结灼烧/破甲这些已有 debuff。
    // 先推进一帧麻痹计时，再决定是否跳过 AI；归零的下一帧恢复正常。
    if (entity.alive && tickParalysis(entity, dt) > 0) {
      entity.moving = false;
      return;
    }
    // 召唤物：骨卫走独立的跟随 / 索敌逻辑，不参与怪物巡逻与复活。
    if (entity.summoned) {
      updateSummon(entity, dt);
      return;
    }
    if (!entity.alive) {
      // boss 召唤物尸体（0.4.4）：无复活周期，跳过 respawn 计时（undefined 递减为 NaN），
      // 由 updateEntities 末尾的过滤统一回收。
      if (entity.summonedMob) return;
      // 0.8.60：深层本层已通关后，残星回响与普通怪都不再重生。
      // 否则玩家停在已清层等按 T 的几十秒里会被重生首领再次击杀，且 HUD 会误报“回响重生”。
      if (map.id.startsWith(ABYSS_MAP_PREFIX) && mapProgress(map.id).completed) {
        entity.respawn = 0;
        return;
      }
      // 0.8.53：首领交战中，首领 260px 内的普通怪尸体不再倒计时复活；
      // 等首领死亡或脱战后自然恢复，避免首领战越打小怪越多。
      if (
        bossFight &&
        !entity.boss &&
        Math.hypot((entity.spawnX ?? entity.x) - liveBoss.x, (entity.spawnY ?? entity.y) - liveBoss.y) < 260
      ) {
        return;
      }
      entity.respawn -= dt;
      if (entity.respawn <= 0) {
        entity.alive = true;
        entity.hp = entity.maxHp;
        // 复活时清空攻击节奏与破甲状态，避免重生立刻抬手或保留旧破甲。
        entity.windup = 0;
        entity.attackCooldown = entity.boss ? 0.8 : rand(1.2, 2.9);
        entity.armorBreakTimer = 0;
        entity.burnTimer = 0;
        entity.paralyzedTimer = 0;
        entity.paralyzedSource = null;
        if (entity.boss) {
          entity.phase = 1;
          entity.specialTimer = map.boss.specialInterval;
          entity.summonTimer = map.boss.summonInterval || 0;
          log(`<b>首领情报</b>：${entity.name} 重新进入场景。`, "warn");
        }
      }
      return;
    }
    if (!entity.boss) updateMonsterAI(entity, dt);
    if (entity.boss) updateBoss(entity, dt);
  });
  // 召唤时限结束的骨卫（summoned）与被击杀的 boss 召唤物（summonedMob，0.4.4）整只移除：
  // 召唤物没有复活语义，留在实体表只会累积尸体（每帧空转 NaN 计算，长 boss 战实体表无界增长）。
  state.entities = state.entities.filter((entity) => entity.alive || !(entity.summoned || entity.summonedMob));
}

// 骨卫 AI（0.3.4）：优先跟随玩家，附近有敌人时自动索敌并按固定冷却出手；
// 伤害复用玩家伤害公式的 40% 倍率，命中反馈与普攻一致。
export function updateSummon(guard, dt) {
  if (!guard.alive) return;
  guard.summonLife -= dt;
  if (guard.summonLife <= 0) {
    guard.alive = false;
    spark(guard.x, guard.y, "#cfd8cf", 12);
    // 双弱两只同时到期，只留一条日志，避免刷屏。
    if (!guard.slot) log("骨卫的召唤时限结束，化作骨尘散去。", "warn");
    return;
  }
  guard.attackCooldown = Math.max(0, (guard.attackCooldown || 0) - dt);
  // 0.10.88：索敌锚点改为玩家，避免双弱远侧骨卫因自身偏移超出 engageRange 而停在原地。
  const foe = pickSummonTarget({ guard, player: state.player, entities: state.entities });
  const anchor = { x: state.player.x + (guard.twin ? (guard.slot ? 42 : -42) : -38), y: state.player.y + (guard.twin ? 34 : 30) };
  const chase = Boolean(foe);
  const moveTo = chase ? foe : anchor;
  const gap = Math.hypot(moveTo.x - guard.x, moveTo.y - guard.y);
  const stopGap = chase ? guard.radius + (foe.radius || 0) + SKILL_RULES.summon.attackGap : 6;
  if (gap > stopGap) {
    const speed = chase ? 180 : 150;
    guard.x += ((moveTo.x - guard.x) / gap) * speed * dt;
    guard.y += ((moveTo.y - guard.y) / gap) * speed * dt;
  }
  const map = activeMap();
  guard.x = clamp(guard.x, 55, map.width - 55);
  guard.y = clamp(guard.y, 55, map.height - 55);
  const reach = guard.radius + (foe?.radius || 0) + SKILL_RULES.summon.attackGap;
  if (foe && distance(guard, foe) <= reach && guard.attackCooldown <= 0) {
    guard.attackCooldown = SKILL_RULES.summon.cooldown;
    guard.attackFlash = 0.18;
    resolveDamage(foe, guard.ratio ?? SKILL_RULES.summon.attackRatio, null, "普通");
  }
}

// 普通怪 / 流浪武者 AI：绕刷新点巡逻 → 靠近玩家进入仇恨追击 → 距离过远脱战回归。
// 追击速度低于玩家移速，保证可以走位拉开；安全区内不触发仇恨。
export function updateMonsterAI(entity, dt) {
  const player = state.player;
  // 0.10.91：麻痹期间不巡逻、不追击；updateEntities 已跳过，这里再兜一层，
  // 保证测试或未来技能直接调用 updateMonsterAI 时也不会出现“麻痹还在走”的假象。
  if (isParalyzed(entity)) {
    entity.moving = false;
    return;
  }
  entity.wander += dt;
  // 0.8.13 净化词缀的内置冷却（6 秒一次，避免每次普攻都驱散玩家的破势）。
  if ((entity.purgeCooldown || 0) > 0) entity.purgeCooldown = Math.max(0, entity.purgeCooldown - dt);
  // 0.6.0 P0 周期护盾（寒甲 / 协议护盾 / 堕神甲）：冷却回满时挂一层吸收盾，
  // 盾值按 maxHp 比例；受击时先扣盾再扣血（见 resolveDamage）。
  const shieldPassive = (entity.abilities?.passives || []).find((p) => p.id === "shieldCycle");
  if (shieldPassive) {
    entity.shieldCooldown = Math.max(0, (entity.shieldCooldown ?? shieldPassive.params.cooldown ?? 8) - dt);
    if (entity.shieldCooldown <= 0 && !entity.shieldValue) {
      entity.shieldValue = Math.round(entity.maxHp * (shieldPassive.params.amount ?? 0.3));
      entity.shieldCooldown = shieldPassive.params.cooldown ?? 8;
      textAt("护盾", entity.x, floatYAboveNameplate(entity, 20), "#78b6ec", 11);
    }
  }
  const sanctuary = nearTown() || nearRestPoint() || nearWaterWell();
  const distToPlayer = distance(entity, player);
  const anchorDistance = Math.hypot(entity.x - entity.spawnX, entity.y - entity.spawnY);
  const canAggro = !entity.npc || entity.hostile;
  const aggroRange = entity.aggroRange || 190;
  if (!entity.aggro && canAggro && !sanctuary && player.invulnerable <= 0 && distToPlayer < aggroRange) entity.aggro = true;
  // 脱战半径同比缩放（340/190≈1.79），避免小仇恨半径的怪一旦锁定就甩不掉。
  if (entity.aggro && (distToPlayer > aggroRange * 1.79 || anchorDistance > 430 || sanctuary)) entity.aggro = false;
  // 0.3.4 攻击前摇：蓄力期间原地不动，玩家可在红色蓄力环收拢前走位躲开（前摇结束落空）。
  if (entity.windup > 0) return;
  let targetX;
  let targetY;
  let speed;
  if (entity.aggro) {
    const dx = player.x - entity.x;
    const dy = player.y - entity.y;
    const length = Math.hypot(dx, dy) || 1;
    const stopAt = Math.max(0, length - 46);
    targetX = entity.x + (dx / length) * stopAt;
    targetY = entity.y + (dy / length) * stopAt;
    speed = 132;
    // 0.8.12 / 0.8.13 追击提速：嗜血被动（玩家残血 +20%）与追猎词缀（常驻 +15%，玩家半血 +30%）。
    // 只有确实带其一时才计算 playerMaxHp()，避免给全场每只怪每帧都跑一遍装备加成。
    const chasePassives = entity.abilities?.passives || [];
    if (chasePassives.some((passive) => passive.id === "enrageLowHp") || hasAffix(entity, "hunt")) {
      const playerHpRatio = player.hp / Math.max(1, playerMaxHp());
      if (chasePassives.some((passive) => passive.id === "enrageLowHp")) speed *= enrageSpeedMultiplier(chasePassives, playerHpRatio);
      speed *= huntSpeedMult(entity, playerHpRatio);
    }
  } else {
    targetX = entity.spawnX + Math.cos(entity.wander * 0.7) * entity.patrolRadius;
    targetY = entity.spawnY + Math.sin(entity.wander * 0.55) * entity.patrolRadius;
    speed = 42;
  }
  const dx = targetX - entity.x;
  const dy = targetY - entity.y;
  const length = Math.hypot(dx, dy);
  // 0.6.0 P1：记住本帧是否在移动，供动作帧选择（walk / idle）。
  entity.moving = length > 4;
  if (length > 4) {
    entity.x += (dx / length) * speed * dt;
    entity.y += (dy / length) * speed * dt;
  }
  const map = activeMap();
  entity.x = clamp(entity.x, 55, map.width - 55);
  entity.y = clamp(entity.y, 55, map.height - 55);
}

export function updateBoss(boss, dt) {
  const map = activeMap();
  // 0.10.91：麻痹期间首领的召唤与地面技能计时一起冻结；阶段判定等醒来再推进。
  if (isParalyzed(boss)) {
    boss.moving = false;
    return;
  }
  // 0.11.254：moving 每帧先复位，只有追击段真的迈步才置 true。旧写法只在追击分支里复位，
  // 档位不追击（或调试开关关掉）时会残留上一帧/上一档的 true，HUD 提示与后续判定都会被骗。
  boss.moving = false;
  const hpRatio = boss.hp / boss.maxHp;
  const def = map.boss;
  // 0.11.19 首领追击（仅 ?chaseRate 打开时执行）：与普攻判定同源算 reach，
  // 走到 reach 的 92% 处停住 —— 既进得了自己的攻击范围，又不会和玩家重叠。
  // 0.11.209：追击倍率 = 调试开关 ?chaseRate（优先）或档位规则（灰烬档 F51+ 1.15，进图时算好）。
  const chaseMult = BOSS_CHASE || state.chaseRate || 0;
  if (chaseMult > 0 && boss.alive && state.player && state.player.hp > 0) {
    const chaseStop = bossReachFor(boss, hpRatio) * 0.92;
    const cdx = state.player.x - boss.x;
    const cdy = state.player.y - boss.y;
    const clen = Math.hypot(cdx, cdy) || 1;
    if (clen > chaseStop) {
      const stepDist = Math.min(activeHero().speed * chaseMult * dt, clen - chaseStop);
      boss.x = clamp(boss.x + (cdx / clen) * stepDist, 55, map.width - 55);
      boss.y = clamp(boss.y + (cdy / clen) * stepDist, 55, map.height - 55);
      boss.moving = true;
    }
  }
  let newPhase = 1;
  if (def.phases >= 3) {
    newPhase = hpRatio > def.phase1Trigger ? 1 : hpRatio > def.phase2Trigger ? 2 : 3;
  } else if (def.phases === 2) {
    newPhase = hpRatio > def.phase1Trigger ? 1 : 2;
  }
  if (newPhase !== boss.phase) {
    boss.phase = newPhase;
    sfx.phase();
    const phaseName =
      def.phases >= 3
        ? newPhase === 2
          ? "地裂逼迫移动"
          : "吞噬技能书幻影"
        : map.id === "pine_forest"
          ? "落木狂暴"
          : map.id === "red_sand_desert"
            ? "水井净化"
            : "狂暴";
    log(`<b>${boss.name}</b> 进入阶段 ${newPhase}：${phaseName}。`, "warn");
    // 0.8.6 诊断日志：阶段切换是难度突变点（特殊技能从此刻开始），记下触发时的血量比例，
    // 便于把「死亡集中在二阶段」与「阶段触发太早」区分开。
    if (TEST_MODE) console.info(`[boss] ${boss.id} phase=${newPhase} hpRatio=${Math.round(hpRatio * 100)}%`);
    logInfo("boss", "phase", {
      boss: boss.id,
      name: boss.name,
      phase: newPhase,
      hpRatio: Math.round(hpRatio * 100),
      specialInterval: def.specialInterval,
      hazardMult: map.difficulty?.hazardMult || 1,
      attackMult: map.difficulty?.attackMult || 1
    });
    showToast(`${boss.name} 阶段 ${newPhase}：${phaseName}`);
    spark(boss.x, boss.y, "#e7b36b", 24);
    // 0.4.6 换阶段震屏 + 红色炸点，增强 Boss 战气势
    fx.shake = 0.32;
    fx.shakePower = 6;
    spark(boss.x, boss.y, "#f16d66", 36);
  }
  // 召唤腐工（坑道尸皇阶段1）
  if (def.summonMob !== undefined && boss.phase === 1) {
    boss.summonTimer -= dt;
    if (boss.summonTimer <= 0) {
      boss.summonTimer = def.summonInterval;
      const aliveMobs = state.entities.filter((e) => e.alive && !e.boss).length;
      if (aliveMobs < def.summonMax + 8) {
        const type = map.monsterTypes[def.summonMob];
        // 0.4.4 修复 P2：召唤实体改用 buildSummonedMob 构造，补齐 spawnX / spawnY /
        // patrolRadius / aggro / morph——旧的内联构造缺这些字段，脱战距离与巡逻坐标
        // 变 NaN（追击永不脱战、未仇恨时原地呆立），死后也永留实体表。
        state.entities.push(
          buildSummonedMob({
            type,
            id: `summon-${Date.now()}-${Math.random()}`,
            x: boss.x + rand(-80, 80),
            y: boss.y + rand(-60, 60),
            level: map.levelMax,
            windupTotal: MONSTER_ATTACK_RULES.normal.windup
          })
        );
        log(`<b>${boss.name}</b> 召唤了一只 ${type.name}。`, "warn");
        logInfo("boss", "summon", {
          boss: boss.id,
          mob: type.name,
          aliveMobs,
          summonMax: def.summonMax,
          bossPhase: boss.phase
        });
        spark(boss.x + 60, boss.y, "#7a5a3a", 8);
      }
    }
  }
  // 危险区技能
  boss.specialTimer -= dt;
  if (boss.specialTimer <= 0 && boss.phase >= 2) {
    boss.specialTimer = Math.max(2, def.specialInterval - boss.phase * 0.8);
    spawnHazard(boss);
  }
  // 0.11.235 深层首领「震地追踪」：玩家停在首领普攻可及距离之外不动时，首领不再干瞪眼。
  // 起因：烬火档不配追击（chaseRate 0），首领 reach≈104 而法师射程 220 / 道士 185，
  // 于是远程职业整场首领战 0 承伤（模拟器 F311–F330 烬火：战 2.1 死/层、法 0.0、道 0.0）。
  // 灰烬档首领本身会追到 reach 的 92% 处，几乎不触发；这条主要补烬火/常规深层。
  // 只在无尽深层生效 —— 百图主线 100 张图的行为一个字节不动。
  const outsideReach = distance(state.player, boss) > bossReachFor(boss, hpRatio);
  if (state.abyssFloor > 0 && boss.alive && state.player.hp > 0 && outsideReach) {
    boss.waveTimer = (boss.waveTimer ?? WAVE_RULES.interval) - dt;
    if (boss.waveTimer <= 0) {
      boss.waveTimer = WAVE_RULES.interval;
      spawnHazard(boss, {
        atPlayer: true,
        damageMult: WAVE_RULES.damageMult,
        radius: WAVE_RULES.radius,
        telegraph: WAVE_RULES.telegraph,
        kind: "wave"
      });
      log(`<b>${boss.name}</b> 震地追踪：站得太远也会被打。`, "warn");
    }
  } else if (boss.waveTimer !== undefined) {
    // 回到可及距离就慢慢泄压，避免「退出去再进来」白嫖重置。
    boss.waveTimer = Math.min(WAVE_RULES.interval, boss.waveTimer + dt * 2);
  }
}

// 0.11.235：首领普攻可及距离（与 updateMonsters 的 reach 同源），震波判定与追击停步都用它。
function bossReachFor(boss, hpRatio = 1) {
  const shape = attackShapeConfig(boss?.abilities?.attack || "normal", {
    hpRatio,
    rageStacks: boss?.rageStacks || 0
  });
  return ((Number(boss?.radius) || 0) + 70) * (shape.rangeMult || 1);
}

// 0.11.235：震地追踪参数（四处同源：live 判定 / 模拟器 / sim-audit / 单测）。
// interval 3.2s = 站桩超过约 3 秒就会挨一发；damageMult 0.35 = 三分之一危险区伤害，
// radius 更大（70）因为它是「追踪落地」，不是随机撒点；telegraph 1.2s 与常规危险区一致，留出走位窗口。
// 0.11.251：damageMult 0.5 → 0.35。归因（烬火 F311–F330，10 种子）：远程死因 79–89% 是震地追踪，
// 法师 0.7 死/层、道士 0.5；降到 0.35 后法师 0.4、道士 0.2，战士 0.3 不变（他在 reach 内，本来不吃震波）。
// 这条的定位是「站桩督战」而不是处决：同名下限 0.25 会让远程比战士还安全（0.1/0.1），过软。
export const WAVE_RULES = Object.freeze({ interval: 3.2, damageMult: 0.35, radius: 70, telegraph: 1.2 });

// opts（0.11.235 震地追踪复用同一条链路）：
//   atPlayer     落点强制压到玩家脚下（等价 sting 的跟脚落点）
//   damageMult   伤害倍率（叠加在 hazardMult / hazardDamageMult 之上，仍走 70% 生命封顶）
//   radius       覆盖落点半径
//   telegraph    覆盖预警时长
//   kind         覆盖形态名（统计/日志用；映射到「远程震波」）
export function spawnHazard(boss, opts = {}) {
  const map = activeMap();
  const def = map.boss;
  const baseRadius = def.specialKind === "logs" ? 50 : def.specialKind === "devour" ? 70 : 55;
  // 0.10.18：单层落点半径覆盖，只给实验层用（缺省走形态默认值）。
  const radius = Number(opts.radius) || Number(def.hazardRadius) || baseRadius;
  // 0.8.3：关卡级危险区修正。第 75 关的「红圈跟脚 + 最短特殊间隔」同时压住战士与法师，
  // 且惩罚的是远程职业「停在射程边缘」的正确打法，因此只降危险区伤害、不动首领本体输出。
  // 手工地图没有 difficulty 字段，缺省为 1。
  const hazardMult = map.difficulty?.hazardMult || 1;
  // 0.10.5：单层危险区伤害倍率，只影响该形态的地面危险区，不影响回响普攻。
  const hazardDamageMult = Number(def.hazardDamageMult) || 1;
  const rawDamage = Math.round(boss.attack * 1.4 * hazardMult * hazardDamageMult * (Number(opts.damageMult) || 1));
  // 0.9.3：危险区伤害随 Boss 攻击逐章抬升，F219 的 sting 单次约 2,005 已高于 1,583 满血，
  // 任何一次命中必死、药水完全失效。所有危险区单次伤害默认封顶为最大生命的 70%：满血可吃一发，
  // 第二发仍会死，保留走位压力，不再出现“无法用操作弥补”的一击墙。
  // 0.10.2：深层 sting 由地图显式挂 50% 上限与 1.8s 预警（DEEP_STING_POLICY），
  // 其他形态/旧层继续走 70% 与 1.2s，避免一次全局改动把所有危险区一起变软。
  const capRatio = Number(def.hazardCapRatio) || 0.7;
  const damage = Math.min(rawDamage, Math.round(playerMaxHp() * capRatio));
  let target;
  if (opts.atPlayer) {
    // 震地追踪：直接压在玩家脚下，但留 telegraph 秒走位窗口。
    target = { x: state.player.x, y: state.player.y };
  } else if (def.specialKind === "logs") {
    // 森林巨猿：在玩家附近随机落木
    target = { x: state.player.x + rand(-100, 100), y: state.player.y + rand(-100, 100) };
  } else if (def.specialKind === "sting") {
    // 沙蝎王：尾刺方向
    target = { x: state.player.x, y: state.player.y };
  } else {
    // 坑道尸皇：地裂/吞噬在前方
    const angle = rand(0, Math.PI * 2);
    target = { x: boss.x + Math.cos(angle) * rand(80, 200), y: boss.y + Math.sin(angle) * rand(80, 200) };
  }
  target.r = radius;
  target.life = Number(opts.telegraph) || Number(def.hazardTelegraph) || 1.2;
  // 0.11.28：预警总时长随危险区一并保存，渲染读数用它，不再假设 1.2 秒。
  target.telegraph = target.life;
  target.snap = false;
  target.fade = 0.5;
  target.damage = damage;
  target.attackerLevel = boss.level;
  // 0.8.6：记录形态，引爆时按形态统计命中与伤害。
  target.kind = opts.kind || def.specialKind || "other";
  // 0.8.88：首领特殊技单独标记，引爆时归入 bossSpecial，不再和普通地面危险区混算。
  target.bossHazard = true;
  state.hazards.push(target);
  state.hazardsSpawned = (state.hazardsSpawned || 0) + 1;
  recordHazard(target.kind, "spawned", 1);
  logDebug("hazard", "spawn", {
    kind: target.kind,
    x: Math.round(target.x),
    y: Math.round(target.y),
    radius,
    damage,
    bossPhase: boss.phase,
    playerDistance: Math.round(distance(state.player, target))
  });
  if (Math.random() < 0.6) log(`<b>${boss.name}</b> 蓄力中：地面危险区即将爆发，离开红圈！`, "warn");
}

// 0.8.80 地图威胁结算：纯计时事件在这里落成实际扣血 / 减速 / 危险区。
// 安全区内不产生伤害，但仍推进计时，离开营地后立即进入节奏。
export function updateThreat(dt) {
  const runtime = state.threat;
  if (!runtime) return;
  const safe = nearTown() || nearWaterWell() || nearRestPoint();
  const events = advanceThreat(runtime, dt, {
    safe,
    maxHp: playerMaxHp(),
    playerX: state.player.x,
    playerY: state.player.y
  });
  for (const event of events) {
    if (event.kind === "heat") {
      const before = state.player.hp;
      state.player.hp = Math.max(1, state.player.hp - capDeepHit(event.amount, playerMaxHp(), state.abyssFloor));
      const actual = Math.max(0, Math.round(before - state.player.hp));
      if (actual > 0) {
        recordDamage("threat-heat", actual, "threat");
        textAt(`-${actual}`, state.player.x, floatYAbovePlayer(6), "#f0a35e", 13);
      }

      continue;
    }
    if (event.kind === "storm") {
      state.hazards.push({
        x: event.x,
        y: event.y,
        r: event.radius,
        damage: event.damage,
        life: 1.2,
        telegraph: 1.2,
        snap: false,
        fade: 0.5,
        attackerLevel: state.player.level,
        kind: "storm"
      });
      state.hazardsSpawned = (state.hazardsSpawned || 0) + 1;
      recordHazard("storm", "spawned", 1);
      textAt("雷暴", event.x, event.y - 20, "#f0d29a", 14);
      logThrottled("threat-storm", 3000, "warn", "threat", "stormSpawn", { x: Math.round(event.x), y: Math.round(event.y) });
      continue;
    }
    if (event.kind === "tide") {
      state.player.slowTimer = Math.max(state.player.slowTimer || 0, event.duration);
      state.player.slowFactor = Math.min(state.player.slowFactor || 1, event.factor);
      textAt("潮汐", state.player.x, floatYAbovePlayer(28), "#6fa8b6", 13);
    }
  }
}

// 生息法阵结算（0.3.4）：站在阵中每秒回 8% 最大生命，离开立即失效，4 秒后自然结束。
function updateHealZones(dt) {
  if (!state?.healZones?.length) return;
  state.healZones = state.healZones.filter((zone) => {
    const result = advanceHealZone({ zone, player: state.player, dt, maxHp: playerMaxHp() });
    if (result.left) {
      log("离开生息法阵，持续回复中断。", "warn");
      showToast("已离开生息法阵");
      return false;
    }
    zone.life = result.life;
    zone.tick = result.tick;
    if (result.heal > 0) {
      const heal = Math.max(
        1,
        Math.round(result.heal * threatHealMultiplier(state.threat, nearTown() || nearWaterWell() || nearRestPoint()))
      );
      state.player.hp = clamp(state.player.hp + heal, 0, playerMaxHp());
      textAt(`+${heal}`, state.player.x, floatYAbovePlayer(6), "#a88ce3", 15);
      spark(state.player.x, state.player.y, "#a88ce3", 5);
    }
    return result.active;
  });
}

export function update(dt) {
  if (!state) return;
  // 0.8.45 暂停：时间完全冻结（怪物、掉落计时、重生计时、药水回复都不推进），
  // 但仍重绘一帧，保证玩家看到的是暂停瞬间的画面而不是黑屏。
  if (pauseState.paused) {
    if (state.player) state.player.moving = false;
    renderAll();
    return;
  }
  const hero = activeHero();
  // 0.11.267：本趟用时（只统计「真在打」的时间——上面暂停分支已 return，挂机分页 rAF 暂停也不涨），
  // 存档随 player 一起落盘；两张庆典卡用它回答「这趟到底花了多久」。
  state.player.playSeconds = (state.player.playSeconds || 0) + dt;
  // 0.6.0 P1：每帧先清移动标记，movePlayer / updateMonsterAI 若发生位移再置 true，
  // 供动作帧（walk / idle）在随后的 renderAll 里正确选择。
  state.player.moving = false;
  autoPickupPass();
  maybeRemindSupply();
  // 新手引导第 1 步：累计位移超过 130px 即视为掌握移动。
  if (state.player.guideStep === 1) {
    state.guideStart ||= { x: state.player.x, y: state.player.y };
    if (Math.hypot(state.player.x - state.guideStart.x, state.player.y - state.guideStart.y) > 130) advanceGuide(2);
  }
  state.player.attackTimer = Math.max(0, state.player.attackTimer - dt);
  state.player.invulnerable = Math.max(0, state.player.invulnerable - dt);
  // 0.11.200 余烬护体冷却：与无敌同一处递减，保证每帧只走一次。
  state.player.emberGuardCd = Math.max(0, (state.player.emberGuardCd || 0) - dt);
  // 0.8.26 主角动作帧状态同步：缓存 maxHp（供 lowhp 判定），并递减格挡/胜利计时。
  state.player.maxHp = Math.max(1, playerMaxHp());
  state.player.guardTimer = Math.max(0, (state.player.guardTimer || 0) - dt);
  state.player.victoryTimer = Math.max(0, (state.player.victoryTimer || 0) - dt);
  // 0.6.0 P0：怪物行为施加的负面状态倒计时（减速 / 药水封锁 / 技能封锁）。
  state.player.castTimer = Math.max(0, (state.player.castTimer || 0) - dt);
  // 0.8.35 施法前摇/后摇：前摇归零时生效（目标复查），后摇只锁起手不锁普攻与移动。
  if ((state.player.castWindup || 0) > 0) {
    state.player.castWindup = Math.max(0, state.player.castWindup - dt);
    if (state.player.castWindup <= 0) finishCastWindup();
  }
  state.player.recovery = Math.max(0, (state.player.recovery || 0) - dt);
  state.player.hitFlash = Math.max(0, (state.player.hitFlash || 0) - dt);
  state.player.slowTimer = Math.max(0, (state.player.slowTimer || 0) - dt);
  state.player.stunTimer = Math.max(0, (state.player.stunTimer || 0) - dt);
  state.player.potionLock = Math.max(0, (state.player.potionLock || 0) - dt);
  state.player.skillLock = Math.max(0, (state.player.skillLock || 0) - dt);
  state.player.blindTimer = Math.max(0, (state.player.blindTimer || 0) - dt);
  // 0.8.13 回响：距离上次施法的秒数只增不减，上限 99 表示「很久以前」。
  state.player.lastSkillAge = Math.min(99, (state.player.lastSkillAge ?? 99) + dt);
  if (state.player.slowTimer <= 0) state.player.slowFactor = 1;
  if (state.player.blindTimer <= 0) state.player.blindMissChance = 0;
  // 全局出手闸门（0.3.4）：任意怪物出手后需等 gate 秒，任何怪才能再次抬手。
  // 这里必须逐帧递减，否则闸门一旦被写入就会永久锁死怪物的攻击。
  state.player.attackGate = Math.max(0, (state.player.attackGate || 0) - dt);
  state.player.cooldowns = state.player.cooldowns.map((cd) => Math.max(0, cd - dt));
  if (state.player.resource < hero.resource)
    state.player.resource = clamp(state.player.resource + hero.resource * 0.008 * dt, 0, hero.resource);
  // 打击感瞬时状态衰减：连击计时、震屏、升级闪光（只影响绘制，不影响战斗数值）。
  const combo = advanceCombo({ count: fx.combo, timer: fx.comboTimer }, dt);
  fx.combo = combo.count;
  fx.comboTimer = combo.timer;
  fx.shake = Math.max(0, fx.shake - dt);
  fx.levelUp = Math.max(0, fx.levelUp - dt);
  // 穿透光束只做视觉衰减，不参与伤害结算。
  if (fx.pierce) {
    fx.pierce.life -= dt;
    if (fx.pierce.life <= 0) fx.pierce = null;
  }
  // 0.8.29 技能特效贴图衰减。
  fx.skillFx = (fx.skillFx || []).filter((item) => (item.life -= dt) > 0);
  movePlayer(dt);
  // 杂货商面板只在城镇内有效：走出城镇范围立即收起（面板内容仍由 renderAll 刷新）。
  if (state.shopOpen && !nearTown()) state.shopOpen = false;
  updateEntities(dt);
  updateFireballs(dt);
  tickAutoAttack(); // 0.8.47：射程外点普攻的自动接近，到此检查是否进入射程
  updateThreat(dt);
  updateHealZones(dt);
  playerDamage(dt);
  state.particles.forEach((particle) => {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 90 * dt;
    particle.life -= dt;
  });
  state.particles = state.particles.filter((particle) => particle.life > 0);
  state.texts.forEach((text) => {
    text.y += text.vy * dt;
    text.life -= dt;
  });
  state.texts = state.texts.filter((text) => text.life > 0);
  gameplayFrame += 1;
  // 0.10.34：换图/进游戏分四帧铺开：
  // 第 1 帧地面+玩家，第 2 帧实体/掉落，第 3 帧特效/飘字/指引+玩家铭牌，
  // 第 4 帧怪物铭牌/提示/连击 HUD，HUD DOM 在第 4 帧后空闲补齐。
  // 4× CPU 下不再把实体、铭牌、DOM 写入和整页重排塞进同一个任务。
  const detail = Math.min(4, gameplayFrame);
  // 桌面端屏幕大、侧栏必须首屏可见（布局回归会数 12 个装备格），不做 HUD 延迟；
  // 只有 ≤760px 的手机端才把 HUD DOM 拆到空闲任务，避免 4× CPU 首屏长任务。
  const deferHud = window.innerWidth <= 760;
  renderAll({
    worldOnly: deferHud && gameplayFrame < 5,
    detail,
    scheduleHud: deferHud && gameplayFrame === 5
  });
}

// reason 落在“盖住画面的弹层”里时不显示暂停覆盖层：设置（0.8.45）与只读面板（0.11.45）。
// 0.11.171：商店打开时也暂停世界（浮层自己盖着画面），同样不弹暂停遮罩。
// 0.11.172：物品详情条同理（它盖住画布下半截，弹暂停遮罩会盖住条本身）。
// 0.11.565：换图确认层（reason=travel）同样由自身盖住画面。
const PAUSE_OVERLAY_SUPPRESSED_REASONS = new Set(["settings", "panel", "shop", "sheet", "travel"]);

// 0.11.174：同一个时刻只认「最上面那一层」为暂停原因。
// 之前只挡住了商店 / 详情条（0.11.171 / 0.11.172），但浮层是可以叠的：商店开着再打开设置，
// setPaused(true,"settings") 因为「已经暂停」直接返回，reason 停在 "shop"——玩家在设置页里
// 看到的提示写着商店、喝药也照旧放行；更要命的是商店的关闭是懒包异步的，它稍后解冻时
// 设置页还盖在画面上，世界就在设置页后面跑起来了（实测 paused=false / settings=true）。
// 这条函数按「越靠上越优先」返回当前真正盖住画面的那一层。
// 0.11.175：input.js 的拒绝提示也改用它（而不是 pauseState.reason）——浮层叠着时
// reason 可能停在下面那一层，提示就会写错「怎么退」。
export function coveredPauseReason() {
  // 0.11.412：深层每 5 层清层必弹「三选一」，它靠点暂停按钮实现暂停（reason=manual）。
  // 面板没有关闭/跳过，玩家此时按 T 只会看到「游戏已暂停：点一下画布或按 Esc」——
  // 那两条退路对这个面板都不成立（Esc 被面板捕获、画布被面板盖住），提示必须改口。
  if (!$("abyssBlessingModal")?.classList.contains("hidden")) return "blessing";
  // 0.11.565：低等级换图确认层也是模态遮罩；它开着时不得被背后弹层或 setPaused(false) 越过解冻。
  if (!$("travelConfirm")?.classList.contains("hidden")) return "travel";
  if (!$("settingsModal")?.classList.contains("hidden")) return "settings";
  if (
    !$("skillModal")?.classList.contains("hidden") ||
    !$("bestiaryModal")?.classList.contains("hidden") ||
    !$("difficultyModal")?.classList.contains("hidden")
  )
    return "panel";
  if (document.body.classList.contains("sheet-open")) return "sheet";
  if (state?.shopOpen && nearTown()) return "shop";
  return "";
}

// 0.8.45 暂停/继续：清空输入残留，避免恢复后角色继续沿暂停前的方向走。
// reason=settings / panel 时暂停覆盖层不显示，因为对应的弹窗本身已经盖住画面。
// 0.11.476：暂停焦点要还回的元素（Esc 暂停 → 遮罩 → Esc 继续 → 回到原按钮）。
let pauseFocusReturn = null;

export function setPaused(paused, reason = "manual") {
  let next = Boolean(paused);
  // 0.11.171 / 0.11.172 / 0.11.174：只要还有浮层盖着画面，就一律不许恢复跑动。
  // 关设置页、按 M 静音、懒包异步关店这类旁路都可能顺手 setPaused(false)，
  // 若不拦住，玩家就在浮层后面白白挨打；reason 同步落到那一层，保证它关掉时有人认领。
  if (!next) {
    const covered = coveredPauseReason();
    if (covered) {
      next = true;
      reason = covered;
    }
  }
  if (next === pauseState.paused) {
    // 已经处于暂停：只有「换了一层」时才更新 reason（例如商店开着再开设置 → 记 settings），
    // 否则关闭面板后没人认领这次暂停，玩家会卡在「面板关了但世界不动」。
    if (next && pauseState.reason !== reason) {
      pauseState.reason = reason;
      const overlayNow = $("pauseOverlay");
      if (overlayNow) overlayNow.classList.toggle("hidden", PAUSE_OVERLAY_SUPPRESSED_REASONS.has(reason));
      logInfo("pause", "reason", { reason });
    }
    return pauseState.paused;
  }
  const previousReason = pauseState.reason;
  pauseState.paused = next;
  pauseState.reason = next ? reason : "";
  if (next) {
    Object.keys(keys).forEach((key) => delete keys[key]);
    joystick.x = 0;
    joystick.y = 0;
    joystick.active = false;
    pointer.down = false;
    setMoveTarget(null);
    if (state?.player) state.player.autoAttackId = null; // 0.8.47：暂停后不再替玩家自动出手
    if (state?.player) state.player.moving = false;
  }
  const overlay = $("pauseOverlay");
  if (overlay) overlay.classList.toggle("hidden", !next || PAUSE_OVERLAY_SUPPRESSED_REASONS.has(reason));
  // 0.11.476：暂停时把焦点交给遮罩。按 Esc 暂停后焦点原本还留在动作键上，
  // 键盘用户要继续就得自己再 Tab 回遮罩；遮罩本身是 tabindex=0 + Enter/空格继续。
  // 只在「遮罩真的显示」且焦点不在它里面时接管（settings/panel/shop/sheet 四类遮罩是暗的，不抢焦点），
  // 恢复时再还回原元素；原元素不在了（面板重渲染）就留在原处。
  if (overlay) {
    const visible = !overlay.classList.contains("hidden");
    if (visible && !overlay.contains(document.activeElement)) {
      pauseFocusReturn = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // 0.11.477：遮罩里补了一颗「继续游戏」按钮，焦点直接给它——遮罩本身是盖住整块画布的
      // 无边框面板，聚焦在它上面看不到焦点环，键盘用户没法确认「现在按 Enter 就是继续」。
      const resume = overlay.querySelector(".pause-resume") || overlay;
      resume.focus({ preventScroll: true });
    } else if (!visible && pauseFocusReturn) {
      const back = pauseFocusReturn;
      pauseFocusReturn = null;
      if (back.isConnected) back.focus({ preventScroll: true });
    }
  }
  // 暂停时动作栏整体禁用，避免玩家点攻击/药水却没有任何反应的“假按钮”。
  document.body.classList.toggle("paused", next);
  const button = $("pauseBtn");
  if (button) {
    button.classList.toggle("active", next);
    button.setAttribute("aria-pressed", String(next));
  }
  logInfo("pause", next ? "paused" : "resumed", { reason: next ? reason : previousReason, frame: frameCount });
  if (!next) {
    // 恢复时重置计时基准，避免把暂停期间的真实时间算成一帧超大 dt。
    lastTime = performance.now();
    // 0.11.45：只读面板（技能/图鉴）开关频繁，恢复时不弹“继续游戏”，免得盖住玩家刚点的按钮。
    // 0.11.171：关店同理——刚买完东西的提示还在队列里，再弹一条“继续游戏”只会盖掉它。
    if (previousReason !== "panel" && previousReason !== "shop" && previousReason !== "sheet" && previousReason !== "travel")
      showToast("继续游戏");
  }
  return pauseState.paused;
}

export function togglePause() {
  // 0.11.171：商店暂停期间点暂停键，语义上是「关店」而不是「解冻」。
  if (pauseState.paused && pauseState.reason === "shop") return closeShop();
  // 0.11.172：详情条暂停期间同理——点暂停键等价于收条，而不是让世界在条后面跑起来。
  if (pauseState.paused && pauseState.reason === "sheet") {
    document.getElementById("itemSheetClose")?.click();
    return pauseState.paused;
  }
  return setPaused(!pauseState.paused, "manual");
}

// 0.10.66：所有存档写入失败都走这里提示，避免自动存档失败时只写日志、玩家毫不知情。
setSaveFailureHandler((issue) => {
  const message =
    issue === "quota"
      ? "保存失败：浏览器存储已满；请点“导出”备份当前进度"
      : issue === "futureVersion"
        ? "存档来自更新版本，已禁止覆盖；请刷新页面或点“重置”开新档"
        : issue === "externalNewer"
          ? "其他标签进度更靠前，已暂停保存"
          : "保存失败：浏览器存储不可用；请点“导出”备份当前进度";
  // 启动阶段绘制层未接管时，fallback toast 会被下一条引导 toast 覆盖；同时写事件日志保底。
  showToast(message);
  log(message, "warn");
});

function autoSaveProgress(mapName) {
  const saved = persistGame();
  logInfo("save", "autosave", { mapName, ok: saved, map: state.currentMapId });
  if (!saved) {
    logWarn("save", "autosaveFailed", { mapName });
    return;
  }
  log(`<b>${mapName}通关进度已自动保存</b>：刷新或任务中断后会从当前地图恢复。`, "loot");
  showToast(`${mapName}已通关并自动保存`);
}

export function saveGame() {
  const saved = persistGame();
  logInfo("save", "manual", { ok: saved, map: state.currentMapId, level: state.player.level });
  if (!saved) {
    logWarn("save", "manualFailed", { map: state.currentMapId });
    return;
  }
  showToast("进度已保存在本机浏览器");
  log("进度已保存：下次打开可继续当前进度。", "loot");
}
// 0.11.31：启动期资源加载失败与「存档损坏」是两件事。
// 旧实现把 loadMaps()/职业包的任何异常都当坏档，提示「已回退到新档」并放出职业卡；
// 玩家一选职业就会把旧档覆盖掉——弱网下动态 import 失败一次，进度就没了。
let assetLoadFailed = false;

async function loadBootAssets(classId) {
  try {
    await Promise.all([ensureCombatPack(), loadMaps(), ensureClassConfig(classId)]);
  } catch (error) {
    assetLoadFailed = true;
    throw error;
  }
}

export async function loadGame() {
  try {
    const restored = readSavedGame();
    if (!restored) {
      // 0.10.37：坏档不再静默回退。给玩家可读提示，同时保留结构化日志供排查。
      const issue = takeSaveReadIssue();
      if (issue === "futureVersion") showToast("存档来自更新版本，已禁止覆盖；请刷新页面或点“重置”开新档");
      else if (issue) {
        console.warn(`[oneknife999] 存档读取失败（${issue}），已回退到新档`);
        showToast("存档读取失败，已回退到新档，请重新选择职业");
      }
      logInfo("save", "loadSkipped", { reason: issue || "noValidSave" });
      return false;
    }
    // 有档才需要战斗规则与地图；首访新玩家在读档这里不会多下任何字节。
    if (typeof performance !== "undefined" && performance.mark) performance.mark("maps_init_start");
    // 0.11.101：读档同样把 deferred CSS 提前到这一步并行拉（旧流程要等首帧后 700ms，读档进来同样一屏裸样式）。
    loadDeferredCss();
    await loadBootAssets(restored.saved?.classId);
    if (typeof performance !== "undefined" && performance.mark) performance.mark("maps_init_end");
    const { saved, migrated, fromVersion } = restored;
    if (restored.backupRecovered) {
      const message = "主存档损坏，已从上一份备份恢复进度";
      showToast(message);
      log(message, "warn");
      logInfo("save", "backupRestored", { fromVersion, level: saved.player?.level ?? null });
    }
    // 0.10.45：读档只加载存档职业的配置，其余职业不进首屏（已随 loadBootAssets 一起加载）。
    setState(createState(saved.classId));
    Object.assign(state.player, saved.player);
    // 0.10.90：旧 v4 档只有 5 项冷却/技能等级；按当前职业槽位补齐到 6（战士/道士仍是 4）。
    const restoredSlots = skillSlotCount();
    state.player.cooldowns = normalizeSkillSlots(state.player.cooldowns, restoredSlots);
    state.player.skillLevels = normalizeSkillSlots(state.player.skillLevels, restoredSlots);
    state.player.previewSkill = null;
    state.player.equipment = saved.equipment || saved.player.equipment || {};
    state.player.skillPoints = saved.player.skillPoints || 0;
    state.player.sin = saved.player.sin || 0;
    state.player.deaths = saved.player.deaths || 0;
    // 旧档 / 未开始引导的档不弹引导（undefined 视为已完成）。
    state.player.guideStep = saved.player.guideStep && saved.player.guideStep < 99 ? saved.player.guideStep : 99;
    // 恢复时规范化背包：合并旧档 / 迁移存档中重复的同名材料（0.3.0 材料堆叠）。
    state.inventory = normalizeInventory(saved.inventory);
    state.mapProgress = saved.mapProgress || {};
    // 0.6.0 P2：恢复终局状态（旧档缺省为常规难度 / 空图鉴 / 未进深层）。
    state.difficulty = saved.difficulty || "normal";
    state.bestiary = saved.bestiary || {};
    state.abyssBest = Math.max(0, Math.min(9999, Math.floor(Number(saved.abyssBest) || 0)));
    state.abyssFloor = Math.max(0, Math.min(state.abyssBest, Math.floor(Number(saved.abyssFloor) || 0)));
    state.abyssRun = saved.abyssRun || null;
    if (saved.quest && saved.currentMapId && !state.mapProgress[saved.currentMapId]) state.mapProgress[saved.currentMapId] = saved.quest;
    syncCampaignGrowth(true);
    // 0.8.33：深层存档恢复——currentMapId 是 abyss-F{n} 时先注册该层再进（必须在三元判定前
    // 保留原始 id：否则 else 分支已把它覆盖为灰烬村，前缀判断永远不成立——实测回归 9 踩坑）。
    // 层数不得超过存档记录的 abyssFloor，防篡改跳层。
    let startMap = "ash_outskirts";
    if (saved.currentMapId && (MAPS[saved.currentMapId] || saved.currentMapId.startsWith(ABYSS_MAP_PREFIX))) {
      startMap = saved.currentMapId;
      if (!MAPS[startMap]) {
        const floor = abyssFloorFromId(startMap);
        if (floor >= 1 && floor <= (state.abyssFloor || 0)) {
          ensureAbyssMap(floor);
        } else {
          startMap = "ash_outskirts";
          logWarn("save", "abyssRestoreFallback", { floor, abyssFloor: state.abyssFloor || 0 });
        }
      }
    }
    logInfo("save", "loadReady", {
      fromVersion,
      migrated,
      classId: state.classId,
      level: state.player.level,
      map: startMap,
      inventory: state.inventory.length,
      difficulty: state.difficulty,
      clearedMaps: clearedMapCount(state.mapProgress)
    });
    // 0.10.81：停在深层且已有祝福时，先补算数值再进图，保证首帧最大生命/防御就是加成后的值。
    if (startMap.startsWith(ABYSS_MAP_PREFIX) && state.abyssRun?.blessings?.length) await refreshAbyssRunStats();
    loadMap(startMap, state.player.x || 480, state.player.y || 780, true);
    // 0.11.433：读档进深层同样会被「限带」削瓶，而 boot 走的是静默 loadMap（不播层号 toast），
    // 玩家刷新后只会看到药水变少。这里补一条与按 T 下潜同口径的层号提示，把瓶数变化说清。
    if (lastPotionCap && startMap.startsWith(ABYSS_MAP_PREFIX)) {
      showToast(`深层第 ${state.abyssFloor || 0} 层 · 限带 ${lastPotionCap} 瓶（带 ${lastPotionCut} → ${lastPotionCap}）`);
    }
    // 0.10.80：停在深层时立刻落一次盘，确保旧档补出的 run seed 刷新后不重 roll。
    if (startMap.startsWith(ABYSS_MAP_PREFIX)) persistGame();
    // 0.8.43：地面掉落不跨会话保存。若玩家在引导第 3 步刷新，原掉落已消失，
    // 引导会永久卡在“去拾取”。这里在角色附近补一件引导补给，走近自动拾取即完成。
    if (state.player.guideStep === 3 && !state.drops.length) {
      state.drops.push({
        id: `guide-drop-${Date.now()}`,
        name: "回元露",
        kind: "resource_potion",
        slot: "consumable",
        quality: "blue",
        glyph: "露",
        color: "#7fb6d9",
        desc: "拾取后恢复 35% 怒气/法力",
        x: (state.player.x || 480) + 70,
        y: state.player.y || 780,
        source: "引导补给"
      });
      log("引导补给已放在角色附近：走近光柱即可拾取。", "loot");
    }
    $("classModal").classList.add("hidden");
    releaseClassPending();
    if (migrated) {
      persistGame();
      log(`v${fromVersion} 存档已迁移到 v${CURRENT_SAVE_VERSION}：旧档保留，进度继续。`, "loot");
    } else log("已恢复本机进度：服务器规则仍以当前版本为准。", "loot");
    return true;
  } catch (error) {
    if (assetLoadFailed) {
      // 资源没拉下来：存档一个字都不动，交给启动兜底卡让玩家重试。
      logWarn("boot", "assetLoadFailed");
      window.__oneknifeShowBootError?.("资源加载失败，请重试。");
      return false;
    }
    // 存档损坏时回退到职业选择，但要留下诊断线索而不是静默吞掉。
    logError("save", "loadFailed", {
      message: String(error && error.message ? error.message : error),
      stack: String((error && error.stack) || "").slice(0, 400)
    });
    console.warn("[oneknife999] 存档读取失败，已回退到新档：", error);
    return false;
  }
}
// 0.11.480：暂停里点「重置」并二次确认后，这一局已经不存在了，暂停态却还留着——
// 遮罩盖在职业选择页上、`body.paused` 里 Tab 只圈「继续游戏 + 顶栏」，键盘玩家按不到职业卡
// （实测：重置后按 Tab 焦点回到 .pause-resume）。清档前把暂停彻底解除：不播「继续游戏」
// （局都没了，这句话没有意义），也不把焦点还回已经随局消失的 #interactBtn。
function dropPauseForTeardown() {
  // 0.11.481：判据不能只看 pauseState——深层祝福面板这类路径可能先把 body.paused 挂上，
  // 状态与类名一旦不同步，早退就会把遮罩和 paused 留在职业选择页上（探针实测 bodyCls="paused class-pending"）。
  // 所以清理动作无条件执行，只有「本来真的在暂停」时才重置计时基准并写日志。
  const wasPaused = pauseState.paused;
  pauseState.paused = false;
  pauseState.reason = "";
  pauseFocusReturn = null;
  $("pauseOverlay")?.classList.add("hidden");
  const button = $("pauseBtn");
  if (button) {
    button.classList.remove("active");
    button.setAttribute("aria-pressed", "false");
  }
  document.body.classList.remove("paused");
  if (!wasPaused) return;
  lastTime = performance.now();
  logInfo("pause", "teardown", { frame: frameCount });
}

// 0.11.482：「这一局结束」只有这一条路。0.11.480/0.11.481 把清理拆在两处（main 里清暂停、input 里收浮层），
// 谁再加第三个拆局出口（放弃本局 / 换档 / 强制回标题）就容易只抄一半。
// 收的口径按「玩家看得见的东西」列：暂停态与遮罩、盖在画面上的浮层（含由 oneknife:run-reset 收起的物品详情条）、焦点归还目标、
// 键盘捕获态、存档与运行态、职业选择页。
export function endRun(reason = "reset") {
  logWarn("save", "reset", {
    reason,
    map: state?.currentMapId || null,
    classId: state?.classId || null,
    level: state?.player?.level || null
  });
  dropPauseForTeardown();
  keybindCapture.action = null;
  ["settingsModal", "skillModal", "bestiaryModal", "difficultyModal", "abyssBlessingModal"].forEach((id) => $(id)?.classList.add("hidden"));
  $("travelConfirm")?.classList.add("hidden");
  // 0.11.563：商店卡不在模态名单里，renderShopPanel 在 state=null 时又直接 return；
  // 商店开着时顶栏「重置」两段清档回职业页，旧 #shopCard 会以 display:block 留在背后
  // （0.9 透明度的职业弹窗下仍能读到「城镇杂货商 / 买满药水 / 重铸」整列）。拆局时显式收起。
  $("shopCard")?.classList.add("hidden");
  // 0.11.564：画布上的瞬时提示也不在模态名单里。state=null 后 update/renderHud 直接早退，
  // 桌面端清档回职业页时旧引导条「2/3 第二步…」正叠在职业标题上方、首领情报卡也仍透在左上；
  // 两者由 renderGuide/renderBoss 按新局状态显隐，拆局时先显式收起，重开新档会自动恢复。
  $("guideBanner")?.classList.add("hidden");
  $("bossAlert")?.classList.add("hidden");
  pendingTravel = null;
  document.body.classList.remove("sheet-open");
  clearStorage();
  setState(null);
  // 0.11.559：章末横幅是懒包自建节点，拆局时通知它立即收起，避免旧章字幕残留到职业选择/新档。
  // 0.11.561：同一条拆局广播也负责收起物品详情条（按正常关闭流程清 inline display 与 --sheet-h）。
  window.dispatchEvent(new Event("oneknife:run-reset"));
  $("classModal").classList.remove("hidden");
  document.body.classList.add("class-pending");
  renderKeybindPanel();
  // 0.11.480：确认态那句「再点一次『重置』…」还在队列里，排在「已清除」之前——玩家先读到的
  // 是那句旧提示。这条是拆局的收尾语，用前挡播（清空队列），保证它是玩家看到的第一句。
  showToast("旧存档已清除，请选择职业开始新的边境旅程", true);
}

// 保留这个名字：input.js 的两段式确认回调、历史文档都按 resetGame 说事，语义就是「清档回职业页」。
export function resetGame() {
  endRun("reset");
}

export function setupClasses() {
  const root = $("classOptions");
  // 0.10.85：职业卡已是 index.html 静态节点，只补事件；不再保留 innerHTML 重建分支，避免首屏重复一套卡片模板。
  root.querySelectorAll("button.class-option").forEach((button) => {
    if (button.dataset.bound === "1") return;
    button.dataset.bound = "1";
    button.addEventListener("click", () => chooseClass(button.dataset.class));
  });
  // 0.10.25：职业卡已入 DOM 且点击处理器已挂上，这是冷启动「可交互」的准确时刻。
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:interactive");
}

export function usePotion() {
  // 0.11.174：商店开着时世界是冻着的（0.11.171），但「在店里喝药」恰恰是补给的最后一环——
  // 刚买完药就地喝一瓶再看下一步，比「关店 → 按 1 → 再开店」少两次操作，也没有任何风险。
  // 其余暂停层（手动 / 设置 / 面板 / 详情条 / 后台）仍然一律拒绝，避免暂停期偷做战斗动作。
  const shopPotion = pauseState.reason === "shop" && Boolean(state?.shopOpen);
  if (pauseState.paused && !shopPotion) return; // 0.8.45 暂停期间不接任何战斗动作
  if (!state || state.player.potion <= 0) {
    // 0.11.413：深层每层都有自己的补给点（nearTown 对补给点同样成立），只报「用完」等于把玩家
    // 留在「只能硬撑到回城」的误判里；深层就地点明去哪补，一步就能走到。
    showToast((state?.abyssFloor || 0) > 0 ? `生命药水已用完：回本层补给点找杂货商（${keyLabel("pickup")}）` : "生命药水已用完");
    return;
  }
  // 0.6.0 P0 药水封锁（名册封锁）：被封锁期间不能喝药。
  if ((state.player.potionLock || 0) > 0) {
    showToast(`药水回复被封锁（剩余 ${state.player.potionLock.toFixed(1)} 秒）`);
    return;
  }
  const maxHp = playerMaxHp();
  if (state.player.hp >= maxHp) {
    showToast("生命值已满");
    return;
  }
  state.player.potion -= 1;
  if (TEST_MODE) potionsUsed += 1;
  // 0.11.198：灰烬后段每瓶回 23%（potionRules），其余档位 healMult = 1，取整与旧版一致。
  // 0.11.219：这里原来漏传 state.classId，导致 0.11.212 的 healByClass（法师 0.7）从来没生效——
  // 法师线上按 0.23 回药、模拟器按 0.7 回药，两边口径分裂了一个版本。补上第 5 参即恢复设计值。
  const healMult = potionRules(
    state.difficulty,
    clearedMapCount(state.mapProgress),
    state.abyssBest || 0,
    activeMap()?.stageNumber || 0,
    state.classId,
    activeMap()?.abyssFloor || 0
  ).healMult;
  const restore = Math.round(
    maxHp * POTION_HEAL_BASE * healMult * threatPotionMultiplier(state.threat, nearTown() || nearWaterWell() || nearRestPoint())
  );
  const before = state.player.hp;
  state.player.hp = clamp(state.player.hp + restore, 0, maxHp);
  logInfo("item", "potion", {
    hpBefore: Math.round(before),
    hpAfter: Math.round(state.player.hp),
    maxHp,
    restored: Math.round(state.player.hp - before),
    left: state.player.potion
  });
  sfx.potion();
  textAt(`+${restore}`, state.player.x, floatYAbovePlayer(6), "#78b6ec", 15);
  log(`使用生命药水，恢复 ${restore} 点生命。`);
  persistGame();
}

// 0.11.233：法师普攻耗蓝（线上事实源）。0 = 普攻不消耗法力，法力只约束技能。
// 0.11.234：法师此前是**唯一**没有「出手回资源」的职业 —— 战士 +6 怒气/次、道士 +4 符力/次，
// 法师只有 1.92/s 的固定回复，于是深层首领战里技能吞吐只有战士 1/5（F321：法师 117s vs 战士 59s）。
// 这里补成「出手回法力」，与另两职业同构：出手越多 → 资源越多 → 越能放技能，本身随成长自洽，
// 不需要再动「法力上限随等级成长」（那要改 23 处 clamp，收益反而更小：实测上限 ×4 只从 117s 变 115s）。
// 取值实测（F321 首领战 / 灰烬档 F311–F330 平均每层死亡，8 种子）：
//   +0 → 117s / 0.2 死；+2 → 80s / 1.3 死；+3 → 78s / 0.0 死；+4 → 69s / 0.3 死。
// 选 2：既把法师从「深层必超时」拉回可通关（80s，对比战士 59s、道士 65s），
// 又保住灰烬档 1–3 死/层的张力；+4 会让法师成为最难被打死的职业（0.3 死，远低于战士 2.5），与「90 血无甲」定位冲突。
// 这两个常数被 tools/sim-audit.mjs 与 tests/balance-sim.mjs 双向核对，改它必须两边一起改。
const MAGE_BASIC_COST = 0;
const MAGE_HIT_RESOURCE = 2;

// 0.11.153：强化成功率的那一次骰子。生产恒用 Math.random；
// 只有 e2e（TEST_MODE 下的 setEnhanceRoll）能注入定值——否则 +6 起的失败分支
// （70% / 40% / 20%）在自动化里全靠运气，跑几十次也未必覆盖到「失败不降级 + 祝福值」。
let enhanceRollOverride = null;

// 强化当前穿戴的装备（docs/03：+1~+5 必成，失败不降级不销毁，+10 起失败积累祝福值）。
// 0.11.232：实现体迁到商店懒包（shop-ui.js），主包只留转发 —— 首屏预算见底，强化属低频操作。
// e2e 注入的骰子点仍由主包持有（setEnhanceRoll），随调用一起传给懒包，语义不变。
export function enhanceItem(slotKey) {
  return runShopUi("enhanceItem", [slotKey, enhanceRollOverride]);
}

// 拆解背包装备：同强化，0.11.232 迁到商店懒包。
export function salvageItem(itemId) {
  return runShopUi("salvageItem", [itemId]);
}

// 0.11.305：一键拆弱（同样在商店懒包，首屏不背这几十字节的业务逻辑）。
export function salvageWeakItems() {
  return runShopUi("salvageWeakItems", []);
}

// 0.6.0 P2 无尽深层：百图通关后按 T / 走出最终关出口进入。
// 复用地形随机挑一张已有地图（保证布局多样），层数决定怪物与掉落的成长倍率。
// 0.11.416：深层补给点一次性提示的本地标记（与 render-hud-panels 的 CLEAR_FLAG 同套路）。
const DEEP_SUPPLY_FLAG = "oneknife999-deep-supply-seen";
function readDeepSupplySeen() {
  try {
    return localStorage.getItem(DEEP_SUPPLY_FLAG) === "1";
  } catch {
    return true;
  }
}
function writeDeepSupplySeen() {
  try {
    localStorage.setItem(DEEP_SUPPLY_FLAG, "1");
  } catch {
    // 写入失败不重试：提示丢一次比每次进层都弹更轻。
  }
}

// 0.11.418 补给点提示第二段（带节流）：0.11.416 只讲了「第一次进深层」，0.11.417 只在残血时脉冲按钮；
// 但真正要花金币补货的时刻是「药水快见底」——这时多数玩家已经在往下一层走了。
// 每层最多提一次（`supplyRemindFloor`）：同层反复喊会变成刷屏；站在补给点里、或首进层那条还没弹过时不提。
let supplyRemindFloor = 0;
function maybeRemindSupply() {
  if (!state || !state.player) return;
  const floor = Math.max(0, Number(state.abyssFloor) || 0);
  if (!floor || floor === supplyRemindFloor) return;
  const potions = Math.max(0, Number(state.player.potion) || 0);
  // 0.11.428：阈值 2 → 3。机器人实测（F30/300s）BUY_AT=2 时最低血掉到 1%（一层 7 瓶、往返 30 步，
  // 2 瓶只够撑到最后一次往返），提示跟着 2 瓶喊等于「喊的时候已经该往回走了」。提前一瓶喊，
  // 玩家还有一次「打完这波再走」的余量。上限 2 瓶的道士档在 cap 分支里另有文案，不受影响。
  if (potions > 3) return;
  if (!readDeepSupplySeen()) return;
  if (nearTown()) return;
  supplyRemindFloor = floor;
  // 0.11.423：本图有携带上限且已经带满时（烬火道士 2 瓶、法师 4 瓶），叫玩家「去补给点补货」是句假话 ——
  // 0.11.421 起店里到上限就买不动了，玩家跑到补给点只会被告知「本图最多携带 N 瓶」。这里必须换文案。
  const cap = Number.isFinite(state.potionCap) ? state.potionCap : -1;
  if (cap >= 0 && potions >= cap) {
    showToast(`药水只剩 ${potions} 瓶，已到本图上限 ${cap} 瓶：靠祝福与走位撑到下一层再补`);
    return;
  }
  showToast(`药水只剩 ${potions} 瓶：站进补给点按 ${keyLabel("pickup")} 补货（${fmtCount(DEEP_POTION_PRICE)} 金币/瓶）`);
}

export function enterAbyss() {
  if (!state) return;
  const cleared = clearedMapCount(state.mapProgress);
  // 解锁判据与 abyssProgress().unlocked 同源：百图全清（口径注释见 endgame.js）。
  if (cleared < 100) {
    logInfo("abyss", "blocked", { reason: "locked", cleared });
    showToast(`无尽深层需通关百图后解锁（当前 ${cleared}/100）`);
    return;
  }
  // 0.8.33 深层锁层：必须完成本层目标才能继续深入；首领层包含击破回响。
  if ((state.abyssFloor || 0) > 0 && abyssFloorFromId(state.currentMapId) > 0) {
    const currentRule = MAP_CLEAR_RULES[state.currentMapId];
    const currentProgress = state.mapProgress?.[state.currentMapId];
    // 0.8.58：深层 HUD 写的是“完成本层目标后按 T”，但 enterAbyss 原先只锁首领层，
    // 非首领层可以一路按 T 跳过全部普通怪。这里统一按“本层已通关”校验，
    // 与目标卡、区域导航和任务链三处文案保持一致。
    if (!currentProgress?.completed) {
      const bossState = currentProgress?.bossDefeated ? "已击破" : "尚未击破";
      // 0.11.29：0.10.85 换火球时把这段文案改成了「F10 未完成：…」，与 0.8.58 统一的
      // 「第 N 层尚未完成：普通怪 x/y，首领未击破」脱钩，HUD 用「第 N 层」、提示用「F N」两种叫法。
      // 这里改回统一口径，两条深层锁层回归（abyss-hud / abyss-terrain）重新成立。
      showToast(
        `第 ${state.abyssFloor} 层尚未完成：普通怪 ${currentProgress?.kills || 0}/${currentRule?.kills || 5}，${currentRule?.boss || "回响"}${bossState}`
      );
      logInfo("abyss", "gateLocked", {
        reason: "floorIncomplete",
        floor: state.abyssFloor,
        kills: currentProgress?.kills || 0,
        need: currentRule?.kills || 5,
        bossDefeated: Boolean(currentProgress?.bossDefeated)
      });
      return;
    }
  }
  // 0.11.320：落点按「最深那层是否通关」算（endgame.js 的 abyssResumeFloor），不再一律 best+1。
  const floor = abyssResumeFloor(state.abyssBest, state.mapProgress);
  // 0.10.22：F321–F330 实验层封存。这里必须挡住，否则按 T 会直接进默认档的一击墙层。
  if (!canEnterAbyssFloor(floor)) {
    logInfo("abyss", "enterBlocked", { reason: "sealed", floor, max: ABYSS_OPEN_MAX_FLOOR });
    showToast(`${ABYSS_SEALED_LABEL}：深层当前开放到 F${ABYSS_OPEN_MAX_FLOOR}，F${floor} 暂不可进入`);
    return;
  }
  state.abyssFloor = floor;
  state.abyssBest = Math.max(state.abyssBest || 0, floor);
  // 0.11.317：记下「从哪张主线图进的深层」，离开深层时回到那里。
  // 不改存档结构：这张图只在本局内存里用，读档后走 MAP_ORDER 末图的兜底。
  if (!state.currentMapId?.startsWith(ABYSS_MAP_PREFIX)) state.abyssReturnMapId = state.currentMapId;
  // 0.8.33 程序化地形：每层由层数确定性生成（同层同布局、异层不撞图），不再复用百图地形。
  const map = ensureAbyssMap(floor);
  const mapId = map.id;
  const spawn = { x: map.townRect.x + map.townRect.w / 2, y: map.townRect.y + map.townRect.h / 2 };
  logInfo("abyss", "enter", {
    floor,
    mapId,
    best: state.abyssBest,
    bossFloor: isAbyssBossFloor(floor),
    level: state.player.level,
    cleared
  });
  warnLeftoverDrops(false);
  loadMap(mapId, spawn.x, spawn.y, true);
  const bossFloor = isAbyssBossFloor(floor);
  // 0.11.241：进层时把「越深越肥」写明（品质档数 + 战力系数），否则玩家看不到深层的回报。
  const gain = `品质 +${abyssQualityBonus(floor)} 档 · 战力 +${Math.round((abyssDropPowerMult(floor) - 1) * 100)}%`;
  log(
    `<b>深层第 ${floor} 层</b>：${map.name}，${gain}。${bossFloor ? "首领层，击败后深入。" : `清完后点目标卡或按 ${keyLabel("travel")} 深入。`}`,
    "warn"
  );
  // 0.11.327：T 深入走的是静默 loadMap（不播地图名 toast），所以这条「深层第 N 层」是玩家唯一的层号反馈，
  // 必须保留——冷启动/换图进深层时才由 loadMap 那条入场 toast 承担。
  // 0.11.328：若本层入场被削瓶（烬火档深层 3 瓶上限），把原因拼在后面——否则玩家只看到药水无声消失。
  showToast(
    `深层第 ${floor} 层${bossFloor ? " · 首领层" : ""}${lastPotionCap ? ` · 限带 ${lastPotionCap} 瓶（带 ${lastPotionCut} → ${lastPotionCap}）` : ""}`
  );
  // 0.11.416：补给点只有 0.11.413 的「药水见底才指路」，玩家第一次进深层根本不知道层内能买药
  // （实测 F25 那轮 7 瓶/层、药水清零后才被告知）。首次进层补一条一次性提示，用 localStorage 标记，
  // 与 CLEAR_FLAG 同套路：读不到 storage（隐私模式）就当看过，宁可少弹不要每帧重试。
  if (!readDeepSupplySeen()) {
    writeDeepSupplySeen();
    // 0.11.545：药水价统一从 config.js 取，不再写死「72 / 城镇 90」；调价后此处与商店 / 结算自动同步。
    showToast(
      `深层补给点：站进去按 ${keyLabel("pickup")} 开杂货商补药（${fmtCount(DEEP_POTION_PRICE)} 金币/瓶，城镇 ${fmtCount(POTION_PRICE)}）`
    );
  }
  persistGame();
  renderAll();
}

// 0.11.317：离开深层。此前深层是**单向门**：区域导航在深层只写「当前层 / 下一层 / 最深纪录」，
// 深层地图的 rule.exit 是「无出口（按 T 深入）」、exits 为空，T 又必然进下一层——
// 玩家百图通关进深层之后，再也回不到主线（想刷图鉴、想用难度重打百图都没有入口）。
// 这里给一条明确的回头路：层数与祝福清空，最深纪录保留。
export function leaveAbyss() {
  if (!state) return;
  const floor = Math.max(0, Number(state.abyssFloor) || 0);
  if (!floor) return;
  // 0.11.325：本趟行程必须在下面置空之前抓下来——回顾卡要报「叠了哪些祝福」。
  const run = state.abyssRun;
  // 0.11.558：回顾卡按懒包异步弹窗；加载期间若已进入新行程（abyssRun 非空）或重置新档，旧卡不能再盖上来。
  const s = state;
  const best = state.abyssBest || 0;
  const back = MAPS[state.abyssReturnMapId] ? state.abyssReturnMapId : MAP_ORDER[MAP_ORDER.length - 1];
  const target = MAPS[back] || MAPS[MAP_ORDER[0]];
  state.abyssFloor = 0;
  state.abyssRun = null;
  logInfo("abyss", "leave", { floor, best, to: target.id });
  log(`<b>已离开深层</b>：F${floor} 的本趟祝福清空，最深纪录 F${best} 保留。`, "warn");
  void import("./abyss-run-recap.js")
    .then((m) => {
      if (state !== s || state.abyssRun) return;
      return m.showAbyssRunRecap({ run, floor, best });
    })
    .catch(console.error);
  const spawn = { x: target.townRect.x + target.townRect.w / 2, y: target.townRect.y + target.townRect.h / 2 };
  loadMap(target.id, spawn.x, spawn.y, true);
  persistGame();
  renderAll();
}

// 0.6.0 P2 难度切换：百图通关后解锁烬火 / 灰烬，循环切换已解锁档位。
// 切换立即重建场景（怪物数值按新难度生成），玩家沿用当前等级与装备。
// 0.11.178：难度不再「盲点轮转」，改成面板里直接选（`#difficultyModal`）。
// 三档状态、缺口文案、当前档位都在面板里一次写清；本函数只负责「切到指定档」。
export function setDifficulty(tierId) {
  if (!state) return;
  const tier = DIFFICULTY_TIERS.find((item) => item.id === tierId);
  if (!tier) return;
  const cleared = clearedMapCount(state.mapProgress);
  const abyssBest = state.abyssBest || 0;
  if (!difficultyUnlocked(tier, cleared, abyssBest)) {
    const hint = difficultyLockHint(tier, cleared, abyssBest);
    logInfo("difficulty", "blocked", { reason: "locked", tier: tier.id, cleared, abyssBest });
    showToast(`难度需${hint}`);
    return;
  }
  if ((state.difficulty || "normal") === tier.id) {
    // 同一档再点一次不是错误，但也不该重新进图（会把当前地图的战斗重置）。
    showToast(`当前已是「${tier.label}」`);
    return;
  }
  logInfo("difficulty", "switch", {
    from: state.difficulty || "normal",
    to: tier.id,
    cleared,
    unlocked: unlockedDifficulties(cleared, abyssBest).map((item) => item.id)
  });
  state.difficulty = tier.id;
  log(`<b>难度切换</b>：${tier.label} —— ${tier.desc}。`, "warn");
  showToast(`难度已切换为「${tier.label}」`);
  loadMap(state.currentMapId, state.player.x, state.player.y, true);
  persistGame();
  renderAll();
}

// ============ 城镇杂货商与词缀重铸（0.3.5，docs/07 金币消耗出口） ============

// 开 / 关杂货商面板：只在城镇内可用；离开城镇后由 update 自动收起。
// 0.10.46：商店/强化实现移到 shop-ui.js，首次打开商店时才 import。
// 保留同步导出名，input.js 的事件绑定不用改；实际动作在模块加载后执行。
let shopUiPromise = null;
let shopUiModule = null;
// 0.11.166：重试必须换 URL。同一个 URL 的动态 import 失败会被浏览器模块表记住，
// 原样再 import 还是同一个拒绝，重试按钮此前等于摆设（只能刷新页面）。
let shopUiRetrySeq = 0;
function importShopUiChunk() {
  if (!shopUiRetrySeq) return import("./shop-ui.js");
  return import(`./chunks/shop-ui.js?shopRetry=${shopUiRetrySeq}`);
}
function loadShopUi() {
  if (shopUiModule) return Promise.resolve(shopUiModule);
  if (!shopUiPromise) {
    shopUiPromise = importShopUiChunk()
      .then((module) => {
        shopUiModule = module;
        return module;
      })
      .catch((error) => {
        // 0.11.157：懒包拉取失败（冷启动 CDN 抖动 / 弱网）绝不能把失败缓存下来——
        // 之前的写法把 rejected promise 一直留在 shopUiPromise 里，这一局的商店、强化、
        // 技能升级、召唤形态会全部永久失效（线上冒烟「按 F 永远开不了店」就是这个）。
        shopUiPromise = null;
        logWarn("shop", "uiLoadFailed", { message: String(error?.message || error) });
        showToast("界面加载失败：请刷新页面（F5）后重试");
        // 0.11.161：手机没有 F5，给一个可点的重试；成功后提示可以再按 F 开店。
        showLoadRetryBanner("界面加载失败", () => {
          shopUiRetrySeq += 1;
          return loadShopUi().then(() => {
            hideLoadRetryBanner();
            showToast(`界面已恢复：再按 ${keyLabel("pickup")} 开店`);
          });
        });
        throw error;
      });
  }
  return shopUiPromise;
}
function shopContext() {
  return {
    getState: () => state,
    nearTown,
    showToast,
    renderAll,
    logDebug,
    logInfo,
    logWarn,
    log,
    persistGame,
    sfx,
    textAt,
    floatYAbovePlayer,
    activeHero,
    setPaused,
    pauseState
  };
}
function runShopUi(name, args) {
  // 这里吞掉 rejection：调用方（键盘交互）不看返回值，留着会变成 unhandled rejection。
  // 失败原因已在 loadShopUi 的 catch 里记日志 + 提示玩家重试。
  return loadShopUi()
    .then((module) => module[name](shopContext(), ...args))
    .catch((error) => {
      logDebug("shop", "uiCallFailed", { name, message: String(error?.message || error) });
      return null;
    });
}
export function toggleShop() {
  return runShopUi("toggleShop", []);
}
export function closeShop() {
  return runShopUi("closeShop", []);
}
export function buyMarksGood(slotKey) {
  return runShopUi("buyMarksGood", [slotKey]);
}
export function buyGoods(goodId) {
  return runShopUi("buyGoods", [goodId]);
}
export function reforgeEquipped(slotKey) {
  return runShopUi("reforgeEquipped", [slotKey]);
}
export function toggleReforgeLock(slotKey, affixIndex) {
  return runShopUi("toggleReforgeLock", [slotKey, affixIndex]);
}
export function upgradeSkill(index) {
  return runShopUi("upgradeSkill", [index]);
}
// 0.10.86：召唤形态切换与技能升级共用懒加载面板模块，避免首屏新增分支。
export function setSummonRune(rune) {
  return runShopUi("setSummonRune", [rune]);
}

// 0.10.56：存档导入/导出移到 save-io.js，首次点击导出或选择文件时才加载。
// 主入口只保留转发；按钮绑定与调用方仍拿同名函数，语义不变。
let saveIoPromise = null;
// 0.11.166：同商店懒包，重试要换 URL，否则浏览器模块表直接回放上次的失败。
let saveIoRetrySeq = 0;
function importSaveIoChunk() {
  if (!saveIoRetrySeq) return import("./save-io.js");
  return import(`./chunks/save-io.js?saveRetry=${saveIoRetrySeq}`);
}
function loadSaveIo() {
  // 0.11.158：同 0.11.157 的商店懒包——失败清缓存并提示刷新，别把 rejection 缓存一局。
  return (
    saveIoPromise ||
    (saveIoPromise = importSaveIoChunk()
      .then((module) => {
        hideLoadRetryBanner();
        return module;
      })
      .catch((error) => {
        saveIoPromise = null;
        logWarn("save", "ioLoadFailed", { message: String(error?.message || error) });
        showToast("存档界面加载失败：请刷新页面（F5）后重试");
        showLoadRetryBanner("存档界面加载失败", () => {
          saveIoRetrySeq += 1;
          return loadSaveIo().then(() => {
            hideLoadRetryBanner();
            showToast("存档界面已恢复");
          });
        });
        throw error;
      }))
  );
}
export async function exportSave() {
  const module = await loadSaveIo();
  return module.exportSave(persistGame, serializeGame, STORAGE_KEY, CURRENT_SAVE_VERSION, state, showToast, logInfo, logWarn);
}
export async function importSave(file) {
  const module = await loadSaveIo();
  return module.importSave(STORAGE_KEY, CLASSES, migrateSave, sanitizeAbyssRun, showToast, logInfo, logWarn, file);
}

// 0.8.7 帧计数：慢帧告警与日志上下文（每条日志自动带「第几帧」）都依赖它。
let frameCount = 0;
let slowFrameCount = 0;
// 0.10.39：首帧事件必须等绘制层接管后再发，避免延迟 CSS / 状态图抢绘制 chunk 的带宽。
let firstFrameMarked = false;
// 0.10.34：菜单阶段的 rAF 也会让 frameCount 递增，不能用 frameCount===1 判断
// “进入游戏后的首帧”。单独计数，换图时归零，保证每张图的首帧都能走轻量绘制。
let gameplayFrame = 0;

// 0.10.38：首帧前只内联关键 CSS；进游戏面板/弹窗/图鉴样式放到首帧后加载，
// 避免 30KB 非首屏 CSS 在 4G 上与 main.js、职业立绘抢带宽。
// 0.11.101：不再只在「首帧后 700ms」才请求——选职业/读档一开始就并行拉。
// 4G 实测旧节奏点击职业后 ~1.5s 是无样式画面（顶栏裸 logo 325px、动作条 block 撑高、日志原文）；
// 提前到点击时就发请求后，同一档位缩到 ~0.2s（只剩下载尾巴），page_controllable 不涨（966→956ms）。
let deferredCssRequested = false;
function loadDeferredCss() {
  if (deferredCssRequested) return;
  deferredCssRequested = true;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `game-deferred.css?v=${CURRENT_APP_VERSION.slice(-2)}`;
  link.dataset.deferredCss = "1";
  // 延迟 CSS 到达会改变画布布局并清空位图；样式生效后同步尺寸并补一帧，避免空白。
  link.addEventListener("load", () => {
    requestAnimationFrame(() => {
      try {
        syncCanvasSize();
        renderAll();
      } catch (error) {
        console.warn("[boot] deferred css 后重绘失败", error);
      }
    });
  });
  document.head.appendChild(link);
}
// 0.10.38：职业立绘/Logo 等启动图在菜单出现后再下载；状态图标更晚，首帧后下载。
// 这样首屏 HTML 与 main.js 先占满 4G 带宽，图片不再反过来拖慢入口。
function hydrateImages(attribute) {
  for (const img of document.querySelectorAll(`img[${attribute}]`)) {
    if (img.hasAttribute("src")) continue;
    img.src = img.getAttribute(attribute);
    img.removeAttribute(attribute);
  }
}
window.addEventListener(
  "oneknife:boot-ready",
  () => {
    // 0.10.39：手机端职业立绘被 CSS 隐藏，启动阶段下载只会和 main.js / 绘制包抢 4G。
    // 桌面端首屏可见，保持立即加载；手机端推迟到空闲，首帧后再补。
    if (window.matchMedia && window.matchMedia("(min-width: 761px)").matches) {
      hydrateImages("data-boot-src");
    } else if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => hydrateImages("data-boot-src"), { timeout: 2500 });
    } else {
      setTimeout(() => hydrateImages("data-boot-src"), 1200);
    }
  },
  { once: true }
);
window.addEventListener(
  "oneknife:first-frame",
  () => {
    // 0.10.41 首屏加载策略：非关键 CSS 与装饰图都推迟到可操作之后，避免首帧后的
    // 样式重算/图片解码长任务落进移动采样窗口；先保证玩家能走能打。
    // 0.10.41：非关键 CSS 与装饰图都推迟到可操作之后，避免首帧后的样式重算/图片解码
    // 落进移动采样窗口；UI 用例在 enterGame 里等样式表真正可用后再取样。
    const hydrateDecor = () => {
      loadDeferredCss();
      hydrateImages("data-status-src");
      hydrateImages("data-ui-src");
    };
    setTimeout(hydrateDecor, 700);
  },
  { once: true }
);

// 0.11.432：帧内 CPU 工作量环形缓冲（update + render 两部分之和，不含浏览器合成与 vsync 等待）。
// 为什么需要它：无头 Chrome 的 rAF 间隔会被宿主 vsync/合成节流到 100ms 或放开到 100+ fps，
// 用「帧间隔」当性能门禁等于在测宿主调度；玩家真正感知的卡顿来自主线程每帧做了多少活。
// 只在 TEST_MODE 下由 e2e 桥读取，正式包不进任何快照，也没有额外分配（Float32Array 一次性 240 槽）。
const FRAME_WORK = new Float32Array(240);
let frameWorkAt = 0;
let frameWorkCount = 0;
export function frameStats() {
  const n = Math.min(frameWorkCount, FRAME_WORK.length);
  if (!n) return { n: 0, avg: 0, p95: 0, max: 0 };
  const values = Array.from(FRAME_WORK.slice(0, n)).sort((a, b) => a - b);
  const sum = values.reduce((acc, value) => acc + value, 0);
  const pick = (ratio) => values[Math.min(n - 1, Math.floor(n * ratio))];
  return {
    n,
    avg: Math.round((sum / n) * 100) / 100,
    p95: Math.round(pick(0.95) * 100) / 100,
    max: Math.round(values[n - 1] * 100) / 100
  };
}
// e2e 用：清空缓冲，量「接下来这一段」的工作量。
export function frameStatsReset() {
  frameWorkAt = 0;
  frameWorkCount = 0;
}

function frame(timestamp) {
  if (!firstFrameGateOpen) {
    requestAnimationFrame(frame);
    return;
  }
  // 0.10.26：首帧才初始化画布，把布局重排让出主线程；职业卡先可见、可点。
  // 0.10.34：画布尺寸由 ResizeObserver 在布局完成后设置；未就绪时先不画，
  // 避免在首帧 getBoundingClientRect 强制整页重排（4× CPU 下 390–485ms）。
  if (frameCount === 0 && !canvasSized) {
    requestAnimationFrame(frame);
    return;
  }
  if (!firstFrameMarked && isRenderReady()) {
    firstFrameMarked = true;
    if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:first-frame");
    // 0.10.35：首帧完成后再放侧栏，避免 84ms 的侧栏布局并进首帧任务。
    window.dispatchEvent(new Event("oneknife:first-frame"));
  }
  const dt = Math.min((timestamp - lastTime) / 1000 || 0, 0.05);
  lastTime = timestamp;
  frameCount += 1;
  // 单帧超过 100ms（卡顿级）按 1 秒节流记一条 warn，并累计次数；
  // 排查「越玩越卡」时先看 slowFrame 的分布，再对照 update 内的实体数。
  if (dt > 0.1) {
    slowFrameCount += 1;
    logThrottled("slow-frame", 1000, "warn", "perf", "slowFrame", {
      dtMs: Math.round(dt * 1000),
      frame: frameCount,
      slowTotal: slowFrameCount,
      entities: state?.entities?.length ?? 0,
      particles: state?.particles?.length ?? 0,
      drops: state?.drops?.length ?? 0
    });
  }
  const workStart = performance.now();
  update(dt);
  FRAME_WORK[frameWorkAt] = performance.now() - workStart;
  frameWorkAt = (frameWorkAt + 1) % FRAME_WORK.length;
  frameWorkCount += 1;
  requestAnimationFrame(frame);
}
// 0.11.266：e2e 探针桥整体迁到懒包 chunks/e2e-bridge.js（br 后约 1.2KB），主包不再背这块。
// 正式包 TEST_MODE 恒为 false → 永不请求该文件；测试环境在这里顶层 await 完成安装，
// 时序比 boot-ready 更早，98 个用例看到的桥与原先完全一致（无需改用例）。
// 懒包不许 import 主包模块（会拆出共用 chunk，build-bundles 直接红），依赖全部由这里注入；
// 可变绑定用 getter/setter，避免建桥时把 null 捕获进对象。
if (TEST_MODE) {
  const { installE2EBridge } = await import("./e2e-bridge.js");
  installE2EBridge({
    state: () => state,
    travel: () => pendingTravel,
    enhanceRoll: (value) => (enhanceRollOverride = value),
    potions: () => potionsUsed,
    traceEvents,
    spriteCacheStats,
    clearTraceEvents,
    loadMap,
    setPaused,
    pauseState,
    castSkill,
    renderAll,
    normalAttack,
    usePotion,
    mapsLoaded,
    mapsStats,
    loadMaps,
    activeMap,
    mapProgress,
    spriteHeight,
    getCamera,
    getViewScale,
    worldView,
    persistGame,
    doTravel,
    updateEntities,
    checkMapCompletion,
    defeat,
    die,
    advanceGuide,
    spawnDrop,
    applyParalysis,
    enhanceItem,
    salvageItem,
    getViewZoom,
    loadGame,
    loadRender,
    // 0.11.528：仅 e2e——标题页量完会冻结 rAF；页内读档转基线页后用它重启主循环（生产代码不走这里）。
    restartFrame: () => requestAnimationFrame(frame),
    activeHero,
    MAP_CLEAR_RULES,
    playerMaxHp,
    equipmentSlotCount,
    normalizeSkillSlots,
    isParalyzed,
    dumpLogs,
    frameStats,
    frameStatsReset,
    logsText,
    logStats,
    clearLogs,
    loggerConfig,
    configureLogger
  });
} // 0.10.39：index.html 先渲染静态职业卡，用户可能在 main.js 到达前就点选。
// 此时保留静态卡不重建，等 loadGame() 后直接 chooseClass；否则按原流程挂事件。
const pendingClass = window.__oneknifePendingClass;
if (!pendingClass || !CLASSES[pendingClass]) setupClasses();
setupInput();
// 0.11.470/472：浮层焦点陷阱（Tab 循环 + 关闭后焦点复位）下沉懒包——
// 首屏预算余量只剩约 0.6KB，这 0.5KB 只在玩家第一次动手（按下指针或按键）时才下载。
// 装好后如果浮层已经开着（点击进浮层的那一下常发生在加载之前），立即补一次激活。
{
  // 0.11.473：失败兜底。ES 模块的失败记录会被 module map 记住，重试同一个 specifier 只会立刻再抛
  // 同一个错误（`?r=N` 这种查询串在构建后也会被合并回同一个 chunk URL），所以这里不做假重试，
  // 只把失败变成可观测：记一个计数 + 一条 warn。陷阱失效只丢键盘 Tab 循环，游戏本身照常可玩。
  const fail = () => {
    window.__oneknifeLazyFailed = (window.__oneknifeLazyFailed || 0) + 1;
    logWarn("boot", "modal-focus lazy chunk failed", { count: window.__oneknifeLazyFailed });
  };
  const arm = () => {
    window.removeEventListener("pointerdown", arm, true);
    window.removeEventListener("keydown", arm, true);
    void import("./modal-focus.js").then((module) => module.installModalFocus()).catch(fail);
  };
  window.addEventListener("pointerdown", arm, true);
  window.addEventListener("keydown", arm, true);
}
// 0.11.168：能力条高度写入 --actionbar-h，toast 才能贴到能力条上方而不是压在按键上。
// 0.11.303：量高度这件事只在「toast 要定位」时才有意义，而首帧不会有 toast——下沉成懒包
// （源码 1.4KB）。量不到时 CSS 兜底值 88px 仍在，最坏是与能力条贴边，不影响可玩性。
void import("./overlay-metrics.js")
  .then((module) => {
    module.trackActionBarHeight();
    // 0.11.494：顶栏高度 → `--topbar-h`，小屏商店卡从顶栏下方展开（否则顶栏五个按钮被卡片盖住）。
    module.trackTopBarHeight();
    module.trackMapHeaderBand();
  })
  .catch(() => {});
// 0.11.180：四个信息弹窗挂滚动提示；只绑一次监听，面板开合 / 懒渲染 / 尺寸变化都会重算。
// 0.11.239：改走懒包——提示只在弹窗里可见，首帧不需要这 2.6KB；失败时静默（提示缺失不影响可玩性）。
void import("./scroll-hint.js").then((module) => module.initScrollHints()).catch(() => {});
// 0.11.202：目标卡停靠（320×480 / 480×320 等极矮档），旋转或改窗口时自动还原。
// 走懒包：首屏预算只剩 206B，而目标卡只在进入战斗后才可见，菜单期不需要搬家逻辑。
void import("./objective-dock.js").then((module) => module.initObjectiveDock()).catch(() => {});
// 0.10.26：画布尺寸初始化会同步重排整页，放到首帧再做，先让职业卡进入可点击状态。
// 读档 / 选职业会走 loadMap()，那里会补一次 resize，不会带着 0×0 画布进游戏。
window.addEventListener("resize", () => scheduleResize());
// 0.8.7 日志基础设施收尾：上下文注入 → 异常兜底 → 浏览器调试入口 → 启动横幅。
// 顺序很重要：上下文先注入，后续所有日志（包括异常与启动横幅）都会自动带地图/关卡/职业/血量。
setLogContext(() => {
  if (!state) return { boot: true, frame: frameCount };
  return {
    map: state.currentMapId,
    stage: MAP_CLEAR_RULES[state.currentMapId]?.stageNumber ?? null,
    cls: state.classId,
    lv: state.player.level,
    hp: Math.round(state.player.hp),
    maxHp: playerMaxHp(),
    frame: frameCount,
    abyss: state.abyssFloor || 0,
    diff: state.difficulty || "normal"
  };
});
installGlobalErrorHooks();
exposeLogConsole();
logInfo("boot", "ready", {
  version: CURRENT_APP_VERSION,
  testMode: TEST_MODE,
  fastForward: FAST_FORWARD,
  abilities: ABILITIES_ENABLED,
  logLevel: loggerConfig().level,
  logCapacity: loggerConfig().capacity,
  maps: mapsLoaded() ? MAP_ORDER.length : "lazy"
});
// 0.10.24：loadGame 变成 async（有档时才按需拉战斗 chunk），这里用顶层 await 保持顺序。
// 0.10.25 冷启动分段：读档判定完成（新档不拉 chunk），用于区分 localStorage/异步开销。
if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:save-ready");
const resumedSave = await loadGame();
// 0.11.31：资源加载失败时不放职业卡，也不派发 boot-ready——否则启动兜底卡会被收起，
// 玩家仍能在错误提示后面选职业，把原存档覆盖成新档。
const bootBlocked = !resumedSave && assetLoadFailed;
// 0.10.39：有档直接续玩时不会走 chooseClass()，必须在这里显式拉起懒绘制层，
// 否则 0.10.39 的老玩家读档后只有 HUD/实体状态而画布空白（存档回归第 6 条已复现）。
if (resumedSave) loadRender().catch((error) => console.warn("[oneknife999] 绘制层加载失败：", error));
if (!resumedSave && !bootBlocked) {
  if (pendingClass && CLASSES[pendingClass]) {
    // 静态卡已由内联脚本标记 boot:choose-start；这里消费一次，避免刷新后重复选职业。
    window.__oneknifePendingClass = null;
    await chooseClass(pendingClass);
  } else {
    $("classModal").classList.remove("hidden");
    logInfo("boot", "chooseClassPrompt");
  }
}
if (!bootBlocked) {
  requestAnimationFrame(frame);
  // 0.8.36 PWA：移除启动画面（游戏可交互即撤品牌占位）。
  document.getElementById("bootSplash")?.classList.add("hidden");
  // 0.10.37：通知 index.html 的启动兜底收起；若之前因慢网显示过错误卡片，这里会撤回。
  window.__oneknifeGameBooted = true;
  window.dispatchEvent(new Event("oneknife:boot-ready"));
  // 0.10.67：多标签存档守卫放到 boot 后懒加载，不占首屏预算。
  void import("./save-sync.js").then(({ installSaveSync }) => installSaveSync(setBeforeSaveWrite, showToast)).catch(() => {});
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:splash-hidden");
  // 0.8.36 PWA：注册 Service Worker（正式环境才注册；e2e/探针跳过，避免缓存干扰测试断言）。
  // 0.10.29：离线续档回归需在 TEST_MODE 下也注册 SW；只接受显式 ?sw=1，普通 ?e2e=1 仍跳过缓存。
  const forceServiceWorker = TEST_MODE && new URLSearchParams(location.search).get("sw") === "1";
  if ((!TEST_MODE || forceServiceWorker) && "serviceWorker" in navigator && ["https:", "http:"].includes(location.protocol)) {
    navigator.serviceWorker.register(`sw.js?v=${CURRENT_APP_VERSION.slice(-2)}`).catch((error) => {
      console.warn("[oneknife999] SW 注册失败（不影响游戏）：", error);
    });
  }
}
