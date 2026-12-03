import {
  CLASSES,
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
  enhanceQuote,
  effectiveItemPower,
  ENHANCE_RULES,
  SKILL_UPGRADE,
  PK_RULES,
  QUEST_REWARD,
  BASIC_MATERIAL
} from "./config.js";
import { MAPS, MAP_ORDER, MAP_CLEAR_RULES, loadMaps, mapsLoaded, ensureAbyssMap, mapsStats } from "./maps-store.js";
import { campaignGrowth, mapLayoutSignature, pathTurnCount, ABYSS_MAP_PREFIX, abyssFloorFromId, aggroRangeFor } from "./maps-core.js";
import { pathLength } from "./geometry.js";
import { $, clamp, distance, rand } from "./util.js";
import {
  state,
  setState,
  createState,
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
  primaryExit,
  playerMaxHp,
  playerDefense,
  restoreDamagedBoss,
  nearWaterWell,
  nearRestPoint,
  nearTown,
  isRedName,
  setBonuses,
  pauseState,
  fx,
  clearHostileStatus,
  abyssCachePotionGain
} from "./runtime.js";
import { COMBO_RULES, advanceCombo, registerComboKill } from "./feedback.js";
import {
  canvas,
  canvasSized,
  canvasPoint,
  resizeCanvas,
  syncCanvasSize,
  scheduleResize,
  getViewScale,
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
  objectiveView,
  renderTarget,
  renderPlayer,
  renderInventory,
  renderTravelConfirm,
  spriteCacheStats,
  spriteHeight,
  isRenderReady,
  loadRender
} from "./render-lazy.js";
import {
  persistGame,
  readSavedGame,
  takeSaveReadIssue,
  clearStorage,
  sanitizeSavedGame,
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
  MONSTER_ATTACK_RULES
} from "./combat.js";
import {
  SKILL_RULES,
  applyArmorBreak,
  tickArmorBreak,
  pickPierceTargets,
  resolveChargePoint,
  resolveKnockback,
  createBoneGuard,
  buildSummonedMob,
  pickSummonTarget,
  advanceHealZone
} from "./skills.js";
import {
  rollDropItem,
  rollDropCount,
  computePickup,
  computeSiteEffect,
  stackMaterial,
  equipmentSlotCount,
  salvageReward,
  normalizeInventory,
  isEquipmentDrop,
  pickRedNameDrop
} from "./drops.js";
import { buyShopItem, reforgeQuote, reforgeAffix, buyMarksSetItem, MARKS_SET_ID } from "./shop.js";
import {
  resolveDifficulty,
  scaleForDifficulty,
  upgradeQuality,
  recordBestiary,
  unlockedDifficulties,
  DIFFICULTY_TIERS,
  abyssMultipliers,
  capAbyssBossAttack,
  abyssQualityBonus,
  isAbyssBossFloor,
  ABYSS_OPEN_MAX_FLOOR,
  ABYSS_SEALED_LABEL,
  canEnterAbyssFloor,
  abyssProgress,
  abyssEntrySupplyGain,
  shouldDeferAbyssBossVictory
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
import { prefetchNextChapter } from "./asset-packs.js";
import { sfx, unlockAudio } from "./audio.js";
import { setupInput } from "./input.js";
import { keyLabel } from "./keybinds.js";
import {
  logDebug,
  logInfo,
  logWarn,
  logError,
  logThrottled,
  logSample,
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
    logInfo("boot", "combatPackReady", { modules: 3, requests: 0, inlined: true });
  });
  return combatPackPromise;
}

// 《一刀999》入口与主逻辑：地图流程、战斗、掉落、输入、主循环与 E2E 接口。
// 应用版本（与 VERSION 文件同步，供 SW 缓存键使用——发布时随 VERSION 一起更新）。
const CURRENT_APP_VERSION = "0.10.42";
// 0.8.7 构建版本：直接复用应用版本，避免两套版本号在诊断接口里各说各话。
const BUILD_VERSION = CURRENT_APP_VERSION;

// 主循环计时与出口确认的模块内状态
let lastTime = 0;
// 0.8.43：实际喝药次数（只统计成功扣药；与库存净变化分开，供 run-full-playthrough 记录）
let potionsUsed = 0;
let pendingTravel = null;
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
  const difficulty = resolveDifficulty(state?.difficulty, MAP_ORDER.filter((id) => state?.mapProgress?.[id]?.completed).length);
  const abyss = state?.abyssFloor > 0 ? abyssMultipliers(state.abyssFloor) : { hp: 1, attack: 1, exp: 1 };
  // 0.8.13 精英：每张图最多 3 只，位置与词缀由「地图 id + 刷怪点序号」确定性生成，
  // 玩家重进关卡不会看到精英换位（e2e / 探针也能复现）。
  const order = MAP_ORDER.indexOf(map.id) + 1;
  // 先一次性算出所有刷怪点是否精英：概率刷不出来时补一只（每图至少 1 只，最多 3 只），
  // 否则 12% 概率下一张图完全没精英，玩家感知不到这套系统存在。
  const eliteFlags = map.monsterSpawns.map((_, index) =>
    rollElite({
      mapId: map.id,
      index,
      monsterCount: map.monsterSpawns.length,
      order,
      // 0.8.34 深层裂隙层（每 5 层）：精英概率 0.12→0.3 且词缀翻倍（riftFloor 由 buildAbyssMap 标记）。
      forceChance: map.riftFloor ? 0.3 : undefined,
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
  const normalEliteCap = map.exclusiveElite ? ELITE_TUNING.maxPerMap - 1 : ELITE_TUNING.maxPerMap;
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
    const scaled = scaleForDifficulty({ hp: baseType.hp * abyss.hp, attack: baseType.attack * abyss.attack }, difficulty);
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
  const bossScaled = scaleForDifficulty({ hp: b.hp * abyss.hp, attack: b.attack * abyss.attack }, difficulty);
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
    summonTimer: b.summonInterval || 0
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

export function loadMap(mapId, spawnX, spawnY, silent, keepBossHp = false) {
  // 0.10.34：换图后的第一帧只画地面/玩家，实体与铭牌下一帧补齐，避免换图长任务。
  gameplayFrame = 0;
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
  const fromMap = state.currentMapId;
  state.currentMapId = mapId;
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
  state.shopOpen = false;
  state.hoveredEntityId = null;
  // 换图 / 死亡复活时清空瞬时打击反馈，避免连击数与震屏跨场景残留。
  fx.combo = 0;
  fx.comboTimer = 0;
  fx.shake = 0;
  fx.levelUp = 0;
  state.quest = mapProgress(mapId);
  // 0.8.81：深层每层入口一次性补给。必须在写 visitedMaps 之前判断首访；
  // 死亡复活（keepBossHp=true）不会重新领，刷新 / 重进也不重复领。
  const abyssEntryFirstVisit = map.id.startsWith(ABYSS_MAP_PREFIX) && !keepBossHp && !state.player.visitedMaps[mapId];
  state.player.visitedMaps[mapId] = true;
  if (abyssEntryFirstVisit) {
    const supply = abyssEntrySupplyGain(mapId, map.abyssFloor, true);
    if (supply > 0) {
      state.player.potion += supply;
      log(`深层入口补给：生命药水 +${supply}（每层首次进入只发一次，死亡保留）。`, "loot");
    }
  }
  if (!silent) {
    log(`进入 <b>${map.name} · ${map.subtitle}</b>：推荐等级 Lv.${map.levelMin}-${map.levelMax}，${map.dangerLabel}。`, "loot");
    log(`<b>${map.story.chapterTitle} · ${map.story.beatTitle}</b>：${map.story.summary}`, "loot");
    if (map.threat) log(`地图威胁 <b>${map.threat.label}</b>：${map.threat.desc}。`, "warn");
    log(`${map.story.speaker}：${map.story.dialogue}`);
    showToast(`${map.name} · ${map.subtitle}（Lv.${map.levelMin}-${map.levelMax}）`);
    if (map.danger === "danger" || map.danger === "desolate")
      log(`本区为<b style="color:#ee9b91">危险区</b>：实际游戏会按规则结算 PK 爆装，本原型仅作地图切换演示。`, "warn");
    const progress = mapProgress(mapId);
    if (!progress.completed) log(`关卡目标：击败 <b>${progress.need} 只普通怪物</b>并击破<b>${MAP_CLEAR_RULES[mapId].boss}</b>。`, "loot");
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
  prefetchNextChapter(map.chapter);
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
  const revealSide = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => body.classList.remove("class-revealing"));
    });
  };
  if (frameCount > 0) revealSide();
  else window.addEventListener("oneknife:first-frame", revealSide, { once: true });
}
export async function chooseClass(classId) {
  logInfo("boot", "chooseClass", { classId, name: CLASSES[classId]?.name || null });
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:choose-start");
  // 0.10.39：绘制层在选职业后才拉取，不阻塞 main.js / 首图实体创建；加载完成后自动接管画布。
  loadRender().catch(() => {});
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
  showToast("新手引导 1/3：用 WASD / 摇杆移动，走出营地一段距离");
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
    damage: rawDamage,
    critical,
    chargeGain
  } = computeDamage({
    target,
    hero,
    player: state.player,
    multiplier: multiplier * threatDamageMult,
    kind,
    fastForward: FAST_FORWARD,
    setAttack: setBonuses().attack
  });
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
  state.player.charge = clamp(state.player.charge + chargeGain, 0, 100);
  // 近战反伤：只有普通 / 破甲 / 冲锋等近战命中才反噬，远程与范围技能不触发。
  const meleeHit = kind === "普通" || kind === "破甲" || kind === "冲锋";
  const reflected = meleeHit ? reflectDamage(target.abilities?.passives, damage, { invulnerable: state.player.invulnerable }) : 0;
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
  // 0.8.7：玩家输出按 8 次采样记一条，能看出「打不动」是伤害低、被盾吸收，还是被减伤被动吃掉。
  logSample("player-hit", 8, "debug", "combat", "playerHit", {
    target: target.id,
    name: target.name,
    kind,
    damage,
    mitigated: Math.max(0, rawDamage - damage),
    hp: Math.round(target.hp),
    maxHp: Math.round(target.maxHp),
    crit: critical
  });
  if (target.hp <= 0) defeat(target);
  return damage;
}

