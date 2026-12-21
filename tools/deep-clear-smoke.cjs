// 深层地图「真能打通」冒烟（0.11.167）。
//
// 为什么需要：`smoke:maps` 只证明 100 张图「能进、有怪、有首领、有任务文案」，`smoke:boss` 只打到第二张图。
// 深层图从来没验过「清怪 → 打完首领 → 任务进入步骤 3 → 走出口换到下一张图 → 通关状态存盘」这条完整链路。
// 地图数据改一个 need / boss / next 就可能让某张深层图永远打不通，而现有用例全绿。
//
// 口径：用 E2E 桥 `strike()` 直接结算伤害（小时级真人清怪太慢），但清怪 / 首领 / 通关判定 / 奖励 /
// 换图 / 存盘都是真实游戏逻辑，不走测试注入。
//
// 跑法：
//   npm run smoke:deep                                  # 默认 3 张：stage_022 / stage_085 / stage_100
//   ONEKNIFE_DEEP_MAPS=stage_022 npm run smoke:deep     # 指定图
//   ONEKNIFE_URL=... npm run smoke:deep                 # 换站点（线上无 E2E 桥，会直接判红）
//   --no-travel                                         # 只验通关，不验走出口换图
//   --json                                              # 末尾输出机读摘要
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("../tests/game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const DEFAULT_MAPS = "stage_022,stage_085,stage_100";
const TIMEOUT_MS = Number(process.env.ONEKNIFE_DEEP_TIMEOUT_MS || 180000);
const argv = process.argv.slice(2);
const wantJson = argv.includes("--json");
const skipTravel = argv.includes("--no-travel");

const readState = (page) => page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot());
const objectiveText = (page) =>
  page.evaluate(() => (document.querySelector(".map-objective")?.innerText || "").replace(/\s+/g, " ").trim());

// 清掉场上所有普通怪，直到任务计数达到 need。每次结算后重新读快照，避免 id 失效。
async function clearMonsters(page, mapId, need, deadline) {
  let kills = 0;
  while (Date.now() < deadline) {
    const snap = await readState(page);
    const progress = snap.progress?.[mapId];
    kills = progress?.kills || 0;
    if (kills >= need) return kills;
    const targets = snap.entities.filter((entity) => entity.alive && !entity.boss && !entity.npc);
    if (!targets.length) {
      // 场上没怪但计数没到 —— 等一帧看是否还有刷怪逻辑在补。
      await page.waitForTimeout(120);
      continue;
    }
    for (const target of targets) {
      await page.evaluate((id) => window.__ONEKNIFE_E2E__.strike(id, 99999), target.id);
    }
    await page.waitForTimeout(60);
  }
  throw new Error(`${mapId} 清怪超时：${kills}/${need}`);
}

async function killBoss(page, mapId, deadline) {
  let boss = null;
  while (Date.now() < deadline) {
    const snap = await readState(page);
    boss = snap.entities.find((entity) => entity.boss && entity.alive);
    if (!boss) return null;
    await page.evaluate((id) => window.__ONEKNIFE_E2E__.strike(id, 99999), boss.id);
    await page.waitForTimeout(60);
    const after = await readState(page);
    const still = after.entities.find((entity) => entity.id === boss.id && entity.alive);
    if (still && still.hp >= boss.hp) throw new Error(`${mapId} 首领挨打不掉血（${still.hp}/${still.maxHp}）`);
  }
  throw new Error(`${mapId} 首领 ${boss?.name || "?"} 打不死（超时）`);
}

