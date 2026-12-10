// 危险区「预警」读数的纯函数层。
// 0.11.28：预警时长不再是隐含常量 1.2 秒。深层 sting（DEEP_STING_POLICY）把预警
// 拉到 1.8 秒，旧渲染用 `(1.2 - life) / 1.2` 与 `life / 1.2` 换算：
//   1) 1.8 秒的圈在前 0.6 秒算出负透明度，canvas 对非法 rgba 会静默沿用上一个颜色；
//   2) 倒计时环按 1.2 秒折算会扫过 1.5 圈，读数与实际爆炸时刻对不上。
// 这里把「剩余秒数 → 透明度 / 环进度」抽出来，时长由危险区自带 telegraph 字段提供，
// 缺省仍回落 1.2 秒，保证旧危险区（毒爆 / 雷暴 / 亡语毒区）逐帧读数一字不变。
export const DEFAULT_HAZARD_TELEGRAPH = 1.2;

const positiveOr = (value, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
};

// 取危险区的预警总时长；只认 telegraph 字段，不用递减中的 life 兜底（那会让分母每帧缩小）。
export function hazardTelegraph(hazard) {
  return positiveOr(hazard?.telegraph, DEFAULT_HAZARD_TELEGRAPH);
}

// 预警圈透明度：0（刚出现）→ 1（即将引爆）。1.2 秒的圈与旧实现逐位一致。
export function hazardFadeIn(life, telegraph = DEFAULT_HAZARD_TELEGRAPH) {
  const total = positiveOr(telegraph, DEFAULT_HAZARD_TELEGRAPH);
  const left = Math.max(0, Math.min(total, Number(life) || 0));
  return clamp01(1 - left / total);
}

// 倒计时环剩余比例：1（满环）→ 0（引爆），用于画弧长。
export function hazardRingProgress(life, telegraph = DEFAULT_HAZARD_TELEGRAPH) {
  const total = positiveOr(telegraph, DEFAULT_HAZARD_TELEGRAPH);
  const left = Math.max(0, Math.min(total, Number(life) || 0));
  return clamp01(left / total);
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
