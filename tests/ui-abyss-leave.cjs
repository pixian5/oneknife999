// 0.11.317 回归：深层必须能回主线。
// 背景：深层此前是**单向门**——区域导航在深层只写「当前层/下一层/最深纪录」，深层地图 exits 为空、
// rule.exit 是「无出口（按 T 深入）」，T 又必然进下一层。百图通关进深层后玩家再也回不到主线。
// 本用例锁三件事：① 深层面板有「离开深层」入口且写明纪录保留；② 第一次点击只进确认态，不改状态；
// ③ 第二次点击真的回主线：abyssFloor 归 0、祝福清空、最深纪录保留、区域导航回到主线节点。
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

// 0.11.323：本趟已有祝福时，离开格必须报具体张数（丢掉的是几张，不是「一些」）。
function abyssSave(blessings = []) {
  const save = JSON.parse(readFileSync("saves/taoist-100-complete.json", "utf8"));
  save.currentMapId = "abyss-F12";
  save.abyssFloor = 12;
  save.abyssBest = 27;
  save.abyssRun = { seed: 20261214, blessings };
  save.player.x = 480;
  save.player.y = 780;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F12"] = { kills: 5, need: 5, bossDefeated: true, completed: true };
  return save;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  await context.addInitScript(
    ({ key, seed }) => {
      if (sessionStorage.getItem("__abyssLeaveSeeded")) return;
      localStorage.setItem(key, JSON.stringify(seed));
      sessionStorage.setItem("__abyssLeaveSeeded", "1");
    },
    {
      key: SAVE_KEY,
      seed: abyssSave([
        { id: "tough", stacks: 2 },
        { id: "edge", stacks: 1 },
        { id: "haste", stacks: 1 }
      ])
    }
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F12", null, {
      timeout: 20000
    });
    await page.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-leave]"), null, { timeout: 8000 });

    // A 段：入口存在，且把「最深纪录保留」写在同一格——不能只说「离开」，玩家要知道丢什么、留什么。
    const node = await page.evaluate(() => {
      const el = document.querySelector("#regionList [data-abyss-leave]");
      return { text: el.textContent.replace(/\s+/g, " ").trim(), tag: el.tagName };
    });
    assert.equal(node.tag, "BUTTON", "A1 离开深层必须是可点按钮，不能是只读卡片");
    assert.match(node.text, /最深纪录 F27 保留/, `A2 离开前必须写明纪录保留：${node.text}`);
    // 0.11.323：不再只说「清空本趟祝福」，改为报出具体张数——玩家才知道这一下要丢多少。
    // 0.11.554：播种的 3 种祝福共叠了 4 层（tough×2 + edge×1 + haste×1），
    // 离开格与三选一页脚 / 深层尽头结算统一按「总层数（实际拿到的张数）」报 4，不能按种类数报 3。
    assert.match(node.text, /本趟 4 张祝福清空/, `A3 离开前必须报出要丢的祝福总张数（含叠层）：${node.text}`);

    // B 段：第一次点击只进确认态，状态不变（层数与祝福都还在）。
    await page.locator("#regionList [data-abyss-leave]").click();
    await page.waitForFunction(() => document.querySelector("#regionList [data-abyss-leave]")?.classList.contains("confirming"), null, {
      timeout: 3000
    });
    const armed = await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      return { floor: st.abyssFloor, map: st.currentMapId, run: !!st.abyssRun };
    });
    assert.equal(armed.floor, 12, "B1 第一次点击不能直接离开（不可逆操作要二次确认）");
    assert.equal(armed.map, "abyss-F12", "B2 第一次点击后仍应停在原层");
    assert.equal(armed.run, true, "B3 第一次点击后本趟行程不能丢");

    // C 段：第二次点击真的回主线。
    await page.locator("#regionList [data-abyss-leave]").click();
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().abyssFloor === 0, null, { timeout: 8000 });
    const after = await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      return {
        floor: st.abyssFloor,
        map: st.currentMapId,
        best: st.abyssBest,
        run: st.abyssRun,
        regionButtons: document.querySelectorAll("#regionList [data-map-id]").length,
        leaveGone: !document.querySelector("#regionList [data-abyss-leave]"),
        logs: st.logs.map((entry) => String(entry.message).replace(/<[^>]+>/g, "")).slice(-8)
      };
    });
    assert.equal(after.floor, 0, "C1 离开后 abyssFloor 必须归 0（否则主线会叠上深层倍率）");
    assert.ok(!String(after.map).startsWith("abyss-F"), `C2 离开后应回到主线地图，实际 ${after.map}`);
    assert.equal(after.best, 27, "C3 最深纪录必须保留");
    assert.ok(!after.run, "C4 离开后本趟祝福行程应清空");
    assert.ok(after.regionButtons > 0, "C5 区域导航必须回到主线节点（否则玩家还是回不去别的地图）");
    assert.equal(after.leaveGone, true, "C6 回到主线后不该再有「离开深层」入口");
    assert.ok(
      after.logs.some((line) => line.includes("已离开深层") && line.includes("F12")),
      `C7 日志要写清离开的层数与纪录：${JSON.stringify(after.logs)}`
    );

    // D 段：存档里也落盘了（刷新后仍在主线，不是只改了内存）。
    const persisted = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}"), SAVE_KEY);
    assert.equal(Number(persisted.abyssFloor) || 0, 0, "D1 离开深层必须落盘，否则刷新又回深层");
    assert.equal(Number(persisted.abyssBest) || 0, 27, "D2 落盘后最深纪录仍应是 27");

    // E 段（0.11.325）：离开后弹「本趟回顾」卡——走了多少层、叠了哪些祝福、最深纪录都写清，
    // 只给「已离开深层」一条 toast 时，玩家不知道这趟到底拿了什么。
    const recap = await page.evaluate(() => {
      const el = document.querySelector("#abyssRunRecap");
      return el
        ? {
            sub: el.querySelector("#abyssRunRecapSub")?.textContent || "",
            bless: el.querySelector("#abyssRunRecapBless")?.textContent || "",
            tip: el.querySelector("#abyssRunRecapTip")?.textContent || ""
          }
        : null;
    });
    assert.ok(recap, "E1 离开深层后必须弹本趟回顾卡");
    assert.match(recap.sub, /第 12 层/, `E2 回顾卡要写离开时在第几层：${recap.sub}`);
    assert.match(recap.sub, /最深纪录 F27 保留/, `E3 回顾卡要写纪录保留：${recap.sub}`);
    assert.match(recap.bless, /坚韧×2 · 锋锐×1 · 疾风×1/, `E4 回顾卡要列出本趟祝福明细：${recap.bless}`);
    assert.match(recap.bless, /已清空/, `E5 必须写明祝福已清空：${recap.bless}`);
    assert.match(recap.tip, /继续深层/, `E6 要指出去哪继续：${recap.tip}`);
    assert.match(recap.tip, /F27 起的未完层/, `E7 最深 F27 未通关时继续落点应是 F27：${recap.tip}`);

    // E8-E11（0.11.562）：回顾卡 z-index 60 也没拦键盘 Tab；清档回选职业页后旧回顾卡必须同步收起。
    let recapResetFocused = false;
    for (let index = 0; index < 50; index += 1) {
      const id = await page.evaluate(() => document.activeElement?.id || "");
      if (id === "resetBtn") {
        recapResetFocused = true;
        break;
      }
      await page.keyboard.press("Tab");
    }
    assert.equal(recapResetFocused, true, "E8 键盘 Tab 应能到达被回顾卡遮住的顶栏重置按钮");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#resetBtn")?.classList.contains("confirming"), null, {
      timeout: 4000
    });
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.body.classList.contains("class-pending"), null, { timeout: 5000 });
    const recapAfterReset = await page.evaluate(
      (key) => ({
        card: Boolean(document.getElementById("abyssRunRecap")),
        classHidden: document.querySelector("#classModal")?.classList.contains("hidden"),
        saveLen: (localStorage.getItem(key) || "").length
      }),
      SAVE_KEY
    );
    assert.equal(recapAfterReset.card, false, "E9 清档回选职业页后，旧本趟回顾卡必须立刻收起");
    assert.equal(recapAfterReset.classHidden, false, "E10 清档后应能看到选职业页");
    assert.equal(recapAfterReset.saveLen, 0, "E11 两段确认后存档应清空");
    await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
    await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => Boolean(document.getElementById("abyssRunRecap"))), false, "E12 新开档后旧回顾卡不能复活");

    // F 段（0.11.549）：最深那层已经通关时，回顾卡必须写下一层 F28；
    // 旧文案固定写「F27 起的未完层」，玩家点主线「继续深层」却落到 F28，回顾与实际落点对不上。
    const doneSeed = abyssSave([{ id: "tough", stacks: 1 }]);
    doneSeed.mapProgress["abyss-F27"] = { kills: 5, bossDefeated: true, completed: true };
    const doneContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    await doneContext.addInitScript(
      ({ key, seed }) => {
        if (sessionStorage.getItem("__abyssLeaveDoneSeeded")) return;
        localStorage.setItem(key, JSON.stringify(seed));
        sessionStorage.setItem("__abyssLeaveDoneSeeded", "1");
      },
      { key: SAVE_KEY, seed: doneSeed }
    );
    const donePage = await doneContext.newPage();
    const doneErrors = [];
    donePage.on("pageerror", (error) => doneErrors.push(error.message));
    await donePage.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await donePage.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F12", null, {
      timeout: 20000
    });
    await donePage.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-leave]"), null, { timeout: 8000 });
    await donePage.locator("#regionList [data-abyss-leave]").click();
    await donePage.waitForFunction(() => document.querySelector("#regionList [data-abyss-leave]")?.classList.contains("confirming"), null, {
      timeout: 3000
    });
    await donePage.locator("#regionList [data-abyss-leave]").click();
    await donePage.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().abyssFloor === 0, null, { timeout: 8000 });
    await donePage.waitForFunction(() => !!document.querySelector("#abyssRunRecapTip"), null, { timeout: 5000 });
    const doneTip = await donePage.evaluate(() => document.querySelector("#abyssRunRecapTip")?.textContent || "");
    assert.match(doneTip, /F28/, `F1 F27 已通关时回顾卡应写下一层 F28：${doneTip}`);
    assert.ok(!/F27 起/.test(doneTip), `F2 F27 已通关时不能再写从 F27 起：${doneTip}`);
    assert.deepEqual(doneErrors, [], `F3 页面不应报错：${doneErrors.join("; ")}`);
    await doneContext.close();

    // G 段（0.11.549）：F330 已通关到内容尽头时，回顾卡不能承诺继续，主线也不能给指向 F331 的死入口。
    const capSeed = abyssSave([]);
    capSeed.currentMapId = "abyss-F330";
    capSeed.abyssFloor = 330;
    capSeed.abyssBest = 330;
    // 固定住两个会异步弹出遮罩的真实触发条件：F330 通关的深渊尽头庆典、330%5 的祝福三选一。
    // 不固定的话：首跑庆典遮罩挡住第二次点击（30s 超时），重试时序不同才偶然通过（FLAKY）。
    capSeed.abyssRun.offerFloor = 330;
    capSeed.mapProgress["abyss-F330"] = { kills: 5, bossDefeated: true, completed: true };
    const capContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    await capContext.addInitScript(
      ({ key, seed }) => {
        if (sessionStorage.getItem("__abyssLeaveCapSeeded")) return;
        localStorage.setItem(key, JSON.stringify(seed));
        localStorage.setItem("oneknife999-abyss-apex-seen", "1");
        sessionStorage.setItem("__abyssLeaveCapSeeded", "1");
      },
      { key: SAVE_KEY, seed: capSeed }
    );
    const capPage = await capContext.newPage();
    const capErrors = [];
    capPage.on("pageerror", (error) => capErrors.push(error.message));
    await capPage.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await capPage.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.currentMapId === "abyss-F330", null, {
      timeout: 20000
    });
    await capPage.waitForFunction(() => !!document.querySelector("#regionList [data-abyss-leave]"), null, { timeout: 8000 });
    await capPage.locator("#regionList [data-abyss-leave]").click();
    await capPage.waitForFunction(() => document.querySelector("#regionList [data-abyss-leave]")?.classList.contains("confirming"), null, {
      timeout: 3000
    });
    await capPage.locator("#regionList [data-abyss-leave]").click();
    await capPage.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().abyssFloor === 0, null, { timeout: 8000 });
    await capPage.waitForFunction(() => !!document.querySelector("#abyssRunRecapTip"), null, { timeout: 5000 });
    await capPage.waitForTimeout(600);
    const cap = await capPage.evaluate(() => ({
      tip: document.querySelector("#abyssRunRecapTip")?.textContent || "",
      entry: !!document.querySelector("#regionList [data-abyss-enter]")
    }));
    assert.match(cap.tip, /内容尽头/, `G1 已到 F330 尽头时回顾卡应说明内容尽头：${cap.tip}`);
    assert.ok(!/继续深层/.test(cap.tip), `G2 已到尽头时不能承诺继续深层：${cap.tip}`);
    assert.equal(cap.entry, false, "G3 F330 已通关后主线不能给指向 F331 的「继续深层」死入口");
    assert.deepEqual(capErrors, [], `G4 页面不应报错：${capErrors.join("; ")}`);
    await capContext.close();

    assert.deepEqual(errors, [], `页面不应报错：${errors.join("; ")}`);
    console.log("PASS ui-abyss-leave A1-A3 B1-B3 C1-C7 D1-D2 E1-E12 F1-F3 G1-G4");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL ui-abyss-leave", error.message);
  process.exit(1);
});
