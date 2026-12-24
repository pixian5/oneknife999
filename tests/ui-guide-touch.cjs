// 0.11.68 新手引导按平台分流：手机端没有键盘，引导条却教「WASD / 方向键」。
// 锁三件事：
//   1. 粗指针（触摸）竖屏：引导条出现「摇杆」且不得出现 WASD / 方向键；
//   2. 粗指针横屏矮视口：用单行短文案，同样不得教键盘；
//   3. 桌面（细指针）：仍保留 WASD 完整操作说明。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  // 0.11.88：320×480 是「画布被引导横幅吃掉最多」的一档（改前 38.3%），必须留在矩阵里。
  { name: "phone-320x480", width: 320, height: 480, touch: true },
  { name: "phone-390x844", width: 390, height: 844, touch: true },
  { name: "landscape-480x320", width: 480, height: 320, touch: true },
  { name: "desktop-1440x900", width: 1440, height: 900, touch: false }
];

async function audit(browser, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: viewport.touch,
    isMobile: viewport.touch
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  // 引导条由 HUD 懒包渲染；等到有真实文案再取样，避免读占位。
  await page.waitForFunction(() => (document.querySelector("#guideBanner")?.textContent || "").trim().length > 0, null, { timeout: 20000 });
  // 0.11.274：文案落 DOM 与去 hidden 不一定是同一帧（懒包先写内容后显形）。
  // 全套件并发时出现过「有文案但 hidden 还没摘」的偶发红，这里直接等「可见」，
  // 真不显形则超时后由下面的断言报出真实状态。
  await page
    .waitForFunction(
      () => {
        const banner = document.querySelector("#guideBanner");
        return Boolean(banner) && !banner.classList.contains("hidden") && (banner.textContent || "").trim().length > 0;
      },
      null,
      { timeout: 5000 }
    )
    .catch(() => {});
  const guide = await page.evaluate(() => {
    const banner = document.querySelector("#guideBanner");
    return {
      hidden: banner.classList.contains("hidden"),
      text: banner.textContent.replace(/\s+/g, " ").trim(),
      step: document.querySelector("#guideStep")?.textContent?.trim() || ""
    };
  });
  assert.equal(guide.hidden, false, `${viewport.name}：新档没显示新手引导`);
  // 0.11.86：第 1–3 步只由引导条承载，不许再弹一条重复的引导 Toast。
  // 竖屏此前没有这条豁免：390×844 实测同一句话在引导条与 Toast 里各一份，
  // 底部 Toast 还压住技能栏第 3/4 槽。这里按「可见 + 文案含新手引导」判，
  // 避免把已隐藏但保留上次文案的 toast 节点误判成弹过。
  const guideToast = await page.evaluate(() => {
    const node = document.querySelector("#toast");
    if (!node) return { present: false, showing: false, text: "" };
    const style = getComputedStyle(node);
    return {
      present: true,
      showing: node.classList.contains("show") && style.display !== "none" && style.visibility !== "hidden",
      text: node.textContent.replace(/\s+/g, " ").trim()
    };
  });
  assert.equal(
    guideToast.showing && /新手引导/.test(guideToast.text),
    false,
    `${viewport.name}：第 1 步又弹了与引导条重复的 Toast——「${guideToast.text}」`
  );
  assert.equal(guide.step, "1/3", `${viewport.name}：引导步骤不是第一步——${guide.step}`);
  if (viewport.touch) {
    assert.ok(guide.text.includes("摇杆"), `${viewport.name}：触摸端引导没写摇杆——${guide.text}`);
    // 0.11.88：窄竖屏改用单行短文案，前缀「第一步：」应当已经去掉。
    if (viewport.width <= 360) {
      assert.equal(/^第一步：/.test(guide.text), false, `${viewport.name}：窄竖屏仍用长版文案——${guide.text}`);
    }
    for (const banned of ["WASD", "方向键"]) {
      assert.ok(!guide.text.includes(banned), `${viewport.name}：触摸端引导还在教键盘「${banned}」——${guide.text}`);
    }
    assert.ok(!guide.text.includes("按 X"), `${viewport.name}：触摸端引导还在教「按 X」——${guide.text}`);
  } else {
    assert.ok(guide.text.includes("WASD"), `${viewport.name}：桌面引导丢了 WASD——${guide.text}`);
  }
  // 0.11.88：引导横幅压在画布上，窄竖屏画布本来就矮（320×480 只有 69–115 高），
  // 覆盖率必须压在一成左右，否则等于把战斗区盖住。改前这一档实测 38.3%。
  if (viewport.width <= 360) {
    const cover = await page.evaluate(() => {
      const b = document.querySelector("#guideBanner").getBoundingClientRect();
      const c = document.querySelector("canvas").getBoundingClientRect();
      const overlap =
        Math.max(0, Math.min(b.right, c.right) - Math.max(b.left, c.left)) *
        Math.max(0, Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top));
      return Number(((overlap / (c.width * c.height)) * 100).toFixed(1));
    });
    assert.ok(cover <= 12, `${viewport.name}：引导横幅占画布 ${cover}%，超过 12% 上限`);
  }

  // 第 2/3 步的文案同样要按平台分流：手机上不能再出现「按 X」「按 F」。
  const steps = [];
  for (const step of [2, 3]) {
    await page.evaluate((next) => {
      const api = window.__ONEKNIFE_E2E__;
      api.modules.runtime.state.player.guideStep = next;
    }, step);
    await page.waitForFunction((next) => document.querySelector("#guideStep")?.textContent?.trim() === `${next}/3`, step, {
      timeout: 10000
    });
    const text = await page.evaluate(() => document.querySelector("#guideBanner")?.textContent?.replace(/\s+/g, " ").trim() || "");
    steps.push(text);
    if (viewport.touch) {
      assert.ok(!/按\s*[XF]/.test(text), `${viewport.name}：触摸端第 ${step} 步仍在教键盘——${text}`);
      assert.ok(text.includes(step === 2 ? "普攻" : "F 交互"), `${viewport.name}：触摸端第 ${step} 步没指向真实控件——${text}`);
    }
  }
  assert.equal(errors.length, 0, `${viewport.name}：页面报错 ${errors.join(" | ")}`);
  await context.close();
  return { name: viewport.name, text: guide.text, steps };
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
