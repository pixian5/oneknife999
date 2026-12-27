// 0.11.321 回归：用**真实玩家存档**（saves/real-player-progress.json，0.11.2xx 时代留下的 F90 档）冷启动，
// 断言新版能正常读档、深层 HUD 的层号只有一个口径、没有页面报错。
// 为什么单开一条：其余 UI 用例都用合成夹具（道士百图通关档等），合成档不会踩「真实档里带着旧文案/旧进度形状」的问题。
// 这条用例是发布积压（0.11.289 → 0.11.32x 一次跳几十版）时的最后一道人工替身：真实档能开、能看懂、能继续打。
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const REAL_SAVE = "saves/real-player-progress.json";

(async () => {
  const raw = JSON.parse(readFileSync(REAL_SAVE, "utf8"));
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    await context.addInitScript(
      ({ key, payload }) => {
        if (sessionStorage.getItem("__realSaveSeeded")) return;
        localStorage.setItem(key, JSON.stringify(payload));
        sessionStorage.setItem("__realSaveSeeded", "1");
      },
      { key: SAVE_KEY, payload: raw }
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F90", null, {
      timeout: 20000
    });
    // 0.11.388：三选一面板走懒 chunk（render-hud-panels → abyss-blessing-panel），本机实测冷启动
    // 2.0–2.3s 才弹；原来这里固定等 900ms，全量 UI 里必然踩空（0.11.388 唯一一条红）。
    // 断言针对的是「已清层未选卡要补弹」，不是「多快弹」，所以改成等条件出现而不是等时钟。
    await page
      .waitForFunction(
        () => {
          const modal = document.querySelector("#abyssBlessingModal");
          return Boolean(modal && !modal.classList.contains("hidden"));
        },
        null,
        { timeout: 15000 }
      )
      .catch(() => {});
    await page.waitForTimeout(120);

    const hud = await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      const text = (id) => document.querySelector(id)?.textContent?.replace(/\s+/g, " ").trim() || "";
      // 目标卡与任务链都在这块里；HUD 之外的日志不算（日志里出现「第 90 层」是正常的）。
      const panel = ["#mapObjectiveTitle", "#questDescription", "#questTag", ".region-tip"].map(text).join(" | ");
      return {
        map: st.currentMapId,
        floor: st.abyssFloor,
        best: st.abyssBest,
        level: st.player.level,
        tip: text(".region-tip"),
        objective: text("#mapObjectiveTitle"),
        quest: text("#questDescription"),
        panel,
        stats: text("#statsLine"),
        blessingModal: Boolean(document.querySelector("#abyssBlessingModal.show, #abyssBlessingModal:not(.hidden)"))
      };
    });

    // A 段：真实档读进来必须还是原来那一层，进度不被任何一版迁移洗掉。
    assert.equal(hud.map, "abyss-F90", `真实档应停在 abyss-F90，实际 ${hud.map}`);
    assert.equal(hud.floor, 90, `abyssFloor 应恢复为 90，实际 ${hud.floor}`);
    assert.equal(hud.best, 90, `abyssBest 应恢复为 90，实际 ${hud.best}`);
    assert.equal(hud.level, 41, `等级应恢复为 41，实际 ${hud.level}`);
    assert.equal(hud.tip, "第 90 层 / 最深 90 层", `深层区域行应写当前/最深，实际「${hud.tip}」`);
    // 0.11.324：真实档是 100 主线 + abyss-F90 全 completed，旧口径 clearedMapCount 报 101 → 「通关 101/100」。
    assert.match(hud.stats, /通关 100\/100/, `深层清层不能顶穿百图计数，实际「${hud.stats}」`);

    // B 段：层号只能有一个口径。站在 F90，「下一层」处处是 91；
    // 0.11.321 之前 maps.js 的故事 objective 写死「深入第 90 层」，任务链首句与目标卡互相打架。
    assert.match(hud.objective, /深入第 91 层/, `目标卡应指向第 91 层，实际「${hud.objective}」`);
    assert.match(hud.quest, /深入第 91 层/, `任务链应指向第 91 层，实际「${hud.quest}」`);
    assert.ok(!/深入第\s*90\s*层/.test(hud.panel), `HUD 不得出现「深入第 90 层」（脚下这层）：${hud.panel}`);

    // C 段：F90 已清层且本趟没有选卡记录 → 补弹三选一（0.10.82 起的行为，真实档最容易踩）。
    assert.ok(hud.blessingModal, "已清层未选卡的深层档，冷启动应补弹祝福三选一");

    assert.deepEqual(errors, [], `页面不应有报错：${errors.join(" | ")}`);
    console.log("UI real-save boot: PASS（真实档 F90 冷启动 + 单一层号口径）");
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
