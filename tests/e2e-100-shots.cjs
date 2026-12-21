const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1&fast=1";
const FAST_RUN = new URL(BASE_URL).searchParams.has("fast");
let MAP_ORDER = [];
let MAP_NEEDS = {};
let SAFE_POINTS = {};
let SITE_POINTS = {};
let RESOURCE_POINTS = {};
let MAP_BOSS_PHASES = {};
const VALID_CLASSES = ["warrior", "mage", "taoist"];
const DEFAULT_CLASS_SEQUENCE = VALID_CLASSES;
const BASE_HP = { warrior: 350, mage: 90, taoist: 280 };
const requestedClasses = (process.env.ONEKNIFE_CLASSES || "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const totalRunsValue = process.env.ONEKNIFE_RUNS === undefined ? requestedClasses.length || 1 : Number(process.env.ONEKNIFE_RUNS);
const TOTAL_RUNS = totalRunsValue;
const CONCURRENCY = Number(process.env.ONEKNIFE_CONCURRENCY || Math.min(3, TOTAL_RUNS));

if (!Number.isInteger(TOTAL_RUNS) || TOTAL_RUNS < 1)
  throw new Error(`ONEKNIFE_RUNS 必须是大于 0 的整数，实际为 ${process.env.ONEKNIFE_RUNS}`);
if (!Number.isInteger(CONCURRENCY) || CONCURRENCY < 1 || CONCURRENCY > 3)
  throw new Error(`ONEKNIFE_CONCURRENCY 必须是 1-3，实际为 ${process.env.ONEKNIFE_CONCURRENCY}`);
if (requestedClasses.some((classId) => !VALID_CLASSES.includes(classId)))
  throw new Error(`ONEKNIFE_CLASSES 包含未知职业：${requestedClasses.join(",")}`);
const CLASS_SEQUENCE = requestedClasses.length ? requestedClasses : DEFAULT_CLASS_SEQUENCE;

// P0-2 断点续跑：云沙箱会被平台反复挂起，e2e 进程死了只能从第 1 关重来（实测两次分别死于 18/45 关）。
// ONEKNIFE_RESUME=1 时读取 checkpoint（storageState + 已完成关数），跳过已完成关卡继续；通关后清档。
const RESUME = process.env.ONEKNIFE_RESUME === "1";
const STATE_DIR = process.env.ONEKNIFE_STATE_DIR || "/tmp/oneknife-e2e-state";
// 并发多职业跑（ONEKNIFE_CONCURRENCY>1）时每轮独立 checkpoint，避免互相覆盖。
const stateFile = (runIndex) => `${STATE_DIR}/journey-${runIndex}.json`;
const nodeFs = require("node:fs");
function writeCheckpoint(runIndex, mapIndex, storage, extra) {
  nodeFs.mkdirSync(STATE_DIR, { recursive: true });
  nodeFs.writeFileSync(stateFile(runIndex), JSON.stringify({ mapIndex, storage, ...extra }));
}
function readCheckpoint(runIndex) {
  try {
    const parsed = JSON.parse(nodeFs.readFileSync(stateFile(runIndex), "utf8"));
    if (typeof parsed.mapIndex === "number" && parsed.storage) return parsed;
  } catch {
    // 无 checkpoint 视为全新开跑
  }
  return null;
}
function clearCheckpoint(runIndex) {
  try {
    nodeFs.unlinkSync(stateFile(runIndex));
  } catch {
    // 本就不存在时无需处理
  }
}
const SHOT_STAGES = new Set([1, 10, 20, 30, 40, 50, 60, 70, 75, 80, 90, 99, 100]);

function classForRun(runIndex) {
  return CLASS_SEQUENCE[runIndex % CLASS_SEQUENCE.length];
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function cubicPoint(startX, startY, control1X, control1Y, control2X, control2Y, endX, endY, t) {
  const inverse = 1 - t;
  return {
    x: inverse ** 3 * startX + 3 * inverse ** 2 * t * control1X + 3 * inverse * t ** 2 * control2X + t ** 3 * endX,
    y: inverse ** 3 * startY + 3 * inverse ** 2 * t * control1Y + 3 * inverse * t ** 2 * control2Y + t ** 3 * endY
  };
}

function distanceToPath(point, path) {
  if (!Array.isArray(path)) return Infinity;
  let best = Infinity;
  [
    [0, 2, 4, 6],
    [6, 8, 10, 12]
  ].forEach(([start, control1, control2, end]) => {
    if (path[end] === undefined) return;
    for (let step = 0; step <= 24; step += 1) {
      const sample = cubicPoint(
        path[start],
        path[start + 1],
        path[control1],
        path[control1 + 1],
        path[control2],
        path[control2 + 1],
        path[end],
        path[end + 1],
        step / 24
      );
      best = Math.min(best, Math.hypot(point.x - sample.x, point.y - sample.y));
    }
  });
  return best;
}

async function snapshot(page) {
  return page.evaluate(() => window.__ONEKNIFE_E2E__?.snapshot());
}

function expectedGrowth(clearedMaps) {
  if (clearedMaps <= 10) return { level: 1 + clearedMaps, exp: 0 };
  if (clearedMaps <= 30) return { level: 11 + Math.floor((clearedMaps - 10) / 2), exp: ((clearedMaps - 10) % 2) * 50 };
  if (clearedMaps <= 60) return { level: 21 + Math.floor((clearedMaps - 30) / 3), exp: Math.floor((((clearedMaps - 30) % 3) * 100) / 3) };
  return { level: 31 + Math.floor((clearedMaps - 60) / 4), exp: ((clearedMaps - 60) % 4) * 25 };
}

async function advance(page, milliseconds) {
  await page.clock.runFor(milliseconds);
}

async function canvasGeometry(page, worldPoint) {
  const snap = await snapshot(page);
  // 0.8.14 响应式改造后，换图瞬间画布会短暂隐藏/重建，boundingBox() 可能返回 null；
  // 等它重新可见再取几何（最多约 2 秒虚拟时间），仍不可见才判失败（stage_005 曾因此崩）。
  let rect = null;
  for (let attempt = 0; attempt < 20 && !rect; attempt += 1) {
    rect = await page.locator("#gameCanvas").boundingBox();
    if (!rect) await advance(page, 100);
  }
  if (!rect) throw new Error("gameCanvas 长时间不可见，无法换算点击坐标");
  const scale = Math.min(rect.width / 940, rect.height / 590);
  const halfW = rect.width / scale / 2;
  const halfH = rect.height / scale / 2;
  const cameraX = clamp(snap.player.x - halfW, 0, 2400 - halfW * 2);
  const cameraY = clamp(snap.player.y - halfH, 0, 1500 - halfH * 2);
  return { snap, rect, x: rect.x + (worldPoint.x - cameraX) * scale, y: rect.y + (worldPoint.y - cameraY) * scale };
}

async function moveEntityIntoView(page, entityId, expectedMap) {
  let lastGeometry = null;
  // 0.3.2：尝试次数由 30 提到 60，并支持斜向移动——角色中途倒下会复活到营地，
  // 需要重新走完全程；只按单轴走容易在复活后耗尽次数（stage_029 曾因此失败）。
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const snap = await snapshot(page);
    if (snap.currentMapId !== expectedMap) return false;
    const entity = snap.entities.find((item) => item.id === entityId && item.alive);
    if (!entity) return false;
    const geometry = await canvasGeometry(page, entity);
    lastGeometry = { player: snap.player, entity, rect: geometry.rect, screen: { x: geometry.x, y: geometry.y } };
    const margin = 35;
    if (
      Math.hypot(entity.x - snap.player.x, entity.y - snap.player.y) <= 280 &&
      geometry.x > geometry.rect.x + margin &&
      geometry.x < geometry.rect.x + geometry.rect.width - margin &&
      geometry.y > geometry.rect.y + margin &&
      geometry.y < geometry.rect.y + geometry.rect.height - margin
    )
      return true;
    const dx = entity.x - snap.player.x;
    const dy = entity.y - snap.player.y;
    const horizontalKey = dx < 0 ? "a" : "d";
    const verticalKey = dy < 0 ? "w" : "s";
    // 两个轴都需要走时同时按住，斜向移动可显著缩短接近时间。
    const horizontalNeeded = Math.abs(dx) > 24;
    const verticalNeeded = Math.abs(dy) > 24;
    if (horizontalNeeded) await page.keyboard.down(horizontalKey);
    if (verticalNeeded) await page.keyboard.down(verticalKey);
    await advance(page, 520);
    if (horizontalNeeded) await page.keyboard.up(horizontalKey);
    if (verticalNeeded) await page.keyboard.up(verticalKey);
  }
  throw new Error(`无法把目标 ${entityId} 移入视野：${JSON.stringify(lastGeometry)}`);
}

async function moveToPoint(page, point, expectedMap, radius = 54) {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const geometry = await canvasGeometry(page, point);
    if (geometry.snap.currentMapId !== expectedMap) return false;
    if (Math.hypot(point.x - geometry.snap.player.x, point.y - geometry.snap.player.y) <= radius) return true;
    const margin = 42;
    if (
      geometry.x < geometry.rect.x + margin ||
      geometry.x > geometry.rect.x + geometry.rect.width - margin ||
      geometry.y < geometry.rect.y + margin ||
      geometry.y > geometry.rect.y + geometry.rect.height - margin
    ) {
      const dx = point.x - geometry.snap.player.x;
      const dy = point.y - geometry.snap.player.y;
      const key = Math.abs(dx) > Math.abs(dy) * 0.45 ? (dx < 0 ? "a" : "d") : dy < 0 ? "w" : "s";
      await page.keyboard.down(key);
      await advance(page, 720);
      await page.keyboard.up(key);
      continue;
    }
    await page.mouse.click(geometry.x, geometry.y);
    const distance = Math.hypot(point.x - geometry.snap.player.x, point.y - geometry.snap.player.y);
    await advance(page, Math.max(420, Math.min(1800, (distance / 190) * 1000 + 240)));
  }
  return false;
}

