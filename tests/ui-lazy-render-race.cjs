// 0.10.40 防回归：懒绘制层首帧尺寸竞态。
//
// 背景：0.10.39 首跑 CI 有 11 个 UI job 超时，根因是「选职业 -> releaseClassPending
// 的 16ms 宏任务」与懒加载的 render.js 抢同一个首帧窗口：
//   1) render.js 尚未接管时，桥接层可能先按窗口尺寸把 canvas 标成已定尺寸；
//   2) releaseClassPending 的 16ms 回调随后按真实游戏区尺寸重设 backing store，
//      赋值 canvas.width/height 会清空位图；
//   3) 如果这一拍没有同步补画，画布会停在空白，直到下一次 UI 重绘才恢复。
// 修复是在 syncCanvasSize() 之后立刻 renderAll()。本用例把 16ms 回调扣住，
// 等 deferred CSS 与布局真正就绪、冻结 rAF 并设置过期尺寸后，再手动放行回调，
// 确保只有「syncCanvasSize 后的同步补画」能救回画面。
//
// 断言失败时不是样式问题，而是首帧竞态回归：玩家选完职业会看到空白画布。
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.ONEKNIFE_LAZY_RACE_PORT || 4199);
const BASE_URL = `http://127.0.0.1:${PORT}/?e2e=1`;

function waitForServer(url, timeoutMs = 15000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) resolve();
        else retry();
      });
      req.on("error", retry);
      req.setTimeout(1000, () => req.destroy());
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) reject(new Error(`静态服务未在 ${timeoutMs}ms 内就绪：${url}`));
      else setTimeout(tick, 120);
    };
    tick();
  });
}