export function nearestTargets(range, limit = 1) {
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

// 0.8.47：自动接近的落点：只对“点普攻时选中的那只怪”生效，手动走位/换目标立即取消。
export function clearAutoAttack() {
  if (state?.player) state.player.autoAttackId = null;
}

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
  // 0.8.7：普攻的每个「什么都不发生」分支都留痕——否则玩家反馈「攻击没反应」时无从判断。
  if (state.player.attackTimer > 0) {
    logThrottled("attack-cooldown", 400, "debug", "input", "attackBlocked", {
      reason: "cooldown",
      remain: Math.round(state.player.attackTimer * 100) / 100
    });
    return;
  }
  const target = findTarget();
  if (!target) {
    state.player.autoAttackId = null; // 0.8.47：没有目标就撤销自动接近意图
    logThrottled("attack-notarget", 800, "debug", "input", "attackBlocked", { reason: "noTarget", range: hero.range });
    // 0.8.43：不再只弹“附近没有目标”。把最近的敌人距离报出来，玩家才知道该往哪走。
    const nearest = state.entities
      .filter((entity) => entity.alive && !entity.friendly && !entity.npc)
      .sort((a, b) => distance(state.player, a) - distance(state.player, b))[0];
    if (nearest) {
      const dist = Math.round(distance(state.player, nearest));
      showToast(`附近没有可攻击目标：最近的 ${nearest.name} 距离 ${dist}（射程 ${hero.range}），先靠近`);
    } else {
      showToast("附近没有可攻击目标：往东侧主路走，或按 Space 搜索");
    }
    return;
  }
  const targetDist = Math.round(distance(state.player, target));
  if (distance(state.player, target) > hero.range) {
    state.player.targetId = target.id;
    // 0.8.47：点一次普攻 = 走近并在进入射程后自动打一次，不再让玩家反复点。
    // 提示里不再写死点击瞬间的距离，避免角色走到跟前了还残留“距离 289”。
    state.player.autoAttackId = target.id;
    setMoveTarget({ x: target.x, y: target.y });
    logThrottled("attack-outrange", 400, "debug", "input", "attackBlocked", {
      reason: "outOfRange",
      target: target.id,
      dist: targetDist,
      range: hero.range
    });
    return;
  }
  state.player.autoAttackId = null; // 已经在射程内，手动这一下直接打
  const normalAttackCost = state.classId === "mage" ? 8 : 0;
  if (normalAttackCost > 0 && state.player.resource < normalAttackCost) {
    logThrottled("attack-resource", 600, "debug", "input", "attackBlocked", {
      reason: "noResource",
      need: normalAttackCost,
      have: Math.round(state.player.resource)
    });
    showToast(`${hero.resourceName}不足，普攻需要 ${normalAttackCost} 点${hero.resourceName}`);
    return;
  }
  logSample("normal-attack", 12, "debug", "combat", "attack", {
    target: target.id,
    name: target.name,
    dist: Math.round(distance(state.player, target)),
    resource: Math.round(state.player.resource)
  });
  state.player.attackTimer = hero.cooldown;
  state.player.resource = clamp(
    state.player.resource + (state.classId === "warrior" ? 6 : state.classId === "taoist" ? 4 : -normalAttackCost),
    0,
    hero.resource
  );
  resolveDamage(target, 1, "普攻", "普通");
}

