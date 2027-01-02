// 0.10.46：商店/强化业务从 main.js 拆出，仅在打开商店时动态加载。
// 依赖通过 ctx 注入，避免与 main.js 形成静态循环；状态用 getState() 取当前引用。
import { BASIC_MATERIAL, SKILL_UPGRADE, enhanceQuote, effectiveItemPower, ENHANCE_RULES, EQUIPMENT_SLOT_KEYS } from "./config.js";
import { stackMaterial, equipmentSlotCount, salvageReward } from "./drops.js";
import { buyShopItem, potionBulkQuote, reforgeQuote, reforgeAffix, buyMarksSetItem, MARKS_SET_ID } from "./shop.js";
import { scaleAbyssAffixValue } from "./endgame.js";
import { fmtCount } from "./util.js";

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

// 0.11.435：深层地图（abyss-*）里的补给点按 8 折供药（城镇 90 → 深层 72），
// 判定只看当前地图 id 前缀，价格口径由 shop.js 的 shopPrice / DEEP_POTION_PRICE 决定。
const inDeepShop = () => String(state?.currentMapId || "").startsWith("abyss-");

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
  if (!state) return;
  if (state.shopOpen) {
    state.shopOpen = false;
    logDebug("shop", "close");
    renderAll();
  }
  // 0.11.552：即使 shopOpen 已被其它路径置 false，只要暂停还挂在 shop 上也要回收，避免半暂停卡死。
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
  log(`<b>首领印记兑换</b>：${purchase.item.name} 已入背包（-${fmtCount(purchase.price)} 印记）。`, "loot");
  showToast(`已兑换 ${purchase.item.name}`);
  persistGame();
  renderAll();
}

// 0.11.426：一次买满生命药水（深度玩家一趟 7–10 瓶，逐瓶点太磨人）。
// 与单瓶购买共用同一套上限/金币口径（potionBulkQuote），到上限或金币不足都只给一句话，不做半买。
function buyPotionBulk(ctx) {
  bind(ctx);
  if (!state) return;
  if (!nearTown()) {
    state.shopOpen = false;
    logDebug("shop", "buyBlocked", { reason: "notInTown", goodId: "potion-bulk" });
    showToast("离开城镇后杂货商不再营业");
    syncShopPause();
    renderAll();
    return;
  }
  const cap = Number.isFinite(state.potionCap) ? state.potionCap : -1;
  const deep = inDeepShop();
  const quote = potionBulkQuote({ gold: state.player.gold, potion: state.player.potion || 0, potionCap: cap, deep });
  if (!quote.ok) {
    logInfo("shop", "buyBulkBlocked", { reason: quote.reason, gold: state.player.gold, potion: state.player.potion || 0, cap });
    showToast(quote.reason);
    return;
  }
  state.player.gold -= quote.price;
  state.player.potion = quote.potionAfter;
  const capText = cap >= 0 ? `本图 ${state.player.potion}/${cap} 瓶` : `共 ${state.player.potion} 瓶`;
  logInfo("shop", "buyBulk", { count: quote.count, price: quote.price, deep, potion: state.player.potion, goldLeft: state.player.gold });
  sfx.pickup();
  log(
    `杂货商：一次买满 <b>生命药水 ×${quote.count}</b>，花费 ${fmtCount(quote.price)} 金币${deep ? "（深层 8 折）" : ""}（${capText}）。`,
    "loot"
  );
  showToast(`生命药水 +${quote.count}（${capText}），剩余金币 ${fmtCount(state.player.gold)}`);
  persistGame();
  renderAll();
}

