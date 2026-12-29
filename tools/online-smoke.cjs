#!/usr/bin/env node
// 线上冒烟（0.11.134）：不依赖 E2E 桥，按真实玩家路径量线上站点。
// 背景：0.11.9–0.11.133 一直在本地验证，线上从 0.11.8 直接跳到 0.11.131，缺「线上真机」证据。
// 用法：
//   node tools/online-smoke.cjs                       # 默认打线上 Instabox
//   ONEKNIFE_URL=https://.../ node tools/online-smoke.cjs
//   node tools/online-smoke.cjs --shots=out           # 额外存截图
// 判定：三档视口都要「3 张职业卡 → 点卡进战 → 画布有像素 → 动作条可见」，且 0 pageerror、0 个 4xx/5xx 资源。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");
// 线上同样要等 deferred 样式表落地：只带 critical 时画布会被撑高，动作条被顶出视口（本地 ui-smoke 也踩过）。
const { ensureDeferredCss } = require("../tests/game-entry.cjs");

// 0.11.216：磁盘打满时 chromium 会起不来，playwright 的 promise 悬空、node 事件循环空转后就正常退出 0
// —— 冒烟一行 PASS 都没打印，流水线却会读成绿灯（0.11.214 踩过）。这里把「没跑完就退出」变成显式失败。
let SMOKE_DONE = false;
process.on("beforeExit", () => {
  if (SMOKE_DONE) return;
  let avail = "未知";
  try {
    const stat = fs.statfsSync("/tmp");
    avail = `${Math.round((stat.bavail * stat.bsize) / 1024 / 1024)}MB`;
  } catch {
    // 拿不到就保持「未知」
  }
  console.error(`[online-smoke] FAIL 冒烟在完成前退出（/tmp 可用 ${avail}）。常见原因：磁盘满导致 chromium 无法创建 cache`);
  process.exitCode = 1;
});

const BASE_URL = process.env.ONEKNIFE_URL || "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech/";
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
  { name: "mobile-360", width: 360, height: 640 }
];
const SHOTS_DIR = (process.argv.find((arg) => arg.startsWith("--shots=")) || "").split("=")[1] || "";

// 免费箱冷却时首探常 000 / 首跳超时（0.11.132 踩过同一坑）：先探活，再带重试进页面。
// 0.11.446：先判断「箱体是否真的在发布状态」。
// Instabox 免费箱闲置会取消发布：根路径仍返回 200，但正文只有 `This URL is not published.`，资源全 404。
// 不先卡这一关，冒烟会花 3 分钟跑浏览器，最后只报「没续上存档 / 超时」，把冷却误判成代码回归。
async function assertPublished(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
  const body = await response.text();
  if (body.includes("This URL is not published")) {
    console.error("[online-smoke] 线上处于「未发布」状态（沙箱冷却），不是代码问题。");
    console.error("[online-smoke] 恢复：ALLOW_INSTABOX_DEPLOY=1 bash tools/deploy-instabox.sh");
    process.exit(2);
  }
  return body.length;
}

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
    console.log(`[warm] 第 ${attempt}/${attempts} 次探活失败，${3}s 后重试`);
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

