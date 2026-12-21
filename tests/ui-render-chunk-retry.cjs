// 0.11.159 回归：绘制层 chunk（chunks/render.js）在弱网下失败后的自愈路径。
// 背景：0.11.157 证实「浏览器 module map 会缓存 import 失败，同名 URL 不再发请求」，
// 绘制层用的是 `import("./render.js")`，一旦这次抖动，整局就是没有画面的空壳——
// 而 boot 兜底卡只在 boot-ready 之前生效，玩家进游戏后连提示都看不到。
// 本用例验三件事：
//   A. 第一次请求失败 → 自动换 `?renderRetry=1` 再试一次 → 画面自己长回来（不需要玩家刷新）；
//   B. 两次都失败 → 必须给出「刷新页面」的明确提示，且状态机不被拖死（这局还能继续玩）；
//   C. 放开拦截 + 刷新后能正常进游戏（恢复路径通）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const RENDER_RE = /\/chunks\/render\.js/;

// 不用 game-entry 的 enterGame：它要等画布出非黑像素，而这里正好在验证「画布没出来」的场景。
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

async function pickWarrior(page) {
  await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());

  // ---------- A：单次失败后带 query 自动重试成功 ----------
  {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__renderReadyFlag = false;
      window.addEventListener("oneknife:render-ready", () => {
        window.__renderReadyFlag = true;
      });
    });
    const urls = [];
    await page.route("**/chunks/render.js*", async (route) => {
      const url = route.request().url();
      urls.push(url);
      if (urls.length === 1) {
        await route.abort("failed"); // 只打挂第一次，模拟一次网络抖动
        return;
      }
      await route.continue();
    });

    await bootToClassModal(page);
    await pickWarrior(page);
    await page.waitForFunction(() => window.__renderReadyFlag === true, { timeout: 25000 });

    assert.ok(urls.length >= 2, `绘制层只请求了 ${urls.length} 次，没有自动重试`);
    assert.match(urls[1], /renderRetry=1/, `重试 URL 没带 query（仍是失败缓存里的同一个 URL）：${urls[1]}`);
    const canvasAlive = await page.evaluate(() => {
      const canvas = document.querySelector("#gameCanvas");
      return Boolean(canvas) && canvas.width > 100 && canvas.height > 100;
    });
    assert.ok(canvasAlive, "重试成功后画布仍没有真实尺寸");
    await context.close();
    console.log(`[render-chunk-retry] A OK：首次失败 → 自动重试 ${urls.length} 次命中 ?renderRetry=1，画面自行恢复`);
  }

  // ---------- B：两次都失败 → 明确提示刷新，状态机不崩 ----------
  {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    const attempts = [];
    await page.route("**/chunks/render.js*", async (route) => {
      attempts.push(route.request().url());
      await route.abort("failed");
    });
    await bootToClassModal(page);
    await pickWarrior(page);
    await page.waitForTimeout(3000);

    const state = await page.evaluate(() => ({
      toast: document.querySelector("#toast")?.textContent || "",
      player: Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player),
      bootFailed: document.body.classList.contains("boot-failed")
    }));
    assert.ok(attempts.length >= 2, `两次都失败时应当一共试过至少 2 次请求，实际 ${attempts.length} 次`);
    assert.ok(/刷新页面/.test(state.toast), `全部失败后没有提示玩家刷新（toast=${state.toast}）`);
    assert.ok(state.player, "绘制层失败把状态机拖死了：玩家角色都没建起来");
    await context.close();
    console.log(`[render-chunk-retry] B OK：${attempts.length} 次全失败 → toast 提示刷新，状态机仍在`);
  }

  // ---------- C：放开拦截 + 刷新 → 正常进游戏 ----------
  {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    await bootToClassModal(page);
    await pickWarrior(page);
    await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
    await page.waitForFunction(
      () => {
        const canvas = document.querySelector("#gameCanvas");
        if (!canvas || canvas.width < 10) return false;
        const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        for (let index = 0; index < pixels.length; index += 256) {
          if (pixels[index] || pixels[index + 1] || pixels[index + 2]) return true;
        }
        return false;
      },
      { timeout: 30000, polling: 100 }
    );
    await context.close();
    console.log("[render-chunk-retry] C OK：无拦截时正常出画（对照基线）");
  }

  await browser.close();
  console.log(JSON.stringify({ ok: true }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
