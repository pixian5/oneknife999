// 0.11.571 回归：城镇商店开着时，桌面侧栏仍可长按背包开详情条并滚到「重铸」按钮。
// 重铸会改穿戴武器的词缀与三围，条上的「比当前穿戴 ±N / 装备后攻击→攻击」必须跟着刷新，
// 不能继续显示重铸前的旧数；同时关条后世界仍应停在商店暂停，关店才解冻。
//
// 本用例验（1280×800 桌面）：
//   A. F 开店：paused=true、商店卡可见、暂停遮罩隐藏；
//   B. 长按背包装备开条：条 flex、商店仍开着、paused=true；
//   C. 侧栏滚到重铸按钮并真实命中后点击：扣金币与卷轴、词缀改写、条保持打开且暂停；
//   D. 条上的比较与三围预览随重铸更新，且与关条重开后的文本逐字一致；
//   E. 关条后商店暂停不掉（仍 paused=true），按 F 关店后解冻。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 进首图城镇安全点并种一把双词缀穿戴武器 + 一件更高战力背包装备。
async function enterTown(page) {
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
    const api = window.__ONEKNIFE_E2E__.testApi;
    const st = api.state();
    st.player.gold = 50000;
    st.player.reforgeScroll = 9;
    st.player.level = 1;
    st.abyssFloor = 0;
    st.reforgeLocks = {};
    st.player.equipment = {
      ...(st.player.equipment || {}),
      weapon: {
        id: "e2e-eq-blade",
        slot: "weapon",
        name: "身上长剑",
        quality: "blue",
        power: 100,
        value: 100,
        enhance: 0,
        affixes: [
          { group: "主属性", key: "attack", label: "攻击", value: 5, percent: false },
          { group: "生存", key: "hp", label: "生命", value: 10, percent: false }
        ]
      }
    };
    st.inventory = [
      {
        id: "e2e-sheet-blade",
        slot: "weapon",
        name: "灰烬试刃",
        quality: "blue",
        power: 150,
        desc: "e2e 详情件"
      }
    ];
    api.renderAll();
  });
}

const sheetState = (page) =>
  page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const sheet = document.getElementById("itemSheet");
    const card = document.getElementById("shopCard");
    const weapon = st.player.equipment?.weapon;
    return {
      paused: api.meta().paused,
      shopOpen: Boolean(st.shopOpen),
      cardHidden: Boolean(card?.classList.contains("hidden")),
      sheetDisplay: getComputedStyle(sheet).display,
      sheetOpenClass: document.body.classList.contains("sheet-open"),
      meta: document.getElementById("itemSheetMeta")?.textContent || "",
      desc: document.getElementById("itemSheetDesc")?.textContent || "",
      overlayHidden: Boolean(document.getElementById("pauseOverlay")?.classList.contains("hidden")),
      gold: st.player.gold,
      scrolls: st.player.reforgeScroll,
      affixes: (weapon?.affixes || []).map((affix) => `${affix.label}+${affix.value}${affix.percent ? "%" : ""}`)
    };
  });

// 侧栏是自身滚动容器，滚到背包格后用真实鼠标长按开条（560ms > 480ms 阈值）。
async function openSheetByLongPress(page) {
  await page.evaluate(() => {
    const side = document.querySelector(".side-panel");
    const grid = document.getElementById("inventoryGrid");
    side.scrollTop = side.scrollTop + grid.getBoundingClientRect().top - 300;
  });
  await page.waitForTimeout(150);
  const box = await page.locator("#inventoryGrid [data-item-index]").first().boundingBox();
  assert.ok(box, "背包格应可见");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(560);
  await page.mouse.up();
  await page.waitForFunction(() => getComputedStyle(document.getElementById("itemSheet")).display === "flex", null, {
    timeout: 5000
  });
  await page.waitForTimeout(120);
}

