// 0.11.157 回归：商店懒包（chunks/shop-ui-*.js）的加载失败不能把这一局废掉。
// 现场：线上冒烟「走到镇里按 F 八次都开不了店」。实测根因有两条：
//   1) loadShopUi() 把 rejected promise 缓存在 shopUiPromise 里 → 之后再按 F 直接拿到同一个失败；
//   2) 更狠的是浏览器自己也会缓存——同名 URL 的动态 import 失败后不会再发请求（实测整局只 1 次请求），
//      所以「in-page 重试」根本救不回来，只能在失败时明确让玩家刷新。
// 本用例验三件事：
//   A. 标题 idle 阶段就预取了 shop-ui 分块（进镇按 F 时模块已在内存，失败窗口≈0）；
//   B. 拦截分块时按 F 会给出「请刷新页面」的明确提示，且面板不会假装打开；
//   C. 刷新页面（module map 重置）后按 F 能正常开店——证明玩家的恢复路径是通的。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const shopOpen = (page) =>
  page.evaluate(() => {
    const card = document.querySelector("#shopCard");
    return Boolean(card) && !card.classList.contains("hidden") && getComputedStyle(card).display !== "none";
  });

const placeInTown = async (page) => {
  await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.loadMap("ash_outskirts", 330, 1100, true));
  await page.waitForTimeout(500);
  const at = await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return { x: Math.round(st.player.x), y: Math.round(st.player.y) };
  });
  assert.ok(at.x > 178 && at.x < 482 && at.y > 978 && at.y < 1222, `没站进城镇（${at.x},${at.y}）`);
};

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());

  // ---------- A：idle 预取 ----------
  {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    let prefetched = 0;
    page.on("request", (request) => {
      if (/\/chunks\/shop-ui(-[^/]+)?\.js/.test(request.url())) prefetched += 1;
    });
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    // idle 预取挂在标题阶段，给它最多 5 秒。
    for (let i = 0; i < 25 && prefetched === 0; i += 1) await page.waitForTimeout(200);
    assert.ok(prefetched >= 1, "标题 idle 阶段没有预取 shop-ui 分块（进镇按 F 才首次拉取，抖动就废一局）");

    await placeInTown(page);
    const before = prefetched;
    await page.keyboard.press("f");
    await page.waitForTimeout(800);
    assert.equal(await shopOpen(page), true, "预取完成后按 F 仍打不开商店");
    assert.equal(prefetched, before, "按 F 时又发了一次 shop-ui 请求（预取没命中缓存）");
    await context.close();
    console.log(`[chunk-retry] A OK：idle 预取 ${prefetched} 次，按 F 秒开且无重复请求`);
  }

  // ---------- B / C：拦截失败 → 明确提示 → 刷新恢复 ----------
  {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    let blocking = true;
    await page.route("**/chunks/shop-ui*.js*", async (route) => {
      if (blocking) {
        await route.abort("failed");
        return;
      }
      await route.continue();
    });
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await placeInTown(page);
    await page.keyboard.press("f");
    await page.waitForTimeout(1200);

    const failed = await page.evaluate(() => ({
      open: window.__ONEKNIFE_E2E__.testApi.state().shopOpen,
      toast: document.querySelector("#toast")?.textContent || ""
    }));
    assert.equal(failed.open, false, "分块被打挂时 state.shopOpen 不该变成 true");
    assert.equal(await shopOpen(page), false, "分块被打挂时面板不该显示");
    assert.ok(/刷新页面/.test(failed.toast), `失败提示没告诉玩家刷新：${failed.toast}`);
    // 0.11.161：除了让玩家刷新，还必须给一个真正能点的「重试」（手机没有 F5）。
    const banner = await page.evaluate(() => {
      const node = document.querySelector("#loadRetryBanner");
      return { visible: Boolean(node) && !node.hidden, text: (document.querySelector("#loadRetryText")?.textContent || "").trim() };
    });
    assert.equal(banner.visible, true, "商店失败后没有出现「重试」条");
    assert.match(banner.text, /加载失败/, `重试条文案不对：${banner.text}`);

    // 恢复路径（0.11.166）：以前只能刷新页面——同一个 URL 的失败会被模块表回放，点重试也白点。
    // 现在重试换 ?shopRetry=N，放开拦截后点「重试」就该自己恢复，不必刷新。
    blocking = false;
    await page.locator("#loadRetryBtn").click();
    await page.waitForFunction(
      () => {
        const node = document.querySelector("#loadRetryBanner");
        return !node || node.hidden;
      },
      null,
      { timeout: 15000 }
    );
    // 不复读 toast：#toast 是队列，textContent 可能是上一条「请刷新页面」，读它只会得到假信号。
    await page.keyboard.press("f");
    await page.waitForTimeout(1200);
    assert.equal(await shopOpen(page), true, "点重试恢复后按 F 仍打不开商店——换 URL 重试没生效");
    await context.close();
    console.log("[chunk-retry] B/C OK：失败提示 + 重试条，点重试换 URL 自愈后按 F 正常开店");
  }

  await browser.close();
  console.log(JSON.stringify({ ok: true }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
