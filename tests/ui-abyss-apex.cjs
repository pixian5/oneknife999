// 0.11.265 F330「深渊尽头」庆典卡：走到无尽深层最后设计层并清层后弹一次。
// 断言：① 卡片出现、标题/副标题/六格统计取自真实 state、含「最后设计」引导
//       ② 点「继续」关闭；③ 刷新后不再重弹（localStorage 一次性标记）
//       ④ 回到主线（abyssFloor=0）时标记自愈清掉，便于新档再次触发
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");
const APEX_FLAG = "oneknife999-abyss-apex-seen";

// 造「正站在 F330 且本层已清」的档：祝福 2 张卡（stacks 2 + 3 ⇒ 5 张）。
function apexSave() {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "abyss-F330";
  save.abyssFloor = 330;
  save.abyssBest = 330;
  save.difficulty = "ashen";
  save.classId = "taoist";
  save.player.x = 480;
  save.player.y = 780;
  save.player.deaths = 61;
  save.player.gold = 284915;
  save.player.level = 78;
  // 0.11.267：本趟用时（暂停不计）从存档续算，卡面副标题要读出来。
  save.player.playSeconds = 5400;
  // 0.11.276：本趟收官小结要读「本趟清层数 / 本趟耗时 / 本趟深层死亡 / 主要死因」。
  save.player.abyssFloors = 12;
  save.player.abyssSec = 3600;
  save.player.abyssDeathsAt = 56;
  save.player.deaths = 61;
  save.abyssRun = {
    seed: 424242,
    blessings: [
      { id: "edge", stacks: 2 },
      { id: "greed", stacks: 3 }
    ],
    offerFloor: 330
  };
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F330"] = {
    kills: 5,
    need: 5,
    bossDefeated: true,
    completed: true,
    completionAnnounced: true,
    rewardClaimed: true,
    resourceClaimed: true,
    siteClaimed: true,
    killAnnounced: true,
    echoEarlyDefeated: false,
    bossMarksAwarded: true
  };
  return save;
}

