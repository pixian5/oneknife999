// 0.11.268 用时产生玩法意义：
//   ① 深层每 10 层里程碑日志/提示带「本轮用时 + 层均」，清层时累计本趟层数与耗时
//   ② 主线每 10 关章末记一次本章用时
// 断言口径：用「区间稳定」的数字（层均取 4.2 分、本章 20 分），不绑定瞬时秒数。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

function baseSave() {
  return JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
}

// F40（首领层）已达成「清完 5 只 + 首领击破」，只差一次 checkMapCompletion 结算。
function abyssMilestoneSave() {
  const save = baseSave();
  save.currentMapId = "abyss-F40";
  save.abyssFloor = 40;
  save.abyssBest = 40;
  save.player.x = 480;
  save.player.y = 780;
  save.abyssRun = { seed: 424242, blessings: [], offerFloor: 40 };
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F40"] = {
    kills: 5,
    need: 5,
    bossDefeated: true,
    completed: false,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: true,
    siteClaimed: false,
    killAnnounced: true,
    echoEarlyDefeated: false,
    bossMarksAwarded: false
  };
  return save;
}

// 主线：只留 9 张已通关图，当前图已达成清剿+首领，结算后正好第 10 关（第 1 章末）。
function chapterSave() {
  const save = baseSave();
  const ids = Object.keys(save.mapProgress || {}).filter((id) => !id.startsWith("abyss"));
  assert.ok(ids.length >= 10, `存档里主线图不足 10 张：${ids.length}`);
  const keep = ids.slice(0, 9);
  const target = ids[9];
  const progress = {};
  for (const id of keep) progress[id] = { ...save.mapProgress[id], completed: true };
  progress[target] = {
    kills: 6,
    need: 6,
    bossDefeated: true,
    completed: false,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: true,
    siteClaimed: false,
    killAnnounced: false,
    echoEarlyDefeated: false,
    bossMarksAwarded: false
  };
  save.mapProgress = progress;
  save.currentMapId = target;
  save.abyssFloor = 0;
  save.abyssBest = 0;
  save.abyssRun = null;
  return save;
}

