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
      const firstToastCount = (window.__toasts || []).length;
      // 0.11.278：再死一次，这次死因是「中毒」本身——复活提示应追加极短解法。
      // 注意：复活点在城镇，城镇回血在死亡判定之前跑（hp<=0 会被拉到 1 血），
      // 所以必须先把玩家挪出城镇，否则第二次死亡根本不会发生（第一版用例正是这么假红的）。
      const map = runtime.activeMap();
      runtime.state.player.x = map.townRect.x + map.townRect.w + 260;
      runtime.state.player.y = map.townRect.y - 260;
      runtime.state.player.lastKiller = "中毒";
      runtime.state.player.poison = 4;
      runtime.state.player.hp = 0;
      await new Promise((resolve) => setTimeout(resolve, 2600));
      const logs = runtime.state.logs.map((entry) => String(entry.message).replace(/<[^>]+>/g, ""));
      const toasts = window.__toasts || [];
      return {
        logs,
        toasts,
        firstToasts: toasts.slice(0, firstToastCount),
        deaths: runtime.state.player.deaths,
        hp: runtime.state.player.hp
      };
    });

    const deathLog = result.logs.find((line) => line.includes("你在野外倒下"));
    assert.ok(deathLog, `日志缺少死亡行：${JSON.stringify(result.logs)}`);
    assert.ok(deathLog.includes("沙蝎王"), `死亡日志未回述击杀者：${deathLog}`);
    assert.ok(deathLog.includes("毒 3 层"), `死亡日志未回述毒层：${deathLog}`);

    const deathToast = result.firstToasts.find((text) => text.includes("已在安全区复活"));
    assert.ok(deathToast, `toast 未出现复活提示：${JSON.stringify(result.toasts)}`);
    assert.ok(deathToast.includes("沙蝎王"), `复活 toast 未带死因：${deathToast}`);
    assert.ok(deathToast.includes("毒 3 层"), `复活 toast 未带毒层：${deathToast}`);
    // 0.11.278：认不出的怪名（沙蝎王）不带解法后缀——宁可不说，也不要给一句没用的建议。
    assert.ok(!deathToast.includes("备解毒药"), `普通怪名不该硬编解法：${deathToast}`);

    // 第二次死于「中毒」：复活提示末尾必须带极短解法，且短语够短（一行放得下）。
    const poisonToast = result.toasts.slice(result.firstToasts.length).find((text) => text.includes("已在安全区复活"));
    assert.ok(poisonToast, `中毒死亡未出现复活提示：${JSON.stringify(result.toasts)}`);
    assert.ok(poisonToast.includes("备解毒药"), `中毒死亡的复活提示未带解法：${poisonToast}`);
    const tipPart = poisonToast.split("·")[2].trim();
    assert.ok(tipPart.length <= 8, `解法短语过长（${tipPart}），一行放不下`);
    // 0.11.279：连死 3 次才开口。再连死两次「中毒」→ 第 3 次后缀追加「连死 3 次」。
    // 注意：每次造死亡前把毒层清零，否则复活后站在野外会被余毒接着打死，一次等待窗口里死两回，
    // 计数就跳档了（第一版用例正是这么红的：窗口里出现了「无连死」和「连死 3 次」两条）。
    const streak = await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const map = runtime.activeMap();
      const before = (window.__toasts || []).length;
      const kill = async () => {
        runtime.state.player.x = map.townRect.x + map.townRect.w + 260;
        runtime.state.player.y = map.townRect.y - 260;
        runtime.state.player.poison = 0;
        runtime.state.player.lastKiller = "中毒";
        runtime.state.player.hp = 0;
        await new Promise((resolve) => setTimeout(resolve, 1600));
      };
      await kill();
      await kill();
      const reviveToasts = (window.__toasts || []).slice(before).filter((text) => text.includes("已在安全区复活"));
      return { reviveToasts, deaths: runtime.state.player.deaths };
    });
    assert.equal(streak.reviveToasts.length, 2, `两次同因死亡应各有一条提示：${JSON.stringify(streak.reviveToasts)}`);
    assert.ok(!streak.reviveToasts[0].includes("连死"), `只死 2 次不该说连死：${streak.reviveToasts[0]}`);
    assert.ok(streak.reviveToasts[1].includes("连死 3 次"), `第 3 次同因死亡未提示连死：${streak.reviveToasts[1]}`);
    assert.ok(streak.reviveToasts[1].includes("备解毒药"), `连死提示把解法挤掉了：${streak.reviveToasts[1]}`);

    assert.ok(result.hp > 0, `复活后血量仍为 ${result.hp}`);
    assert.deepEqual(errors, [], "death recap 测试期间页面异常");
    process.stdout.write(
      `UI death recap: PASS · log="${deathLog}" · toast="${deathToast}" · poison="${poisonToast}" · streak="${streak.reviveToasts[1]}"\n`
    );
  } finally {
    await context.close();
    await browser.close();
  }
})();
