// 纯函数单元测试：城镇杂货商与词缀重铸（shop.js）。运行方式：npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import { AFFIX_POOL } from "../../game/src/config.js";
import {
  SHOP_GOODS,
  DEEP_POTION_PRICE,
  shopPrice,
  REFORGE_RULES,
  buyShopItem,
  potionBulkQuote,
  reforgeQuote,
  reforgeAffix,
  MARKS_SET_ID,
  marksSetItem,
  buyMarksSetItem
} from "../../game/src/shop.js";
import { BOSS_MARKS_GAIN, MARKS_SET, MARKS_SET_PRICE } from "../../game/src/marks-set.js";
import { computeKillReward } from "../../game/src/combat.js";

// 队列式假随机：按顺序返回随机值，用尽后回退 0，保证重铸结果可复现。
const queueRandom = (values) => {
  const queue = [...values];
  return () => (queue.length ? queue.shift() : 0);
};

test("SHOP_GOODS：商品 id 唯一、价格为整数且大于 0，覆盖药水 / 材料 / 重铸卷三类出口", () => {
  const ids = SHOP_GOODS.map((good) => good.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const good of SHOP_GOODS) {
    assert.ok(Number.isInteger(good.price) && good.price > 0, `${good.id} 价格应为正整数`);
    assert.ok(["potion", "material", "scroll"].includes(good.effect), `${good.id} effect 非法`);
  }
  assert.deepEqual(SHOP_GOODS.map((good) => good.effect).sort(), ["material", "potion", "scroll"]);
});

test("buyShopItem：金币足够时放行，金币不足与未知商品都返回可读原因", () => {
  const potion = SHOP_GOODS.find((good) => good.effect === "potion");
  const ok = buyShopItem(potion.id, { gold: potion.price });
  assert.equal(ok.ok, true);
  assert.equal(ok.price, potion.price);
  assert.equal(ok.good.id, potion.id);

  const poor = buyShopItem(potion.id, { gold: potion.price - 1 });
  assert.equal(poor.ok, false);
  assert.match(poor.reason, /金币不足/);

  // 0.11.421：上限生效的地图（深层/灰烬后段）买到上限即拦，不限地图（cap = -1）逐字照旧。
  const capped = buyShopItem(potion.id, { gold: 9999, potion: 4, potionCap: 4 });
  assert.equal(capped.ok, false);
  assert.match(capped.reason, /最多携带 4 瓶/);
  const belowCap = buyShopItem(potion.id, { gold: 9999, potion: 3, potionCap: 4 });
  assert.equal(belowCap.ok, true);
  const unlimited = buyShopItem(potion.id, { gold: 9999, potion: 99, potionCap: -1 });
  assert.equal(unlimited.ok, true);
  // 上限只约束药水：同一张图上买矿石/卷轴不受药水满影响。
  const oreCapped = buyShopItem("material", { gold: 9999, potion: 4, potionCap: 4 });
  assert.equal(oreCapped.ok, true);

  const unknown = buyShopItem("not-a-good", { gold: 99999 });
  assert.equal(unknown.ok, false);
  assert.equal(unknown.good, null);
});

test("reforgeQuote：缺装备 / 缺卷 / 金币不足分别拦截，齐备时给出金币成本", () => {
  const item = { id: "eq-1", name: "矿道旧刃", slot: "weapon", power: 40, enhance: 0, affixes: [] };
  assert.equal(reforgeQuote(null, { gold: 9999, scrolls: 9 }).canReforge, false);
  assert.match(reforgeQuote(null, { gold: 9999, scrolls: 9 }).reason, /没有穿戴装备/);

  const noScroll = reforgeQuote(item, { gold: 9999, scrolls: 0 });
  assert.equal(noScroll.canReforge, false);
  assert.match(noScroll.reason, /缺少词缀重铸卷/);
  assert.equal(noScroll.cost, REFORGE_RULES.baseGold);

  const noGold = reforgeQuote(item, { gold: noScroll.cost - 1, scrolls: 1 });
  assert.equal(noGold.canReforge, false);
  assert.match(noGold.reason, /金币不足/);

  const ready = reforgeQuote(item, { gold: noScroll.cost, scrolls: 1 });
  assert.equal(ready.canReforge, true);
  assert.equal(ready.scrollNeeded, 1);
});

