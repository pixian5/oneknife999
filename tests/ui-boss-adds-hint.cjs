// 0.8.50 回归：清完 8/8 后，目标卡必须提示首领附近还有几只小怪，避免新手被围死。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(220);
    const count = await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const s = runtime.state;
      const progress = runtime.mapProgress();
      progress.kills = progress.need;
      const boss = s.entities.find((entity) => entity.boss && entity.alive);
      const adds = boss ? s.entities.filter((entity) => entity.alive && !entity.boss && !entity.friendly && !entity.npc) : [];
      if (!boss || adds.length < 2) return { missing: true };
      // 0.11.500：小怪会自己往玩家身上走，摆好坐标后 200ms 内可能又挤进 260px，
      // 于是「300px 外的两只不应计入」偶发读到「首领附近还有」。先冻住行动（速度归零、不再索敌），
      // 坐标才是稳定的量具；冻不住的话量的是「这两只此刻走到了哪」，不是阈值本身。
      for (const add of adds) {
        add.aggro = false;
        add.speed = 0;
        add.attackTimer = 999;
        add.windup = 0;
      }
      // 把所有小怪先挪远，只留一只在 230px（旧 180 阈值会漏、260 应命中），另一只在 300px 外。
      for (const add of adds) {
        add.x = boss.x + 600;
        add.y = boss.y + 200;
      }
      // 0.11.508：固定 setTimeout(200) 改成条件轮询（rAF 等到文案到位或超时）。
      // 全量 UI 148/149 那次 boss-adds 在 2 worker 并行下 200ms 内没等到重绘，
      // 读到的是上一帧的「清剿区域怪物 0/8」；隔离复跑 3/3 PASS。超时仍返回实际文案，留给断言报出来。
      const readObjective = () => document.querySelector("#mapObjective").textContent.replace(/\s+/g, " ").trim();
      const waitObjective = async (predicate, timeoutMs = 2500) => {
        const started = performance.now();
        let text = readObjective();
        while (!predicate(text) && performance.now() - started < timeoutMs) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          text = readObjective();
        }
        return text;
      };
      adds[0].x = boss.x + 230;
      adds[0].y = boss.y;
      adds[1].x = boss.x + 300;
      adds[1].y = boss.y;
      const nearText = await waitObjective((text) => /首领附近还有 1 只小怪/.test(text));
      // 把 230px 的那只也推到 300px，目标卡应回到“前往首领区域”。
      adds[0].x = boss.x + 300;
      adds[1].x = boss.x + 300;
      const farText = await waitObjective((text) => !/首领附近还有/.test(text) && /前往首领区域完成关卡/.test(text));
      return { missing: false, nearText, farText };
    });
    assert.ok(!count.missing, "测试地图首领或小怪不足，无法验证提示");
    assert.match(count.nearText, /首领附近还有 1 只小怪/, `230px 小怪未被 260 阈值统计：${count.nearText}`);
    assert.match(count.nearText, /先清小怪或用范围技能/, `目标卡缺少处理建议：${count.nearText}`);
    assert.doesNotMatch(count.farText, /首领附近还有/, `300px 小怪不应计入提示：${count.farText}`);
    assert.match(count.farText, /前往首领区域完成关卡/, `无小怪时未回到前往首领区域：${count.farText}`);
    assert.deepEqual(errors, [], "boss adds hint 测试期间页面异常");
    process.stdout.write(`UI boss adds hint: PASS · 230px 命中 / 300px 排除\n`);
  } finally {
    await context.close();
    await browser.close();
  }
})();
