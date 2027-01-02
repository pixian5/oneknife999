// 0.11.557 回归：懒包异步回调必须校验「触发时的当前态还在」，不能把旧任务结果写进新状态。
// 现场缺口（按 0.11.555/0.11.556 路线图继续审计动态 import 回调）：
//   A. 主线区域导航补「继续深层」的 import 回调没有当前态守卫：加载期间重置并开新档，
//      旧回调仍拿新档的 abyssBest=0 调用 prependAbyssEntry，新档区域导航会凭空多出「继续深层 F01」；
//   B. 百图通关庆典回调直接 show(state)：加载期间重置并开新档，旧回调会在新档弹「百图征途完成」；
//   C. F330 深渊尽头庆典回调同 B：加载期间重置并开新档，旧回调会在新档弹「深渊尽头」；
//   D. 深层每 5 层三选一回调直接 offer(state, offerFloor)：加载期间离开深层再进新行程，
//      旧回调会拿新行程的 blessings 弹旧层的三选一（第 10 层卡面出现在 F11）。
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const BASE_SAVE = JSON.parse(readFileSync("saves/taoist-100-complete.json", "utf8"));

function cloneSave(patch = {}) {
  const save = JSON.parse(JSON.stringify(BASE_SAVE));
  Object.assign(save, patch);
  save.mapProgress = save.mapProgress || {};
  return save;
}

function regionMainSave() {
  return cloneSave({
    currentMapId: "pine_forest",
    abyssFloor: 0,
    abyssBest: 27,
    abyssRun: null,
    abyssReturnMapId: "pine_forest"
  });
}

function campaignSave() {
  const save = cloneSave({
    currentMapId: "stage_100",
    difficulty: "normal",
    abyssBest: 0,
    abyssFloor: 0,
    abyssRun: null
  });
  save.player.x = 240;
  save.player.y = 705;
  save.mapProgress.stage_100 = {
    ...(save.mapProgress.stage_100 || {}),
    kills: 8,
    need: 8,
    bossDefeated: true,
    completed: true,
    completionAnnounced: true
  };
  return save;
}

function apexSave() {
  const save = cloneSave({
    currentMapId: "abyss-F330",
    abyssFloor: 330,
    abyssBest: 330,
    abyssReturnMapId: "pine_forest",
    difficulty: "ashen",
    abyssRun: { seed: 424242, blessings: [], offerFloor: 330 }
  });
  save.player.x = 480;
  save.player.y = 780;
  save.mapProgress["abyss-F330"] = {
    kills: 5,
    need: 5,
    bossDefeated: true,
    completed: true,
    completionAnnounced: true
  };
  return save;
}

function blessingStaleSave() {
  const save = cloneSave({
    currentMapId: "abyss-F10",
    abyssFloor: 10,
    abyssBest: 10,
    abyssReturnMapId: "pine_forest",
    abyssRun: { seed: 111111, blessings: [] }
  });
  save.player.x = 480;
  save.player.y = 780;
  save.mapProgress["abyss-F10"] = {
    kills: 5,
    need: 5,
    bossDefeated: true,
    completed: true
  };
  return save;
}

async function openSeeded(browser, seed, chunkPattern) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  await context.addInitScript(
    ({ key, data }) => {
      if (sessionStorage.getItem("__lazyGuardSeeded")) return;
      localStorage.setItem(key, JSON.stringify(data));
      sessionStorage.setItem("__lazyGuardSeeded", "1");
    },
    { key: SAVE_KEY, data: seed }
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  let releaseGate;
  const gate = new Promise((resolve) => {
    releaseGate = resolve;
  });
  let markHit;
  const firstHit = new Promise((resolve) => {
    markHit = resolve;
  });
  await page.route(chunkPattern, async (route) => {
    markHit();
    await gate;
    await route.continue();
  });
  return { context, page, errors, firstHit, releaseGate };
}

async function resetAndStartWarrior(page) {
  await page.evaluate(() => document.querySelector("#resetBtn").click());
  await page.waitForFunction(() => document.querySelector("#resetBtn").classList.contains("confirming"), null, { timeout: 4000 });
  await page.evaluate(() => document.querySelector("#resetBtn").click());
  await page.waitForFunction(() => !document.querySelector("#classModal").classList.contains("hidden"), null, { timeout: 5000 });
  await page.click('#classOptions .class-option[data-class="warrior"]');
  await page.waitForFunction(
    () => {
      const st = window.__ONEKNIFE_E2E__?.testApi?.state?.();
      return Boolean(st && st.classId === "warrior" && st.currentMapId && st.abyssBest === 0);
    },
    null,
    { timeout: 15000 }
  );
  await page.waitForFunction(() => document.querySelectorAll("#regionList [data-map-id]").length > 0, null, { timeout: 8000 });
}

async function releaseAndWaitChunk(page, releaseGate, pattern) {
  const response = page.waitForResponse((res) => pattern.test(res.url()), { timeout: 6000 }).catch(() => null);
  releaseGate();
  await response;
  await page.waitForTimeout(500);
}

