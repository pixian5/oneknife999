// 0.11.167 回归：重铸词缀锁定芯片在触屏上的可点性。
//
// 背景：芯片原来是 10px 字 + 1px 内边距，实测 54×18 / 57×18；而锁定会把重铸报价抬到 ×1.8，
// 手指点偏就是白花钱。触屏（pointer: coarse）改成 44px 高的可点块。
// 本用例验：
//   A. 触屏：两枚可锁芯片各自 ≥44px、互不重叠、也不压「重铸」按钮；点一下锁定生效（报价变 ×1.8），再点解锁；
//   B. 桌面：芯片保持紧凑（< 28px 高），证明规则只作用在 coarse 指针上。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 站到首图城镇中心并把一件双词缀武器穿上（重铸行只渲染已穿戴装备）。
async function prepareShop(page) {
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  const entry = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog()))[0];
  await page.evaluate((payload) => window.__ONEKNIFE_E2E__.testApi.loadMap(payload.id, payload.x, payload.y, true), {
    id: entry.id,
    x: entry.safePoint.x,
    y: entry.safePoint.y
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const state = api.testApi.state();
    state.player.gold = 9999;
    state.player.marks = 0;
    state.reforgeLocks = {};
    state.player.equipment = {
      weapon: {
        id: "e2e-chip-blade",
        slot: "weapon",
        name: "试刃",
        quality: "purple",
        power: 100,
        value: 100,
        enhance: 0,
        affixes: [
          { label: "攻击", value: 12, percent: false },
          { label: "暴击", value: 5, percent: true }
        ]
      }
    };
    api.testApi.renderAll();
  });
  await page.keyboard.press("f");
  await page.waitForFunction(
    () => {
      const card = document.querySelector("#shopCard");
      return Boolean(card) && !card.classList.contains("hidden") && document.querySelectorAll("#shopReforge .affix-chip").length >= 2;
    },
    null,
    { timeout: 15000 }
  );
}

