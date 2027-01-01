// 0.11.405：面板按钮的「期望表」第二层——不只看「点了有反应」，要看「反应对不对」。
//
// 背景：`ui-click-coverage` 只能断言「点下去有 DOM 变更 / toast / 确认态」，面板也没打开它照样能过
// （0.11.403 才补上开/关断言）。但「有反应」和「做对了」差得很远：升级按钮接上了但没扣点、
// 难度切了但存档没变、改键按钮进入捕获态却吃不到按键、背包格点了却没穿上 —— 这些都算「有反应」。
//
// 本用例对 5 条最强语义链路做端到端断言（全部读 `snapshot()` 与 DOM 文本，不看截图）：
//   ① 技能升级：skillLevels[i] +1 且 skillPoints -1，面板行内 `Lv.N` 同步；
//   ② 难度切换：存档 difficulty 变成新档，面板「当前：」与顶栏按钮文案同步；
//   ③ 图鉴展开：章节 aria-expanded 翻转，条目数 0 ↔ N 真的跟着变；
//   ④ 改键：进入捕获态 → 按键 → 键位文本变成新键（再改回原键，不污染后续用例）；
//   ⑤ 穿戴：点背包强件 → 装备槽 weapon.id 变新件，旧武器回到背包；
//   ⑥ 拆解两段式：第一下只进确认态（背包件数不变），第二下才真的消失（材料 +1、金币增加）；
//   ⑦ 重铸锁定：点词缀芯片 → chip 变 locked、重铸报价 ×1.8 并带 🔒；再点解锁 → 报价回到原值；
//   ⑧ 重铸执行：给 1 张重铸卷 → 锁定首条词缀 → 点重铸 → 金币恰少锁定报价、卷 -1、被锁词缀**原样保留**、
//      词缀条数不变、锁定态在重铸后自动清除；
//   ⑨ 商店满包兑换：12 格装备全满时点「印记兑换」必须拒绝（印记不减、包不变、有 toast 提示），
//      但买材料仍应成功（材料同名堆叠，不占格）；
//   ⑩ 商店购买：买黑铁矿石「金币恰少 60 / 同堆叠 +1 / 背包格数不变」，买药水「金币恰少 72（深层 8 折）/ 药水 +1」，
//      再把金币压到 30 → 买不起的按钮必须 disabled 且点不动（钱不够不能硬买）；
//   ⑪ 祝福面板提示：深层三选一的面板盖着时（世界暂停）按 T 必须提示「先选一张深层祝福」，
//      且不许换图 —— 面板没有关闭键、Esc 也被它捕获，旧提示「点画布 / 按 Esc」两条都是死路；
//   ⑫ 深层补给点开店：stage_100 按 T 进深层 → 站进补给点按 F 开杂货商（世界暂停）→ 买一瓶药
//      「金币恰少 72（深层 8 折）/ 药水 +1」→ 再按 F 关店且世界恢复 —— 深层续航的唯一来源，此前零覆盖；
//   ⑬ 满级经验条：41 级标题「已满级 Lv.41 · 经验不再累计」，降回 40 级必须变回「升级进度」；
//   ⑭ 深层补给点首次提示：第一次进深层必须提示「站进去按 F 开杂货商补药」，并落 localStorage 标记；
//   ⑮ 残血喝药脉冲：35% 且药水 >0 时 `#potionBtn` 带 `urgent`，药水 0 或血线正常时必须去掉；
//   ⑯ 补给点提示第二段：药水 ≤2 且不在补给点时提示「站进补给点按 F 补货」，同层只念一次。
//
// 手机档：`VIEWPORT=mobile` 切 390×844（技能/难度/图鉴/穿戴/拆解照做；设置与旅行在手机 HUD 上不出现，自动跳过）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, ensureDeferredCss } = require("./game-entry.cjs");
const payload = require("../saves/mage-100-complete.json");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const MOBILE = (process.env.VIEWPORT || "desktop") === "mobile";
// 只跑部分用例（调试用）：CASES=拆解,重铸 node tests/ui-panel-expectations.cjs
const ONLY = (process.env.CASES || "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const SAVE_KEY = "oneknife999-prototype-save-v4";

// 夹具要点：
// - skillLevels 第一格改成 2（原档四格全 10 = 全满级，升级按钮全 disabled，断言会变成「没东西可点」）；
// - skillPoints 给 3，否则「技能点不足」的 disabled 分支同样点不动；
// - 背包首位插一件 power 300 的武器（当前武器 210），点击穿戴才有可观测的装备槽变化。
function makeSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  save.player.skillPoints = 3;
  save.player.skillLevels = [2, 10, 10, 10];
  // 站进灰烬村外的城里（townRect 150,950,360×300；nearTown 收 28px 内边距）：
  // 商店只认 nearTown()，按 F 才开得出来 —— 重铸锁定必须在店里点。
  save.player.x = 300;
  save.player.y = 1080;
  const clone = Object.assign(JSON.parse(JSON.stringify(save.equipment.weapon)), {
    id: "expect-strong",
    name: "期望表·长剑甲",
    power: 300,
    enhance: 3
  });
  delete clone.blessing;
  save.inventory = [clone].concat(save.inventory);
  return save;
}

const snapshot = (page) => page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot());

// 固定 sleep 在满载套件里会偶发假红（0.11.405 首跑就因此被重试）：一律改成「等到条件成立，超时再断言」。
// 轮询失败不直接抛，交给后面的 assert 报出带真实值的消息，红的时候能一眼看出是产品错还是夹具错。
const waitFor = (page, fn, arg, timeout = 4000) => page.waitForFunction(fn, arg, { timeout }).catch(() => {});
const waitSnapshot = (page, predicate, timeout = 4000) =>
  waitFor(page, (body) => Boolean(new Function("s", `return (${body})`)(window.__ONEKNIFE_E2E__.snapshot())), predicate, timeout);
const waitText = (page, selector, needle, timeout = 4000) =>
  waitFor(page, (input) => (document.querySelector(input.selector)?.innerText || "").includes(input.needle), { selector, needle }, timeout);

async function boot(browser) {
  const context = await browser.newContext({
    viewport: MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: MOBILE,
    isMobile: MOBILE,
    serviceWorkers: "block"
  });
  await context.addInitScript(({ key, seed }) => localStorage.setItem(key, JSON.stringify(seed)), { key: SAVE_KEY, seed: makeSave() });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  await enterGame(page, BASE_URL);
  await ensureDeferredCss(page);
  await page
    .waitForFunction(
      () => document.querySelectorAll(".inventory-slot").length >= 12 && document.querySelectorAll(".equipment-slot").length >= 12,
      { timeout: 20000 }
    )
    .catch(() => {});
  await page.waitForTimeout(300);
  return { context, page, pageErrors };
}

// 打开顶栏面板并等它真的可见：只 sleep 猜时间，面板懒包慢一拍就会读到上一屏。
async function openPanel(page, openerId, domId) {
  await page.locator(`#${openerId}`).click({ force: true });
  await page
    .waitForFunction(
      (id) => {
        const el = document.getElementById(id);
        return el && !el.classList.contains("hidden") && el.getBoundingClientRect().height > 4;
      },
      domId,
      { timeout: 8000 }
    )
    .catch(() => {});
  const state = await page.evaluate((id) => {
    const el = document.getElementById(id);
    if (!el) return "missing";
    if (el.classList.contains("hidden")) return "hidden";
    return el.getBoundingClientRect().height > 4 ? "open" : "zero-height";
  }, domId);
  assert.equal(state, "open", `点「${openerId}」后 #${domId} 未打开（${state}）`);
}

async function closePanel(page, domId) {
  await page.keyboard.press("Escape");
  await page.waitForFunction((id) => document.getElementById(id)?.classList.contains("hidden"), domId, { timeout: 5000 }).catch(() => {});
  const hidden = await page.evaluate((id) => Boolean(document.getElementById(id)?.classList.contains("hidden")), domId);
  assert.ok(hidden, `Esc 之后 #${domId} 还开着`);
}

// ① 技能升级：等级 +1、点数 -1、行内文案同步
// 手机档（≤760px）的侧栏是一条横向滚动长条：背包区整块在视口右侧之外（x≈1339），
// `locator.click({force:true})` 不做任何滚动，坐标落在屏外就会静默失败（0.11.406 首跑手机档就是这么红的）。
// 统一先 scrollIntoViewIfNeeded 让祖先横向条滚到位，再按真实几何点击/长按。
async function slotBox(locator, what) {
  await locator.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
  const box = await locator.boundingBox();
  assert.ok(box, `${what}没有可用几何（未滚动到视口内？）`);
  return box;
}

