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
// 0.11.418：喝药阈值参数化。此前写死 0.5，深层单次受击封顶 30% 最大生命 ⇒ 站桩挨两下就是 60%，
// 从 50% 才喝常常追不上（F25 那轮 7 瓶/层 + 死 2 次）。默认仍 0.5 保持历史口径可比，
// 传 POTION_AT=0.65/0.75 才能测「早喝药」到底能不能压住死亡，再拿结果决定要不要动深层经济。
// 0.11.419：低血后撤。上一轮证明「早喝药」（POTION_AT 0.7）反而死得更多，真正的死因是站桩被十几只怪集火
// （深层单次受击封顶 30% 最大生命）。没有拉开距离的行为，这套采样就代表不了人类打法。
// RETREAT_AT=0 关闭（历史口径），默认 0.45；RETREAT_MIN=周围 220px 内活怪数门槛，默认 3。
const RETREAT_AT = (() => {
  const raw = Number(process.env.RETREAT_AT ?? 0.45);
  return Number.isFinite(raw) && raw >= 0 && raw < 1 ? raw : 0.45;
})();
const RETREAT_MIN = Math.max(1, Number(process.env.RETREAT_MIN || 3));
// 0.11.429：低血现场诊断。血线到底是被什么打穿的 —— 是后撤退不出去（贴身怪没减少），
// 还是药水已经空了（喝不动），还是后撤根本没触发（血线进不去 / 贴身怪不够）。
// RETREAT_DEBUG=1 打印每次后撤前后的贴身怪与最近怪距离；LOWHP_DEBUG=1 在血线 <25% 时按秒采样。
const RETREAT_DEBUG = process.env.RETREAT_DEBUG === "1";
const LOWHP_DEBUG = process.env.LOWHP_DEBUG === "1";
// 0.11.424：补给点买药。BUY_AT = 药水降到几瓶时开始找补给点（0 = 关闭），
// BUY_N = 单次最多买几瓶，BUY_CAP 由本图携带上限与金币再收缩。
const BUY_AT = Number(process.env.BUY_AT ?? 2);
// 0.11.425：默认从 3 提到 10。实测 F30 一轮 300s 里「买药 30 次 / 走 135–157 步」——
// 3 瓶一趟等于把半场时间花在往返上（毛收入 869/分却只净 347/分）。玩家手里有几十万金币时是一趟买满。
const BUY_N = Number(process.env.BUY_N ?? 10);
// 0.11.427：BUY_BULK=1 走商店里的「买满 N 瓶」按钮（真人的一次成交），否则沿用逐瓶连点（0.11.425 基线口径）。
const BUY_BULK = process.env.BUY_BULK === "1";
const BUY_DEBUG = process.env.BUY_DEBUG === "1";
// 0.11.425：收割豁免。药水见底就回城，会把「首领只剩 1 刀」的收割窗口让出去——
// 实测里表现为换图次数被抬高、每层最后一个首领咬很久。首领残血且贴身时先打完这一波再走。
const BUY_HOLD_BOSS_PCT = Number(process.env.BUY_HOLD_BOSS_PCT ?? 0.15); // 首领血量比例低于此值
const BUY_HOLD_BOSS_DIST = Number(process.env.BUY_HOLD_BOSS_DIST ?? 320); // 且距离小于此值（px）才算收割窗口
const POTION_AT = (() => {
  const raw = Number(process.env.POTION_AT || 0.5);
  return Number.isFinite(raw) && raw > 0.05 && raw < 1 ? raw : 0.5;
})();
const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORT =
  process.env.VIEWPORT === "mobile" ? { width: 390, height: 844, tag: "mobile" } : { width: 1440, height: 900, tag: "desktop" };

// 实测：按住 400ms 走 85px（横向 ≈210px/s，纵向 ≈205px/s）。按 速度×时间 估按键时长，收敛比死等快得多。
const SPEED = 210;
// 装备槽位（与主包 EQUIPMENT_SLOT_KEYS 同口径）：掉落里带这些 slot 的就是要按 F 手捡的装备。
// 12 个部位逐字对齐 game/src/config.js 的 EQUIPMENT_SLOTS（写错一个就会漏捡，且不会报错）。
const EQUIP_SLOT_KEYS = [
  "weapon",
  "helmet",
  "neck",
  "armor",
  "braceletL",
  "braceletR",
  "ringL",
  "ringR",
  "belt",
  "boots",
  "medal",
  "talisman"
];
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

