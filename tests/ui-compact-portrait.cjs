// 0.11.85：320×480 竖屏（安卓最小常见档）进游戏后的布局回归。
//
// 这一档的画布只有 **302×69**：480 高要分给顶栏 41 + 侧栏 127 + 动作条 150，再扣外边距就只剩 69。
// 因此 `enterGame()` 用不了——它的门槛是 `canvas.height > 100`（那是给常规档位防「还没布局好」用的）。
// 本用例改走「播种存档 + 等 E2E 桥的 player」，与 ui-abyss-choice 同一套路。
//
// 顺带纠正一个被反复写错的事实：320×480 与 480×320 是两回事。
//   · 320×480 竖屏：画布 302×69，6 个技能槽折 3×2（每槽约 99×44），全部在视口内，可玩；
//   · 480×320 横屏：画布约 60–69 高（矮横屏），`enterGame` 同样过不去。
// 「canvas 115」只在「无存档、首次点击职业卡」那条路径的中间态出现过，不是稳定几何。
//
// 锁七件事：① 存档被正确加载（level 41，没被误判坏档回退新档）；② 画布 attr 与 rect 一致且真的画了东西；
// ③ 页面两种方向都不溢出；④ 顶栏→画布→侧栏→动作条四段不重叠；⑤ 动作条底边不出屏；
// ⑥ 6 个技能槽全部在视口内、命中区 ≥44×44 且中心可点；⑦ 无 pageerror。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORT = { width: 320, height: 480 };
// 法师存档带满 10 级技能，槽位是 6——这一档最挤的情况。
const payload = require("../saves/mage-100-complete.json");
const SAVE_KEY = "oneknife999-prototype-save-v4";

async function boot(browser) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: "block"
  });
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.player.x = 300;
  save.player.y = 700;
  await context.addInitScript(
    ({ key, seed }) => {
      if (sessionStorage.getItem("__compactSeeded")) return;
      localStorage.setItem(key, JSON.stringify(seed));
      sessionStorage.setItem("__compactSeeded", "1");
    },
    { key: SAVE_KEY, seed: save }
  );
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  await page.goto(BASE_URL, { waitUntil: "load", timeout: 20000 });
  // 不走 enterGame：等 E2E 桥已经有 player，就说明存档读完了、游戏已进。
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
  await waitForDeferredCss(page);
  await page.waitForTimeout(300);
  return { context, page, pageErrors };
}

