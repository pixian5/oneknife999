// 0.11.297 回归：杂货商买不起时，货架行要告诉玩家「还差几只怪」。
//
// 背景：0.11.295 只在**复活 toast**（本图连死 ≥5 的卡层出口）里补「还差 N 只」。
// 可玩家最常遇到「买不起药」的地方是城镇杂货商：药水按钮是 disabled 的，点不动、也没有任何提示，
// 面板只写「90 金币」和「金币 30」——玩家得自己做减法再猜单只金币。
//
// 本用例验三件事：
//   A. 买不起的商品（按各自价格）在 `<small>` 描述末尾出现「· 还差 N 只」，N 与 `ceil((price-gold)/单只均值)` 一致；
//   B. 买得起的商品不出现「还差」，也不带空 title；
//   C. 金币变化后重新渲染会更新只数（面板签名必须带上金币与单只均值）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function enterTown(page, gold, potion = 0) {
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  const entry = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog()))[0];
  await page.evaluate((payload) => window.__ONEKNIFE_E2E__.testApi.loadMap(payload.id, payload.x, payload.y, true), {
    id: entry.id,
    x: entry.safePoint.x,
    y: entry.safePoint.y
  });
  await page.waitForTimeout(300);
  await page.evaluate(
    ({ gold: value, potion: count }) => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      api.state().player.gold = value;
      // 开局默认带 3 瓶药，这里清空才能验「没药且买不起」的 title 文案
      api.state().player.potion = count;
      api.renderAll();
    },
    { gold, potion }
  );
}

// 读货架：每行的名字、描述、按钮 disabled 与 title
const readShelf = (page) =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll("#shopGoods .shop-good")];
    return rows.map((row) => ({
      name: row.querySelector("strong")?.textContent || "",
      desc: row.querySelector("small")?.textContent || "",
      buy: row.querySelector("button")?.dataset.buy || "",
      disabled: Boolean(row.querySelector("button")?.disabled),
      title: row.querySelector("button")?.getAttribute("title") || ""
    }));
  });

