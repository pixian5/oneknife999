// 0.10.46：商店/强化业务从 main.js 拆出，仅在打开商店时动态加载。
// 依赖通过 ctx 注入，避免与 main.js 形成静态循环；状态用 getState() 取当前引用。
import { BASIC_MATERIAL, SKILL_UPGRADE } from "./config.js";
import { stackMaterial, equipmentSlotCount } from "./drops.js";
import { buyShopItem, reforgeQuote, reforgeAffix, buyMarksSetItem, MARKS_SET_ID } from "./shop.js";

// 每次调用把当前 state 与 main 注入的依赖绑定到模块级临时变量，避免 7 个函数重复解构。
let state, nearTown, showToast, renderAll, logDebug, logInfo, logWarn, log, persistGame, sfx, textAt, floatYAbovePlayer, activeHero;
let setPaused, pauseState;
function bind(ctx) {
  ({
    state,
    nearTown,
    showToast,
    renderAll,
    logDebug,
    logInfo,
    logWarn,
    log,
    persistGame,
    sfx,
    textAt,
    floatYAbovePlayer,
    activeHero,
    setPaused,
    pauseState
  } = {
    ...ctx,
    state: ctx.getState()
  });
}

// 0.11.171：商店打开时暂停世界。手机竖屏/横屏的商店都是盖住画布的浮层，
// 不暂停的话玩家在比价、重铸时会被怪贴脸打死，而且根本看不到。
// reason="shop" 在 main.js 里被列为「不弹暂停遮罩」，浮层自己就是遮罩；
// 关店（任何路径：关闭键 / F / 离开城镇）都要把暂停解掉，否则世界永远冻住。
function syncShopPause() {
  if (!state) return;
  if (state.shopOpen) {
    if (!pauseState.paused) setPaused(true, "shop");
    return;
  }
  if (pauseState.reason === "shop") setPaused(false);
}

export function toggleShop(ctx) {
  bind(ctx);
  if (!state) return;
  if (!nearTown()) {
    logDebug("shop", "blocked", { reason: "notInTown", map: state.currentMapId });
    showToast("需要回到城镇才能与杂货商交易");
    return;
  }
  state.shopOpen = !state.shopOpen;
  logInfo("shop", "toggle", { open: state.shopOpen, gold: state.player.gold });
  renderAll();
  syncShopPause();
  if (state.shopOpen) {
    showToast("杂货商：可用金币购买药水、材料与词缀重铸卷");
    // 0.11.61：手机侧栏是横向滚动的一排卡片，商店卡排在第 5 页之后——点了「商」不滚过去
    // 就等于「打开了但看不见」。等两帧让 renderShopPanel 把它 unhidden 后再滚。
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.querySelector("#shopCard")?.scrollIntoView({ block: "nearest", inline: "center" });
      })
    );
  }
}

export function closeShop(ctx) {
  bind(ctx);
  if (!state?.shopOpen) return;
  state.shopOpen = false;
  logDebug("shop", "close");
  renderAll();
  syncShopPause();
}

// 0.8.25：首领印记兑换（docs/07）——绑定过渡橙装，扣印记并入背包，与杂货商共用入城守卫。
// 「每部位限兑一次」从背包 + 穿戴里按 setId 派生，不新增存档字段（存档净化会保留 setId）。
export function buyMarksGood(ctx, slotKey) {
  bind(ctx);
  if (!state) return;
  if (!nearTown()) {
    state.shopOpen = false;
    logDebug("shop", "marksBlocked", { reason: "notInTown", slotKey });
    showToast("离开城镇后杂货商不再营业");
    renderAll();
    syncShopPause();
    return;
  }
  const ownedSlots = [...Object.values(state.player.equipment || {}), ...(state.inventory || [])]
    .filter((item) => item && item.setId === MARKS_SET_ID)
    .map((item) => item.slot);
  const purchase = buyMarksSetItem(slotKey, { marks: state.player.marks || 0, owned: ownedSlots });
  if (!purchase.ok) {
    logInfo("shop", "marksBlocked", { reason: purchase.reason, slotKey, marks: state.player.marks || 0 });
    showToast(purchase.reason);
    return;
  }
  if (equipmentSlotCount(state.inventory) >= 12) {
    logInfo("shop", "marksBlocked", { reason: "inventoryFull", slotKey });
    showToast("装备栏已满，无法兑换（材料不占格，请拆解或穿戴装备）");
    return;
  }
  state.player.marks = Math.max(0, (state.player.marks || 0) - purchase.price);
  state.inventory = [...(state.inventory || []), purchase.item];
  logInfo("shop", "marksExchange", { slot: slotKey, item: purchase.item.name, price: purchase.price, marksLeft: state.player.marks });
  log(`<b>首领印记兑换</b>：${purchase.item.name} 已入背包（-${purchase.price} 印记）。`, "loot");
  showToast(`已兑换 ${purchase.item.name}`);
  persistGame();
  renderAll();
}