async function returnToMap(page, mapId) {
  for (let guard = 0; guard < 5; guard += 1) {
    const snap = await snapshot(page);
    if (snap.currentMapId === mapId) return;
    if (MAP_ORDER.indexOf(snap.currentMapId) > MAP_ORDER.indexOf(mapId)) throw new Error(`角色被送到目标地图之后：${snap.currentMapId}`);
    await page.keyboard.press("t");
    await advance(page, 200);
  }
  throw new Error(`死亡后无法返回 ${mapId}`);
}

async function defeatEntity(page, entityId, mapId) {
  const isBoss = entityId.startsWith("boss-");
  const observedPhases = new Set();
  let hazardObserved = false;
  const assertBossMechanics = () => {
    if (!isBoss) return;
    const expectedPhases = MAP_BOSS_PHASES[mapId];
    const missingPhases = Array.from({ length: expectedPhases }, (_, index) => index + 1).filter((phase) => !observedPhases.has(phase));
    if (missingPhases.length)
      throw new Error(`${mapId} Boss 未经历阶段 ${missingPhases.join(",")}；已观察 ${[...observedPhases].join(",")}`);
    if (expectedPhases >= 2 && !hazardObserved) throw new Error(`${mapId} Boss 未生成危险技能`);
  };
  for (let guard = 0; guard < 1400; guard += 1) {
    let snap = await snapshot(page);
    if (snap.currentMapId !== mapId) {
      await returnToMap(page, mapId);
      continue;
    }
    const entity = snap.entities.find((item) => item.id === entityId);
    if (entity?.boss && entity.alive) observedPhases.add(entity.phase);
    if (snap.hazardsSpawned > 0) hazardObserved = true;
    if (isBoss && guard % 100 === 0)
      process.stdout.write(
        `FIGHT ${entityId} guard=${guard} hp=${entity ? Math.ceil(entity.hp) : "gone"} player=${Math.ceil(snap.player.hp)} poison=${snap.player.poison} pos=${Math.round(snap.player.x)},${Math.round(snap.player.y)}\n`
      );
    if (!entity || !entity.alive) {
      if (isBoss && !snap.progress[mapId]?.bossDefeated) {
        await advance(page, 1000);
        continue;
      }
      assertBossMechanics();
      return;
    }
    const movedIntoView = await moveEntityIntoView(page, entityId, mapId);
    if (!movedIntoView) continue;
    snap = await snapshot(page);
    if (snap.currentMapId !== mapId) continue;
    const current = snap.entities.find((item) => item.id === entityId && item.alive);
    if (!current) {
      if (isBoss && !snap.progress[mapId]?.bossDefeated) continue;
      assertBossMechanics();
      return;
    }
    const safePoint = SAFE_POINTS[mapId];
    const nearSafePoint = Math.hypot(snap.player.x - safePoint.x, snap.player.y - safePoint.y) <= 54;
    const maxHp = BASE_HP[snap.classId] + snap.player.level * 18;
    const needsRecovery = FAST_RUN
      ? snap.player.poison >= 4 || snap.player.hp < maxHp * 0.45
      : snap.player.poison >= 2 || snap.player.hp < maxHp * 0.85;
    if (current.boss && !nearSafePoint && needsRecovery) {
      const reachedSanctuary = await moveToPoint(page, safePoint, mapId);
      if (reachedSanctuary) {
        await advance(page, 1800);
        continue;
      }
    }
    const geometry = await canvasGeometry(page, current);
    await page.mouse.click(geometry.x, geometry.y);
    if (current.boss) {
      const bossActions = ["x", "1", "2", "4", "r"];
      await page.keyboard.press(bossActions[guard % bossActions.length]);
    } else await page.keyboard.press("x");
    const baseHp = { warrior: 350, mage: 90, taoist: 280 }[snap.classId] || 280;
    if (current.boss && guard % 12 === 0 && snap.player.hp < baseHp + snap.player.level * 18 * 0.75) await page.keyboard.press("q");
    await page.keyboard.press("f");
    const attackRange = { warrior: 70, mage: 220, taoist: 185 }[snap.classId] || 160;
    const inAttackRange = Math.hypot(current.x - snap.player.x, current.y - snap.player.y) <= attackRange + 18;
    if (current.boss && inAttackRange && !FAST_RUN) {
      const dx = current.x - snap.player.x;
      const dy = current.y - snap.player.y;
      const key = Math.abs(dx) > Math.abs(dy) * 0.45 ? (dx < 0 ? "a" : "d") : dy < 0 ? "w" : "s";
      await page.keyboard.down(key);
      await advance(page, 620);
      await page.keyboard.up(key);
    } else await advance(page, current.boss ? 420 : 650);
  }
  throw new Error(`击败 ${entityId} 超时：${JSON.stringify(await snapshot(page))}`);
}