// 0.8.35 施法生命周期（docs/02「技能释放生命周期」）：真实玩家起手 → 生效 → 后摇；
// e2e 默认 fastcast（跳过前摇，探针与全部既有回归节奏不变），&realcast=1 测真实链路。
// 起手期是零损承诺：资源未扣、冷却未启；被打断（stun）/目标死亡/失距时取消无损失。
export function castSkill(index) {
  if (pauseState.paused) return; // 0.8.45 暂停期间不接任何战斗动作
  if (!state) return;
  const hero = activeHero();
  const skill = hero.skills[index];
  if (!skill || state.player.cooldowns[index] > 0 || (state.player.skillLock || 0) > 0) return;
  if ((state.player.castWindup || 0) > 0 || (state.player.recovery || 0) > 0) {
    // 前摇/后摇中不能再起手（docs/02：recovery 期间不能施法）。
    logThrottled("cast-busy", 400, "debug", "skill", "castBlocked", { reason: "casting" });
    return;
  }
  if (state.player.resource < skill.cost) return; // 交给结算路径出提示，这里只挡重复起手
  if (CAST_TIMING_ENABLED) {
    const timing = castTiming(skill);
    const needTarget = skill.kind !== "治疗";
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
  if (skill.kind !== "治疗") {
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
export function interruptCast(reason) {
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
    logThrottled(`skill-cd-${index}`, 400, "debug", "skill", "castBlocked", {
      reason: "cooldown",
      skill: skill.name,
      remain: Math.round(state.player.cooldowns[index] * 100) / 100
    });
    return;
  }
  // 0.6.0 P0 技能封锁（镇国符）：被封锁期间不能施法。
  if ((state.player.skillLock || 0) > 0) {
    logThrottled("skill-lock", 600, "debug", "skill", "castBlocked", {
      reason: "skillLock",
      remain: Math.round(state.player.skillLock * 100) / 100
    });
    showToast(`技能被封锁（剩余 ${state.player.skillLock.toFixed(1)} 秒）`);
    return;
  }
  if (state.player.resource < skill.cost) {
    logThrottled(`skill-res-${index}`, 600, "debug", "skill", "castBlocked", {
      reason: "noResource",
      skill: skill.name,
      need: skill.cost,
      have: Math.round(state.player.resource)
    });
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
      `生息法阵展开：${SKILL_RULES.healZone.duration} 秒内站在阵中每秒恢复 ${Math.round(SKILL_RULES.healZone.perSecond * 100)}% 生命，离开即失效。`,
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
    const guard = createBoneGuard({
      player: state.player,
      hero,
      level: state.player.level,
      id: `bone-guard-${Date.now()}`
    });
    state.entities.push(guard);
    state.player.charge = clamp(state.player.charge + 12, 0, 100);
    // 0.8.30：召唤分支不走 resolveDamage，特效在骨卫出生点显式挂载。
    fx.skillFx.push({ key: SKILL_FX[skill.name], x: guard.x, y: guard.y - 14, life: 0.4, total: 0.4 });
    log(
      `骨卫在场景中现身：${SKILL_RULES.summon.duration} 秒内跟随你并自动索敌，按你 ${Math.round(SKILL_RULES.summon.attackRatio * 100)}% 的普攻伤害出手。`,
      "loot"
    );
    showToast(`骨卫已现身：${SKILL_RULES.summon.duration} 秒内自动索敌`);
    renderAll();
    return;
  }
  if (!target) {
    logThrottled("skill-notarget", 800, "debug", "skill", "castBlocked", { reason: "noTarget", skill: skill.name });
    showToast("先锁定一个目标");
    return;
  }
  if (distance(state.player, target) > skill.range) {
    setMoveTarget({ x: target.x, y: target.y });
    logThrottled("skill-outrange", 500, "debug", "skill", "castBlocked", {
      reason: "outOfRange",
      skill: skill.name,
      dist: Math.round(distance(state.player, target)),
      range: skill.range
    });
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
    log(`震地冲：向前突进 ${Math.round(point.travel)} 像素并击退目标，获得 ${SKILL_RULES.charge.invulnerable.toFixed(1)} 秒无敌。`, "loot");
    showToast(`震地冲：突进 ${Math.round(point.travel)}px，击退目标`);
    return;
  }
  // 破甲斩（0.3.4）：命中后目标防御 -15%，持续 4 秒。
  if (skill.kind === "破甲") {
    resolveDamage(target, multiplier, skill.name, skill.kind, SKILL_FX[skill.name]);
    if (target.alive) {
      applyArmorBreak(target);
      log(
        `破甲：<b>${target.name}</b> 防御降低 ${Math.round(SKILL_RULES.armorBreak.defenseRatio * 100)}%，持续 ${SKILL_RULES.armorBreak.duration} 秒。`,
        "loot"
      );
      showToast(`破甲生效：${target.name} 防御 -${Math.round(SKILL_RULES.armorBreak.defenseRatio * 100)}%`);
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
    log(`<b>${skill.name}</b> 穿透命中 ${list.length} 个目标（最多 ${SKILL_RULES.pierce.maxTargets} 个）。`, "loot");
    if (list.length > 1) showToast(`${skill.name} 穿透 ${list.length} 个目标`);
    return;
  }
  if (skill.kind === "范围") {
    nearestTargets(skill.range, 5).forEach((entity) => resolveDamage(entity, multiplier, skill.name, skill.kind, SKILL_FX[skill.name]));
  } else resolveDamage(target, multiplier, skill.name, skill.kind, SKILL_FX[skill.name]);
}

export function oneMoment() {
  if (pauseState.paused) return; // 0.8.45 暂停期间不接任何战斗动作
  if (!state || state.player.charge < 100) {
    logThrottled("onemoment-charge", 800, "debug", "skill", "burstBlocked", {
      reason: "noCharge",
      charge: Math.round(state.player.charge || 0)
    });
    showToast("破势槽未满，先用职业行为积累一刀时刻");
    return;
  }
  const target = findTarget();
  if (!target || distance(state.player, target) > 330) {
    logThrottled("onemoment-target", 800, "debug", "skill", "burstBlocked", {
      reason: "noTarget",
      dist: target ? Math.round(distance(state.player, target)) : null
    });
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
  const cleared = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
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
    `<b>等级提升</b>：击杀经验达到 Lv.${state.player.level}，技能点 +${SKILL_UPGRADE.pointsPerLevel * result.levelsGained}（按 ${keyLabel("skillUpgrade")} 打开技能）。本关最高可到 Lv.${currentLevelCap()}。`,
    "loot"
  );
  showToast(`升级成功：Lv.${state.player.level}（技能点 +${result.levelsGained}，按 ${keyLabel("skillUpgrade")} 打开技能）`);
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
    log(`<b>罪恶值 +${PK_RULES.sinPerKill}</b>：击杀白名武者，当前 ${state.player.sin}${red ? "，已红名" : ""}。`, "warn");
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
  const difficulty = resolveDifficulty(state.difficulty, MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length);
  const abyssExp = state.abyssFloor > 0 ? abyssMultipliers(state.abyssFloor).exp : 1;
  // 0.8.31：精英 expMult 此前从未进入结算，导致 ELITE_TUNING.expMult 成为死配置。
  const eliteExp = target.elite ? ELITE_TUNING.expMult : 1;
  gainExperience(Math.round(reward.expGain * eliteExp * (1 + difficulty.expBonus) * abyssExp));
  state.player.gold += target.gold;
  state.player.totalKills += 1;
  state.player.kills += 1;
  if (!target.boss) state.quest.kills = Math.min(state.quest.need, state.quest.kills + 1);
  state.player.resource = clamp(state.player.resource + hero.resource * reward.resourceGainRatio, 0, hero.resource);
  state.player.charge = clamp(state.player.charge + reward.chargeGain, 0, 100);
  // 0.3.3 连击：3 秒内连续击杀累计连击，每 5 连击额外金币；只加金币不改经验曲线。
  const combo = registerComboKill({ count: fx.combo, timer: fx.comboTimer });
  fx.combo = combo.count;
  fx.comboTimer = combo.timer;
  if (combo.count >= 2) textAt(`${combo.count} 连击`, state.player.x, floatYAbovePlayer(32), "#e7b36b", 13 + Math.min(7, combo.count));
  if (combo.milestone) {
    state.player.gold += combo.bonusGold;
    log(`<b>${combo.count} 连击</b>：额外获得 ${combo.bonusGold} 金币（每 ${COMBO_RULES.bonusEvery} 连击奖励一次）。`, "loot");
  }
  if (target.boss) {
    // 首领倒下给一次更强的震屏，强调里程碑。
    fx.shake = 0.32;
    fx.shakePower = 7;
    state.player.marks += reward.marksGain;
    if (reward.marksGain > 0) {
      log(`<b>首领击破</b>：${target.name} 倒下，个人获得 ${reward.marksGain} 首领印记。`, "loot");
    }
    // 0.8.81：F90 提前击破不置 bossDefeated，也不清空周边小怪。
    // 否则玩家 AOE 先杀回响，系统再把 5 只“击杀数”清掉，B 方案会变成无解。
    if (echoDeferred) {
      state.quest.bossDefeated = false;
      state.quest.bossMarksAwarded = false;
      state.quest.completionAnnounced = false;
      log(`<b>回响提前击破</b>：${target.name} 将在 42 秒后重生；先清完 5 只普通怪，再击破回响才算通关。`, "warn");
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
    log(`${target.name} 被击败，获得 ${reward.expGain} 经验与 ${target.gold} 金币。`);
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
  const dropRolls = guideFirstKill ? Math.max(1, rollDropCount(target)) : rollDropCount(target);
  // 0.8.7：击杀结算写日志——「为什么经验 / 金币没涨」时可直接对照 reward 与难度加成。
  logInfo("combat", "kill", {
    target: target.id,
    name: target.name,
    boss: Boolean(target.boss),
    exp: reward.expGain,
    gold: target.gold,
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
        log(`本层清剿完成：按 T 深入下一层，或挑战守门者${rule.boss}。`, "loot");
      }
    }
    progress.completed = progress.kills >= progress.need && progress.bossDefeated;
    if (progress.completed && !progress.completionAnnounced) {
      progress.completionAnnounced = true;
      const floor = Math.max(0, Number(state.abyssFloor) || 0);
      log(`<b>深层第 ${floor} 层清层</b>：本层已锁定，怪物不再重生；按 T 深入下一层。`, "loot");
      // 0.8.60：每 10 层为首领层，清层时给一次首通里程碑反馈；不做额外经济奖励，避免深层通胀。
      if (floor > 0 && floor % 10 === 0) {
        log(`<b>深层里程碑</b>：第 ${floor} 层首通，最深纪录 ${state.abyssBest || floor} 层。`, "loot");
        showToast(`深层里程碑：第 ${floor} 层首通`);
      }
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
  syncCampaignGrowth();
  log(`<b>剧情揭示</b>：${map.story.reveal}`, "loot");
  if (rule.next) {
    const nextMap = MAPS[rule.next];
    log(
      `<b>${map.name}通关</b>：${QUEST_REWARD.gold} 金币、${QUEST_REWARD.marks} 首领印记已发放。前往${rule.exit}进入<b>${nextMap.name}</b>。`,
      "loot"
    );
    showToast(`${map.name}已通关：前往${rule.exit}进入${nextMap.name}`);
  } else {
    log("<b>百图征途完成</b>：100 张地图与 100 名区域首领全部通关。", "loot");
    showToast("恭喜通关：一刀999 百图征途完成");
    // 0.6.0 P2 无尽深层解锁提示（真正的进入由 enterAbyss 负责，按 T 或点击出口）。
    log("无尽深层已解锁：在最终关按 <b>T</b>（或进入东侧出口）可深入下一层，层数越高怪物越强、掉落越好。", "loot");
  }
  return true;
}

// 掉落生成：物品与随机都来自 drops.js，这里只把结果放进场景并写日志。
export function spawnDrop(source, roll = 0) {
  const map = activeMap();
  const item = rollDropItem({ source, mapDrops: map.drops, commonDrops: COMMON_DROPS, roll });
  // 0.6.0 P2 难度模式：烬火 / 灰烬难度掉落的品质整体提档（docs/03 高品质地面表现随之变化）。
  if (item.quality) {
    const difficulty = resolveDifficulty(state.difficulty, MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length);
    const abyssBonus = state.abyssFloor > 0 ? abyssQualityBonus(state.abyssFloor) : 0;
    item.quality = upgradeQuality(item.quality, difficulty.qualityBonus + abyssBonus);
  }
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
  log(
    `${source.name} 掉落 <b style="color:${item.color}">${item.name}</b>，${isEquipmentDrop(item) ? "靠近后按 F 拾取" : "走近后自动拾取"}。`,
    "loot"
  );
}

// 战术节点激活：效果计算交给 drops.js，这里只负责写回、反馈与存档。
export function activateSitePoint(point) {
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
export function autoPickupPass() {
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
  log(`自动拾取 ${nearby.length} 件消耗品 / 材料 / 货币（装备仍需按 F）。`, "loot");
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
    2: "第一步完成。第二步：靠近怪物按 X 普攻（或点击怪物锁定），击败 1 只。",
    3: "战斗完成。第三步：靠近掉落光柱拾取（消耗品自动拾取，装备按 F）。",
    99: "引导完成：清剿普通怪并击败区域首领，前进出口即开启。"
  };
  if (texts[nextStep]) showToast(texts[nextStep]);
  log(`<b>新手引导${nextStep === 99 ? "完成" : `第 ${nextStep}/3 步`}</b>：${texts[nextStep]}`, "loot");
  persistGame();
  renderAll();
}

export function collectDrops() {
  if (pauseState.paused) return; // 0.8.45 暂停期间不接任何战斗动作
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
      log(`<b>${cache.name}</b>已搜索：生命药水 +${potions}、金币 +${gold}、首领印记 +2。`, "loot");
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
      showToast("篝火：停留即可恢复生命与符力，无需按 F");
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
      log(`<b>${drop.name}</b> 未拾取：装备栏已满（材料不占格），请先穿戴或整理装备。`, "warn");
      return;
    }
    state.drops = state.drops.filter((entry) => entry.id !== drop.id);
    collected += 1;
    if (drop.slot !== "material") equipmentCount += 1;
    sfx.pickup();
    const pickup = computePickup(drop, { player: state.player, hero: activeHero() });
    if (pickup.toInventory) {
      if (drop.slot === "material") {
        // 材料堆叠：同名材料合并 count，基础材料不占满 12 格背包。
        state.inventory = stackMaterial(state.inventory, drop);
        const merged = state.inventory.find((entry) => entry.name === drop.name && entry.slot === "material");
        log(`拾取 <b style="color:${drop.color}">${drop.name}</b> ×${merged?.count || 1}（材料已堆叠）。`, "loot");
      } else {
        state.inventory.push(drop);
        log(`拾取 <b style="color:${drop.color}">${drop.name}</b>，点击背包查看属性。`, "loot");
      }
      return;
    }
    Object.assign(state.player, pickup.patch);
    if (pickup.log.type === "health_potion") log(`拾取 <b style="color:${drop.color}">${drop.name}</b>，生命药水数量 +1。`, "loot");
    else if (pickup.log.type === "resource_potion")
      log(`拾取 <b style="color:${drop.color}">${drop.name}</b>，恢复 ${pickup.log.amount} ${activeHero().resourceName}。`, "loot");
    else if (pickup.log.type === "gold")
      log(`拾取 <b style="color:${drop.color}">${drop.name}</b>，获得 ${pickup.log.amount} 金币。`, "loot");
    else log(`拾取 <b style="color:${drop.color}">${drop.name}</b>，首领印记 +3。`, "loot");
  });
  if (!collected) showToast("背包已满，装备仍保留在地面");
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

export function equipItem(item) {
  if (!item || item.slot === "material") {
    showToast("材料可交易或用于铸魂，暂不能穿戴");
    return;
  }
  const previous = state.player.equipment[item.slot];
  state.player.equipment[item.slot] = item;
  state.inventory = (state.inventory || []).filter((entry) => entry.id !== item.id);
  if (previous) state.inventory.push(previous);
  sfx.pickup();
  log(
    `穿戴 <b style="color:${item.color}">${item.name}</b>，有效战力 ${effectiveItemPower(item)}${item.affixes?.length ? `（含 ${item.affixes.length} 条词缀）` : ""}。`,
    "loot"
  );
  logInfo("equipment", "equip", {
    slot: item.slot,
    item: item.name,
    power: effectiveItemPower(item),
    replaced: previous?.name || null,
    affixes: item.affixes?.length || 0
  });
  showToast(`${item.name} 已装备，死亡掉落资格仍按绑定与区域规则判定`);
  persistGame();
  renderAll();
}

export function syncCampaignGrowth(silent = false) {
  const completedMaps = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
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
    log(`<b>等级提升</b>：百图历练达到 Lv.${growth.level}，当前阶段每 ${growth.mapsPerLevel} 张地图提升一级，技能点 +1。`, "loot");
    logInfo("level", "up", {
      from: previousLevel,
      to: growth.level,
      completedMaps,
      mapsPerLevel: growth.mapsPerLevel,
      skillPoints: state.player.skillPoints
    });
    showToast(`升级成功：Lv.${growth.level}（技能点 +1，按 K 打开技能）`);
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
  // 0.8.7：记录触发后的最终状态（中毒层数 / 减速 / 致盲 / 封锁 / 攻速层），
  // 按 10 次采样，既能看到「被控住」的现场，又不会刷爆缓冲。
  logSample(`passive-${attacker.id}`, 10, "debug", "combat", "passiveHit", {
    attacker: attacker.id,
    passives: passives.map((passive) => passive.id),
    poison: state.player.poison || 0,
    slow: Boolean(state.player.slowTimer > 0),
    blind: Boolean(state.player.blindTimer > 0),
    potionLock: Math.round((state.player.potionLock || 0) * 10) / 10,
    skillLock: Math.round((state.player.skillLock || 0) * 10) / 10,
    rage: attacker.rageStacks || 0
  });
}

// 击退玩家（冲锋 / 击退形态）：沿怪物→玩家方向推开，落地后夹在地图内。
export function pushPlayerAway(attacker, amount) {
  const map = activeMap();
  const dx = state.player.x - attacker.x;
  const dy = state.player.y - attacker.y;
  const len = Math.hypot(dx, dy) || 1;
  state.player.x = clamp(state.player.x + (dx / len) * amount, 55, map.width - 55);
  state.player.y = clamp(state.player.y + (dy / len) * amount, 55, map.height - 55);
}

// 拉近玩家（锁链拖拽形态）：把玩家拉向怪物，保留 40px 间距避免重叠。
export function pullPlayerToward(attacker) {
  const map = activeMap();
  const dx = attacker.x - state.player.x;
  const dy = attacker.y - state.player.y;
  const len = Math.hypot(dx, dy) || 1;
  const travel = Math.max(0, len - 40);
  state.player.x = clamp(state.player.x + (dx / len) * travel, 55, map.width - 55);
  state.player.y = clamp(state.player.y + (dy / len) * travel, 55, map.height - 55);
}

// 冲锋形态的位移：沿怪物→玩家方向前进，夹在地图边界内。
export function dashMonsterToward(attacker, amount) {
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
    const rules = attacker.boss ? MONSTER_ATTACK_RULES.boss : MONSTER_ATTACK_RULES.normal;
    const step = advanceMonsterAttack(
      { windup: attacker.windup, windupTotal: attacker.windupTotal, cooldown: attacker.attackCooldown },
      dt,
      rules
    );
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
        state.player.hp = Math.max(0, state.player.hp - total);
        state.player.hitFlash = 0.2;
        // 0.8.26 受击瞬间叠加短促格挡姿态（guard），与 hitFlash 叠加但不覆盖其优先级。
        state.player.guardTimer = 0.35;
        // 0.8.6：按来源累计承伤，探针据此给出「普通怪 / 首领本体」的占比。
        // 0.8.88：同时写入互斥归因桶，首领普攻与深层杂兵不再共用 monster。
        const damageBucket = attacker.boss ? "bossNormal" : state.abyssFloor > 0 ? "abyssMob" : "normalMob";
        recordDamage("monster", total, damageBucket);
        // 0.8.7：每 5 次怪物命中采样一条，带形态 / 段数 / 承伤前后血量，定位「为什么突然暴毙」。
        logSample("monster-hit", 5, "debug", "combat", "monsterHit", {
          attacker: attacker.id,
          name: attacker.name,
          boss: Boolean(attacker.boss),
          shape: shape.id || attacker.abilities?.attack || "normal",
          damage: total,
          hits,
          hp: Math.round(state.player.hp),
          maxHp: Math.round(playerMax)
        });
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
      // 0.8.7：每 5 次引爆采样一条，带玩家与圈心的距离，命中/落空的现场一目了然。
      logSample("hazard-detonate", 5, "debug", "hazard", "detonate", {
        kind: h.kind || "other",
        radius: h.r,
        damage: h.damage,
        playerDistance: Math.round(distance(state.player, h)),
        invulnerable: state.player.invulnerable > 0
      });
      if (!atSanctuary && state.player.invulnerable <= 0 && distance(state.player, h) < h.r) {
        state.hazardStats.hit += 1;
        const amount = computeIncomingDamage({ attack: h.damage, attackerLevel: h.attackerLevel, defense: playerDefense() });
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
      const amount = state.player.poison * 4;
      state.player.hp = Math.max(0, state.player.hp - amount);
      recordDamage("poison", amount);
      logSample("poison-tick", 6, "debug", "combat", "poisonTick", {
        stacks: state.player.poison,
        amount,
        hp: Math.round(state.player.hp)
      });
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
  if (state.player.hp <= 0) die();
}

export function die() {
  const mapId = state.currentMapId;
  const town = activeMap().townRect;
  const safeSpawn = { x: town.x + town.w / 2, y: town.y + town.h / 2 };
  state.player.deaths = (state.player.deaths || 0) + 1;
  // 0.8.6 死亡上下文诊断：只记录「死亡瞬间玩家看到的世界」，用于回答
  // 「为什么死」——是首领残血阶段的爆发、毒层叠满，还是脚下正好有红圈。
  state.diagnostics ||= createDiagnostics();
  const killerBoss = (state.entities || []).find((entity) => entity.boss && entity.alive);
  const liveHazards = (state.hazards || []).filter((hazard) => !hazard.snap);
  const underfootHazard = liveHazards.find((hazard) => distance(state.player, hazard) < hazard.r);
  state.diagnostics.deaths.push({
    killer: state.player.lastKiller || "未知",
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
  // 0.8.7：死亡上下文同时写日志，dump 时不用再去翻 diagnostics 结构。
  logWarn("death", "player", state.diagnostics.deaths[state.diagnostics.deaths.length - 1]);
  sfx.death();
  // 红名死亡爆装（docs/05：掉落是地面实体，保护期后可拾取；单机原型即跑尸拾回）。
  // 0.4.4 修复 P2：此前 push 进 drops 后被下方 loadMap 的场景重置（state.drops = []）清空，
  // 装备凭空销毁且日志谎称「掉落在倒下位置」。现在先抽件，loadMap 完成后回填到新场景。
  const redDrop = isRedName() ? pickRedNameDrop(state.player.equipment, { x: state.player.x, y: state.player.y }) : null;
  if (redDrop) {
    state.player.equipment[redDrop.slotKey] = null;
    log(`<b>红名死亡爆装</b>：<b style="color:${redDrop.drop.color}">${redDrop.drop.name}</b> 掉落在倒下位置。`, "warn");
  }
  // 复活血量 / 资源 / 免疫 / 毒层 / 目标由 loadMap 统一满额重置（防低血量复活死循环的有意设计，
  // 见 loadMap 内注释），此处不再单独赋值——原先的 55% 血量 / 45% 资源从未生效，属误导性死代码（0.4.4 移除）。
  setMoveTarget(null);
  log(`<b>你在野外倒下</b>，已返回${activeMap().name}安全营地；当前关卡进度保留。`, "warn");
  showToast("已在当前地图安全区复活");
  loadMap(mapId, safeSpawn.x, safeSpawn.y, true, true);
  // loadMap 第 5 参 keepBossHp=true（合并自远程 0.4.2 分支）：同图复活保留首领已损失生命。
  // 场景重置完成后回填爆装掉落：装备不会被 autoPickupPass 自动拾取，玩家需跑尸按 F 捡回。
  if (redDrop) state.drops.push(redDrop.drop);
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
    state.player.moving = true;
    state.player.x += (dx / length) * hero.speed * intensity * moveFactor * dt;
    state.player.y += (dy / length) * hero.speed * intensity * moveFactor * dt;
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
    return;
  }
  doTravel(exit, target);
}

function doTravel(exit, target) {
  pendingTravel = null;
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
  doTravel(exit, MAPS[exit.target]);
}

export function cancelTravel() {
  if (!pendingTravel) return;
  const exit = pendingTravel;
  logInfo("travel", "confirmCancel", { to: exit.target });
  pendingTravel = null;
  renderTravelConfirm(null);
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
    log("骨卫的召唤时限结束，化作骨尘散去。", "warn");
    return;
  }
  guard.attackCooldown = Math.max(0, (guard.attackCooldown || 0) - dt);
  const foe = pickSummonTarget({ guard, entities: state.entities });
  const anchor = { x: state.player.x - 38, y: state.player.y + 30 };
  const chase = foe && distance(state.player, foe) <= SKILL_RULES.summon.engageRange;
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
    resolveDamage(foe, SKILL_RULES.summon.attackRatio, null, "普通");
  }
}

// 普通怪 / 流浪武者 AI：绕刷新点巡逻 → 靠近玩家进入仇恨追击 → 距离过远脱战回归。
// 追击速度低于玩家移速，保证可以走位拉开；安全区内不触发仇恨。
export function updateMonsterAI(entity, dt) {
  const player = state.player;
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
  const hpRatio = boss.hp / boss.maxHp;
  const def = map.boss;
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
}

export function spawnHazard(boss) {
  const map = activeMap();
  const def = map.boss;
  const baseRadius = def.specialKind === "logs" ? 50 : def.specialKind === "devour" ? 70 : 55;
  // 0.10.18：单层落点半径覆盖，只给实验层用（缺省走形态默认值）。
  const radius = Number(def.hazardRadius) || baseRadius;
  // 0.8.3：关卡级危险区修正。第 75 关的「红圈跟脚 + 最短特殊间隔」同时压住战士与法师，
  // 且惩罚的是远程职业「停在射程边缘」的正确打法，因此只降危险区伤害、不动首领本体输出。
  // 手工地图没有 difficulty 字段，缺省为 1。
  const hazardMult = map.difficulty?.hazardMult || 1;
  // 0.10.5：单层危险区伤害倍率，只影响该形态的地面危险区，不影响回响普攻。
  const hazardDamageMult = Number(def.hazardDamageMult) || 1;
  const rawDamage = Math.round(boss.attack * 1.4 * hazardMult * hazardDamageMult);
  // 0.9.3：危险区伤害随 Boss 攻击逐章抬升，F219 的 sting 单次约 2,005 已高于 1,583 满血，
  // 任何一次命中必死、药水完全失效。所有危险区单次伤害默认封顶为最大生命的 70%：满血可吃一发，
  // 第二发仍会死，保留走位压力，不再出现“无法用操作弥补”的一击墙。
  // 0.10.2：深层 sting 由地图显式挂 50% 上限与 1.8s 预警（DEEP_STING_POLICY），
  // 其他形态/旧层继续走 70% 与 1.2s，避免一次全局改动把所有危险区一起变软。
  const capRatio = Number(def.hazardCapRatio) || 0.7;
  const damage = Math.min(rawDamage, Math.round(playerMaxHp() * capRatio));
  let target;
  if (def.specialKind === "logs") {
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
  target.life = Number(def.hazardTelegraph) || 1.2;
  target.snap = false;
  target.fade = 0.5;
  target.damage = damage;
  target.attackerLevel = boss.level;
  // 0.8.6：记录形态，引爆时按形态统计命中与伤害。
  target.kind = def.specialKind || "other";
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
      state.player.hp = Math.max(1, state.player.hp - event.amount);
      const actual = Math.max(0, Math.round(before - state.player.hp));
      if (actual > 0) {
        recordDamage("threat-heat", actual, "threat");
        textAt(`-${actual}`, state.player.x, floatYAbovePlayer(6), "#f0a35e", 13);
      }
      logThrottled("threat-heat", 4000, "debug", "threat", "heatTick", { amount: actual, hp: Math.round(state.player.hp) });
      continue;
    }
    if (event.kind === "storm") {
      state.hazards.push({
        x: event.x,
        y: event.y,
        r: event.radius,
        damage: event.damage,
        life: 1.2,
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
      logThrottled("threat-tide", 3000, "debug", "threat", "tideSlow", { duration: event.duration, factor: event.factor });
    }
  }
}

// 生息法阵结算（0.3.4）：站在阵中每秒回 8% 最大生命，离开立即失效，4 秒后自然结束。
export function updateHealZones(dt) {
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
  // 0.6.0 P1：每帧先清移动标记，movePlayer / updateMonsterAI 若发生位移再置 true，
  // 供动作帧（walk / idle）在随后的 renderAll 里正确选择。
  state.player.moving = false;
  autoPickupPass();
  // 新手引导第 1 步：累计位移超过 130px 即视为掌握移动。
  if (state.player.guideStep === 1) {
    state.guideStart ||= { x: state.player.x, y: state.player.y };
    if (Math.hypot(state.player.x - state.guideStart.x, state.player.y - state.guideStart.y) > 130) advanceGuide(2);
  }
  state.player.attackTimer = Math.max(0, state.player.attackTimer - dt);
  state.player.invulnerable = Math.max(0, state.player.invulnerable - dt);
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

// 0.8.45 暂停/继续：清空输入残留，避免恢复后角色继续沿暂停前的方向走。
// reason=settings 时暂停覆盖层不显示，因为设置弹窗本身已经盖住画面。
export function setPaused(paused, reason = "manual") {
  const next = Boolean(paused);
  if (next === pauseState.paused) return pauseState.paused;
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
  if (overlay) overlay.classList.toggle("hidden", !next || reason === "settings");
  // 暂停时动作栏整体禁用，避免玩家点攻击/药水却没有任何反应的“假按钮”。
  document.body.classList.toggle("paused", next);
  const button = $("pauseBtn");
  if (button) {
    button.classList.toggle("active", next);
    button.setAttribute("aria-pressed", String(next));
  }
  logInfo("pause", next ? "paused" : "resumed", { reason: pauseState.reason || reason, frame: frameCount });
  if (!next) {
    // 恢复时重置计时基准，避免把暂停期间的真实时间算成一帧超大 dt。
    lastTime = performance.now();
    showToast("继续游戏");
  }
  return pauseState.paused;
}

export function togglePause() {
  return setPaused(!pauseState.paused, "manual");
}

export function autoSaveProgress(mapName) {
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
  log("进度已保存：下次打开可继续当前职业、装备与地图通关状态。", "loot");
}
export async function loadGame() {
  try {
    const restored = readSavedGame();
    if (!restored) {
      // 0.10.37：坏档不再静默回退。给玩家可读提示，同时保留结构化日志供排查。
      const issue = takeSaveReadIssue();
      if (issue) showToast("存档读取失败，已回退到新档，请重新选择职业");
      logInfo("save", "loadSkipped", { reason: issue || "noValidSave" });
      return false;
    }
    // 有档才需要战斗规则与地图；首访新玩家在读档这里不会多下任何字节。
    if (typeof performance !== "undefined" && performance.mark) performance.mark("maps_init_start");
    await Promise.all([ensureCombatPack(), loadMaps()]);
    if (typeof performance !== "undefined" && performance.mark) performance.mark("maps_init_end");
    const { saved, migrated, fromVersion } = restored;
    setState(createState(saved.classId));
    Object.assign(state.player, saved.player);
    state.player.previewSkill = null;
    state.player.equipment = saved.equipment || saved.player.equipment || {};
    state.player.skillPoints = saved.player.skillPoints || 0;
    state.player.skillLevels = saved.player.skillLevels || [0, 0, 0, 0];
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
      clearedMaps: MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length
    });
    loadMap(startMap, state.player.x || 480, state.player.y || 780, true);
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
      log(`已将 v${fromVersion} 存档迁移到 v${CURRENT_SAVE_VERSION}：旧存档保留，地图、装备和原等级已继续使用。`, "loot");
    } else log("已恢复本机进度：服务器规则仍以当前版本为准。", "loot");
    return true;
  } catch (error) {
    // 存档损坏时回退到职业选择，但要留下诊断线索而不是静默吞掉。
    logError("save", "loadFailed", {
      message: String(error && error.message ? error.message : error),
      stack: String((error && error.stack) || "").slice(0, 400)
    });
    console.warn("[oneknife999] 存档读取失败，已回退到新档：", error);
    return false;
  }
}
export function resetGame() {
  logWarn("save", "reset", {
    map: state?.currentMapId || null,
    classId: state?.classId || null,
    level: state?.player?.level || null
  });
  clearStorage();
  setState(null);
  $("classModal").classList.remove("hidden");
  document.body.classList.add("class-pending");
  showToast("旧存档已清除，请选择职业开始新的边境旅程");
}

export function setupClasses() {
  const root = $("classOptions");
  // 0.10.39：index.html 已带静态职业卡时只补事件，不再 innerHTML 重建。
  // 否则测量/玩家在“菜单已出现、main.js 刚到达”的窗口点击会点到被替换掉的旧节点。
  if (!root.querySelector(".class-option")) {
    root.innerHTML = Object.entries(CLASSES)
      .map(
        ([id, hero]) =>
          `<button class="class-option" data-class="${id}" style="--class-color:${hero.color}"><img class="class-portrait" decoding="async" data-boot-src="assets/hero-${id}.webp" width="384" height="512" alt="${hero.name}立绘"><span class="class-glyph">${hero.glyph}</span><span><h3>${hero.name}</h3><p>${hero.subtitle}</p><span class="class-stat">生命 ${hero.hp} · ${hero.resourceName} ${hero.resource}</span></span></button>`
      )
      .join("");
  }
  root.querySelectorAll("button.class-option").forEach((button) => {
    if (button.dataset.bound === "1") return;
    button.dataset.bound = "1";
    button.addEventListener("click", () => chooseClass(button.dataset.class));
  });
  // 0.10.25：职业卡已入 DOM 且点击处理器已挂上，这是冷启动「可交互」的准确时刻。
  if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:interactive");
}

export function usePotion() {
  if (pauseState.paused) return; // 0.8.45 暂停期间不接任何战斗动作
  if (!state || state.player.potion <= 0) {
    logThrottled("potion-empty", 600, "debug", "item", "potionBlocked", { reason: "noPotion" });
    showToast("生命药水已用完");
    return;
  }
  // 0.6.0 P0 药水封锁（名册封锁）：被封锁期间不能喝药。
  if ((state.player.potionLock || 0) > 0) {
    logThrottled("potion-lock", 600, "debug", "item", "potionBlocked", {
      reason: "potionLock",
      remain: Math.round(state.player.potionLock * 100) / 100
    });
    showToast(`药水回复被封锁（剩余 ${state.player.potionLock.toFixed(1)} 秒）`);
    return;
  }
  const maxHp = playerMaxHp();
  if (state.player.hp >= maxHp) {
    logThrottled("potion-full", 600, "debug", "item", "potionBlocked", { reason: "hpFull", hp: Math.round(state.player.hp), maxHp });
    showToast("生命值已满");
    return;
  }
  state.player.potion -= 1;
  if (TEST_MODE) potionsUsed += 1;
  const restore = Math.round(maxHp * 0.32 * threatPotionMultiplier(state.threat, nearTown() || nearWaterWell() || nearRestPoint()));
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

// 强化当前穿戴的装备（docs/03：+1~+5 必成，失败不降级不销毁，+10 起失败积累祝福值）。
export function enhanceItem(slotKey) {
  if (!state) return;
  const item = state.player.equipment?.[slotKey];
  if (!item) {
    logDebug("equipment", "enhanceBlocked", { reason: "emptySlot", slot: slotKey });
    showToast("该部位没有穿戴装备");
    return;
  }
  const quote = enhanceQuote(item, state.player.gold, state.inventory || []);
  if (!quote.canEnhance) {
    logInfo("equipment", "enhanceBlocked", {
      reason: quote.reason,
      slot: slotKey,
      item: item.name,
      enhance: item.enhance || 0,
      gold: state.player.gold,
      cost: quote.cost ?? null
    });
    showToast(quote.reason);
    return;
  }
  state.player.gold -= quote.cost;
  if (quote.materialNeeded) {
    // 消耗 1 件材料：堆叠材料 count-1，count 归零时移除（0.3.0 材料堆叠后）。
    const materialIndex = (state.inventory || []).findIndex((entry) => entry.slot === "material");
    const material = state.inventory[materialIndex];
    const count = material?.count || 1;
    if (count > 1) material.count = count - 1;
    else state.inventory.splice(materialIndex, 1);
  }
  const success = quote.rate >= 1 || Math.random() < quote.rate;
  if (success) {
    item.enhance = (item.enhance || 0) + 1;
    item.blessing = 0;
    logInfo("equipment", "enhanceSuccess", {
      slot: slotKey,
      item: item.name,
      enhance: item.enhance,
      power: effectiveItemPower(item),
      cost: quote.cost,
      rate: quote.rate,
      goldLeft: state.player.gold
    });
    sfx.enhanceSuccess();
    log(`强化成功：<b style="color:${item.color}">${item.name} +${item.enhance}</b>，有效战力 ${effectiveItemPower(item)}。`, "loot");
    showToast(`${item.name} 强化至 +${item.enhance}`);
  } else {
    const target = (item.enhance || 0) + 1;
    const tier = ENHANCE_RULES.rates.find((rule) => target >= rule.from && target <= rule.to);
    if (target >= 10) item.blessing = Math.min(100, (item.blessing || 0) + (tier?.blessingOnFail || 0));
    logInfo("equipment", "enhanceFail", {
      slot: slotKey,
      item: item.name,
      enhance: item.enhance || 0,
      target,
      rate: quote.rate,
      blessing: item.blessing || 0,
      cost: quote.cost,
      goldLeft: state.player.gold
    });
    sfx.enhanceFail();
    log(
      `强化失败：${item.name} 保持 +${item.enhance || 0}${item.blessing ? `，祝福值 ${item.blessing}%` : "（不降级、不销毁）"}。`,
      "warn"
    );
    showToast(`强化失败，保持 +${item.enhance || 0}`);
  }
  persistGame();
  renderPlayer();
  renderInventory();
}

// 拆解背包装备（docs/03：返还 50% 基础强化材料与 10% 价值金币）。
// 材料/消耗品/货币不可拆解；返还的基础材料与掉落共用堆叠（同名合并 count）。
export function salvageItem(itemId) {
  const item = (state.inventory || []).find((entry) => entry.id === itemId);
  if (!item || item.slot === "material" || item.slot === "consumable" || item.slot === "currency") {
    logInfo("equipment", "salvageBlocked", { itemId, found: Boolean(item), slot: item?.slot || null });
    showToast("该物品不能拆解");
    return;
  }
  const { rewards } = salvageReward(item);
  state.inventory = state.inventory.filter((entry) => entry.id !== itemId);
  for (const reward of rewards) {
    if (reward.kind === "gold") state.player.gold += reward.amount;
    else state.inventory = stackMaterial(state.inventory, reward);
  }
  const gold = rewards.find((reward) => reward.kind === "gold")?.amount || 0;
  logInfo("equipment", "salvage", {
    itemId,
    name: item.name,
    slot: item.slot,
    power: item.power,
    gold,
    materials: rewards.filter((reward) => reward.kind !== "gold").map((reward) => reward.name)
  });
  sfx.salvage();
  log(`拆解 <b style="color:${item.color}">${item.name}</b>：返还 1 黑铁矿石与 ${gold} 金币。`, "loot");
  showToast(`${item.name} 已拆解，获得基础材料与 ${gold} 金币`);
  persistGame();
  renderPlayer();
  renderInventory();
}

// 0.6.0 P2 无尽深层：百图通关后按 T / 走出最终关出口进入。
// 复用地形随机挑一张已有地图（保证布局多样），层数决定怪物与掉落的成长倍率。
export function enterAbyss() {
  if (!state) return;
  const cleared = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
  const progress = abyssProgress({ clearedMaps: cleared, bestFloor: state.abyssBest || 0 });
  if (!progress.unlocked) {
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
      const bossState = currentProgress?.bossDefeated ? "已击破" : "未击破";
      showToast(
        `第 ${state.abyssFloor} 层尚未完成：普通怪 ${currentProgress?.kills || 0}/${currentRule?.kills || 5}，${currentRule?.boss || "本层回响"}${bossState}`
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
  const floor = Math.max(state.abyssFloor || 0, state.abyssBest || 0) + 1;
  // 0.10.22：F321–F330 实验层封存。这里必须挡住，否则按 T 会直接进默认档的一击墙层。
  if (!canEnterAbyssFloor(floor)) {
    logInfo("abyss", "enterBlocked", { reason: "sealed", floor, max: ABYSS_OPEN_MAX_FLOOR });
    showToast(`${ABYSS_SEALED_LABEL}：深层当前开放到 F${ABYSS_OPEN_MAX_FLOOR}，F${floor} 暂不可进入`);
    return;
  }
  state.abyssFloor = floor;
  state.abyssBest = Math.max(state.abyssBest || 0, floor);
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
  loadMap(mapId, spawn.x, spawn.y, true);
  const bossFloor = isAbyssBossFloor(floor);
  log(
    `<b>无尽深层第 ${floor} 层</b>：${map.name}。${bossFloor ? "本层为首领层，击败首领后继续深入。" : "清剿怪物后按 T 深入下一层。"}`,
    "warn"
  );
  showToast(`深层第 ${floor} 层${bossFloor ? " · 首领层" : ""}`);
  persistGame();
  renderAll();
}

// 0.6.0 P2 难度切换：百图通关后解锁烬火 / 灰烬，循环切换已解锁档位。
// 切换立即重建场景（怪物数值按新难度生成），玩家沿用当前等级与装备。
export function cycleDifficulty() {
  if (!state) return;
  const cleared = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
  const unlocked = unlockedDifficulties(cleared);
  if (unlocked.length <= 1) {
    logInfo("difficulty", "blocked", { reason: "locked", cleared, unlocked: unlocked.length });
    showToast(`难度需通关百图后解锁（当前 ${cleared}/100）`);
    return;
  }
  const currentIndex = unlocked.findIndex((tier) => tier.id === (state.difficulty || "normal"));
  const next = unlocked[(currentIndex + 1) % unlocked.length];
  logInfo("difficulty", "switch", {
    from: state.difficulty || "normal",
    to: next.id,
    cleared,
    unlocked: unlocked.map((tier) => tier.id)
  });
  state.difficulty = next.id;
  log(`<b>难度切换</b>：${next.label} —— ${next.desc}。`, "warn");
  showToast(`难度已切换为「${next.label}」`);
  loadMap(state.currentMapId, state.player.x, state.player.y, true);
  persistGame();
  renderAll();
}

// ============ 城镇杂货商与词缀重铸（0.3.5，docs/07 金币消耗出口） ============

// 开 / 关杂货商面板：只在城镇内可用；离开城镇后由 update 自动收起。
export function toggleShop() {
  if (!state) return;
  if (!nearTown()) {
    logDebug("shop", "blocked", { reason: "notInTown", map: state.currentMapId });
    showToast("需要回到城镇才能与杂货商交易");
    return;
  }
  state.shopOpen = !state.shopOpen;
  logInfo("shop", "toggle", { open: state.shopOpen, gold: state.player.gold });
  renderAll();
  if (state.shopOpen) showToast("杂货商：可用金币购买药水、材料与词缀重铸卷");
}

export function closeShop() {
  if (!state?.shopOpen) return;
  state.shopOpen = false;
  logDebug("shop", "close");
  renderAll();
}

// 0.8.25：首领印记兑换（docs/07）——绑定过渡橙装，扣印记并入背包，与杂货商共用入城守卫。
// 「每部位限兑一次」从背包 + 穿戴里按 setId 派生，不新增存档字段（存档净化会保留 setId）。
export function buyMarksGood(slotKey) {
  if (!state) return;
  if (!nearTown()) {
    state.shopOpen = false;
    logDebug("shop", "marksBlocked", { reason: "notInTown", slotKey });
    showToast("离开城镇后杂货商不再营业");
    renderAll();
    return;
  }
  const ownedSlots = [...Object.values(state.player.equipment || {}), ...(state.inventory || [])]
    .filter((item) => item && item.setId === MARKS_SET_ID)
    .map((item) => item.slot);
  const purchase = buyMarksSetItem(slotKey, { marks: state.player.marks || 0, owned: ownedSlots });
  if (!purchase.ok) {
    logInfo("shop", "marksBlocked", { reason: purchase.reason, slotKey, marks: state.player.marks || 0 });
    showToast(purchase.reason);
    return;
  }
  if (equipmentSlotCount(state.inventory) >= 12) {
    logInfo("shop", "marksBlocked", { reason: "inventoryFull", slotKey });
    showToast("装备栏已满，无法兑换（材料不占格，请拆解或穿戴装备）");
    return;
  }
  state.player.marks = Math.max(0, (state.player.marks || 0) - purchase.price);
  state.inventory = [...(state.inventory || []), purchase.item];
  logInfo("shop", "marksExchange", { slot: slotKey, item: purchase.item.name, price: purchase.price, marksLeft: state.player.marks });
  log(`<b>首领印记兑换</b>：${purchase.item.name} 已入背包（-${purchase.price} 印记）。`, "loot");
  showToast(`已兑换 ${purchase.item.name}`);
  persistGame();
  renderAll();
}

// 购买商品：金币扣减与写回（药水 / 材料 / 重铸卷）集中在这里，价格校验在 shop.js。
export function buyGoods(goodId) {
  if (!state) return;
  if (!nearTown()) {
    state.shopOpen = false;
    logDebug("shop", "buyBlocked", { reason: "notInTown", goodId });
    showToast("离开城镇后杂货商不再营业");
    renderAll();
    return;
  }
  const purchase = buyShopItem(goodId, { gold: state.player.gold });
  if (!purchase.ok) {
    logInfo("shop", "buyBlocked", { reason: purchase.reason, goodId, gold: state.player.gold });
    showToast(purchase.reason);
    return;
  }
  const good = purchase.good;
  state.player.gold -= purchase.price;
  if (good.effect === "potion") state.player.potion += 1;
  else if (good.effect === "scroll") state.player.reforgeScroll = (state.player.reforgeScroll || 0) + 1;
  else if (good.effect === "material") {
    // 与掉落共用堆叠：同名材料合并 count，不额外占背包格。
    state.inventory = stackMaterial(state.inventory || [], { ...BASIC_MATERIAL, id: `shop-${Date.now()}` });
  }
  const owned =
    good.effect === "potion"
      ? `生命药水 ×${state.player.potion}`
      : good.effect === "scroll"
        ? `词缀重铸卷 ×${state.player.reforgeScroll || 0}`
        : `黑铁矿石 ×${(state.inventory || []).find((entry) => entry.slot === "material" && entry.name === BASIC_MATERIAL.name)?.count || 1}`;
  logInfo("shop", "buy", { goodId, good: good.name, price: purchase.price, owned, goldLeft: state.player.gold });
  sfx.pickup();
  log(`杂货商：花费 ${purchase.price} 金币购买 <b>${good.name}</b>，当前${owned}。`, "loot");
  showToast(`${good.name} 已购买，剩余金币 ${state.player.gold}`);
  persistGame();
  renderAll();
}

// 词缀重铸：重掷穿戴装备的一条词缀（白板装备则新附一条），消耗 1 张重铸卷与金币。
export function reforgeEquipped(slotKey) {
  if (!state) return;
  const item = state.player.equipment?.[slotKey];
  const lockIndex = state.reforgeLocks?.[slotKey];
  const lockActive =
    Number.isInteger(lockIndex) && lockIndex >= 0 && lockIndex < (item?.affixes?.length || 0) && (item?.affixes?.length || 0) >= 2;
  const quote = reforgeQuote(item, {
    gold: state.player.gold,
    scrolls: state.player.reforgeScroll || 0,
    lockIndex: lockActive ? lockIndex : null
  });
  if (!quote.canReforge) {
    logInfo("equipment", "reforgeBlocked", {
      reason: quote.reason,
      slot: slotKey,
      item: item?.name || null,
      gold: state.player.gold,
      scrolls: state.player.reforgeScroll || 0,
      lockActive
    });
    showToast(quote.reason);
    return;
  }
  const result = reforgeAffix(item, { level: state.player.level, random: Math.random, lockIndex: lockActive ? lockIndex : null });
  // 重铸完成后清除该部位锁定（新词缀落定，锁失去意义）。
  if (state.reforgeLocks) delete state.reforgeLocks[slotKey];
  state.player.gold -= quote.cost;
  state.player.reforgeScroll = Math.max(0, (state.player.reforgeScroll || 0) - quote.scrollNeeded);
  state.player.equipment[slotKey] = result.item;
  // 0.4.0：记录重铸部位，商店面板对应行高亮 2 秒（瞬态，不写存档）。
  state.reforgePulse = { slotKey, until: performance.now() + 2000 };
  const describe = (affix) => (affix ? `${affix.label} +${affix.value}${affix.percent ? "%" : ""}` : "无词缀");
  sfx.enhanceSuccess();
  textAt(`重铸 ${describe(result.newAffix)}`, state.player.x, floatYAbovePlayer(8), "#a88ce3", 14);
  const transition =
    result.index >= 0 ? `${describe(result.oldAffix)} → ${describe(result.newAffix)}` : `新附 ${describe(result.newAffix)}`;
  logInfo("equipment", "reforge", {
    slot: slotKey,
    item: item.name,
    index: result.index,
    oldAffix: result.oldAffix || null,
    newAffix: result.newAffix || null,
    locked: lockActive,
    cost: quote.cost,
    scrolls: quote.scrollNeeded,
    goldLeft: state.player.gold
  });
  log(
    `词缀重铸：<b style="color:${item.color}">${item.name}</b> ${transition}，消耗 ${quote.cost} 金币与 ${quote.scrollNeeded} 张词缀重铸卷。`,
    "loot"
  );
  showToast(`${item.name} 重铸完成：${transition}`);
  persistGame();
  renderAll();
}

// 0.4.2 词缀锁定切换（P1-4）：≥2 条词缀的装备可锁 1 条；再次点击同一条解锁。
export function toggleReforgeLock(slotKey, affixIndex) {
  if (!state) return;
  const item = state.player.equipment?.[slotKey];
  if (!item || (item.affixes?.length || 0) < 2) {
    logDebug("equipment", "lockBlocked", { slot: slotKey, item: item?.name || null, affixes: item?.affixes?.length || 0 });
    showToast("至少 2 条词缀才能锁定重铸");
    return;
  }
  if (affixIndex < 0 || affixIndex >= (item.affixes?.length || 0)) return;
  state.reforgeLocks ||= {};
  if (state.reforgeLocks[slotKey] === affixIndex) delete state.reforgeLocks[slotKey];
  else state.reforgeLocks[slotKey] = affixIndex;
  const affix = item.affixes[affixIndex];
  const locked = state.reforgeLocks[slotKey] === affixIndex;
  logInfo("equipment", "reforgeLock", { slot: slotKey, item: item.name, affix: affix.label, index: affixIndex, locked });
  showToast(locked ? `已锁定「${affix.label} +${affix.value}」：重铸保留它，报价 ×1.8` : `已解锁「${affix.label}」`);
  renderAll();
}

// 技能升级（docs/02「每级提高倍率」的原型简化：每级 +6% 技能倍率，升级获得技能点）。
export function upgradeSkill(index) {
  if (!state) return;
  const skill = activeHero().skills[index];
  if (!skill) {
    logWarn("skill", "upgradeMissing", { index, classId: state.classId });
    return;
  }
  const level = state.player.skillLevels?.[index] || 0;
  if (level >= SKILL_UPGRADE.maxLevel) {
    logInfo("skill", "upgradeBlocked", { reason: "maxLevel", skill: skill.name, level });
    showToast("该技能已达原型上限");
    return;
  }
  if ((state.player.skillPoints || 0) < 1) {
    logInfo("skill", "upgradeBlocked", { reason: "noPoints", skill: skill.name, level, points: state.player.skillPoints || 0 });
    showToast("技能点不足：升级自动获得");
    return;
  }
  state.player.skillPoints -= 1;
  state.player.skillLevels[index] = level + 1;
  logInfo("skill", "upgrade", {
    skill: skill.name,
    index,
    from: level,
    to: level + 1,
    multiplier: skill.damage * (1 + SKILL_UPGRADE.multiplierPerLevel * (level + 1)),
    pointsLeft: state.player.skillPoints
  });
  sfx.skillUp();
  persistGame();
  log(`<b>${skill.name}</b> 升至 ${level + 1} 级：技能倍率 +${Math.round(SKILL_UPGRADE.multiplierPerLevel * 100)}%。`, "loot");
  showToast(`${skill.name} Lv.${level + 1}`);
}

// 导出存档为 JSON 文件（换设备 / 备份）。
export function exportSave() {
  if (!persistGame()) {
    logWarn("save", "exportBlocked", { reason: "persistFailed" });
    return;
  }
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    logWarn("save", "exportBlocked", { reason: "noData" });
    showToast("没有可导出的存档");
    return;
  }
  logInfo("save", "export", { bytes: raw.length, version: CURRENT_SAVE_VERSION, map: state.currentMapId });
  const blob = new Blob([raw], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `oneknife999-save-v${CURRENT_SAVE_VERSION}-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("存档已导出为 JSON 文件");
}

// 导入存档 JSON：校验职业字段后写入并刷新。
export function importSave(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (!parsed || !CLASSES[parsed.classId]) throw new Error("invalid save");
      // 0.8.31：先迁移再净化。旧档装备可能只在 player.equipment，若先净化会被清空成 12 槽 null。
      const migrated = migrateSave(parsed);
      if (!migrated) throw new Error("unsupported save");
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeSavedGame(migrated.saved)));
      logInfo("save", "import", {
        bytes: String(reader.result).length,
        classId: parsed.classId,
        level: parsed.player?.level ?? null,
        map: parsed.currentMapId || null
      });
      showToast("存档已导入，正在刷新……");
      setTimeout(() => window.location.reload(), 400);
    } catch (error) {
      logWarn("save", "importFailed", { message: String(error && error.message ? error.message : error) });
      showToast("导入失败：不是有效的存档文件");
    }
  };
  reader.readAsText(file);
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
let deferredCssRequested = false;
function loadDeferredCss() {
  if (deferredCssRequested) return;
  deferredCssRequested = true;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `game-deferred.css?v=${CURRENT_APP_VERSION}`;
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
  update(dt);
  requestAnimationFrame(frame);
}
if (TEST_MODE) {
  window.__ONEKNIFE_E2E__ = {
    // 0.10.27：给弱网测量一个零 JSON 开销的“场上已有实体”探针，避免轮询快照带来的 200ms 量化误差。
    hasGameplay: () => Boolean(state && state.entities && state.entities.length),
    // 0.8.8：结构化事件时间线（击杀/掉落/升级/通关/存档等），供流程级断言使用。
    timeline: (limit = 300) => traceEvents(limit),
    // 0.8.41：贴图缓存占用探针，回归时核对「连跑多关内存不涨」
    spriteStats: () => spriteCacheStats(),
    clearTimeline: () => clearTraceEvents(),
    // 0.8.76：真实战斗回归需要在地图切换 / 暂停 / 施法之间调用生产函数。
    // 只挂在 TEST_MODE 下，正式构建不暴露；测试直接复用页面已载入的模块实例，
    // 不再二次 import（macOS Chrome 上动态 import 偶发拿不到已缓存的模块图）。
    testApi: { loadMap, setPaused, castSkill, renderAll, state: () => state },
    // 0.10.26：首屏改为 main.js + vendor.js 后，测试不能再 import("/src/runtime.js")，
    // 否则拿到的是第二份模块实例，断言会与游戏状态脱节。这里只透出回归实际用到的成员，
    // 仍受 TEST_MODE 门禁保护，正式包不暴露。
    // 0.10.27：懒地图的可观测面。冷启动脚本在职业卡出现时读 ready，
    // 必须为 false；点击职业后才允许为 true。
    maps: {
      get ready() {
        return mapsLoaded();
      },
      stats: () => mapsStats(),
      load: () => loadMaps()
    },
    modules: {
      // 0.10.26：state 是模块级可变绑定，打包后必须用 getter 暴露；
      // 若写成 { state }，对象属性会在建桥时捕获 null，之后 setState() 不会同步。
      runtime: {
        get state() {
          return state;
        },
        activeMap,
        mapProgress
      },
      render: { renderAll, spriteHeight, getCamera, getViewScale },
      persist: { persistGame },
      main: { updateEntities, checkMapCompletion, defeat }
    },
    // 0.8.13：仅 e2e 使用——对指定实体直接扣血，用于验证精英死亡词缀（分裂 / 毒爆）。
    // 走 defeat() 的完整死亡流程，但不经过玩家伤害公式，测试才能精确控制击杀时机。
    strike: (id, damage = 99999) => {
      const target = state.entities.find((entity) => entity.id === id);
      if (!target || !target.alive) return false;
      target.hp = Math.max(0, target.hp - Math.max(1, Number(damage) || 1));
      if (target.hp <= 0) defeat(target);
      return true;
    },
    catalog: () =>
      JSON.parse(
        JSON.stringify(
          MAP_ORDER.map((id) => ({
            id,
            need: MAP_CLEAR_RULES[id].kills,
            stageNumber: MAP_CLEAR_RULES[id].stageNumber,
            boss: MAPS[id].boss.name,
            bossPhases: MAPS[id].boss.phases,
            bossPoint: { x: MAPS[id].boss.x, y: MAPS[id].boss.y, radius: MAPS[id].boss.radius },
            monsterSpawns: MAPS[id].monsterSpawns.map(([x, y, type, route, progress]) => ({
              x,
              y,
              type,
              route: route || "main",
              progress: progress ?? null
            })),
            specialRect: MAPS[id].specialRect ? { ...MAPS[id].specialRect } : null,
            layoutId: MAPS[id].layoutId || `handcrafted-${id}`,
            layoutSignature: mapLayoutSignature(MAPS[id]),
            siteArchetype: MAPS[id].siteStyle?.arena || "handcrafted",
            siteDetail: MAPS[id].siteStyle?.detail || "手工地图",
            road: MAPS[id].siteStyle?.road || "handcrafted",
            pathCount: MAPS[id].paths?.length || 0,
            pathTurnCount: MAPS[id].paths?.[0] ? pathTurnCount(MAPS[id].paths[0]) : 0,
            pathLengths: (MAPS[id].paths || []).map(pathLength),
            branchPath: MAPS[id].branchPath ? [...MAPS[id].branchPath] : null,
            routePlan: MAPS[id].routePlan || null,
            encounterBands: MAPS[id].encounterBands || [],
            monsterProfiles: MAPS[id].monsterTypes.map(({ name, intro, skills }) => ({ name, intro, skills })),
            storyBeat: MAPS[id].story.beatTitle,
            storyObjective: MAPS[id].story.objective,
            tacticalPoints: (MAPS[id].tacticalPoints || []).map(({ kind, route, effect, x, y, radius, name, detail }) => ({
              kind,
              route,
              effect,
              x,
              y,
              radius,
              name,
              detail
            })),
            sitePoint: (MAPS[id].tacticalPoints || []).find((point) => point.kind === "site") || null,
            safePoint: { x: MAPS[id].townRect.x + MAPS[id].townRect.w / 2, y: MAPS[id].townRect.y + MAPS[id].townRect.h / 2 }
          }))
        )
      ),
    // 相机 / 视口 / 职业基础数据：e2e 直接读取游戏侧几何，替代测试内镜像实现。
    meta: () => ({
      viewScale: getViewScale(),
      viewZoom: getViewZoom(),
      paused: pauseState.paused,
      camera: getCamera(),
      heroBaseHp: activeHero().hp,
      attackRange: activeHero().range
    }),
    snapshot: () =>
      state
        ? JSON.parse(
            JSON.stringify({
              currentMapId: state.currentMapId,
              stageNumber: MAP_CLEAR_RULES[state.currentMapId].stageNumber,
              // 0.8.69：把当前图的战术点（篝火 / 补给箱 / 路标）暴露给只读探针。
              // run_abyss 据此真实走到秘藏补给箱并按 F，不再靠硬编码坐标或盲按。
              tacticalPoints: (activeMap().tacticalPoints || []).map((point) => ({
                id: point.id,
                kind: point.kind,
                route: point.route || "main",
                x: point.x,
                y: point.y,
                radius: point.radius,
                name: point.name
              })),
              classId: state.classId,
              travelPrompt: pendingTravel ? pendingTravel.target : null,
              player: {
                x: state.player.x,
                y: state.player.y,
                hp: state.player.hp,
                // 含装备生命加成的真实上限：探针 / e2e 判断「半血」时必须用它，否则会误判。
                maxHp: playerMaxHp(),
                resource: state.player.resource,
                poison: state.player.poison,
                // 0.7.2：致盲诊断字段，浏览器用例据此确认「命中真的写入了停滞效果」。
                blind: state.player.blindTimer || 0,
                blindMissChance: state.player.blindMissChance || 0,
                // 0.7.6：最近伤害来源（诊断字段），难度探针据此统计致死怪分布。
                lastKiller: state.player.lastKiller || null,
                charge: state.player.charge,
                level: state.player.level,
                exp: state.player.exp,
                nextExp: state.player.nextExp,
                potion: state.player.potion,
                potionsUsed,
                gold: state.player.gold,
                marks: state.player.marks,
                deaths: state.player.deaths || 0,
                sin: state.player.sin || 0,
                skillPoints: state.player.skillPoints || 0,
                skillLevels: [...(state.player.skillLevels || [0, 0, 0, 0])],
                targetId: state.player.targetId,
                autoAttackId: state.player.autoAttackId || null,
                previewSkill: state.player.previewSkill,
                castWindup: Math.round((state.player.castWindup || 0) * 100) / 100
              },
              inventoryCount: equipmentSlotCount(state.inventory),
              materialKinds: (state.inventory || []).filter((item) => item.slot === "material").length,
              // 0.7.7：地面掉落的位置与槽位（只给测试用）。0.4.4 起装备必须站到 85px 内按 F 才能拾取，
              // 用例需要据此走到掉落点，而不是盲按 F（盲按只会得到「附近没有可拾取物品」）。
              drops: (state.drops || []).map((drop) => ({
                id: drop.id,
                x: drop.x,
                y: drop.y,
                name: drop.name,
                slot: drop.slot || null
              })),
              equipmentIds: Object.fromEntries(
                Object.entries(state.player.equipment || {}).map(([slot, item]) => [slot, item?.id || null])
              ),
              // 骨卫等友军不进入 e2e 快照：测试脚本把快照里的实体都当可攻击怪物，会误锁定友军。
              entities: state.entities
                .filter((entity) => !entity.friendly)
                .map((entity) => ({
                  id: entity.id,
                  // 0.8.13：精英 e2e 需要按名字找同类型的普通怪做生命倍率对照。
                  name: entity.name,
                  x: entity.x,
                  y: entity.y,
                  hp: entity.hp,
                  // 探针 / e2e 需要目标上限计算百分比（此前漏字段会打印 NaN）。
                  maxHp: entity.maxHp,
                  alive: entity.alive,
                  boss: Boolean(entity.boss),
                  npc: Boolean(entity.npc),
                  phase: entity.phase || 0,
                  // 0.6.0：暴露行为配置，e2e / 探针可断言「这只怪确实是冲锋形态、确实带首击减伤」。
                  attackShape: entity.abilities?.attack || "normal",
                  deepTuned: Boolean(entity.deepTuned),
                  passives: (entity.abilities?.passives || []).map((passive) => passive.id),
                  // 0.7.3：亡语也要能被 e2e 观察到，否则 noabideath 的消融没有断言入口。
                  onDeath: entity.abilities?.onDeath || null,
                  // 0.8.13：精英词缀与裂生体标记，供精英 e2e 断言（普通怪为 null / false）。
                  elite: entity.elite
                    ? {
                        affixes: [...entity.elite.affixes],
                        reward: entity.elite.reward,
                        title: entity.elite.title || null,
                        exclusive: Boolean(entity.elite.exclusive)
                      }
                    : null,
                  splitling: Boolean(entity.splitling),
                  shield: entity.shieldValue || 0
                })),
              hazardsSpawned: state.hazardsSpawned || 0,
              // 0.8.4：危险区引爆 / 命中计数（只读诊断）。命中率高说明躲不掉，命中率低说明刷得太勤。
              hazardStats: { ...(state.hazardStats || { detonated: 0, hit: 0 }) },
              // 0.8.6：承伤来源 / 危险区分型 / 死亡上下文诊断（只读）。
              // 探针据此输出 sources=怪/区/毒 与 hazardKinds=形态命中率，定位「为什么难」。
              diagnostics: state.diagnostics ? JSON.parse(JSON.stringify(state.diagnostics)) : null,
              // 0.8.0：危险区的实时位置与半径。探针据此走位躲红圈；
              // 此前只暴露 hazardsSpawned 计数，探针完全看不到脚下正在倒计时的危险区，
              // 导致「脱手伤害」型关卡（如第 75 关）的数字系统性偏悲观。
              hazards: (state.hazards || [])
                .filter((hazard) => !hazard.snap)
                .map((hazard) => ({ x: hazard.x, y: hazard.y, r: hazard.r, life: hazard.life })),
              progress: state.mapProgress,
              // 0.6.0 P2 终局：难度、图鉴条目数、套装件数、引导步骤。
              difficulty: state.difficulty || "normal",
              bestiaryCount: Object.keys(state.bestiary || {}).length,
              guideStep: state.player.guideStep ?? 99,
              setPieces: Object.values(state.player.equipment || {}).filter((item) => item?.setKey).length,
              logs: state.logs.slice(-6).map((entry) => entry.message)
            })
          )
        : null,
    // 0.8.7：e2e / 探针可直接读取结构化诊断日志，失败时不用再靠截图猜现场。
    logs: (options) => dumpLogs(options),
    logsText: (options) => logsText(options),
    logStats: () => logStats(),
    clearLogs: () => clearLogs(),
    logConfig: () => loggerConfig(),
    configureLog: (options) => configureLogger(options)
  };
}
// 0.10.39：index.html 先渲染静态职业卡，用户可能在 main.js 到达前就点选。
// 此时保留静态卡不重建，等 loadGame() 后直接 chooseClass；否则按原流程挂事件。
const pendingClass = window.__oneknifePendingClass;
if (!pendingClass || !CLASSES[pendingClass]) setupClasses();
setupInput();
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
  version: BUILD_VERSION,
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
// 0.10.39：有档直接续玩时不会走 chooseClass()，必须在这里显式拉起懒绘制层，
// 否则 0.10.39 的老玩家读档后只有 HUD/实体状态而画布空白（存档回归第 6 条已复现）。
if (resumedSave) loadRender().catch((error) => console.warn("[oneknife999] 绘制层加载失败：", error));
if (!resumedSave) {
  if (pendingClass && CLASSES[pendingClass]) {
    // 静态卡已由内联脚本标记 boot:choose-start；这里消费一次，避免刷新后重复选职业。
    window.__oneknifePendingClass = null;
    await chooseClass(pendingClass);
  } else {
    $("classModal").classList.remove("hidden");
    logInfo("boot", "chooseClassPrompt");
  }
}
requestAnimationFrame(frame);
// 0.8.36 PWA：移除启动画面（游戏可交互即撤品牌占位）。
document.getElementById("bootSplash")?.classList.add("hidden");
// 0.10.37：通知 index.html 的启动兜底收起；若之前因慢网显示过错误卡片，这里会撤回。
window.__oneknifeGameBooted = true;
window.dispatchEvent(new Event("oneknife:boot-ready"));
if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:splash-hidden");
// 0.8.36 PWA：注册 Service Worker（正式环境才注册；e2e/探针跳过，避免缓存干扰测试断言）。
// 0.10.29：离线续档回归需在 TEST_MODE 下也注册 SW；只接受显式 ?sw=1，普通 ?e2e=1 仍跳过缓存。
const forceServiceWorker = TEST_MODE && new URLSearchParams(location.search).get("sw") === "1";
if ((!TEST_MODE || forceServiceWorker) && "serviceWorker" in navigator && ["https:", "http:"].includes(location.protocol)) {
  navigator.serviceWorker.register(`sw.js?v=${CURRENT_APP_VERSION}`).catch((error) => {
    console.warn("[oneknife999] Service Worker 注册失败（不影响游戏）：", error);
  });
}
