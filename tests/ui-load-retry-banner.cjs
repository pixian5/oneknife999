// 0.11.161 回归：加载失败时的「游戏内重试」条。
// 背景：懒分块失败后只提示「刷新页面（F5）」——手机上没有 F5，玩家等于被卡死。
// 本用例验：
//   A. 绘制层两次都失败 → 出现 #loadRetryBanner，点「重试」并把网络放开后能自己恢复、条子自动收起；
//   B. 320 窄屏下条子不越界、按钮满足 44px 触摸高度（失败场景下它是唯一出口）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function bootToClassModal(page) {
  await page.goto(BASE_URL, { waitUntil: "load", timeout: 20000 });
  await page.waitForFunction(
    () => {
      const api = window.__ONEKNIFE_E2E__;
      const modal = document.querySelector("#classModal");
      return Boolean(api) && Boolean(modal) && !modal.classList.contains("hidden");
    },
    { timeout: 30000 }
  );
}

const bannerState = (page) =>
  page.evaluate(() => {
    const banner = document.querySelector("#loadRetryBanner");
    const button = document.querySelector("#loadRetryBtn");
    if (!banner || banner.hidden) return { visible: false };
    const rect = banner.getBoundingClientRect();
    const brect = button ? button.getBoundingClientRect() : null;
    return {
      visible: true,
      text: (document.querySelector("#loadRetryText")?.textContent || "").trim(),
      button: button ? (button.textContent || "").trim() : "",
      rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width },
      buttonRect: brect ? { width: brect.width, height: brect.height } : null,
      viewport: { width: window.innerWidth, height: window.innerHeight }
    };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());

  // ---------- A：失败 → 条子出现 → 点重试自愈 ----------
  {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__renderReadyFlag = false;
      window.addEventListener("oneknife:render-ready", () => {
        window.__renderReadyFlag = true;
      });
    });
    let blocking = true;
    await page.route("**/chunks/render.js*", async (route) => {
      if (blocking) {
        await route.abort("failed");
        return;
      }
      await route.continue();
    });
    await bootToClassModal(page);
    await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
    await page
      .waitForFunction(
        () => {
          const banner = document.querySelector("#loadRetryBanner");
          return Boolean(banner) && !banner.hidden;
        },
        { timeout: 20000 }
      )
      .catch(() => {});

    const failed = await bannerState(page);
    assert.equal(failed.visible, true, "两次加载都失败后没有出现「重试」条（手机玩家没有 F5，等于死路）");
    assert.match(failed.text, /画面加载失败|加载失败/, `重试条文案不对：${failed.text}`);
    assert.match(failed.button, /重试/, `重试条上没有「重试」按钮：${failed.button}`);
    assert.ok(failed.buttonRect && failed.buttonRect.height >= 44, `重试按钮高度不足 44px（${failed.buttonRect?.height}）`);

    // 放开网络再点重试：加载器会换 ?renderRetry=N 的新 URL，不刷新也应恢复。
    blocking = false;
    await page.click("#loadRetryBtn");
    await page.waitForFunction(() => window.__renderReadyFlag === true, { timeout: 25000 });
    // 几何测量前显式等 deferred CSS：本用例量的是条子的 rect，样式没到就量会假红（见 0.11.81 守卫）。
    await waitForDeferredCss(page);
    const after = await bannerState(page);
    assert.equal(after.visible, false, "重试成功后重试条没有收起");
    const canvasAlive = await page.evaluate(() => {
      const canvas = document.querySelector("#gameCanvas");
      return Boolean(canvas) && canvas.width > 100 && canvas.height > 100;
    });
    assert.ok(canvasAlive, "重试成功后画布没有真实尺寸");
    await context.close();
    console.log("[load-retry-banner] A OK：失败出条 → 点重试自愈，条子自动收起");
  }

  // ---------- B：320 窄屏不越界 ----------
  {
    const context = await browser.newContext({ viewport: { width: 320, height: 480 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await page.route("**/chunks/render.js*", async (route) => {
      await route.abort("failed");
    });
    await bootToClassModal(page);
    await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
    await page.waitForFunction(
      () => {
        const banner = document.querySelector("#loadRetryBanner");
        return Boolean(banner) && !banner.hidden;
      },
      { timeout: 20000 }
    );
    const narrow = await bannerState(page);
    assert.equal(narrow.visible, true, "320 窄屏下没有出现重试条");
    assert.ok(narrow.rect.left >= -0.5, `重试条左边越界（left=${narrow.rect.left}）`);
    assert.ok(narrow.rect.right <= narrow.viewport.width + 0.5, `重试条右边越界（right=${narrow.rect.right} / ${narrow.viewport.width}）`);
    assert.ok(
      narrow.rect.bottom <= narrow.viewport.height + 0.5,
      `重试条底部越界（bottom=${narrow.rect.bottom} / ${narrow.viewport.height}）`
    );
    assert.ok(narrow.buttonRect.height >= 44, `窄屏重试按钮高度不足 44px（${narrow.buttonRect.height}）`);
    await context.close();
    console.log(
      `[load-retry-banner] B OK：320 宽下条子 ${Math.round(narrow.rect.width)}px 不越界，按钮 ${Math.round(narrow.buttonRect.width)}×${Math.round(narrow.buttonRect.height)}`
    );
  }

  // ---------- C：网络恢复（online 事件）自动重试，不用玩家点 ----------
  {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__renderReadyFlag = false;
      window.addEventListener("oneknife:render-ready", () => {
        window.__renderReadyFlag = true;
      });
    });
    let blocking = true;
    let requests = 0;
    await page.route("**/chunks/render.js*", async (route) => {
      requests += 1;
      if (blocking) {
        await route.abort("failed");
        return;
      }
      await route.continue();
    });
    await bootToClassModal(page);
    await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
    await page.waitForFunction(
      () => {
        const banner = document.querySelector("#loadRetryBanner");
        return Boolean(banner) && !banner.hidden;
      },
      { timeout: 20000 }
    );
    const before = requests;
    blocking = false;
    // 用真实的 offline → online 切换触发 navigator 的 online 事件（不是模拟点击）。
    await context.setOffline(true);
    await page.waitForTimeout(300);
    await context.setOffline(false);
    await page.waitForFunction(() => window.__renderReadyFlag === true, { timeout: 25000 });
    assert.ok(requests > before, `网络恢复后没有发起新的绘制层请求（${before} → ${requests}）`);
    const afterAuto = await bannerState(page);
    assert.equal(afterAuto.visible, false, "自动重试成功后重试条没有收起");
    await context.close();
    console.log(`[load-retry-banner] C OK：online 事件自动重试（请求 ${before} → ${requests}），无需点按钮`);
  }

  await browser.close();
  console.log(JSON.stringify({ ok: true }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