// 期望只数：与 game/src/death-cause.js 的 goldShortfall 同口径（ceil，封顶 9+）
const expectShort = (price, gold, per) => {
  if (gold >= price) return "";
  const need = Math.ceil((price - gold) / per);
  return `还差 ${need > 9 ? "9+" : need} 只`;
};

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);

    // 进城镇 → 开店（F），钱只留 30（药水 90 买不起、矿石 60 也买不起、重铸卷 200 更买不起）
    await enterTown(page, 30);
    await page.keyboard.press("f");
    await page.waitForFunction(
      () => {
        const card = document.querySelector("#shopCard");
        return Boolean(card) && !card.classList.contains("hidden") && document.querySelectorAll("#shopGoods .shop-good").length >= 3;
      },
      null,
      { timeout: 15000 }
    );

    // 本图单只均值从页面里取：不写死数字，换图也不会误报
    const per = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const map = api.modules.runtime.activeMap();
      const list = Array.isArray(map?.monsterTypes) ? map.monsterTypes : [];
      const total = list.reduce((sum, monster) => sum + Math.max(0, Number(monster?.gold) || 0), 0);
      return list.length ? Math.max(1, Math.round(total / list.length)) : 0;
    });
    assert.ok(per > 0, `本图应能取到单只金币均值：${per}`);

    const poor = await readShelf(page);
    const potion = poor.find((row) => row.buy === "potion");
    const ore = poor.find((row) => row.buy === "material");
    const scroll = poor.find((row) => row.buy === "scroll");
    assert.ok(potion && ore && scroll, `货架应有三件商品：${JSON.stringify(poor)}`);

    // A. 买不起的三件都报只数，且按各自价格算
    assert.match(potion.desc, new RegExp(`· ${expectShort(90, 30, per).replace(/\+/g, "\\+")}$`), `药水行应报还差几只：${potion.desc}`);
    assert.match(ore.desc, new RegExp(`· ${expectShort(60, 30, per).replace(/\+/g, "\\+")}$`), `矿石行应报还差几只：${ore.desc}`);
    assert.match(scroll.desc, new RegExp(`· ${expectShort(200, 30, per).replace(/\+/g, "\\+")}$`), `重铸卷行应报还差几只：${scroll.desc}`);
    assert.ok(potion.disabled && ore.disabled && scroll.disabled, "买不起时按钮应 disabled（现状保留）");
    assert.ok(potion.title.startsWith("还差"), `买不起的商品按钮 title 应是只数：${potion.title}`);
    // 没药且买不起时，「喝药」按钮的 title 也要说清还差几只——「先在下方购买」对买不起的人是空话
    const potionBtn = await page.evaluate(() => {
      const btn = document.querySelector("#shopPotionBtn");
      return { text: btn?.textContent || "", disabled: Boolean(btn?.disabled), title: btn?.getAttribute("title") || "" };
    });
    assert.ok(potionBtn.disabled, `没药时喝药按钮应 disabled：${JSON.stringify(potionBtn)}`);
    assert.match(potionBtn.title, /没有药了：还差 .+ 只（先打怪）/, `喝药按钮 title 应报还差几只：${potionBtn.title}`);
    // 有药后 title 回到「立即喝一瓶」（不能残留只数文案）
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      api.state().player.potion = 2;
      api.renderAll();
    });
    await page.waitForFunction(() => /立即喝一瓶/.test(document.querySelector("#shopPotionBtn")?.getAttribute("title") || ""), null, {
      timeout: 15000
    });

    // B+C. 给够钱 → 只数消失、title 不留空串（空 title 会吞掉默认提示）
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      api.state().player.gold = 500;
      api.renderAll();
    });
    await page.waitForFunction(() => !/还差/.test(document.querySelector("#shopGoods")?.textContent || ""), null, { timeout: 15000 });
    const rich = await readShelf(page);
    assert.ok(
      rich.every((row) => !/还差/.test(row.desc)),
      `有钱时不应报只数：${JSON.stringify(rich.map((row) => row.desc))}`
    );
    // 只盯有 data-buy 的货架行（印记兑换行是另一套结构，本来就 disabled 且没有 title）
    const richGoods = rich.filter((row) => row.buy);
    assert.ok(
      richGoods.every((row) => row.title === ""),
      `买得起的商品不该带空 title：${JSON.stringify(richGoods.map((row) => [row.buy, row.title]))}`
    );
    assert.ok(!richGoods.some((row) => row.disabled), "500 金应买得起全部金币商品");

    // 回到 30 金：只数必须回来（金币进签名，面板要重建）
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      api.state().player.gold = 30;
      api.renderAll();
    });
    await page.waitForFunction(() => /还差/.test(document.querySelector("#shopGoods")?.textContent || ""), null, { timeout: 15000 });
    const again = await readShelf(page);
    assert.match(again.find((row) => row.buy === "potion").desc, /· 还差 /, "金币回落后只数应重新出现");

    // D. 重铸行（0.11.299）：三个花金点里最贵的一项，之前点不动时只说「金币不足」。
    //    穿一件带词缀的武器、金币 30、卷轴给够（缺钱 ≠ 缺卷），按钮 title 应补「· 还差 N 只」。
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      const st = api.state();
      st.player.equipment.weapon = {
        id: "e2e-short-sword",
        slot: "weapon",
        name: "报数剑",
        quality: "purple",
        color: "#a88bd6",
        power: 120,
        enhance: 0,
        affixes: [{ group: "灰烬", key: "killHeal", label: "收割", value: 8 }]
      };
      st.player.reforgeScroll = 9;
      st.player.gold = 30;
      api.renderAll();
    });
    await page.waitForFunction(
      () =>
        Boolean(document.querySelector("#shopReforge [data-reforge]")) &&
        /还差/.test(document.querySelector("#shopReforge")?.querySelector("[data-reforge]")?.getAttribute("title") || ""),
      null,
      { timeout: 15000 }
    );
    const reforge = await page.evaluate(() => {
      const btn = document.querySelector("#shopReforge [data-reforge]");
      return { text: btn?.textContent || "", disabled: Boolean(btn?.disabled), title: btn?.getAttribute("title") || "" };
    });
    const cost = Number((/重铸\s*(\d+)\s*金/.exec(reforge.text) || [])[1]);
    assert.ok(cost > 0, `重铸按钮应带报价：${reforge.text}`);
    assert.ok(reforge.disabled, `钱不够时重铸按钮应 disabled：${JSON.stringify(reforge)}`);
    assert.match(reforge.title, /金币不足/, `title 应说明缺什么：${reforge.title}`);
    assert.ok(
      reforge.title.includes(expectShort(cost, 30, per)),
      `重铸 title 应报还差几只（价 ${cost} / 金 30 / 单只 ${per}）：${reforge.title}`
    );
    // 有钱但缺卷轴：只报卷轴，绝不把玩家引去打怪（打怪不出卷轴）
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      api.state().player.gold = 800;
      api.state().player.reforgeScroll = 0;
      api.renderAll();
    });
    await page.waitForFunction(
      () => /缺少词缀重铸卷/.test(document.querySelector("#shopReforge [data-reforge]")?.getAttribute("title") || ""),
      null,
      {
        timeout: 15000
      }
    );
    const noScroll = await page.evaluate(() => document.querySelector("#shopReforge [data-reforge]")?.getAttribute("title") || "");
    assert.ok(!/还差/.test(noScroll), `缺卷轴时不该报只数（打怪不出卷）：${noScroll}`);
    // 既缺卷轴又缺钱（0.11.544）：仍必须先解决卷轴，不能同时拼「还差 N 只（先打怪）」。
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      api.state().player.gold = 30;
      api.state().player.reforgeScroll = 0;
      api.renderAll();
    });
    await page.waitForFunction(
      () => {
        const tip = document.querySelector("#shopTip")?.textContent || "";
        return tip.includes("金币 30") && tip.includes("词缀重铸卷 ×0");
      },
      null,
      { timeout: 15000 }
    );
    const bothShort = await page.evaluate(() => {
      const btn = document.querySelector("#shopReforge [data-reforge]");
      return { text: btn?.textContent || "", disabled: Boolean(btn?.disabled), title: btn?.getAttribute("title") || "" };
    });
    assert.ok(bothShort.disabled, `缺卷又缺钱时按钮应 disabled：${JSON.stringify(bothShort)}`);
    assert.match(bothShort.title, /缺少词缀重铸卷/, `既缺卷又缺钱时 title 应先说缺卷轴：${bothShort.title}`);
    assert.ok(!/还差/.test(bothShort.title), `既缺卷又缺钱时不该把玩家引去打怪凑金币：${bothShort.title}`);
    assert.ok(!/先打怪/.test(bothShort.title), `既缺卷又缺钱时 title 不该出现先打怪：${bothShort.title}`);

    // E. 印记兑换行（0.11.300）：800 印记对玩家是天文数字，此前 disabled 且零解释——
    //    既不知道还差几枚，也不知道印记从哪来。现在 title 把缺口翻成「约再打 N 个首领」。
    const readMarks = () =>
      page.evaluate(() => {
        const btn = document.querySelector("#shopGoods [data-buy-marks]");
        return {
          slot: btn?.dataset.buyMarks || "",
          text: btn?.textContent || "",
          disabled: Boolean(btn?.disabled),
          title: btn?.getAttribute("title") || ""
        };
      });
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      api.state().player.marks = 120;
      api.renderAll();
    });
    await page.waitForFunction(
      () => /约再打 20 个首领/.test(document.querySelector("#shopGoods [data-buy-marks]")?.getAttribute("title") || ""),
      null,
      {
        timeout: 15000
      }
    );
    const marksPoor = await readMarks();
    assert.match(marksPoor.text, /800 印记/, `印记行应仍显示价格：${marksPoor.text}`);
    assert.ok(marksPoor.disabled, `印记不足时按钮应 disabled：${JSON.stringify(marksPoor)}`);
    // 680 / 35 = 19.43 → 20 个首领（向上取整：19 个只到 665）
    assert.ok(marksPoor.title.includes("还差 680 枚印记"), `title 应报还差几枚：${marksPoor.title}`);
    assert.ok(marksPoor.title.includes("首领每次 +35"), `title 应说明来源：${marksPoor.title}`);
    assert.ok(marksPoor.title.includes("约再打 20 个首领"), `title 应把缺口翻成首领个数：${marksPoor.title}`);
    // 印记给够 → title 清空、按钮可点（不能让玩家以为还差）
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      api.state().player.marks = 900;
      api.renderAll();
    });
    await page.waitForFunction(() => document.querySelector("#shopGoods [data-buy-marks]")?.disabled === false, null, { timeout: 15000 });
    const marksRich = await readMarks();
    assert.equal(marksRich.title, "", `印记够时不该留 title（空串也不能留）：${marksRich.title}`);
    // 已兑换部位 → 说明不可重复买（否则玩家会以为是印记不够）
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      const st = api.state();
      st.player.equipment.weapon = {
        id: "e2e-marks-set",
        slot: "weapon",
        name: "烬誓·过渡长锋",
        quality: "orange",
        power: 210,
        setId: "marks-transition",
        bound: true,
        affixes: []
      };
      st.player.marks = 900;
      api.renderAll();
    });
    await page.waitForFunction(() => /已兑换/.test(document.querySelector("#shopGoods [data-buy-marks]")?.textContent || ""), null, {
      timeout: 15000
    });
    const marksOwned = await readMarks();
    assert.ok(marksOwned.disabled, `已兑换应 disabled：${JSON.stringify(marksOwned)}`);
    assert.ok(marksOwned.title.includes("不可重复"), `已兑换应说明原因：${marksOwned.title}`);

    assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
    await context.close();
    console.log("ui-shop-shortfall: PASS");
  } finally {
    await browser.close();
  }
})();
