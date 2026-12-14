// 0.11.80：首帧视觉守卫——关键 CSS（critical）拆分只有 token 级单测，没有视觉级兜底。
//
// 背景：0.11.78 → 0.11.79 两次都在挪 critical 的边界，但守卫只有 `css-split-invariant.test.mjs`
// 的字符串检查（深层 token 不许进、启动 token 必须留）。这些检查证明不了「首帧还能正常看到选职业」：
// 少一条 `.class-modal{position:fixed}` 或 `.class-option` 的排版，token 全在、页面却塌了。
//
// 本用例把 `game-deferred.css` 的请求**挂住不返回**（模拟 4G 上 CSS 还没到），只让内联 critical 生效，
// 然后量选职业这一屏：职业卡几何/可见性、画布尺寸、顶栏高度、弹窗背景、横向溢出。
// 关键点：这里断言的是**绝对几何**（含容差），因为 critical 的字节账只有在这种口径下才守得住——
// 「>0 且可见」的宽断言在样式被移走后依然能过。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 各档首帧基线（0.11.79 实测）。容差 ±2px 吸收字体/滚动条的亚像素差异。
const BASELINE_ONLY = process.env.BOOT_PAINT_BASELINE === "1";
const TIERS = [
  {
    name: "320x568",
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
    expect: { cardW: 270, cardH: 95, cardCount: 3, canvasW: 0, canvasH: 0 }
  },
  {
    // 360×640 是安卓最常见的窄屏档，也是 ≤760 媒体查询里规则最密的一档：
    // `.class-option` 的 grid 排版、`.class-options` 的 270 上限都在这里生效。
    name: "360x640",
    viewport: { width: 360, height: 640 },
    isMobile: true,
    hasTouch: true,
    expect: { cardW: 270, cardH: 95, cardCount: 3, canvasW: 0, canvasH: 0 }
  },
  {
    name: "390x844",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    expect: { cardW: 270, cardH: 95, cardCount: 3, canvasW: 0, canvasH: 0 }
  },
  {
    // 矮桌面：外框一旦还留在文档流里，68+108+内容就会超过视口，出滚动条后画布会变窄。
    name: "1440x700",
    viewport: { width: 1440, height: 700 },
    isMobile: false,
    hasTouch: false,
    expect: { cardW: 180, cardH: 340, cardCount: 3, canvasW: 1046, canvasH: 422 }
  },
  {
    name: "1440x900",
    viewport: { width: 1440, height: 900 },
    isMobile: false,
    hasTouch: false,
    expect: { cardW: 180, cardH: 340, cardCount: 3, canvasW: 1046, canvasH: 603 }
  }
];

async function measureTier(browser, tier) {
  const context = await browser.newContext({
    viewport: tier.viewport,
    isMobile: tier.isMobile,
    hasTouch: tier.hasTouch
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 关键：把 deferred CSS 挂住，让页面永远停在「只有 critical」的首帧。
  let deferredRequested = false;
  await page.route("**/game-deferred.css*", () => {
    deferredRequested = true;
    // 不 abort、不 continue：请求保持 pending，等价于 4G 上还在路上。
  });

  await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  // 选职业这一屏就绪：body 带 class-pending、三张卡都已排好。
  await page.waitForFunction(
    () => document.body.classList.contains("class-pending") && document.querySelectorAll("#classOptions .class-option").length === 3,
    null,
    { timeout: 20000 }
  );
  // 等一帧，确保布局稳定（字体回退也定型）。
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  const m = await page.evaluate(() => {
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: +r.x.toFixed(1),
        y: +r.y.toFixed(1),
        w: +r.width.toFixed(1),
        h: +r.height.toFixed(1),
        bottom: +r.bottom.toFixed(1),
        right: +r.right.toFixed(1)
      };
    };
    const cards = [...document.querySelectorAll("#classOptions .class-option")].map(rect);
    const modal = document.querySelector("#classModal");
    const modalStyle = modal ? getComputedStyle(modal) : null;
    const topbar = document.querySelector(".topbar");
    const topbarStyle = topbar ? getComputedStyle(topbar) : null;
    const canvas = document.getElementById("gameCanvas");
    const splash = document.getElementById("bootSplash");
    return {
      viewport: { w: innerWidth, h: innerHeight },
      clientWidth: document.documentElement.clientWidth,
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
      scrollbarX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      pageOverflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      cards,
      modal: modal
        ? {
            rect: rect(modal),
            position: modalStyle.position,
            zIndex: modalStyle.zIndex,
            background: modalStyle.backgroundColor
          }
        : null,
      topbar: topbar ? { rect: rect(topbar), display: topbarStyle.display, height: topbarStyle.height } : null,
      canvas: canvas ? { rect: rect(canvas), w: canvas.width, h: canvas.height } : null,
      splashHidden: splash ? splash.classList.contains("hidden") : null,
      // 判断 deferred 样式是否真的落地：link 不在 = 还没请求；被挂住时 link.sheet 为 null。
      deferredApplied: (() => {
        const link = document.querySelector("link[data-deferred-css]");
        try {
          return !!(link && link.sheet && link.sheet.cssRules && link.sheet.cssRules.length > 0);
        } catch (e) {
          return false;
        }
      })(),
      deferredLinkPresent: !!document.querySelector("link[data-deferred-css]"),
      // 选职业屏里玩家能看见的文字是否有点到 0 号字的（字体没继承会露馅）。
      cardFontFamily: cards.length ? getComputedStyle(document.querySelector("#classOptions .class-option h3")).fontFamily : null,
      cardFontSize: cards.length ? getComputedStyle(document.querySelector("#classOptions .class-option h3")).fontSize : null
    };
  });

  await context.close();
  return { tier: tier.name, deferredRequested, errors, ...m };
}

