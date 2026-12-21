// 0.11.168 回归：底部能力条与 toast 的叠放。
//
// 背景：`.toast` 的 bottom 写死 100px。桌面能力条 fixed 109px、手机能力条 static 150px，
// 于是 toast 会压进能力条：桌面低 10px、390×640 低 51px。两步确认（第二次点击才扣钱强化）
// 全靠 toast 报「消耗多少金币 / 成功率」——被压在技能键上等于让人闭眼花钱。
// 本用例验：
//   A. 390×640 触屏：点装备槽 → toast 底边不高过能力条顶边；再次点击真能强化（金币减少、+1）；
//   B. 1280×800 桌面：同一断言（顺带钉住桌面也不再贴边）；
//   C. 320×640：toast 完整落在视口内且不压能力条。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function prepare(page) {
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const state = api.state();
    state.player.gold = 99999;
    state.player.equipment = {
      weapon: { id: "e2e-toast-blade", slot: "weapon", name: "试刃", quality: "blue", power: 50, value: 50, enhance: 0, affixes: [] }
    };
    api.renderAll();
  });
  await page.waitForTimeout(200);
  const slot = page.locator('#equipmentGrid [data-equip-slot="weapon"]');
  await slot.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  await page.waitForTimeout(200);
  return slot;
}

const measure = (page) =>
  page.evaluate(() => {
    const toast = document.querySelector("#toast");
    const bar = document.querySelector(".action-bar");
    const t = toast.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const state = window.__ONEKNIFE_E2E__.testApi.state();
    return {
      toast: { top: Math.round(t.top), bottom: Math.round(t.bottom), left: Math.round(t.left), right: Math.round(t.right) },
      bar: { top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height) },
      viewport: { w: window.innerWidth, h: window.innerHeight },
      toastText: toast.textContent.trim(),
      toastShown: getComputedStyle(toast).opacity,
      enhance: state.player.equipment?.weapon?.enhance || 0,
      gold: state.player.gold,
      barVar: getComputedStyle(document.documentElement).getPropertyValue("--actionbar-h").trim()
    };
  });

async function checkViewport(browser, viewport, label, expectEnhance) {
  const context = await browser.newContext({
    viewport,
    hasTouch: viewport.width <= 760,
    isMobile: viewport.width <= 760
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  const slot = await prepare(page);

  await slot.click();
  await page.waitForTimeout(180);
  const first = await measure(page);
  assert.match(first.toastText, /再次点击/, `第一次点击没有出现两步确认提示：${first.toastText}`);
  assert.equal(first.toastShown !== "0", true, "toast 没有显示");
  assert.ok(first.barVar.endsWith("px"), `--actionbar-h 没写进 CSS 变量：${first.barVar}`);
  assert.ok(
    first.toast.bottom <= first.bar.top + 1,
    `${label}：toast 底边 ${first.toast.bottom} 压进能力条（条顶 ${first.bar.top}，重叠 ${first.toast.bottom - first.bar.top}px）`
  );
  assert.ok(first.toast.top >= 0, `${label}：toast 顶边 ${first.toast.top} 跑到视口外`);
  assert.ok(first.toast.right <= first.viewport.w + 1, `${label}：toast 右边界 ${first.toast.right} 超出视口 ${first.viewport.w}`);

  // 第二次点击：真的强化，说明提示看得见也点得准。
  await slot.click();
  await page.waitForTimeout(250);
  const second = await measure(page);
  assert.equal(second.enhance, expectEnhance, `${label}：第二次点击没有强化到 +${expectEnhance}（当前 +${second.enhance}）`);
  assert.ok(second.gold < first.gold, `${label}：强化没扣金币（${first.gold} → ${second.gold}）`);

  assert.equal(errors.length, 0, `${label}：页面报错 ${errors.join(" | ")}`);
  console.log(
    `[toast-bar] ${label} OK：能力条 ${first.bar.height}px / --actionbar-h=${first.barVar}，toast 底边 ${first.toast.bottom} ≤ 条顶 ${first.bar.top}，强化 +${second.enhance}，金币 ${first.gold}→${second.gold}`
  );
  await context.close();
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  await checkViewport(browser, { width: 390, height: 640 }, "A 触屏 390×640", 1);
  await checkViewport(browser, { width: 1280, height: 800 }, "B 桌面 1280×800", 1);
  await checkViewport(browser, { width: 320, height: 640 }, "C 窄屏 320×640", 1);
  await browser.close();
  console.log(JSON.stringify({ ok: true }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
