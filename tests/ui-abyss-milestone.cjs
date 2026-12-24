// 0.11.264 深层里程碑阶梯：HUD 常驻「深层里程碑 N/33 · 下一站 Fxx · 最深 Fxx」。
// 背景：无尽深层是通关后的唯一去处，目标只有「每 10 层一次 toast」，玩家看不到自己在阶梯上的位置。
// 断言：① 深层层显示且数字正确（best 37 → 3/33、下一站 F40）
//       ② 打满 F330 → 33/33 + 上限文案
//       ③ 主线地图整行隐藏（不干扰 1–100 关信息密度）
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

// 造一份「正卡在 F37」的深层档：本层未通、不弹三选一（offerFloor 对齐当前层）。
function abyssSave(floor, best) {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = `abyss-F${floor}`;
  save.abyssFloor = floor;
  save.abyssBest = best;
  save.player.x = 480;
  save.player.y = 780;
  save.abyssRun = { seed: 424242, blessings: [], offerFloor: floor };
  save.mapProgress = save.mapProgress || {};
  save.mapProgress[`abyss-F${floor}`] = {
    kills: 0,
    need: 5,
    bossDefeated: false,
    completed: false,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: false,
    siteClaimed: false,
    killAnnounced: false,
    echoEarlyDefeated: false,
    bossMarksAwarded: false
  };
  return save;
}

async function bootCase(browser, save) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await gotoWithSave(page, BASE_URL, SAVE_KEY, save);
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId));
  // 里程碑行由懒包 render-hud-panels 自建，加载有延迟：等节点出现，别用固定 sleep 赌。
  await page.waitForFunction(() => Boolean(document.querySelector("#abyssMilestoneLine")), null, { timeout: 15000 });
  return { context, page, errors };
}

