// 0.11.275：死因归并的**唯一实现**（懒包，不进首屏）。
// 背景：0.11.269 章末字幕先有一份 `topCause`，0.11.274 设置面板又有一份 `abyssCauseText` 内的计数，
// 本轮里程碑行要报「死于 中毒×3」是第三处——按计划抽出来，别再复制。
// 输入是 `state.diagnostics.deaths` 的尾部切片，`killer` 已经是人话
// （怪名 / `怪名·反伤` / `地面危险区` / `中毒`），这里只做计数取最多的一条。
//
// 约束：懒包之间可以互相 import（build-bundles 只禁止懒包 import 主包模块），
// 所以 chapter-banner 与 render-hud-panels 共用本模块不会把任何字节带回首屏。

import { EQUIPMENT_SLOTS, enhanceQuote, POTION_PRICE, potionPriceFor } from "./config.js";
import { keyLabel } from "./keybinds.js";
// 0.11.548：深层难度档金币系数与难度解析统一走 endgame.js，避免和击杀结算各算一套。
import { clearedMapCount, deepGoldMult, resolveDifficulty } from "./endgame.js";
import { state } from "./runtime.js";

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

// 0.11.296：死因分布——0.11.294 的 topStuckKiller 只回答「多死于哪个怪」，
// 但深坑卡层的三种对策完全不同：中毒→备解毒药、脚下红圈→练走位、纯怪→换装备。
// 只按 killer 名归类答不了「毒/红圈占了多少」，所以这里做一次归一：
//   ① 死亡瞬间脚下有危险区 → 「脚下危险区」（坐标判定，因果最强）
//   ② killer 本身是中毒 → 「中毒」
//   ③ 其余保留怪名
// 门槛 min=2（死 1 次是偶然）、最多 limit=3 类；并列按先出现（sort 稳定）。
// 纯懒包逻辑：面板（render-hud-panels.js）读取，主包零改动。
export function deathProfile(rows, { limit = 3, min = 2 } = {}) {
  const tally = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const killer = String(row?.killer || "").trim();
    const label = row?.underfoot ? "脚下危险区" : /中毒|毒层/.test(killer) ? "中毒" : killer;
    if (!label) continue;
    tally.set(label, (tally.get(label) ?? 0) + 1);
  }
  return [...tally]
    .filter(([, count]) => count >= Math.max(1, Math.floor(Number(min)) || 1))
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, Math.max(1, Math.floor(Number(limit)) || 1));
}

// 0.11.277：死因「可行动化」——只说「你死于中毒」等于没说，玩家要的是「那下次怎么办」。
// 只在设置面板（玩家主动打开、有空间）追加一句，里程碑行与章末字幕不加：
// 里程碑行一行已经很长，章末字幕只有 3.6 秒且不可点击。
// 匹配顺序有讲究：「裂碑领主·反伤」这类复合标签必须先命中反伤，再轮到别的。
const CAUSE_TIPS = [
  [/反伤/, "反伤期间停手，等红边消失再打——越打自己掉得越快"],
  [/中毒/, "解毒药能立刻清毒；没药就别在绿雾里站桩"],
  [/地面危险区/, "地上红圈先走开，站着挨打最亏"],
  [/追击|锁定/, "被锁定时别直线跑，拐弯拉开再回身"],
  [/回响/, "回响要比它先出手，卡在它抬手前打半套就走"]
];
const DEFAULT_CAUSE_TIP = "先拉开距离，看清它的出手节奏再进";

/**
 * 给死因配一句可执行建议。
 * @param {string} label 死因标签（`topDeathCause().label`）
 * @returns {string} 空标签返回空串；认不出的死因给通用建议
 */
export function causeTip(label) {
  const text = String(label || "").trim();
  if (!text) return "";
  for (const [pattern, tip] of CAUSE_TIPS) if (pattern.test(text)) return tip;
  return DEFAULT_CAUSE_TIP;
}