test("reforgeQuote：强化等级与词缀条数都会推高金币成本（后期重铸更贵）", () => {
  const base = { id: "eq-1", name: "矿道旧刃", slot: "weapon", power: 40, enhance: 0, affixes: [] };
  const plain = reforgeQuote(base, { gold: 99999, scrolls: 1 }).cost;
  const enhanced = reforgeQuote({ ...base, enhance: 5 }, { gold: 99999, scrolls: 1 }).cost;
  const affixed = reforgeQuote({ ...base, affixes: [{ key: "attack", label: "攻击", value: 6 }] }, { gold: 99999, scrolls: 1 }).cost;
  assert.equal(enhanced, plain + REFORGE_RULES.enhanceStep * 5);
  assert.equal(affixed, plain + REFORGE_RULES.perAffix);
});

test("reforgeAffix：只重掷被选中的那一条，其余词缀保持不变", () => {
  const item = {
    id: "eq-2",
    name: "灰烬护符",
    slot: "neck",
    power: 55,
    affixes: [
      { group: "主属性", key: "attack", label: "攻击", value: 7 },
      { group: "生存", key: "defense", label: "防御", value: 3 }
    ]
  };
  const original = JSON.parse(JSON.stringify(item));
  // 随机序列：选中第 0 条 → 候选池取第 0 个（排除仍存在的防御）→ 数值系数 0
  const result = reforgeAffix(item, { level: 1, random: queueRandom([0, 0, 0]) });
  assert.equal(result.index, 0);
  assert.equal(result.oldAffix.key, "attack");
  // 剩余词缀里已有 defense，因此新词缀不可能是 defense
  assert.notEqual(result.newAffix.key, "defense");
  assert.equal(result.item.affixes.length, 2);
  assert.deepEqual(result.item.affixes[1], original.affixes[1]);
  // 纯函数：不修改传入装备
  assert.deepEqual(item, original);
});

test("reforgeAffix：白板装备重铸会新附一条词缀（避免无法使用的死路）", () => {
  const item = { id: "eq-3", name: "矿道旧刃", slot: "weapon", power: 32 };
  const result = reforgeAffix(item, { level: 1, random: queueRandom([0, 0]) });
  assert.equal(result.index, -1);
  assert.equal(result.oldAffix, null);
  assert.equal(result.item.affixes.length, 1);
  assert.equal(result.item.affixes[0].key, AFFIX_POOL[0].key);
  assert.ok(result.item.affixes[0].value >= 1);
});

test("reforgeAffix：候选池耗尽时回退到完整词缀池，仍只保留原有条数", () => {
  // 4 条词缀已覆盖整个池；重掷第 0 条后，候选池为空 → 回退完整池。
  const item = {
    id: "eq-4",
    name: "满词缀玉佩",
    slot: "talisman",
    power: 80,
    affixes: AFFIX_POOL.map((entry) => ({
      group: entry.group,
      key: entry.key,
      label: entry.label,
      value: 2,
      percent: Boolean(entry.percent)
    }))
  };
  const result = reforgeAffix(item, { level: 1, random: queueRandom([0, 0, 0]) });
  assert.equal(result.item.affixes.length, AFFIX_POOL.length);
  assert.ok(result.newAffix.value >= 1);
});

test("reforgeQuote：锁定词缀（≥2 条）报价 ×1.8；单条词缀锁定无效", () => {
  const item = {
    id: "eq-lock",
    name: "测试锁刃",
    slot: "weapon",
    power: 40,
    enhance: 0,
    affixes: [
      { group: "生存", key: "hp", label: "生命", value: 30 },
      { group: "主属性", key: "attack", label: "攻击", value: 8 }
    ]
  };
  const base = reforgeQuote(item, { gold: 99999, scrolls: 9 });
  assert.equal(base.canReforge, true);
  assert.equal(base.lockActive, false);
  const locked = reforgeQuote(item, { gold: 99999, scrolls: 9, lockIndex: 0 });
  assert.equal(locked.lockActive, true);
  assert.equal(locked.cost, Math.round(base.cost * 1.8), "锁定报价 = 基础 ×1.8 取整");
  // 越界下标与单条词缀：锁定不生效，报价与基础一致
  assert.equal(reforgeQuote(item, { gold: 99999, scrolls: 9, lockIndex: 5 }).lockActive, false);
  const single = { ...item, affixes: item.affixes.slice(0, 1) };
  assert.equal(reforgeQuote(single, { gold: 99999, scrolls: 9, lockIndex: 0 }).lockActive, false);
});