const chipInfo = (page) =>
  page.evaluate(() => {
    const chips = [...document.querySelectorAll("#shopReforge .affix-chip")];
    const button = document.querySelector("#shopReforge [data-reforge]");
    const box = (node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x, y: rect.y, w: rect.width, h: rect.height, top: rect.top, right: rect.right, bottom: rect.bottom };
    };
    const rects = chips.map(box);
    const overlaps = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        if (!(a.right <= b.x || a.x >= b.right || a.bottom <= b.y || a.y >= b.bottom)) overlaps.push([i, j]);
      }
    }
    return {
      chips: chips.map((chip, index) => ({
        text: chip.textContent.trim(),
        lockable: chip.hasAttribute("data-reforge-lock"),
        ...rects[index]
      })),
      overlaps,
      button: button ? box(button) : null,
      buttonText: (button?.textContent || "").trim(),
      locks: JSON.parse(JSON.stringify(window.__ONEKNIFE_E2E__.testApi.state().reforgeLocks || {}))
    };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());

  // ---------- A：触屏 ----------
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await prepareShop(page);

    const before = await chipInfo(page);
    assert.equal(before.chips.length, 2, `重铸行词缀芯片数量不对：${before.chips.length}`);
    for (const chip of before.chips) {
      assert.equal(chip.lockable, true, `「${chip.text}」不是可点芯片（只有 1 条词缀时才该是 static）`);
      assert.ok(chip.h >= 44, `芯片「${chip.text}」高度只有 ${Math.round(chip.h)}px，触屏点不准（要 ≥44）`);
      assert.ok(chip.w >= 44, `芯片「${chip.text}」宽度只有 ${Math.round(chip.w)}px（要 ≥44）`);
    }
    assert.deepEqual(before.overlaps, [], "词缀芯片互相重叠，会点错词缀");
    if (before.button) {
      const hit = before.chips.some(
        (chip) =>
          !(
            chip.right <= before.button.x ||
            chip.x >= before.button.right ||
            chip.bottom <= before.button.y ||
            chip.y >= before.button.bottom
          )
      );
      assert.equal(hit, false, "词缀芯片压在「重铸」按钮上，误触会花掉金币");
    }

    // 点第一枚：锁定生效 → 报价出现 🔒 / ×1.8 标记
    await page.locator("#shopReforge .affix-chip[data-reforge-lock]").first().click();
    await page.waitForFunction(() => Object.keys(window.__ONEKNIFE_E2E__.testApi.state().reforgeLocks || {}).length === 1, null, {
      timeout: 5000
    });
    const locked = await chipInfo(page);
    assert.equal(locked.locks.weapon, 0, `点第一枚芯片没锁定第一条词缀：${JSON.stringify(locked.locks)}`);
    assert.match(locked.buttonText, /🔒/, `锁定后重铸按钮没有锁定标记：${locked.buttonText}`);

    // 再点同一枚：解锁
    await page.locator("#shopReforge .affix-chip[data-reforge-lock]").first().click();
    await page.waitForFunction(() => Object.keys(window.__ONEKNIFE_E2E__.testApi.state().reforgeLocks || {}).length === 0, null, {
      timeout: 5000
    });
    const unlocked = await chipInfo(page);
    assert.deepEqual(unlocked.locks, {}, "再点一次没有解锁");
    assert.doesNotMatch(unlocked.buttonText, /🔒/, `解锁后重铸按钮仍有锁定标记：${unlocked.buttonText}`);

    assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
    console.log(
      `[reforge-lock] A OK：触屏芯片 ${before.chips.map((chip) => `${Math.round(chip.w)}×${Math.round(chip.h)}`).join(" / ")}，点一下锁定 / 再点解锁，报价标记跟随`
    );
    await context.close();
  }

  // ---------- C：320 窄屏，芯片不能钻到「重铸」按钮底下 ----------
  // 0.11.169：320 宽时重铸行内宽只有 176px（88px 芯片 + 74px 按钮 + 间距放不下），
  // 原布局里芯片从 <small> 溢出、右缘压按钮 6px。触屏下改成整行换行，按钮独占一行。
  {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await prepareShop(page);
    const narrow = await chipInfo(page);
    assert.equal(narrow.chips.length, 2, `320 宽芯片数量不对：${narrow.chips.length}`);
    for (const chip of narrow.chips) {
      assert.ok(chip.h >= 44, `320 宽芯片「${chip.text}」高度 ${Math.round(chip.h)}px < 44`);
      assert.ok(chip.w >= 44, `320 宽芯片「${chip.text}」宽度 ${Math.round(chip.w)}px < 44`);
    }
    assert.deepEqual(narrow.overlaps, [], "320 宽词缀芯片互相重叠");
    assert.ok(narrow.button, "320 宽没找到「重铸」按钮");
    assert.ok(narrow.button.h >= 44, `320 宽「重铸」按钮高度 ${Math.round(narrow.button.h)}px < 44`);
    for (const chip of narrow.chips) {
      const hit =
        chip.right > narrow.button.x && chip.x < narrow.button.right && chip.bottom > narrow.button.y && chip.y < narrow.button.bottom;
      assert.equal(
        hit,
        false,
        `320 宽芯片「${chip.text}」压住「重铸」按钮（右缘 ${Math.round(chip.right)} / 按钮左缘 ${Math.round(narrow.button.x)}）`
      );
    }
    // 点最上面那枚芯片仍能锁定，证明它没被按钮盖掉一条边。
    await page.locator("#shopReforge .affix-chip[data-reforge-lock]").last().click();
    await page.waitForFunction(() => Object.keys(window.__ONEKNIFE_E2E__.testApi.state().reforgeLocks || {}).length === 1, null, {
      timeout: 5000
    });
    console.log(
      `[reforge-lock] C OK：320 宽芯片 ${narrow.chips.map((chip) => `${Math.round(chip.w)}×${Math.round(chip.h)}`).join(" / ")}，重铸按钮 ${Math.round(narrow.button.w)}×${Math.round(narrow.button.h)} 独占一行，点芯片能锁定`
    );
    await context.close();
  }

  // ---------- B：桌面保持紧凑 ----------
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await prepareShop(page);
    const desktop = await chipInfo(page);
    for (const chip of desktop.chips) {
      assert.ok(chip.h < 28, `桌面端芯片被撑到 ${Math.round(chip.h)}px 高（应保持紧凑，规则只给 coarse 指针）`);
    }
    console.log(
      `[reforge-lock] B OK：桌面芯片 ${desktop.chips.map((chip) => `${Math.round(chip.w)}×${Math.round(chip.h)}`).join(" / ")}（紧凑不变）`
    );
    await context.close();
  }

  await browser.close();
  console.log(JSON.stringify({ ok: true }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
