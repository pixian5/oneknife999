import { AFFIX_POOL, EQUIPMENT_SLOTS, POTION_PRICE, DEEP_POTION_PRICE } from "./config.js";
import { MARKS_SET, MARKS_SET_PRICE } from "./marks-set.js";
import { fmtCount } from "./util.js";

// 《一刀999》城镇杂货商与词缀重铸纯逻辑（0.3.5）。
// 只描述价格、能否购买 / 重铸与重掷结果，不依赖 DOM 与游戏全局状态；
// 随机数由参数注入，金币 / 卷轴数量由调用方传入，便于单元测试。

// 杂货商商品表：effect 决定购买后写回哪个字段。
// 定价按 docs/07 交易经济基线：金币是唯一通用货币，消耗品必须持续消耗才能形成出口。
// 0.11.435：深层军需直供 —— 深层每层补给点按城镇价 8 折供应生命药水。
// 依据（docs/2026-12-29-0440-深层收益真人喝药线两跑-豆包.md + 0.11.435 复测）：
// 深层 300 秒要喝 60+ 瓶、买 50 瓶（4,500 金），而整十层毛收入只有 4,300 上下，
// 药水钱把整层收益吃干；这不是掉落公式错，是补给成本结构问题。
// 只降深层药水，城镇与主线关卡价格逐字不变（90 金），也不改任何战斗数值。
export { DEEP_POTION_PRICE };

// 取某件商品在「当前地图是否深层补给点」下的实价：目前只有药水有深层价。
export function shopPrice(good, { deep = false } = {}) {
  if (!good) return 0;
  return deep && good.effect === "potion" ? DEEP_POTION_PRICE : good.price;
}

export const SHOP_GOODS = [
  {
    id: "potion",
    name: "生命药水",
    effect: "potion",
    price: POTION_PRICE,
    glyph: "药",
    color: "#f16d66",
    desc: "使用后恢复最大生命；城镇与危险区均可补给"
  },
  {
    id: "material",
    name: "黑铁矿石 ×1",
    effect: "material",
    price: 60,
    glyph: "矿",
    color: "#78b6ec",
    desc: "基础强化材料：+8 起强化消耗 1 件，背包内同名堆叠"
  },
  {
    id: "scroll",
    name: "词缀重铸卷",
    effect: "scroll",
    price: 200,
    glyph: "卷",
    color: "#a88ce3",
    desc: "重铸穿戴装备的一条词缀；装备本身没有词缀时可新附一条"
  }
];

// 重铸定价：金币成本随强化等级与词缀条数上升，另需消耗 1 张词缀重铸卷。
// 这样后期装备的重铸更贵，避免「低战力装备反复刷词缀」成为最优解。
export const REFORGE_RULES = {
  baseGold: 120,
  enhanceStep: 40,
  perAffix: 60,
  scrollPerReforge: 1
};

// 0.8.25 印记兑换（docs/07）：首领印记 → 绑定过渡橙装。纯逻辑，扣印记与入包由 main.js 写回。
// setId 供「每部位限兑一次」判定（从背包/穿戴里派生，不新增存档字段）。
export const MARKS_SET_ID = "marks-transition";

export function marksSetItem(slotKey) {
  const def = MARKS_SET.find((entry) => entry.slot === slotKey);
  if (!def) return null;
  return {
    id: `marks-${slotKey}`,
    name: def.name,
    slot: def.slot,
    quality: "orange",
    glyph: EQUIPMENT_SLOTS[def.slot]?.glyph || "装",
    power: def.power,
    value: Math.round(def.power * 1.6),
    color: "#e7b36b",
    desc: `绑定 · 首领印记兑换（${fmtCount(MARKS_SET_PRICE)} 印记）`,
    setId: MARKS_SET_ID,
    bound: true,
    affixes: (def.affixes || []).map((affix) => ({ ...affix }))
  };
}

export function buyMarksSetItem(slotKey, { marks = 0, owned = [] } = {}) {
  const item = marksSetItem(slotKey);
  if (!item) return { ok: false, item: null, price: 0, reason: "杂货商没有这件过渡装备" };
  if (owned.includes(slotKey)) return { ok: false, item, price: MARKS_SET_PRICE, reason: "该部位已兑换过（绑定装备不可重复购买）" };
  if (marks < MARKS_SET_PRICE)
    return {
      ok: false,
      item,
      price: MARKS_SET_PRICE,
      reason: `首领印记不足（需要 ${fmtCount(MARKS_SET_PRICE)}，当前 ${fmtCount(marks)}）`
    };
  return { ok: true, item, price: MARKS_SET_PRICE, reason: "" };
}

// 单件商品购买结算：返回 { ok, good, price, reason }。
// 只做资格判断，不修改任何状态（写回由 main.js 完成）。
export function buyShopItem(goodId, { gold = 0, potion = 0, potionCap = -1, deep = false } = {}) {
  const good = SHOP_GOODS.find((entry) => entry.id === goodId) || null;
  if (!good) return { ok: false, good: null, price: 0, reason: "杂货商没有这件商品" };
  // 0.11.421：携带上限生效的地图（深层按职业限带、灰烬后段限带）里，买到上限就停手。
  // 原因：上限是「进图那一刻」结算的削瓶（见 main.js loadMap），在店里买到 cap 以上后，
  // 下一次进图会把这多出来的瓶直接削掉 —— 玩家花了 90 金币却拿不到任何续航，是纯亏损。
  // 只有在 cap ≥ 0（该地图确实设了上限）且已经带到上限时才拦，其它地图行为逐字不变。
  if (good.effect === "potion" && potionCap >= 0 && potion >= potionCap)
    return {
      ok: false,
      good,
      price: good.price,
      reason: `本图最多携带 ${potionCap} 瓶生命药水（已带 ${potion} 瓶，再买进图会被上限削掉）`
    };
  const price = shopPrice(good, { deep });
  if (gold < price) return { ok: false, good, price, reason: `金币不足（需要 ${fmtCount(price)}）` };
  return { ok: true, good, price, reason: "" };
}