test("reforgeAffix：锁定词缀不被重掷，非锁定槽位在剩余词缀里重掷", () => {
  const lockedAffix = { group: "生存", key: "hp", label: "生命", value: 30 };
  const otherAffix = { group: "主属性", key: "attack", label: "攻击", value: 8 };
  const item = { id: "eq-lock", slot: "weapon", power: 40, affixes: [lockedAffix, otherAffix] };
  // 假随机 0 → 候选下标取首位（锁定 0 时唯一候选是 1）；0 → 池首位；0.5 → 数值系数
  const result = reforgeAffix(item, { level: 20, random: queueRandom([0, 0, 0.5]), lockIndex: 0 });
  assert.equal(result.index, 1, "只重掷非锁定槽位");
  assert.equal(result.item.affixes[0], lockedAffix, "锁定词缀对象原样保留");
  assert.notEqual(result.item.affixes[1], otherAffix, "另一条被重掷（对象被替换，允许抽回同 key 新值）");
  // 锁定 1 时唯一候选是 0
  const flipped = reforgeAffix(item, { level: 20, random: queueRandom([0, 0, 0.5]), lockIndex: 1 });
  assert.equal(flipped.index, 0);
  assert.equal(flipped.item.affixes[1], otherAffix);
  // 不传锁定：行为与旧版一致（下标从全部词缀里抽）
  const unlocked = reforgeAffix(item, { level: 20, random: queueRandom([0, 0, 0.5]) });
  assert.equal(unlocked.index, 0);
});

// 0.8.25 印记兑换（docs/07）：八件绑定过渡橙装。
test("buyMarksSetItem：印记门槛、每部位限兑一次与物品契约", () => {
  // 八件套必须覆盖八个不同槽位，否则「八件」名不副实。
  assert.equal(MARKS_SET.length, 8);
  assert.equal(new Set(MARKS_SET.map((entry) => entry.slot)).size, 8);

  const poor = buyMarksSetItem("weapon", { marks: MARKS_SET_PRICE - 1, owned: [] });
  assert.equal(poor.ok, false, "印记不足应拒绝");
  assert.ok(poor.reason.includes("首领印记不足"), poor.reason);

  const dup = buyMarksSetItem("weapon", { marks: MARKS_SET_PRICE * 10, owned: ["weapon"] });
  assert.equal(dup.ok, false, "已兑换部位应拒绝");
  assert.ok(dup.reason.includes("已兑换"), dup.reason);

  const ok = buyMarksSetItem("weapon", { marks: MARKS_SET_PRICE, owned: [] });
  assert.equal(ok.ok, true);
  assert.equal(ok.price, MARKS_SET_PRICE);
  assert.equal(ok.item.slot, "weapon");
  assert.equal(ok.item.quality, "orange", "过渡套必须是橙装");
  assert.equal(ok.item.setId, MARKS_SET_ID);
  assert.equal(ok.item.bound, true, "绑定装备标记必须存在");
  assert.ok(ok.item.affixes.length >= 2, "过渡套至少两条固定词缀");

  // 未知槽位与空物品契约
  assert.equal(marksSetItem("nope"), null);
  assert.equal(buyMarksSetItem("nope", { marks: 1e6 }).ok, false);
});

// 0.11.300：商店把「还差 N 枚印记」翻成「约再打 X 个首领」，靠的就是 BOSS_MARKS_GAIN。
// 这个常量必须与 combat.js 的结算同值，否则玩家按商店提示去刷，刷完发现还是差一截。
test("BOSS_MARKS_GAIN：与 combat.js 的首次首领击破结算严格同值", () => {
  const quest = { kills: 5, need: 5, bossDefeated: false, bossMarksAwarded: false, echoEarlyDefeated: false };
  const rule = { mapsPerLevel: 10, kills: 5 };
  const first = computeKillReward({ target: { boss: true }, quest, rule });
  assert.equal(first.marksGain, BOSS_MARKS_GAIN, "首次击破首领的印记数必须等于商店用的常量");
  // 已发过 → 0（一图只发一次），普通怪 → 0：商店文案说的「每个首领」指首次击破
  assert.equal(computeKillReward({ target: { boss: true }, quest: { ...quest, bossMarksAwarded: true }, rule }).marksGain, 0);
  assert.equal(computeKillReward({ target: { boss: false }, quest, rule }).marksGain, 0);
  // 800 印记从 0 起要 23 个首领（ceil(800/35)），商店文案与这里必须算得一致
  assert.equal(Math.ceil(MARKS_SET_PRICE / BOSS_MARKS_GAIN), 23);
});

