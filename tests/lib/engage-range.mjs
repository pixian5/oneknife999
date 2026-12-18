// 模拟器远程站位：带「禁门力场」的 Boss，玩家会主动走进力场边界内再输出。
// 这里只服务 tests/balance-sim.mjs，不改游戏运行时。
export const WARD_STANDOFF = 5;

/**
 * 计算模拟玩家面对目标时的攻击站位。
 * - 普通目标：保持职业射程 heroRange；
 * - 带 rangeWard 的目标：站到 maxDistance - WARD_STANDOFF，确保不触发 >边界 的衰减；
 * - 近战/短射程职业不会被拉远，始终取 heroRange 与力场内侧的较小值。
 */
export function engageRange(heroRange, target) {
  const range = Math.max(0, Number(heroRange) || 0);
  const maxDistance = Number(target?.rangeWard?.maxDistance);
  if (!Number.isFinite(maxDistance) || maxDistance <= 0) return range;
  return Math.min(range, Math.max(0, maxDistance - WARD_STANDOFF));
}