// 0.11.278：死亡瞬间的**极短**解法（复活 toast 只有一行，字数必须压到 4–6 字）。
// 与 causeTip 分开的理由：这里的目标是「一眼能照做」，不是解释；认不出就不加（宁缺勿滥）。
const SHORT_CAUSE_TIPS = [
  [/反伤/, "反伤先停手"],
  [/中毒/, "备解毒药"],
  [/地面危险区/, "别站红圈"],
  [/追击|锁定/, "拐弯拉开"],
  [/回响/, "抢半套就走"]
];

/**
 * 极短的解法短语（用于复活提示这类一行文案）。
 * @param {string} label 死因标签
 * @returns {string} 认不出或不适用时返回空串（调用方据此决定不加后缀）
 */
export function shortCauseTip(label) {
  const text = String(label || "").trim();
  if (!text) return "";
  for (const [pattern, tip] of SHORT_CAUSE_TIPS) if (pattern.test(text)) return tip;
  return "";
}

// 0.11.279：同因连续死亡。玩家「又死在同一个东西手上」时，光给解法不够——
// 他大概率没意识到这已经是第 3 次。只认**尾部连续**：中间换过死因就重新计数。
/**
 * 尾部连续同因死亡的次数。
 * @param {Array<{killer?: string}>} rows 死亡上下文（按时间先后，越后越新）
 * @param {string} [label] 要统计的死因；缺省用最后一条的
 * @returns {{label: string, count: number} | null} 不足 2 次返回 null
 */
export function repeatCause(rows, label) {
  const list = Array.isArray(rows) ? rows : [];
  const last = list[list.length - 1];
  const target = String(label ?? last?.killer ?? "").trim();
  if (!target) return null;
  // 0.11.282：连死必须**同一张图**。diagnostics.deaths 是账号级、换图不清零，
  // 否则「A 图死 2 次 + 去 B 图再死 1 次」会被拼成「连死 3 次」，玩家看到的是一句假话。
  // 老存档没有 mapId 字段 → 退回旧口径（跨图也算），不做无依据的拆分。
  const mapId = last?.mapId;
  let count = 0;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const row = list[i];
    if (mapId != null && String(row?.mapId ?? "") !== String(mapId)) break;
    if (String(row?.killer || "").trim() !== target) break;
    count += 1;
  }
  return count >= 2 ? { label: target, count } : null;
}

// 0.11.283：同一张图连着倒下的次数（不要求死因相同）。
// 为什么需要它：连死 3 次**不同原因**（一次毒、一次踩圈、一次被围）才是「这张图整体打不过」的信号，
// 而同因连死只覆盖「同一件事反复吃亏」。前者原本完全无感知，玩家只会觉得「今天手感差」。
/**
 * 尾部连续同一张图的死亡次数。
 * @param {Array<{mapId?: string}>} rows 死亡上下文（按时间先后，越后越新）
 * @param {number} [min] 达到多少次才算数（默认与同因门槛一致）
 * @returns {number} 未达门槛或缺少 mapId 时返回 0
 */
export function mapDeathStreak(rows, min = REPEAT_CAUSE_MIN) {
  const list = Array.isArray(rows) ? rows : [];
  const mapId = list[list.length - 1]?.mapId;
  if (mapId == null || !String(mapId)) return 0;
  let count = 0;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (String(list[i]?.mapId ?? "") !== String(mapId)) break;
    count += 1;
  }
  return count >= min ? count : 0;
}

// 0.11.284：同一张图倒下多少次算「卡住了」。5 次是「换了几次打法都过不去」的量级，
// 到这一步提示的重点从「你死了几次」转到「出去一趟再回来」。
export const STUCK_STREAK_MIN = 5;

