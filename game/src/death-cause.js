// 0.11.275：死因归并的**唯一实现**（懒包，不进首屏）。
// 背景：0.11.269 章末字幕先有一份 `topCause`，0.11.274 设置面板又有一份 `abyssCauseText` 内的计数，
// 本轮里程碑行要报「死于 中毒×3」是第三处——按计划抽出来，别再复制。
// 输入是 `state.diagnostics.deaths` 的尾部切片，`killer` 已经是人话
// （怪名 / `怪名·反伤` / `地面危险区` / `中毒`），这里只做计数取最多的一条。
//
// 约束：懒包之间可以互相 import（build-bundles 只禁止懒包 import 主包模块），
// 所以 chapter-banner 与 render-hud-panels 共用本模块不会把任何字节带回首屏。

/**
 * 取出现次数最多的死因。
 * @param {Array<{killer?: string}>} rows 死亡上下文（按时间先后，越后越新）
 * @returns {{label: string, count: number} | null} 没有可用数据时返回 null
 */
export function topDeathCause(rows) {
  const tally = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const label = String(row?.killer || "").trim();
    if (!label) continue;
    tally.set(label, (tally.get(label) || 0) + 1);
  }
  let best = null;
  for (const [label, count] of tally) if (!best || count > best.count) best = { label, count };
  return best;
}