async function clickSlot(page, locator, what) {
  // 优先走 locator.click()：它自己会滚祖先、算命中点；手机档 `page.mouse.click(几何坐标)` 会静默点空
  // （坐标算对了但 pointer 事件没落到格子上，实测装备没换、也不报错）。失败再退回几何点击。
  const clicked = await locator
    .click({ timeout: 4000 })
    .then(() => true)
    .catch(() => false);
  if (!clicked) {
    const box = await slotBox(locator, what);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  return slotBox(locator, what).catch(() => null);
}

// 长按开详情条：必须先 hover 让指针真正停在格子上（只 move 到几何中心在手机档同样不生效）。
async function longPressSlot(page, locator, what) {
  await locator.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
  await locator.hover({ timeout: 4000 }).catch(() => {});
  const box = await slotBox(locator, what);
  await page.mouse.down();
  await page.waitForTimeout(620);
  await page.mouse.up();
  return box;
}

async function checkSkillUpgrade(page) {
  const before = await snapshot(page);
  await openPanel(page, "skillBtn", "skillModal");

  const button = page.locator('[data-upgrade-skill="0"]');
  assert.ok((await button.count()) > 0, "技能面板第一格没有升级按钮");
  assert.equal(await button.isDisabled(), false, "技能面板第一格「升级」是 disabled（夹具 skillPoints / skillLevels 没生效？）");

  const beforeLevel = before.player.skillLevels[0];
  const beforePoints = before.player.skillPoints;
  await button.click({ force: true });
  await waitSnapshot(page, `s.player.skillLevels[0] === ${beforeLevel + 1}`);
  await waitText(page, "#skillModalList", `Lv.${beforeLevel + 1}`);

  const after = await snapshot(page);
  assert.equal(after.player.skillLevels[0], beforeLevel + 1, `技能等级没有 +1（${beforeLevel} → ${after.player.skillLevels[0]}）`);
  assert.equal(after.player.skillPoints, beforePoints - 1, `技能点没有 -1（${beforePoints} → ${after.player.skillPoints}）`);
  const rowText = await page.locator("#skillModalList").innerText();
  assert.ok(rowText.includes(`Lv.${beforeLevel + 1}`), `面板行内没有刷新成 Lv.${beforeLevel + 1}`);
  await closePanel(page, "skillModal");
}

// ② 难度切换：存档 difficulty 变化 + 面板状态与顶栏按钮同步
async function checkDifficultySwitch(page) {
  const before = await snapshot(page);
  assert.equal(before.difficulty, "normal", "夹具难度应为 normal");
  await openPanel(page, "difficultyBtn", "difficultyModal");

  const button = page.locator('[data-pick-difficulty="ember"]');
  assert.ok((await button.count()) > 0, "难度面板没有「烬火」档");
  const disabled = await button.isDisabled();
  const panelText = await page.locator("#difficultyList").innerText();
  assert.equal(disabled, false, `「烬火」档是 disabled：${panelText.replace(/\n/g, " | ")}`);

  await button.click({ force: true });
  await waitSnapshot(page, `s.difficulty === "ember"`);
  await waitText(page, "#difficultyModalState", "烬火");
  const after = await snapshot(page);
  assert.equal(after.difficulty, "ember", `点「切换」后存档难度没变（${after.difficulty}）`);
  const stateText = await page.locator("#difficultyModalState").innerText();
  assert.ok(stateText.includes("烬火"), `面板「当前：」没跟上（${stateText}）`);
  await closePanel(page, "difficultyModal");
}

// ③ 图鉴：章节 aria-expanded 翻转，条目数真的跟着变（折叠是「不渲染」而不是 display:none）
async function checkBestiaryToggle(page) {
  await openPanel(page, "bestiaryBtn", "bestiaryModal");
  const head = page.locator("[data-toggle-chapter]").first();
  await head.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
  assert.ok((await head.count()) > 0, "图鉴没有章节开关（地图懒包还没加载完？）");

  const read = async () => {
    const expanded = await head.getAttribute("aria-expanded");
    const entries = await page.evaluate(
      (chapter) => {
        const headEl = document.querySelector(`[data-toggle-chapter="${chapter}"]`);
        const block = headEl?.closest(".bestiary-chapter");
        return block ? block.querySelectorAll(".bestiary-entry").length : -1;
      },
      await head.getAttribute("data-toggle-chapter")
    );
    return { expanded, entries };
  };

  const first = await read();
  const chapter = await head.getAttribute("data-toggle-chapter");
  const wantExpanded = first.expanded === "true" ? "false" : "true";
  await head.click({ force: true });
  await waitFor(
    page,
    (input) =>
      document.querySelector(`[data-toggle-chapter="${input.chapter}"]`)?.getAttribute("aria-expanded") === input.wantExpanded &&
      (() => {
        const block = document.querySelector(`[data-toggle-chapter="${input.chapter}"]`)?.closest(".bestiary-chapter");
        const count = block ? block.querySelectorAll(".bestiary-entry").length : -1;
        return input.wantExpanded === "true" ? count > 0 : count === 0;
      })(),
    { chapter, wantExpanded }
  );
  const second = await read();
  assert.notEqual(second.expanded, first.expanded, `章节 aria-expanded 没翻转（${first.expanded} → ${second.expanded}）`);
  if (first.expanded === "true") {
    assert.ok(first.entries > 0, `展开态条目数为 ${first.entries}`);
    assert.equal(second.entries, 0, `收起后条目仍是 ${second.entries} 条（应被移除）`);
  } else {
    assert.equal(first.entries, 0, `收起态条目数为 ${first.entries}（应为 0）`);
    assert.ok(second.entries > 0, `展开后条目数仍是 ${second.entries}（应有条目）`);
  }
  // 复原成打开前的折叠状态，别把后面的用例留在「全展开」上
  await head.click({ force: true });
  await page.waitForTimeout(160);
  await closePanel(page, "bestiaryModal");
}

// ④ 改键：进入捕获态 → 按键 → 键位文本变新键；再改回原键
async function checkKeybind(page) {
  await openPanel(page, "settingsBtn", "settingsModal");
  const button = page.locator('[data-keybind-action="attack"]');
  assert.ok((await button.count()) > 0, "设置面板没有普攻改键按钮");
  const original = (await button.innerText()).trim();

  await button.click({ force: true });
  await waitText(page, '[data-keybind-action="attack"]', "按任意键");
  const capturing = (await button.innerText()).trim();
  assert.ok(capturing.includes("按任意键"), `点改键后没进入捕获态（${capturing}）`);

  await page.keyboard.press("y");
  await waitText(page, '[data-keybind-action="attack"]', "Y");
  const rebound = (await button.innerText()).trim();
  assert.equal(rebound, "Y", `按 Y 之后键位文本没变成 Y（${rebound}）`);
  assert.notEqual(original, "Y", "夹具的普攻默认键不应是 Y");

  // 改回原键：键位存在存档里，留着会让后续用例按 X 打不出普攻
  await button.click({ force: true });
  await waitText(page, '[data-keybind-action="attack"]', "按任意键");
  await page.keyboard.press(original.toLowerCase());
  await waitText(page, '[data-keybind-action="attack"]', original);
  const restored = (await button.innerText()).trim();
  assert.equal(restored, original, `改回原键失败（${restored} ≠ ${original}）`);
  await closePanel(page, "settingsModal");
}

// ⑤ 穿戴：点背包强件 → 装备槽换成新件、背包件数 -1
async function checkEquip(page) {
  const before = await snapshot(page);
  assert.notEqual(before.equipmentIds.weapon, "expect-strong", "夹具里武器本来就已经是 expect-strong，测不出穿戴");
  // 记下当前武器名：换装成功后它会回到背包（件数净变化是 0，不能用 inventoryCount 断言）。
  const oldName = await page.evaluate(() => document.querySelector('.equipment-slot[data-equip-slot="weapon"]')?.title || "");

  const slot = page.locator('.inventory-slot[data-item-index="0"]');
  assert.ok((await slot.count()) > 0, "背包第一格不存在");
  await clickSlot(page, slot, "背包第一格");
  await waitSnapshot(page, 's.equipmentIds.weapon === "expect-strong"');

  const after = await snapshot(page);
  assert.equal(after.equipmentIds.weapon, "expect-strong", `点背包强件后没穿上（weapon=${after.equipmentIds.weapon}）`);
  // 换下来的旧武器必须回到背包，否则「点一下就吞掉一件」属于静默丢装备。
  const backInBag = await page.evaluate((name) => {
    if (!name) return "skip";
    return [...document.querySelectorAll(".inventory-slot")].some((el) => (el.getAttribute("title") || "").includes(name)) ? "yes" : "no";
  }, oldName.split("：")[0]);
  if (backInBag !== "skip") assert.equal(backInBag, "yes", "换下来的旧武器没回到背包（静默丢装备）");
}

// ⑥ 拆解两段式：长按背包格开详情条 → 点「拆解」只进确认态 → 再点才真的拆掉
async function checkSalvageTwoStage(page) {
  // 拆「背包第一格」：此时它可能是换下来的旧武器（穿戴用例之后），也可能是夹具强件，都属装备可拆。
  const before = await snapshot(page);
  // 只挑「有拆按钮」的格子（=装备）；材料格长按时详情条会把拆解按钮收起来。
  const slot = page.locator(".inventory-slot:has(.salvage-btn)").first();
  assert.ok((await slot.count()) > 0, "背包里没有可拆解的装备格");

  // 长按 480ms 打开底部详情条（与真人操作一致；直接点会去穿戴）。
  // 背包会往下溢出视口，必须先滚进视野，否则 mouse 坐标落在视口外，pointerdown 根本不触发。
  await longPressSlot(page, slot, "可拆解装备格");
  await waitFor(page, () => document.getElementById("itemSheet")?.style.display === "flex", null, 5000);
  const sheetOpen = await page.evaluate(() => document.getElementById("itemSheet")?.style.display === "flex");
  assert.ok(sheetOpen, "长按背包格没有打开底部详情条");

  const salvage = page.locator("#itemSheetSalvage");
  assert.ok((await salvage.count()) > 0, "详情条没有拆解按钮");
  const idleLabel = (await salvage.innerText()).trim();
  assert.ok(idleLabel.includes("拆解"), `拆解按钮初始文案异常（${idleLabel}）`);

  await salvage.click({ force: true });
  await waitText(page, "#itemSheetSalvage", "确认");
  const armedLabel = (await salvage.innerText()).trim();
  assert.ok(armedLabel.includes("确认"), `第一下没有进入确认态（${armedLabel}）`);
  const midSnapshot = await snapshot(page);
  assert.equal(
    midSnapshot.inventoryCount,
    before.inventoryCount,
    `第一下就把装备拆掉了（件数 ${before.inventoryCount} → ${midSnapshot.inventoryCount}）`
  );

  await salvage.click({ force: true });
  await waitSnapshot(page, `s.inventoryCount === ${before.inventoryCount - 1}`);
  const after = await snapshot(page);
  assert.equal(after.inventoryCount, before.inventoryCount - 1, `第二下没拆掉（件数 ${before.inventoryCount} → ${after.inventoryCount}）`);
  assert.ok(after.materialKinds >= before.materialKinds, "拆解后材料种类反而减少");
  assert.ok(after.player.gold > before.player.gold, `拆解没返还金币（${before.player.gold} → ${after.player.gold}）`);
}

// 读重铸按钮上的报价（「xxx 金」）。重铸行是重绘出来的，刚开店时可能还没写文案，
// 所以轮询到读到正数为止；超时仍读不到返回 NaN，交给调用方断言报错。
async function readReforgeCost(page, timeout = 5000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const text = await page
      .locator('button[data-reforge="weapon"]')
      .innerText()
      .catch(() => "");
    const match = String(text).match(/(\d[\d,]*)\s*金/);
    const cost = match ? Number(match[1].replace(/,/g, "")) : NaN;
    if (Number.isFinite(cost) && cost > 0) return cost;
    if (Date.now() >= deadline) return cost;
    await page.waitForTimeout(120);
  }
}

