#!/usr/bin/env node
// 长时序自动游玩（0.11.403）：按 E2E 快照里的 entities 驱动一个「会走位的机器人」。
//
// 为什么需要它：138 条 UI 用例都是「点一下 → 看一眼」，覆盖不到走位、承伤、喝药、击杀计数、
// 刷新、出口切图的连续状态机。0.11.402 的轮次里在 /tmp 跑通过一次（5 分钟双档 0 错误），
// 这里把它固化成工具，发布前跑一遍当「长时序对照」。
//
// 用法：
//   node tools/hunt-bot.cjs                        # 默认 120s · 1440×900 · 起始图 ash_outskirts
//   SECS=180 node tools/hunt-bot.cjs               # 时长（秒）
//   VIEWPORT=mobile node tools/hunt-bot.cjs        # desktop / mobile
//   MAP=stage_005 node tools/hunt-bot.cjs          # 起始地图
//   RESET_MAP=1 node tools/hunt-bot.cjs            # 把起始图的进度重置成未通关（想看击杀计数必须用它）
//   ABYSS=2 node tools/hunt-bot.cjs                # 深层档：abyssFloor=2、起始图自动改 abyss-F2（深层倍率/承伤/掉落才被覆盖）
//   ONEKNIFE_URL=http://127.0.0.1:4174/?e2e=1 node tools/hunt-bot.cjs   # 换本地端口/第二个静态服务
//
// 只能打本机：E2E 探针桥由 config.js 的 TEST_MODE 控制，条件是「hostname ∈ {127.0.0.1, localhost, ::1} 且 ?e2e=1」。
// 线上域名（腾讯云 / Instabox）永远拿不到桥，`snapshot()` 不存在 —— 别拿它做线上压测，线上只走 smoke:online。
//
// 判据：
//   · 全程 `pageerror` 与 `console.error` 必须为 0，否则退出码 1；
//   · 打满 SECS 后必须「真的打过东西」——攻击次数 ≥ 20 且（活怪数下降 或 击杀数上升），否则退出码 1
//     （防止机器人原地空转被误读成「长时序稳定」）。
// 输出：一行指标 + 失败明细。
const fs = require("node:fs");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");
const { enterGame, ensureDeferredCss } = require("../tests/game-entry.cjs");
const payload = require("../saves/mage-100-complete.json");

const SAVE_KEY = "oneknife999-prototype-save-v4";
const SECS = Number(process.env.SECS || 120);
const ABYSS = Number(process.env.ABYSS || 0);
// 深层档：不显式给 MAP 时跟着层数走（abyss-F<n>），否则会拿深层存档去跑浅层图，倍率断言全落空。
const MAP = process.env.MAP || (ABYSS > 0 ? `abyss-F${ABYSS}` : "ash_outskirts");
const RESET_MAP = process.env.RESET_MAP === "1";
const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORT =
  process.env.VIEWPORT === "mobile" ? { width: 390, height: 844, tag: "mobile" } : { width: 1440, height: 900, tag: "desktop" };

// 实测：按住 400ms 走 85px（横向 ≈210px/s，纵向 ≈205px/s）。按 速度×时间 估按键时长，收敛比死等快得多。
const SPEED = 210;
// 攻击判定距离：贴到 40px 内再点普攻，避免「一直走但永远打不到」。
const ATTACK_RANGE = 40;

// 磁盘打满时 chromium 起不来，playwright 的 promise 会悬空、事件循环空转后正常退出 0 ——
// 一行 PASS 都没打印却被读成绿灯。这里把「没跑完就退出」变成显式失败（与 online-smoke 同口径）。
let DONE = false;
process.on("beforeExit", () => {
  if (DONE) return;
  console.error("[hunt-bot] FAIL 机器人在完成前退出（多半是 chromium 起不来 / 磁盘满）");
  process.exitCode = 1;
});

