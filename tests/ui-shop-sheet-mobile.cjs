// 0.11.170 回归：手机竖屏的城镇商店要是一块能逛的浮层，而不是侧栏里 172px 高的「一扇小窗」。
//
// 背景：竖屏时侧栏是一行 140–172px 高的横滑卡片，商店是最后一张卡。商店内容约 1,140px，
// 于是玩家要在 172px 的窗口里滚约 7 屏，还和侧栏的横滑叠成双向滚动（390×844 / 320×640 实测）。
// 现在竖屏照横屏（0.11.61）的做法把打开的商店抬成视口浮层：满宽、上到顶、下让开能力条、自己纵向滚，标题行吸顶。
// 本用例验：
//   A. 390×844：浮层宽 ≥ 视口 − 20、高 ≥ 60% 视口；首屏能看到 ≥ 4 个商品行（旧版只有 1 行）；
//      滚到底部「重铸」按钮整块可见；点「关闭」后卡回侧栏（position 不再 fixed）。
//   B. 320×640：同上（浮层高度跟着能力条走，不与能力条相交）。
//   C. 640×360 横屏：仍走旧的右侧窄浮层（宽 ≤ 80% 视口），不被竖屏规则顶成全宽。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function openShop(page) {
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  const entry = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog()))[0];
  await page.evaluate((payload) => window.__ONEKNIFE_E2E__.testApi.loadMap(payload.id, payload.x, payload.y, true), {
    id: entry.id,
    x: entry.safePoint.x,
    y: entry.safePoint.y
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const state = api.state();
    state.player.gold = 9999;
    state.player.marks = 20;
    state.reforgeLocks = {};
    state.player.equipment = {
      weapon: {
        id: "e2e-sheet-blade",
        slot: "weapon",
        name: "试刃",
        quality: "purple",
        power: 100,
        value: 100,
        enhance: 0,
        affixes: [
          { label: "攻击", value: 12, percent: false },
          { label: "暴击", value: 5, percent: true }
        ]
      }
    };
    api.renderAll();
  });
  await page.keyboard.press("f");
  await page.waitForFunction(
    () => {
      const card = document.querySelector("#shopCard");
      return Boolean(card) && !card.classList.contains("hidden");
    },
    null,
    { timeout: 15000 }
  );
  await page.waitForTimeout(250);
}

const layout = (page) =>
  page.evaluate(() => {
    const card = document.querySelector("#shopCard");
    const heading = card.querySelector(".section-heading");
    const close = card.querySelector("#shopClose");
    const button = card.querySelector("[data-reforge]");
    const bar = document.querySelector(".action-bar");
    const cs = getComputedStyle(card);
    const rect = (n) => {
      const b = n.getBoundingClientRect();
      return {
        top: Math.round(b.top),
        bottom: Math.round(b.bottom),
        left: Math.round(b.left),
        right: Math.round(b.right),
        w: Math.round(b.width),
        h: Math.round(b.height)
      };
    };
    const cardBox = rect(card);
    // 首屏能看到几个商品行（完全落在卡片可视区内）
    const visibleGoods = [...card.querySelectorAll(".shop-good")].filter((row) => {
      const b = row.getBoundingClientRect();
      return b.top >= cardBox.top - 1 && b.bottom <= cardBox.bottom + 1;
    }).length;
    return {
      position: cs.position,
      card: cardBox,
      heading: rect(heading),
      close: rect(close),
      button: button ? rect(button) : null,
      bar: rect(bar),
      scrollTop: Math.round(card.scrollTop),
      scrollH: card.scrollHeight,
      clientH: card.clientHeight,
      visibleGoods,
      vw: window.innerWidth,
      vh: window.innerHeight
    };
  });