// 0.11.287：同一张图倒下 8 次以上算「深坑」。5 次时给出口（按 F 买药），8 次时只给出口已经不够——
// 玩家缺的往往不是药而是**装备强度**。但「强化装备」这句只有在**真能强化**时才允许出现：
// 金币不够 / 装备已满 +15 / 没穿装备 / +8 起缺黑铁矿石 时，说了就是让玩家白跑一趟。
// 判据来自 config 的 enhanceQuote（与装备面板两段式强化的报价同一个函数），不另写一份价格公式。
export const STUCK_HARD_STREAK_MIN = 8;

/**
 * 找出第一件**立刻可强化**（金币与材料都够）的已穿戴装备。
 * 0.11.290：原来只回答「能不能强化」，玩家还得自己开装备面板逐个槽点一遍——现在顺手带回**哪个部位**。
 * @param {{equipment?: Record<string, object>, gold?: number}} player
 * @param {Array<object>} [inventory]
 * @returns {{slot: string, item: object} | null} 一件都强化不起时返回 null
 */
export function firstEnhanceable(player, inventory) {
  const gold = Number(player?.gold) || 0;
  const list = Array.isArray(inventory) ? inventory : [];
  for (const [slot, item] of Object.entries(player?.equipment || {})) {
    if (item && enhanceQuote(item, gold, list).canEnhance) return { slot, item };
  }
  return null;
}

/**
 * 当前是否有任意一件已穿戴装备**立刻可强化**（金币与材料都够）。
 * @param {{equipment?: Record<string, object>, gold?: number}} player
 * @param {Array<object>} [inventory]
 * @returns {boolean}
 */
export function canEnhanceAny(player, inventory) {
  return Boolean(firstEnhanceable(player, inventory));
}

// 连续同因多少次要开口。3 次是「同一套操作反复失败」的最低样本，
// 2 次还可能是运气（同一只怪连杀两次很正常）。
export const REPEAT_CAUSE_MIN = 3;

// 0.11.288：复活提示改成「片段表 + 保留优先级 + 字数预算」。
// 起因：0.11.277–0.11.287 四轮往同一条文案上叠了五根轴（解法 / 同因 / 本图连死 / 出口 / 强化），
// 手写 if 已经开始互相吃句子（谁的那半句顶掉谁的出口）；而横屏 toast 是 nowrap + 省略号，
// 超长时被裁掉的永远是**尾部**——恰好是最该看的动作。
// 现在改为按优先级**主动丢片段**：宁可少报一个数字，也不让「按 F 买药 / 强化装备」被裁掉。
// 38 个中文字 ≈ 384px @10px @640×360，是横屏一行的可用宽度（0.11.285 实测口径）。
export const REVIVE_TIP_MAX = 38;
// 保留优先级：数字越大越先被保住。同一条提示里「能照做的动作」永远排在「又死了几次」前面。
const KEEP_TIP = 6; // 死因解法（反伤先停手 / 备解毒药）
const KEEP_PARKED = 5; // 出口（按 F 买药 / 打怪攒药钱）
const KEEP_GEARS = 3; // 变强（强化装备）
// 0.11.291：出口必须**此刻真能买**。0.11.289 把出口写成「按 F 买药」，但杂货商的药水 90 金，
// 深坑玩家恰恰常把金币打空（0.11.287 的用例就是 gold=0）——按 F 打开商店却买不起，等于又给了一句空话。
// 这里只判定「买得起吗」，不 import shop.js：那是另一个懒包（还会拖进 marks-set），
// 为 6 个字把字节带进死亡反馈路径不划算；药水价统一从 config.js 取（深层 72 / 城镇 90）。
// 0.11.542：保留 REVIVE_POTION_PRICE 作城镇价给旧调用与单测，实际调用按当前地图取价。
export const REVIVE_POTION_PRICE = POTION_PRICE;

/**
 * 复活瞬间是否买得起一瓶药水（默认城镇药水价 {@link REVIVE_POTION_PRICE}，深层传 72）。
 * @param {{gold?: number}} [player]
 * @param {number} [price]
 * @returns {boolean}
 */
