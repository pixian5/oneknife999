// 难度面板回归（0.11.177 起的三档门槛 + 0.11.178 的面板化）：
//   A. 一张图都没通关：面板三档一次列全，烬火/灰烬都写「未解锁：通关 100 张图（当前 0/100）」，
//      灰烬还要额外写「深层推进到第 10 层」；打开面板时世界必须暂停。
//   B. 百图通关、深层 0 层：烬火可切换（真的切过去），灰烬仍锁着且写明深层缺口；
//      常规档此时变成「可切换」（允许主动降难度，不再靠盲点轮转）。
//   C. 百图 + 深层 10 层：灰烬可切换，切过去后当前档显示「灰烬」。
// 旧口径踩过的坑：灰烬 unlockAt=130 而主线只有 100 张图，这一档永远解不开。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 把主线前 cleared 张图标成已完成（ids 必须来自真实地图目录：主线前四张是 ash_outskirts /
// pine_forest / black_rock_mine 这类具名图，不是 stage_001，写死后四张永远标不上）。
const seedProgress = (page, ids, { cleared, abyssBest }) =>
  page.evaluate(
    ({ ids, cleared, abyssBest }) => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.mapProgress ||= {};
      ids.forEach((id, index) => {
        st.mapProgress[id] ||= { kills: 0, need: 5, bossDefeated: false, completed: false };
        const done = index < cleared;
        // 只写 completed 不够：mapProgress() 会用 kills>=need && bossDefeated 重算，
        // 只写 completed 会被纠正回 false（实测只有 94/100 生效）。
        st.mapProgress[id].completed = done;
        st.mapProgress[id].bossDefeated = done;
        if (done) st.mapProgress[id].kills = st.mapProgress[id].need || 5;
      });
      st.abyssBest = abyssBest;
      st.abyssFloor = 0;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
      return ids.filter((id) => st.mapProgress[id]?.completed).length;
    },
    { ids, cleared, abyssBest }
  );

// toast 是 1.8s 队列：点完立刻读会拿到上一条或空串，所以挂 MutationObserver 记账再回查。
async function installToastSpy(page) {
  await page.evaluate(() => {
    window.__toastSpy = [];
    const el = document.getElementById("toast");
    const push = () => {
      const text = (el?.textContent || "").trim();
      if (text && window.__toastSpy[window.__toastSpy.length - 1] !== text) window.__toastSpy.push(text);
    };
    push();
    new MutationObserver(push).observe(el, { childList: true, characterData: true, subtree: true });
  });
}

async function waitToast(page, pattern, from = 0) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const hit = await page.evaluate(
      ({ source, from }) =>
        [...(window.__toastSpy || [])]
          .slice(from)
          .reverse()
          .find((text) => new RegExp(source).test(text)) || "",
      { source: pattern.source, from }
    );
    if (hit) return hit;
    await page.waitForTimeout(250);
  }
  const spy = await page.evaluate(() => window.__toastSpy || []);
  throw new Error(`等不到提示 /${pattern.source}/，已弹过：${JSON.stringify(spy)}`);
}

const toastCount = (page) => page.evaluate(() => (window.__toastSpy || []).length);

async function openDifficulty(page) {
  const hidden = await page.evaluate(() => document.getElementById("difficultyModal").classList.contains("hidden"));
  if (hidden) await page.locator("#difficultyBtn").click();
  await page.waitForFunction(() => !document.getElementById("difficultyModal").classList.contains("hidden"), null, {
    timeout: 10000
  });
  // 面板走懒包渲染，等第一行出现再读，避免读到空的占位重试按钮。
  await page.waitForFunction(() => document.querySelectorAll("#difficultyList .skill-row").length === 3, null, {
    timeout: 15000
  });
}

// 读出三档的可见状态：文案（含缺口）、按钮文字、按钮是否禁用、按钮 data 值。
const readRows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("#difficultyList .skill-row")].map((row) => {
      const button = row.querySelector("button");
      return {
        text: (row.querySelector(".skill-row-info")?.textContent || "").trim(),
        label: (button?.textContent || "").trim(),
        disabled: Boolean(button?.disabled),
        pick: button?.dataset.pickDifficulty || ""
      };
    })
  );

