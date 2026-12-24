// 0.10.42：首屏世界绘制与 HUD 分离。
// render.js 只保留 Canvas 世界绘制与首帧所需逻辑；本模块在首帧后按需加载，
// 承担右侧面板、商店、图鉴、任务链等 DOM 渲染，避免 29KB HUD 代码挤进首帧关键路径。
// 0.11.72：删掉本轮核实的 15 处无用导入（详见 docs/20261214-*-无用导入清理-豆包.md）。
import { effectiveItemPower, PK_RULES, QUEST_REWARD } from "./config.js";
import { MAPS, MAP_ORDER, MAP_CLEAR_RULES, mapsLoaded } from "./maps-store.js";
import { campaignGrowth } from "./maps-core.js";
import {
  resolveDifficulty,
  bestiaryStats,
  setCounts,
  nextSetTier,
  abyssGrowthText,
  clearedMapCount,
  ABYSS_OPEN_MAX_FLOOR
} from "./endgame.js";
import { $, clamp, formatNumber, distance } from "./util.js";
import { keyLabel } from "./keybinds.js";
import { computeDamage } from "./combat.js";
import {
  state,
  activeMap,
  activeHero,
  mapProgress,
  playerMaxHp,
  playerDefense,
  setBonuses,
  isForwardExit,
  questStatus,
  chapterStats
} from "./runtime.js";

// 0.11.270：深层尽头文案只留一份——目标卡与右侧任务面板共用，避免同一段长句在包里出现两次。
const ABYSS_END_TEXT = `F${ABYSS_OPEN_MAX_FLOOR} 是目前最后设计的一层，没有下一层：换难度重打主线、刷深层祝福或练装备都能继续变强，后续扩层会直接从这里接上。`;

// 0.10.42：HUD 侧独立缓存，避免与 render.js 的世界绘制共享可变状态。
let skillSkeletonSignature = "";
let normalAttackSignature = "";
// 0.11.189：缓存必须带「地图是否已就绪」这一维。
// 现场（线上实测 0.11.188）：开局图鉴段先写「载入中」，地图包到位后却变成「图鉴 0/4」并且再也不变——
// 因为这份缓存在只有 4 张种子图时就被填满，之后一直返回旧数组（图鉴总数永远 4，收集率虚高到 100%）。
let allMonsterNamesCache = { ready: null, names: [] };
function allMonsterNames() {
  const ready = mapsLoaded();
  if (allMonsterNamesCache.ready !== ready) {
    allMonsterNamesCache = {
      ready,
      names: [...new Set(Object.values(MAPS).flatMap((map) => (map.monsterTypes || []).map((type) => type.name)))]
    };
  }
  return allMonsterNamesCache.names;
}

// 0.10.49：装备/背包/商店/图鉴四面板再拆一包，首帧只保留核心 HUD。
// 0.10.50：面板 chunk 首次失败自动隔 300ms 重试一次；仍失败时在对应面板显示可点击的
// 「面板加载失败，点此重试」。失败过的 URL 会被浏览器模块映射缓存，重试必须带 query 才能重新发请求。
// 0.10.51：错误按钮改成 HTML 预置 + CSS 类；HUD 只负责显隐/计数/重试，缩小 7 请求账面。
let panelModule = null;
let panelPromise = null;
let panelArmed = false;
let panelFailed = false;
let panelRetryTimer = null;
let panelRetrySeq = 0;
const pendingPanels = new Map();

// 首次走固定 chunk；重试加 query，绕开失败模块的缓存记录。
function importPanelChunk() {
  if (!panelRetrySeq) return import("./render-hud-panels.js");
  return import(`./render-hud-panels.js?panelRetry=${panelRetrySeq}`);
}

function panelLoaded(module) {
  panelModule = module;
  panelFailed = false;
  panelRetrySeq = 0;
  clearTimeout(panelRetryTimer);
  panelRetryTimer = null;
  document.body.classList.remove("panel-failed");
  for (const [name, args] of pendingPanels) module[name](...args);
  pendingPanels.clear();
  return module;
}

function startPanelLoad(retry = false) {
  if (panelModule) return Promise.resolve(panelModule);
  if (panelPromise) return panelPromise;
  if (retry) panelRetrySeq += 1;
  panelPromise = importPanelChunk()
    .then(panelLoaded)
    .catch((error) => {
      panelPromise = null;
      if (!retry) {
        // 第一次失败不打扰玩家；300ms 后自动再试一次。
        clearTimeout(panelRetryTimer);
        panelRetryTimer = setTimeout(() => {
          panelRetryTimer = null;
          startPanelLoad(true).catch(() => {});
        }, 300);
      } else {
        panelFailed = true;
        // 7 个按钮都已在 HTML 中预置；body 类统一显隐，隐藏面板里的等打开后自然可见。
        document.body.classList.add("panel-failed");
      }
      throw error;
    });
  return panelPromise;
}

function retryPanelLoad() {
  if (panelModule || panelPromise) return;
  clearTimeout(panelRetryTimer);
  panelRetryTimer = null;
  panelFailed = false;
  document.body.classList.add("panel-retrying");
  startPanelLoad(true)
    .catch(() => {})
    .finally(() => document.body.classList.remove("panel-retrying"));
}

function requestPanel(name, ...args) {
  if (panelModule) return panelModule[name](...args);
  pendingPanels.set(name, args);
  if (panelFailed) {
    if (name === "renderShopPanel" && state?.shopOpen) $("shopCard")?.classList.remove("hidden");
    return;
  }
  if (panelPromise || panelArmed || panelRetryTimer) return;
  panelArmed = true;
  const run = () => {
    panelArmed = false;
    startPanelLoad(false).catch(() => {});
  };
  const defer = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 1000 }) : setTimeout(run, 0));
  if (typeof performance !== "undefined" && performance.getEntriesByName("boot:first-frame").length) defer();
  else window.addEventListener("oneknife:first-frame", defer, { once: true });
}