export function canAffordPotion(player, price = REVIVE_POTION_PRICE) {
  const cost = Math.max(0, Math.floor(Number(price) || 0)) || REVIVE_POTION_PRICE;
  return Math.floor(Number(player?.gold) || 0) >= cost;
}

/**
 * 卡关出口片段：买得起 → 「按 F 买药」；买不起 → 「打怪攒药钱」。
 * 两句都是 5 个字，换句不改变预算（0.11.288 的 38 字上限不用重算）。
 * @param {{gold?: number}} [player]
 * @returns {string}
 */
export function mapGoldPerKill(map, { floor, tierId } = {}) {
  // 地图的怪表叫 `monsterTypes`（createEntities 也从这里取 baseType）；`monsters` 是实体列表，不在图定义上。
  const list = Array.isArray(map?.monsterTypes) ? map.monsterTypes : [];
  if (!list.length) return 0;
  // 0.11.548：深层击杀金币按难度档加成（烬火 ×1.15 / 灰烬 ×1.4，见 main.js 的 tierGold），
  // 商店与复活提示的「还差 N 只」必须用同一口径，否则深层会稳稳多报一只。
  // 不在深层（层级 0）时倍率恒为 1；未解锁档位由 resolveDifficulty 回退常规，和进图结算一致。
  const depth = Math.max(0, Math.floor(Number(floor == null ? map?.abyssFloor : floor) || 0));
  const resolvedTier = tierId == null
    ? resolveDifficulty(state?.difficulty, clearedMapCount(state?.mapProgress), state?.abyssBest || 0).id
    : tierId;
  const tierGold = deepGoldMult(depth, resolvedTier);
  const total = list.reduce((sum, monster) => {
    const base = Math.max(0, Number(monster?.gold) || 0);
    // 倍率为 1 时保留旧口径（不额外逐只取整）；有倍率时按击杀结算 Math.round(gold * mult) 逐只取整。
    return sum + (tierGold === 1 ? base : Math.round(base * tierGold));
  }, 0);
  // 取均值：同图各怪金币差不大（typeIndex 每档只差 1.125），均值最贴近「杀一只大概多少」。
  // 没吃到「猎金」祝福时这是下限，报出来的只数偏保守——宁可比实际多算一只，不让玩家空手跑一趟。
  return Math.max(1, Math.round(total / list.length));
}

export function reviveExitText(player, price = REVIVE_POTION_PRICE) {
  return canAffordPotion(player, price) ? `按 ${keyLabel("pickup")} 买药` : "打怪攒药钱";
}

/**
 * 买不起药时「还差几只怪」的独立片段（0.11.295）。
 * 单独成片而不是塞进出口的括号里：toast 一行 38 字，塞进去会把「本图连死 N 次」挤掉
 * （出口的保留优先级高于次数）；拆开后它是最低优先级，宽裕才出现、紧张就整片丢，行为自动退化回 0.11.294。
 * @param {{gold?: number}} [player]
 * @param {number} goldPerKill 本图单只怪的平均金币（{@link mapGoldPerKill}）
 * @returns {string} 空串表示不报（有钱买 / 拿不到金币口径）
 */
export function potionShortfall(player, goldPerKill, price = REVIVE_POTION_PRICE) {
  return goldShortfall(player, goldPerKill, price);
}

/**
 * 买不起**任意价格**的商品时「还差几只怪」（0.11.297，从 {@link potionShortfall} 泛化）。
 * 杂货商面板用它给每件买不起的商品补一句，玩家在城镇就知道要刷多久，不必等卡层。
 * @param {{gold?: number}} [player]
 * @param {number} goldPerKill 本图单只怪的平均金币（{@link mapGoldPerKill}）
 * @param {number} [price] 商品价格，缺省为药水价（保持 0.11.295 的复活提示口径）
 * @returns {string} 空串表示不报（买得起 / 拿不到金币口径 / 脏价格）
 */
