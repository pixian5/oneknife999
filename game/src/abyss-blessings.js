// 《一刀999》深层祝福卡池（0.10.79）。
// 只负责“卡池 / 抽卡 / 叠层 / 汇总”，不依赖 DOM 与游戏全局状态；
// main.js 后续只消费汇总结果，UI 放懒包，避免首屏预算被卡池定义撑大。
//
// 设计约束：
// - 同一次深层行程内，每 5 层从可用卡池抽 3 张，不重复；
// - 抽卡由 runSeed + floor 确定性生成，读档后同一层不重 roll；
// - 每张卡有叠层上限，达到上限后不再进入候选池；
// - 所有效果都用“基础值 + 每层增量”的纯数值描述，便于单测与后续调参。

// 汇总上限：既防止叠层越界，也防止后续加卡时把数值推爆。
// 乘法类 min 为 1（不会被减益卡拉到 1 以下），冷却类单独允许降到 0.76。
export const ABYSS_BLESSING_CAPS = Object.freeze({
  damageMult: { min: 1, max: 1.3 },
  cooldownMult: { min: 0.76, max: 1 },
  skillDamageMult: { min: 1, max: 1.24 },
  maxHpMult: { min: 1, max: 1.36 },
  defenseMult: { min: 1, max: 1.3 },
  regenPctPer5s: { min: 0, max: 0.04 },
  goldMult: { min: 1, max: 1.45 },
  expMult: { min: 1, max: 1.45 },
  moveSpeedMult: { min: 1, max: 1.12 },
  potionDropMult: { min: 1, max: 1.2 }
});

// 空汇总的基准值：乘法类为 1，回复类为 0。
export const BASE_BLESSING_STATS = Object.freeze({
  damageMult: 1,
  cooldownMult: 1,
  skillDamageMult: 1,
  maxHpMult: 1,
  defenseMult: 1,
  regenPctPer5s: 0,
  goldMult: 1,
  expMult: 1,
  moveSpeedMult: 1,
  potionDropMult: 1
});

// 首批 10 张卡。tier 暂时全部 common，先不做稀有度/重掷。
export const ABYSS_BLESSINGS = Object.freeze([
  {
    id: "edge",
    name: "锋锐",
    category: "offense",
    tier: "common",
    maxStacks: 3,
    desc: "伤害 +10%",
    effect: { stat: "damageMult", perStack: 0.1 }
  },
  {
    id: "haste",
    name: "疾风",
    category: "offense",
    tier: "common",
    maxStacks: 3,
    desc: "攻击冷却 -8%",
    effect: { stat: "cooldownMult", perStack: -0.08 }
  },
  {
    id: "focus",
    name: "破势",
    category: "offense",
    tier: "common",
    maxStacks: 2,
    desc: "技能伤害 +12%",
    effect: { stat: "skillDamageMult", perStack: 0.12 }
  },
  {
    id: "tough",
    name: "坚韧",
    category: "defense",
    tier: "common",
    maxStacks: 3,
    desc: "最大生命 +12%",
    effect: { stat: "maxHpMult", perStack: 0.12 }
  },
  {
    id: "iron",
    name: "铁壁",
    category: "defense",
    tier: "common",
    maxStacks: 3,
    desc: "防御 +10%",
    effect: { stat: "defenseMult", perStack: 0.1 }
  },
  {
    id: "regen",
    name: "回春",
    category: "defense",
    tier: "common",
    maxStacks: 2,
    desc: "每 5 秒回复 2% 最大生命",
    effect: { stat: "regenPctPer5s", perStack: 0.02 }
  },
  {
    id: "greed",
    name: "猎金",
    category: "utility",
    tier: "common",
    maxStacks: 3,
    desc: "金币 +15%",
    effect: { stat: "goldMult", perStack: 0.15 }
  },
  {
    id: "insight",
    name: "悟道",
    category: "utility",
    tier: "common",
    maxStacks: 3,
    desc: "经验 +15%",
    effect: { stat: "expMult", perStack: 0.15 }
  },
  {
    id: "swift",
    name: "疾行",
    category: "utility",
    tier: "common",
    maxStacks: 2,
    desc: "移动速度 +6%",
    effect: { stat: "moveSpeedMult", perStack: 0.06 }
  },
  {
    id: "pouch",
    name: "药囊",
    category: "utility",
    tier: "common",
    maxStacks: 2,
    desc: "药水掉落率 +10%",
    effect: { stat: "potionDropMult", perStack: 0.1 }
  }
]);

const BLESSING_BY_ID = new Map(ABYSS_BLESSINGS.map((card) => [card.id, card]));

