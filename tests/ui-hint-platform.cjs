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
  // 0.11.75：原来这里只按宽度分「touch / keys」，上下文没开 hasTouch——`(pointer: coarse)` 永远是 false，
  // 所谓触摸档其实跑的是窄桌面。改成真触摸上下文（与真机同一条查询），否则测的不是它声称的东西。
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: viewport.kind === "touch",
    isMobile: viewport.kind === "touch"
  });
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
    for (const token of ["普攻", "拾取", "目标卡"]) {
      assert.ok(hint.text.includes(token), `${viewport.name}：触屏文案缺「${token}」——${hint.text}`);
    }
    assert.ok(!hint.text.includes("WASD"), `${viewport.name}：触屏文案还写着键鼠的 WASD——${hint.text}`);
    // 0.11.63 曾把触屏提示改成「F 交互」，cda53a6 又改回跟随屏幕按钮角标（X / F）。
    // 现在锁「提示里的角标必须与屏幕按钮上的字一致」：按钮写 X，提示也必须写 X。
    const badges = await page.evaluate(() => ({
      coarse: matchMedia("(hover: none) and (pointer: coarse)").matches,
      attack: (document.querySelector("#normalAttackBtn")?.textContent || "").trim().charAt(0),
      interact: (document.querySelector(".canvas-interact")?.textContent || "").trim().charAt(0)
    }));
    assert.equal(badges.coarse, true, `${viewport.name}：hasTouch 上下文里 (pointer: coarse) 仍为 false`);
    assert.equal(badges.attack, "X", `${viewport.name}：普攻按钮角标不是 X——${badges.attack}`);
    assert.equal(badges.interact, "F", `${viewport.name}：交互按钮角标不是 F——${badges.interact}`);
    assert.ok(hint.text.includes(`${badges.attack} 普攻`), `${viewport.name}：提示与普攻按钮角标不一致——${hint.text}`);
    assert.ok(hint.text.includes(`${badges.interact} 拾取`), `${viewport.name}：提示与交互按钮角标不一致——${hint.text}`);
  } else {
    for (const token of ["WASD", "X 普攻", "拾取", "换图"]) {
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
