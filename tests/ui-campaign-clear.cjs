// 0.11.263 回归：打完第 100 关必须弹「百图征途完成」庆典卡，且只在**刚通关那一帧**弹。
// 背景：此前第 100 关只有一条 toast + 一行 log，100 关战役的终点毫无分量。
// 约束：卡片整块在懒包（`chunks/campaign-clear-panel.js`），主包零改动（首屏只差版本字符串）。
// 本用例锁四件事：
//   A. 第 100 关清完 → `#campaignClear` 出现，标题为「一刀999 · 百图征途完成」；
//   B. 卡片带真实字段：难度/职业副标题、最终等级、击杀、死亡、金币、印记、最深深层（用存档里的 abyssBest 校验）；
//   C. 点「继续」能关掉，不留残影；
//   D. 刷新（此时存档已是 100 张全通）不再重复弹——跃迁检测而不是「当前是 100 就弹」。
//   E. 0.11.562 起：庆典卡盖住顶栏但键盘 Tab 仍可聚焦「重置」；清档回职业选择页后旧卡必须立刻收起。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave, reseedAndReload } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

// 存档改造：保留 99 张已通关的地图，只把 stage_100 退回「未完成」，并把玩家放到第 100 关。
function stage100Save() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "stage_100";
  save.difficulty = "ashen";
  save.abyssBest = 12;
  save.abyssFloor = 0;
  delete save.mapProgress.stage_100;
  save.player.x = 240;
  save.player.y = 705;
  // 0.11.267：本趟用时（暂停不计）——百图战役最该有的一个数字，卡面副标题读它。
  save.player.playSeconds = 5400;
  return save;
}

// 把第 100 关推到「差一只小怪」：普通怪击杀 +1 即达标，首领已提前记为击破。
const finishStage100 = (page) =>
  page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    const st = api.state();
    if (st.abyssFloor) return { ok: false, reason: "进了深层" };
    st.quest.bossDefeated = true;
    st.quest.kills = Math.max(0, st.quest.need - 1);
    const trash = st.entities.find((entity) => entity.alive && !entity.boss && !entity.friendly);
    if (!trash) return { ok: false, reason: "没有可击杀的小怪" };
    window.__ONEKNIFE_E2E__.strike(trash.id, trash.hp + 1);
    return { ok: true, killer: trash.id, need: st.quest.need, clearedBefore: st.mapProgress.stage_100?.completed ?? null };
  });

