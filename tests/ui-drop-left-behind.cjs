// 0.11.301 回归：换图会清空地面掉落，必须当场告知；背包满必须给「怎么腾格」的真动作。
//
// 背景：`loadMap()` 里的 `state.drops = []` 会把上一张图没捡的掉落静默销毁——
// 而掉落是本作最主要的变强来源，玩家只有在走进新图、想回头捡时才「发现」东西没了。
// 另一半是拾取失败的文案：原文「装备栏已满，请先穿戴或整理」里的「整理」在手机上不是个动作
// （格内「拆」在触屏被 pointer:coarse 隐藏，拆解要走长按详情条），玩家站着反复按 F 也腾不出格。
//
// 本用例锁四件事：
//   A. 走出口换图且地上有掉落 → toast 报件数、日志留证据、换图后旧掉落确实没了；
//   B. 地上没有掉落 → 不弹「换图清空」（不能把正常换图变成每次一吓）；
//   C. 装备栏满（12 格）时按 F → toast 与日志都给出「拆解或穿戴一件腾格」这个真动作；
//   D. 材料不占格：12 件装备 + 1 堆材料时，材料仍然能捡（不能把「满」判成什么都捡不了）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 造装备 / 材料两种地面掉落，坐标压在玩家脚下（85px 拾取半径内）。
const seedDrops = (kinds) => {
  const api = window.__ONEKNIFE_E2E__;
  const st = api.testApi.state();
  st.drops = kinds.map((kind, index) => ({
    id: `e2e-left-${kind}-${index}`,
    name: kind === "material" ? "黑铁矿石" : `遗留试刃 ${index}`,
    slot: kind === "material" ? "material" : "weapon",
    quality: "blue",
    color: "#78b6ec",
    power: 60,
    value: 120,
    count: kind === "material" ? 1 : undefined,
    x: st.player.x,
    y: st.player.y
  }));
  api.testApi.renderAll();
};

const toastText = (page) => page.evaluate(() => document.getElementById("toast")?.textContent || "");
const toastShown = (page) => page.evaluate(() => document.getElementById("toast")?.classList.contains("show") || false);
// 玩家可见的事件日志（不是 debug logger）：换图清空 / 满背包这类提示都落在这里。
const logsText = (page) => page.evaluate(() => document.getElementById("eventLog")?.textContent || "");

// 走生产入口 doTravel（与「走到出口按 F」同一条路径），target 只用于日志。
const travelTo = (page, target, name) =>
  page.evaluate(
    ({ target: id, name: label }) =>
      window.__ONEKNIFE_E2E__.testApi.travel({ target: id, spawn: { x: 480, y: 780 } }, { name: label, stageNumber: 0 }),
    { target, name }
  );