async function clearMap(page, mapId) {
  process.stdout.write(`START ${mapId}\n`);
  await returnToMap(page, mapId);
  let snap = await snapshot(page);
  const deathsBefore = snap.player.deaths || 0;
  if (process.env.ONEKNIFE_CLAIM_BRANCH === "1") {
    const cache = RESOURCE_POINTS[mapId];
    if (cache?.route === "branch" && !snap.progress[mapId]?.resourceClaimed) {
      if (!(await moveToPoint(page, cache, mapId, 48))) throw new Error("无法抵达 " + mapId + " 支路秘藏补给箱");
      const goldBefore = snap.player.gold;
      await page.keyboard.press("f");
      await advance(page, 160);
      snap = await snapshot(page);
      if (!snap.progress[mapId]?.resourceClaimed || snap.player.gold <= goldBefore) throw new Error("支路秘藏未完成领取：" + mapId);
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("oneknife999-prototype-save-v4") || "null"));
      if (!saved?.mapProgress?.[mapId]?.resourceClaimed) throw new Error("支路秘藏领取未自动保存：" + mapId);
      process.stdout.write(`BRANCH ${mapId} CLAIMED+SAVED\n`);
    }
  }
  if (process.env.ONEKNIFE_ACTIVATE_SITES === "1" && !snap.progress[mapId]?.siteClaimed) {
    const site = SITE_POINTS[mapId];
    if (!site || !(await moveToPoint(page, site, mapId, 48))) throw new Error("无法抵达 " + mapId + " 场景交互节点");
    await page.keyboard.press("f");
    await advance(page, 160);
    snap = await snapshot(page);
    if (!snap.progress[mapId]?.siteClaimed) throw new Error("场景交互节点未激活：" + mapId);
  }
  while ((snap.progress[mapId]?.kills || 0) < MAP_NEEDS[mapId]) {
    const target = snap.entities.find((entity) => entity.alive && !entity.boss);
    if (!target) {
      await advance(page, 12000);
      snap = await snapshot(page);
      continue;
    }
    await defeatEntity(page, target.id, mapId);
    snap = await snapshot(page);
  }
  const boss = snap.entities.find((entity) => entity.alive && entity.boss);
  process.stdout.write(
    `BOSS ${mapId} hp=${boss ? Math.ceil(boss.hp) : "gone"} lv=${snap.player.level} hpPlayer=${Math.ceil(snap.player.hp)} poison=${snap.player.poison}\n`
  );
  if (snap.progress[mapId]?.bossDefeated || !boss) throw new Error(`${mapId} Boss 在清怪阶段被提前击杀`);
  await defeatEntity(page, boss.id, mapId);
  snap = await snapshot(page);
  if (!snap.progress[mapId]?.completed) throw new Error(`${mapId} 未进入完成状态：${JSON.stringify(snap)}`);
  // 死亡次数守卫：快进模式下正常每关死亡 0-3 次；怪物攻击被改坏时会爆炸式增长。
  const deathsAfter = snap.player.deaths || 0;
  if (deathsAfter - deathsBefore > 30) throw new Error(`${mapId} 单关死亡 ${deathsAfter - deathsBefore} 次，难度数值异常`);
}

