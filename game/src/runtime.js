import { CLASSES, EQUIPMENT_SLOT_KEYS, equipmentHpBonus, equipmentDefenseBonus, equipmentTotals, effectiveItemPower } from "./config.js";
import { MAPS, MAP_ORDER, MAP_CLEAR_RULES } from "./maps-store.js";
import { clamp, distance } from "./util.js";
import { setBonusTotals } from "./endgame.js";

// 《一刀999》运行时状态容器：集中存放跨模块共享的可变引用。
// state / moveTarget 必须通过 setState / setMoveTarget 更新。

export let state = null;

// 打击感瞬时状态（0.3.3）：连击、屏幕震动、升级闪光；0.3.4 追加穿透光束。
// 仅存在于内存，不写入存档。
export const fx = { combo: 0, comboTimer: 0, shake: 0, shakePower: 0, levelUp: 0, pierce: null, fireballs: [], skillFx: [] };

function resetFx() {
  fx.combo = 0;
  fx.comboTimer = 0;
  fx.shake = 0;
  fx.shakePower = 0;
  fx.levelUp = 0;
  fx.pierce = null;
  fx.fireballs = [];
  fx.skillFx = [];
}

// 只允许通过 setState 替换整个状态对象；state 内部字段仍可原位修改。
export function setState(next) {
  state = next;
  // 新档 / 读档 / 重置时清空瞬时反馈，避免上一局的连击与震屏残留。
  resetFx();
}

export const keys = {};
export const pointer = { x: 0, y: 0, down: false };

// 虚拟摇杆状态：x / y 为归一化方向（[-1, 1]），active 表示当前有手指或鼠标按住。
export const joystick = { x: 0, y: 0, active: false };

// 键位捕获状态：设置面板点击某个动作后进入等待按键，此时其余游戏快捷键全部屏蔽。
export const keybindCapture = { action: null };

// 0.8.45 暂停状态：paused 为 true 时 update() 只渲染不推进时间，
// reason 记录是谁触发的（manual / settings / background），用于关闭设置时判断是否恢复。
export const pauseState = { paused: false, reason: "" };

export let moveTarget = null;
export function setMoveTarget(value) {
  moveTarget = value;
}

export function activeMap() {
  return MAPS[state.currentMapId];
}
export function activeHero() {
  return CLASSES[state.classId];
}

// 0.10.90：技能槽容量与“已实现技能数”解耦。
// 法师 6 槽全部启用；战士/道士继续按 4 槽。
export function skillSlotCount(hero = state ? CLASSES[state.classId] : null) {
  return Math.max(4, hero?.skills?.length || 0, Number(hero?.slotCount) || 0);
}

// 把旧档里长度不足的技能冷却/等级数组补齐到当前槽位；多余项截断。
// 旧 v4 档只有 5 项时，第 6 项按 0 处理，不强制升存档 schema。
export function normalizeSkillSlots(values, count = skillSlotCount()) {
  return Array.from({ length: count }, (_, index) => {
    const numeric = Number(values?.[index]);
    return Number.isFinite(numeric) ? numeric : 0;
  });
}

// 0.8.6 诊断容器：只服务难度探针 / e2e 归因，不参与任何结算，也不写入存档。
//   damage / hits：按来源累计承伤与命中次数（monster=普通怪或首领本体、hazard=地面危险区、poison=中毒）；
//   damageSources / sourceHits：0.8.88 的互斥归因桶，把 monster 拆成普通图小怪、深层小怪、首领普攻，
//     把 hazard 拆成首领特殊技（bossSpecial）与其他地面危险区（hazard）；旧字段保留，避免破坏既有探针；
//   hazards：按危险区形态（sting / logs / devour / other）分型统计生成数、命中数、伤害；
//   deaths：每次死亡瞬间的上下文（致死来源、首领血量与阶段、毒层、脚下是否有危险区）。
// 与 hazardStats 并存：后者是 0.8.4 已对外承诺的旧字段，保留避免破坏既有探针输出。
export function createDiagnostics() {
  return {
    damage: { monster: 0, hazard: 0, poison: 0 },
    hits: { monster: 0, hazard: 0, poison: 0 },
    damageSources: {
      normalMob: 0,
      abyssMob: 0,
      bossNormal: 0,
      bossSpecial: 0,
      hazard: 0,
      poison: 0,
      reflect: 0,
      threat: 0
    },
    sourceHits: {
      normalMob: 0,
      abyssMob: 0,
      bossNormal: 0,
      bossSpecial: 0,
      hazard: 0,
      poison: 0,
      reflect: 0,
      threat: 0
    },
    hazards: {},
    deaths: []
  };
}