// 按 id 取卡；未知 id 返回 null，调用方必须显式处理，避免静默加错卡。
export function getBlessing(id) {
  return BLESSING_BY_ID.get(String(id || "")) || null;
}

// 返回卡池副本，防止调用方直接改常量数组。
export function listBlessings() {
  return ABYSS_BLESSINGS.slice();
}

// 取整并限制在 0..maxStacks；负数、NaN、Infinity 都按 0 处理。
function normalizeStacks(value, maxStacks) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.min(maxStacks, number);
}

// 把任意存档值净化成 [{ id, stacks }]：
// - 支持数组 [{id,stacks}]、字符串 id、对象 { id: stacks } 三种历史形态；
// - 丢弃未知 id、0 层、重复项合并；
// - 超过单卡上限的层数截断。
export function sanitizeBlessings(raw) {
  const entries = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object"
      ? Object.entries(raw).map(([id, stacks]) => ({ id, stacks }))
      : [];
  const merged = new Map();
  for (const entry of entries) {
    const id = typeof entry === "string" ? entry : entry?.id;
    const card = getBlessing(id);
    if (!card) continue;
    const stacks = normalizeStacks(typeof entry === "string" ? 1 : entry?.stacks, card.maxStacks);
    if (!stacks) continue;
    const total = Math.min(card.maxStacks, (merged.get(card.id) || 0) + stacks);
    merged.set(card.id, total);
  }
  return [...merged].map(([id, stacks]) => ({ id, stacks }));
}

// 加一张卡；返回新数组，不修改入参。未知 id 或 amount<=0 原样返回净化后的副本。
export function addBlessing(blessings = [], id, amount = 1) {
  const clean = sanitizeBlessings(blessings);
  const card = getBlessing(id);
  const gain = Math.floor(Number(amount));
  if (!card || !Number.isFinite(gain) || gain <= 0) return clean;
  const index = clean.findIndex((entry) => entry.id === card.id);
  if (index >= 0) {
    clean[index] = {
      id: card.id,
      stacks: Math.min(card.maxStacks, clean[index].stacks + gain)
    };
    return clean;
  }
  clean.push({ id: card.id, stacks: Math.min(card.maxStacks, gain) });
  return clean;
}

// FNV-1a：把 runSeed + floor 压成 32 位种子；同输入同输出，便于跨端复现。
export function hashBlessingSeed(runSeed, floor) {
  const text = `${String(runSeed ?? 1)}:${Math.max(1, Math.floor(Number(floor) || 1))}`;
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// mulberry32：轻量确定性 PRNG，避免依赖 Math.random 导致读档重 roll。
function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// 抽 3 张不重复的卡；只从“未达叠层上限”的卡里抽。
// 返回 id 数组（不是对象），方便直接写进存档；UI 用 getBlessing(id) 取详情。
export function drawBlessingChoices({ runSeed = 1, floor = 1, blessings = [], count = 3 } = {}) {
  const limit = Math.max(0, Math.floor(Number(count) || 0));
  if (!limit) return [];
  const current = sanitizeBlessings(blessings);
  const stacksById = new Map(current.map((entry) => [entry.id, entry.stacks]));
  const available = ABYSS_BLESSINGS.filter((card) => (stacksById.get(card.id) || 0) < card.maxStacks);
  if (!available.length) return [];
  const random = mulberry32(hashBlessingSeed(runSeed, floor));
  const shuffled = available.slice();
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const pick = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[pick]] = [shuffled[pick], shuffled[index]];
  }
  return shuffled.slice(0, Math.min(limit, shuffled.length)).map((card) => card.id);
}

// 汇总当前祝福，返回乘法/加法后的最终数值与 active 明细。
// 所有值都按 ABYSS_BLESSING_CAPS 截断；未知 id 由 sanitizeBlessings 丢弃。
export function summarizeBlessings(blessings = []) {
  const summary = { ...BASE_BLESSING_STATS, active: [] };
  for (const entry of sanitizeBlessings(blessings)) {
    const card = getBlessing(entry.id);
    if (!card) continue;
    summary[card.effect.stat] += card.effect.perStack * entry.stacks;
    summary.active.push({
      id: card.id,
      name: card.name,
      stacks: entry.stacks,
      desc: card.desc
    });
  }
  for (const [stat, cap] of Object.entries(ABYSS_BLESSING_CAPS)) {
    summary[stat] = Math.min(cap.max, Math.max(cap.min, Number(summary[stat]) || 0));
    // 保留 4 位小数，避免 0.1 + 0.2 这类浮点噪声进入 HUD/单测。
    summary[stat] = Math.round(summary[stat] * 10000) / 10000;
  }
  return summary;
}
