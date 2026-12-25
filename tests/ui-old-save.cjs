// 0.11.315 回归：老存档能否直接载入当前版本（为一次 25 版的积压部署兜底）。
//
// 背景：线上仍是 0.11.289，积压 0.11.290–0.11.315 会在解锁后一次跳完。玩家本地存档是 0.11.289 时期写的，
// 而 0.11.290+ 陆续加了难度档 / 图鉴 / 深层层数 / 印记与重铸相关字段。这里锁三条契约：
//   A. 缺字段的老档（saveVersion=4，但没有 difficulty / bestiary / abyssBest / abyssFloor / abyssRun
//      / player.marks / player.reforgeLocks / player.reforgeScroll）载入后不报错、不弹「存档损坏」；
//   B. 关键 HUD 数字不是 NaN / undefined（缺字段被 clamp 成 0 或默认值，而不是把算式带崩）；
//   C. 面板（装备 / 背包 / 商店）能正常渲染，且档里写进去的金币与物品还在。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);

    // 先拿一份当前版本真实写出的存档结构，再把它「退化」成 0.11.289 的形状：
    // 只删字段、不改结构，最接近老玩家的真实存档（不手搓字段名，避免夹具本身写错）。
    const raw = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
    assert.ok(raw, "进游戏后应已写出存档");
    const legacy = JSON.parse(raw);
    for (const field of ["difficulty", "bestiary", "abyssBest", "abyssFloor", "abyssRun"]) delete legacy[field];
    for (const field of ["marks", "reforgeLocks", "reforgeScroll"]) delete legacy.player[field];
    legacy.player.gold = 777;
    legacy.inventory = [{ id: "legacy-1", name: "旧甲", slot: "armor", quality: "white", color: "#cdd6d5", power: 40, desc: "旧档物品" }];
    await page.evaluate(({ key, payload }) => localStorage.setItem(key, payload), { key: SAVE_KEY, payload: JSON.stringify(legacy) });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.(), null, { timeout: 20000 });
    await page.waitForTimeout(1200);

    // A：不能把老档判成坏档（那会直接把玩家进度清掉），也不能报错。
    const notice = await page.evaluate(() => document.querySelector("#saveNotice")?.textContent || "");
    assert.ok(!/损坏|无法读取|已重置/.test(notice), `老档被当成坏档了：${notice}`);
    assert.deepEqual(errors, [], `载入老档页面报错：${errors.join(" | ")}`);

    // B：HUD 数字被 clamp 成默认值，而不是 NaN / undefined。
    const hud = await page.evaluate(() => {
      const text = (sel) => document.querySelector(sel)?.textContent || "";
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      return {
        gold: text("#goldText").trim(),
        level: state.player.level,
        marks: state.player.marks,
        difficulty: state.difficulty,
        abyssFloor: state.abyssFloor,
        sin: state.player.sin
      };
    });
    assert.equal(hud.gold, "777", `存档金币没载入：${hud.gold}`);
    for (const [key, value] of Object.entries(hud)) {
      assert.ok(!/NaN|undefined/.test(String(value)), `HUD 里出现非法值 ${key}=${value}`);
    }
    assert.equal(typeof hud.marks, "number", `印记应被补成数字：${hud.marks}`);
    assert.equal(hud.difficulty, "normal", `难度应回落到 normal：${hud.difficulty}`);
    assert.equal(hud.abyssFloor, 0, `深层层数应回落到 0：${hud.abyssFloor}`);

    // C：面板能渲染，且档里的物品还在（背包没被清空）。
    const panels = await page.evaluate(() => {
      window.__ONEKNIFE_E2E__.testApi.renderAll();
      const slots = [...document.querySelectorAll("#inventoryGrid .inventory-slot")]
        .filter((el) => !el.classList.contains("empty"))
        .map((el) => (el.getAttribute("title") || "").split("：")[0]);
      // 只看「叶子 + 可见」元素：<script> 里的源码注释也算 body.textContent，
      // 直接搜全文会把 JS 注释里的 undefined 当缺陷（第一次就踩了）。
      const badText = [...document.querySelectorAll("body *")]
        .filter((el) => el.children.length === 0 && !/^(SCRIPT|STYLE|TEMPLATE)$/.test(el.tagName))
        .some((el) => el.offsetParent !== null && /NaN|undefined/.test(el.textContent || ""));
      return { slots, badText };
    });
    assert.ok(panels.slots.includes("旧甲"), `背包里应保留老档物品：${JSON.stringify(panels.slots)}`);
    assert.equal(panels.badText, false, "页面上出现了 NaN / undefined 文案");

    console.log("PASS ui-old-save A-C：老档可载入 + HUD 无非法值 + 面板与物品保留");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(`FAIL ui-old-save：${error.message}`);
  process.exit(1);
});
