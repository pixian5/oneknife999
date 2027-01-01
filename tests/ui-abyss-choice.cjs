// 0.10.82 深层祝福三选一实测：清层触发、键盘 1/2/3、触屏点击、刷新恢复、满卡空池。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");
const ALL_MAX = [
  { id: "edge", stacks: 3 },
  { id: "haste", stacks: 3 },
  { id: "focus", stacks: 2 },
  { id: "tough", stacks: 3 },
  { id: "iron", stacks: 3 },
  { id: "regen", stacks: 2 },
  { id: "greed", stacks: 3 },
  { id: "insight", stacks: 3 },
  { id: "swift", stacks: 2 },
  { id: "pouch", stacks: 2 }
];

function abyssSave({ floor = 5, seed = 424242, blessings = [], completed = false, offerFloor } = {}) {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = `abyss-F${floor}`;
  save.abyssFloor = floor;
  save.abyssBest = Math.max(floor, Number(save.abyssBest) || 0);
  save.player.x = 480;
  save.player.y = 780;
  save.abyssRun = { seed, blessings };
  if (offerFloor) save.abyssRun.offerFloor = offerFloor;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress[`abyss-F${floor}`] = {
    kills: 5,
    need: 5,
    bossDefeated: true,
    completed,
    rewardClaimed: true,
    completionAnnounced: completed,
    resourceClaimed: true,
    siteClaimed: true,
    killAnnounced: true,
    echoEarlyDefeated: false,
    bossMarksAwarded: true
  };
  return save;
}

async function boot(browser, save, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // 在文档脚本前写入存档，避免“先加载菜单再 reload”导致同一页重复拉取全部资源。
  await context.addInitScript(
    ({ key, save }) => {
      // addInitScript 每次导航都会执行；只播种一次，刷新时保留玩家刚选的祝福。
      if (sessionStorage.getItem("__oneknifeE2ESeeded")) return;
      localStorage.setItem(key, JSON.stringify(save));
      sessionStorage.setItem("__oneknifeE2ESeeded", "1");
    },
    { key: SAVE_KEY, save }
  );
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction((floor) => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === `abyss-F${floor}`, save.abyssFloor);
  // 无头浏览器新标签可能被判为后台页，RAF 会被节流；先置前，触发才和真实前台一致。
  await page.bringToFront();
  await page.waitForTimeout(250);
  // 无头页不保证持续跑 RAF；手动补一帧等价于真实前台的每帧 renderAll，让 HUD 懒包完成首轮挂载。
  await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.renderAll());
  await page.waitForTimeout(150);
  // 0.11.80：这条用例后面要断言「桌面不显示手机端祝福条」，而 `.abyss-blessing-header{display:none}`
  // 只存在于 deferred CSS。此前靠 150ms 碰运气，deferred 一大就必然假红，这里显式等样式落地。
  await waitForDeferredCss(page);
  return { context, page, errors };
}

// 清层必须走真实 defeat 流程：把任务进度改成“普通怪已清 + 首领已倒”，再杀死一只普通怪。
async function clearFloor(page) {
  const targetId = await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    const state = api.testApi.state();
    state.quest.kills = state.quest.need;
    state.quest.bossDefeated = true;
    state.quest.completed = false;
    state.quest.completionAnnounced = false;
    const target = state.entities.find((entity) => entity.alive && !entity.boss && !entity.friendly && !entity.npc);
    if (!target) return null;
    target.hp = 1;
    return target.id;
  });
  assert.ok(targetId, "清层测试找不到普通怪");
  await page.evaluate((id) => window.__ONEKNIFE_E2E__.strike(id, 99), targetId);
}

async function waitChoice(page) {
  await page.locator("#abyssBlessingModal").waitFor({ state: "visible", timeout: 8000 });
  return page.evaluate(() =>
    [...document.querySelectorAll("#abyssBlessingCards [data-blessing-choice]")].map((card) => card.dataset.blessingChoice)
  );
}

async function readRun(page) {
  return page.evaluate(() => {
    const run = window.__ONEKNIFE_E2E__.testApi.state().abyssRun;
    return run
      ? {
          seed: run.seed,
          offerFloor: run.offerFloor || 0,
          blessings: run.blessings,
          active: run.stats?.active || []
        }
      : null;
  });
}

