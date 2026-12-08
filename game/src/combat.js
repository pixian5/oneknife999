// 《一刀999》战斗结算纯逻辑：伤害计算与击杀收益。
// 不依赖 DOM 与游戏全局状态，随机数由参数注入，便于单元测试与未来服务端共享。
import { effectiveItemPower } from "./config.js";
import { SKILL_RULES } from "./skills.js";

// 怪物攻击节奏（0.3.4）：原先每帧 Math.random() 判定出手，现在改为固定前摇 + 攻击冷却，
// 前摇期间玩家可看到红色蓄力环并走位躲开；冷却从出手瞬间开始计时。
//
// 关键校准：旧实现是「每帧掷骰 + 只判定距离最近的一只怪」——
// 普通怪 0.32 次/秒（约 3.1 秒一次）、首领 0.6 次/秒（约 1.7 秒一次），
// 而且被 6 只怪围住时承伤并不会翻 6 倍（每帧只对最近的一只掷骰）。
// 改成固定节奏后每只怪都会独立出手，若不额外限制，怪多时承伤会线性爆炸，
// 百图 e2e 会在第 4 关沙蝎王处陷入死亡循环（实测 1 张图 15 次死亡）。
// 因此引入 gate（全局出手闸门）：一次出手后，任何怪物都要等 gate 秒才能再次抬手，
// 让「被围」的承伤速率回到旧模型水平；玩家仍能享受「读蓄力环走位躲空」的收益。
export const MONSTER_ATTACK_RULES = {
  normal: { windup: 0.45, cooldown: 4.0, gate: 3.1 },
  boss: { windup: 0.6, cooldown: 1.7, gate: 1.7 }
};

// 0.8.40 F3：首领单刀上限系数随首领血量规模递减（血量随深度增长，等价于「越深越硬」）。
// 旧值恒定 3.5%：血量涨 10.5×（900→9480），单刀上限同步涨 10.5×，Boss 永远 ~43 刀、与深度无关。
// 现按血量线性递减 5.0%→2.6%：第 100 关单刀只能削 ~2.7% 血（~50 刀），第 25 关 ~37 刀 → 1.35×。
export function bossDamageCapFraction(maxHp, fastForward = false) {
  if (fastForward) return 0.18;
  const hp = Number(maxHp) || 0;
  return Math.max(0.0264, Math.min(0.05, 0.0659 - hp * 4.17e-6));
}

// 计算一次攻击的伤害。
// target 需提供 defense/maxHp/boss；player 需提供 level/charge/equipment；hero 为职业配置。
// 返回 { damage, critical, chargeGain }：伤害、是否触发满破势爆发、本次应积累的破势值。
// 装备战力按有效值计入（基础 power + 强化加成 + 攻击词缀，见 config.js effectiveItemPower）。
export function computeDamage({ target, hero, player, multiplier, kind, fastForward = false, random = Math.random, setAttack = 0 }) {
  const weaponPower = Object.values(player.equipment || {}).reduce((sum, item) => sum + effectiveItemPower(item), 0);
  // setAttack：0.6.0 P2 套装攻击加成（由调用方从 endgame.setBonusTotals 传入，保持本模块无状态依赖）。
  const base = hero.attack + player.level * 4 + weaponPower * 0.9 + (Number(setAttack) || 0);
  const variance = random() * 0.2 + 0.9;
  // 破甲斩：按当前层数计算减防，只影响仍在破甲窗口内的目标。
  const armorStacks = (Number(target.armorBreakTimer) || 0) > 0 ? Number(target.armorBreakStacks) || 1 : 0;
  const defense = (target.defense || 0) * (1 - SKILL_RULES.armorBreak.defenseRatio * armorStacks);
  const reduction = defense / (defense + 100 + player.level * 5);
  let damage = Math.max(1, Math.round(base * multiplier * variance * (1 - reduction)));
  // 满破势时爆发类技能获得额外 1.55 倍结算（一刀时刻会先清空破势槽，因此不叠加）。
  const critical = kind === "爆发" && player.charge >= 100;
  if (critical) damage = Math.round(damage * 1.55);
  if (fastForward) damage *= 25;
  // 首领单次受击上限，避免高倍率技能跳过阶段战设计。
  if (target.boss) damage = Math.min(damage, Math.ceil(target.maxHp * bossDamageCapFraction(target.maxHp, fastForward)));
  return { damage, critical, chargeGain: target.boss ? 7 : 10 };
}

// 0.11.3：第 8 关「禁门力场」距离衰减的纯函数。
// 只有玩家距 Boss 严格超过 maxDistance 时，才把这次伤害乘以 damageMult；
// 边界上正好 200px 仍吃满伤害，避免玩家在 200 附近来回抖动时伤害跳变。
// 返回整数且至少 1 点，防止高防御/低伤害时出现 0 伤害的“打不动”假象。
export function applyRangeWard(damage, distanceToBoss, ward) {
  const value = Math.max(0, Number(damage) || 0);
  if (!ward || value <= 0) return value;
  const maxDistance = Number(ward.maxDistance);
  const damageMult = Number(ward.damageMult);
  const gap = Number(distanceToBoss);
  if (!Number.isFinite(maxDistance) || !Number.isFinite(damageMult) || !Number.isFinite(gap)) return value;
  if (damageMult >= 1 || gap <= maxDistance) return value;
  const clamped = Math.max(0, damageMult);
  return Math.max(1, Math.round(value * clamped));
}