// 购买商品：金币扣减与写回（药水 / 材料 / 重铸卷）集中在这里，价格校验在 shop.js。
export function buyGoods(ctx, goodId) {
  bind(ctx);
  if (!state) return;
  if (!nearTown()) {
    state.shopOpen = false;
    logDebug("shop", "buyBlocked", { reason: "notInTown", goodId });
    showToast("离开城镇后杂货商不再营业");
    renderAll();
    return;
  }
  const purchase = buyShopItem(goodId, { gold: state.player.gold });
  if (!purchase.ok) {
    logInfo("shop", "buyBlocked", { reason: purchase.reason, goodId, gold: state.player.gold });
    showToast(purchase.reason);
    return;
  }
  const good = purchase.good;
  state.player.gold -= purchase.price;
  if (good.effect === "potion") state.player.potion += 1;
  else if (good.effect === "scroll") state.player.reforgeScroll = (state.player.reforgeScroll || 0) + 1;
  else if (good.effect === "material") {
    // 与掉落共用堆叠：同名材料合并 count，不额外占背包格。
    state.inventory = stackMaterial(state.inventory || [], { ...BASIC_MATERIAL, id: `shop-${Date.now()}` });
  }
  const owned =
    good.effect === "potion"
      ? `生命药水 ×${state.player.potion}`
      : good.effect === "scroll"
        ? `词缀重铸卷 ×${state.player.reforgeScroll || 0}`
        : `黑铁矿石 ×${(state.inventory || []).find((entry) => entry.slot === "material" && entry.name === BASIC_MATERIAL.name)?.count || 1}`;
  logInfo("shop", "buy", { goodId, good: good.name, price: purchase.price, owned, goldLeft: state.player.gold });
  sfx.pickup();
  log(`杂货商：花费 ${purchase.price} 金币购买 <b>${good.name}</b>，当前${owned}。`, "loot");
  showToast(`${good.name} 已购买，剩余金币 ${state.player.gold}`);
  persistGame();
  renderAll();
}

// 词缀重铸：重掷穿戴装备的一条词缀（白板装备则新附一条），消耗 1 张重铸卷与金币。
export function reforgeEquipped(ctx, slotKey) {
  bind(ctx);
  if (!state) return;
  const item = state.player.equipment?.[slotKey];
  const lockIndex = state.reforgeLocks?.[slotKey];
  const lockActive =
    Number.isInteger(lockIndex) && lockIndex >= 0 && lockIndex < (item?.affixes?.length || 0) && (item?.affixes?.length || 0) >= 2;
  const quote = reforgeQuote(item, {
    gold: state.player.gold,
    scrolls: state.player.reforgeScroll || 0,
    lockIndex: lockActive ? lockIndex : null
  });
  if (!quote.canReforge) {
    logInfo("equipment", "reforgeBlocked", {
      reason: quote.reason,
      slot: slotKey,
      item: item?.name || null,
      gold: state.player.gold,
      scrolls: state.player.reforgeScroll || 0,
      lockActive
    });
    showToast(quote.reason);
    return;
  }
  const result = reforgeAffix(item, { level: state.player.level, random: Math.random, lockIndex: lockActive ? lockIndex : null });
  // 重铸完成后清除该部位锁定（新词缀落定，锁失去意义）。
  if (state.reforgeLocks) delete state.reforgeLocks[slotKey];
  state.player.gold -= quote.cost;
  state.player.reforgeScroll = Math.max(0, (state.player.reforgeScroll || 0) - quote.scrollNeeded);
  state.player.equipment[slotKey] = result.item;
  // 0.4.0：记录重铸部位，商店面板对应行高亮 2 秒（瞬态，不写存档）。
  state.reforgePulse = { slotKey, until: performance.now() + 2000 };
  const describe = (affix) => (affix ? `${affix.label} +${affix.value}${affix.percent ? "%" : ""}` : "无词缀");
  sfx.enhanceSuccess();
  textAt(`重铸 ${describe(result.newAffix)}`, state.player.x, floatYAbovePlayer(8), "#a88ce3", 14);
  const transition =
    result.index >= 0 ? `${describe(result.oldAffix)} → ${describe(result.newAffix)}` : `新附 ${describe(result.newAffix)}`;
  logInfo("equipment", "reforge", {
    slot: slotKey,
    item: item.name,
    index: result.index,
    oldAffix: result.oldAffix || null,
    newAffix: result.newAffix || null,
    locked: lockActive,
    cost: quote.cost,
    scrolls: quote.scrollNeeded,
    goldLeft: state.player.gold
  });
  log(
    `词缀重铸：<b style="color:${item.color}">${item.name}</b> ${transition}，消耗 ${quote.cost} 金币与 ${quote.scrollNeeded} 张词缀重铸卷。`,
    "loot"
  );
  showToast(`${item.name} 重铸完成：${transition}`);
  persistGame();
  renderAll();
}

