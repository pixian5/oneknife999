// 《一刀999》静态配置：职业、怪物资料、掉落池与运行环境标记。
// 只包含数据与纯函数，不依赖游戏运行时状态。

// 0.10.25 冷启动分段：config 是 main.js 的第一个静态依赖，这里代表「首个业务 JS 开始执行」。
if (typeof performance !== "undefined" && performance.mark) performance.mark("boot:first-js");

export const STORAGE_KEY = "oneknife999-prototype-save-v4";
export const LEGACY_STORAGE_KEY = "oneknife999-prototype-save-v3";
export const LEGACY_STORAGE_KEY_V2 = "oneknife999-prototype-save-v2";
// 允许在无 DOM 环境（如 Node 单测、未来服务端共享）导入本模块
const hasWindow = typeof window !== "undefined";
const URL_FLAGS = new URLSearchParams(hasWindow ? window.location.search : "");
const LOCAL_TEST_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
export const TEST_MODE = hasWindow && LOCAL_TEST_HOSTS.has(window.location.hostname) && URL_FLAGS.has("e2e");
export const FAST_FORWARD = TEST_MODE && URL_FLAGS.has("fast");
// 0.6.0 P0 行为系统开关（仅测试用）：`?e2e=1&noabilities=1` 关闭全部怪物行为，
// 用于 A/B 对照量化「行为系统对难度的真实影响」。生产环境（非 e2e）恒为 false。
export const ABILITIES_ENABLED = !(TEST_MODE && URL_FLAGS.has("noabilities"));
// 0.8.35 施法前摇/后摇开关：真实玩家恒开；e2e 默认快进（跳过前摇，保探针/回归节奏不变），
// 需要测真实施法链路时加 &realcast=1（与 noabilities 同款 A/B 手法）。
export const CAST_TIMING_ENABLED = !TEST_MODE || URL_FLAGS.has("realcast");
// 0.7.3 细粒度消融：`noabilities` 是总闸，下面三个正交开关分别只关一类行为，
// 用来定位「第 30 关的死亡压力到底来自攻击形态、被动，还是亡语」。
// 语义约定：noabilities 全关；其余三个开关在总闸关闭时无意义（已随总闸一起失效）。
export const ATTACK_SHAPES_ENABLED = ABILITIES_ENABLED && !(TEST_MODE && URL_FLAGS.has("noabishapes"));
export const PASSIVES_ENABLED = ABILITIES_ENABLED && !(TEST_MODE && URL_FLAGS.has("noabipassives"));
export const DEATH_EFFECTS_ENABLED = ABILITIES_ENABLED && !(TEST_MODE && URL_FLAGS.has("noabideath"));

// 0.10.45：职业完整数值/技能在 classes/*.js，按当前职业动态加载。
// CLASSES 先保留菜单所需元数据，ensureClassConfig() 选职业后把完整配置合并进来。
export const CLASSES = {
  warrior: {
    name: "战士",
    glyph: "刃",
    color: "#e7b36b",
    subtitle: "贴身爆发 · 追击 · 承伤",
    statLabel: "生命 350 · 怒气 100"
  },
  mage: {
    name: "法师",
    glyph: "焰",
    color: "#78b6ec",
    subtitle: "远程群攻 · 区域控制 · 清怪",
    statLabel: "生命 90 · 法力 240"
  },
  taoist: {
    name: "道士",
    glyph: "符",
    color: "#a88ce3",
    subtitle: "持续输出 · 治疗 · 召唤",
    statLabel: "生命 280 · 符力 160"
  }
};

const CLASS_LOADERS = {
  warrior: () => import("./classes/warrior.js"),
  mage: () => import("./classes/mage.js"),
  taoist: () => import("./classes/taoist.js")
};

// 只拉当前职业的完整配置；重复调用直接复用已合并对象。
export async function ensureClassConfig(classId) {
  const def = CLASSES[classId];
  if (!def) return null;
  if (def.skills) return def;
  const module = await CLASS_LOADERS[classId]();
  Object.assign(def, module.default);
  return def;
}

