// 0.10.49：HUD 面板懒加载 chunk（装备 / 背包 / 商店 / 图鉴 / 技能 / 指南 / 键位 / 旅行确认）。
// 由 render-hud.js 在首帧后空闲时预取；本模块只做 DOM 渲染，不改玩法与数值。
import { EQUIPMENT_SLOT_KEYS, EQUIPMENT_SLOTS, SKILL_UPGRADE, effectiveItemPower, QUEST_REWARD } from "./config.js";
import { BOSS_MARKS_GAIN, MARKS_SET, MARKS_SET_PRICE } from "./marks-set.js";
import { enhanceInheritQuote } from "./enhance-inherit.js";
import { causeTip, deathProfile, goldShortfall, mapGoldPerKill, topDeathCause, topStuckStages } from "./death-cause.js";
import { topStuckFloors, topStuckKiller } from "./abyss-pace.js";
import {
  ABYSS_OPEN_MAX_FLOOR,
  DIFFICULTY_TIERS,
  bestiaryChapterProgress,
  bestiaryStats,
  difficultyLockHint,
  difficultyUnlocked,
  nextSetTier,
  resolveDifficulty,
  setCounts,
  clearedMapCount,
  potionRules,
  potionHealPercent
} from "./endgame.js";
import { MAPS, MAP_ORDER, mapsLoaded } from "./maps-store.js";
import { $, distance, fmtCount, formatNumber } from "./util.js";
import { campaignGrowth } from "./maps-core.js";
// 0.11.262：蓄力预警的可及距离走独立轻量模块（只镜像形态倍率），避免把主包 monster-abilities
// 拖成与懒包共用的新 chunk；该表与 combat-data 的一致性由单测锁死。
import { monsterReach } from "./shape-range-mult.js";
// 0.11.262：蓄力预警要与线上普攻判定同源算「可及距离」，直接复用生产形态配置，
// 不在懒包里镜像一份 reach 公式（否则形态倍率一改就漂移）。
import { SHOP_GOODS, DEEP_POTION_PRICE, shopPrice, reforgeQuote, MARKS_SET_ID, potionBulkQuote } from "./shop.js";
import { resolveBossUiPortrait } from "./assets.js";
import { equipmentSlotCount } from "./drops.js";
import { abyssDropPowerMult } from "./endgame.js";
import { KEYBIND_ACTIONS, keyLabel } from "./keybinds.js";
import {
  state,
  activeMap,
  activeHero,
  equipmentItemStats,
  keybindCapture,
  mapProgress,
  previewEquipStats,
  questStatus,
  chapterStats
} from "./runtime.js";
import { objectiveView, panelChanged, setClass, setHtml, setText } from "./render-hud.js";

const QUEST_REWARD_GOLD_TEXT = fmtCount(QUEST_REWARD.gold);
const QUEST_REWARD_MARKS_TEXT = fmtCount(QUEST_REWARD.marks);

// 0.11.70：触摸端「背包 x/12」此前点了只弹一句装备说明；玩家点它多半是想去看背包。
// 这里在懒包里额外挂一个监听，把侧栏横滑到背包卡（桌面上背包卡本就在侧栏里，不改变现有行为）。
if (typeof document !== "undefined" && typeof window !== "undefined") {
  const touchOnly = window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;
  if (touchOnly) {
    document.querySelector("#inventoryHint")?.addEventListener("click", () => {
      document.querySelector(".inventory-card")?.scrollIntoView({ block: "nearest", inline: "center" });
    });
  }
}

// 0.11.382 SIDE_STRIP_FADE：手机档侧栏是横滑卡片条（见 game.css 同名注释），滚动条被隐掉，
// 贴边那张卡的文字会被屏幕沿硬切。CSS 默认给右沿渐隐，这里只在「滑到中间 / 滑到底」时切换类名，
// 让提示始终指向还有内容的那一侧。纯视觉，不改几何、不改玩法。
if (typeof document !== "undefined" && typeof window !== "undefined") {
  const stripFade = () => {
    const strip = document.querySelector(".side-panel");
    if (!strip) return;
    const max = strip.scrollWidth - strip.clientWidth;
    const x = strip.scrollLeft;
    // 不可横滑（桌面分栏，scrollWidth == clientWidth）时两个类都不加，避免遮住正常内容。
    const scrollable = max > 4;
    strip.classList.toggle("sp-mid", scrollable && x > 2 && x < max - 2);
    strip.classList.toggle("sp-at-end", scrollable && x >= max - 2);
  };
  document.addEventListener("scroll", stripFade, { capture: true, passive: true });
  window.addEventListener("resize", stripFade);
  window.addEventListener("orientationchange", stripFade);
  stripFade();
}

// 0.11.261：护体徽标懒创建。复用既有 .status-chip 圆形规格（32px）与右上角 em 徽标位，
// 圆形里放一个字「护」代替其他状态图标的 webp（不新增图片请求），秒数走既有 em 样式。
// 内联样式只作用于这一个徽标，不改 game-deferred.css，避免影响其它 chip 的布局契约。
const GUARD_GLYPH_STYLE =
  "display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:15px;color:#e7b36b;font-weight:600;";
function ensureGuardChip() {
  const strip = document.querySelector("#playerStatusStrip");
  if (!strip) return null;
  let chip = document.querySelector("#statusGuard");
  if (!chip) {
    chip = document.createElement("span");
    chip.setAttribute("id", "statusGuard");
    chip.className = "status-chip";
    chip.title = "余烬护体：致命一击留 1 血并清毒，冷却中";
    chip.setAttribute("aria-label", chip.title);
    const glyph = document.createElement("b");
    glyph.textContent = "护";
    glyph.style.cssText = GUARD_GLYPH_STYLE;
    const count = document.createElement("em");
    count.setAttribute("id", "statusGuardCount");
    chip.append(glyph, count);
    strip.appendChild(chip);
  }
  return chip;
}

// 0.11.262：蓄力期「你还在它范围里」预警。
// 依据：sim 里让玩家会走位后，战士 13.8 → 0.8 死/run、法师 11.0 → 2.4、道士 7.8 → 1.2；
// 也就是说「会不会躲」比数值更大，而战士射程 70 < 首领可及 110，只能贴着打，
// 最容易出现「蓄力了但没意识到自己还在范围内」。红环会收拢，但贴脸时环就在脚下，
// 状态条上再给一个字「退」+ 剩余秒数，等于把 sim 里那次走位搬到玩家眼前。
// 只对首领/精英生效：普通杂兵几乎每帧都在抬手，全提示会变噪音。
const DANGER_GLYPH_STYLE =
  "display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:15px;color:#f0736b;font-weight:600;";
function ensureDangerChip() {
  const strip = document.querySelector("#playerStatusStrip");
  if (!strip) return null;
  let chip = document.querySelector("#statusDanger");
  if (!chip) {
    chip = document.createElement("span");
    chip.setAttribute("id", "statusDanger");
    chip.className = "status-chip";
    chip.title = "首领/精英正在蓄力，你还在它的普攻范围内：向后撤出红环即可让它落空";
    chip.setAttribute("aria-label", chip.title);
    const glyph = document.createElement("b");
    glyph.textContent = "退";
    glyph.style.cssText = DANGER_GLYPH_STYLE;
    const count = document.createElement("em");
    count.setAttribute("id", "statusDangerCount");
    chip.append(glyph, count);
    strip.appendChild(chip);
  }
  return chip;
}

// 返回还在蓄力且玩家仍在其普攻范围内的最近一只首领/精英：{ left }（剩余蓄力秒）。
// reach 口径与 updateMonsters 的 (radius + 70) * shape.rangeMult 完全一致（见 shape-range-mult.js）。
function dangerWindup() {
  const player = state?.player;
  if (!player) return null;
  let best = null;
  state.entities?.forEach((foe) => {
    if (!foe.alive || foe.friendly) return;
    if (!foe.boss && !foe.elite) return;
    const windup = Number(foe.windup) || 0;
    if (windup <= 0) return;
    const reach = monsterReach(foe.radius, foe.abilities?.attack);
    if (distance(player, foe) > reach) return;
    if (!best || windup < best.left) best = { left: windup };
  });
  return best;
}

export function renderStatusIcons() {
  if (!state?.player) return;
  const player = state.player;
  const poison = Math.max(0, Number(player.poison) || 0);
  const slow = Math.max(0, Number(player.slowTimer) || 0);
  const stun = Math.max(0, Number(player.stunTimer) || 0);
  const blind = Math.max(0, Number(player.blindTimer) || 0);
  // 0.11.261：法师「余烬护体」（致命一击留 1 血 + 清毒，45 秒冷却）此前只在触发时写一行日志，
  // 冷却期间玩家完全无从判断。这里把「护体还剩几秒」放进玩家状态条；非法师没有该字段，永远不显示。
  // 徽标由本懒包按需创建，index.html 不新增任何 DOM（首屏 0 字节）。
  const guardCd = Math.max(0, Number(player.emberGuardCd) || 0);
  // 0.11.262：蓄力预警也属玩家自身状态，参与状态条显隐。
  const danger = dangerWindup();
  const hasPlayerStatus = poison > 0 || slow > 0 || stun > 0 || blind > 0 || guardCd > 0 || Boolean(danger);

  const toggle = (id, active, count = "") => {
    const el = $(id);
    if (!el) return;
    el.classList.toggle("hidden", !active);
    if (active && count) setText($(`${id}Count`), count);
  };

  toggle("statusPoison", poison > 0, poison > 0 ? `×${poison}` : "");
  // 秒数向上取整，和破甲铭牌文字保持同一口径；0.1 秒内立即隐藏。
  toggle("statusSlow", slow > 0, slow > 0 ? `${Math.ceil(slow)}s` : "");
  toggle("statusStun", stun > 0);
  toggle("statusBlind", blind > 0, blind > 0 ? `${Math.ceil(blind)}s` : "");
  // 护体徽标：只在冷却中显示，就绪后立即收起（不常驻占位）。
  const guard = ensureGuardChip();
  guard?.classList.toggle("hidden", guardCd <= 0);
  if (guardCd > 0) setText(document.querySelector("#statusGuardCount"), `${Math.ceil(guardCd)}s`);
  // 蓄力预警：只剩 0.6 秒，用一位小数给「还来不来得及撤」的判断依据；脱离范围立即收起。
  const dangerChip = ensureDangerChip();
  dangerChip?.classList.toggle("hidden", !danger);
  if (danger) setText(document.querySelector("#statusDangerCount"), `${danger.left.toFixed(1)}s`);
  $("playerStatusStrip")?.classList.toggle("hidden", !hasPlayerStatus);

  // 破甲挂在当前目标身上，不是玩家自身状态；目标切走后立即收起。
  const target = state.entities?.find((entity) => entity.id === player.targetId && entity.alive);
  const armorBreak = Math.max(0, Number(target?.armorBreakTimer) || 0);
  const armorStacks = Math.max(1, Number(target?.armorBreakStacks) || 1);
  const burn = Math.max(0, Number(target?.burnTimer) || 0);
  // 0.10.91：麻痹是目标身上的硬控；和破甲/灼烧共用一个目标状态条。
  const paralysis = Math.max(0, Number(target?.paralyzedTimer) || 0);
  $("targetStatus")?.classList.toggle("hidden", armorBreak <= 0 && burn <= 0 && paralysis <= 0);
  toggle("statusArmorBreak", armorBreak > 0);
  if (armorBreak > 0) setText($("statusArmorBreakCount"), `×${armorStacks} · ${Math.ceil(armorBreak)}s`);
  $("statusBurn")?.classList.toggle("hidden", burn <= 0);
  if (burn > 0) setText($("statusBurnCount"), `${Math.ceil(burn)}s`);
  toggle("statusParalysis", paralysis > 0, paralysis > 0 ? `${Math.ceil(paralysis)}s` : "");
  // 0.10.82：祝福条借 renderStatusIcons 的每帧调用刷新；签名相同不会重写 DOM。
  renderAbyssBlessings();
  // 0.11.263：百图通关庆典（懒包 + 每帧一次的「刚通关」跃迁检测，主包零改动）。
  checkCampaignClear();
  // 0.11.265：F330 深渊尽头庆典（同上，仍是懒包 + 一次性 localStorage 标记）。
  checkAbyssApex();
}

