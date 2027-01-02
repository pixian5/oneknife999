// 0.11.164 回归：背包格长按详情条。
// 背景：触屏上背包格只有 27–41px，格内「拆」18×12 根本点不准，而拆解不可逆。
// 本用例锁四件事：
//   1. 短按不变：点格子仍然直接穿戴（详情条不该拦常用操作）；
//   2. 长按只弹条：长按装备格 → 详情条出现、装备**没有**被穿上，随后的 click 不能补穿一次；
//   3. 320 窄屏几何：详情条完整落在视口内，三个按钮 ≥44px 且互不重叠；
//   4. 材料没有穿戴/拆解：材料格只显示信息 + 关闭；
//   5. 0.11.172：条打开时世界暂停（无遮罩、输入无效、怪冻结），两段式拆解仍可用；
//      0.11.566：条打开时按 O/K/B 或点顶栏按钮必须先收条再切面板，焦点跟着进入目标面板。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const SEED = () => {
  const api = window.__ONEKNIFE_E2E__;
  const st = api.testApi.state();
  st.player.gold = 500;
  st.inventory = [
    {
      id: "e2e-sheet-sword",
      slot: "weapon",
      name: "灰烬试刃",
      quality: "blue",
      color: "#78b6ec",
      power: 120,
      value: 300,
      enhance: 3,
      desc: "e2e 详情件"
    },
    { id: "e2e-sheet-material", slot: "material", name: "黑铁矿石", quality: "blue", color: "#78b6ec", count: 3, power: 0 }
  ];
  api.testApi.renderAll();
};

async function open(browser, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: true,
    isMobile: true
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.evaluate(SEED);
  await page.waitForFunction(() => document.querySelector("[data-item-index]"), null, { timeout: 20000 });
  return { context, page, errors };
}

// 移动端侧栏是「分区横滑 + 分区内纵滚」，Playwright 的 scrollIntoViewIfNeeded 不会滚分区内部，
// 直接用 scrollIntoView({block:center}) 把格子挪到分区可视中心，否则会点到分区空白处。
async function revealSlot(page, selector) {
  await page
    .locator(selector)
    .first()
    .evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  await page.waitForTimeout(120);
}

async function pressFor(page, selector, holdMs, expectSheet = false) {
  // 0.11.499：套件并行跑时「长按没落地」会偶发（mouse.down 后页面正在重排，pointerdown 落到旧位置），
  // 固定 15s 等不出来就一律判红会把假红当缺陷。改成「最多 3 次重取实时坐标再按 → 每次都看一下出没出来」。
  const attempts = expectSheet ? 3 : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    await revealSlot(page, selector);
    const box = await page.locator(selector).first().boundingBox();
    assert.ok(box, `${selector} 没有布局盒`);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(holdMs);
    await page.mouse.up();
    // 0.11.496：原先固定等 100ms 就读详情条状态，全量套件并行跑时（2 核 2 worker）长按计时器
    // 常被推迟到 200ms 之后才落地，读到的还是 none → 假红「桌面长按装备格没有弹出详情条」。
    // 改成「等详情条真的出来」：最多 15s，超时才交给断言报错，真缺陷照样红。
    if (!expectSheet) {
      await page.waitForTimeout(100);
      return;
    }
    const shown = await page
      .waitForFunction(
        () => {
          const sheet = document.getElementById("itemSheet");
          return sheet && getComputedStyle(sheet).display !== "none";
        },
        null,
        { timeout: 6000 }
      )
      .then(() => true)
      .catch(() => false);
    if (shown) return;
  }
}

const sheetState = (page) =>
  page.evaluate(() => ({
    display: getComputedStyle(document.getElementById("itemSheet")).display,
    name: document.getElementById("itemSheetName").textContent,
    meta: document.getElementById("itemSheetMeta").textContent,
    desc: document.getElementById("itemSheetDesc").textContent,
    equip: getComputedStyle(document.getElementById("itemSheetEquip")).display,
    salvage: getComputedStyle(document.getElementById("itemSheetSalvage")).display
  }));

