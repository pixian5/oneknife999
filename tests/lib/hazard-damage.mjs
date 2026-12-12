// 0.11.2：只读模拟器的危险区伤害口径。
// 与 game/src/main.js 的 spawnHazard 保持同一顺序：
//   1) 首领本体攻击 × 1.4；
//   2) × 关卡 difficulty.hazardMult；
//   3) × 单层 boss.hazardDamageMult；
//   4) 按玩家最大生命 × capRatio（默认 70%）封顶；
//   5) 之后才进入 computeIncomingDamage 的防御减免。
// 抽成纯函数是为了让单测直接锁住顺序与封顶，避免模拟器再次漏字段。
export function computeHazardDamage({ bossAttack, hazardMult = 1, hazardDamageMult = 1, capRatio = 0.7, playerMaxHp }) {
  const raw = Math.round(bossAttack * 1.4 * hazardMult * hazardDamageMult);
  const cap = Math.round(playerMaxHp * capRatio);
  return Math.min(raw, cap);
}