// 百图通关庆典触发。
// 判断依据不是「帧间计数跃迁」（依赖首帧基线，玩家在首帧前就打完最后一关会永远不弹），
// 而是**最终关自己的完成标记** `completed + completionAnnounced`（由主包 checkMapCompletion 写），
// 再用 localStorage 里的「已看过」标记保证各会话只弹一次；重开新档（后面的图未完成）会自愈清标记，
// 所以第二轮通关仍会弹。标志只在切图时读一次，不每帧碰 localStorage。
const CLEAR_FLAG = "oneknife999-campaign-clear-seen";
const readClearFlag = () => {
  try {
    return localStorage.getItem(CLEAR_FLAG) === "1";
  } catch {
    // 隐私模式 / 禁用存储：当作已看过，宁可少弹也不要每帧重试。
    return true;
  }
};
const writeClearFlag = (seen) => {
  try {
    if (seen) localStorage.setItem(CLEAR_FLAG, "1");
    else localStorage.removeItem(CLEAR_FLAG);
  } catch {
    /* 存储不可用时静默降级：只是少一次庆典 */
  }
};
let clearWatch = null;
let campaignPanelPending = false;
function checkCampaignClear() {
  const mapId = state?.currentMapId;
  if (!mapId) return;
  if (!clearWatch || clearWatch.mapId !== mapId) clearWatch = { mapId, seen: readClearFlag() };
  const progress = state.mapProgress?.[mapId];
  const done = Boolean(progress?.completed) && Boolean(progress?.completionAnnounced);
  const finalMap = mapsLoaded() ? MAP_ORDER[MAP_ORDER.length - 1] : null;
  if (mapId !== finalMap) {
    // 自愈：新开档在早期关卡里，说明上一轮的「已看过」标记已过期，清掉以便本轮通关时还能弹。
    if (!done && clearWatch.seen) {
      writeClearFlag(false);
      clearWatch.seen = false;
    }
    return;
  }
  if (!done || clearWatch.seen) return;
  if ((Number(state?.abyssFloor) || 0) > 0 || campaignPanelPending) return;
  clearWatch.seen = true;
  writeClearFlag(true);
  campaignPanelPending = true;
  const campaignState = state;
  import("./campaign-clear-panel.js")
    .then((module) => {
      // 0.11.557：懒包加载期间可能已重置/换局，过期回调不能把旧局通关庆典弹到新档上。
      if (state !== campaignState) return;
      return module.show(campaignState);
    })
    .catch((error) => console.warn("[oneknife999] 通关庆典加载失败：", error))
    .finally(() => {
      campaignPanelPending = false;
    });
}