async function milestoneText(page) {
  return page.evaluate(() => {
    const line = document.querySelector("#abyssMilestoneLine");
    if (!line) return null;
    return { text: line.textContent || "", hidden: line.classList.contains("hidden") };
  });
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    // ① F37（best 37）→ 3/33，下一站 F40
    {
      const { context, page, errors } = await bootCase(browser, abyssSave(37, 37));
      try {
        const first = await milestoneText(page);
        assert.ok(first, "深层应插入 #abyssMilestoneLine");
        assert.equal(first.hidden, false, "深层不得隐藏里程碑行");
        assert.match(first.text, /深层里程碑\s*3\/33/, `F37 应记 3 个里程碑：${first.text}`);
        assert.match(first.text, /下一站\s*F40/, `下一站应为 F40：${first.text}`);
        assert.match(first.text, /最深\s*F37/, `最深应回读 abyssBest：${first.text}`);

        // ② 打满上限：best 330 → 33/33 + 上限文案
        const capped = await page.evaluate(async () => {
          const api = window.__ONEKNIFE_E2E__.testApi;
          const state = api.state();
          state.abyssBest = 330;
          api.renderAll();
          const line = document.querySelector("#abyssMilestoneLine");
          return line ? line.textContent || "" : null;
        });
        assert.match(capped, /深层里程碑\s*33\/33/, `上限应为 33/33：${capped}`);
        assert.match(capped, /F330\s*上限/, `上限文案应说明 F330 是终点：${capped}`);
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }

    // ②b 0.11.270：F330 清完是「内容尽头」，目标卡不得再写「深入第 331 层」（旧文案会让人反复按 T 撞封层）
    {
      const save = abyssSave(330, 330);
      save.mapProgress["abyss-F330"] = {
        ...save.mapProgress["abyss-F330"],
        kills: 5,
        need: 5,
        bossDefeated: true,
        completed: true,
        killAnnounced: true,
        completionAnnounced: true
      };
      const { context, page, errors } = await bootCase(browser, save);
      try {
        await page.waitForFunction(() => Boolean(document.querySelector("#mapObjectiveTitle")), null, { timeout: 15000 });
        const card = await page.evaluate(() => ({
          title: document.querySelector("#mapObjectiveTitle")?.textContent || "",
          text: document.querySelector("#mapObjectiveText")?.textContent || "",
          task: document.querySelector("#questDescription")?.textContent || "",
          state: document.querySelector("#mapObjectiveState")?.textContent || ""
        }));
        assert.match(card.title, /已到 F330 内容尽头/, `F330 清完的目标卡标题：${card.title}`);
        assert.match(card.text, /最后设计的一层/, `尽头说明应讲清没有下一层：${card.text}`);
        assert.ok(!/深入第 331 层/.test(card.title + card.task), `尽头层不得再提示进 F331：${card.title} / ${card.task}`);
        assert.equal(card.state, "内容尽头", `步骤行应写「内容尽头」：${card.state}`);
        // 0.11.271：整个 HUD 不得再出现「深入第 331」或「F331」——目标栏、任务链、区域导航曾各漏一处。
        const hud = await page.evaluate(() => {
          const root = document.querySelector("#hud") || document.body;
          return root.innerText || "";
        });
        assert.ok(!/深入第\s*331/.test(hud), `HUD 仍有「深入第 331 层」：${hud.match(/.{0,20}深入第\s*331.{0,20}/)?.[0]}`);
        assert.ok(!/F331/.test(hud), `HUD 仍有「F331」：${hud.match(/.{0,20}F331.{0,20}/)?.[0]}`);
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }

    // ②c 0.11.275：里程碑行常驻报「死于 中毒×3」（本趟深层死 ≥3 次才加，2 次不加）
    {
      const { context, page, errors } = await bootCase(browser, abyssSave(37, 37));
      try {
        const read = (deaths, since) =>
          page.evaluate(
            ({ deaths, since }) => {
              const api = window.__ONEKNIFE_E2E__;
              const st = api.testApi.state();
              st.player.abyssDeathsAt = since;
              st.player.deaths = since + deaths;
              st.diagnostics = st.diagnostics || {};
              st.diagnostics.deaths = Array.from({ length: deaths }, (_, i) => ({ killer: i < deaths - 1 ? "中毒" : "裂碑领主" }));
              api.testApi.renderAll();
              const line = document.querySelector("#abyssMilestoneLine");
              return line ? line.textContent || "" : "";
            },
            { deaths, since }
          );
        const three = await read(4, 4);
        assert.match(three, /死于 中毒×3/, `死亡 4 次应报本趟主要死因：${three}`);
        assert.match(three, /深层里程碑\s*3\/33/, `带死因后里程碑数字仍要在：${three}`);
        const two = await read(2, 10);
        assert.ok(!/死于/.test(two), `只死 2 次不该报死因：${two}`);
        // 主线地图：整行隐藏时也不许残留死因文案
        const idle = await page.evaluate(() => {
          const api = window.__ONEKNIFE_E2E__;
          api.testApi.state().abyssFloor = 0;
          api.testApi.state().currentMapId = "ash_outskirts";
          api.testApi.renderAll();
          const line = document.querySelector("#abyssMilestoneLine");
          return { hidden: line ? line.classList.contains("hidden") : null, text: line ? line.textContent || "" : "" };
        });
        assert.equal(idle.hidden, true, "主线必须隐藏里程碑行（即使刚报过死因）");
        assert.ok(!/死于/.test(idle.text) || idle.hidden, `隐藏行里不该有可见死因：${idle.text}`);
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }

    // ③ 主线地图不显示（隐藏而非残留旧数字）
    {
      const save = abyssSave(37, 37);
      save.currentMapId = "ash_outskirts";
      save.abyssFloor = 0;
      save.abyssBest = 0;
      const { context, page, errors } = await bootCase(browser, save);
      try {
        const mainline = await milestoneText(page);
        assert.ok(mainline, "主线也应插入节点（保持 DOM 稳定）");
        assert.equal(mainline.hidden, true, "主线必须隐藏里程碑行");
        assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
      } finally {
        await context.close();
      }
    }
    console.log("ui-abyss-milestone: PASS");
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error("ui-abyss-milestone: FAIL", error);
  process.exit(1);
});
