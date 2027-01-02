// 0.11.569 回归：桌面常驻侧栏「区域导航」里的深层入口也是直连换图按钮，
// 详情条打开 / 手动暂停时必须被暂停守卫拦住，不能绕过暂停直接换图。
// 背景：`#regionList` 的 `[data-abyss-enter]`（继续深层）与 `[data-abyss-leave]`（离开深层）
// 由点击代理直接调 `enterAbyss()` / `leaveAbyss()`，都不经过 keydown 的暂停守卫；桌面端侧栏
// 在画布外仍可点。修复前实测：详情条开着点「继续深层」后地图从 pine_forest 变 abyss-F28，
// 而 `#itemSheet` 仍 display:flex、paused=true；手动暂停时同样能直接换图。
// 本用例锁四件事：① 详情条打开时点「继续深层」被拒（地图/详情条/暂停保留 + 退路提示），
// 关条后同一按钮恢复可用（正向对照）；② 手动暂停时点「离开深层」被拒且不进入确认态；
// ③ 详情条打开时点「离开深层」同样被拒（不离开、祝福还在）；④ 关条后「离开深层」两段式恢复可用。
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

// 百图通关档、站在主线 pine_forest、有最深纪录 27 → 区域导航第一格是「继续深层 F28」。
function mainSave() {
  const save = JSON.parse(readFileSync("saves/taoist-100-complete.json", "utf8"));
  save.currentMapId = "pine_forest";
  save.abyssFloor = 0;
  save.abyssBest = 27;
  save.abyssRun = null;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F27"] = { kills: 5, bossDefeated: true, completed: true };
  save.player.x = 240;
  save.player.y = 240;
  return save;
}

// 深层 F12 已通关、本趟有 4 层祝福 → 区域导航第三格是「离开深层」（需二次确认）。
function abyssSave() {
  const save = JSON.parse(readFileSync("saves/taoist-100-complete.json", "utf8"));
  save.currentMapId = "abyss-F12";
  save.abyssFloor = 12;
  save.abyssBest = 27;
  save.abyssRun = {
    seed: 20261214,
    blessings: [
      { id: "tough", stacks: 2 },
      { id: "edge", stacks: 1 },
      { id: "haste", stacks: 1 }
    ]
  };
  save.player.x = 480;
  save.player.y = 780;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F12"] = { kills: 5, need: 5, bossDefeated: true, completed: true };
  return save;
}

async function openWith(browser, seed, flag) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
  await context.addInitScript(
    ({ key, payload, name }) => {
      if (sessionStorage.getItem(name)) return;
      localStorage.setItem(key, JSON.stringify(payload));
      sessionStorage.setItem(name, "1");
    },
    { key: SAVE_KEY, payload: seed, name: flag }
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page, errors };
}

const pausedNow = (page) => page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused);

async function seedSword(page) {
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.gold = 50000;
    st.inventory = [
      {
        id: "e2e-sheet-sword",
        slot: "weapon",
        name: "灰烬试刃",
        quality: "blue",
        color: "#78b6ec",
        power: 120,
        value: 300,
        enhance: 3,
        desc: "e2e 详情件"
      },
      ...(st.inventory || []).filter((item) => item.slot !== "weapon")
    ];
    api.testApi.renderAll();
  });
  await page.waitForFunction(() => document.querySelector("[data-item-index]"), null, { timeout: 20000 });
}

// 桌面侧栏内部滚动：把背包格滚进可视区后长按 800ms 弹详情条。
async function openSheetByLongPress(page) {
  await page.evaluate(() => {
    const side = document.querySelector(".side-panel");
    const grid = document.getElementById("inventoryGrid");
    side.scrollTop = side.scrollTop + (grid.getBoundingClientRect().top - 300);
  });
  await page.waitForTimeout(150);
  const box = await page.locator("[data-item-index]").first().boundingBox();
  assert.ok(box, "A0 背包格必须存在且可见");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
  await page.waitForFunction(() => getComputedStyle(document.getElementById("itemSheet")).display === "flex", null, {
    timeout: 5000
  });
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.meta().paused === true, null, { timeout: 3000 });
}

// 侧栏滚到某个区域导航按钮可见，并确认它真的能被 elementFromPoint 命中（不是被遮住/滚出视口）。
async function reachButton(page, selector) {
  await page.evaluate((sel) => {
    document.querySelector(sel)?.scrollIntoView({ block: "center" });
  }, selector);
  await page.waitForTimeout(200);
  const hit = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { found: false };
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return {
      found: true,
      hit: top ? Boolean(top.closest(sel)) : false,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
    };
  }, selector);
  assert.equal(hit.found, true, `按钮不存在：${selector}`);
  assert.equal(hit.hit, true, `按钮必须真实可命中（测试前提）：${selector} ${JSON.stringify(hit.rect)}`);
}

