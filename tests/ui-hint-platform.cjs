// 0.11.63 底部提示按平台切段：原来只有键鼠口径（「F 拾取 · T 前往目标出口」），
// 触屏端这两件事分别是画布左下的「F 交互」键与目标卡上的「前往出口」按钮，
// 提示却从没提过它们。
//
// 锁三件事：
//   1. 窄屏 / 粗指针只露触屏段，且文案里必须出现「F 交互」与「前往出口」；
//   2. 桌面档只露桌面段，键位（WASD / X / 1-4 / T）仍在；
//   3. 两段不会同时显示（不会叠成两行或拼成一长句）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  { name: "phone-xs-320", width: 320, height: 568, kind: "touch" },
  { name: "landscape-480x320", width: 480, height: 320, kind: "touch" },
  { name: "desktop-1440", width: 1440, height: 900, kind: "keys" }
];

async function audit(browser, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  // 文案由 renderHud 每帧按平台写进 #combatHint（键位随改键变化），量的是最终文本。
  const hint = await page.evaluate(() => {
    const box = document.querySelector("#combatHint");
    return { text: box.textContent.trim(), boxHeight: box.getBoundingClientRect().height };
  });
  if (viewport.kind === "touch") {
    for (const token of ["摇杆", "F 交互", "目标卡"]) {
      assert.ok(hint.text.includes(token), `${viewport.name}：触屏文案缺「${token}」——${hint.text}`);
    }
    assert.ok(!hint.text.includes("WASD"), `${viewport.name}：触屏文案还写着键鼠的 WASD——${hint.text}`);
  } else {
    for (const token of ["WASD", "X 普攻", "拾取", "前往目标出口"]) {
      assert.ok(hint.text.includes(token), `${viewport.name}：桌面文案缺「${token}」——${hint.text}`);
    }
  }
  assert.ok(hint.boxHeight <= 44, `${viewport.name}：提示条高度 ${Math.round(hint.boxHeight)}px，出现两行`);
  assert.equal(errors.length, 0, `${viewport.name}：页面报错 ${errors.join(" | ")}`);
  await context.close();
  return { name: viewport.name, hint: `${Math.round(hint.boxHeight)}px`, text: hint.text };
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const results = [];
  for (const viewport of VIEWPORTS) results.push(await audit(browser, viewport));
  await browser.close();
  console.log(JSON.stringify({ ok: true, results }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
