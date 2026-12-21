// 0.11.61 触摸端的「F 键」：手机上只有键盘能拾取装备、开宝箱、进传送门、在城镇开杂货商，
// 触屏玩家永远走不到这些节点（金币 / 药水走近自动捡，唯独装备与交互点要按 F）。
// 画布左下补的 #interactBtn 直接调 collectDrops()，与按 F 走完全同一条链路。
//
// 这个用例锁四件事：
//   1. 320 与 480×320 两档按钮可见、≥44×44、完全落在画布内、与暂停键留 ≥4px 间距；
//   2. 脚下放一件装备掉落后点按钮，装备真的进背包、掉落消失（手机能捡装备）；
//   3. 城镇内点按钮能打开商店，且侧栏会滚到 #shopCard 真可见（否则「开了但看不见」）；
//   4. 再点一次能关掉商店，开关语义与 F 一致。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  { name: "phone-xs-320", width: 320, height: 568 },
  { name: "landscape-480x320", width: 480, height: 320 }
];

async function audit(browser, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);

  // 1) 几何：在画布内、达触摸下限、与暂停键不重叠
  const geo = await page.evaluate(() => {
    const R = (el) => {
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
    };
    return {
      btn: R(document.querySelector("#interactBtn")),
      pause: R(document.querySelector("#pauseBtn")),
      canvas: R(document.querySelector("#canvasWrap")),
      visible: getComputedStyle(document.querySelector("#interactBtn")).display !== "none"
    };
  });
  assert.equal(geo.visible, true, `${viewport.name}：交互键不可见`);
  assert.ok(geo.btn.w >= 44 && geo.btn.h >= 44, `${viewport.name}：交互键 ${geo.btn.w}×${geo.btn.h} 小于 44`);
  assert.ok(
    geo.btn.l >= geo.canvas.l - 1 && geo.btn.r <= geo.canvas.r + 1 && geo.btn.b <= geo.canvas.b + 1,
    `${viewport.name}：交互键探出画布`
  );
  assert.ok(geo.btn.l - geo.pause.r >= 4, `${viewport.name}：交互键与暂停键只隔 ${Math.round(geo.btn.l - geo.pause.r)}px`);

  // 2) 装备拾取：脚下放一件装备，点按钮应进背包
  const pickup = await page.evaluate(() => {
    const s = window.__ONEKNIFE_E2E__.testApi.state();
    s.drops.length = 0;
    s.drops.push({
      id: "e2e-interact-drop",
      x: s.player.x,
      y: s.player.y,
      // render.js 画掉落光圈用的是 drop.color（不是 item.color），缺了会 gradient.addColorStop 抛错
      color: "#78b6ec",
      item: { name: "测试短剑", slot: "weapon", kind: "equipment", quality: "blue", color: "#78b6ec", desc: "e2e", affixes: [] }
    });
    return { drops: s.drops.length, inv: (s.inventory || []).length };
  });
  assert.equal(pickup.drops, 1);
  await page.click("#interactBtn");
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().drops.length === 0, null, { timeout: 3000 });
  const afterPickup = await page.evaluate(() => {
    const s = window.__ONEKNIFE_E2E__.testApi.state();
    return { drops: s.drops.length, inv: (s.inventory || []).length };
  });
  assert.ok(afterPickup.inv > pickup.inv, `${viewport.name}：点交互键后装备没有进背包`);

  // 3) 城镇内开商店：先把玩家挪进城镇、把宝箱标记为已领，避免抢走这一次点击
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const s = api.testApi.state();
    const town = api.modules.runtime.activeMap().townRect;
    s.player.x = town.x + town.w / 2;
    s.player.y = town.y + town.h / 2;
    api.modules.runtime.mapProgress().resourceClaimed = true;
    api.testApi.renderAll();
  });
  let opened = false;
  for (let attempt = 0; attempt < 3 && !opened; attempt += 1) {
    await page.click("#interactBtn");
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().shopOpen === true, null, { timeout: 3000 }).catch(() => {});
    opened = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().shopOpen === true);
  }
  assert.equal(opened, true, `${viewport.name}：城镇内点交互键没有打开商店`);

  // 4) 打开后商店卡必须真在视野里（手机侧栏是横排卡片，不滚过去等于没开）
  if (process.env.INTERACT_DEBUG) {
    const snap = await page.evaluate(() => {
      const card = document.querySelector("#shopCard");
      const panel = card.closest(".side-panel");
      const c = card.getBoundingClientRect();
      const p = panel.getBoundingClientRect();
      return {
        opened: window.__ONEKNIFE_E2E__.testApi.state().shopOpen,
        hidden: card.classList.contains("hidden"),
        card: [Math.round(c.left), Math.round(c.right), Math.round(c.top), Math.round(c.bottom)],
        panel: [Math.round(p.left), Math.round(p.right)],
        sl: Math.round(panel.scrollLeft)
      };
    });
    console.error("DEBUG", viewport.name, JSON.stringify(snap));
  }
  await page.waitForFunction(
    () => {
      const card = document.querySelector("#shopCard");
      const panel = card && card.closest(".side-panel");
      if (!card || card.classList.contains("hidden")) return false;
      const c = card.getBoundingClientRect();
      // 手机竖屏：卡片在侧栏横排里，必须滚到面板可见范围；
      // 紧凑横屏：侧栏只剩玩家卡，商店卡被抬成画布右侧浮层（position:fixed），
      // 此时 panel 与卡片无关，改为断言「卡片真的有尺寸并落在屏幕内」。
      if (c.width <= 20 || c.height <= 20) return false;
      if (c.left < -2 || c.right > window.innerWidth + 2) return false;
      if (!panel || card.closest(".side-panel") !== panel) return true;
      const p = panel.getBoundingClientRect();
      return c.left >= p.left - 2 && c.right <= p.right + 2;
    },
    null,
    { timeout: 3000 }
  );

  // 5) 关店。
  // 0.11.170 起竖屏的商店被抬成视口浮层，浮层会盖住画布左下的「交互」按钮——
  // 这是有意的（浮层上首行就是 44px 的「关闭」）。所以先判断按钮是否真能被点到：
  // 被盖住就点浮层里的「关闭」，没被盖住仍走原来的「交互」按钮切换。
  const interactCovered = await page.evaluate(() => {
    const btn = document.querySelector("#interactBtn");
    const r = btn.getBoundingClientRect();
    const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
    const card = document.querySelector("#shopCard");
    return Boolean(hit && card && card.contains(hit));
  });
  if (interactCovered) {
    await page.click("#shopClose");
  } else {
    await page.click("#interactBtn");
  }
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().shopOpen === false, null, { timeout: 3000 });

  // 6) 键盘 F 仍要能开店 / 关店（浮层盖住画布时，F 是玩家唯一的切换入口）
  await page.keyboard.press("f");
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().shopOpen === true, null, { timeout: 3000 });
  await page.keyboard.press("f");
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().shopOpen === false, null, { timeout: 3000 });

  assert.equal(errors.length, 0, `${viewport.name}：页面报错 ${errors.join(" | ")}`);
  await context.close();
  return { name: viewport.name, btn: `${Math.round(geo.btn.w)}×${Math.round(geo.btn.h)}` };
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