async function runViewport(browser, viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const pageErrors = [];
  const badResponses = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  page.on("response", (response) => {
    if (response.status() >= 400) badResponses.push(`${response.status()} ${response.url()}`);
  });

  await gotoWithRetry(page, BASE_URL);

  // 1) 选职业屏：三张卡都在，尺寸没塌（线上没有 E2E 桥，只能靠 DOM 契约）。
  await page.waitForFunction(() => document.querySelectorAll("#classOptions .class-option").length === 3, null, { timeout: 30000 });
  const cards = await page.evaluate(() =>
    [...document.querySelectorAll("#classOptions .class-option")].map((el) => {
      const r = el.getBoundingClientRect();
      return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
    })
  );
  assert.equal(cards.length, 3, `${viewport.name}：职业卡不是 3 张`);
  for (const [index, card] of cards.entries()) {
    assert.ok(card.w > 40 && card.h > 40, `${viewport.name} 卡 ${index}：尺寸 ${card.w}×${card.h}，明显塌了`);
  }

  // 2) 点第一张卡进战（真实玩家路径，不走 TEST_MODE 的桥）。
  await page.click("#classOptions .class-option");
  await page.waitForFunction(
    () => {
      const modal = document.querySelector("#classModal");
      return !modal || modal.hidden || modal.getAttribute("aria-hidden") === "true" || getComputedStyle(modal).display === "none";
    },
    null,
    { timeout: 30000 }
  );

  // 2.5) 等 deferred 样式表生效，否则量到的是「只有 critical」的半成品布局。
  await ensureDeferredCss(page, { timeout: 30000 }).catch((error) => {
    console.log(`[warn] ${viewport.name}：deferred 样式未等到（${error?.message || error}）`);
  });

  // 3) 画布必须真的画了东西，动作条必须在视口内。
  await page.waitForFunction(
    () => {
      const canvas = document.getElementById("gameCanvas");
      if (!canvas || !canvas.width || !canvas.height) return false;
      const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      let colored = 0;
      for (let i = 0; i < data.length; i += 64) {
        if (data[i] || data[i + 1] || data[i + 2]) colored += 1;
        if (colored > 200) return true;
      }
      return false;
    },
    null,
    { timeout: 30000 }
  );
  const layout = await page.evaluate(() => {
    const canvas = document.getElementById("gameCanvas").getBoundingClientRect();
    const bar = document.querySelector(".action-bar");
    const barRect = bar ? bar.getBoundingClientRect() : null;
    return {
      canvasW: +canvas.width.toFixed(1),
      canvasH: +canvas.height.toFixed(1),
      barBottom: barRect ? +barRect.bottom.toFixed(1) : null,
      version: (document.querySelector('meta[name="app-version"]') || {}).content || ""
    };
  });
  assert.ok(layout.canvasW > 100 && layout.canvasH > 60, `${viewport.name}：画布 ${layout.canvasW}×${layout.canvasH} 太小`);
  assert.ok(
    layout.barBottom !== null && layout.barBottom <= viewport.height + 1,
    `${viewport.name}：动作条超出视口（bottom=${layout.barBottom}）`
  );

  // 3.5) 商店：线上出生点在「灰烬村外」，nearTown() 为假，按 F 只会提示「附近没有可拾取物品」。
  // 面板必须走进 townRect 才能开，而线上没有 E2E 桥可以摆坐标——改成只断言「入口可点、面板默认收起」，
  // 真正的开店链路留给本地 ui-shop（有桥，能定位到城镇）。别为了凑步骤按 F 假开。
  const shopEntry = await page.evaluate(() => {
    const card = document.querySelector("#shopCard");
    const btn = document.querySelector("#interactBtn");
    return {
      cardHidden: !card || card.classList.contains("hidden"),
      hasInteract: !!btn,
      interactVisible: !!btn && getComputedStyle(btn).display !== "none"
    };
  });
  assert.equal(shopEntry.cardHidden, true, `${viewport.name}：商店面板默认应当收起`);
  assert.equal(shopEntry.hasInteract, true, `${viewport.name}：缺少触屏交互入口 #interactBtn`);

  // 3.55) 真实受击 + 喝药：走进怪堆挨打，点一次药水按钮，血必须回升、药水数必须 -1。
  // 依据：出生点向右走约 2–3 秒即进入「腐烬矿工」攻击范围（0.11.141 实测 368→354→338），
  // 此时点 #potionBtn 一次回到 351、药水 3→2。这条链路此前从未在线上被断言过。
  const vitals = () =>
    page.evaluate(() => {
      const num = (sel) => {
        const text = document.querySelector(sel)?.textContent || "";
        const match = text.match(/(\d+)\s*\/\s*(\d+)/);
        return match ? { cur: Number(match[1]), max: Number(match[2]) } : null;
      };
      return {
        hp: num("#hpStat"),
        potions: Number((document.querySelector("#potionCount")?.textContent || "").trim()) || 0
      };
    });
  // 窄屏揭示/首帧比桌面慢，HUD 文本可能还没写进去（线上 mobile 档曾在这里读到空串）。
  // 等 #hpStat 出现「N / M」再开始，避免把「还没渲染」误判成「读不到血量」。
  await page
    .waitForFunction(() => /\d+\s*\/\s*\d+/.test(document.querySelector("#hpStat")?.textContent || ""), null, { timeout: 15000 })
    .catch(() => {});
  let hurt = await vitals();
  for (const key of ["d", "s", "a", "w"]) {
    if (hurt.hp && hurt.hp.cur < hurt.hp.max) break;
    await page.keyboard.down(key);
    for (let i = 0; i < 10 && hurt.hp && hurt.hp.cur === hurt.hp.max; i += 1) {
      await page.waitForTimeout(700);
      hurt = await vitals();
    }
    await page.keyboard.up(key);
  }
  assert.ok(hurt.hp && hurt.hp.cur > 0, `${viewport.name}：读不到血量（#hpStat）`);
  assert.ok(hurt.hp.cur < hurt.hp.max, `${viewport.name}：走位 4 个方向都没挨到打（${hurt.hp.cur}/${hurt.hp.max}），药水链路无法验证`);
  assert.ok(hurt.potions > 0, `${viewport.name}：开局药水数 ${hurt.potions}，无法验证喝药`);
  const hpBeforePotion = hurt.hp.cur;
  await page.click("#potionBtn");
  await page.waitForTimeout(700);
  const healed = await vitals();
  assert.equal(healed.potions, hurt.potions - 1, `${viewport.name}：喝了药水但数量没减（${hurt.potions} → ${healed.potions}）`);
  assert.ok(healed.hp.cur > hpBeforePotion, `${viewport.name}：喝了药水血量没回升（${hpBeforePotion} → ${healed.hp.cur}）`);
  console.log(
    `[online-smoke] ${viewport.name} 受击/喝药 OK：HP ${hurt.hp.max}→${hpBeforePotion}→${healed.hp.cur}，药水 ${hurt.potions}→${healed.potions}`
  );

  // 3.6) 真实战斗：走出出生点打掉一只普通怪，目标卡计数必须 +1。
  // 依据：出生点在「灰烬村外」，右前方就有怪；按 d 走 1.4s 后连按 x 即可击杀（0.11.138 实测 0/8→1/8）。
  // 不用 E2E 桥，也不用摆坐标——这就是普通玩家开局的第一分钟。
  const killsText = () =>
    page.evaluate(() => {
      const obj = document.querySelector(".map-objective");
      // 三档口径都要认：
      //  - 桌面端 innerText 含「击败 8 只普通怪物，当前 0/8。」；
      //  - ≤760px 时 #mapObjectiveText 被 display:none，innerText 只剩「○ 普通怪 0/8」；
      //  - ≤400px 连「普通怪 0/8」都被省略，只剩「清剿区域怪物」。
      // 兜底用 textContent：display:none 的节点 textContent 仍在，能读到「当前 N/8」整句。
      const inner = obj ? obj.innerText.replace(/\s+/g, " ") : "";
      const raw = obj ? (obj.textContent || "").replace(/\s+/g, " ") : "";
      const pick = (text) => text.match(/当前 (\d+)\/(\d+)/) || text.match(/普通怪 (\d+)\/(\d+)/);
      const match = pick(inner) || pick(raw);
      return { text: `${inner} || ${raw}`.slice(0, 200), killed: match ? Number(match[1]) : -1 };
    });
  await page.click("#gameCanvas").catch(() => {});
  // 顺带把「升级进度」也量一份：击杀必须给经验，否则击杀可能只是 UI 计数在动。
  const expText = () => page.evaluate(() => document.querySelector("#expText")?.textContent?.trim() || "");
  const expBefore = await expText();
  const before = await killsText();
  assert.ok(before.killed >= 0, `${viewport.name}：目标卡里读不到「当前 N/8」进度（${before.text}）`);
  const approaches = ["d", "s", "a", "w", "d"];
  let after = before;
  for (const key of approaches) {
    if (after.killed > before.killed) break;
    await page.keyboard.down(key);
    await page.waitForTimeout(1500);
    await page.keyboard.up(key);
    for (let i = 0; i < 12 && after.killed === before.killed; i += 1) {
      await page.keyboard.press("x");
      await page.waitForTimeout(150);
      after = await killsText();
    }
    after = await killsText();
  }
  const expAfter = await expText();
  assert.notEqual(expAfter, expBefore, `${viewport.name}：击杀后「升级进度」没变（${expBefore} → ${expAfter}），经验没结算`);
  assert.ok(
    after.killed > before.killed,
    `${viewport.name}：走位 + 普攻没能打死普通怪（${before.killed} → ${after.killed}，目标卡「${after.text}」）`
  );

  // 3.7) 存档续玩：刷新页面必须直接续上，不能再弹职业卡（线上存档只在 localStorage）。
  await page.reload({ waitUntil: "load", timeout: 60000 });
  await page
    .waitForFunction(
      () => {
        const canvas = document.getElementById("gameCanvas");
        if (!canvas || !canvas.width) return false;
        const modal = document.querySelector("#classModal");
        const modalHidden = !modal || modal.hidden || getComputedStyle(modal).display === "none";
        const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        let colored = 0;
        for (let i = 0; i < data.length; i += 64) {
          if (data[i] || data[i + 1] || data[i + 2]) colored += 1;
          if (colored > 200) return modalHidden;
        }
        return false;
      },
      null,
      { timeout: 40000 }
    )
    .catch(() => {
      throw new Error(`${viewport.name}：刷新后没续上存档（职业卡仍在或画布没画）`);
    });
  const resumed = await page.evaluate(() => {
    const raw = localStorage.getItem("oneknife999-prototype-save-v4") || "";
    // #classModal 收起有三种表现（hidden 属性 / aria-hidden / display:none），本地 ui-smoke 也是三条一起看。
    const modal = document.querySelector("#classModal");
    const cardVisible =
      !!modal && !modal.hidden && modal.getAttribute("aria-hidden") !== "true" && getComputedStyle(modal).display !== "none";
    return { hasSave: raw.length > 50, cardVisible };
  });
  assert.ok(resumed.hasSave, `${viewport.name}：刷新后 localStorage 里没有存档`);
  assert.equal(resumed.cardVisible, false, `${viewport.name}：刷新后又要求选职业，存档没续上`);

  if (SHOTS_DIR) {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS_DIR, `online-${viewport.name}.png`) });
  }

  await context.close();
  assert.deepEqual(pageErrors, [], `${viewport.name}：页面报错——${pageErrors.join(" | ")}`);
  assert.deepEqual(badResponses, [], `${viewport.name}：有失败资源——${badResponses.slice(0, 3).join(" | ")}`);
  return {
    viewport: viewport.name,
    layout,
    resumed,
    kills: { before: before.killed, after: after.killed, expBefore, expAfter },
    pageErrors: pageErrors.length,
    badResponses: badResponses.length
  };
}

