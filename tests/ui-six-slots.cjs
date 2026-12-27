// 0.10.92 回归：法师 6 槽全部启用（第 6 槽雷狱），桌面一排，≤380px 三列两行且不溢出。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const ROOT = BASE_URL.split("?")[0].replace(/\/$/, "");

async function enterMage(page) {
  await page.goto(`${ROOT}/?e2e=1`, { waitUntil: "load", timeout: 20000 });
  await page.waitForSelector('[data-class="mage"]', { timeout: 15000 });
  await page.evaluate(() => document.querySelector('[data-class="mage"]')?.click());
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), { timeout: 15000 });
  // game-deferred.css 在首帧后才加载；等技能栏从无样式 block 变成 flex 再断言布局。
  // 0.11.81：技能条的列宽/间距只在 deferred 里，`display!=="block"` 在样式未到时也能成立，
  // 单靠它 + 250ms 会量到未布局的宽高。
  await ensureDeferredCss(page);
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

// 0.11.38：六槽在横屏矮视口只有 CSS（38×54），此前没有真实解锁后的 UI 断言。
// 480×320 是「手机横屏 + 六槽同时成立」的最窄常见档，必须单行、不溢出、中心可点。
async function assertLandscapeFits(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(250);
  const data = await page.evaluate(() => {
    const rect = (node) => {
      const box = node.getBoundingClientRect();
      return {
        left: Math.round(box.left),
        right: Math.round(box.right),
        top: Math.round(box.top),
        bottom: Math.round(box.bottom),
        width: Math.round(box.width),
        height: Math.round(box.height)
      };
    };
    const hit = (node) => {
      const box = node.getBoundingClientRect();
      const target = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
      return Boolean(target && node.contains(target));
    };
    const bar = document.querySelector("#skillBar");
    const actionBar = document.querySelector(".action-bar");
    return {
      viewport: { width: innerWidth, height: innerHeight },
      display: getComputedStyle(bar).display,
      bar: rect(bar),
      actionBar: rect(actionBar),
      children: [...bar.querySelectorAll("[data-skill]")].map((button) => {
        const nameEl = button.querySelector("strong");
        const costEl = button.querySelector("small");
        return {
          index: Number(button.dataset.skill),
          empty: button.classList.contains("skill-empty"),
          text: button.innerText.replace(/\s+/g, " ").trim(),
          // 0.11.392：紧凑横屏技能文字下限 9px（原 8px），且不能靠裁切凑下。
          nameFs: nameEl ? parseFloat(getComputedStyle(nameEl).fontSize) : null,
          costFs: costEl ? parseFloat(getComputedStyle(costEl).fontSize) : null,
          textOverflow: (nameEl ? nameEl.scrollWidth - nameEl.clientWidth : 0) + (costEl ? costEl.scrollWidth - costEl.clientWidth : 0),
          boxOverflow: button.scrollHeight - button.clientHeight,
          ...rect(button),
          centerHits: hit(button)
        };
      }),
      cooldowns: window.__ONEKNIFE_E2E__.testApi.state().player.cooldowns.length,
      skillLevels: window.__ONEKNIFE_E2E__.testApi.state().player.skillLevels.length
    };
  });
  const tag = `${width}x${height}`;
  assert.equal(data.children.length, 6, `${tag} 应渲染 6 个技能槽，实际 ${data.children.length}`);
  assert.equal(data.cooldowns, 6, `${tag} 冷却数组应为 6 项`);
  assert.equal(data.skillLevels, 6, `${tag} 技能等级数组应为 6 项`);
  assert.equal(data.children[5].empty, false, `${tag} 第 6 槽应为已实现技能`);
  assert.equal(data.children[5].text.includes("雷狱"), true, `${tag} 第 6 槽应显示雷狱`);
  assert.equal(data.display, "flex", `${tag} 横屏六槽应为 flex 单行，实际 ${data.display}`);
  assert.equal(new Set(data.children.map((child) => child.top)).size, 1, `${tag} 六槽应排成一行`);
  assert.ok(data.bar.height <= 58, `${tag} 技能栏高度 ${data.bar.height}px，超过动作条 72px 的可用高度`);
  assert.ok(data.bar.bottom <= data.viewport.height + 1, `${tag} 技能栏超出视口底部`);
  assert.ok(data.actionBar.bottom <= data.viewport.height + 1, `${tag} 动作条超出视口底部`);
  for (const child of data.children) {
    assert.ok(child.left >= data.bar.left - 1, `${tag} 第 ${child.index + 1} 槽左侧溢出：${child.left} < ${data.bar.left}`);
    assert.ok(child.right <= data.bar.right + 1, `${tag} 第 ${child.index + 1} 槽右侧溢出：${child.right} > ${data.bar.right}`);
    // 0.11.48：原来放宽到 36px 只是给 38px 的六槽开口子，四槽职业本来就是 44px。
    // 现在六槽也统一 44px，断言回到 44px 触摸下限，低于它就报红。
    assert.ok(child.width >= 44, `${tag} 第 ${child.index + 1} 槽宽 ${child.width}px，低于 44px 触摸下限`);
    assert.ok(child.height >= 46, `${tag} 第 ${child.index + 1} 槽高 ${child.height}px，低于 46px 最小可点高度`);
    assert.equal(child.centerHits, true, `${tag} 第 ${child.index + 1} 槽中心被遮挡`);
    // 0.11.392：六槽横屏是最常见的手机形态，技能名/法力消耗从 8px 抬到 9px，不许回退、不许裁字。
    assert.ok(child.nameFs >= 9, `${tag} 第 ${child.index + 1} 槽技能名 ${child.nameFs}px < 9px`);
    assert.ok(child.costFs >= 9, `${tag} 第 ${child.index + 1} 槽法力消耗 ${child.costFs}px < 9px`);
    assert.ok(child.textOverflow <= 1, `${tag} 第 ${child.index + 1} 槽文字被裁 ${child.textOverflow}px`);
    assert.ok(child.boxOverflow <= 1, `${tag} 第 ${child.index + 1} 槽内容溢出按钮 ${child.boxOverflow}px`);
  }
  return data;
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
    const landscape = await assertLandscapeFits(page, 480, 320);
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.querySelector(".target-block")).display),
      "none",
      "480×320 六槽 44px 时目标块应为隐藏（宽度不够，让位给技能栏）"
    );

    // 第 6 槽已启用：没有锁定目标时按 6 应提示先锁定，不扣法力、不进冷却。
    await page.setViewportSize({ width: 1440, height: 900 });
    // 0.11.107：本段断言的前提是「场上没有可自动索敌的目标」。findTarget() 在未锁定时会自动选
    // 310 内的最近敌人；布局断言期间若怪物游走到附近（或首领召出小怪），按 6 就会进入「正在进入
    // 雷狱 的施法距离」分支（0.11.106 全量 UI 首跑 66/67 的 flaky 根因）。清空实体与 targetId，
    // 把「无目标」前提显式固定下来，不依赖刷怪随机时序。
    const clearedEntities = await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      state.player.targetId = null;
      state.entities.length = 0;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
      return state.entities.length;
    });
    assert.equal(clearedEntities, 0, "无目标断言前应清空场上实体");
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

    console.log(
      `SIX-SLOTS PASS：桌面/900/800/390/381 一排，380/360/320 三列两行，均无溢出；480×320 横屏六槽单行 ${landscape.children[0].width}×${landscape.children[0].height}、中心可点；第6槽为雷狱`
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("SIX-SLOTS FAIL：", error);
  process.exit(1);
});
