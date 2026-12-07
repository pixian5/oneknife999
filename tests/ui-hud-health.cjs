// 0.8.51 回归：真实受伤后，侧栏生命文本与血条必须同步变化。
// 0.10.95：补 25% 血线边界：26% 正常、25% 触发、24% 保持、回到 26% 解除；
// 同时验证低血立绘资源只在 <=25% 时加载，并覆盖 390 / 360 两档移动端。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function waitForHud(page) {
  // 职业揭示期间 .side-panel 是 display:none，直接量血条会得到 0×0 的假阴性。
  await page.waitForFunction(
    () => {
      const panel = document.querySelector(".side-panel");
      const bar = document.querySelector("#hpBar");
      const state = window.__ONEKNIFE_E2E__?.modules?.runtime?.state;
      return panel && getComputedStyle(panel).display !== "none" && bar && state?.player;
    },
    null,
    { timeout: 15000 }
  );
  await page.waitForTimeout(300);
}

async function readHud(page) {
  return page.evaluate(() => ({
    hp: window.__ONEKNIFE_E2E__.modules.runtime.state.player.hp,
    maxHp: window.__ONEKNIFE_E2E__.modules.runtime.state.player.maxHp,
    text: document.querySelector("#hpStat").textContent.trim(),
    width: document.querySelector("#hpBar").style.width,
    low: document.querySelector("#hpBar").classList.contains("low")
  }));
}

async function setHpAndRead(page, hp, waitMs = 300) {
  await page.evaluate((nextHp) => {
    const player = window.__ONEKNIFE_E2E__.modules.runtime.state.player;
    player.hp = nextHp;
    player.moving = false;
  }, hp);
  await page.waitForTimeout(waitMs);
  return readHud(page);
}

function assertHpCase(hud, hp, maxHp, expectedLow, label) {
  const pct = (hp / maxHp) * 100;
  assert.equal(hud.hp, hp, `${label} 当前生命未写入`);
  assert.match(hud.text, new RegExp(`^${hp} / \\d+$`), `${label} 生命文本未更新：${hud.text}`);
  assert.ok(Math.abs(parseFloat(hud.width) - pct) < 0.1, `${label} 血条宽度 ${hud.width} 与 ${pct.toFixed(3)}% 不一致`);
  assert.equal(hud.low, expectedLow, `${label} low 状态错误`);
}

async function chooseClass(page, classId) {
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.locator(`[data-class="${classId}"]`).click();
  await waitForHud(page);
  await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.setPaused(true));
  return page.evaluate(() => window.__ONEKNIFE_E2E__.modules.runtime.state.player.maxHp);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const errors = [];
  const lowhpRequests = [];
  const lowhpStatuses = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(`desktop: ${error.message}`));
    page.on("request", (request) => {
      if (/player-full-.*-lowhp\.webp/.test(request.url())) lowhpRequests.push(request.url());
    });
    page.on("response", (response) => {
      if (/player-full-.*-lowhp\.webp/.test(response.url())) lowhpStatuses.push(response.status());
    });

    const maxHp = await chooseClass(page, "warrior");
    const full = await readHud(page);
    assert.equal(full.low, false, "满血不应处于低血样式");
    assert.equal(lowhpRequests.length, 0, "满血不应加载低血立绘");

    // 26%：刚过线，仍用正常样式，也不应请求 lowhp 图。
    const above = await setHpAndRead(page, Math.ceil(maxHp * 0.26));
    assertHpCase(above, Math.ceil(maxHp * 0.26), maxHp, false, "26%");
    assert.equal(lowhpRequests.length, 0, "26% 不应加载低血立绘");

    // 25%：精确边界，必须触发 low 样式并切到 lowhp 立绘。
    const atLine = await setHpAndRead(page, Math.round(maxHp * 0.25));
    assertHpCase(atLine, Math.round(maxHp * 0.25), maxHp, true, "25%");
    await page.waitForTimeout(600);
    assert.ok(lowhpRequests.length > 0, "25% 未加载低血立绘");
    assert.ok(lowhpStatuses.length > 0 && lowhpStatuses.every((status) => status === 200), "低血立绘请求未成功");

    // 24%：线内保持低血样式。
    const below = await setHpAndRead(page, Math.floor(maxHp * 0.24));
    assertHpCase(below, Math.floor(maxHp * 0.24), maxHp, true, "24%");

    // 回到 26%：低血样式必须解除，避免“受伤后永久变红”。
    const recovered = await setHpAndRead(page, Math.ceil(maxHp * 0.26));
    assertHpCase(recovered, Math.ceil(maxHp * 0.26), maxHp, false, "恢复 26%");

    const mobileResults = [];
    for (const viewport of [
      { name: "390×844", width: 390, height: 844 },
      { name: "360×640", width: 360, height: 640 }
    ]) {
      const mobileContext = await browser.newContext({ viewport });
      const mobilePage = await mobileContext.newPage();
      mobilePage.on("pageerror", (error) => errors.push(`${viewport.name}: ${error.message}`));
      const mobileMaxHp = await chooseClass(mobilePage, "mage");
      const mobileHp = Math.round(mobileMaxHp * 0.25);
      const mobile = await setHpAndRead(mobilePage, mobileHp);
      assertHpCase(mobile, mobileHp, mobileMaxHp, true, `${viewport.name} 25%`);
      const layout = await mobilePage.evaluate(() => {
        const bar = document.querySelector("#hpBar");
        const card = bar.closest(".player-card");
        const barRect = bar.getBoundingClientRect();
        return {
          barWidth: barRect.width,
          barHeight: barRect.height,
          cardOverflow: card ? card.scrollHeight - card.clientHeight : 0,
          bodyOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
        };
      });
      assert.ok(layout.barWidth > 10 && layout.barHeight > 0, `${viewport.name} 血条不可见`);
      assert.ok(layout.cardOverflow <= 2, `${viewport.name} 玩家卡被裁 ${layout.cardOverflow}px`);
      assert.ok(layout.bodyOverflow <= 1, `${viewport.name} 横向溢出 ${layout.bodyOverflow}px`);
      mobileResults.push(`${viewport.name}:${mobile.text}/${mobile.width}`);
      await mobileContext.close();
    }

    assert.deepEqual(errors, [], "HUD 生命条测试期间页面异常");
    process.stdout.write(
      `UI hud health: PASS · 25% 边界 26/25/24/恢复 · lowhp ${lowhpRequests.length} 次/${lowhpStatuses.join(",")} · 移动端 ${mobileResults.join(" · ")}\n`
    );
    await context.close();
  } finally {
    await browser.close();
  }
})();
