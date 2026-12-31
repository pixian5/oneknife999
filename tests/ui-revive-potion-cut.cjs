// 0.11.447 回归：深层死亡复活被「限带」削瓶时，复活 toast 必须说清瓶数变化。
// 背景：复活走的是静默 loadMap（keepBossHp=true），深层药水上限照常结算（层内买到 9 瓶 → 上限 4 瓶），
// 旧实现只在日志写一句「深层药水预算」，对话框里仍是「已复活：…」，玩家看到药水凭空变少。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");
// 0.11.448：几何测量必须显式等 deferred CSS 到位（横屏 toast 的 nowrap/60vw 在 deferred 里），
// 否则用例会随 deferred 体积变成「布局坏了」的假红（见 tests/unit/ui-deferred-wait.test.mjs）。
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "mage-100-complete.json");

function deepSave() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  // 烬火档 + 法师 = 深层携带上限 4 瓶；带 9 瓶复活必被削到 4。
  save.difficulty = "ember";
  save.currentMapId = "abyss-F3";
  save.abyssFloor = 3;
  save.abyssBest = 3;
  save.player.potion = 9;
  save.player.x = 240;
  save.player.y = 705;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F3"] = {
    kills: 0,
    need: 6,
    bossDefeated: false,
    completed: false,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: false,
    siteClaimed: false,
    killAnnounced: true
  };
  return save;
}

// 0.11.448：横屏手机是最小形态（640×360），toast 在该档是 nowrap + 60vw + ellipsis；
// 这次往复活提示里加了一句「限带 N 瓶（带 9 → 4）」，必须在该档也量一次，否则尾部提示会被省略号吃掉。
async function runOnce(browser, viewport, expectOverflowSafe) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await gotoWithSave(page, BASE_URL, SAVE_KEY, deepSave());
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F3");
    await page.waitForTimeout(600);
    await waitForDeferredCss(page);
    // 直接把玩家打进死亡（毒/怪都不必，死亡结算与真实一致），复活走同图静默 loadMap。
    await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.modules.runtime.state;
      state.player.potion = 9;
      state.player.lastKiller = "玄烬帝尊回响";
      // 0.11.200 起法师有「余烬护体」：第一次致命会被兜成 1 血，不进 die()，复活面板也就不出现。
      // 本用例测的是「复活时被深层限带削瓶」这条链路，所以要先把余烬护体冷却顶满，让它这次不生效。
      state.player.emberGuardCd = 999;
      state.player.invulnerable = 0;
      state.player.hp = 0;
    });
    const read = () =>
      page.evaluate(() => ({
        toast: (document.getElementById("toast")?.textContent || "").trim(),
        potion: window.__ONEKNIFE_E2E__.snapshot()?.player?.potion,
        mapId: window.__ONEKNIFE_E2E__.snapshot()?.currentMapId
      }));
    let out = await read();
    for (let i = 0; i < 20 && !out.toast.includes("已复活"); i += 1) {
      await page.waitForTimeout(200);
      out = await read();
    }
    assert.ok(out.toast.includes("已复活"), `复活 toast 未出现：${JSON.stringify(out)}`);
    assert.match(out.toast, /限带 4 瓶（带 9 → 4）/, `复活提示没说清削瓶：${out.toast}`);
    assert.equal(out.potion, 4, `复活后药水应被削到 4 瓶，实际 ${out.potion}`);
    assert.equal(out.mapId, "abyss-F3", `复活应留在同一层，实际 ${out.mapId}`);
    assert.deepEqual(errors, [], `出现页面错误：${errors.join("; ")}`);
    if (expectOverflowSafe) {
      const geo = await page.evaluate(() => {
        const el = document.getElementById("toast");
        return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, rectWidth: Math.round(el.getBoundingClientRect().width) };
      });
      assert.ok(
        geo.scrollWidth <= geo.clientWidth + 1,
        `${viewport.width}×${viewport.height} 下复活 toast 溢出会被裁尾：${JSON.stringify(geo)} text="${out.toast}"`
      );
    }
    console.log(`PASS ${viewport.width}×${viewport.height} 复活削瓶文案：${out.toast}`);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    await runOnce(browser, { width: 1440, height: 900 }, false);
    await runOnce(browser, { width: 640, height: 360 }, true);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
