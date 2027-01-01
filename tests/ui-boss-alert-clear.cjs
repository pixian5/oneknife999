// 0.8.66 回归：深层清层瞬间死亡首领实体仍在，首领情报卡必须收起。
// 旧实现只处理“读档后无首领实体”，实时击杀后会留下“已击破 · 0 秒后刷新”，
// 与本层“首领不再重生”互相矛盾。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave, reseedAndReload } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

function stageSave(mapId) {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = mapId;
  save.abyssFloor = 0;
  save.abyssBest = 0;
  save.player.x = 240;
  save.player.y = 705;
  save.mapProgress = save.mapProgress || {};
  // 把该图重置为未通关，确保首领是满血阶段 1 的在场状态
  delete save.mapProgress[mapId];
  return save;
}

function abyssSave() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "abyss-F2";
  save.abyssFloor = 2;
  save.abyssBest = 2;
  save.player.x = 240;
  save.player.y = 705;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F2"] = {
    kills: 0,
    need: 5,
    bossDefeated: false,
    completed: false,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: false,
    siteClaimed: false,
    killAnnounced: false
  };
  return save;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    // 0.11.538 回归：首领情报卡缓存签名原先只有 存活/血量%/阶段，缺 boss.name 与阶段总数。
    // 切到另一张同样满血阶段 1 的首领图时 panelChanged 早退，立绘换了、名字和阶段却停在旧图。
    const stage011Save = stageSave("stage_011");
    // 两张图的通关进度都归零，切图时 quest 签名不变，才能单独测到 currentMapId 缺失
    delete stage011Save.mapProgress.stage_012;
    await gotoWithSave(page, BASE_URL, SAVE_KEY, stage011Save);
    await page.waitForFunction(
      () =>
        window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "stage_011" &&
        window.__ONEKNIFE_E2E__?.maps?.ready === true &&
        document.documentElement.dataset.hudPanels === "1"
    );
    await page.waitForTimeout(180);
    const stageSwitch = await page.evaluate(async () => {
      const api = window.__ONEKNIFE_E2E__;
      const runtime = api.modules.runtime;
      const read = () => {
        const boss = runtime.state.entities.find((entity) => entity.boss);
        const sinPill = document.querySelector("#sinPill");
        return {
          mapId: runtime.state.currentMapId,
          bossName: boss?.name || "",
          phases: runtime.activeMap().boss?.phases || 0,
          text: document.querySelector("#bossAlertText")?.textContent || "",
          hidden: document.querySelector("#bossAlert")?.classList.contains("hidden"),
          damage: document.querySelector("#damageEstimate")?.textContent || "",
          sinHidden: sinPill?.classList.contains("hidden"),
          sinText: sinPill?.textContent || "",
          sinRed: sinPill?.classList.contains("red")
        };
      };
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      api.testApi.renderAll();
      await frame();
      const first = read();
      api.testApi.loadMap("stage_012", 240, 705, true);
      api.testApi.renderAll();
      await frame();
      const second = read();
      // 0.11.539 回归：玩家面板缓存签名缺 currentMapId / quest.need / sin；
      // 切到另一张通关签名相同的图时「普攻期望(本区怪)」停在旧图，罪恶值变化也不刷罪恶胶囊。
      runtime.state.player.sin = 100;
      api.testApi.renderAll();
      await frame();
      const sin100 = read();
      runtime.state.player.sin = 300;
      api.testApi.renderAll();
      await frame();
      const sin300 = read();
      // 改一个已在签名内的值强制重建，作为本图伤害期望的正确对照
      runtime.state.player.exp += 1;
      api.testApi.renderAll();
      await frame();
      const refreshed = read();
      return { first, second, sin100, sin300, refreshed };
    });
    assert.match(stageSwitch.first.text, new RegExp(`${stageSwitch.first.bossName} · 100% 生命 · 阶段 1/${stageSwitch.first.phases}`), `stage_011 首领情报未显示本图首领：${stageSwitch.first.text}`);
    assert.equal(stageSwitch.second.mapId, "stage_012");
    assert.notEqual(stageSwitch.second.bossName, stageSwitch.first.bossName);
    assert.match(stageSwitch.second.text, new RegExp(`${stageSwitch.second.bossName} · 100% 生命 · 阶段 1/${stageSwitch.second.phases}`), `切图后首领情报仍停在旧首领：${stageSwitch.second.text}`);
    assert.notEqual(stageSwitch.first.damage, stageSwitch.refreshed.damage, `两张图的普攻期望应不同，才测得到切图刷新：${stageSwitch.first.damage}`);
    assert.equal(stageSwitch.second.damage, stageSwitch.refreshed.damage, `切图后「普攻期望(本区怪)」没刷新：${stageSwitch.second.damage} / 正确 ${stageSwitch.refreshed.damage}`);
    assert.equal(stageSwitch.sin100.sinHidden, false, "罪恶值变为 100 后罪恶胶囊仍隐藏");
    assert.match(stageSwitch.sin100.sinText, /罪恶 100/, `罪恶胶囊文案未刷新：${stageSwitch.sin100.sinText}`);
    assert.equal(stageSwitch.sin100.sinRed, false, "罪恶 100 不应显示红名样式");
    assert.match(stageSwitch.sin300.sinText, /红名 · 罪恶 300/, `红名胶囊文案未刷新：${stageSwitch.sin300.sinText}`);
    assert.equal(stageSwitch.sin300.sinRed, true, "罪恶 300 应显示红名样式");

    await reseedAndReload(page, SAVE_KEY, abyssSave());
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F2");
    await page.waitForTimeout(180);

    const result = await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const main = window.__ONEKNIFE_E2E__.modules.main;
      const boss = runtime.state.entities.find((entity) => entity.boss);
      if (!boss) return { skipped: true };
      const progress = runtime.mapProgress();
      progress.kills = progress.need;
      const beforeHidden = document.querySelector("#bossAlert")?.classList.contains("hidden");
      // 0.11.49：F2 首领带「残星复起」，第一次倒下会复原；原来连打两次中间固定 120ms，
      // 压满 2 核时复原帧/进度写入都可能慢于 120ms，第二次打的是「已复原但未登记」的首领。
      // 改为「打到进度真的写进 bossDefeated 为止」，每轮等一帧，最多 8 次。
      let attempts = 0;
      while (!progress.bossDefeated && attempts < 8) {
        main.defeat(boss);
        attempts += 1;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return {
        skipped: false,
        beforeHidden,
        attempts,
        completed: progress.completed,
        bossDefeated: progress.bossDefeated
      };
    });

    assert.equal(result.skipped, false, "深层测试层没有首领实体");
    assert.equal(result.beforeHidden, false, "首领在场时情报卡不应隐藏");
    assert.equal(result.bossDefeated, true, `首领击杀未写入关卡进度（打了 ${result.attempts} 次）`);
    assert.equal(result.completed, true, "首领击杀后本层未标记完成");
    // 0.11.49：情报卡的显隐由渲染帧同步，别用固定 sleep 等；等它真的变成 hidden（上限 8s）。
    await page.waitForFunction(() => document.querySelector("#bossAlert")?.classList.contains("hidden") === true, { timeout: 8000 });
    const after = await page.evaluate(() => ({
      hidden: document.querySelector("#bossAlert")?.classList.contains("hidden"),
      text: document.querySelector("#bossAlertText")?.textContent || ""
    }));
    assert.equal(after.hidden, true, "深层清层后首领情报卡仍然显示");
    assert.ok(!after.text.includes("秒后刷新"), `清层后仍显示重生倒计时：${after.text}`);
    assert.deepEqual(errors, [], "首领情报卡清层测试期间页面异常");
    process.stdout.write(`UI boss alert clear: PASS（切图首领名/本区怪伤害/罪恶胶囊同步；连打破复原 ${result.attempts} 次）\n`);
  } finally {
    await context.close();
    await browser.close();
  }
})();