// 0.4.2 词缀锁定切换（P1-4）：≥2 条词缀的装备可锁 1 条；再次点击同一条解锁。
export function toggleReforgeLock(ctx, slotKey, affixIndex) {
  bind(ctx);
  if (!state) return;
  const item = state.player.equipment?.[slotKey];
  if (!item || (item.affixes?.length || 0) < 2) {
    logDebug("equipment", "lockBlocked", { slot: slotKey, item: item?.name || null, affixes: item?.affixes?.length || 0 });
    showToast("至少 2 条词缀才能锁定重铸");
    return;
  }
  if (affixIndex < 0 || affixIndex >= (item.affixes?.length || 0)) return;
  state.reforgeLocks ||= {};
  if (state.reforgeLocks[slotKey] === affixIndex) delete state.reforgeLocks[slotKey];
  else state.reforgeLocks[slotKey] = affixIndex;
  const affix = item.affixes[affixIndex];
  const locked = state.reforgeLocks[slotKey] === affixIndex;
  logInfo("equipment", "reforgeLock", { slot: slotKey, item: item.name, affix: affix.label, index: affixIndex, locked });
  showToast(locked ? `已锁定「${affix.label} +${affix.value}」：重铸保留它，报价 ×1.8` : `已解锁「${affix.label}」`);
  renderAll();
}

// 技能升级（docs/02「每级提高倍率」的原型简化：每级 +6% 技能倍率，升级获得技能点）。
export function upgradeSkill(ctx, index) {
  bind(ctx);
  if (!state) return;
  const skill = activeHero().skills[index];
  if (!skill) {
    logWarn("skill", "upgradeMissing", { index, classId: state.classId });
    return;
  }
  const level = state.player.skillLevels?.[index] || 0;
  if (level >= SKILL_UPGRADE.maxLevel) {
    logInfo("skill", "upgradeBlocked", { reason: "maxLevel", skill: skill.name, level });
    showToast("该技能已达原型上限");
    return;
  }
  if ((state.player.skillPoints || 0) < 1) {
    logInfo("skill", "upgradeBlocked", { reason: "noPoints", skill: skill.name, level, points: state.player.skillPoints || 0 });
    showToast("技能点不足：升级自动获得");
    return;
  }
  state.player.skillPoints -= 1;
  state.player.skillLevels[index] = level + 1;
  logInfo("skill", "upgrade", {
    skill: skill.name,
    index,
    from: level,
    to: level + 1,
    multiplier: skill.damage * (1 + SKILL_UPGRADE.multiplierPerLevel * (level + 1)),
    pointsLeft: state.player.skillPoints
  });
  sfx.skillUp();
  persistGame();
  log(`<b>${skill.name}</b> 升至 ${level + 1} 级：技能倍率 +${Math.round(SKILL_UPGRADE.multiplierPerLevel * 100)}%。`, "loot");
  showToast(`${skill.name} Lv.${level + 1}`);
}

// 0.10.86：道士召唤形态二选一。原型允许技能面板随时切换，下一轮召唤生效。
export function setSummonRune(ctx, rune) {
  bind(ctx);
  if (!state || state.classId !== "taoist") return;
  const mode = rune === "twin" ? "twin" : "single";
  if ((state.player.runes?.summon || "single") === mode) return;
  state.player.runes = { ...(state.player.runes || {}), summon: mode };
  persistGame();
  logInfo("skill", "summonRune", { mode });
  log(
    mode === "twin"
      ? "<b>召唤形态：双弱</b>——2 只骨卫，各 22% 伤害，持续 10 秒。"
      : "<b>召唤形态：单强</b>——1 只骨卫，40% 伤害，持续 12 秒。",
    "loot"
  );
  showToast(mode === "twin" ? "召唤已切换：双弱（2 只）" : "召唤已切换：单强（1 只）");
  renderAll();
}

// 导出存档为 JSON 文件（换设备 / 备份）。