async function main() {
  const server = spawn("python3", ["tools/serve_static.py", String(PORT), "game"], {
    cwd: ROOT,
    stdio: "ignore"
  });
  let browser = null;
  try {
    await waitForServer(`http://127.0.0.1:${PORT}/`);
    browser = await chromium.launch(browserLaunchOptions());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.addInitScript(() => {
      const nativeSetTimeout = window.setTimeout.bind(window);
      // 0.10.59：不再固定延迟 600ms 猜 releaseClassPending 的回调时机。
      // 先把 16ms 回调扣住；deferred CSS 就绪、rAF 冻结后再由测试手动放行，
      // 保证「先设置过期 backing store，后执行 syncCanvasSize + renderAll」的竞态顺序。
      window.__lazyRaceRelease = null;
      window.__lazyRaceRenderReady = false;
      window.addEventListener("oneknife:render-ready", () => {
        window.__lazyRaceRenderReady = true;
      });
      window.setTimeout = function patchedSetTimeout(fn, delay, ...args) {
        if (delay === 16) {
          window.__lazyRaceRelease = () => fn(...args);
          return 0;
        }
        return nativeSetTimeout(fn, delay, ...args);
      };
      // 冻结 rAF：没有同步补画时，画布不会被下一帧自动救回。
      const nativeRaf = window.requestAnimationFrame.bind(window);
      window.__lazyRaceFreezeRaf = false;
      window.requestAnimationFrame = function patchedRaf(callback) {
        if (window.__lazyRaceFreezeRaf) return 0;
        return nativeRaf(callback);
      };
    });

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#classOptions .class-option", { timeout: 15000 });
    await page.click('#classOptions .class-option[data-class="warrior"]');
    // 0.10.59：先等选职业流程走到 releaseClassPending 的 16ms 回调，并等绘制层接管；
    // 此时回调被扣住，不会提前 syncCanvasSize()/renderAll()。
    await page.waitForFunction(() => Boolean(window.__lazyRaceRelease) && window.__lazyRaceRenderReady === true, {
      timeout: 15000,
      polling: 20
    });
    // 在 rAF 仍可运行时手动触发首帧事件，让 app 走真实的 loadDeferredCss() 注入路径；
    // waitForDeferredCss 负责确认 rules 可读、哨兵生效、画布/动作条几何连续两帧稳定。
    await page.evaluate(() => window.dispatchEvent(new Event("oneknife:first-frame")));
    await waitForDeferredCss(page);

    // deferred CSS 与布局已就绪，再冻结 rAF 并把 backing store 改成过期尺寸。
    await page.evaluate(() => {
      window.__lazyRaceFreezeRaf = true;
      const canvas = document.querySelector("#gameCanvas");
      // 固定 CSS 尺寸，只改 backing store，模拟 ResizeObserver 纠正前的过期位图；
      // 若直接改 width/height，canvas 没有固定 CSS 宽高时会连布局一起缩成 2×2。
      const rect = canvas.getBoundingClientRect();
      canvas.style.width = `${Math.round(rect.width)}px`;
      canvas.style.height = `${Math.round(rect.height)}px`;
      canvas.width = 2;
      canvas.height = 2;
    });
    // 放行被扣住的 releaseClassPending 回调：它会 syncCanvasSize()（清空位图）后立即 renderAll()。
    await page.evaluate(() => {
      const release = window.__lazyRaceRelease;
      window.__lazyRaceRelease = null;
      if (!release) throw new Error("releaseClassPending 回调未就绪");
      release();
    });
    // 0.10.59：不再固定等 1100ms；条件等到 backing store 恢复且有色像素超过 5%。
    await page.waitForFunction(
      () => {
        const canvas = document.querySelector("#gameCanvas");
        if (!canvas || canvas.width <= 100 || canvas.height <= 100) return false;
        const ctx = canvas.getContext("2d");
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let colored = 0;
        let samples = 0;
        for (let index = 0; index < data.length; index += 32) {
          samples += 1;
          if (data[index] || data[index + 1] || data[index + 2] || data[index + 3]) colored += 1;
        }
        return colored / Math.max(1, samples) > 0.05;
      },
      { timeout: 5000, polling: 50 }
    );

    const result = await page.evaluate(() => {
      const canvas = document.querySelector("#gameCanvas");
      const ctx = canvas.getContext("2d");
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let colored = 0;
      let samples = 0;
      for (let index = 0; index < data.length; index += 32) {
        samples += 1;
        if (data[index] || data[index + 1] || data[index + 2] || data[index + 3]) colored += 1;
      }
      const snapshot = window.__ONEKNIFE_E2E__?.snapshot?.() || null;
      return {
        width: canvas.width,
        height: canvas.height,
        cssWidth: Math.round(canvas.getBoundingClientRect().width),
        cssHeight: Math.round(canvas.getBoundingClientRect().height),
        colored,
        samples,
        hasPlayer: Boolean(snapshot?.player),
        classRevealing: document.body.classList.contains("class-revealing")
      };
    });

    assert.equal(pageErrors.length, 0, `页面运行错误：${pageErrors.join(" | ")}`);
    assert.ok(result.hasPlayer, "选职业后没有玩家状态，竞态用例前置条件未满足");
    assert.ok(result.width > 100 && result.height > 100, `画布 backing store 未恢复：${result.width}x${result.height}`);
    assert.ok(result.cssWidth > 100 && result.cssHeight > 100, `画布 CSS 尺寸异常：${result.cssWidth}x${result.cssHeight}`);
    const coloredRatio = result.colored / Math.max(1, result.samples);
    assert.ok(
      coloredRatio > 0.05,
      `画布在尺寸回调后仍为空白（有色采样 ${result.colored}/${result.samples}，比例 ${(coloredRatio * 100).toFixed(1)}%）`
    );
    console.log(
      `[lazy-render-race] PASS canvas ${result.width}x${result.height}，有色采样 ${(coloredRatio * 100).toFixed(1)}%，class-revealing=${result.classRevealing}`
    );
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(`[lazy-render-race] FAIL ${error.message}`);
  process.exit(1);
});