async function assertAutoSaveCheckpoint(page, mapId) {
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("oneknife999-prototype-save-v4") || "null"));
  if (!saved?.mapProgress?.[mapId]?.completed) throw new Error(`${mapId} 通关后未自动保存：${JSON.stringify(saved?.mapProgress?.[mapId])}`);
  await page.reload({ waitUntil: "domcontentloaded" });
  await advance(page, 200);
  const restored = await snapshot(page);
  if (restored?.currentMapId !== mapId || !restored.progress?.[mapId]?.completed)
    throw new Error(`${mapId} 刷新后未恢复通关进度：${JSON.stringify(restored)}`);
  const clearedMaps = MAP_ORDER.indexOf(mapId) + 1;
  const expected = expectedGrowth(clearedMaps);
  // 0.3.2 起击杀可升级，允许领先主线曲线 1 级（上限 41）；经验仍必须与主线对齐，防止经验条与等级脱节。
  const allowedLevels = [expected.level, Math.min(41, expected.level + 1)];
  if (!allowedLevels.includes(restored.player.level) || restored.player.exp !== expected.exp || restored.player.nextExp !== 100)
    throw new Error(
      `${mapId} 成长节奏错误：期望等级 ${allowedLevels.join("/")}、经验 ${expected.exp}，实际 ${JSON.stringify(restored.player)}`
    );
  // 经济与接口契约：gold/marks 必须随进度累积，snapshot 必须暴露资产字段（否则跨刷新清零无从发现）。
  if (typeof restored.player.gold !== "number" || typeof restored.player.marks !== "number" || typeof restored.player.deaths !== "number")
    throw new Error(`${mapId} snapshot 缺少经济/死亡字段（E2E 接口契约）：${JSON.stringify(restored.player)}`);
  if (restored.player.gold < clearedMaps * 80) throw new Error(`${mapId} 刷新后金币异常偏低：${restored.player.gold}`);
  if (restored.player.marks < clearedMaps * 40) throw new Error(`${mapId} 刷新后首领印记异常偏低：${restored.player.marks}`);
  if (typeof restored.inventoryCount !== "number" || typeof restored.equipmentIds?.weapon === "undefined")
    throw new Error(`${mapId} snapshot 缺少背包/装备字段（E2E 接口契约）：${JSON.stringify(restored)}`);
  if (!saved.player || saved.player.gold < clearedMaps * 80 || saved.player.marks < clearedMaps * 40)
    throw new Error(`${mapId} 存档中经济资产未落盘：gold=${saved.player?.gold} marks=${saved.player?.marks}`);
  process.stdout.write(
    `CHECKPOINT ${String(clearedMaps).padStart(3, "0")}/100 ${mapId} Lv.${restored.player.level} ${restored.player.exp}/100 gold=${restored.player.gold} marks=${restored.player.marks} deaths=${restored.player.deaths} SAVED+RESTORED\n`
  );
  if (process.env.ONEKNIFE_SHOTS === "1" && SHOT_STAGES.has(clearedMaps)) {
    await page.screenshot({ path: `/data/home/shots/e2e-stage-${String(clearedMaps).padStart(3, "0")}.webp`, fullPage: true });
    process.stdout.write(`SHOT stage-${clearedMaps}\n`);
  }
}

