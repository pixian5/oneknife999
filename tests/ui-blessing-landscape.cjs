// 0.11.78：深层祝福三选一在「矮而宽」横屏下的可见性回归。
// 背景：≤700 宽会把三张卡压成单列堆叠，480×320 实测第三张卡顶边 297、视口只有 320——
// 玩家只看见两张就以为只有两张（弹层能滚，但没有任何提示）。桌面档本来没问题，
// 所以这是一条「只在横屏手机出现」的缺口，之前没有任何用例覆盖。
// 锁四件事：① 横屏矮档是三列、三张卡全在弹层可视区内；② 每张卡中心可点（不被遮挡）；
// ③ 弹层因此不再需要滚动（没有藏在折叠线以下的卡）；④ 竖屏 320 仍是单列（不误伤手机竖持）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");
const LANDSCAPE = [
  { width: 480, height: 320 },
  { width: 568, height: 320 },
  { width: 667, height: 375 },
  { width: 812, height: 375 }
];

function abyssSave() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "abyss-F40";
  save.abyssFloor = 40;
  save.abyssBest = 40;
  save.player.x = 480;
  save.player.y = 780;
  save.abyssRun = { seed: 5, blessings: [] };
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F40"] = { kills: 5, need: 5, bossDefeated: false, completed: false };
  return save;
}

// 不进菜单、不走 enterGame：enterGame 要求画布高度 >100，矮横屏画布只有 60–70 px，会误判成「没进游戏」。
async function boot(browser, viewport) {
  const context = await browser.newContext({
    viewport,
    hasTouch: viewport.width < 900,
    isMobile: viewport.width < 900,
    serviceWorkers: "block"
  });
  await context.addInitScript(
    ({ key, save }) => {
      if (sessionStorage.getItem("__blessingSeeded")) return;
      localStorage.setItem(key, JSON.stringify(save));
      sessionStorage.setItem("__blessingSeeded", "1");
    },
    { key: SAVE_KEY, save: abyssSave() }
  );
  const page = await context.newPage();
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F40", null, {
    timeout: 20000
  });
  await page.bringToFront();
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.renderAll());
  // 0.11.80：横屏三列的媒体查询（0.11.78 新增）在 deferred 里；此前靠 300ms 猜样式到没到，
  // deferred 从 47.6KB 长到 54.5KB 后就不够了，480×320 会量到「单列」。
  await waitForDeferredCss(page);
  return { context, page };
}

// 清层 → 首领倒下 → 三选一弹出（与 ui-abyss-choice 同一条真实 defeat 路径）。
async function openBlessing(page) {
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    for (const entity of st.entities.filter((x) => x.alive && !x.friendly && !x.npc)) api.strike(entity.id, 99999);
  });
  await page.waitForFunction(
    () => {
      const modal = document.querySelector("#abyssBlessingModal");
      return Boolean(modal && getComputedStyle(modal).display !== "none");
    },
    null,
    { timeout: 8000 }
  );
  await page.waitForTimeout(350);
}

function readModal(page) {
  return page.evaluate(() => {
    const modal = document.querySelector("#abyssBlessingModal");
    const box = modal.querySelector(".abyss-blessing-box");
    const cards = [...modal.querySelectorAll(".abyss-blessing-card")];
    const boxRect = box.getBoundingClientRect();
    const grid = modal.querySelector(".abyss-blessing-cards");
    return {
      columns: getComputedStyle(grid).gridTemplateColumns.split(/\s+/).filter(Boolean).length,
      canScroll: box.scrollHeight > box.clientHeight + 1,
      boxTop: Math.round(boxRect.top),
      boxBottom: Math.round(boxRect.bottom),
      cards: cards.map((card) => {
        const rect = card.getBoundingClientRect();
        const target = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return {
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          inBox: rect.top >= boxRect.top - 1 && rect.bottom <= boxRect.bottom + 1,
          hit: Boolean(target && (card === target || card.contains(target)))
        };
      }),
      // 卡内文字被裁（scrollWidth > clientWidth）说明压缩过头了。
      clipped: [...modal.querySelectorAll(".abyss-card-copy *")]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className || el.tagName),
      pageOverflow: document.documentElement.scrollHeight > innerHeight + 1
    };
  });
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of LANDSCAPE) {
      const { context, page } = await boot(browser, viewport);
      try {
        await openBlessing(page);
        const modal = await readModal(page);
        const label = `${viewport.width}×${viewport.height}`;
        assert.equal(modal.cards.length, 3, `${label}：祝福卡应有 3 张，实测 ${modal.cards.length}`);
        assert.equal(modal.columns, 3, `${label}：横屏矮档应三列，实测 ${modal.columns} 列`);
        assert.equal(modal.canScroll, false, `${label}：三列后弹层不应再需要滚动（有卡藏在折叠线下）`);
        for (const [index, card] of modal.cards.entries()) {
          assert.ok(card.inBox, `${label}：第 ${index + 1} 张卡底边 ${card.bottom} 超出弹层 ${modal.boxBottom}`);
          assert.ok(card.hit, `${label}：第 ${index + 1} 张卡中心点被别的元素挡住`);
          assert.ok(card.width >= 120, `${label}：第 ${index + 1} 张卡宽只有 ${card.width}`);
          assert.ok(card.height >= 56, `${label}：第 ${index + 1} 张卡高只有 ${card.height}`);
        }
        assert.deepEqual(modal.clipped, [], `${label}：卡内文字被裁——${modal.clipped.join(",")}`);
        assert.equal(modal.pageOverflow, false, `${label}：页面出现纵向溢出`);
        console.log(
          `[blessing] ${label} PASS：3 列、卡 ${modal.cards[0].width}×${modal.cards[0].height}、弹层 ${modal.boxTop}–${modal.boxBottom}`
        );
      } finally {
        await context.close();
      }
    }

    // 竖屏反证：手机竖持仍是单列堆叠（三张卡在 568 高度里本来就放得下，不该被改成三列挤成 90px 宽）。
    const portrait = await boot(browser, { width: 320, height: 568 });
    try {
      await openBlessing(portrait.page);
      const modal = await readModal(portrait.page);
      assert.equal(modal.columns, 1, `320×568：竖屏应保持单列，实测 ${modal.columns} 列`);
      for (const [index, card] of modal.cards.entries()) {
        assert.ok(card.inBox, `320×568：第 ${index + 1} 张卡不在可视区（底边 ${card.bottom}）`);
        assert.ok(card.hit, `320×568：第 ${index + 1} 张卡中心不可点`);
      }
      console.log(`[blessing] 320×568 PASS：单列、卡宽 ${modal.cards[0].width}`);
    } finally {
      await portrait.context.close();
    }

    // 桌面反证：仍是大卡三列，没有被窄屏压缩规则波及。
    const desktop = await boot(browser, { width: 1440, height: 900 });
    try {
      await openBlessing(desktop.page);
      const modal = await readModal(desktop.page);
      assert.equal(modal.columns, 3, `1440×900：桌面应三列，实测 ${modal.columns} 列`);
      assert.ok(modal.cards[0].height >= 200, `1440×900：桌面卡高 ${modal.cards[0].height} 被压小`);
      assert.ok(modal.cards[0].width >= 240, `1440×900：桌面卡宽 ${modal.cards[0].width} 被压小`);
      console.log(`[blessing] 1440×900 PASS：3 列、卡 ${modal.cards[0].width}×${modal.cards[0].height}`);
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
