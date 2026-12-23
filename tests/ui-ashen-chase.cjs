// 0.11.209 回归：灰烬档第 51 关起「首领开始追人 + 按职业限带药水」。
// 两件事都是玩家能直接看到/感觉到的行为，且只作用于最高难度档，所以要同时守住三面：
//   1. 灰烬档 F51 法师入场被截到 3 瓶，战士/道士仍 1 瓶（按职业分档真的生效）；
//   2. 灰烬档 F51 首领在 2 秒内明显靠近玩家（追击段真的执行）；
//   3. 常规档第 51 关：药水不被截断、首领一动不动（对照组逐字不变）。
//   4. 0.11.254：追击在 HUD 上必须可见（灰烬档出现「首领锁定 · 追击中」，常规档不出现）——
//      首领比玩家快这件事玩家只能靠挨打才发现，没有提示等于暗改难度。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave, reseedAndReload } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

// 构造「第 51 关 + 指定难度」的存档：解锁灰烬需要百图通关 + 深层 10 层。
function stage51Save({ difficulty, classId }) {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.classId = classId;
  save.difficulty = difficulty;
  save.abyssBest = difficulty === "ashen" ? 10 : 0;
  save.currentMapId = "stage_051";
  save.player.potion = 5;
  save.player.deaths = save.player.deaths || 0;
  return save;
}

// 首领与玩家的距离（进图后立刻量一次，再等 2 秒量一次）。
const measure = () =>
  page.evaluate(() => {
    const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
    const boss = (runtime.state.entities || []).find((entity) => entity.boss && entity.alive);
    const player = runtime.state.player;
    return {
      potion: player.potion,
      boss: boss ? { x: Math.round(boss.x), y: Math.round(boss.y) } : null,
      dist: boss ? Math.round(Math.hypot(boss.x - player.x, boss.y - player.y)) : null,
      logs: runtime.state.logs.map((entry) => String(entry.message).replace(/<[^>]+>/g, "")),
      difficulty: runtime.state.difficulty
    };
  });

// HUD 动态栏文本：追击态在 #mapDynamics 里渲染（render-hud 懒包）。
const readDynamics = () => page.evaluate(() => (document.getElementById("mapDynamics") || {}).textContent || "");

let page;

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    // 1) 灰烬档 · 法师：限 3 瓶 + 首领追人
    await gotoWithSave(page, BASE_URL, SAVE_KEY, stage51Save({ difficulty: "ashen", classId: "mage" }));
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "stage_051", null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const first = await measure();
    assert.equal(first.difficulty, "ashen", `难度档未生效：${first.difficulty}`);
    assert.equal(first.potion, 3, `灰烬档 F51 法师应限带 3 瓶，实际 ${first.potion}`);
    assert.ok(
      first.logs.some((line) => line.includes("最多携带 3 瓶")),
      `入场日志未告知限带 3 瓶：${JSON.stringify(first.logs)}`
    );
    assert.ok(first.boss && first.dist !== null, "第 51 关没有存活首领，无法验证追击");

    await page.waitForTimeout(2000);
    const later = await measure();
    assert.ok(later.dist < first.dist - 40, `灰烬档 F51 首领 2 秒内应明显靠近（${first.dist} → ${later.dist}）`);
    const chasingText = await readDynamics();
    assert.match(chasingText, /首领锁定 · 追击中/, `灰烬档追击时 HUD 应给出提示，实际「${chasingText}」`);

    // 2) 灰烬档 · 战士：同一关仍限 1 瓶
    await reseedAndReload(page, SAVE_KEY, stage51Save({ difficulty: "ashen", classId: "warrior" }));
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "stage_051", null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const warrior = await measure();
    assert.equal(warrior.potion, 1, `灰烬档 F51 战士应限带 1 瓶，实际 ${warrior.potion}`);

    // 3) 常规档 · 法师：同关不截断、首领不追
    await reseedAndReload(page, SAVE_KEY, stage51Save({ difficulty: "normal", classId: "mage" }));
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "stage_051", null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const normalFirst = await measure();
    assert.equal(normalFirst.potion, 5, `常规档第 51 关不该截断药水，实际 ${normalFirst.potion}`);
    await page.waitForTimeout(2000);
    const normalLater = await measure();
    const calmText = await readDynamics();
    assert.doesNotMatch(calmText, /追击中/, `常规档不该出现追击提示，实际「${calmText}」`);
    assert.equal(normalLater.boss.x, normalFirst.boss.x, "常规档首领不该移动（x 变了）");
    assert.equal(normalLater.boss.y, normalFirst.boss.y, "常规档首领不该移动（y 变了）");

    assert.deepEqual(errors, [], "ashen chase 测试期间页面异常");
    process.stdout.write(
      `UI ashen chase: PASS · 法师限 3 瓶 · 战士限 1 瓶 · 追击 ${first.dist}→${later.dist} · HUD 冒提示 · 常规档首领静止无提示\n`
    );
  } finally {
    await context.close();
    await browser.close();
  }
})();
