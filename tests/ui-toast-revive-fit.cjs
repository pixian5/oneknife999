// 0.11.285 回归：复活 toast 在**横屏手机**下不许把关键信息裁掉。
// 背景：横屏媒体查询里 toast 是 `white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 60vw`
// （640×360 时约 384px）。0.11.283/0.11.284 之后文案长到「已复活：… · 备解毒药 · 本图连死 12 次 · 按 F 买药」，
// 一旦溢出，被省略号吃掉的正是最后那句最该看的「按 F 买药」。
// 本用例不真死 12 次（太慢），而是直接给 diagnostics.deaths 铺 12 条同图记录，再死 1 次触发最长文案。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  // 640×360：本项目实际支持的最小横屏（也是 toast 用 nowrap + ellipsis 的那档）
  const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(200);
    // 横屏 toast 的样式（nowrap + 60vw）在 deferred CSS 里，先显式等到位再量几何，
    // 否则 deferred 一变，用例就会以「布局坏了」的假红形式失败。
    await waitForDeferredCss(page);

    const result = await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const state = runtime.state;
      const mapId = state.currentMapId;
      // 铺 12 次同图死亡（死因各异，确保走「本图连死」而不是「同因连死」）
      const killers = ["中毒", "沙蝎王", "地面危险区", "毒蛛", "毒蛛", "中毒"];
      state.diagnostics ||= {};
      state.diagnostics.deaths = Array.from({ length: 12 }, (_, i) => ({
        mapId,
        killer: killers[i % killers.length],
        poison: 3,
        underfoot: null
      }));
      // 0.11.287：把「强化装备」也塞进这条最长文案（8 次以上深坑 + 买得起才出现）——
      // 这一条才是当前所有分支里最长的复活提示，几何适配必须按它来量。
      state.player.gold = 500;
      state.player.equipment.weapon = {
        id: "e2e-fit-sword",
        slot: "weapon",
        name: "试刃",
        quality: "blue",
        power: 120,
        enhance: 0,
        blessing: 0
      };
      const map = runtime.activeMap();
      state.player.x = map.townRect.x + map.townRect.w + 260;
      state.player.y = map.townRect.y - 260;
      state.player.poison = 0;
      state.player.lastKiller = "毒蛛";
      state.player.hp = 0;
      await new Promise((resolve) => setTimeout(resolve, 1400));
      const el = document.getElementById("toast");
      return {
        text: (el.textContent || "").trim(),
        shown: el.classList.contains("show"),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        // 记录真实布局宽度（含 padding），便于失败时判断是「刚好」还是「差一点」
        rectWidth: Math.round(el.getBoundingClientRect().width)
      };
    });

    assert.ok(result.text.includes("已复活"), `复活 toast 未出现：${JSON.stringify(result)}`);
    assert.match(result.text, /本图连死 \d+ 次/, `未出现本图连死计数：${result.text}`);
    assert.ok(result.text.includes("按 F 买药"), `关键出口提示被裁或丢失：${result.text}`);
    assert.ok(result.text.includes("强化装备（武器）"), `深坑强化提示缺失或没指明部位：${result.text}`);
    assert.ok(
      result.scrollWidth <= result.clientWidth + 1,
      `横屏 toast 发生溢出（会被省略号裁掉尾部）：scrollWidth=${result.scrollWidth} clientWidth=${result.clientWidth} text="${result.text}"`
    );

    // 0.11.288：预算按整条 toast 算。怪名一长，前缀自己就吃掉一截——此时必须**主动丢次数**，
    // 而不是等 CSS 用省略号把「按 F 买药」裁掉。这里用 13 字怪名 + 9 次同图死亡复现这条路径。
    const tight = await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const state = runtime.state;
      const mapId = state.currentMapId;
      const long = "裂碑领主·反伤·深渊守门人";
      // 死因故意不同（只让最后一条是长名），否则会走「同因连死」那一档，验不到「本图连死」被丢
      const killers = ["中毒", "沙蝎王", "地面危险区", "毒蛛"];
      state.diagnostics.deaths = Array.from({ length: 8 }, (_, i) => ({ mapId, killer: killers[i % killers.length], poison: 0 }));
      state.diagnostics.deaths.push({ mapId, killer: long, poison: 0 });
      state.player.gold = 500; // 买得起强化，但预算装不下 → 强化与次数都该让位给出口
      const map = runtime.activeMap();
      state.player.x = map.townRect.x + map.townRect.w + 260;
      state.player.y = map.townRect.y - 260;
      state.player.poison = 0;
      state.player.lastKiller = long;
      state.player.hp = 0;
      const el = document.getElementById("toast");
      const t0 = Date.now();
      while (Date.now() - t0 < 9000 && !(el.textContent || "").includes("深渊守门人")) {
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      return { text: (el.textContent || "").trim(), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
    });
    assert.ok(tight.text.includes("反伤先停手"), `长怪名时解法不该丢：${tight.text}`);
    assert.ok(tight.text.includes("按 F 买药"), `预算再紧，出口也必须留下：${tight.text}`);
    assert.ok(!tight.text.includes("本图连死"), `赤字时该丢次数（信息量最低），不是丢出口：${tight.text}`);
    assert.ok(
      tight.scrollWidth <= tight.clientWidth + 1,
      `长怪名 toast 溢出：scrollWidth=${tight.scrollWidth} clientWidth=${tight.clientWidth} text="${tight.text}"`
    );
    assert.deepEqual(errors, [], "toast 适配用例期间页面异常");
    process.stdout.write(
      `UI toast revive fit: PASS · 640×360 · scroll=${result.scrollWidth}/client=${result.clientWidth} · "${result.text}"\n` +
        `UI toast revive fit（预算紧）：PASS · "${tight.text}"（${tight.scrollWidth}/${tight.clientWidth}）\n`
    );
  } finally {
    await context.close();
    await browser.close();
  }
})();
