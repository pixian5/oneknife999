// 0.11.327 回归：深层地图头的文案治理（HUD 口径）。
//  1) 地图标题不再出现「深层·边境裂隙 · 无尽深层 · 第 1 层」这种一句话两个「深层」；
//  2) 固定等级图（深层全是 Lv.41）不再印「推荐 Lv.41-41」，HUD 只写「推荐 Lv.41」。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const ROOT = (process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1").split("?")[0];
const STORAGE_KEY = "oneknife999-prototype-save-v4";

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

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(`${ROOT}/?e2e=1`, { waitUntil: "load" });
  await page.locator('[data-class="mage"]').click();
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot?.()), { timeout: 15000 });

  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  const catalog = await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog());
  const cleared = {};
  for (const entry of catalog)
    cleared[entry.id] = { kills: entry.need, need: entry.need, bossDefeated: true, completed: true, rewardClaimed: true };

  // 烬火档：法师深层携带上限 4 瓶（endgame.js 的 deepCapByClass，0.11.348 起由 3 提到 4）。带 9 瓶进 F5 必然触发削瓶。
  const save = {
    saveVersion: 4,
    classId: "mage",
    difficulty: "ember",
    currentMapId: "abyss-F5",
    abyssFloor: 5,
    abyssBest: 5,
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
      potion: 9,
      kills: 0,
      totalKills: 0,
      oneMomentUsed: false,
      attackTimer: 0,
      skillCd: {},
      equipment: emptySlots(),
      visitedMaps: { "abyss-F5": true },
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

  await page.evaluate(({ key, payload }) => localStorage.setItem(key, JSON.stringify(payload)), { key: STORAGE_KEY, payload: save });
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F5", null, {
    timeout: 20000
  });

  const read = () =>
    page.evaluate(() => ({
      title: (document.getElementById("mapTitle")?.textContent || "").trim(),
      level: (document.getElementById("mapLevelRange")?.textContent || "").trim(),
      toast: (document.getElementById("toast")?.textContent || "").trim(),
      potion: window.__ONEKNIFE_E2E__.testApi.state().player.potion
    }));

  // 冷启动会先用起始图渲染一帧 HUD（地图头此时还是「灰烬村外」），读档完成后才切到深层——
  // 等标题真正变成深层再断言，否则测的是开机那一帧的中间态。
  await page.waitForFunction(() => (document.getElementById("mapTitle")?.textContent || "").includes("深层"), null, {
    timeout: 8000
  });
  // 冷启动是静默 loadMap（不播入场 toast），玩家此时看到的只有 HUD。
  // 这里断言 HUD 口径：层号只有一个「深层」，固定等级不再印 Lv.41-41。
  const st = await read();
  assert.ok(!st.title.includes("无尽深层"), `地图标题不得再出现「无尽深层」，实际「${st.title}」`);
  assert.match(st.title, /^深层·.+ · 第 5 层$/, `地图标题应为「深层·XX · 第 5 层」，实际「${st.title}」`);
  assert.equal(st.level, "推荐 Lv.41", `固定等级图不得印「Lv.41-41」，实际「${st.level}」`);
  assert.equal(st.potion, 4, `烬火深层削瓶后实际携带应为 4 瓶（0.11.348 起上限 3→4），实际 ${st.potion}`);

  // 0.11.328：烬火深层削瓶（9 → 3）过去只有日志，玩家看到药水无声消失。
  // 现在由「深层第 N 层」这条一定会播的 toast 说明原因，这里按真实入口（按 T 深入）验。
  await page.evaluate(() => {
    const st = window.__ONEKNIFE_E2E__.modules.runtime.state;
    st.player.potion = 9;
    st.mapProgress["abyss-F5"] = {
      ...(st.mapProgress["abyss-F5"] || {}),
      kills: 5,
      need: 5,
      bossDefeated: true,
      completed: true
    };
  });
  await page.keyboard.press("t");
  await page.waitForFunction(() => (document.getElementById("toast")?.textContent || "").includes("深层第 6 层"), null, {
    timeout: 8000
  });
  const descended = await read();
  const toastMatch = /^深层第 6 层 · 限带 4 瓶（带 (\d+) → 4）$/.exec(descended.toast);
  assert.ok(toastMatch, `深入提示要说明削瓶前后瓶数，实际「${descended.toast}」`);
  assert.ok(Number(toastMatch[1]) > 4, `削瓶前瓶数应大于 4，实际「${descended.toast}」`);
  assert.equal(descended.potion, 4, `削瓶后实际携带应为 4 瓶，实际 ${descended.potion}`);

  console.log(`ABYSS MAP TEXT PASS：${st.title} ｜ ${st.level}`);
  assert.deepEqual(errors, [], `不应有页面错误：${errors.join(" | ")}`);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