// 注意：page.evaluate 的函数体跑在浏览器里，Node 侧常量必须当参数传进去（否则 ReferenceError）。
const snapshot = (page) =>
  page.evaluate((EQUIP_SLOT_KEYS) => {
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
      // 目标图 id：确认层点「仍要进入」后本该换到这张图，没换就是在原地打转。
      travelTarget: s.travelPrompt || null,
      // 0.11.412：深层每 5 层清层弹「三选一」，面板未选时世界一直是暂停态（reason=manual），
      // 机器人不点就会在已清层上永久按 T 空转——F10 一轮刷出「按T 65 次 / 换图 0」。
      blessingOpen: !document.getElementById("abyssBlessingModal")?.classList.contains("hidden"),
      aliveCount: alive.length,
      // 0.11.419：贴身怪数量（220px 内）——后撤行为与「被集火」归因都靠它。
      closeThreats: alive.filter((entry) => Math.hypot(entry.x - s.player.x, entry.y - s.player.y) <= 220).length,
      kills: progress.kills || 0,
      need: progress.need || 0,
      // 累计击杀（所有图求和）：换图后单看当前图的 kills 会「0→0」误判原地空转
      totalKills: Object.values(s.progress || {}).reduce((sum, entry) => sum + ((entry && entry.kills) || 0), 0),
      bossDefeated: Boolean(progress.bossDefeated),
      // 0.11.412：地上没捡的掉落件数（含装备）——深层收入全靠掉落，机器人不捡会让「材料 +0」被误读。
      dropsCount: (s.drops || []).length,
      // 0.11.415：装备掉落要按 F 手动捡（消耗品/材料/金币走进 60px 会自动捡）。
      // 机器人此前完全不捡装备 → 「装备/层」长期是 0，深层收益表只有金币与药水可信。
      equipNear: (() => {
        const equip = (s.drops || []).filter((drop) => drop.slot && EQUIP_SLOT_KEYS.includes(drop.slot));
        if (!equip.length) return null;
        const player = s.player;
        let best = null;
        for (const drop of equip) {
          const dist = Math.hypot(drop.x - player.x, drop.y - player.y);
          if (!best || dist < best.dist) best = { x: drop.x, y: drop.y, dist: Math.round(dist) };
        }
        return best;
      })(),
      // 0.11.424 修正：snapshot() 里没有 shopOpen 字段（`s.shopOpen` 恒 undefined），
      // 导致买药分支永远走「按 F 开店」那一支、把刚开的店又按 F 关掉（实测 F#1 开 / F#2 关 交替）。
      // 开店状态只存在于 state 上，跟 gold/cap 一起从 testApi.state() 取。
      shopOpen: Boolean(window.__ONEKNIFE_E2E__.testApi.state().shopOpen),
      // 0.11.424：补给点买药要让机器人知道「金币够不够、本图能带几瓶、补给点在哪」。
      // potionCap 只存在于 state（loadMap 算一次），snapshot 里没有，单独从 testApi.state() 取。
      gold: window.__ONEKNIFE_E2E__.testApi.state().player.gold || 0,
      cap: (() => {
        const value = Number(window.__ONEKNIFE_E2E__.testApi.state().potionCap);
        return Number.isFinite(value) ? value : -1;
      })(),
      town: (() => {
        const town = window.__ONEKNIFE_E2E__.modules.runtime.activeMap()?.townRect;
        if (!town) return null;
        const cx = town.x + town.w / 2;
        const cy = town.y + town.h / 2;
        // 0.11.424 修正：原来的「离中心 150px 内」与生产端 nearTown() 不一致——nearTown 要求玩家
        // 站在内缩 28px 的矩形里（`player.x >= town.x+28 …`）。半径判定会让机器人在矩形外侧就以为
        // 「已进店」，于是按 F 什么也不开（首跑就是走 12 步、买药 0）。这里改成逐字对齐生产规则。
        const player = s.player;
        return {
          x: cx,
          y: cy,
          dist: Math.round(Math.hypot(cx - player.x, cy - player.y)),
          inside: player.x >= town.x + 28 && player.x <= town.x + town.w - 28 && player.y >= town.y + 28 && player.y <= town.y + town.h - 28
        };
      })(),
      // 0.11.429：nearest 必须自带距离。此前只给了坐标，`s.nearest.dist` 恒 undefined ⇒
      // 0.11.429 首轮后撤日志全是 `dist undefined→171（NaN）`，「后撤到底有没有拉开」根本读不出来。
      nearest: near
        ? { x: near.x, y: near.y, boss: Boolean(near.boss), dist: Math.round(Math.hypot(near.x - s.player.x, near.y - s.player.y)) }
        : null,
      // 0.11.425：买药豁免要看「首领是不是快死了」。nearest 只保证最近的那只，
      // 收割窗口通常发生在贴身杂兵还在、首领残血时，所以单独取一只活着的首领。
      boss: (() => {
        const boss = alive.find((entry) => entry.boss);
        if (!boss) return null;
        return {
          hpPct: boss.maxHp > 0 ? boss.hp / boss.maxHp : 1,
          dist: Math.round(Math.hypot(boss.x - s.player.x, boss.y - s.player.y))
        };
      })()
    };
  }, EQUIP_SLOT_KEYS);

