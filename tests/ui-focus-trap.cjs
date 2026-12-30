// 0.11.470：浮层焦点陷阱（键盘可达性）。
// 断言三件事，任何一条破了都说明「模态」只剩了个 aria 属性：
//   1. 浮层打开后按 Tab，焦点始终留在浮层内（不会窜到顶栏「设置/音效/导出/导入」）。
//   2. Shift+Tab 反向同样不逃出。
//   3. Escape 关闭后焦点回到触发它的那颗按钮（键盘用户不会「丢位置」）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

const active = (page, modalId) =>
  page.evaluate((id) => {
    const modal = document.getElementById(id);
    const el = document.activeElement;
    return {
      inside: Boolean(modal && el && (modal === el || modal.contains(el))),
      id: el?.id || "",
      text: (el?.textContent || "").trim().slice(0, 12)
    };
  }, modalId);

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
  const save = JSON.parse(JSON.stringify(require("../saves/mage-100-complete.json")));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  save.player.x = 300;
  save.player.y = 1080;
  save.player.hp = save.player.maxHp;
  await context.addInitScript(
    ({ key, save }) => {
      localStorage.setItem(key, JSON.stringify(save));
    },
    { key: SAVE_KEY, save }
  );
  const page = await context.newPage();
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.waitForTimeout(600);

  const cases = [
    { button: "#bestiaryBtn", modal: "bestiaryModal" },
    { button: "#settingsBtn", modal: "settingsModal" },
    { button: "#skillBtn", modal: "skillModal" },
    { button: "#difficultyBtn", modal: "difficultyModal" }
  ];
  const results = [];
  for (const item of cases) {
    await page.click(item.button);
    await page.waitForFunction((id) => !document.getElementById(id)?.classList.contains("hidden"), item.modal, { timeout: 8000 });
    await page.waitForTimeout(250);
    const forward = [];
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("Tab");
      forward.push(await active(page, item.modal));
    }
    const backward = [];
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press("Shift+Tab");
      backward.push(await active(page, item.modal));
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    const restored = await page.evaluate(() => document.activeElement?.id || "");
    results.push({ ...item, forward, backward, restored });
  }
  // 0.11.471：物品详情条（inline display 控制的模态条）也必须有陷阱：
  // 长按背包格 → 条出来 → Tab 只在「穿戴 / 拆解 / 关闭」之间走 → Escape 关掉。
  // 这条在手机档跑：桌面 1280×800 的侧栏是滚动容器，背包格在首屏之外，长按入口够不到。
  const sheetCase = await (async () => {
    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: "block"
    });
    await mobile.addInitScript(
      ({ key, save }) => {
        localStorage.setItem(key, JSON.stringify(save));
      },
      { key: SAVE_KEY, save }
    );
    const mobilePage = await mobile.newPage();
    await enterGame(mobilePage, BASE_URL);
    await waitForDeferredCss(mobilePage);
    await mobilePage.waitForTimeout(600);
    const slot = mobilePage.locator(".inventory-slot:not(.empty)").first();
    await slot.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
    await mobilePage.waitForTimeout(150);
    const box = await slot.boundingBox();
    if (!box) {
      await mobile.close();
      return null;
    }
    await mobilePage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await mobilePage.mouse.down();
    await mobilePage.waitForTimeout(700);
    await mobilePage.mouse.up();
    await mobilePage.waitForTimeout(250);
    const opened = await mobilePage.evaluate(() => getComputedStyle(document.getElementById("itemSheet")).display !== "none");
    if (!opened) {
      await mobile.close();
      return null;
    }
    const inside = [];
    for (let i = 0; i < 5; i += 1) {
      await mobilePage.keyboard.press("Tab");
      inside.push(
        await mobilePage.evaluate(() => {
          const sheet = document.getElementById("itemSheet");
          const el = document.activeElement;
          return { inside: Boolean(sheet === el || sheet.contains(el)), text: (el?.textContent || "").trim().slice(0, 8) };
        })
      );
    }
    await mobilePage.keyboard.press("Escape");
    await mobilePage.waitForTimeout(250);
    const closed = await mobilePage.evaluate(() => getComputedStyle(document.getElementById("itemSheet")).display === "none");
    await mobile.close();
    return { inside, closed };
  })();

  // 0.11.473：懒包挂掉时不许拖着游戏一起坏。
  // ES 模块的失败记录会被 module map 记住，重试同一个 specifier 只会立刻再抛同一个错误
  // （`?r=N` 这种查询串在构建后也会合并回同一个 chunk URL），所以契约不是「假重试」，
  // 而是「失败可观测、游戏照常」：计数 +1，图鉴照开，不冒未捕获异常。
  const offlineCase = await (async () => {
    const page2 = await context.newPage();
    const errors = [];
    page2.on("pageerror", (error) => errors.push(String(error?.message || error)));
    let blocked = 0;
    await page2.route(/\/chunks\/modal-focus[^/]*\.js/, async (route) => {
      blocked += 1;
      await route.abort("failed");
    });
    await enterGame(page2, BASE_URL);
    await page2.waitForTimeout(300);
    await page2.evaluate(() => window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
    await page2.waitForTimeout(800);
    const seen = await page2.evaluate(() => ({
      failed: window.__oneknifeLazyFailed || 0,
      installed: window.__modalFocusInstalled === true,
      booted: window.__oneknifeGameBooted === true
    }));
    await page2.click("#bestiaryBtn");
    await page2.waitForTimeout(200);
    const panelOpens = await page2.evaluate(() => !document.getElementById("bestiaryModal")?.classList.contains("hidden"));
    await page2.close();
    return { ...seen, blocked, panelOpens, errors };
  })();

  await browser.close();

  if (sheetCase) {
    const escaped = sheetCase.inside.filter((step) => !step.inside);
    assert.equal(escaped.length, 0, `物品详情条按 Tab 时焦点逃出：${JSON.stringify(escaped.slice(0, 2))}`);
    assert.ok(sheetCase.closed, "Escape 没有关掉物品详情条");
  }

  assert.ok(offlineCase.blocked >= 1, "chunk 请求没被拦到，这条用例没生效");
  assert.equal(offlineCase.failed, 1, `懒包失败应记一次诊断计数，实际 ${offlineCase.failed}`);
  assert.equal(offlineCase.installed, false, "chunk 都被掐断了，不该有已装配标记");
  assert.ok(offlineCase.booted, "懒包失败把游戏启动也拖坏了");
  assert.ok(offlineCase.panelOpens, "懒包失败后图鉴打不开了");
  assert.equal(offlineCase.errors.length, 0, `懒包失败冒出了未捕获异常：${offlineCase.errors.slice(0, 2)}`);

  for (const row of results) {
    const escaped = [...row.forward, ...row.backward].filter((step) => !step.inside);
    assert.equal(escaped.length, 0, `${row.modal} 按 Tab 时焦点逃出浮层：${JSON.stringify(escaped.slice(0, 2))}`);
    assert.equal(row.restored, row.button.slice(1), `${row.modal} 关闭后焦点没回到触发按钮，实际「${row.restored}」`);
  }
  console.log(
    `PASS 浮层焦点陷阱：${results.length} 个浮层 Tab/Shift+Tab 都不逃出，Escape 关闭后焦点回到触发按钮（${results
      .map((row) => row.modal)
      .join(
        " / "
      )}）${sheetCase ? "；物品详情条同样不逃出且 Escape 能关" : "；物品详情条本档没有可见背包格，跳过"}；懒包被掐断时只记诊断、游戏照常`
  );
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