async function runPortrait(browser, viewport, label) {
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await openShop(page);

  const opened = await layout(page);
  assert.equal(opened.position, "fixed", `${label}：商店没有抬成浮层（position=${opened.position}）`);
  assert.ok(opened.card.w >= opened.vw - 20, `${label}：浮层宽 ${opened.card.w} 不足视口 ${opened.vw} − 20`);
  assert.ok(opened.card.h >= opened.vh * 0.6, `${label}：浮层高 ${opened.card.h} 不到视口的 60%（${opened.vh}）`);
  assert.ok(opened.card.bottom <= opened.bar.top + 1, `${label}：浮层底边 ${opened.card.bottom} 压住能力条顶 ${opened.bar.top}`);
  assert.ok(opened.card.top >= 0, `${label}：浮层顶边 ${opened.card.top} 跑到视口外`);
  assert.ok(opened.visibleGoods >= 4, `${label}：首屏只看到 ${opened.visibleGoods} 个商品行（旧版 1 行，要 ≥4）`);
  assert.ok(opened.close.h >= 44, `${label}：关闭按钮高 ${opened.close.h} < 44`);
  assert.ok(opened.close.bottom <= opened.card.bottom, `${label}：关闭按钮跑到浮层外面，滚下去就关不掉`);

  // 滚到底：标题行吸顶、重铸按钮整块可见
  await page.evaluate(() => {
    const card = document.querySelector("#shopCard");
    card.scrollTop = card.scrollHeight;
  });
  await page.waitForTimeout(250);
  const scrolled = await layout(page);
  assert.ok(scrolled.scrollTop > 0, `${label}：浮层内容没有滚动空间（scrollHeight=${scrolled.scrollH} clientHeight=${scrolled.clientH}）`);
  assert.ok(
    scrolled.heading.top >= scrolled.card.top - 1 && scrolled.heading.bottom <= scrolled.card.bottom,
    `${label}：滚到底后标题行没吸在浮层顶部（标题 ${scrolled.heading.top}..${scrolled.heading.bottom}，浮层 ${scrolled.card.top}..${scrolled.card.bottom}）`
  );
  assert.ok(scrolled.button, `${label}：滚动后没找到重铸按钮`);
  assert.ok(
    scrolled.button.bottom <= scrolled.card.bottom + 1 && scrolled.button.top >= scrolled.card.top - 1,
    `${label}：滚到底后重铸按钮不在可视区（${scrolled.button.top}..${scrolled.button.bottom} vs ${scrolled.card.top}..${scrolled.card.bottom}）`
  );

  // 关闭后回到侧栏，不再 fixed
  await page.locator("#shopClose").click();
  await page.waitForTimeout(300);
  const closed = await page.evaluate(() => {
    const card = document.querySelector("#shopCard");
    return { hidden: card.classList.contains("hidden"), position: getComputedStyle(card).position };
  });
  assert.equal(closed.hidden, true, `${label}：点关闭后商店没隐藏`);
  assert.notEqual(closed.position, "fixed", `${label}：关闭后商店仍是 fixed 浮层（${closed.position}）`);

  assert.equal(errors.length, 0, `${label}：页面报错 ${errors.join(" | ")}`);
  console.log(
    `[shop-sheet] ${label} OK：浮层 ${opened.card.w}×${opened.card.h}（视口 ${opened.vw}×${opened.vh}），首屏 ${opened.visibleGoods} 行商品，滚 ${scrolled.scrollH - scrolled.clientH}px 到底，标题吸顶、重铸按钮可见，关闭后回侧栏`
  );
  await context.close();
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  await runPortrait(browser, { width: 390, height: 844 }, "A 竖屏 390×844");
  await runPortrait(browser, { width: 320, height: 640 }, "B 竖屏 320×640");

  // C：横屏短屏仍走旧窄浮层，不被竖屏规则顶成全宽
  {
    const context = await browser.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await openShop(page);
    const landscape = await layout(page);
    assert.equal(landscape.position, "fixed", `C 横屏 640×360：商店不是浮层（position=${landscape.position}）`);
    assert.ok(landscape.card.w <= landscape.vw * 0.8, `C 横屏 640×360：浮层宽 ${landscape.card.w} 超过视口 80%（竖屏规则串档了）`);
    console.log(`[shop-sheet] C OK：横屏 640×360 仍为右侧窄浮层 ${landscape.card.w}×${landscape.card.h}`);
    await context.close();
  }

  await browser.close();
  console.log(JSON.stringify({ ok: true }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
