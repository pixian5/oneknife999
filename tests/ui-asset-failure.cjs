// 0.11.31 P0：启动期动态 chunk 拉取失败，不能被当成「存档损坏」。
// 旧行为：loadMaps() 抛错 → loadGame catch → 提示「已回退到新档」并放出职业卡；
// 玩家一选职业就 persistGame()，把原存档覆盖成 1 级新档——弱网下一次 import 失败就丢档。
// 本用例拦截 chunks/maps.js，断言：启动兜底卡出现、游戏不进入新档、存档字节不变；
// 放开拦截后点「重新加载」能回到原深层，证明只是资源失败而不是存档坏了。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

function deepSave() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "abyss-F91";
  save.abyssFloor = 91;
  save.abyssBest = 91;
  save.player.x = 240;
  save.player.y = 705;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F91"] = {
    kills: 0,
    need: 5,
    bossDefeated: false,
    completed: false,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: false,
    siteClaimed: false,
    killAnnounced: false,
    echoEarlyDefeated: false,
    bossMarksAwarded: false
  };
  return save;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const save = deepSave();
    let aborted = 0;
    await page.route("**/chunks/maps.js*", (route) => {
      aborted += 1;
      return route.abort("failed");
    });
    await page.addInitScript(
      ({ key, value }) => {
        if (!sessionStorage.getItem("__oneknife_asset_failure_injected")) {
          localStorage.setItem(key, JSON.stringify(value));
          sessionStorage.setItem("__oneknife_asset_failure_injected", "1");
        }
      },
      { key: SAVE_KEY, value: save }
    );
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => {
        const fallback = document.getElementById("bootFallback");
        return Boolean(fallback && !fallback.hidden);
      },
      { timeout: 20000 }
    );
    const blocked = await page.evaluate((key) => {
      const fallback = document.getElementById("bootFallback");
      const card = document.querySelector("#classModal .class-option");
      const rect = card?.getBoundingClientRect();
      const top = rect ? document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) : null;
      return {
        booted: window.__oneknifeGameBooted === true,
        bodyFailed: document.body.classList.contains("boot-failed"),
        text: document.getElementById("bootFallbackText")?.textContent || "",
        covered: Boolean(top && top.closest("#bootFallback")),
        saved: JSON.parse(localStorage.getItem(key) || "null")
      };
    }, SAVE_KEY);
    assert.equal(blocked.booted, false, "资源失败时不能派发 boot-ready");
    assert.equal(blocked.bodyFailed, true, "应进入 boot-failed 状态");
    assert.match(blocked.text, /资源加载失败/, "兜底卡应给出资源加载失败文案");
    assert.equal(blocked.covered, true, "启动兜底卡必须盖住职业选择，防止误点开新档");
    assert.equal(blocked.saved.currentMapId, "abyss-F91", "失败后存档地图必须原样保留");
    assert.equal(blocked.saved.abyssFloor, 91, "失败后深层进度必须原样保留");
    assert.equal(blocked.saved.player.level, save.player.level, "失败后等级必须原样保留");
    assert.equal(blocked.saved.player.gold, save.player.gold, "失败后金币必须原样保留");
    assert.ok(aborted >= 1, "用例应至少拦截到一次 maps.js 请求");

    // 放开网络后点「重新加载」：原档应完整恢复，而不是停在新档。
    await page.unroute("**/chunks/maps.js*");
    await page.click("#bootRetry");
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F91", null, {
      timeout: 30000
    });
    const resumed = await page.evaluate(() => ({
      gold: window.__ONEKNIFE_E2E__.snapshot().player.gold,
      level: window.__ONEKNIFE_E2E__.snapshot().player.level
    }));
    assert.equal(resumed.level, save.player.level, "重试后应读回原等级");
    assert.equal(resumed.gold, save.player.gold, "重试后应读回原金币");
    console.log(`ASSET-FAILURE PASS：拦截 ${aborted} 次 maps.js，兜底卡拦住新档，重试后回到 abyss-F91`);
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