// ⑦ 重铸锁定：芯片锁定 → 报价 ×1.8 且带 🔒；解锁 → 报价回到原值
async function checkReforgeLock(page) {
  // 商店只认 nearTown()（夹具已把玩家放进城里）；F = 拾取 / 交互，城里按 F 开商店
  await page.keyboard.press("f");
  await waitFor(page, () => !document.getElementById("shopCard")?.classList.contains("hidden"), null, 6000);
  const shopOpen = await page.evaluate(() => !document.getElementById("shopCard")?.classList.contains("hidden"));
  assert.ok(shopOpen, "按 F 没能开出商店（玩家不在城里 / 商店卡被隐藏）");

  const chip = page.locator('[data-reforge-lock="weapon:0"]');
  await chip.waitFor({ state: "visible", timeout: 6000 }).catch(() => {});
  assert.ok((await chip.count()) > 0, "重铸行没有词缀锁定芯片（武器词缀 < 2 条？）");

  // 报价文案由重绘写入：商店刚开出时重铸行还没画完，直接读会拿到 NaN（偶发假红）。
  // 改成「读到正数为止，最多等 timeout」，仍读不出来才判失败。
  const costOf = (timeout = 5000) => readReforgeCost(page, timeout);
  const baseCost = await costOf();
  assert.ok(Number.isFinite(baseCost) && baseCost > 0, `重铸报价读不出来（${baseCost}）`);

  await chip.click({ force: true });
  await waitFor(page, () => document.querySelector('[data-reforge-lock="weapon:0"]')?.classList.contains("locked"), null, 4000);
  const locked = await page.evaluate(() => document.querySelector('[data-reforge-lock="weapon:0"]')?.classList.contains("locked"));
  assert.equal(locked, true, "点芯片后没有变成锁定态");
  const lockedCost = await costOf();
  assert.ok(lockedCost > baseCost, `锁定后报价没变贵（${baseCost} → ${lockedCost}）`);
  const lockedText = await page.locator('button[data-reforge="weapon"]').innerText();
  assert.ok(lockedText.includes("🔒"), `锁定后按钮没有 🔒 标记（${lockedText}）`);

  // 解锁：报价必须回到原值（否则「能锁不能解」会让玩家白花 1.8 倍）
  await chip.click({ force: true });
  await waitFor(
    page,
    (base) => {
      const text = document.querySelector('button[data-reforge="weapon"]')?.innerText || "";
      const match = text.match(/(\d[\d,]*)\s*金/);
      const cost = match ? Number(match[1].replace(/,/g, "")) : NaN;
      return cost === base && !document.querySelector('[data-reforge-lock="weapon:0"]')?.classList.contains("locked");
    },
    baseCost,
    4000
  );
  const unlockedCost = await costOf();
  assert.equal(unlockedCost, baseCost, `解锁后报价没回到原值（${baseCost} → ${unlockedCost}）`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
}

// 商店只认 nearTown()：按 F 开店（夹具已把玩家放进 ash_outskirts 的 townRect）。
// toast 是队列（每条 1.8s + 200ms，最多积压 5 条）：前一个用例连买多次会留下长队列，
// 直接读 #toast 会读到"上一条还没播完"的旧文案，误判成"点击没反应"。
// 所以断言 toast 文案前必须先等队列把当前这条播完（show 类消失）。
async function waitToastIdle(page, timeout = 14000) {
  // 两条提示之间会有 200ms 的「show 类移除」空档，只看一眼会假判空闲；
  // 要求连续 500ms 都没有 show 才认为队列排空。
  const start = Date.now();
  let idleSince = 0;
  while (Date.now() - start < timeout) {
    const idle = await page.evaluate(() => !document.getElementById("toast")?.classList.contains("show"));
    if (idle) {
      if (!idleSince) idleSince = Date.now();
      if (Date.now() - idleSince >= 500) return;
    } else idleSince = 0;
    await page.waitForTimeout(100);
  }
  throw new Error(`toast 队列 ${timeout}ms 内没有排空`);
}

// 商店按钮偶发「点空」：`renderAll` 会把 #shopGoods / #shopReforge 的节点整段换掉，
// 点击若正好落在替换瞬间，事件会派发到已脱离文档的旧节点——状态一点没变（不是产品错）。
// 这里只做「钱没动就补点一次」；只要金币变了就立刻停手，金额对不对仍交给后面的精确断言，不会掩盖错价。
async function clickShopSpend(page, click, beforeGold, timeout = 1500) {
  for (let i = 0; i < 2; i += 1) {
    await click();
    const moved = await page
      .waitForFunction((gold) => window.__ONEKNIFE_E2E__.snapshot().player.gold < gold, beforeGold, { timeout })
      .then(() => true)
      .catch(() => false);
    if (moved) return;
  }
}

async function openShop(page) {
  await page.keyboard.press("f");
  await waitFor(page, () => !document.getElementById("shopCard")?.classList.contains("hidden"), null, 6000);
  const open = await page.evaluate(() => !document.getElementById("shopCard")?.classList.contains("hidden"));
  assert.ok(open, "按 F 没能开出商店（玩家不在城里 / 商店卡被隐藏）");
}

// ⑧ 重铸真正执行一遍：锁定首条词缀后重铸，锁的那条必须原样保留、卷与金币按报价消耗
async function checkReforgeRun(page) {
  await openShop(page);
  // 给 1 张重铸卷（夹具 reforgeScroll=0，其他用例只验过报价、从未真的重铸）
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    api.testApi.state().player.reforgeScroll = 1;
    api.testApi.renderAll();
  });
  const readAffixes = () =>
    page.evaluate(() => {
      const text = document.querySelector('.equipment-slot[data-equip-slot="weapon"]')?.title || "";
      const match = text.match(/词缀：([^；]+)/);
      return match ? match[1].split("、") : [];
    });
  const beforeAffixes = await readAffixes();
  assert.ok(beforeAffixes.length >= 2, `夹具武器词缀不足 2 条（${beforeAffixes.join("/")}），无法测锁定重铸`);

  const chip = page.locator('[data-reforge-lock="weapon:0"]');
  await chip.waitFor({ state: "visible", timeout: 6000 }).catch(() => {});
  assert.ok((await chip.count()) > 0, "重铸行没有词缀锁定芯片");
  if (!(await chip.evaluate((el) => el.classList.contains("locked")).catch(() => false))) {
    await chip.click({ force: true });
  }
  await waitFor(page, () => document.querySelector('[data-reforge-lock="weapon:0"]')?.classList.contains("locked"), null, 4000);
  const costOf = (timeout = 5000) => readReforgeCost(page, timeout);
  const lockedCost = await costOf();
  const before = await snapshot(page);
  assert.ok(Number.isFinite(lockedCost) && lockedCost > 0, `锁定报价读不出来（${lockedCost}）`);

  await page.locator('button[data-reforge="weapon"]').click({ force: true });
  await waitSnapshot(page, `s.player.gold === ${before.player.gold - lockedCost}`);
  const after = await snapshot(page);
  assert.equal(
    after.player.gold,
    before.player.gold - lockedCost,
    `重铸金币没有恰好 -锁定报价 ${lockedCost}（${before.player.gold} → ${after.player.gold}）`
  );

  const scrollsLeft = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.reforgeScroll || 0);
  assert.equal(scrollsLeft, 0, `重铸没消耗卷轴（剩 ${scrollsLeft} 张）`);
  const afterAffixes = await readAffixes();
  assert.equal(afterAffixes.length, beforeAffixes.length, `重铸后词缀条数变了（${beforeAffixes.length} → ${afterAffixes.length}）`);
  assert.equal(afterAffixes[0], beforeAffixes[0], `锁定词缀被重掷了（${beforeAffixes[0]} → ${afterAffixes[0]}）`);
  const stillLocked = await page.evaluate(() => document.querySelector('[data-reforge-lock="weapon:0"]')?.classList.contains("locked"));
  assert.equal(stillLocked, false, "重铸完成后锁定态没有清除（新词缀已落定，锁会误导下一次报价）");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(160);
}

