// 0.8.76：macOS Chrome 偶发首屏不落 DOM / 职业卡不可交互。
// 统一入口只重试「加载页面 + 选职业」，不吞任何业务断言。
async function enterGame(page, baseUrl) {
  let lastError = null;
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await page.goto(baseUrl, { waitUntil: "load", timeout: 20000 });
      // 0.10.26：不能只等职业卡出现——卡片在 setupClasses() 就进了 DOM，
      // 此时 loadGame() 可能还没跑完。必须等 E2E 桥就绪，并且「已有存档状态」或「职业弹窗已打开」。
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
      // 职业选择只是准备步骤；直接点 DOM，避开 Playwright 对 transform 卡片的 actionability 等待。
      const needClass = await page.evaluate(() => {
        const card = document.querySelector('[data-class="warrior"]');
        return Boolean(card && !document.querySelector("#classModal")?.classList.contains("hidden"));
      });
      if (needClass) await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
      await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
      // 0.10.35：手机首屏把侧栏/动作条拆到首帧之后再显示，进入游戏不再等于 DOM 已全部展开。
      // 统一等到「首帧门闩解除 + 画布已有真实尺寸」，避免各测试用固定 50/150ms 猜启动时间。
      await page.waitForFunction(
        () => {
          const body = document.body;
          const canvas = document.querySelector("#gameCanvas");
          return (
            !body.classList.contains("class-pending") &&
            !body.classList.contains("class-revealing") &&
            canvas &&
            canvas.width > 100 &&
            canvas.height > 100
          );
        },
        { timeout: 30000 }
      );
      // 首帧标记在绘制开始前发出；再等画布真正出现非黑像素，避免测试抢在 renderAll 中途取样。
      await page.waitForFunction(
        () => {
          const canvas = document.querySelector("#gameCanvas");
          if (!canvas || canvas.width < 10 || canvas.height < 10) return false;
          const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
          for (let index = 0; index < pixels.length; index += 256) {
            if (pixels[index] || pixels[index + 1] || pixels[index + 2]) return true;
          }
          return false;
        },
        { timeout: 30000, polling: 100 }
      );
      return;
    } catch (error) {
      lastError = error;
      // 0.10.39：CI 冷环境下若 E2E 桥/职业弹窗未就绪，留下页面状态与资源时间线，避免只看到 30s 超时。
      const diagnostic = await page
        .evaluate(() => ({
          url: location.href,
          bodyClass: document.body?.className || "",
          cards: document.querySelectorAll("#classOptions .class-option").length,
          modal: document.querySelector("#classModal")?.className || null,
          splash: document.querySelector("#bootSplash")?.className || null,
          e2e: Boolean(window.__ONEKNIFE_E2E__),
          booted: Boolean(window.__oneknifeGameBooted),
          resources: performance
            .getEntriesByType("resource")
            .filter((entry) => /main\.js|vendor\.js|start-map|render\.js/.test(entry.name))
            .map((entry) => ({ name: entry.name.split("/").pop(), duration: Math.round(entry.duration), size: entry.transferSize }))
        }))
        .catch((evalError) => ({ evalError: String(evalError) }));
      console.error("[enterGame] failure", JSON.stringify({ attempt, diagnostic, pageErrors: pageErrors.slice(-5) }));
      if (attempt < 2) await page.reload({ waitUntil: "load", timeout: 20000 }).catch(() => {});
    }
  }
  throw lastError;
}

module.exports = { enterGame };
