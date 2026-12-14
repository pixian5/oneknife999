// 0.11.33：390px 宽下玩家名片称号折行回归。
//
// 背景：名片 eyebrow 已经显示职业名「战士」，称号又拼成「战士 · 灰烬旅人」，
// 在 390px 卡片里只剩 93px，最后一个「人」被挤到第二行。修法是不再重复职业名，
// 只显示「灰烬旅人」，并保留单行省略兜底。本用例在 390/360/320 三个宽度锁住：
// 职业名与称号各就各位、称号只有一行、没有横向裁切。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function readTitle(page) {
  return page.evaluate(() => {
    const eyebrow = document.querySelector("#className");
    const name = document.querySelector("#playerName");
    const card = document.querySelector(".player-card");
    if (!eyebrow || !name || !card) throw new Error("名片节点缺失");
    const style = getComputedStyle(name);
    const range = document.createRange();
    range.selectNodeContents(name);
    const lines = [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0).length;
    const nameRect = name.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    return {
      eyebrow: eyebrow.textContent.trim(),
      title: name.textContent.trim(),
      lines,
      whiteSpace: style.whiteSpace,
      scrollWidth: name.scrollWidth,
      clientWidth: name.clientWidth,
      nameRight: Number(nameRect.right.toFixed(1)),
      cardRight: Number(cardRect.right.toFixed(1))
    };
  });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  try {
    await enterGame(page, BASE_URL);
    // 0.11.81：同上，量几何前先等 deferred 真落地，不靠固定 sleep。
    await ensureDeferredCss(page);
    // 0.11.81：HUD/动作条/提示条的样式都在 deferred，此前靠下面的固定 sleep 猜样式到没到。
    await ensureDeferredCss(page);
    const measured = {};
    for (const width of [390, 360, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(120);
      const info = await readTitle(page);
      measured[width] = info;
      assert.equal(info.eyebrow, "战士", `${width}px 职业名应为「战士」，实际「${info.eyebrow}」`);
      assert.equal(info.title, "灰烬旅人", `${width}px 称号不应重复职业名，实际「${info.title}」`);
      assert.equal(info.lines, 1, `${width}px 称号折成 ${info.lines} 行`);
      assert.equal(info.whiteSpace, "nowrap", `${width}px 称号未启用单行省略兜底`);
      assert.ok(info.scrollWidth <= info.clientWidth + 1, `${width}px 称号被横向裁切：${info.scrollWidth} > ${info.clientWidth}`);
      assert.ok(info.nameRight <= info.cardRight, `${width}px 称号超出玩家名片右边界`);
    }
    assert.deepEqual(errors, [], `页面报错：${errors.join(" | ")}`);
    console.log("ui-player-card-title: OK", JSON.stringify(measured));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