// ⑨ 商店购买：逐件精确核对「扣钱」与「到货」，并守住「买不起点不动」
async function checkShopBuy(page) {
  await openShop(page);
  const before = await snapshot(page);
  const beforeBag = await page.evaluate(() => {
    const slots = [...document.querySelectorAll(".inventory-slot[data-item-index]")];
    const ore = slots.find((el) => (el.getAttribute("title") || "").includes("黑铁矿石"));
    const m = (ore?.getAttribute("title") || "").match(/持有\s*×\s*(\d+)/);
    return { slots: slots.length, ore: m ? Number(m[1]) : 0 };
  });
  assert.ok(beforeBag.ore >= 1, `夹具背包里没有黑铁矿石堆叠（${JSON.stringify(beforeBag)}），无法验证合并`);

  // —— 买材料：价格与文案同源，读按钮上的真实价签，不写死 60 ——
  const oreBtn = page.locator('#shopGoods [data-buy="material"]').first();
  const oreLabel = (await oreBtn.innerText()).trim();
  const orePrice = Number((oreLabel.match(/(\d+)\s*金币/) || [])[1]);
  assert.ok(Number.isFinite(orePrice) && orePrice > 0, `材料价签读不出来（${oreLabel}）`);

  await clickShopSpend(page, () => oreBtn.click({ force: true }), before.player.gold);
  await waitSnapshot(page, `s.player.gold === ${before.player.gold - orePrice}`);
  const afterOre = await snapshot(page);
  assert.equal(
    afterOre.player.gold,
    before.player.gold - orePrice,
    `买材料金币没有恰好 -${orePrice}（${before.player.gold} → ${afterOre.player.gold}）`
  );

  const afterBag = await page.evaluate(() => {
    const slots = [...document.querySelectorAll(".inventory-slot[data-item-index]")];
    const ore = slots.find((el) => (el.getAttribute("title") || "").includes("黑铁矿石"));
    const m = (ore?.getAttribute("title") || "").match(/持有\s*×\s*(\d+)/);
    return { slots: slots.length, ore: m ? Number(m[1]) : 0 };
  });
  assert.equal(afterBag.slots, beforeBag.slots, `买材料多占了背包格（${beforeBag.slots} → ${afterBag.slots}，应同名堆叠）`);
  assert.equal(afterBag.ore, beforeBag.ore + 1, `买材料没有 +1 堆叠（${beforeBag.ore} → ${afterBag.ore}）`);

  // —— 买药水：金币恰少价签值，药水恰 +1 ——
  const potionBtn = page.locator('#shopGoods [data-buy="potion"]').first();
  const potionPrice = Number(((await potionBtn.innerText()).trim().match(/(\d+)\s*金币/) || [])[1]);
  const mid = await snapshot(page);
  await clickShopSpend(page, () => potionBtn.click({ force: true }), mid.player.gold);
  await waitSnapshot(page, `s.player.potion === ${mid.player.potion + 1}`);
  const afterPotion = await snapshot(page);
  assert.equal(afterPotion.player.potion, mid.player.potion + 1, `买药水没加药（${mid.player.potion} → ${afterPotion.player.potion}）`);
  assert.equal(
    afterPotion.player.gold,
    mid.player.gold - potionPrice,
    `买药水金币没有恰好 -${potionPrice}（${mid.player.gold} → ${afterPotion.player.gold}）`
  );

  // —— 买不起：把金币压到 30（低于药水价 72/90），按钮必须 disabled 且点了不掉药也不扣钱 ——
  const restoreGold = afterPotion.player.gold;
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    api.testApi.state().player.gold = 30;
    api.testApi.renderAll();
  });
  await waitSnapshot(page, "s.player.gold === 30");
  const poorBtn = page.locator('#shopGoods [data-buy="potion"]').first();
  assert.equal(await poorBtn.isDisabled(), true, "金币 30 时药水按钮还是可点（应 disabled）");
  await poorBtn.click({ force: true }).catch(() => {});
  await page.waitForTimeout(160);
  const poor = await snapshot(page);
  assert.equal(poor.player.gold, 30, `买不起仍扣了钱（30 → ${poor.player.gold}）`);
  assert.equal(poor.player.potion, afterPotion.player.potion, `买不起仍给了药（${afterPotion.player.potion} → ${poor.player.potion}）`);

  // 还原金币，避免污染后续用例（存档键一致，后面的重铸要读到足够余额）
  await page.evaluate((gold) => {
    const api = window.__ONEKNIFE_E2E__;
    api.testApi.state().player.gold = gold;
    api.testApi.renderAll();
  }, restoreGold);
  await waitSnapshot(page, `s.player.gold === ${restoreGold}`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(160);
}

// ⑨ 满包边界：12 格装备时印记兑换必须拒绝，买材料仍必须成功
async function checkShopFullBag(page) {
  // 先把背包塞满 12 件装备（印记兑换只认「装备格」，材料不占格）
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.marks = 900; // 800 印记才能「买得起」，否则按钮 disabled，测不到拒绝分支
    // 「已兑换」是按 setId 派生的（装备或背包里存在同 setId 的件即算已买）：100 图夹具身上就穿着整套，
    // 不摘掉 setId 按钮永远是「已兑换」disabled，满包拒绝分支根本走不到。
    for (const item of Object.values(st.player.equipment || {})) if (item) delete item.setId;
    const filler = [];
    for (let i = 0; i < 12; i += 1) {
      filler.push({
        id: `fullbag-${i}`,
        slot: i % 2 ? "helmet" : "weapon",
        name: `满包垫片 ${i}`,
        quality: "white",
        color: "#cdd6d5",
        power: 10,
        desc: "用例垫片"
      });
    }
    st.inventory = filler;
    api.testApi.renderAll();
  });
  await waitSnapshot(page, "s.inventoryCount >= 12");
  await openShop(page);

  const marksBtn = page.locator('[data-buy-marks="weapon"]').first();
  assert.ok((await marksBtn.count()) > 0, "商店没有印记兑换行");
  if (await marksBtn.isDisabled()) throw new Error("印记兑换按钮仍 disabled：夹具印记没抬到 800 以上");
  const marksBefore = (await snapshot(page)).player.marks;
  await waitToastIdle(page); // 队列空闲再点，否则读到的还是上一条旧提示
  await marksBtn.click({ force: true });
  await waitText(page, "#toast", "装备栏已满", 8000);
  const toastText = await page.evaluate(() => document.getElementById("toast")?.innerText || "");
  assert.ok(toastText.includes("装备栏已满"), `满包兑换没有提示（toast：${toastText}）`);
  const afterMarks = await snapshot(page);
  assert.equal(afterMarks.player.marks, marksBefore, `满包兑换把印记扣了（${marksBefore} → ${afterMarks.player.marks}）`);
  assert.equal(afterMarks.inventoryCount, 12, `满包兑换后背包格数变了（${afterMarks.inventoryCount}）`);

  // 同一时刻买材料必须仍然成功：材料同名堆叠，不占装备格
  const oreBtn = page.locator('#shopGoods [data-buy="material"]').first();
  const orePrice = Number(((await oreBtn.innerText()).match(/(\d+)\s*金币/) || [])[1]);
  const beforeBuy = await snapshot(page);
  await clickShopSpend(page, () => oreBtn.click({ force: true }), beforeBuy.player.gold);
  await waitSnapshot(page, `s.player.gold === ${beforeBuy.player.gold - orePrice}`);
  const afterBuy = await snapshot(page);
  assert.equal(afterBuy.player.gold, beforeBuy.player.gold - orePrice, `满包时买材料金币没有恰好 -${orePrice}`);
  assert.equal(afterBuy.inventoryCount, 12, `满包时买材料多占了背包格（${afterBuy.inventoryCount}）`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(160);
}

// ⑩ 强化失败 → 祝福值 → 满 100 必成，走「面板按钮点击」这条真实路径
// 既有 tests/ui-enhance-fail.cjs 只调 api.enhance()（业务函数层），没验两件事：
//   ① 玩家点装备格能不能触发强化（点击委托 / 按钮重建后是否断链）；② 装备格上的 `xx%` 祝福徽标有没有跟着显示。
// 数值口径（+9→+10 档：40%，失败 +12 祝福，+8 起每次 1 件材料）沿用 ui-enhance-fail 的结论。
async function checkEnhanceBlessingUi(page) {
  const slotSel = '.equipment-slot[data-equip-slot="weapon"]';
  const seed = await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.gold = 100000;
    st.player.equipment.weapon = {
      id: "e2e-blessing-ui",
      slot: "weapon",
      name: "祝福试刃",
      quality: "blue",
      color: "#78b6ec",
      power: 120,
      enhance: 9,
      blessing: 0
    };
    st.inventory = (st.inventory || []).filter((entry) => entry.slot !== "material");
    st.inventory.push({ id: "e2e-bless-mat", slot: "material", name: "黑铁矿石", count: 20, quality: "blue", power: 0 });
    api.setEnhanceRoll(0.999); // 判定是 roll < rate 才算成功，所以骰子点满 = 必失败
    api.testApi.renderAll();
    return { gold: st.player.gold };
  });
  assert.ok(seed.gold > 0, "种子局面没造出来");

  const read = () =>
    page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      const item = st.player.equipment.weapon;
      const el = document.querySelector('.equipment-slot[data-equip-slot="weapon"]');
      const mat = (st.inventory || []).filter((entry) => entry.slot === "material").reduce((sum, e) => sum + (e.count || 1), 0);
      return {
        enhance: (item && item.enhance) || 0,
        blessing: (item && item.blessing) || 0,
        gold: st.player.gold,
        mat,
        badge: (el && el.querySelector(".slot-bless") && el.querySelector(".slot-bless").innerText) || "",
        badgeText: (el && el.title) || ""
      };
    });

  const slot = page.locator(slotSel).first();
  let prev = await read();
  assert.equal(prev.enhance, 9, `种子等级不对：${prev.enhance}`);
  assert.equal(prev.badge, "", "初始不该有祝福徽标");

  const deltas = [];
  let firstDelta = null;
  for (let i = 0; i < 12 && prev.blessing < 100; i += 1) {
    // 两段式确认：第一下只出报价（3 秒内再点才执行），所以每步点两下。
    // 不用 force：手机档侧栏是横滑容器，需要元素级点击把它滚进视口。
    await slot.click();
    await slot.click();
    await waitSnapshot(page, `s.player.gold < ${prev.gold}`, 6000);
    const now = await read();
    const delta = prev.gold - now.gold;
    if (i === 0) firstDelta = delta;
    deltas.push(delta);
    assert.equal(now.enhance, 9, `强化失败却改了等级：9 → ${now.enhance}（失败不降级）`);
    assert.equal(now.mat, prev.mat - 1, `强化失败没扣材料（${prev.mat} → ${now.mat}）`);
    assert.equal(now.blessing, Math.min(100, prev.blessing + 12), `祝福值应是每失败 +12（${prev.blessing} → ${now.blessing}）`);
    assert.equal(now.badge, `${now.blessing}%`, `装备格没见过祝福徽标（期望 ${now.blessing}%，实际「${now.badge}」）`);
    prev = now;
  }
  assert.equal(prev.blessing, 100, `连续失败后祝福值应封顶 100，实际 ${prev.blessing}`);
  assert.ok(
    deltas.every((value) => value === firstDelta),
    `同一目标等级每次强化花费应一致，实际 ${deltas.join("/")}`
  );

  // 祝福 100 → 报价 rate 变 1，即使骰子点满（0.999）也必须成功，且祝福清零；这里反过来把骰子压到 0，同样必成
  await page.evaluate(() => window.__ONEKNIFE_E2E__.setEnhanceRoll(0));
  const beforeSuccess = await read();
  await slot.click();
  await slot.click();
  await waitSnapshot(page, "s.player.gold < " + beforeSuccess.gold, 6000);
  const after = await read();
  assert.equal(after.enhance, 10, `祝福满 100 后仍失败（等级 ${after.enhance}，应 +10）`);
  assert.equal(after.blessing, 0, `强化成功后祝福值没清零（${after.blessing}）`);
  assert.equal(after.gold, beforeSuccess.gold - firstDelta, `强化成功扣费应与其他次一致（${beforeSuccess.gold} → ${after.gold}）`);
  assert.equal(after.badge, "", "成功后祝福徽标应消失");

  // 善后：骰子恢复随机、等级回 +9，避免影响后续用例
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    api.setEnhanceRoll(null);
    const st = api.testApi.state();
    if (st.player.equipment.weapon) {
      st.player.equipment.weapon.enhance = 9;
      st.player.equipment.weapon.blessing = 0;
    }
    api.testApi.renderAll();
  });
}

