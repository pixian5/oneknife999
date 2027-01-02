// 换图落盘回归（0.8.40 / T-04、T-05、T-06）
// 背景：doTravel() → loadMap() 全程无 persistGame()，换图后刷新会退回上一图。
// 陷阱：新号进新图时 update() 里的 advanceGuide(99) 会顺手落盘，把 bug 掩盖掉；
//       所以本用例必须分别以 guideStep=99（老档）与 guideStep=1（新档）各跑一遍。
//
// 运行：node tests/ui-travel-persist.cjs
// 依赖：先起服务 `python3 -m http.server 4174 --directory game`
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

const snapshot = (page) => page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot());
const readSave = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), SAVE_KEY);

async function bootToFirstMap(browser, guideStep) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__, null, { timeout: 30000 });
  await page.locator('[data-class="warrior"]').click();
  await page.waitForTimeout(200);

  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  const catalog = await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog());
  const current = catalog[0];
  const next = catalog[1];
  const save = await readSave(page);
  assert.ok(save, "选职业后应有存档（0.8.6 行为）");

  // 造一个"当前图已通关 + 指定引导状态"的档，绕开刷怪，只验证换图是否落盘。
  save.currentMapId = current.id;
  save.player.guideStep = guideStep;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress[current.id] = {
    ...(save.mapProgress[current.id] || {}),
    need: current.need,
    kills: current.need,
    bossDefeated: true,
    completed: true
  };
  await page.evaluate(([key, payload]) => localStorage.setItem(key, JSON.stringify(payload)), [SAVE_KEY, save]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__ && window.__ONEKNIFE_E2E__.snapshot(), null, { timeout: 30000 });
  const afterReload = await snapshot(page);
  assert.equal(afterReload.currentMapId, current.id, "造档后应停在该图");
  assert.ok(afterReload.progress[current.id]?.completed, "造档后该图应为已通关");
  return { context, page, errors, current, next };
}

async function waitForTravelOutcome(page, beforeMapId) {
  // 0.10.61：先等 deferred CSS 真正生效，再等确认框出现或地图切换，不靠 500ms 猜。
  await waitForDeferredCss(page);
  return page
    .waitForFunction(
      (previousMapId) => {
        const confirm = document.querySelector("[data-travel-ok]");
        const confirmVisible = Boolean(confirm && confirm.getClientRects().length > 0);
        const mapChanged = window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId !== previousMapId;
        return confirmVisible || mapChanged ? { confirmVisible, mapChanged } : false;
      },
      beforeMapId,
      { timeout: 5000, polling: 50 }
    )
    .then((handle) => handle.jsonValue())
    .catch(() => null);
}

async function travelOnce(page) {
  // 记录换图期间所有存档写入：既证明“确实写了”，也避免被别处的落盘掩盖成假绿。
  await page.evaluate((key) => {
    window.__travelWrites = [];
    const original = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (name, value) => {
      if (name === key) {
        let map = null;
        try {
          map = JSON.parse(value)?.currentMapId || null;
        } catch {
          // 存档序列化异常时保留 null，断言会给出可读失败。
        }
        window.__travelWrites.push({ map, stack: String(new Error().stack || "") });
      }
      return original(name, value);
    };
  }, SAVE_KEY);

  // 注意：低等级/危险图才会弹「仍要进入」；普通换图按 T 直接切图，没有确认框。
  const before = (await snapshot(page)).currentMapId;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await page.keyboard.press("t");
    const outcome = await waitForTravelOutcome(page, before);
    if (outcome?.mapChanged) return;
    if (outcome?.confirmVisible) {
      const confirm = page.locator("[data-travel-ok]");
      await confirm.first().click();
      // 等确认层真正消失，再等换图完成，不再固定等 900ms。
      await confirm.first().waitFor({ state: "hidden", timeout: 5000 });
      await page.waitForFunction((previousMapId) => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId !== previousMapId, before, {
        timeout: 5000
      });
      return;
    }
  }
  assert.fail(`按 T 既未换图也未出现确认框（起点 ${before}）`);
}

