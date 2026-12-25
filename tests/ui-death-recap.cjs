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
    // 0.11.306：全量套件并发跑时（2 核机、多个浏览器上下文），200ms 固定等待偶尔还没等 e2e 桥挂上，
    // `__ONEKNIFE_E2E__.modules` 会是 undefined → `reading 'modules'` 假红。改成等桥就绪。
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.modules?.runtime?.state?.player, null, { timeout: 15000 });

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

    const deathToast = result.firstToasts.find((text) => text.includes("已复活"));
    assert.ok(deathToast, `toast 未出现复活提示：${JSON.stringify(result.toasts)}`);
    assert.ok(deathToast.includes("沙蝎王"), `复活 toast 未带死因：${deathToast}`);
    assert.ok(deathToast.includes("毒 3 层"), `复活 toast 未带毒层：${deathToast}`);
    // 0.11.278：认不出的怪名（沙蝎王）不带解法后缀——宁可不说，也不要给一句没用的建议。
    assert.ok(!deathToast.includes("备解毒药"), `普通怪名不该硬编解法：${deathToast}`);

    // 第二次死于「中毒」：复活提示末尾必须带极短解法，且短语够短（一行放得下）。
    const poisonToast = result.toasts.slice(result.firstToasts.length).find((text) => text.includes("已复活"));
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
      const reviveToasts = (window.__toasts || []).slice(before).filter((text) => text.includes("已复活"));
      return { reviveToasts, deaths: runtime.state.player.deaths };
    });
    assert.equal(streak.reviveToasts.length, 2, `两次同因死亡应各有一条提示：${JSON.stringify(streak.reviveToasts)}`);
    // 0.11.283 之后口径分两层：同因连死（`· 连死 N 次`）与同图连死（`本图连死 N 次`）。
    // 第 2 次同因死亡时，本图其实已经倒下 3 次（沙蝎王 + 中毒 ×2），所以允许「本图连死」，但不许报同因连死。
    assert.ok(!/· 连死 \d+ 次/.test(streak.reviveToasts[0]), `同因只死 2 次不该报同因连死：${streak.reviveToasts[0]}`);
    assert.ok(/本图连死 \d+ 次/.test(streak.reviveToasts[0]), `同图已倒下 3 次，应提示本图连死：${streak.reviveToasts[0]}`);
    assert.match(streak.reviveToasts[1], /· 连死 3 次/, `第 3 次同因死亡未提示同因连死：${streak.reviveToasts[1]}`);
    assert.ok(streak.reviveToasts[1].includes("备解毒药"), `连死提示把解法挤掉了：${streak.reviveToasts[1]}`);

    // 0.11.283：同图连死但**死因不同**时，也要说一句「本图连死 N 次」——
    // 这才是「这张图整体打不过」的信号（用例里已连死 4 次，这次换成地面危险区）。
    const mapStreak = await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const map = runtime.activeMap();
      const before = (window.__toasts || []).length;
      // 0.11.295：买得起药（出口走「按 F 买药」）→ 不报「还差几只」，本段只验「本图连死」这一片；
      // 缺钱时「还差 N 只」优先级高于次数，会把次数顶掉（另一条用例专门验那个取舍）。
      runtime.state.player.gold = 200;
      runtime.state.player.x = map.townRect.x + map.townRect.w + 260;
      runtime.state.player.y = map.townRect.y - 260;
      runtime.state.player.poison = 0;
      runtime.state.player.lastKiller = "地面危险区";
      runtime.state.player.hp = 0;
      await new Promise((resolve) => setTimeout(resolve, 1600));
      return (window.__toasts || []).slice(before).filter((text) => text.includes("已复活"));
    });
    assert.equal(mapStreak.length, 1, `第 5 次死亡应有一条复活提示：${JSON.stringify(mapStreak)}`);
    assert.match(mapStreak[0], /本图连死 \d+ 次/, `同图连死不同原因时未提示本图连死：${mapStreak[0]}`);
    assert.ok(!/· 连死 3 次/.test(mapStreak[0]), `换死因后不该再报同因连死：${mapStreak[0]}`);

    // 从第 6 次起「死亡 → 等复活提示」要**轮询**等 toast 出现，不能固定睡一段就读：
    // #toast 是**队列**（上一条还在展示时新 toast 会排队），固定睡眠会拿到上一条或空数组。
    const waitRevive = `async (before, ms = 9000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const fresh = (window.__toasts || []).slice(before).filter((text) => text.includes("已复活"));
        if (fresh.length) return fresh;
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      return [];
    }`;

    // 0.11.284：同图倒下到第 5 次以上，提示要从「又死了一次」转到「出去买药」（给出口，不给数字）。
    const stuck = await page.evaluate(async (waitSrc) => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const map = runtime.activeMap();
      const waitRevive = eval(waitSrc);
      const before = (window.__toasts || []).length;
      // 此时已在本图连死 5 次；再死一次（第 6 次）应带「按 F 买药」
      // 0.11.291：出口要判定买得起（药水 90 金），这里给 200 金走「买药」档
      runtime.state.player.gold = 200;
      runtime.state.player.x = map.townRect.x + map.townRect.w + 260;
      runtime.state.player.y = map.townRect.y - 260;
      runtime.state.player.poison = 0;
      runtime.state.player.lastKiller = "毒蛛";
      runtime.state.player.hp = 0;
      return waitRevive(before);
    }, waitRevive);
    assert.equal(stuck.length, 1, `第 6 次死亡应有一条复活提示：${JSON.stringify(stuck)}`);
    assert.match(stuck[0], /本图连死 \d+ 次 · 按 F 买药/, `5 次以上未给出口：${stuck[0]}`);

    // 0.11.287：8 次以上深坑才追加「强化装备」，而且必须**真能强化**（金币够 + 装备没满级）。
    // 7 → 8 → 9 三次死亡，逐步验证「不到 8 次不说 / 到了且买得起才说 / 买不起撤回」。
    const gear = await page.evaluate(async (waitSrc) => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const map = runtime.activeMap();
      const waitRevive = eval(waitSrc);
      const kill = async (killer) => {
        const before = (window.__toasts || []).length;
        runtime.state.player.x = map.townRect.x + map.townRect.w + 260;
        runtime.state.player.y = map.townRect.y - 260;
        runtime.state.player.poison = 0;
        runtime.state.player.lastKiller = killer;
        runtime.state.player.hp = 0;
        return waitRevive(before);
      };
      // 先给一件 +0 武器与足够金币（+1 只要 105 金）：第 7 次仍不该提强化
      runtime.state.player.gold = 500;
      runtime.state.player.equipment.weapon = {
        id: "e2e-revive-sword",
        slot: "weapon",
        name: "试刃",
        quality: "blue",
        power: 120,
        enhance: 0,
        blessing: 0
      };
      // 死因故意轮换（沙蝎王 / 毒蛛 / 中毒）：连续同一死因会走「同因连死」分支，
      // 而这一段要单独验「本图连死 N 次」这一档的 7→8→9 阶梯。
      const seventh = await kill("沙蝎王");
      // 第 8 次：达到深坑门槛且买得起 → 追加「强化装备」
      const eighth = await kill("毒蛛");
      // 第 9 次：把金币清零 → 强化不起，必须撤回「强化装备」；
      // 0.11.291：0 金也买不起药水，出口同步改成「打怪攒药钱」（不再让玩家按 F 看空商店）
      runtime.state.player.gold = 0;
      const ninth = await kill("中毒");
      return { seventh, eighth, ninth, deaths: runtime.state.player.deaths };
    }, waitRevive);
    assert.equal(gear.seventh.length, 1, `第 7 次死亡应有一条复活提示：${JSON.stringify(gear.seventh)}`);
    assert.ok(!gear.seventh[0].includes("强化装备"), `不到 8 次不该提强化：${gear.seventh[0]}`);
    assert.equal(gear.eighth.length, 1, `第 8 次死亡应有一条复活提示：${JSON.stringify(gear.eighth)}`);
    assert.match(gear.eighth[0], /本图连死 \d+ 次 · 按 F 买药 · 强化装备（武器）$/, `8 次且能强化时应追加部位：${gear.eighth[0]}`);
    assert.equal(gear.ninth.length, 1, `第 9 次死亡应有一条复活提示：${JSON.stringify(gear.ninth)}`);
    assert.ok(!gear.ninth[0].includes("强化装备"), `金币不够就不该提强化：${gear.ninth[0]}`);
    // 0.11.295：买不起药水时补「还差几只」——单只金币取自本图怪表（深层 F1–10 ≈ 37 金/只，药水 90 金），
    // 只数必须 ≥1 且封顶 9+。宽度账：head「已复活：中毒」6 字 → 预算 29；解法 4 + 出口 5 + 只数 6 + 分隔 6 = 21 装得下，
    // 「本图连死 9 次」8 字装不下 —— 缺钱时动作优先于统计，次数让位（keep 2 < 4）。
    assert.match(gear.ninth[0], /备解毒药 · 打怪攒药钱 · 还差 [1-9]\+? 只$/, `金币打空后应报还差几只：${gear.ninth[0]}`);

    assert.ok(result.hp > 0, `复活后血量仍为 ${result.hp}`);
    assert.deepEqual(errors, [], "death recap 测试期间页面异常");
    process.stdout.write(
      `UI death recap: PASS · log="${deathLog}" · toast="${deathToast}" · poison="${poisonToast}" · streak="${streak.reviveToasts[1]}" · mapStreak="${mapStreak[0]}" · stuck="${stuck[0]}" · gear="${gear.eighth[0]}"\n`
    );
  } finally {
    await context.close();
    await browser.close();
  }
})();