// 事件委托：错误按钮随面板出现，不需要逐个绑定 click。
document.addEventListener("click", (event) => {
  if (event.target.closest?.("[data-panel-retry]")) retryPanelLoad();
});

// render.js 通过 hudModule 调用的面板入口；面板本体全部走懒加载 requestPanel。
export function renderInventory() {
  requestPanel("renderInventory");
}
export function renderTravelConfirm(pending = null) {
  requestPanel("renderTravelConfirm", pending);
}
export function renderKeybindPanel() {
  requestPanel("renderKeybindPanel");
}

const panelSignatures = new WeakMap();
export function panelChanged(keyElement, signature) {
  if (!keyElement) return true;
  if (panelSignatures.get(keyElement) === signature) return false;
  panelSignatures.set(keyElement, signature);
  return true;
}

const textCache = new WeakMap();
const htmlCache = new WeakMap();
const styleCache = new WeakMap();
const classCache = new WeakMap();

export function setText(element, text) {
  const value = String(text);
  if (textCache.get(element) === value) return;
  textCache.set(element, value);
  element.textContent = value;
}

export function setHtml(element, html) {
  if (htmlCache.get(element) === html) return;
  htmlCache.set(element, html);
  element.innerHTML = html;
}

function setStyle(element, property, value) {
  const cache = styleCache.get(element) || {};
  if (cache[property] === value) return;
  cache[property] = value;
  styleCache.set(element, cache);
  element.style[property] = value;
}

export function setClass(element, name, enabled) {
  const cache = classCache.get(element) || {};
  if (cache[name] === enabled) return;
  cache[name] = enabled;
  classCache.set(element, cache);
  element.classList.toggle(name, enabled);
}

function setClassName(element, className) {
  const cache = classCache.get(element) || {};
  if (cache.__className === className) return;
  cache.__className = className;
  classCache.set(element, cache);
  element.className = className;
}

export function renderTarget() {
  const target = state?.entities.find((entity) => entity.id === state.player.targetId && entity.alive);
  const range = activeHero().range;
  const rawDist = target ? distance(state.player, target) : null;
  const dist = rawDist === null ? null : Math.round(rawDist);
  // 0.8.67：深层清层后场上已没有敌怪，目标栏若继续写“未锁定目标 / 靠近怪物后按 X 攻击”，
  // 会把“本层已通关、按 T 深入”的下一步藏起来。这里优先切成清层态提示。
  const map = activeMap();
  const abyssCleared = Boolean(map?.abyssFloor) && mapProgress().completed;
  const nextFloor = abyssCleared ? Number(map.abyssFloor) + 1 : null;
  // 0.8.43：目标栏补“距离 / 是否在射程内”。此前只显示血条，玩家看不出为什么按 X 不掉血。
  const autoApproach = Boolean(target && state.player.autoAttackId === target.id);
  // 0.11.3：第 8 关禁门力场。只有锁定的 Boss 带 rangeWard 且距离超过阈值时才提示，
  // 让玩家能看懂“为什么同样一发火球伤害变低”，而不是暗改数值。
  const ward = target?.rangeWard || null;
  const wardActive = Boolean(ward && rawDist > ward.maxDistance);
  const wardText = wardActive ? ` · 禁门力场 -${Math.round((1 - ward.damageMult) * 100)}%` : "";
  if (
    state &&
    !panelChanged(
      $("targetText"),
      `${state.player.targetId}|${target ? Math.ceil(target.hp) : 0}|${dist}|${autoApproach ? 1 : 0}|${abyssCleared ? nextFloor : 0}|${wardActive ? 1 : 0}`
    )
  )
    return;
  const targetName = target?.elite?.title ? `${target.elite.title}·${target.name}` : target?.name;
  setText($("targetText"), abyssCleared ? "本层已通关" : target ? targetName : "未锁定目标");
  if (abyssCleared) {
    // 0.11.271：尽头层清完只写「内容尽头」，不再写「深入第 331 层」。
    setText(
      $("targetHint"),
      Number(map.abyssFloor) >= ABYSS_OPEN_MAX_FLOOR ? `F${ABYSS_OPEN_MAX_FLOOR} 内容尽头（无下一层）` : `深入第 ${nextFloor} 层（卡/按T）`
    );
    setStyle($("targetHint"), "color", "var(--teal)");
  } else if (target) {
    const inRange = dist <= range;
    setText(
      $("targetHint"),
      `${Math.max(0, Math.round(target.hp))}/${target.maxHp} · 距 ${dist} · ${inRange ? "射程内" : `超射程 ${range}`}${autoApproach && !inRange ? " · 自动接近中" : ""}${wardText}`
    );
    setStyle($("targetHint"), "color", wardActive ? "#e7b36b" : inRange ? "var(--muted)" : "#e08a72");
  } else {
    setText($("targetHint"), "靠近怪物后按 X 攻击");
    setStyle($("targetHint"), "color", "var(--muted)");
  }
}
// 0.10.52：状态图标不是首帧必需（新档无状态），真实渲染移入面板懒 chunk；
// 这里只保留代理，首帧后面板 chunk 预取完成即接管，状态出现时同步刷新。
export function renderStatusIcons() {
  requestPanel("renderStatusIcons");
}