async function runScenario(browser, guideStep, label) {
  const { context, page, errors, current, next } = await bootToFirstMap(browser, guideStep);
  try {
    await travelOnce(page);
    const runtime = await snapshot(page);
    assert.equal(runtime.currentMapId, next.id, `${label}：换图后运行时地图应为 ${next.id}`);

    const writes = await page.evaluate(() => window.__travelWrites || []);
    assert.ok(writes.length > 0, `${label}：换图期间没有任何存档写入——doTravel() 仍未调用 persistGame()`);
    // 0.10.61：bundle 会把 doTravel/loadMap 压成短名，旧 stack 正则必红；
    // 改为核对写入内容确实是目标地图，既稳定又不放松“换图落盘”本身。
    assert.ok(
      writes.some((write) => write.map === next.id),
      `${label}：换图期间没有写入目标地图 ${next.id} 的存档（实际写入地图：${writes.map((write) => write.map).join(", ")}）`
    );

    const saved = await readSave(page);
    assert.equal(saved.currentMapId, next.id, `${label}：存档 currentMapId 应为 ${next.id}，实际 ${saved.currentMapId}`);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__ && window.__ONEKNIFE_E2E__.snapshot(), null, { timeout: 30000 });
    const restored = await snapshot(page);
    assert.equal(restored.currentMapId, next.id, `${label}：刷新后应回到 ${next.id}，实际退回 ${restored.currentMapId}`);
    assert.equal(restored.stageNumber, next.stageNumber, `${label}：刷新后关卡序号应保持`);
    assert.deepEqual(errors, [], `${label}：页面异常`);
    console.log(`PASS travel-persist [${label}] ${current.id} -> ${next.id}（写入 ${writes.length} 次）`);
  } finally {
    await context.close();
  }
}

async function runConfirmDismissScenario(browser) {
  // 0.11.560：低等级进高压图会弹「仍要进入」确认层。此前 confirmTravel() 只切图、不收层，
  // 遮罩会永久留在新地图上挡住整屏点击（取消与 Esc 也因 pendingTravel 已空而无反应）。
  // 旧用例的 travelOnce() 在 mapChanged 时提前 return，从未真正走过确认按钮；这里单独播种到
  // 第 31 关（下一关推荐 Lv.21）并保持低等级，强制走确认层并断言点击后必须收起。
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__, null, { timeout: 30000 });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(200);
    await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
    const catalog = await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog());
    const current = catalog[30];
    const next = catalog[31];
    const save = await readSave(page);
    assert.ok(save, "选职业后应有存档");

    save.currentMapId = current.id;
    save.stageNumber = current.stageNumber;
    save.player.level = 1;
    save.player.visitedMaps = { [current.id]: true };
    save.mapProgress = {
      [current.id]: { need: current.need, kills: current.need, bossDefeated: true, completed: true, rewardClaimed: false }
    };
    await page.evaluate(([key, payload]) => localStorage.setItem(key, JSON.stringify(payload)), [SAVE_KEY, save]);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__ && window.__ONEKNIFE_E2E__.snapshot(), null, { timeout: 30000 });
    await page.waitForFunction(() => document.documentElement.dataset.hudPanels === "1", null, { timeout: 15000 });
    await waitForDeferredCss(page);
    assert.equal((await snapshot(page)).currentMapId, current.id, "造档后应停在第 31 关");

    await page.keyboard.press("t");
    const confirm = page.locator("[data-travel-ok]");
    await confirm.waitFor({ state: "visible", timeout: 5000 });
    assert.equal((await snapshot(page)).travelPrompt, next.id, "低等级跨图应进入确认态");
    await confirm.click();
    await page.waitForFunction((previousMapId) => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId !== previousMapId, current.id, {
      timeout: 5000
    });
    const after = await snapshot(page);
    assert.equal(after.currentMapId, next.id, "确认后应切到下一张地图");
    assert.equal(after.travelPrompt, null, "确认后待确认出口应清空");
    await page.locator("#travelConfirm").waitFor({ state: "hidden", timeout: 3000 });
    assert.deepEqual(errors, [], "确认跨图页面异常");
    console.log(`PASS travel-confirm-dismiss ${current.id} -> ${next.id}`);
  } finally {
    await context.close();
  }
}

