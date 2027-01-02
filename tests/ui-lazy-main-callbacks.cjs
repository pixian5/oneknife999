// 0.11.558 回归：main.js 里剩下的懒包异步回调也必须在落笔前校验当前态。
// 0.11.559 追加 F/G：章末横幅的二级懒包回调（chapter-end → chapter-banner）等待期间重置新档不能弹旧横幅，
// 已显示的旧章横幅在重置后也必须立即收起。
// 背景：0.11.557 修完了 render-hud 四个面板懒包回调，但 main.js 仍有 6 条「import().then 直接
// 写日志 / 弹 toast / 弹回顾卡」的异步链，等待加载期间重置新档或离开深层进新行程后会污染新状态：
//   A. leaveAbyss() 的 abyss-run-recap 回调：加载期间重进深层，旧回顾卡会盖到新行程上；
//      加载期间重置新档，旧回顾卡会弹进新档。
//   B. checkMapCompletion() 的 chapter-end / clear-announce 回调：加载期间重置新档，新档日志里
//      混进旧图的「剧情揭示 / 通关」日志与 toast，还会弹旧章末横幅。
//   C. reviveAfterDeath() 的 death-cause 回调：加载期间重置新档，新档会弹旧死亡的「已复活」toast。
//   D. 深层清层的 abyss-pace 回调（层均新纪录 + 每 10 层里程碑）：加载期间重置新档，
//      新档日志/提示会混进旧行程的里程碑与层均纪录。
//   F. chapter-end 内部的 chapter-banner 二级懒包回调：加载期间重置新档，旧章末横幅不能弹进新档。
//   G. 已显示的旧章末横幅：重置新档后立即收起，不能继续压在新档/职业选择上。
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const BASE_SAVE = JSON.parse(readFileSync("saves/taoist-100-complete.json", "utf8"));
const MAGE_SAVE = JSON.parse(readFileSync("saves/mage-100-complete.json", "utf8"));

function cloneSave(base, patch = {}) {
  const save = JSON.parse(JSON.stringify(base));
  Object.assign(save, patch);
  save.mapProgress = save.mapProgress || {};
  return save;
}

function abyssLeaveSave() {
  const save = cloneSave(BASE_SAVE, {
    currentMapId: "abyss-F12",
    abyssFloor: 12,
    abyssBest: 27,
    abyssReturnMapId: "pine_forest",
    abyssRun: {
      seed: 20261214,
      blessings: [
        { id: "tough", stacks: 2 },
        { id: "edge", stacks: 1 }
      ]
    }
  });
  save.player.x = 480;
  save.player.y = 780;
  save.mapProgress["abyss-F12"] = { kills: 5, need: 5, bossDefeated: true, completed: true };
  return save;
}

// 与 ui-pace-summary 同口径：只留 9 张已通关图，当前第 10 张已达「清剿+首领」待结算。
function chapterSave() {
  const save = cloneSave(BASE_SAVE);
  const ids = Object.keys(save.mapProgress || {}).filter((id) => !id.startsWith("abyss"));
  const keep = ids.slice(0, 9);
  const target = ids[9];
  const progress = {};
  for (const id of keep) progress[id] = { ...save.mapProgress[id], completed: true };
  progress[target] = {
    kills: 6,
    need: 6,
    bossDefeated: true,
    completed: false,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: true,
    siteClaimed: false,
    killAnnounced: false,
    echoEarlyDefeated: false,
    bossMarksAwarded: false
  };
  save.mapProgress = progress;
  save.currentMapId = target;
  save.abyssFloor = 0;
  save.abyssBest = 0;
  save.abyssRun = null;
  save.player.playSeconds = 3000;
  save.player.chapterAt = 1800;
  return save;
}

function reviveSave() {
  const save = cloneSave(MAGE_SAVE, {
    difficulty: "ember",
    currentMapId: "abyss-F3",
    abyssFloor: 3,
    abyssBest: 3,
    abyssRun: { seed: 222222, blessings: [], offerFloor: 3 }
  });
  save.player.potion = 9;
  save.player.x = 240;
  save.player.y = 705;
  save.mapProgress["abyss-F3"] = {
    kills: 0,
    need: 6,
    bossDefeated: false,
    completed: false,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: false,
    siteClaimed: false,
    killAnnounced: true
  };
  return save;
}