// ⑪ 深层祝福面板挡着时的按键提示（0.11.412）
// 真实成因：深层每 5 层清层必弹「三选一」，它复用了暂停按钮（reason=manual），且面板没有关闭键、
// Esc 也被它捕获 —— 玩家此刻按 T 只会被告知「点一下画布或按 Esc」，两条路都不成立，
// 看起来就是「按 T 没反应」。这条用例守的是提示口径，不是面板内容（面板由深层链路自己测）。
async function checkBlessingHint(page) {
  // 面板由懒包注入，这里只把「面板开着 + 世界暂停」这两件事摆出来（与 offer() 的调用顺序一致）。
  const opened = await page.evaluate(() => {
    const modal = document.getElementById("abyssBlessingModal");
    if (!modal) return { ok: false, reason: "没有 #abyssBlessingModal" };
    modal.classList.remove("hidden");
    if (!document.body.classList.contains("paused")) document.getElementById("pauseBtn").click();
    return { ok: true, paused: document.body.classList.contains("paused") };
  });
  assert.equal(opened.ok, true, opened.reason || "祝福面板节点缺失");
  assert.equal(opened.paused, true, "点暂停键后世界应处于暂停态（祝福面板就是靠这一条挡住输入）");

  await waitToastIdle(page);
  const before = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
  await page.keyboard.press("KeyT");
  await page.waitForTimeout(500);
  const toast = await page.evaluate(() => document.getElementById("toast")?.innerText || "");
  assert.match(toast, /先选一张深层祝福：点卡片或按 1–3/, `祝福面板挡着时按 T 的提示应为「先选一张深层祝福…」，实际「${toast}」`);
  const after = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
  assert.equal(after, before, `祝福面板未选时按 T 不该换图（${before} → ${after}）`);

  // 善后：收起面板并恢复世界，避免影响后续用例
  await page.evaluate(() => {
    document.getElementById("abyssBlessingModal").classList.add("hidden");
    if (document.body.classList.contains("paused")) document.getElementById("pauseOverlay").click();
  });
  await page.waitForTimeout(300);
}

// ⑫ 深层补给点就地开店（0.11.413）
// 「深层每层都有自己的补给点、nearTown() 对补给点同样成立」这条口径被死亡归因注释与平衡文档依赖，
// 但此前没有任何用例走过：深层图是按需 ensureAbyssMap 才进 MAPS 的，探针里连 id 都找不到。
// 这条用例走真实入口（stage_100 通关后按 T 进深层）→ 站进补给点 → 按 F 开店 → 买一瓶药 → 关店。
async function checkDeepSupplyShop(page) {
  const origin = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
  // 0.11.421：后半段要验「带满上限就买不动」，而只有烬火档给深层配了携带上限（法师 4 瓶）；
  // 常规档 potionCap = -1（不限），照原样也验不出东西。所以这一条用例整段切到烬火档跑，善后还原。
  const originDifficulty = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().difficulty);
  // 深层入口要求「百图全清 + 站在这张图的末端」：把 100 张主线图标成通关，再落到末图 stage_100。
  // 深层地图由 ensureAbyssMap 按需建出来，所以这一步必须走真实入口，不能直接 loadMap("abyss-F1")。
  await page.evaluate(async (originId) => {
    const api = window.__ONEKNIFE_E2E__;
    const cat = await api.catalog();
    const st = api.testApi.state();
    st.mapProgress = st.mapProgress || {};
    for (const entry of cat.maps || cat) {
      const need = entry.need || 5;
      st.mapProgress[entry.id] = Object.assign({}, st.mapProgress[entry.id], {
        kills: need,
        need,
        bossDefeated: true,
        completed: true,
        rewardClaimed: true,
        completionAnnounced: true,
        killAnnounced: true
      });
    }
    st.abyssFloor = 0;
    st.abyssBest = 0;
    st.difficulty = "ember";
    // 烬火法师深层限带 4 瓶：档里原本是 9 瓶，进场就会被削到 4，后面「买一瓶」和「带满」两条断言都会失真
    // （一进场就满，买药直接被拦）。开局压到 2 瓶，进层补给 +1 → 3，买一瓶 → 4 = 上限，两步都踩在有效区间。
    st.player.potion = 2;
    api.testApi.loadMap("stage_100", st.player.x, st.player.y);
    api.testApi.renderAll();
    return originId;
  }, origin);
  await page.waitForTimeout(600);
  await waitToastIdle(page);
  await page.keyboard.press("KeyT");
  await page.waitForTimeout(1200);
  const entered = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
  assert.match(entered, /^abyss-F\d+$/, `按 T 应进入深层（从 stage_100 进到了 ${entered}）`);

  // 深层图建出来之后 catalog 才列得到它；用补给点中心把玩家挪进城镇矩形（e2e 只读探针之外唯一入口）。
  const safe = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const cat = await api.catalog();
    const mapId = api.snapshot().currentMapId;
    const info = (cat.maps || cat).find((entry) => entry.id === mapId);
    if (!info?.safePoint) return null;
    const st = api.testApi.state();
    st.player.x = info.safePoint.x;
    st.player.y = info.safePoint.y;
    api.testApi.renderAll();
    return info.safePoint;
  });
  assert.ok(safe, `深层 ${entered} 在 catalog 里应带 safePoint（补给点中心）`);
  await page.waitForTimeout(300);

  const goldBefore = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.gold);
  const potionBefore = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.potion);

  await waitToastIdle(page);
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(900);
  const opened = await page.evaluate(() => ({
    open: Boolean(window.__ONEKNIFE_E2E__.testApi.state().shopOpen),
    paused: Boolean(window.__ONEKNIFE_E2E__.meta().paused),
    card: !document.getElementById("shopCard")?.classList.contains("hidden"),
    toast: document.getElementById("toast")?.innerText || ""
  }));
  assert.equal(opened.open, true, `深层补给点按 F 应开杂货商（toast「${opened.toast}」）`);
  assert.equal(opened.card, true, "开店后商店卡应可见");
  assert.equal(opened.paused, true, "开店时世界应暂停（reason=shop）");

  // 0.11.422：上限存在时，药水行要常驻「本图已带 N/M 瓶」——不能等带满那一帧才说，
  // 否则玩家要先白点一次才知道有上限。进场是 2 瓶 + 入口补给 1 = 3 瓶，上限 4。
  const capHint = await page.evaluate(() => {
    const row = document.querySelector('[data-buy="potion"]')?.closest(".shop-good");
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return { text: row?.innerText || "", potion: st.player.potion, cap: Number(st.potionCap) };
  });
  assert.match(
    capHint.text,
    new RegExp(`本图已带 ${capHint.potion}/${capHint.cap} 瓶`),
    `药水行应常驻「已带 N/M 瓶」（实际「${capHint.text}」）`
  );

  // 买一瓶药：深层里买药是「金币换续航」的唯一来源，金额必须精确。
  // 开店那一帧 renderAll 会整段重建 `#shopGoods`，点击可能落到已脱离文档的旧节点（0.11.411 同坑），
  // 所以走 clickShopSpend：钱没动补点一次，钱一动就停，金额仍由下面的精确断言把关。
  await clickShopSpend(page, () => page.locator('[data-buy="potion"]').click({ force: true }), goldBefore);
  await page.waitForTimeout(400);
  const afterBuy = await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return { gold: st.player.gold, potion: st.player.potion };
  });
  // 0.11.435：深层补给点药水 8 折（72 金），城镇仍是 90 —— 这里必须按深层价断言，
  // 否则「界面显示 72、结算按 90 扣」这种最坏错法反而会被旧断言放过。
  assert.equal(afterBuy.gold, goldBefore - 72, `深层买药应恰好少 72 金币（${goldBefore} → ${afterBuy.gold}）`);
  assert.equal(afterBuy.potion, potionBefore + 1, `深层买药应到货 1 瓶（${potionBefore} → ${afterBuy.potion}）`);
  // 0.11.422：买完的 toast 直接报「本图 N/M 瓶」，省得玩家开背包数瓶子。
  const buyToast = (await page.evaluate(() => document.getElementById("toast")?.innerText || "")).replace(/\s+/g, " ");
  assert.match(buyToast, new RegExp(`本图 ${afterBuy.potion}/\\d+ 瓶`), `买药 toast 应报本图瓶数（实际「${buyToast}」）`);

  // 0.11.421：带满本图上限后再点「买药」必须是死路（进图会被上限削掉 = 一瓶钱白花，0.11.435 起深层是 72）。
  // 这一层在 UI 上体现为按钮变灰 + 「已带满」标签，逻辑层拦截由 tests/unit/shop.test.mjs 守。
  const capNow = await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return { cap: Number(st.potionCap), gold: st.player.gold };
  });
  assert.ok(capNow.cap >= 0, `深层烬火档法师应带携带上限（实际 potionCap=${capNow.cap}）`);
  await page.evaluate((cap) => {
    const api = window.__ONEKNIFE_E2E__;
    api.testApi.state().player.potion = cap;
    api.testApi.renderAll();
  }, capNow.cap);
  await page.waitForTimeout(400);
  const fullRow = await page.evaluate(() => {
    const button = document.querySelector('[data-buy="potion"]');
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return {
      disabled: Boolean(button?.disabled),
      label: button?.innerText?.trim() || "",
      title: button?.getAttribute("title") || "",
      gold: st.player.gold,
      potion: st.player.potion
    };
  });
  assert.equal(fullRow.disabled, true, `带满 ${capNow.cap} 瓶后买药按钮应变灰（实际标签「${fullRow.label}」）`);
  assert.match(fullRow.label, /已带满/, `带满后按钮文案应写「已带满」（实际「${fullRow.label}」）`);
  assert.match(fullRow.title, /最多携带/, `带满后按钮应说明上限（实际 title「${fullRow.title}」）`);
  await page
    .locator('[data-buy="potion"]')
    .click({ force: true })
    .catch(() => {});
  await page.waitForTimeout(300);
  const stillFull = await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return { gold: st.player.gold, potion: st.player.potion };
  });
  assert.equal(stillFull.gold, fullRow.gold, `带满后点买药不许扣金币（${fullRow.gold} → ${stillFull.gold}）`);
  assert.equal(stillFull.potion, fullRow.potion, `带满后点买药不许加药水（${fullRow.potion} → ${stillFull.potion}）`);

  // 再按 F 关店：世界必须恢复运行，不能把玩家锁在深层店里。
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(900);
  const closed = await page.evaluate(() => ({
    open: Boolean(window.__ONEKNIFE_E2E__.testApi.state().shopOpen),
    paused: Boolean(window.__ONEKNIFE_E2E__.meta().paused)
  }));
  // 深层药水见底时的提示必须指路（否则玩家以为只能硬撑到回城）：本次改动就是这一句。
  await waitToastIdle(page);
  await page.evaluate(() => {
    window.__ONEKNIFE_E2E__.testApi.state().player.potion = 0;
  });
  await page.locator("#potionBtn").click({ force: true });
  await page.waitForTimeout(500);
  const emptyToast = await page.evaluate(() => document.getElementById("toast")?.innerText || "");
  assert.match(emptyToast, /回本层补给点找杂货商/, `深层药水为 0 时提示应指路补给点，实际「${emptyToast}」`);

  assert.equal(closed.open, false, "再按 F 应关店");
  assert.equal(closed.paused, false, "关店后世界应恢复（reason=shop 的解冻不许被别的层卡住）");

  // 善后：回到原图、清掉本趟深层痕迹、金币/药水还原，避免影响后续用例
  await page.evaluate(
    ({ gold, potion, originId, difficulty }) => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      st.abyssFloor = 0;
      st.difficulty = difficulty;
      st.player.gold = gold;
      st.player.potion = potion;
      api.testApi.loadMap(originId, st.player.x, st.player.y);
      api.testApi.renderAll();
    },
    { gold: goldBefore, potion: potionBefore, originId: origin, difficulty: originDifficulty }
  );
  await page.waitForTimeout(500);
  const back = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
  assert.equal(back, origin, `善后应回到 ${origin}（实际 ${back}）`);
}