export const COMMON_DROPS = [
  {
    name: "生命药水",
    kind: "health_potion",
    slot: "consumable",
    quality: "blue",
    glyph: "药",
    color: "#f16d66",
    desc: "拾取后增加 1 瓶生命药水",
    weight: 36
  },
  {
    name: "回元露",
    kind: "resource_potion",
    slot: "consumable",
    quality: "blue",
    glyph: "露",
    color: "#78b6ec",
    desc: "拾取后恢复 35% 职业资源",
    weight: 24
  },
  {
    name: "散落金币袋",
    kind: "gold",
    slot: "currency",
    quality: "white",
    glyph: "金",
    color: "#e7b36b",
    desc: "拾取后获得一小袋金币",
    weight: 20
  }
];

// ============ 0.2.5 装备 / 强化 / 词缀 / 技能升级 / PK 配置（对齐 docs/02、03、05、11） ============

// 12 装备部位（docs/03）：键名即存档与 equipment 对象的字段；hp 为该部位提供的固定生命加成。
export const EQUIPMENT_SLOTS = {
  weapon: { label: "武器", glyph: "刃", hp: 0 },
  helmet: { label: "头盔", glyph: "盔", hp: 40 },
  neck: { label: "项链", glyph: "玉", hp: 45 },
  armor: { label: "衣服", glyph: "甲", hp: 60 },
  braceletL: { label: "左手镯", glyph: "镯", hp: 20 },
  braceletR: { label: "右手镯", glyph: "镯", hp: 20 },
  ringL: { label: "左戒指", glyph: "戒", hp: 15 },
  ringR: { label: "右戒指", glyph: "戒", hp: 15 },
  belt: { label: "腰带", glyph: "带", hp: 30 },
  boots: { label: "靴子", glyph: "靴", hp: 0 },
  medal: { label: "勋章", glyph: "勋", hp: 35 },
  talisman: { label: "玉佩", glyph: "佩", hp: 35 }
};
export const EQUIPMENT_SLOT_KEYS = Object.keys(EQUIPMENT_SLOTS);

// 强化 +1~+15（docs/03）：失败不降级、不销毁；+10 起失败积累祝福值，满 100 下一次必成。
// 金币消耗 = ENHANCE_BASE_COST × 1.5^(目标等级)；+8 起额外消耗 1 件材料类物品。
export const ENHANCE_RULES = {
  max: 15,
  baseCost: 70,
  costGrowth: 1.5,
  materialFromLevel: 8,
  rates: [
    { from: 1, to: 5, rate: 1.0, blessingOnFail: 0 },
    { from: 6, to: 8, rate: 0.7, blessingOnFail: 15 },
    { from: 9, to: 12, rate: 0.4, blessingOnFail: 12 },
    { from: 13, to: 15, rate: 0.2, blessingOnFail: 10 }
  ],
  powerStep: 0.08 // 每级强化按基础 power 的 8% 提升有效战力
};

// 0.11.244：强化继承（按部位）——换装不再把强化等级砸掉，只付一笔「重铸工费」。
// 背景：深层掉落已经比百图装备强 20%~60%，但只要身上那件强化过 +10 以上，
// 换装就等于把几万金币作废 → 玩家永远不换，深层成长在真实游戏里完全不可见（模拟器也测不出来）。
// 口径：继承旧件的全部等级，旧件等级清零（留在背包可再强化）；工费按等级线性，不吃复利。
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
  if ((Number(gold) || 0) < fee) return { canInherit: false, level, fee, reason: `金币不足（继承 +${level} 需要 ${fee}）` };
  return { canInherit: true, level, fee, reason: "" };
}

// 关卡通关奖励（docs/03 确定性目标：首领印记与基础材料）。
// checkMapCompletion 发放，任务链任务卡同步展示，避免奖励文案与发放漂移。
export const QUEST_REWARD = { gold: 60, marks: 8 };

// 拆解返还的基础强化材料模板（docs/03：拆解返还 50% 基础强化材料）。
// 与生成地图的「黑铁矿石」同名同品质，掉落与拆解共用堆叠。
export const BASIC_MATERIAL = {
  name: "黑铁矿石",
  slot: "material",
  quality: "blue",
  glyph: "矿",
  power: 0,
  value: 30,
  color: "#78b6ec",
  desc: "基础强化材料，+8 起强化消耗 1 件；可堆叠"
};

