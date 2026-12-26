// 0.11.77：法师 6 技能槽在窄屏的布局回归。
// 背景：战士/道士 4 槽在 320 档刚好一行（4×72 + 间距），法师 6 槽在 ≤390 必然折成两行；
// 动作条高度从 150 涨到 196，底部只剩 5px 余量。若将来有人给动作条加 nowrap 或加大按钮，
// 第 5/6 个技能会被裁到屏幕外——而现有 ui-landscape-game 只量横屏、且是 4 槽档位。
// 锁五件事：① 6 个技能键都在；② 每个键命中区 ≥44×44 且中心可点；③ 动作条底边不出屏；
// ④ 页面无横向溢出；⑤ 桌面 1440 仍是单行（反证窄屏折行是宽度驱动，不是写死）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const NARROW = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 }
];
// 法师存档带满 10 级技能，槽位是 6（战士/道士仍是 4）。
const payload = require("../saves/mage-100-complete.json");
const SAVE_KEY = "oneknife999-prototype-save-v4";

async function boot(browser, viewport) {
  const context = await browser.newContext({
    viewport,
    hasTouch: viewport.width < 700,
    isMobile: viewport.width < 700,
    serviceWorkers: "block"
  });
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.player.x = 300;
  save.player.y = 700;
  await context.addInitScript(
    ({ key, seed }) => {
      if (sessionStorage.getItem("__skillbarSeeded")) return;
      localStorage.setItem(key, JSON.stringify(seed));
      sessionStorage.setItem("__skillbarSeeded", "1");
    },
    { key: SAVE_KEY, seed: save }
  );
  const page = await context.newPage();
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.waitForTimeout(250);
  return { context, page };
}

function readBar(page) {
  return page.evaluate(() => {
    const bar = document.querySelector(".action-bar");
    const barBox = bar.getBoundingClientRect();
    const buttons = [...document.querySelectorAll(".skill-stack .skill-button")];
    return {
      count: buttons.length,
      slots: buttons.map((b) => Number(b.dataset.skill)),
      bottom: Math.round(barBox.bottom),
      barHeight: Math.round(barBox.height),
      rows: new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top))).size,
      buttons: buttons.map((b) => {
        const box = b.getBoundingClientRect();
        const target = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
        return {
          w: Math.round(box.width),
          h: Math.round(box.height),
          right: Math.round(box.right),
          bottom: Math.round(box.bottom),
          hit: Boolean(target && (b === target || b.contains(target)))
        };
      }),
      viewport: { width: innerWidth, height: innerHeight },
      pageOverflowX: document.documentElement.scrollWidth > innerWidth
    };
  });
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of NARROW) {
      const { context, page } = await boot(browser, viewport);
      try {
        const bar = await readBar(page);
        const label = `${viewport.width}×${viewport.height}`;
        assert.equal(bar.count, 6, `${label}：法师应有 6 个技能键，实测 ${bar.count}`);
        assert.deepEqual(bar.slots, [0, 1, 2, 3, 4, 5], `${label}：技能槽序号不对——${bar.slots}`);
        assert.ok(bar.bottom <= bar.viewport.height, `${label}：动作条底边 ${bar.bottom} 超出视口 ${bar.viewport.height}`);
        assert.equal(bar.pageOverflowX, false, `${label}：页面出现横向溢出`);
        for (const [index, button] of bar.buttons.entries()) {
          assert.ok(button.w >= 44, `${label}：第 ${index + 1} 槽宽 ${button.w} < 44`);
          assert.ok(button.h >= 44, `${label}：第 ${index + 1} 槽高 ${button.h} < 44`);
          assert.ok(button.right <= bar.viewport.width, `${label}：第 ${index + 1} 槽右缘 ${button.right} 出屏`);
          assert.ok(button.hit, `${label}：第 ${index + 1} 槽中心点被别的元素挡住`);
        }
        // 行数不是断言目标：320 折 2 行、360 折 2 行、390 恰好一行放得下（每键仍有 53–62 宽）。
        // 真正的红线是「每键 ≥44 且不出屏」，行数只作为日志留档。
        // 0.11.369：窄屏动作条 150 → 143（行距与目标块眉标收窄），红线降为 ≥135；每键 ≥44 另行断言。
        assert.ok(bar.barHeight >= 135, `${label}：动作条高度只有 ${bar.barHeight}`);
        console.log(`[skillbar] ${label} PASS：6 槽/${bar.rows} 行、条高 ${bar.barHeight}、底边 ${bar.bottom}`);
      } finally {
        await context.close();
      }
    }

    // 桌面反证：1440 宽下一行放得下 6 槽，且按钮仍是原尺寸。
    const desktop = await boot(browser, { width: 1440, height: 900 });
    try {
      const bar = await readBar(desktop.page);
      assert.equal(bar.count, 6, "桌面：法师应有 6 个技能键");
      assert.equal(bar.rows, 1, `桌面：6 槽应在同一行，实测 ${bar.rows} 行`);
      for (const button of bar.buttons) {
        assert.ok(button.w >= 56, `桌面：技能键宽 ${button.w} 被压缩`);
        assert.ok(button.h >= 52, `桌面：技能键高 ${button.h} 被压缩`);
      }
      console.log(`[skillbar] 1440×900 PASS：6 槽单行、宽 ${bar.buttons[0].w} 高 ${bar.buttons[0].h}`);
    } finally {
      await desktop.context.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
