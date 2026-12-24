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
        // 0.11.275：里程碑文案改由懒包 abyss-pace.js 拼（主包只传数据与 log/toast），
        // 日志要等动态 import 落定才出现，等文案而不是赌时序。
        await page
          .waitForFunction(
            () => /深层里程碑/.test((window.__ONEKNIFE_E2E__?.testApi?.state?.().logs || []).map((row) => row.message).join("\n")),
            null,
            { timeout: 6000 }
          )
          .catch(() => {});
        const logText = await page.evaluate(() =>
          (window.__ONEKNIFE_E2E__.testApi.state().logs || []).map((row) => row.message).join("\n")
        );
        assert.equal(result.done, true, "F40 应结算为已清层");
        assert.equal(result.progress.completed, true, "F40 未置 completed");
        assert.equal(result.counters.floors, 10, `清层计数应 +1：${result.counters.floors}`);
        assert.ok(result.counters.sec >= 2500, `本趟耗时应累计：${result.counters.sec}`);
        assert.match(logText, /深层里程碑[\s\S]*第 40 层首通/, `缺少里程碑日志：${logText.slice(-400)}`);
        assert.match(logText, /层均 4\.2 分/, `里程碑应报层均用时：${logText.slice(-400)}`);
        assert.match(logText, /本轮 1 时 5 分/, `里程碑应报本轮用时：${logText.slice(-400)}`);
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
          // 0.11.273：本章 3 次死亡的上下文（字幕据此算「主要死因」）——2 次中毒 + 1 次地面危险区
          const st = api.testApi.state();
          st.diagnostics ||= {};
          st.diagnostics.deaths = [{ killer: "中毒" }, { killer: "地面危险区" }, { killer: "中毒" }];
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
        // 0.11.280：章末逻辑整体下沉懒包，日志是动态 import 之后才写的——必须等日志出现再断言，
        // 不能再拿结算瞬间的同步快照（原来主包内联时是同步的，这条断言因此假红过一次）。
        const chapterLog = await page.waitForFunction(
          () => {
            const text = (window.__ONEKNIFE_E2E__.testApi.state().logs || []).map((row) => row.message).join("\n");
            return /第 1–10 关用时 20 分/.test(text) ? text : null;
          },
          null,
          { timeout: 10000 }
        );
        assert.match(await chapterLog.jsonValue(), /完成[\s\S]*第 1–10 关用时 20 分/, "缺少章末计时日志");
        // 章初快照由懒包推进，同样要等它落回 state 再断言
        await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().player.chapterAt >= 5000, null, {
          timeout: 10000
        });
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
        // 0.11.273：主要死因（本章 3 次死亡里「中毒」2 次最多）——只在死亡 ≥2 时出现
        assert.match(banner.text, /主要死因：中毒 ×2/, `横幅应带本章主要死因：${banner.text}`);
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
        assert.ok(narrow.h <= 120, `窄屏字幕应三行内（标题 + 增量 + 死因；被挤成更多行＝宽度算错）：${JSON.stringify(narrow)}`);
        assert.ok(narrow.y + narrow.h <= narrow.vh, `窄屏字幕超出底部：${JSON.stringify(narrow)}`);
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }
    // ④ 深层层均历史最好（0.11.272）：≥5 层才记录；首次不弹「新纪录」，破纪录才提示
    {
      const save = abyssMilestoneSave();
      // 本趟已清 4 层：清完 F40 变 5 层，正好达到评比门槛
      save.player.abyssSec = 800;
      save.player.abyssFloors = 4;
      const { context, page, errors } = await boot(browser, save, "abyss-F40");
      try {
        await page.waitForFunction(() => Boolean(document.querySelector("#abyssMilestoneLine")), null, { timeout: 15000 });
        // 0.11.275 起 `recordAbyssPace` 在懒包 `abyss-pace.js` 里，清层后是**异步**落值——
        // 先让页面把首段的点击/结算跑完，再由 waitForFunction 等 `bestPaceSec` 落定，不能点完立刻读。
        const first = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const p = api.testApi.state().player;
          p.playSeconds = 7200;
          p.abyssFloorAt = 7200; // 本层耗时 0，层均口径可精确到 160 秒
          p.abyssT0 = 0;
          // 0.11.274：本趟深层死亡 3 次（中毒×2 + 地面危险区×1）——设置面板据此报「深层死因 中毒 ×2」
          p.deaths = 12;
          p.abyssDeathsAt = 9;
          const st = api.testApi.state();
          st.diagnostics ||= {};
          st.diagnostics.deaths = [{ killer: "中毒" }, { killer: "中毒" }, { killer: "地面危险区" }];
          const done = api.modules.main.checkMapCompletion();
          api.testApi.renderAll();
          return {
            done,
            best: p.bestPaceSec,
            bestFloors: p.bestPaceFloors,
            log: (api.testApi.state().logs || []).map((row) => row.message).join("\n"),
            line: document.querySelector("#abyssMilestoneLine")?.textContent || ""
          };
        });
        assert.equal(first.done, true, "F40 应结算为已清层");
        // 懒包落值：等 bestPaceSec 出现，再回读日志与里程碑行
        await page.waitForFunction(() => Number(window.__ONEKNIFE_E2E__.testApi.state().player.bestPaceSec) === 160, null, {
          timeout: 5000
        });
        const firstAfter = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const p = api.testApi.state().player;
          api.testApi.renderAll();
          return {
            best: p.bestPaceSec,
            bestFloors: p.bestPaceFloors,
            log: (api.testApi.state().logs || []).map((row) => row.message).join("\n"),
            line: document.querySelector("#abyssMilestoneLine")?.textContent || ""
          };
        });
        assert.equal(firstAfter.best, 160, `5 层 800 秒 → 层均 160 秒：${firstAfter.best}`);
        assert.equal(firstAfter.bestFloors, 5, `记录应带采样层数：${firstAfter.bestFloors}`);
        assert.ok(!/新纪录/.test(firstAfter.log), `首次记录不该弹新纪录：${firstAfter.log.slice(-300)}`);
        assert.match(firstAfter.line, /层均 2\.7 分/, `里程碑行应带本趟层均：${firstAfter.line}`);
        assert.match(firstAfter.line, /历史最快 2\.7 分\/层/, `里程碑行应带历史最快：${firstAfter.line}`);

        // 破纪录：本趟累计 500 秒 / 10 层 = 50 秒/层（快于 160），应提示「原纪录 2.7 分」。
        // 注意不能用 loadMap("abyss-F41") 切层：深层地图是按层懒生成的，此刻 MAPS 里没有 F41（会抛「未知地图」）；
        // 重置本层进度再结算，等价于「同一层再刷一遍」，也更贴近真实重复刷图路径。
        const second = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const p = api.testApi.state().player;
          const st = api.testApi.state();
          st.mapProgress["abyss-F40"] = {
            kills: 5,
            need: 5,
            bossDefeated: true,
            completed: false,
            killAnnounced: true,
            completionAnnounced: false
          };
          p.abyssSec = 500;
          p.abyssFloors = 9;
          p.playSeconds = 7300;
          p.abyssFloorAt = 7300;
          const done = api.modules.main.checkMapCompletion();
          api.testApi.renderAll();
          return {
            done,
            best: p.bestPaceSec,
            log: (api.testApi.state().logs || []).map((row) => row.message).join("\n"),
            line: document.querySelector("#abyssMilestoneLine")?.textContent || ""
          };
        });
        assert.equal(second.done, true, "重置后的 F40 应再次结算为已清层");
        await page.waitForFunction(() => Number(window.__ONEKNIFE_E2E__.testApi.state().player.bestPaceSec) === 50, null, {
          timeout: 5000
        });
        const secondAfter = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          api.testApi.renderAll();
          return {
            best: api.testApi.state().player.bestPaceSec,
            log: (api.testApi.state().logs || []).map((row) => row.message).join("\n"),
            line: document.querySelector("#abyssMilestoneLine")?.textContent || ""
          };
        });
        assert.equal(secondAfter.best, 50, `50 秒/层 应刷新纪录：${secondAfter.best}`);
        assert.match(secondAfter.log, /层均新纪录/, `破纪录应记一条：${secondAfter.log.slice(-400)}`);
        // 0.11.274 起措辞为「上次 层均 2.7 分」（不再剥 paceText 的「层均」前缀，省 22B）
        assert.match(secondAfter.log, /上次\s*层均 2\.7 分/, `应报上次成绩：${secondAfter.log.slice(-400)}`);
        assert.match(secondAfter.line, /历史最快 50 秒\/层/, `里程碑行应刷新历史最快：${secondAfter.line}`);

        // 0.11.293：历来卡层（跨行程）——`player.abyssDeathLog` 累计，门槛 3 次。
        // 0.11.296：记录改成扁平数组 [层号, 怪名]。这里灌 F47×5、F88×2、脏层号 → 只该报 F47（88 只死 2 次不算卡，脏项不参与）。
        await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const log = [];
          for (let i = 0; i < 5; i += 1) log.push([47, "怪"]);
          for (let i = 0; i < 2; i += 1) log.push([88, "怪"]);
          log.push(["x", "怪"]);
          api.testApi.state().player.abyssDeathLog = log;
        });
        // 设置面板「本局战绩」同口径（懒包渲染，等面板真的挂上）
        await page.click("#settingsBtn");
        await page.waitForFunction(() => document.querySelectorAll("#keybindList .keybind-row").length > 0, null, { timeout: 15000 });
        const stats = await page.evaluate(() => document.querySelector("#keybindList")?.textContent || "");
        assert.match(stats, /本局战绩/, `设置面板应有本局战绩：${stats.slice(-200)}`);
        assert.match(stats, /深层层均 /, `本局战绩应带本趟层均：${stats.slice(-200)}`);
        assert.match(stats, /历史最快 50 秒\/层/, `本局战绩应带历史最快：${stats.slice(-200)}`);
        // 0.11.274：本趟深层主要死因（≥2 次才报，取最多的那条）
        assert.match(stats, /深层死因 中毒 ×2/, `本局战绩应带本趟深层死因：${stats.slice(-200)}`);
        // 0.11.277：死因要「可行动化」——设置面板追加一句解法（中毒 → 解毒药）
        assert.match(stats, /下一步：解毒药能立刻清毒/, `设置面板应给死因配解法：${stats.slice(-200)}`);
        assert.match(stats, /历来卡层 F47×5/, `设置面板应报历来卡层：${stats.slice(-200)}`);
        assert.ok(!stats.includes("F88"), `只死 2 次的层不该写成卡层：${stats.slice(-200)}`);
        // 0.11.294：卡层死因——最卡那层再补「死在谁手里」（该层同怪死 ≥2 次才算，第二层不报）
        await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const log = [];
          for (let i = 0; i < 9; i += 1) log.push([47, "裂碑领主·反伤"]);
          log.push([47, "剧毒喷吐"]);
          for (let i = 0; i < 6; i += 1) log.push([88, "石甲守卫"]);
          api.testApi.state().player.abyssDeathLog = log;
        });
        // 面板已开着时再点 #settingsBtn 会被遮罩挡住，先走面板自己的关闭按钮
        await page.click("[data-close-settings]");
        await page.click("#settingsBtn");
        await page.waitForFunction(() => /历来卡层/.test(document.querySelector("#keybindList")?.textContent || ""), null, {
          timeout: 15000
        });
        const stats2 = await page.evaluate(() => document.querySelector("#keybindList")?.textContent || "");
        assert.match(stats2, /F47 多死于 裂碑领主·反伤×9/, `最卡层应报头号死因：${stats2.slice(-260)}`);
        assert.ok(!stats2.includes("剧毒喷吐"), `该层只死 1 次的怪不算死因：${stats2.slice(-260)}`);
        assert.ok(!stats2.includes("石甲守卫"), `第二层不重复报死因（面板只补最卡那层）：${stats2.slice(-260)}`);
        // 0.11.296：本趟深坑死法分布——≥2 类才出现（一类时上面战绩行已报「深层死因 X×N」就不重复），
        // 归一规则：underfoot 存在 → 脚下危险区；killer 含「中毒/毒层」→ 中毒；否则保留怪名。
        await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const st = api.testApi.state();
          const tail = (killer, underfoot = null) => ({ mapId: st.currentMapId, killer, underfoot, poison: 0 });
          st.diagnostics.deaths = [
            tail("中毒"),
            tail("中毒"),
            tail("中毒"),
            tail("裂碑领主·反伤"),
            tail("裂碑领主·反伤"),
            tail("熔岩", "lava")
          ];
          st.player.deaths = 20;
          st.player.abyssDeathsAt = 14; // 本趟 6 次，正好覆盖上面 6 条
        });
        await page.click("[data-close-settings]");
        await page.click("#settingsBtn");
        await page.waitForFunction(() => /本趟深坑死法/.test(document.querySelector("#keybindList")?.textContent || ""), null, {
          timeout: 15000
        });
        const stats3 = await page.evaluate(() => document.querySelector("#keybindList")?.textContent || "");
        assert.match(stats3, /本趟深坑死法 中毒×3 · 裂碑领主·反伤×2/, `本趟死法应报前两类、只出现 1 次的不报：${stats3.slice(-300)}`);
        assert.ok(!stats3.includes("脚下危险区"), `只出现 1 次的「脚下危险区」不该进分布：${stats3.slice(-300)}`);
        assert.ok(!stats3.includes("熔岩"), `归一到「脚下危险区」后不该再露原怪名：${stats3.slice(-300)}`);
        // 0.11.299：本局主线卡关——历来卡层只覆盖深层（abyssDeathLog 跨行程），
        // 主线的死亡上下文不进存档，只能从本局 diagnostics.deaths 的 mapId 派生；门槛同为 3 次。
        await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const st = api.testApi.state();
          st.diagnostics.deaths = [
            { mapId: "stage_047", killer: "石甲守卫" },
            { mapId: "stage_047", killer: "石甲守卫" },
            { mapId: "stage_047", killer: "石甲守卫" },
            { mapId: "stage_088", killer: "毒雾" },
            { mapId: "stage_088", killer: "毒雾" },
            { mapId: "abyss-F40", killer: "中毒" },
            { mapId: "ash_outskirts", killer: "狼" },
            { mapId: "ash_outskirts", killer: "狼" },
            { mapId: "ash_outskirts", killer: "狼" }
          ];
        });
        await page.click("[data-close-settings]");
        await page.click("#settingsBtn");
        await page.waitForFunction(() => /本局主线卡关/.test(document.querySelector("#keybindList")?.textContent || ""), null, {
          timeout: 15000
        });
        const stats4 = await page.evaluate(() => document.querySelector("#keybindList")?.textContent || "");
        assert.match(stats4, /本局主线卡关 第 47 图×3/, `设置面板应报本局主线卡关：${stats4.slice(-300)}`);
        assert.ok(!/第 88 图/.test(stats4), `只死 2 次的主线图不算卡关：${stats4.slice(-300)}`);
        assert.ok(!/第 (0|1|101) 图/.test(stats4), `越界关序号不该上榜：${stats4.slice(-300)}`);
        // 面板写法必须是一行、不超宽（skill-modal-tip 允许换行，这里锁内容长度以防堆成三行）
        assert.ok(stats3.length < 1200, `战绩面板文案过长：${stats3.length} 字`);
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }

    // ⑤ 不足 5 层不留纪录（短行程层均会造出假纪录）
    {
      const save = abyssMilestoneSave();
      save.player.abyssSec = 300;
      save.player.abyssFloors = 1;
      const { context, page, errors } = await boot(browser, save, "abyss-F40");
      try {
        await page.waitForFunction(() => Boolean(document.querySelector("#abyssMilestoneLine")), null, { timeout: 15000 });
        const result = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const p = api.testApi.state().player;
          p.playSeconds = 7200;
          p.abyssFloorAt = 7200;
          const done = api.modules.main.checkMapCompletion();
          api.testApi.renderAll();
          return { done, best: p.bestPaceSec ?? 0, line: document.querySelector("#abyssMilestoneLine")?.textContent || "" };
        });
        assert.equal(result.done, true, "F40 应结算为已清层");
        assert.equal(result.best, 0, `2 层不该记录历史最快：${result.best}`);
        assert.ok(!/历史最快/.test(result.line), `不足 5 层不该显示历史最快：${result.line}`);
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
