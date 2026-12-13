// 0.11.59 商店卡小屏可用性：手机上此前 overflow:hidden，5 件商品 + 4 行印记 + 重铸行
// 远超一屏（390×844 溢出 328px），下半截被直接裁掉；购买/重铸/关闭又是 border:0;padding:0
// 的 .link-button，只剩 15px 高（39/52/20px 宽），手指点不中。
//
// 这个用例锁三件事（只在 ≤760 的手机档；桌面侧栏保持原密度）：
//   1. 商店卡自身可滚，且真的能滚到底（scrollTop 能变）；
//   2. 购买 / 重铸 / 关闭都是 ≥44×44；
//   3. 抬按钮后文字区没有被挤死（≥70px），商品行高 ≤64。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const VIEWPORTS = [
  { name: "phone-xs-320", width: 320, height: 568, minInfo: 70 },
  { name: "phone-390", width: 390, height: 844, minInfo: 85 }
];

// 注入与 render-hud-panels.js 一致的商店行结构：只为了量 CSS 几何，
// 真实打开商店需要走进城镇（夹具不寻路）。
function seedShop() {
  const G = (i, px) =>
    `<div class="shop-good"><img class="shop-good-ico" src="assets/goods-potion.webp" alt=""><div class="shop-good-info"><strong>商品${i}</strong><small>恢复 40% 生命，冷却 3 秒</small></div><button class="link-button" data-buy="potion">${px} 金币</button></div>`;
  const M = (i) =>
    `<div class="shop-good unaffordable"><img class="shop-good-ico" src="assets/equip-medal.webp" alt=""><div class="shop-good-info"><strong>印记${i}</strong><small>绑定过渡橙装 · 戒指 · 战力 128</small></div><button class="link-button" data-buy-marks="ring" disabled>240 印记</button></div>`;
  const R = (i) =>
    `<div class="shop-reforge-row"><img class="shop-good-ico" src="assets/equip-weapon.webp" alt=""><div class="shop-good-info"><strong>武器：青锋${i}</strong><small>词缀 2 条 · 锋锐 +6 破甲 +3<br>本件贡献：攻击 +12 · 生命 +30 · 防御 +2</small></div><button class="link-button" data-reforge="weapon">重铸 240 金</button></div>`;
  const card = document.querySelector("#shopCard");
  card.classList.remove("hidden");
  document.querySelector("#shopGoods").innerHTML = [G(1, 80), G(2, 120), G(3, 200), G(4, 320), G(5, 600), M(1), M(2), M(3), M(4)].join("");
  document.querySelector("#shopReforge").innerHTML = [R(1), R(2), R(3)].join("");
}

async function audit(browser, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await page.evaluate(seedShop);
  const data = await page.evaluate(() => {
    const card = document.querySelector("#shopCard");
    const rect = (el) => (el ? el.getBoundingClientRect() : null);
    const buttons = [...card.querySelectorAll(".shop-good .link-button, .shop-reforge-row .link-button")].map((el) => {
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), text: el.textContent.trim() };
    });
    const infos = [...card.querySelectorAll(".shop-good-info")].map((el) => Math.round(el.getBoundingClientRect().width));
    const close = rect(document.querySelector("#shopClose"));
    const good = rect(card.querySelector(".shop-good"));
    card.scrollTop = 300;
    return {
      overflowY: getComputedStyle(card).overflowY,
      overflow: card.scrollHeight - card.clientHeight,
      scrollTop: card.scrollTop,
      buttons,
      infoMin: Math.min(...infos),
      close: { w: Math.round(close.width), h: Math.round(close.height) },
      goodH: Math.round(good.height)
    };
  });

  assert.deepEqual(errors, [], `${viewport.name}: 有页面报错 ${errors.join(" | ")}`);
  assert.equal(data.overflowY, "auto", `${viewport.name}: 商店卡应自身可滚，实际 overflow-y=${data.overflowY}`);
  assert.ok(data.overflow > 0, `${viewport.name}: 商店内容应超过一屏（夹具 9 商品 + 3 重铸）`);
  assert.ok(data.scrollTop > 0, `${viewport.name}: 商店卡应能滚下去，scrollTop 仍为 0`);
  assert.equal(data.scrollTop, Math.min(300, data.overflow), `${viewport.name}: 应能滚到 300px（或到底）`);
  for (const button of data.buttons) {
    assert.ok(button.w >= 44, `${viewport.name}: 「${button.text}」宽 ${button.w}px，低于 44px 触摸下限`);
    assert.ok(button.h >= 44, `${viewport.name}: 「${button.text}」高 ${button.h}px，低于 44px 触摸下限`);
  }
  assert.ok(data.close.w >= 44 && data.close.h >= 44, `${viewport.name}: 关闭按钮 ${data.close.w}×${data.close.h}，低于 44×44`);
  assert.ok(
    data.infoMin >= viewport.minInfo,
    `${viewport.name}: 商品文字区最窄 ${data.infoMin}px，低于 ${viewport.minInfo}px（按钮把文字挤死了）`
  );
  assert.ok(data.goodH <= 64, `${viewport.name}: 商品行高 ${data.goodH}px，超过 64px（图标未收或文字折行过多）`);
  await context.close();
  return data;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) {
      const data = await audit(browser, viewport);
      console.log(
        `[shop-card] ${viewport.name} PASS | 可滚 ${data.overflow}px（滚到 ${data.scrollTop}）| 按钮 ${data.buttons[0].w}×${data.buttons[0].h} ` +
          `| 关闭 ${data.close.w}×${data.close.h} | 文字区 ≥${data.infoMin} | 行高 ${data.goodH}`
      );
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("[shop-card] FAIL", error.message);
  process.exitCode = 1;
});
