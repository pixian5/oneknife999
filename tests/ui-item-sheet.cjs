// 0.11.164 回归：背包格长按详情条。
// 背景：触屏上背包格只有 27–41px，格内「拆」18×12 根本点不准，而拆解不可逆。
// 本用例锁四件事：
//   1. 短按不变：点格子仍然直接穿戴（详情条不该拦常用操作）；
//   2. 长按只弹条：长按装备格 → 详情条出现、装备**没有**被穿上，随后的 click 不能补穿一次；
//   3. 320 窄屏几何：详情条完整落在视口内，三个按钮 ≥44px 且互不重叠；
//   4. 材料没有穿戴/拆解：材料格只显示信息 + 关闭。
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

async function pressFor(page, selector, holdMs) {
  await revealSlot(page, selector);
  const box = await page.locator(selector).first().boundingBox();
  assert.ok(box, `${selector} 没有布局盒`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
  await page.waitForTimeout(100);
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
  await pressFor(narrow.page, ".inventory-slot:not(.empty)", 700);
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
  await pressFor(narrow.page, ".inventory-slot", 700);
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
  await pressFor(wide.page, ".inventory-slot:not(.empty)", 700);
  const wideSheet = await sheetState(wide.page);
  assert.notEqual(wideSheet.display, "none", "桌面长按装备格没有弹出详情条");
  assert.deepEqual(await inventoryState(wide.page), wideBefore, "桌面长按后又动了一次背包（长按只该弹条）");
  assert.equal(wide.errors.length, 0, `桌面页面报错 ${wide.errors.join(" | ")}`);
  await wide.context.close();

  await browser.close();
  console.log(JSON.stringify({ ok: true, geo, afterLong, materialSheet, wideSheet }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