async function readSave(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), SAVE_KEY);
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    // 场景 1：清层弹出 3 张，键盘 1 选择；写回、重算、存档、刷新不重弹。
    {
      // seed 6 的第 5 层首卡固定为「坚韧」，顺带验证最大生命涨幅补当前血。
      const { context, page, errors } = await boot(browser, abyssSave({ seed: 6 }));
      await page.evaluate(() => {
        const state = window.__ONEKNIFE_E2E__.testApi.state();
        state.player.hp = Math.round(state.player.maxHp / 2);
      });
      const choices = await waitChoice(page);
      assert.equal(choices.length, 3, "清层应弹出 3 张不同祝福");
      assert.equal(new Set(choices).size, 3, "三选一不应重复");
      assert.equal(choices[0], "tough", `seed 6 首卡应为坚韧：${choices.join(",")}`);
      assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused), true, "三选一期间应暂停");
      const picked = choices[0];
      const beforePick = await page.evaluate(() => {
        const player = window.__ONEKNIFE_E2E__.testApi.state().player;
        return { hp: player.hp, maxHp: player.maxHp };
      });
      await page.keyboard.press("1");
      await page.locator("#abyssBlessingModal").waitFor({ state: "hidden", timeout: 3000 });
      await page.waitForFunction((id) => window.__ONEKNIFE_E2E__.testApi.state().abyssRun?.blessings?.some((b) => b.id === id), picked);
      const run = await readRun(page);
      assert.equal(run.blessings[0].id, picked, "键盘 1 应选中第一张");
      // 0.11.323：选完卡要立刻刷新「离开深层」格的丢失张数；区域导航签名不含祝福数，不刷就是旧值。
      // 选卡前该格是「本趟没拿祝福，可直接回」，选完必须变成 1 张（这条也锁 0 张的文案）。
      await page
        .waitForFunction(
          () => /本趟 1 张祝福清空/.test(document.querySelector("#regionList [data-abyss-leave] .region-progress")?.textContent || ""),
          null,
          { timeout: 4000 }
        )
        .catch(() => {});
      const leaveCell = await page.evaluate(() =>
        (document.querySelector("#regionList [data-abyss-leave] .region-progress")?.textContent || "").trim()
      );
      assert.match(leaveCell, /本趟 1 张祝福清空/, `选卡后离开格应刷新成 1 张：${leaveCell}`);
      assert.ok(
        run.active.some((entry) => entry.id === picked),
        "选中后 stats.active 应包含该祝福"
      );
      assert.equal(run.offerFloor, 5, "选中后应记录本层已抽");
      const afterPick = await page.evaluate(() => {
        const player = window.__ONEKNIFE_E2E__.testApi.state().player;
        return { hp: player.hp, maxHp: player.maxHp };
      });
      const expectMax = Math.round(beforePick.maxHp * 1.12);
      assert.equal(afterPick.maxHp, expectMax, `坚韧应把最大生命从 ${beforePick.maxHp} 抬到 ${expectMax}`);
      assert.equal(
        afterPick.hp,
        Math.min(expectMax, beforePick.hp + Math.max(0, expectMax - beforePick.maxHp)),
        `坚韧补血应同步：${beforePick.hp}/${beforePick.maxHp} -> ${afterPick.hp}/${afterPick.maxHp}`
      );
      assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused), false, "选完应恢复游戏");
      await page.waitForFunction(() => !document.getElementById("abyssBlessingLine")?.classList.contains("hidden"));
      const hudText = await page.locator("#abyssBlessingLine").innerText();
      assert.ok(hudText.includes("深层祝福"), `HUD 祝福条应显示：${hudText}`);
      assert.equal(await page.locator("#abyssBlessingLine .abyss-blessing-chip").count(), 1, "桌面 HUD 应显示 1 张祝福");
      assert.equal(await page.locator("#abyssBlessingLineMobile").isVisible(), false, "桌面不应显示手机端祝福条");
      const save = await readSave(page);
      assert.equal(save.abyssRun.offerFloor, 5, "offerFloor 应立即写入存档");
      assert.equal(save.abyssRun.blessings[0].id, picked, "祝福应立即写入存档");
      assert.equal("stats" in save.abyssRun, false, "运行时 stats 不应写进存档");

      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F5");
      await page.waitForTimeout(1200);
      assert.equal(await page.locator("#abyssBlessingModal").isVisible(), false, "已选过的层刷新后不应重弹");
      const reloaded = await readRun(page);
      assert.equal(reloaded.blessings[0].id, picked, "刷新后祝福应保留");
      assert.equal(reloaded.offerFloor, 5, "刷新后 offerFloor 应保留");
      assert.deepEqual(errors, [], `键盘场景页面异常：${errors.join(" | ")}`);
      await context.close();
      console.log(`ABYSS CHOICE keyboard | floor=5 | picked=${picked} | persist/reload PASS`);
    }

    // 场景 2：移动端 390×844 触屏点击第二张；卡片不出横向滚动。
    {
      const { context, page, errors } = await boot(browser, abyssSave({ floor: 10, seed: 777 }), { width: 390, height: 844 });
      const choices = await waitChoice(page);
      assert.equal(choices.length, 3, "移动端清层应弹出 3 张");
      const layout = await page.evaluate(() => {
        const box = document.querySelector(".abyss-blessing-box").getBoundingClientRect();
        const cards = [...document.querySelectorAll("#abyssBlessingCards [data-blessing-choice]")].map((card) => {
          const rect = card.getBoundingClientRect();
          return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, height: rect.height };
        });
        return {
          box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
          cards,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth
        };
      });
      assert.ok(layout.box.left >= -1 && layout.box.right <= 391, `移动端弹窗横向溢出：${JSON.stringify(layout.box)}`);
      assert.ok(
        layout.cards.every((card) => card.height >= 44),
        `移动端卡片触控高度不足：${JSON.stringify(layout.cards)}`
      );
      assert.ok(layout.scrollWidth <= layout.innerWidth + 1, `移动端页面横向滚动：${layout.scrollWidth}/${layout.innerWidth}`);
      const picked = choices[1];
      await page.locator("#abyssBlessingCards [data-blessing-choice]").nth(1).click();
      await page.locator("#abyssBlessingModal").waitFor({ state: "hidden", timeout: 3000 });
      await page.waitForFunction((id) => window.__ONEKNIFE_E2E__.testApi.state().abyssRun?.blessings?.some((b) => b.id === id), picked);
      const run = await readRun(page);
      assert.equal(run.blessings[0].id, picked, "点击第二张应选中第二张");
      assert.equal(run.offerFloor, 10, "第 10 层应记录 offerFloor");
      await page.waitForFunction(
        () => {
          const line = document.querySelector("#abyssBlessingLineMobile");
          return Boolean(line && !line.classList.contains("hidden") && getComputedStyle(line).display !== "none");
        },
        null,
        { timeout: 5000 }
      );
      assert.equal(await page.locator("#abyssBlessingLineMobile").isVisible(), true, "手机端应在地图标题下显示祝福条");
      assert.equal(await page.locator("#abyssBlessingLine").isVisible(), false, "手机端不应显示被裁切的玩家卡祝福条");
      const mobileLine = await page.locator("#abyssBlessingLineMobile").boundingBox();
      assert.ok(
        mobileLine && mobileLine.y >= 0 && mobileLine.y + mobileLine.height <= 844,
        `手机端祝福条不在视口内：${JSON.stringify(mobileLine)}`
      );
      assert.deepEqual(errors, [], `移动端场景页面异常：${errors.join(" | ")}`);
      await context.close();
      console.log(`ABYSS CHOICE touch | floor=10 | picked=${picked} | 390x844 PASS`);
    }

    // 场景 3：已完成但还没选（模拟选卡前刷新）→ 读档自动补弹。
    {
      const { context, page, errors } = await boot(browser, abyssSave({ floor: 5, seed: 909, completed: true }));
      const choices = await waitChoice(page);
      assert.equal(choices.length, 3, "待选祝福读档应补弹 3 张");
      assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused), true, "补弹期间应暂停");
      // 0.11.554：三选一期间按 K 不能在三选一面板后面偷开技能面板——否则选完卡后技能面板会突然露出来，
      // 世界停在 panel 暂停里，玩家以为选卡把游戏卡死了。应直接弹「先选一张深层祝福」的退路提示。
      await page.keyboard.press("k");
      await page
        .waitForFunction(() => /先选一张深层祝福/.test(document.querySelector("#toast")?.textContent || ""), null, { timeout: 3000 })
        .catch(() => {});
      const blessToast = await page.evaluate(() => document.querySelector("#toast")?.textContent || "");
      assert.equal(await page.locator("#skillModal").isVisible(), false, "三选一期间按 K 不应打开技能面板");
      assert.match(blessToast, /先选一张深层祝福/, `三选一期间按 K 应提示先选卡：${blessToast}`);
      await page.keyboard.press("Escape");
      assert.equal(await page.locator("#abyssBlessingModal").isVisible(), true, "Escape 不应关闭三选一");
      assert.equal(await page.locator("#skillModal").isVisible(), false, "Escape 被三选一捕获后也不应露出技能面板");
      await page.keyboard.press("3");
      await page.locator("#abyssBlessingModal").waitFor({ state: "hidden", timeout: 3000 });
      assert.equal(await page.locator("#skillModal").isVisible(), false, "选完卡后不应残留技能面板");
      assert.equal(await page.evaluate(() => window.__ONEKNIFE_E2E__.meta().paused), false, "正常选完卡应恢复游戏");
      assert.equal((await readRun(page)).blessings[0].id, choices[2], "键盘 3 应选中第三张");
      assert.deepEqual(errors, [], `补弹场景页面异常：${errors.join(" | ")}`);
      await context.close();
      console.log("ABYSS CHOICE recover | completed+unpicked reload PASS");
    }

    // 场景 4：全部满层时不再弹空面板，只记录 offerFloor。
    {
      const { context, page, errors } = await boot(browser, abyssSave({ floor: 5, seed: 123, blessings: ALL_MAX, completed: true }));
      await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().abyssRun?.offerFloor === 5, null, { timeout: 20000 });
      assert.equal(await page.locator("#abyssBlessingModal").isVisible(), false, "卡池已满不应弹空面板");
      const save = await readSave(page);
      assert.equal(save.abyssRun.offerFloor, 5, "满卡空池也应落盘 offerFloor");
      assert.equal(save.abyssRun.blessings.length, 10, "满卡祝福不应被清空");
      assert.deepEqual(errors, [], `满卡场景页面异常：${errors.join(" | ")}`);
      await context.close();
      console.log("ABYSS CHOICE full-pool | no empty modal | offerFloor saved PASS");
    }

    // 场景 5：非 5 倍数层清层不弹。
    {
      const { context, page, errors } = await boot(browser, abyssSave({ floor: 6, seed: 456, completed: true }));
      await page.waitForTimeout(1200);
      assert.equal(await page.locator("#abyssBlessingModal").isVisible(), false, "第 6 层不应弹三选一");
      assert.equal((await readRun(page)).offerFloor, 0, "第 6 层不应写 offerFloor");
      assert.deepEqual(errors, [], `非 5 层场景页面异常：${errors.join(" | ")}`);
      await context.close();
      console.log("ABYSS CHOICE floor-gate | floor=6 no modal PASS");
    }

    // 场景 6（0.11.322）：footer 必须报「已叠了哪些」（名字×层数），不能只报张数——
    // 玩家判断该补输出还是补生存，全靠这一行；同时验证 0 张与超 4 种两种退化的文案。
    {
      const { context, page, errors } = await boot(
        browser,
        abyssSave({
          floor: 5,
          seed: 6,
          blessings: [
            { id: "tough", stacks: 2 },
            { id: "edge", stacks: 1 }
          ]
        })
      );
      await waitChoice(page);
      const meta = await page.evaluate(() => document.getElementById("abyssBlessingMeta")?.textContent || "");
      assert.match(meta, /坚韧×2/, `footer 应报已有坚韧×2：${meta}`);
      assert.match(meta, /锋锐×1/, `footer 应报已有锋锐×1：${meta}`);
      assert.match(meta, /选择后立即存档/, `footer 应保留存档提示：${meta}`);
      assert.deepEqual(errors, [], `footer 摘要场景页面异常：${errors.join(" | ")}`);
      await context.close();
      console.log("ABYSS CHOICE meta summary | 坚韧×2 锋锐×1 PASS");
    }
    {
      const many = ALL_MAX.map((entry) => ({ id: entry.id, stacks: 1 }));
      const { context, page, errors } = await boot(browser, abyssSave({ floor: 5, seed: 6, blessings: many }));
      await waitChoice(page);
      const meta = await page.evaluate(() => document.getElementById("abyssBlessingMeta")?.textContent || "");
      assert.match(meta, /本轮已叠：/, `超 4 种也应给出摘要：${meta}`);
      assert.match(meta, /另 6 种/, `超 4 种应报剩余种类数：${meta}`);
      assert.deepEqual(errors, [], `footer 截断场景页面异常：${errors.join(" | ")}`);
      await context.close();
      console.log("ABYSS CHOICE meta summary | 截断 另 6 种 PASS");
    }
    // 场景 7（0.11.550）：第二张坚韧（1.12→1.24）最大生命要按 playerMaxHp() 真值算，不能再对旧上限二次取整。
    // 法师 Lv.41、无装备、无套装：基础生命 90 + 41×18 = 828；坚韧×1 → 927，坚韧×2 真值 round(828×1.24)=1027；
    // 旧写法 round(927×1.24/1.12)=1026，满血选卡后当前血停在 1026（永久少 1 点），存档也写 1026。
    {
      const save = abyssSave({ floor: 5, seed: 6, blessings: [{ id: "tough", stacks: 1 }], completed: true });
      save.classId = "mage";
      save.player.level = 41;
      save.equipment = {};
      save.player.equipment = {};
      save.player.maxHp = 927;
      save.player.hp = 927;
      const { context, page, errors } = await boot(browser, save);
      const choices = await waitChoice(page);
      assert.equal(choices[0], "tough", `seed 6 首卡应为坚韧：${choices.join(",")}`);
      const before = await page.evaluate(() => {
        const p = window.__ONEKNIFE_E2E__.testApi.state().player;
        return { hp: p.hp, maxHp: p.maxHp, level: p.level };
      });
      assert.equal(before.level, 41, `法师应保持 Lv.41：${JSON.stringify(before)}`);
      assert.equal(before.maxHp, 927, `坚韧×1 时法师 Lv.41 无装备最大生命应 927：${JSON.stringify(before)}`);
      await page.keyboard.press("1");
      await page.locator("#abyssBlessingModal").waitFor({ state: "hidden", timeout: 3000 });
      await page.waitForFunction(
        () => window.__ONEKNIFE_E2E__.testApi.state().abyssRun?.blessings?.some((b) => b.id === "tough" && b.stacks === 2),
        null,
        { timeout: 3000 }
      );
      const after = await page.evaluate(() => {
        const s = window.__ONEKNIFE_E2E__.testApi.state();
        const saved = JSON.parse(localStorage.getItem("oneknife999-prototype-save-v4") || "null");
        return { hp: s.player.hp, maxHp: s.player.maxHp, saveHp: saved?.player?.hp, saveMaxHp: saved?.player?.maxHp };
      });
      assert.equal(after.maxHp, 1027, `坚韧×2 真值最大生命应为 1027：${JSON.stringify(after)}`);
      assert.equal(after.hp, 1027, `满血选卡后应按真值补满到 1027，不能停在二次取整的 1026：${JSON.stringify(after)}`);
      assert.equal(after.saveMaxHp, 1027, `立即存档的最大生命也应为 1027：${JSON.stringify(after)}`);
      assert.equal(after.saveHp, 1027, `立即存档的当前生命也应为 1027：${JSON.stringify(after)}`);
      assert.deepEqual(errors, [], `坚韧二层场景页面异常：${errors.join(" | ")}`);
      await context.close();
      console.log("ABYSS CHOICE tough2 maxHp | mage Lv.41 927→1027 | PASS");
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
