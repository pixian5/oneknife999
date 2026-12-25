// 0.11.314 回归：首领印记兑换行要能看出「换掉身上这把到底涨多少」。
// 背景：800 印记是全局最贵的一笔支出，但兑换行只写「战力 210」——玩家没法判断值不值。
// 差值口径与背包格内 ±N 完全一致（effectiveItemPower 相减，空位按 0），四处文案：
// 该部位空着 / 比当前 +N / 比当前 −N（U+2212）/ 与当前同级。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function enterTownShop(page) {
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  const entry = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog()))[0];
  await page.evaluate((payload) => window.__ONEKNIFE_E2E__.testApi.loadMap(payload.id, payload.x, payload.y, true), {
    id: entry.id,
    x: entry.safePoint.x,
    y: entry.safePoint.y
  });
  await page.waitForTimeout(300);
  await page.keyboard.press("f");
  await page.waitForFunction(
    () => {
      const card = document.querySelector("#shopCard");
      return Boolean(card) && !card.classList.contains("hidden") && document.querySelectorAll("#shopGoods .shop-good").length >= 3;
    },
    null,
    { timeout: 15000 }
  );
}

// 只读「印记兑换」那几行：data-buy-marks 是它们唯一的标识。
const readMarks = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("#shopGoods .shop-good")]
      .map((row) => ({
        slot: row.querySelector("button")?.dataset.buyMarks || "",
        name: row.querySelector("strong")?.textContent || "",
        desc: row.querySelector("small")?.textContent || ""
      }))
      .filter((row) => row.slot)
  );

// 换装后等面板按新装备重渲染（签名里带 equipmentSignature）。
const putWeapon = (page, power) =>
  page.evaluate((value) => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const st = api.state();
    st.player.equipment.weapon = value
      ? { id: `w-${value}`, name: `测试剑 ${value}`, slot: "weapon", quality: "white", color: "#cdd6d5", power: value, desc: "测试" }
      : null;
    api.renderAll();
  }, power);

const weaponRow = async (page) => {
  await page.waitForTimeout(300);
  const rows = await readMarks(page);
  const row = rows.find((entry) => entry.slot === "weapon");
  assert.ok(row, `没找到武器兑换行：${JSON.stringify(rows)}`);
  return row;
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
    await enterTownShop(page);

    const base = await readMarks(page);
    // 8 个部位各一行（weapon/armor/helmet/neck/boots/belt/medal/talisman）。
    assert.equal(base.length, 8, `印记兑换应有 8 行：${JSON.stringify(base)}`);
    const weapon = base.find((row) => row.slot === "weapon");
    // 从文案里反读取战力：不在用例里写死数值，换表也不会误报。
    const power = Number((weapon.desc.match(/战力 (\d+)/) || [])[1]);
    assert.ok(power > 0, `武器行应写明战力：${weapon.desc}`);

    // A. 该部位空着：不给「+N」这种会让人误读成「比身上强」的写法。
    await putWeapon(page, null);
    let row = await weaponRow(page);
    assert.ok(row.desc.endsWith("· 该部位空着"), `空位文案不对：${row.desc}`);
    assert.ok(!row.desc.includes("比当前"), `空位不该写「比当前」：${row.desc}`);

    // B. 身上更弱 → 比当前 +N（差值 = 兑换件战力 − 当前战力）
    await putWeapon(page, Math.max(1, power - 60));
    row = await weaponRow(page);
    assert.ok(row.desc.endsWith(`· 比当前 +60`), `更强时应写 +60：${row.desc}`);

    // C. 身上更强 → 比当前 −N（用 U+2212，与格内差值标一致）
    await putWeapon(page, power + 90);
    row = await weaponRow(page);
    assert.ok(row.desc.endsWith("· 比当前 −90"), `更弱时应写 −90：${row.desc}`);
    assert.ok(!row.desc.includes("-90"), `差值不该用 ASCII 减号：${row.desc}`);

    // D. 同战力 → 与当前同级
    await putWeapon(page, power);
    row = await weaponRow(page);
    assert.ok(row.desc.endsWith("· 与当前同级"), `同级文案不对：${row.desc}`);

    assert.deepEqual(errors, [], `页面报错：${errors.join(" | ")}`);
    console.log("PASS ui-marks-compare A-D：空位 / 更强 +N / 更弱 −N / 同级");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(`FAIL ui-marks-compare：${error.message}`);
  process.exit(1);
});