export function renderPlayer() {
  const hero = activeHero();
  const maxResource = hero.resource;
  // 战力汇总：装备按「有效战力」计入（含强化 +15 与攻击词缀收益，docs/03），
  // 使 HUD 数值能反映强化与词缀的实际提升，而非只显示基础 power。
  const equippedPower = Object.values(state.player.equipment).reduce((sum, item) => sum + (item ? effectiveItemPower(item) : 0), 0);
  const power = hero.attack + state.player.level * 4 + equippedPower + hero.defense * 2;
  // 0.3.8 三围展示：此前玩家重铸出「防御」词缀后完全看不到收益（面板只有综合战力）。
  // - 攻击与 computeDamage 的 base 公式一致（装备战力 ×0.9），不是简单相加；
  // - 生命取 playerMaxHp()（含部位基础加成与生命词缀）；
  // - 防御取 playerDefense()（职业基础 + 防御词缀），与承伤结算同源。
  const attackStat = Math.round(hero.attack + state.player.level * 4 + equippedPower * 0.9 + setBonuses().attack);
  const hpMax = playerMaxHp();
  const hpNow = Math.max(0, Math.min(hpMax, Math.ceil(state.player.hp)));
  const defenseStat = playerDefense();
  const signature = [
    state.classId,
    power,
    attackStat,
    hpNow,
    hpMax,
    defenseStat,
    Math.ceil(state.player.resource),
    state.player.exp,
    state.player.nextExp,
    state.player.gold,
    state.player.marks,
    state.player.potion,
    // 0.8.31：技能点与技能等级进入签名，否则升级加点后按钮 Lv 与角标不刷新。
    state.player.skillPoints || 0,
    (state.player.skillLevels || []).join(","),
    state.quest.kills,
    state.quest.bossDefeated
  ].join("|");
  // 0.11.189：终局条与「通关 x/100」是地图派生的，不能挂在玩家数值签名后面。
  // 玩家站着不动时下面会提前 return，地图懒包到位后这两行会永远停在旧文案
  // （线上实测：图鉴段一直「载入中」，旧缓存时代则一直是「0/4」）。
  const clearedMapNow = clearedMapCount(state.mapProgress);
  renderEndgameLine(clearedMapNow);
  setText(
    $("statsLine"),
    `击杀 ${formatNumber(state.player.totalKills || 0)} · 死亡 ${state.player.deaths || 0} · 通关 ${clearedMapNow}/100`
  );
  if (!panelChanged($("powerText"), signature)) return;
  const avatar = $("avatar");
  // 0.4.8 头像改用职业头像贴图（0.4.4 已生成 player-{class}.webp，此前一直显示文字字形）
  avatar.innerHTML = `<img class="avatar-img" src="assets/player-${state.classId}.webp" alt="">`;
  setText($("className"), hero.name);
  // 0.11.33：职业名已由上方 eyebrow 显示；再拼「战士 · 灰烬旅人」在 390px 会把「人」挤成孤行。
  setText($("playerName"), "灰烬旅人");
  setText($("powerText"), formatNumber(power));
  // 0.8.51：显示“当前 / 最大”，并让血条随受伤实时缩短；低于 25% 变亮红。
  setText($("hpStat"), `${formatNumber(hpNow)} / ${formatNumber(hpMax)}`);
  setStyle($("hpBar"), "width", `${hpMax > 0 ? clamp((hpNow / hpMax) * 100, 0, 100) : 0}%`);
  setClass($("hpBar"), "low", hpMax > 0 && hpNow / hpMax <= 0.25);
  setText($("attackStat"), formatNumber(attackStat));
  setText($("defenseStat"), formatNumber(defenseStat));
  setText($("actionResourceName"), hero.resourceName);
  setText($("actionResourceText"), `${Math.ceil(state.player.resource)} / ${maxResource}`);
  setStyle($("actionResourceBar"), "width", `${clamp((state.player.resource / maxResource) * 100, 0, 100)}%`);
  // 0.3.2：经验条真实可升，副标题同时显示本关等级上限，避免玩家误以为「打怪永远不升级」。
  // 上限 = 主线曲线等级 + 1（终局封顶 41），与 main.js 的 currentLevelCap 保持一致。
  const clearedMaps = clearedMapCount(state.mapProgress);
  const levelCap = Math.min(41, campaignGrowth(clearedMaps).level + 1);
  setText($("expLabel"), `升级进度 · 本关最高 Lv.${levelCap}`);
  setText($("expText"), `${state.player.exp} / ${state.player.nextExp}`);
  setStyle($("expBar"), "width", `${clamp((state.player.exp / state.player.nextExp) * 100, 0, 100)}%`);
  setText($("potionKey"), keyLabel("potion"));
  // 0.4.8 金币/首领印记前加货币美术图标
  setHtml($("goldText"), `<img class="currency-ico" src="assets/currency-gold.webp" alt=""> ${formatNumber(state.player.gold)}`);
  // 0.8.16：去掉「/ 800」分母——全工程已无任何消费 800 印记的门槛，通关后段显示
  // 「2189 / 800」属误导；口径与金币一致，只显示持有量。
  setHtml($("markText"), `<img class="currency-ico" src="assets/currency-mark.webp" alt=""> ${state.player.marks}`);
  setText($("potionCount"), state.player.potion);
  // 战斗统计与罪恶值：PK 状态一眼可见（红名用红色胶囊）。
  // 0.4.2 伤害估算（P1-7）：复用 computeDamage 对「本区中位防御怪」的普攻期望（方差取 1.0），
  // 让强化 / 重铸 / 换装的攻击收益直接可读；破甲期一并提供对照。
  const defenses = activeMap()
    .monsterTypes.map((type) => type.defense)
    .sort((a, b) => a - b);
  const medianDefense = defenses[Math.floor(defenses.length / 2)] ?? 0;
  const estimate = computeDamage({
    target: { defense: medianDefense, maxHp: 1, boss: false },
    hero,
    player: state.player,
    multiplier: 1,
    kind: "普通",
    random: () => 0.5
  });
  // 满 3 层破甲：每层 -4%，合计 -12%。
  const brokenTarget = { defense: Math.round(medianDefense * 0.88), maxHp: 1, boss: false, armorBreakTimer: 1, armorBreakRatio: 0.12 };
  const brokenEstimate = computeDamage({
    target: brokenTarget,
    hero,
    player: state.player,
    multiplier: 1,
    kind: "普通",
    random: () => 0.5
  });
  setText($("damageEstimate"), `普攻期望(本区怪) ≈ ${formatNumber(estimate.damage)} · 破甲期 ≈ ${formatNumber(brokenEstimate.damage)}`);
  const sin = state.player.sin || 0;
  const sinEl = $("sinPill");
  if (sin > 0) {
    sinEl.classList.remove("hidden");
    setText(sinEl, sin >= PK_RULES.redNameThreshold ? `红名 · 罪恶 ${sin}` : `罪恶 ${sin}`);
    setClass(sinEl, "red", sin >= PK_RULES.redNameThreshold);
  } else sinEl.classList.add("hidden");
  const points = state.player.skillPoints || 0;
  // 0.11.113：技能点角标初始带 hidden 却从未被移除，`.has-points` 也没有对应样式，
  // 导致升级拿到技能点后顶栏「技能」按钮仍无任何可见提示；这里按点数同步显隐与高亮。
  $("skillBtn").classList.toggle("has-points", points > 0);
  const skillBadge = $("skillPointBadge");
  skillBadge.classList.toggle("hidden", points <= 0);
  setText(skillBadge, String(points));
  const questProgress = state.quest.completed ? 100 : (state.quest.kills / state.quest.need) * 70 + (state.quest.bossDefeated ? 30 : 0);
  setStyle($("questBar"), "width", `${questProgress}%`);
  setText($("questText"), `${state.quest.kills} / ${state.quest.need} 普通怪 · Boss ${state.quest.bossDefeated ? "已击败" : "未击败"}`);
}

