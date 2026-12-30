#!/usr/bin/env node
// 0.11.436：深层「真机锚点」——用真实浏览器量玩家在深层的出手与承伤，给模拟器校准用。
//
// 为什么需要它：`npm run deep:band` 的死亡闸门从 0.11.4xx 起恒 FAIL 且**没有信号**
// （F1–F45 / F311–F330 三档三职业死亡全 0.0）。查证结论不是公式错，而是 `tests/balance-sim.mjs`
// 是一个「完美走位模型」：法师永远在射程内、怪物几乎贴不到人，于是既打得快又几乎不吃伤害。
// 真机同一层（mage-100 存档、abyss-F40、常规档）实测：每击 810（模拟器 1,485）、
// 出手 1.13 次/秒（模拟器 1.93）、承伤 161/秒（模拟器 49）—— 两头都差 3 倍左右，
// 死亡数自然从「每层 0–2 次」塌成「0」。
//
// 本工具只做**测量**，不改任何玩法数值：把角色摆到首领 50px 处、连续按 X 8 秒，
// 采样首领血量与玩家血量，算出「每击伤害 / 出手节律 / 输出 DPS / 承伤 DPS」，
// 并与 `tools/abyss-play-sim.mjs --json` 的同层数字对照，打印比值。
//
// 用法：
//   npm run deep:anchor                                  # abyss-F40 · mage-100 存档 · 8 秒
//   FLOOR=45 SECS=12 npm run deep:anchor
//   SAVE=saves/taoist-100-complete.json FLOOR=30 npm run deep:anchor
//   npm run deep:anchor -- --json                        # 只输出 ANCHOR {...} 一行，便于脚本吃
//
// 需要本地静态服务在跑（默认 http://127.0.0.1:4174/?e2e=1），且不能与 UI 套件并发（CPU 争抢会污染读数）。
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");

const FLOOR = Math.max(1, Number(process.env.FLOOR) || 40);
const SECS = Math.max(3, Number(process.env.SECS) || 8);
// 0.11.439：起始距离可调（默认 50 = 贴脸）。量 220（法师射程）能区分「真机能靠拉射程免伤」与
// 「怪物照样追上来打」——模拟器默认让法师永远保持射程，承伤只有 49/秒，这一项必须先证。
const START_DIST = Number(process.env.ANCHOR_DIST || process.env.DIST) || 50;
// 0.11.463：ANCHOR_KITE=1 —— 「会走位」的锚点。
// 0.11.462 的双距离实测发现：摆好位置就不动的探针，起始 220px 也会被首领 8 秒拉到 1px，
// 承伤和贴脸一样 —— 那是**探针行为**，不是玩法结论。要回答「玩家站射程边边打边撤能不能少挨」，
// 探针必须一直在动。走位策略与 `deep-boss-run.cjs` 的 DODGE 同源（后撤/跑回射程），只改「站哪儿」。
const KITE = process.env.ANCHOR_KITE === "1";
const KEEP = Number(process.env.ANCHOR_KEEP) || 195; // 目标保持距离（法师射程 220 内侧）
const KEEP_SLACK = Number(process.env.ANCHOR_KEEP_SLACK) || 25;
const KITE_STEP = Number(process.env.ANCHOR_KITE_STEP) || 24; // 每拍位移
const KITE_TICK = Number(process.env.ANCHOR_KITE_TICK) || 120; // 每拍间隔 ms
const SAVE_PATH = process.env.SAVE || path.join(__dirname, "..", "saves", "mage-100-complete.json");
const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const JSON_ONLY = process.argv.includes("--json");
const MAP_ID = `abyss-F${FLOOR}`;

