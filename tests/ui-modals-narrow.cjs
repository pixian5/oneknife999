// 0.11.74：窄屏（320×568）三个顶栏弹窗的布局回归：图鉴 / 键位设置 / 技能。
// 背景：320 档「键位设置」标题行把图标+标题和右侧提示挤在一行，提示被压成三行、
// 标题被挤成竖排；「画面缩放」标签被压成「画面缩 / 放」两行；收窄后又把「150%」裁掉 9px。
// 锁四件事：① 弹窗铺满视口、页面不横向溢出；② 标题行两个子元素不重叠（换行后也不许压字）；
// ③ 弹窗内没有横向溢出组件；④ 关闭按钮可点且命中区完整；并反证桌面档标题仍是一行。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const MODALS = [
  { btn: "bestiaryBtn", modal: "#bestiaryModal", name: "图鉴" },
  { btn: "settingsBtn", modal: "#settingsModal", name: "键位设置" },
  { btn: "skillBtn", modal: "#skillModal", name: "技能" }
];

async function openModal(page, { btn, modal }) {
  await page.evaluate((id) => document.getElementById(id)?.click(), btn);
  await page.waitForFunction((sel) => !document.querySelector(sel)?.classList.contains("hidden"), modal, { timeout: 8000 });
  await page.waitForTimeout(220);
}

async function closeModal(page, { modal }) {
  await page.evaluate((sel) => {
    const box = document.querySelector(sel);
    const closer = box?.querySelector(".modal-close") || [...box.querySelectorAll("button")].find((b) => /关闭/.test(b.textContent));
    closer?.click();
  }, modal);
  await page.waitForFunction((sel) => document.querySelector(sel)?.classList.contains("hidden"), modal, { timeout: 8000 });
}

async function measure(page, { modal }) {
  return page.evaluate((sel) => {
    const box = document.querySelector(sel);
    const inner = box.querySelector(".skill-modal-box");
    const heading = inner.querySelector(".section-heading");
    const [left, right] = [...heading.children];
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const a = rect(left);
    const b = rect(right);
    const overlapX = Math.min(a.right, b.right) - Math.max(a.x, b.x);
    const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
    const overflowers = [...inner.querySelectorAll("*")]
      .filter((n) => n.getBoundingClientRect().width > 0)
      .filter((n) => n.scrollWidth > n.clientWidth + 2)
      .map((n) => `${n.tagName}#${n.id}.${String(n.className).slice(0, 18)} +${n.scrollWidth - n.clientWidth}`)
      .slice(0, 6);
    const closer = box.querySelector(".modal-close") || [...box.querySelectorAll("button")].find((n) => /关闭/.test(n.textContent));
    const cr = closer ? rect(closer) : null;
    return {
      hidden: box.classList.contains("hidden"),
      boxRect: rect(box),
      pageOverflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      headingOverlap: { x: Math.max(0, overlapX), y: Math.max(0, overlapY) },
      headingWrapped: b.y >= a.bottom - 1,
      spanRight: a.right,
      headingRight: rect(heading).right,
      bLeft: b.x,
      bRight: b.right,
      overflowers,
      closer: cr && { ...cr, hit: document.elementFromPoint(cr.x + cr.w / 2, cr.y + cr.h / 2) === closer }
    };
  }, modal);
}

async function narrowCase(browser) {
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  const results = [];
  for (const item of MODALS) {
    await openModal(page, item);
    const m = await measure(page, item);
    assert.equal(m.hidden, false, `${item.name}：弹窗没打开`);
    assert.ok(
      Math.abs(m.boxRect.w - 320) <= 2 && Math.abs(m.boxRect.h - 568) <= 2,
      `${item.name}：弹窗没有铺满视口（${Math.round(m.boxRect.w)}×${Math.round(m.boxRect.h)}）`
    );
    assert.equal(m.pageOverflowX, 0, `${item.name}：页面横向溢出 ${m.pageOverflowX}px`);
    // 标题行：要么同一行且不重叠，要么换行后右对齐收在标题行内。
    if (!m.headingWrapped) {
      assert.ok(m.headingOverlap.x < 2, `${item.name}：标题行两个子元素横向压字 ${Math.round(m.headingOverlap.x)}px`);
    } else {
      assert.ok(m.bRight <= m.headingRight + 1, `${item.name}：换行后的提示超出标题行右边界`);
      assert.ok(m.bLeft >= 0, `${item.name}：换行后的提示跑到左边界外`);
    }
    assert.deepEqual(m.overflowers, [], `${item.name}：弹窗内横向溢出——${m.overflowers.join(" | ")}`);
    assert.ok(m.closer, `${item.name}：找不到关闭按钮`);
    assert.equal(m.closer.hit, true, `${item.name}：关闭按钮中心点不到它自己`);
    assert.ok(m.closer.h >= 36, `${item.name}：关闭按钮高 ${Math.round(m.closer.h)}px，太窄`);
    // 图鉴内容必须在弹窗内可滚动（320 档一屏放不下 25 种怪）。
    if (item.modal === "#bestiaryModal") {
      // 图鉴列表是懒渲染的：刚打开 220ms 时列表还没填满，直接量会得出「不可滚动」的假结论。
      await page.waitForFunction(
        (sel) => {
          const inner = document.querySelector(sel).querySelector(".skill-modal-box");
          return inner.scrollHeight > inner.clientHeight + 20;
        },
        item.modal,
        { timeout: 8000 }
      );
      const scrolled = await page.evaluate((sel) => {
        const inner = document.querySelector(sel).querySelector(".skill-modal-box");
        const before = inner.scrollTop;
        inner.scrollTop = inner.scrollHeight;
        return { before, after: inner.scrollTop, scrollable: inner.scrollHeight > inner.clientHeight };
      }, item.modal);
      assert.equal(scrolled.scrollable, true, "图鉴：320 档应可纵向滚动");
      assert.ok(scrolled.after > scrolled.before, "图鉴：滚到底失败");
      await page.evaluate((sel) => {
        document.querySelector(sel).querySelector(".skill-modal-box").scrollTop = 0;
      }, item.modal);
    }
    results.push({ name: item.name, wrapped: m.headingWrapped, closer: Math.round(m.closer.h) });
    await closeModal(page, item);
  }
  assert.equal(errors.length, 0, `窄屏弹窗期间页面报错：${errors.join(" | ")}`);
  await context.close();
  return results;
}

async function desktopCase(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  const out = [];
  for (const item of MODALS) {
    await openModal(page, item);
    const m = await measure(page, item);
    // 桌面宽度足够，标题与提示必须仍在同一行（窄屏的 flex-wrap 不能漏到宽屏）。
    assert.equal(m.headingWrapped, false, `${item.name}（1440）：标题行被换成两行，窄屏规则漏到宽屏`);
    assert.ok(m.headingOverlap.x < 2, `${item.name}（1440）：标题行两个子元素压字`);
    assert.deepEqual(m.overflowers, [], `${item.name}（1440）：弹窗内横向溢出`);
    out.push({ name: item.name, wrapped: m.headingWrapped });
    await closeModal(page, item);
  }
  assert.equal(errors.length, 0, `桌面弹窗期间页面报错：${errors.join(" | ")}`);
  await context.close();
  return out;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const narrow = await narrowCase(browser);
  const desktop = await desktopCase(browser);
  await browser.close();
  console.log(JSON.stringify({ ok: true, narrow, desktop }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