// 强化结算纯函数：返回 { canEnhance, reason, cost, materialNeeded, rate }。
export function enhanceQuote(item, playerGold, inventory) {
  const level = item?.enhance || 0;
  if (!item || item.slot === "material" || item.slot === "consumable" || item.slot === "currency")
    return { canEnhance: false, reason: "该物品不能强化", cost: 0, materialNeeded: 0, rate: 0 };
  if (level >= ENHANCE_RULES.max) return { canEnhance: false, reason: "已达强化上限 +15", cost: 0, materialNeeded: 0, rate: 0 };
  const target = level + 1;
  const tier = ENHANCE_RULES.rates.find((rule) => target >= rule.from && target <= rule.to) || ENHANCE_RULES.rates.at(-1);
  const cost = Math.round(ENHANCE_RULES.baseCost * Math.pow(ENHANCE_RULES.costGrowth, target));
  const materialNeeded = target >= ENHANCE_RULES.materialFromLevel ? 1 : 0;
  const hasMaterial = !materialNeeded || (inventory || []).some((entry) => entry.slot === "material");
  const rate = item.blessing >= 100 ? 1 : tier.rate;
  if (playerGold < cost) return { canEnhance: false, reason: `金币不足（需要 ${cost}）`, cost, materialNeeded, rate };
  if (!hasMaterial) return { canEnhance: false, reason: "+8 起需要 1 件材料类物品", cost, materialNeeded, rate };
  return { canEnhance: true, reason: "", cost, materialNeeded, rate };
}

// 词缀池（docs/03 七组的原型子集：主属性 / 生存 / 资源）。
// value 为随关号缩放的区间；随机数由调用方注入，保证可单测。
export const AFFIX_POOL = [
  { group: "主属性", key: "attack", label: "攻击", base: 4, perStage: 0.35 },
  { group: "生存", key: "hp", label: "生命", base: 14, perStage: 1.1 },
  { group: "生存", key: "defense", label: "防御", base: 1, perStage: 0.16 },
  { group: "资源", key: "regen", label: "恢复", base: 1, perStage: 0.06, percent: true }
];

// 0.11.194 灰烬专属词缀池：只有灰烬难度（百图通关 + 深层 10 层）的掉落才可能带这两条，
// 是这一档在数值放大之外的第一处玩法差异——装备上出现「收割 / 爆裂」，清图节奏直接从「磨死一只」变成「连锁清场」。
// base / perStage 与基础池同样的关号缩放口径；效果在击杀结算（defeat）里统一触发。
export const ASHEN_AFFIX_POOL = [
  { group: "灰烬", key: "killHeal", label: "收割", base: 6, perStage: 0.9, ashenOnly: true },
  { group: "灰烬", key: "killBurst", label: "爆裂", base: 5, perStage: 0.8, ashenOnly: true }
];

// 0.8.25 首领印记出口（docs/07「首领印记 → 消耗：绑定过渡橙装」）：八件过渡套。
// 定价 800/件——百图通关实测约 4300 印记 ≈ 5 件、两轮集齐，对应设计文档
// 「30 天约 810 印记、约 37 天集齐八件」在原型回合粒度上的取整（800 也是旧 HUD 的遗留阈值）。
// 八件取八个不重复类别槽（武器/头盔/衣服/项链/腰带/靴子/勋章/玉佩）；左右成对槽不进套装，
// 避免「同款两件」稀释收集感。词缀手写固定值（兑换是确定收益，不做随机开箱）。
export const MARKS_SET_PRICE = 800;
export const MARKS_SET = [
  {
    slot: "weapon",
    name: "烬誓·过渡长锋",
    power: 210,
    affixes: [
      { group: "主属性", key: "attack", label: "攻击", value: 28 },
      { group: "生存", key: "hp", label: "生命", value: 80 }
    ]
  },
  {
    slot: "armor",
    name: "烬誓·过渡胸甲",
    power: 170,
    affixes: [
      { group: "生存", key: "hp", label: "生命", value: 120 },
      { group: "生存", key: "defense", label: "防御", value: 6 }
    ]
  },
  {
    slot: "helmet",
    name: "烬誓·过渡面甲",
    power: 140,
    affixes: [
      { group: "生存", key: "hp", label: "生命", value: 90 },
      { group: "生存", key: "defense", label: "防御", value: 4 }
    ]
  },
  {
    slot: "neck",
    name: "烬誓·过渡颈环",
    power: 120,
    affixes: [
      { group: "主属性", key: "attack", label: "攻击", value: 16 },
      { group: "生存", key: "hp", label: "生命", value: 70 }
    ]
  },
  {
    slot: "boots",
    name: "烬誓·过渡战靴",
    power: 110,
    affixes: [
      { group: "生存", key: "hp", label: "生命", value: 60 },
      { group: "资源", key: "regen", label: "恢复", value: 2, percent: true }
    ]
  },
  {
    slot: "belt",
    name: "烬誓·过渡束带",
    power: 105,
    affixes: [
      { group: "生存", key: "hp", label: "生命", value: 70 },
      { group: "生存", key: "defense", label: "防御", value: 3 }
    ]
  },
  {
    slot: "medal",
    name: "烬誓·过渡勋章",
    power: 95,
    affixes: [
      { group: "主属性", key: "attack", label: "攻击", value: 12 },
      { group: "生存", key: "defense", label: "防御", value: 3 }
    ]
  },
  {
    slot: "talisman",
    name: "烬誓·过渡玉佩",
    power: 95,
    affixes: [
      { group: "主属性", key: "attack", label: "攻击", value: 10 },
      { group: "生存", key: "hp", label: "生命", value: 50 }
    ]
  }
];

