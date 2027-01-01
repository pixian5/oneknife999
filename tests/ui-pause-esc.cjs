// 0.11.173 回归：暂停时「到底怎么退」——提示文案要准，Esc 要真的能退。
//
// 背景：暂停期间按攻击/拾取等动作会被拒，原来一律提示「游戏已暂停，点击画面或按 Esc 继续」。
// 可是商店暂停时点画布是被拒的（画布 pointerdown 有暂停门），而 Esc 当时只关三个面板、
// 不关商店——玩家按了 Esc 等于没反应（暂停不变量还挡着解冻），只能靠猜 F 或去点浮层里的「关闭」。
// 现在：① 提示按 reason 分写，说清这一层怎么退；② Esc 关设置 / 技能 / 图鉴 / 商店 / 物品详情，
// 并把手动暂停一并恢复。
//
// 本用例逐层验（每层都做两件事：动作被拒时提示说对了这一层、按 Esc 后真的退干净且世界恢复）：
//   A 商店（reason=shop）  B 手动暂停（manual）  C 键位设置（settings）
//   D 技能面板（panel）    E 物品详情条（sheet）
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// #toast 是队列：刚按下的动作提示可能还在队尾，所以要等它真的轮到前台。
async function waitToast(page, keyword, label) {
  await page.waitForFunction((word) => (document.getElementById("toast")?.textContent || "").includes(word), keyword, { timeout: 8000 });
  const text = (await page.evaluate(() => document.getElementById("toast")?.textContent || "")).trim();
  assert.ok(text.includes(keyword), `${label}：提示里没有「${keyword}」，实际「${text}」`);
  return text;
}

const world = (page) =>
  page.evaluate(() => {
    const snapshot = window.__ONEKNIFE_E2E__.snapshot();
    return {
      paused: window.__ONEKNIFE_E2E__.meta().paused,
      shopOpen: Boolean(window.__ONEKNIFE_E2E__.testApi.state().shopOpen),
      sheet: getComputedStyle(document.getElementById("itemSheet")).display,
      settingsOpen: !document.getElementById("settingsModal").classList.contains("hidden"),
      skillOpen: !document.getElementById("skillModal").classList.contains("hidden"),
      overlayHidden: document.getElementById("pauseOverlay").classList.contains("hidden"),
      x: Math.round(snapshot.player.x),
      y: Math.round(snapshot.player.y),
      entities: snapshot.entities.map((entity) => `${Math.round(entity.x)},${Math.round(entity.y)}`).join("|")
    };
  });

