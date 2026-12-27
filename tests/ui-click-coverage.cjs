// 0.11.401：可见按钮「点了必须有反应」的常驻普查。
//
// 为什么要有这条：0.11.400 修的区域导航静默失败（回调里调用未导入的 showToast → ReferenceError，
// toast 不出、地图不切、控制台之外零痕迹）就是这条用例本该抓到的东西。
// 当时的手工普查用「点击后比一次页面快照」，异常还没冒到顶层就开始比，于是得出「0 pageerror」的假结论。
//
// 判定口径（三选一即算「有反应」，同时全场 0 pageerror）：
//   ① 点击后 350ms 内 body 子树出现任何 DOM 变更（MutationObserver 计数 > 0）；
//   ② 出现 toast（`#toast.show` 有非空文案）；
//   ③ 按钮自身进入确认态（class 含 confirming / dataset.confirm）。
// 任何一条都不满足 = 玩家点了完全没反应，直接判定失败并打印按钮标识。
//
// 说明：
// - 用 `force: true` 点击：本用例测的是「处理函数有没有被接上」，命中测试另由 ui-region-cards / ui-touch-target 守。
// - 每轮点完按 Escape 关掉可能弹出的浮层，避免后续按钮被遮住。
// - 会触发确认态的按钮（拆解 / 重置 / 改键）第二段不点，只确认真人第一下就有可见反馈。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");
const payload = require("../saves/mage-100-complete.json");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 }
];

// 造两件未穿戴武器，让背包格同时有「更强 / 更弱」两种角标与提示（点击路径最全）。
function makeSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  const base = save.equipment.weapon;
  const clone = (patch) => Object.assign(JSON.parse(JSON.stringify(base)), patch);
  save.inventory = [
    clone({ id: "click-strong", name: "普查·长剑甲", power: 300, enhance: 3 }),
    clone({ id: "click-weak", name: "普查·短剑乙", power: 120 })
  ].concat(save.inventory);
  delete save.inventory[0].blessing;
  delete save.inventory[1].blessing;
  delete save.inventory[1].enhance;
  return save;
}

async function boot(browser, viewport) {
  const mobile = viewport.width < 1000;
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: mobile,
    isMobile: mobile,
    serviceWorkers: "block"
  });
  await context.addInitScript(
    ({ key, seed }) => {
      localStorage.setItem(key, JSON.stringify(seed));
    },
    { key: SAVE_KEY, seed: makeSave() }
  );
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  await page.goto(BASE_URL, { waitUntil: "load", timeout: 25000 });
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
  // 必须显式等 deferred CSS 到位：本用例会读按钮几何做点击，靠固定 sleep 猜样式到没到，
  // deferred 体积一变就会假红（单测 ui-deferred-wait 也把这条锁死了）。
  await ensureDeferredCss(page);
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    window.__CLICK_MUT = 0;
    new MutationObserver((records) => {
      window.__CLICK_MUT += records.length;
    }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  return { context, page, pageErrors };
}

// 取当前可见按钮的稳定描述（id 优先，其次 class+文案）。
const listButtons = (page) =>
  page.evaluate(() => {
    const visible = (el) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return box.width > 4 && box.height > 4 && style.visibility !== "hidden" && style.display !== "none";
    };
    return [...document.querySelectorAll("button")]
      .map((el, index) => ({
        index,
        id: el.id || "",
        cls: (el.className || "").toString().slice(0, 28),
        text: (el.textContent || "").trim().slice(0, 12),
        disabled: Boolean(el.disabled),
        visible: visible(el)
      }))
      .filter((item) => item.visible && !item.disabled);
  });

// 用 Playwright 的真实点击（force 跳过命中测试）：事件由浏览器侧派发，
// 处理函数里的异常会走 pageerror —— 这是本用例能抓到「调用未导入函数」的关键。
// 若改成在 evaluate 里 el.dispatchEvent/click()，异常会以 evaluate 报错的形式冒出来，
// 被 catch 吞掉后按钮直接跳过，用例就永远绿（0.11.401 第一版正是这样自欺的）。
const clickByIndex = (page, index) =>
  page
    .locator("button")
    .nth(index)
    .click({ force: true, timeout: 4000 })
    .then(() => true)
    .catch(() => false);

async function run() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) {
      const { context, page, pageErrors } = await boot(browser, viewport);
      const buttons = await listButtons(page);
      assert.ok(buttons.length >= 15, `${viewport.name}：可见按钮只有 ${buttons.length} 个，页面可能没进游戏`);

      const silent = [];
      const rows = [];
      for (const button of buttons) {
        const errorsBefore = pageErrors.length;
        // 先清 toast（这一步本身会产生 DOM 变更），**清完之后再清零计数**，
        // 否则「清 toast」的变更会被算成按钮的反应，所有按钮都假绿。
        await page.evaluate(() => {
          const toast = document.getElementById("toast");
          if (toast) {
            toast.classList.remove("show");
            toast.textContent = "";
          }
        });
        await page.waitForTimeout(60);
        await page.evaluate(() => {
          window.__CLICK_MUT = 0;
        });
        const clicked = await clickByIndex(page, button.index).catch(() => false);
        if (!clicked) continue;
        await page.waitForTimeout(350);
        const after = await page.evaluate((index) => {
          const el = document.querySelectorAll("button")[index];
          const toast = document.getElementById("toast");
          return {
            mutations: window.__CLICK_MUT,
            toast: toast && toast.classList.contains("show") ? toast.textContent.trim() : "",
            confirming: Boolean(el && (el.classList.contains("confirming") || el.dataset.confirm))
          };
        }, button.index);
        const newErrors = pageErrors.slice(errorsBefore);
        const label = button.id || `${button.cls}/${button.text}`;
        rows.push({ label, ...after, errors: newErrors });
        if (!after.mutations && !after.toast && !after.confirming) silent.push(label);
        // 关掉浮层 / 退出确认态，避免影响下一个按钮
        await page.keyboard.press("Escape").catch(() => {});
        await page.waitForTimeout(120);
      }

      const crashing = rows.filter((row) => row.errors.length);
      assert.deepEqual(
        crashing.map((row) => `${row.label}: ${row.errors.join(" | ")}`),
        [],
        `${viewport.name}：点击后有 pageerror（处理函数里调用了不存在的东西？）`
      );
      assert.deepEqual(silent, [], `${viewport.name}：以下按钮点了完全没有反应（无 DOM 变更 / 无 toast / 无确认态）`);

      const withToast = rows.filter((row) => row.toast).length;
      const withConfirm = rows.filter((row) => row.confirming).length;
      console.log(
        `PASS ${viewport.name}：${rows.length} 个可见按钮全部有反馈（toast ${withToast} · 确认态 ${withConfirm} · 纯 DOM 变更 ${
          rows.length - withToast - withConfirm
        }），pageerror 0`
      );
      assert.deepEqual(pageErrors, [], `${viewport.name}：整轮出现 pageerror ${pageErrors.join(" | ")}`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error("[click-coverage] 失败：", error);
  process.exit(1);
});