// 收益侧对账（0.11.412）：深层「花了多少药 / 赚回多少」此前完全没有量过。
// 直接读 testApi.state() 而不是 snapshot()——品质分布与材料张数只有 state 里有。
async function economyOf(page) {
  return page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    const inv = st.inventory || [];
    const quality = {};
    for (const item of inv) quality[item.quality || "?"] = (quality[item.quality || "?"] || 0) + 1;
    return {
      gold: st.player.gold || 0,
      level: st.player.level || 1,
      exp: st.player.exp || 0,
      potion: st.player.potion || 0,
      equipCount: inv.filter((item) => item.slot !== "material").length,
      matTotal: inv.filter((item) => item.slot === "material").reduce((sum, item) => sum + (item.count || 1), 0),
      quality
    };
  });
}

// 0.11.420：独占保护。0.11.419 实测与全量 UI 套件并发时，攻击次数从 1090 掉到 573——
// CPU 争抢会把「攻击频率」这个主变量打歪，整轮数据作废。启动前先看有没有别的 chromium/套件在跑，
// 有就整体拒跑（退出码 2），而不是带着污染数据继续跑完再让人怀疑结论。
function assertExclusive() {
  if (process.env.ALLOW_SHARED_RUN === "1") return;
  const { execSync } = require("node:child_process");
  let procs = "";
  try {
    procs = execSync("pgrep -af 'ui-suite|ui-panel-expectations|click-coverage|u[0-9]{3}s\.mjs' || true", {
      encoding: "utf8"
    });
  } catch {
    procs = "";
  }
  const own = procs
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.includes("hunt-bot") && !line.includes("pgrep -af"));
  if (!own.length) return;
  console.log(`[hunt-bot] 拒跑：检测到其它测试进程在跑，数据会被 CPU 争抢污染（${own.length} 个）`);
  own.slice(0, 3).forEach((line) => console.log(`  · ${line.slice(0, 110)}`));
  console.log("[hunt-bot] 想强行并发跑请设 ALLOW_SHARED_RUN=1");
  process.exit(2);
}