// 0.6.0 P2 终局信息条：难度档 + 怪物图鉴完成度 + 当前套装进度。
export function renderEndgameLine(clearedMaps = 0) {
  const el = $("endgameLine");
  if (!el) return;
  const difficulty = resolveDifficulty(state.difficulty, clearedMaps, state.abyssBest || 0);
  // 0.11.188：地图懒包未就位时 allMonsterNames() 只有 4 张种子图的怪，图鉴总数会是「4」——
  // 和 0.11.187 图鉴面板同源的残卷问题，这里改显示「载入中」。
  const mapsReady = mapsLoaded();
  const stats = bestiaryStats(state.bestiary || {}, allMonsterNames());
  const counts = setCounts(state.player.equipment || {});
  const setEntries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  let setTextValue = "套装无";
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

export function objectiveView() {
  const map = activeMap();
  const rule = MAP_CLEAR_RULES[map.id];
  const progress = mapProgress();
  // 0.8.58：深层没有 next，不能复用主线“百图征途已通关”的终局文案。
  // 否则清完 F1 后目标卡不提示按 T，玩家会以为深层到此结束。
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  // 0.11.270：F330 清完是「内容尽头」，不是「深入第 331 层」。
  // 旧文案会让玩家反复按 T 去撞 ABYSS_OPEN_MAX_FLOOR 的封层提示，以为是自己操作错了。
  if (rule.abyss && abyssFloor >= ABYSS_OPEN_MAX_FLOOR && progress.completed)
    return {
      step: "内容尽头",
      title: `已到 F${ABYSS_OPEN_MAX_FLOOR} 内容尽头`,
      text: ABYSS_END_TEXT,
      complete: true
    };
  if (rule.abyss && abyssFloor && progress.completed)
    return {
      step: "步骤 3 / 3",
      title: `深入第 ${abyssFloor + 1} 层`,
      text:
        abyssFloor % 10 === 0
          ? `第 ${abyssFloor} 层里程碑已达成；怪物不再重生，点目标卡或按 T 继续深入。`
          : `第 ${abyssFloor} 层目标已完成；怪物不再重生，点目标卡或按 T 继续深入。`,
      complete: true
    };
  if (progress.completed && !rule.next)
    return { step: "全部完成", title: "百图征途已通关", text: "100 张地图与 100 名区域首领均已完成。", complete: true };
  if (progress.completed)
    return {
      step: "步骤 3 / 3",
      title: `前往${rule.exit}`,
      text: `点卡片上的「前往出口」（或按 T），进入下一关 ${MAPS[rule.next].name}。`,
      complete: true
    };
  if (progress.kills < progress.need)
    return {
      step: "步骤 1 / 3",
      title: "清剿区域怪物",
      text: `击败 ${progress.need} 只普通怪物，当前 ${progress.kills}/${progress.need}。`,
      complete: false
    };
  // 0.8.50：新手在首领区被周围小怪围死是真实试玩里的高频死因。
  // 打完 8/8 后把“首领身边还有几只小怪”写进目标卡，提示先清小怪或用范围技能。
  const boss = state?.entities?.find((entity) => entity.boss && entity.alive);
  const adds = boss
    ? state.entities.filter((entity) => entity.alive && !entity.boss && !entity.friendly && !entity.npc && distance(entity, boss) < 260)
        .length
    : 0;
  const text = adds
    ? `普通怪清剿已完成。首领附近还有 ${adds} 只小怪，先清小怪或用范围技能再打首领。`
    : "普通怪清剿已完成，前往首领区域完成关卡。";
  return { step: "步骤 2 / 3", title: `击败 ${rule.boss}`, text, complete: false };
}

function renderMapObjective() {
  const map = activeMap();
  const rule = MAP_CLEAR_RULES[map.id];
  const progress = mapProgress();
  const view = objectiveView();
  // 0.8.58：深层任务的标题/描述/第三项都必须走独立文案，不能把“最终结算”和
  // “击败玄烬帝尊”套到每一层。abyssFloor 同时兼容旧档里 map 自带层数的情况。
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  const isAbyss = Boolean(rule.abyss && abyssFloor);
  const signature = [
    map.id,
    progress.kills,
    progress.need,
    progress.bossDefeated,
    progress.completed,
    progress.rewardClaimed,
    view.step,
    view.text,
    view.complete,
    abyssFloor
  ].join("|");
  if (!panelChanged($("mapObjective"), signature)) return;
  setClass($("mapObjective"), "complete", view.complete);
  // 0.11.62：出口只能按 T 触发之后，触屏没有换图入口；完成态才露这个按钮。
  setClass($("travelBtn"), "hidden", !view.complete);
  setText($("mapObjectiveState"), view.step);
  setText($("mapObjectiveTitle"), view.title);
  setText($("mapObjectiveText"), map.threat ? `${view.text}（地图威胁：${map.threat.label}）` : view.text);
  // 三条勾选项拆成数组拼接，避免单行模板字符串超过 400 字符；输出 HTML 与拆分前一致。
  const killDone = progress.kills >= progress.need;
  const bossClass = progress.bossDefeated ? "done" : killDone ? "current" : "";
  const atAbyssEnd = abyssFloor >= ABYSS_OPEN_MAX_FLOOR;
  const abyssNextLabel = atAbyssEnd
    ? `F${ABYSS_OPEN_MAX_FLOOR} · 内容尽头（无下一层）`
    : abyssFloor % 10 === 0 && !progress.bossDefeated
      ? `击败回响后深入第 ${abyssFloor + 1} 层`
      : `深入第 ${abyssFloor + 1} 层（卡/按T）`;
  const exitCheck = rule.next
    ? { cls: progress.completed ? "current" : "", mark: progress.completed ? "→" : "○", label: rule.exit }
    : isAbyss
      ? { cls: progress.completed ? "current" : "", mark: progress.completed ? "→" : "○", label: abyssNextLabel }
      : { cls: progress.completed ? "done" : "", mark: progress.completed ? "✓" : "○", label: "最终结算" };
  setHtml(
    $("mapObjectiveChecks"),
    [
      `<span class="${killDone ? "done" : "current"}">${killDone ? "✓" : "○"} 普通怪 ${progress.kills}/${progress.need}</span>`,
      `<span class="${bossClass}">${progress.bossDefeated ? "✓" : "○"} ${rule.boss}</span>`,
      `<span class="${exitCheck.cls}">${exitCheck.mark} ${exitCheck.label}</span>`
    ].join("")
  );
  setText($("questTitle"), `${map.story.beatTitle} · ${map.name}`);
  setText(
    $("questDescription"),
    isAbyss
      ? `${map.story.objective}；${
          atAbyssEnd
            ? `清剿 ${progress.need} 只普通怪并击破回响即本层完成。${ABYSS_END_TEXT}`
            : `清剿 ${progress.need} 只普通怪并击破回响后，点目标卡或按 T 深入第 ${abyssFloor + 1} 层。`
        }`
      : rule.next
        ? `${map.story.objective}；完成清怪与首领目标后进入${MAPS[rule.next].name}。`
        : `${map.story.objective}；击败玄烬帝尊，结束第千次轮回。`
  );
  setText(
    $("questTag"),
    progress.completed
      ? isAbyss
        ? "本层已通关"
        : rule.next
          ? "出口已开启"
          : "已通关"
      : isAbyss && abyssFloor % 10 === 0
        ? "首领层"
        : "进行中"
  );
  setText(
    $("questReward"),
    isAbyss
      ? progress.completed
        ? "本层首通已记录 · 回响掉落已结算"
        : "深层奖励：回响掉落 · 层数越高品质越高"
      : progress.rewardClaimed
        ? "通关奖励已领取"
        : `通关奖励：${QUEST_REWARD.gold} 金币 · ${QUEST_REWARD.marks} 印记`
  );
}

function renderMapHeader() {
  const map = activeMap();
  // 区域动态：首领刷新读秒直接取实体 respawn，避免状态副本与实体脱节
  const bossEntity = state.entities.find((entity) => entity.boss);
  const progress = mapProgress();
  // 0.8.58：深层地图不属于 MAP_ORDER，不能显示“100/100 通关”（深度 100 层也未必到）。
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  const signature = [
    map.id,
    bossEntity?.alive,
    // 0.11.254：首领追击态（灰烬档 F51+ 会执行）要能驱动刷新，否则提示永远停在首次渲染。
    bossEntity?.moving ? 1 : 0,
    bossEntity && !bossEntity.alive ? Math.ceil(bossEntity.respawn) : bossEntity?.phase || 1,
    progress.completed,
    progress.siteClaimed,
    progress.resourceClaimed,
    abyssFloor
  ].join("|");
  if (!panelChanged($("mapDynamics"), signature)) return;
  setText($("mapTitle"), `${map.name} · ${map.subtitle}`);
  setText($("mapLevelRange"), `推荐 Lv.${map.levelMin}-${map.levelMax}`);
  const dangerEl = $("mapDanger");
  setText(dangerEl, map.dangerLabel);
  setClassName(dangerEl, `pill ${map.danger === "safe" ? "safe" : map.danger === "danger" || map.danger === "desolate" ? "danger" : ""}`);
  const dynamics = [];
  if (abyssFloor && progress.completed)
    dynamics.push('<span class="world-event ready"><i class="gold"></i> 本层已通关 · 首领与怪物不再重生</span>');
  else if (bossEntity && !bossEntity.alive)
    dynamics.push(
      `<span class="world-event"><i></i> 首领已击破 · ${Math.ceil(bossEntity.respawn)}s 后${abyssFloor ? "回响重生" : "刷新"}</span>`
    );
  else
    dynamics.push(
      bossEntity?.moving
        ? `<span class="world-event locked"><i></i> 首领锁定 · 追击中（本档首领比你快，转身跑不掉）· 阶段 ${bossEntity?.phase || 1}</span>`
        : `<span class="world-event"><i></i> 首领在场 · 阶段 ${bossEntity?.phase || 1}</span>`
    );
  const rule = MAP_CLEAR_RULES[map.id];
  if (abyssFloor)
    dynamics.push(
      abyssFloor >= ABYSS_OPEN_MAX_FLOOR
        ? `<span class="world-event locked"><i class="gold"></i> F${ABYSS_OPEN_MAX_FLOOR} · 内容尽头（目前最后一层）</span>`
        : `<span class="world-event ${progress.completed ? "ready" : "locked"}"><i class="gold"></i> ${
            progress.completed ? "卡/按T 深入" : "本层进行中 · 完成目标后卡/按T 深入"
          }第 ${abyssFloor + 1} 层</span>`
    );
  else if (!rule.next && progress.completed)
    dynamics.push(`<span class="world-event ready"><i class="gold"></i> 100/100 通关 · 百图征途完成</span>`);
  else if (rule.next)
    dynamics.push(
      `<span class="world-event ${progress.completed ? "ready" : "locked"}"><i class="gold"></i> ${rule.exit}${progress.completed ? `已开启 · 前往 ${MAPS[rule.next].name}` : "未开启 · 完成清怪与首领目标"}</span>`
    );
  const restCount = (map.tacticalPoints || []).filter((point) => point.kind === "rest").length;
  const cache = (map.tacticalPoints || []).find((point) => point.kind === "resource");
  const site = (map.tacticalPoints || []).find((point) => point.kind === "site");
  if (site)
    dynamics.push(
      '<span class="world-event"><i class="gold"></i> ' + (progress.siteClaimed ? site.name + "已激活" : "F " + site.name) + "</span>"
    );
  const cacheHint =
    cache && progress.resourceClaimed ? "秘藏已搜空" : cache?.route === "branch" ? "可选支路 · F 搜寻秘藏补给箱" : "F 搜寻秘藏补给箱";
  dynamics.push(`<span class="world-event"><i class="gold"></i> ${restCount} 处篝火 · ${cacheHint}</span>`);
  if (map.routePlan) {
    const plan = map.routePlan;
    const routeText =
      plan.type === "fork" || plan.type === "radial"
        ? `主路 ${plan.mainLength} · 支路 ${plan.branchLength}`
        : `${plan.summary} · ${plan.mainLength}`;
    dynamics.push(`<span class="world-event"><i></i> ${routeText} · 首领入口缓冲 ${plan.bossEntryBuffer}px</span>`);
  }
  setHtml($("mapDynamics"), dynamics.join(""));
}

// 区域导航点击使用事件委托，只在模块加载时绑定一次，避免随列表重建反复绑定监听器。
$("regionList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-map-id]");
  if (!button) return;
  const map = activeMap();
  const id = button.dataset.mapId;
  if (id === map.id) return;
  const target = MAPS[id];
  const exit = map.exits.find((e) => e.target === id);
  if (!exit) {
    showToast(`${target.name} 不相邻，需要先走到相邻地图`);
    return;
  }
  if (isForwardExit(exit) && !mapProgress().completed) {
    const progress = mapProgress();
    const rule = MAP_CLEAR_RULES[map.id];
    showToast(`尚未通关：普通怪 ${progress.kills}/${progress.need}，${rule.boss}${progress.bossDefeated ? "已击败" : "未击败"}`);
    return;
  }
  showToast(`${target.name} 在场景边缘的发光出口处，请走到出口触发切换`);
});

