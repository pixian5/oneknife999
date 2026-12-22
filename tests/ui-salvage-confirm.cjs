// 0.11.156 起的「拆解不可逆要先确认」回归；0.11.164 起触屏改走长按详情条。
// 锁四件事：
//   1. 布局（桌面 1024）：格内「拆」不压战力 / 强化数字、不越出格子；
//   2. 触屏（320 / 390）：格内「拆」隐藏——27px 格子塞不进 44px 目标，再小的块只能靠猜；
//   3. 触屏长按 → 底部详情条：按钮 ≥44px，条内「拆解」同样两段式，3 秒不点自动撤销；
//   4. 桌面格内「拆」两段式不变：第一击只进确认态、3 秒后撤销、第二击才真的拆（金币 +10%、材料并入堆叠）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, touch: true },
  { name: "390", width: 390, height: 844, touch: true },
  { name: "1024", width: 1024, height: 768, touch: false }
];

const SEED = () => {
  const api = window.__ONEKNIFE_E2E__;
  const st = api.testApi.state();
  st.player.gold = 500;
  st.inventory = [
    {
      id: "e2e-confirm-sword",
      slot: "weapon",
      name: "灰烬试刃",
      quality: "blue",
      color: "#78b6ec",
      power: 120,
      value: 300,
      enhance: 3,
      desc: "e2e 拆解件"
    },
    { id: "e2e-confirm-material", slot: "material", name: "黑铁矿石", quality: "blue", color: "#78b6ec", count: 3, power: 0 }
  ];
  api.testApi.renderAll();
};