async function runJourney(browser, runIndex) {
  const classId = classForRun(runIndex);
  const checkpoint = RESUME ? readCheckpoint(runIndex) : null;
  // 恢复起点不信任 checkpoint 里的 mapIndex（过图不立即落盘，hint 可能比实际快一关），
  // 一律以存档快照的 currentMapId + completed 标志推导。
  let startMapIndex = 0;
  let context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...(checkpoint ? { storageState: checkpoint.storage } : {})
  });
  let page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => dialog.accept());
  await page.clock.install({ time: new Date("2026-08-10T12:00:00Z") });
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  const catalog = await page.evaluate(() => window.__ONEKNIFE_E2E__?.catalog());
  if (!Array.isArray(catalog) || catalog.length !== 100) throw new Error(`地图目录数量错误：${catalog?.length}`);
  if (new Set(catalog.map((entry) => entry.id)).size !== 100) throw new Error("地图 ID 不唯一");
  if (new Set(catalog.map((entry) => entry.layoutId)).size !== 100) throw new Error("地图布局签名不唯一");
  if (new Set(catalog.map((entry) => entry.layoutSignature)).size !== 100) throw new Error("地图实际构图重复");
  if (
    new Set(catalog.slice(4).map((entry) => entry.siteArchetype)).size !== 10 ||
    new Set(catalog.slice(4).map((entry) => entry.sitePoint?.effect)).size !== 10 ||
    catalog.some((entry) => !entry.siteDetail)
  )
    throw new Error("地图场所母题或交互效果缺失");
  if (
    catalog
      .slice(4)
      .some((entry) =>
        entry.monsterProfiles.some(
          (monster) =>
            !monster.intro || !Array.isArray(monster.skills) || monster.skills.length < 2 || monster.intro.includes("游荡在当前区域")
        )
      )
  )
    throw new Error("后期普通怪资料缺失");
  if (
    catalog.some(
      (entry) =>
        !Array.isArray(entry.tacticalPoints) ||
        entry.tacticalPoints.length !== 3 ||
        entry.tacticalPoints.filter((point) => point.kind === "rest").length !== 1 ||
        entry.tacticalPoints.filter((point) => point.kind === "resource").length !== 1 ||
        entry.tacticalPoints.filter((point) => point.kind === "site").length !== 1 ||
        entry.tacticalPoints.some((point) => !point.name || !point.detail || point.radius < 50) ||
        !entry.sitePoint?.effect
    )
  )
    throw new Error("地图战术节点缺失或字段不完整");
  for (const entry of catalog) {
    const tacticalPoints = entry.tacticalPoints;
    const distanceTo = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    for (let index = 0; index < tacticalPoints.length; index += 1) {
      for (let otherIndex = index + 1; otherIndex < tacticalPoints.length; otherIndex += 1) {
        const a = tacticalPoints[index];
        const b = tacticalPoints[otherIndex];
        if (distanceTo(a, b) < a.radius + b.radius + 18) throw new Error(`地图节点交互范围重叠：${entry.id}/${a.kind}/${b.kind}`);
      }
    }
    if (!entry.bossPoint || !Array.isArray(entry.monsterSpawns)) throw new Error(`地图几何目录缺失：${entry.id}`);
    if (
      !Array.isArray(entry.encounterBands) ||
      entry.encounterBands.length < 3 ||
      entry.encounterBands.some(
        (band) =>
          !band.id || !band.label || !Number.isFinite(band.from) || !Number.isFinite(band.to) || band.from >= band.to || band.count < 1
      )
    )
      throw new Error(`地图战斗分段缺失：${entry.id}/${JSON.stringify(entry.encounterBands)}`);
    const routeCounts = entry.monsterSpawns.reduce((counts, spawn) => {
      counts[spawn.route] = (counts[spawn.route] || 0) + 1;
      return counts;
    }, {});
    if (!routeCounts.main || routeCounts.main < 8) throw new Error(`主路战斗营位不足：${entry.id}/${JSON.stringify(routeCounts)}`);
    if ((entry.road === "fork" || entry.road === "radial") && (!routeCounts.branch || routeCounts.branch < 4))
      throw new Error(`支路守卫营位不足：${entry.id}/${JSON.stringify(routeCounts)}`);
    for (const point of tacticalPoints) {
      if (distanceTo(point, entry.bossPoint) < point.radius + entry.bossPoint.radius + 100)
        throw new Error(`节点过近首领战区：${entry.id}/${point.kind}`);
      if (entry.monsterSpawns.some((spawn) => distanceTo(point, spawn) < point.radius + 82))
        throw new Error(`节点过近怪物刷新点：${entry.id}/${point.kind}`);
      if (
        entry.specialRect &&
        point.x >= entry.specialRect.x - 78 &&
        point.x <= entry.specialRect.x + entry.specialRect.w + 78 &&
        point.y >= entry.specialRect.y - 78 &&
        point.y <= entry.specialRect.y + entry.specialRect.h + 78
      )
        throw new Error(`节点落入首领特殊战区：${entry.id}/${point.kind}`);
    }
    if (entry.stageNumber > 4 && entry.specialRect) {
      const inBossZone = (point, padding = 30) =>
        point.x >= entry.specialRect.x - padding &&
        point.x <= entry.specialRect.x + entry.specialRect.w + padding &&
        point.y >= entry.specialRect.y - padding &&
        point.y <= entry.specialRect.y + entry.specialRect.h + padding;
      if (entry.monsterSpawns.some((spawn) => inBossZone(spawn, 30))) throw new Error(`普通怪刷新点侵入首领战区：${entry.id}`);
    }
  }
  const roadRules = { direct: { pathCount: 1 }, fork: { pathCount: 2 }, zigzag: { pathCount: 1, minTurns: 2 }, radial: { pathCount: 2 } };
  for (const entry of catalog.slice(4)) {
    const expected = roadRules[entry.road];
    if (!expected || entry.pathCount !== expected.pathCount || (expected.minTurns && entry.pathTurnCount < expected.minTurns))
      throw new Error(`地图道路几何不符合 ${entry.id}：${JSON.stringify(entry)}`);
    if (
      !entry.routePlan ||
      entry.routePlan.type !== entry.road ||
      !Number.isFinite(entry.routePlan.mainLength) ||
      entry.routePlan.mainLength < 500 ||
      !Number.isFinite(entry.routePlan.bossEntryBuffer) ||
      entry.routePlan.bossEntryBuffer < 100
    )
      throw new Error(`地图路线计划缺失或首领入口过近：${entry.id}/${JSON.stringify(entry.routePlan)}`);
    if (
      !Array.isArray(entry.pathLengths) ||
      entry.pathLengths.length !== entry.pathCount ||
      entry.pathLengths.some((length) => !Number.isFinite(length) || length < 500)
    )
      throw new Error(`地图道路长度未形成可玩路线：${entry.id}/${JSON.stringify(entry.pathLengths)}`);
    const chapterEnd = entry.stageNumber % 10 === 0;
    if (chapterEnd && (entry.specialRect?.tier !== "chapter" || entry.specialRect.w < 600 || entry.specialRect.h < 500))
      throw new Error(`章末地图没有扩大决战战区：${entry.id}`);
    if (!chapterEnd && entry.specialRect?.tier !== "standard") throw new Error(`普通地图错误标记章末战区：${entry.id}`);
    if (entry.road === "fork" || entry.road === "radial") {
      const branchReward = entry.tacticalPoints.find((point) => point.kind === "resource" && point.route === "branch");
      if (!branchReward || !entry.branchPath || distanceToPath(branchReward, entry.branchPath) > 138)
        throw new Error(`地图支路没有可获得的路线收益：${entry.id}`);
      if (
        !entry.routePlan.branchEntry ||
        entry.routePlan.branchLength < 500 ||
        entry.routePlan.branchLength <= entry.routePlan.mainLength * 0.28
      )
        throw new Error(`地图支路长度或入口不可辨认：${entry.id}/${JSON.stringify(entry.routePlan)}`);
    } else if (entry.tacticalPoints.some((point) => point.route === "branch")) throw new Error(`非分支地图错误标记支路收益：${entry.id}`);
  }
  if (new Set(catalog.map((entry) => entry.storyBeat)).size !== 100 || catalog.some((entry) => !entry.storyObjective))
    throw new Error("百图剧情节点缺失或重复");
  MAP_ORDER = catalog.map((entry) => entry.id);
  MAP_NEEDS = Object.fromEntries(catalog.map((entry) => [entry.id, entry.need]));
  SAFE_POINTS = Object.fromEntries(catalog.map((entry) => [entry.id, entry.safePoint]));
  SITE_POINTS = Object.fromEntries(catalog.map((entry) => [entry.id, entry.sitePoint]));
  RESOURCE_POINTS = Object.fromEntries(catalog.map((entry) => [entry.id, entry.tacticalPoints.find((point) => point.kind === "resource")]));
  MAP_BOSS_PHASES = Object.fromEntries(catalog.map((entry) => [entry.id, entry.bossPhases]));
  // 断点续跑时跳过选职业与首图预检（秘藏补给箱/场景节点/出口拦截），直接从 checkpoint 关卡继续。
  if (!checkpoint) {
    await page.locator(`[data-class="${classId}"]`).click();
    await advance(page, 200);
    const dynamicsText = await page.locator("#mapDynamics").textContent();
    if (!dynamicsText.includes("首领入口缓冲") || !dynamicsText.includes("主路"))
      throw new Error(`地图路线 HUD 未显示可读摘要：${dynamicsText}`);

    const firstMap = catalog.find((entry) => entry.id === MAP_ORDER[0]);
    const cache = firstMap.tacticalPoints.find((point) => point.kind === "resource");
    if (!(await moveToPoint(page, cache, MAP_ORDER[0], 48))) throw new Error("无法抵达首张地图秘藏补给箱");
    await page.keyboard.press("f");
    await advance(page, 160);
    const cacheSnapshot = await snapshot(page);
    if (!cacheSnapshot.progress[MAP_ORDER[0]]?.resourceClaimed)
      throw new Error(`秘藏补给箱未完成一次性搜索：${JSON.stringify(cacheSnapshot)}`);
    const cacheSave = await page.evaluate(() => JSON.parse(localStorage.getItem("oneknife999-prototype-save-v4") || "null"));
    if (!cacheSave?.mapProgress?.[MAP_ORDER[0]]?.resourceClaimed) throw new Error("秘藏搜索结果未自动保存");
    const site = firstMap.tacticalPoints.find((point) => point.kind === "site");
    if (!(await moveToPoint(page, site, MAP_ORDER[0], 48))) throw new Error("无法抵达首张地图场景交互节点");
    await page.keyboard.press("f");
    await advance(page, 160);
    const siteSnapshot = await snapshot(page);
    if (!siteSnapshot.progress[MAP_ORDER[0]]?.siteClaimed || !siteSnapshot.logs.some((message) => message.includes("已激活")))
      throw new Error("场景交互节点未生效：" + JSON.stringify(siteSnapshot));
    const siteSave = await page.evaluate(() => JSON.parse(localStorage.getItem("oneknife999-prototype-save-v4") || "null"));
    if (!siteSave?.mapProgress?.[MAP_ORDER[0]]?.siteClaimed) throw new Error("场景交互节点未自动保存");
    const claimedCharge = siteSnapshot.player.charge;
    await page.keyboard.press("f");
    await advance(page, 160);
    const repeatedSiteSnapshot = await snapshot(page);
    if (
      repeatedSiteSnapshot.player.charge !== claimedCharge ||
      !repeatedSiteSnapshot.logs.some((message) => message.includes("已经激活过"))
    )
      throw new Error("重复激活场景节点发生重复结算：" + JSON.stringify(repeatedSiteSnapshot));

    await page.keyboard.press("t");
    await advance(page, 200);
    if ((await snapshot(page)).currentMapId !== "ash_outskirts") throw new Error("未通关时前进出口未被拦截");
  }
  if (checkpoint) {
    const resumed = await snapshot(page);
    if (!resumed) throw new Error("断点恢复失败：无游戏状态（存档可能已损坏）");
    let resumeIdx = MAP_ORDER.indexOf(resumed.currentMapId);
    if (resumeIdx < 0) throw new Error(`断点存档指向未知地图：${resumed.currentMapId}`);
    if (resumed.progress?.[resumed.currentMapId]?.completed && resumeIdx < MAP_ORDER.length - 1) {
      // 落在「已通关、尚未过图」的地图：先走到下一图再进循环
      await page.keyboard.press("t");
      await advance(page, 150);
      const confirmVisible = await page.evaluate(() => !document.querySelector("#travelConfirm").classList.contains("hidden"));
      if (confirmVisible) {
        await page.locator("[data-travel-ok]").click();
        await advance(page, 200);
      } else {
        await advance(page, 100);
      }
      const after = await snapshot(page);
      const nextIdx = MAP_ORDER.indexOf(after.currentMapId);
      if (nextIdx !== resumeIdx + 1) throw new Error(`断点过图失败：${resumed.currentMapId} -> ${after.currentMapId}`);
      resumeIdx = nextIdx;
    }
    startMapIndex = resumeIdx;
    process.stdout.write(`RESUME at stage ${startMapIndex + 1}/100 (${MAP_ORDER[startMapIndex]})\n`);
  }

  const stageStats = [];
  for (let mapIndex = 0; mapIndex < MAP_ORDER.length; mapIndex += 1) {
    const mapId = MAP_ORDER[mapIndex];
    if (mapIndex < startMapIndex) continue;
    await clearMap(page, mapId);
    // 0.8.8：在 checkpoint 触发整页 reload 之前读取时间线，否则页面重载会把事件缓冲清空。
    const stageEvents = await page.evaluate(() => (window.__ONEKNIFE_E2E__?.timeline ? window.__ONEKNIFE_E2E__.timeline(400) : []));
    const needNow = await page.evaluate((id) => window.__ONEKNIFE_E2E__.snapshot()?.progress[id]?.need || 0, mapId);
    await assertAutoSaveCheckpoint(page, mapId);
    const stat = {
      stage: mapIndex + 1,
      map: mapId,
      events: stageEvents.length,
      kills: stageEvents.filter((entry) => /被击败|首领击破/.test(entry.text)).length,
      loot: stageEvents.filter((entry) => /掉落|拾取/.test(entry.text)).length,
      deaths: stageEvents.filter((entry) => /倒下|安全营地复活/.test(entry.text)).length,
      saves: stageEvents.filter((entry) => /保存/.test(entry.text)).length
    };
    stageStats.push(stat);
    if (stat.stage % 10 === 0) process.stdout.write(`TIMELINE ${JSON.stringify(stat)}\n`);
    if (!stat.saves) process.stdout.write(`WARN stage ${stat.stage} 缺少保存事件\n`);
    if (stat.kills < needNow + 1) process.stdout.write(`WARN stage ${stat.stage} 击杀事件不足：${stat.kills}/${needNow + 1}\n`);

    // 每 25 关重建 context（保留 storageState），规避 Chromium 长时间虚拟时钟快进后的 renderer 崩溃。
    if ((mapIndex + 1) % 25 === 0 && mapIndex < MAP_ORDER.length - 1) {
      const storage = await context.storageState();
      await context.close();
      context = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: storage });
      page = await context.newPage();
      await page.clock.install({ time: new Date("2026-08-10T12:00:00Z") });
      await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
      await advance(page, 200);
      process.stdout.write(`ROTATE after stage ${mapIndex + 1}\n`);
    }
    if (mapIndex < MAP_ORDER.length - 1) {
      await page.keyboard.press("t");
      await advance(page, 150);
      // 0.2.5：低等级进高压图改为游戏内确认弹层（替代 window.confirm），出现时确认进入。
      const confirmVisible = await page.evaluate(() => !document.querySelector("#travelConfirm").classList.contains("hidden"));
      if (confirmVisible) {
        await page.locator("[data-travel-ok]").click();
        await advance(page, 200);
      } else {
        await advance(page, 100);
      }
      const next = await snapshot(page);
      if (next.currentMapId !== MAP_ORDER[mapIndex + 1]) throw new Error(`${mapId} 通关后未进入下一地图`);
      // 进入下一关已确认（存档 currentMapId 已指向下一图），此处落盘断点；进程被杀后可从此继续。
      writeCheckpoint(runIndex, mapIndex + 1, await context.storageState(), { stage: mapIndex + 1, classId });
    }
  }

  const title = await page.locator("#mapObjectiveTitle").textContent();
  const state = await page.locator("#mapObjectiveState").textContent();
  const finalSnap = await snapshot(page);
  if (title !== "百图征途已通关" || state !== "全部完成") throw new Error(`最终结算文案错误：${state}/${title}`);
  if (finalSnap.player.level !== 41 || finalSnap.stageNumber !== 100) throw new Error(`最终成长错误：${JSON.stringify(finalSnap)}`);
  if (errors.length) throw new Error(`页面异常：${errors.join(" | ")}`);
  clearCheckpoint(runIndex);
  process.stdout.write(`STAGE STATS ${JSON.stringify(stageStats)}\n`);
  await context.close();
  return { run: runIndex + 1, classId, level: finalSnap.player.level, maps: MAP_ORDER.length, result: "PASS" };
}

