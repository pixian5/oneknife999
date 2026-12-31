// 《一刀999》通用工具：DOM 查询与数学辅助。
// 纯函数模块，不依赖其他模块，可被单元测试直接引用。

export const $ = (id) => document.getElementById(id);
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const rand = (min, max) => Math.random() * (max - min) + min;
export const pick = (array) => array[Math.floor(Math.random() * array.length)];
// 数字千分位：避免每次调用 toLocaleString 都创建 Intl 格式化器。
// 0.10.34 画像发现 4× CPU 下 formatNumber 自耗时 75ms（首帧 renderPlayer 66ms），
// 改为纯字符串分组 + 小缓存；输出与 zh-CN toLocaleString 的千分位一致。
const formatNumberCache = new Map();
export function formatNumber(value) {
  const number = Math.floor(Number(value) || 0);
  const hit = formatNumberCache.get(number);
  if (hit !== undefined) return hit;
  const text = String(number).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (formatNumberCache.size >= 512) formatNumberCache.clear();
  formatNumberCache.set(number, text);
  return text;
}

// 0.11.504：货币 / 资源计数只走这一个口径。
// 由来：HUD 的首领印记显示原始数字（`12345`），商店提示里的印记却走千分位（`12,345`），
// 词缀重铸卷又是第三种（`×12345`）—— 同一个数字在三个面板三种写法，玩家看到的「我的印记到底多少」对不上。
// 统一到 formatNumber，负数与脏值按 0 处理（货币不会是负的，避免 `-1` 这种脏显示）。
export function fmtCount(value) {
  return formatNumber(Math.max(0, Number(value) || 0));
}

// 按权重随机取一项；random 可注入，便于纯逻辑单测复现（默认 Math.random）。
// 空池、负权重或权重总和非正时直接抛清晰错误，避免静默返回错误结果。
export function weightedPick(entries, random = Math.random) {
  if (!Array.isArray(entries) || entries.length === 0) throw new Error("weightedPick：权重池不能为空");
  let total = 0;
  for (const entry of entries) {
    if (!Number.isFinite(entry.weight) || entry.weight < 0) throw new Error(`weightedPick：非法权重 ${entry.weight}`);
    total += entry.weight;
  }
  if (total <= 0) throw new Error("weightedPick：权重总和必须为正");
  let roll = random() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) return entry.item;
  }
  return entries.at(-1).item;
}