async function toastState(page) {
  return page.evaluate(() => {
    const el = document.getElementById("toast");
    return { text: (el?.textContent || "").trim(), shown: Boolean(el?.classList.contains("show")) };
  });
}

const sheetDisplay = (page) =>
  page.evaluate(() => {
    const el = document.getElementById("itemSheet");
    return el ? getComputedStyle(el).display : "";
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    // A 段：详情条打开 → 点「继续深层」被拒；关条后恢复可用。
    const main = await openWith(browser, mainSave(), "__pauseRegionNavMain");
    const { page, errors } = main;
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "pine_forest", null, {
      timeout: 20000
    });
    await waitForDeferredCss(page);
    await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-enter]"), null, { timeout: 8000 });
    await seedSword(page);
    await openSheetByLongPress(page);
    assert.equal(await sheetDisplay(page), "flex", "A1 长按背包后详情条应打开");
    assert.equal(await pausedNow(page), true, "A2 详情条打开应暂停");

    await reachButton(page, "#regionList [data-abyss-enter]");
    await page.locator("#regionList [data-abyss-enter]").click();
    await page.waitForTimeout(300);
    const deniedA = await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      const sheet = document.getElementById("itemSheet");
      return {
        map: st.currentMapId,
        floor: st.abyssFloor,
        best: st.abyssBest,
        paused: window.__ONEKNIFE_E2E__.meta().paused,
        sheet: getComputedStyle(sheet).display,
        sheetName: document.getElementById("itemSheetName")?.textContent || "",
        bodySheet: document.body.classList.contains("sheet-open"),
        overlayHidden: getComputedStyle(document.getElementById("pauseOverlay")).display === "none"
      };
    });
    const toastA = await toastState(page);
    assert.equal(deniedA.map, "pine_forest", `A3 详情条开着点「继续深层」不能换图：${JSON.stringify(deniedA)}`);
    assert.equal(deniedA.floor, 0, "A4 abyssFloor 不能变");
    assert.equal(deniedA.best, 27, "A5 abyssBest 不能被抬到 28");
    assert.equal(deniedA.paused, true, "A6 拒绝后仍保持暂停");
    assert.equal(deniedA.sheet, "flex", "A7 详情条必须保留");
    assert.equal(deniedA.sheetName, "灰烬试刃 +3", "A8 详情条内容不能被换掉");
    assert.equal(deniedA.bodySheet, true, "A9 body.sheet-open 必须保留");
    assert.equal(deniedA.overlayHidden, true, "A10 详情条暂停不叠暂停遮罩");
    assert.equal(toastA.shown, true, "A11 被拒必须有即时提示");
    assert.match(toastA.text, /物品详情/, `A12 提示要说明详情条退路：${toastA.text}`);

    // 关条后同一按钮恢复可用（正向对照）。
    await page.locator("#itemSheetClose").click();
    await page.waitForFunction(() => getComputedStyle(document.getElementById("itemSheet")).display === "none", null, {
      timeout: 5000
    });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.meta().paused === false, null, { timeout: 5000 });
    await reachButton(page, "#regionList [data-abyss-enter]");
    await page.locator("#regionList [data-abyss-enter]").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().currentMapId === "abyss-F28", null, {
      timeout: 8000
    });
    const entered = await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      return { floor: st.abyssFloor, best: st.abyssBest, paused: window.__ONEKNIFE_E2E__.meta().paused };
    });
    assert.equal(entered.floor, 28, "A13 关条后应能正常进入 F28");
    assert.equal(entered.best, 28, "A14 进层后最深纪录应为 28");
    assert.equal(entered.paused, false, "A15 正常进层不处于暂停");
    assert.deepEqual(errors, [], `A16 页面不应有报错：${errors.join(" | ")}`);
    await main.context.close();

    // B 段：深层 F12 — 手动暂停 → 详情条打开，点「离开深层」都被拒；关条后两段式恢复可用。
    const deep = await openWith(browser, abyssSave(), "__pauseRegionNavAbyss");
    const deepPage = deep.page;
    const deepErrors = [];
    deepPage.on("pageerror", (error) => deepErrors.push(error.message));
    await deepPage.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await deepPage.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F12", null, {
      timeout: 20000
    });
    await waitForDeferredCss(deepPage);
    await deepPage.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-leave]"), null, {
      timeout: 8000
    });
    await seedSword(deepPage);

    // B1：手动暂停 → 点「离开深层」被拒，不进入确认态。
    await deepPage.locator("#pauseBtn").click();
    await deepPage.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === true, null, { timeout: 5000 });
    await deepPage.locator("#pauseOverlay").waitFor({ state: "visible", timeout: 5000 });
    await reachButton(deepPage, "#regionList [data-abyss-leave]");
    await deepPage.locator("#regionList [data-abyss-leave]").click();
    await deepPage.waitForTimeout(250);
    const deniedManual = await deepPage.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      const btn = document.querySelector("#regionList [data-abyss-leave]");
      return {
        map: st.currentMapId,
        floor: st.abyssFloor,
        run: Boolean(st.abyssRun),
        confirming: btn?.classList.contains("confirming") || false,
        paused: window.__ONEKNIFE_E2E__.meta().paused,
        overlayVisible: getComputedStyle(document.getElementById("pauseOverlay")).display !== "none"
      };
    });
    const toastManual = await toastState(deepPage);
    assert.equal(deniedManual.map, "abyss-F12", "B1 手动暂停时点「离开深层」不能换图");
    assert.equal(deniedManual.floor, 12, "B2 abyssFloor 不能归 0");
    assert.equal(deniedManual.run, true, "B3 本趟祝福不能被清空");
    assert.equal(deniedManual.confirming, false, "B4 被拒时不能把按钮武装进确认态");
    assert.equal(deniedManual.paused, true, "B5 手动暂停必须保持");
    assert.equal(deniedManual.overlayVisible, true, "B6 手动暂停遮罩应仍可见");
    assert.equal(toastManual.shown, true, "B7 被拒必须有即时提示");
    assert.match(toastManual.text, /游戏已暂停/, `B8 提示要说明手动暂停退路：${toastManual.text}`);

    // 恢复，再开详情条测试同一条按钮。
    await deepPage.locator("#pauseOverlay").click();
    await deepPage.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === false, null, { timeout: 5000 });

    await openSheetByLongPress(deepPage);
    assert.equal(await sheetDisplay(deepPage), "flex", "B9 长按背包后详情条应打开");
    await reachButton(deepPage, "#regionList [data-abyss-leave]");
    await deepPage.locator("#regionList [data-abyss-leave]").click();
    await deepPage.waitForTimeout(300);
    const deniedSheet = await deepPage.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      const btn = document.querySelector("#regionList [data-abyss-leave]");
      return {
        map: st.currentMapId,
        floor: st.abyssFloor,
        best: st.abyssBest,
        run: Boolean(st.abyssRun),
        confirming: btn?.classList.contains("confirming") || false,
        paused: window.__ONEKNIFE_E2E__.meta().paused,
        sheet: getComputedStyle(document.getElementById("itemSheet")).display,
        recap: Boolean(document.getElementById("abyssRunRecap"))
      };
    });
    const toastSheet = await toastState(deepPage);
    assert.equal(deniedSheet.map, "abyss-F12", "B10 详情条开着点「离开深层」不能换图");
    assert.equal(deniedSheet.floor, 12, "B11 详情条开着时 abyssFloor 不能归 0");
    assert.equal(deniedSheet.run, true, "B12 本趟祝福不能被清空");
    assert.equal(deniedSheet.confirming, false, "B13 被拒时不能进入确认态");
    assert.equal(deniedSheet.paused, true, "B14 详情条暂停必须保持");
    assert.equal(deniedSheet.sheet, "flex", "B15 详情条必须保留");
    assert.equal(deniedSheet.recap, false, "B16 不能弹出离开深层的回顾卡");
    assert.equal(toastSheet.shown, true, "B17 被拒必须有即时提示");
    assert.match(toastSheet.text, /物品详情/, `B18 提示要说明详情条退路：${toastSheet.text}`);

    // 关条后「离开深层」两段式恢复可用。
    await deepPage.locator("#itemSheetClose").click();
    await deepPage.waitForFunction(() => getComputedStyle(document.getElementById("itemSheet")).display === "none", null, {
      timeout: 5000
    });
    await deepPage.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === false, null, { timeout: 5000 });
    await reachButton(deepPage, "#regionList [data-abyss-leave]");
    await deepPage.locator("#regionList [data-abyss-leave]").click();
    await deepPage.waitForFunction(() => document.querySelector("#regionList [data-abyss-leave]")?.classList.contains("confirming"), null, {
      timeout: 3000
    });
    await deepPage.locator("#regionList [data-abyss-leave]").click();
    await deepPage.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().abyssFloor === 0, null, { timeout: 8000 });
    const left = await deepPage.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      return {
        map: st.currentMapId,
        best: st.abyssBest,
        run: Boolean(st.abyssRun),
        paused: window.__ONEKNIFE_E2E__.meta().paused,
        mainNodes: document.querySelectorAll("#regionList [data-map-id]").length
      };
    });
    assert.ok(!String(left.map).startsWith("abyss-F"), `B19 关条后应能正常离开深层回主线：${left.map}`);
    assert.equal(left.best, 27, "B20 最深纪录必须保留");
    assert.equal(left.run, false, "B21 本趟祝福行程应清空");
    assert.equal(left.paused, false, "B22 正常离开深层不处于暂停");
    assert.ok(left.mainNodes > 0, "B23 区域导航应回到主线节点");
    assert.deepEqual(deepErrors, [], `B24 页面不应有报错：${deepErrors.join(" | ")}`);
    await deep.context.close();

    console.log("UI pause guard on region nav: PASS");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