async function runMap(page, entry, { travel }) {
  const { id, need } = entry;
  await page.evaluate((payload) => window.__ONEKNIFE_E2E__.testApi.loadMap(payload.id, payload.x, payload.y, true), {
    id,
    x: entry.safePoint.x,
    y: entry.safePoint.y
  });
  await page.waitForFunction((mapId) => window.__ONEKNIFE_E2E__.snapshot()?.currentMapId === mapId, id, { timeout: 30000 });

  const before = await readState(page);
  const goldBefore = before.player.gold;
  const marksBefore = before.player.marks;
  const clearedBefore = Object.values(before.progress || {}).filter((item) => item.completed).length;
  assert.ok(before.entities.length > 0, `${id} 进图后场上没有任何实体`);

  const deadline = Date.now() + TIMEOUT_MS;
  const kills = await clearMonsters(page, id, need, deadline);
  const boss = await killBoss(page, id, deadline);

  const done = await readState(page);
  const progress = done.progress?.[id];
  assert.equal(progress?.rewardClaimed, true, `${id} 通关了但奖励没记成已领取（可能重复发奖）`);
  assert.equal(progress?.kills, need, `${id} 清怪数没到 ${need}（${progress?.kills}）`);
  assert.equal(progress?.completed, true, `${id} 清怪 ${kills}/${need} + 首领已杀，但任务没判通关`);
  assert.ok(done.player.gold > goldBefore, `${id} 通关没发金币（${goldBefore} → ${done.player.gold}）`);
  assert.ok(done.player.marks > marksBefore, `${id} 通关没发印记（${marksBefore} → ${done.player.marks}）`);
  const clearedAfter = Object.values(done.progress || {}).filter((item) => item.completed).length;
  assert.equal(clearedAfter, clearedBefore + 1, `${id} 通关后已通关图数没 +1（${clearedBefore} → ${clearedAfter}）`);
  const objective = await objectiveText(page);
  assert.ok(/步骤\s*3|前往出口|已通关/.test(objective), `${id} 通关后任务面板没进入步骤 3：${objective}`);

  let traveledTo = null;
  if (travel && entry.next) {
    // 出口按钮是玩家真实走的路径：点它 → （低等级保护弹层时点「仍要进入」）→ 看 currentMapId 变化。
    const clicked = await page.evaluate(() => {
      const button = document.querySelector(".map-objective .objective-travel");
      if (!button) return false;
      button.click();
      return true;
    });
    assert.equal(clicked, true, `${id} 通关后任务面板上没有「前往出口」按钮`);
    await page.waitForTimeout(400);
    const needsConfirm = await page.evaluate(() => {
      const dialog = document.querySelector("#travelConfirm");
      return Boolean(dialog) && !dialog.classList.contains("hidden");
    });
    if (needsConfirm) await page.click("#travelConfirm [data-travel-ok]");
    await page.waitForFunction((mapId) => window.__ONEKNIFE_E2E__.snapshot()?.currentMapId !== mapId, id, { timeout: 30000 });
    traveledTo = (await readState(page)).currentMapId;
    assert.equal(traveledTo, entry.next, `${id} 走出口进错了图：期望 ${entry.next}，实际 ${traveledTo}`);
  }

  return {
    id,
    stageNumber: entry.stageNumber,
    need,
    boss: boss ? boss.name : entry.boss,
    gold: done.player.gold - goldBefore,
    marks: done.player.marks - marksBefore,
    objective,
    traveledTo
  };
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  const catalog = await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog());
  assert.ok(Array.isArray(catalog) && catalog.length, "地图目录为空（maps.load() 之后仍无条目）");

  const wanted = (process.env.ONEKNIFE_DEEP_MAPS || DEFAULT_MAPS)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  // catalog 按 MAP_ORDER 顺序返回，规则表里的 next 就是列表里的下一张（最后一张没有 next）。
  // 这样不用为测试往首屏包里加字段（首屏预算只剩 3.3KB）。
  const queue = wanted.map((id) => {
    const index = catalog.findIndex((item) => item.id === id);
    assert.ok(index >= 0, `目录里没有地图 ${id}`);
    const entry = catalog[index];
    return { ...entry, next: catalog[index + 1]?.id || null };
  });

  const results = [];
  for (const entry of queue) {
    const result = await runMap(page, entry, { travel: !skipTravel });
    results.push(result);
    console.log(
      `[deep-smoke] ${result.id}（第 ${result.stageNumber} 关）通关 OK：清怪 ${result.need}/${result.need}、首领「${result.boss}」击破、+${result.gold} 金币 / +${result.marks} 印记、面板「${result.objective}」${
        result.traveledTo ? `、走出口 → ${result.traveledTo}` : ""
      }`
    );
  }

  // 存盘复核：通关状态必须落到存档，否则刷新就白打。用最后一张图验（通关时游戏自己会 persistGame）。
  const last = results[results.length - 1];
  await page.reload({ waitUntil: "domcontentloaded" });
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  const resumed = await readState(page);
  assert.equal(resumed?.progress?.[last.id]?.completed, true, `刷新后 ${last.id} 的通关状态丢了（存档没写 completed）`);

  assert.equal(pageErrors.length, 0, `页面报错：${pageErrors.join(" | ")}`);
  console.log(`[deep-smoke] PASS：${results.length}/${queue.length} 张深层图打通并存盘（${results.map((item) => item.id).join(" / ")}）`);
  if (wantJson) console.log(JSON.stringify({ ok: true, results }, null, 2));
  await context.close();
  await browser.close();
})().catch((error) => {
  console.error(`[deep-smoke] FAIL：${error.message}`);
  process.exit(1);
});
