// 0.11.103：进游戏「首帧视口骨架」vs「deferred 终态」的逐档几何守卫。
//
// 背景：critical 里留了一份「首帧即终态」的视口骨架（0.10.54 canvas 副本 + 0.11.83 视口骨架），
// 提示注释写着「保证首帧就是最终几何，不靠 deferred 追」。但它是手抄的副本：0.11.83 抄的
// ≤760px 固定轨 106px / 侧栏 display:grid 后来早被 deferred 的终态（140/172/144/127/58、flex 列）
// 盖掉，直到 0.11.100 做倒挂排查才发现。`ui-boot-first-paint.cjs` 只量选职业那屏，量不到这里。
//
// 本用例把 `game-deferred.css` 挂住：点职业后在「只有 critical」的状态下量一次骨架几何，
// 再放开 deferred 等终态生效量第二次，逐项对比。对比项是骨架真正承诺的几条：
//   .game-layout 的固定轨（grid-template-rows 末段）/ 列轨 / gap / padding、
//   .side-panel 的高度 / display / flex-direction / gap。
// 不断言 .game-layout 自身 height 与行轨首段：终态高度靠 .app-shell 的 flex 列吃掉 topbar+动作条
// 剩余空间，critical 里没有外框样式，算不出真值（见 game.css 0.11.103 注释）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const TIERS = [
  { name: "320x568", width: 320, height: 568, isMobile: true },
  { name: "360x640", width: 360, height: 640, isMobile: true },
  { name: "375x667", width: 375, height: 667, isMobile: true },
  { name: "390x844", width: 390, height: 844, isMobile: true },
  { name: "412x915", width: 412, height: 915, isMobile: true },
  { name: "430x932", width: 430, height: 932, isMobile: true },
  { name: "760x700", width: 760, height: 700, isMobile: false },
  { name: "760x1024", width: 760, height: 1024, isMobile: false },
  { name: "640x360", width: 640, height: 360, isMobile: true },
  { name: "667x375", width: 667, height: 375, isMobile: true },
  { name: "844x390", width: 844, height: 390, isMobile: true },
  { name: "892x412", width: 892, height: 412, isMobile: true },
  { name: "1024x768", width: 1024, height: 768, isMobile: false },
  { name: "1280x720", width: 1280, height: 720, isMobile: false },
  { name: "1440x900", width: 1440, height: 900, isMobile: false }
];

// 取 computed style 里骨架承诺的那几项。grid-template-rows 只取末段（固定轨）：首段是 1fr 弹性轨，
// 首帧高度未定（无外框 flex）时算出来必然与终态不同。
const MEASURE = () => {
  const gl = document.querySelector(".game-layout");
  const sp = document.querySelector(".side-panel");
  const glStyle = gl ? getComputedStyle(gl) : null;
  const spStyle = sp ? getComputedStyle(sp) : null;
  const rows = glStyle ? glStyle.gridTemplateRows.split(" ").filter(Boolean) : [];
  return {
    fixedTrack: rows.length ? rows[rows.length - 1] : null,
    columns: glStyle ? glStyle.gridTemplateColumns : null,
    gap: glStyle ? glStyle.gap : null,
    padding: glStyle ? glStyle.padding : null,
    sideHeight: spStyle ? spStyle.height : null,
    sideDisplay: spStyle ? spStyle.display : null,
    sideDirection: spStyle ? spStyle.flexDirection : null,
    sideGap: spStyle ? spStyle.gap : null
  };
};

const SKELETON_KEYS = ["fixedTrack", "columns", "gap", "padding", "sideHeight", "sideDisplay", "sideDirection", "sideGap"];

async function measureTier(browser, tier) {
  const context = await browser.newContext({
    viewport: { width: tier.width, height: tier.height },
    isMobile: tier.isMobile,
    hasTouch: tier.isMobile
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 挂住 deferred CSS：点职业后页面停在「只有 critical」的首帧。
  let hold = true;
  const pending = [];
  await page.route("**/game-deferred.css*", (route) => {
    if (hold) pending.push(route);
    else route.continue();
  });

  await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(
    () => {
      const api = window.__ONEKNIFE_E2E__;
      if (!api) return false;
      if (api.snapshot()?.player) return true;
      const modal = document.querySelector("#classModal");
      return Boolean(modal && !modal.classList.contains("hidden"));
    },
    { timeout: 30000 }
  );
  await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
  // 等 class-pending / class-revealing 两个首帧门闩都撤掉，再等两帧让布局定型。
  await page.waitForFunction(
    () => !document.body.classList.contains("class-pending") && !document.body.classList.contains("class-revealing"),
    { timeout: 30000 }
  );
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const deferredAppliedFirst = await page.evaluate(() => {
    const link = document.querySelector("link[data-deferred-css]");
    try {
      return !!(link && link.sheet && link.sheet.cssRules && link.sheet.cssRules.length > 0);
    } catch (e) {
      return false;
    }
  });
  assert.equal(deferredAppliedFirst, false, `${tier.name}：首帧测量时 deferred CSS 已生效，量到的不是首帧`);
  const first = await page.evaluate(MEASURE);

  // 放开 deferred，等终态样式表生效后再量一次。
  hold = false;
  for (const route of pending) await route.continue().catch(() => {});
  pending.length = 0;
  await page.waitForFunction(() => Boolean(document.querySelector('link[data-deferred-css="1"]')?.sheet), { timeout: 20000 });
  await page.evaluate(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 300)));
  const final = await page.evaluate(MEASURE);

  await context.close();
  return { tier: tier.name, errors, first, final };
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const diffs = [];
  for (const tier of TIERS) {
    const m = await measureTier(browser, tier);
    assert.equal(m.errors.length, 0, `${tier.name}：页面报错——${m.errors.join(" | ")}`);
    for (const key of SKELETON_KEYS) {
      if (m.first[key] !== m.final[key]) {
        diffs.push(`${tier.name} ${key}: 首帧 ${m.first[key]} ≠ 终态 ${m.final[key]}`);
      }
    }
  }
  await browser.close();
  assert.equal(
    diffs.length,
    0,
    `首帧视口骨架与 deferred 终态不一致（改 deferred 终态时须同步 critical 里的骨架副本）：\n  ${diffs.join("\n  ")}`
  );
  console.log(JSON.stringify({ ok: true, tiers: TIERS.length, keys: SKELETON_KEYS }));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
