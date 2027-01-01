// 0.11.435：深层补给点药水 8 折的界面/结算回归。
//
// 背景：深层 300 秒实测要买 50 瓶（4,500 金），而整十层毛收入只有 4,300 上下 —— 药水钱把
// 整层收益吃干（docs/2026-12-29-0440-深层收益真人喝药线两跑-豆包.md）。0.11.435 把**深层**
// 药水降到 72（城镇 90 不变），但价格一旦分两套，界面就必须跟着走：
//   1. 深层商店里商品行要显示 72 和「深层军需 72（城镇 90）」，否则玩家会以为被多收；
//   2. 「买满 N 瓶」的报价要按 72 算（10 瓶 720，不是 900）；
//   3. 真点下去扣的必须是 72 —— 显示便宜、结算按 90 扣是最坏的错法；
//   4. 回到城镇（非 abyss-*）价格必须逐字回到 90，不能把深层价漏到主线。
// 本用例走真实按键开店（F）+ 真实点击购买，只读 `testApi.state()` 的 gold / potion 结算。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");
const DEEP_PRICE = 72;
const TOWN_PRICE = 90;

function abyssSave() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "abyss-F40";
  save.abyssFloor = 40;
  save.abyssBest = 40;
  save.player.x = 480;
  save.player.y = 780;
  save.player.potion = 0;
  save.abyssRun = { seed: 5, blessings: [] };
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F40"] = { kills: 0, need: 5, bossDefeated: false, completed: false };
  return save;
}

async function boot(browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    serviceWorkers: "block"
  });
  await context.addInitScript(
    ({ key, save }) => {
      if (sessionStorage.getItem("__deepShopSeeded")) return;
      localStorage.setItem(key, JSON.stringify(save));
      sessionStorage.setItem("__deepShopSeeded", "1");
    },
    { key: SAVE_KEY, save: abyssSave() }
  );
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F40", null, { timeout: 30000 });
  await waitForDeferredCss(page);
  await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.renderAll());
  return { context, page, pageErrors };
}

// 站进本图城镇中心（商店只在城镇营业），给足金币并打开商店浮层。
async function openShopIn(page, mapId) {
  await page.evaluate((id) => window.__ONEKNIFE_E2E__.maps.load(), mapId);
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  const entry = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog())).find((map) => map.id === mapId);
  assert.ok(entry, `catalog 里必须能找到 ${mapId}`);
  await page.evaluate(
    (payload) => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      api.loadMap(payload.id, payload.x, payload.y, true);
      const state = api.state();
      state.player.gold = 5000;
      state.player.potion = 0;
      api.renderAll();
    },
    { id: entry.id, x: entry.safePoint.x, y: entry.safePoint.y }
  );
  await page.waitForTimeout(500);
  await page.keyboard.press("f");
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().shopOpen === true, null, { timeout: 10000 });
  await page.waitForSelector("#shopGoods .shop-good", { state: "visible", timeout: 10000 });
  await page.waitForTimeout(300);
}

