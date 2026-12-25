// 0.11.319 回归：离开深层之后，主线导航里要有「继续深层」的路。
// 背景：0.11.317 给了离开深层的回头路，但回去没路——abyssFloor 归 0 后按 T 只沿主线出口走，
// 想再进深层得一路走到第 100 图再按 T（离开时若在别的主线图，等于重走几十张图）。
// 本用例锁四件事：① 有最深纪录时主线导航最前面出现「继续深层 F<best+1>」；
// ② 点一下真的进到那一层（地图 / abyssFloor / abyssBest 都对）；③ 进层后深层导航有「离开深层」，两段回头路闭合；
// ④ 没有深层纪录取档（best=0）时不出现这一格——不能给没解锁的人一个假入口。
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

// 百图通关档，但人站在第 2 章（pine_forest）——这正是缺口场景：离开深层后在别的主线图，
// 不该为了回深层重走 90 多张图。
// deepestCleared=false：到过最深那层但没打完（0.11.320 的缺口场景：再进深层不能跳到 best+1）。
function leftAbyssSave(best, cleared = true, deepestCleared = true) {
  const save = JSON.parse(readFileSync("saves/taoist-100-complete.json", "utf8"));
  save.currentMapId = "pine_forest";
  save.abyssFloor = 0;
  save.abyssBest = best;
  save.abyssRun = null;
  save.mapProgress = save.mapProgress || {};
  // cleared=true：沿用夹具里 pine_forest 的已通关进度（百图仍算 100/100，深层已解锁）；
  // cleared=false：把这张图退回未清（99/100，没解锁但带着最深纪录）——不能给「点了被拒」的假入口。
  // 注意 kills 必须按 MAP_CLEAR_RULES 的 need（pine_forest 是 10）：写 5 会被 clamp 成 5、completed 变 false。
  if (best > 0) {
    save.mapProgress[`abyss-F${best}`] = deepestCleared
      ? { kills: 5, bossDefeated: true, completed: true }
      : { kills: 2, bossDefeated: false, completed: false };
  }
  save.mapProgress.pine_forest = cleared
    ? save.mapProgress.pine_forest
    : { ...save.mapProgress.pine_forest, kills: 0, bossDefeated: false, completed: false };
  const t = { x: 240, y: 240 };
  save.player.x = t.x;
  save.player.y = t.y;
  return save;
}