// ⑬ 满级经验条口径（0.11.414）
// 满级（41）时 `applyExperience` 把经验截在满格，条一直 100/100 却永不升级；
// 深层刷怪时最容易被读成「经验不涨 = bug」。这条用例同时守两个分支：
// 41 级 → 「已满级」，40 级 → 「升级进度」，谁把判断写成常量都会立刻红。
async function checkMaxLevelExpLabel(page) {
  const read = () =>
    page.evaluate(() => ({
      label: document.getElementById("expLabel")?.textContent || "",
      level: window.__ONEKNIFE_E2E__.testApi.state().player.level
    }));
  const maxed = await read();
  assert.equal(maxed.level, 41, `夹具应为满级 41（实际 ${maxed.level}）`);
  assert.match(maxed.label, /已满级 Lv\.41/, `满级时经验条标题应为「已满级 Lv.41 · 经验不再累计」，实际「${maxed.label}」`);

  // 降一级必须回到「升级进度」：证明判断不是写死的常量
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    api.testApi.state().player.level = 40;
    api.testApi.renderAll();
  });
  await page.waitForTimeout(300);
  const normal = await read();
  assert.match(normal.label, /升级进度/, `40 级时经验条标题应回到「升级进度」，实际「${normal.label}」`);

  // 善后：等级还原 41
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    api.testApi.state().player.level = 41;
    api.testApi.renderAll();
  });
  await page.waitForTimeout(200);
}

// ⑭ 深层补给点首次提示（0.11.416）
// 0.11.413 只在「药水为 0 且点喝药」时才指路补给点，而实测 F25 那轮是 7 瓶/层、药水清零后才被告知。
// 这条用例守「第一次进深层就告诉玩家层内能买药」：提示必须出现，且 localStorage 标记落盘（只提示一次）。
async function checkDeepSupplyHint(page) {
  const FLAG = "oneknife999-deep-supply-seen";
  await page.evaluate((flag) => {
    localStorage.removeItem(flag);
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.abyssFloor = 0;
    st.abyssBest = 0;
    api.testApi.renderAll();
  }, FLAG);
  // 百图全清才能按 T 进深层（与 ⑫ 同一条真实入口）
  await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const cat = await api.catalog();
    const st = api.testApi.state();
    st.mapProgress = st.mapProgress || {};
    for (const entry of cat.maps || cat) {
      const need = entry.need || 5;
      st.mapProgress[entry.id] = Object.assign({}, st.mapProgress[entry.id], {
        kills: need,
        need,
        bossDefeated: true,
        completed: true,
        rewardClaimed: true,
        completionAnnounced: true,
        killAnnounced: true
      });
    }
    api.testApi.loadMap("stage_100", st.player.x, st.player.y);
    api.testApi.renderAll();
  });
  await page.waitForTimeout(600);
  await waitToastIdle(page);
  await page.keyboard.press("KeyT");

  // toast 是队列（1.8s 一条），进层那条先占位，提示会排在后面 —— 必须按轮询收集而不是读一次。
  const seen = new Set();
  for (let i = 0; i < 40; i += 1) {
    const text = await page.evaluate(() => document.getElementById("toast")?.innerText || "");
    if (text) seen.add(text.trim());
    if ([...seen].some((line) => /深层补给点/.test(line))) break;
    await page.waitForTimeout(150);
  }
  const flag = await page.evaluate((key) => localStorage.getItem(key), FLAG);
  const map = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
  assert.match(map, /^abyss-F\d+$/, `应已进入深层（实际 ${map}）`);
  assert.ok(
    [...seen].some((line) => /深层补给点/.test(line)),
    `首次进深层应提示补给点，实际看到的 toast：${[...seen].join(" ｜ ") || "（无）"}`
  );
  assert.equal(flag, "1", "提示必须落 localStorage 标记，否则每次进层都会重复弹");

  // 善后：回主线、清深层痕迹（标记保留，后续用例不受影响）
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.abyssFloor = 0;
    st.abyssBest = 0;
    api.testApi.loadMap("stage_100", st.player.x, st.player.y);
    api.testApi.renderAll();
  });
  await page.waitForTimeout(300);
}

// ⑮ 残血喝药脉冲（0.11.417）
// 深层单次受击上限 30% 最大生命 ⇒ 挨两下就是 60%，从 50% 才开始喝已经追不上（机器人 F25 那轮死 2 次）。
// 这条用例守三分支：35% 且有钱 → 脉冲；药水 0 → 不许脉冲（不骗点击）；血量恢复 → 取消脉冲。
async function checkPotionUrgent(page) {
  const read = () =>
    page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      const btn = document.getElementById("potionBtn");
      return {
        urgent: Boolean(btn?.classList.contains("urgent")),
        hp: st.player.hp,
        maxHp: st.player.maxHp,
        potion: st.player.potion
      };
    });
  const setHp = async (ratio) => {
    await page.evaluate((r) => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      st.player.hp = Math.max(1, Math.round(st.player.maxHp * r));
      api.testApi.renderAll();
    }, ratio);
    await page.waitForTimeout(250);
  };

  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    api.testApi.state().player.potion = 3;
  });
  await setHp(0.3);
  const low = await read();
  assert.ok(low.potion > 0, "夹具应有药水");
  assert.equal(low.urgent, true, `血量 ${low.hp}/${low.maxHp} 且药水 ${low.potion} 时喝药按钮应脉冲`);

  await setHp(0.8);
  assert.equal((await read()).urgent, false, "血量高位时不该脉冲（否则一直闪等于没有提醒）");

  await setHp(0.3);
  await page.evaluate(() => {
    window.__ONEKNIFE_E2E__.testApi.state().player.potion = 0;
    window.__ONEKNIFE_E2E__.testApi.renderAll();
  });
  await page.waitForTimeout(250);
  assert.equal((await read()).urgent, false, "药水为 0 时不该脉冲（不能骗玩家点一个空按钮）");

  // 善后：药水与血量还原
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.potion = 20;
    st.player.hp = st.player.maxHp;
    api.testApi.renderAll();
  });
  await page.waitForTimeout(200);
}

