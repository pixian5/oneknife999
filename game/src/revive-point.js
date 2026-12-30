// 0.11.454：深层复活点计算（纯函数，首屏内联，无 DOM 依赖）。
// 依据（真机 F60）：死亡真正贵在**跑尸距离**——营地到首领 2,000+ 单位，按 200/秒要走 10 秒以上；
// 死 9 次就是 90 秒空转，180 秒局里有效输出只剩 40 秒（实测剩 43%）。战斗难度没变，纯粹是摩擦成本。
// 取「首领离营地更远的一侧 520 单位」：约 2.6 秒跑回，又保证不会一复活就贴在首领脸上。
export function deepRevivePoint(home, boss) {
  if (!boss) return home;
  const dx = home.x - boss.x;
  const dy = home.y - boss.y;
  const dist = Math.hypot(dx, dy) || 1;
  const back = 520;
  if (dist <= back + 120) return { x: boss.x + (dx / dist) * back, y: boss.y + (dy / dist) * back };
  return { x: boss.x - (dx / dist) * back, y: boss.y - (dy / dist) * back };
}