export function createState(classId) {
  const hero = CLASSES[classId];
  const slotCount = skillSlotCount(hero);
  return {
    classId,
    currentMapId: "ash_outskirts",
    player: {
      x: 480,
      y: 780,
      hp: hero.hp,
      resource: hero.resource * 0.68,
      level: 1,
      exp: 0,
      nextExp: 100,
      gold: 40,
      marks: 0,
      charge: 0,
      potion: 3,
      kills: 0,
      totalKills: 0,
      deaths: 0,
      oneMomentUsed: false,
      attackTimer: 0,
      invulnerable: 0,
      // 全局怪物出手闸门：任意一只怪出手后，所有怪都要等闸门归零才能再次抬手。
      attackGate: 0,
      cooldowns: Array(slotCount).fill(0),
      targetId: null,
      // 0.8.47：射程外点“普攻”后的自动接近意图；到射程自动打一次，改为手动移动立即取消。
      autoAttackId: null,
      previewSkill: null,
      skillPoints: 0,
      skillLevels: Array(slotCount).fill(0),
      sin: 0,
      // 词缀重铸卷（0.3.5）：城镇杂货商购买，重铸词缀时消耗 1 张；旧存档缺省为 0。
      reforgeScroll: 0,
      equipment: Object.fromEntries(EQUIPMENT_SLOT_KEYS.map((slotKey) => [slotKey, null])),
      poison: 0,
      // 0.8.75 状态条：显式初始化四类玩家状态计时，避免旧存档首次渲染时读到 undefined。
      poisonTimer: 0,
      slowTimer: 0,
      slowFactor: 1,
      stunTimer: 0,
      blindTimer: 0,
      blindMissChance: 0,
      // 0.8.13 精英「回响」词缀：距上次施法的秒数，99 表示很久没放技能。
      lastSkillAge: 99,
      visitedMaps: { ash_outskirts: true }
    },
    entities: [],
    drops: [],
    particles: [],
    texts: [],
    logs: [],
    startedAt: Date.now(),
    quest: { kills: 0, need: 8, completed: false },
    mapProgress: {},
    hazards: [],
    hazardsSpawned: 0,
    // 0.8.6 承伤来源诊断（见 createDiagnostics）。
    diagnostics: createDiagnostics(),
    // 生息法阵（0.3.4）：瞬态区域，不写入存档；换图 / 死亡复活时清空。
    healZones: [],
    // 0.8.80 地图威胁运行时：只在本场有效，不写入存档。
    threat: null,
    // 城镇杂货商面板开关（0.3.5）：瞬态 UI 状态，不写入存档；离开城镇时自动关闭。
    shopOpen: false,
    hoveredEntityId: null,
    // 无尽深层：floor 为当前层（0 表示未进入），best 为历史最高层。
    abyssFloor: 0,
    abyssBest: 0,
    // 0.10.80：当前深层祝福行程；离开深层置空，死亡同层复活保留。
    abyssRun: null
  };
}

// 0.8.88：只对 F100 的清层后同图复活生效：保留最后 3 只杂兵，其余不再重建。
// 之前的“只留回响”实测把 F100 压到 136s/+3，低于 F99 的 276s/+21，终局强度塌了；
// 保留 3 只既不让 5 只任务怪全部重生，也保住回响阶段的基本压迫感。
export function abyssRespawnTrashLimit(mapId, progress, keepBossHp) {
  if (!keepBossHp || mapId !== "abyss-F100" || !progress || progress.completed) return Infinity;
  if (Number(progress.kills) < Number(progress.need || 5)) return Infinity;
  return 3;
}

export function mapProgress(mapId = state.currentMapId) {
  const rule = MAP_CLEAR_RULES[mapId];
  state.mapProgress ||= {};
  state.mapProgress[mapId] ||= {
    kills: 0,
    need: rule.kills,
    bossDefeated: false,
    completed: false,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: false,
    siteClaimed: false,
    // 0.8.81 F90 回响 B：提前击破标记与“首领印记已发”标记；旧档缺省按 false 处理。
    echoEarlyDefeated: false,
    bossMarksAwarded: false
  };
  const progress = state.mapProgress[mapId];
  progress.need = rule.kills;
  progress.kills = clamp(Number(progress.kills) || 0, 0, rule.kills);
  progress.bossDefeated = Boolean(progress.bossDefeated);
  progress.echoEarlyDefeated = Boolean(progress.echoEarlyDefeated);
  progress.bossMarksAwarded = Boolean(progress.bossMarksAwarded);
  progress.completed = progress.kills >= rule.kills && progress.bossDefeated;
  progress.resourceClaimed = Boolean(progress.resourceClaimed);
  progress.siteClaimed = Boolean(progress.siteClaimed);
  return progress;
}