async function assertLegacyMigration(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.clock.install({ time: new Date("2026-08-10T12:00:00Z") });
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    localStorage.removeItem("oneknife999-prototype-save-v4");
    localStorage.setItem(
      "oneknife999-prototype-save-v2",
      JSON.stringify({
        classId: "warrior",
        currentMapId: "red_sand_desert",
        player: { x: 180, y: 1120, level: 16, exp: 0, nextExp: 500, gold: 999, marks: 100, potion: 8 },
        inventory: [],
        equipment: {},
        mapProgress: {
          ash_outskirts: { kills: 8, bossDefeated: true, completed: true, rewardClaimed: true },
          pine_forest: { kills: 10, bossDefeated: true, completed: true, rewardClaimed: true },
          black_rock_mine: { kills: 10, bossDefeated: true, completed: true, rewardClaimed: true },
          red_sand_desert: { kills: 10, bossDefeated: true, completed: true, rewardClaimed: true }
        }
      })
    );
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await advance(page, 200);
  const snap = await snapshot(page);
  const stored = await page.evaluate(() => ({
    v2: localStorage.getItem("oneknife999-prototype-save-v2"),
    v4: JSON.parse(localStorage.getItem("oneknife999-prototype-save-v4") || "null")
  }));
  if (snap?.currentMapId !== "red_sand_desert" || snap.player.level !== 16 || !snap.progress.red_sand_desert?.completed)
    throw new Error(`v2 迁移状态错误：${JSON.stringify(snap)}`);
  if (!stored.v2 || stored.v4?.saveVersion !== 4 || stored.v4?.player?.migrationLevelFloor !== 16)
    throw new Error(`v2 迁移存储错误：${JSON.stringify(stored)}`);
  process.stdout.write("MIGRATION v2->v4 SAVED+RESTORED\n");
  // 0.11.183：重置改为两段式确认——第一次只进确认态，第二次才清档，所以这里点两下。
  await page.locator("#resetBtn").click();
  await page.locator("#resetBtn").click();
  const resetStorage = await page.evaluate(() => ({
    v2: localStorage.getItem("oneknife999-prototype-save-v2"),
    v3: localStorage.getItem("oneknife999-prototype-save-v3"),
    v4: localStorage.getItem("oneknife999-prototype-save-v4")
  }));
  if (resetStorage.v2 || resetStorage.v3 || resetStorage.v4) throw new Error(`重置后旧存档仍存在：${JSON.stringify(resetStorage)}`);
  await page.reload({ waitUntil: "domcontentloaded" });
  await advance(page, 200);
  if (await snapshot(page)) throw new Error(`重置后刷新不应自动恢复存档：${JSON.stringify(await snapshot(page))}`);
  process.stdout.write("RESET v2+v3+v4 CLEARED+RESTORED\n");
  await context.close();
}

