// 0.11.87：0.11.86 把「1–3 步弹引导 Toast」改成一律静默后，只剩代码层断言守着
// `if (step !== 99) return;` 这句话还在。但这句话有两种写坏的方式断言都抓不到：
//   ① 有人把整个函数改成 `return;`（99 步也不弹）——源码里那句话没了才算红，改成 `if (true) return;` 就漏了；
//   ② 有人把 99 的文案删了——`if (texts[nextStep])` 会让 99 步静默，同样只有形态断言能看。
// 本用例走真实流程：1→2→3 断言不弹，99 断言必须弹且文案正确、引导条收起。
//
// 触发方式：E2E 桥的 `modules.guide.advance()`（0.11.87 新增）。不模拟位移/击杀，
// 因为 advanceGuide 内部只做「步骤校验 → 写 state → 弹/不弹 → 落盘 → 重渲染」，与推进来源无关。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

async function readState(page) {
  return page.evaluate(() => {
    const banner = document.querySelector("#guideBanner");
    const toast = document.querySelector("#toast");
    const style = toast ? getComputedStyle(toast) : null;
    return {
      step: window.__ONEKNIFE_E2E__.modules.runtime.state.player.guideStep,
      bannerHidden: banner ? banner.classList.contains("hidden") : null,
      bannerStep: document.querySelector("#guideStep")?.textContent?.trim() || "",
      toastShowing: Boolean(toast) && toast.classList.contains("show") && style.display !== "none" && style.visibility !== "hidden",
      toastText: toast ? toast.textContent.replace(/\s+/g, " ").trim() : ""
    };
  });
}

async function advance(page, next) {
  await page.evaluate((step) => window.__ONEKNIFE_E2E__.modules.guide.advance(step), next);
  // 不用固定 sleep 猜渲染：等状态与 DOM 各自落到目标形态。
  // 99 步引导条收起（hidden），1–3 步则等步骤标签变成 N/3。
  await page.waitForFunction(
    (step) => {
      if (window.__ONEKNIFE_E2E__.modules.runtime.state.player.guideStep !== step) return false;
      const banner = document.querySelector("#guideBanner");
      if (step === 99) return Boolean(banner && banner.classList.contains("hidden"));
      return (document.querySelector("#guideStep")?.textContent || "").trim() === `${step}/3`;
    },
    next,
    { timeout: 5000 }
  );
  return readState(page);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.waitForFunction(() => (document.querySelector("#guideBanner")?.textContent || "").trim().length > 0, null, {
    timeout: 20000
  });

  const s1 = await readState(page);
  assert.equal(s1.step, 1, `新档引导应停在第 1 步，实际 ${s1.step}`);
  assert.equal(s1.toastShowing && /新手引导/.test(s1.toastText), false, `第 1 步不该弹引导 Toast：「${s1.toastText}」`);

  const s2 = await advance(page, 2);
  assert.equal(s2.bannerStep, "2/3", `第 2 步引导条没更新：${s2.bannerStep}`);
  assert.equal(s2.toastShowing && /新手引导/.test(s2.toastText), false, `第 2 步不该弹引导 Toast：「${s2.toastText}」`);

  const s3 = await advance(page, 3);
  assert.equal(s3.bannerStep, "3/3", `第 3 步引导条没更新：${s3.bannerStep}`);
  assert.equal(s3.toastShowing && /新手引导/.test(s3.toastText), false, `第 3 步不该弹引导 Toast：「${s3.toastText}」`);

  // 99：引导条收起，收尾反馈只能靠 Toast——这里必须弹。
  const s99 = await advance(page, 99);
  assert.equal(s99.step, 99, `引导没走到完成态，实际 ${s99.step}`);
  assert.equal(s99.bannerHidden, true, "引导完成后引导条应隐藏");
  assert.equal(s99.toastShowing, true, `引导完成必须弹收尾 Toast，实际没弹（文案「${s99.toastText}」）`);
  assert.ok(/引导完成/.test(s99.toastText), `收尾 Toast 文案不对：「${s99.toastText}」`);

  assert.equal(errors.length, 0, `页面报错 ${errors.join(" | ")}`);
  await context.close();
  await browser.close();
  console.log(JSON.stringify({ ok: true, steps: [s1.step, s2.bannerStep, s3.bannerStep, s99.step], finalToast: s99.toastText }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