export function isForwardExit(exit, mapId = state.currentMapId) {
  return MAP_ORDER.indexOf(exit.target) > MAP_ORDER.indexOf(mapId);
}

// 任务链状态机（原型 v2）：两级状态——关级三态 + 章级进度，全部由 mapProgress 派生，不新增存档字段。
// 关级三态：available（未到达，非当前关且未完成）/ active（当前关进行中）/ completed（已通关，
// 奖励在 checkMapCompletion 通关时按 QUEST_REWARD 自动发放（金币 + 首领印记），故 completed 已含 claimed）。
export function questStatus(mapId = state.currentMapId) {
  const progress = state.mapProgress?.[mapId];
  if (!progress || !progress.completed) {
    return { status: mapId === state.currentMapId ? "active" : "available", completed: false };
  }
  return { status: "completed", completed: true, rewardClaimed: Boolean(progress.rewardClaimed) };
}

// 章级进度：当前章 10 关的完成统计（用于任务链标题进度与章末承接展示）。
// 0.11.190：地图懒包未就绪时 MAP_ORDER 只有 4 张种子图——stage_XXX 这类当前关 indexOf 返回 -1，
// 原来会 slice(-10, 0) = []，任务链直接显示「0/0 完成」且一个节点都没有；
// 就算当前关是种子图，slice 也只切出 1~4 个 id，被当成「整章只有 1 关」。
// 现在按数据本身判断完整度：凑不齐 10 关就回 ready:false，由 UI 写「载入中」，不拿残缺数据算。
export function chapterStats(chapterIndex) {
  const index = Number.isInteger(chapterIndex) ? chapterIndex : Math.floor(MAP_ORDER.indexOf(state.currentMapId) / 10);
  const first = index * 10;
  const ids = first >= 0 ? MAP_ORDER.slice(first, first + 10) : [];
  if (ids.length < 10) {
    return { chapterIndex: index, ids: [], done: 0, total: 10, complete: false, ready: false };
  }
  const done = ids.filter((id) => state.mapProgress?.[id]?.completed).length;
  return { chapterIndex: index, ids, done, total: ids.length, complete: done >= ids.length, ready: true };
}

export function primaryExit() {
  const map = activeMap();
  return map.exits.find((exit) => isForwardExit(exit)) || null;
}

// 装备生命加成：12 部位固定值 + 生命词缀（公式见 config.js）。
function equipmentHp() {
  return EQUIPMENT_SLOT_KEYS.reduce((sum, slotKey) => sum + equipmentHpBonus(state.player.equipment?.[slotKey], slotKey), 0);
}

// 装备防御加成：防御词缀之和，供承伤公式使用。
function equipmentDefense() {
  return EQUIPMENT_SLOT_KEYS.reduce((sum, slotKey) => sum + equipmentDefenseBonus(state.player.equipment?.[slotKey]), 0);
}

// 玩家总防御（0.3.7）：职业基础防御 + 装备防御词缀。
// 此前承伤只取职业基础防御，导致重铸出的「防御」词缀完全不生效；
// 统一走这里，避免后续再有调用点漏算装备。
export function playerDefense() {
  const base = activeHero().defense + equipmentDefense() + setBonuses().defense;
  // 0.10.81：深层祝福「铁壁」只放大防御本体，不改变装备/套装加成的来源。
  return Math.round(base * (state?.abyssRun?.stats?.defenseMult || 1));
}

// 0.6.0 P2 套装加成：按已穿戴装备的 setKey 统计件数，取 2/4/6 件的最高档累加。
// 与 equipmentTotals 同源，未穿套装时全部为 0（行为不变）。
export function setBonuses() {
  return setBonusTotals(state.player.equipment || {});
}

export function playerMaxHp() {
  const base = activeHero().hp + state.player.level * 18 + equipmentHp() + setBonuses().hp;
  // 0.10.81：深层祝福「坚韧」按最大生命乘算；离开深层 abyssRun 为空时倍率恒为 1。
  return Math.round(base * (state?.abyssRun?.stats?.maxHpMult || 1));
}

// 复活保留首领已损失生命（0.4.2）：死亡复活会走 loadMap → createEntities 重建实体表，
// 首领默认满血，玩家一次失误就要把整条首领血条重打一遍。这里把旧表里「存活且已受伤」
// 的首领生命回填到新表；普通怪仍重置为满血。阶段由 updateBoss 按新的生命比例重新判定。
export function restoreDamagedBoss(entities, previousEntities) {
  const damaged = (previousEntities || []).find((entity) => entity.boss && entity.alive && entity.hp < entity.maxHp);
  if (!damaged) return false;
  const boss = (entities || []).find((entity) => entity.boss);
  if (!boss) return false;
  boss.hp = Math.max(1, Math.min(boss.maxHp, damaged.hp));
  return true;
}