function near(actual, expected, tolerance, label) {
  if (BASELINE_ONLY) return;
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}：实测 ${actual}，基线 ${expected}（容差 ±${tolerance}）`);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const out = [];
  for (const tier of TIERS) {
    const m = await measureTier(browser, tier);
    // 首帧只跑 critical：deferred 要么还没请求（选职业阶段正常情况），要么请求被挂住。
    // 无论哪种，都必须确认它没生效——否则量到的不是首帧。
    assert.equal(m.deferredApplied, false, `${tier.name}：deferred CSS 已生效，量到的不是首帧`);
    assert.equal(m.errors.length, 0, `${tier.name}：首帧页面报错——${m.errors.join(" | ")}`);
    assert.equal(m.cards.length, 3, `${tier.name}：职业卡不是 3 张`);
    for (const [i, card] of m.cards.entries()) {
      assert.ok(card.w > 40 && card.h > 40, `${tier.name} 卡 ${i}：尺寸 ${card.w}×${card.h}，明显塌了`);
      assert.ok(card.x >= -1 && card.right <= tier.viewport.width + 1, `${tier.name} 卡 ${i}：横向出屏（${card.x}..${card.right}）`);
      assert.ok(card.y >= -1 && card.bottom <= tier.viewport.height + 1, `${tier.name} 卡 ${i}：纵向出屏（${card.y}..${card.bottom}）`);
    }
    // 三张卡等宽等高：宽度不一致说明卡片被压成不同宽度（排版规则没落地）。
    const w0 = m.cards[0].w;
    for (const [i, card] of m.cards.entries())
      assert.ok(Math.abs(card.w - w0) <= 1, `${tier.name} 卡 ${i}：宽度 ${card.w} ≠ 卡 0 的 ${w0}`);
    assert.equal(m.pageOverflowX, 0, `${tier.name}：首帧横向溢出 ${m.pageOverflowX}px`);

    // 弹窗必须是覆盖全屏的定位层，否则顶栏会从遮罩缝里露出来。
    assert.ok(m.modal, `${tier.name}：找不到 #classModal`);
    assert.equal(m.modal.position, "fixed", `${tier.name}：#classModal 不是 fixed`);
    near(m.modal.rect.w, tier.viewport.width, 1, `${tier.name}：遮罩宽`);
    near(m.modal.rect.h, tier.viewport.height, 1, `${tier.name}：遮罩高`);
    assert.notEqual(m.modal.background, "rgba(0, 0, 0, 0)", `${tier.name}：遮罩背景透明，底下的顶栏会透出来`);
    assert.equal(m.splashHidden, true, `${tier.name}：启动层没隐藏，选职业屏被盖住`);

    // 字体与字号：`:root` 的 font-family 若被挪走，卡片会掉回浏览器默认衬线。
    assert.ok(
      /Inter|PingFang|Helvetica|Arial|system-ui/i.test(m.cardFontFamily),
      `${tier.name}：职业卡字体没继承到变量——${m.cardFontFamily}`
    );

    // 画布：critical 里有「最终生效值」副本，选职业前就该有宽高（0.10.54 的决定）。
    if (tier.expect.canvasW) {
      assert.ok(m.canvas, `${tier.name}：找不到 #gameCanvas`);
      near(m.canvas.rect.w, tier.expect.canvasW, 2, `${tier.name}：首帧画布宽`);
      near(m.canvas.rect.h, tier.expect.canvasH, 2, `${tier.name}：首帧画布高`);
    }
    // 顶栏在选职业阶段必须整条不占位：它是 deferred 样式，露出来会撑高页面、透过 0.9 遮罩。
    assert.equal(m.topbar.rect.h, 0, `${tier.name}：选职业阶段顶栏占位 ${m.topbar.rect.h}px，应在 class-pending 下 display:none`);
    // 首帧不许有滚动条：一旦出现，clientWidth 会少 15px，画布随之变窄。
    assert.equal(m.scrollHeight, m.clientHeight, `${tier.name}：首帧出现纵向滚动（scrollHeight ${m.scrollHeight} > ${m.clientHeight}）`);
    near(m.cards[0].w, tier.expect.cardW, 2, `${tier.name}：职业卡宽`);
    near(m.cards[0].h, tier.expect.cardH, 2, `${tier.name}：职业卡高`);

    out.push({
      tier: m.tier,
      deferredLinkPresent: m.deferredLinkPresent,
      viewport: m.viewport,
      cards: m.cards.map((c) => `${c.w}×${c.h}@${c.x},${c.y}`),
      topbar: m.topbar ? `${m.topbar.height}/${m.topbar.rect.h}` : "none",
      canvas: m.canvas ? `${m.canvas.rect.w}×${m.canvas.rect.h}` : "none",
      scrollHeight: m.scrollHeight,
      clientWidth: m.clientWidth,
      font: `${m.cardFontSize} ${m.cardFontFamily.slice(0, 24)}`
    });
  }
  await browser.close();
  console.log(JSON.stringify({ ok: true, tiers: out }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
