#!/usr/bin/env node
// 首领线冒烟（0.11.143）：线上把「清剿 8 只普通怪 → 进入击败裂碑领主」这条主线走通一遍。
//
// 为什么单独一条脚本：主冒烟 tools/online-smoke.cjs 要三档视口、每档 30–60 秒，塞进 2 分钟的清怪循环会把它拖到 10 分钟以上，
// 冷箱时更不可控。这里固定只跑一档（默认 desktop 1440×900），代价 2–3 分钟，只回答一个问题：
//   「线上把 8 只怪都打死后，任务真的从步骤 1 进到步骤 2 吗？」
// 用法：
//   npm run smoke:boss
//   ONEKNIFE_URL=https://.../ node tools/online-boss-smoke.cjs
//   node tools/online-boss-smoke.cjs --viewport=mobile-360
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");
const { ensureDeferredCss } = require("../tests/game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech/";
const VIEWPORTS = {
  desktop: { name: "desktop", width: 1440, height: 900 },
  mobile: { name: "mobile", width: 390, height: 844 },
  "mobile-360": { name: "mobile-360", width: 360, height: 640 }
};
const viewportName = (process.argv.find((arg) => arg.startsWith("--viewport=")) || "").split("=")[1] || "desktop";
const VIEWPORT = VIEWPORTS[viewportName] || VIEWPORTS.desktop;
// 清怪上限：本地实测 8 只需要约 120 秒；线上冷箱时首帧慢，留 240 秒上限，超时按失败报（不允许无限跑）。
const CLEAR_TIMEOUT_MS = Number(process.env.ONEKNIFE_BOSS_TIMEOUT_MS || 240000);

// 免费箱冷却时首探常 000 / 首跳超时（与 online-smoke 同一套退避）。
async function warmPublic(url, attempts = 12) {
  const version = new URL("/VERSION", url).toString();
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(version, { signal: AbortSignal.timeout(25000) });
      if (response.ok) {
        const value = (await response.text()).trim();
        if (attempt > 1) console.log(`[warm] 第 ${attempt} 次探活拿到 200（${value}）`);
        return value;
      }
    } catch {
      // 冷却中：继续等
    }
    console.log(`[warm] 第 ${attempt}/${attempts} 次探活失败，3s 后重试`);
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error(`${version} 经 ${attempts} 次探活仍不可读，线上可能仍在冷却`);
}

async function gotoWithRetry(page, url, attempts = 4) {
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await page.goto(url, { waitUntil: "load", timeout: 60000 });
      return;
    } catch (error) {
      lastError = error;
      console.log(`[retry] 第 ${attempt}/${attempts} 次进入页面失败：${error?.message || error}`);
      await warmPublic(url).catch(() => {});
    }
  }
  throw lastError;
}

// 只读 HUD 与任务面板：线上没有 E2E 桥，能读到的就是玩家看到的。
function readState(page) {
  return page.evaluate(() => {
    const obj = document.querySelector(".map-objective");
    const text = obj ? (obj.textContent || "").replace(/\s+/g, " ") : "";
    const killed = text.match(/(?:当前|普通怪)\s*(\d+)\/(\d+)/);
    const hp = (document.querySelector("#hpStat")?.textContent || "").match(/(\d+)\s*\/\s*(\d+)/);
    return {
      killed: killed ? Number(killed[1]) : -1,
      total: killed ? Number(killed[2]) : -1,
      hp: hp ? Number(hp[1]) : -1,
      hpMax: hp ? Number(hp[2]) : -1,
      objective: text.slice(0, 160)
    };
  });
}

(async () => {
  // 本地静态服务（127.0.0.1/localhost）没有 /VERSION，跳过暖机，直接进页面。
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/.test(BASE_URL);
  const version = isLocal ? "local" : await warmPublic(BASE_URL);
  console.log(`[boss-smoke] 线上 VERSION=${version}，视口 ${VIEWPORT.width}×${VIEWPORT.height}`);
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: VIEWPORT.width, height: VIEWPORT.height } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));

  let status = 0;
  try {
    await gotoWithRetry(page, BASE_URL);
    await page.waitForFunction(
      () => document.querySelectorAll("#classOptions .class-option").length === 3,
      null,
      { timeout: 30000 }
    );
    await page.click("#classOptions .class-option");
    await ensureDeferredCss(page);
    await page.waitForFunction(() => document.querySelector("#classModal")?.hidden !== false, null, { timeout: 15000 }).catch(() => {});
    // 窄屏 HUD 文本写入晚于职业卡收起（0.11.142 踩过），这里先等血量可读再动手。
    await page.waitForFunction(
      () => /\d+\s*\/\s*\d+/.test(document.querySelector("#hpStat")?.textContent || ""),
      null,
      { timeout: 20000 }
    );
    await page.click("#gameCanvas").catch(() => {});

    const start = Date.now();
    let state = await readState(page);
    assert.ok(state.killed >= 0 && state.total === 8, `读不到普通怪进度（${state.objective}）`);
    console.log(`[boss-smoke] 开局：${state.killed}/${state.total}，HP ${state.hp}/${state.hpMax}`);

    // 四个方向轮流走 + 连按普攻：地图 seed 每局随机，不能假设怪总在同一侧。
    const dirs = ["d", "s", "a", "w"];
    let tick = 0;
    while (state.killed < state.total && Date.now() - start < CLEAR_TIMEOUT_MS) {
      const dir = dirs[tick % dirs.length];
      tick += 1;
      await page.keyboard.down(dir);
      await page.waitForTimeout(900);
      await page.keyboard.up(dir);
      for (let i = 0; i < 8; i += 1) {
        await page.keyboard.press("x");
        await page.waitForTimeout(120);
      }
      // 血量掉到 45% 以下就喝药，否则清怪循环会被打死中断（药水开局 3 瓶）。
      if (state.hp > 0 && state.hpMax > 0 && state.hp / state.hpMax < 0.45) {
        await page.click("#potionBtn").catch(() => {});
        await page.waitForTimeout(400);
      }
      state = await readState(page);
    }

    const seconds = ((Date.now() - start) / 1000).toFixed(0);
    assert.equal(state.total, 8, `普通怪总数不是 8（${state.objective}）`);
    assert.equal(state.killed, state.total, `${CLEAR_TIMEOUT_MS / 1000}s 内只清掉 ${state.killed}/${state.total}（${state.objective}）`);
    // 步骤必须真的翻页：这是「清剿完成 → 首领阶段」的唯一玩家可见证据。
    await page.waitForFunction(
      () => (document.querySelector(".map-objective")?.textContent || "").includes("步骤 2"),
      null,
      { timeout: 10000 }
    );
    const finalState = await readState(page);
    assert.ok(finalState.objective.includes("裂碑领主"), `步骤 2 里没提到裂碑领主（${finalState.objective}）`);
    assert.deepEqual(pageErrors, [], `页面异常 ${JSON.stringify(pageErrors)}`);
    console.log(
      `PASS 首领线 清剿 ${state.killed}/${state.total} 用时 ${seconds}s、任务进入步骤 2（裂碑领主）、错误 0`
    );
  } catch (error) {
    status = 1;
    console.log(`FAIL ${error?.message || error}`);
  } finally {
    await context.close();
    await browser.close();
  }
  process.exit(status);
})();