export function goldShortfall(player, goldPerKill, price = REVIVE_POTION_PRICE) {
  const per = Math.max(0, Math.floor(Number(goldPerKill) || 0));
  if (!per) return "";
  const raw = Math.floor(Number(price) || 0);
  // 价格脏（0 / 负数 / NaN）时退回药水价：宁可报「还差 3 只」，也不报「还差 1 只」这种假数。
  const cost = raw > 0 ? raw : REVIVE_POTION_PRICE;
  const gold = Math.max(0, Math.floor(Number(player?.gold) || 0));
  if (gold >= cost) return "";
  const need = Math.ceil((cost - gold) / per);
  // 上限 9+ 只为控宽：真差十几只时，多写一个数字也改变不了「先刷一会儿」这个结论。
  return `还差 ${need > 9 ? "9+" : need} 只`;
}

/**
 * 章末字幕的死因行文案（0.11.297）：≥2 类死法 → 「主要死法：中毒×3 · 脚下危险区×2」（前 2 类），
 * 只有一类 → 0.11.273 的「主要死因：X ×N」（一条数据不值得换个小标题），死亡 <2 次或无数据 → 空串。
 * 抽成纯函数放这里：chapter-banner.js 只做 DOM，宽度与口径由单测盯住。
 * @param {Array<object>} rows 本章死亡上下文切片
 * @param {number} deaths 本章死亡次数
 * @param {{limit?: number}} [opts] limit 为最多报几类（默认 2）
 * @returns {string}
 */
export function causeLineText(rows, deaths, { limit = 2 } = {}) {
  if (Math.max(0, Number(deaths) || 0) < 2) return "";
  const best = topDeathCause(rows);
  if (!best) return "";
  const profile = deathProfile(rows, { limit: 3, min: 2 });
  const keep = Math.max(2, Math.floor(Number(limit) || 0) || 2);
  if (profile.length >= 2)
    return `主要死法：${profile
      .slice(0, keep)
      .map((row) => `${row.label}×${row.count}`)
      .join(" · ")}`;
  return `主要死因：${best.label} ×${best.count}`;
}

// 主线图 id → 关序号（`stage_047` → 47）。深层层（`abyss-F12`）与起始手工图（`ash_outskirts`）返回 0：
// 前者的跨行程卡关看 `player.abyssDeathLog`（面板「历来卡层」），后者不计入百图进度，
// 混进来会让「第 N 图」和关卡数对不上。
function stageNoOf(mapId) {
  const match = /^stage_(\d{3})$/.exec(String(mapId || ""));
  const stage = match ? Number(match[1]) : 0;
  return stage >= 1 && stage <= 100 ? stage : 0;
}

/**
 * 本局主线卡关（0.11.299）：`state.diagnostics.deaths` 每条都带 `mapId`（0.11.282 加的），
 * 按主线图聚一下就回答了「这一局到底卡在哪张图」——深层有跨行程的「历来卡层」，主线一直没有。
 * diagnostics 不进存档，所以这里**只能是本局**：文案必须写「本局」，不许冒充历史记录。
 * @param {Array<{mapId?: string}>} rows 死亡上下文（本局累计，main.js 上限 500 条）
 * @param {{min?: number, limit?: number}} [opts] min 上榜门槛（默认 3 次，与深层卡层同口径）
 * @returns {Array<{stage: number, count: number}>} 按次数降序，同数按关序号升序
 */
export function topStuckStages(rows, { min = 3, limit = 2 } = {}) {
  const need = Math.max(1, Math.floor(Number(min) || 3));
  const keep = Math.max(1, Math.floor(Number(limit) || 2));
  const counts = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const stage = stageNoOf(row?.mapId);
    if (!stage) continue;
    counts.set(stage, (counts.get(stage) || 0) + 1);
  }
  return [...counts]
    .filter(([, count]) => count >= need)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, keep)
    .map(([stage, count]) => ({ stage, count }));
}