function abyssPaceSave() {
  const save = cloneSave(BASE_SAVE, {
    currentMapId: "abyss-F40",
    abyssFloor: 40,
    abyssBest: 40,
    abyssReturnMapId: "pine_forest",
    abyssRun: { seed: 424242, blessings: [], offerFloor: 40 }
  });
  save.player.x = 480;
  save.player.y = 780;
  save.mapProgress["abyss-F40"] = {
    kills: 5,
    need: 5,
    bossDefeated: true,
    completed: false,
    completionAnnounced: false,
    resourceClaimed: true,
    siteClaimed: false,
    killAnnounced: true,
    echoEarlyDefeated: false,
    bossMarksAwarded: false
  };
  return save;
}

async function openSeeded(browser, seed, pattern, expectedHits = 1) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  await context.addInitScript(
    ({ key, data }) => {
      if (sessionStorage.getItem("__lazyMainSeeded")) return;
      localStorage.setItem(key, JSON.stringify(data));
      sessionStorage.setItem("__lazyMainSeeded", "1");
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
  let hitCount = 0;
  let markHit;
  const allHit = new Promise((resolve) => {
    markHit = resolve;
  });
  await page.route(pattern, async (route) => {
    hitCount += 1;
    if (hitCount >= expectedHits) markHit();
    await gate;
    await route.continue();
  });
  return { context, page, errors, allHit, releaseGate };
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} 超时 ${ms}ms`)), ms);
    })
  ]).finally(() => clearTimeout(timer));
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
      return Boolean(st && st.classId === "warrior" && st.currentMapId && st.abyssBest === 0 && st.abyssFloor === 0);
    },
    null,
    { timeout: 15000 }
  );
}

async function releaseAndSettle(page, releaseGate, pattern, settleMs = 600) {
  const response = page.waitForResponse((res) => pattern.test(res.url()), { timeout: 6000 }).catch(() => null);
  releaseGate();
  await response;
  await page.waitForTimeout(settleMs);
}

async function leaveAbyss(page) {
  await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-leave]"), null, { timeout: 8000 });
  await page.locator("#regionList [data-abyss-leave]").click();
  await page.waitForFunction(() => document.querySelector("#regionList [data-abyss-leave]")?.classList.contains("confirming"), null, {
    timeout: 3000
  });
  await page.locator("#regionList [data-abyss-leave]").click();
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().abyssFloor === 0, null, { timeout: 8000 });
}

async function segmentRecapReenterStale(browser) {
  const pattern = /\/chunks\/abyss-run-recap-[^/]+\.js$/;
  const { context, page, errors, allHit, releaseGate } = await openSeeded(browser, abyssLeaveSave(), pattern);
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.currentMapId === "abyss-F12", null, { timeout: 20000 });
    await leaveAbyss(page);
    await withTimeout(allHit, 6000, "A1 回顾卡 chunk 请求");
    await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-enter]"), null, { timeout: 8000 });
    await page.locator("#regionList [data-abyss-enter]").click();
    await page.waitForFunction(
      () => {
        const st = window.__ONEKNIFE_E2E__.testApi.state();
        return st.abyssFloor === 27 && st.currentMapId === "abyss-F27";
      },
      null,
      { timeout: 8000 }
    );
    await releaseAndSettle(page, releaseGate, pattern);
    const after = await page.evaluate(() => ({
      floor: window.__ONEKNIFE_E2E__.testApi.state().abyssFloor,
      map: window.__ONEKNIFE_E2E__.testApi.state().currentMapId,
      recap: Boolean(document.getElementById("abyssRunRecap"))
    }));
    assert.equal(after.floor, 27, "A2 放行旧回调后仍应停在新行程 F27");
    assert.equal(after.recap, false, `A3 旧行程的回顾卡不能盖到新行程上：map=${after.map}`);
    assert.deepEqual(errors, [], `A4 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

async function segmentRecapResetStale(browser) {
  const pattern = /\/chunks\/abyss-run-recap-[^/]+\.js$/;
  const { context, page, errors, allHit, releaseGate } = await openSeeded(browser, abyssLeaveSave(), pattern);
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.currentMapId === "abyss-F12", null, { timeout: 20000 });
    await leaveAbyss(page);
    await withTimeout(allHit, 6000, "B1 回顾卡 chunk 请求");
    await resetAndStartWarrior(page);
    await releaseAndSettle(page, releaseGate, pattern);
    const recap = await page.evaluate(() => Boolean(document.getElementById("abyssRunRecap")));
    assert.equal(recap, false, "B2 重置新档后旧行程的回顾卡不能弹进新档");
    assert.deepEqual(errors, [], `B3 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

async function segmentClearAnnounceStale(browser) {
  const pattern = /\/chunks\/(?:chapter-end|clear-announce)-[^/]+\.js$/;
  const targetMap = chapterMapId();
  const { context, page, errors, allHit, releaseGate } = await openSeeded(browser, chapterSave(), pattern, 2);
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.player, null, { timeout: 20000 });
    await page.waitForFunction((id) => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === id, targetMap, { timeout: 15000 });
    const done = await page.evaluate(() => window.__ONEKNIFE_E2E__.modules.main.checkMapCompletion());
    assert.equal(done, true, "C1 第 10 关应结算为通关");
    await withTimeout(allHit, 6000, "C2 chapter-end / clear-announce 请求");
    await resetAndStartWarrior(page);
    await releaseAndSettle(page, releaseGate, pattern, 900);
    const after = await page.evaluate(() => ({
      logs: (window.__ONEKNIFE_E2E__.testApi.state().logs || []).map((entry) => String(entry.message).replace(/<[^>]+>/g, "")).join("\n"),
      toast: (document.getElementById("toast")?.textContent || "").trim(),
      banner: Boolean(document.getElementById("chapterBanner"))
    }));
    assert.ok(!/剧情揭示|章完成|通关/.test(after.logs), `C3 新档日志不能混进旧图通关播报：${after.logs}`);
    assert.ok(!/通关|百图征途/.test(after.toast), `C4 新档 toast 不能混进旧图通关播报：${after.toast}`);
    assert.equal(after.banner, false, `C5 新档不能弹出旧章末横幅：${after.banner}`);
    assert.ok(!after.logs.includes(targetMap) && !after.toast.includes(targetMap), `C6 新档不能出现旧图名 ${targetMap}`);
    assert.deepEqual(errors, [], `C7 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

function chapterMapId() {
  const ids = Object.keys(BASE_SAVE.mapProgress || {}).filter((id) => !id.startsWith("abyss"));
  return ids[9];
}

async function segmentReviveStale(browser) {
  const pattern = /\/chunks\/death-cause-[^/]+\.js$/;
  const { context, page, errors, allHit, releaseGate } = await openSeeded(browser, reviveSave(), pattern);
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.currentMapId === "abyss-F3", null, { timeout: 20000 });
    await withTimeout(allHit, 6000, "D1 death-cause chunk 请求");
    await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.modules.runtime.state;
      state.player.lastKiller = "玄烬帝尊回响";
      state.player.emberGuardCd = 999;
      state.player.invulnerable = 0;
      state.player.hp = 0;
    });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().player.hp > 0, null, { timeout: 6000 }).catch(() => {});
    await resetAndStartWarrior(page);
    await releaseAndSettle(page, releaseGate, pattern);
    const after = await page.evaluate(() => ({
      toast: (document.getElementById("toast")?.textContent || "").trim(),
      hp: window.__ONEKNIFE_E2E__.testApi.state().player.hp,
      classId: window.__ONEKNIFE_E2E__.testApi.state().classId
    }));
    assert.ok(!/已复活/.test(after.toast), `D2 新档不能弹出旧死亡的复活提示：${after.toast}`);
    assert.ok(!/玄烬帝尊/.test(after.toast), `D3 新档 toast 不能带旧死因：${after.toast}`);
    assert.equal(after.classId, "warrior", "D4 仍应是刚开的新档");
    assert.deepEqual(errors, [], `D5 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

async function segmentPaceStale(browser) {
  const pattern = /\/chunks\/abyss-pace-[^/]+\.js$/;
  const { context, page, errors, allHit, releaseGate } = await openSeeded(browser, abyssPaceSave(), pattern);
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.currentMapId === "abyss-F40", null, { timeout: 20000 });
    await withTimeout(allHit, 6000, "E1 abyss-pace chunk 请求");
    const done = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const p = api.testApi.state().player;
      p.playSeconds = 7200;
      p.abyssSec = 2500;
      p.abyssFloors = 9;
      p.bestPaceSec = 400;
      p.abyssT0 = 3300;
      p.abyssFloorAt = 7200;
      return api.modules.main.checkMapCompletion();
    });
    assert.equal(done, true, "E2 F40 应结算为清层");
    await resetAndStartWarrior(page);
    await releaseAndSettle(page, releaseGate, pattern);
    const after = await page.evaluate(() => ({
      logs: (window.__ONEKNIFE_E2E__.testApi.state().logs || []).map((entry) => String(entry.message).replace(/<[^>]+>/g, "")).join("\n"),
      toast: (document.getElementById("toast")?.textContent || "").trim()
    }));
    assert.ok(!/深层里程碑|层均新纪录/.test(after.logs), `E3 新档日志不能混进旧行程的深层播报：${after.logs}`);
    assert.ok(!/深层里程碑/.test(after.toast), `E4 新档 toast 不能混进旧行程的深层里程碑：${after.toast}`);
    assert.deepEqual(errors, [], `E5 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

async function segmentChapterBannerStale(browser) {
  const pattern = /\/chunks\/chapter-banner-[^/]+\.js$/;
  const targetMap = chapterMapId();
  const { context, page, errors, allHit, releaseGate } = await openSeeded(browser, chapterSave(), pattern);
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.player, null, { timeout: 20000 });
    await page.waitForFunction((id) => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === id, targetMap, { timeout: 15000 });
    const done = await page.evaluate(() => window.__ONEKNIFE_E2E__.modules.main.checkMapCompletion());
    assert.equal(done, true, "F1 第 10 关应结算为通关");
    await withTimeout(allHit, 8000, "F2 chapter-banner chunk 请求");
    await resetAndStartWarrior(page);
    await releaseAndSettle(page, releaseGate, pattern, 700);
    const after = await page.evaluate(() => ({
      banner: Boolean(document.getElementById("chapterBanner")),
      bannerText: document.getElementById("chapterBanner")?.textContent || "",
      classId: window.__ONEKNIFE_E2E__.testApi.state().classId
    }));
    assert.equal(after.banner, false, `F3 新档不能弹出旧章末横幅：${after.bannerText}`);
    assert.equal(after.classId, "warrior", "F4 仍应是刚开的新档");
    assert.deepEqual(errors, [], `F5 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

async function segmentChapterBannerResetVisible(browser) {
  const targetMap = chapterMapId();
  const { context, page, errors } = await openSeeded(browser, chapterSave(), /$^/);
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.player, null, { timeout: 20000 });
    await page.waitForFunction((id) => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === id, targetMap, { timeout: 15000 });
    const done = await page.evaluate(() => window.__ONEKNIFE_E2E__.modules.main.checkMapCompletion());
    assert.equal(done, true, "G1 第 10 关应结算为通关");
    await page.waitForFunction(() => document.getElementById("chapterBanner")?.style.opacity === "1", null, { timeout: 8000 });
    await resetAndStartWarrior(page);
    const after = await page.evaluate(() => {
      const node = document.getElementById("chapterBanner");
      return {
        opacity: node ? node.style.opacity : null,
        text: node?.textContent || "",
        classId: window.__ONEKNIFE_E2E__.testApi.state().classId
      };
    });
    assert.equal(after.opacity, "0", `G2 重置后旧章末横幅应立即收起，不能压在新档上：opacity=${after.opacity} text=${after.text}`);
    assert.equal(after.classId, "warrior", "G3 仍应是刚开的新档");
    assert.deepEqual(errors, [], `G4 页面不应报错：${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const only = String(process.env.ONEKNIFE_LAZY_MAIN_ONLY || "")
      .split(",")
      .filter(Boolean);
    const segments = [
      ["A", segmentRecapReenterStale],
      ["B", segmentRecapResetStale],
      ["C", segmentClearAnnounceStale],
      ["D", segmentReviveStale],
      ["E", segmentPaceStale],
      ["F", segmentChapterBannerStale],
      ["G", segmentChapterBannerResetVisible]
    ];
    for (const [key, run] of segments) {
      if (only.length && !only.includes(key)) continue;
      await run(browser);
    }
    console.log("PASS ui-lazy-main-callbacks A2-A4 B2-B3 C1-C7 D2-D5 E2-E5 F1-F5 G1-G4");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL ui-lazy-main-callbacks", error.message);
  process.exit(1);
});