// 技能升级（docs/02「每级提高倍率」的原型简化：每级 +6% 技能倍率，上限 10 级）。
export const SKILL_UPGRADE = { maxLevel: 10, multiplierPerLevel: 0.06, pointsPerLevel: 1 };

// PK 单机演示（docs/05）：主动击杀白名武者 +100 罪恶值；≥300 红名；红名死亡掉落 1 件穿戴装备；
// 20 级前不能主动攻击玩家；罪恶值只在危险区击杀普通怪时下降（每只 -2），安全区挂机不下降。
export const PK_RULES = {
  minLevelToAttack: 20,
  sinPerKill: 100,
  redNameThreshold: 300,
  sinDecayPerDangerKill: 2,
  dropOnRedDeath: 1
};

// 装备有效战力：基础 power + 强化加成 + 攻击词缀。
export function effectiveItemPower(item) {
  if (!item) return 0;
  const enhance = item.enhance || 0;
  const affixAttack = (item.affixes || []).filter((affix) => affix.key === "attack").reduce((sum, affix) => sum + affix.value, 0);
  return Math.round((item.power || 0) * (1 + ENHANCE_RULES.powerStep * enhance) + affixAttack);
}

// 装备提供的生命加成：部位固定值 + 生命词缀（强化不放大生命）。
export function equipmentHpBonus(item, slotKey) {
  if (!item) return 0;
  const slotBase = EQUIPMENT_SLOTS[slotKey]?.hp || 0;
  const affixHp = (item.affixes || []).filter((affix) => affix.key === "hp").reduce((sum, affix) => sum + affix.value, 0);
  return slotBase + affixHp;
}

// 装备提供的防御加成：防御词缀之和（原型不做部位基础防御）。
export function equipmentDefenseBonus(item) {
  if (!item) return 0;
  return (item.affixes || []).filter((affix) => affix.key === "defense").reduce((sum, affix) => sum + affix.value, 0);
}

// 0.11.194：灰烬词缀汇总。收割 = 击杀回血（每件叠加，取整数）；爆裂 = 击杀时对周围敌人的溅射伤害。
// 两个函数都只读装备，不碰全局状态，便于单测与未来服务端复用。
function sumAffix(equipment, key) {
  return Object.values(equipment || {}).reduce(
    (sum, item) =>
      sum + (item?.affixes || []).filter((affix) => affix.key === key).reduce((acc, affix) => acc + (Number(affix.value) || 0), 0),
    0
  );
}

export function killHealBonus(equipment = {}) {
  return Math.max(0, Math.round(sumAffix(equipment, "killHeal")));
}

export function killBurstBonus(equipment = {}) {
  return Math.max(0, Math.round(sumAffix(equipment, "killBurst")));
}

// 装备三围汇总（0.4.0）：一次算全「有效战力 / 生命加成 / 防御加成」。
// 面板、装备预览、重铸对比共用同一个入口，避免出现「预览值」和「穿上后的面板值」两套算法。
export function equipmentTotals(equipment = {}) {
  const totals = { power: 0, hp: 0, defense: 0 };
  for (const slotKey of EQUIPMENT_SLOT_KEYS) {
    const item = equipment?.[slotKey];
    if (!item) continue;
    totals.power += effectiveItemPower(item);
    totals.hp += equipmentHpBonus(item, slotKey);
    totals.defense += equipmentDefenseBonus(item);
  }
  return totals;
}