const KEEP_COUNT = 2; // 次数（本图连死 N 次 / 连死 N 次）——信息量最低，最先丢
const KEEP_BOSS = 1; // 首领残血（首领剩 12%）——鼓励性信息，最后才轮到它占位置
// 还差 N 只（0.11.295）：故意的 keep 高于次数——「去打 2 只」是能立刻照做的动作，
// 「本图连死 9 次」只是历史统计（且出口片段出现本身就等于"你被困住了"）。宽度只够一片时留前者。
const KEEP_SHORTFALL = 4;

/**
 * 把当前死亡上下文翻成一组**按显示顺序排列**的片段，并给每片标上保留优先级。
 * 显示顺序固定为「解法 → 次数 → 首领残血 → 出口 → 变强」；超出预算时由 {@link fitReviveSegments} 按优先级丢。
 * @param {Array<{killer?: string, mapId?: string, bossHpPct?: number}>} rows 死亡上下文（含刚 push 的那条）
 * @param {{equipment?: Record<string, object>, gold?: number}} [player]
 * @param {Array<object>} [inventory]
 * @param {object|string} [map] 当前地图（取深层药水 72 / 城镇 90 与单只金币均值）
 * @returns {Array<{text: string, keep: number}>}
 */
export function reviveSegments(rows, player, inventory, map) {
  const list = Array.isArray(rows) ? rows : [];
  const last = list[list.length - 1];
  const out = [];
  const tip = shortCauseTip(last?.killer);
  if (tip) out.push({ text: tip, keep: KEEP_TIP });
  // 同因连死更具体，优先报它；同因没到门槛时才退到「本图连死」。
  const repeat = repeatCause(list);
  const sameCause = repeat && repeat.count >= REPEAT_CAUSE_MIN;
  // 0.11.287：mapStreak 无条件先算——同因连死（≥3）照样可能是同一张图连倒 8 次以上的深坑，
  // 那时「按 F 买药 / 强化装备」必须跟着出来，不能因为死因相同就被同因那半句吃掉出口。
  const mapStreak = mapDeathStreak(list);
  if (sameCause) out.push({ text: `连死 ${repeat.count} 次`, keep: KEEP_COUNT });
  else if (mapStreak) out.push({ text: `本图连死 ${mapStreak} 次`, keep: KEEP_COUNT });
  // 0.11.288：首领残血只在**没有连死**时才有意义（连死时玩家要的是出口，不是「你差点赢」）。
  // 也只在真的快打死时（≤40%）才说：报到「首领 90%」等于提醒他打得很差。
  const bossPct = Number(last?.bossHpPct);
  if (!sameCause && !mapStreak && last?.bossHpPct != null && bossPct <= 40) {
    out.push({ text: `首领剩 ${bossPct}%`, keep: KEEP_BOSS });
  }
  // 0.11.284：同一张图倒下 5 次以上，光报次数已经没用了——玩家需要的是**出口**，不是又一个数字。
  // 0.11.286 纠错：0.11.284 写的是「先回城补给」，理由是安全区回满血与资源——但**死亡复活本身
  // 就由 loadMap 满额重置血量 / 资源 / 毒层**，这条理由与复活重复，玩家看到时早已满状态。
  // 回城的真实增量价值是**城镇商店（按 F 开杂货商）买药 / 换装备**，所以文案指向「买药」这个动作。
  // 城镇判定 nearTown() 对深层补给点同样成立（深层每层都有自己的补给点），深层卡层时也适用。
  // 0.11.287：5–7 次的同因连死维持原样（只报同因），到 8 次深坑才把出口与强化一起补上。
  if (mapStreak >= STUCK_STREAK_MIN && (!sameCause || mapStreak >= STUCK_HARD_STREAK_MIN)) {
    // 0.11.289：出口从「回城买药」改成「按 F 买药」。0.11.286 已经修过一次同类错误（「补给」是刚自动完成的动作），
    // 这里还漏了一层：**复活点就是城镇中心**（`die()` 的 safeSpawn 取 townRect 中心，loadMap 后 nearTown() 立刻成立），
    // 所以「回城」同样是一件刚完成的事；真正没做、也不知道怎么做的是「按 F 开杂货商」。
    // 药水是唯一不会被复活重置的资源（loadMap 只重置血量 / 符力 / 毒层），买药确实有增量。
    // 顺带把 3 个字还给预算（5+3=7 字）。
    // 0.11.291：买不起就别指商店（见 reviveExitText）。金币打空时指向「出去杀怪换钱」这一个真动作。
    // 0.11.542：深层补给点药水 72 金，出口与缺口都按当前地图实价算（此前写死城镇 90）。
    const mapId = typeof map === "string" ? map : map?.id || map?.mapId;
    const potionPrice = potionPriceFor(mapId);
    out.push({ text: reviveExitText(player, potionPrice), keep: KEEP_PARKED });
    // 0.11.295：买不起时补一句「还差几只」——否则玩家只知道自己穷，不知道还要刷多久。
    // keep 4（高于次数 2）：缺钱时「还差几只」比「又死了几次」更可行动，宽度让位时先丢次数。
    const shortfall = potionShortfall(player, mapGoldPerKill(map), potionPrice);
    if (shortfall) out.push({ text: shortfall, keep: KEEP_SHORTFALL });
    // 深坑且确实有钱有料能强化，再补一个「变强」的动作；买不起 / 满级 / 缺料就不说。
    // 0.11.290：带上**哪个部位**——装备面板是点槽强化的，只说「强化装备」玩家还要逐个试一遍。
    const pick = mapStreak >= STUCK_HARD_STREAK_MIN ? firstEnhanceable(player, inventory) : null;
    if (pick) out.push({ text: `强化装备（${EQUIPMENT_SLOTS[pick.slot]?.label || pick.item.name || pick.slot}）`, keep: KEEP_GEARS });
  }
  return out;
}