async function runConfirmPauseScenario(browser) {
  // 0.11.565：低等级换图确认层是 aria-modal 对话框，打开期间必须真正暂停世界并接管焦点：
  // 旧版确认层开着时 paused=false、焦点留在 body、按 D 角色仍会走、Tab 能跑到顶栏、按 O 还能在背后开设置。
  // 这里锁住：暂停（且不弹暂停遮罩）、焦点落入对话框、移动/面板快捷键失效、Tab 圈在对话框内、
  // Esc 取消后恢复跑动、点「仍要进入」换图后同样解除暂停。
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__, null, { timeout: 30000 });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(200);
    await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
    const catalog = await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog());
    const current = catalog[30];
    const next = catalog[31];
    const save = await readSave(page);
    assert.ok(save, "选职业后应有存档");
    save.currentMapId = current.id;
    save.stageNumber = current.stageNumber;
    save.player.level = 1;
    save.player.visitedMaps = { [current.id]: true };
    save.mapProgress = {
      [current.id]: { need: current.need, kills: current.need, bossDefeated: true, completed: true, rewardClaimed: false }
    };
    await page.evaluate(([key, payload]) => localStorage.setItem(key, JSON.stringify(payload)), [SAVE_KEY, save]);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__ && window.__ONEKNIFE_E2E__.snapshot(), null, { timeout: 30000 });
    await page.waitForFunction(() => document.documentElement.dataset.hudPanels === "1", null, { timeout: 15000 });
    await waitForDeferredCss(page);
    const xBefore = (await snapshot(page)).player.x;

    await page.keyboard.press("t");
    await page.locator("[data-travel-ok]").waitFor({ state: "visible", timeout: 5000 });
    const opened = await page.evaluate(() => ({
      paused: window.__ONEKNIFE_E2E__.meta().paused,
      pausedClass: document.body.classList.contains("paused"),
      pauseOverlayHidden: document.getElementById("pauseOverlay").classList.contains("hidden"),
      prompt: window.__ONEKNIFE_E2E__.snapshot().travelPrompt
    }));
    assert.equal(opened.prompt, next.id, "低等级跨图应进入确认态");
    assert.equal(opened.paused, true, "换图确认层打开时世界必须暂停（旧版 paused=false，怪会继续打人）");
    assert.equal(opened.pausedClass, true, "body 应带 paused 类，冻结动作栏与 CSS 动效");
    assert.equal(opened.pauseOverlayHidden, true, "确认层自身已盖住画面，不应再叠暂停遮罩");

    await page.waitForFunction(() => document.getElementById("travelConfirm").contains(document.activeElement), null, { timeout: 5000 });
    const focusFirst = await page.evaluate(() => {
      const el = document.activeElement;
      return { cancel: el?.hasAttribute("data-travel-cancel"), ok: el?.hasAttribute("data-travel-ok") };
    });
    assert.ok(focusFirst.cancel || focusFirst.ok, "确认层打开后焦点应落入对话框按钮");

    // 暂停期间按 D 不能移动角色（旧版会走 30+px 穿过模态遮罩）。
    await page.keyboard.down("d");
    await page.waitForTimeout(350);
    await page.keyboard.up("d");
    const xAfter = (await snapshot(page)).player.x;
    assert.ok(Math.abs(xAfter - xBefore) < 1, `换图确认层打开时角色不应移动（旧版 dx=${Math.round(xAfter - xBefore)}）`);

    // 面板快捷键不能在确认层背后偷开面板，也不能把焦点抢出对话框。
    for (const [key, id] of [
      ["o", "settingsModal"],
      ["k", "skillModal"],
      ["b", "bestiaryModal"]
    ]) {
      await page.keyboard.press(key);
      const state = await page.evaluate(
        (panelId) => ({
          hidden: document.getElementById(panelId).classList.contains("hidden"),
          inDialog: document.getElementById("travelConfirm").contains(document.activeElement),
          paused: window.__ONEKNIFE_E2E__.meta().paused
        }),
        id
      );
      assert.equal(state.hidden, true, `换图确认层打开时按 ${key.toUpperCase()} 不应在背后打开 ${id}`);
      assert.equal(state.inDialog, true, `换图确认层打开时按 ${key.toUpperCase()} 不应把焦点抢出对话框`);
      assert.equal(state.paused, true, "确认层背后的暂停不应被面板快捷键解除");
    }

    // Tab / Shift+Tab 只在确认层两个按钮间循环。
    const seen = new Set();
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press("Tab");
      const active = await page.evaluate(() => {
        const el = document.activeElement;
        return {
          inDialog: document.getElementById("travelConfirm").contains(el),
          label: el?.hasAttribute("data-travel-ok") ? "ok" : el?.hasAttribute("data-travel-cancel") ? "cancel" : "other"
        };
      });
      assert.equal(active.inDialog, true, "换图确认层打开时 Tab 跑出了对话框");
      seen.add(active.label);
    }
    assert.ok(seen.has("ok") && seen.has("cancel"), "Tab 应能在「取消」与「仍要进入」之间循环");

    // Esc 取消：收起确认层并恢复跑动。
    await page.keyboard.press("Escape");
    await page.locator("#travelConfirm").waitFor({ state: "hidden", timeout: 3000 });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.meta().paused === false, null, { timeout: 3000 });
    const cancelled = await snapshot(page);
    assert.equal(cancelled.currentMapId, current.id, "取消后应留在当前地图");
    assert.equal(cancelled.travelPrompt, null, "取消后待确认出口应清空");
    assert.equal(await page.evaluate(() => document.body.classList.contains("paused")), false, "取消后不应残留 body.paused");

    // 再次打开并确认：换图后暂停必须解除，不能把玩家冻结在新地图。
    await page.keyboard.press("t");
    await page.locator("[data-travel-ok]").waitFor({ state: "visible", timeout: 5000 });
    assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused), true, "再次打开确认层仍应暂停");
    await page.locator("[data-travel-ok]").click();
    await page.waitForFunction((previousMapId) => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId !== previousMapId, current.id, {
      timeout: 5000
    });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.meta().paused === false, null, { timeout: 3000 });
    await page.locator("#travelConfirm").waitFor({ state: "hidden", timeout: 3000 });
    const after = await snapshot(page);
    assert.equal(after.currentMapId, next.id, "确认后应切到下一张地图");
    assert.equal(after.travelPrompt, null, "确认后待确认出口应清空");
    assert.equal(await page.evaluate(() => document.body.classList.contains("paused")), false, "确认换图后不应残留暂停态");
    assert.deepEqual(errors, [], "确认层暂停/焦点场景页面异常");
    console.log(`PASS travel-confirm-pause-focus ${current.id} -> ${next.id}`);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    // T-04：老档（引导已完成）——当前基线必红，修复后应绿
    await runScenario(browser, 99, "guideStep=99 老档");
    // T-05：新档（引导进行中）——防止再次被 advanceGuide(99) 的落盘掩盖
    await runScenario(browser, 1, "guideStep=1 新档");
    // 0.11.560：强制走低等级确认层，锁住「确认后确认层必须收起」
    await runConfirmDismissScenario(browser);
    // 0.11.565：确认层打开即暂停 + 焦点圈在对话框内 + 取消/确认都能恢复跑动
    await runConfirmPauseScenario(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL", error && error.message ? error.message : error);
  process.exit(1);
});
