// 0.11.166 回归：底部浮层打架——失败重试条（z 60）与物品详情条（z 26）同时在底部。
// 之前重试条一出现就把详情条的「拆解 / 关闭」整条盖住，点下去只会触发重试。
// 本用例在真实失败路径上验（不造假元素）：
//   A. 商店懒包拉取失败 → #loadRetryBanner 出现；
//   B. 此时长按背包格 → 详情条抬到重试条上方，两者矩形不相交，三个按钮中心点各自能点到自己；
//   C. toast 也被抬到详情条上方（否则「确认拆解」提示被条压住看不见）；
//   D. 关闭详情条不影响重试条；放开网络点「重试」后条子自己收起。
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
      id: "e2e-banner-sword",
      slot: "weapon",
      name: "灰烬试刃",
      quality: "blue",
      color: "#78b6ec",
      power: 120,
      value: 300,
      desc: "e2e 底部叠放件"
    }
  ];
  api.testApi.renderAll();
};

const rects = (page) =>
  page.evaluate(() => {
    const box = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const display = getComputedStyle(el).display;
      return { x: r.x, y: r.y, w: r.width, h: r.height, top: r.top, right: r.right, bottom: r.bottom, display };
    };
    const hits = (id) => {
      const el = document.getElementById(id);
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { hitSelf: Boolean(hit && (hit === el || el.contains(hit))), hitTag: hit?.tagName || "", hitId: hit?.id || "" };
    };
    const overlap = (a, b) => Boolean(a && b) && !(a.right <= b.x || a.x >= b.right || a.bottom <= b.y || a.y >= b.bottom);
    const sheet = box("itemSheet");
    const banner = box("loadRetryBanner");
    const toast = box("toast");
    return {
      viewport: { w: innerWidth, h: innerHeight },
      sheet,
      banner,
      toast,
      overlapSheetBanner: overlap(sheet, banner),
      overlapSheetToast: overlap(sheet, toast),
      salvage: hits("itemSheetSalvage"),
      equip: hits("itemSheetEquip"),
      close: hits("itemSheetClose"),
      bannerVisible: banner ? banner.display !== "none" && banner.h > 0 : false
    };
  });

async function longPress(page, selector, holdMs = 700) {
  await page
    .locator(selector)
    .first()
    .evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  await page.waitForTimeout(120);
  const box = await page.locator(selector).first().boundingBox();
  assert.ok(box, `${selector} 没有布局盒`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
  await page.waitForTimeout(150);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // 只打挂商店懒包：它是「失败重试条」的真实触发点之一，又不影响背包与详情条。
  let blocking = true;
  await page.route("**/chunks/shop-ui*", async (route) => {
    if (blocking) {
      await route.abort("failed");
      return;
    }
    await route.continue();
  });

  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });

  // 站到首图城镇中心：按 F 才会尝试开店（= 拉商店懒包）。
  // catalog() 是异步的（内部懒 import 目录模块），要先 await 拿到数组再进地图。
  const first = await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog());
  assert.ok(Array.isArray(first) && first.length, "地图目录为空");
  const safe = await page.evaluate((entry) => {
    window.__ONEKNIFE_E2E__.testApi.loadMap(entry.id, entry.safePoint.x, entry.safePoint.y, true);
    return entry.safePoint;
  }, first[0]);
  await page.waitForFunction(
    (point) => {
      const p = window.__ONEKNIFE_E2E__.snapshot().player;
      return Math.abs(p.x - point.x) < 48 && Math.abs(p.y - point.y) < 48;
    },
    safe,
    { timeout: 10000 }
  );
  await page.evaluate(SEED);

  await page.keyboard.press("f");
  await page.waitForFunction(
    () => {
      const banner = document.querySelector("#loadRetryBanner");
      return Boolean(banner) && !banner.hidden;
    },
    null,
    { timeout: 15000 }
  );
  const bannerOnly = await rects(page);
  assert.equal(bannerOnly.bannerVisible, true, "商店懒包失败后没有出现重试条");

  // B：条在场时长按背包格 → 详情条必须抬到条上方，且三个按钮都能点到自己。
  await longPress(page, ".inventory-slot:not(.empty)");
  const both = await rects(page);
  assert.notEqual(both.sheet.display, "none", "长按背包格没有弹出详情条");
  assert.equal(both.bannerVisible, true, "打开详情条把重试条挤掉了（失败出口不能消失）");
  assert.equal(
    both.overlapSheetBanner,
    false,
    `详情条与重试条重叠：sheet=${JSON.stringify(both.sheet)} banner=${JSON.stringify(both.banner)}`
  );
  assert.ok(both.sheet.bottom <= both.viewport.h + 0.5, "详情条越出视口底部");
  for (const [label, info] of [
    ["拆解", both.salvage],
    ["穿戴", both.equip],
    ["关闭", both.close]
  ]) {
    assert.equal(info.hitSelf, true, `「${label}」中心点被别的元素盖住（命中 ${info.hitTag}#${info.hitId}）`);
  }

  // C：toast 也在底部，打开详情条后要抬到条上方。
  await page.evaluate(() => document.getElementById("inventoryHint").click());
  await page.waitForTimeout(250);
  const withToast = await rects(page);
  assert.equal(withToast.toast.display !== "none", true, "toast 没有出现，无法验证叠放");
  assert.equal(
    withToast.overlapSheetToast,
    false,
    `toast 压在详情条上：toast=${JSON.stringify(withToast.toast)} sheet=${JSON.stringify(withToast.sheet)}`
  );

  // D：关闭详情条后重试条仍在，且回落到底部原位。
  await page.locator("#itemSheetClose").click();
  await page.waitForTimeout(150);
  const closed = await rects(page);
  assert.equal(closed.sheet.display, "none", "点关闭后详情条没收起");
  assert.equal(closed.bannerVisible, true, "关闭详情条把重试条也收掉了");
  assert.ok(Math.abs(closed.banner.bottom - bannerOnly.banner.bottom) < 1, "重试条位置被详情条改动后没有复位");

  // 放开网络点重试：条子自愈收起。
  blocking = false;
  await page.locator("#loadRetryBtn").click();
  await page.waitForFunction(
    () => {
      const banner = document.querySelector("#loadRetryBanner");
      return !banner || banner.hidden;
    },
    null,
    { timeout: 15000 }
  );

  // 重试必须真的换 URL 重新取包（同 URL 的失败会被浏览器模块表记住），恢复后按 F 能开店。
  await page.keyboard.press("f");
  await page.waitForFunction(
    () => {
      const card = document.querySelector("#shopCard");
      return Boolean(card) && !card.classList.contains("hidden");
    },
    null,
    { timeout: 15000 }
  );

  assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
  console.log(
    JSON.stringify(
      { ok: true, bannerOnly: bannerOnly.banner, both: { sheet: both.sheet, banner: both.banner }, toast: withToast.toast },
      null,
      2
    )
  );
  await context.close();
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