// 单件装备对三围的贡献（0.4.0）：攻击按伤害公式的 0.9 系数折算，生命 / 防御与承伤同源。
// 0.11.547：深层「坚韧 / 铁壁」倍率同样作用在本件贡献上，否则装备面板 / 商店重铸行显示原始值，与 HUD / 背包预览不一致。
export function equipmentItemStats(item) {
  if (!item) return { attack: 0, hp: 0, defense: 0 };
  const hpMult = state?.abyssRun?.stats?.maxHpMult || 1;
  const defenseMult = state?.abyssRun?.stats?.defenseMult || 1;
  return {
    attack: Math.round(effectiveItemPower(item) * 0.9),
    hp: Math.round(equipmentHpBonus(item, item.slot) * hpMult),
    defense: Math.round(equipmentDefenseBonus(item) * defenseMult)
  };
}

// 装备预览（0.4.0）：假设把背包里这件装备换到对应部位，三围分别会变成多少。
// 与 renderPlayer 的展示公式、playerMaxHp / playerDefense 完全同源；
// 返回 before / after，由面板决定是否显示箭头（差值 0 时只显示单个数字）。
// 0.11.543：生命 / 防御必须同步乘深层祝福「坚韧 / 铁壁」倍率，否则深层背包预览比 HUD 少一截。
export function previewEquipStats(item) {
  if (!item || !EQUIPMENT_SLOT_KEYS.includes(item.slot)) return null;
  const hero = activeHero();
  const level = state.player.level;
  const current = state.player.equipment || {};
  const nextEquipment = { ...current, [item.slot]: item };
  const beforeTotals = equipmentTotals(current);
  const afterTotals = equipmentTotals(nextEquipment);
  const beforeBonus = setBonusTotals(current);
  const afterBonus = setBonusTotals(nextEquipment);
  const maxHpMult = state?.abyssRun?.stats?.maxHpMult || 1;
  const defenseMult = state?.abyssRun?.stats?.defenseMult || 1;
  const stats = (totals, bonus) => ({
    attack: Math.round(hero.attack + level * 4 + totals.power * 0.9 + bonus.attack),
    hp: Math.round((hero.hp + level * 18 + totals.hp + bonus.hp) * maxHpMult),
    defense: Math.round((hero.defense + totals.defense + bonus.defense) * defenseMult)
  });
  return { slotKey: item.slot, before: stats(beforeTotals, beforeBonus), after: stats(afterTotals, afterBonus) };
}

// 是否红名（docs/05：罪恶值 ≥ 300）。
export function isRedName() {
  return (state.player.sin || 0) >= 300;
}

export function nearWaterWell() {
  const map = activeMap();
  return (
    map.id === "red_sand_desert" && map.landmarks.some((landmark) => landmark.type === "well" && distance(state.player, landmark) < 70)
  );
}

export function nearRestPoint() {
  return (activeMap().tacticalPoints || []).some((point) => point.kind === "rest" && distance(state.player, point) < point.radius);
}

export function nearTown() {
  const town = activeMap().townRect;
  return Boolean(
    town &&
    state.player.x >= town.x + 28 &&
    state.player.x <= town.x + town.w - 28 &&
    state.player.y >= town.y + 28 &&
    state.player.y <= town.y + town.h - 28
  );
}

// 0.8.64：清层/复活时清掉玩家身上的敌方持续状态。
// 深层 F35 实测：completed=true 后残留中毒仍按每秒结算，玩家在“已通关”场景里被毒死；
// 清层即视为脱离战斗，毒层、减速与眩晕节奏都必须归零。
export function clearHostileStatus(player) {
  if (!player) return player;
  player.poison = 0;
  player.poisonTimer = 0;
  player.slowTimer = 0;
  player.slowFactor = 1;
  player.attackTimer = 0;
  return player;
}

// 0.8.65：深层 F31 以后补给箱给 2 瓶药水，F1–F30 仍保持 1 瓶。
// 背景：F38/F39 各死 4 次，单层 1 瓶补给不够覆盖回响战的容错；
// 只改深层补给，不动普通关卡与主线经济。
export function abyssCachePotionGain(mapId, floor) {
  const isDeepAbyss = typeof mapId === "string" && mapId.startsWith("abyss-F");
  const depth = Math.max(0, Math.floor(Number(floor) || 0));
  return isDeepAbyss && depth >= 31 ? 2 : 1;
}
