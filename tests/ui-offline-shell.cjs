// 0.11.32 离线壳回归：SW 装完后断网，必须还能「续档进游戏」和「重新选职业」。
//
// 背景：三个职业包过去是内容 hash 命名（warrior-BfClZ1LE.js），首次会话在 SW 接管前
// 就被 index.html 预取，进不了缓存；之后离线重载会请求这个 hash，SW 直接 504，职业卡
// 起不来。改成 chunks/class-*.js 固定名并写进 SW SHELL 后，用本用例锁住两条路径：
//   1. 有档：断网重载 → 直接续玩原职业、原等级；
//   2. 无档：断网重载 → 职业选择出现 → 选法师 → 能进游戏并落盘。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SW_URL = BASE_URL.includes("?") ? `${BASE_URL}&sw=1` : `${BASE_URL}?sw=1`;

async function waitForController(page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    for (let index = 0; index < 100 && !navigator.serviceWorker.controller; index += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  });
  assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), true, "SW 未接管页面");
}

async function offlineReload(page, context) {
  await context.setOffline(true);
  await page.reload({ waitUntil: "load", timeout: 30000 });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  try {
    // 1) 先在线玩一次，让 SW 安装并接管；职业包应在这时进入预缓存。
    await enterGame(page, SW_URL);
    await waitForController(page);
    // 直接锁住壳缓存：职业包必须由 SW 预缓存，不能依赖 HTTP 缓存的“碰巧命中”。
    const cached = await page.evaluate(async () => {
      const keys = await caches.keys();
      const cache = await caches.open(keys[0]);
      const urls = ["/chunks/class-warrior.js", "/chunks/class-mage.js", "/chunks/class-taoist.js", "/chunks/render.js"];
      return Promise.all(urls.map(async (url) => Boolean(await cache.match(url))));
    });
    assert.deepEqual(cached, [true, true, true, true], `SW 壳缓存缺少职业包/绘制包：${JSON.stringify(cached)}`);
    const online = await page.evaluate(() => {
      window.__ONEKNIFE_E2E__.modules.persist.persistGame();
      const snapshot = window.__ONEKNIFE_E2E__.snapshot();
      return { classId: snapshot.classId, map: snapshot.currentMapId, level: snapshot.player.level, gold: snapshot.player.gold };
    });
    assert.equal(online.classId, "warrior", "在线首局应为战士");

    // 2) 断网重载：有档必须直接续玩，不能停在职业选择或启动兜底卡。
    await offlineReload(page, context);
    // 0.11.88：并发跑全量套件时（2 核云主机）SW 安装 + 断网重载会慢下来，20s 曾假红一次。
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.player, null, { timeout: 35000 });
    const resumed = await page.evaluate(() => {
      const snapshot = window.__ONEKNIFE_E2E__.snapshot();
      return {
        classId: snapshot.classId,
        map: snapshot.currentMapId,
        level: snapshot.player.level,
        gold: snapshot.player.gold,
        booted: Boolean(window.__oneknifeGameBooted),
        fallback: Boolean(document.querySelector("#bootFallback") && !document.querySelector("#bootFallback").hidden)
      };
    });
    assert.deepEqual(
      { classId: resumed.classId, map: resumed.map, level: resumed.level, gold: resumed.gold },
      { classId: online.classId, map: online.map, level: online.level, gold: online.gold },
      "断网重载后的存档与在线时不一致"
    );
    assert.equal(resumed.booted, true, "断网续档未完成启动");
    assert.equal(resumed.fallback, false, "断网续档落到了启动兜底卡");

    // 3) 清档后再断网重载：职业选择必须可用，且能选一个「本次会话没玩过」的职业。
    await page.evaluate(() => localStorage.clear());
    await offlineReload(page, context);
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        return modal && !modal.classList.contains("hidden") && document.querySelectorAll("#classOptions [data-class]").length === 3;
      },
      null,
      { timeout: 35000 }
    );
    await page.evaluate(() => document.querySelector('#classOptions [data-class="mage"]')?.click());
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.classId === "mage", null, { timeout: 35000 });
    const fresh = await page.evaluate(() => {
      const snapshot = window.__ONEKNIFE_E2E__.snapshot();
      return {
        classId: snapshot.classId,
        level: snapshot.player.level,
        booted: Boolean(window.__oneknifeGameBooted),
        saved: localStorage.length > 0
      };
    });
    assert.equal(fresh.classId, "mage", "断网下选择法师未进入游戏");
    assert.equal(fresh.level, 1, "断网新档等级应为 1");
    assert.equal(fresh.booted, true, "断网新档未完成启动");
    assert.equal(fresh.saved, true, "断网新档没有落盘");

    assert.deepEqual(errors, [], `页面出现异常：${errors.join(" | ")}`);
    await context.setOffline(false);
    console.log("OFFLINE-SHELL PASS：断网续档一致，断网新档可选法师并落盘");
  } finally {
    await context.setOffline(false).catch(() => {});
    await browser.close();
  }
})().catch((error) => {
  console.error("OFFLINE-SHELL FAIL：", error.message);
  process.exit(1);
});
