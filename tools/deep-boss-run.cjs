#!/usr/bin/env node
// 0.11.451：深层首领战「真机可完成性」探针（Deep Boss Run）。
//
// 为什么需要它：`deep:band` 是模拟器口径（完美走位），深层死亡恒 0，测不到「真机打不过首领」；
// `deep:anchor` 只量 8 秒窗口的出手/承伤，不回答「这一层到底能不能打完」。
// 0.11.451 用它量出真机事实：F30–F60 玩家输出恒 ~1,800/秒、首领 HP 59k→107k、承伤 160/秒，
// 即击杀需 33–55 秒而生存只有 ~9 秒 —— 单挑首领在真机上是数学不可完成的。
//
// 本工具只做测量（真实浏览器 + 真人键位：X 普攻、1/2/3 轮转技能、Q 喝药），不改任何玩法数值。
//
// 用法：
//   node tools/deep-boss-run.cjs                     # abyss-F40 · mage-100 · 90 秒
//   FLOOR=30 SECS=120 node tools/deep-boss-run.cjs
//   SAVE=saves/taoist-100-complete.json FLOOR=35 node tools/deep-boss-run.cjs
//   node tools/deep-boss-run.cjs --json              # 只输出一行 BOSS-RUN {...}
//
// 退出码：0 = 首领被击杀（可完成）；3 = 超时未击杀（不可完成）；1 = 环境/存档错误。
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");

const FLOOR = Math.max(1, Number(process.env.FLOOR) || 40);
const SECS = Math.max(10, Number(process.env.SECS) || 90);
const SAVE_PATH = process.env.SAVE || path.join(__dirname, "..", "saves", "mage-100-complete.json");
const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const JSON_ONLY = process.argv.includes("--json");
const MAP_ID = `abyss-F${FLOOR}`;
// 喝药线：真人看到血量掉到 55% 就会按 Q（与 0.11.431 的 POTION_AT=0.3 不同，那是「血线探针」口径，
// 这里要的是「保命打完整场」）。
const POTION_AT = Number(process.env.POTION_AT) || 0.55;
// 档位：闸门跑真实主力档（烬火 ember），默认沿用存档自带难度。
const TIER = String(process.env.TIER || "").trim();
// 试探用：POTIONS=N 覆盖携带上限（只用于回答「上限提到 N 就够了吗」，不代表线上规则）。
const POTIONS = Number(process.env.POTIONS) || 0;
// 0.11.454：SOLO=1 只留首领（清掉杂兵），用来分离「首领本体」与「杂兵承伤」的贡献。
const SOLO = process.env.SOLO === "1";
// 0.11.458：DODGE=1 —— 会躲红圈的探针。
// 起因：0.11.457 记过「F200 死 7 次，但探针从不躲危险圈」，而真人会走位，
// 于是「深层偏难」这个判断站在了一个不代表玩家的口径上。
// 这一档把「站桩硬吃」换成「看到危险圈就朝外走」，用来回答：死亡数里有多少是探针笨出来的。
const DODGE = process.env.DODGE === "1";
// 走位速度按真人量级：主循环玩家移速约 200/秒（见 runtime.speed），120ms 一拍即 24 单位。
const DODGE_STEP = Number(process.env.DODGE_STEP) || 24;
const DODGE_TICK = 120;
// 风筝距离：法师射程 220，留 25 余量防首领走位出射程，所以保持 195；slack 之内站定输出。
const KEEP_DIST = Number(process.env.KEEP) || 195;
const KEEP_SLACK = Number(process.env.KEEP_SLACK) || 25;

// 判据（抽成纯函数，便于单测覆盖）：闸门只关心「这一层到底能不能打完」。
// maxSeconds 取 90：F40 烬火实测 37.7s，2.4 倍余量足以吸收机器抖动，又能拦住「首领 HP/承伤翻倍」这类回归。
function judgeBossRun(result, { maxSeconds = 90, maxDeaths = 0 } = {}) {
  const problems = [];
  if (!result || typeof result !== "object") return { ok: false, problems: ["没有结果"] };
  if (!result.killed) problems.push(`未击杀（${result.secs}s 后首领剩 ${result.bossHpPctEnd}%）`);
  else if (Number(result.killSeconds) > maxSeconds) {
    problems.push(`击杀耗时 ${result.killSeconds}s 超过 ${maxSeconds}s`);
  }
  if (Number(result.deaths) > maxDeaths) problems.push(`死亡 ${result.deaths} 次超过 ${maxDeaths}`);
  return { ok: problems.length === 0, problems };
}
module.exports = { judgeBossRun };

