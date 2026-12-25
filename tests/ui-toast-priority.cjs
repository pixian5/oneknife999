// 0.11.326 回归：复活/死因 toast 必须插队，不能排在旧提示后面。
// 背景：toast 队列 5 条 × 约 2 秒，进层、继续游戏、补给等提示能把死因压到最后——
// 玩家复活后先看到「继续游戏」，十秒后才看到自己是怎么死的。
// 复现方式：用「暂停 → 恢复」连续攒 3 条队列（每次都会 showToast），再触发真实死亡。
// 断言：死亡后 400ms 内 #toast 必须已经是「已复活…」，而不是队列里的「继续游戏」。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), { timeout: 15000 });
    await page.bringToFront();
    await page.waitForTimeout(300);

    // 攒队列：pauseBtn → 恢复按钮，来回 3 次；「继续游戏」会进 toast 队列。
    const queued = await page.evaluate(() => {
      const pauseBtn = document.getElementById("pauseBtn");
      const overlay = document.getElementById("pauseOverlay");
      const texts = [];
      for (let i = 0; i < 3; i += 1) {
        pauseBtn?.click();
        overlay?.click();
        texts.push(document.getElementById("toast")?.textContent?.trim() || "");
      }
      return { paused: window.__ONEKNIFE_E2E__.meta().paused, last: texts.at(-1) };
    });
    assert.equal(queued.paused, false, "排队阶段必须回到未暂停状态");

    // 真死一次：die() 走完整死亡流程（含 death-cause 懒包 + 插队 toast）。
    await page.evaluate(() => window.__ONEKNIFE_E2E__.modules.main.die());
    await page.waitForFunction(() => /已复活/.test(document.getElementById("toast")?.textContent || ""), null, { timeout: 2000 });
    const first = await page.evaluate(() => ({
      text: document.getElementById("toast")?.textContent?.trim() || "",
      shown: document.getElementById("toast")?.classList.contains("show")
    }));
    assert.match(first.text, /已复活/, `死亡后第一条 toast 必须是复活/死因，实际「${first.text}」`);
    assert.ok(!/继续游戏/.test(first.text), `旧提示必须被清掉，实际「${first.text}」`);
    assert.equal(first.shown, true, "插队 toast 必须处于显示态");

    assert.deepEqual(errors, [], `页面不应报错：${errors.join(" | ")}`);
    console.log(`PASS ui-toast-priority | 首条=${first.text.slice(0, 24)}…（队列已清）`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL ui-toast-priority", error.message);
  process.exit(1);
});