// 0.11.265：F330「深渊尽头」庆典触发。
// 判据 = 当前层号 330 + 本层 completed（回响被击破才算通关，由主包 checkMapCompletion 写）
// + abyssBest 已记到 330，再用 localStorage 一次性标记保证各会话只弹一次。
// 自愈：回到主线（floor=0）时若标记还在，说明玩家开了新档，清掉以便再次走到 F330 时还能弹。
const APEX_FLAG = "oneknife999-abyss-apex-seen";
const readFlag = (key) => {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return true; // 隐私模式/禁用存储：当已看过，宁可少弹也不要每帧重试。
  }
};
const writeFlag = (key, seen) => {
  try {
    if (seen) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {
    /* 存储不可用时静默降级 */
  }
};
let apexWatch = null;
let apexPanelPending = false;
function checkAbyssApex() {
  const mapId = state?.currentMapId;
  if (!mapId) return;
  const floor = Math.max(0, Number(state?.abyssFloor) || 0);
  if (!apexWatch || apexWatch.mapId !== mapId) apexWatch = { mapId, seen: readFlag(APEX_FLAG) };
  const done = floor === ABYSS_OPEN_MAX_FLOOR && Boolean(state.mapProgress?.[mapId]?.completed);
  if (!done) {
    if (!floor && apexWatch.seen) {
      writeFlag(APEX_FLAG, false);
      apexWatch.seen = false;
    }
    return;
  }
  if (apexWatch.seen || apexPanelPending) return;
  if ((Number(state?.abyssBest) || 0) < ABYSS_OPEN_MAX_FLOOR) return;
  apexWatch.seen = true;
  writeFlag(APEX_FLAG, true);
  apexPanelPending = true;
  const apexState = state;
  import("./abyss-apex-panel.js")
    .then((module) => {
      // 0.11.557：同通关庆典——加载期间重置/换局后，旧局的 F330 庆典不能弹进新档。
      if (state !== apexState) return;
      return module.show(apexState);
    })
    .catch((error) => console.warn("[oneknife999] 深渊尽头庆典加载失败：", error))
    .finally(() => {
      apexPanelPending = false;
    });
}

// 0.8.42：装备图标统一入口。左右手镯共用 equip-bracelet.webp、左右戒指共用 equip-ring.webp；
// 此前装备面板做了映射，但商店/重铸/背包各写各的，ringL/braceletL 会去请求不存在的 equip-ringL.png（实玩 404）。
function equipIconKey(slot) {
  if (slot === "braceletL" || slot === "braceletR") return "bracelet";
  if (slot === "ringL" || slot === "ringR") return "ring";
  return slot || "weapon";
}

export function renderEquipment() {
  // 12 部位（docs/03）；点击已穿戴的槽位 = 尝试强化。
  // 签名必须覆盖「本件贡献」展示的所有输入：词缀变化（重铸）也要重建，否则标题一直显示旧数值。
  // 0.11.547：深层「坚韧 / 铁壁」倍率会改变本件生命 / 防御贡献，也必须进签名（同层祝福变化才能即时刷新）。
  const abyssMultKey = `${state.abyssRun?.stats?.maxHpMult || 1}:${state.abyssRun?.stats?.defenseMult || 1}`;
  const signature = `${abyssMultKey}|${EQUIPMENT_SLOT_KEYS.map((slotKey) => {
    const item = state.player.equipment?.[slotKey];
    return item
      ? `${item.id}:${item.enhance || 0}:${item.blessing || 0}:${(item.affixes || []).map((affix) => `${affix.key}${affix.value}`).join("&")}`
      : "-";
  }).join("|")}`;
  if (!panelChanged($("equipmentGrid"), signature)) return;
  setHtml(
    $("equipmentGrid"),
    EQUIPMENT_SLOT_KEYS.map((slotKey) => {
      const item = state.player.equipment?.[slotKey];
      const label = EQUIPMENT_SLOTS[slotKey].label;
      // 装备图标：左右手镯/左右戒指共用一张图
      const iconKey = equipIconKey(slotKey);
      const icon = `<img class="slot-icon" src="assets/equip-${iconKey}.webp" alt="">`;
      if (!item)
        return `<button class="equipment-slot" data-equip-slot="${slotKey}" title="${label}空位：拾取对应部位装备后自动穿戴位">${icon}<span class="slot-name">${label}</span></button>`;
      const affixText = (item.affixes || []).map((affix) => `${affix.label} +${affix.value}${affix.percent ? "%" : ""}`).join("、");
      const powerValue = effectiveItemPower(item);
      const maxed = (item.enhance || 0) >= 15;
      // 0.4.0：已穿戴装备直接标出本件贡献，方便判断哪件在「拖后腿」。
      const own = equipmentItemStats(item);
      const title = `${item.name}${item.enhance ? ` +${item.enhance}` : ""}：${item.desc}${affixText ? `；词缀：${affixText}` : ""}\n有效战力 ${powerValue}；本件贡献：攻击 +${own.attack} · 生命 +${own.hp} · 防御 +${own.defense}\n点击强化（+8 起需材料，失败不降级）`;
      return `<button class="equipment-slot filled${maxed ? " maxed" : ""}" data-equip-slot="${slotKey}" title="${title}">${icon}<span class="slot-name">${label}</span>${item.enhance ? `<span class="slot-enhance">+${item.enhance}</span>` : ""}${maxed ? `<span class="slot-max">MAX</span>` : ""}<span class="slot-power">${powerValue}</span>${item.blessing ? `<span class="slot-bless">${item.blessing}%</span>` : ""}</button>`;
    }).join("")
  );
}
// 0.6.0 P2：某件装备的套装进度提示（无 setKey 返回空串）。
function setHintFor(item) {
  if (!item?.setKey) return "";
  const counts = setCounts(state.player.equipment || {});
  // 背包装备尚未穿戴，按「穿上后」的件数计算。
  const pieces = (counts[item.setKey] || 0) + 1;
  const next = nextSetTier(pieces);
  return `套装「${item.setKey}」· 穿上后 ${pieces} 件${next ? `（再 ${next.missing} 件触发 ${next.tier} 件套）` : "（满套）"}`;
}

// 0.11.306：背包排序（纯 UI 状态，不进存档）。
// 背包最常回答的问题是「哪件最好是哪件」——12 格按拾取顺序排，强的、弱的混在一起；
// 战力序把最强的顶到最前，材料仍排在最后（材料不参与比较，混进装备里只会更乱）。
let bagSortMode = "default";
// 0.11.313：清包时最常问的是「哪些能直接扔」。排序把强的顶上来，但弱的仍占着后半屏，
// 还得一格一格看差值——加一个「只看更强」筛选：只留比当前穿戴强的装备，材料仍保留在最后。
let bagOnlyUpgrade = false;
let bagToolsBound = false;
function bindBagTools() {
  if (bagToolsBound) return;
  bagToolsBound = true;
  // 排序只改这一个模块的显示状态，不需要 main / input 参与：
  // 面板模块自己绑定、自己重渲染，主包一个字节都不花。
  document.addEventListener("click", (event) => {
    const sortButton = event.target.closest?.("[data-bag-sort]");
    if (sortButton) {
      bagSortMode = bagSortMode === "power" ? "default" : "power";
      renderInventory();
      return;
    }
    const upgradeButton = event.target.closest?.("[data-bag-upgrade]");
    if (!upgradeButton) return;
    bagOnlyUpgrade = !bagOnlyUpgrade;
    renderInventory();
  });
}

// 0.11.331：从 render-hud.js 搬来。签名只跟「条数 + 最后一条」走，避免每帧重排整个列表。
// 0.11.541：日志封顶 8 条后条数不再增长，连续两条文案相同（哪怕 type 样式不同）时旧签名会早退：
// 最新一条不出现、被挤掉的最旧一条滞留。改为把 8 条的类型与文案全部纳入签名（列表最多 8 条，开销很小）。
export function renderLog() {
  const signature = state.logs.map((entry) => `${entry.type || ""}\u0001${entry.message}`).join("\u0002");
  if (!panelChanged($("eventLog"), signature)) return;
  setHtml(
    $("eventLog"),
    state.logs
      .slice()
      .reverse()
      .map((entry) => `<div class="event-entry ${entry.type}">${entry.message}</div>`)
      .join("")
  );
}

// 任务链（原型 v2，0.2.9）：两级状态机展示——当前任务卡（步骤/奖励/经验进度）
// + 当前章 10 个剧情节点三态（✓ 完成 / ◉ 当前 / ○ 未到）+ 章末承接提示。
// 状态由 questStatus / chapterStats 从 mapProgress 派生，奖励在通关时自动发放。
export function renderQuestChain() {
  const map = activeMap();
  const progress = mapProgress();
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  // 0.8.58：deep 地图不属于十章任务链，chapterStats 会算出 0/0。
  // 改为展示本层击杀、回响状态和下一层入口，保证深层有明确的“当前进度”。
  if (abyssFloor) {
    const best = Math.max(abyssFloor, state.abyssBest || 0);
    // 0.11.535：已清层时任务链写「卡/按 travel 深入第 N 层」，键位变化必须重绘任务链。
    const signature = [
      "abyss-chain",
      abyssFloor,
      best,
      progress.kills,
      progress.need,
      progress.bossDefeated,
      progress.completed,
      keyLabel("travel")
    ].join("|");
    if (!panelChanged($("questChainList"), signature)) return;
    setText($("questChainTitle"), `无尽深层 · 第 ${abyssFloor} 层`);
    setText($("questChainTip"), `最深 ${best} 层`);
    setHtml(
      $("questChainList"),
      `<div class="quest-current">
        <div class="qc-reward">普通怪 ${progress.kills}/${progress.need} · 回响${progress.bossDefeated ? "已击破" : "未击破"} · ${
          abyssFloor >= ABYSS_OPEN_MAX_FLOOR
            ? "已到 F330 内容尽头"
            : progress.completed
              ? `卡/按${keyLabel("travel")} 深入第 ${abyssFloor + 1} 层`
              : "完成本层目标后开启下一层"
        }</div>
      </div>
      <div class="quest-chain-list">
        <span class="quest-chain-node ${progress.kills >= progress.need ? "done" : "current"}">${progress.kills >= progress.need ? "✓" : "◉"} 清剿普通怪</span>
        <span class="quest-chain-node ${progress.bossDefeated ? "done" : progress.kills >= progress.need ? "current" : ""}">${progress.bossDefeated ? "✓" : "○"} 击破回响</span>
        <span class="quest-chain-node ${progress.completed ? "current" : ""}">${progress.completed ? "◉" : "○"} ${
          abyssFloor >= ABYSS_OPEN_MAX_FLOOR ? "已到内容尽头" : `深入第 ${abyssFloor + 1} 层`
        }</span>
      </div>`
    );
    return;
  }
  const stats = chapterStats();
  // 0.11.190：章内 10 关数据还没到位时只给「载入中」，不要先渲染残缺的任务链表。
  if (!stats.ready) {
    const loadingSignature = `v2-loading|${map.chapter}|${state.currentMapId}`;
    if (!panelChanged($("questChainList"), loadingSignature)) return;
    setText($("questChainTitle"), "任务链");
    setText($("questChainTip"), "载入中");
    setHtml(
      $("questChainList"),
      `<div class="quest-current"><div class="qc-reward">关卡数据加载中，稍等片刻会自动补齐本章 10 个节点。</div></div>`
    );
    return;
  }
  const view = objectiveView();
  const signature = [
    "v2",
    stats.ready,
    stats.total,
    map.chapter,
    stats.done,
    progress.kills,
    progress.need,
    progress.bossDefeated,
    progress.completed,
    progress.rewardClaimed,
    state.player.exp,
    state.currentMapId
  ].join("|");
  if (!panelChanged($("questChainList"), signature)) return;
  const chapterName = map.story.chapterTitle;
  setText($("questChainTitle"), `${chapterName} · 任务链`);
  setText($("questChainTip"), `${stats.done}/${stats.total} 完成`);
  const expText = `经验 ${state.player.exp}/${state.player.nextExp}（击杀可升级，本关上限 Lv.${Math.min(41, campaignGrowth(clearedMapCount(state.mapProgress)).level + 1)}）`;
  const rewardText = progress.rewardClaimed
    ? `通关奖励已领：${QUEST_REWARD_GOLD_TEXT} 金币 + ${QUEST_REWARD_MARKS_TEXT} 首领印记`
    : `通关奖励：${QUEST_REWARD_GOLD_TEXT} 金币 + ${QUEST_REWARD_MARKS_TEXT} 首领印记`;
  const nextChapter = stats.complete ? (map.chapter < 10 ? `第 ${map.chapter + 1} 章已解锁` : "十章已全部完成") : "";
  const nodes = stats.ids
    .map((id, index) => {
      const entry = MAPS[id];
      const qs = questStatus(id);
      const mark = qs.completed ? "✓" : qs.status === "active" ? "◉" : "○";
      const cls = qs.completed ? "done" : qs.status === "active" ? "current" : "";
      return `<span class="quest-chain-node ${cls}" title="${entry.story.beatTitle}：${entry.story.summary}">${mark} ${entry.story.beatTitle}</span>`;
    })
    .join("");
  setHtml(
    $("questChainList"),
    // 0.8.14：「当前任务 · 关卡名」「击败 N 只 · 首领未破」与右侧「当前关卡」卡完全重复，
    // 这里只留任务链独有的奖励与经验行，把 80px 高度还给装备与背包。
    `<div class="quest-current">
       <div class="qc-reward">${view.complete ? "本关已完成 · " : ""}${rewardText} · ${expText}</div>
     </div>
     <div class="quest-chain-list">${nodes}</div>
     ${nextChapter ? `<div class="qc-chapter-done">${nextChapter}</div>` : ""}`
  );
}

export function renderInventory() {
  const inventory = state.inventory || [];
  // 签名含 id 与 count：材料堆叠数量变化（count）也触发背包重渲染。
  // 0.4.0：预览依赖「同部位当前穿戴」，所以已穿戴装备的词缀 / 强化也要进签名，
  // 否则换装或重铸后背包里的「装备后：旧→新」会停留在旧对比值。
  const equippedSignature = EQUIPMENT_SLOT_KEYS.map((slotKey) => {
    const item = state.player.equipment?.[slotKey];
    return item ? `${item.id}:${item.enhance || 0}:${(item.affixes || []).map((affix) => `${affix.key}${affix.value}`).join("&")}` : "-";
  }).join("|");
  // 0.11.306：排序模式也是渲染输入的一部分——不进签名的话 panelChanged 会早退，
  // 表现就是「点了排序没反应」（数据没变，只是显示顺序要变）。
  // 0.11.311：层数必须进签名——格内 title / data-sheet-note 里的「深层档位 ×N」按当前层数算，
  // 深层回百图（abyssFloor 归零）时若不重渲染，玩家会一直看到上一层的倍率（0.11.306 排序漏签名的同款）。
  // 0.11.540：职业 / 玩家等级 / 金币也必须进签名——「装备后三围」预览按职业与等级算（升级后攻击 +4、生命 +18），
  // 深层「强化继承」能否继承取决于金币是否够工费（数据写在 title 与 data-sheet-note，手机详情条直接读）；
  // 此前升级后预览仍停在旧数值、金币跨过工费后仍写「不可继承：金币不足」。
  // 0.11.543：深层「坚韧 / 铁壁」倍率也是预览输入——同层选到祝福后 abyssFloor 不变，必须靠这两项触发重绘。
  const abyssHpMult = state.abyssRun?.stats?.maxHpMult || 1;
  const abyssDefenseMult = state.abyssRun?.stats?.defenseMult || 1;
  const signature = `${bagSortMode}||${bagOnlyUpgrade}||${state.abyssFloor || 0}||${abyssHpMult}||${abyssDefenseMult}||${state.classId}||${state.player.level}||${state.player.gold}||${equippedSignature}||${inventory.map((item) => `${item.id}:${item.count || 1}:${item.enhance || 0}`).join(",")}`;
  if (!panelChanged($("inventoryGrid"), signature)) return;
  bindBagTools();
  // 0.8.56：材料不占装备容量，但旧渲染仍按原数组取前 12 件——12 种材料会把新装备挤到
  // 不可见的第 13 格。现在先排装备、再排材料，并把计数改为“装备 N/12 · 材料 M 种”。
  const gearSlots = equipmentSlotCount(inventory);
  const materialKinds = inventory.length - gearSlots;
  setText($("inventoryCount"), materialKinds ? `${gearSlots}/12 装 · 材料 ${materialKinds} 种` : `${gearSlots}/12`);
  // 差值口径与格内 ±N / 拆弱完全一致：effectiveItemPower 相减，空部位按 0。
  const upgradeDelta = (item) => {
    const equipped = state.player.equipment?.[item.slot];
    return effectiveItemPower(item) - (equipped ? effectiveItemPower(equipped) : 0);
  };
  const upgradeCount = inventory.filter((item) => EQUIPMENT_SLOT_KEYS.includes(item.slot) && upgradeDelta(item) > 0).length;
  let gearEntries = inventory.map((item, index) => ({ item, index })).filter((entry) => entry.item.slot !== "material");
  if (bagOnlyUpgrade) gearEntries = gearEntries.filter((entry) => upgradeDelta(entry.item) > 0);
  if (bagSortMode === "power") gearEntries.sort((a, b) => effectiveItemPower(b.item) - effectiveItemPower(a.item));
  const visibleEntries = [
    ...gearEntries,
    ...inventory.map((item, index) => ({ item, index })).filter((entry) => entry.item.slot === "material")
  ].slice(0, 12);
  // 0.11.305：顺手把「哪些能一起拆」算出来，给背包底下那条「拆弱」按钮用。
  // 口径与格内差值标完全一致（effectiveItemPower 相减，空部位按 0），并跳过带套装的。
  const weakCount = inventory.filter((item) => {
    if (!EQUIPMENT_SLOT_KEYS.includes(item.slot) || item.setKey) return false;
    const equipped = state.player.equipment?.[item.slot];
    return effectiveItemPower(item) - (equipped ? effectiveItemPower(equipped) : 0) < 0;
  }).length;
  const weakButton = weakCount
    ? `<button type="button" class="salvage-weak" data-salvage-weak="${weakCount}" title="拆解这 ${weakCount} 件比当前穿戴更弱的装备（带套装的会跳过）">拆弱</button>`
    : "";
  // 0.11.306：工具行常驻（排序总能用），拆弱只在真有更弱件时出现。
  const sortLabel = bagSortMode === "power" ? "排序：战力" : "排序：默认";
  // 0.11.313：筛选开着时把件数写进计数行——只留强的本来就会少很多格，不写会被当成「背包空了」。
  // 工具行在手机里只有 192px（装备区右侧那一列），三颗按钮必须换行：排序 + 筛选一行，「拆弱」独占一行。
  const upgradeLabel = bagOnlyUpgrade ? `只看更强 ${upgradeCount}` : "只看更强";
  const toolsRow = `<div class="bag-tools"><button type="button" class="bag-sort${bagSortMode === "power" ? " on" : ""}" data-bag-sort="${bagSortMode}" title="按有效战力从高到低排（材料仍在最后）；再点回拾取顺序">${sortLabel}</button><button type="button" class="bag-upgrade${bagOnlyUpgrade ? " on" : ""}" data-bag-upgrade="${bagOnlyUpgrade ? 1 : 0}" title="只显示比当前穿戴更强的装备（材料仍保留）；再点显示全部">${upgradeLabel}</button>${weakButton}</div>`;
  if (bagOnlyUpgrade) {
    // 0.11.316：筛到 0 件时，12 格全空 + 「更强 0 件」看起来像背包坏了/数据丢了。
    // 空态要一句话说清「是筛掉的，不是没了」，并顺带把总量写出来。
    const tail = materialKinds ? ` · 全 ${gearSlots} 装 · 材料 ${materialKinds} 种` : ` · 全 ${gearSlots} 装`;
    setText($("inventoryCount"), upgradeCount ? `更强 ${upgradeCount} 件${tail}` : `暂无更强的装备${tail}`);
  }
  setHtml(
    $("inventoryGrid"),
    Array.from({ length: 12 }, (_, slotIndex) => {
      const entry = visibleEntries[slotIndex];
      if (!entry) return `<div class="inventory-slot empty" data-item-index="${slotIndex}"></div>`;
      const { item, index } = entry;
      if (item.slot === "material") {
        // 材料格：只显示数量（×N）与品质点，不显示战力（材料 power 0 无意义）。
        const count = item.count || 1;
        return `<div class="inventory-slot" data-item-index="${index}" title="${item.name}：${item.desc}；持有 ×${count}"><span class="quality-line" style="color:${item.color}"></span><img class="slot-icon" src="assets/equip-material.webp" alt=""><span class="slot-power">×${count}</span></div>`;
      }
      const affixText = (item.affixes || []).map((affix) => `${affix.label} +${affix.value}${affix.percent ? "%" : ""}`).join("、");
      const powerValue = effectiveItemPower(item);
      // 0.4.0 装备预览：拾取 / 背包里就能看到「穿上后三围变成多少」，
      // 已穿同部位时显示 旧→新，让换装决策有数字依据（公式与 renderPlayer 同源）。
      const preview = previewEquipStats(item);
      const delta = (before, after) => (before === after ? `${after}` : `${before}→${after}`);
      const previewText = preview
        ? `装备后：攻击 ${delta(preview.before.attack, preview.after.attack)} · 生命 ${delta(preview.before.hp, preview.after.hp)} · 防御 ${delta(preview.before.defense, preview.after.defense)}`
        : "";
      // 0.6.0 P2 套装提示：带 setKey 的装备显示「套装 X · 已穿 N 件 · 再 M 件触发 T 件套」。
      const setHint = setHintFor(item);
      // 0.11.244 强化继承：背包里就能看到「穿上后旧件的 +N 会跟过来、要多少工费」，
      // 否则玩家只会看到「这件战力更高」却不敢换（怕强化打水漂）。
      const equippedSame = state.player.equipment?.[item.slot];
      // 0.11.304：手机上没法像桌面那样「悬停看 title」，12 格战力要一件件长按详情条才比得出来。
      // 这里在格内左下角直接标「比当前穿戴强/弱多少」：空位就是本件全战力，同级不标。
      const powerDelta = EQUIPMENT_SLOT_KEYS.includes(item.slot) ? powerValue - (equippedSame ? effectiveItemPower(equippedSame) : 0) : 0;
      const deltaBadge = powerDelta
        ? `<span class="slot-delta ${powerDelta > 0 ? "up" : "down"}">${powerDelta > 0 ? `+${powerDelta}` : `−${-powerDelta}`}</span>`
        : "";
      const inheritQuote =
        state.abyssFloor > 0 && equippedSame && equippedSame !== item && (equippedSame.enhance || 0) > 0
          ? enhanceInheritQuote(equippedSame, item, state.player.gold)
          : null;
      const inheritHint =
        inheritQuote && inheritQuote.level > 0
          ? inheritQuote.canInherit
            ? `\n强化 +${inheritQuote.level} 继承（工费 ${fmtCount(inheritQuote.fee)} 金）`
            : `\n强化 +${inheritQuote.level} 不可继承：${inheritQuote.reason}`
          : "";
      // 0.11.245 深层档位：深层掉落的基础战力按层数放大（F311 已 ×1.34），但玩家看不到这层含义，
      // 只会觉得「深层掉的东西和百图差不多」。装备格补一行档位倍率，让「越深越肥」可感知。
      const abyssTierHint =
        state.abyssFloor > 0 && EQUIPMENT_SLOT_KEYS.includes(item.slot)
          ? `\n深层档位 ×${abyssDropPowerMult(state.abyssFloor).toFixed(2)}（F${state.abyssFloor} 掉落）`
          : "";
      const title = `${item.name}${item.enhance ? ` +${item.enhance}` : ""}：${item.desc}${affixText ? `；词缀：${affixText}` : ""}；有效战力 ${powerValue}${powerDelta ? `（比当前穿戴 ${powerDelta > 0 ? "+" : "−"}${Math.abs(powerDelta)}）` : ""}${setHint ? `\n${setHint}` : ""}${previewText ? `\n${previewText}` : ""}${inheritHint}${abyssTierHint}`;
      // 背包格图标按物品类型映射（消耗品/货币/材料用各自图，装备用部位图，左右手镯/戒指共用）
      const invIcon = equipIconKey(item.slot || "weapon");
      // 0.11.155：只有装备能拆。消耗品 / 货币此前也挂了「拆」按钮，点下去只会弹「该物品不能拆解」，
      // 是纯误导——按钮按槽位类型渲染，和 salvageItem 的白名单保持一致。
      const canSalvage = EQUIPMENT_SLOT_KEYS.includes(item.slot);
      const salvageBtn = canSalvage
        ? `<button class="salvage-btn" data-salvage-id="${item.id}" title="拆解：返还 1 黑铁矿石与 10% 价值金币">拆</button>`
        : "";
      // 0.11.311：title 里那三段（套装 / 强化继承 / 深层档位）手机上永远读不到（没有悬停）。
      // 单独给详情条留一份纯文本副本：输入层长按时原样取走，主包不 import 任何新模块（零字节依赖）。
      const sheetNote = [setHint, inheritHint.trim(), abyssTierHint.trim()].filter(Boolean).join(" · ");
      return `<div class="inventory-slot" data-item-index="${index}" title="${title}" data-sheet-note="${sheetNote}"><span class="quality-line" style="color:${item.color}"></span><img class="slot-icon" src="assets/equip-${invIcon}.webp" alt="">${item.enhance ? `<span class="enhance">+${item.enhance}</span>` : ""}<span class="slot-power">${powerValue}</span>${deltaBadge}${salvageBtn}</div>`;
    }).join("") + toolsRow
  );
}

// 城镇杂货商面板（0.3.5）：只在城镇内展示。
// 价格与购买资格来自 shop.js；写回金币 / 背包由 main.js 的 buyGoods / reforgeEquipped 负责。
export function renderShopPanel() {
  const card = $("shopCard");
  if (!card || !state) return;
  setClass(card, "hidden", !state.shopOpen);
  if (!state.shopOpen) return;
  const gold = state.player.gold;
  const scrolls = state.player.reforgeScroll || 0;
  const marks = state.player.marks || 0;
  // 0.11.297：买不起时告诉玩家「还差几只怪」，与本图单只金币同源（`mapGoldPerKill` 读 `map.monsterTypes`）。
  // 与复活提示共用 `goldShortfall`，价格按各自商品算；拿不到金币口径（图未加载）时整句不出现。
  const mapNow = activeMap();
  const perKill = mapGoldPerKill(mapNow);
  const pickupKey = keyLabel("pickup");
  // 0.11.542：深层药水 72 金口径要同时驱动商品行与「喝药」缺药提示，避免两处各算各的。
  const deepShop = String(state.currentMapId || "").startsWith("abyss-");
  // 0.11.552：药水说明的回复百分比按当前档位/职业/层数/关号与 usePotion 同一套 potionRules 计算。
  const potionHealPct = potionHealPercent(
    potionRules(
      state.difficulty,
      clearedMapCount(state.mapProgress),
      state.abyssBest || 0,
      mapNow?.stageNumber || 0,
      state.classId,
      mapNow?.abyssFloor || 0
    ).healMult
  );
  setText($("shopTip"), `金币 ${fmtCount(gold)} · 词缀重铸卷 ×${fmtCount(scrolls)} · 首领印记 ${fmtCount(marks)}（按 ${pickupKey} 关闭）`);
  // 0.11.534：关闭按钮与提示同键位，改键后不再写死 F。
  const shopCloseBtn = $("shopClose");
  if (shopCloseBtn) shopCloseBtn.title = `关闭面板（${pickupKey}）`;
  // 0.11.174：商店浮层里直接喝药（世界已暂停，喝药不会推进时间）。只在有药时可点，
  // 「生命值已满」由 usePotion 自己提示，这里不重复判血量，免得与 main 的 maxHp 口径打架。
  const potionBtn = $("shopPotionBtn");
  if (potionBtn) {
    const potions = Math.max(0, Number(state.player.potion) || 0);
    setText(potionBtn, `喝药 ×${potions}`);
    potionBtn.disabled = potions <= 0;
    // 没药时优先说「还差几只」——「先在下方购买」对买不起的玩家是句空话（按钮就在那儿，但他点不动）。
    const potionPrice = shopPrice(
      SHOP_GOODS.find((good) => good.effect === "potion"),
      { deep: deepShop }
    );
    const potionShort = potions > 0 ? "" : goldShortfall({ gold }, perKill, potionPrice);
    potionBtn.title =
      potions > 0
        ? `立即喝一瓶生命药水（${keyLabel("potion")}）`
        : potionShort
          ? `没有药了：${potionShort}（先打怪）`
          : "没有生命药水了，先在下方购买";
  }
  // 签名包含金币、卷轴与已穿戴装备的词缀状态：任一变化都重建商品 / 重铸列表。
  // 0.8.7：重铸后的 2 秒高亮不再进签名——此前它每帧都变，导致高亮期内整个重铸列表每帧重建，
  // 按钮在 pointerdown 与 pointerup 之间被替换，真实点击与自动化点击都会丢事件。
  // 高亮只需切 class，所以到期时只在原节点上移除 pulse。
  const pulse = state.reforgePulse && performance.now() < state.reforgePulse.until ? state.reforgePulse.slotKey : "";
  const reforgeList = $("shopReforge");
  if (!pulse && reforgeList?.querySelector(".shop-reforge-row.pulse"))
    reforgeList.querySelectorAll(".shop-reforge-row.pulse").forEach((row) => setClass(row, "pulse", false));
  const equipmentSignature = EQUIPMENT_SLOT_KEYS.map((slotKey) => {
    const item = state.player.equipment?.[slotKey];
    return item ? `${item.id}:${item.enhance || 0}:${(item.affixes || []).map((affix) => `${affix.key}${affix.value}`).join("&")}` : "-";
  }).join("|");
  // 0.4.2：词缀锁定状态也进签名，锁定 / 解锁后面板价格与芯片立即刷新。
  const lockSignature = JSON.stringify(state.reforgeLocks || {});
  // 0.8.25 印记兑换行：已兑换部位从背包 + 穿戴按 setId 派生；签名带上印记余额与已兑集合。
  const ownedMarksSlots = [...Object.values(state.player.equipment || {}), ...(state.inventory || [])]
    .filter((item) => item && item.setId === MARKS_SET_ID)
    .map((item) => item.slot);
  // 0.11.300：印记兑换行此前是「disabled + 零解释」——800 印记对玩家是个天文数字，
  // 而他既不知道还差几枚，也不知道印记从哪来（首领每层一次 +35）。
  // 这里把缺口翻成「约再打 N 个首领」：这是唯一能立刻转成行动的一步，和货架「还差 N 只」同一思路。
  const marksRows = MARKS_SET.map((def) => {
    const owned = ownedMarksSlots.includes(def.slot);
    const affordable = !owned && marks >= MARKS_SET_PRICE;
    const need = Math.max(0, MARKS_SET_PRICE - marks);
    const bossCount = Math.max(1, Math.ceil(need / BOSS_MARKS_GAIN));
    const marksTitle = owned
      ? "该部位已兑换：绑定装备不可重复购买"
      : affordable
        ? ""
        : `还差 ${fmtCount(need)} 枚印记 · 首领每次 +${fmtCount(BOSS_MARKS_GAIN)}（约再打 ${bossCount} 个首领）`;
    // 0.11.314：800 印记是全局最贵的一笔支出，而这里只写「战力 210」——玩家没法判断
    // 「换掉身上这把到底涨多少」。差值口径与背包格内 ±N 完全一致（effectiveItemPower 相减，空位按 0）。
    const current = state.player.equipment?.[def.slot];
    const diff = def.power - (current ? effectiveItemPower(current) : 0);
    const cmp = !current ? " · 该部位空着" : diff > 0 ? ` · 比当前 +${diff}` : diff < 0 ? ` · 比当前 −${-diff}` : " · 与当前同级";
    return `<div class="shop-good${affordable ? "" : " unaffordable"}"><img class="shop-good-ico" src="assets/equip-${equipIconKey(def.slot)}.webp" alt=""><div class="shop-good-info"><strong>${def.name}</strong><small>绑定过渡橙装 · ${EQUIPMENT_SLOTS[def.slot].label} · 战力 ${def.power}${cmp}</small></div><button class="link-button" data-buy-marks="${def.slot}" aria-label="${owned ? `已兑换 ${def.name}` : `${def.name} · ${fmtCount(MARKS_SET_PRICE)} 印记`}" ${affordable ? "" : "disabled"}${marksTitle ? ` title="${marksTitle}"` : ""}>${owned ? "已兑换" : `${fmtCount(MARKS_SET_PRICE)} 印记`}</button></div>`;
  }).join("");
  // 0.11.421：药水行要按「本图携带上限」显示已满态，所以 potion / potionCap 进缓存签名。
  const potionCap = Number.isFinite(state.potionCap) ? state.potionCap : -1;
  const potions = state.player.potion || 0;
  const potionFull = potionCap >= 0 && potions >= potionCap;
  if (
    !panelChanged(
      $("shopGoods"),
      // 0.11.547：商店重铸行的「本件贡献」也受深层坚韧 / 铁壁倍率影响，倍率必须进签名。
      `v8|${gold}|${scrolls}|${marks}|${ownedMarksSlots.join(",")}|${lockSignature}|${equipmentSignature}|${state.abyssRun?.stats?.maxHpMult || 1}:${state.abyssRun?.stats?.defenseMult || 1}|${state.currentMapId}|${perKill}|${potionHealPct}|${potions}|${potionCap}`
    )
  )
    return;
  // 0.11.435：深层补给点药水 8 折，商品行必须显示实付价，不能还写 90 让玩家以为被多收。
  setHtml(
    $("shopGoods"),
    [
      ...SHOP_GOODS.map((good) => {
        const price = shopPrice(good, { deep: deepShop });
        const deepNote =
          deepShop && good.effect === "potion" ? ` · 深层军需 ${fmtCount(DEEP_POTION_PRICE)}（城镇 ${fmtCount(good.price)}）` : "";
        // 0.11.421：药水在本图带满时直接变灰（点了也只是提示上限），免得玩家以为还能买。
        const full = good.effect === "potion" && potionFull;
        const affordable = gold >= price && !full;
        // 0.4.8 商品用美术图标（material 商品对应黑铁矿石图）
        const icon = good.id === "material" ? "ore" : good.id;
        const goodDesc = good.effect === "potion" ? `使用后恢复 ${potionHealPct}% 最大生命；城镇与危险区均可补给` : good.desc;
        // 0.11.422：上限存在时一直显示「已带 N/M 瓶」，让玩家买第一瓶就知道还剩几格；
        // 只在带满那一帧才说，等于让玩家先白点一次才知道上限存在。
        const capNote = potionCap >= 0 ? (full ? ` · 本图已带满 ${potionCap} 瓶` : ` · 本图已带 ${potions}/${potionCap} 瓶`) : "";
        const short = affordable ? "" : full ? `本图最多携带 ${potionCap} 瓶` : goldShortfall({ gold }, perKill, price);
        // 0.11.426：药水行多给一个「买满」——深层一趟要 7–10 瓶，逐瓶点是重复劳动；
        // 数量由 potionBulkQuote 算（上限余量 / 金币买得起的瓶数 / 一次最多 10 瓶三者取小）。
        const bulk =
          good.effect === "potion"
            ? potionBulkQuote({ gold, potion: potions, potionCap, deep: deepShop })
            : { ok: false, count: 0, price: 0 };
        const bulkButton =
          good.effect === "potion"
            ? `<button class="link-button" data-buy-full="potion" ${bulk.ok ? "" : "disabled"}${bulk.ok ? "" : ` title="${full ? `本图最多携带 ${potionCap} 瓶` : "金币不足"}"`}>${bulk.ok ? `买满 ${bulk.count} 瓶` : "买不动"}</button>`
            : "";
        return `<div class="shop-good${affordable ? "" : " unaffordable"}"><img class="shop-good-ico" src="assets/goods-${icon}.webp" alt=""><div class="shop-good-info"><strong>${good.name}</strong><small>${goodDesc}${deepNote}${capNote}${short ? ` · ${short}` : ""}</small></div><button class="link-button" data-buy="${good.id}" aria-label="${good.name} · ${full ? "已带满" : `${fmtCount(price)} 金币`}" ${affordable ? "" : "disabled"}${short ? ` title="${short}"` : ""}>${full ? "已带满" : `${fmtCount(price)} 金币`}</button>${bulkButton}</div>`;
      }),
      marksRows
    ].join("")
  );
  const rows = EQUIPMENT_SLOT_KEYS.map((slotKey) => {
    const item = state.player.equipment?.[slotKey];
    if (!item) return "";
    const lockIndex = state.reforgeLocks?.[slotKey];
    const lockActive = Number.isInteger(lockIndex) && lockIndex >= 0 && lockIndex < (item.affixes?.length || 0);
    const quote = reforgeQuote(item, { gold, scrolls, lockIndex: lockActive ? lockIndex : null });
    // 0.11.299：重铸是三个花金点里最贵的（基础价 + 强化步 + 词缀数，锁定再 ×1.8），
    // 但 0.11.297 只给商品行补了「还差 N 只」，这里点不动时仍只说「金币不足」。
    // 只在**缺钱**时补（缺卷轴时先解决卷轴，报只数会把玩家引去打怪）；有钱但缺卷轴 → 空串。
    // 0.11.544：必须同时确认卷轴够用再报只数——reforgeQuote 先判卷轴后判金币，
    // 既缺卷又缺钱时 reason 是缺卷，旧条件只看金币会拼成「缺卷轴 · 还差 N 只（先打怪）」。
    const reforgeShort =
      !quote.canReforge && scrolls >= quote.scrollNeeded && quote.cost > gold ? goldShortfall({ gold }, perKill, quote.cost) : "";
    // 0.4.2 词缀锁定（P1-4）：≥2 条词缀时可点击芯片锁定 1 条，锁定后重铸不重掷它、报价 ×1.8。
    const affixChips = (item.affixes || []).map((affix, affixIndex) => {
      const locked = lockActive && lockIndex === affixIndex;
      const chip = `${affix.label} +${affix.value}${affix.percent ? "%" : ""}`;
      const lockable = (item.affixes?.length || 0) >= 2;
      return lockable
        ? `<span class="affix-chip${locked ? " locked" : ""}" data-reforge-lock="${slotKey}:${affixIndex}" title="${locked ? "已锁定：重铸不会重掷（报价 ×1.8），点击解锁" : "点击锁定：重铸保留此词缀，报价 ×1.8"}">${locked ? "🔒 " : ""}${chip}</span>`
        : `<span class="affix-chip static">${chip}</span>`;
    });
    const owned = equipmentItemStats(item);
    // 重铸行同时给出「本件贡献」，让玩家知道这条词缀值多少，再决定是否花卷重掷。
    // 融合：装备图标用美术线贴图（equip-{slot}.webp），词缀锁定芯片保留 0.4.2 逻辑（≥2 条可锁 1 条、报价 ×1.8）。
    return `<div class="shop-reforge-row${pulse === slotKey ? " pulse" : ""}"><img class="shop-good-ico" src="assets/equip-${equipIconKey(slotKey)}.webp" alt=""><div class="shop-good-info"><strong>${EQUIPMENT_SLOTS[slotKey].label}：${item.name}${item.enhance ? ` +${item.enhance}` : ""}</strong><small>词缀 ${item.affixes?.length || 0} 条 · ${affixChips.join(" ") || "无词缀"}<br>本件贡献：攻击 +${owned.attack} · 生命 +${owned.hp} · 防御 +${owned.defense}</small></div><button class="link-button" data-reforge="${slotKey}" ${quote.canReforge ? "" : "disabled"} title="${quote.canReforge ? `消耗 ${fmtCount(quote.cost)} 金币 + ${fmtCount(quote.scrollNeeded)} 张词缀重铸卷${lockActive ? "（已锁定 ×1.8）" : ""}` : `${quote.reason}${reforgeShort ? ` · ${reforgeShort}` : ""}`}">重铸 ${fmtCount(quote.cost)} 金${lockActive ? " 🔒" : ""}</button></div>`;
  }).join("");
  setHtml($("shopReforge"), rows || `<p class="shop-empty">没有穿戴装备可重铸：先拾取并穿戴一件装备。</p>`);
}

// 0.8.27：按章节分组全部怪物名（图鉴面板与称号共用）。
function collectChapterGroups() {
  const byChapter = new Map();
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    if (!byChapter.has(map.chapter)) byChapter.set(map.chapter, { name: map.story.chapterTitle, names: [] });
    for (const type of map.monsterTypes) {
      if (byChapter.get(map.chapter).names.includes(type.name)) continue;
      byChapter.get(map.chapter).names.push(type.name);
    }
  }
  return [...byChapter.entries()].map(([chapter, group]) => ({ chapter, ...group }));
}

