// 0.11.223：深层药水规则回归。
// 背景：灰烬档后段（第 51 关起）限带 1 瓶、每瓶只回 23%，叠到深层后每层死 35–37 次＝档位在深层不可玩。
// 本版把「深层内药水」回落到常规档（healMult 1 / cap -1），但主线后段必须继续收紧。
// 两条断言互为对照，防止有人「顺手」把 capFrom 整段删掉：
//   1) 灰烬档进 abyss-F311：5 瓶必须原样保留；
//   2) 灰烬档进主线第 60 关：5 瓶必须被砍到 1 瓶。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

// 造一份「灰烬档 + 5 瓶药」的存档：深层次与主线关卡只差 currentMapId / abyssFloor。
function ashenSave({ mapId, abyssFloor = 0, potion = 5 }) {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.difficulty = "ashen";
  save.currentMapId = mapId;
  save.abyssFloor = abyssFloor;
  // 灰烬档解锁要求「百图通关 + 深层 ≥10 层」；主线那段不设 abyssFloor，但解锁门槛仍要满足，
  // 否则 resolveDifficulty 会静默回退常规档，药水规则根本不生效（本用例第一版就踩过）。
  save.abyssBest = Math.max(save.abyssBest || 0, abyssFloor, 311);
  save.player.potion = potion;
  save.player.x = 240;
  save.player.y = 705;
  return save;
}

function readPotion(page) {
  return page.evaluate(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.player?.potion ?? -1);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const errors = [];

  // 两段各自独立 context：旧场景 unload 前会把上一段的 potion 写回存档（0.11.220 踩过）。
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
    // 一、深层：灰烬档不得砍药水
    await withSave(ashenSave({ mapId: "abyss-F311", abyssFloor: 311 }), async (page) => {
      await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F311", null, {
        timeout: 20000
      });
      const potion = await readPotion(page);
      // 首访深层会额外发 1 瓶补给（abyssEntrySupplyGain），所以是「5 起步不减少」而不是恒等 5。
      assert.ok(potion >= 5, `灰烬档进深层不应砍药水（期望 ≥5，实际 ${potion}）`);
    });

    // 二、主线后段：灰烬档仍必须砍到 1 瓶
    await withSave(ashenSave({ mapId: "stage_060" }), async (page) => {
      await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "stage_060", null, {
        timeout: 20000
      });
      const potion = await readPotion(page);
      assert.equal(potion, 1, `灰烬档主线第 60 关仍应限带 1 瓶（实际 ${potion}）`);
    });

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    process.stdout.write("ABYSS ASHEN POTION PASS：深层 5 瓶保留、主线第 60 关砍到 1 瓶\n");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
