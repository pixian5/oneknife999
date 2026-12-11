// 0.10.35：4× CPU 冷启动长任务门禁。
// 口径：390×844、冷 context、禁 Service Worker，从导航开始统计到选职业后 4.5s。
// 每次采样取「全窗口」最长 longtask（含首屏布局、职业选择、首帧与 HUD 补齐），
// 3 次全部 ≤300ms 才通过；任何一次超线都失败，避免只看中位数掩盖尾部。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const MAX_MS = Number(process.env.ONEKNIFE_LONGTASK_MAX || 300);
const SAMPLES = Number(process.env.ONEKNIFE_LONGTASK_SAMPLES || 3);

const INIT = `
  window.__lt = [];
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__lt.push({ start: entry.startTime, duration: entry.duration });
      }
    }).observe({ type: "longtask", buffered: true });
  } catch (error) {}
`;

async function sample(browser, index) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block"
  });
  const page = await context.newPage();
  await page.addInitScript(INIT);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForSelector(".class-option", { state: "visible", timeout: 20000 });
  await page.locator(".class-option").first().click();
  await page.waitForTimeout(4500);
  const entries = await page.evaluate(() => window.__lt);
  await context.close();

  assert.ok(entries.length >= 1, `第 ${index} 次采样没有 longtask 记录，观测器可能未生效`);
  const longest = entries.reduce((best, entry) => (entry.duration > best.duration ? entry : best));
  console.log(`LONGTASK sample ${index}: ${Math.round(longest.duration)}ms @ ${Math.round(longest.start)}ms（共 ${entries.length} 条）`);
  return Math.round(longest.duration);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const results = [];
    for (let index = 1; index <= SAMPLES; index += 1) results.push(await sample(browser, index));
    const worst = Math.max(...results);
    assert.ok(worst <= MAX_MS, `严格全窗最长 longtask ${results.join("/")}ms，超过 ${MAX_MS}ms 门禁（4× CPU、390×844、3 次采样）`);
    console.log(`ALL LONGTASK SAMPLES PASSED: ${results.join("/")}ms ≤ ${MAX_MS}ms`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