// 0.11.181：图鉴按章节折叠。
// 现场：10 章 106 种在 320×568 上渲染成 2,387px 的长条，滚到底要滑十几屏，玩家根本找不到某一章。
// 现在章节标题是开关（默认只展开当前所在章节），全部折叠时 10 个标题约 400px，一屏就能扫完章节进度。
// 默认全部折叠：首屏就是 10 行章节目录（含 已收集/总数 与对勾），玩家点哪章看哪章。
// 不默认展开「当前章节」——第 1 章就有 25 种，一展开又变回 1,066px 的长条。
const expandedBestiaryChapters = new Set();

function toggleBestiaryChapter(chapter) {
  const key = String(chapter);
  if (expandedBestiaryChapters.has(key)) expandedBestiaryChapters.delete(key);
  else expandedBestiaryChapters.add(key);
  renderBestiary();
}

// 0.11.185：一键「全部展开 / 全部收起」。
// 默认全折叠只解决「找得到某一章」，但玩家想横向比较「哪一章差得多」时要点 10 下。
// 全部展开 = 106 条全渲染（2,387px，靠 0.11.180 的提示条兜住），是玩家自己按出来的，不怕长。
function allBestiaryChaptersExpanded() {
  const chapters = collectChapterGroups().map((group) => String(group.chapter));
  return chapters.length > 0 && chapters.every((chapter) => expandedBestiaryChapters.has(chapter));
}