function readLayout(page) {
  return page.evaluate(() => {
    const box = (selector) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return {
        left: Number(rect.left.toFixed(1)),
        top: Number(rect.top.toFixed(1)),
        right: Number(rect.right.toFixed(1)),
        bottom: Number(rect.bottom.toFixed(1)),
        width: Number(rect.width.toFixed(1)),
        height: Number(rect.height.toFixed(1))
      };
    };
    const canvas = document.querySelector("#gameCanvas");
    // 画布真的画了东西：抽样看有没有非黑像素（69 高也不能是空白）。
    let painted = 0;
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      for (let index = 0; index < data.length; index += 256) {
        if (data[index] || data[index + 1] || data[index + 2]) painted += 1;
      }
    }
    return {
      viewport: { width: innerWidth, height: innerHeight },
      scroll: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
      player: {
        level: window.__ONEKNIFE_E2E__?.snapshot()?.player?.level ?? null,
        classId: window.__ONEKNIFE_E2E__?.snapshot()?.player?.class ?? null
      },
      canvasAttr: canvas ? { width: canvas.width, height: canvas.height } : null,
      painted,
      canvas: box("#gameCanvas"),
      topbar: box(".topbar"),
      side: box(".side-panel"),
      actionBar: box(".action-bar"),
      slots: [...document.querySelectorAll(".skill-stack .skill-button")].map((node) => {
        const rect = node.getBoundingClientRect();
        const hit = document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2);
        return {
          slot: Number(node.dataset.skill),
          left: Number(rect.left.toFixed(1)),
          top: Number(rect.top.toFixed(1)),
          right: Number(rect.right.toFixed(1)),
          bottom: Number(rect.bottom.toFixed(1)),
          width: Number(rect.width.toFixed(1)),
          height: Number(rect.height.toFixed(1)),
          hit: Boolean(hit && (node === hit || node.contains(hit)))
        };
      })
    };
  });
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const { context, page, pageErrors } = await boot(browser);
    try {
      const layout = await readLayout(page);
      const label = `${VIEWPORT.width}×${VIEWPORT.height}`;

      // ① 存档必须被正确加载：level 41 是新档不可能有的值。这条同时防「误判坏档回退新档」
      //    与「测试播种没生效」——两者都会让后面所有布局断言失去意义。
      assert.equal(layout.player.level, 41, `${label}：读到的不是播种存档（level ${layout.player.level}）`);

      // ② 画布 attr 与 rect 一致，且真的画了东西。
      assert.ok(layout.canvas, `${label}：找不到 #gameCanvas`);
      assert.ok(layout.canvasAttr.height >= 60, `${label}：画布 attr 高 ${layout.canvasAttr.height} 小于 60，这一档被压没了`);
      assert.equal(
        Math.round(layout.canvas.height),
        layout.canvasAttr.height,
        `${label}：画布 rect 高 ${layout.canvas.height} 与 attr 高 ${layout.canvasAttr.height} 不一致（被拉伸）`
      );
      assert.equal(
        Math.round(layout.canvas.width),
        layout.canvasAttr.width,
        `${label}：画布 rect 宽 ${layout.canvas.width} 与 attr 宽 ${layout.canvasAttr.width} 不一致（被拉伸）`
      );
      assert.ok(layout.painted > 0, `${label}：画布一个非黑像素都没有，等于没渲染`);

      // ③ 两种方向都不许溢出。
      assert.equal(layout.scroll.width, layout.viewport.width, `${label}：横向溢出，scrollWidth=${layout.scroll.width}`);
      assert.equal(layout.scroll.height, layout.viewport.height, `${label}：纵向溢出，scrollHeight=${layout.scroll.height}`);

      // ④ 四段纵向堆叠不重叠：顶栏 → 画布 → 侧栏 → 动作条。
      assert.ok(layout.topbar.height > 0, `${label}：顶栏没渲染`);
      assert.ok(layout.side && layout.actionBar, `${label}：侧栏或动作条缺失`);
      assert.ok(layout.canvas.top >= layout.topbar.bottom - 1, `${label}：画布顶 ${layout.canvas.top} 压到顶栏底 ${layout.topbar.bottom}`);
      assert.ok(layout.side.top >= layout.canvas.bottom - 1, `${label}：侧栏顶 ${layout.side.top} 压到画布底 ${layout.canvas.bottom}`);
      assert.ok(
        layout.actionBar.top >= layout.side.bottom - 1,
        `${label}：动作条顶 ${layout.actionBar.top} 压到侧栏底 ${layout.side.bottom}`
      );

      // ⑤ 动作条不出屏。
      assert.ok(
        layout.actionBar.bottom <= layout.viewport.height,
        `${label}：动作条底 ${layout.actionBar.bottom} 超出视口 ${layout.viewport.height}`
      );

      // ⑥ 6 个技能槽全在视口内、命中区达标、中心可点（320 档折 3×2，每槽约 99×44）。
      assert.equal(layout.slots.length, 6, `${label}：法师应有 6 个技能槽，实测 ${layout.slots.length}`);
      assert.deepEqual(
        layout.slots.map((slot) => slot.slot),
        [0, 1, 2, 3, 4, 5],
        `${label}：技能槽序号不对——${layout.slots.map((slot) => slot.slot)}`
      );
      for (const slot of layout.slots) {
        assert.ok(slot.right <= layout.viewport.width, `${label}：第 ${slot.slot + 1} 槽右缘 ${slot.right} 出屏`);
        assert.ok(slot.bottom <= layout.viewport.height, `${label}：第 ${slot.slot + 1} 槽底 ${slot.bottom} 出屏`);
        assert.ok(slot.width >= 44 && slot.height >= 44, `${label}：第 ${slot.slot + 1} 槽 ${slot.width}×${slot.height} 小于 44`);
        assert.ok(slot.hit, `${label}：第 ${slot.slot + 1} 槽中心点被挡住`);
      }

      // ⑦ 整段交互没有页面级异常。
      assert.deepEqual(pageErrors, [], `${label}：页面异常 ${JSON.stringify(pageErrors)}`);

      const rows = new Set(layout.slots.map((slot) => Math.round(slot.top))).size;
      console.log(
        `[compact] ${label} PASS：画布 ${layout.canvasAttr.width}×${layout.canvasAttr.height}（非黑采样 ${layout.painted}）、` +
          `6 槽/${rows} 行、顶栏 ${Math.round(layout.topbar.height)}、侧栏 ${Math.round(layout.side.height)}、` +
          `动作条 ${Math.round(layout.actionBar.height)}、条底 ${Math.round(layout.actionBar.bottom)}`
      );
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
