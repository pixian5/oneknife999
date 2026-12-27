// 0.11.329 回归：药水携带上限必须在药水格上一直可见。
// 背景：上限有两个来源——灰烬档主线第 51 关起（每瓶回复减半，最多带 1 瓶）与烬火档深层（法师最多 4 瓶、道士最多 2 瓶；0.11.348 起法师由 3 提到 4）。
// 过去玩家只在「被削瓶那一下」的 toast 里看到原因，几秒后信息消失，中途想知道还能带几瓶只能翻日志。
// 断言：
//  A. 烬火法师 F5（9 瓶进场被削到 4）：药水格显示「4/4」，按钮不再是「药水 4/4」的四字排布（窄屏装不下）；
//  B. 同页 loadMap 回常规主线：上限消失，药水格回到纯数字、「药水」字样回来；
//  C. 灰烬战士第 60 关（capFrom=51）：药水格显示「1/1」——这是主线玩家第一次能看见「每关只带 1 瓶」。
// 另外在 320×480 极窄视口核对：药水按钮内容不得溢出（overflow:hidden 会把「/3」吃掉）。
//  D. 0.11.394：无上限但两位数（20 瓶）时，48/54px 按钮原本溢出 2–3px、数字右缘越框 0.08–1.36px；
//     现在按钮带 num2 类隐藏「药水」二字，要求竖屏 320 与横屏 844×390 都零溢出、数字距右边框 ≥4px。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");