function toggleAllBestiaryChapters() {
  const chapters = collectChapterGroups().map((group) => String(group.chapter));
  // 0.11.186：懒包还没回来时章节表是空的——此时点总开关会算出「展开 0 章」，
  // 之后章节到位就变成「看着点过一次、却只有一章展开」的状态。空表直接不响应。
  if (chapters.length === 0) return;
  const expand = !allBestiaryChaptersExpanded();
  expandedBestiaryChapters.clear();
  if (expand) chapters.forEach((chapter) => expandedBestiaryChapters.add(chapter));
  renderBestiary();
}

// 0.11.181：章节标题在渲染时才存在，事件用委托挂在列表容器上（懒包加载时容器已在 DOM 里）。
// 0.11.185：「全部展开 / 收起」按钮在列表**外面**（说明行里），委托挂到面板本身；懒包失败重试可能再执行一次本模块，
// 用 dataset 标记防重复绑定（重复绑定会让一次点击切换两次 = 看着没反应）。
if (typeof document !== "undefined") {
  document.querySelector("#bestiaryList")?.addEventListener("click", (event) => {
    const head = event.target.closest?.("[data-toggle-chapter]");
    if (!head) return;
    toggleBestiaryChapter(head.dataset.toggleChapter);
  });
  const bestiaryModalEl = document.querySelector("#bestiaryModal");
  if (bestiaryModalEl && bestiaryModalEl.dataset.toggleAllBound !== "1") {
    bestiaryModalEl.dataset.toggleAllBound = "1";
    bestiaryModalEl.addEventListener("click", (event) => {
      if (!event.target.closest?.("[data-toggle-all-chapters]")) return;
      toggleAllBestiaryChapters();
    });
  }
}