function potionRowText(page) {
  return page.evaluate(() => {
    const row = [...document.querySelectorAll("#shopGoods .shop-good")].find((node) => node.textContent.includes("生命药水"));
    return row ? row.textContent.replace(/\s+/g, " ").trim() : "";
  });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const { context, page, pageErrors } = await boot(browser);

    // A. 深层（abyss-F40）：显示 72 + 折扣说明，且「买满」按 72 报价
    await openShopIn(page, "abyss-F40");
    const deepRow = await potionRowText(page);
    assert.match(deepRow, new RegExp(`${DEEP_PRICE} 金币`), `深层商品行必须显示 ${DEEP_PRICE} 金币，实测：${deepRow}`);
    assert.doesNotMatch(deepRow, new RegExp(`${TOWN_PRICE} 金币`), `深层商品行不能再写 ${TOWN_PRICE} 金币，实测：${deepRow}`);
    assert.match(deepRow, /深层军需 72（城镇 90）/, `深层商品行必须标出原价对照，实测：${deepRow}`);
    assert.match(deepRow, /使用后恢复 34% 最大生命/, `深层药水实际回 34%，商品说明不能继续写 32%：${deepRow}`);
    const deepBulkLabel = await page.evaluate(() => {
      const button = document.querySelector('#shopGoods [data-buy-full="potion"]');
      return button ? button.textContent.trim() : "";
    });
    assert.equal(deepBulkLabel, "买满 10 瓶", `深层买满按钮文案，实测：${deepBulkLabel}`);

    // 0.11.542：深层「喝药」按钮没药时的缺口提示也必须按 72 算，不能沿用城镇 90：
    // 80 金在深层买得起（72），旧实现按 90 误报「还差 N 只」；50 金按 72 只差 22，只数要按 72 口径。
    const deepShort = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      const map = api.modules.runtime.activeMap();
      const list = Array.isArray(map?.monsterTypes) ? map.monsterTypes : [];
      const per = list.length
        ? Math.max(1, Math.round(list.reduce((sum, m) => sum + Math.max(0, Number(m?.gold) || 0), 0) / list.length))
        : 0;
      const read = () => {
        const btn = document.querySelector("#shopPotionBtn");
        return { disabled: Boolean(btn?.disabled), title: btn?.getAttribute("title") || "" };
      };
      st.player.gold = 80;
      st.player.potion = 0;
      api.testApi.renderAll();
      const affordable = read();
      st.player.gold = 50;
      api.testApi.renderAll();
      const poor = read();
      st.player.gold = 5000;
      st.player.potion = 0;
      api.testApi.renderAll();
      return { per, affordable, poor };
    });
    assert.ok(deepShort.per > 0, `深层本图应能取到单只金币均值：${deepShort.per}`);
    assert.equal(
      deepShort.affordable.title,
      "没有生命药水了，先在下方购买",
      `深层 80 金买得起 72 药，不该再报缺口：${deepShort.affordable.title}`
    );
    assert.ok(deepShort.poor.disabled, "没药时喝药按钮仍 disabled");
    const deepNeed = Math.ceil((DEEP_PRICE - 50) / deepShort.per);
    assert.equal(
      deepShort.poor.title,
      `没有药了：还差 ${deepNeed > 9 ? "9+" : deepNeed} 只（先打怪）`,
      `深层 50 金缺口应按 72 算：单只 ${deepShort.per} 金，实测：${deepShort.poor.title}`
    );

    // 0.11.548：深层难度档金币系数必须进商店/复活「还差 N 只」——
    // 灰烬 ×1.4 下真实击杀金币更高，缺口只数必须按加成后单只均值算，旧口径会多报一只。
    const ashenShort = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      const map = api.modules.runtime.activeMap();
      const list = Array.isArray(map?.monsterTypes) ? map.monsterTypes : [];
      const rawPer = list.length
        ? Math.max(1, Math.round(list.reduce((sum, m) => sum + Math.max(0, Number(m?.gold) || 0), 0) / list.length))
        : 0;
      const ashenPer = list.length
        ? Math.max(
            1,
            Math.round(
              list.reduce((sum, m) => sum + Math.round(Math.max(0, Number(m?.gold) || 0) * 1.4), 0) / list.length
            )
          )
        : 0;
      const oldWeapon = st.player.equipment?.weapon;
      const oldScroll = st.player.reforgeScroll;
      st.player.equipment = st.player.equipment || {};
      st.player.equipment.weapon = {
        id: "ui-ashen-reforge",
        slot: "weapon",
        name: "灰烬试刃",
        attack: 10,
        enhance: 20,
        affixes: [{ key: "attack", label: "攻击", value: 1 }]
      };
      st.player.reforgeScroll = 1;
      st.player.gold = 0;
      st.difficulty = "ashen";
      api.testApi.renderAll();
      const ashenTitle = document.querySelector('#shopReforge [data-reforge="weapon"]')?.getAttribute("title") || "";
      st.difficulty = "normal";
      api.testApi.renderAll();
      const normalTitle = document.querySelector('#shopReforge [data-reforge="weapon"]')?.getAttribute("title") || "";
      if (oldWeapon) st.player.equipment.weapon = oldWeapon;
      else delete st.player.equipment.weapon;
      st.player.reforgeScroll = oldScroll ?? 0;
      st.player.gold = 5000;
      st.player.potion = 0;
      api.testApi.renderAll();
      return { rawPer, ashenPer, ashenTitle, normalTitle };
    });
    const reforgeCost = 120 + 40 * 20 + 60; // 基础价 120 + 强化 20 步 800 + 1 条词缀 60
    const needText = (per) => {
      const need = Math.ceil(reforgeCost / per);
      return `还差 ${need > 9 ? "9+" : need} 只`;
    };
    assert.ok(ashenShort.rawPer > 0 && ashenShort.ashenPer > ashenShort.rawPer, `深层单只金币应随难度档上升：${JSON.stringify(ashenShort)}`);
    assert.notEqual(
      needText(ashenShort.rawPer),
      needText(ashenShort.ashenPer),
      `测试重铸价必须能区分两档只数口径：${JSON.stringify(ashenShort)}`
    );
    assert.match(
      ashenShort.ashenTitle,
      new RegExp(needText(ashenShort.ashenPer).replace(/\+/g, "\\+")),
      `灰烬深层重铸缺口须按 ×1.4 单只金币算（应含 ${needText(ashenShort.ashenPer)}，raw ${needText(ashenShort.rawPer)}）：${ashenShort.ashenTitle}`
    );
    assert.ok(
      !ashenShort.ashenTitle.includes(needText(ashenShort.rawPer)),
      `灰烬深层不能沿用常规档多报只数：${ashenShort.ashenTitle}`
    );
    assert.match(
      ashenShort.normalTitle,
      new RegExp(needText(ashenShort.rawPer).replace(/\+/g, "\\+")),
      `常规档深层缺口仍按原均值（应含 ${needText(ashenShort.rawPer)}）：${ashenShort.normalTitle}`
    );

    // B. 真点单瓶：扣 72，不是 90
    const before = await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      return { gold: state.player.gold, potion: state.player.potion };
    });
    await page.click('#shopGoods [data-buy="potion"]');
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      return { gold: state.player.gold, potion: state.player.potion, cap: state.potionCap };
    });
    assert.equal(after.potion, before.potion + 1, "单瓶购买必须到账 1 瓶");
    assert.equal(before.gold - after.gold, DEEP_PRICE, `深层单瓶实扣必须是 ${DEEP_PRICE}，实测扣了 ${before.gold - after.gold}`);

    // C. 真点「买满」：扣 720（10 × 72）
    await page.click('#shopGoods [data-buy-full="potion"]');
    await page.waitForTimeout(300);
    const bulk = await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      return { gold: state.player.gold, potion: state.player.potion };
    });
    const capped = after.cap >= 0;
    if (!capped) {
      assert.equal(bulk.potion, after.potion + 10, "买满必须一次到账 10 瓶");
      assert.equal(after.gold - bulk.gold, DEEP_PRICE * 10, `深层买满必须扣 ${DEEP_PRICE * 10}`);
    } else {
      // 限带地图（烬火道士深层 cap=2）里「买满」会被上限收缩，只验扣钱按 72 计
      const bought = bulk.potion - after.potion;
      assert.equal(after.gold - bulk.gold, DEEP_PRICE * bought, `限带地图买满按实得瓶数 × ${DEEP_PRICE} 扣钱`);
    }

    // D. 回城镇（第一章）：价格逐字回到 90，且不再出现折扣说明
    const townId = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog())).find((map) => /^stage_\d+$/.test(map.id)).id;
    await openShopIn(page, townId);
    const townRow = await potionRowText(page);
    assert.match(townRow, new RegExp(`${TOWN_PRICE} 金币`), `城镇商品行必须回到 ${TOWN_PRICE} 金币，实测：${townRow}`);
    assert.doesNotMatch(townRow, /深层军需/, `城镇不能残留深层折扣说明，实测：${townRow}`);
    const townBefore = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.gold);
    await page.click('#shopGoods [data-buy="potion"]');
    await page.waitForTimeout(300);
    const townAfter = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.gold);
    assert.equal(townBefore - townAfter, TOWN_PRICE, `城镇单瓶实扣必须是 ${TOWN_PRICE}，实测扣了 ${townBefore - townAfter}`);

    // 0.11.542：城镇 80 金仍不够 90，喝药提示必须保留缺口（不能误套深层 72 判成买得起）。
    const townShortTitle = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      st.player.gold = 80;
      st.player.potion = 0;
      api.testApi.renderAll();
      const title = document.querySelector("#shopPotionBtn")?.getAttribute("title") || "";
      st.player.gold = 5000;
      st.player.potion = 0;
      api.testApi.renderAll();
      return title;
    });
    assert.match(townShortTitle, /^没有药了：还差 .+ 只（先打怪）$/, `城镇 80 金仍差 10 金，喝药提示应保留缺口：${townShortTitle}`);

    // 0.11.552：灰烬后段（道士 healMult=0.23）药水实际回 32%×0.23≈7%，商店说明不能写死 32%/减半。
    const stage51 = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog())).find((map) => map.stageNumber === 51);
    assert.ok(stage51, "catalog 里应有第 51 关");
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      st.difficulty = "ashen";
      st.abyssBest = 40;
      api.testApi.renderAll();
    });
    await openShopIn(page, stage51.id);
    const ashenRow = await potionRowText(page);
    assert.match(ashenRow, /使用后恢复 7% 最大生命/, `灰烬后段道士实际回 7%，商品说明必须同源：${ashenRow}`);

    assert.deepEqual(pageErrors, [], `不得有 pageerror：${pageErrors.join(" | ")}`);
    console.log("[deep-potion-price] OK：深层 72（买满 720）/ 城镇 90 / 深层回药 34% / 灰烬道士 7%，界面与结算一致");
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(`[deep-potion-price] FAIL ${error?.message || error}`);
  process.exit(1);
});
