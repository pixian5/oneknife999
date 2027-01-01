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

    // 0.11.536：暂停守卫提示（面板开着按无效键）也属于「立刻要看到」的反馈，
    // 必须顶掉队列里的旧提示；此前会排在「继续游戏」后面等约 2 秒以上。
    await page.evaluate(() => {
      const pauseBtn = document.getElementById("pauseBtn");
      const overlay = document.getElementById("pauseOverlay");
      for (let i = 0; i < 3; i += 1) {
        pauseBtn?.click();
        overlay?.click();
      }
    });
    await page.bringToFront();
    await page.keyboard.press("o");
    await page.waitForFunction(() => !document.getElementById("settingsModal")?.classList.contains("hidden"), null, { timeout: 3000 });
    await page.keyboard.press("x");
    await page
      .waitForFunction(() => (document.getElementById("toast")?.textContent || "").includes("键位设置开着"), null, { timeout: 600 })
      .catch(async () => {
        throw new Error(`暂停守卫提示被旧 toast 拖住：${await page.locator("#toast").textContent()}`);
      });
    const guard = await page.evaluate(() => ({
      text: document.getElementById("toast")?.textContent?.trim() || "",
      shown: document.getElementById("toast")?.classList.contains("show")
    }));
    assert.ok(!/继续游戏/.test(guard.text), `守卫提示必须立即顶掉旧提示，实际「${guard.text}」`);
    assert.equal(guard.shown, true, "守卫提示必须处于显示态");

    // 0.11.537：鼠标点侧栏「区域导航」在暂停时也有守卫提示（render-hud 的 hudToast → oneknife:toast 事件通道），
    // 它同样必须插队即时显示，不能排在旧「继续游戏」队列后面。
    await page.keyboard.press("Escape");
    await page.waitForFunction(
      () => document.getElementById("settingsModal")?.classList.contains("hidden") && !window.__ONEKNIFE_E2E__.meta().paused,
      null,
      { timeout: 3000 }
    );
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll("#regionList [data-map-id]").length > 1, null, { timeout: 10000 });
    const regionTarget = await page.evaluate(() => {
      const pauseBtn = document.getElementById("pauseBtn");
      const overlay = document.getElementById("pauseOverlay");
      for (let i = 0; i < 3; i += 1) {
        pauseBtn?.click();
        overlay?.click();
      }
      // 把当前图标成已通关，使相邻前进图能通过「尚未通关」检查，走到暂停守卫分支。
      const api = window.__ONEKNIFE_E2E__;
      const progress = api.modules.runtime.mapProgress();
      progress.kills = progress.need;
      progress.bossDefeated = true;
      api.testApi.renderAll();
      const nodes = [...document.querySelectorAll("#regionList [data-map-id]")];
      const current = nodes.find((node) => node.classList.contains("current"));
      const other = nodes.find((node) => node !== current && node.dataset.mapId);
      pauseBtn?.click();
      return other?.dataset.mapId || "";
    });
    assert.ok(regionTarget, "区域导航里必须有相邻的非当前地图按钮");
    assert.equal(await page.evaluate(() => document.body.classList.contains("paused")), true, "点击区域导航前必须已暂停");
    await page.click(`#regionList [data-map-id="${regionTarget}"]`, { timeout: 3000 });
    await page
      .waitForFunction(() => (document.getElementById("toast")?.textContent || "").includes("游戏已暂停"), null, { timeout: 600 })
      .catch(async () => {
        throw new Error(`鼠标区域导航的暂停守卫提示被旧 toast 拖住：${await page.locator("#toast").textContent()}`);
      });
    const regionGuard = await page.evaluate(() => ({
      text: document.getElementById("toast")?.textContent?.trim() || "",
      shown: document.getElementById("toast")?.classList.contains("show")
    }));
    assert.match(regionGuard.text, /^游戏已暂停/, `鼠标守卫提示必须是暂停守卫本身，实际「${regionGuard.text}」`);
    assert.equal(regionGuard.shown, true, "鼠标守卫提示必须处于显示态");

    assert.deepEqual(errors, [], `页面不应报错：${errors.join(" | ")}`);
    console.log(`PASS ui-toast-priority | 首条=${first.text.slice(0, 24)}…（队列已清）；守卫提示立即显示=键位设置开着 + 鼠标区域导航`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL ui-toast-priority", error.message);
  process.exit(1);
});
