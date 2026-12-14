// 0.8.51 回归：真实受伤后，侧栏生命文本与血条必须同步变化。
// 0.10.95：补 25% 血线边界：26% 正常、25% 触发、24% 保持、回到 26% 解除；
// 同时验证低血立绘资源只在 <=25% 时加载，并覆盖 390 / 360 两档移动端。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function waitForHud(page) {
  // 0.11.81：`.side-panel{display:none}` 只在职业揭示期成立；样式未到时它默认是 block，
  // 下面那个哨兵会立刻通过，然后量到未布局的血条。先等 deferred 真落地。
  await ensureDeferredCss(page);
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
  // 0.11.41：原先这里固定 waitForTimeout(300)。0.11.40 全量首跑在 360×640 读到旧文本「108 / 108」，
  // 说明高负载下 300ms 可能一帧 HUD 都没刷到；改为等 #hpStat 文本与运行时血量一致再进断言。
  await page.waitForFunction(
    () => {
      const state = window.__ONEKNIFE_E2E__?.modules?.runtime?.state;
      const text = document.querySelector("#hpStat")?.textContent.trim() ?? "";
      const match = /^([\d,]+)\s*\/\s*([\d,]+)$/.exec(text);
      if (!state?.player || !match || !(state.player.maxHp > 0)) return false;
      const hpNow = Math.max(0, Math.min(Math.ceil(state.player.maxHp), Math.ceil(state.player.hp)));
      return Number(match[1].replace(/,/g, "")) === hpNow;
    },
    null,
    { timeout: 15000 }
  );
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

async function setHpAndRead(page, hp, maxHp, expectedLow) {
  await page.evaluate((nextHp) => {
    const player = window.__ONEKNIFE_E2E__.modules.runtime.state.player;
    player.hp = nextHp;
    player.moving = false;
  }, hp);
  // 0.11.41：固定等待换成条件等待——文本、血条宽度、low 样式三者同时到位才算 HUD 刷完，
  // 既消掉固定 300ms 竞态，也保留「等不到就超时失败」的严格性。
  const wantWidth = (hp / maxHp) * 100;
  try {
    await page.waitForFunction(
      ({ hp, maxHp, expectedLow, wantWidth }) => {
        const bar = document.querySelector("#hpBar");
        const text = document.querySelector("#hpStat")?.textContent.trim() ?? "";
        const match = /^([\d,]+)\s*\/\s*([\d,]+)$/.exec(text);
        if (!bar || !match) return false;
        const shownHp = Number(match[1].replace(/,/g, ""));
        const shownMax = Number(match[2].replace(/,/g, ""));
        const width = parseFloat(bar.style.width);
        return shownHp === hp && shownMax === maxHp && Math.abs(width - wantWidth) < 0.1 && bar.classList.contains("low") === expectedLow;
      },
      { hp, maxHp, expectedLow, wantWidth },
      { timeout: 5000 }
    );
  } catch (error) {
    const hud = await readHud(page);
    throw new Error(`HUD 5s 内未刷到 ${hp} / ${maxHp}（low=${expectedLow}），实际「${hud.text}」width=${hud.width} low=${hud.low}`);
  }
  return readHud(page);
}

// 低血立绘是异步资源请求，固定 600ms 在慢机器上同样会假失败。
async function waitUntil(check, timeout = 5000, interval = 50) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (check()) return true;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  return check();
}

// HUD 用 formatNumber 输出，四位血会带千分位（如「1,088」），不能拿模板正则硬比。
function parseHpText(text) {
  const match = /^([\d,]+)\s*\/\s*([\d,]+)$/.exec(String(text || "").trim());
  if (!match) return null;
  return {
    hp: Number(match[1].replace(/,/g, "")),
    maxHp: Number(match[2].replace(/,/g, ""))
  };
}

function assertHpCase(hud, hp, maxHp, expectedLow, label) {
  const pct = (hp / maxHp) * 100;
  assert.equal(hud.hp, hp, `${label} 当前生命未写入`);
  const shown = parseHpText(hud.text);
  assert.ok(shown, `${label} 生命文本格式异常：${hud.text}`);
  assert.equal(shown.hp, hp, `${label} 生命文本未更新：${hud.text}`);
  assert.equal(shown.maxHp, maxHp, `${label} 生命上限文本不符：${hud.text}`);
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
    const above = await setHpAndRead(page, Math.ceil(maxHp * 0.26), maxHp, false);
    assertHpCase(above, Math.ceil(maxHp * 0.26), maxHp, false, "26%");
    assert.equal(lowhpRequests.length, 0, "26% 不应加载低血立绘");

    // 25%：精确边界，必须触发 low 样式并切到 lowhp 立绘。
    const atLine = await setHpAndRead(page, Math.round(maxHp * 0.25), maxHp, true);
    assertHpCase(atLine, Math.round(maxHp * 0.25), maxHp, true, "25%");
    const lowhpLoaded = await waitUntil(() => lowhpRequests.length > 0 && lowhpStatuses.length > 0);
    assert.ok(lowhpLoaded, "25% 未加载低血立绘");
    assert.ok(lowhpStatuses.length > 0 && lowhpStatuses.every((status) => status === 200), "低血立绘请求未成功");

    // 24%：线内保持低血样式。
    const below = await setHpAndRead(page, Math.floor(maxHp * 0.24), maxHp, true);
    assertHpCase(below, Math.floor(maxHp * 0.24), maxHp, true, "24%");

    // 回到 26%：低血样式必须解除，避免“受伤后永久变红”。
    const recovered = await setHpAndRead(page, Math.ceil(maxHp * 0.26), maxHp, false);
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
      const mobile = await setHpAndRead(mobilePage, mobileHp, mobileMaxHp, true);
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