function renderRegion() {
  const map = activeMap();
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  // 0.8.58：深层不在 MAP_ORDER 里，idx=-1 会把“区域导航”算成第 0/100 关。
  // 这里改成只展示当前层、下一层与最深纪录，不再暴露主线 100 图的错误进度。
  if (abyssFloor) {
    const progress = mapProgress();
    const best = Math.max(abyssFloor, state.abyssBest || 0);
    const signature = ["abyss", abyssFloor, best, progress.kills, progress.need, progress.bossDefeated, progress.completed].join("|");
    if (!panelChanged($("regionList"), signature)) return;
    setText(document.querySelector(".region-tip"), `第 ${abyssFloor} 层 / 最深 ${best} 层`);
    const nextLabel =
      abyssFloor >= ABYSS_OPEN_MAX_FLOOR
        ? "已到内容尽头"
        : abyssFloor % 10 === 0 && !progress.bossDefeated
          ? "击败本层回响后解锁"
          : progress.completed
            ? "卡/按T 深入"
            : "完成目标后卡/按T";
    setHtml(
      $("regionList"),
      [
        `<div class="region-node current" aria-current="true">
          <span class="region-name">F${String(abyssFloor).padStart(2, "0")} · ${map.name}</span>
          <span class="region-level">无尽深层 · 当前层</span>
          <span class="region-danger ${map.danger === "safe" ? "safe" : "danger"}">${map.dangerLabel}</span>
          <span class="region-progress ${progress.completed ? "done" : ""}">${progress.completed ? "本层已通关" : `进行中 ${progress.kills}/${progress.need}`}</span>
        </div>`,
        `<div class="region-node">
          <span class="region-name">${
            abyssFloor >= ABYSS_OPEN_MAX_FLOOR ? "内容尽头" : `F${String(abyssFloor + 1).padStart(2, "0")} · 下一层`
          }</span>
          <span class="region-level" title="深层倍率按基础值加法，不是每层复利">深层成长·${abyssGrowthText()}</span>
          <span class="region-progress">${nextLabel}</span>
        </div>`,
        `<div class="region-node">
          <span class="region-name">最深纪录 F${String(best).padStart(2, "0")}</span>
          <span class="region-level">存档记录 · 可继续刷新</span>
          <span class="region-progress">${best >= 10 ? `每 10 层首领 · 里程碑 F${Math.floor(best / 10) * 10}` : "每 10 层为首领层"}</span>
        </div>`
      ].join("")
    );
    return;
  }
  const idx = MAP_ORDER.indexOf(map.id);
  // 0.11.192：地图懒包未就位时 MAP_ORDER 只有 4 张种子图，6 格窗口凑不满。
  // 现场（闸门实测 0.11.191）：只渲染 1 个节点（当前图），提示行却是「第 1 / 100 关」——
  // 列表残缺但数字看似正确，比空白更容易被当成真的；若当前图在懒包里还会算出「第 0 / 100 关」。
  // 与图鉴、任务链同口径：数据未就绪不渲染残卷，只写「载入中」，懒包到位后自动补齐。
  const mapsReady = mapsLoaded();
  if (!mapsReady || idx < 0) {
    const pendingSignature = `region-pending|${map.id}`;
    if (!panelChanged($("regionList"), pendingSignature)) return;
    setText(document.querySelector(".region-tip"), "区域导航载入中…");
    setHtml(
      $("regionList"),
      // 0.11.192：占位文案必须能塞进 92px 窄卡（320×568 实测：长句会折成 4 行，把区域卡撑高 29px）。
      // 结构对齐正常节点（名称 / 关卡 / 进度各一行），窄档高度与 6 格窗口一致。
      `<div class="region-node current" aria-current="true">
        <span class="region-name">${map.name}</span>
        <span class="region-level">载入中…</span>
        <span class="region-progress">稍后自动补齐</span>
      </div>`
    );
    return;
  }
  const windowSize = 6;
  const start = clamp(idx - 2, 0, MAP_ORDER.length - windowSize);
  const visibleIds = MAP_ORDER.slice(start, start + windowSize);
  const signature = `${map.id}|${visibleIds
    .map((id) => {
      const progress = mapProgress(id);
      return [id, state.player.visitedMaps[id] ? 1 : 0, progress.completed, progress.kills, progress.bossDefeated].join(".");
    })
    .join("|")}`;
  if (!panelChanged($("regionList"), signature)) return;
  const html = visibleIds
    .map((id) => {
      const i = MAP_ORDER.indexOf(id);
      const m = MAPS[id];
      const isCurrent = id === map.id;
      const isVisited = state.player.visitedMaps[id];
      const accessible = Math.abs(i - idx) <= 1;
      const progress = mapProgress(id);
      const progressLabel = progress.completed
        ? "已通关"
        : isCurrent || progress.kills > 0 || progress.bossDefeated
          ? `进行中 ${progress.kills}/${progress.need}`
          : "未开始";
      const dangerCls = m.danger === "safe" ? "safe" : m.danger === "danger" || m.danger === "desolate" ? "danger" : "";
      return `<button class="region-node ${isCurrent ? "current" : ""} ${isVisited ? "visited" : ""} ${accessible ? "accessible" : ""}" data-map-id="${id}"${isCurrent ? ' aria-current="true"' : ""} title="${m.name}：推荐 Lv.${m.levelMin}-${m.levelMax}，${m.dangerLabel}${isVisited ? "" : "（未到访）"}">
      <span class="region-name">${String(i + 1).padStart(3, "0")} · ${m.name}</span>
      <span class="region-level">第 ${m.chapter} 章 · Lv.${m.levelMin}-${m.levelMax}</span>
      <span class="region-danger ${dangerCls}">${m.dangerLabel}</span>
      <span class="region-progress ${progress.completed ? "done" : ""}">${progressLabel}</span>
    </button>`;
    })
    .join("");
  setText(document.querySelector(".region-tip"), `第 ${idx + 1} / 100 关`);
  setHtml($("regionList"), html);
}

