// 0.10.68：点击职业后必须有真实可见的加载反馈，且不能出现可点按钮或伪造进度。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    // 人为拖慢绘制包，复现「职业遮罩已收起、首帧地图还没出来」的空画布窗口。
    await page.route("**/chunks/render.js", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await route.continue();
    });
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        return (
          window.__oneknifeGameBooted === true &&
          modal &&
          !modal.classList.contains("hidden") &&
          document.querySelector("#classOptions .class-option")
        );
      },
      null,
      { timeout: 15000, polling: 16 }
    );
    // 点击后同步检查：状态行必须已显示，动画必须真实存在。
    const feedback = await page.evaluate(() => {
      document.querySelector('#classOptions [data-class="warrior"]').click();
      const modal = document.getElementById("classModal");
      const line = document.getElementById("classLoading");
      if (!modal || !line) return null;
      const style = getComputedStyle(line);
      return {
        pending: modal.classList.contains("is-pending"),
        display: style.display,
        text: line.textContent.trim(),
        animation: style.animationName,
        buttons: line.querySelectorAll("button").length
      };
    });
    assert.ok(feedback, "应存在 #classLoading 状态行");
    assert.equal(feedback.pending, true, "点击后职业弹窗应进入 is-pending");
    assert.notEqual(feedback.display, "none", "加载状态行必须可见");
    assert.match(feedback.text, /正在进入/, "状态行必须是明确文案");
    assert.notEqual(feedback.animation, "none", "状态行必须有持续动画");
    assert.equal(feedback.buttons, 0, "加载反馈内不能有可点按钮");
    // 等职业遮罩收起、首帧还没到的真实空窗，确认固定状态线确实在屏幕上。
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        return modal?.classList.contains("hidden") && document.body.classList.contains("class-revealing");
      },
      null,
      { timeout: 15000, polling: 16 }
    );
    const sceneVisible = await page.evaluate(() => {
      const line = document.getElementById("sceneLoading");
      return { display: getComputedStyle(line).display, text: line.textContent.trim() };
    });
    assert.notEqual(sceneVisible.display, "none", "空画布窗口必须显示场景状态行");
    assert.match(sceneVisible.text, /正在进入/, "场景状态行必须是明确文案");
    // 再验证 CSS 在 revealing 状态下不拦截点击。
    const scene = await page.evaluate(() => {
      document.body.classList.add("class-revealing");
      const line = document.getElementById("sceneLoading");
      const style = getComputedStyle(line);
      const result = {
        display: style.display,
        animation: style.animationName,
        pointerEvents: style.pointerEvents,
        text: line.textContent.trim()
      };
      document.body.classList.remove("class-revealing");
      return result;
    });
    assert.notEqual(scene.display, "none", "场景加载窗口必须显示状态行");
    assert.notEqual(scene.animation, "none", "场景状态行必须有持续动画");
    assert.equal(scene.pointerEvents, "none", "场景状态行不能拦截点击");
    assert.match(scene.text, /正在进入/, "场景状态行必须是明确文案");
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        const canvas = document.querySelector("#gameCanvas");
        return modal?.classList.contains("hidden") && canvas && canvas.width > 100;
      },
      null,
      { timeout: 15000, polling: 16 }
    );
    const hidden = await page.evaluate(() => {
      const line = document.getElementById("classLoading");
      const modal = document.getElementById("classModal");
      return modal.classList.contains("hidden") && line.getClientRects().length === 0;
    });
    assert.equal(hidden, true, "进入游戏后状态行必须不可见");
    assert.equal(errors.length, 0, `页面不应有异常：${errors.join(" | ")}`);
    console.log("LOAD FEEDBACK PASS | visible y | animation y | button n | hidden y");
  } finally {
    await context.close();
    await browser.close();
  }
})().catch((error) => {
  console.error("LOAD FEEDBACK FAIL |", error.message);
  process.exitCode = 1;
});
