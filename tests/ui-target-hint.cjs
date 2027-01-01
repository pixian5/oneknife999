// 0.8.48 窄屏目标栏回归：320/360px 下“血/距/射程/自动接近中”必须两行完整显示，
// 不能被省略号吃掉；动作条高度也不能因此明显变高。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 360, height: 640 },
      { width: 390, height: 844 }
    ]) {
      const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
        await page.locator('[data-class="warrior"]').click();
        // 0.10.62：原 220ms 兼作等 deferred CSS；改等样式表、哨兵与两帧几何稳定。
        await waitForDeferredCss(page);
        const hasTarget = await page.evaluate(() => {
          const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
          const s = runtime.state;
          const entity = s.entities.find((item) => item.alive && !item.friendly && !item.npc && !item.boss);
          if (!entity) return false;
          s.player.x = entity.x + 150;
          s.player.y = entity.y;
          s.player.targetId = entity.id;
          s.player.autoAttackId = entity.id;
          return true;
        });
        assert.ok(hasTarget, `宽 ${viewport.width}：第 1 关没有普通怪`);
        // 0.10.62：原 evaluate 内 120ms 改为等目标栏文案真正更新，再等一次布局稳定后取值。
        await page.waitForFunction(() => document.querySelector("#targetHint")?.textContent?.includes("自动接近中"), null, {
          timeout: 5000
        });
        await waitForDeferredCss(page);
        const result = await page.evaluate(() => {
          const hint = document.querySelector("#targetHint");
          const bar = document.querySelector(".action-bar");
          return {
            text: hint.textContent,
            clientWidth: hint.clientWidth,
            scrollWidth: hint.scrollWidth,
            clientHeight: hint.clientHeight,
            scrollHeight: hint.scrollHeight,
            actionBarHeight: Math.round(bar.getBoundingClientRect().height)
          };
        });
        assert.ok(result, `宽 ${viewport.width}：第 1 关没有普通怪`);
        assert.match(result.text, /自动接近中/, `宽 ${viewport.width}：目标栏文案缺少自动接近：${result.text}`);
        assert.ok(
          result.scrollWidth <= result.clientWidth + 1,
          `宽 ${viewport.width}：目标栏横向被截断 ${result.scrollWidth}/${result.clientWidth}：${result.text}`
        );
        assert.ok(
          result.scrollHeight <= result.clientHeight + 1,
          `宽 ${viewport.width}：目标栏纵向被截断 ${result.scrollHeight}/${result.clientHeight}：${result.text}`
        );
        if (viewport.width <= 360) {
          assert.ok(result.clientHeight >= 24, `宽 ${viewport.width}：窄屏应换成两行，实际高 ${result.clientHeight}`);
        }
        // 0.11.369：窄屏动作条收窄（栅格行距 4→3、目标块去掉「当前目标」眉标行、怒气 label 行 3→1），
        // 150 → 143，省下的 7px 给了画布。技能键 ≥44 与提示两行不截断两条红线未动。
        assert.ok(
          result.actionBarHeight >= 138 && result.actionBarHeight <= 165,
          `宽 ${viewport.width}：动作条高度异常 ${result.actionBarHeight}`
        );
        assert.deepEqual(errors, [], `宽 ${viewport.width}：页面异常`);
        process.stdout.write(
          `TARGET HINT ${viewport.width}x${viewport.height}: PASS · 高 ${result.clientHeight} · 动作条 ${result.actionBarHeight}\n`
        );
      } finally {
        await context.close();
      }
    }
    {
      // 0.11.546：目标栏缓存签名曾用 Math.ceil(hp) 而展示用 Math.round(hp)：
      // 6.0 → 5.4 一格内 ceil 都是 6，签名不变导致早退，提示仍停在「6/10」，应为「5/10」。
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
        await page.locator('[data-class="warrior"]').click();
        await waitForDeferredCss(page);
        const ready = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          api.testApi.setPaused(true);
          const s = api.modules.runtime.state;
          const entity = s.entities.find((item) => item.alive && !item.friendly && !item.npc && !item.boss);
          if (!entity) return false;
          s.player.x = entity.x + 150;
          s.player.y = entity.y;
          s.player.targetId = entity.id;
          s.player.autoAttackId = null;
          entity.maxHp = 10;
          entity.hp = 6;
          api.testApi.renderAll();
          return true;
        });
        assert.ok(ready, "分数血量用例：第 1 关没有普通怪");
        await page.waitForFunction(() => (document.querySelector("#targetHint")?.textContent || "").startsWith("6/10"), null, {
          timeout: 5000
        });
        await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const s = api.modules.runtime.state;
          const entity = s.entities.find((item) => item.id === s.player.targetId);
          entity.hp = 5.4;
          api.testApi.renderAll();
        });
        await page.waitForTimeout(200);
        const hint = await page.evaluate(() => document.querySelector("#targetHint")?.textContent || "");
        assert.ok(hint.startsWith("5/10"), `目标血量 6 → 5.4 时提示应按 Math.round 刷新为 5/10，实际仍停在：${hint}`);
        assert.deepEqual(errors, [], "分数血量用例：页面异常");
        process.stdout.write(`TARGET HINT fractional: PASS · ${hint}\n`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
})();
