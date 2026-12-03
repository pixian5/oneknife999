// 0.10.42：首屏世界绘制与 HUD 分离。
// render.js 只保留 Canvas 世界绘制与首帧所需逻辑；本模块在首帧后按需加载，
// 承担右侧面板、商店、图鉴、任务链等 DOM 渲染，避免 29KB HUD 代码挤进首帧关键路径。
import {
  EQUIPMENT_SLOTS,
  EQUIPMENT_SLOT_KEYS,
  effectiveItemPower,
  SKILL_UPGRADE,
  PK_RULES,
  QUEST_REWARD,
  MARKS_SET,
  MARKS_SET_PRICE
} from "./config.js";
import { monsterProfile } from "./monster-data.js";
import { MAPS, MAP_ORDER, MAP_CLEAR_RULES } from "./maps-store.js";
import { campaignGrowth } from "./maps-core.js";
import { ATTACK_SHAPES, ELITE_AFFIXES } from "./combat-data.js";
import { SKILL_FX, TACTICAL_PROP, LANDMARK_PROP } from "./assets.js";
import { resolveMonsterSpriteName, resolveBossSprite, resolveBossUiPortrait, resolveMapBackgroundName } from "./assets.js";
import {
  resolveDifficulty,
  bestiaryStats,
  setBonusTotals,
  setCounts,
  nextSetTier,
  abyssProgress,
  abyssGrowthText,
  bestiaryChapterProgress
} from "./endgame.js";
import { routePoint } from "./geometry.js";
import { $, clamp, rand, formatNumber, distance } from "./util.js";
import { KEYBIND_ACTIONS, keyLabel } from "./keybinds.js";
import { SHOP_GOODS, reforgeQuote, MARKS_SET_ID } from "./shop.js";
import { equipmentSlotCount } from "./drops.js";
import { computeDamage } from "./combat.js";
import { logDebug } from "./logger.js";
import {
  state,
  moveTarget,
  activeMap,
  activeHero,
  mapProgress,
  playerMaxHp,
  playerDefense,
  setBonuses,
  equipmentItemStats,
  previewEquipStats,
  isForwardExit,
  questStatus,
  chapterStats,
  keybindCapture,
  fx
} from "./runtime.js";
import { COMBO_RULES, resolveGuideTarget } from "./feedback.js";

// 0.10.42：HUD 侧独立缓存，避免与 render.js 的世界绘制共享可变状态。
let skillSkeletonSignature = "";
let normalAttackSignature = "";
let allMonsterNamesCache = null;
function allMonsterNames() {
  if (!allMonsterNamesCache) {
    const names = new Set();
    for (const id of MAP_ORDER) {
      for (const type of MAPS[id]?.monsterTypes || []) names.add(type.name);
    }
    allMonsterNamesCache = [...names];
  }
  return allMonsterNamesCache;
}

const panelSignatures = new WeakMap();
function panelChanged(keyElement, signature) {
  if (!keyElement) return true;
  if (panelSignatures.get(keyElement) === signature) return false;
  panelSignatures.set(keyElement, signature);
  return true;
}

const textCache = new WeakMap();
const htmlCache = new WeakMap();
const styleCache = new WeakMap();
const classCache = new WeakMap();

function setText(element, text) {
  const value = String(text);
  if (textCache.get(element) === value) return;
  textCache.set(element, value);
  element.textContent = value;
}

