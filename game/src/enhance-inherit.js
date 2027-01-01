import { ENHANCE_RULES } from "./config.js";
import { fmtCount } from "./util.js";

// 强化继承（按部位）：0.11.244 起，装备强化跟「部位」走，换装把等级带过去、收一笔线性工费。
// 旧实现把强化绑在单件上，+10 以上的装备永远换不掉，深层掉落在真实游戏里等于不存在。
// 本模块被 render-hud-panels（懒包）引用，不参与首屏预算；主线（F1–F100）不继承。
const ENHANCE_INHERIT = { feePerLevel: 150, minFee: 150 };

function inheritEnhanceFee(level) {
  const n = Math.max(0, Math.floor(Number(level) || 0));
  if (n <= 0) return 0;
  return Math.max(ENHANCE_INHERIT.minFee, n * ENHANCE_INHERIT.feePerLevel);
}

// 强化继承报价（纯函数，UI/主流程/模拟器共用同一口径）：
// 返回 { canInherit, level, fee, reason }。level 是「会被继承的等级」，
// 即使金币不足也回填，方便 UI 告诉玩家「继承 +12 需要 X 金币」。
export function enhanceInheritQuote(previous, next, gold) {
  const level = Math.max(0, Math.min(ENHANCE_RULES.max, Math.floor(Number(previous?.enhance) || 0)));
  if (!previous || !next || level <= 0) return { canInherit: false, level: 0, fee: 0, reason: "" };
  if ((Number(next.enhance) || 0) >= level) return { canInherit: false, level: 0, fee: 0, reason: "" };
  const fee = inheritEnhanceFee(level);
  if ((Number(gold) || 0) < fee) return { canInherit: false, level, fee, reason: `金币不足（继承 +${level} 需要 ${fmtCount(fee)}）` };
  return { canInherit: true, level, fee, reason: "" };
}