// 0.11.426：一次买满生命药水。深层一趟要 7–10 瓶，逐瓶点 10 次是纯粹的重复劳动
// （探针实测：一趟 3 瓶时 F30 要往返 135 步，改成 10 瓶后同层金币/分 +107%）。
// 只做数量判断不写状态：可买瓶数 = min(maxCount, 上限余量, 金币买得起的瓶数)。
// 返回 { ok, count, price, potionAfter, reason }。
export function potionBulkQuote({ gold = 0, potion = 0, potionCap = -1, maxCount = 10, deep = false } = {}) {
  const good = SHOP_GOODS.find((entry) => entry.id === "potion");
  const unit = shopPrice(good, { deep });
  const capRoom = potionCap >= 0 ? potionCap - potion : maxCount;
  const affordable = Math.floor(Math.max(0, gold) / unit);
  const count = Math.max(0, Math.min(maxCount, capRoom, affordable));
  if (potionCap >= 0 && potion >= potionCap)
    return {
      ok: false,
      count: 0,
      price: 0,
      potionAfter: potion,
      reason: `本图最多携带 ${potionCap} 瓶生命药水（已带 ${potion} 瓶，再买进图会被上限削掉）`
    };
  if (count === 0)
    return { ok: false, count: 0, price: 0, potionAfter: potion, reason: `金币不足（每瓶 ${fmtCount(unit)}，当前 ${fmtCount(gold)}）` };
  return { ok: true, count, price: count * unit, potionAfter: potion + count, reason: "" };
}

// 重铸报价：返回 { canReforge, reason, cost, affixCount, scrollNeeded, lockActive }。
// cost 为金币成本；卷轴单独计数（不足时给出明确原因，方便界面提示）。
// 0.4.2 锁定词缀（P1-4）：lockIndex 指向要保留的词缀（需 ≥2 条词缀才有意义），报价 ×1.8。
export function reforgeQuote(item, { gold = 0, scrolls = 0, lockIndex = null } = {}) {
  const scrollNeeded = REFORGE_RULES.scrollPerReforge;
  if (!item) return { canReforge: false, reason: "该部位没有穿戴装备", cost: 0, affixCount: 0, scrollNeeded, lockActive: false };
  const affixCount = (item.affixes || []).length;
  const lockActive = Number.isInteger(lockIndex) && lockIndex >= 0 && lockIndex < affixCount && affixCount >= 2;
  let cost = Math.round(REFORGE_RULES.baseGold + REFORGE_RULES.enhanceStep * (item.enhance || 0) + REFORGE_RULES.perAffix * affixCount);
  if (lockActive) cost = Math.round(cost * 1.8);
  if (scrolls < scrollNeeded)
    return {
      canReforge: false,
      reason: `缺少词缀重铸卷 ×${fmtCount(scrollNeeded)}（杂货商有售）`,
      cost,
      affixCount,
      scrollNeeded,
      lockActive
    };
  if (gold < cost) return { canReforge: false, reason: `金币不足（需要 ${fmtCount(cost)}）`, cost, affixCount, scrollNeeded, lockActive };
  return { canReforge: true, reason: "", cost, affixCount, scrollNeeded, lockActive };
}

// 重掷一条词缀（纯函数，不修改传入装备）：
// - 已有词缀：随机挑一条重掷，其余词缀保持不变；
// - 没有词缀：新附一条，避免「白板装备无法使用重铸」的死路。
// 新词缀优先避开装备上已有的属性 key，防止同属性重复堆叠。
// 返回 { item, index, oldAffix, newAffix }，index 为 -1 表示新附。
export function reforgeAffix(item, { level = 1, random = Math.random, lockIndex = null } = {}) {
  if (!item) return { item, index: -1, oldAffix: null, newAffix: null };
  const affixes = [...(item.affixes || [])];
  // 锁定词缀不参与重掷：可重掷下标只从非锁定槽位里抽（单条词缀锁定时退化为新附一条）。
  const lockActive = Number.isInteger(lockIndex) && lockIndex >= 0 && lockIndex < affixes.length && affixes.length >= 2;
  const rollableIndexes = lockActive
    ? affixes.map((_, position) => position).filter((position) => position !== lockIndex)
    : affixes.map((_, position) => position);
  const index = rollableIndexes.length ? rollableIndexes[Math.floor(random() * rollableIndexes.length)] : -1;
  const oldAffix = index >= 0 ? affixes[index] : null;
  const keep = index >= 0 ? affixes.filter((_, position) => position !== index) : affixes;
  const candidates = AFFIX_POOL.filter((entry) => !keep.some((affix) => affix.key === entry.key));
  const pool = candidates.length ? candidates : AFFIX_POOL;
  const entry = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
  const scale = entry.base + entry.perStage * Math.max(0, level - 1);
  const value = Math.max(1, Math.round(scale * (0.7 + random() * 0.6)));
  const newAffix = { group: entry.group, key: entry.key, label: entry.label, value, percent: Boolean(entry.percent) };
  const next = index >= 0 ? affixes.map((affix, position) => (position === index ? newAffix : affix)) : [...affixes, newAffix];
  return { item: { ...item, affixes: next }, index, oldAffix, newAffix };
}
