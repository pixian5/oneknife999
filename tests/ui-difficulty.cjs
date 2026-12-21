// 0.11.177 回归：难度档「灰烬」原本按 unlockAt=130 解锁，可主线只有 100 张图——
// 通关数封顶 100，这一档永远解不开，tooltip 却写着「百图通关后解锁烬火 / 灰烬」。
// 本用例在真实界面上验三件事：
//   A. 一张图都没通关时点「难度」：提示要写清缺什么（通关 X/100），而不是含糊的「需通关百图」；
//   B. 百图通关、深层没超过 10 层：按下去解锁烬火，再按一次必须提示「深层推进到第 10 层」；
//   C. 百图 + 深层 10 层：连按两次能真的切到灰烬（旧口径下这一步永远到不了）。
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
        // 只写 completed 不够：renderAll 会把「首领没打死」的完成标记纠正回 false，
        // 实测只写 completed 会有 6 张图被改回来（当前章节那几张）。
        st.mapProgress[id].completed = done;
        st.mapProgress[id].bossDefeated = done;
        if (done) st.mapProgress[id].kills = st.mapProgress[id].need || 5;
      });
      st.abyssBest = abyssBest;
      st.abyssFloor = 0;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
      return { clearedMain: st.mapProgress ? ids.filter((id) => st.mapProgress[id]?.completed).length : 0, abyssBest };
    },
    { ids, cleared, abyssBest }
  );

const toastText = (page) => page.evaluate(() => (document.getElementById("toast")?.textContent || "").trim());

// toast 是队列：上一轮提示没走完就按下去，读到的是旧文案。先等它彻底收起。
async function settleToast(page) {
  await page.waitForFunction(
    () => {
      const el = document.getElementById("toast");
      return !el || !el.classList.contains("show") || !(el.textContent || "").trim();
    },
    null,
    { timeout: 15000 }
  );
}

// 提示条是队列：点完立刻读可能拿到上一条，而且一条只停 1.8 秒——
// 轮询「当前文本」会正好错过（本轮踩过：点完那行文案确实在，但 waitForFunction 装上探针时已经换成下一条）。
// 改成先挂 MutationObserver 记账，再点，最后在账本里找关键词。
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

async function toastCount(page) {
  return page.evaluate(() => (window.__toastSpy || []).length);
}

// 点难度按钮并返回点击前的账本长度：同一条文案（含深层缺口）可能前一次就弹过，
// 必须只看这次点击之后新入账的条目，否则会拿到旧提示误判。
async function clickDifficulty(page) {
  const mark = await toastCount(page);
  await page.locator("#difficultyBtn").click();
  return mark;
}

async function waitToast(page, pattern, from = 0) {
  // 用 Node 侧轮询而不是 page.waitForFunction：本轮实测两者在「页面刚换过地图」时会出现
  // 谓词世界与 page.evaluate 世界不同步的假超时（账本里已有文案，谓词却一直 false）。
  // 轮询顺带把账本带进错误信息，失败时能直接看到到底弹了什么。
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

  // A. 未通关：提示必须点名「通关 100 张图（当前 0/100）」。
  await seedProgress(page, mainIds, { cleared: 0, abyssBest: 0 });
  await settleToast(page);
  const markA = await clickDifficulty(page);
  const locked = await waitToast(page, /难度需/, markA);
  assert.match(locked, /通关 100 张图（当前 0\/100）/, `未通关时的提示没写清缺口：${locked}`);
  assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().difficulty || "normal"), "normal", "未解锁就把难度切走了");

  // B. 百图通关、深层 0 层：能切烬火；再按一次轮回回常规，同一句提示必须写清灰烬还差什么
  //（0.11.177 修的就是「按一下莫名降难度、还不说原因」）。
  await seedProgress(page, mainIds, { cleared: 100, abyssBest: 0 });
  await settleToast(page);
  const markB1 = await clickDifficulty(page);
  const ember = await waitToast(page, /难度已切换为「烬火」/, markB1);
  assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().difficulty), "ember");
  assert.match(ember, /深层推进到第 10 层/, `切烬火时没提醒灰烬缺口：${ember}`);
  await settleToast(page);
  const markB2 = await clickDifficulty(page);
  const needAbyss = await waitToast(page, /难度已切换/, markB2);
  assert.match(needAbyss, /常规/, `轮回回常规却没写在提示里：${needAbyss}`);
  assert.match(needAbyss, /深层推进到第 10 层/, `轮回降档时没写灰烬缺口：${needAbyss}`);
  assert.match(needAbyss, /当前最深 0 层/, `深层缺口的提示没带当前层数：${needAbyss}`);
  assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().difficulty), "normal");

  // C. 百图 + 深层 10 层：从常规连按两次到灰烬（旧口径 130 张图永远到不了这一步）。
  await seedProgress(page, mainIds, { cleared: 100, abyssBest: 10 });
  await settleToast(page);
  const markC1 = await clickDifficulty(page);
  const toEmber = await waitToast(page, /烬火/, markC1);
  assert.doesNotMatch(toEmber, /深层推进到/, `深层够了还提示缺口：${toEmber}`);
  await settleToast(page);
  const markC2 = await clickDifficulty(page);
  const toAshen = await waitToast(page, /灰烬/, markC2);
  assert.match(toAshen, /难度已切换为「灰烬」/, `百图 + 深层 10 层没能切到灰烬：${toAshen}`);
  assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().difficulty), "ashen");

  assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
  console.log(JSON.stringify({ ok: true, locked, ember, needAbyss, toEmber, toAshen }, null, 2));
  await context.close();
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