const currentTierText = (page) => page.evaluate(() => document.getElementById("difficultyModalState").textContent.trim());

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  await installToastSpy(page);
  const mainIds = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog()))
    .map((map) => map.id)
    .filter((id) => !id.startsWith("abyss"));
  assert.equal(mainIds.length, 100, `主线地图数应为 100，实际 ${mainIds.length}`);

  // A. 一张都没通关：三档列全、两档都写缺口、打开面板必须暂停世界。
  await seedProgress(page, mainIds, { cleared: 0, abyssBest: 0 });
  await openDifficulty(page);
  assert.equal(await currentTierText(page), "当前：常规", "当前档显示不正确");
  const rowsA = await readRows(page);
  assert.equal(rowsA.length, 3, `难度档应有 3 个，实际 ${rowsA.length}`);
  assert.equal(rowsA[0].label, "当前", `常规档应为「当前」：${rowsA[0].text}`);
  assert.equal(rowsA[0].disabled, true, "当前档按钮应禁用（同档重复切换会重置战斗）");
  assert.match(rowsA[1].text, /未解锁：通关 100 张图（当前 0\/100）/, `烬火档缺口文案不对：${rowsA[1].text}`);
  assert.equal(rowsA[1].disabled, true, "烬火没解锁却可点");
  assert.match(rowsA[2].text, /深层推进到第 10 层/, `灰烬档没写深层缺口：${rowsA[2].text}`);
  assert.equal(rowsA[2].disabled, true, "灰烬没解锁却可点");
  assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.paused()), true, "难度面板打开时世界没暂停");

  // B. 百图通关、深层 0 层：烬火能切，灰烬仍锁着；常规档变成可切回。
  await seedProgress(page, mainIds, { cleared: 100, abyssBest: 0 });
  await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.renderAll());
  await page.waitForFunction(
    () => (document.querySelector('#difficultyList [data-pick-difficulty="ember"]')?.textContent || "").trim() === "切换",
    null,
    { timeout: 10000 }
  );
  const rowsB = await readRows(page);
  assert.match(rowsB[2].text, /当前最深 0 层/, `灰烬缺口没带当前层数：${rowsB[2].text}`);
  assert.equal(rowsB[2].disabled, true, "深层不到 10 层却把灰烬放开了");
  const markB = await toastCount(page);
  await page.locator('#difficultyList [data-pick-difficulty="ember"]').click();
  const emberToast = await waitToast(page, /难度已切换为「烬火」/, markB);
  assert.match(emberToast, /烬火/, `切烬火没有提示：${emberToast}`);
  assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().difficulty), "ember", "点烬火没生效");
  assert.equal(await currentTierText(page), "当前：烬火", "切完当前档没更新");
  const rowsB2 = await readRows(page);
  assert.equal(rowsB2[0].label, "切换", `常规档应可切回：${rowsB2[0].text}`);
  assert.equal(rowsB2[0].disabled, false, "常规档没能切回（降难度路径断了）");

  // C. 百图 + 深层 10 层：灰烬能切，切过去后当前档显示「灰烬」。
  await seedProgress(page, mainIds, { cleared: 100, abyssBest: 10 });
  await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.renderAll());
  await page.waitForFunction(
    () => (document.querySelector('#difficultyList [data-pick-difficulty="ashen"]')?.textContent || "").trim() === "切换",
    null,
    { timeout: 10000 }
  );
  const markC = await toastCount(page);
  await page.locator('#difficultyList [data-pick-difficulty="ashen"]').click();
  const ashenToast = await waitToast(page, /难度已切换为「灰烬」/, markC);
  assert.match(ashenToast, /灰烬/, `百图 + 深层 10 层没切到灰烬：${ashenToast}`);
  assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().difficulty), "ashen", "点灰烬没生效");
  assert.equal(await currentTierText(page), "当前：灰烬", "灰烬当前档没更新");

  // D. 关闭面板：世界恢复，面板收起。
  await page.locator("[data-close-difficulty]").click();
  await page.waitForFunction(() => document.getElementById("difficultyModal").classList.contains("hidden"), null, {
    timeout: 10000
  });
  assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.paused()), false, "关掉难度面板后世界没恢复");

  assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
  console.log(JSON.stringify({ ok: true, rowsA: rowsA.map((r) => r.label), emberToast, ashenToast }, null, 2));
  await context.close();
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
