// 0.11.199 灰烬档第五层差异：首领残血「灰烬形态」（生命 ≤50% 后攻击 ×1.2）。
// 两条端到端断言（同一张图、同一只首领，只改难度档与血量）：
//   1. 灰烬档：首领血量打到 40% 后真的出手一次 → `boss.ashPhase` 被点亮，且日志出现「灰烬形态」；
//   2. 正向对照（常规档）：同样打到 40%，同样等到真实出手，`ashPhase` 必须保持 false。
// 只看 flag 不看数字：伤害数值受形态/多段/回响影响，数字断言会假红；数值本身由单测锁死。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave } = require("./seed-save.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE = path.join(__dirname, "..", "saves", "warrior-100-complete.json");

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await gotoWithSave(page, BASE_URL, SAVE_KEY, JSON.parse(fs.readFileSync(SAVE, "utf8")));
    await enterGame(page, BASE_URL);

    // 在指定难度下把首领压到 40% 血，站到它身边等它真的出手，返回是否点亮灰烬形态。
    const runCase = async (difficulty, mapId) =>
      page.evaluate(
        async ({ difficulty: diff, mapId: id }) => {
          const api = window.__ONEKNIFE_E2E__;
          const st = api.testApi.state();
          st.difficulty = diff;
          st.abyssBest = 10;
          api.testApi.loadMap(id, 480, 400, true);
          for (let i = 0; i < 40 && st.entities.length === 0; i += 1) {
            // eslint-disable-next-line no-await-in-loop
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          const boss = st.entities.find((entity) => entity.alive && entity.boss);
          if (!boss) return { ok: false, reason: "没有首领" };
          boss.hp = Math.round(boss.maxHp * 0.4);
          // 站到首领身边（承伤半径 = 双方半径 + 70），并保持血量充足，只为看它是否点亮形态。
          const waitStrike = async () => {
            const startHp = st.player.hp;
            // 0.11.389：200×50ms=10s 太紧——实测灰烬形态在第 10 秒（t≈12989）才点亮，
            // 单跑能过、连续跑/套件里就偶发红（0.11.388 复跑 134/135 的唯一一条）。
            // 放宽到 400 次（20s）：断言内容不变，只给首领的攻击节奏留余量。
            for (let i = 0; i < 400; i += 1) {
              st.player.hp = st.player.maxHp;
              st.player.x = boss.x + 10;
              st.player.y = boss.y;
              // 0.11.274：原来「被打中一次」就 break，全套件并发时出现过挨打已发生、
              // 但灰烬形态要下一帧才点亮的偶发红。改成只等 ashPhase（玩家血量每轮都回满，
              // 不会被打死），最多等 10 秒；真不点亮仍由下面的断言报红。
              if (boss.ashPhase) break;
              // eslint-disable-next-line no-await-in-loop
              await new Promise((resolve) => setTimeout(resolve, 50));
            }
            return { ashPhase: Boolean(boss.ashPhase), hpLeft: st.player.hp };
          };
          const result = await waitStrike();
          const logs = (api.timeline ? api.timeline(60) : []).map((entry) => JSON.stringify(entry)).join(" ");
          return { ok: true, boss: boss.name, ...result, logs };
        },
        { difficulty, mapId }
      );

    const ashen = await runCase("ashen", "stage_020");
    assert.equal(ashen.ok, true, ashen.reason || "灰烬档用例未跑起来");
    assert.equal(ashen.ashPhase, true, `灰烬档首领残血后应点亮灰烬形态（${ashen.boss}）`);
    assert.match(ashen.logs, /灰烬形态：首领残血，攻击力 ×1\.2/, "灰烬形态应在日志里留下一条记录");

    const normal = await runCase("normal", "stage_020");
    assert.equal(normal.ok, true, normal.reason || "常规档对照未跑起来");
    assert.equal(normal.ashPhase, false, `常规档首领残血不该点亮灰烬形态（${normal.boss}）`);

    assert.deepEqual(errors, [], `页面不应报错：${errors.join("; ")}`);
    console.log("首领灰烬形态 UI 通过：", JSON.stringify({ ashen, normal }));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
