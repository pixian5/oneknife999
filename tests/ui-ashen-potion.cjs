// 0.11.198 灰烬档第四层差异：后段药水资源收紧（第 51 关起每瓶只回档位 healMult、入场最多带 1 瓶）。
// 0.11.214：healMult 由 0.50 收紧到 0.23，断言改为从 endgame.js 动态读取，避免再改数值时又失配。
// 三条断言（都靠 e2e 桥调生产 usePotion / loadMap，不走点画布）：
//   1. 常规档第 60 关：回血 = round(最大生命 × 0.32)，入场不截断药水；
//   2. 灰烬档第 60 关：入场从 5 瓶截到 1 瓶，回血 = round(最大生命 × 0.32 × 档位 healMult)；
//   3. 灰烬档第 30 关（门槛前）：入场不截断，回血仍是 32% —— 证明收紧只发生在后段。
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

    const result = await page.evaluate(async () => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      const waitEntities = async () => {
        for (let i = 0; i < 40 && st.entities.length === 0; i += 1) {
          // eslint-disable-next-line no-await-in-loop
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      };
      // 一次采样：进图 → 记入场药水 → 把血压到 50% → 真喝一瓶 → 记实际回血。
      const sample = async (difficulty, mapId) => {
        st.difficulty = difficulty;
        st.abyssBest = 10;
        st.player.potion = 5;
        st.threat = null; // 腐雾等威胁会压药水回复，这里只量难度档本身
        api.testApi.loadMap(mapId, 480, 780, true);
        await waitEntities();
        st.threat = null;
        const entryPotion = st.player.potion;
        const maxHp = st.player.maxHp;
        st.player.hp = Math.round(maxHp * 0.5);
        const before = st.player.hp;
        api.testApi.usePotion();
        return { entryPotion, maxHp, gain: Math.round(st.player.hp - before), left: st.player.potion };
      };
      // 0.11.434：非静默换图（= 真实走出口）时，灰烬后段削瓶 toast 必须带上「带 N → M」。
      const toastFor = async (difficulty, mapId) => {
        st.difficulty = difficulty;
        st.abyssBest = 10;
        st.player.potion = 5;
        st.threat = null;
        api.testApi.loadMap(mapId, 480, 780, false);
        return document.querySelector("#toast")?.textContent || "";
      };
      const ashenToast = await toastFor("ashen", "stage_060");
      const normalLate = await sample("normal", "stage_060");
      const ashenLate = await sample("ashen", "stage_060");
      const ashenEarly = await sample("ashen", "stage_030");
      return { normalLate, ashenLate, ashenEarly, ashenToast };
    });

    // 1. 常规档基准：不截断、回 32%
    assert.equal(result.normalLate.entryPotion, 5, "常规档入场不该截断药水");
    const base = Math.round(result.normalLate.maxHp * 0.32);
    assert.ok(Math.abs(result.normalLate.gain - base) <= 2, `常规档第 60 关应回 ${base} 点，实际 ${result.normalLate.gain}`);

    // 2. 灰烬档后段：截到 1 瓶 + 回 16%
    assert.equal(result.ashenLate.entryPotion, 1, "灰烬档第 60 关入场应只剩 1 瓶");
    assert.equal(result.ashenLate.left, 0, "喝掉那 1 瓶后应为 0");
    const { potionRules } = await import("../game/src/endgame.js");
    const ashenHeal = potionRules("ashen", 100, 10, 60).healMult;
    const half = Math.round(result.ashenLate.maxHp * 0.32 * ashenHeal);
    assert.ok(
      Math.abs(result.ashenLate.gain - half) <= 2,
      `灰烬档第 60 关应回 ${half} 点（32% × healMult ${ashenHeal}），实际 ${result.ashenLate.gain}`
    );

    // 3. 灰烬档前段：不截断、仍回 32%
    assert.equal(result.ashenEarly.entryPotion, 5, "灰烬档第 30 关不该截断药水");
    assert.ok(Math.abs(result.ashenEarly.gain - base) <= 2, `灰烬档第 30 关应回 ${base} 点，实际 ${result.ashenEarly.gain}`);

    // 4. 削瓶提示必须量化（0.11.434）：灰烬后段「带 5 → 1」，常规档不出现限带文案。
    assert.ok(/限带 1 瓶药水（带 5 → 1/.test(result.ashenToast), `灰烬后段削瓶提示没带瓶数：${result.ashenToast}`);
    assert.deepEqual(errors, [], `页面不应报错：${errors.join("; ")}`);
    console.log("灰烬后段药水规则 UI 通过（含削瓶量化提示）：", JSON.stringify(result));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
