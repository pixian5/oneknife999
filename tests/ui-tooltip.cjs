// 0.8.49 回归：鼠标点过普攻/技能后，悬浮说明必须收起；移出按钮后恢复。
// 0.10.58：先等 deferred CSS 真正生效再取样；否则 `.skill-tooltip` 会保持默认 inline，
// 把“样式表未加载”误判成 hover 可见或点击未抑制。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function tooltipDisplay(page, buttonSelector) {
  return page.locator(`${buttonSelector} .skill-tooltip`).evaluate((element) => getComputedStyle(element).display);
}

async function assertTooltipDisplay(page, buttonSelector, expected, message) {
  assert.equal(await tooltipDisplay(page, buttonSelector), expected, message);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    // 0.10.58：enterGame 会等 deferred CSS 的 sheet 与布局真正生效，再做 200ms 稳定等待。
    await enterGame(page, BASE_URL);
    // 0.11.81：同上，量几何前先等 deferred 真落地，不靠固定 sleep。
    await ensureDeferredCss(page);
    // 0.11.81：HUD/动作条/提示条的样式都在 deferred，此前靠下面的固定 sleep 猜样式到没到。
    await ensureDeferredCss(page);

    const attack = page.locator("#normalAttackBtn");
    await assertTooltipDisplay(page, "#normalAttackBtn", "none", "普攻未悬浮时 tooltip 应隐藏（deferred CSS 未生效？）");
    await attack.hover();
    await page.waitForTimeout(120);
    await assertTooltipDisplay(page, "#normalAttackBtn", "block", "普攻 hover 后 tooltip 应显示为 block");
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(120);
    await assertTooltipDisplay(page, "#normalAttackBtn", "none", "普攻点击后 tooltip 应被抑制为 none");
    // 鼠标仍停在按钮上，工具提示必须保持收起。
    await page.waitForTimeout(300);
    await assertTooltipDisplay(page, "#normalAttackBtn", "none", "普攻点击后等待 300ms，tooltip 不应自动弹出");
    // 移出再移回，恢复悬浮说明。
    await page.mouse.move(300, 300);
    await page.waitForTimeout(100);
    await attack.hover();
    await page.waitForTimeout(120);
    await assertTooltipDisplay(page, "#normalAttackBtn", "block", "移回普攻后 tooltip 应恢复为 block");

    const skill = page.locator('[data-skill="0"]');
    await assertTooltipDisplay(page, '[data-skill="0"]', "none", "技能未悬浮时 tooltip 应隐藏");
    await skill.hover();
    await page.waitForTimeout(120);
    await assertTooltipDisplay(page, '[data-skill="0"]', "block", "技能 hover 后 tooltip 应显示为 block");
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(120);
    await assertTooltipDisplay(page, '[data-skill="0"]', "none", "技能点击后 tooltip 应被抑制为 none");

    assert.deepEqual(errors, [], "tooltip 测试期间页面异常");
    process.stdout.write("UI tooltip suppression: PASS (deferred CSS ready)\n");
  } finally {
    await context.close();
    await browser.close();
  }
})();