// 新建 context 的 localStorage 天然是空的（= 首次到达）；需要「标记已存在」的用例
// 用 addInitScript 在页面脚本之前写入，脚本每次导航都会跑，正好覆盖刷新语义。
async function bootCase(browser, save, { seedFlag = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (seedFlag) {
    await context.addInitScript((key) => localStorage.setItem(key, "1"), APEX_FLAG);
  }
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await gotoWithSave(page, BASE_URL, SAVE_KEY, save);
  return { context, page, errors };
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const { context, page, errors } = await bootCase(browser, apexSave());
    try {
      await page.waitForSelector("#abyssApex", { timeout: 20000 });
      const text = await page.evaluate(() => document.querySelector("#abyssApex").textContent.replace(/\s+/g, " "));
      assert.match(text, /深渊尽头/, `标题应为深渊尽头：${text}`);
      assert.match(text, /灰烬难度/, `副标题应读难度：${text}`);
      assert.match(text, /道士/, `副标题应读职业：${text}`);
      assert.match(text, /330\/330\s*层/, `副标题应写 330/330 层：${text}`);
      assert.match(text, /用时\s*1 小时 30 分/, `副标题应读本趟用时 1 小时 30 分：${text}`);
      assert.match(text, /最深深层\s*F330/, `统计应含最深深层 F330：${text}`);
      assert.match(text, /里程碑\s*33\/33/, `统计应含里程碑 33/33：${text}`);
      assert.match(text, /本轮祝福\s*5\s*张/, `祝福应为 2+3=5 张：${text}`);
      assert.match(text, /累计死亡\s*61\s*次/, `死亡应读 state：${text}`);
      // 0.11.270：击杀/死亡比通栏小结（与百图庆典卡同口径）
      assert.match(text, /击杀\/死亡比/, `应展示击杀/死亡比：${text}`);
      assert.match(text, /(\d+\.\d+ : 1|零死亡)/, `击杀/死亡比应有数值：${text}`);
      assert.match(text, /284,915/, `金币应带千分位：${text}`);
      // 等级由经验换算（存档里的 player.level 会被读档重算），所以对着真实 state 断言。
      const level = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.level);
      assert.match(text, new RegExp(`Lv\\.${level}`), `等级应读 state（Lv.${level}）：${text}`);
      assert.match(text, /最后设计/, `引导应说明 F330 是最后设计层：${text}`);
      // 0.11.276：本趟收官小结（层数 · 层均 · 深层死亡 · 主要死因）
      // 注意：卡片在懒包加载后一次性渲染，事后改 state 不会重绘，所以这里只断言能静态得到的字段。
      // 「主要死因」段的拼装由 `tests/unit/death-cause-and-milestone.test.mjs` 的 runSummary 用例覆盖
      // （diagnostics.deaths 本来就不落盘，没法从存档喂进来）。
      const runLine = await page.evaluate(() => {
        const node = document.querySelector("#abyssApexRun");
        return { text: node ? node.textContent : null, display: node ? node.style.display : null };
      });
      assert.match(runLine.text || "", /本趟清层 12 层/, `收官小结应报本趟层数：${runLine.text}`);
      assert.match(runLine.text || "", /层均 5\.0 分/, `收官小结应报层均：${runLine.text}`);
      assert.match(runLine.text || "", /深层死亡 5 次/, `收官小结应报本趟深层死亡：${runLine.text}`);
      assert.ok(!/主要死因/.test(runLine.text || ""), `没有诊断数据时不该编造死因：${runLine.text}`);
      assert.equal(runLine.display, "", "有数据时小结行应可见");

      // ② 点「继续」关闭
      await page.click("#abyssApexClose");
      await page.waitForFunction(() => !document.querySelector("#abyssApex"), null, { timeout: 5000 });

      // ③ 刷新后不再重弹（标记已写）
      await page.reload();
      await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId), null, { timeout: 20000 });
      await page.waitForTimeout(2500);
      const shownAgain = await page.evaluate(() => Boolean(document.querySelector("#abyssApex")));
      assert.equal(shownAgain, false, "同一档刷新后不应再弹深渊尽头");
      assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
    } finally {
      await context.close();
    }

    // ④ 自愈：主线档（floor=0）时把标记清掉
    {
      const save = apexSave();
      save.currentMapId = "ash_outskirts";
      save.abyssFloor = 0;
      save.abyssBest = 330;
      save.abyssRun = { seed: 424242, blessings: [], offerFloor: 0 };
      const { context, page, errors } = await bootCase(browser, save, { seedFlag: true });
      try {
        await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId), null, { timeout: 20000 });
        await page.waitForTimeout(2500);
        const flag = await page.evaluate((key) => localStorage.getItem(key), APEX_FLAG);
        assert.equal(flag, null, "回到主线后应自愈清掉一次性标记");
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }
    // ⑤ 0.11.562：深渊尽头卡同样盖住顶栏、只靠 12 秒自动收；键盘 Tab 到被遮住的「重置」清档后，
    // 旧卡不能继续盖在新档选职业页上。
    {
      const { context, page, errors } = await bootCase(browser, apexSave());
      try {
        await page.waitForSelector("#abyssApex", { timeout: 20000 });
        let resetFocused = false;
        for (let index = 0; index < 50; index += 1) {
          const id = await page.evaluate(() => document.activeElement?.id || "");
          if (id === "resetBtn") {
            resetFocused = true;
            break;
          }
          await page.keyboard.press("Tab");
        }
        assert.equal(resetFocused, true, "键盘 Tab 应能到达被深渊尽头卡遮住的顶栏重置按钮");
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => document.querySelector("#resetBtn")?.classList.contains("confirming"), null, {
          timeout: 4000
        });
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => document.body.classList.contains("class-pending"), null, { timeout: 5000 });
        const afterReset = await page.evaluate(
          (key) => ({
            card: Boolean(document.getElementById("abyssApex")),
            classHidden: document.querySelector("#classModal")?.classList.contains("hidden"),
            saveLen: (localStorage.getItem(key) || "").length
          }),
          SAVE_KEY
        );
        assert.equal(afterReset.card, false, "E1 清档回选职业页后，旧深渊尽头卡必须立刻收起");
        assert.equal(afterReset.classHidden, false, "E2 清档后应能看到选职业页");
        assert.equal(afterReset.saveLen, 0, "E3 两段确认后存档应清空");
        await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
        await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), null, { timeout: 20000 });
        assert.equal(await page.evaluate(() => Boolean(document.getElementById("abyssApex"))), false, "E4 新开档后旧深渊尽头卡不能复活");
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }
    console.log("ui-abyss-apex: PASS");
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error("ui-abyss-apex: FAIL", error);
  process.exit(1);
});