function renderNormalAttack() {
  const hero = activeHero();
  // 签名包含当前普攻键位：改键后立即重建按钮上的按键角标。
  const signature = `${hero.name}|${keyLabel("attack")}`;
  if (normalAttackSignature === signature) return;
  normalAttackSignature = signature;
  const resourceEffect =
    state.classId === "warrior"
      ? "命中额外获得 6 怒气。"
      : state.classId === "mage"
        ? "发射火球（不耗法力，只有技能耗蓝）。"
        : "命中获得 4 符力。";
  setHtml(
    $("normalAttackBtn"),
    `<span class="attack-key">${keyLabel("attack")}</span><strong>普攻</strong><small>100% 攻击</small><span class="skill-tooltip"><b>普通攻击</b><span>对当前锁定目标造成 100% 主属性伤害。${resourceEffect}</span><em>靠近目标后可连续使用 · 可在「设置」中修改按键</em></span>`
  );
}

function renderSkills() {
  const hero = activeHero();
  // 技能槽与已实现技能分开；当前法师 6 槽全部有技能。
  // 骨架只在换职业、改技能键位、槽位容量或技能等级变化时重建，避免冷却期间重建丢焦点。
  const slotCount = Math.max(hero.skills.length, Number(hero.slotCount) || 0);
  const skillKeys = Array.from({ length: slotCount }, (_, index) => keyLabel(`skill${index + 1}`)).join("");
  // 0.8.31：技能等级必须进入骨架签名，否则升级后按钮上的 Lv 不会重新渲染。
  const skeletonSignature = `${state.classId}|${slotCount}|${skillKeys}|${(state.player.skillLevels || []).join(",")}`;
  if (skillSkeletonSignature !== skeletonSignature) {
    skillSkeletonSignature = skeletonSignature;
    setHtml(
      $("skillBar"),
      Array.from({ length: slotCount }, (_, index) => {
        const skill = hero.skills[index];
        // 空槽兜底：只有 slotCount 大于 skills.length 时才走到这里。
        if (!skill) {
          return (
            `<button class="skill-button skill-empty" data-skill="${index}" aria-label="第 ${index + 1} 槽：空槽" disabled>` +
            `<span class="skill-key">${keyLabel(`skill${index + 1}`)}</span><strong>空槽</strong><small>待开放</small>` +
            `<span class="skill-tooltip"><b>第 ${index + 1} 槽</b><span>这个技能位尚未开放。</span><em>补齐技能后自动启用</em></span>` +
            `</button>`
          );
        }
        // 拆出范围文案，避免单行模板字符串超过 400 字符；输出 HTML 与拆分前一致。
        const rangeText = skill.area ? `范围：以角色为中心 ${skill.areaLabel}` : `施法距离：${Math.round(skill.range / 30)} 格`;
        const skillLevel = state.player.skillLevels?.[index] || 0;
        return (
          `<button class="skill-button" data-skill="${index}" aria-label="${skill.name}${skillLevel ? ` Lv.${skillLevel}` : ""}">` +
          `<img class="skill-icon" src="assets/skill-${state.classId}-${index}.webp" alt="">` +
          `<span class="skill-key">${keyLabel(`skill${index + 1}`)}${skillLevel ? `·${skillLevel}` : ""}</span><strong>${skill.name}</strong><small>${skill.cost} ${hero.resourceName}</small>` +
          `<span class="skill-tooltip"><b>${skill.name} · ${skill.kind}</b><span>${skill.desc}</span><em>${rangeText} · 冷却 ${skill.cd} 秒</em></span>` +
          `<span class="cooldown"></span>` +
          `</button>`
        );
      }).join("")
    );
  }
  // 只有 6 槽时启用窄屏 3×2；战士/道士 4 槽仍是一排。
  $("skillBar").classList.toggle("six-slots", slotCount > 5);
  $("skillBar")
    .querySelectorAll("[data-skill]")
    .forEach((button) => {
      const index = Number(button.dataset.skill);
      const skill = activeHero().skills[index];
      // 空槽没有技能对象，不写冷却/资源态；按钮本身已 disabled。
      if (!skill) return;
      const remaining = state.player.cooldowns[index] || 0;
      const badge = button.querySelector(".cooldown");
      if (badge) {
        setText(badge, remaining > 0 ? String(Math.ceil(remaining)) : "");
        setStyle(badge, "display", remaining > 0 ? "grid" : "none");
      }
      // 0.3.3：资源不足时按钮变暗，玩家不必点一下才知道放不出来。
      setClass(button, "no-resource", remaining <= 0 && state.player.resource < skill.cost);
      const shouldBeDisabled = remaining > 0;
      if (button.disabled !== shouldBeDisabled) button.disabled = shouldBeDisabled;
    });
}