// 长按背包格：按下 → 等过 480ms 阈值 → 抬起。返回是否弹出了详情条。
async function longPress(page, selector, holdMs = 700) {
  // 移动端分区内有独立纵向滚动，先滚到分区中心再长按。
  await page
    .locator(selector)
    .first()
    .evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  await page.waitForTimeout(120);
  const box = await page.locator(selector).first().boundingBox();
  assert.ok(box, `${selector} 没有布局盒，无法长按`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
  await page.waitForTimeout(80);
  return page.evaluate(() => getComputedStyle(document.getElementById("itemSheet")).display !== "none");
}

async function seedPage(browser, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: viewport.touch,
    isMobile: viewport.touch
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

async function layoutAudit(browser, viewport) {
  const { context, page, errors } = await seedPage(browser, viewport);
  const box = await page.evaluate(() => {
    const slot = document.querySelector(".inventory-slot:not(.empty)");
    const btn = slot.querySelector(".salvage-btn");
    const power = slot.querySelector(".slot-power");
    const enhance = slot.querySelector(".enhance");
    const r = (el) => {
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom };
    };
    const overlaps = (a, b) => !(a.right <= b.x || a.x >= b.right || a.bottom <= b.y || a.y >= b.bottom);
    const s = r(slot);
    const bt = r(btn);
    return {
      slot: { w: Math.round(s.w), h: Math.round(s.h) },
      btn: { w: Math.round(bt.w), h: Math.round(bt.h) },
      btnDisplay: getComputedStyle(btn).display,
      overlapPower: power ? overlaps(bt, r(power)) : null,
      overlapEnhance: enhance ? overlaps(bt, r(enhance)) : null,
      insideSlot: bt.x >= s.x - 0.5 && bt.right <= s.right + 0.5 && bt.y >= s.y - 0.5 && bt.bottom <= s.bottom + 0.5
    };
  });

  if (viewport.touch) {
    // 0.11.164：触屏一律隐藏格内「拆」，改长按详情条（44px 按钮）。
    assert.equal(box.btnDisplay, "none", `${viewport.name}：触屏上格内「拆」应隐藏（27px 格塞不下 44px 目标）`);
  } else {
    assert.notEqual(box.btnDisplay, "none", `${viewport.name}：桌面格内「拆」应可见`);
    assert.equal(box.overlapPower, false, `${viewport.name}：「拆」压住了战力数字`);
    assert.equal(box.overlapEnhance, false, `${viewport.name}：「拆」压住了强化数字`);
    assert.equal(box.insideSlot, true, `${viewport.name}：「拆」越出了格子边界`);
  }
  assert.equal(errors.length, 0, `${viewport.name}：页面报错 ${errors.join(" | ")}`);
  await context.close();
  return box;
}

async function desktopSalvageFlow(browser) {
  const { context, page, errors } = await seedPage(browser, { name: "1024", width: 1024, height: 768, touch: false });
  const btn = page.locator('[data-salvage-id="e2e-confirm-sword"]');
  await btn.scrollIntoViewIfNeeded();

  // 第一击：只进确认态。
  await btn.click();
  await page.waitForTimeout(150);
  const first = await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    const b = document.querySelector('[data-salvage-id="e2e-confirm-sword"]');
    return {
      confirm: b?.dataset.confirm || "",
      confirming: b?.classList.contains("confirming") || false,
      stillHas: st.inventory.some((entry) => entry.id === "e2e-confirm-sword"),
      gold: st.player.gold
    };
  });
  assert.equal(first.confirm, "1", "第一次点「拆」应进入确认态");
  assert.equal(first.confirming, true, "确认态应加 .confirming 描边");
  assert.equal(first.stillHas, true, "第一次点「拆」就把装备拆了（不可逆操作不该一击即拆）");
  assert.equal(first.gold, 500, "第一次点「拆」就发钱了");

  // 第二击：真正拆解。
  await btn.click();
  await page.waitForTimeout(300);
  const second = await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    const material = st.inventory.find((entry) => entry.slot === "material");
    return { has: st.inventory.some((entry) => entry.id === "e2e-confirm-sword"), gold: st.player.gold, material: material?.count ?? 0 };
  });
  assert.equal(second.has, false, "第二次点「拆」没有拆掉");
  assert.equal(second.gold - 500, 30, `应返还 10% 价值金币（300×0.1=30），实际 ${second.gold - 500}`);
  assert.equal(second.material, 4, `返还材料应并入堆叠（3→4），实际 ${second.material}`);

  // 0.11.175：确认窗口是 5 秒（CONFIRM_WINDOW_MS），超时后必须自动撤销。
  await page.evaluate(SEED);
  await page.waitForFunction(() => document.querySelector('[data-salvage-id="e2e-confirm-sword"]'), null, { timeout: 10000 });
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await page.waitForTimeout(5400);
  const expired = await page.evaluate(() => {
    const b = document.querySelector('[data-salvage-id="e2e-confirm-sword"]');
    return { confirm: b?.dataset.confirm || "", confirming: b?.classList.contains("confirming") || false };
  });
  assert.equal(expired.confirm, "", "5 秒后确认态没有撤销（dataset.confirm 还在）");
  assert.equal(expired.confirming, false, "5 秒后确认态描边没有撤销");

  assert.equal(errors.length, 0, `桌面拆解流页面报错 ${errors.join(" | ")}`);
  await context.close();
  return { goldGain: second.gold - 500, materialCount: second.material };
}