// 推进一次怪物的攻击节奏：前摇递减到 0 的那一帧返回 strike=true。
// 返回 { windup, windupTotal, cooldown, strike }：
// - windup > 0 表示正在蓄力，渲染层据此画红色蓄力环；
// - strike=true 时由调用方判定目标是否仍在攻击范围内，不在则落空；
// - 出手后 cooldown 重置为规则值，形成「前摇 + 冷却」的固定节奏。
export function advanceMonsterAttack({ windup = 0, windupTotal = 0, cooldown = 0 }, dt, rules = MONSTER_ATTACK_RULES.normal) {
  const step = Math.max(0, Number(dt) || 0);
  const nextCooldown = Math.max(0, (Number(cooldown) || 0) - step);
  const currentWindup = Math.max(0, Number(windup) || 0);
  const total = Math.max(0, Number(windupTotal) || rules.windup);
  if (currentWindup <= 0) return { windup: 0, windupTotal: total, cooldown: nextCooldown, strike: false };
  const nextWindup = Math.max(0, currentWindup - step);
  if (nextWindup > 0) return { windup: nextWindup, windupTotal: total, cooldown: nextCooldown, strike: false };
  return { windup: 0, windupTotal: total, cooldown: Math.max(0, Number(rules.cooldown) || 0), strike: true };
}

// 计算玩家承伤：公式与 docs/11 数值基线一致（输入输出同一公式）。
// 减免 = 防御 / (防御 + 100 + 攻击者等级 × 5)；attackerLevel 缺省按 1 处理。
export function computeIncomingDamage({ attack, attackerLevel = 1, defense }) {
  const reduction = defense / (defense + 100 + Math.max(0, attackerLevel) * 5);
  return Math.max(1, Math.round(attack * (1 - reduction)));
}

// 计算击杀收益：经验、首领印记、破势与职业资源回复比例。
// quest 为当前关卡进度快照（kills/need/bossDefeated），rule 为 MAP_CLEAR_RULES 条目。
// 经验规则（0.3.2）：
// - 首轮进度击杀给满额经验；清完目标后继续刷怪按 50% 给经验，避免「打半天毫无成长感」。
// - 普通怪按 100 经验 / 本关目标数折算并向上取整：第 1 关 8 只怪即可在见到首领前升到 2 级。
// - 首领重复击杀同样给 50%，升级上限由调用方按关卡曲线封顶，不会无限刷级。
export function computeKillReward({ target, quest, rule }) {
  // 0.8.81 F90 回响 B：提前击破（echoEarlyDefeated）不算通关，经验按半额，
  // 且不发首领印记；等清完 5 只普通怪后重生再击杀，才按“首次首领击破”结算。
  const echoEarly = target.boss && Boolean(quest.echoEarlyDefeated);
  const firstProgressKill = target.boss ? !quest.bossDefeated && !echoEarly : quest.kills < quest.need;
  const baseExp = target.boss
    ? Math.max(1, Math.round(30 / rule.mapsPerLevel))
    : Math.max(1, Math.ceil(100 / rule.mapsPerLevel / rule.kills));
  const expGain = firstProgressKill ? baseExp : Math.max(1, Math.round(baseExp * 0.5));
  return {
    firstProgressKill,
    expGain,
    // 首领印记一局只发一次：提前击破不发，最终击破发；旧档没有这两个字段时按旧规则发。
    marksGain: target.boss && !quest.echoEarlyDefeated && !quest.bossMarksAwarded ? 35 : 0,
    chargeGain: target.boss ? 32 : 12,
    resourceGainRatio: 0.08
  };
}

// 结算一次经验获得：可连续升级，但不超过 levelCap（本关上限）。
// 返回 { level, exp, nextExp, levelsGained }；达到上限后经验停在满格，避免进度条溢出或倒扣。
export function applyExperience({ level = 1, exp = 0, nextExp = 100, expGain = 0, levelCap = Number.MAX_SAFE_INTEGER }) {
  const need = Math.max(1, Math.floor(Number(nextExp) || 100));
  const cap = Math.max(0, Math.floor(Number(levelCap) || 0));
  let nextLevel = Math.max(0, Math.floor(Number(level) || 0));
  let currentExp = Math.max(0, Number(exp) || 0) + Math.max(0, Math.floor(Number(expGain) || 0));
  let levelsGained = 0;
  while (currentExp >= need && nextLevel < cap) {
    currentExp -= need;
    nextLevel += 1;
    levelsGained += 1;
  }
  // 已到本关上限：经验最多显示到满格，剩余溢出经验丢弃（通关时由主线曲线接管）。
  if (nextLevel >= cap) currentExp = Math.min(currentExp, need);
  return { level: nextLevel, exp: currentExp, nextExp: need, levelsGained };
}

// ============ 0.8.35 施法生命周期（docs/02「技能释放生命周期」的原型落地） ============
// 起手（windup）→ 生效 → 后摇（recovery）；起手中被控制打断 → 取消并按比例返还资源。
// 前摇时长按冷却档位分档（越大的技能起手越长）；打断返还统一 50%（设计的 0~50% 配置区间取中值）。
export function castTiming(skill) {
  const cd = Number(skill?.cd) || 0;
  if (cd <= 3) return { windup: 0.25, recovery: 0.3 };
  if (cd <= 12) return { windup: 0.35, recovery: 0.35 };
  return { windup: 0.5, recovery: 0.4 };
}

// 打断返还比例（docs/02：interrupt_level 以上控制命中取消释放，返还 0~50% 由配置给出）。
export function castCancelRefund() {
  return 0.5;
}