// 0.10.51：首领情报卡随面板懒 chunk 加载；首帧后预取，失败不影响战斗。
export function renderBoss() {
  requestPanel("renderBoss");
}

// 任务链（原型 v2，0.2.9）：两级状态机展示——当前任务卡（步骤/奖励/经验进度）
// + 当前章 10 个剧情节点三态（✓ 完成 / ◉ 当前 / ○ 未到）+ 章末承接提示。
// 状态由 questStatus / chapterStats 从 mapProgress 派生，奖励在通关时自动发放。
function renderQuestChain() {
  const map = activeMap();
  const progress = mapProgress();
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  // 0.8.58：deep 地图不属于十章任务链，chapterStats 会算出 0/0。
  // 改为展示本层击杀、回响状态和下一层入口，保证深层有明确的“当前进度”。
  if (abyssFloor) {
    const best = Math.max(abyssFloor, state.abyssBest || 0);
    const signature = ["abyss-chain", abyssFloor, best, progress.kills, progress.need, progress.bossDefeated, progress.completed].join("|");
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
              ? `卡/按T 深入第 ${abyssFloor + 1} 层`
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
    ? `通关奖励已领：${QUEST_REWARD.gold} 金币 + ${QUEST_REWARD.marks} 首领印记`
    : `通关奖励：${QUEST_REWARD.gold} 金币 + ${QUEST_REWARD.marks} 首领印记`;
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

export function renderLog() {
  const last = state.logs[state.logs.length - 1];
  if (!panelChanged($("eventLog"), `${state.logs.length}|${last?.message}`)) return;
  setHtml(
    $("eventLog"),
    state.logs
      .slice()
      .reverse()
      .map((entry) => `<div class="event-entry ${entry.type}">${entry.message}</div>`)
      .join("")
  );
}

// 0.10.42：首帧后由 render.js 调度；hudPart 1 先战斗栏，hudPart 2 再背包/商店/日志/图鉴。
export function renderHud(options = {}) {
  if (!state) return;
  if (options.only === "log") {
    renderLog();
    return;
  }
  if (options.only === "target") {
    renderTarget();
    return;
  }
  if (options.only === "player") {
    renderPlayer();
    return;
  }
  if (options.only === "inventory") {
    requestPanel("renderInventory");
    return;
  }
  if (options.only === "travel") {
    requestPanel("renderTravelConfirm", options.pending || null);
    return;
  }
  if (options.only === "keybind") {
    requestPanel("renderKeybindPanel");
    return;
  }
  const hudPart = Number(options.hudPart) || 0;
  if (hudPart === 0 || hudPart === 1) {
    renderMapHeader();
    renderMapObjective();
    renderQuestChain();
    renderRegion();
    renderPlayer();
    renderTarget();
    renderStatusIcons();
    renderNormalAttack();
    renderSkills();
  }
  if (hudPart === 0 || hudPart === 2) {
    requestPanel("renderSkillModal");
    requestPanel("renderEquipment");
    requestPanel("renderInventory");
    requestPanel("renderShopPanel");
    renderLog();
    renderBoss();
    requestPanel("renderGuide");
    requestPanel("renderBestiary");
    requestPanel("renderDifficultyModal");
  }
  setText($("coords"), `坐标 ${Math.round(state.player.x)}, ${Math.round(state.player.y)}`);
  // 0.11.63：触屏端的「拾取 / 换图」不是键位，而是画布左下的「F 交互」键与目标卡「前往出口」。
  const compactHint = window.innerWidth <= 760;
  setText(
    $("combatHint"),
    compactHint
      ? `${keyLabel("attack")} 普攻 · ${keyLabel("pickup")} 拾取 · 目标卡换图`
      : `WASD / 摇杆移动 · ${keyLabel("attack")} 普攻 · ${keyLabel("skill1")}-${keyLabel("skill5")} 技能 · ${keyLabel("pickup")} 拾取 · ${keyLabel("travel")} 换图 · 出口需先完成关卡`
  );
  setText($("skillModalTip"), `升级获得技能点；每级提高该技能倍率 +6%（原型简化，上限 10 级）。点右上角「技能」关闭。`);
  $("skillBtn").title = `技能升级（快捷键 ${keyLabel("skillUpgrade")}）`;
  $("potionBtn").title = `使用生命药水（快捷键 ${keyLabel("potion")}）`;
}