export function renderBestiary() {
  // 0.8.27 图鉴称号徽章：零数值收集反馈，集齐章节授予。
  const badgeProgress = bestiaryChapterProgress(collectChapterGroups(), state.bestiary || {});
  const badge = $("bestiaryBadge");
  if (badge) {
    setClass(badge, "hidden", !badgeProgress.title);
    setText(badge, badgeProgress.title);
  }
  const modal = $("bestiaryModal");
  if (!modal || modal.classList.contains("hidden")) return;
  // 0.11.187：图鉴分组读的是 MAP_ORDER —— 首屏只有 4 张手工图种子，96 张生成图要等 chunks/maps.js。
  // 这 1~4 秒（弱网更久）里按现有数据算出来是「第 1 章 4 种、0/4」，玩家会以为图鉴只有这么点内容，
  // 而且没有任何「还在加载」的提示。地图未就绪就先给状态行，等载入完成由 renderAll 重绘。
  if (!mapsLoaded()) {
    setText($("bestiaryStats"), "载入中…");
    setHtml(
      $("bestiaryList"),
      `<p class="skill-modal-tip bestiary-loading">关卡数据加载中，完整图鉴共 10 章 106 种。稍等片刻会自动补齐。</p>`
    );
    return;
  }
  const bestiary = state.bestiary || {};
  const chapterGroups = collectChapterGroups();
  const allNames = chapterGroups.flatMap((g) => g.names);
  const progress = bestiaryChapterProgress(chapterGroups, bestiary);
  const stats = bestiaryStats(bestiary, allNames);
  setText($("bestiaryStats"), `${stats.seen} / ${stats.total}（${Math.round(stats.ratio * 100)}%）`);
  // 0.11.185：按钮文案跟着状态走——全展开时提示「全部收起」，否则玩家不知道这一步能收回来。
  const toggleAllButton = document.querySelector("[data-toggle-all-chapters]");
  if (toggleAllButton) {
    setText(toggleAllButton, allBestiaryChaptersExpanded() ? "全部收起" : "全部展开");
    toggleAllButton.setAttribute("aria-label", allBestiaryChaptersExpanded() ? "收起全部章节" : "展开全部章节");
  }
  // 折叠状态也要进签名，否则点开关后 renderAll 认为「没变化」而不重绘。
  const expandedKey = [...expandedBestiaryChapters].sort().join(",");
  const signature = `${stats.seen}|${stats.total}|${progress.title}|${Object.values(bestiary).reduce((a, b) => a + b, 0)}|${expandedKey}`;
  if (!panelChanged($("bestiaryList"), signature)) return;
  setHtml(
    $("bestiaryList"),
    chapterGroups
      .map((group) => {
        const per = progress.perChapter.find((p) => p.name === group.name) || { seen: 0, total: group.names.length, done: false };
        const expanded = expandedBestiaryChapters.has(String(group.chapter));
        const entries = group.names
          .map((name) => {
            const count = bestiary[name] || 0;
            return count > 0
              ? `<div class="bestiary-entry">${name}<span class="count">×${count}</span></div>`
              : `<div class="bestiary-entry unknown">???（未收集）</div>`;
          })
          .join("");
        // 折叠时整块不渲染（不是 display:none）：10 章全展开 106 条 DOM 在手机上本来就偏重。
        const grid = expanded ? `<div class="bestiary-grid">${entries}</div>` : "";
        return (
          `<div class="bestiary-chapter${per.done ? " done" : ""}">` +
          `<button type="button" class="bestiary-chapter-head" data-toggle-chapter="${group.chapter}" aria-expanded="${expanded}">` +
          `<span class="chapter-name">${group.name}</span>` +
          `<span class="chapter-count">${per.seen}/${per.total}${per.done ? " ✓" : ""}</span>` +
          `<span class="chapter-chevron" aria-hidden="true">${expanded ? "▾" : "▸"}</span>` +
          `</button>` +
          grid +
          `</div>`
        );
      })
      .join("")
  );
}

// 0.11.178：难度面板。三档一次列全：当前档、可切换、未解锁（写明还差什么）。
// 之前按钮是「盲点轮转」，手机上 title 看不到，玩家既不知道下一档是什么、也不知道怎么解锁。
export function renderDifficultyModal() {
  const modal = $("difficultyModal");
  if (!modal || modal.classList.contains("hidden")) return;
  const cleared = clearedMapCount(state.mapProgress);
  const abyssBest = state.abyssBest || 0;
  const active = resolveDifficulty(state.difficulty, cleared, abyssBest);
  setText($("difficultyModalState"), `当前：${active.label}`);
  const signature = `${active.id}|${cleared}|${abyssBest}`;
  if (!panelChanged($("difficultyList"), signature)) return;
  setHtml(
    $("difficultyList"),
    DIFFICULTY_TIERS.map((tier) => {
      const unlocked = difficultyUnlocked(tier, cleared, abyssBest);
      const current = tier.id === active.id;
      // 缺口语义：锁着写「还差什么」，解锁了但没选中写「可切换」，选中的写「当前」。
      const state = current ? "当前" : unlocked ? "可切换" : `未解锁：${difficultyLockHint(tier, cleared, abyssBest)}`;
      const label = current ? "当前" : unlocked ? "切换" : "未解锁";
      return (
        `<div class="skill-row">` +
        `<div class="skill-row-info"><strong>${tier.label}<small>${state}</small></strong><span>${tier.desc}</span></div>` +
        `<button class="link-button" data-pick-difficulty="${tier.id}" ${current || !unlocked ? "disabled" : ""}>${label}</button>` +
        `</div>`
      );
    }).join("")
  );
}

// 技能升级弹窗：每行展示旧值 → 新值与升级按钮（docs/02：面板展示旧/新值）。
export function renderSkillModal() {
  const modal = $("skillModal");
  if (modal.classList.contains("hidden")) return;
  const hero = activeHero();
  const points = state.player.skillPoints || 0;
  setText($("skillModalPoints"), `可用技能点：${points}`);
  const rune = state.player.runes?.summon === "twin" ? "twin" : "single";
  // 0.10.86：道士召唤二选一。原型放在技能面板，避免再找一个城镇 NPC。
  const summonRune =
    state.classId === "taoist"
      ? `<div class="skill-row"><div class="skill-row-info"><strong>召唤形态</strong><small>${rune === "twin" ? "当前：双弱" : "当前：单强"}</small><span>单强：1 只，40% 伤害，12 秒；双弱：2 只，各 22%，10 秒。</span></div>` +
        `<div style="display:flex;gap:8px;align-items:center"><button class="link-button" data-summon-rune="single" style="padding:4px 10px;border:1px solid ${rune === "single" ? "var(--teal)" : "var(--line)"};border-radius:999px;background:${rune === "single" ? "rgba(98,213,198,.12)" : "transparent"};color:${rune === "single" ? "var(--teal)" : "var(--muted)"}">单强</button>` +
        `<button class="link-button" data-summon-rune="twin" style="padding:4px 10px;border:1px solid ${rune === "twin" ? "var(--teal)" : "var(--line)"};border-radius:999px;background:${rune === "twin" ? "rgba(98,213,198,.12)" : "transparent"};color:${rune === "twin" ? "var(--teal)" : "var(--muted)"}">双弱</button></div></div>`
      : "";
  setHtml(
    $("skillModalList"),
    summonRune +
      hero.skills
        .map((skill, index) => {
          const level = state.player.skillLevels?.[index] || 0;
          const nextMultiplier = Math.round(skill.damage * (1 + SKILL_UPGRADE.multiplierPerLevel * (level + 1)) * 100);
          const nowMultiplier = Math.round(skill.damage * (1 + SKILL_UPGRADE.multiplierPerLevel * level) * 100);
          const maxed = level >= SKILL_UPGRADE.maxLevel;
          // 0.11.300：点数不够时按钮是 disabled 的「升级（1 点）」，等于告诉玩家「差 1 点」却不说点从哪来。
          // 满级已有「已满级」文案，不再加 title；只有缺点数这一种「无解释的 disabled」要补。
          const noPoints = !maxed && points < 1;
          const upTitle = noPoints ? `技能点不足：每升 1 级 +${SKILL_UPGRADE.pointsPerLevel} 点` : "";
          return (
            `<div class="skill-row">` +
            `<div class="skill-row-info"><strong>${skill.name}</strong><small>Lv.${level} · 倍率 ${nowMultiplier}%${maxed ? "" : ` → ${nextMultiplier}%`}</small><span>${skill.desc}</span></div>` +
            // 0.11.486：按钮文字对屏幕阅读器是六行一模一样的「升级（1 点）」，听不出升的是哪个技能。
            // 补 aria-label 带上技能名与等级；disabled 的「技能点不足」原由已由 title 说明，这里只留等级。
            `<button class="link-button" data-upgrade-skill="${index}" aria-label="${skill.name} ${
              maxed ? `已满级（Lv.${level}）` : `升级（Lv.${level} → Lv.${level + 1}）`
            }" ${maxed || points < 1 ? "disabled" : ""}${upTitle ? ` title="${upTitle}"` : ""}>${maxed ? "已满级" : "升级（1 点）"}</button>` +
            `</div>`
          );
        })
        .join("")
  );
}

// 低等级进图确认弹层（替代 window.confirm；传 null / 空对象隐藏）。
export function renderTravelConfirm(pending = null) {
  const overlay = $("travelConfirm");
  const { exit, target } = pending || {};
  if (!exit || !target) {
    overlay.classList.add("hidden");
    return;
  }
  overlay.classList.remove("hidden");
  // 章节氛围图作弹层背景（chapter-0N.webp），增强跨章征途的视觉记忆
  const chapterNo = target.chapter ? String(target.chapter).padStart(2, "0") : "";
  if (chapterNo) {
    overlay.style.setProperty("--travel-bg", `url(assets/chapter-${chapterNo}.webp)`);
  }
  setText(
    $("travelConfirmText"),
    `即将进入 ${target.name}（推荐 Lv.${target.levelMin}-${target.levelMax}），你当前 Lv.${state.player.level}。危险等级：${target.dangerLabel}`
  );
}