const log = (line) => {
  if (!JSON_ONLY) process.stdout.write(`${line}\n`);
};

// 与 deep-anchor 同一条独占约束：CPU 争抢会污染输出/承伤读数。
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
    .filter((line) => line && !line.includes("deep-boss-run") && !line.includes("pgrep -af"));
  if (!own.length) return;
  log(`[boss-run] 拒跑：检测到其它测试进程在跑（${own.length} 个），读数会被 CPU 争抢污染`);
  own.slice(0, 3).forEach((line) => log(`  · ${line.slice(0, 110)}`));
  log("[boss-run] 想强行并发跑请设 ALLOW_SHARED_RUN=1");
  process.exit(2);
}

async function main() {
  assertExclusive();
  if (!fs.existsSync(SAVE_PATH)) {
    console.error(`[boss-run] 存档不存在：${SAVE_PATH}`);
    process.exit(1);
  }
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = MAP_ID;
  save.abyssFloor = FLOOR;
  save.abyssBest = Math.max(FLOOR, Number(save.abyssBest) || 0);
  // 携带量不在存档里伪造：深层上限由 `potionRules().cap` 在进层时决定（烬火法师 3 瓶），
  // 探针必须按**真实上限**起手，否则「0 死」只证明「药水管够」，不是玩家能打完。
  save.player.hp = save.player.maxHp;
  save.player.deaths = 0;
  if (TIER) save.difficulty = TIER;

  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
  await context.addInitScript(
    ({ key, save }) => {
      if (sessionStorage.getItem("__bossRunSeeded")) return;
      localStorage.setItem(key, JSON.stringify(save));
      sessionStorage.setItem("__bossRunSeeded", "1");
    },
    { key: SAVE_KEY, save }
  );
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction((id) => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === id, MAP_ID, {
      timeout: 30000
    });
    await page.waitForTimeout(600);

    // 开局：站到首领 50px 内（法师射程内），满血满药，死亡数清零。
    const setup = await page.evaluate(
      ([potions, solo]) => {
        const api = window.__ONEKNIFE_E2E__;
        const state = api.testApi.state();
        const boss = (state.entities || []).find((entity) => entity.boss);
        if (!boss) return null;
        // 0.11.454：SOLO=1 时先把杂兵剔掉（只留首领 / 友军 / NPC），量「首领单独战」。
        // 用途：F60 承伤 111/秒明显高于 F50 的 87，要判断多出来的部分是不是复活时重建的杂兵。
        if (solo) state.entities = (state.entities || []).filter((entity) => entity.boss || entity.friendly || entity.npc);
        state.player.x = boss.x + 50;
        state.player.y = boss.y;
        state.player.hp = state.player.maxHp;
        // 真实携带上限：`state.potionCap > 0` 时按它起手（-1 = 不限带）。
        const cap = Number(state.potionCap);
        state.player.potion = potions > 0 ? potions : cap > 0 ? cap : Math.max(9, state.player.potion || 0);
        state.player.deaths = 0;
        api.modules.render.renderAll();
        return {
          bossName: boss.name,
          bossMaxHp: Math.round(boss.maxHp),
          bossAtk: Math.round(boss.attack),
          playerMaxHp: Math.round(state.player.maxHp),
          playerLevel: state.player.level,
          potionStart: state.player.potion,
          potionCap: Number(state.potionCap)
        };
      },
      [POTIONS, SOLO]
    );
    if (!setup) {
      console.error(`[boss-run] ${MAP_ID} 上找不到首领实体`);
      await browser.close();
      process.exit(1);
    }
    log(
      `[boss-run] ${MAP_ID} · 首领 ${setup.bossName}（HP ${setup.bossMaxHp} / 攻 ${setup.bossAtk}）· 玩家 Lv${setup.playerLevel} HP ${setup.playerMaxHp} · 药 ${setup.potionStart} · 上限 ${SECS}s`
    );

    // 0.11.452：驱动改到**页面内**（setInterval 调生产函数），node 侧只做低频采样。
    // 原因：原实现每次按键/攻击都要一次 Playwright 往返（本机 2 核 + 浏览器游戏，往返 50–150ms），
    // 实际节律被拉长成 200–300ms，同一层同一存档量出 DPS 837 与 1,975 两种结果——读数不稳定到无法验收。
    await page.evaluate(
      ([potionAt, solo, dodge, step, tick, keep, keepSlack]) => {
        const api = window.__ONEKNIFE_E2E__;
        const st = () => api.testApi.state();
        let skill = 0;
        const timers = [];
        timers.push(
          setInterval(() => {
            try {
              api.testApi.normalAttack();
            } catch {}
          }, 90)
        );
        timers.push(
          setInterval(() => {
            try {
              api.testApi.castSkill(skill % 3);
            } catch {}
            skill += 1;
          }, 400)
        );
        // 喝药：两条策略都要保命，永远在场。
        timers.push(
          setInterval(() => {
            const s = st();
            if (!s || !s.player) return;
            if (s.player.potion > 0 && s.player.hp > 0 && s.player.hp / s.player.maxHp < potionAt) {
              try {
                api.testApi.usePotion();
              } catch {}
            }
          }, 500)
        );
        // 0.11.453 原策略（站桩 + 硬跑向首领）：DODGE=0 时原样保留，基线读数不变。
        if (!dodge) {
          // 0.11.453：补「跑向首领」。原驱动只会原地普攻——死亡后被送回安全营地，首领却在层内，
          // 于是复活瞬间 DPS 归零，直到超时才结束：同一配置 90 秒能剩 9%，跑 180 秒反而剩 26%
          // （180 秒版 DPS 只有 310，全是站着打空气）。真实玩家会跑回去，探针不跑就等于测了个假局。
          // 这里按玩家速度每 300ms 前进 60 单位（≈200/s），进到 200 以内就交回普攻/技能。
          timers.push(
            setInterval(() => {
              const s = st();
              if (!s || !s.player) return;
              const boss =
                (s.entities || []).find((entity) => entity.boss && entity.alive) || (s.entities || []).find((entity) => entity.boss);
              if (!boss) return;
              const dx = boss.x - s.player.x;
              const dy = boss.y - s.player.y;
              const dist = Math.hypot(dx, dy);
              if (dist > 200 && dist > 1) {
                const step = Math.min(dist - 180, 60);
                s.player.x += (dx / dist) * step;
                s.player.y += (dy / dist) * step;
              }
            }, 300)
          );
        }

        // 0.11.458：DODGE=1 的统一移动拍（120ms）。
        // 优先级：先脱离危险圈，安全了再跑向首领——真实玩家也是这么做的。
        if (dodge) {
          timers.push(
            setInterval(() => {
              const s = st();
              if (!s || !s.player) return;
              const p = s.player;
              const stat = (window.__bossDodge = window.__bossDodge || { steers: 0, inside: 0, escaped: 0, maxHaz: 0, nearMiss: 0 });
              // 诊断：危险圈最多同时几个、最近一次贴到多近（判「死亡是否真由红圈造成」）。
              const hazCount = (s.hazards || []).filter((h) => h.life > 0).length;
              if (hazCount > stat.maxHaz) stat.maxHaz = hazCount;
              // 找「约束最紧」的在生效危险圈（玩家到圈边界的距离最小）
              let worst = null;
              for (const h of s.hazards || []) {
                if (!(h.life > 0) || !(h.r > 0)) continue;
                const rad = h.r + 24; // 24 = 贴身余量，站边缘也算危险
                const d = Math.hypot(p.x - h.x, p.y - h.y);
                if (d < rad) {
                  const margin = d - rad;
                  if (!worst || margin < worst.margin) worst = { h, d, rad, margin };
                }
                const gap = d - rad;
                if (gap >= 0 && gap < 30) stat.nearMiss += 1;
              }
              let tx = null;
              let ty = null;
              if (worst) {
                stat.inside += 1;
                stat.steers += 1;
                // 朝远离圆心的方向走；若正好压圆心，退到圈外沿
                const dx = p.x - worst.h.x;
                const dy = p.y - worst.h.y;
                const len = Math.hypot(dx, dy);
                const ux = len > 0.5 ? dx / len : 1;
                const uy = len > 0.5 ? dy / len : 0;
                tx = p.x + ux * step;
                ty = p.y + uy * step;
                if (len + step >= worst.rad) stat.escaped += 1;
              } else {
                const boss =
                  (s.entities || []).find((entity) => entity.boss && entity.alive) ||
                  (s.entities || []).find((entity) => entity.boss);
                if (!boss) return;
                const dx = boss.x - p.x;
                const dy = boss.y - p.y;
                const dist = Math.hypot(dx, dy) || 1;
                // 0.11.458：风筝（kiting）。法师普攻射程 220（classes/mage.js），
                // 但 0.11.453 的驱动把玩家硬贴到首领 50px 处 —— 等于把远程当近战用，
                // 首领普攻/技能全打在脸上。真人法师会站在射程内、远离近战范围，一边输出一边后撤。
                // 诊断支撑：F200 危险圈 maxHaz 只有 1、探针 120 拍从未进圈 —— 死亡不是红圈造成的，
                // 是站桩吃满首领单体伤害造成的，所以这里只改「站哪儿」，不动任何玩法数值。
                if (dist < keep - keepSlack) {
                  // 太近：后撤（朝背离首领的方向）
                  stat.kiteBack = (stat.kiteBack || 0) + 1;
                  tx = p.x - (dx / dist) * step;
                  ty = p.y - (dy / dist) * step;
                } else if (dist > keep + keepSlack * 2) {
                  // 太远（死亡复活在营地/被击退）：跑回射程
                  const stepToward = Math.min(dist - keep, step);
                  tx = p.x + (dx / dist) * stepToward;
                  ty = p.y + (dy / dist) * stepToward;
                }
              }
              if (tx === null) return;
              p.x = tx;
              p.y = ty;
            }, tick)
          );
        }

        // 0.11.454：SOLO=1 要**持续**剔杂兵——死亡复活会走 loadMap，按 respawnTrashLimit 把杂兵重建回来，
        // 只在 setup 剔一次等于没剔（0.11.453 的 SOLO 实验就是踩了这个坑，结论作废）。
        if (solo) {
          timers.push(
            setInterval(() => {
              const s = st();
              if (!s || !Array.isArray(s.entities)) return;
              const before = s.entities.length;
              s.entities = s.entities.filter((entity) => entity.boss || entity.friendly || entity.npc);
              if (s.entities.length !== before) window.__bossSoloTrimmed = (window.__bossSoloTrimmed || 0) + 1;
            }, 300)
          );
        }
        window.__bossDriverTimers = timers;
      },
      [POTION_AT, SOLO, DODGE, DODGE_STEP, DODGE_TICK, KEEP_DIST, KEEP_SLACK]
    );

    const startedAt = Date.now();
    let killed = false;
    let killElapsedMs = 0;
    let lastBossHp = setup.bossMaxHp;
    let damageDealt = 0;
    let damageTaken = 0;
    let lastHp = setup.playerMaxHp;
    let potionsUsed = 0;
    let lastPotion = setup.potionStart;
    let deaths = 0;
    let lastDeaths = 0;
    // 0.11.454：分段读数。F60 的 DPS 只有 F40 的 1/3（310–418 vs 1,300），
    // 但「平均值低」既可能是全程慢、也可能是某几个阶段完全打不动（阶段免伤/复活空转）。
    // 每 10 秒记一次剩余血量百分比，结束时分段输出，直接看曲线形状。
    const segments = [];
    let nextSegAt = 0;
    while (Date.now() - startedAt < SECS * 1000) {
      const now = Date.now();
      const row = await page.evaluate(() => {
        const state = window.__ONEKNIFE_E2E__.testApi.state();
        const boss = (state.entities || []).find((entity) => entity.boss);
        return {
          bossHp: boss ? Math.round(boss.hp) : 0,
          bossAlive: Boolean(boss && boss.alive),
          hp: Math.round(state.player.hp),
          maxHp: Math.round(state.player.maxHp),
          potion: state.player.potion,
          deaths: state.player.deaths || 0
        };
      });
      if (row.bossHp < lastBossHp) damageDealt += lastBossHp - row.bossHp;
      lastBossHp = row.bossHp;
      if (row.hp < lastHp) damageTaken += lastHp - row.hp;
      lastHp = row.hp;
      if (row.potion < lastPotion) potionsUsed += lastPotion - row.potion;
      lastPotion = row.potion;
      if (row.deaths > lastDeaths) {
        deaths += row.deaths - lastDeaths;
        lastDeaths = row.deaths;
      }
      // 首领消失 或 血空 都算击杀（死亡结算会把 boss 从 entities 里摘掉）。
      if (!row.bossAlive || row.bossHp <= 0) {
        killed = true;
        killElapsedMs = now - startedAt;
        break;
      }
      if (now - startedAt >= nextSegAt) {
        segments.push({
          s: Math.round((now - startedAt) / 1000),
          pct: Math.round((row.bossHp / Math.max(1, setup.bossMaxHp)) * 100),
          deaths
        });
        nextSegAt += 10000;
      }
      if (!JSON_ONLY && (now - startedAt) % 30000 < 260) {
        log(
          `[boss-run] +${Math.round((now - startedAt) / 1000)}s 首领 ${Math.round((row.bossHp / Math.max(1, setup.bossMaxHp)) * 100)}% · HP ${row.hp}/${row.maxHp} 药 ${row.potion} 死 ${deaths}`
        );
      }
      await page.waitForTimeout(200);
    }
    await page.evaluate(() => (window.__bossDriverTimers || []).forEach((id) => clearInterval(id)));

    const result = {
      floor: FLOOR,
      map: MAP_ID,
      save: path.basename(SAVE_PATH),
      secs: SECS,
      killed,
      killSeconds: killed ? Math.round(killElapsedMs / 100) / 10 : null,
      bossMaxHp: setup.bossMaxHp,
      bossHpPctEnd: Math.round((lastBossHp / Math.max(1, setup.bossMaxHp)) * 100),
      playerMaxHp: setup.playerMaxHp,
      dps: Math.round(damageDealt / Math.max(1, (Date.now() - startedAt) / 1000)),
      incomingPerSecond: Math.round(damageTaken / Math.max(1, (Date.now() - startedAt) / 1000)),
      potionsUsed,
      deaths,
      segments,
      tier: TIER || save.difficulty || "normal",
      pageErrors: pageErrors.length
    };
    // 0.11.458：DODGE=1 时把走位统计带出去——只看死亡数不够，还要知道「探针有几个拍在躲」。
    if (DODGE) {
      result.dodge = await page.evaluate(() => window.__bossDodge || { steers: 0, inside: 0, escaped: 0 });
      log(
        `[boss-run] 走位：躲 ${result.dodge.steers} 拍（危险圈内 ${result.dodge.inside} 拍，单拍即出圈 ${result.dodge.escaped} 次）`
      );
    }
    // --json 下也必须输出结果行（这是给脚本吃的唯一一行）。
    console.log(`BOSS-RUN ${JSON.stringify(result)}`);
    // 闸门口径：击杀 + 不超时 + 不超死 → 0；否则 3（调用方只看非零）。
    const verdict = judgeBossRun(result, {
      maxSeconds: Number(process.env.MAX_SECONDS) || 90,
      maxDeaths: Number(process.env.MAX_DEATHS) || 0
    });
    await browser.close();
    if (verdict.ok) {
      log(`[boss-run] PASS：F${FLOOR} ${result.tier} ${result.killSeconds}s 击杀 · 0 死 · 承伤 ${result.incomingPerSecond}/s`);
      process.exit(0);
    }
    console.error(`[boss-run] FAIL：${verdict.problems.join("；")}`);
    process.exit(3);
  } catch (error) {
    console.error(`[boss-run] 异常：${error?.message || error}`);
    await browser.close().catch(() => {});
    process.exit(1);
  }
}

// 只在直接执行时跑；被单测 require 时只导出判据函数。
if (require.main === module) main();
