// 0.11.236：深层药水预算（烬火档按职业收携带量）线上回归。0.11.348 起法师上限 3 → 4。
// 契约三点：
//   1) 法师带 9 瓶进 F311 → 入场被削到 4 瓶（0.11.348 起），并写一条「深层药水预算」日志；
//   2) 战士带 9 瓶进同一层 → 一瓶不动（近战靠药水硬撑，收它会直接把战士打到 4.3 死/层）；
//   3) 灰烬档同一层也不动（0.11.223 的深层放开口径保持原样，避免把已在上沿的灰烬档再推高）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

function buildSave(classId, difficulty, potion) {
  const file =
    classId === "mage" ? "mage-100-complete.json" : classId === "warrior" ? "warrior-100-complete.json" : "taoist-100-complete.json";
  const save = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "saves", file), "utf8"));
  save.classId = classId;
  save.difficulty = difficulty;
  save.currentMapId = "abyss-F311";
  save.abyssFloor = 311;
  save.abyssBest = Math.max(311, Number(save.abyssBest) || 0);
  // 首访要成立才会触发入口补给；这里只要看「削瓶」，先把访问记录清掉再给足药水。
  save.player.visitedMaps = {};
  save.player.potion = potion;
  save.player.hp = 0; // 0 = 让运行时按最大生命补满
  return save;
}

async function enterDeep(page, save) {
  await gotoWithSave(page, BASE_URL, SAVE_KEY, save);
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F311", null, { timeout: 20000 });
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  return page.evaluate(() => {
    const state = window.__ONEKNIFE_E2E__.testApi.state();
    return {
      potion: state.player.potion,
      // 日志正文带 <b> 标签，去掉后再断言，避免被标记包裹影响匹配。
      log: state.logs.map((entry) => String(entry.message).replace(/<[^>]+>/g, "")).join("\n")
    };
  });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const errors = [];
  try {
    // 一、烬火档法师：9 → 4（deepCapByClass.mage = 4，0.11.348 修梯度倒挂时从 3 提到 4）。
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      const mage = await enterDeep(page, buildSave("mage", "ember", 9));
      // 9 瓶 + 深层入口补给 2 瓶（0.11.420 起 F21 为 2）= 11 → 削到 4（削瓶排在补给之后，玩家看到的最终数就是上限）。
      assert.equal(mage.potion, 4, `烬火法师深层入场应削到 4 瓶，实际 ${mage.potion}`);
      assert.ok(mage.log.includes("深层药水预算"), "深层削瓶必须写一条「深层药水预算」日志（不能复用灰烬档文案）");
      console.log("CAP PASS：烬火法师 9 瓶 → 4 瓶");
    } finally {
      await context.close();
    }

    // 二、烬火档战士：9 → 9（未配置 deepCapByClass 的职业不限）。
    const context2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page2 = await context2.newPage();
    page2.on("pageerror", (error) => errors.push(error.message));
    try {
      const warrior = await enterDeep(page2, buildSave("warrior", "ember", 9));
      // 0.11.420：F21 起入口补给改成 2 瓶，所以 9 瓶存档进深层应看到 11。
      assert.equal(warrior.potion, 11, `烬火战士深层不应削瓶（9 + 补给 2），实际 ${warrior.potion}`);
      assert.ok(!warrior.log.includes("深层药水预算"), "战士不该收到削瓶日志");
      console.log("CAP PASS：烬火战士 9 瓶 + 入口补给 2 瓶");
    } finally {
      await context2.close();
    }

    // 三、灰烬档法师：9 → 9（灰烬深层保持 0.11.223 的放开口径）。
    const context3 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page3 = await context3.newPage();
    page3.on("pageerror", (error) => errors.push(error.message));
    try {
      const ashen = await enterDeep(page3, buildSave("mage", "ashen", 9));
      assert.equal(ashen.potion, 11, `灰烬法师深层不应削瓶（9 + 补给 2），实际 ${ashen.potion}`);
      console.log("CAP PASS：灰烬法师 9 瓶保持不变");
    } finally {
      await context3.close();
    }

    assert.deepEqual(errors, [], `页面出现异常：${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
