// 0.11.59–0.11.60 商店卡可用性：手机上此前 overflow:hidden，5 件商品 + 4 行印记 + 重铸行
// 远超一屏（390×844 溢出 328px），下半截被直接裁掉；购买/重铸/关闭又是 border:0;padding:0
// 的 .link-button，只剩 15px 高（39/52/20px 宽），手指点不中。桌面同样只有 15px 高。
//
// 这个用例锁四件事：
//   1. 手机档（≤760）商店卡自身可滚，且真的能滚下去（scrollTop 能变）；
//   2. 桌面档不裁切（卡片按内容自然长高，overflow:hidden 也不会吃掉内容）；
//   3. 购买 / 重铸 / 关闭在所有档都是 ≥44×44；
//   4. 抬按钮后文字区没有被挤死、行高没有因折行失控。
//
// 桌面档注意：`.side-panel > section` 带 `content-visibility:auto`（不可见时按
// contain-intrinsic-size:auto 90px 估高），不先滚进视口量到的 115px 是假的。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const VIEWPORTS = [
  { name: "phone-xs-320", kind: "mobile", width: 320, height: 568, minInfo: 70 },
  { name: "phone-390", kind: "mobile", width: 390, height: 844, minInfo: 85 },
  { name: "desktop-1440", kind: "desktop", width: 1440, height: 900, minInfo: 140 },
  { name: "laptop-1280", kind: "desktop", width: 1280, height: 720, minInfo: 140 }
];

// 注入与 render-hud-panels.js 一致的商店行结构：只为了量 CSS 几何，
// 真实打开商店需要走进城镇（夹具不寻路）。
function seedShop(viewport) {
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
  if (viewport.kind === "desktop") card.scrollIntoView({ block: "center" });
}

async function audit(browser, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await page.evaluate(seedShop, viewport);
  const data = await page.evaluate(async () => {
    const card = document.querySelector("#shopCard");
    const rect = (el) => (el ? el.getBoundingClientRect() : null);
    // 等排版落地：两个坑叠在一起。
    //   1) content-visibility:auto 的卡片滚进视口后要下一帧才按真实内容排版；
    //   2) 局内 HUD 每帧会按 state.shopOpen 重算显隐——夹具是直接把 hidden 摘掉的，
    //      所以某一帧会被 HUD 重新藏起来（隐藏时全部宽度读成 0px，桌面卡片还会停在 115px 占位高度）。
    // 处理：每帧都重新摘一次 hidden 并强制回流，连续 3 帧签名不变才算稳定，最多 60 帧。
    const keepVisible = () => {
      card.classList.remove("hidden");
      void card.offsetHeight;
    };
    const layoutSignature = () => {
      const list = [...card.querySelectorAll(".shop-good .link-button, .shop-reforge-row .link-button")];
      return [
        Math.round(card.getBoundingClientRect().height),
        list.map((el) => Math.round(el.getBoundingClientRect().width)).join(",")
      ].join("|");
    };
    keepVisible();
    let stable = 0;
    let last = "";
    for (let i = 0; i < 60 && stable < 3; i += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      keepVisible();
      const now = layoutSignature();
      stable = now === last ? stable + 1 : 0;
      last = now;
    }
    const buttons = [...card.querySelectorAll(".shop-good .link-button, .shop-reforge-row .link-button")].map((el) => {
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), text: el.textContent.trim() };
    });
    const infos = [...card.querySelectorAll(".shop-good-info")].map((el) => Math.round(el.getBoundingClientRect().width));
    const close = rect(document.querySelector("#shopClose"));
    const good = rect(card.querySelector(".shop-good"));
    const result = {
      overflowY: getComputedStyle(card).overflowY,
      overflow: card.scrollHeight - card.clientHeight,
      height: Math.round(rect(card).height),
      buttons,
      infoMin: Math.min(...infos),
      close: { w: Math.round(close.width), h: Math.round(close.height) },
      goodH: Math.round(good.height)
    };
    card.scrollTop = 300;
    result.scrollTop = card.scrollTop;
    return result;
  });

  assert.deepEqual(errors, [], `${viewport.name}: 有页面报错 ${errors.join(" | ")}`);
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
  if (viewport.kind === "mobile") {
    assert.equal(data.overflowY, "auto", `${viewport.name}: 商店卡应自身可滚，实际 overflow-y=${data.overflowY}`);
    assert.ok(data.overflow > 0, `${viewport.name}: 商店内容应超过一屏（夹具 9 商品 + 3 重铸）`);
    assert.ok(data.scrollTop > 0, `${viewport.name}: 商店卡应能滚下去，scrollTop 仍为 0`);
    assert.equal(data.scrollTop, Math.min(300, data.overflow), `${viewport.name}: 应能滚到 300px（或到底）`);
  } else {
    // 桌面：卡片按内容自然长高就够了，over<=2 即"没有被静默裁掉"。
    assert.ok(data.overflow <= 2, `${viewport.name}: 商店卡内容溢出 ${data.overflow}px，桌面不该裁切（卡片高 ${data.height}px）`);
  }
  await context.close();
  return data;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) {
      const data = await audit(browser, viewport);
      const tail =
        viewport.kind === "mobile"
          ? `可滚 ${data.overflow}px（滚到 ${data.scrollTop}）`
          : `不裁切（卡片高 ${data.height}px / 溢出 ${data.overflow}px）`;
      console.log(
        `[shop-card] ${viewport.name} PASS | ${tail} | 按钮 ${data.buttons[0].w}×${data.buttons[0].h} ` +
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
