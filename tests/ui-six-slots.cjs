// 0.10.92 回归：法师 6 槽全部启用（第 6 槽雷狱），桌面一排，≤380px 三列两行且不溢出。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const ROOT = BASE_URL.split("?")[0].replace(/\/$/, "");

async function enterMage(page) {
  await page.goto(`${ROOT}/?e2e=1`, { waitUntil: "load", timeout: 20000 });
  await page.waitForSelector('[data-class="mage"]', { timeout: 15000 });
  await page.evaluate(() => document.querySelector('[data-class="mage"]')?.click());
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), { timeout: 15000 });
  // game-deferred.css 在首帧后才加载；等技能栏从无样式 block 变成 flex 再断言布局。
  await page.waitForFunction(() => getComputedStyle(document.querySelector("#skillBar")).display !== "block", { timeout: 5000 });
}

async function measure(page) {
  return page.evaluate(() => {
    const bar = document.querySelector("#skillBar");
    const buttons = [...bar.querySelectorAll("[data-skill]")];
    const rect = bar.getBoundingClientRect();
    const children = buttons.map((button) => {
      const box = button.getBoundingClientRect();
      return {
        index: Number(button.dataset.skill),
        disabled: button.disabled,
        empty: button.classList.contains("skill-empty"),
        text: button.innerText.replace(/\s+/g, " ").trim(),
        left: Math.round(box.left),
        right: Math.round(box.right),
        top: Math.round(box.top),
        width: Math.round(box.width),
        height: Math.round(box.height)
      };
    });
    return {
      display: getComputedStyle(bar).display,
      columns: getComputedStyle(bar).gridTemplateColumns,
      barLeft: Math.round(rect.left),
      barRight: Math.round(rect.right),
      barWidth: Math.round(rect.width),
      barHeight: Math.round(rect.height),
      children,
      cooldowns: window.__ONEKNIFE_E2E__.testApi.state().player.cooldowns.length,
      skillLevels: window.__ONEKNIFE_E2E__.testApi.state().player.skillLevels.length
    };
  });
}

async function assertFits(page, width, expectedDisplay) {
  await page.setViewportSize({ width, height: 844 });
  await page.waitForTimeout(250);
  const data = await measure(page);
  assert.equal(data.children.length, 6, `${width}px 应渲染 6 个技能槽，实际 ${data.children.length}`);
  assert.equal(data.cooldowns, 6, `${width}px 冷却数组应为 6 项`);
  assert.equal(data.skillLevels, 6, `${width}px 技能等级数组应为 6 项`);
  assert.equal(data.children[5].empty, false, "第 6 槽应为已实现技能");
  assert.equal(data.children[5].disabled, false, "第 6 槽应可点击");
  assert.match(data.children[5].text, /雷狱/, "第 6 槽应显示雷狱");
  assert.equal(data.display, expectedDisplay, `${width}px 技能栏布局应为 ${expectedDisplay}，实际 ${data.display}`);
  for (const child of data.children) {
    assert.ok(child.left >= data.barLeft - 1, `${width}px 第 ${child.index + 1} 槽左侧溢出：${child.left} < ${data.barLeft}`);
    assert.ok(child.right <= data.barRight + 1, `${width}px 第 ${child.index + 1} 槽右侧溢出：${child.right} > ${data.barRight}`);
    assert.ok(child.width >= 44, `${width}px 第 ${child.index + 1} 槽宽 ${child.width}px，低于 44px 点击目标`);
  }
  if (width <= 380) {
    assert.equal(data.columns.trim().split(/\s+/).length, 3, `${width}px 应为三列，实际 grid-template-columns=${data.columns}`);
    const tops = new Set(data.children.map((child) => child.top));
    assert.equal(tops.size, 2, `${width}px 应排成两行，实际 ${tops.size} 行`);
    assert.ok(data.barHeight >= 88, `${width}px 两行技能栏高度异常：${data.barHeight}px`);
  } else {
    const tops = new Set(data.children.map((child) => child.top));
    assert.equal(tops.size, 1, `${width}px 应排成一行，实际 ${tops.size} 行`);
  }
  return data;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await enterMage(page);
    const desktop = await assertFits(page, 1440, "flex");
    assert.equal(desktop.children[5].width, 62, "桌面第 6 槽应与普通技能同宽 62px");
    await assertFits(page, 900, "flex");
    await assertFits(page, 800, "flex");
    await assertFits(page, 390, "flex");
    await assertFits(page, 381, "flex");
    await assertFits(page, 380, "grid");
    const narrow = await assertFits(page, 360, "grid");
    assert.ok(narrow.children[5].width >= 100, `360px 三列第 6 槽宽度应 >=100px，实际 ${narrow.children[5].width}px`);
    await assertFits(page, 320, "grid");

    // 第 6 槽已启用：没有锁定目标时按 6 应提示先锁定，不扣法力、不进冷却。
    await page.setViewportSize({ width: 1440, height: 900 });
    const before = await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      return { resource: state.player.resource, cooldown6: state.player.cooldowns[5] || 0 };
    });
    await page.keyboard.press("6");
    await page.waitForTimeout(100);
    const after = await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      const toast = document.querySelector(".toast");
      return {
        resource: state.player.resource,
        cooldown6: state.player.cooldowns[5] || 0,
        toast: toast?.classList.contains("show") ? toast.innerText : ""
      };
    });
    assert.equal(after.resource, before.resource, "无目标时按雷狱不应扣法力");
    assert.equal(after.cooldown6, 0, "无目标时按雷狱不应进入冷却");
    assert.match(after.toast, /先锁定一个目标/, `无目标应提示先锁定，实际 "${after.toast}"`);

    console.log(`SIX-SLOTS PASS：桌面/900/800/390/381 一排，380/360/320 三列两行，均无溢出；第6槽为雷狱`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("SIX-SLOTS FAIL：", error);
  process.exit(1);
});
