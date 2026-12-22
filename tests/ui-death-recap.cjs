// 0.11.208 回归：死亡必须回述死因。
// 背景：diagnostics.deaths 早就记了 killer / 首领剩余血 / 毒层 / 脚下危险区，但玩家界面只说「已复活」，
// 玩家死了不知道为什么死。本用例锁住「日志 + toast 都带死因摘要」这条契约，防止以后被改回纯提示。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(200);

    // 收集 toast 显示过的全部文案（toast 是队列，单次读取可能正好被别的提示顶掉）。
    await page.evaluate(() => {
      window.__toasts = [];
      const el = document.getElementById("toast");
      new MutationObserver(() => {
        const text = el.textContent.trim();
        if (text && window.__toasts[window.__toasts.length - 1] !== text) window.__toasts.push(text);
      }).observe(el, { childList: true, characterData: true, subtree: true });
    });

    const result = await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      runtime.state.player.lastKiller = "沙蝎王";
      runtime.state.player.poison = 3;
      runtime.state.player.hp = 0;
      await new Promise((resolve) => setTimeout(resolve, 2600));
      const logs = runtime.state.logs.map((entry) => String(entry.message).replace(/<[^>]+>/g, ""));
      return { logs, toasts: window.__toasts || [], deaths: runtime.state.player.deaths, hp: runtime.state.player.hp };
    });

    const deathLog = result.logs.find((line) => line.includes("你在野外倒下"));
    assert.ok(deathLog, `日志缺少死亡行：${JSON.stringify(result.logs)}`);
    assert.ok(deathLog.includes("沙蝎王"), `死亡日志未回述击杀者：${deathLog}`);
    assert.ok(deathLog.includes("毒 3 层"), `死亡日志未回述毒层：${deathLog}`);

    const deathToast = result.toasts.find((text) => text.includes("已在安全区复活"));
    assert.ok(deathToast, `toast 未出现复活提示：${JSON.stringify(result.toasts)}`);
    assert.ok(deathToast.includes("沙蝎王"), `复活 toast 未带死因：${deathToast}`);
    assert.ok(deathToast.includes("毒 3 层"), `复活 toast 未带毒层：${deathToast}`);
    assert.ok(result.hp > 0, `复活后血量仍为 ${result.hp}`);
    assert.deepEqual(errors, [], "death recap 测试期间页面异常");
    process.stdout.write(`UI death recap: PASS · log="${deathLog}" · toast="${deathToast}"\n`);
  } finally {
    await context.close();
    await browser.close();
  }
})();