// ⑯ 补给点提示第二段 + 每层节流（0.11.418）
// 0.11.416 讲了「第一次进深层」，0.11.417 只在残血时脉冲按钮；真正要花金币补货的时刻是「药水快见底」，
// 而这句提示如果每帧喊就会变刷屏 —— 这条用例同时守「该喊」和「同层只喊一次」。
async function checkSupplyRemind(page) {
  const FLAG = "oneknife999-deep-supply-seen";
  const enterDeep = async () => {
    await page.evaluate(async () => {
      const api = window.__ONEKNIFE_E2E__;
      const cat = await api.catalog();
      const st = api.testApi.state();
      st.mapProgress = st.mapProgress || {};
      for (const entry of cat.maps || cat) {
        const need = entry.need || 5;
        st.mapProgress[entry.id] = Object.assign({}, st.mapProgress[entry.id], {
          kills: need,
          need,
          bossDefeated: true,
          completed: true,
          rewardClaimed: true,
          completionAnnounced: true,
          killAnnounced: true
        });
      }
      st.abyssFloor = 0;
      st.abyssBest = 0;
      api.testApi.loadMap("stage_100", st.player.x, st.player.y);
      api.testApi.renderAll();
    });
    await page.waitForTimeout(600);
    await waitToastIdle(page);
    await page.keyboard.press("KeyT");
    await page.waitForTimeout(700);
  };
  const collectToast = async (re, rounds = 40) => {
    const seen = new Set();
    for (let i = 0; i < rounds; i += 1) {
      const text = await page.evaluate(() => document.getElementById("toast")?.innerText || "");
      if (text) seen.add(text.trim());
      if ([...seen].some((line) => re.test(line))) break;
      await page.waitForTimeout(150);
    }
    return seen;
  };

  await page.evaluate((flag) => localStorage.setItem(flag, "1"), FLAG);
  await enterDeep();

  // 把玩家挪出补给点（进层 spawn 在 townRect 中心，站在补给点里不该被念这句），药水压到 1 瓶。
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const town = api.modules.runtime.activeMap().townRect;
    const away = town.x - 320 >= 60 ? town.x - 320 : town.x + town.w + 320;
    st.player.x = away;
    st.player.y = town.y + town.h / 2;
    st.player.potion = 1;
    api.testApi.renderAll();
  });

  const first = await collectToast(/药水只剩/);
  assert.ok(
    [...first].some((line) => /药水只剩 1 瓶/.test(line)),
    `药水只剩 1 瓶且不在补给点时应提示补货，实际 toast：${[...first].join(" ｜ ") || "（无）"}`
  );
  const remindLine = [...first].find((line) => /药水只剩 1 瓶/.test(line)) || "";
  assert.match(remindLine, /72 金币\/瓶/, `深层补给提醒必须写深层实价 72 金币/瓶：${remindLine}`);
  assert.doesNotMatch(remindLine, /90 金币\/瓶/, `深层补给提醒不能再写城镇 90 金币/瓶：${remindLine}`);

  // 节流：toast 元素会把上一句文本留在 DOM 里（只是视觉淡出），读 innerText 分不出「新的一句」，
  // 所以这里挂一次 MutationObserver 数变更：同一层再等 2 秒，文本不许再被写一次。
  await page.evaluate(() => {
    window.__toastMutations = 0;
    window.__toastObserver?.disconnect();
    window.__toastObserver = new MutationObserver(() => {
      window.__toastMutations += 1;
    });
    window.__toastObserver.observe(document.getElementById("toast"), { childList: true, characterData: true, subtree: true });
  });
  await page.waitForTimeout(2000);
  const mutations = await page.evaluate(() => {
    window.__toastObserver?.disconnect();
    return window.__toastMutations;
  });
  const lastText = await page.evaluate(() => document.getElementById("toast")?.innerText || "");
  assert.equal(mutations, 0, `同层不该重复写补给点提示（2s 内 toast 变更 ${mutations} 次，当前文本「${lastText}」）`);

  // 善后：回主线、药水补回去
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.potion = 20;
    st.abyssFloor = 0;
    st.abyssBest = 0;
    api.testApi.loadMap("stage_100", st.player.x, st.player.y);
    api.testApi.renderAll();
  });
  await page.waitForTimeout(300);
}

// ⑰ 深层「到上限」的补给提示（0.11.423）
// 0.11.421 起店里到上限就买不动，若提示还写「去补给点补货」，玩家跑过去只会吃一句「本图最多携带 N 瓶」。
// 这条用例直接把 state.potionCap 压成 2（烬火道士的深层上限）复现该场景，断言文案改成讲上限。

// ⑲ 补给提示阈值提前到 3 瓶（0.11.428）
// 机器人实测（F30/300s）BUY_AT=2 时最低血只剩 1%：一层 7 瓶、往返 30 步，2 瓶只够撑到最后一次往返，
// 「2 瓶才喊」等于「喊的时候已经该往回走了」。这条用例守新阈值：3 瓶就要喊，4 瓶不许喊。
async function checkSupplyRemindEarly(page) {
  const enterDeep = async () => {
    await page.evaluate(async () => {
      const api = window.__ONEKNIFE_E2E__;
      const cat = await api.catalog();
      const st = api.testApi.state();
      st.mapProgress = st.mapProgress || {};
      for (const entry of cat.maps || cat) {
        const need = entry.need || 5;
        st.mapProgress[entry.id] = Object.assign({}, st.mapProgress[entry.id], {
          kills: need,
          need,
          bossDefeated: true,
          completed: true,
          rewardClaimed: true,
          completionAnnounced: true,
          killAnnounced: true
        });
      }
      st.abyssFloor = 0;
      st.abyssBest = 0;
      api.testApi.loadMap("stage_100", st.player.x, st.player.y);
      api.testApi.renderAll();
    });
    await page.waitForTimeout(600);
    await waitToastIdle(page);
    await page.keyboard.press("KeyT");
    await page.waitForTimeout(700);
  };
  const collectToast = async (re, rounds = 30) => {
    const seen = new Set();
    for (let i = 0; i < rounds; i += 1) {
      const text = await page.evaluate(() => document.getElementById("toast")?.innerText || "");
      if (text) seen.add(text.trim());
      if ([...seen].some((line) => re.test(line))) break;
      await page.waitForTimeout(150);
    }
    return seen;
  };
  // 把玩家挪出补给点、药水压到指定瓶数（节流是「每层一次」，所以 4 瓶那次必须换一个新层）。
  const placeAway = async (potions) => {
    await page.evaluate((n) => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      const town = api.modules.runtime.activeMap().townRect;
      const away = town.x - 320 >= 60 ? town.x - 320 : town.x + town.w + 320;
      st.player.x = away;
      st.player.y = town.y + town.h / 2;
      st.player.potion = n;
      api.testApi.renderAll();
    }, potions);
  };

  await page.evaluate(() => {
    localStorage.setItem("oneknife999-deep-supply-seen", "1");
  });
  // 第一段：3 瓶必须喊（新阈值），且文案报的是 3 瓶。
  await enterDeep();
  await placeAway(3);
  const at3 = await collectToast(/药水只剩/);
  assert.ok(
    [...at3].some((line) => /药水只剩 3 瓶/.test(line)),
    `药水只剩 3 瓶时新阈值应提示补货，实际 toast：${[...at3].join(" ｜ ") || "（无）"}`
  );

  // 第二段：4 瓶不许喊。换一层（同一层已被节流标记占住），药水设 4 瓶。
  await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    st.abyssFloor = 0;
    st.abyssBest = 0;
  });
  await enterDeep();
  await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    // 换层：把「本层已提醒」标记换到一个不可能命中的层号上，保证这次读的是阈值而不是节流。
    st.abyssFloor = 7;
  });
  await placeAway(4);
  const at4 = await collectToast(/药水只剩/, 16);
  assert.ok(
    ![...at4].some((line) => /药水只剩 4 瓶/.test(line)),
    `药水剩 4 瓶不该提示补货（阈值 3），实际 toast：${[...at4].join(" ｜ ") || "（无）"}`
  );

  // 善后
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.potion = 20;
    st.abyssFloor = 0;
    st.abyssBest = 0;
    api.testApi.loadMap("stage_100", st.player.x, st.player.y);
    api.testApi.renderAll();
  });
  await page.waitForTimeout(300);
}