// 按 Esc 后：暂停解除、该层关掉、世界重新开始跑（按 D 能走）
async function expectEscResume(page, label) {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  const after = await world(page);
  assert.equal(after.paused, false, `${label}：按 Esc 后仍处于暂停`);
  assert.equal(after.shopOpen, false, "${label}：按 Esc 后商店没关掉".replace("${label}", label));
  assert.equal(after.sheet, "none", `${label}：按 Esc 后物品详情条没收起`);
  assert.equal(after.settingsOpen, false, `${label}：按 Esc 后设置面板没关掉`);
  assert.equal(after.skillOpen, false, `${label}：按 Esc 后技能面板没关掉`);
  const before = { x: after.x, y: after.y };
  await page.keyboard.down("d");
  await page.waitForTimeout(600);
  await page.keyboard.up("d");
  await page.waitForTimeout(100);
  const moved = await world(page);
  assert.equal(moved.x !== before.x || moved.y !== before.y, true, `${label}：按 Esc 恢复后按 D 走不动（输入没回来）`);
  return after;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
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
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    st.player.gold = 500;
    st.inventory = [
      {
        id: "e2e-esc-blade",
        slot: "weapon",
        name: "Esc 试刃",
        quality: "blue",
        color: "#78b6ec",
        power: 100,
        value: 100,
        enhance: 0,
        desc: "e2e"
      }
    ];
    window.__ONEKNIFE_E2E__.testApi.renderAll();
  });

  // A 商店
  await page.keyboard.press("f");
  await page.waitForFunction(() => !document.getElementById("shopCard").classList.contains("hidden"), null, { timeout: 15000 });
  await page.waitForTimeout(400);
  assert.equal((await world(page)).paused, true, "A：开店后世界没暂停");
  await page.keyboard.press("x"); // 普攻被拒
  const shopHint = await waitToast(page, "商店开着", "A");
  assert.match(shopHint, /Esc/, `A：商店暂停的提示没告诉玩家按 Esc，实际「${shopHint}」`);
  const shopAfter = await expectEscResume(page, "A 商店");
  console.log(`[pause-esc] A 商店 OK：提示「${shopHint}」，Esc 关店并恢复（怪坐标恢复流动）`);

  // B 手动暂停
  await page.locator("#pauseBtn").click();
  await page.waitForTimeout(400);
  assert.equal((await world(page)).paused, true, "B：点暂停键后没暂停");
  assert.equal((await world(page)).overlayHidden, false, "B：手动暂停没显示暂停遮罩");
  await page.keyboard.press("x");
  const manualHint = await waitToast(page, "游戏已暂停", "B");
  assert.match(manualHint, /Esc|「已暂停」/, `B：手动暂停提示没说清怎么继续，实际「${manualHint}」`);
  await expectEscResume(page, "B 手动暂停");
  console.log(`[pause-esc] B 手动 OK：提示「${manualHint}」，Esc 恢复`);

  // C 键位设置
  await page.locator("#settingsBtn").click();
  await page.waitForTimeout(400);
  await page.keyboard.press("x");
  const settingsHint = await waitToast(page, "键位设置", "C");
  assert.match(settingsHint, /Esc/, `C：设置暂停提示没提 Esc，实际「${settingsHint}」`);
  await expectEscResume(page, "C 设置");
  console.log(`[pause-esc] C 设置 OK：提示「${settingsHint}」，Esc 关设置并恢复`);

  // D 技能面板
  await page.keyboard.press("k");
  await page.waitForTimeout(400);
  assert.equal((await world(page)).skillOpen, true, "D：K 没打开技能面板");
  await page.keyboard.press("x");
  const panelHint = await waitToast(page, "面板开着", "D");
  assert.match(panelHint, /Esc/, `D：面板暂停提示没提 Esc，实际「${panelHint}」`);
  await expectEscResume(page, "D 技能面板");
  console.log(`[pause-esc] D 技能面板 OK：提示「${panelHint}」，Esc 收起并恢复`);

  // E 物品详情条（长按背包格弹出）
  const slot = page.locator(".inventory-slot:not(.empty)").first();
  const box = await slot.boundingBox();
  assert.ok(box, "E：找不到背包格");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const sheetOpen = await world(page);
  assert.equal(sheetOpen.sheet, "flex", "E：长按没弹出物品详情条");
  assert.equal(sheetOpen.paused, true, "E：详情条打开后世界没暂停");
  await page.waitForTimeout(800); // 越过长按后的 700ms 点击抑制窗口
  await page.keyboard.press("x");
  const sheetHint = await waitToast(page, "物品详情", "E");
  assert.match(sheetHint, /Esc/, `E：详情条暂停提示没提 Esc，实际「${sheetHint}」`);
  await expectEscResume(page, "E 物品详情");
  console.log(`[pause-esc] E 物品详情 OK：提示「${sheetHint}」，Esc 收条并恢复`);

  // F 商店上再压一层设置：reason 必须落到设置那一层，而且商店的懒包异步关闭
  // 不许把世界在设置页后面解冻（0.11.174 修的就是这条）。
  // 前面几段按 D 走了几趟，人已经离开城镇安全点——先回到城镇，否则 F 会被「需要回到城镇」挡住。
  await page.evaluate(
    (payload) => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.player.x = payload.x;
      st.player.y = payload.y;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    },
    { x: entry.safePoint.x, y: entry.safePoint.y }
  );
  await page.waitForTimeout(300);
  await page.keyboard.press("f");
  await page.waitForFunction(() => !document.getElementById("shopCard").classList.contains("hidden"), null, { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.locator("#settingsBtn").click();
  await page.waitForTimeout(600); // 留出商店懒包异步关闭的时间
  const stacked = await world(page);
  assert.equal(stacked.paused, true, "F：商店开着再打开设置，世界被解冻了（设置页后面在跑）");
  assert.equal(stacked.settingsOpen, true, "F：设置没打开");
  assert.equal(stacked.shopOpen, false, "F：打开设置后商店没收掉（两层叠着，提示会写错层）");
  await page.keyboard.press("x");
  const stackedHint = await waitToast(page, "键位设置", "F");
  assert.match(stackedHint, /Esc/, `F：叠层提示没说清怎么退，实际「${stackedHint}」`);
  await expectEscResume(page, "F 商店上压设置");
  console.log(`[pause-esc] F 商店+设置 OK：提示「${stackedHint}」，商店已被收掉且世界没解冻，Esc 全收起`);

  // G 面板压在商店上：提示必须说「面板开着」（0.11.175 用 coveredPauseReason() 算真实顶层）。
  // 之前 reason 停在 shop，玩家按 K 打开技能面板后被提示「商店开着：按 Esc 或按 F 离店」——
  // 而 F 走 collectDrops 的暂停门，此刻其实会去关店，把面板留在原地。
  // 0.11.553 起 syncReadPanelPause 把 reason 切到 panel（F/Q 不再穿透面板），关面板后落回 shop 仍暂停。
  await page.evaluate(
    (payload) => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.player.x = payload.x;
      st.player.y = payload.y;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    },
    { x: entry.safePoint.x, y: entry.safePoint.y }
  );
  await page.waitForTimeout(300);
  await page.keyboard.press("f");
  await page.waitForFunction(() => !document.getElementById("shopCard").classList.contains("hidden"), null, { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.keyboard.press("k");
  await page.waitForTimeout(400);
  const stackedPanel = await world(page);
  assert.equal(stackedPanel.skillOpen, true, "G：K 没打开技能面板");
  assert.equal(stackedPanel.shopOpen, true, "G：开店状态下按 K 把商店关掉了（不该）");
  await page.keyboard.press("x");
  const panelOverShopHint = await waitToast(page, "面板开着", "G");
  assert.match(panelOverShopHint, /Esc/, `G：叠层提示没提 Esc，实际「${panelOverShopHint}」`);
  await expectEscResume(page, "G 面板压商店");
  console.log(`[pause-esc] G 面板压商店 OK：提示「${panelOverShopHint}」，Esc 把面板与商店一起收起`);

  assert.equal(errors.length, 0, `页面报错 ${errors.join(" | ")}`);
  await browser.close();
  console.log(JSON.stringify({ ok: true, shopAfter }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
