// 0.11.260 回归：设置面板必须常驻「战斗要点」三条。
// 背景：0.11.259 只在首领第一次蓄力时弹一次「蓄力可后撤躲避」，关掉后玩家无法再查；
// 0.11.260 的 RANGED_KITE 5 种子又证明「拉开距离」才是主线灰烬的主要保命手段（法师 11→4.4、
// 道士 7.8→2.0 死/run，战士不变），所以这条知识必须随时可查，而不是一次性 toast。
// 本用例锁三件事：
//   A. 键位列表末尾出现「战斗要点」标题；
//   B. 三条要点都在，且带与 combat.js / 职业配置同源的关键数字（70 / 185 / 220）；
//   C. 反复开关面板（重渲染）后仍然存在，不依赖某个一次性状态。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const openSettings = async (page) => {
  const hidden = await page.evaluate(() => document.getElementById("settingsModal").classList.contains("hidden"));
  if (hidden) await page.locator("#settingsBtn").click();
  await page.waitForFunction(() => !document.getElementById("settingsModal").classList.contains("hidden"), null, {
    timeout: 10000
  });
  await page.waitForFunction(() => document.querySelectorAll("#keybindList .keybind-row").length > 0, null, {
    timeout: 20000
  });
};

const readTips = (page) =>
  page.evaluate(() => {
    const list = document.getElementById("keybindList");
    const texts = Array.from(list.querySelectorAll(".skill-modal-tip")).map((el) => el.textContent.trim());
    return { texts, tail: texts.slice(-4) };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await enterGame(page, BASE_URL);

    await openSettings(page);
    const first = await readTips(page);
    // 0.11.262：键位列表尾部又加了「本局战绩」，标题不再落在最后 4 行里，改为全量文本里找。
    assert.ok(first.texts.includes("战斗要点"), `键位列表应有「战斗要点」标题，实际尾部：${first.tail.join(" | ")}`);
    const body = first.texts.join("\n");
    assert.ok(body.includes("红环"), "要点应说明首领蓄力红环");
    assert.ok(body.includes("落空"), "要点应说明躲开后会飘「落空」");
    assert.ok(body.includes("战士射程 70"), "要点应给出战士射程 70");
    assert.ok(body.includes("法师 220") && body.includes("道士 185"), "要点应给出远程射程 220 / 185");

    // C. 关掉再开（面板内容会重渲染）后仍在。
    await page.locator("#settingsModal .modal-close").click();
    await page.waitForFunction(() => document.getElementById("settingsModal").classList.contains("hidden"), null, {
      timeout: 8000
    });
    await openSettings(page);
    const second = await readTips(page);
    assert.ok(second.texts.includes("战斗要点"), "重开面板后「战斗要点」标题不应消失");
    assert.deepEqual(errors, [], `页面不应抛错：${errors.join(" ; ")}`);
    console.log("UI OK | combat tips | 标题 + 三条要点 + 重渲染保持");
  } finally {
    await context.close();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