// 0.11.435：深层补给点药水 8 折。深层 300 秒实测要买 50 瓶（4,500 金），
// 而整十层毛收入只有 4,300 上下 —— 药水钱把整层收益吃干，才把深层价降到 72。
test("深层药水价：只有深层（deep）拿 8 折，城镇与主线逐字不变，其它商品不受影响", () => {
  const potion = SHOP_GOODS.find((good) => good.effect === "potion");
  const ore = SHOP_GOODS.find((good) => good.effect === "material");

  // 城镇：仍按 SHOP_GOODS 原价
  assert.equal(shopPrice(potion, {}), potion.price);
  assert.equal(shopPrice(potion, { deep: false }), potion.price);
  // 深层：药水 72，非药水商品价格不变（深层不是全场打折）
  assert.equal(DEEP_POTION_PRICE, 72);
  assert.equal(shopPrice(potion, { deep: true }), DEEP_POTION_PRICE);
  assert.equal(shopPrice(ore, { deep: true }), ore.price);

  // 单瓶：72 金能买、71 金不能，返回的 price 必须是实付价（不能再报 90）
  const ok = buyShopItem(potion.id, { gold: DEEP_POTION_PRICE, deep: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.price, DEEP_POTION_PRICE);
  const poor = buyShopItem(potion.id, { gold: DEEP_POTION_PRICE - 1, deep: true });
  assert.equal(poor.ok, false);
  assert.equal(poor.price, DEEP_POTION_PRICE);
  assert.match(poor.reason, /需要 72/);

  // 买满：同样 10 瓶，深层 720、城镇 900
  const deepBulk = potionBulkQuote({ gold: 100000, potion: 0, potionCap: -1, deep: true });
  assert.equal(deepBulk.count, 10);
  assert.equal(deepBulk.price, 720);
  const townBulk = potionBulkQuote({ gold: 100000, potion: 0, potionCap: -1 });
  assert.equal(townBulk.price, 900);
  // 只够 5 瓶（360 金）时按 72 收缩，不按 90 少卖一瓶
  const shrink = potionBulkQuote({ gold: 360, potion: 0, potionCap: -1, deep: true });
  assert.equal(shrink.count, 5);
  assert.equal(shrink.price, 360);
});

// 0.11.426：一次买满生命药水。深层一趟 7–10 瓶，逐瓶点是重复劳动；数量必须由三件事同时收缩：
// 本图携带上限余量、金币买得起的瓶数、单次上限（默认 10）。任何一条到顶都不能「半买」后还报成功。
test("potionBulkQuote：上限 / 金币 / 单次上限三者取小，且到上限给出可读理由", () => {
  // 常规图（cap = -1）：买满 10 瓶
  const open = potionBulkQuote({ gold: 100000, potion: 3, potionCap: -1 });
  assert.equal(open.ok, true);
  assert.equal(open.count, 10);
  assert.equal(open.price, 900);
  assert.equal(open.potionAfter, 13);

  // 烬火道士深层（cap = 2）、已带 0：只能买 2 瓶
  const capped = potionBulkQuote({ gold: 100000, potion: 0, potionCap: 2 });
  assert.equal(capped.count, 2);
  assert.equal(capped.price, 180);
  assert.equal(capped.potionAfter, 2);

  // 已带满：一瓶都不卖，理由里必须带上限数字（玩家要知道为什么点不动）
  const full = potionBulkQuote({ gold: 100000, potion: 2, potionCap: 2 });
  assert.equal(full.ok, false);
  assert.equal(full.count, 0);
  assert.match(full.reason, /最多携带 2 瓶/);

  // 金币只够 3 瓶：按买得起的瓶数收缩，不能报「买满 10 瓶」再扣不起来
  const poor = potionBulkQuote({ gold: 300, potion: 0, potionCap: -1 });
  assert.equal(poor.ok, true);
  assert.equal(poor.count, 3);
  assert.equal(poor.price, 270);

  // 连一瓶都买不起：ok=false 且说清每瓶价格
  const broke = potionBulkQuote({ gold: 10, potion: 0, potionCap: -1 });
  assert.equal(broke.ok, false);
  assert.match(broke.reason, /金币不足（每瓶 90/);
});
