// 0.11.555 回归：从主线进入深层再「离开深层」后，区域导航必须回到主线节点。
// 缺口现场：主线曾用 setHtml 缓存过区域导航 HTML（htmlCache），进入深层后 paintAbyssRegion 直接写
// listEl.innerHTML，没有同步 htmlCache；离开深层回到同一张主线图、进度也没变时，setHtml 认为
// 「HTML 没变」直接早退，DOM 里仍是深层那三格（当前层 / 下一层 / 离开深层），随后 prependAbyssEntry
// 把「继续深层」插进这堆残留节点里 —— 玩家回到主线却看不到相邻地图入口，也点不到主线节点。
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

function mainMapSave() {
  const save = JSON.parse(readFileSync("saves/taoist-100-complete.json", "utf8"));
  save.currentMapId = "pine_forest";
  save.abyssFloor = 0;
  save.abyssBest = 27;
  save.abyssRun = null;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F27"] = { kills: 5, bossDefeated: true, completed: true };
  const t = { x: 240, y: 240 };
  save.player.x = t.x;
  save.player.y = t.y;
  return save;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    await context.addInitScript(
      ({ key, seed }) => {
        if (sessionStorage.getItem("__abyssRegionReturnSeeded")) return;
        localStorage.setItem(key, JSON.stringify(seed));
        sessionStorage.setItem("__abyssRegionReturnSeeded", "1");
      },
      { key: SAVE_KEY, seed: mainMapSave() }
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "pine_forest", null, {
      timeout: 20000
    });
    await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-enter]"), null, { timeout: 8000 });

    // A 段：进入前主线导航一切正常（主线节点存在、有「继续深层」、没有「离开深层」）。
    const before = await page.evaluate(() => ({
      mapNodes: document.querySelectorAll("#regionList [data-map-id]").length,
      enterFirst: document.querySelector("#regionList [data-abyss-enter]") === document.querySelector("#regionList").firstElementChild,
      leave: !!document.querySelector("#regionList [data-abyss-leave]")
    }));
    assert.ok(before.mapNodes > 0, "A1 初始主线导航必须有主线地图节点");
    assert.equal(before.enterFirst, true, "A2 初始「继续深层」应排在区域导航第一格");
    assert.equal(before.leave, false, "A3 初始主线导航不该有「离开深层」");

    // B 段：点「继续深层」进入 F28，深层导航就位。
    await page.waitForTimeout(800);
    await page.locator("#regionList [data-abyss-enter]").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F28", null, {
      timeout: 8000
    });
    await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-leave]"), null, { timeout: 8000 });

    // C 段：二次确认离开深层，回到原来的 pine_forest。
    await page.locator("#regionList [data-abyss-leave]").click();
    await page.waitForFunction(() => document.querySelector("#regionList [data-abyss-leave]")?.classList.contains("confirming"), null, {
      timeout: 3000
    });
    await page.locator("#regionList [data-abyss-leave]").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().abyssFloor === 0, null, { timeout: 8000 });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "pine_forest", null, {
      timeout: 8000
    });
    // 等两帧让 renderRegion 与懒包 prependAbyssEntry 都收尾。
    await page.waitForTimeout(600);

    // D 段：DOM 必须重新落成主线导航，不能延续深层节点。
    const after = await page.evaluate(() => ({
      map: window.__ONEKNIFE_E2E__.testApi.state().currentMapId,
      mapNodes: document.querySelectorAll("#regionList [data-map-id]").length,
      leave: document.querySelectorAll("#regionList [data-abyss-leave]").length,
      enter: document.querySelectorAll("#regionList [data-abyss-enter]").length,
      enterText: document.querySelector("#regionList [data-abyss-enter]")?.textContent.replace(/\s+/g, " ").trim() || "",
      firstTag: document.querySelector("#regionList").firstElementChild?.getAttribute("data-abyss-enter") || "",
      tip: document.querySelector(".region-tip")?.textContent || "",
      text: document.querySelector("#regionList")?.textContent.replace(/\s+/g, " ").trim() || ""
    }));
    assert.equal(after.map, "pine_forest", "D1 离开深层应回到进入前的主线图");
    assert.ok(after.mapNodes > 0, `D2 回到主线后必须重新渲染主线地图节点，实际 ${after.mapNodes} 个；区域导航=${after.text}`);
    assert.equal(after.leave, 0, `D3 回到主线后不能残留「离开深层」入口；区域导航=${after.text}`);
    assert.equal(after.enter, 1, "D4 回到主线后仍应有且只有一个「继续深层」入口");
    assert.match(after.enterText, /F28/, `D5 重新进入点应指向刚打过的 F28：${after.enterText}`);
    assert.equal(after.firstTag, "1", "D6 「继续深层」必须仍然排在区域导航第一格");
    assert.match(after.tip, /第 2 \/ 100 关/, `D7 主线关卡行应恢复：${after.tip}`);

    // E 段：修好返回后，再走一遍「继续深层」仍能正常切回深层导航（不会叠出主线和深层两套节点）。
    await page.waitForTimeout(800);
    await page.locator("#regionList [data-abyss-enter]").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F28", null, {
      timeout: 8000
    });
    await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-leave]"), null, { timeout: 8000 });
    const again = await page.evaluate(() => ({
      mapNodes: document.querySelectorAll("#regionList [data-map-id]").length,
      leave: document.querySelectorAll("#regionList [data-abyss-leave]").length,
      enter: document.querySelectorAll("#regionList [data-abyss-enter]").length
    }));
    assert.equal(again.mapNodes, 0, "E1 再次进入深层后不该残留主线地图节点");
    assert.equal(again.leave, 1, "E2 再次进入深层后应只有一格「离开深层」");
    assert.equal(again.enter, 0, "E3 深层导航里不该残留「继续深层」入口");
    assert.deepEqual(errors, [], `页面不应报错：${errors.join("; ")}`);

    console.log("PASS ui-region-return A1-A3 B1 C1 D1-D7 E1-E3");
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL ui-region-return", error.message);
  process.exit(1);
});