async function segmentRegionStale(browser) {
  const { context, page, errors, firstHit, releaseGate } = await openSeeded(browser, regionMainSave(), /\/chunks\/abyss-region-[^/]+\.js$/);
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.currentMapId === "pine_forest", null, { timeout: 20000 });
    await firstHit;
    await resetAndStartWarrior(page);
    await releaseAndWaitChunk(page, releaseGate, /\/chunks\/abyss-region-[^/]+\.js$/);
    const after = await page.evaluate(() => ({
      map: window.__ONEKNIFE_E2E__.testApi.state().currentMapId,
      best: window.__ONEKNIFE_E2E__.testApi.state().abyssBest,
      enter: document.querySelectorAll("#regionList [data-abyss-enter]").length,
      text: document.querySelector("#regionList")?.textContent.replace(/\s+/g, " ").trim() || ""
    }));
    assert.equal(after.best, 0, "A1 新档最深纪录应为 0");
    assert.equal(after.enter, 0, `A2 旧主线回调不能给新档插入「继续深层」假入口：${after.text}`);
    assert.ok(!/继续深层/.test(after.text), `A3 新档区域导航不能出现深层入口文案：${after.text}`);
    assert.deepEqual(errors, [], `A4 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

async function segmentCampaignStale(browser) {
  const { context, page, errors, firstHit, releaseGate } = await openSeeded(
    browser,
    campaignSave(),
    /\/chunks\/campaign-clear-panel-[^/]+\.js$/
  );
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.currentMapId === "stage_100", null, { timeout: 20000 });
    await firstHit;
    await resetAndStartWarrior(page);
    await releaseAndWaitChunk(page, releaseGate, /\/chunks\/campaign-clear-panel-[^/]+\.js$/);
    const exists = await page.evaluate(() => Boolean(document.getElementById("campaignClear")));
    assert.equal(exists, false, "B1 旧通关庆典回调不能在新档弹出「百图征途完成」");
    assert.deepEqual(errors, [], `B2 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

async function segmentApexStale(browser) {
  const { context, page, errors, firstHit, releaseGate } = await openSeeded(browser, apexSave(), /\/chunks\/abyss-apex-panel-[^/]+\.js$/);
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.currentMapId === "abyss-F330", null, { timeout: 20000 });
    await firstHit;
    await resetAndStartWarrior(page);
    await releaseAndWaitChunk(page, releaseGate, /\/chunks\/abyss-apex-panel-[^/]+\.js$/);
    const exists = await page.evaluate(() => Boolean(document.getElementById("abyssApex")));
    assert.equal(exists, false, "C1 旧深渊尽头回调不能在新档弹出「深渊尽头」");
    assert.deepEqual(errors, [], `C2 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

async function segmentBlessingStale(browser) {
  const { context, page, errors, firstHit, releaseGate } = await openSeeded(
    browser,
    blessingStaleSave(),
    /\/chunks\/abyss-blessing-panel-[^/]+\.js$/
  );
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.currentMapId === "abyss-F10", null, { timeout: 20000 });
    await firstHit;
    await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-leave]"), null, { timeout: 8000 });
    // 离开深层：两次确认后回到主线，关掉回顾卡，再从区域导航进入新行程（F11）。
    await page.locator("#regionList [data-abyss-leave]").click();
    await page.waitForFunction(() => document.querySelector("#regionList [data-abyss-leave]")?.classList.contains("confirming"), null, {
      timeout: 3000
    });
    await page.locator("#regionList [data-abyss-leave]").click();
    await page.waitForFunction(
      () => {
        const st = window.__ONEKNIFE_E2E__.testApi.state();
        return st.abyssFloor === 0 && st.currentMapId && !String(st.currentMapId).startsWith("abyss-");
      },
      null,
      { timeout: 8000 }
    );
    await page.waitForSelector("#abyssRunRecap button", { timeout: 6000 });
    await page.locator("#abyssRunRecap button").click();
    await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-enter]"), null, { timeout: 8000 });
    await page.locator("#regionList [data-abyss-enter]").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().abyssFloor === 11, null, { timeout: 8000 });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().currentMapId === "abyss-F11", null, { timeout: 8000 });
    const before = await page.evaluate(() => ({
      modalHidden: document.getElementById("abyssBlessingModal")?.classList.contains("hidden"),
      runFloor: window.__ONEKNIFE_E2E__.testApi.state().abyssFloor
    }));
    assert.equal(before.runFloor, 11, "D1 新行程应停在 F11");
    assert.equal(before.modalHidden, true, "D2 旧回调放行前三选一不应出现");
    await releaseAndWaitChunk(page, releaseGate, /\/chunks\/abyss-blessing-panel-[^/]+\.js$/);
    const after = await page.evaluate(() => ({
      modalHidden: document.getElementById("abyssBlessingModal")?.classList.contains("hidden"),
      title: document.getElementById("abyssBlessingTitle")?.textContent || "",
      floor: window.__ONEKNIFE_E2E__.testApi.state().abyssFloor
    }));
    assert.equal(after.floor, 11, "D3 放行旧回调后仍应停在 F11");
    assert.equal(after.modalHidden, true, `D4 旧行程的三选一不能弹进新行程：title=${after.title}`);
    assert.ok(!/第 10 层/.test(after.title), `D5 新行程不应看到旧层卡面：${after.title}`);
    assert.deepEqual(errors, [], `D6 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const only = String(process.env.ONEKNIFE_LAZY_GUARD_ONLY || "")
      .split(",")
      .filter(Boolean);
    const segments = [
      ["A", segmentRegionStale],
      ["B", segmentCampaignStale],
      ["C", segmentApexStale],
      ["D", segmentBlessingStale]
    ];
    for (const [key, run] of segments) {
      if (only.length && !only.includes(key)) continue;
      await run(browser);
    }
    console.log("PASS ui-lazy-callback-guards A1-A4 B1-B2 C1-C2 D1-D6");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL ui-lazy-callback-guards", error.message);
  process.exit(1);
});
