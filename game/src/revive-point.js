// 0.11.454：深层复活点计算（纯函数，首屏内联，无 DOM 依赖）。
// 依据（真机 F60）：死亡真正贵在**跑尸距离**——营地到首领 2,000+ 单位，按 200/秒要走 10 秒以上；
// 死 9 次就是 90 秒空转，180 秒局里有效输出只剩 40 秒（实测剩 43%）。战斗难度没变，纯粹是摩擦成本。
// 取「首领背离营地一侧 520 单位」：约 2.6 秒跑回，又保证不会一复活就贴在首领脸上。
// 0.11.455：再补一层「不压危险区」。首领会往玩家脚下丢追踪波与红圈，复活点若正好压在红圈里，
// 刚站起来就先挨一发（等于把跑尸省下的时间又还回去）。绕首领试 8 个方向，取第一个干净的。
export function deepRevivePoint(home, boss, hazards = []) {
  if (!boss) return home;
  const dx = home.x - boss.x;
  const dy = home.y - boss.y;
  const dist = Math.hypot(dx, dy) || 1;
  const back = 520;
  // 营地很远时向背离营地的一侧退（避免退到营地另一头）；营地就在旁边时向营地方向退。
  const towardHome = dist <= back + 120;
  const base = Math.atan2(dy, dx) + (towardHome ? 0 : Math.PI);
  const offsets = [0, 0.785, -0.785, 1.571, -1.571, 2.356, -2.356, Math.PI];
  const list = Array.isArray(hazards) ? hazards : [];
  let fallback = null;
  for (const off of offsets) {
    const angle = base + off;
    const point = { x: boss.x + Math.cos(angle) * back, y: boss.y + Math.sin(angle) * back };
    if (!fallback) fallback = point;
    const blocked = list.some((hazard) => {
      if (!hazard) return false;
      const r = Number(hazard.r) || 0;
      return Math.hypot(point.x - hazard.x, point.y - hazard.y) < r + 40;
    });
    if (!blocked) return point;
  }
  return fallback;
}
