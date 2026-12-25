// 0.10.87 回归：真实施法前摇下，召唤不需要锁定目标。
// 0.10.86 的公网问题：castSkill 只把「治疗」排除在目标检查外，
// 真实前摇下空手按召唤会被「先锁定一个目标」挡住；e2e 默认 fastcast 看不到。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1&realcast=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.locator('[data-class="taoist"]').click();
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), { timeout: 15000 });

  await page.bringToFront();
  await page.keyboard.press("k");
  await page.locator('[data-summon-rune="twin"]').waitFor({ state: "visible", timeout: 15000 });
  // 0.11.323：技能面板会随 renderAll 重建，定位到的按钮可能在 click 前被替换成新节点（点击落在已脱离文档的元素上，
  // rune 永远不生效）。全量套件在 2 核机满载时实测过一次 30s 超时，单跑必过。改成「查到就点、没生效就再点」。
  await page.waitForFunction(
    () => {
      const api = window.__ONEKNIFE_E2E__;
      if (api.testApi.state().player.runes?.summon === "twin") return true;
      document.querySelector('[data-summon-rune="twin"]')?.click();
      return false;
    },
    null,
    { timeout: 15000 }
  );
  await page.keyboard.press("Escape");

  const before = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.resource);
  await page.keyboard.press("2");
  // realcast 有起手 + 后摇；等到两只骨卫真正进入实体列表，而不是只等固定毫秒。
  await page.waitForFunction(
    () => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      return state.entities.filter((entity) => entity.alive && entity.friendly && entity.summoned).length === 2;
    },
    { timeout: 8000 }
  );

  const result = await page.evaluate(() => {
    const state = window.__ONEKNIFE_E2E__.testApi.state();
    const guards = state.entities.filter((entity) => entity.alive && entity.friendly && entity.summoned);
    return {
      resource: state.player.resource,
      rune: state.player.runes?.summon,
      guards: guards.map((guard) => ({ id: guard.id, ratio: guard.ratio, summonLife: guard.summonLife, x: guard.x })),
      events: window.__ONEKNIFE_E2E__.timeline(30).map((entry) => entry.text)
    };
  });

  assert.equal(result.rune, "twin");
  assert.equal(result.guards.length, 2, `真实前摇下双弱应召出 2 只，实际 ${result.guards.length}`);
  assert.notEqual(result.guards[0].id, result.guards[1].id, "两只骨卫 id 不能重复");
  assert.notEqual(result.guards[0].x, result.guards[1].x, "两只骨卫应分列左右");
  for (const guard of result.guards) {
    assert.equal(guard.ratio, 0.22, `双弱每只应为 22% 伤害，实际 ${guard.ratio}`);
    assert.ok(guard.summonLife > 7 && guard.summonLife <= 10, `双弱存活应约 10 秒，实际 ${guard.summonLife}`);
  }
  assert.ok(result.resource < before, "召唤应扣除符力");
  assert.ok(
    result.events.some((text) => text.includes("骨卫在场景中现身")),
    "时间线缺少召唤事件"
  );
  assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);

  process.stdout.write(
    `SUMMON-REALCAST PASS 空手召唤 ${result.guards.length} 只，符力 ${Math.round(before)} → ${Math.round(result.resource)}\n`
  );
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
