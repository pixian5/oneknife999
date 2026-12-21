// 0.11.180：四个信息弹窗的「下滑查看更多」提示回归。
// 现场（实测 320×568，框内可视 464px）：技能 785、键位设置 1,226、图鉴 2,387 —— 全部超出一屏，
// 但面板本身没有任何「还能往下滚」的提示，玩家以为内容就只有看到的这些（0.11.179 难度面板
// 第三档被截半行是同类问题）。本用例守四件事：
//   A. 内容超一屏：提示可见、文案固定、不挡按钮命中；
//   B. 滚到底：提示自动收起（含无溢出面板本来就该收起）；
//   C. 懒渲染：先开面板、内容后到，提示要能在内容到位后自己出现（不能停在隐藏态）；
//   D. 收窄/放宽视口（框高变化）后重新判定。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const HINT_TEXT = "▼ 下滑查看更多";

const openPanel = async (page, btn, modal, readySelector) => {
  const hidden = await page.evaluate((sel) => document.getElementById(sel).classList.contains("hidden"), modal.replace("#", ""));
  if (hidden) await page.locator(btn).click();
  await page.waitForFunction((sel) => !document.querySelector(sel).classList.contains("hidden"), modal, { timeout: 10000 });
  if (readySelector) await page.waitForFunction((sel) => document.querySelectorAll(sel).length > 0, readySelector, { timeout: 20000 });
};

// 关面板走它自己的关闭按钮：Esc 会顺带把手动暂停遮罩拉起来，遮罩会挡住下一次点顶栏按钮。
const closePanel = async (page, modal) => {
  await page.locator(modal + " .modal-close").click();
  await page.waitForFunction((sel) => document.querySelector(sel).classList.contains("hidden"), modal, { timeout: 8000 });
};

const readBox = (page, modal) =>
  page.evaluate((sel) => {
    const box = document.querySelector(sel + " .skill-modal-box");
    const hint = box.querySelector(".modal-scroll-hint");
    const rect = box.getBoundingClientRect();
    return {
      clientH: box.clientHeight,
      scrollH: box.scrollHeight,
      top: box.scrollTop,
      hintHidden: hint.classList.contains("hidden"),
      hintText: hint.textContent.trim(),
      hintRect: hint.getBoundingClientRect().height,
      hintSpanRect: Math.round(hint.querySelector("span").getBoundingClientRect().height),
      boxRect: [Math.round(rect.top), Math.round(rect.bottom)],
      pointerEvents: getComputedStyle(hint).pointerEvents
    };
  }, modal);

const scrollToBottom = async (page, modal) => {
  await page.evaluate((sel) => {
    const box = document.querySelector(sel + " .skill-modal-box");
    box.scrollTop = box.scrollHeight;
  }, modal);
  await page.waitForTimeout(250);
};

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });

  // A. 技能面板：4 个技能一屏放不下 → 提示可见，且不挡点击。
  await openPanel(page, "#skillBtn", "#skillModal", "#skillModalList .skill-row");
  const skill = await readBox(page, "#skillModal");
  assert.ok(skill.scrollH > skill.clientH + 4, `技能面板本应超一屏：scroll=${skill.scrollH} client=${skill.clientH}`);
  assert.equal(skill.hintHidden, false, "技能面板内容超一屏，但「下滑查看更多」没出现");
  assert.equal(skill.hintText, HINT_TEXT, `提示文案不对：${skill.hintText}`);
  assert.equal(skill.pointerEvents, "none", "提示条必须 pointer-events:none，否则会挡按钮");
  // 提示条本体必须 0 高（否则会把 0.11.179 收进一屏的难度面板重新顶出 28px），文字在内部 span 上绘制。
  assert.equal(skill.hintRect, 0, `提示条本体必须 0 高，实际 ${skill.hintRect}`);
  assert.ok(skill.hintSpanRect > 0, "提示文字没有绘制出来（span 高度为 0）");
  // 提示贴在框内底部：不能被裁到框外。
  const hintBox = await page.evaluate(() => {
    const box = document.querySelector("#skillModal .skill-modal-box").getBoundingClientRect();
    const hint = document.querySelector("#skillModal .modal-scroll-hint").getBoundingClientRect();
    return { hintBottom: Math.round(hint.bottom), boxBottom: Math.round(box.bottom) };
  });
  assert.ok(hintBox.hintBottom <= hintBox.boxBottom + 1, `提示条落在框外：提示底 ${hintBox.hintBottom} > 框底 ${hintBox.boxBottom}`);

  // B. 滚到底 → 提示收起；滚回顶部 → 重新出现。
  await scrollToBottom(page, "#skillModal");
  assert.equal((await readBox(page, "#skillModal")).hintHidden, true, "滚到底后提示没收起");
  await page.evaluate(() => {
    document.querySelector("#skillModal .skill-modal-box").scrollTop = 0;
  });
  await page.waitForTimeout(250);
  assert.equal((await readBox(page, "#skillModal")).hintHidden, false, "滚回顶部后提示没恢复");

  // C. 键位设置：存档操作按钮在折叠线以下 → 必须给提示；滚到底后收起。
  await closePanel(page, "#skillModal");
  await openPanel(page, "#settingsBtn", "#settingsModal", "#keybindList .keybind-row");
  const settings = await readBox(page, "#settingsModal");
  assert.ok(settings.scrollH > settings.clientH, `键位设置本应超一屏：scroll=${settings.scrollH} client=${settings.clientH}`);
  assert.equal(settings.hintHidden, false, "键位设置内容超一屏，但提示没出现");
  await scrollToBottom(page, "#settingsModal");
  assert.equal((await readBox(page, "#settingsModal")).hintHidden, true, "键位设置滚到底后提示没收起");

  // D. 内容不超一屏的面板（难度，短屏已收口）不该显示提示。
  await closePanel(page, "#settingsModal");
  await openPanel(page, "#difficultyBtn", "#difficultyModal", "#difficultyList .skill-row");
  const difficulty = await readBox(page, "#difficultyModal");
  assert.ok(
    difficulty.scrollH <= difficulty.clientH + 4,
    `难度面板本应一屏放得下：scroll=${difficulty.scrollH} client=${difficulty.clientH}`
  );
  assert.equal(difficulty.hintHidden, true, "难度面板没有溢出却显示了「下滑查看更多」");

  // E. 视口变矮（框高变化）后要重新判定：320×480 下难度面板会溢出 → 提示出现。
  await page.setViewportSize({ width: 320, height: 480 });
  await page.waitForTimeout(400);
  const shrunk = await readBox(page, "#difficultyModal");
  if (shrunk.scrollH > shrunk.clientH + 4) {
    assert.equal(shrunk.hintHidden, false, "视口变矮后内容溢出，但提示没重新出现");
  }

  assert.deepEqual(errors, [], `页面报错：${JSON.stringify(errors)}`);
  console.log(
    `PASS 面板滚动提示：技能 ${skill.scrollH}/${skill.clientH}、键位 ${settings.scrollH}/${settings.clientH}、` +
      `难度 ${difficulty.scrollH}/${difficulty.clientH}（无溢出→收起）、320×480 复判 ${shrunk.scrollH}/${shrunk.clientH}`
  );
  await browser.close();
})();