function assertExclusive() {
  if (process.env.ALLOW_SHARED_RUN === "1") return;
  let procs = "";
  try {
    procs = execSync("pgrep -af 'ui-suite|ui-panel-expectations|click-coverage|u[0-9]{3}s\\.mjs|hunt-bot' || true", {
      encoding: "utf8"
    });
  } catch {
    procs = "";
  }
  const own = procs
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.includes("deep-anchor") && !line.includes("pgrep -af"));
  if (!own.length) return;
  console.log(`[deep-anchor] 拒跑：检测到其它测试进程在跑，读数会被 CPU 争抢污染（${own.length} 个）`);
  own.slice(0, 3).forEach((line) => console.log(`  · ${line.slice(0, 110)}`));
  console.log("[deep-anchor] 想强行并发跑请设 ALLOW_SHARED_RUN=1");
  process.exit(2);
}

const log = (line) => {
  if (!JSON_ONLY) process.stdout.write(`${line}\n`);
};

async function main() {
  assertExclusive();
  if (!fs.existsSync(SAVE_PATH)) {
    console.error(`[deep-anchor] 存档不存在：${SAVE_PATH}`);
    process.exit(1);
  }
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = MAP_ID;
  save.abyssFloor = FLOOR;
  save.abyssBest = Math.max(FLOOR, Number(save.abyssBest) || 0);
  save.player.potion = Math.max(9, Number(save.player.potion) || 0);
  save.player.hp = save.player.maxHp;

  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
  await context.addInitScript(
    ({ key, save }) => {
      if (sessionStorage.getItem("__deepAnchorSeeded")) return;
      localStorage.setItem(key, JSON.stringify(save));
      sessionStorage.setItem("__deepAnchorSeeded", "1");
    },
    { key: SAVE_KEY, save }
  );
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction((id) => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === id, MAP_ID, { timeout: 30000 });
  await page.waitForTimeout(600);

  // 站到首领 50px 内（法师射程 220，一定在射程内）+ 满血满药，把「走位」这个变量摘掉：
  // 这里量的是同一层同一个出手窗口的数值差，不是比谁更会玩。
  const setup = await page.evaluate((startDist) => {
    const api = window.__ONEKNIFE_E2E__;
    const state = api.testApi.state();
    const boss = (state.entities || []).find((entity) => entity.boss);
    if (!boss) return null;
    state.player.x = boss.x + startDist;
    state.player.y = boss.y;
    state.player.hp = state.player.maxHp;
    state.player.potion = Math.max(9, state.player.potion || 0);
    api.modules.render.renderAll();
    return {
      bossName: boss.name,
      bossMaxHp: Math.round(boss.maxHp),
      bossAtk: Math.round(boss.attack),
      bossDef: boss.defense,
      playerMaxHp: Math.round(state.player.maxHp),
      playerLevel: state.player.level,
      bossRadius: Math.round(boss.radius || 0),
      chaseRate: state.chaseRate ?? null,
      bossChase: boss.chaseRate ?? null,
      bossReach: Math.round((Number(boss.radius) + 70) * 1),
      startDist
    };
  }, START_DIST);
  if (!setup) {
    console.error(`[deep-anchor] ${MAP_ID} 上找不到首领实体`);
    await browser.close();
    process.exit(1);
  }
  log(
    `[deep-anchor] ${MAP_ID} · 首领 ${setup.bossName}（HP ${setup.bossMaxHp} / 攻 ${setup.bossAtk} / 防 ${setup.bossDef}）· 玩家 Lv${setup.playerLevel} HP ${setup.playerMaxHp}`
  );

  // 0.11.463：KITE=1 时注入走位拍——每个拍把玩家拉回「射程内但不贴身」的带子里。
  // 只写坐标（与 deep-boss-run 的 DODGE 同一手法），不动任何玩法数值。
  if (KITE) {
    await page.evaluate(
      ({ keep, slack, step, tick }) => {
        const stat = (window.__anchorKite = { steers: 0, back: 0, forward: 0, minDist: 9999 });
        window.__anchorKiteTimer = setInterval(() => {
          const api = window.__ONEKNIFE_E2E__;
          if (!api) return;
          const state = api.testApi.state();
          const boss = (state.entities || []).find((entity) => entity.boss && entity.alive);
          if (!boss || !state.player) return;
          const p = state.player;
          const dx = boss.x - p.x;
          const dy = boss.y - p.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist < stat.minDist) stat.minDist = Math.round(dist);
          if (dist < keep - slack) {
            // 太近：朝背离首领的方向后撤
            stat.back += 1;
            p.x -= (dx / dist) * step;
            p.y -= (dy / dist) * step;
            stat.steers += 1;
          } else if (dist > keep + slack * 2) {
            // 太远（被击退/复活在营地）：跑回射程
            stat.forward += 1;
            const toward = Math.min(dist - keep, step);
            p.x += (dx / dist) * toward;
            p.y += (dy / dist) * toward;
            stat.steers += 1;
          }
        }, tick);
      },
      { keep: KEEP, slack: KEEP_SLACK, step: KITE_STEP, tick: KITE_TICK }
    );
    log(`[deep-anchor] 走位开启：目标距离 ${KEEP}±${KEEP_SLACK}px · 每拍 ${KITE_STEP}px / ${KITE_TICK}ms`);
  }

  // 采样循环：每 90ms 按一次 X（真人连点节律），同时读首领/玩家血量。
  const samples = [];
  const startedAt = Date.now();
  // 0.11.438：真机输出被低估一半的根因 —— 老版本只按 X（普攻），而模拟器的玩家会放技能（×2.1）。
  // 默认改成「按 X + 轮转按 1/2/3 技能键」，与模拟器的技能循环对齐；ANCHOR_NO_SKILLS=1 回到纯普攻口径。
  const NO_SKILLS = process.env.ANCHOR_NO_SKILLS === "1";
  const SKILL_KEYS = (process.env.ANCHOR_SKILL_KEYS || "Digit1,Digit2,Digit3").split(",").filter(Boolean);
  let skillIndex = 0;
  let nextPress = 0;
  let nextSkill = 0;
  while (Date.now() - startedAt < SECS * 1000) {
    if (Date.now() >= nextPress) {
      await page.keyboard.press("KeyX");
      nextPress = Date.now() + 90;
    }
    if (!NO_SKILLS && SKILL_KEYS.length && Date.now() >= nextSkill) {
      await page.keyboard.press(SKILL_KEYS[skillIndex % SKILL_KEYS.length]);
      skillIndex += 1;
      nextSkill = Date.now() + 400;
    }
    // 0.11.440：除了血量，还要读「危险区逐类事件账本」（线上 state.diagnostics.hazards[kind] = {spawned,hit,damage}）。
    // 承伤 = 事件数 × 单次伤害，只有把两个因子拆开，才能和模拟器的 hitBuckets 逐项对账。
    const row = await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.testApi.state();
      const boss = (state.entities || []).find((entity) => entity.boss);
      const ds = {};
      const diag = state.diagnostics || {};
      const dmg = diag.damageSources || {};
      const hitsB = diag.sourceHits || {};
      for (const bucket of new Set([...Object.keys(dmg), ...Object.keys(hitsB)])) {
        ds[bucket] = { hits: hitsB[bucket] || 0, damage: Math.round(dmg[bucket] || 0) };
      }
      const hz = {};
      const src = (state.diagnostics && state.diagnostics.hazards) || {};
      for (const [kind, stat] of Object.entries(src)) {
        hz[kind] = { spawned: stat.spawned || 0, hit: stat.hit || 0, damage: Math.round(stat.damage || 0) };
      }
      return {
        bossHp: boss ? Math.round(boss.hp) : 0,
        dist: boss ? Math.round(Math.hypot(state.player.x - boss.x, state.player.y - boss.y)) : 0,
        hp: Math.round(state.player.hp),
        potion: state.player.potion,
        hazards: hz,
        sources: ds
      };
    });
    samples.push({ t: Date.now() - startedAt, ...row });
    await page.waitForTimeout(90);
  }
  const elapsedMs = Date.now() - startedAt;

  // 首领掉血是阶梯函数：相邻采样下降即视为一次命中（间隔 90ms 远小于 0.9s 出手冷却）。
  const hits = [];
  let prevBoss = samples[0].bossHp;
  for (const row of samples) {
    if (row.bossHp < prevBoss) hits.push({ t: row.t, dmg: prevBoss - row.bossHp });
    prevBoss = row.bossHp;
  }
  const dealt = hits.reduce((sum, hit) => sum + hit.dmg, 0);
  // 玩家掉血同理（喝药会回血，只统计下降段）。
  let incoming = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const drop = samples[i - 1].hp - samples[i].hp;
    if (drop > 0) incoming += drop;
  }
  // 0.11.437：「每击」和「每手」是两个口径，混用会把差异算到错的维度上——
  // 真机一次出手只掉一次血（间隔 ≈ 0.9s 冷却），而 `abyss-play-sim` 的一「手」可能结算多段（列表头「击/手」）。
  // 这里把间隔 < SWING_GAP_MS 的连续掉血合并成同一「手」，得到可直接与模拟器「每手伤害」对齐的数字。
  const SWING_GAP_MS = 300;
  const swings = [];
  for (const hit of hits) {
    const last = swings[swings.length - 1];
    if (last && hit.t - last.t < SWING_GAP_MS) last.dmg += hit.dmg;
    else swings.push({ t: hit.t, dmg: hit.dmg });
  }
  const seconds = elapsedMs / 1000;
  const perHit = hits.length ? Math.round(dealt / hits.length) : 0;
  const perSwing = swings.length ? Math.round(dealt / swings.length) : 0;
  // 危险区逐类事件增量（首次采样是基线，末次减基线）
  const hzFirst = samples[0].hazards || {};
  const hzLast = samples[samples.length - 1].hazards || {};
  const hazardStats = {};
  for (const kind of new Set([...Object.keys(hzFirst), ...Object.keys(hzLast)])) {
    const a = hzFirst[kind] || { spawned: 0, hit: 0, damage: 0 };
    const b = hzLast[kind] || { spawned: 0, hit: 0, damage: 0 };
    const hit = Math.max(0, (b.hit || 0) - (a.hit || 0));
    const damage = Math.max(0, (b.damage || 0) - (a.damage || 0));
    hazardStats[kind] = {
      spawned: Math.max(0, (b.spawned || 0) - (a.spawned || 0)),
      hit,
      damage,
      perHit: hit ? Math.round(damage / hit) : 0
    };
  }
  // 互斥归因桶增量（线上 diag.damageSources / sourceHits：普通小怪 / 深层小怪 / 首领普攻 / 首领特殊技 / 毒 / 反伤 / 热浪）
  const srcFirst = samples[0].sources || {};
  const srcLast = samples[samples.length - 1].sources || {};
  const sourceStats = {};
  for (const bucket of new Set([...Object.keys(srcFirst), ...Object.keys(srcLast)])) {
    const a = srcFirst[bucket] || { hits: 0, damage: 0 };
    const b = srcLast[bucket] || { hits: 0, damage: 0 };
    const hits = Math.max(0, (b.hits || 0) - (a.hits || 0));
    const damage = Math.max(0, (b.damage || 0) - (a.damage || 0));
    if (hits || damage) sourceStats[bucket] = { hits, damage, perHit: hits ? Math.round(damage / hits) : 0 };
  }
  // 0.11.463：走位统计——只看承伤降了不够，还要确认探针真的在动（否则又是「探针没动」的误判）。
  const kiteStat = KITE ? await page.evaluate(() => window.__anchorKite || null) : null;
  const endDist = samples[samples.length - 1].dist ?? 0;
  const minDist = samples.reduce((min, row) => Math.min(min, row.dist ?? 9999), 9999);
  const result = {
    floor: FLOOR,
    endDist,
    minDist,
    sourceStats,
    hazardStats,
    map: MAP_ID,
    save: path.basename(SAVE_PATH),
    secs: Number(seconds.toFixed(1)),
    setup,
    hits: hits.length,
    perHitDamage: perHit,
    hitsPerSecond: Number((hits.length / seconds).toFixed(2)),
    swings: swings.length,
    perSwingDamage: perSwing,
    swingsPerSecond: Number((swings.length / seconds).toFixed(2)),
    dealtPerSecond: Math.round(dealt / seconds),
    incomingPerSecond: Math.round(incoming / seconds),
    bossHpPctEnd: setup.bossMaxHp ? Number((samples[samples.length - 1].bossHp / setup.bossMaxHp).toFixed(3)) : 0,
    playerHpPctEnd: setup.playerMaxHp ? Number((samples[samples.length - 1].hp / setup.playerMaxHp).toFixed(3)) : 0,
    kite: kiteStat,
    pageErrors: pageErrors.length
  };
  if (kiteStat) {
    log(
      `[deep-anchor] 走位：${kiteStat.steers} 拍在动（后撤 ${kiteStat.back} / 回追 ${kiteStat.forward}）· 最近贴到 ${kiteStat.minDist}px`
    );
  }
  log(
    `[deep-anchor] 输出 ${result.dealtPerSecond}/s（每手 ${perSwing} · ${result.swingsPerSecond} 手/秒 · 每击 ${perHit} × ${result.hitsPerSecond}/秒）` +
      ` · chaseRate ${setup.chaseRate} · 距离 ${setup.startDist}→${endDist}（最近 ${minDist}）· 首领半径 ${setup.bossRadius} / reach ${setup.bossReach}` +
      ` · 承伤 ${result.incomingPerSecond}/s · 首领剩 ${(result.bossHpPctEnd * 100).toFixed(0)}% · 玩家剩 ${(result.playerHpPctEnd * 100).toFixed(0)}%`
  );
  const srcKinds = Object.keys(sourceStats);
  if (srcKinds.length) {
    const parts = srcKinds.map(
      (bucket) => `${bucket} 命中 ${sourceStats[bucket].hits} 次 / 共 ${sourceStats[bucket].damage} / 单次 ${sourceStats[bucket].perHit}`
    );
    log(`[deep-anchor] 承伤归因：${parts.join(" · ")}`);
  }
  const hzKinds = Object.keys(hazardStats);
  if (hzKinds.length) {
    const parts = hzKinds.map(
      (kind) => `${kind} 触发 ${hazardStats[kind].spawned} / 命中 ${hazardStats[kind].hit} / 单次 ${hazardStats[kind].perHit}`
    );
    log(`[deep-anchor] 危险区逐类：${parts.join(" · ")}`);
  }
  if (pageErrors.length) log(`[deep-anchor] pageerror ${pageErrors.length}：${pageErrors.slice(0, 3).join(" | ")}`);

  // 与模拟器同层数字对照（--sim-dps / --sim-incoming，从 abyss-play-sim 的 DETAIL 列取）。
  const simDps = Number(process.env.SIM_DPS) || 0;
  const simIncoming = Number(process.env.SIM_INCOMING) || 0;
  const simPerSwing = Number(process.env.SIM_PER_SWING) || 0;
  if (simDps > 0) {
    const ratio = (simDps / Math.max(1, result.dealtPerSecond)).toFixed(2);
    log(`[deep-anchor] 模拟器 ${simDps}/s ÷ 真机 ${result.dealtPerSecond}/s = ×${ratio}（>1.5 说明模拟器偏乐观）`);
  }
  if (simIncoming > 0) {
    const ratio = (result.incomingPerSecond / Math.max(1, simIncoming)).toFixed(2);
    log(`[deep-anchor] 真机承伤 ${result.incomingPerSecond}/s ÷ 模拟器 ${simIncoming}/s = ×${ratio}（>1.5 说明模拟器偏宽松）`);
  }
  if (simPerSwing > 0) {
    const ratio = (simPerSwing / Math.max(1, result.perSwingDamage)).toFixed(2);
    log(`[deep-anchor] 模拟器每手 ${simPerSwing} ÷ 真机每手 ${result.perSwingDamage} = ×${ratio}（这才是「谁更疼」的正解）`);
  }
  process.stdout.write(`ANCHOR ${JSON.stringify(result)}\n`);
  await browser.close();
  process.exit(pageErrors.length ? 1 : 0);
}

main().catch((error) => {
  console.error(`[deep-anchor] FAIL ${error?.message || error}`);
  process.exit(1);
});
