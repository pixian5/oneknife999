// 0.10.91：怪物麻痹状态（玩家→怪物）。
// 本轮只做底层与回归入口，雷狱技能仍未接；后续雷狱命中时调用 applyParalysis(target, 1)。
// 设计口径：麻痹期间不能移动、不能起手/出手，BOSS 的召唤与地面技能计时也冻结；
// 灼烧、破甲这类已有 debuff 继续走各自计时，不被麻痹暂停。
export const PARALYSIS_RULES = Object.freeze({
  // 默认 1 秒，和雷狱设计表一致；调用方可以传更短/更长的控制时间。
  defaultDuration: 1,
  // 麻痹结束后的最小攻击冷却，避免醒来同一帧立刻抬手。
  wakeCooldown: 0.35,
  // 防脏数据/误传：单次控制最多 10 秒，避免一个坏参数把 BOSS 永久锁死。
  maxDuration: 10
});

// 给目标挂麻痹；重复施加取较长剩余时间，不叠层。返回实际剩余秒数。
export function applyParalysis(target, duration = PARALYSIS_RULES.defaultDuration, source = "麻痹") {
  if (!target || target.alive === false) return 0;
  const seconds = Math.min(PARALYSIS_RULES.maxDuration, Math.max(0, Number(duration) || 0));
  if (seconds <= 0) return 0;
  const current = Math.max(0, Number(target.paralyzedTimer) || 0);
  const next = Math.max(current, seconds);
  target.paralyzedTimer = next;
  // 较短的新控制不覆盖较长控制的来源，便于日志判断是谁在锁怪。
  if (seconds >= current) target.paralyzedSource = source;
  // 打断当前前摇，并留一个最小冷却；否则醒来会立刻抬手，玩家会觉得“麻痹没生效”。
  target.windup = 0;
  target.windupTotal = 0;
  target.attackCooldown = Math.max(Number(target.attackCooldown) || 0, PARALYSIS_RULES.wakeCooldown);
  target.moving = false;
  return next;
}

// 每帧递减；返回剩余秒数。归零时清掉来源，避免 HUD/日志读到旧来源。
export function tickParalysis(target, dt) {
  if (!target) return 0;
  const remaining = Math.max(0, (Number(target.paralyzedTimer) || 0) - Math.max(0, Number(dt) || 0));
  target.paralyzedTimer = remaining;
  if (remaining <= 0) target.paralyzedSource = null;
  return remaining;
}

// 只读判断，供 AI / 承伤循环使用。
export function isParalyzed(target) {
  return (Number(target?.paralyzedTimer) || 0) > 0;
}