const stateNow = (page) =>
  page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return {
      map: st.currentMapId,
      drops: (st.drops || []).map((drop) => drop.id),
      inv: (st.inventory || []).length
    };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    // 换图要 loadMap 真实地图，先把懒地图表拉起来。
    await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
    // 地图 id 走 e2e 目录（`stage_002` 这类猜的名字并不存在，地图 id 由 maps-store 的 MAP_ORDER 决定）。
    const ids = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog())).map((entry) => entry.id);

    // A. 地上 3 件掉落 → 换图报件数，且旧掉落被清掉。
    await page.evaluate(seedDrops, ["equip", "equip", "equip"]);
    assert.equal((await stateNow(page)).drops.length, 3, "种子掉落没铺上");
    await travelTo(page, ids[1], "第二张图");
    // 事件日志是同步写的，先等它——toast 是排队逐条播的（render.js 的 toastQueue），
    // 换图本身会先排进「进入某图」那一批，直接读 #toast 读到的还是上一条。
    await page.waitForFunction(() => /换图清空：还有 3 件掉落没捡/.test(document.getElementById("eventLog")?.textContent || ""), null, {
      timeout: 8000
    });
    await page.waitForFunction(() => /换图清空：还有 3 件掉落没捡/.test(document.getElementById("toast")?.textContent || ""), null, {
      timeout: 15000
    });
    const afterA = await stateNow(page);
    assert.equal(afterA.map, ids[1], `换图没生效，当前图 ${afterA.map}`);
    assert.equal(afterA.drops.length, 0, `旧图掉落没被清空：${afterA.drops.join(",")}`);

    // B. 地上干净 → 不弹「换图清空」（换图本身是常态，不能每次都吓一下）。
    const clearLog = () => page.evaluate(() => (document.getElementById("eventLog").textContent = ""));
    await clearLog();
    await page.waitForFunction(() => !document.getElementById("toast")?.classList.contains("show"), null, { timeout: 15000 });
    await travelTo(page, ids[2], "第三张图");
    await page.waitForTimeout(500);
    const logsB = await logsText(page);
    assert.ok(!/换图清空/.test(logsB), `没掉落时也写了换图清空：${logsB.slice(-300)}`);

    // C. 装备栏 12 格满：按 F 拾取要给出真动作。
    // 站到首领点附近再试——出生点（480,780）在城镇里，F 会变成「开杂货商」而不是拾取。
    const bossPoint = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog()))[2].bossPoint;
    await page.evaluate((point) => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      st.player.x = point.x - 60;
      st.player.y = point.y - 60;
      st.inventory = Array.from({ length: 12 }, (_, index) => ({
        id: `e2e-full-${index}`,
        name: `占位护腕 ${index}`,
        slot: "weapon",
        quality: "white",
        color: "#cdd6d5",
        power: 10,
        value: 10
      }));
      st.player.gold = 100;
      st.drops = [
        {
          id: "e2e-overflow-sword",
          name: "溢出的试刃",
          slot: "weapon",
          quality: "blue",
          color: "#78b6ec",
          power: 90,
          value: 200,
          x: st.player.x,
          y: st.player.y
        }
      ];
      api.testApi.renderAll();
    }, bossPoint);
    await page.waitForTimeout(150);
    await page.keyboard.press("f");
    // 同上：日志先到，toast 排队到才轮到（队列里还压着换图那几条）。
    await page.waitForFunction(
      () => /装备栏已满，先拆解或穿戴一件腾格/.test(document.getElementById("eventLog")?.textContent || ""),
      null,
      { timeout: 8000 }
    );
    await page.waitForFunction(() => /背包已满：拆解或穿戴后再拾取/.test(document.getElementById("toast")?.textContent || ""), null, {
      timeout: 15000
    });
    const afterC = await stateNow(page);
    assert.equal(afterC.inv, 12, `背包满了却塞进了第 13 件：${afterC.inv}`);
    assert.deepEqual(afterC.drops, ["e2e-overflow-sword"], "拾取失败时掉落不该消失（要留在原地等玩家腾格）");

    // D. 材料不占格：12 件装备 + 一堆材料，材料仍能捡。
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      st.drops = [
        {
          id: "e2e-material-ok",
          name: "黑铁矿石",
          slot: "material",
          quality: "blue",
          color: "#78b6ec",
          count: 1,
          power: 0,
          x: st.player.x,
          y: st.player.y
        }
      ];
      api.testApi.renderAll();
    });
    await page.waitForTimeout(150);
    await page.keyboard.press("f");
    await page.waitForFunction(
      () => (window.__ONEKNIFE_E2E__.testApi.state().inventory || []).some((item) => item.slot === "material"),
      null,
      { timeout: 8000 }
    );
    const afterD = await stateNow(page);
    assert.deepEqual(afterD.drops, [], "装备栏满时材料也被挡住拾取了");
    const material = await page.evaluate(
      () => (window.__ONEKNIFE_E2E__.testApi.state().inventory || []).filter((item) => item.slot === "material").length
    );
    assert.equal(material, 1, "材料没进背包（不占 12 格是既有契约）");

    assert.equal(errors.length, 0, `页面报错 ${errors.join(" | ")}`);
    console.log(JSON.stringify({ ok: true, afterA, afterC, afterD, material }, null, 2));
  } finally {
    await context.close();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