// ⑱ 药水「买满」（0.11.426）
// 深层玩家一趟要 7–10 瓶，逐瓶点 10 次是重复劳动；探针实测「一趟 10 瓶」把 F30 往返从 135 步砍到 74 步、金币/分 +107%。
// 这条用例走真实入口进深层（烬火档、法师 cap=4），把药水压到 0 → 进层补给 +1 = 1 瓶 → 点「买满」应一次买到 4/4：
// 金币恰好 -270、药水 1→4、toast 报「生命药水 +3（本图 4/4 瓶）」；带满后按钮必须变灰写「买不动」。
async function checkPotionBulkBuy(page) {
  const origin = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
  const originDifficulty = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().difficulty);
  await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const cat = await api.catalog();
    const st = api.testApi.state();
    st.mapProgress = st.mapProgress || {};
    for (const entry of cat.maps || cat) {
      const need = entry.need || 5;
      st.mapProgress[entry.id] = Object.assign({}, st.mapProgress[entry.id], {
        kills: need,
        need,
        bossDefeated: true,
        completed: true,
        rewardClaimed: true,
        completionAnnounced: true,
        killAnnounced: true
      });
    }
    st.abyssFloor = 0;
    st.abyssBest = 0;
    st.difficulty = "ember";
    // 进场 0 瓶：入口补给 +1 后是 1 瓶，买满 3 瓶到 4/4 —— 数量、总价、上限三者同时被验证到。
    st.player.potion = 0;
    api.testApi.loadMap("stage_100", st.player.x, st.player.y);
    api.testApi.renderAll();
  });
  await page.waitForTimeout(600);
  await waitToastIdle(page);
  await page.keyboard.press("KeyT");
  await page.waitForTimeout(1200);
  const entered = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
  assert.match(entered, /^abyss-F\d+$/, `按 T 应进入深层（从 stage_100 进到了 ${entered}）`);
  const safe = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const cat = await api.catalog();
    const mapId = api.snapshot().currentMapId;
    const info = (cat.maps || cat).find((entry) => entry.id === mapId);
    if (!info?.safePoint) return null;
    const st = api.testApi.state();
    st.player.x = info.safePoint.x;
    st.player.y = info.safePoint.y;
    api.testApi.renderAll();
    return info.safePoint;
  });
  assert.ok(safe, `深层 ${entered} 在 catalog 里应带 safePoint`);
  await page.waitForTimeout(300);
  await waitToastIdle(page);
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(900);
  const opened = await page.evaluate(() => Boolean(window.__ONEKNIFE_E2E__.testApi.state().shopOpen));
  assert.equal(opened, true, "深层补给点按 F 应开杂货商（买满按钮只在店里存在）");

  // 入口补给只在本层「首访」发一次：全量套件里前面的深层用例已经走过 abyss-F1，
  // 这条用例再进来就拿不到 +1（本机单跑能拿到、套件里就红）。这里把药水**归一到 1 瓶**再买满，
  // ⑱ 验的是「买满」的数量与总价，入口补给本身由 ⑯/⑰ 口径覆盖，不重复断言。
  const before = await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    if (st.player.potion !== 1) {
      st.player.potion = 1;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    }
    const row = document.querySelector('[data-buy="potion"]')?.closest(".shop-good");
    return { gold: st.player.gold, potion: st.player.potion, cap: Number(st.potionCap), rowText: row?.innerText || "" };
  });
  assert.ok(before.cap >= 0, `烬火法师深层应带携带上限（实际 ${before.cap}）`);
  assert.equal(before.potion, 1, `买满前药水应归一到 1 瓶（实际 ${before.potion}）`);
  assert.match(before.rowText, /买满 3 瓶/, `药水行应出现「买满 3 瓶」（实际「${before.rowText}」）`);

  await clickShopSpend(page, () => page.locator('[data-buy-full="potion"]').click({ force: true }), before.gold);
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return { gold: st.player.gold, potion: st.player.potion };
  });
  // toast 是队列（每条 1.8s + 200ms）：开店提示「杂货商：可用金币…」可能还排在买满这条前面，
  // 直接读一次 #toast 会读到排队中的旧文案。这里连读 25 次、把出现过的每条都收进集合再断言。
  const toastLines = new Set();
  for (let i = 0; i < 25; i += 1) {
    const text = await page.evaluate(() => (document.getElementById("toast")?.innerText || "").replace(/\s+/g, " ").trim());
    if (text) toastLines.add(text);
    if ([...toastLines].some((line) => /生命药水 \+3（本图 4\/4 瓶）/.test(line))) break;
    await page.waitForTimeout(150);
  }
  assert.equal(after.potion, before.cap, `买满应一次顶到上限（${before.potion} → ${after.potion}，cap ${before.cap}）`);
  // 0.11.435：深层 8 折，买满必须按 72/瓶 结算（界面报价与实扣同一口径）。
  assert.equal(
    after.gold,
    before.gold - (before.cap - before.potion) * 72,
    `买满应恰好扣 ${(before.cap - before.potion) * 72} 金币（${before.gold} → ${after.gold}）`
  );
  assert.ok(
    [...toastLines].some((line) => /生命药水 \+3（本图 4\/4 瓶）/.test(line)),
    `买满 toast 应报瓶数（实际收到的 toast：${[...toastLines].join(" ｜ ") || "（无）"}）`
  );

  const fullRow = await page.evaluate(() => {
    const button = document.querySelector('[data-buy-full="potion"]');
    return { disabled: Boolean(button?.disabled), label: button?.innerText?.trim() || "", title: button?.getAttribute("title") || "" };
  });
  assert.equal(fullRow.disabled, true, `带满后「买满」应变灰（实际标签「${fullRow.label}」）`);
  assert.match(fullRow.label, /买不动/, `带满后「买满」文案应写「买不动」（实际「${fullRow.label}」）`);
  assert.match(fullRow.title, /最多携带/, `带满后应说明上限（实际 title「${fullRow.title}」）`);
  await page
    .locator('[data-buy-full="potion"]')
    .click({ force: true })
    .catch(() => {});
  await page.waitForTimeout(300);
  const still = await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return { gold: st.player.gold, potion: st.player.potion };
  });
  assert.equal(still.gold, after.gold, `带满后点「买满」不许扣金币（${after.gold} → ${still.gold}）`);
  assert.equal(still.potion, after.potion, `带满后点「买满」不许加药水`);

  // 善后：关店 + 还原档位与原图（与 ⑫ 同口径）
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(300);
  await page.evaluate(
    async ({ origin: originId, originDifficulty: diff }) => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      st.difficulty = diff;
      st.abyssFloor = 0;
      api.testApi.loadMap(originId, st.player.x, st.player.y);
      api.testApi.renderAll();
    },
    { origin, originDifficulty }
  );
  await page.waitForTimeout(400);
}

async function checkSupplyCapRemind(page) {
  await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const cat = await api.catalog();
    const st = api.testApi.state();
    st.mapProgress = st.mapProgress || {};
    for (const entry of cat.maps || cat) {
      const need = entry.need || 5;
      st.mapProgress[entry.id] = Object.assign({}, st.mapProgress[entry.id], {
        kills: need,
        need,
        bossDefeated: true,
        completed: true,
        rewardClaimed: true,
        completionAnnounced: true,
        killAnnounced: true
      });
    }
    st.abyssFloor = 0;
    st.abyssBest = 0;
    api.testApi.loadMap("stage_100", st.player.x, st.player.y);
    api.testApi.renderAll();
  });
  await page.waitForTimeout(600);
  await waitToastIdle(page);
  await page.keyboard.press("KeyT");
  await page.waitForTimeout(800);
  await page.evaluate((flag) => localStorage.setItem(flag, "1"), "oneknife999-deep-supply-seen");
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const town = api.modules.runtime.activeMap().townRect;
    const away = town.x - 320 >= 60 ? town.x - 320 : town.x + town.w + 320;
    st.player.x = away;
    st.player.y = town.y + town.h / 2;
    // 模拟「烬火道士」：深层上限 2 瓶，且已经带满 —— 店里买不动了。
    st.potionCap = 2;
    st.player.potion = 2;
    st.abyssFloor = 3;
    api.testApi.renderAll();
  });
  const seen = new Set();
  for (let i = 0; i < 40; i += 1) {
    const text = await page.evaluate(() => document.getElementById("toast")?.innerText || "");
    if (text) seen.add(text.trim());
    if ([...seen].some((line) => /已到本图上限/.test(line))) break;
    await page.waitForTimeout(150);
  }
  const joined = [...seen].join(" ｜ ");
  assert.ok(joined.includes("已到本图上限 2 瓶"), `到上限时提示应说明上限而不是叫去补货，实际 toast：${joined || "（无）"}`);
  assert.ok(![...seen].some((line) => /站进补给点按 F 补货/.test(line)), `到上限时不该再叫玩家去补给点买药，实际 toast：${joined}`);

  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.potion = 20;
    st.abyssFloor = 0;
    st.abyssBest = 0;
    api.testApi.loadMap("stage_100", st.player.x, st.player.y);
    api.testApi.renderAll();
  });
  await page.waitForTimeout(300);
}

async function run() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const { context, page, pageErrors } = await boot(browser);
    const results = [];
    const cases = [
      ["技能升级", checkSkillUpgrade],
      ["难度切换", checkDifficultySwitch],
      ["图鉴展开", checkBestiaryToggle],
      ["改键", checkKeybind],
      ["穿戴", checkEquip],
      ["拆解两段式", checkSalvageTwoStage],
      ["重铸锁定", checkReforgeLock],
      ["重铸执行", checkReforgeRun],
      ["商店购买", checkShopBuy],
      ["满包兑换", checkShopFullBag],
      ["强化祝福链", checkEnhanceBlessingUi],
      ["祝福面板提示", checkBlessingHint],
      ["深层补给点开店", checkDeepSupplyShop],
      ["满级经验条口径", checkMaxLevelExpLabel],
      ["深层补给点首次提示", checkDeepSupplyHint],
      ["残血喝药脉冲", checkPotionUrgent],
      ["补给点提示第二段", checkSupplyRemind],
      ["深层上限提示", checkSupplyCapRemind],
      ["药水买满", checkPotionBulkBuy],
      ["补给提示提前", checkSupplyRemindEarly]
    ];
    const selected = ONLY.length ? cases.filter(([name]) => ONLY.some((key) => name.includes(key))) : cases;
    for (const [name, fn] of selected) {
      const started = Date.now();
      await fn(page);
      results.push(`${name} ${((Date.now() - started) / 1000).toFixed(1)}s`);
    }
    assert.deepEqual(pageErrors, [], "上述语义操作期间出现 pageerror");
    console.log(`PASS 面板期望表（${MOBILE ? "mobile 390×844" : "desktop 1440×900"}）：${results.join(" / ")}；pageerror 0`);
    await context.close();
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error("[panel-expectations] 失败：", error);
  process.exit(1);
});
