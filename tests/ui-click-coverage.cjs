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
// 0.11.402：整条跑完约 480s，会撞套件单条 240s 上限（0.11.402 实测 SIGKILL）。
// 拆成 desktop / mobile 两条 npm script（CLICK_VIEWPORTS 选择），并把每步等待压到刚好够用。
const ALL_VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 }
];
const WANTED = (process.env.CLICK_VIEWPORTS || "desktop")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const VIEWPORTS = ALL_VIEWPORTS.filter((viewport) => WANTED.includes(viewport.name));
if (!VIEWPORTS.length) throw new Error(`CLICK_VIEWPORTS 无效：${process.env.CLICK_VIEWPORTS}`);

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
  // 等 HUD 真正铺满再开始点数：只等 snapshot().player 时，侧栏后 3 个面板（含区域卡、装备格）
  // 还没渲染完，可见按钮数会在 26 / 41 之间跳 —— 少算的那 15 个等于白漏。
  await page
    .waitForFunction(
      () =>
        document.querySelectorAll(".side-panel > section").length >= 6 &&
        (document.getElementById("regionList")?.children.length || 0) > 0 &&
        // 背包格与装备格来自懒包 render-hud-panels：只等侧栏 section 会跑在它前面，
        // 少这 24 个格子就少覆盖 15 个按钮（实测基础屏数量在 26 / 41 之间跳）。
        document.querySelectorAll(".inventory-slot").length >= 12 &&
        document.querySelectorAll(".equipment-slot").length >= 12,
      { timeout: 20000 }
    )
    .catch(() => {});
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

// 单次普查：对「当前可见且未 disabled」的按钮逐个真实点击。
// reopen：点完被 Esc 关掉面板后用来重新打开（面板内按钮需要，基础屏不需要）。
async function sweep(page, pageErrors, scopeLabel, { skipIds = [], reopen = null, minCount = 8 } = {}) {
  const buttons = (await listButtons(page)).filter((b) => !skipIds.includes(b.id));
  assert.ok(buttons.length >= minCount, `${scopeLabel}：可见按钮只有 ${buttons.length} 个（期望 ≥ ${minCount}），面板可能没打开`);
  const rows = [];
  const silent = [];
  for (const button of buttons) {
    const errorsBefore = pageErrors.length;
    // 先清 toast（这一步本身会产生 DOM 变更），**等一拍后再清零计数**，
    // 否则「清 toast」的变更会被算成按钮的反应，所有按钮都假绿。
    // 清 toast 与清零计数放在同一次 evaluate 里，并等两帧：MutationObserver 的回调是异步派发的，
    // 等清 toast 的记录都投递完再清零，既不会把「清 toast」算成反馈，也不用额外一次往返（省 60ms/按钮）。
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const toast = document.getElementById("toast");
          if (toast) {
            toast.classList.remove("show");
            toast.textContent = "";
          }
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              window.__CLICK_MUT = 0;
              resolve();
            })
          );
        })
    );
    const target = page.locator("button").nth(button.index);
    if (!(await target.isVisible().catch(() => false))) {
      if (!reopen) continue;
      await reopen();
      if (!(await target.isVisible().catch(() => false))) continue;
    }
    const clicked = await target
      .click({ force: true, timeout: 4000 })
      .then(() => true)
      .catch(() => false);
    if (!clicked) continue;
    await page.waitForTimeout(220);
    const after = await page.evaluate((index) => {
      const el = document.querySelectorAll("button")[index];
      const toast = document.getElementById("toast");
      return {
        mutations: window.__CLICK_MUT,
        toast: toast && toast.classList.contains("show") ? toast.textContent.trim() : "",
        confirming: Boolean(el && (el.classList.contains("confirming") || el.dataset.confirm))
      };
    }, button.index);
    const label = button.id || `${button.cls}/${button.text}`;
    rows.push({ label, ...after, errors: pageErrors.slice(errorsBefore) });
    if (!after.mutations && !after.toast && !after.confirming) silent.push(`${scopeLabel} → ${label}`);
    // 关掉浮层 / 退出确认态，避免影响下一个按钮
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(40);
  }
  return { rows, silent };
}