// 侧栏滚到重铸按钮并确认 elementFromPoint 真能命中（不是被详情条盖住）。
async function scrollToReforge(page) {
  await page.locator('[data-reforge="weapon"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  return page.evaluate(() => {
    const button = document.querySelector('[data-reforge="weapon"]');
    if (!button) return { exists: false };
    const rect = button.getBoundingClientRect();
    const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return {
      exists: true,
      hit: Boolean(top?.closest("[data-reforge]")),
      rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) }
    };
  });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await enterTown(page);

    // A. 开店暂停
    await page.keyboard.press("f");
    await page.waitForFunction(() => !document.getElementById("shopCard").classList.contains("hidden"), null, {
      timeout: 15000
    });
    await page.waitForTimeout(200);
    const shop = await sheetState(page);
    assert.equal(shop.paused, true, "A1：开店后世界应暂停");
    assert.equal(shop.shopOpen, true, "A2：商店应处于打开状态");
    assert.equal(shop.overlayHidden, true, "A3：商店浮层打开时不该弹暂停遮罩");

    // B. 商店开着时长按背包开详情条
    await openSheetByLongPress(page);
    const before = await sheetState(page);
    assert.equal(before.sheetDisplay, "flex", "B1：长按后应弹出详情条");
    assert.equal(before.sheetOpenClass, true, "B2：body.sheet-open 应生效");
    assert.equal(before.shopOpen, true, "B3：开条不应把商店顺手关掉");
    assert.equal(before.cardHidden, false, "B4：商店卡仍应可见");
    assert.equal(before.paused, true, "B5：详情条叠在商店上仍应保持暂停");
    assert.match(before.meta, /比当前穿戴 \+45/, "B6：初始比较文字应为 +50");
    assert.match(before.desc, /攻击 132→172/, "B7：初始三围预览应与穿戴词缀一致");

    // C. 侧栏滚到重铸按钮 → 真实点击
    const reach = await scrollToReforge(page);
    assert.equal(reach.exists, true, "C1：重铸按钮应存在");
    assert.equal(reach.hit, true, `C1b：重铸按钮应被 elementFromPoint 命中，实际 ${JSON.stringify(reach.rect)}`);
    // 固定随机序列让第一条词缀（攻击+5）必换成防御+1，避免随机结果碰巧相同。
    await page.evaluate(() => {
      window.__e2eOrigRandom = Math.random;
      const queue = [0.01, 0.5, 0.5];
      Math.random = () => (queue.length ? queue.shift() : window.__e2eOrigRandom());
    });
    await page.locator('[data-reforge="weapon"]').click();
    await page.waitForFunction(
      () => {
        const st = window.__ONEKNIFE_E2E__.testApi.state();
        const affix = st.player.equipment?.weapon?.affixes?.[0];
        return st.player.gold === 49760 && st.player.reforgeScroll === 8 && affix?.label === "防御";
      },
      null,
      { timeout: 5000 }
    );
    await page.evaluate(() => {
      Math.random = window.__e2eOrigRandom;
      delete window.__e2eOrigRandom;
    });
    await page.waitForFunction((oldMeta) => document.getElementById("itemSheetMeta")?.textContent !== oldMeta, before.meta, {
      timeout: 5000
    });
    const after = await sheetState(page);
    assert.deepEqual(after.affixes, ["防御+1", "生命+10"], "C2：重铸应扣 240 金 / 1 卷并把攻击词缀换为防御+1");
    assert.equal(after.sheetDisplay, "flex", "C3：重铸后详情条应保持打开");
    assert.equal(after.sheetOpenClass, true, "C4：重铸后 body.sheet-open 应保留");
    assert.equal(after.paused, true, "C5：重铸后世界仍应暂停");
    assert.equal(after.shopOpen, true, "C6：重铸不应关店");
    assert.notEqual(after.meta, before.meta, "D1：详情条比较文字应随重铸更新");
    assert.notEqual(after.desc, before.desc, "D2：详情条三围预览应随重铸更新");

    // D. 关条再重开对照：条上文字应与最新状态逐字一致
    await page.locator("#itemSheetClose").click();
    await page.waitForFunction(() => getComputedStyle(document.getElementById("itemSheet")).display === "none", null, {
      timeout: 5000
    });
    const closed = await sheetState(page);
    assert.equal(closed.paused, true, "E1：关掉详情条后商店暂停应接管，世界不能解冻");
    assert.equal(closed.shopOpen, true, "E2：关条不应关店");
    await page.waitForTimeout(750);
    await openSheetByLongPress(page);
    const reopened = await sheetState(page);
    assert.equal(after.meta, reopened.meta, "D3：重铸后条上比较文字应与重新打开后的完全一致");
    assert.equal(after.desc, reopened.desc, "D4：重铸后条上三围预览应与重新打开后的完全一致");

    // E. 关条后按 F 关店解冻
    await page.locator("#itemSheetClose").click();
    await page.waitForFunction(() => getComputedStyle(document.getElementById("itemSheet")).display === "none", null, {
      timeout: 5000
    });
    await page.keyboard.press("f");
    await page.waitForFunction(() => !window.__ONEKNIFE_E2E__.testApi.state().shopOpen, null, { timeout: 5000 });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.meta().paused === false, null, { timeout: 5000 });
    const done = await sheetState(page);
    assert.equal(done.paused, false, "E3：关店后世界应解冻");
    assert.deepEqual(errors, [], `页面不应抛错：${errors.join(" | ")}`);

    console.log(
      `PASS ui-shop-sheet-reforge B=${before.meta} → ${after.meta} | ${before.desc} → ${after.desc} | 金 50000→${after.gold} 卷 9→${after.scrolls}`
    );
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