// 0.4.3 新手引导横幅：三步状态 + 文案；完成或旧档隐藏。
// 0.11.534：引导文案里的可改键动作统一写 {attack} / {pickup} 占位符，
// 由 fillKeyHints 在真正渲染时替换；否则模块加载后改键，引导条仍停留在旧键名。
const GUIDE_TEXTS = {
  1: "第一步：WASD / 方向键 / 摇杆 移动，走出营地一段距离",
  2: "第二步：靠近怪物按 {attack} 普攻（或点击怪物锁定），击败 1 只",
  3: "第三步：靠近掉落光柱拾取（消耗品自动拾取，装备按 {pickup}）"
};
// 0.11.36：手机横屏矮视口画布只有约 122px 高，完整文案会折成两行占掉近半画布。
// 只在该视口改用单行短文案；竖屏/桌面继续保留完整操作说明。
const GUIDE_TEXTS_LANDSCAPE = {
  1: "移动：WASD / 摇杆，走出营地",
  2: "靠近怪物，按 {attack} 普攻击败 1 只",
  3: "靠近光柱，按 {pickup} 拾取装备"
};
// 0.11.68：手机/平板没有键盘，引导条却在教「WASD / 方向键」。粗指针（触摸）设备改用
// 指针操作口径：拖摇杆、点「普攻」、点画布左下「F 交互」。横屏矮视口仍用单行短版。
const TOUCH_GUIDE_QUERY = "(hover: none) and (pointer: coarse)";
const GUIDE_TEXTS_TOUCH = {
  1: "第一步：拖动左下摇杆，走出营地一段距离",
  2: "第二步：靠近怪物点「普攻」锁定，击败 1 只",
  3: "第三步：靠近光柱点「{pickup} 交互」拾取装备"
};
const GUIDE_TEXTS_TOUCH_LANDSCAPE = {
  1: "移动：拖动左下摇杆，走出营地",
  2: "靠近怪物，点普攻击败 1 只",
  3: "靠近光柱，点「{pickup} 交互」拾取装备"
};
// 与 game.css / main.js 同一条查询，见 tests/unit/compact-landscape-query.test.mjs 的逐字契约。
const LANDSCAPE_GUIDE_QUERY = "(max-width:1000px) and (max-height:520px) and (orientation:landscape)";

// 0.11.88：窄竖屏（320×480 / 320×568）画布只有 115 / 94 高，三条完整文案折成 3–4 行后
// 实测占画布 38.3%，整块压在角色与最近两只怪身上。这里给一份「单行也能读懂」的短文案，
// 配合 CSS 把横幅压成一行（约 22px 高，占比降到 20% 左右）。
// 0.11.96：去掉高度上限——390×844 / 412×915 也要用短文案，否则单行条会被 ellipsis 截掉半句。
// 0.11.97：宽度上限 420 → 760，与手机布局断点一致（430×932 这些大屏手机原来用的还是长文案）。
const NARROW_PORTRAIT_QUERY = "(max-width:760px) and (orientation:portrait)";
const GUIDE_TEXTS_NARROW = {
  1: "走出营地一段距离",
  2: "靠近怪物按 {attack} 击败 1 只",
  3: "靠近光柱按 {pickup} 拾取装备"
};
const GUIDE_TEXTS_TOUCH_NARROW = {
  1: "拖摇杆走出营地",
  2: "点「普攻」击败 1 只",
  3: "点「{pickup} 交互」拾取装备"
};

function fillKeyHints(text) {
  return text.replace(/\{(attack|pickup)\}/g, (_, action) => keyLabel(action));
}

function guideTextFor(step) {
  const media = typeof window !== "undefined" ? window.matchMedia : null;
  const touch = Boolean(media?.(TOUCH_GUIDE_QUERY).matches);
  let text;
  if (media?.(LANDSCAPE_GUIDE_QUERY).matches) text = (touch ? GUIDE_TEXTS_TOUCH_LANDSCAPE : GUIDE_TEXTS_LANDSCAPE)[step];
  else if (media?.(NARROW_PORTRAIT_QUERY).matches) text = (touch ? GUIDE_TEXTS_TOUCH_NARROW : GUIDE_TEXTS_NARROW)[step];
  else text = (touch ? GUIDE_TEXTS_TOUCH : GUIDE_TEXTS)[step];
  return text ? fillKeyHints(text) : text;
}

export function renderGuide() {
  const banner = $("guideBanner");
  if (!banner) return;
  const step = state?.player?.guideStep;
  if (!step || step >= 99 || !GUIDE_TEXTS[step]) {
    banner.classList.add("hidden");
    return;
  }
  banner.classList.remove("hidden");
  setText($("guideStep"), `${step}/3`);
  setText($("guideText"), guideTextFor(step));
}

// 0.11.260：把「能躲」写进玩家随时可查的地方（0.11.259 的蓄力 toast 只在第一次教一遍）。
// 数值口径与 combat.js 首领前摇 0.6s / reach ≈110、职业配置战士 70 / 道士 185 / 法师 220 同源，
// 依据见 docs 里 0.11.258（MELEE_KITE 5 种子）与 0.11.260（RANGED_KITE 5 种子）。
// 文本放在键位列表尾部，属懒加载 chunk，不占首屏字节。
const COMBAT_TIPS = [
  "首领蓄力时脚下红环会收拢，收拢到底才出手：撤到环外就能落空，画面会飘「落空」",
  "战士射程 70，要站进首领普攻范围才能输出：蓄力时先退一步，收拢后再贴回来打",
  "法师 220 / 道士 185 的射程都在首领普攻范围外：边退边打，被贴身就先走位"
];

const combatTipsHtml = () =>
  `<p class="skill-modal-tip"><strong>战斗要点</strong></p>` + COMBAT_TIPS.map((tip) => `<p class="skill-modal-tip">${tip}</p>`).join("");

// 0.11.262：把「本局战绩」放进设置面板。此前击杀/死亡/通关数只在 HUD 的碎片区域里，
// 玩家想判断「这轮值不值得继续」没有一个汇总处；设置面板已带暂停，直接复用，不新增弹层与暂停逻辑。
// 全部字段都是 state 里已有的计数字段，不新增存档键（老档读进来就是 0）。
// 0.11.267：本趟用时（player.playSeconds，暂停不计）。<1 分钟不显示，避免刚开局就出现「用时 0 分钟」。
// 与两张庆典卡同口径；懒包之间不许互相 import，只能各存一份（都是懒包，不进首屏）。
const durText = (seconds) => {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (total < 60) return "";
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  return hours ? `用时 ${hours} 小时 ${minutes} 分` : `用时 ${minutes} 分钟`;
};

// 0.11.272：层均秒数的展示口径（与 main.js 的 paceText 同规则，懒包不许 import 主包，故各存一份）。
// 不足 90 秒报秒——前几层很快，报「0.1 分」没意义。
const paceLabel = (sec) => {
  const s = Math.max(0, Number(sec) || 0);
  return s < 90 ? `${Math.round(s)} 秒` : `${(s / 60).toFixed(1)} 分`;
};

// 0.11.274：本趟深层主要死因——与章末字幕同口径（按 killer 计数取最多一条），
// 但这里不能 import chapter-banner.js（懒包之间各自独立，且它带 DOM 副作用），所以各留一份小逻辑。
// 数据来自 state.diagnostics.deaths 里「本趟起点之后」那几条；不足 2 次不显示（单次死亡没有统计意义）。
// 0.11.275：计数逻辑抽到 death-cause.js（与 chapter-banner 共用一份，懒包互 import 不进首屏）。
const abyssDeathsSince = () => {
  const p = state?.player || {};
  return Math.max(0, Number(p.deaths) || 0) - Math.max(0, Number(p.abyssDeathsAt) || 0);
};
// 0.11.277：死因的可执行建议（只有设置面板有空间放这句；行/字幕都不加）。
const abyssCauseTip = () => {
  const since = abyssDeathsSince();
  if (since < 2) return "";
  const best = topDeathCause((state?.diagnostics?.deaths || []).slice(-since));
  const tip = best ? causeTip(best.label) : "";
  return tip ? `<p class="skill-modal-tip">下一步：${tip}</p>` : "";
};

const abyssCauseText = () => {
  const since = abyssDeathsSince();
  if (since < 2) return "";
  const best = topDeathCause((state?.diagnostics?.deaths || []).slice(-since));
  return best ? ` · 深层死因 ${best.label} ×${best.count}` : "";
};
// 0.11.275：里程碑行是常驻的（设置面板要自己点开才能看），所以在本趟深层死亡 ≥3 次时
// 直接在那一行报「死于 中毒×3」。阈值比面板高一次：2 次还是偶然，3 次才算「这趟被它按住」。
// 宽度安全：`narrowScreen()`（≤760px）本来就整行隐藏，只有桌面端 1024/1440 会显示这行。
const milestoneCauseText = () => {
  const since = abyssDeathsSince();
  if (since < 3) return "";
  const best = topDeathCause((state?.diagnostics?.deaths || []).slice(-since));
  return best ? ` · 死于 ${best.label}×${best.count}` : "";
};

const careerStatsHtml = () => {
  const p = state?.player || {};
  const cleared = clearedMapCount(state?.mapProgress);
  const deaths = Math.max(0, Number(p.deaths) || 0);
  const abyssBest = Math.max(0, Number(state?.abyssBest) || 0);
  const dur = durText(p.playSeconds);
  // 0.11.272：深层层均——本趟 ≥3 层才报（前两层没有参考价值），历史最快 ≥5 层才有数（见 recordAbyssPace）。
  const floors = Math.max(0, Number(p.abyssFloors) || 0);
  const runPace = floors >= 3 && Number(p.abyssSec) ? ` · 深层层均 ${paceLabel(p.abyssSec / floors)}` : "";
  const bestPace = Number(p.bestPaceSec) ? ` · 历史最快 ${paceLabel(p.bestPaceSec)}/层` : "";
  const cause = abyssCauseText();
  // 0.11.293/296：历来卡层（跨行程）——`player.abyssDeathLog` 由 die() 逐条 push，门槛 3 次（见 abyss-pace 的 topStuckFloors）。
  const stuck = topStuckFloors(p.abyssDeathLog);
  // 0.11.294：最卡那层再补一句「死在谁手里」——层号只说明卡在哪，死因才决定换装备还是备解毒药。
  const stuckKiller = stuck.length ? topStuckKiller(p.abyssDeathLog, stuck[0].floor) : null;
  // 0.11.296：本趟死法分布——只在 ≥2 类时显示（一类时上面战绩行已报「深层死因 X×N」）。
  const profile = deathProfile((state?.diagnostics?.deaths || []).slice(-abyssDeathsSince()));
  const profileLine =
    profile.length >= 2
      ? `<p class="skill-modal-tip">本趟深坑死法 ${profile.map((row) => `${row.label}×${row.count}`).join(" · ")}</p>`
      : "";
  const stuckLine = stuck.length
    ? `<p class="skill-modal-tip">历来卡层 ${stuck.map((row) => `F${row.floor}×${row.count}`).join(" · ")}${stuckKiller ? `（F${stuck[0].floor} 多死于 ${stuckKiller.name}×${stuckKiller.count}）` : ""}</p>`
    : "";
  // 0.11.299：本局主线卡关——历来卡层只覆盖深层（`abyssDeathLog` 跨行程），主线的死亡上下文不进存档，
  // 所以只能报「本局」。门槛同为 3 次：死 1–2 次还不算卡住，多了反而变成噪音。
  const stages = topStuckStages(state?.diagnostics?.deaths || []);
  const stageLine = stages.length
    ? `<p class="skill-modal-tip">本局主线卡关 ${stages.map((row) => `第 ${row.stage} 图×${row.count}`).join(" · ")}</p>`
    : "";
  return (
    `<p class="skill-modal-tip"><strong>本局战绩</strong></p>` +
    `<p class="skill-modal-tip">Lv.${p.level || 1} · 击杀 ${formatNumber(p.kills || 0)} · 死亡 ${deaths} 次 · 通关 ${cleared}/100 图 · 最深深层 ${abyssBest} 层${dur ? ` · ${dur}` : ""}${runPace}${bestPace}${cause}</p>` +
    stuckLine +
    stageLine +
    profileLine +
    abyssCauseTip()
  );
};

