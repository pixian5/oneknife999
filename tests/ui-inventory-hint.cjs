// 0.11.70 回归：装备卡右上角「背包 x/12」在手机上只有 42×15，几乎点不中；
// 而且它在触摸端点下去只弹一句说明，玩家多半是想去看背包卡。
// 锁三件事：
//   1. 命中区高度 ≥44（视觉尺寸不变，靠 ::after 扩），且不压到下面的装备格；
//   2. 触摸端点击后，侧栏真的横滑到背包卡（卡片完整进入可视区）；
//   3. 桌面端行为不变（只弹说明，侧栏不横滑）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  { name: "phone-320", width: 320, height: 568, touch: true },
  { name: "phone-390", width: 390, height: 844, touch: true },
  { name: "desktop-1440", width: 1440, height: 900, touch: false }
];

async function audit(browser, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: viewport.touch,
    isMobile: viewport.touch
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  // 先等 deferred CSS 落地：样式没到之前按钮按系统字体排，视觉高会量成 29.875（1440 档实测踩到一次）。
  await waitForDeferredCss(page);
  // HUD 懒包里的装备卡要等它渲染完装备格（此时卡片才有真实尺寸）。
  await page.waitForFunction(() => document.querySelectorAll(".equipment-slot").length >= 6, null, { timeout: 20000 });
  // 手机上装备卡在横向滚动的侧栏深处，先滚进可视区再量（否则 elementFromPoint 在视口外返回 null）。
  await page.evaluate(() => document.querySelector(".equipment-card")?.scrollIntoView({ block: "nearest", inline: "center" }));
  // 侧栏是 scroll-snap 容器，程序化滚动后还会再吸附一次；等按钮中心连续命中它自己再取样。
  await page.waitForFunction(
    () => {
      const el = document.querySelector("#inventoryHint");
      if (!el) return false;
      const box = el.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return hit === el;
    },
    null,
    { timeout: 10000 }
  );

  const geom = await page.evaluate(() => {
    const el = document.querySelector("#inventoryHint");
    const grid = document.querySelector("#equipmentGrid");
    const box = el.getBoundingClientRect();
    const gridBox = grid.getBoundingClientRect();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const hitAt = (dx, dy) => document.elementFromPoint(cx + dx, cy + dy) === el;
    // 逐像素扫，量出「点下去真的落在按钮上」的实际范围（视觉 42×15，靠 ::after 扩）。
    const span = (axis) => {
      let lo = 0;
      let hi = 0;
      const probe = axis === "y" ? (v) => hitAt(0, v) : (v) => hitAt(v, 0);
      for (let v = -1; v >= -34 && probe(v); v -= 1) lo = v;
      for (let v = 1; v <= 34 && probe(v); v += 1) hi = v;
      return { lo, hi };
    };
    const xSpan = span("x");
    const ySpan = span("y");
    return {
      visual: { w: box.width, h: box.height, bottom: box.bottom },
      hitW: xSpan.hi - xSpan.lo + 1,
      hitH: ySpan.hi - ySpan.lo + 1,
      // 判定用屏幕坐标：命中最下沿 y = 中心 + 向下能命中的最大偏移。
      hitBottom: cy + ySpan.hi,
      gridTop: gridBox.y
    };
  });
  assert.ok(geom.hitH >= 44, `${viewport.name}：命中区高 ${geom.hitH}px < 44（视觉 ${Math.round(geom.visual.h)}）`);
  assert.ok(geom.hitW >= 44, `${viewport.name}：命中区宽 ${geom.hitW}px < 44`);
  // 视觉高只要求「还是文本行高、没被抬到 44」：320/390 实测 15，1440 的字体档更大是 15–30。
  assert.ok(geom.visual.h < 40, `${viewport.name}：按钮视觉高 ${geom.visual.h}px 被抬高了（应保持文本行高）`);
  assert.ok(
    geom.hitBottom < geom.gridTop,
    `${viewport.name}：扩出来的命中区压到装备格（${Math.round(geom.hitBottom)} vs ${Math.round(geom.gridTop)}）`
  );

  // 点击行为：触摸端要横滑到背包卡；桌面端保持只弹说明。
  const before = await page.evaluate(() => {
    const panel = document.querySelector(".side-panel");
    return { scrollLeft: panel ? panel.scrollLeft : 0 };
  });
  await page.locator("#inventoryHint").click({ force: true });
  await page.waitForTimeout(320);
  const after = await page.evaluate(() => {
    const panel = document.querySelector(".side-panel");
    const card = document.querySelector(".inventory-card");
    const cardBox = card?.getBoundingClientRect();
    const panelBox = panel?.getBoundingClientRect();
    return {
      scrollLeft: panel ? panel.scrollLeft : 0,
      cardVisible: Boolean(cardBox && panelBox && cardBox.left < panelBox.right && cardBox.right > panelBox.left),
      toast: document.querySelector("#toast")?.textContent?.trim() || ""
    };
  });
  assert.ok(after.toast.includes("背包") || after.toast.includes("战力"), `${viewport.name}：点击后没有说明——${after.toast}`);
  if (viewport.touch) {
    assert.ok(
      after.scrollLeft > before.scrollLeft + 20,
      `${viewport.name}：侧栏没有滑到背包卡（${before.scrollLeft}→${after.scrollLeft}）`
    );
    assert.equal(after.cardVisible, true, `${viewport.name}：滑动后背包卡仍不在可视区`);
  } else {
    assert.ok(Math.abs(after.scrollLeft - before.scrollLeft) <= 1, `${viewport.name}：桌面侧栏不应横滑`);
  }
  assert.equal(errors.length, 0, `${viewport.name}：页面报错 ${errors.join(" | ")}`);
  await context.close();
  return { name: viewport.name, visual: `${Math.round(geom.visual.w)}×${Math.round(geom.visual.h)}`, hit: `${geom.hitW}×${geom.hitH}` };
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const results = [];
  for (const viewport of VIEWPORTS) results.push(await audit(browser, viewport));
  await browser.close();
  console.log(JSON.stringify({ ok: true, results }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