const ROOT = (process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1").split("?")[0];
const STORAGE_KEY = "oneknife999-prototype-save-v4";

// 写档后立刻 reload：不能用 seed-save 的会话标志注入器——本页已经选过职业，
// 注入器的一次性标志已置位，pending 档会被应用自己的首次存档盖掉（实测读回来是 ash_outskirts）。
async function seedAndReload(page, save) {
  await page.evaluate(({ key, payload }) => localStorage.setItem(key, JSON.stringify(payload)), { key: STORAGE_KEY, payload: save });
  await page.reload({ waitUntil: "load" });
}

const emptySlots = () => ({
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
});

// 深层 / 主线共用一份「百图全清」底档，再按用例改职业、档位与当前图。
function buildSave({ classId, difficulty, mapId, abyssFloor, abyssBest = abyssFloor, potion, catalog }) {
  const cleared = {};
  for (const entry of catalog) {
    cleared[entry.id] = { kills: entry.need, need: entry.need, bossDefeated: true, completed: true, rewardClaimed: true };
  }
  return {
    saveVersion: 4,
    classId,
    difficulty,
    currentMapId: mapId,
    abyssFloor,
    abyssBest,
    mapProgress: cleared,
    player: {
      x: 900,
      y: 780,
      hp: 4000,
      resource: 100,
      level: 41,
      exp: 0,
      nextExp: 100,
      gold: 500,
      marks: 0,
      charge: 0,
      potion,
      kills: 0,
      totalKills: 0,
      oneMomentUsed: false,
      attackTimer: 0,
      skillCd: {},
      equipment: emptySlots(),
      visitedMaps: { [mapId]: true },
      playSeconds: 0,
      deaths: 0,
      abyssT0: 0,
      abyssSec: 0,
      abyssFloors: 0,
      abyssDeathsAt: 0
    },
    inventory: [],
    drops: [],
    logs: [],
    guide: { step: 99 }
  };
}

const read = (page) =>
  page.evaluate(() => {
    const btn = document.getElementById("potionBtn");
    const label = document.getElementById("potionLabel");
    return {
      count: (document.getElementById("potionCount")?.textContent || "").trim(),
      labelText: (label?.textContent || "").trim(),
      labelShown: Boolean(label && label.getClientRects().length > 0),
      cappedClass: btn?.classList.contains("capped") ?? null,
      // overflow:hidden 会把超出部分直接吃掉，所以既看 scrollWidth 也看实际文案。
      overflow: btn ? btn.scrollWidth - btn.clientWidth : 0,
      // 0.11.394：两位数药水（10–99）时数字右缘距按钮右边框的实际距离（负数＝数字压出边框）。
      num2Class: btn?.classList.contains("num2") ?? null,
      gapRight: btn
        ? +(btn.getBoundingClientRect().right - document.getElementById("potionCount").getBoundingClientRect().right).toFixed(2)
        : null,
      potion: window.__ONEKNIFE_E2E__.testApi.state().player.potion
    };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  // 先用常规桌面视口跑流程（320px 下职业卡本身要滚动，点选不稳），
  // A 段断言前再缩到 320×480——窄屏才是「药水 N/N」放不下的那个场景。
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // 先取目录，才能构造「百图全清」底档。
  await page.goto(`${ROOT}/?e2e=1`, { waitUntil: "load" });
  // 无存档首次进入时 E2E 桥要等选完职业才挂上（与 ui-abyss-map-text 同款前置）。
  await page.locator('[data-class="mage"]').click();
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), null, { timeout: 20000 });
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  const catalog = await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog());

  // A. 烬火法师 F5：9 瓶被削到 4（0.11.348 起上限 3→4），药水格必须是「4/4」。
  const ember = buildSave({ classId: "mage", difficulty: "ember", mapId: "abyss-F5", abyssFloor: 5, potion: 9, catalog });
  await seedAndReload(page, ember);
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F5", null, {
    timeout: 20000
  });
  await page.waitForFunction(() => (document.getElementById("mapTitle")?.textContent || "").includes("深层"), null, {
    timeout: 8000
  });
  await page.waitForFunction(() => /\/\d+$/.test(document.getElementById("potionCount")?.textContent || ""), null, { timeout: 8000 });
  await page.setViewportSize({ width: 320, height: 480 });
  // 窄屏的 54px 按钮宽度写在 deferred CSS 的媒体查询里，量几何前必须显式等样式到位（固定 sleep 会假红）。
  await ensureDeferredCss(page);
  const capped = await read(page);
  // 同一条文案在窄屏不得溢出（overflow:hidden 会把「/3」吃掉）。
  assert.ok(capped.overflow <= 1, `药水格文案在 320px 不得被裁掉，实际溢出 ${capped.overflow}px`);
  assert.equal(capped.count, "4/4", `烬火法师深层药水格应为「4/4」，实际「${capped.count}」`);
  assert.equal(capped.cappedClass, true, "有上限时药水按钮要带上 capped 类（窄屏靠它隐藏「药水」二字）");
  assert.equal(capped.labelShown, false, "有上限时「药水」文案要让位给「4/4」，320px 下不能同时排");
  assert.equal(capped.potion, 4, `削瓶后实际携带应为 4 瓶（0.11.348 起上限 3→4），实际 ${capped.potion}`);

  // B. 回常规主线：上限消失，药水格恢复「药水 N」。
  await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.loadMap("stage_005", 480, 780, true));
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.snapshot().currentMapId === "stage_005", null, {
    timeout: 8000
  });
  await page.waitForFunction(() => !/\/\d+$/.test(document.getElementById("potionCount")?.textContent || ""), null, {
    timeout: 8000
  });
  const free = await read(page);
  assert.equal(free.count, String(free.potion), `无上限时药水格应回到纯数字，实际「${free.count}」`);
  assert.equal(free.labelShown, true, "无上限时「药水」文案必须回来");
  assert.equal(free.cappedClass, false, "无上限时不得残留 capped 类");

  // C. 灰烬战士第 60 关：capFrom=51 起每关最多带 1 瓶。
  // 灰烬档要 abyssBest ≥ 10 才解锁；留 0 会被 resolveDifficulty 降回常规档，cap 变成 -1（测了个假的）。
  const ashen = buildSave({
    classId: "warrior",
    difficulty: "ashen",
    mapId: "stage_060",
    abyssFloor: 0,
    abyssBest: 10,
    potion: 5,
    catalog
  });
  await seedAndReload(page, ashen);
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "stage_060", null, {
    timeout: 20000
  });
  await page.waitForFunction(() => /\/\d+$/.test(document.getElementById("potionCount")?.textContent || ""), null, {
    timeout: 8000
  });
  const late = await read(page);
  assert.equal(late.count, "1/1", `灰烬后段战士药水格应为「1/1」，实际「${late.count}」`);
  assert.equal(late.potion, 1, `灰烬第 60 关应削到 1 瓶，实际 ${late.potion}`);

  // D. 无上限 + 两位数药水（20 瓶）：窄档按钮装不下「图标 + 药水 + 两位数字」。
  const many = buildSave({ classId: "mage", difficulty: "normal", mapId: "stage_010", abyssFloor: 0, potion: 20, catalog });
  await seedAndReload(page, many);
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "stage_010", null, {
    timeout: 20000
  });
  await page.waitForFunction(() => (document.getElementById("potionCount")?.textContent || "").trim() === "20", null, {
    timeout: 8000
  });
  await page.setViewportSize({ width: 320, height: 480 });
  await ensureDeferredCss(page);
  const twoDigitPortrait = await read(page);
  assert.equal(twoDigitPortrait.num2Class, true, "两位数药水时按钮要带 num2 类（窄档靠它隐藏「药水」二字）");
  assert.equal(twoDigitPortrait.labelShown, false, "两位数药水时「药水」二字必须让位（320px 装不下）");
  assert.ok(twoDigitPortrait.overflow <= 1, `320px 两位数药水不得被裁，实际溢出 ${twoDigitPortrait.overflow}px`);
  assert.ok(twoDigitPortrait.gapRight >= 4, `320px 两位数药水数字距右边框应 ≥4px，实际 ${twoDigitPortrait.gapRight}px`);

  await page.setViewportSize({ width: 844, height: 390 });
  await ensureDeferredCss(page);
  const twoDigitLandscape = await read(page);
  assert.equal(twoDigitLandscape.labelShown, false, "横屏两位数药水同样隐藏「药水」二字");
  assert.ok(twoDigitLandscape.overflow <= 1, `横屏两位数药水不得被裁，实际溢出 ${twoDigitLandscape.overflow}px`);
  assert.ok(twoDigitLandscape.gapRight >= 4, `横屏两位数药水数字距右边框应 ≥4px，实际 ${twoDigitLandscape.gapRight}px`);

  console.log(
    `POTION CAP PASS：深层 ${capped.count} ｜ 主线 ${free.count} ｜ 灰烬后段 ${late.count} ｜ ` +
      `两位数竖屏 ${twoDigitPortrait.count}（距右 ${twoDigitPortrait.gapRight}px）｜ 横屏 ${twoDigitLandscape.count}（距右 ${twoDigitLandscape.gapRight}px）`
  );
  assert.deepEqual(errors, [], `不应有页面错误：${errors.join(" | ")}`);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