async function openWith(context, seed, flag) {
  await context.addInitScript(
    ({ key, payload, name }) => {
      if (sessionStorage.getItem(name)) return;
      localStorage.setItem(key, JSON.stringify(payload));
      sessionStorage.setItem(name, "1");
    },
    { key: SAVE_KEY, payload: seed, name: flag }
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return { page, errors };
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    // A/B/C/D 段：有最深纪录 → 有入口 → 点了就进下一层 → 深层导航里有离开入口。
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const { page, errors } = await openWith(context, leftAbyssSave(27), "__abyssReenterSeeded");
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "pine_forest", null, {
      timeout: 20000
    });
    await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-enter]"), null, { timeout: 8000 });

    // A 段：入口必须是第一格（窄卡一次只看三格，放最后等于藏起来），并且写清下一层是哪层。
    const entry = await page.evaluate(() => {
      const el = document.querySelector("#regionList [data-abyss-enter]");
      return {
        text: el.textContent.replace(/\s+/g, " ").trim(),
        tag: el.tagName,
        first: el === document.querySelector("#regionList").firstElementChild,
        tip: document.querySelector(".region-tip")?.textContent || ""
      };
    });
    assert.equal(entry.tag, "BUTTON", "A1 继续深层必须是可点按钮");
    assert.ok(entry.first, "A2 继续深层必须排在区域导航第一格，否则窄屏要滚才看得到");
    assert.match(entry.text, /继续深层/, `A3 入口文案要直说做什么：${entry.text}`);
    assert.match(entry.text, /下一层 F28/, `A4 要写明回到哪一层（best=27 → F28）：${entry.text}`);
    assert.match(entry.tip, /第 2 \/ 100 关/, `A5 主线关卡行不能被这格挤掉：${entry.tip}`);

    // B 段：点一下就进深层（进深层不丢东西，不需要二次确认）。
    await page.waitForTimeout(800);
    await page.locator("#regionList [data-abyss-enter]").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F28", null, {
      timeout: 8000
    });
    const entered = await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      return { map: st.currentMapId, floor: st.abyssFloor, best: st.abyssBest, back: st.abyssReturnMapId };
    });
    assert.equal(entered.floor, 28, "B1 进层后 abyssFloor 必须是 28");
    assert.equal(entered.best, 28, "B2 进层后最深纪录应抬到 28");
    assert.equal(entered.back, "pine_forest", "B3 回来点要记住进深层前的主线图");

    // C 段：两段回头路必须闭合——深层导航里要有「离开深层」，且返回点是刚才那张图。
    await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-leave]"), null, { timeout: 8000 });
    const deep = await page.evaluate(() =>
      document.querySelector("#regionList [data-abyss-leave]").textContent.replace(/\s+/g, " ").trim()
    );
    assert.match(deep, /离开深层/, `C1 进层后要有离开入口：${deep}`);

    // D 段：没有深层纪录取档（best=0）时不能出现这一格。
    const plain = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const second = await openWith(plain, leftAbyssSave(0), "__abyssReenterSeeded");
    await second.page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await second.page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "pine_forest", null, {
      timeout: 20000
    });
    await second.page.waitForFunction(() => !!document.querySelector("#regionList [data-map-id]"), null, { timeout: 8000 });
    // 懒包里补格子是异步的，等一轮渲染余量再断言「确实没有」，避免抢跑式假绿。
    await second.page.waitForTimeout(600);
    const none = await second.page.evaluate(() => !!document.querySelector("#regionList [data-abyss-enter]"));
    assert.equal(none, false, "D1 没有深层纪录时不能出现「继续深层」假入口");

    // E 段：有最深纪录但百图没通关（99/100）＝深层其实没解锁，不能给「点了被拒」的假入口。
    // 这是本轮实测踩到的：只看 abyssBest 就渲染，点进去只弹「无尽深层需通关百图后解锁（当前 99/100）」。
    // deepestCleared=false：连 `abyss-F27` 也不能标已通关——`clearedMapCount` 会把深层进度的 completed 也算进去
    // （abyss-F27 + 99 张主线 = 100），夹具里补了这一格会把「未解锁」档悄悄变成解锁档。
    const lockedSeed = leftAbyssSave(27, false, false);
    const locked = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const third = await openWith(locked, lockedSeed, "__abyssReenterSeeded");
    await third.page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await third.page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "pine_forest", null, {
      timeout: 20000
    });
    await third.page.waitForFunction(() => !!document.querySelector("#regionList [data-map-id]"), null, { timeout: 8000 });
    await third.page.waitForTimeout(600);
    const fake = await third.page.evaluate(() => ({
      has: !!document.querySelector("#regionList [data-abyss-enter]"),
      cleared: (window.__ONEKNIFE_E2E__.snapshot().logs || []).length >= 0
    }));
    assert.equal(fake.has, false, "E1 百图未通关（99/100）时不能出现「继续深层」假入口");

    // F 段（0.11.320）：最深那层到过但没打完 → 入口写「未完 F27 · 接着打」，点进去必须落回 F27，
    // 不能按旧的 best+1 跳到 F28（跳层＝没打完的那层白打，10 层首领里程碑也能绕过）。
    const half = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const fourth = await openWith(half, leftAbyssSave(27, true, false), "__abyssReenterSeeded");
    await fourth.page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await fourth.page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "pine_forest", null, {
      timeout: 20000
    });
    await fourth.page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-enter]"), null, {
      timeout: 8000
    });
    const halfText = await fourth.page.evaluate(() =>
      document.querySelector("#regionList [data-abyss-enter]").textContent.replace(/\s+/g, " ").trim()
    );
    assert.match(halfText, /F27/, `F1 落点应写明 F27：${halfText}`);
    assert.ok(!/下一层 F28/.test(halfText), `F2 没打完 F27 时不能写「下一层 F28」：${halfText}`);
    await fourth.page.waitForTimeout(800);
    await fourth.page.locator("#regionList [data-abyss-enter]").click();
    await fourth.page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F27", null, {
      timeout: 8000
    });
    const resume = await fourth.page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      return { floor: st.abyssFloor, best: st.abyssBest };
    });
    assert.equal(resume.floor, 27, "F3 没打完 F27 就必须回到 F27，不能跳 F28");
    assert.equal(resume.best, 27, "F4 最深纪录不应因重打被抬到 28");
    await half.close();

    assert.deepEqual(errors, [], `页面不应有报错：${errors.join(" | ")}`);
    await context.close();
    await plain.close();
    await locked.close();
    console.log("UI abyss re-enter: PASS");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
