// 0.8.45 暂停与画面缩放回归：暂停必须冻结战斗时间，设置面板打开即暂停，缩放生效。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    // 0.10.60：原 250ms 兼作等 deferred CSS；改等样式表规则、哨兵与两帧几何稳定。
    await waitForDeferredCss(page);

    // 锁定一只普通怪，记录它和玩家的状态，用于判断暂停期间是否真的冻结。
    const target = await page.evaluate(() => {
      const s = window.__ONEKNIFE_E2E__.modules.runtime.state;
      const entity = s.entities.find((item) => item.alive && !item.friendly && !item.npc && !item.boss);
      if (!entity) return null;
      s.player.x = entity.x - 120;
      s.player.y = entity.y;
      // 0.10.60：原 150ms 只为等画布布局与相机 meta；helper 已保证布局，
      // getCamera() 同步读 state.player，无需再固定等待。
      const canvas = document.querySelector("#gameCanvas").getBoundingClientRect();
      const meta = window.__ONEKNIFE_E2E__.meta();
      return {
        id: entity.id,
        x: canvas.x + (entity.x - meta.camera.x) * meta.viewScale,
        y: canvas.y + (entity.y - entity.radius * 1.8 - meta.camera.y) * meta.viewScale,
        hp: entity.hp,
        playerHp: s.player.hp
      };
    });
    assert.ok(target, "第 1 关没有可锁定的普通怪");
    await page.mouse.click(target.x, target.y);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot()?.player.targetId), target.id, "暂停前未能锁定目标");

    await page.locator("#pauseBtn").click();
    // 0.10.60：原 0ms 直接读 isVisible() 会抢在样式/状态切换前；改为等遮罩真正可见。
    await page.locator("#pauseOverlay").waitFor({ state: "visible", timeout: 5000 });
    const pausedMeta = await page.evaluate(() => window.__ONEKNIFE_E2E__.meta());
    assert.equal(pausedMeta.paused, true, "点暂停按钮后 meta.paused 应为 true");
    assert.equal(await page.locator("#pauseOverlay").isVisible(), true, "手动暂停应显示遮罩");

    const before = await page.evaluate((id) => {
      const s = window.__ONEKNIFE_E2E__.snapshot();
      const entity = s.entities.find((item) => item.id === id);
      return { enemyX: entity.x, enemyY: entity.y, enemyHp: entity.hp, playerHp: s.player.hp };
    }, target.id);
    await page.waitForTimeout(1500);
    const afterWait = await page.evaluate((id) => {
      const s = window.__ONEKNIFE_E2E__.snapshot();
      const entity = s.entities.find((item) => item.id === id);
      return { enemyX: entity.x, enemyY: entity.y, enemyHp: entity.hp, playerHp: s.player.hp };
    }, target.id);
    assert.deepEqual(afterWait, before, "暂停 1.5 秒期间敌人/血量发生变化，时间没有冻结");

    await page.keyboard.press("x");
    await page.waitForTimeout(250);
    const afterAttack = await page.evaluate((id) => {
      const entity = window.__ONEKNIFE_E2E__.snapshot()?.entities.find((item) => item.id === id);
      return entity.hp;
    }, target.id);
    assert.equal(afterAttack, before.enemyHp, "暂停期间按 X 仍然造成了伤害");

    await page.locator("#pauseOverlay").click();
    await page.waitForTimeout(120);
    assert.equal((await page.evaluate(() => window.__ONEKNIFE_E2E__.meta())).paused, false, "点击遮罩后未恢复游戏");

    // 设置面板打开即暂停，关闭恢复；缩放档位写入 meta。
    await page.locator("#settingsBtn").click();
    // 0.10.60：原 120ms 后直接读 paused/overlay；改为等状态切换与遮罩隐藏真正生效。
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === true, { timeout: 5000 });
    await page.locator("#pauseOverlay").waitFor({ state: "hidden", timeout: 5000 });
    assert.equal((await page.evaluate(() => window.__ONEKNIFE_E2E__.meta())).paused, true, "打开设置未暂停");
    assert.equal(await page.locator("#pauseOverlay").isVisible(), false, "设置触发的暂停不应显示遮罩");
    const baseScale = (await page.evaluate(() => window.__ONEKNIFE_E2E__.meta())).viewScale;
    await page.locator('[data-view-zoom="1.25"]').click();
    const zoomed = await page.evaluate(() => window.__ONEKNIFE_E2E__.meta());
    assert.equal(zoomed.viewZoom, 1.25, "125% 缩放未生效");
    assert.ok(Math.abs(zoomed.viewScale - baseScale * 1.25) < 0.01, `viewScale 未随缩放变化：${baseScale} → ${zoomed.viewScale}`);
    await page.locator("[data-close-settings]").click();
    await page.waitForTimeout(120);
    assert.equal((await page.evaluate(() => window.__ONEKNIFE_E2E__.meta())).paused, false, "关闭设置后未恢复游戏");

    // 0.11.45：技能升级 / 怪物图鉴这类“只读弹层”打开也必须暂停——玩家在翻列表时不能同时挨打。
    // 断言口径与上面的设置面板一致：meta.paused 为真、暂停遮罩不叠一层、世界真的冻结、关闭后恢复。
    const pausedNow = () => page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused);
    const freezeProbe = () =>
      page.evaluate(() => {
        const s = window.__ONEKNIFE_E2E__.snapshot();
        const entity = s.entities.find((item) => item.alive && !item.friendly && !item.npc);
        return { x: entity?.x, y: entity?.y, playerHp: s.player.hp };
      });

    await page.locator("#skillBtn").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === true, { timeout: 5000 });
    assert.equal(await page.locator("#skillModal").isVisible(), true, "技能面板未打开");
    await page.locator("#pauseOverlay").waitFor({ state: "hidden", timeout: 5000 });
    assert.equal(await page.locator("#pauseOverlay").isVisible(), false, "技能面板暂停不应再叠一层暂停遮罩");
    const panelBefore = await freezeProbe();
    await page.waitForTimeout(1200);
    assert.deepEqual(await freezeProbe(), panelBefore, "技能面板打开 1.2 秒期间世界仍在推进");
    await page.keyboard.press("k");
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === false, { timeout: 5000 });
    assert.equal(await page.locator("#skillModal").isVisible(), false, "暂停中的 K 键未能关闭技能面板");

    await page.locator("#skillBtn").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === true, { timeout: 5000 });
    await page.locator("#skillModal [data-close-modal]").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === false, { timeout: 5000 });

    await page.locator("#bestiaryBtn").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === true, { timeout: 5000 });
    assert.equal(await page.locator("#bestiaryModal").isVisible(), true, "图鉴未打开");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === false, { timeout: 5000 });
    assert.equal(await page.locator("#bestiaryModal").isVisible(), false, "Esc 未关闭图鉴");
    await page.locator("#bestiaryBtn").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === true, { timeout: 5000 });
    await page.locator("#bestiaryModal [data-close-bestiary]").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === false, { timeout: 5000 });

    // 手动暂停期间开面板、关面板，不能把玩家自己的暂停解掉（reason 守卫）。
    await page.locator("#pauseBtn").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === true, { timeout: 5000 });
    await page.keyboard.press("k");
    await page.waitForFunction(() => !document.querySelector("#skillModal").classList.contains("hidden"), { timeout: 5000 });
    await page.locator("#skillModal [data-close-modal]").click();
    await page.waitForTimeout(120);
    assert.equal(await pausedNow(), true, "手动暂停中开关技能面板不应解除暂停");
    assert.equal(await page.locator("#pauseOverlay").isVisible(), true, "手动暂停的遮罩应重新露出");
    await page.locator("#pauseOverlay").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === false, { timeout: 5000 });

    // 0.11.568：手动暂停中开设置再关，设置只能回收自己接管的暂停，不能替玩家继续。
    await page.locator("#pauseBtn").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === true, { timeout: 5000 });
    await page.locator("#settingsBtn").click();
    await page.locator("#settingsModal").waitFor({ state: "visible", timeout: 5000 });
    assert.equal(await pausedNow(), true, "手动暂停中打开设置不应解除暂停");
    await page.locator("[data-close-settings]").click();
    await page.locator("#settingsModal").waitFor({ state: "hidden", timeout: 5000 });
    await page.waitForTimeout(120);
    assert.equal(await pausedNow(), true, "手动暂停中关设置把手动暂停解掉了");
    assert.equal(await page.locator("#pauseOverlay").isVisible(), true, "关设置后手动暂停遮罩应重新露出");
    // 用设置快捷键（O）关闭同一面板，走 toggle 分支也必须保持原暂停。
    await page.locator("#settingsBtn").click();
    await page.locator("#settingsModal").waitFor({ state: "visible", timeout: 5000 });
    await page.keyboard.press("o");
    await page.locator("#settingsModal").waitFor({ state: "hidden", timeout: 5000 });
    await page.waitForTimeout(120);
    assert.equal(await pausedNow(), true, "手动暂停中按 O 关了设置，不应解冻世界");
    assert.equal(await page.locator("#pauseOverlay").isVisible(), true, "按 O 关设置后手动暂停遮罩应重新露出");
    await page.locator("#pauseOverlay").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === false, { timeout: 5000 });

    // 切后台自动暂停（reason=background）同样不能被设置面板接管后误解冻。
    await page.evaluate(() => {
      let hidden = true;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event("visibilitychange"));
      window.__knifeTestHidden = (value) => {
        hidden = value;
        document.dispatchEvent(new Event("visibilitychange"));
      };
    });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === true, { timeout: 5000 });
    await page.evaluate(() => window.__knifeTestHidden(false));
    await page.locator("#settingsBtn").click();
    await page.locator("#settingsModal").waitFor({ state: "visible", timeout: 5000 });
    await page.locator("[data-close-settings]").click();
    await page.locator("#settingsModal").waitFor({ state: "hidden", timeout: 5000 });
    await page.waitForTimeout(120);
    assert.equal(await pausedNow(), true, "后台自动暂停中关设置把世界解冻了");
    assert.equal(await page.locator("#pauseOverlay").isVisible(), true, "后台暂停遮罩不应被设置关掉");
    await page.locator("#pauseOverlay").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.meta().paused === false, { timeout: 5000 });

    assert.deepEqual(errors, [], "暂停测试期间页面异常");
    process.stdout.write("UI pause + view zoom: PASS\n");
  } finally {
    await context.close();
    await browser.close();
  }
})();