async function touchSheetFlow(browser) {
  const { context, page, errors } = await seedPage(browser, { name: "390", width: 390, height: 844, touch: true });

  // 长按装备格 → 详情条出现，按钮 ≥44px。
  assert.equal(await longPress(page, ".inventory-slot:not(.empty)"), true, "长按装备格没有弹出详情条");
  const sheet = await page.evaluate(() => {
    const read = (id) => {
      const el = document.getElementById(id);
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), display: getComputedStyle(el).display };
    };
    return {
      equip: read("itemSheetEquip"),
      salvage: read("itemSheetSalvage"),
      close: read("itemSheetClose"),
      name: document.getElementById("itemSheetName").textContent,
      salvageLabel: document.getElementById("itemSheetSalvage").textContent.trim(),
      stillHas: window.__ONEKNIFE_E2E__.testApi.state().inventory.some((entry) => entry.id === "e2e-confirm-sword")
    };
  });
  assert.match(sheet.name, /灰烬试刃/, `详情条标题不对：${sheet.name}`);
  assert.equal(sheet.stillHas, true, "长按顺手把装备穿上了（长按只该弹详情，不该穿戴）");
  for (const [label, size] of [
    ["穿戴", sheet.equip],
    ["拆解", sheet.salvage],
    ["关闭", sheet.close]
  ]) {
    assert.notEqual(size.display, "none", `详情条「${label}」被隐藏了`);
    assert.ok(size.h >= 44 && size.w >= 44, `详情条「${label}」不足 44px：${size.w}×${size.h}`);
  }
  assert.equal(sheet.salvageLabel, "拆解", `详情条拆解按钮初始文案应为「拆解」，实际「${sheet.salvageLabel}」`);

  // 条内两段式：第一击只进确认态，5 秒不点自动撤销。
  await page.locator("#itemSheetSalvage").click();
  await page.waitForTimeout(120);
  const confirmState = await page.evaluate(() => ({
    label: document.getElementById("itemSheetSalvage").textContent.trim(),
    stillHas: window.__ONEKNIFE_E2E__.testApi.state().inventory.some((entry) => entry.id === "e2e-confirm-sword")
  }));
  assert.match(confirmState.label, /确认拆解/, `第一击应变成确认文案，实际「${confirmState.label}」`);
  assert.equal(confirmState.stillHas, true, "详情条第一击就把装备拆了");

  // 0.11.191：确认态期间关条再重开，按钮必须回到「拆解」且不带 .confirming 红态
  // （收编到公共工厂后由 handler.clear() 负责，手写版本靠裸 timer，容易残留）。
  await page.locator("#itemSheetClose").click();
  await page.waitForTimeout(120);
  const reopened = await longPress(page, ".inventory-slot:not(.empty)");
  const reopenState = await page.evaluate(() => ({
    label: document.getElementById("itemSheetSalvage").textContent.trim(),
    confirming: document.getElementById("itemSheetSalvage").classList.contains("confirming")
  }));
  assert.equal(reopened, true, "重开详情条失败（长按未生效）");
  assert.equal(reopenState.label, "拆解", `重开后按钮文案应回到「拆解」，实际「${reopenState.label}」`);
  assert.equal(reopenState.confirming, false, "重开后仍残留确认红态");
  await page.waitForTimeout(5300);
  const reverted = await page.evaluate(() => document.getElementById("itemSheetSalvage").textContent.trim());
  assert.equal(reverted, "拆解", `5 秒后确认态应自动撤销，实际「${reverted}」`);

  // 再点两次：真正拆解，金币 +30、材料 3→4。
  await page.locator("#itemSheetSalvage").click();
  await page.waitForTimeout(100);
  await page.locator("#itemSheetSalvage").click();
  await page.waitForTimeout(300);
  const done = await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    const material = st.inventory.find((entry) => entry.slot === "material");
    return {
      has: st.inventory.some((entry) => entry.id === "e2e-confirm-sword"),
      gold: st.player.gold,
      material: material?.count ?? 0,
      sheetHidden: getComputedStyle(document.getElementById("itemSheet")).display === "none"
    };
  });
  assert.equal(done.has, false, "详情条二次确认后没有拆掉");
  assert.equal(done.gold - 500, 30, `详情条拆解应返还 30 金币，实际 ${done.gold - 500}`);
  assert.equal(done.material, 4, `详情条拆解材料应 3→4，实际 ${done.material}`);
  assert.equal(done.sheetHidden, true, "拆解完成后详情条应自动收起");

  assert.equal(errors.length, 0, `触屏详情条流页面报错 ${errors.join(" | ")}`);
  await context.close();
  return { goldGain: done.gold - 500, materialCount: done.material };
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const boxes = {};
  for (const viewport of VIEWPORTS) boxes[viewport.name] = await layoutAudit(browser, viewport);
  const desktop = await desktopSalvageFlow(browser);
  const touch = await touchSheetFlow(browser);
  await browser.close();
  console.log(JSON.stringify({ ok: true, boxes, desktop, touch }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
