// 0.11.156 回归：背包「拆」在手机上只有 15×12、且与战力数字横向重叠（320 宽实测 13+15 > 27px 格子）。
// 拆解又不可逆（装备直接消失），单击即拆的误触代价太大。本用例锁三件事：
//   1. 布局：三个视口下「拆」与战力 / 强化数字都不能重叠，且「拆」在格子内不越界；
//   2. 两段式：第一次点击只进确认态（dataset.confirm=1、无扣物品），3 秒后自动撤销；
//   3. 第二次点击才真正拆解（金币 +10% 价值、材料并入堆叠）。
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

async function layoutAudit(browser, viewport) {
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
  await page.waitForFunction(() => document.querySelector(".salvage-btn"), null, { timeout: 20000 });

  const box = await page.evaluate(() => {
    const slot = document.querySelector('[data-salvage-id="e2e-confirm-sword"]').closest(".inventory-slot");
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
      overlapPower: power ? overlaps(bt, r(power)) : null,
      overlapEnhance: enhance ? overlaps(bt, r(enhance)) : null,
      insideSlot: bt.x >= s.x - 0.5 && bt.right <= s.right + 0.5 && bt.y >= s.y - 0.5 && bt.bottom <= s.bottom + 0.5
    };
  });

  assert.equal(box.overlapPower, false, `${viewport.name}：「拆」压住了战力数字`);
  assert.equal(box.overlapEnhance, false, `${viewport.name}：「拆」压住了强化数字`);
  assert.equal(box.insideSlot, true, `${viewport.name}：「拆」越出了格子边界`);

  const btn = page.locator('[data-salvage-id="e2e-confirm-sword"]');
  await btn.scrollIntoViewIfNeeded();

  // 第一击：只进确认态。
  await btn.click();
  await page.waitForTimeout(150);
  const first = await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const b = document.querySelector('[data-salvage-id="e2e-confirm-sword"]');
    return {
      confirm: b?.dataset.confirm || "",
      confirming: b?.classList.contains("confirming") || false,
      stillHas: st.inventory.some((entry) => entry.id === "e2e-confirm-sword"),
      gold: st.player.gold
    };
  });
  assert.equal(first.confirm, "1", `${viewport.name}：第一次点「拆」应进入确认态`);
  assert.equal(first.confirming, true, `${viewport.name}：确认态应加 .confirming 描边`);
  assert.equal(first.stillHas, true, `${viewport.name}：第一次点「拆」就把装备拆了（不可逆操作不该一击即拆）`);
  assert.equal(first.gold, 500, `${viewport.name}：第一次点「拆」就发钱了`);

  // 第二击：真正拆解。
  await btn.click();
  await page.waitForTimeout(300);
  const second = await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const material = st.inventory.find((entry) => entry.slot === "material");
    return { has: st.inventory.some((entry) => entry.id === "e2e-confirm-sword"), gold: st.player.gold, material: material?.count ?? 0 };
  });
  assert.equal(second.has, false, `${viewport.name}：第二次点「拆」没有拆掉`);
  assert.equal(second.gold - 500, 30, `${viewport.name}：应返还 10% 价值金币（300×0.1=30），实际 ${second.gold - 500}`);
  assert.equal(second.material, 4, `${viewport.name}：返还材料应并入堆叠（3→4），实际 ${second.material}`);

  assert.equal(errors.length, 0, `${viewport.name}：页面报错 ${errors.join(" | ")}`);
  await context.close();
  return box;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const boxes = {};
  for (const viewport of VIEWPORTS) boxes[viewport.name] = await layoutAudit(browser, viewport);

  // 第三段：3 秒后确认态必须自动撤销（避免「点了没反应」之后任何时候再点都算二次确认）。
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const page = await context.newPage();
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.evaluate(SEED);
  await page.waitForFunction(() => document.querySelector(".salvage-btn"), null, { timeout: 20000 });
  const btn = page.locator('[data-salvage-id="e2e-confirm-sword"]');
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await page.waitForTimeout(3400);
  const expired = await page.evaluate(() => {
    const b = document.querySelector('[data-salvage-id="e2e-confirm-sword"]');
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return {
      confirm: b?.dataset.confirm || "",
      confirming: b?.classList.contains("confirming") || false,
      stillHas: st.inventory.some((e) => e.id === "e2e-confirm-sword")
    };
  });
  assert.equal(expired.confirm, "", "3 秒后确认态没有撤销（dataset.confirm 还在）");
  assert.equal(expired.confirming, false, "3 秒后确认态描边没有撤销");
  assert.equal(expired.stillHas, true, "3 秒后的点击被当成二次确认，装备被拆了");
  await context.close();

  await browser.close();
  console.log(JSON.stringify({ ok: true, boxes, expired }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
