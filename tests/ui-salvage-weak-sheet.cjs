// 0.11.307 回归：批量「拆弱」不能把详情条留在屏幕上。
// 背景（0.11.306 线上手测抓到的真缺陷）：长按打开某件更弱装备的详情条后，点「拆弱」两下真拆，
// 那件装备已经不在了，但详情条还写着它的名字与「有效战力 30」，里面的「穿戴/拆解」全都点不动，
// 而且世界一直停在暂停态——玩家必须自己找到关闭按钮才能继续。
// 本用例锁三条契约：① 真拆之后详情条必须关掉（不是隐形，是 display 回 none）；② 世界不再暂停；
// ③ 详情条里那件装备确实已进材料、金币到手（证明「关了条」不是因为根本没拆）。
// 0.11.570 追加 D 段（桌面格内单件「拆」也要先收条）与 E 段（详情条开着强化穿戴装备后，
// 条里的「比当前穿戴 / 装备后」必须按强化后的新数重绘，不能停在旧值）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const seed = () => {
  const st = window.__ONEKNIFE_E2E__.testApi.state();
  st.player.gold = 100;
  st.player.equipment = {
    weapon: { id: "w-equipped", name: "身上长剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 60, desc: "测试" }
  };
  st.inventory = [{ id: "i-weak-sword", name: "更弱的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 30, desc: "测试" }];
  window.__ONEKNIFE_E2E__.testApi.renderAll();
};

// 详情条只由「长按 480ms」触发（短按=穿戴），桌面与触屏都走 pointerdown 长按。
// 0.11.500：并行跑时 mouse.down 可能落在重排前的旧位置，长按计时器没被触发 → 详情条永远不弹，
// 15s 超时把假红当缺陷。改成「最多 3 次重取实时坐标再按，每次看详情条出没出来」（与 ui-item-sheet 同一做法）。
const longPress = async (page, locator, until) => {
  const attempts = until ? 3 : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    // 背包在 1280×900 下位于折叠线以下（实测格子 y≈1043），不先滚进来鼠标事件打不到。
    await locator.scrollIntoViewIfNeeded();
    await page.waitForTimeout(120);
    const box = await locator.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(620);
    await page.mouse.up();
    if (!until) return;
    const shown = await page
      .waitForFunction(until, null, { timeout: 6000 })
      .then(() => true)
      .catch(() => false);
    if (shown) return;
  }
};

const sheetState = (page) =>
  page.evaluate(() => {
    const sheet = document.querySelector("#itemSheet");
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return {
      display: sheet ? sheet.style.display : null,
      openClass: document.body.classList.contains("sheet-open"),
      title: document.querySelector("#itemSheetName")?.textContent?.trim() || null,
      paused: !!window.__ONEKNIFE_E2E__.meta?.().paused,
      names: st.inventory.map((item) => item.name),
      gold: st.player.gold
    };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const errors = [];
  try {
    // A 段：桌面路径——先把详情条打开，再 arm + confirm 批量拆。
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForFunction(() => !document.body.classList.contains("class-revealing"), null, { timeout: 15000 });
    await ensureDeferredCss(page);
    await page.evaluate(seed);

    await longPress(
      page,
      page.locator("#inventoryGrid .inventory-slot").first(),
      () => document.querySelector("#itemSheet")?.style.display === "flex"
    );
    await page.waitForFunction(() => document.querySelector("#itemSheet")?.style.display === "flex", null, { timeout: 15000 });
    // 长按会压制 700ms 的网格点击，等过去再点工具行按钮。
    await page.waitForTimeout(800);
    const opened = await sheetState(page);
    assert.equal(opened.title, "更弱的剑", "A1 详情条应显示那件更弱装备");
    assert.equal(opened.paused, true, "A2 详情条打开时世界应暂停");

    await page.locator("#inventoryGrid .salvage-weak").click();
    await page.waitForFunction(() => document.querySelector("#inventoryGrid .salvage-weak")?.classList.contains("confirming"), null, {
      timeout: 15000
    });
    const armed = await sheetState(page);
    assert.equal(armed.names.includes("更弱的剑"), true, "A3 第一次点击只是武装，不能拆");

    await page.locator("#inventoryGrid .salvage-weak").click();
    await page.waitForFunction(() => document.querySelector("#itemSheet")?.style.display !== "flex", null, { timeout: 15000 });
    // 批量拆走商店懒包，是异步的：条先关、件后消失。只等条会读到「还没拆」的中间态。
    await page.waitForFunction(() => !window.__ONEKNIFE_E2E__.testApi.state().inventory.some((item) => item.id === "i-weak-sword"), null, {
      timeout: 15000
    });
    const after = await sheetState(page);
    assert.equal(after.display, "none", "A4 拆完详情条必须真的关掉");
    assert.equal(after.openClass, false, "A5 body 不能还挂着 sheet-open");
    assert.equal(after.paused, false, "A6 关条后世界不能再暂停");
    assert.equal(after.names.includes("更弱的剑"), false, "A7 那件装备应已拆掉");
    assert.equal(after.names.includes("黑铁矿石"), true, "A8 拆解奖励应进背包");
    assert.ok(after.gold > 100, "A9 拆解应给金币");

    // B 段：详情条里那件没有被批量拆到时，同样不该留一张写着它的条（行为一致，不看件）。
    await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.player.equipment = {
        weapon: { id: "w-equipped", name: "身上长剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 60, desc: "测试" }
      };
      st.inventory = [
        { id: "i-strong", name: "更强的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 90, desc: "测试" },
        { id: "i-weak-sword", name: "更弱的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 30, desc: "测试" }
      ];
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await longPress(
      page,
      page.locator("#inventoryGrid .inventory-slot").first(),
      () => document.querySelector("#itemSheet")?.style.display === "flex"
    );
    await page.waitForFunction(() => document.querySelector("#itemSheet")?.style.display === "flex", null, { timeout: 15000 });
    await page.waitForTimeout(800);
    await page.locator("#inventoryGrid .salvage-weak").click();
    await page.locator("#inventoryGrid .salvage-weak").click();
    await page.waitForFunction(() => document.querySelector("#itemSheet")?.style.display !== "flex", null, { timeout: 15000 });
    await page.waitForFunction(() => !window.__ONEKNIFE_E2E__.testApi.state().inventory.some((item) => item.id === "i-weak-sword"), null, {
      timeout: 15000
    });
    const b = await sheetState(page);
    assert.equal(b.paused, false, "B1 世界应恢复");
    assert.deepEqual(
      b.names.filter((name) => name !== "黑铁矿石"),
      ["更强的剑"],
      "B2 只该拆掉那件更弱的"
    );

    // D 段（0.11.570）：桌面侧栏单件「拆」——详情条开着时拆掉条里那件，也必须先收条并解冻。
    await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.player.gold = 100;
      st.player.equipment = {
        weapon: { id: "w-equipped", name: "身上长剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 60, desc: "测试" }
      };
      st.inventory = [
        { id: "i-single-sword", name: "待拆长剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 90, desc: "测试" }
      ];
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await longPress(
      page,
      page.locator("#inventoryGrid .inventory-slot").first(),
      () => document.querySelector("#itemSheet")?.style.display === "flex"
    );
    await page.waitForFunction(() => document.querySelector("#itemSheet")?.style.display === "flex", null, { timeout: 15000 });
    await page.waitForTimeout(800);
    const dOpened = await sheetState(page);
    assert.equal(dOpened.title, "待拆长剑", "D1 详情条应显示待拆装备");
    assert.equal(dOpened.paused, true, "D2 详情条打开时世界应暂停");
    const singleSalvage = page.locator('[data-salvage-id="i-single-sword"]');
    await singleSalvage.click();
    await page.waitForFunction(() => document.querySelector('[data-salvage-id="i-single-sword"]')?.classList.contains("confirming"), null, {
      timeout: 15000
    });
    assert.equal((await sheetState(page)).names.includes("待拆长剑"), true, "D3 第一次点击只是武装，不能拆");
    await singleSalvage.click();
    await page.waitForFunction(() => document.querySelector("#itemSheet")?.style.display !== "flex", null, { timeout: 15000 });
    await page.waitForFunction(
      () => !window.__ONEKNIFE_E2E__.testApi.state().inventory.some((item) => item.id === "i-single-sword"),
      null,
      {
        timeout: 15000
      }
    );
    const dAfter = await sheetState(page);
    assert.equal(dAfter.display, "none", "D4 单件拆完详情条必须真的关掉");
    assert.equal(dAfter.openClass, false, "D5 body 不能还挂着 sheet-open");
    assert.equal(dAfter.paused, false, "D6 关条后世界不能再暂停");
    assert.equal(dAfter.names.includes("待拆长剑"), false, "D7 那件装备应已拆掉");
    assert.equal(dAfter.names.includes("黑铁矿石"), true, "D8 拆解奖励应进背包");
    assert.ok(dAfter.gold > 100, "D9 拆解应给金币");

    // E 段（0.11.570）：详情条开着时强化已穿戴装备——懒包强化落地后条里的对比/预览要一起刷新。
    await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.player.gold = 1000;
      st.player.equipment = {
        weapon: { id: "w-equipped", name: "身上长剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 60, desc: "测试" }
      };
      st.inventory = [{ id: "i-strong", name: "更强的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 90, desc: "测试" }];
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await longPress(
      page,
      page.locator("#inventoryGrid .inventory-slot").first(),
      () => document.querySelector("#itemSheet")?.style.display === "flex"
    );
    await page.waitForFunction(() => document.querySelector("#itemSheet")?.style.display === "flex", null, { timeout: 15000 });
    await page.waitForTimeout(800);
    const eBefore = await page.evaluate(() => ({
      meta: document.querySelector("#itemSheetMeta")?.textContent || "",
      desc: document.querySelector("#itemSheetDesc")?.textContent || "",
      paid: window.__ONEKNIFE_E2E__.testApi.state().player.gold
    }));
    assert.ok(eBefore.meta.includes("比当前穿戴 +"), "E1 强化前详情条应显示强化前对比");
    const weaponSlot = page.locator('[data-equip-slot="weapon"]');
    await weaponSlot.click();
    await page.waitForFunction(() => document.querySelector('[data-equip-slot="weapon"]')?.classList.contains("confirming"), null, {
      timeout: 15000
    });
    await weaponSlot.click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().player.equipment.weapon?.enhance === 1, null, {
      timeout: 15000
    });
    await page.waitForFunction((prev) => document.querySelector("#itemSheetMeta")?.textContent !== prev, eBefore.meta, { timeout: 15000 });
    const eAfter = await page.evaluate(() => ({
      meta: document.querySelector("#itemSheetMeta")?.textContent || "",
      desc: document.querySelector("#itemSheetDesc")?.textContent || "",
      display: document.querySelector("#itemSheet")?.style.display,
      openClass: document.body.classList.contains("sheet-open"),
      paused: !!window.__ONEKNIFE_E2E__.meta?.().paused,
      gold: window.__ONEKNIFE_E2E__.testApi.state().player.gold
    }));
    assert.ok(eAfter.gold < eBefore.paid, "E2 强化应扣金币");
    assert.equal(eAfter.display, "flex", "E3 强化后详情条应保持打开");
    assert.equal(eAfter.openClass, true, "E4 body 应仍挂 sheet-open");
    assert.equal(eAfter.paused, true, "E5 详情条仍开时世界应保持暂停");
    assert.notEqual(eAfter.meta, eBefore.meta, "E6 强化后「比当前穿戴」必须刷新");
    // 关条再重开，拿全新渲染结果与刷新后的条逐字对比，证明显示的是强化后的新数而不是任意变化。
    await page.locator("#itemSheetClose").click();
    await longPress(
      page,
      page.locator("#inventoryGrid .inventory-slot").first(),
      () => document.querySelector("#itemSheet")?.style.display === "flex"
    );
    await page.waitForFunction(() => document.querySelector("#itemSheet")?.style.display === "flex", null, { timeout: 15000 });
    const eReopen = await page.evaluate(() => ({
      meta: document.querySelector("#itemSheetMeta")?.textContent || "",
      desc: document.querySelector("#itemSheetDesc")?.textContent || ""
    }));
    assert.equal(eAfter.meta, eReopen.meta, "E7 刷新后的对比数值应与重新打开一致");
    assert.equal(eAfter.desc, eReopen.desc, "E8 刷新后的三围预览应与重新打开一致");
    await page.locator("#itemSheetClose").click();

    // C 段：触屏同路径（长按开条 → 两下拆弱）。
    const touch = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
    touch.on("pageerror", (error) => errors.push(error.message));
    await touch.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await touch.locator('[data-class="warrior"]').tap();
    await touch.waitForFunction(() => !document.body.classList.contains("class-revealing"), null, { timeout: 15000 });
    await ensureDeferredCss(touch);
    await touch.evaluate(seed);
    // 长按判定只用 clientX/Y 判「有没有移动」与 dataset.itemIndex 认件，不需要真命中；
    // 而 boundingBox() 在格子落到折叠线以下时会返回 null（本轮套件串跑就是这样红的）。
    // 所以坐标在页面内算（先 scrollIntoView 居中），再对目标格直接派发 pointer 事件。
    const firePointer = (type) =>
      touch.evaluate((eventType) => {
        const slot = document.querySelector("#inventoryGrid .inventory-slot");
        if (!slot) return false;
        slot.scrollIntoView({ block: "center" });
        const rect = slot.getBoundingClientRect();
        slot.dispatchEvent(
          new PointerEvent(eventType, {
            bubbles: true,
            clientX: rect.x + rect.width / 2,
            clientY: rect.y + rect.height / 2,
            pointerType: "touch"
          })
        );
        return true;
      }, type);
    // 0.11.316：套件串跑时（2 核机 + 新建 390×844 hasTouch 上下文），seed 后立刻取格子偶发取不到，
    // 表现为「C 段找不到背包格」——改成先等格子出现，再派发指针事件（仍然断言必须能找到）。
    await touch.waitForFunction(() => !!document.querySelector("#inventoryGrid .inventory-slot"), null, { timeout: 8000 });
    assert.equal(await firePointer("pointerdown"), true, "C 段找不到背包格");
    await touch.waitForFunction(() => document.querySelector("#itemSheet")?.style.display === "flex", null, { timeout: 15000 });
    await firePointer("pointerup");
    // 0.11.308：长按后的 700ms 抑制只该拦「格子穿戴」，不能吞掉工具行按钮——
    // 长按看完属性立刻点「拆弱」时，第一下必须直接进确认态（原来会白点一下）。
    await touch.locator("#inventoryGrid .salvage-weak").tap();
    await touch.waitForFunction(() => document.querySelector("#inventoryGrid .salvage-weak")?.classList.contains("confirming"), null, {
      timeout: 15000
    });
    const cArmed = await touch.evaluate(() => ({
      confirming: document.querySelector("#inventoryGrid .salvage-weak")?.classList.contains("confirming"),
      names: window.__ONEKNIFE_E2E__.testApi.state().inventory.map((item) => item.name)
    }));
    assert.equal(cArmed.confirming, true, "C0 长按后的第一下点击必须直接进确认态（不能被 700ms 抑制吞掉）");
    assert.equal(cArmed.names.includes("更弱的剑"), true, "C0b 第一下仍然只是武装，不能拆");
    await touch.locator("#inventoryGrid .salvage-weak").tap();
    await touch.waitForFunction(() => document.querySelector("#itemSheet")?.style.display !== "flex", null, { timeout: 15000 });
    const c = await sheetState(touch);
    assert.equal(c.display, "none", "C1 触屏路径同样必须关条");
    assert.equal(c.paused, false, "C2 触屏路径世界应恢复");

    assert.deepEqual(errors, [], "不应有页面报错");
    console.log("PASS ui-salvage-weak-sheet A1-A9 B1-B2 D1-D9 E1-E8 C1-C2");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL", error.message);
  process.exit(1);
});
