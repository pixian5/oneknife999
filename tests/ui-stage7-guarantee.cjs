// 0.10.99 第 7 关武器保底回归：武器战力低于 30 时营地生成一把本图武器；
// 已有强武器、或已经生成过时不重复生成。用 testApi.loadMap 直接切图，不依赖真实走图。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "warrior-100-complete.json");

function stage7Save() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "stage_007";
  save.player.equipment = save.player.equipment || {};
  save.player.equipment.weapon = null;
  // 读档优先用顶层 saved.equipment，必须一起清掉武器，否则会用存档里的强武器。
  save.equipment = save.equipment || {};
  save.equipment.weapon = null;
  save.inventory = [];
  return save;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // 0.11.30：原来是 domcontentloaded 后写 localStorage 再 location.reload()。
    // 那时游戏还在异步启动，启动流程的 persistGame() 会把存档覆盖成新档（偶发），
    // 之后 currentMapId 永远等不到 stage_007，表现为 30s 超时。改成文档前置注入，一次导航搞定。
    await page.addInitScript(
      ({ key, save }) => {
        try {
          localStorage.setItem(key, JSON.stringify(save));
        } catch {
          // 存储被禁时忽略，等下面的等待超时暴露问题。
        }
      },
      { key: SAVE_KEY, save: stage7Save() }
    );
    await page.goto(BASE_URL, { waitUntil: "load" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "stage_007", { timeout: 20000 });
    await page.waitForTimeout(220);

    const result = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      const before = {
        map: st.currentMapId,
        weapon: st.player?.equipment?.weapon || null,
        inventoryWeapons: (st.inventory || []).filter((item) => item.slot === "weapon").map((item) => item.name),
        drops: (st.drops || []).length
      };
      api.testApi.loadMap("stage_007", 480, 780, true);
      const first = api.testApi.state().drops.filter((drop) => String(drop.id).startsWith("stage7-guarantee-"));
      const afterFirst = api.testApi.state().drops.map((drop) => ({ id: drop.id, name: drop.name, slot: drop.slot }));
      api.testApi.loadMap("stage_007", 480, 780, true);
      const second = api.testApi.state().drops.filter((drop) => String(drop.id).startsWith("stage7-guarantee-"));
      const st2 = api.testApi.state();
      st2.player.equipment.weapon = { id: "test-strong", name: "测试强武器", slot: "weapon", power: 200 };
      api.testApi.loadMap("stage_007", 480, 780, true);
      const strong = api.testApi.state().drops.filter((drop) => String(drop.id).startsWith("stage7-guarantee-"));
      return {
        before,
        afterMap: api.testApi.state().currentMapId,
        afterFirst,
        first: first.map((drop) => ({ slot: drop.slot, name: drop.name, power: drop.power, x: drop.x, y: drop.y, source: drop.source })),
        secondCount: second.length,
        strongCount: strong.length
      };
    });

    assert.equal(result.first.length, 1, `无武器应生成 1 把保底武器：${JSON.stringify(result)}`);
    assert.equal(result.first[0].slot, "weapon");
    assert.ok(result.first[0].power > 0);
    assert.equal(result.first[0].source, "第7关军需保底");

    assert.equal(result.secondCount, 1, `重复进图不应重复生成：${result.secondCount}`);
    assert.equal(result.strongCount, 0, `已有强武器不应生成：${result.strongCount}`);
    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    console.log("第7关武器保底通过：无武器生成 1 把、重复进图不重复、强武器不生成");
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