// 把起始图重置成未通关：未通关图的 progress.kills 才会随击杀增长（已通关图到 need 就封顶）。
function makeSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = MAP;
  save.abyssFloor = ABYSS;
  // 深层档要同时抬 abyssBest（存档自检会对比「当前层 ≤ 最深」，否则读档时被纠回浅层）。
  if (ABYSS > 0) save.abyssBest = Math.max(ABYSS, save.abyssBest || 0);
  save.mapProgress = save.mapProgress || {};
  if (RESET_MAP) {
    const prev = save.mapProgress[MAP] || {};
    save.mapProgress[MAP] = Object.assign({}, prev, {
      kills: 0,
      need: prev.need || 8,
      bossDefeated: false,
      completed: false,
      rewardClaimed: false,
      completionAnnounced: false,
      killAnnounced: false,
      echoEarlyDefeated: false,
      bossMarksAwarded: false,
      resourceClaimed: false,
      siteClaimed: false
    });
  }
  return save;
}

const snapshot = (page) =>
  page.evaluate(() => {
    const s = window.__ONEKNIFE_E2E__.snapshot();
    const alive = (s.entities || []).filter((entry) => entry.alive && !entry.npc);
    const near = alive
      .map((entry) => ({ x: entry.x, y: entry.y, hp: entry.hp, name: entry.name, boss: Boolean(entry.boss) }))
      .sort((a, b) => Math.hypot(a.x - s.player.x, a.y - s.player.y) - Math.hypot(b.x - s.player.x, b.y - s.player.y))[0];
    const progress = (s.progress || {})[s.currentMapId] || {};
    return {
      x: s.player.x,
      y: s.player.y,
      hp: s.player.hp,
      maxHp: s.player.maxHp,
      level: s.player.level,
      potion: s.player.potion,
      deaths: s.player.deaths || 0,
      map: s.currentMapId,
      travelPrompt: Boolean(s.travelPrompt),
      aliveCount: alive.length,
      kills: progress.kills || 0,
      need: progress.need || 0,
      // 累计击杀（所有图求和）：换图后单看当前图的 kills 会「0→0」误判原地空转
      totalKills: Object.values(s.progress || {}).reduce((sum, entry) => sum + ((entry && entry.kills) || 0), 0),
      bossDefeated: Boolean(progress.bossDefeated),
      nearest: near || null
    };
  });

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  const mobile = VIEWPORT.tag === "mobile";
  const context = await browser.newContext({
    viewport: { width: VIEWPORT.width, height: VIEWPORT.height },
    serviceWorkers: "block",
    hasTouch: mobile,
    isMobile: mobile
  });
  await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save: makeSave() });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text().slice(0, 160));
  });

  // 必须走 enterGame：E2E 桥在「进游戏」之后才安装，线上首屏停在职业卡/继续按钮上，
  // 只 goto + 等 snapshot 会在线上直接超时（本机因为存档自动续玩才没暴露）。
  try {
    await enterGame(page, BASE_URL);
  } catch (error) {
    throw new Error(
      `进游戏失败（${BASE_URL}）：E2E 桥只在 127.0.0.1 / localhost + ?e2e=1 下安装（config.js TEST_MODE）， ` +
        `线上域名拿不到桥。原始错误：${error && error.message ? error.message : error}`
    );
  }
  await ensureDeferredCss(page);
  // 等背包/装备格铺满再开打：懒包没到位时 HUD 少一半，`#potionBtn` 之类可能点不到。
  await page
    .waitForFunction(
      () => document.querySelectorAll(".inventory-slot").length >= 12 && document.querySelectorAll(".equipment-slot").length >= 12,
      { timeout: 20000 }
    )
    .catch(() => {});
  await page.waitForTimeout(500);

  const first = await snapshot(page);
  const maps = new Set([first.map]);
  let maxLevel = first.level;
  let attacks = 0;
  let potions = 0;
  let steps = 0;
  let travels = 0;
  const t0 = Date.now();

  while (Date.now() - t0 < SECS * 1000) {
    const s = await snapshot(page);
    maps.add(s.map);
    maxLevel = Math.max(maxLevel, s.level);

    if (s.hp / s.maxHp < 0.5 && s.potion > 0) {
      await page
        .locator("#potionBtn")
        .click({ force: true })
        .catch(() => {});
      potions += 1;
    }
    // 低等级进图会弹确认层（travelPrompt 有值 = 弹层已开）：点「仍要进入」继续。
    if (s.travelPrompt) {
      await page
        .locator("[data-travel-ok]")
        .click({ force: true })
        .catch(() => {});
      travels += 1;
      await page.waitForTimeout(700);
      continue;
    }
    if (!s.nearest) {
      // 清完怪：本图打满（普通怪够数 + 首领已击败）就按 T 前进（0.8.55 起出口不再自动触发），
      // 没打满则向右侧走继续找残留怪（首领区常在地图右侧）。
      if (s.kills >= s.need && s.bossDefeated) {
        await page.keyboard.press("KeyT");
        travels += 1;
        await page.waitForTimeout(700);
        continue;
      }
      await page.keyboard.down("KeyD");
      await page.waitForTimeout(320);
      await page.keyboard.up("KeyD");
      steps += 1;
      continue;
    }
    const dx = s.nearest.x - s.x;
    const dy = s.nearest.y - s.y;
    const dist = Math.hypot(dx, dy);
    if (dist < ATTACK_RANGE) {
      await page
        .locator("#normalAttackBtn")
        .click({ force: true })
        .catch(() => {});
      attacks += 1;
      await page.waitForTimeout(110);
      continue;
    }
    const hold = Math.min(420, Math.max(90, Math.round((Math.min(dist, 400) / SPEED) * 1000)));
    const keys = [];
    if (Math.abs(dx) > 12) keys.push(dx > 0 ? "KeyD" : "KeyA");
    if (Math.abs(dy) > 12) keys.push(dy > 0 ? "KeyS" : "KeyW");
    for (const key of keys) await page.keyboard.down(key);
    await page.waitForTimeout(hold);
    for (const key of keys) await page.keyboard.up(key);
    steps += 1;
  }

  const end = await snapshot(page);
  await context.close();
  await browser.close();

  const mapList = [...maps].join(",");
  const line =
    `[hunt-bot] ${VIEWPORT.tag} ${SECS}s | 步 ${steps} 攻击 ${attacks} 喝药 ${potions} 换图 ${travels} | ` +
    `等级 ${first.level}→${maxLevel} 地图 ${mapList} | 当前 ${end.map} 击杀 ${end.kills}/${end.need}（累计 ${first.totalKills}→${end.totalKills}）活怪 ${end.aliveCount} ` +
    `hp ${end.hp}/${end.maxHp} 新增死亡 ${end.deaths - first.deaths} | pageerror ${pageErrors.length} consoleError ${consoleErrors.length}`;

  const failures = [];
  if (pageErrors.length) failures.push(`pageerror ${pageErrors.length} 条：${[...new Set(pageErrors)].slice(0, 4).join(" | ")}`);
  if (consoleErrors.length)
    failures.push(`console.error ${consoleErrors.length} 条：${[...new Set(consoleErrors)].slice(0, 4).join(" | ")}`);
  if (attacks < 20) failures.push(`攻击只有 ${attacks} 次，机器人可能没真正接触敌人`);
  const engaged = end.aliveCount < first.aliveCount || end.totalKills > first.totalKills;
  if (!engaged)
    failures.push(
      `活怪 ${first.aliveCount}→${end.aliveCount}、累计击杀 ${first.totalKills}→${end.totalKills} 都没变化，机器人可能原地空转`
    );

  DONE = true;
  if (failures.length) {
    console.error(`${line}\n[hunt-bot] FAIL ${failures.join("；")}`);
    process.exitCode = 1;
    return;
  }
  console.log(line);
  console.log(`[hunt-bot] PASS 长时序无异常（${SECS}s，攻击 ${attacks} 次，地图 ${maps.size} 张）`);
}

main().catch((error) => {
  DONE = true;
  console.error("[hunt-bot] FAIL 运行中断：", error);
  process.exitCode = 1;
  // 磁盘满时 chromium 悬空是常见原因，顺手把可用空间打出来
  try {
    const stat = fs.statfsSync("/tmp");
    console.error(`[hunt-bot] /tmp 可用 ${Math.round((stat.bavail * stat.bsize) / 1024 / 1024)}MB`);
  } catch {
    // 忽略
  }
});
