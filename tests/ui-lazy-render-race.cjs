// 0.10.40 防回归：懒绘制层首帧尺寸竞态。
//
// 背景：0.10.39 首跑 CI 有 11 个 UI job 超时，根因是「选职业 -> releaseClassPending
// 的 16ms 宏任务」与懒加载的 render.js 抢同一个首帧窗口：
//   1) render.js 尚未接管时，桥接层可能先按窗口尺寸把 canvas 标成已定尺寸；
//   2) releaseClassPending 的 16ms 回调随后按真实游戏区尺寸重设 backing store，
//      赋值 canvas.width/height 会清空位图；
//   3) 如果这一拍没有同步补画，画布会停在空白，直到下一次 UI 重绘才恢复。
// 修复是在 syncCanvasSize() 之后立刻 renderAll()。本用例把 16ms 回调延迟到 600ms，
// 并在回调前把 canvas 改成过期尺寸、冻结 rAF，确保只有「同步补画」能救回画面。
//
// 断言失败时不是样式问题，而是首帧竞态回归：玩家选完职业会看到空白画布。
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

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
      // 只改 releaseClassPending 的 16ms 宏任务，制造「绘制层已就绪、尺寸回调才来」的窗口。
      window.setTimeout = function patchedSetTimeout(fn, delay, ...args) {
        if (delay === 16) return nativeSetTimeout(fn, 600, ...args);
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
    // 先让正常帧循环跑起来、deferred CSS 与 ResizeObserver 完成布局；
    // 再冻结 rAF 并把 backing store 改成过期尺寸，600ms 的 release 回调会重设并清空位图。
    await page.waitForTimeout(500);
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
    await page.waitForTimeout(1100);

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