async function assertAssetAutosave(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.clock.install({ time: new Date("2026-08-10T12:00:00Z") });
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    localStorage.clear();
    // v4 存档：12 装备槽位 + 技能点 / 技能等级 / 罪恶值字段。
    const equipment = {
      weapon: null,
      helmet: null,
      neck: null,
      armor: null,
      braceletL: null,
      braceletR: null,
      ringL: null,
      ringR: null,
      belt: null,
      boots: null,
      medal: null,
      talisman: null
    };
    localStorage.setItem(
      "oneknife999-prototype-save-v4",
      JSON.stringify({
        saveVersion: 4,
        classId: "warrior",
        currentMapId: "ash_outskirts",
        player: {
          x: 480,
          y: 780,
          level: 1,
          exp: 0,
          nextExp: 100,
          gold: 40,
          marks: 0,
          potion: 3,
          equipment,
          skillPoints: 0,
          skillLevels: [0, 0, 0, 0],
          sin: 0
        },
        inventory: [
          {
            id: "asset-test-weapon",
            name: "测试矿刃",
            slot: "weapon",
            quality: "blue",
            glyph: "刃",
            power: 12,
            value: 20,
            color: "#78b6ec",
            desc: "资产保存回归"
          }
        ],
        equipment,
        mapProgress: {}
      })
    );
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await advance(page, 200);
  // 背包每帧会随角色状态重绘，使用当前 DOM 节点触发真实 click 事件，
  // 避免 Playwright 在 actionability 检查期间拿到已被下一帧替换的节点。
  await page.evaluate(() => {
    const item = document.querySelector('#inventoryGrid [data-item-index="0"]');
    if (!item) throw new Error("装备测试物品未渲染");
    item.click();
  });
  await advance(page, 100);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("oneknife999-prototype-save-v4") || "null"));
  if (saved?.player?.equipment?.weapon?.id !== "asset-test-weapon" || saved.inventory?.length !== 0)
    throw new Error(`装备变更未自动保存：${JSON.stringify(saved)}`);
  process.stdout.write("ASSET EQUIP SAVED+RESTORED\n");
  await context.close();
}