const panelState = (page) =>
  page.evaluate(() => {
    const el = document.getElementById("campaignClear");
    return { exists: Boolean(el), text: el ? el.textContent.replace(/\s+/g, " ").trim() : "" };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await gotoWithSave(page, BASE_URL, SAVE_KEY, stage100Save());
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.player, null, { timeout: 25000 });
    // 等第 100 关真的载入（懒地图 + 实体就位），否则 strike 找不到小怪。
    await page.waitForFunction(
      () => {
        const st = window.__ONEKNIFE_E2E__.testApi.state();
        return st.currentMapId === "stage_100" && st.entities.some((entity) => entity.alive && !entity.boss);
      },
      null,
      { timeout: 25000 }
    );

    const done = await finishStage100(page);
    assert.ok(done.ok, `第 100 关应能推到通关：${done.reason || ""}`);

    await page.waitForFunction(() => document.getElementById("campaignClear"), null, { timeout: 15000 });
    const panel = await panelState(page);
    // A. 标题
    assert.ok(panel.text.includes("百图征途完成"), `庆典卡标题应写「百图征途完成」，实际：${panel.text.slice(0, 120)}`);
    // B. 字段来自真实 state
    assert.ok(panel.text.includes("灰烬难度"), `副标题应带难度，实际：${panel.text.slice(0, 160)}`);
    assert.ok(/用时\s*1 小时 30 分/.test(panel.text), `副标题应读本趟用时 1 小时 30 分，实际：${panel.text.slice(0, 200)}`);
    assert.ok(panel.text.includes("道士"), `副标题应带职业，实际：${panel.text.slice(0, 160)}`);
    assert.ok(/Lv\.\d+/.test(panel.text), `应展示最终等级，实际：${panel.text.slice(0, 200)}`);
    assert.ok(
      panel.text.includes("最深深层") && panel.text.includes("12 层"),
      `最深深层应取存档里的 12 层，实际：${panel.text.slice(0, 240)}`
    );
    assert.ok(/累计死亡\s*\d+\s*次/.test(panel.text), `应展示累计死亡，实际：${panel.text.slice(0, 240)}`);
    assert.ok(panel.text.includes("无尽深层"), "卡片应给出深入无尽深层的引导");
    // 0.11.270：击杀/死亡比通栏小结（零死亡写「零死亡」，不写 ∞）
    assert.match(panel.text, /击杀\/死亡比/, `应展示击杀/死亡比，实际：${panel.text.slice(0, 320)}`);
    assert.match(panel.text, /(\d+\.\d+ : 1|零死亡)/, `击杀/死亡比应有数值，实际：${panel.text.slice(0, 320)}`);

    // C. 点「继续」关掉
    await page.locator("#campaignClearClose").click();
    await page.waitForFunction(() => !document.getElementById("campaignClear"), null, { timeout: 5000 });

    // D. 刷新（存档此时已是 100/100）不再重复弹
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.player, null, { timeout: 25000 });
    await page.waitForTimeout(1500);
    const again = await panelState(page);
    assert.equal(again.exists, false, "已全通的存档刷新后不应再弹庆典");

    // E. 0.11.562：庆典卡 z-index 60 盖住顶栏，但没拦键盘 Tab；玩家可聚焦被遮住的「重置」并两段清档。
    // 旧实现只清档回职业页，不收起卡片，旧通关卡会继续盖在选职业页上最长 12 秒。
    // 同页重播：先清掉「本轮庆典已看过」标记，否则直接重播第 100 关会被一次性标记抑制。
    await page.evaluate(() => localStorage.clear());
    await reseedAndReload(page, SAVE_KEY, stage100Save());
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.testApi?.state?.()?.player, null, { timeout: 25000 });
    await page.waitForFunction(
      () => {
        const st = window.__ONEKNIFE_E2E__.testApi.state();
        return st.currentMapId === "stage_100" && st.entities.some((entity) => entity.alive && !entity.boss);
      },
      null,
      { timeout: 25000 }
    );
    const resetDone = await finishStage100(page);
    assert.ok(resetDone.ok, `重置回归前应能再次通关：${resetDone.reason || ""}`);
    await page.waitForFunction(() => document.getElementById("campaignClear"), null, { timeout: 15000 });
    let resetFocused = false;
    for (let index = 0; index < 50; index += 1) {
      const id = await page.evaluate(() => document.activeElement?.id || "");
      if (id === "resetBtn") {
        resetFocused = true;
        break;
      }
      await page.keyboard.press("Tab");
    }
    assert.equal(resetFocused, true, "键盘 Tab 应能到达被庆典卡遮住的顶栏重置按钮");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#resetBtn")?.classList.contains("confirming"), null, {
      timeout: 4000
    });
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.body.classList.contains("class-pending"), null, { timeout: 5000 });
    const afterReset = await page.evaluate(
      (key) => ({
        card: Boolean(document.getElementById("campaignClear")),
        classHidden: document.querySelector("#classModal")?.classList.contains("hidden"),
        saveLen: (localStorage.getItem(key) || "").length
      }),
      SAVE_KEY
    );
    assert.equal(afterReset.card, false, "E1 清档回选职业页后，旧百图庆典卡必须立刻收起，不能遮挡新档选职业");
    assert.equal(afterReset.classHidden, false, "E2 清档后应能看到选职业页");
    assert.equal(afterReset.saveLen, 0, "E3 两段确认后存档应清空");
    await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
    await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => Boolean(document.getElementById("campaignClear"))), false, "E4 新开档后旧庆典卡不能复活");

    assert.deepEqual(errors, [], `页面不应抛错：${errors.join(" ; ")}`);
    console.log("UI OK | campaign clear | 通关弹卡 + 字段真实 + 可关闭 + 刷新不重弹 + 重置收起");
  } finally {
    await context.close();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