(async () => {
  console.log(`[online-smoke] 目标 ${BASE_URL}`);
  const onlineVersion = await warmPublic(BASE_URL).catch((error) => {
    console.log(`[warm] 探活失败：${error?.message || error}`);
    return "";
  });
  if (onlineVersion) console.log(`[online-smoke] 线上 VERSION=${onlineVersion}`);
  // 冷却态快失败：根路径 200 但正文是 not published 时直接退出，不浪费 3 分钟浏览器
  const rootBytes = await assertPublished(BASE_URL).catch((error) => {
    console.log(`[online-smoke] 根路径探活失败：${error?.message || error}`);
    return 0;
  });
  if (rootBytes) console.log(`[online-smoke] 根路径 ${rootBytes}B，已发布`);
  const browser = await chromium.launch(browserLaunchOptions());
  const results = [];
  try {
    for (const viewport of VIEWPORTS) {
      const result = await runViewport(browser, viewport);
      results.push(result);
      console.log(
        `PASS ${viewport.name} 画布 ${result.layout.canvasW}×${result.layout.canvasH}、动作条底 ${result.layout.barBottom}、商店入口 OK、喝药 OK、击杀 ${result.kills.before}→${result.kills.after}（经验 ${result.kills.expBefore}→${result.kills.expAfter}）、续玩 OK、错误 0、坏请求 0`
      );
    }
  } finally {
    await browser.close();
  }
  assert.equal(results.length, VIEWPORTS.length, `只有 ${results.length}/${VIEWPORTS.length} 档跑完，不能算通过`);
  SMOKE_DONE = true;
  console.log(`[online-smoke] ${results.length}/${VIEWPORTS.length} 档通过`);
})().catch((error) => {
  console.error(`[online-smoke] FAIL ${error?.message || error}`);
  process.exit(1);
});