/**
 * 按保留优先级把片段丢到预算内（**不**截断文字，整片丢整片留）。
 * @param {Array<{text: string, keep: number}>} segments 显示顺序
 * @param {number} budget 可用字数（` · ` 分隔符也计入）
 * @returns {string}
 */
export function fitReviveSegments(segments, budget) {
  const kept = (Array.isArray(segments) ? segments : []).slice();
  const width = (arr) => arr.reduce((sum, seg) => sum + [...seg.text].length + 3, -3);
  while (kept.length && width(kept) > budget) {
    // 丢「保留优先级最低」的那片；同优先级时丢靠后的（靠前的通常更概括）。
    let victim = 0;
    for (let i = 1; i < kept.length; i += 1) if (kept[i].keep <= kept[victim].keep) victim = i;
    kept.splice(victim, 1);
  }
  return kept.map((seg) => seg.text).join(" · ");
}

/**
 * 复活提示的完整后缀：先给解法，连续同因 ≥3 次再补一句「连死 N 次」，卡关到 5 / 8 次再给出口与变强。
 * @param {Array<{killer?: string, mapId?: string, bossHpPct?: number}>} rows 死亡上下文（含刚 push 的那条）
 * @param {{equipment?: Record<string, object>, gold?: number}} [player]
 * @param {Array<object>} [inventory]
 * @param {number} [budget] 这段后缀可用的字数（调用方按 toast 前缀已占多少来扣）
 * @returns {string} 无可说内容时返回空串
 */
export function reviveTip(rows, player, inventory, budget = REVIVE_TIP_MAX, map = null) {
  const limit = budget == null ? REVIVE_TIP_MAX : Math.max(0, Number(budget) || 0);
  return fitReviveSegments(reviveSegments(rows, player, inventory, map), limit);
}
