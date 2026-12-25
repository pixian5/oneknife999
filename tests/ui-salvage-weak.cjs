// 0.11.305 回归：背包最后一行「拆弱」——一次拆掉所有比当前穿戴更弱的装备。
// 背景：0.11.304 已在格子左下角标出「强/弱多少」，但逐件拆要 12 次点击 + 12 次确认。
// 本用例锁六条契约：① 只数严格更弱的装备（同级/更强不数）；② 带套装的跳过（拆掉可能让套装失效）；
// ③ 第一次点击只进确认态、一件都不拆；④ 第二次才真拆，金币与材料增加、更强件与套装件留着；
// ⑤ 拆完按钮消失；⑥ 5 秒不确认自动撤销（不留「已武装」的按钮）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 造一组固定背包：两件更弱（武器/护甲）、一件更强（武器）、一件更弱但带套装（护甲）、一种材料。
const seed = () => {
  const st = window.__ONEKNIFE_E2E__.testApi.state();
  st.player.gold = 100;
  st.player.equipment = {
    weapon: { id: "w-equipped", name: "身上长剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 60, desc: "测试" },
    armor: { id: "a-equipped", name: "身上铁甲", slot: "armor", quality: "white", color: "#cdd6d5", power: 40, desc: "测试" }
  };
  st.inventory = [
    { id: "i-weak-sword", name: "更弱的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 30, desc: "测试" },
    { id: "i-weak-armor", name: "更弱的甲", slot: "armor", quality: "white", color: "#cdd6d5", power: 20, desc: "测试" },
    { id: "i-strong-sword", name: "更强的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 90, desc: "测试" },
    {
      id: "i-set-armor",
      name: "套装铁甲",
      slot: "armor",
      quality: "white",
      color: "#cdd6d5",
      power: 5,
      desc: "测试",
      setKey: "iron"
    },
    { id: "i-mat", name: "黑铁矿石", slot: "material", quality: "white", color: "#cdd6d5", power: 0, desc: "测试", count: 1 }
  ];
  window.__ONEKNIFE_E2E__.testApi.renderAll();
};

const snapshot = (page) =>
  page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    const button = document.querySelector("#inventoryGrid .salvage-weak");
    return {
      names: st.inventory.map((item) => item.name),
      gold: st.player.gold,
      count: button ? Number(button.dataset.salvageWeak) : null,
      label: button ? (button.textContent || "").trim() : null,
      confirming: button ? button.classList.contains("confirming") : false,
      badge: button ? getComputedStyle(button, "::before").content : null,
      confirmText: button ? getComputedStyle(button, "::after").content : null,
      logs: document.querySelector("#eventLog")?.textContent || ""
    };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(400);
    // 本用例要读 ::before / ::after 的 content（数量与确认文案都在 CSS 里），必须先等 deferred CSS。
    await ensureDeferredCss(page);
    await page.evaluate(seed);
    await page.waitForFunction(() => document.querySelectorAll("#inventoryGrid .inventory-slot").length === 12, null, {
      timeout: 8000
    });

    // A：只数「严格更弱且不带套装」的两件；按钮上真的写着 2。
    const before = await snapshot(page);
    assert.equal(before.count, 2, `拆弱按钮数错了：${before.count}（应只数更弱的剑与甲，套装件要跳过）`);
    assert.equal(before.label, "拆弱", `按钮文案应保持「拆弱」（数字走 CSS ::before）：${before.label}`);
    assert.ok(/2\s*件/.test(before.badge || ""), `按钮上没显示件数：${before.badge}`);
    const goldBefore = before.gold;

    // B：第一次点击只进确认态——一件都不能拆。
    const button = page.locator("#inventoryGrid .salvage-weak");
    await button.click();
    await page.waitForTimeout(200);
    const armed = await snapshot(page);
    assert.equal(armed.confirming, true, "第一次点击没有进入确认态（.confirming 缺失）");
    assert.ok(/确认全拆/.test(armed.confirmText || ""), `确认态没把后果写在按钮上：${armed.confirmText}`);
    assert.deepEqual(armed.names.sort(), before.names.sort(), `第一次点击就动手了：${armed.names.join("/")}`);
    assert.equal(armed.gold, goldBefore, `第一次点击就加钱了：${armed.gold}`);

    // C：第二次点击才真拆——更弱的两件没了，更强的与套装件留着。
    await button.click();
    await page.waitForTimeout(300);
    const after = await snapshot(page);
    assert.deepEqual(after.names.sort(), ["套装铁甲", "更强的剑", "黑铁矿石"].sort(), `拆完剩下的东西不对：${after.names.join("/")}`);
    assert.ok(after.gold > goldBefore, `拆完金币没涨：${goldBefore} → ${after.gold}`);
    // 注意：`logsText()` 是调试日志流，玩家可见的事件记录在 `#eventLog` 里。
    assert.ok(/一键拆解/.test(after.logs), `事件日志里没有一键拆解记录：${after.logs.slice(0, 200)}`);
    assert.ok(/更弱的剑/.test(after.logs) === false, "日志不该逐件刷屏（只留一条汇总）");

    // D：只剩更强件/套装件/材料 → 按钮自己消失，不留一颗永远点不动的按钮。
    assert.equal(after.count, null, "拆完之后「拆弱」按钮还在");

    // E：5 秒不确认要自动撤销，别留一颗「已武装」的按钮等着下次误触。
    await page.evaluate(seed);
    await page.waitForFunction(() => document.querySelector("#inventoryGrid .salvage-weak") !== null, null, {
      timeout: 8000
    });
    const again = page.locator("#inventoryGrid .salvage-weak");
    await again.click();
    await page.waitForTimeout(200);
    assert.equal((await snapshot(page)).confirming, true, "重新武装失败，无法验证超时撤销");
    await page.waitForTimeout(5200);
    const expired = await snapshot(page);
    assert.equal(expired.confirming, false, "5 秒后确认态没撤销");
    assert.equal(expired.count, 2, `超时撤销把东西拆了或重算错了：${expired.count}`);
    assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);

    // F：触屏档（390×844、hasTouch）——按钮要够大（≥44px 高），文案与数量都看得见。
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true
    });
    const touch = await phone.newPage();
    touch.on("pageerror", (error) => errors.push(error.message));
    await touch.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await touch.locator('[data-class="warrior"]').tap();
    await touch.waitForTimeout(400);
    await ensureDeferredCss(touch);
    // 选完职业有 800ms 的「职业揭示」动画，期间 `body.class-revealing` 把整个侧栏 display:none，
    // 量出来全是 0×0。必须等揭示结束再量几何，否则会误判成「按钮没渲染」。
    await touch.waitForFunction(() => !document.body.classList.contains("class-revealing"), null, { timeout: 8000 });
    await touch.evaluate(seed);
    await touch.waitForFunction(() => document.querySelector("#inventoryGrid .salvage-weak") !== null, null, {
      timeout: 8000
    });
    const touchBox = await touch.evaluate(() => {
      const button = document.querySelector("#inventoryGrid .salvage-weak");
      const box = button.getBoundingClientRect();
      return { height: box.height, width: box.width, genuine: matchMedia("(pointer: coarse)").matches };
    });
    assert.equal(touchBox.genuine, true, "触屏上下文没生效（matchMedia pointer:coarse 为 false），测的还是桌面");
    assert.ok(touchBox.height >= 44, `触屏上「拆弱」只有 ${touchBox.height}px 高，不到 44px 触摸目标`);
    assert.ok(touchBox.width > 100, `触屏上「拆弱」只有 ${touchBox.width}px 宽，撑不满一行`);
    await touch.locator("#inventoryGrid .salvage-weak").tap();
    await touch.waitForTimeout(200);
    assert.equal((await snapshot(touch)).confirming, true, "触屏上点一次没进确认态");
    await phone.close();

    console.log("PASS ui-salvage-weak：两段式确认 + 只拆更弱 + 套装跳过 + 拆完消失 + 超时撤销 + 触屏 44px");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL ui-salvage-weak：", error.message);
  process.exit(1);
});