export function renderKeybindPanel() {
  const capturing = keybindCapture.action;
  setHtml(
    $("keybindList"),
    KEYBIND_ACTIONS.map((action) => {
      const isCapturing = capturing === action.id;
      return (
        `<div class="keybind-row"><div class="keybind-row-info"><strong>${action.label}</strong><span>${action.hint}</span></div>` +
        `<button class="keybind-key${isCapturing ? " capturing" : ""}" data-keybind-action="${action.id}">${isCapturing ? "按任意键…" : keyLabel(action.id)}</button></div>`
      );
    }).join("") +
      combatTipsHtml() +
      careerStatsHtml()
  );
  setText($("settingsHint"), capturing ? "等待新的按键（Esc 取消）" : "点击右侧按键后再按新键");
}

// 0.10.51：首领情报卡懒加载；内容与 0.10.50 一致。
// 0.11.310：终局信息条从主包 HUD 下沉到这里（本包不计入首屏预算，标题期已预取）。
// 每帧要读「难度档 + 图鉴完成度 + 当前套装」，图鉴全集只在 maps 就绪状态变化时重算一次。
let endgameNamesCache = { ready: null, names: [] };
function endgameMonsterNames() {
  const ready = mapsLoaded();
  if (endgameNamesCache.ready !== ready) {
    endgameNamesCache = {
      ready,
      names: [...new Set(Object.values(MAPS).flatMap((map) => (map.monsterTypes || []).map((type) => type.name)))]
    };
  }
  return endgameNamesCache.names;
}

export function renderEndgameLine(clearedMaps = 0) {
  const el = $("endgameLine");
  if (!el) return;
  const difficulty = resolveDifficulty(state.difficulty, clearedMaps, state.abyssBest || 0);
  // 0.11.188：地图懒包未就位时只有 4 张种子图的怪，图鉴总数会是「4」——改显示「载入中」。
  const mapsReady = mapsLoaded();
  const stats = bestiaryStats(state.bestiary || {}, endgameMonsterNames());
  const counts = setCounts(state.player.equipment || {});
  const setEntries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  // 0.11.378：与「难度 X · 图鉴 N/M」的空格口径一致，避免连成「套装无」这种假词。
  let setTextValue = "套装 无";
  if (setEntries.length) {
    const [topKey, pieces] = setEntries[0];
    const next = nextSetTier(pieces);
    setTextValue = `${topKey} ${pieces} 件${next ? `（再 ${next.missing} 件 → ${next.tier} 件套）` : "（满套）"}`;
  }
  const bestiaryText = mapsReady ? `${stats.seen}/${stats.total}` : "载入中";
  const signature = `${difficulty.id}|${bestiaryText}|${setTextValue}`;
  if (!panelChanged(el, signature)) return;
  setText(el, `难度 ${difficulty.label} · 图鉴 ${bestiaryText} · ${setTextValue}`);
}

export function renderBoss() {
  const boss = state.entities.find((entity) => entity.boss);
  const map = activeMap();
  // 0.8.66：深层刚清层时死亡首领实体仍留在场景里，但已不再重生；
  // 必须同步收起首领情报卡，否则会显示“已击破 · 0 秒后刷新”，和“本层已通关、不再重生”矛盾。
  const abyssCleared = Boolean(map?.abyssFloor) && mapProgress(map.id).completed;
  // 0.8.60：已通关深层读档后没有首领实体，必须收起首领情报卡；
  // 否则静态占位会留下“裂碑领主正在苏醒”，和“本层已通关”互相矛盾。
  const alert = $("bossAlert");
  if (!boss || abyssCleared) {
    alert?.classList.add("hidden");
    return;
  }
  alert?.classList.remove("hidden");
  // 首领立绘按 Boss 名映射（assets/boss-{名字}.webp）；无对应美术时保留默认裂碑领主图
  const portrait = $("bossPortrait");
  if (portrait) {
    const portraitName = resolveBossUiPortrait(activeMap());
    if (portrait.dataset.boss !== portraitName) {
      portrait.dataset.boss = portraitName;
      portrait.src = `assets/${portraitName}`;
      portrait.onerror = () => {
        portrait.src = "assets/boss-liebei.webp";
        portrait.onerror = null;
      };
    }
  }
  // 0.11.538：切图后另一只满血阶段 1 的首领与旧首领血量%/阶段完全同签名，旧缓存会早退，
  // 立绘换了、名字与「阶段 1/N」却停在上一张图；把本图 id、首领名与本图阶段总数补进签名。
  const phases = map.boss?.phases || 1;
  if (
    !panelChanged(
      $("bossAlertText"),
      `${map.id}|${boss.name}|${boss.alive ? 1 : 0}|${Math.ceil(boss.alive ? (boss.hp / boss.maxHp) * 100 : boss.respawn)}|${boss.phase}|${phases}`
    )
  )
    return;
  setText(
    $("bossAlertText"),
    boss.alive
      ? `${boss.name} · ${Math.ceil((boss.hp / boss.maxHp) * 100)}% 生命 · 阶段 ${boss.phase}/${phases}`
      : `已击破 · ${Math.ceil(boss.respawn)} 秒后刷新`
  );
}

// 0.10.82 深层祝福：只读 refreshAbyssRunStats() 产出的 active 明细，不再加载卡池。
// 同时在这里检查“已清层但还没选卡”，把三选一触发完全留在懒包，主包零增量。
let abyssOfferPending = false;
function renderAbyssBlessings() {
  const lines = [$("abyssBlessingLine"), $("abyssBlessingLineMobile")].filter(Boolean);
  if (!lines.length) return;
  const run = state?.abyssRun;
  const floor = Math.max(0, Number(state?.abyssFloor) || 0);
  if (
    run &&
    floor &&
    floor % 5 === 0 &&
    Number(run.offerFloor) !== floor &&
    // 0.11.414：按「该层自己的地图 id」判通关，并把 floor 捕给懒包——import 是异步的，
    // 等模块回来时玩家可能已按 T 进了下一层，靠 currentMapId 会判成未通关、整张三选一丢失。
    state.mapProgress?.[`abyss-F${floor}`]?.completed &&
    !abyssOfferPending
  ) {
    abyssOfferPending = true;
    const offerFloor = floor;
    const offerRun = run;
    import("./abyss-blessing-panel.js")
      .then((module) => {
        // 0.11.557：懒包加载期间可能已离开深层并开了新行程，旧行程的回调不能拿新行程的祝福
        // 弹旧层三选一（实测 F10 离开再进 F11 时会弹出「第 10 层 · 三选一」）。
        if (state?.abyssRun !== offerRun) return;
        return module.offer(state, offerFloor);
      })
      .catch(console.error)
      .finally(() => {
        abyssOfferPending = false;
      });
  }
  const active = run?.stats?.active || [];
  const signature = active.map((entry) => `${entry.id}:${entry.stacks}`).join("|");
  const html = active.length
    ? `<span class="abyss-blessing-label">深层祝福</span>` +
      active.map((entry) => `<span class="abyss-blessing-chip" title="${entry.desc} / 层">${entry.name} ×${entry.stacks}</span>`).join("")
    : "";
  for (const line of lines) {
    if (!panelChanged(line, signature)) continue;
    line.classList.toggle("hidden", !active.length);
    line.innerHTML = html;
  }
  renderAbyssMilestone(floor);
}

// 0.11.264：深层「里程碑阶梯」。
// 无尽深层是通关后的唯一去处，但目标只有「每 10 层一次 toast」：玩家看不到自己走到阶梯的哪一格，
// 也看不出 F330 是终点（0.11.220 才刚开放 F321–F330）。这里在玩家卡里补一行常驻进度：
// `深层里程碑 3/33 · 下一站 F40 · 最深 F37`。全部在懒包内自建 DOM（插在 #endgameLine 之后），
// 首屏 0 字节；主线地图里整行隐藏，不干扰 1–100 关的信息密度。
let milestoneLine = null;
function ensureMilestoneLine() {
  if (milestoneLine && document.body.contains(milestoneLine)) return milestoneLine;
  const anchor = document.querySelector("#endgameLine");
  if (!anchor || !anchor.parentElement) return null;
  milestoneLine = document.createElement("div");
  milestoneLine.setAttribute("id", "abyssMilestoneLine");
  milestoneLine.className = "stat-row stats-line";
  anchor.after(milestoneLine);
  return milestoneLine;
}

// 移动端（≤760px）玩家卡只有 140px 高，本来就隐藏 #statsLine / #damageEstimate / 深层祝福条，
// 这一行同理不显示，避免挤出卡片；桌面端常驻。
const narrowScreen = () => window.matchMedia("(max-width: 760px)").matches;

function renderAbyssMilestone(floor) {
  const line = ensureMilestoneLine();
  if (!line) return;
  if (!floor || narrowScreen()) {
    line.classList.add("hidden");
    return;
  }
  line.classList.remove("hidden");
  const total = Math.floor(ABYSS_OPEN_MAX_FLOOR / 10);
  const best = Math.max(floor, Number(state?.abyssBest) || 0);
  const reached = Math.min(total, Math.floor(best / 10));
  // 0.11.269：把 0.11.268 只在里程碑 toast 里出现一次的「层均」搬到常驻行。
  // 不足 3 层不显示（前两层一快一慢，层均没有参考价值）。
  const floors = Number(state?.player?.abyssFloors) || 0;
  const spent = Number(state?.player?.abyssSec) || 0;
  const avg = floors >= 3 && spent ? Math.round(spent / floors) : 0;
  const pace = avg ? ` · 层均 ${paceLabel(avg)}` : "";
  // 0.11.272：历史最快（≥5 层才记录，见 recordAbyssPace）。本趟已超纪录时两者相等，仍显式写出来。
  const bestPace = Number(state?.player?.bestPaceSec) ? ` · 历史最快 ${paceLabel(state.player.bestPaceSec)}/层` : "";
  const cause = milestoneCauseText();
  const text =
    reached >= total
      ? `深层里程碑 ${total}/${total} · 已到 F${ABYSS_OPEN_MAX_FLOOR} 上限 · 最深 F${best}${pace}${bestPace}${cause}`
      : `深层里程碑 ${reached}/${total} · 下一站 F${(reached + 1) * 10} · 最深 F${best}${pace}${bestPace}${cause}`;
  if (line.textContent !== text) line.textContent = text;
}