const inventoryState = (page) =>
  page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return {
      hasSword: st.inventory.some((entry) => entry.id === "e2e-sheet-sword"),
      weapon: st.player.equipment?.weapon?.id || ""
    };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());

  // A. 320 窄屏：短按 = 穿戴，长按 = 只弹条。
  const narrow = await open(browser, { width: 320, height: 568 });
  await pressFor(narrow.page, ".inventory-slot:not(.empty)", 80);
  const afterTap = await inventoryState(narrow.page);
  assert.equal(afterTap.weapon, "e2e-sheet-sword", "短按格子应直接穿上装备（详情条不该拦常用操作）");
  assert.equal((await sheetState(narrow.page)).display, "none", "短按不该弹出详情条");

  // 重新种一次背包（短按已把剑穿上）。
  await narrow.page.evaluate(SEED);
  await narrow.page.waitForFunction(() => document.querySelector("[data-item-index]"), null, { timeout: 10000 });
  // 短按那轮已把同 id 的剑穿上，长按前后对比即可（SEED 只重造背包，不会脱下已穿的装备）。
  const beforeLong = await inventoryState(narrow.page);
  await pressFor(narrow.page, ".inventory-slot:not(.empty)", 700, true);
  const afterLong = await inventoryState(narrow.page);
  const narrowSheet = await sheetState(narrow.page);
  assert.notEqual(narrowSheet.display, "none", "长按装备格没有弹出详情条");
  assert.match(narrowSheet.name, /灰烬试刃 \+3/, `详情条标题应带强化等级，实际「${narrowSheet.name}」`);
  assert.match(narrowSheet.meta, /有效战力 \d+/, `详情条应显示有效战力，实际「${narrowSheet.meta}」`);
  assert.match(narrowSheet.desc, /e2e 详情件/, `详情条应显示描述，实际「${narrowSheet.desc}」`);
  assert.deepEqual(afterLong, beforeLong, "长按后紧跟着的 click 又动了一次背包（长按只该弹条）");

  // 320 几何：条完整在视口内、三按钮 ≥44 且互不重叠。
  const geo = await narrow.page.evaluate(() => {
    const rect = (id) => {
      const r = document.getElementById(id).getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const sheet = rect("itemSheet");
    const equip = rect("itemSheetEquip");
    const salvage = rect("itemSheetSalvage");
    const close = rect("itemSheetClose");
    const overlaps = (a, b) => !(a.right <= b.x + 0.5 || a.x + 0.5 >= b.right || a.bottom <= b.y + 0.5 || a.y + 0.5 >= b.bottom);
    return {
      viewport: { w: innerWidth, h: innerHeight },
      sheet,
      equip,
      salvage,
      close,
      overlapEquipSalvage: overlaps(equip, salvage),
      overlapSalvageClose: overlaps(salvage, close),
      overlapEquipClose: overlaps(equip, close)
    };
  });
  assert.ok(geo.sheet.x >= -0.5 && geo.sheet.right <= geo.viewport.w + 0.5, `详情条超出视口横向：${JSON.stringify(geo.sheet)}`);
  assert.ok(geo.sheet.bottom <= geo.viewport.h + 0.5, `详情条超出视口底部：${JSON.stringify(geo.sheet)}`);
  for (const [label, b] of [
    ["穿戴", geo.equip],
    ["拆解", geo.salvage],
    ["关闭", geo.close]
  ]) {
    assert.ok(b.h >= 44 && b.w >= 44, `320：「${label}」不足 44px：${Math.round(b.w)}×${Math.round(b.h)}`);
    assert.ok(b.bottom <= geo.sheet.bottom + 0.5 && b.y >= geo.sheet.y - 0.5, `320：「${label}」跑出了详情条`);
  }
  assert.equal(geo.overlapEquipSalvage, false, "320：「穿戴」与「拆解」重叠");
  assert.equal(geo.overlapSalvageClose, false, "320：「拆解」与「关闭」重叠");
  assert.equal(geo.overlapEquipClose, false, "320：「穿戴」与「关闭」重叠");

  // 关闭按钮收起，不动背包。
  await narrow.page.locator("#itemSheetClose").click();
  await narrow.page.waitForTimeout(100);
  assert.equal((await sheetState(narrow.page)).display, "none", "点「关闭」后详情条没收起");
  assert.equal((await inventoryState(narrow.page)).hasSword, true, "点「关闭」不该动背包");

  // B. 材料：没有穿戴/拆解，只有关闭。
  await narrow.page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    st.inventory = [
      { id: "e2e-sheet-material", slot: "material", name: "黑铁矿石", quality: "blue", color: "#78b6ec", count: 3, power: 0 }
    ];
    window.__ONEKNIFE_E2E__.testApi.renderAll();
  });
  await narrow.page.waitForFunction(() => document.querySelector('[data-item-index="0"]'), null, { timeout: 10000 });
  await pressFor(narrow.page, ".inventory-slot", 700, true);
  const materialSheet = await sheetState(narrow.page);
  assert.notEqual(materialSheet.display, "none", "长按材料格没有弹出详情条");
  assert.match(materialSheet.meta, /材料 ×3/, `材料应显示数量，实际「${materialSheet.meta}」`);
  assert.equal(materialSheet.equip, "none", "材料格不该有「穿戴」按钮");
  assert.equal(materialSheet.salvage, "none", "材料格不该有「拆解」按钮");
  assert.equal(narrow.errors.length, 0, `320 页面报错 ${narrow.errors.join(" | ")}`);
  await narrow.context.close();

  // C. 桌面：长按同样可用（鼠标按住 480ms），且不误触穿戴。
  const wide = await open(browser, { width: 1440, height: 900 });
  const wideBefore = await inventoryState(wide.page);
  await pressFor(wide.page, ".inventory-slot:not(.empty)", 700, true);
  const wideSheet = await sheetState(wide.page);
  assert.notEqual(wideSheet.display, "none", "桌面长按装备格没有弹出详情条");
  assert.deepEqual(await inventoryState(wide.page), wideBefore, "桌面长按后又动了一次背包（长按只该弹条）");
  assert.equal(wide.errors.length, 0, `桌面页面报错 ${wide.errors.join(" | ")}`);

  // D. 0.11.172：详情条打开时世界必须暂停。
  // 条盖住画布 24%–64%（390×844 123/405、320×568 123/190 实测），世界却照跑——
  // 玩家长按看属性、确认拆解的那几秒会被怪贴脸打，还看不见战场。
  // 这里验：开条 paused=true 且无暂停遮罩、按 D 不走、怪坐标冻结；
  // 开条时 O/K/B 与顶栏点击先收条再切面板（焦点不落在被条盖住的面板里）；
  // 暂停下「拆解」两段式仍然可用（拆完条收起、世界恢复）。
  const pauseState = (page) =>
    page.evaluate(() => {
      const snapshot = window.__ONEKNIFE_E2E__.snapshot();
      return {
        paused: window.__ONEKNIFE_E2E__.meta().paused,
        overlayHidden: document.getElementById("pauseOverlay").classList.contains("hidden"),
        bodyPaused: document.body.classList.contains("paused"),
        sheet: getComputedStyle(document.getElementById("itemSheet")).display,
        x: Math.round(snapshot.player.x),
        y: Math.round(snapshot.player.y),
        gold: snapshot.player.gold,
        hasSword: window.__ONEKNIFE_E2E__.testApi.state().inventory.some((entry) => entry.id === "e2e-sheet-sword"),
        entities: snapshot.entities.map((entity) => `${Math.round(entity.x)},${Math.round(entity.y)}`).join("|")
      };
    });

  const sheetPause = await pauseState(wide.page);
  assert.equal(sheetPause.paused, true, "详情条打开后世界没有暂停（条后面还在挨打）");
  assert.equal(sheetPause.overlayHidden, true, "详情条打开时弹了暂停遮罩，抢了条的点击");
  assert.equal(sheetPause.bodyPaused, true, "详情条打开后动作栏没进暂停态");

  await wide.page.keyboard.down("d");
  await wide.page.waitForTimeout(600);
  await wide.page.keyboard.up("d");
  await wide.page.waitForTimeout(100);
  const frozen = await pauseState(wide.page);
  assert.equal(frozen.x === sheetPause.x && frozen.y === sheetPause.y, true, "详情条打开时按 D 还在走（世界没停住）");

  const panelState = (page) =>
    page.evaluate(() => {
      const open = (id) => !document.getElementById(id).classList.contains("hidden");
      const active = document.activeElement;
      return {
        paused: window.__ONEKNIFE_E2E__.meta().paused,
        sheet: getComputedStyle(document.getElementById("itemSheet")).display,
        sheetClass: document.body.classList.contains("sheet-open"),
        settings: open("settingsModal"),
        skill: open("skillModal"),
        bestiary: open("bestiaryModal"),
        difficulty: open("difficultyModal"),
        activeIn:
          ["itemSheet", "settingsModal", "skillModal", "bestiaryModal", "difficultyModal"].find((id) =>
            document.getElementById(id)?.contains(active)
          ) || ""
      };
    });

  // 0.11.566：详情条打开期间按 O / K / B 或点顶栏按钮，必须先把详情条完整收掉，
  // 再由目标面板接管暂停与焦点；旧实现直接在条背后打开面板（z10 被条 z26 压住），
  // 焦点却跳进被遮住的面板，按 Esc 还会同时关两层。
  await wide.page.keyboard.press("o");
  await wide.page.waitForFunction(
    () => {
      const sheet = document.getElementById("itemSheet");
      const modal = document.getElementById("settingsModal");
      return getComputedStyle(sheet).display === "none" && !modal.classList.contains("hidden");
    },
    null,
    { timeout: 5000 }
  );
  const afterO = await panelState(wide.page);
  assert.equal(afterO.settings, true, "详情条打开时按 O 没有切到设置面板");
  assert.equal(afterO.sheet, "none", "切设置面板时详情条没有收起");
  assert.equal(afterO.sheetClass, false, "切设置面板时 body 还留着 sheet-open");
  assert.equal(afterO.skill || afterO.bestiary || afterO.difficulty, false, "切设置面板时其它面板也开了");
  assert.equal(afterO.paused, true, "切设置面板后世界没有保持暂停");
  assert.equal(afterO.activeIn, "settingsModal", `切设置面板后焦点不在设置面板内（${afterO.activeIn}）`);
  await wide.page.keyboard.press("o");
  await wide.page.waitForFunction(
    () => document.getElementById("settingsModal").classList.contains("hidden") && window.__ONEKNIFE_E2E__.meta().paused === false,
    null,
    { timeout: 5000 }
  );

  await pressFor(wide.page, ".inventory-slot:not(.empty)", 700, true);
  assert.equal((await sheetState(wide.page)).display, "flex", "二次长按没有重新打开详情条");
  await wide.page.keyboard.press("k");
  await wide.page.waitForFunction(
    () => {
      const sheet = document.getElementById("itemSheet");
      const modal = document.getElementById("skillModal");
      return getComputedStyle(sheet).display === "none" && !modal.classList.contains("hidden");
    },
    null,
    { timeout: 5000 }
  );
  const afterK = await panelState(wide.page);
  assert.equal(afterK.skill, true, "详情条打开时按 K 没有切到技能面板");
  assert.equal(afterK.sheet, "none", "切技能面板时详情条没有收起");
  assert.equal(afterK.sheetClass, false, "切技能面板时 body 还留着 sheet-open");
  assert.equal(afterK.paused, true, "切技能面板后世界没有保持暂停");
  assert.equal(afterK.activeIn, "skillModal", `切技能面板后焦点不在技能面板内（${afterK.activeIn}）`);
  await wide.page.keyboard.press("Escape");
  await wide.page.waitForFunction(
    () => document.getElementById("skillModal").classList.contains("hidden") && window.__ONEKNIFE_E2E__.meta().paused === false,
    null,
    { timeout: 5000 }
  );

  await pressFor(wide.page, ".inventory-slot:not(.empty)", 700, true);
  assert.equal((await sheetState(wide.page)).display, "flex", "三次长按没有重新打开详情条");
  await wide.page.keyboard.press("b");
  await wide.page.waitForFunction(
    () => {
      const sheet = document.getElementById("itemSheet");
      const modal = document.getElementById("bestiaryModal");
      return getComputedStyle(sheet).display === "none" && !modal.classList.contains("hidden");
    },
    null,
    { timeout: 5000 }
  );
  const afterB = await panelState(wide.page);
  assert.equal(afterB.bestiary, true, "详情条打开时按 B 没有切到图鉴面板");
  assert.equal(afterB.sheet, "none", "切图鉴面板时详情条没有收起");
  assert.equal(afterB.sheetClass, false, "切图鉴面板时 body 还留着 sheet-open");
  assert.equal(afterB.paused, true, "切图鉴面板后世界没有保持暂停");
  assert.equal(afterB.activeIn, "bestiaryModal", `切图鉴面板后焦点不在图鉴面板内（${afterB.activeIn}）`);
  await wide.page.keyboard.press("Escape");
  await wide.page.waitForFunction(
    () => document.getElementById("bestiaryModal").classList.contains("hidden") && window.__ONEKNIFE_E2E__.meta().paused === false,
    null,
    { timeout: 5000 }
  );

  // 顶栏鼠标点击走同一路径：详情条打开时点设置按钮也必须先收条、焦点落在设置面板。
  await pressFor(wide.page, ".inventory-slot:not(.empty)", 700, true);
  assert.equal((await sheetState(wide.page)).display, "flex", "四次长按没有重新打开详情条");
  await wide.page.locator("#settingsBtn").click();
  await wide.page.waitForFunction(
    () => {
      const sheet = document.getElementById("itemSheet");
      const modal = document.getElementById("settingsModal");
      return getComputedStyle(sheet).display === "none" && !modal.classList.contains("hidden");
    },
    null,
    { timeout: 5000 }
  );
  const afterClick = await panelState(wide.page);
  assert.equal(afterClick.settings, true, "点顶栏设置按钮没有打开设置面板");
  assert.equal(afterClick.sheet, "none", "点顶栏设置按钮时详情条没有收起");
  assert.equal(afterClick.paused, true, "点顶栏设置按钮后世界没有保持暂停");
  assert.equal(afterClick.activeIn, "settingsModal", `点顶栏设置按钮后焦点不在设置面板内（${afterClick.activeIn}）`);
  await wide.page.keyboard.press("Escape");
  await wide.page.waitForFunction(
    () => document.getElementById("settingsModal").classList.contains("hidden") && window.__ONEKNIFE_E2E__.meta().paused === false,
    null,
    { timeout: 5000 }
  );

  // 回到详情条，验证暂停下「拆解」两段式仍可用：第一次只进确认态，第二次真拆
  await pressFor(wide.page, ".inventory-slot:not(.empty)", 700, true);
  assert.equal((await sheetState(wide.page)).display, "flex", "五次长按没有重新打开详情条");
  const sheetPauseAgain = await pauseState(wide.page);
  assert.equal(sheetPauseAgain.paused, true, "重新打开详情条后世界没有暂停");
  // 暂停下「拆解」两段式仍可用：第一次只进确认态，第二次真拆
  await wide.page.locator("#itemSheetSalvage").click();
  await wide.page.waitForTimeout(200);
  assert.match(await wide.page.locator("#itemSheetSalvage").textContent(), /确认拆解/, "暂停下「拆解」没有进入确认态");
  await wide.page.locator("#itemSheetSalvage").click();
  await wide.page.waitForTimeout(400);
  const salvaged = await pauseState(wide.page);
  assert.equal(salvaged.sheet, "none", "拆解后详情条没收起");
  assert.equal(salvaged.hasSword, false, "暂停下「拆解」没有真的拆掉装备");
  assert.ok(salvaged.gold > sheetPauseAgain.gold, `拆解后金币没涨（${sheetPauseAgain.gold} → ${salvaged.gold}）`);
  assert.equal(salvaged.paused, false, "拆解关条后世界仍暂停（永远冻住）");

  await wide.page.keyboard.down("d");
  await wide.page.waitForTimeout(600);
  await wide.page.keyboard.up("d");
  const resumed = await pauseState(wide.page);
  assert.equal(resumed.x !== salvaged.x || resumed.y !== salvaged.y, true, "关条后按 D 走不动（输入没恢复）");
  console.log(
    `[item-sheet] D OK：开条 paused=true / 无遮罩 / 冻住怪物，O/K/B/顶栏点击均先收条再切面板，暂停下两段式拆解 ${sheetPause.gold}→${salvaged.gold} 金币，关条后恢复走位`
  );

  // F. 0.11.561：详情条开着时点顶栏「重置」两段确认 → 拆局必须把详情条一起收掉。
  // 旧实现：endRun() 摘了暂停、清了 sheet-open，但没把 #itemSheet 的 inline display 置 none；
  // 详情条 z-index 26 盖在职业选择页（z-index 10）上，旧装备名/按钮残留，焦点陷阱也仍把它当打开态。
  await wide.page.evaluate(SEED);
  await wide.page.waitForFunction(() => document.querySelector("[data-item-index]"), null, { timeout: 10000 });
  await pressFor(wide.page, ".inventory-slot:not(.empty)", 700, true);
  assert.equal((await sheetState(wide.page)).display, "flex", "重置场景前置：详情条没有重新打开");
  await wide.page.locator("#resetBtn").click();
  await wide.page.waitForTimeout(150);
  await wide.page.locator("#resetBtn").click();
  await wide.page.waitForTimeout(500);
  const resetState = await wide.page.evaluate(() => ({
    sheetDisplay: getComputedStyle(document.getElementById("itemSheet")).display,
    sheetBottom: document.getElementById("itemSheet").style.bottom,
    bodySheetOpen: document.body.classList.contains("sheet-open"),
    sheetH: document.body.style.getPropertyValue("--sheet-h"),
    classPending: document.body.classList.contains("class-pending"),
    classHidden: document.getElementById("classModal").classList.contains("hidden"),
    saveLen: (localStorage.getItem("oneknife999-prototype-save-v4") || "").length
  }));
  assert.equal(resetState.saveLen, 0, "重置场景：两段确认后存档没清空");
  assert.equal(resetState.classPending, true, "重置场景：两段确认后没回到职业选择页");
  assert.equal(resetState.classHidden, false, "重置场景：职业选择弹窗仍隐藏");
  assert.equal(resetState.sheetDisplay, "none", "重置后物品详情条仍盖在职业选择页上");
  assert.equal(resetState.sheetBottom, "0px", "重置后详情条 bottom 没归零");
  assert.equal(resetState.bodySheetOpen, false, "重置后 body 仍带 sheet-open");
  assert.equal(resetState.sheetH, "", "重置后 --sheet-h 残留");
  assert.equal(wide.errors.length, 0, `重置场景页面报错：${wide.errors.join(" | ")}`);
  await wide.page.locator('[data-class="warrior"]').click();
  await wide.page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), null, { timeout: 20000 });
  await wide.page.waitForTimeout(300);
  assert.equal((await sheetState(wide.page)).display, "none", "重置后重新选职业，旧详情条又冒出来了");
  console.log("[item-sheet] F OK：详情条开着时两段确认重置 → 详情条/状态变量全部收起，可正常重选职业开局");
  await wide.context.close();

  // E. 0.11.176：横屏（顶栏 36px）提示条是贴着顶栏定位的（top:36 / bottom:auto）。
  //    详情条打开时关键 CSS 会给 .toast 补 bottom，两条同时生效会把提示条从 36px 一直拉到详情条顶部
  //    （640×360 实测变成 100px 高的空块，压在画面上）。横屏侧栏只有 58px 横条、没有背包分区，
  //    这里按真实条件摆好类名与变量，锁住级联结果。
  const landCtx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const landPage = await landCtx.newPage();
  const landErrors = [];
  landPage.on("pageerror", (error) => landErrors.push(error.message));
  await enterGame(landPage, BASE_URL);
  await waitForDeferredCss(landPage);
  const landToast = await landPage.evaluate(async () => {
    document.body.classList.add("sheet-open");
    document.body.style.setProperty("--sheet-h", "140px");
    const el = document.getElementById("toast");
    el.textContent = "横屏提示";
    el.classList.add("show");
    await new Promise((resolve) => setTimeout(resolve, 120));
    const r = el.getBoundingClientRect();
    return {
      top: r.top,
      bottom: r.bottom,
      height: r.height,
      width: r.width,
      viewportHeight: window.innerHeight,
      computedBottom: getComputedStyle(el).bottom
    };
  });
  assert.ok(
    landToast.height <= 44,
    `横屏详情条打开时提示条被拉长到 ${Math.round(landToast.height)}px（应保持单行高度，bottom=${landToast.computedBottom}）`
  );
  assert.ok(landToast.top >= 35, `横屏提示条没贴在顶栏下方（top=${Math.round(landToast.top)}）`);
  assert.equal(landErrors.length, 0, `横屏页面报错：${landErrors.join(" | ")}`);
  console.log(`[item-sheet] E OK：横屏详情条打开时提示条高度 ${Math.round(landToast.height)}px（top=${Math.round(landToast.top)}）`);
  await landCtx.close();

  // G. 0.11.567：详情条打开时画布上的「前往出口 / 交互」也必须走暂停守卫。
  // 旧实现两个按钮直接调 runTravelAction()/collectDrops()：点「前往出口」会绕过暂停直接换图，
  // 把旧详情条和 sheet 暂停一起残留到新地图；点「交互」则在暂停门里静默返回，没有任何反馈。
  const doorCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const doorPage = await doorCtx.newPage();
  const doorErrors = [];
  doorPage.on("pageerror", (error) => doorErrors.push(error.message));
  await enterGame(doorPage, BASE_URL);
  await waitForDeferredCss(doorPage);
  await doorPage.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await doorPage.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready === true, null, { timeout: 5000 });
  await doorPage.evaluate(SEED);
  const doorBefore = await doorPage.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const progress = api.modules.runtime.mapProgress();
    progress.kills = progress.need;
    progress.bossDefeated = true;
    progress.completed = true;
    st.player.level = Math.max(st.player.level, 12);
    st.drops = [
      {
        id: "e2e-sheet-drop",
        x: st.player.x,
        y: st.player.y,
        color: "#78b6ec",
        item: { name: "掉落试刃", slot: "weapon", kind: "equipment", quality: "blue", color: "#78b6ec", desc: "e2e", affixes: [] }
      }
    ];
    api.testApi.renderAll();
    return { mapId: st.currentMapId, drops: st.drops.length };
  });
  await doorPage.waitForFunction(() => document.querySelector("[data-item-index]"), null, { timeout: 10000 });
  await pressFor(doorPage, ".inventory-slot:not(.empty)", 700, true);
  assert.equal((await sheetState(doorPage)).display, "flex", "G：详情条没有打开");
  const doorHit = await doorPage.evaluate(() => {
    const btn = document.getElementById("travelBtn");
    const box = btn.getBoundingClientRect();
    return {
      hidden: btn.classList.contains("hidden"),
      hit: Boolean(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest?.("#travelBtn"))
    };
  });
  assert.equal(doorHit.hidden, false, "G：完成态没有露出前往出口按钮");
  assert.equal(doorHit.hit, true, "G：详情条打开时前往出口按钮被盖住，穿透用例前提不成立");
  await doorPage.locator("#travelBtn").click();
  await doorPage.waitForTimeout(250);
  const doorAfterTravel = await doorPage.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    const toast = document.getElementById("toast");
    return {
      mapId: st.currentMapId,
      sheet: getComputedStyle(document.getElementById("itemSheet")).display,
      paused: window.__ONEKNIFE_E2E__.meta().paused,
      confirmHidden: document.getElementById("travelConfirm").classList.contains("hidden"),
      toast: toast.textContent,
      toastShown: toast.classList.contains("show")
    };
  });
  assert.equal(doorAfterTravel.mapId, doorBefore.mapId, "G：详情条打开时点「前往出口」仍然直接换图了");
  assert.equal(doorAfterTravel.sheet, "flex", "G：被拒的换图把详情条收掉了");
  assert.equal(doorAfterTravel.paused, true, "G：详情条打开时世界不该恢复跑动");
  assert.equal(doorAfterTravel.confirmHidden, true, "G：暂停中不该在详情条后面开换图确认层");
  assert.match(doorAfterTravel.toast, /物品详情/, `G：前往出口被拒的提示没说明详情条退路，实际「${doorAfterTravel.toast}」`);
  assert.equal(doorAfterTravel.toastShown, true, "G：前往出口被拒的提示没有立即显示");

  await doorPage.locator("#interactBtn").click();
  await doorPage.waitForTimeout(250);
  const doorAfterInteract = await doorPage.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    const toast = document.getElementById("toast");
    return {
      drops: st.drops.length,
      sheet: getComputedStyle(document.getElementById("itemSheet")).display,
      paused: window.__ONEKNIFE_E2E__.meta().paused,
      toast: toast.textContent,
      toastShown: toast.classList.contains("show")
    };
  });
  assert.equal(doorAfterInteract.drops, doorBefore.drops, "G：详情条打开时点「交互」仍然拾取了掉落");
  assert.equal(doorAfterInteract.sheet, "flex", "G：被拒的交互把详情条收掉了");
  assert.equal(doorAfterInteract.paused, true, "G：被拒的交互后世界不该恢复跑动");
  assert.match(doorAfterInteract.toast, /物品详情/, `G：交互被拒的提示没说明详情条退路，实际「${doorAfterInteract.toast}」`);
  assert.equal(doorAfterInteract.toastShown, true, "G：交互被拒的提示没有立即显示");

  await doorPage.locator("#itemSheetClose").click();
  await doorPage.waitForFunction(() => window.__ONEKNIFE_E2E__.meta().paused === false, null, { timeout: 5000 });
  await doorPage.locator("#travelBtn").click();
  await doorPage.waitForFunction((prev) => window.__ONEKNIFE_E2E__.testApi.state().currentMapId !== prev, doorBefore.mapId, {
    timeout: 5000
  });
  const doorResumed = await doorPage.evaluate(() => ({
    sheet: getComputedStyle(document.getElementById("itemSheet")).display,
    paused: window.__ONEKNIFE_E2E__.meta().paused
  }));
  assert.equal(doorResumed.sheet, "none", "G：关条后换图时详情条状态异常");
  assert.equal(doorResumed.paused, false, "G：关条后前往出口换图后世界仍暂停");
  assert.equal(doorErrors.length, 0, `G 页面报错：${doorErrors.join(" | ")}`);
  console.log("[item-sheet] G OK：详情条打开时「前往出口 / 交互」均按暂停守卫拒绝并提示退路，条与暂停保留；关条后前往出口恢复可用");
  await doorCtx.close();

  await browser.close();
  console.log(JSON.stringify({ ok: true, geo, afterLong, materialSheet, wideSheet, landToast }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