function setHtml(element, html) {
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

function setClass(element, name, enabled) {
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
  const dist = target ? Math.round(distance(state.player, target)) : null;
  // 0.8.67：深层清层后场上已没有敌怪，目标栏若继续写“未锁定目标 / 靠近怪物后按 X 攻击”，
  // 会把“本层已通关、按 T 深入”的下一步藏起来。这里优先切成清层态提示。
  const map = activeMap();
  const abyssCleared = Boolean(map?.abyssFloor) && mapProgress().completed;
  const nextFloor = abyssCleared ? Number(map.abyssFloor) + 1 : null;
  // 0.8.43：目标栏补“距离 / 是否在射程内”。此前只显示血条，玩家看不出为什么按 X 不掉血。
  const autoApproach = Boolean(target && state.player.autoAttackId === target.id);
  if (
    state &&
    !panelChanged(
      $("targetText"),
      `${state.player.targetId}|${target ? Math.ceil(target.hp) : 0}|${dist}|${autoApproach ? 1 : 0}|${abyssCleared ? nextFloor : 0}`
    )
  )
    return;
  const targetName = target?.elite?.title ? `${target.elite.title}·${target.name}` : target?.name;
  setText($("targetText"), abyssCleared ? "本层已通关" : target ? targetName : "未锁定目标");
  if (abyssCleared) {
    setText($("targetHint"), `按 T 深入第 ${nextFloor} 层`);
    setStyle($("targetHint"), "color", "var(--teal)");
  } else if (target) {
    const inRange = dist <= range;
    setText(
      $("targetHint"),
      `${Math.max(0, Math.round(target.hp))}/${target.maxHp} · 距 ${dist} · ${inRange ? "射程内" : `超射程 ${range}`}${autoApproach && !inRange ? " · 自动接近中" : ""}`
    );
    setStyle($("targetHint"), "color", inRange ? "var(--muted)" : "#e08a72");
  } else {
    setText($("targetHint"), "靠近怪物后按 X 攻击");
    setStyle($("targetHint"), "color", "var(--muted)");
  }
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

export function renderStatusIcons() {
  if (!state?.player) return;
  const player = state.player;
  const poison = Math.max(0, Number(player.poison) || 0);
  const slow = Math.max(0, Number(player.slowTimer) || 0);
  const stun = Math.max(0, Number(player.stunTimer) || 0);
  const blind = Math.max(0, Number(player.blindTimer) || 0);
  const hasPlayerStatus = poison > 0 || slow > 0 || stun > 0 || blind > 0;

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
  $("playerStatusStrip")?.classList.toggle("hidden", !hasPlayerStatus);

  // 破甲挂在当前目标身上，不是玩家自身状态；目标切走后立即收起。
  const target = state.entities?.find((entity) => entity.id === player.targetId && entity.alive);
  const armorBreak = Math.max(0, Number(target?.armorBreakTimer) || 0);
  $("targetStatus")?.classList.toggle("hidden", armorBreak <= 0);
  if (armorBreak > 0) setText($("statusArmorBreakCount"), `${Math.ceil(armorBreak)}s`);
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
  if (!panelChanged($("powerText"), signature)) return;
  const avatar = $("avatar");
  // 0.4.8 头像改用职业头像贴图（0.4.4 已生成 player-{class}.webp，此前一直显示文字字形）
  avatar.innerHTML = `<img class="avatar-img" src="assets/player-${state.classId}.webp" alt="">`;
  setText($("className"), hero.name);
  setText($("playerName"), `${hero.name} · 灰烬旅人`);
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
  const clearedMaps = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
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
  const cleared = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
  setText($("statsLine"), `击杀 ${formatNumber(state.player.totalKills || 0)} · 死亡 ${state.player.deaths || 0} · 通关 ${cleared}/100`);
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
  const brokenTarget = { defense: Math.round(medianDefense * 0.85), maxHp: 1, boss: false, armorBreakTimer: 1 };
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
  $("skillBtn").classList.toggle("has-points", points > 0);
  setText($("skillPointBadge"), String(points));
  const questProgress = state.quest.completed ? 100 : (state.quest.kills / state.quest.need) * 70 + (state.quest.bossDefeated ? 30 : 0);
  setStyle($("questBar"), "width", `${questProgress}%`);
  setText($("questText"), `${state.quest.kills} / ${state.quest.need} 普通怪 · Boss ${state.quest.bossDefeated ? "已击败" : "未击败"}`);
  renderEndgameLine(clearedMaps);
  // 0.8.27 图鉴称号徽章：零数值收集反馈，集齐章节授予（见 endgame.bestiaryChapterProgress）。
  const progress = bestiaryChapterProgress(collectChapterGroups(), state.bestiary || {});
  const badge = $("bestiaryBadge");
  if (badge) {
    setClass(badge, "hidden", !progress.title);
    setText(badge, progress.title);
  }
}

// 0.6.0 P2 终局信息条：难度档 + 怪物图鉴完成度 + 当前套装进度。
export function renderEndgameLine(clearedMaps = 0) {
  const el = $("endgameLine");
  if (!el) return;
  const difficulty = resolveDifficulty(state.difficulty, clearedMaps);
  const stats = bestiaryStats(state.bestiary || {}, allMonsterNames());
  const counts = setCounts(state.player.equipment || {});
  const setEntries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  let setTextValue = "套装无";
  if (setEntries.length) {
    const [topKey, pieces] = setEntries[0];
    const next = nextSetTier(pieces);
    setTextValue = `${topKey} ${pieces} 件${next ? `（再 ${next.missing} 件 → ${next.tier} 件套）` : "（满套）"}`;
  }
  const signature = `${difficulty.id}|${stats.seen}|${stats.total}|${setTextValue}`;
  if (!panelChanged(el, signature)) return;
  setText(el, `难度 ${difficulty.label} · 图鉴 ${stats.seen}/${stats.total} · ${setTextValue}`);
}

export function objectiveView() {
  const map = activeMap();
  const rule = MAP_CLEAR_RULES[map.id];
  const progress = mapProgress();
  // 0.8.58：深层没有 next，不能复用主线“百图征途已通关”的终局文案。
  // 否则清完 F1 后目标卡不提示按 T，玩家会以为深层到此结束。
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  if (rule.abyss && abyssFloor && progress.completed)
    return {
      step: "步骤 3 / 3",
      title: `按 T 深入第 ${abyssFloor + 1} 层`,
      text:
        abyssFloor % 10 === 0
          ? `第 ${abyssFloor} 层里程碑已达成；本层怪物不再重生，按 T 继续深入。`
          : `第 ${abyssFloor} 层目标已完成；本层怪物不再重生，按 T 继续深入。`,
      complete: true
    };
  if (progress.completed && !rule.next)
    return { step: "全部完成", title: "百图征途已通关", text: "100 张地图与 100 名区域首领均已完成。", complete: true };
  if (progress.completed)
    return { step: "步骤 3 / 3", title: `前往${rule.exit}`, text: `走入金色出口，进入下一关 ${MAPS[rule.next].name}。`, complete: true };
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

export function renderMapObjective() {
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
    abyssFloor
  ].join("|");
  if (!panelChanged($("mapObjective"), signature)) return;
  setClass($("mapObjective"), "complete", view.complete);
  setText($("mapObjectiveState"), view.step);
  setText($("mapObjectiveTitle"), view.title);
  setText($("mapObjectiveText"), map.threat ? `${view.text}（地图威胁：${map.threat.label}）` : view.text);
  // 三条勾选项拆成数组拼接，避免单行模板字符串超过 400 字符；输出 HTML 与拆分前一致。
  const killDone = progress.kills >= progress.need;
  const bossClass = progress.bossDefeated ? "done" : killDone ? "current" : "";
  const abyssNextLabel =
    abyssFloor % 10 === 0 && !progress.bossDefeated ? `击败回响后按 T 深入第 ${abyssFloor + 1} 层` : `按 T 深入第 ${abyssFloor + 1} 层`;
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
      ? `${map.story.objective}；清剿 ${progress.need} 只普通怪并击破回响后，按 T 深入第 ${abyssFloor + 1} 层。`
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

export function renderMapHeader() {
  const map = activeMap();
  // 区域动态：首领刷新读秒直接取实体 respawn，避免状态副本与实体脱节
  const bossEntity = state.entities.find((entity) => entity.boss);
  const progress = mapProgress();
  // 0.8.58：深层地图不属于 MAP_ORDER，不能显示“100/100 通关”（深度 100 层也未必到）。
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  const signature = [
    map.id,
    bossEntity?.alive,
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
  else dynamics.push(`<span class="world-event"><i></i> 首领在场 · 阶段 ${bossEntity?.phase || 1}</span>`);
  const rule = MAP_CLEAR_RULES[map.id];
  if (abyssFloor)
    dynamics.push(
      `<span class="world-event ${progress.completed ? "ready" : "locked"}"><i class="gold"></i> ${
        progress.completed ? "按 T 深入" : "本层进行中 · 完成目标后按 T 深入"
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
    dynamics.push(`<span class="world-event route-plan"><i></i> ${routeText} · 首领入口缓冲 ${plan.bossEntryBuffer}px</span>`);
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

export function renderRegion() {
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
      abyssFloor % 10 === 0 && !progress.bossDefeated ? "击败本层回响后解锁" : progress.completed ? "按 T 深入" : "完成本层目标后按 T 深入";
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
          <span class="region-name">F${String(abyssFloor + 1).padStart(2, "0")} · 下一层</span>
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

export function renderNormalAttack() {
  const hero = activeHero();
  // 签名包含当前普攻键位：改键后立即重建按钮上的按键角标。
  const signature = `${hero.name}|${keyLabel("attack")}`;
  if (normalAttackSignature === signature) return;
  normalAttackSignature = signature;
  const resourceEffect =
    state.classId === "warrior" ? "命中额外获得 6 怒气。" : state.classId === "mage" ? "发射炎弹并消耗 8 法力。" : "命中获得 4 符力。";
  setHtml(
    $("normalAttackBtn"),
    `<span class="attack-key">${keyLabel("attack")}</span><strong>普攻</strong><small>100% 攻击</small><span class="skill-tooltip"><b>普通攻击</b><span>对当前锁定目标造成 100% 主属性伤害。${resourceEffect}</span><em>靠近目标后可连续使用 · 可在「设置」中修改按键</em></span>`
  );
}

export function renderSkills() {
  const hero = activeHero();
  // 骨架只在换职业或改技能键位时重建；冷却角标与禁用态逐按钮更新，
  // 避免冷却期间每秒整段 innerHTML 重建导致键盘焦点丢失（可访问性回归）。
  const skillKeys = [0, 1, 2, 3].map((index) => keyLabel(`skill${index + 1}`)).join("");
  // 0.8.31：技能等级必须进入骨架签名，否则升级后按钮上的 Lv 不会重新渲染。
  const skeletonSignature = `${state.classId}|${skillKeys}|${(state.player.skillLevels || []).join(",")}`;
  if (skillSkeletonSignature !== skeletonSignature) {
    skillSkeletonSignature = skeletonSignature;
    setHtml(
      $("skillBar"),
      hero.skills
        .map((skill, index) => {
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
        })
        .join("")
    );
  }
  $("skillBar")
    .querySelectorAll("[data-skill]")
    .forEach((button) => {
      const index = Number(button.dataset.skill);
      const remaining = state.player.cooldowns[index];
      const badge = button.querySelector(".cooldown");
      if (badge) {
        setText(badge, remaining > 0 ? String(Math.ceil(remaining)) : "");
        setStyle(badge, "display", remaining > 0 ? "grid" : "none");
      }
      setClass(button, "on-cooldown", remaining > 0);
      // 0.3.3：资源不足时按钮变暗，玩家不必点一下才知道放不出来。
      const skill = activeHero().skills[index];
      setClass(button, "no-resource", remaining <= 0 && state.player.resource < skill.cost);
      const shouldBeDisabled = remaining > 0;
      if (button.disabled !== shouldBeDisabled) button.disabled = shouldBeDisabled;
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
  const signature = EQUIPMENT_SLOT_KEYS.map((slotKey) => {
    const item = state.player.equipment?.[slotKey];
    return item
      ? `${item.id}:${item.enhance || 0}:${item.blessing || 0}:${(item.affixes || []).map((affix) => `${affix.key}${affix.value}`).join("&")}`
      : "-";
  }).join("|");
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

export function renderInventory() {
  const inventory = state.inventory || [];
  // 签名含 id 与 count：材料堆叠数量变化（count）也触发背包重渲染。
  // 0.4.0：预览依赖「同部位当前穿戴」，所以已穿戴装备的词缀 / 强化也要进签名，
  // 否则换装或重铸后背包里的「装备后：旧→新」会停留在旧对比值。
  const equippedSignature = EQUIPMENT_SLOT_KEYS.map((slotKey) => {
    const item = state.player.equipment?.[slotKey];
    return item ? `${item.id}:${item.enhance || 0}:${(item.affixes || []).map((affix) => `${affix.key}${affix.value}`).join("&")}` : "-";
  }).join("|");
  const signature = `${equippedSignature}||${inventory.map((item) => `${item.id}:${item.count || 1}:${item.enhance || 0}`).join(",")}`;
  if (!panelChanged($("inventoryGrid"), signature)) return;
  // 0.8.56：材料不占装备容量，但旧渲染仍按原数组取前 12 件——12 种材料会把新装备挤到
  // 不可见的第 13 格。现在先排装备、再排材料，并把计数改为“装备 N/12 · 材料 M 种”。
  const gearSlots = equipmentSlotCount(inventory);
  const materialKinds = inventory.length - gearSlots;
  setText($("inventoryCount"), materialKinds ? `${gearSlots}/12 装 · 材料 ${materialKinds} 种` : `${gearSlots}/12`);
  const visibleEntries = [
    ...inventory.map((item, index) => ({ item, index })).filter((entry) => entry.item.slot !== "material"),
    ...inventory.map((item, index) => ({ item, index })).filter((entry) => entry.item.slot === "material")
  ].slice(0, 12);
  setHtml(
    $("inventoryGrid"),
    Array.from({ length: 12 }, (_, slotIndex) => {
      const entry = visibleEntries[slotIndex];
      if (!entry) return `<div class="inventory-slot empty" data-item-index="${slotIndex}" data-slot-index="${slotIndex}"></div>`;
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
      const title = `${item.name}${item.enhance ? ` +${item.enhance}` : ""}：${item.desc}${affixText ? `；词缀：${affixText}` : ""}；有效战力 ${powerValue}${setHint ? `\n${setHint}` : ""}${previewText ? `\n${previewText}` : ""}`;
      // 背包格图标按物品类型映射（消耗品/货币/材料用各自图，装备用部位图，左右手镯/戒指共用）
      const invIcon = equipIconKey(item.slot || "weapon");
      return `<div class="inventory-slot" data-item-index="${index}" title="${title}"><span class="quality-line" style="color:${item.color}"></span><img class="slot-icon" src="assets/equip-${invIcon}.webp" alt="">${item.enhance ? `<span class="enhance">+${item.enhance}</span>` : ""}<span class="slot-power">${powerValue}</span><button class="salvage-btn" data-salvage-id="${item.id}" title="拆解：返还 1 黑铁矿石与 10% 价值金币">拆</button></div>`;
    }).join("")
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
  setText($("shopTip"), `金币 ${formatNumber(gold)} · 词缀重铸卷 ×${scrolls} · 首领印记 ${formatNumber(marks)}（按 F 关闭）`);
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
  const marksRows = MARKS_SET.map((def) => {
    const owned = ownedMarksSlots.includes(def.slot);
    const affordable = !owned && marks >= MARKS_SET_PRICE;
    return `<div class="shop-good${affordable ? "" : " unaffordable"}"><img class="shop-good-ico" src="assets/equip-${equipIconKey(def.slot)}.webp" alt=""><div class="shop-good-info"><strong>${def.name}</strong><small>绑定过渡橙装 · ${EQUIPMENT_SLOTS[def.slot].label} · 战力 ${def.power}</small></div><button class="link-button" data-buy-marks="${def.slot}" ${affordable ? "" : "disabled"}>${owned ? "已兑换" : `${MARKS_SET_PRICE} 印记`}</button></div>`;
  }).join("");
  if (!panelChanged($("shopGoods"), `v4|${gold}|${scrolls}|${marks}|${ownedMarksSlots.join(",")}|${lockSignature}|${equipmentSignature}`))
    return;
  setHtml(
    $("shopGoods"),
    [
      ...SHOP_GOODS.map((good) => {
        const affordable = gold >= good.price;
        // 0.4.8 商品用美术图标（material 商品对应黑铁矿石图）
        const icon = good.id === "material" ? "ore" : good.id;
        return `<div class="shop-good${affordable ? "" : " unaffordable"}"><img class="shop-good-ico" src="assets/goods-${icon}.webp" alt=""><div class="shop-good-info"><strong>${good.name}</strong><small>${good.desc}</small></div><button class="link-button" data-buy="${good.id}" ${affordable ? "" : "disabled"}>${good.price} 金币</button></div>`;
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
    return `<div class="shop-reforge-row${pulse === slotKey ? " pulse" : ""}"><img class="shop-good-ico" src="assets/equip-${equipIconKey(slotKey)}.webp" alt=""><div class="shop-good-info"><strong>${EQUIPMENT_SLOTS[slotKey].label}：${item.name}${item.enhance ? ` +${item.enhance}` : ""}</strong><small>词缀 ${item.affixes?.length || 0} 条 · ${affixChips.join(" ") || "无词缀"}<br>本件贡献：攻击 +${owned.attack} · 生命 +${owned.hp} · 防御 +${owned.defense}</small></div><button class="link-button" data-reforge="${slotKey}" ${quote.canReforge ? "" : "disabled"} title="${quote.reason || `消耗 ${quote.cost} 金币 + ${quote.scrollNeeded} 张词缀重铸卷${lockActive ? "（已锁定 ×1.8）" : ""}`}">重铸 ${quote.cost} 金${lockActive ? " 🔒" : ""}</button></div>`;
  }).join("");
  setHtml($("shopReforge"), rows || `<p class="shop-empty">没有穿戴装备可重铸：先拾取并穿戴一件装备。</p>`);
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
  if (
    !panelChanged(
      $("bossAlertText"),
      `${boss.alive ? 1 : 0}|${Math.ceil(boss.alive ? (boss.hp / boss.maxHp) * 100 : boss.respawn)}|${boss.phase}`
    )
  )
    return;
  setText(
    $("bossAlertText"),
    boss.alive
      ? `${boss.name} · ${Math.ceil((boss.hp / boss.maxHp) * 100)}% 生命 · 阶段 ${boss.phase}/${activeMap().boss.phases}`
      : `已击破 · ${Math.ceil(boss.respawn)} 秒后刷新`
  );
}
// 技能升级弹窗：每行展示旧值 → 新值与升级按钮（docs/02：面板展示旧/新值）。
export function renderSkillModal() {
  const modal = $("skillModal");
  if (modal.classList.contains("hidden")) return;
  const hero = activeHero();
  const points = state.player.skillPoints || 0;
  setText($("skillModalPoints"), `可用技能点：${points}`);
  setHtml(
    $("skillModalList"),
    hero.skills
      .map((skill, index) => {
        const level = state.player.skillLevels?.[index] || 0;
        const nextMultiplier = Math.round(skill.damage * (1 + SKILL_UPGRADE.multiplierPerLevel * (level + 1)) * 100);
        const nowMultiplier = Math.round(skill.damage * (1 + SKILL_UPGRADE.multiplierPerLevel * level) * 100);
        const maxed = level >= SKILL_UPGRADE.maxLevel;
        return (
          `<div class="skill-row">` +
          `<div class="skill-row-info"><strong>${skill.name}</strong><small>Lv.${level} · 倍率 ${nowMultiplier}%${maxed ? "" : ` → ${nextMultiplier}%`}</small><span>${skill.desc}</span></div>` +
          `<button class="link-button" data-upgrade-skill="${index}" ${maxed || points < 1 ? "disabled" : ""}>${maxed ? "已满级" : "升级（1 点）"}</button>` +
          `</div>`
        );
      })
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
    const signature = ["abyss-chain", abyssFloor, best, progress.kills, progress.need, progress.bossDefeated, progress.completed].join("|");
    if (!panelChanged($("questChainList"), signature)) return;
    setText($("questChainTitle"), `无尽深层 · 第 ${abyssFloor} 层`);
    setText($("questChainTip"), `最深 ${best} 层`);
    setHtml(
      $("questChainList"),
      `<div class="quest-current">
        <div class="qc-reward">普通怪 ${progress.kills}/${progress.need} · 回响${progress.bossDefeated ? "已击破" : "未击破"} · ${
          progress.completed ? `按 T 深入第 ${abyssFloor + 1} 层` : "完成本层目标后开启下一层"
        }</div>
      </div>
      <div class="quest-chain-list">
        <span class="quest-chain-node ${progress.kills >= progress.need ? "done" : "current"}">${progress.kills >= progress.need ? "✓" : "◉"} 清剿普通怪</span>
        <span class="quest-chain-node ${progress.bossDefeated ? "done" : progress.kills >= progress.need ? "current" : ""}">${progress.bossDefeated ? "✓" : "○"} 击破回响</span>
        <span class="quest-chain-node ${progress.completed ? "current" : ""}">${progress.completed ? "◉" : "○"} 深入第 ${abyssFloor + 1} 层</span>
      </div>`
    );
    return;
  }
  const stats = chapterStats();
  const view = objectiveView();
  const signature = [
    "v2",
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
  const expText = `经验 ${state.player.exp}/${state.player.nextExp}（击杀可升级，本关上限 Lv.${Math.min(41, campaignGrowth(MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length).level + 1)}）`;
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
const GUIDE_TEXTS = {
  1: "第一步：WASD / 方向键 / 摇杆 移动，走出营地一段距离",
  2: "第二步：靠近怪物按 X 普攻（或点击怪物锁定），击败 1 只",
  3: "第三步：靠近掉落光柱拾取（消耗品自动拾取，装备按 F）"
};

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
  setText($("guideText"), GUIDE_TEXTS[step]);
}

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
    }).join("")
  );
  setText($("settingsHint"), capturing ? "等待新的按键（Esc 取消）" : "点击右侧按键后再按新键");
}

// 0.6.0 P2 怪物图鉴面板：按章节分组列出全部怪物，未击败的置灰。
// 只在弹窗打开时重建（同 renderSkillModal 的惰性策略），静止帧零成本。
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

export function renderBestiary() {
  const modal = $("bestiaryModal");
  if (!modal || modal.classList.contains("hidden")) return;
  const bestiary = state.bestiary || {};
  const cleared = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
  const chapterGroups = collectChapterGroups();
  const allNames = chapterGroups.flatMap((g) => g.names);
  const progress = bestiaryChapterProgress(chapterGroups, bestiary);
  const stats = bestiaryStats(bestiary, allNames);
  setText($("bestiaryStats"), `${stats.seen} / ${stats.total}（${Math.round(stats.ratio * 100)}%）`);
  const signature = `${stats.seen}|${stats.total}|${progress.title}|${Object.values(bestiary).reduce((a, b) => a + b, 0)}`;
  if (!panelChanged($("bestiaryList"), signature)) return;
  setHtml(
    $("bestiaryList"),
    chapterGroups
      .map((group) => {
        const entries = group.names
          .map((name) => {
            const count = bestiary[name] || 0;
            return count > 0
              ? `<div class="bestiary-entry">${name}<span class="count">×${count}</span></div>`
              : `<div class="bestiary-entry unknown">???（未收集）</div>`;
          })
          .join("");
        const per = progress.perChapter.find((p) => p.name === group.name) || { seen: 0, total: group.names.length, done: false };
        return `<div class="bestiary-chapter${per.done ? " done" : ""}"><strong>${group.name}<span class="chapter-count">${per.seen}/${per.total}${per.done ? " ✓" : ""}</span></strong><div class="bestiary-grid">${entries}</div></div>`;
      })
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
    renderInventory();
    return;
  }
  if (options.only === "travel") {
    renderTravelConfirm(options.pending || null);
    return;
  }
  if (options.only === "keybind") {
    renderKeybindPanel();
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
    renderSkillModal();
    renderEquipment();
    renderInventory();
    renderShopPanel();
    renderLog();
    renderBoss();
    renderGuide();
    renderBestiary();
  }
  setText($("coords"), `坐标 ${Math.round(state.player.x)}, ${Math.round(state.player.y)}`);
  const compactHint = window.innerWidth <= 760;
  setText(
    $("combatHint"),
    compactHint
      ? `摇杆移动 · ${keyLabel("attack")} 普攻 · ${keyLabel("skill1")}-${keyLabel("skill4")} 技能 · ${keyLabel("pickup")} 拾取`
      : `WASD / 摇杆移动 · ${keyLabel("attack")} 普攻 · ${keyLabel("skill1")}-${keyLabel("skill4")} 技能 · ${keyLabel("pickup")} 拾取 · ${keyLabel("travel")} 前往目标出口 · 前进出口需完成当前关卡`
  );
  setText(
    $("skillModalTip"),
    `升级获得技能点；每级提高该技能倍率 +6%（原型简化，上限 10 级）。按 ${keyLabel("skillUpgrade")} 或点击右上角「技能」关闭。`
  );
  $("skillBtn").title = `技能升级（快捷键 ${keyLabel("skillUpgrade")}）`;
  $("potionBtn").title = `使用生命药水（快捷键 ${keyLabel("potion")}）`;
}
