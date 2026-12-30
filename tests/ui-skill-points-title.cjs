// 0.11.300 回归：技能面板里「点不动」的按钮必须自带解释。
//
// 背景：技能点用完时，升级按钮是 `disabled` 的「升级（1 点）」——等于告诉玩家「差 1 点」，
// 却不说点从哪来。这和 0.11.297 的药水按钮、0.11.299 的重铸按钮、0.11.300 的印记兑换行是同一类缺口：
// **disabled 的按钮不写原因，玩家只能猜**。
//
// 本用例验三态：
//   A. 缺点数 → disabled + title「技能点不足：每升 1 级 +1 点」；
//   B. 有点数 → 可点、且**不留 title**（空 title 会吞掉浏览器默认提示，0.11.297 踩过）；
//   C. 满级 → 文本「已满级」，不再加 title（文本已解释，加 title 是噪音）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 读技能面板每一行：名字、按钮文本、disabled、title
const readRows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("#skillModalList [data-upgrade-skill]")].map((btn) => ({
      index: Number(btn.dataset.upgradeSkill),
      text: btn.textContent || "",
      disabled: Boolean(btn.disabled),
      title: btn.getAttribute("title") || "",
      aria: btn.getAttribute("aria-label") || ""
    }))
  );

// 改技能状态后重开面板：面板是懒渲染，改动后要等目标状态真的挂上再断言
async function openSkillPanel(page, patch) {
  await page.evaluate((next) => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const st = api.state();
    if (next.skillPoints !== undefined) st.player.skillPoints = next.skillPoints;
    if (next.skillLevels !== undefined) st.player.skillLevels = next.skillLevels;
    api.renderAll();
  }, patch);
  // 面板已开着时再按 K 不会重建，先关再开
  await page.evaluate(() => {
    const modal = document.querySelector("#skillModal");
    if (modal && !modal.classList.contains("hidden")) document.querySelector("[data-close-skill]")?.click();
  });
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelectorAll("#skillModalList [data-upgrade-skill]").length > 0, null, { timeout: 15000 });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);

    // A. 0 点、全部未满级 → 每行 disabled，且 title 说明点数从哪来
    await openSkillPanel(page, { skillPoints: 0, skillLevels: [0, 0, 0, 0] });
    const poor = await readRows(page);
    assert.ok(poor.length >= 3, `技能面板应至少有 3 个技能：${JSON.stringify(poor)}`);
    // 0.11.486：屏幕阅读器要听得出「升的是哪个技能」，否则六行按钮读起来一模一样。
    for (const row of poor) {
      assert.ok(row.aria, `第 ${row.index + 1} 行升级按钮没有 aria-label（读屏只会念「升级（1 点）」）`);
      assert.ok(/Lv\.\d+/.test(row.aria), `第 ${row.index + 1} 行 aria-label 缺等级：${row.aria}`);
    }
    assert.equal(
      new Set(poor.map((row) => row.aria)).size,
      poor.length,
      `各行 aria-label 应互不相同：${JSON.stringify(poor.map((r) => r.aria))}`
    );
    assert.ok(
      poor.every((row) => row.disabled),
      `0 点时全部升级按钮都应 disabled：${JSON.stringify(poor)}`
    );
    assert.ok(
      poor.every((row) => row.title === "技能点不足：每升 1 级 +1 点"),
      `0 点时每个按钮都要说明点数来源：${JSON.stringify(poor.map((row) => row.title))}`
    );

    // B. 有 1 点 → 可点，且不能留空 title
    await openSkillPanel(page, { skillPoints: 1, skillLevels: [0, 0, 0, 0] });
    const rich = await readRows(page);
    assert.ok(
      rich.every((row) => !row.disabled),
      `有点数时应可升级：${JSON.stringify(rich)}`
    );
    assert.ok(
      rich.every((row) => row.title === ""),
      `可点的按钮不该带任何 title（空串也不能留）：${JSON.stringify(rich.map((row) => row.title))}`
    );

    // C. 满级 → 文案「已满级」，且不加 title
    await openSkillPanel(page, { skillPoints: 3, skillLevels: [10, 0, 0, 0] });
    const maxedRows = await readRows(page);
    const maxed = maxedRows.find((row) => row.index === 0);
    const normal = maxedRows.find((row) => row.index === 1);
    assert.ok(maxed, `应有 0 号技能行：${JSON.stringify(maxedRows)}`);
    assert.equal(maxed.text, "已满级", `满级按钮文案应为「已满级」：${maxed.text}`);
    assert.ok(maxed.disabled, "满级按钮应 disabled");
    assert.equal(maxed.title, "", `满级由文案解释，不该再加 title：${maxed.title}`);
    assert.ok(normal && !normal.disabled && normal.title === "", `其他行有点数时应可点且无 title：${JSON.stringify(normal)}`);

    assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
    await context.close();
    console.log("ui-skill-points-title: PASS");
  } finally {
    await browser.close();
  }
})();