// 损坏存档必须安全回退到职业选择（回到新档），而不是白屏或半恢复。
async function assertCorruptedSaveFallback(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const consoleWarnings = [];
  page.on("console", (message) => {
    if (message.type() === "warning") consoleWarnings.push(message.text());
  });
  await page.clock.install({ time: new Date("2026-08-10T12:00:00Z") });
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("oneknife999-prototype-save-v4", '{"saveVersion":4,"classId":"warrior","currentMapId":"ash_outki');
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await advance(page, 200);
  const snap = await snapshot(page);
  if (snap) throw new Error(`损坏存档不应恢复出游戏状态：${JSON.stringify(snap)}`);
  const modalVisible = await page.evaluate(() => !document.querySelector("#classModal").classList.contains("hidden"));
  if (!modalVisible) throw new Error("损坏存档后未回退到职业选择弹窗");
  // 0.8.15 起告警走结构化 logger（e2e 模式不镜像 console.warn），改从日志缓冲断言；
  // 无 logger 的旧时代回退 console.warn，两个时代都能跑。
  const logged = await page.evaluate(() => window.__ONEKNIFE_E2E__?.logs?.({ limit: 200 }) || []);
  const loggedTexts = logged.map((entry) => `${entry.category}:${entry.event}:${entry.message || ""}`);
  const warnTexts = consoleWarnings.concat(loggedTexts);
  if (!warnTexts.some((text) => /存档(解析|读取)失败|read(Failed|Rejected)/.test(text)))
    throw new Error(`损坏存档应留下诊断日志：${JSON.stringify({ consoleWarnings, logged: loggedTexts.slice(0, 5) })}`);
  process.stdout.write("CORRUPT SAVE FALLBACK WARN+MODAL PASS\n");
  await context.close();
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const results = [];
  try {
    if (!RESUME) {
      await assertLegacyMigration(browser);
      await assertAssetAutosave(browser);
      await assertCorruptedSaveFallback(browser);
    } else {
      process.stdout.write("RESUME mode：跳过迁移/资产/损坏存档预检\n");
    }
    for (let offset = 0; offset < TOTAL_RUNS; offset += CONCURRENCY) {
      const batch = Array.from({ length: Math.min(CONCURRENCY, TOTAL_RUNS - offset) }, (_, index) => runJourney(browser, offset + index));
      const batchResults = await Promise.all(batch);
      results.push(...batchResults);
      for (const result of batchResults)
        process.stdout.write(`RUN ${result.run}/${TOTAL_RUNS} ${result.classId} Lv.${result.level}: ${result.result}\n`);
    }
    process.stdout.write(`ALL ${results.length}/${TOTAL_RUNS} JOURNEYS PASSED\n`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
