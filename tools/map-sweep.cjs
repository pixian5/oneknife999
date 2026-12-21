#!/usr/bin/env node
// 0.11.165：全图扫掠冒烟（`npm run smoke:maps`）。
//
// 为什么需要它：`smoke:boss` 只走前两张图，后面 98 张图的「能不能进、进图有没有怪、
// 首领在不在、任务卡有没有字」全部没人验。地图数据改一处（怪群/首领/任务文案）就可能
// 让某张图变成空场或直接抛错，而线上没人发现——胜率、掉落、任务进度全依赖这张表。
//
// 每张图只做「进图 + 三帧」的静态体检（约 0.4–0.8s/张，100 张约 1 分钟）：
//   1. `currentMapId` 真的切过去了（loadMap 抛错会在这里暴露）；
//   2. 画布有非黑像素（进图后一帧都画不出来 = 章节背景/布局崩了）；
//   3. 场上有普通怪，且 catalog 里登记的首领实体真的存在（首领消失 = 该图无法通关）；
//   4. 任务卡有时间推进的文案（步骤行 / 标题 / 进度任一非空）；
//   5. 玩家没在进图瞬间被打死（血量 > 0、存活）。
// 不验战斗、不验掉落、不验通关——那是 smoke:boss 的活。这里只保证「每张图都还活着」。
//
// 用法：
//   ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium npm run smoke:maps
//   node tools/map-sweep.cjs --only=stage_05          只跑 id 含 stage_05 的图
//   node tools/map-sweep.cjs --limit=10               只跑前 10 张（调试用）
//   node tools/map-sweep.cjs --json                   末尾追加一行 JSON 汇总
//   ONEKNIFE_URL=https://…  node tools/map-sweep.cjs  跑线上（线上无 e2e 桥会直接报错退出）
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("../tests/game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const args = process.argv.slice(2);
const only = (args.find((arg) => arg.startsWith("--only=")) || "").slice("--only=".length);
const limitArg = args.find((arg) => arg.startsWith("--limit="));
const limit = limitArg ? Math.max(1, Number(limitArg.slice("--limit=".length)) || 0) : 0;
const wantJson = args.includes("--json");
const MAP_TIMEOUT_MS = Number(process.env.ONEKNIFE_MAP_TIMEOUT_MS || 12000);
const FRAME_TIMEOUT_MS = Number(process.env.ONEKNIFE_MAP_FRAME_TIMEOUT_MS || 6000);

// 画布非黑像素采样：每 256 个字节取一个像素，够判断「画了/没画」，又不至于拖慢 100 张图。
const PAINT_PROBE = () => {
  const canvas = document.querySelector("#gameCanvas");
  if (!canvas || !canvas.width || !canvas.height) return 0;
  const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
  let painted = 0;
  for (let index = 0; index < data.length; index += 256) {
    if (data[index] || data[index + 1] || data[index + 2]) painted += 1;
  }
  return painted;
};

// 画布指纹：采样非黑像素的字节和。换图前后必须变——否则「画了东西」只是上一张图的残影。
const CANVAS_SIG = () => {
  const canvas = document.querySelector("#gameCanvas");
  if (!canvas || !canvas.width || !canvas.height) return 0;
  const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
  let sum = 0;
  for (let index = 0; index < data.length; index += 256) sum = (sum * 31 + data[index] + data[index + 1] * 7) % 2147483647;
  return sum;
};

async function waitPainted(page, ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await page.evaluate(PAINT_PROBE)) return true;
    await page.waitForTimeout(80);
  }
  return false;
}