// 购买商品：金币扣减与写回（药水 / 材料 / 重铸卷）集中在这里，价格校验在 shop.js。
export function buyGoods(ctx, goodId) {
  bind(ctx);
  if (!state) return;
  // 0.11.426：「买满」复用同一条懒包入口（goodId = "potion-bulk"）。之所以不复用 buyGoods 的第二个参数，
  // 是因为首屏 main 只剩 560B 余量，多一个参数转发就顶穿预警线；这里分流一分钱首屏不用花。
  if (goodId === "potion-bulk") return buyPotionBulk(ctx);
  if (!nearTown()) {
    state.shopOpen = false;
    logDebug("shop", "buyBlocked", { reason: "notInTown", goodId });
    showToast("离开城镇后杂货商不再营业");
    syncShopPause();
    renderAll();
    return;
  }
  // 0.11.421：带上「当前药水数 + 本图携带上限」，让 buyShopItem 拦得住「买到上限以上白花钱」。
  // state.potionCap 在 loadMap 里按地图算一次（≥0 才有上限，-1 表示不限），这里只做类型兜底。
  const purchase = buyShopItem(goodId, {
    gold: state.player.gold,
    potion: state.player.potion || 0,
    potionCap: Number.isFinite(state.potionCap) ? state.potionCap : -1,
    deep: inDeepShop()
  });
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
      ? `生命药水 ×${fmtCount(state.player.potion)}`
      : good.effect === "scroll"
        ? `词缀重铸卷 ×${fmtCount(state.player.reforgeScroll || 0)}`
        : `黑铁矿石 ×${fmtCount((state.inventory || []).find((entry) => entry.slot === "material" && entry.name === BASIC_MATERIAL.name)?.count || 1)}`;
  logInfo("shop", "buy", { goodId, good: good.name, price: purchase.price, owned, goldLeft: state.player.gold });
  sfx.pickup();
  log(`杂货商：花费 ${fmtCount(purchase.price)} 金币购买 <b>${good.name}</b>，当前${owned}。`, "loot");
  // 0.11.422：有携带上限的图里，买完就报「已带 N/M 瓶」，玩家不用再开背包数瓶子。
  const cap = Number.isFinite(state.potionCap) ? state.potionCap : -1;
  const bought =
    good.effect === "potion" && cap >= 0
      ? `${good.name} 已购买（本图 ${state.player.potion}/${cap} 瓶），剩余金币 ${fmtCount(state.player.gold)}`
      : `${good.name} 已购买，剩余金币 ${fmtCount(state.player.gold)}`;
  showToast(bought);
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
  // 0.11.354：深层重铸的新词缀同样按层放大（与掉落同源）。
  // 不做的话：掉落按层 ×3 放大、重铸却按玩家等级滚原值 ⇒ 越深「捡的比铸的好」，重铸等于白花金币与卷轴。
  if (result.newAffix && state.abyssFloor > 0) {
    const scaled = scaleAbyssAffixValue(result.newAffix, state.abyssFloor, state.difficulty);
    if (scaled !== result.newAffix) {
      result.item = { ...result.item, affixes: result.item.affixes.map((affix) => (affix === result.newAffix ? scaled : affix)) };
      result.newAffix = scaled; // 日志 / toast / 飘字都读放大后的值，玩家看到的与实际生效一致
    }
  }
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
    `词缀重铸：<b style="color:${item.color}">${item.name}</b> ${transition}，消耗 ${fmtCount(quote.cost)} 金币与 ${fmtCount(quote.scrollNeeded)} 张词缀重铸卷。`,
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

// 0.11.232：强化与拆解从 main.js 迁到这里（首屏预算仅剩 12B，必须把低频功能移出主包）。
// 行为与迁出前逐行一致：强化骰子仍可由 e2e 注入（ctx 调用方传 rollOverride，生产为 null → Math.random）。
// 迁出后 main 只留转发（runShopUi），按钮语义、日志字段、提示文案全部不变。
export function enhanceItem(ctx, slotKey, rollOverride) {
  bind(ctx);
  if (!state) return;
  const item = state.player.equipment?.[slotKey];
  if (!item) {
    logDebug("equipment", "enhanceBlocked", { reason: "emptySlot", slot: slotKey });
    showToast("该部位没有穿戴装备");
    return;
  }
  const quote = enhanceQuote(item, state.player.gold, state.inventory || []);
  if (!quote.canEnhance) {
    logInfo("equipment", "enhanceBlocked", {
      reason: quote.reason,
      slot: slotKey,
      item: item.name,
      enhance: item.enhance || 0,
      gold: state.player.gold,
      cost: quote.cost ?? null
    });
    showToast(quote.reason);
    return;
  }
  state.player.gold -= quote.cost;
  if (quote.materialNeeded) {
    // 消耗 1 件材料：堆叠材料 count-1，count 归零时移除（0.3.0 材料堆叠后）。
    const materialIndex = (state.inventory || []).findIndex((entry) => entry.slot === "material");
    const material = state.inventory[materialIndex];
    const count = material?.count || 1;
    if (count > 1) material.count = count - 1;
    else state.inventory.splice(materialIndex, 1);
  }
  // 定值注入只在 e2e 生效；roll 一并写进日志，失败分支排查时能看出骰子点数。
  const roll = rollOverride ?? Math.random();
  const success = quote.rate >= 1 || roll < quote.rate;
  if (success) {
    item.enhance = (item.enhance || 0) + 1;
    item.blessing = 0;
    logInfo("equipment", "enhanceSuccess", {
      slot: slotKey,
      item: item.name,
      enhance: item.enhance,
      power: effectiveItemPower(item),
      cost: quote.cost,
      rate: quote.rate,
      roll: Number(roll.toFixed(3)),
      goldLeft: state.player.gold
    });
    sfx.enhanceSuccess();
    log(`强化成功：<b style="color:${item.color}">${item.name} +${item.enhance}</b>，战力 ${effectiveItemPower(item)}。`, "loot");
    showToast(`${item.name} 强化至 +${item.enhance}`);
  } else {
    const target = (item.enhance || 0) + 1;
    const tier = ENHANCE_RULES.rates.find((rule) => target >= rule.from && target <= rule.to);
    if (target >= 10) item.blessing = Math.min(100, (item.blessing || 0) + (tier?.blessingOnFail || 0));
    logInfo("equipment", "enhanceFail", {
      slot: slotKey,
      item: item.name,
      enhance: item.enhance || 0,
      target,
      rate: quote.rate,
      blessing: item.blessing || 0,
      roll: Number(roll.toFixed(3)),
      cost: quote.cost,
      goldLeft: state.player.gold
    });
    sfx.enhanceFail();
    log(
      `强化失败：${item.name} 保持 +${item.enhance || 0}${item.blessing ? `，祝福值 ${item.blessing}%` : "（不降级、不销毁）"}。`,
      "warn"
    );
    showToast(`强化失败，保持 +${item.enhance || 0}`);
  }
  persistGame();
  renderAll();
}

// 0.11.305：一键拆掉所有「比当前穿戴更弱」的装备。
// 背包格左下角已经标出每件强/弱多少（0.11.304），但逐件拆要 12 次点击 + 12 次确认。
// 两条硬规矩：①只拆严格更弱的（同战力、更强的留着）；②带套装的跳过——拆掉可能让套装失效，
// 这种决定必须玩家自己一件件做。满背包时先拆弱的腾格，是这一屏最高频的动作。
export function salvageWeakItems(ctx) {
  bind(ctx);
  if (!state) return;
  const targets = (state.inventory || []).filter((item) => {
    if (!EQUIPMENT_SLOT_KEYS.includes(item.slot) || item.setKey) return false;
    const equipped = state.player.equipment?.[item.slot];
    return effectiveItemPower(item) - (equipped ? effectiveItemPower(equipped) : 0) < 0;
  });
  if (!targets.length) {
    showToast("没有比当前穿戴更弱的装备");
    return;
  }
  let gold = 0;
  let materials = 0;
  const names = [];
  for (const item of targets) {
    names.push(item.name);
    state.inventory = state.inventory.filter((entry) => entry.id !== item.id);
    for (const reward of salvageReward(item).rewards) {
      if (reward.kind === "gold") {
        state.player.gold += reward.amount;
        gold += reward.amount;
      } else {
        state.inventory = stackMaterial(state.inventory, reward);
        materials += 1;
      }
    }
  }
  logInfo("equipment", "salvageWeak", { count: targets.length, ids: targets.map((item) => item.id), gold });
  sfx.salvage();
  log(`一键拆解 <b>${targets.length}</b> 件更弱的装备：返还 ${fmtCount(materials)} 黑铁矿石与 ${fmtCount(gold)} 金币。`, "loot");
  showToast(`${targets.length} 件更弱的装备已拆解，+${fmtCount(materials)} 黑铁矿石 · +${fmtCount(gold)} 金币`);
  persistGame();
  renderAll();
}

// 拆解背包装备（docs/03：返还 50% 基础强化材料与 10% 价值金币）。
// 材料/消耗品/货币不可拆解；返还的基础材料与掉落共用堆叠（同名合并 count）。
export function salvageItem(ctx, itemId) {
  bind(ctx);
  if (!state) return;
  const item = (state.inventory || []).find((entry) => entry.id === itemId);
  if (!item || item.slot === "material" || item.slot === "consumable" || item.slot === "currency") {
    logInfo("equipment", "salvageBlocked", { itemId, found: Boolean(item), slot: item?.slot || null });
    showToast("该物品不能拆解");
    return;
  }
  const { rewards } = salvageReward(item);
  state.inventory = state.inventory.filter((entry) => entry.id !== itemId);
  for (const reward of rewards) {
    if (reward.kind === "gold") state.player.gold += reward.amount;
    else state.inventory = stackMaterial(state.inventory, reward);
  }
  const gold = rewards.find((reward) => reward.kind === "gold")?.amount || 0;
  logInfo("equipment", "salvage", {
    itemId,
    name: item.name,
    slot: item.slot,
    power: item.power,
    gold,
    materials: rewards.filter((reward) => reward.kind !== "gold").map((reward) => reward.name)
  });
  sfx.salvage();
  log(`拆解 <b style="color:${item.color}">${item.name}</b>：返还 1 黑铁矿石与 ${fmtCount(gold)} 金币。`, "loot");
  showToast(`${item.name} 已拆解，获得基础材料与 ${fmtCount(gold)} 金币`);
  persistGame();
  renderAll();
}
