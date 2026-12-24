// 0.11.302 回归：红名倒在同图地上的装备，不能因为「再死一次」被静默清空。
// 背景：die() 里先抽一件装备当红名爆装，然后 loadMap 会把 state.drops 整体清空，最后只回填
// 本轮新掉的那一件。玩家跑尸途中再死一次 → 上一轮倒下的装备凭空消失，且全程零提示。
// 本用例锁住三件事：A 第一次死亡确实掉出装备；B 第二次死亡后旧掉落仍在；C 换图提示点名「含倒下的装备」。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 把玩家挪到城镇外：城镇在死亡判定前会回血，站在城镇里 hp=0 根本死不了（0.11.208 踩过）。
const MOVE_OUT_OF_TOWN = () => {
  const st = window.__ONEKNIFE_E2E__.testApi.state();
  const map = window.__ONEKNIFE_E2E__.modules.runtime.activeMap();
  st.player.x = map.townRect.x + map.townRect.w + 260;
  st.player.y = map.townRect.y - 260;
};

const redDrops = (page) =>
  page.evaluate(() =>
    (window.__ONEKNIFE_E2E__.testApi.state().drops || [])
      .filter((drop) => drop.source === "红名死亡")
      .map((drop) => ({ name: drop.name, x: Math.round(drop.x), y: Math.round(drop.y) }))
  );

const dieOnce = async (page) => {
  await page.evaluate(MOVE_OUT_OF_TOWN);
  await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    st.player.lastKiller = "测试击杀者";
    st.player.hp = 0;
  });
  // 死亡 → 复活走 loadMap，需要几帧；用「复活日志」当同步锚点，比死等更稳。
  await page.waitForFunction(() => /你在野外倒下/.test(document.getElementById("eventLog")?.textContent || ""), null, {
    timeout: 8000
  });
  await page.waitForTimeout(400);
};

const logsText = (page) => page.evaluate(() => String(document.getElementById("eventLog")?.textContent || ""));

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(260);

    // 准备：红名（sin ≥ 300）且身上只带一件装备——第二次死亡时没有可掉的装备，
    // 于是「地上还剩不剩东西」就成了新旧代码的唯一差别。
    const seeded = await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.player.sin = 300;
      st.player.equipment = {
        weapon: {
          id: "e2e-red-drop",
          name: "测试红名长剑",
          slot: "weapon",
          quality: "white",
          color: "#cdd6d5",
          power: 12
        }
      };
      return { sin: st.player.sin, weapon: st.player.equipment.weapon?.name };
    });
    assert.equal(seeded.sin, 300, "罪恶值没设上，红名判定不会成立");
    assert.equal(seeded.weapon, "测试红名长剑", "准备装备没塞进装备栏");

    // A. 第一次死亡：装备掉在地上，且不再是已穿戴状态。
    await dieOnce(page);
    const afterA = await redDrops(page);
    assert.equal(afterA.length, 1, `第一次死亡没掉出红名装备：${JSON.stringify(afterA)}`);
    assert.equal(afterA[0].name, "测试红名长剑", `掉出来的不是那件装备：${afterA[0].name}`);
    const equippedA = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.equipment.weapon);
    assert.equal(equippedA, null, "装备掉了但身上还留着，会变成复制");

    // B. 跑尸途中再死一次：身上已无装备可掉，上一次倒在同图的装备必须还在原地。
    await dieOnce(page);
    const afterB = await redDrops(page);
    assert.equal(afterB.length, 1, `再死一次把旧的红名掉落静默清掉了：${JSON.stringify(afterB)}`);
    assert.equal(afterB[0].name, "测试红名长剑", "留下来的不是那件装备");
    assert.equal(afterB[0].x, afterA[0].x, `掉落位置被改动了：${afterA[0].x} → ${afterB[0].x}`);
    assert.equal(afterB[0].y, afterA[0].y, `掉落位置被改动了：${afterA[0].y} → ${afterB[0].y}`);

    // C. 带着倒下的装备换图：提示必须点名，不只是报件数。
    // catalog() 是 Promise，且只覆盖「已载入的地图」——开局只有起始图，必须先让懒地图包落地，
    // 否则 ids[1] 是 undefined，travel 会报「未知地图：undefined」（本轮踩坑）。
    await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 15000 });
    const ids = await page.evaluate(async () => (await window.__ONEKNIFE_E2E__.catalog()).map((entry) => entry.id));
    assert.ok(ids.length > 1, `地图目录没载全：${ids.length}`);
    await page.evaluate(
      (id) => window.__ONEKNIFE_E2E__.testApi.travel({ target: id, spawn: { x: 480, y: 780 } }, { name: "第二张图", stageNumber: 0 }),
      ids[1]
    );
    await page.waitForFunction(
      () => /换图清空：还有 1 件掉落没捡（含倒下的装备）/.test(document.getElementById("eventLog")?.textContent || ""),
      null,
      { timeout: 8000 }
    );
    const logs = await logsText(page);
    assert.ok(/换图清空：还有 1 件掉落没捡（含倒下的装备）/.test(logs), `换图提示没点名倒下的装备：${logs.slice(-300)}`);

    assert.deepEqual(errors, [], `页面报错：${errors.join(" | ")}`);
    console.log(JSON.stringify({ ok: true, afterA, afterB, warnedRed: true }));
  } finally {
    await context.close();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