function readMapState(page) {
  return page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const snap = api.snapshot();
    const text = (id) => document.getElementById(id)?.textContent?.trim() || "";
    return {
      mapId: snap.currentMapId,
      stageNumber: snap.stageNumber,
      hp: snap.player.hp,
      maxHp: snap.player.maxHp,
      level: snap.player.level,
      entities: snap.entities.length,
      // 只有首领与普通怪进快照，友军已被过滤；这里只数「像首领的那只」。
      bosses: snap.entities.filter((entity) => entity.boss).map((entity) => entity.name),
      names: snap.entities.slice(0, 4).map((entity) => entity.name),
      objective: {
        step: text("mapObjectiveState"),
        title: text("mapObjectiveTitle"),
        detail: text("mapObjectiveText"),
        checks: text("mapObjectiveChecks")
      }
    };
  });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  // 首屏只带种子图（ash_outskirts），其余 99 张在 chunks/maps.js 懒包里。
  // 不先 load 的话 catalog() 只会返回 1 张——那样「全图扫掠」其实是假扫。
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  const catalog = await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog());
  if (!catalog.length) throw new Error("地图目录为空：maps.load() 之后 catalog() 仍无条目");
  let queue = catalog;
  if (only) queue = queue.filter((entry) => entry.id.includes(only));
  if (limit) queue = queue.slice(0, limit);
  if (!queue.length) throw new Error(`没有任何地图匹配（only=${only || "-"} limit=${limit || "-"}）`);

  const failures = [];
  const timings = [];
  let checked = 0;
  let previousId = "";
  for (const entry of queue) {
    const started = Date.now();
    const before = pageErrors.length;
    try {
      const sigBefore = await page.evaluate(CANVAS_SIG);
      // 落在城镇中心（每张图都有 townRect）：不在怪群里出生，避免「进图即被围殴」的假红。
      await page.evaluate(({ id, safe }) => window.__ONEKNIFE_E2E__.testApi.loadMap(id, safe.x, safe.y, true), {
        id: entry.id,
        safe: entry.safePoint
      });
      await page.waitForFunction((id) => window.__ONEKNIFE_E2E__.snapshot().currentMapId === id, entry.id, {
        timeout: MAP_TIMEOUT_MS
      });
      if (!(await waitPainted(page, FRAME_TIMEOUT_MS))) throw new Error("进图后画布没有任何非黑像素（等于没渲染）");

      // 换图后等两帧：第一帧只画地面/玩家，实体与铭牌下一帧补齐。
      await page.waitForTimeout(120);
      const sigAfter = await page.evaluate(CANVAS_SIG);
      if (entry.id !== previousId && sigAfter === sigBefore) throw new Error("换图后画布指纹没变（画面还是上一张图）");
      const state = await readMapState(page);
      if (state.mapId !== entry.id) throw new Error(`currentMapId=${state.mapId}，期望 ${entry.id}`);
      // maps.js 的关卡号与 MAP_CLEAR_RULES 必须一致：两处表各自维护，漂移会让任务卡/章节进度错位。
      if (state.stageNumber !== entry.stageNumber)
        throw new Error(`关卡号漂移：运行期 ${state.stageNumber} != catalog ${entry.stageNumber}`);
      if (!state.entities) throw new Error("场上一个实体都没有（怪群/首领都没生成）");
      if (!state.bosses.length) throw new Error(`首领「${entry.boss}」不在场上（该图无法通关）`);
      if (state.bosses[0] !== entry.boss) throw new Error(`场上首领是「${state.bosses[0]}」，catalog 登记「${entry.boss}」`);
      if (!(state.hp > 0)) throw new Error(`进图后玩家血量 ${state.hp}（进图即死）`);
      const objectiveText = [state.objective.step, state.objective.title, state.objective.detail, state.objective.checks]
        .filter(Boolean)
        .join(" / ");
      if (!objectiveText) throw new Error("任务卡三行全空（目标卡没有任何文案）");
      if (pageErrors.length > before) throw new Error(`进图抛错：${pageErrors.slice(before).join(" | ")}`);
      checked += 1;
      previousId = entry.id;
      timings.push({ id: entry.id, ms: Date.now() - started });
    } catch (error) {
      // 单张图失败不中断整轮：一次运行要能列出所有坏图，而不是修一张跑一次。
      failures.push({ id: entry.id, stage: entry.stageNumber, error: error.message });
    }
  }

  const totalMs = timings.reduce((sum, item) => sum + item.ms, 0);
  const slowest = [...timings].sort((a, b) => b.ms - a.ms).slice(0, 3);
  await context.close();
  await browser.close();

  const summary = {
    ok: failures.length === 0,
    checked,
    total: queue.length,
    totalMs,
    avgMs: timings.length ? Math.round(totalMs / timings.length) : 0,
    slowest,
    failures,
    pageErrors: pageErrors.length
  };
  if (failures.length) {
    console.error(`[map-sweep] FAIL：${checked}/${queue.length} 张通过，${failures.length} 张有问题`);
    for (const failure of failures) console.error(`  - ${failure.id}（第 ${failure.stage} 关）：${failure.error}`);
    if (wantJson) console.log(JSON.stringify(summary));
    process.exit(1);
  }
  console.log(
    `[map-sweep] PASS：${checked}/${queue.length} 张图都能进、有怪、有首领、有任务文案；` +
      `合计 ${(totalMs / 1000).toFixed(1)}s，均 ${summary.avgMs}ms/张，最慢 ${slowest.map((item) => `${item.id} ${item.ms}ms`).join("、")}`
  );
  if (wantJson) console.log(JSON.stringify(summary));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