async function boot(browser, save, mapId, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await gotoWithSave(page, BASE_URL, SAVE_KEY, save);
  await page.waitForFunction((id) => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === id, mapId);
  // log() 走 render-lazy 代理：渲染包没就绪时消息先落 pending，读 state.logs 会是空。
  // 等日志面板真的挂上（渲染包已 ready 并回灌 pending）再开始断言。
  await page.waitForFunction(() => Boolean(document.getElementById("eventLog")), null, { timeout: 15000 });
  return { context, page, errors };
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    // ① 深层里程碑：sec 2500 / 已清 9 层 → 第 40 层清完变 10 层 → 层均 4.2 分；本轮 3900s → 1 时 5 分
    {
      const { context, page, errors } = await boot(browser, abyssMilestoneSave(), "abyss-F40");
      try {
        // 里程碑行由懒包 render-hud-panels 自建：等节点出现再断言（别赌时序）
        await page.waitForFunction(() => Boolean(document.querySelector("#abyssMilestoneLine")), null, { timeout: 15000 });
        const result = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const p = api.testApi.state().player;
          p.playSeconds = 7200;
          p.abyssSec = 2500;
          p.abyssFloors = 9;
          p.abyssT0 = 3300;
          p.abyssFloorAt = 7200;
          const done = api.modules.main.checkMapCompletion();
          api.testApi.renderAll();
          return {
            done,
            progress: api.snapshot()?.progress["abyss-F40"],
            log: (api.testApi.state().logs || []).map((row) => row.message).join("\n"),
            counters: { sec: p.abyssSec, floors: p.abyssFloors }
          };
        });
        assert.equal(result.done, true, "F40 应结算为已清层");
        assert.equal(result.progress.completed, true, "F40 未置 completed");
        assert.equal(result.counters.floors, 10, `清层计数应 +1：${result.counters.floors}`);
        assert.ok(result.counters.sec >= 2500, `本趟耗时应累计：${result.counters.sec}`);
        assert.match(result.log, /深层里程碑[\s\S]*第 40 层首通/, `缺少里程碑日志：${result.log.slice(-400)}`);
        assert.match(result.log, /层均 4\.2 分/, `里程碑应报层均用时：${result.log.slice(-400)}`);
        assert.match(result.log, /本轮 1 时 5 分/, `里程碑应报本轮用时：${result.log.slice(-400)}`);
        // 0.11.269：里程碑常驻行也要带层均（懒包渲染，需要一次 renderAll 才更新），不足 3 层不显示
        const hud = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          api.testApi.renderAll();
          const line = document.querySelector("#abyssMilestoneLine");
          const text = line ? line.textContent || "" : "";
          // 层数不足 3 时不应出现层均
          const p = api.testApi.state().player;
          const keep = { sec: p.abyssSec, floors: p.abyssFloors };
          p.abyssSec = 60;
          p.abyssFloors = 2;
          api.testApi.renderAll();
          const early = document.querySelector("#abyssMilestoneLine")?.textContent || "";
          p.abyssSec = keep.sec;
          p.abyssFloors = keep.floors;
          api.testApi.renderAll();
          return { text, early };
        });
        assert.match(hud.text, /层均 4\.2 分/, `里程碑行应带层均：${hud.text}`);
        assert.ok(!/层均/.test(hud.early), `不足 3 层不应显示层均：${hud.early}`);

        // 同一层重复结算：不再刷里程碑，也不重复累计层数
        const next = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const p = api.testApi.state().player;
          const done = api.modules.main.checkMapCompletion();
          api.testApi.renderAll();
          return { done, floors: p.abyssFloors, log: (api.testApi.state().logs || []).map((row) => row.message).join("\n") };
        });
        assert.equal(next.done, false, "已清层重复结算应返回 false");
        assert.equal(next.floors, 10, `重复结算不应再累计层数：${next.floors}`);
        assert.equal((next.log.match(/第 40 层首通/g) || []).length, 1, "里程碑只应记一次");
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }

    // ② 主线章末：第 10 关结算 → 日志记「第 1–10 关用时 20 分」，chapterAt 归零重计
    {
      const save = chapterSave();
      const mapId = save.currentMapId;
      const { context, page, errors } = await boot(browser, save, mapId);
      try {
        const first = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const p = api.testApi.state().player;
          p.playSeconds = 5000;
          p.chapterAt = 3800;
          // 本章增量：击杀 12 / 死亡 3（chapterDeathsAt / chapterKillsAt 为章初快照）
          p.kills = 40;
          p.chapterKillsAt = 28;
          p.deaths = 5;
          p.chapterDeathsAt = 2;
          const done = api.modules.main.checkMapCompletion();
          api.testApi.renderAll();
          return {
            done,
            log: (api.testApi.state().logs || []).map((row) => row.message).join("\n"),
            chapterAt: p.chapterAt,
            playSeconds: p.playSeconds
          };
        });
        assert.equal(first.done, true, "第 10 关应结算为通关");
        assert.match(first.log, /完成[\s\S]*第 1–10 关用时 20 分/, `缺少章末计时日志：${first.log.slice(-500)}`);
        assert.ok(first.chapterAt >= 5000, `chapterAt 应重置到当前用时：${first.chapterAt}`);
        // 0.11.269：章末非阻塞横幅（懒包，异步 import）——带本章用时、击杀与死亡增量
        await page.waitForFunction(() => Boolean(document.querySelector("#chapterBanner")), null, { timeout: 10000 });
        const banner = await page.evaluate(() => {
          const node = document.querySelector("#chapterBanner");
          if (!node) return { text: "", opacity: "0", pointer: "", rect: null };
          const style = getComputedStyle(node);
          const box = node.getBoundingClientRect();
          return {
            text: node.textContent || "",
            opacity: style.opacity,
            pointer: style.pointerEvents,
            rect: { x: box.x, y: box.y, w: box.width, h: box.height, vw: innerWidth, vh: innerHeight }
          };
        });
        assert.match(banner.text, /完成/, `横幅应写明章节完成：${banner.text}`);
        assert.match(banner.text, /用时 20 分/, `横幅应带本章用时：${banner.text}`);
        assert.match(banner.text, /击杀 12/, `横幅应带本章击杀增量：${banner.text}`);
        assert.match(banner.text, /死亡 3 次/, `横幅应带本章死亡增量：${banner.text}`);
        assert.notEqual(banner.opacity, "0", `横幅应可见：opacity=${banner.opacity}`);
        // 非阻塞是硬要求：绝不接收点击，且在视口内（390 宽下曾被挤成 4 行、压住顶部按钮，已否决）
        assert.equal(banner.pointer, "none", `横幅不得接收点击：pointer-events=${banner.pointer}`);
        assert.ok(banner.rect.w <= banner.rect.vw, `横幅超宽：${banner.rect.w} > ${banner.rect.vw}`);
        assert.ok(banner.rect.x >= 0 && banner.rect.x + banner.rect.w <= banner.rect.vw + 1, `横幅越界：${JSON.stringify(banner.rect)}`);
        const snap = await page.evaluate(() => {
          const p = window.__ONEKNIFE_E2E__.testApi.state().player;
          return { deaths: p.chapterDeathsAt, kills: p.chapterKillsAt };
        });
        assert.equal(snap.deaths, 5, `章初死亡快照应推进：${snap.deaths}`);
        assert.equal(snap.kills, 40, `章初击杀快照应推进：${snap.kills}`);
        const again = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const before = (api.testApi.state().logs || []).map((row) => row.message).join("\n");
          api.modules.main.checkMapCompletion();
          const after = (api.testApi.state().logs || []).map((row) => row.message).join("\n");
          return { repeated: (after.match(/关用时/g) || []).length, before: (before.match(/关用时/g) || []).length };
        });
        assert.equal(again.repeated, again.before, "重复结算不应重复记章末用时");
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }
    // ③ 360px 窄屏：章末字幕必须留在视口内、两行内（贴顶版本曾压住设置/音效按钮，已否决）
    {
      const save = chapterSave();
      const mapId = save.currentMapId;
      const { context, page, errors } = await boot(browser, save, mapId, { width: 360, height: 640 });
      try {
        await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const p = api.testApi.state().player;
          p.playSeconds = 5000;
          p.chapterAt = 3800;
          p.kills = 40;
          p.chapterKillsAt = 28;
          api.modules.main.checkMapCompletion();
        });
        await page.waitForFunction(
          () => {
            const node = document.querySelector("#chapterBanner");
            return node && getComputedStyle(node).opacity === "1";
          },
          null,
          { timeout: 10000 }
        );
        const narrow = await page.evaluate(() => {
          const node = document.querySelector("#chapterBanner");
          const box = node.getBoundingClientRect();
          return { x: box.x, y: box.y, w: box.width, h: box.height, vw: innerWidth, vh: innerHeight };
        });
        assert.ok(narrow.x >= 0 && narrow.x + narrow.w <= narrow.vw + 1, `窄屏字幕越界：${JSON.stringify(narrow)}`);
        assert.ok(narrow.h <= 120, `窄屏字幕应两行内（被挤成多行＝宽度算错）：${JSON.stringify(narrow)}`);
        assert.ok(narrow.y + narrow.h <= narrow.vh, `窄屏字幕超出底部：${JSON.stringify(narrow)}`);
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }
    console.log("ui-pace-summary: PASS");
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error("ui-pace-summary: FAIL", error);
  process.exit(1);
});
