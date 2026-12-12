// 0.10.86 回归：道士召唤二选一。
// 覆盖「技能面板双弱 → 存档字段 → 一次召唤 2 只 → 各自 22% / 10 秒 → 切回单强」。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.locator('[data-class="taoist"]').click();
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), { timeout: 15000 });

  await page.keyboard.press("k");
  await page.locator('[data-summon-rune="twin"]').waitFor({ state: "visible", timeout: 15000 });
  await page.locator('[data-summon-rune="twin"]').click();
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().player.runes?.summon === "twin");

  // 切回单强再切双弱，确认按钮与存档字段双向可切。
  await page.locator('[data-summon-rune="single"]').click();
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().player.runes?.summon === "single");
  await page.locator('[data-summon-rune="twin"]').click();
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().player.runes?.summon === "twin");
  await page.keyboard.press("Escape");

  const before = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.resource);
  await page.keyboard.press("2");
  await page.waitForTimeout(500);

  const result = await page.evaluate(() => {
    const state = window.__ONEKNIFE_E2E__.testApi.state();
    const guards = state.entities.filter((entity) => entity.alive && entity.friendly && entity.summoned);
    return {
      resource: state.player.resource,
      rune: state.player.runes?.summon,
      guards: guards.map((guard) => ({
        id: guard.id,
        ratio: guard.ratio,
        summonLife: guard.summonLife,
        x: guard.x
      })),
      events: window.__ONEKNIFE_E2E__.timeline(20).map((entry) => entry.text)
    };
  });

  assert.equal(result.rune, "twin");
  assert.equal(result.guards.length, 2, `双弱应召出 2 只，实际 ${result.guards.length}`);
  assert.notEqual(result.guards[0].id, result.guards[1].id, "两只骨卫 id 不能重复");
  assert.notEqual(result.guards[0].x, result.guards[1].x, "两只骨卫应分列左右");
  for (const guard of result.guards) {
    assert.equal(guard.ratio, 0.22, `双弱每只应为 22% 伤害，实际 ${guard.ratio}`);
    assert.ok(guard.summonLife > 8 && guard.summonLife <= 10, `双弱存活应约 10 秒，实际 ${guard.summonLife}`);
  }
  assert.ok(result.resource < before, "召唤应扣除符力");
  assert.ok(
    result.events.some((text) => text.includes("骨卫在场景中现身")),
    "时间线缺少召唤事件"
  );
  assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);

  process.stdout.write(`SUMMON-RUNE PASS 双弱 ${result.guards.length} 只，符力 ${Math.round(before)} → ${Math.round(result.resource)}\n`);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