async function main() {
  assertExclusive();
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
  // 0.11.424 诊断入口：把玩家直接放进补给点里按 F，打印那一刻的 paused/reason/toast/shop 日志。
  // 只用于查「走到店里按 F 却不开店」，不进任何门禁。
  if (process.env.PROBE_SHOP === "1") {
    const before = await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      const town = window.__ONEKNIFE_E2E__.modules.runtime.activeMap().townRect;
      st.player.x = town.x + town.w / 2;
      st.player.y = town.y + town.h / 2;
      return { x: st.player.x, y: st.player.y, town };
    });
    await page.waitForTimeout(300);
    const round = async (label) => {
      const out = await page.evaluate(() => {
        const api = window.__ONEKNIFE_E2E__;
        const st = api.testApi.state();
        const town = api.modules.runtime.activeMap().townRect;
        const p = st.player;
        return {
          shopOpen: Boolean(st.shopOpen),
          inTownByRule: p.x >= town.x + 28 && p.x <= town.x + town.w - 28 && p.y >= town.y + 28 && p.y <= town.y + town.h - 28,
          dropsNear: (st.drops || []).filter((d) => Math.hypot(d.x - p.x, d.y - p.y) < 90).length,
          paused: Boolean(api.meta?.().paused),
          reason: api.meta?.().pauseReason ?? null,
          toast: (document.getElementById("toast")?.innerText || "").slice(0, 60),
          shopLogs: (api.logs() || [])
            .filter((e) => e.cat === "shop" || e.cat === "pause")
            .slice(-4)
            .map((e) => `${e.cat}.${e.event}|${JSON.stringify(e.data || {})}`)
        };
      });
      console.log(`[probe-shop] ${label} ${JSON.stringify(out)}`);
    };
    console.log(`[probe-shop] 传送到镇中心 ${JSON.stringify(before)}`);
    await round("开打前");
    await page.keyboard.press("KeyF");
    await page.waitForTimeout(400);
    await round("按F一次");
    // 关键验证：开店后不按键，看它会不会自己关（谁关的看 pause/shop 日志）
    for (const wait of [200, 400, 800, 1500]) {
      await page.waitForTimeout(wait);
      await round(`开店后 +${wait}ms 不按键`);
    }
    await browser.close();
    return;
  }
  // 等背包/装备格铺满再开打：懒包没到位时 HUD 少一半，`#potionBtn` 之类可能点不到。
  await page
    .waitForFunction(
      () => document.querySelectorAll(".inventory-slot").length >= 12 && document.querySelectorAll(".equipment-slot").length >= 12,
      { timeout: 20000 }
    )
    .catch(() => {});
  await page.waitForTimeout(500);

  const first = await snapshot(page);
  const econStart = await economyOf(page);
  const maps = new Set([first.map]);
  let maxLevel = first.level;
  let attacks = 0;
  let potions = 0;
  let steps = 0;
  // 0.11.412：换图只数「真的换了图」。此前按「点了确认 / 按了 T」计数，深层未通关时
  // enterAbyss 会 gateLocked 拦下（原地不动），却仍然 +1 —— F30 一轮刷出「换图 82 次、地图只有 1 张」。
  let travels = 0;
  let travelTries = 0;
  let confirmTries = 0;
  let tTries = 0;
  let blessings = 0;
  // 0.11.415：装备按 F 手捡（消耗品自动捡），顺手统计「捡到几件」与「按 F 误开商店几次」。
  let equipPicks = 0;
  let shopBumps = 0;
  // 0.11.419：低血后撤次数（0 = 没开）。
  let retreats = 0;
  // 0.11.419：后撤 0 次时要能回答「为什么」——是血线没进、还是贴身怪不够多。
  // hpMin 记录本轮最低血线（比例），maxClose 记录单帧最多贴身怪（220px 内）。
  let hpMin = 1;
  let maxClose = 0;
  // 0.11.424：补给点买药统计（买到几瓶 / 花了多少金币 / 走了几次补给点）。
  let bought = 0;
  let goldSpent = 0;
  let buyTrips = 0;
  let buyClicks = 0;
  let bulkMiss = 0;
  let bulkDisabled = 0;
  let buyHolds = 0;
  // 0.11.429：低血采样 —— 每秒最多一条，记 hp/药水/贴身怪/最近怪距离；汇总时按「药水是否为空」分组。
  const lowHpSamples = [];
  let lastLowHpSec = -1;
  let retreatGain = 0; // 后撤后最近怪距离的净增（px，正数=真拉开了）
  let retreatWorse = 0; // 后撤后反而更近的次数 // 0.11.425：因收割窗口而推迟买药的次数（0 = 从没触发，需要看是不是判据太严）
  // 0.11.425：每次「决定离城买药」那一刻首领还有多少血 —— 用来判断豁免阈值该定在哪，
  // 而不是先拍一个 15% 再发现它从不触发（首跑豁免 0 次就是这个坑）。
  const leaveBossPct = [];
  // 按了 T 却没换层时，真正的原因往往只在 toast 里（锁层/暂停/未开出口），
  // 日志里看不出来；这里顺手把 toast 原文收一份，卡住时一起打出来。
  const tToasts = new Set();
  let lastMap = first.map;
  const t0 = Date.now();

  while (Date.now() - t0 < SECS * 1000) {
    const s = await snapshot(page);
    maps.add(s.map);
    if (s.map !== lastMap) {
      travels += 1;
      lastMap = s.map;
    }
    maxLevel = Math.max(maxLevel, s.level);
    hpMin = Math.min(hpMin, s.maxHp > 0 ? s.hp / s.maxHp : 1);
    maxClose = Math.max(maxClose, s.closeThreats || 0);

    // 深层清层后的三选一：不选世界一直是暂停态，先选第一张再继续打（证据轮要能连续深入）。
    if (s.blessingOpen) {
      await page
        .locator("[data-blessing-choice]")
        .first()
        .click({ force: true })
        .catch(() => {});
      blessings += 1;
      await page.waitForTimeout(600);
      continue;
    }
    // 0.11.424：药水见底时回补给点买药。机器人此前只会「按 F 误开商店再关掉」，
    // 深层长跑（≥6 层）因此跑不动 —— 7 瓶/层 × 90 金币是玩家真实会做的动作，机器人也得做。
    // 判断顺序：够不够买 → 有没有上限 → 距离 → 到店点按钮。钱与上限都在 snapshot 里。
    // 0.11.429：血线 <25% 时按秒采样（谁在场、还有几瓶药、最近怪多远），给「血怎么被打穿」留证据。
    if (LOWHP_DEBUG) {
      const sec = Math.round((Date.now() - t0) / 1000);
      if (s.hp / s.maxHp < 0.25 && sec !== lastLowHpSec) {
        lastLowHpSec = sec;
        lowHpSamples.push({
          sec,
          hp: Math.round((s.hp / s.maxHp) * 100),
          potion: s.potion,
          close: s.closeThreats,
          dist: s.nearest ? Math.round(s.nearest.dist) : null
        });
      }
    }
    if (BUY_DEBUG && s.town && s.potion <= BUY_AT + 2) {
      console.log(
        `[buy] t=${Math.round((Date.now() - t0) / 1000)}s potion=${s.potion} cap=${s.cap} gold=${s.gold} town=${s.town.dist} inside=${s.town.inside ? 1 : 0} shop=${s.shopOpen ? 1 : 0} pos=${Math.round(s.x)},${Math.round(s.y)} target=${Math.round(s.town.x)},${Math.round(s.town.y)}`
      );
    }
    if (BUY_AT > 0 && s.town) {
      const canBuy = (s.cap < 0 || s.potion < s.cap) && s.gold >= 90;
      if (s.shopOpen) {
        // 已开店：一次买到「上限 / 预算 / BUY_N」里最小的那个数，然后按 F 关店。
        const capacity = s.cap >= 0 ? s.cap - s.potion : BUY_N;
        const affordable = Math.floor(s.gold / 90);
        const want = Math.max(0, Math.min(BUY_N, capacity, affordable));
        if (BUY_BULK) {
          // 0.11.427：一次成交。want 只用于对账（按钮自己按上限/金币收缩，不做半买）。
          const before = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.potion || 0);
          const goldBefore = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.gold || 0);
          const bulk = page.locator('[data-buy-full="potion"]');
          const usable = (await bulk.count()) > 0 && !(await bulk.isDisabled().catch(() => true));
          if (usable) {
            buyClicks += 1;
            await bulk.click({ force: true }).catch(() => {});
            await page.waitForTimeout(200);
            const after = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.potion || 0);
            if (after > before) {
              bought += after - before;
              // 0.11.435：按真实金币差额记账（深层 8 折后 90 金/瓶的假设会让「花多少」虚高 25%）。
              const goldAfter = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.gold || 0);
              goldSpent += Math.max(0, goldBefore - goldAfter);
            }
            bulkMiss += after > before ? 0 : 1;
          } else {
            bulkDisabled += 1;
            if (BUY_DEBUG) console.log(`[buy] 买满按钮不可用 want=${want} potion=${s.potion} cap=${s.cap} gold=${s.gold}`);
          }
        } else {
          for (let index = 0; index < want; index += 1) {
            const before = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.potion || 0);
            buyClicks += 1;
            const goldBefore = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.gold || 0);
            await page
              .locator('[data-buy="potion"]')
              .click({ force: true })
              .catch(() => {});
            await page.waitForTimeout(120);
            const after = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.potion || 0);
            if (after > before) {
              bought += after - before;
              const goldAfter = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.gold || 0);
              goldSpent += Math.max(0, goldBefore - goldAfter);
            } else {
              break; // 买不动了（上限/金币），别再空点。
            }
          }
        }
        await page.keyboard.press("KeyF");
        await page.waitForTimeout(200);
        continue;
      }
      if (s.potion <= BUY_AT && canBuy) {
        // 0.11.425：首领残血且在收得掉的范围内 —— 先把它打掉，不为买药把收割窗口让出去。
        const harvesting = s.boss && s.boss.hpPct <= BUY_HOLD_BOSS_PCT && s.boss.dist <= BUY_HOLD_BOSS_DIST && !s.town.inside;
        if (harvesting) {
          buyHolds += 1;
          if (BUY_DEBUG) {
            console.log(`[buy] 收割豁免 boss=${(s.boss.hpPct * 100).toFixed(0)}% dist=${s.boss.dist} potion=${s.potion}`);
          }
        } else if (!s.town.inside) {
          // 记录离城瞬间的首领血量（没有活首领记 null），用于事后判断豁免阈值。
          leaveBossPct.push(s.boss ? Number(s.boss.hpPct.toFixed(3)) : null);
          // 往补给点中心走：按距离估时长，单步不超过 400ms，避免冲过头。
          const dx = s.town.x - s.x;
          const dy = s.town.y - s.y;
          const keys = [];
          if (Math.abs(dx) > 12) keys.push(dx > 0 ? "KeyD" : "KeyA");
          if (Math.abs(dy) > 12) keys.push(dy > 0 ? "KeyS" : "KeyW");
          if (keys.length) {
            for (const key of keys) await page.keyboard.down(key);
            await page.waitForTimeout(Math.min(400, Math.max(120, Math.round((s.town.dist / SPEED) * 1000))));
            for (const key of keys) await page.keyboard.up(key);
            steps += 1;
            buyTrips += 1;
            continue;
          }
        } else {
          // 站进补给点：按 F 开店。F 会被「85px 内掉落优先拾取」吃掉（买到店门口常有掉落），
          // 所以连按最多 3 次并逐次核对 shopOpen，而不是按一次就当开了。
          for (let attempt = 0; attempt < 3; attempt += 1) {
            await page.keyboard.press("KeyF");
            await page.waitForTimeout(260);
            const opened = await page.evaluate(() => Boolean(window.__ONEKNIFE_E2E__.testApi.state().shopOpen));
            if (BUY_DEBUG) {
              const ctx = await page.evaluate(() => {
                const active = document.activeElement;
                const overlays = Array.from(document.querySelectorAll(".modal, #guideOverlay, .overlay"))
                  .filter((el) => el && !el.classList.contains("hidden"))
                  .map((el) => el.id || el.className)
                  .slice(0, 3);
                return {
                  active: active ? `${active.tagName}#${active.id}` : "-",
                  overlays,
                  toast: (document.getElementById("toast")?.innerText || "").slice(0, 40)
                };
              });
              console.log(`[buy] F#${attempt + 1} opened=${opened ? 1 : 0} ${JSON.stringify(ctx)}`);
            }
            if (opened) break;
            if (attempt === 2) {
              shopBumps += 1; // 三次都没开：记一笔，日志里能看见
              if (BUY_DEBUG) {
                const probe = await page
                  .evaluate(() => {
                    const api = window.__ONEKNIFE_E2E__;
                    const st = api.testApi.state();
                    const rows = (api.logs() || []).filter((e) => e.cat === "shop").slice(-3);
                    const near = (st.drops || []).filter((drop) => Math.hypot(drop.x - st.player.x, drop.y - st.player.y) < 90).length;
                    return {
                      paused: Boolean(api.meta?.().paused),
                      reason: api.meta?.().pauseReason || null,
                      dropsNear: near,
                      gold: st.player.gold,
                      potion: st.player.potion,
                      toasts: rows.map((e) => `${e.event}|${JSON.stringify(e.data || {})}`),
                      toast: (document.getElementById("toast")?.innerText || "").slice(0, 60)
                    };
                  })
                  .catch((error) => ({ error: String(error) }));
                console.log(`[buy] 开店失败现场 ${JSON.stringify(probe)}`);
              }
            }
          }
          continue;
        }
      }
    }
    // 0.11.419：残血且贴身怪 ≥RETREAT_MIN 时，朝「远离最近怪」的方向撤一步再打。
    // 只撤不退场：撤 260ms ≈ 一步距离，撤完继续按常规索敌，不会把时间浪费在跑图上。
    // 顺序必须「先撤再喝」：若先喝药，血线被抬上去，后撤条件（更低的线）就永远不成立——
    // 0.11.419 首轮三档就是这样，喝药线 0.7 把 0.6 的后撤全掩盖，后撤计数恒为 0。
    if (RETREAT_AT > 0 && s.nearest && s.hp / s.maxHp < RETREAT_AT && s.closeThreats >= RETREAT_MIN) {
      const ax = s.x - s.nearest.x;
      const ay = s.y - s.nearest.y;
      const keys = [];
      if (Math.abs(ax) > 12) keys.push(ax > 0 ? "KeyD" : "KeyA");
      if (Math.abs(ay) > 12) keys.push(ay > 0 ? "KeyS" : "KeyW");
      if (keys.length) {
        const beforeDist = s.nearest.dist;
        for (const key of keys) await page.keyboard.down(key);
        await page.waitForTimeout(260);
        for (const key of keys) await page.keyboard.up(key);
        retreats += 1;
        steps += 1;
        if (RETREAT_DEBUG) {
          const after = await page.evaluate(() => {
            const snap = window.__ONEKNIFE_E2E__.snapshot();
            const st = window.__ONEKNIFE_E2E__.testApi.state();
            let nearest = null;
            for (const entity of snap.entities || []) {
              if (entity.dead || entity.kind === "player") continue;
              const d = Math.hypot(entity.x - st.player.x, entity.y - st.player.y);
              if (!nearest || d < nearest.dist) nearest = { dist: Math.round(d), x: Math.round(entity.x), y: Math.round(entity.y) };
            }
            return { nearest, hp: Math.round((st.player.hp / st.player.maxHp) * 100), potion: st.player.potion };
          });
          const delta = (after.nearest?.dist ?? beforeDist) - beforeDist;
          if (delta > 0) retreatGain += delta;
          else retreatWorse += 1;
          console.log(
            `[retreat] t=${Math.round((Date.now() - t0) / 1000)}s hp=${after.hp}% potion=${after.potion} close=${s.closeThreats} dist ${beforeDist}→${after.nearest?.dist ?? "?"}（${delta >= 0 ? "+" : ""}${delta}）pos=${Math.round(s.x)},${Math.round(s.y)}`
          );
        }
        continue;
      }
    }
    if (s.hp / s.maxHp < POTION_AT && s.potion > 0) {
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
      travelTries += 1;
      confirmTries += 1;
      await page.waitForTimeout(700);
      continue;
    }
    if (!s.nearest) {
      // 0.11.415：地上有装备就先捡。装备只能按 F 手捡（85px 内），而「本图打满就按 T」会把装备留在原地，
      // 所以顺序必须是「捡装备 → 再按 T」，否则深层「装备/层」永远是 0。
      if (s.equipNear && s.equipNear.dist <= 85) {
        await page.keyboard.press("KeyF");
        await page.waitForTimeout(180);
        const after = await page.evaluate(() => {
          const st = window.__ONEKNIFE_E2E__.testApi.state();
          return { drops: (st.drops || []).length, shopOpen: Boolean(st.shopOpen) };
        });
        if (after.shopOpen) {
          // 站在补给点上按 F 会先开商店：再按一次 F 关掉，这一轮不算捡到。
          await page.keyboard.press("KeyF");
          shopBumps += 1;
          await page.waitForTimeout(150);
        } else if (after.drops < s.dropsCount) {
          equipPicks += 1;
        }
        await page.waitForTimeout(120);
        continue;
      }
      if (s.equipNear && s.equipNear.dist <= 320) {
        const dx = s.equipNear.x - s.x;
        const dy = s.equipNear.y - s.y;
        const keys = [];
        if (Math.abs(dx) > 12) keys.push(dx > 0 ? "KeyD" : "KeyA");
        if (Math.abs(dy) > 12) keys.push(dy > 0 ? "KeyS" : "KeyW");
        for (const key of keys) await page.keyboard.down(key);
        await page.waitForTimeout(Math.min(320, Math.max(90, Math.round((s.equipNear.dist / SPEED) * 1000))));
        for (const key of keys) await page.keyboard.up(key);
        steps += 1;
        continue;
      }
      // 清完怪：本图打满（普通怪够数 + 首领已击败）就按 T 前进（0.8.55 起出口不再自动触发），
      // 没打满则向右侧走继续找残留怪（首领区常在地图右侧）。
      if (s.kills >= s.need && s.bossDefeated) {
        await page.keyboard.press("KeyT");
        travelTries += 1;
        tTries += 1;
        await page.waitForTimeout(250);
        // 卡住时最需要的是「那一刻到底被谁挡住」：暂停位 + 最近一条 pause 日志的 reason + toast 原文。
        const probe = await page
          .evaluate(() => {
            const api = window.__ONEKNIFE_E2E__;
            const pauseRows = (api.logs() || []).filter((e) => e.cat === "pause");
            const last = pauseRows[pauseRows.length - 1];
            return {
              paused: Boolean(api.meta?.().paused),
              reason: last ? `${last.event}:${JSON.stringify(last.data || {})}` : "-",
              toast: document.getElementById("toast")?.innerText || ""
            };
          })
          .catch(() => ({}));
        if (probe.toast || probe.paused)
          tToasts.add(`paused=${probe.paused ? 1 : 0} ${probe.reason} 「${(probe.toast || "-").slice(0, 40)}」`);
        await page.waitForTimeout(450);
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
  const econEnd = await economyOf(page);
  const groundEquip = await page.evaluate((keys) => {
    const st = window.__ONEKNIFE_E2E__.testApi.state();
    return (st.drops || []).filter((drop) => drop.slot && keys.includes(drop.slot)).length;
  }, EQUIP_SLOT_KEYS);
  // 按 T 却一层没换：把 travel / abyss 的日志尾巴带出来，省得下次又靠猜（0.11.412）。
  const stuckLogs =
    tTries > 0 && travels === 0
      ? await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          const rows = (api.logs() || []).filter((e) => e.cat === "travel" || e.cat === "abyss");
          return rows.slice(-4).map((e) => `${e.cat}.${e.event}|${JSON.stringify(e.data || {})}`);
        })
      : [];
  // 0.11.415：先算完、打印，再关浏览器。chromium 偶发 close 卡死（本轮实测挂了 20 分钟、
  // 结果一个字都没打出来），把「出结果」放在 close 之后等于把整轮验证赌在关闭上。
  const mapList = [...maps].join(",");
  if (stuckLogs.length) console.log(`[hunt-bot] 换图卡住：${stuckLogs.join(" ｜ ")}`);
  if (travels === 0 && tToasts.size) console.log(`[hunt-bot] 按T 时的 toast：${[...tToasts].join(" ｜ ")}`);
  const line =
    `[hunt-bot] 离城看首领：${leaveBossPct.length} 次离城（无活首领 ${leaveBossPct.filter((v) => v === null).length} / <35% ${leaveBossPct.filter((v) => v !== null && v < 0.35).length} / <15% ${leaveBossPct.filter((v) => v !== null && v < 0.15).length}）` +
    `\n` +
    `[hunt-bot] ${VIEWPORT.tag} 喝药线 ${POTION_AT} 后撤线 ${RETREAT_AT}/${RETREAT_MIN} 买药线 ${BUY_AT}/${BUY_N} ${SECS}s | 步 ${steps} 攻击 ${attacks} 喝药 ${potions} 后撤 ${retreats} 买药 ${bought}（花 ${goldSpent} 金 / 跑 ${buyTrips} 步 / 点 ${buyClicks} 次 / 豁免 ${buyHolds} 次）后撤净距 +${retreatGain}/更近 ${retreatWorse} 次; 低血采样 ${lowHpSamples.length} 次（药水 0 时 ${lowHpSamples.filter((row) => row.potion === 0).length} 次）换图 ${travels}（最低血 ${(hpMin * 100).toFixed(0)}% / 贴身怪峰值 ${maxClose}）（按T ${tTries} / 确认层 ${confirmTries} / 祝福 ${blessings}） | ` +
    `等级 ${first.level}→${maxLevel} 地图 ${mapList} | 当前 ${end.map} 击杀 ${end.kills}/${end.need}${end.bossDefeated ? " 首领已破" : " 首领未破"}（累计 ${first.totalKills}→${end.totalKills}）活怪 ${end.aliveCount} 目标 ${end.travelTarget || "-"} ` +
    `hp ${end.hp}/${end.maxHp} 新增死亡 ${end.deaths - first.deaths} 地面未捡 ${end.dropsCount} | pageerror ${pageErrors.length} consoleError ${consoleErrors.length}`;

  // 收益行：金币 / 经验 / 材料张数 / 装备件数 的净变化 + 药水净耗 + 品质分布
  const gainedExp = econEnd.level === econStart.level ? econEnd.exp - econStart.exp : `${econStart.level}级→${econEnd.level}级`;
  // 品质只打「有变化」的档位（a→b），全量分布对判断收益没用，只占字节。
  const quals = new Set([...Object.keys(econStart.quality), ...Object.keys(econEnd.quality)]);
  const quaLines =
    [...quals]
      .sort()
      .map((q) => `${q}:${econStart.quality[q] || 0}→${econEnd.quality[q] || 0}`)
      .join(" ") || "无";
  const perMin = (value) => Math.round((value / SECS) * 60);
  const econLine =
    `[hunt-bot] 收益 ${SECS}s | 捡装备 ${equipPicks} 件（按F未开店/误开 ${shopBumps} 次 / 地面遗留装备 ${groundEquip} 件）| 金币 ${econEnd.gold - econStart.gold >= 0 ? "+" : ""}${econEnd.gold - econStart.gold} ` +
    `经验 +${gainedExp} 材料 ${econEnd.matTotal - econStart.matTotal >= 0 ? "+" : ""}${econEnd.matTotal - econStart.matTotal} 张 ` +
    `背包装备 ${econStart.equipCount}→${econEnd.equipCount} 药水 ${econStart.potion}→${econEnd.potion}（净 ${econEnd.potion - econStart.potion}）` +
    ` | 折算/分钟 金币 ${perMin(econEnd.gold - econStart.gold)} 材料 ${perMin(econEnd.matTotal - econStart.matTotal)} 张` +
    ` | 背包品质 ${quaLines}`;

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
  await Promise.race([context.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 8000))]);
  await Promise.race([browser.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 8000))]);
  console.log(econLine);
  if (failures.length) {
    console.error(`${line}\n[hunt-bot] FAIL ${failures.join("；")}`);
    process.exitCode = 1;
    return;
  }
  console.log(line);
  if (LOWHP_DEBUG && lowHpSamples.length) {
    const tail = lowHpSamples.slice(-12).map((row) => `${row.sec}s:${row.hp}%/药${row.potion}/近${row.close}/${row.dist}px`);
    console.log(`[hunt-bot] 低血采样（最近 12 条）${tail.join(" ")}`);
  }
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
