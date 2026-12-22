// 0.11.220：F321–F330 解封回归。
// 旧版把 F321–F330 封存（ABYSS_OPEN_MAX_FLOOR = 320），本用例守住解封后的两条边界：
//   1) F320 完成后按 T 真的能进 F321（且地图与层数是程序化深层，不是回落到主线）；
//   2) F330 完成后按 T 被闸门挡住，提示仍写「开放到 F330」，不会掉进 F331 的默认档一击墙。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

// 构造「已在某层、且该层已通关」的存档：按 T 会走 enterAbyss 的深入分支。
function abyssSaveAt(floor) {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  const mapId = `abyss-F${floor}`;
  save.currentMapId = mapId;
  save.abyssFloor = floor;
  save.abyssBest = floor;
  save.player.x = 240;
  save.player.y = 705;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress[mapId] = {
    kills: 5,
    need: 5,
    bossDefeated: true,
    completed: true,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: false,
    siteClaimed: false,
    killAnnounced: true
  };
  return save;
}

function readSave(page) {
  return page.evaluate((key) => {
    const save = JSON.parse(localStorage.getItem(key) || "{}");
    const snapshot = window.__ONEKNIFE_E2E__?.snapshot?.() || {};
    return { floor: save.abyssFloor, best: save.abyssBest, map: snapshot.currentMapId };
  }, SAVE_KEY);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const errors = [];

  // 每段都开独立 context：同一页面二次导航时，旧场景的 persistGame 会在 unload 前
  // 把上一段的层数写回存档，导致新存档被覆盖（本用例第一版就踩过，F330 恢复成了 F321）。
  async function withSave(save, run) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await gotoWithSave(page, BASE_URL, SAVE_KEY, save);
      await run(page);
    } finally {
      await context.close();
    }
  }

  try {
    // 一、F320 → F321 必须放行
    await withSave(abyssSaveAt(320), async (page) => {
      await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F320", null, {
        timeout: 15000
      });
      await page.keyboard.press("t");
      await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F321", null, {
        timeout: 10000
      });
      const at321 = await readSave(page);
      assert.equal(at321.floor, 321, `按 T 后层数应为 321，实际 ${at321.floor}`);
      assert.equal(at321.map, "abyss-F321", `按 T 后地图应为 abyss-F321，实际 ${at321.map}`);
    });

    // 二、F330 之后必须被闸门挡住（F331 仍是未设计层）
    await withSave(abyssSaveAt(330), async (page) => {
      await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F330", null, {
        timeout: 15000
      });
      await page.keyboard.press("t");
      await page.waitForTimeout(1200);
      const at330 = await readSave(page);
      assert.equal(at330.floor, 330, `F330 之后不应再进层，实际 ${at330.floor}`);
      assert.equal(at330.map, "abyss-F330", `F330 之后地图不应变化，实际 ${at330.map}`);
      const toast = await page.evaluate(() => document.querySelector("#toast")?.textContent || "");
      assert.ok(toast.includes("F330"), `闸门提示应写明开放到 F330，实际「${toast}」`);
      assert.ok(toast.includes("F331"), `闸门提示应点名被挡的 F331，实际「${toast}」`);
    });

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    process.stdout.write("ABYSS OPEN 321–330 PASS：F320→F321 放行、F330→F331 拦截\n");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