// 面板阶段：点开每个顶栏面板，把面板里的按钮也逐个点一遍。
// 0.11.401 之前「可见按钮」只覆盖进游戏那一屏（26 个）；面板里有 200 来个按钮，
// 它们同样是「回调里写错名字 → 静默失败」的高发区，只是要先把面板打开。
// 0.11.403：每个开面板的按钮都绑定期望 DOM。此前只看「可见按钮数 ≥ minCount」——
// 基础屏本身就有 41 个按钮，面板哪怕压根没打开，minCount (8) 也照过，于是把基础屏又扫一遍
// 却记在「技能 39」名下（假覆盖）。现在点开后必须看到对应弹层，按下 Esc 后必须消失。
const PANELS = [
  { id: "skillBtn", name: "技能", dom: "skillModal", desktop: true, mobile: true },
  { id: "difficultyBtn", name: "难度", dom: "difficultyModal", desktop: true, mobile: true },
  { id: "bestiaryBtn", name: "图鉴", dom: "bestiaryModal", desktop: true, mobile: true },
  { id: "settingsBtn", name: "设置", dom: "settingsModal", desktop: true, mobile: false },
  // 「前往出口」不是弹层：点它是真的换图（0.8.55 起出口只由 T / 该按钮主动触发）。
  // 期望随之变成「地图变了」，随后在新图上再扫一遍基础屏（真实覆盖，如实命名）。
  { id: "travelBtn", name: "旅行", travel: true, desktop: true, mobile: false }
];

// 弹层可见性：`hidden` class 与 display 都可能生效，两者都查，避免「关着但有尺寸」的假可见。
const panelState = (page, dom) =>
  page.evaluate((id) => {
    const el = document.getElementById(id);
    if (!el) return "missing";
    if (el.classList.contains("hidden")) return "hidden";
    const box = el.getBoundingClientRect();
    return box.width > 4 && box.height > 4 && getComputedStyle(el).visibility !== "hidden" ? "open" : "hidden";
  }, dom);

async function run() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) {
      const { context, page, pageErrors } = await boot(browser, viewport);
      const mobile = viewport.width < 1000;

      const base = await sweep(page, pageErrors, viewport.name, { minCount: 15 });
      const silent = [...base.silent];
      let rows = base.rows.length;

      // —— 面板阶段 ——
      const panelStats = [];
      const mapBefore = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
      for (const panel of PANELS) {
        if (mobile ? !panel.mobile : !panel.desktop) continue;
        const opener = page.locator(`#${panel.id}`);
        if (!(await opener.count()) || !(await opener.isVisible().catch(() => false))) continue;
        const open = async () => {
          await opener.click({ force: true }).catch(() => {});
          await page.waitForTimeout(420);
        };

        if (panel.travel) {
          // 期望：点「前往出口」真的换到相邻图（本夹具起始图已通关，前置条件满足）。
          await opener.click({ force: true }).catch(() => {});
          await page.waitForTimeout(500);
          const mapAfter = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId);
          assert.notEqual(mapAfter, mapBefore, `${viewport.name}·旅行：「前往出口」点了但地图没变（${mapBefore} → ${mapAfter}）`);
          const result = await sweep(page, pageErrors, `${viewport.name}·新图(${mapAfter})`, {
            skipIds: PANELS.map((item) => item.id),
            minCount: 15
          });
          silent.push(...result.silent);
          rows += result.rows.length;
          panelStats.push(`旅行→${mapAfter} ${result.rows.length}`);
          await page.keyboard.press("Escape").catch(() => {});
          await page.waitForTimeout(200);
          continue;
        }

        await open();
        let state = await panelState(page, panel.dom);
        if (state !== "open") {
          // 第一次可能是动画/懒包抖动，重试一次再判死，避免偶发假红。
          await open();
          state = await panelState(page, panel.dom);
        }
        assert.equal(state, "open", `${viewport.name}·${panel.name}：点了「${panel.name}」但 #${panel.dom} 没打开（${state}）`);
        const result = await sweep(page, pageErrors, `${viewport.name}·${panel.name}`, {
          skipIds: PANELS.map((item) => item.id),
          reopen: open,
          minCount: 8
        });
        silent.push(...result.silent);
        rows += result.rows.length;
        panelStats.push(`${panel.name} ${result.rows.length}`);
        await page.keyboard.press("Escape").catch(() => {});
        await page.waitForTimeout(200);
        // 反向断言：关掉之后必须真的关掉，否则「能开不能关」会被下个面板的按钮数掩盖。
        const closed = await panelState(page, panel.dom);
        assert.equal(closed, "hidden", `${viewport.name}·${panel.name}：Esc 之后 #${panel.dom} 仍是 ${closed}`);
      }

      const crashing = [];
      for (const error of pageErrors) crashing.push(error);
      assert.deepEqual(crashing, [], `${viewport.name}：点击后有 pageerror（处理函数里调用了不存在的东西？）`);
      assert.deepEqual(silent, [], `${viewport.name}：以下按钮点了完全没有反应（无 DOM 变更 / 无 toast / 无确认态）`);

      console.log(
        `PASS ${viewport.name}：${rows} 个按钮全部有反馈（基础屏 ${base.rows.length} · 面板 ${panelStats.join(" / ") || "无"}），pageerror ${pageErrors.length}`
      );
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
