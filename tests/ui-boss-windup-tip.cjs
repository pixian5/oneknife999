// 0.11.259 回归：首领第一次蓄力时教一次「蓄力可躲」，且一辈子只教一次。
// 背景：战士普攻射程 70 < 首领可及 ≈110，近战只能贴着打；首领蓄力 0.6s 够后撤脱离。
// 模拟器把近战设成 100% 吃满普攻时灰烬主线战士 14.2 死，开了 hit&run 建模只有 0.8 死 ——
// 说明「玩家不知道能躲」比数值更致命，所以这条提示是玩法信息而不是文案装饰。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const TIP_TEXT = "蓄力可后撤躲避";

async function readToast(page) {
  return page.evaluate(() => {
    const el = document.getElementById("toast");
    return el ? el.textContent || "" : "";
  });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(200);

    // 把首领拉进接战并清零冷却，让它在 1.7s 闸门后开始蓄力。
    const armed = await page.evaluate(() => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const s = runtime.state;
      const boss = s.entities.find((entity) => entity.boss && entity.alive);
      if (!boss) return { missing: true };
      boss.aggro = true;
      boss.attackCooldown = 0;
      boss.windup = 0;
      s.player.hp = s.player.maxHp;
      s.player.x = boss.x + 60;
      s.player.y = boss.y;
      s.tipB = false;
      return { name: boss.name, reach: (boss.radius || 0) + 70, tipShown: Boolean(s.tipB) };
    });
    assert.notEqual(armed.missing, true, "测试地图没有存活的首领");

    // 等待第一次蓄力（boss 闸门 1.7s → 蓄力 0.6s），提示在蓄力开始那一刻入队。
    let firstToast = "";
    for (let i = 0; i < 24; i += 1) {
      await page.waitForTimeout(250);
      firstToast = await readToast(page);
      if (firstToast.includes("蓄力")) break;
    }
    assert.ok(firstToast.includes(TIP_TEXT), `首领蓄力时没有出现教学提示，实际 toast=「${firstToast}」`);

    const flagAfterFirst = await page.evaluate(() => Boolean(window.__ONEKNIFE_E2E__.modules.runtime.state.tipB));
    assert.equal(flagAfterFirst, true, "提示出现后 state.tipB 未置位");

    // 第二次蓄力：toast 淡出后只摘 .show 类、不清文本，所以先手动清空再等一整轮蓄力周期。
    await page.waitForTimeout(2200);
    await page.evaluate(() => {
      const el = document.getElementById("toast");
      if (el) {
        el.textContent = "";
        el.classList.remove("show");
      }
    });
    await page.waitForTimeout(3000);
    const repeatToast = await readToast(page);
    assert.equal(repeatToast.includes(TIP_TEXT), false, `首领第二次蓄力仍在重复提示：「${repeatToast}」`);

    assert.deepEqual(errors, [], "boss windup tip 测试期间页面异常");
    process.stdout.write(`UI boss windup tip: PASS · ${armed.name}\n`);
  } finally {
    await context.close();
    await browser.close();
  }
})();
