// 0.11.262 回归：首领/精英蓄力时若玩家仍在它的普攻范围内，玩家状态条必须出现「退 + 剩余秒数」。
// 背景：sim（balance-sim 的 MELEE_KITE / RANGED_KITE / RANGED_KITE_ELITE）证明「会不会躲」比数值更大——
// 战士 13.8 → 0.8 死/run、法师 11.0 → 2.4、道士 7.8 → 1.2。但玩家侧此前只有
// 「画面上的红环会收拢」这一个信号，战士 70 射程贴脸打时环就在脚下，最容易漏看。
// 本用例锁四件事：
//   A. 蓄力 + 在范围内 → 徽标可见，字是「退」，秒数来自真实 windup（0.5s）；
//   B. 同一蓄力状态下把人挪到 reach 之外 → 徽标立刻收起（不等蓄力结束）；
//   C. reach 口径跟着形态配置走：把首领形态换成远程（rangeMult 1.6）后，
//      原来「够不着」的距离会重新进范围——证明没有在懒包里镜像一份旧公式；
//   D. 设置面板里的「本局战绩」汇总行存在，且带死亡/通关/深层三个口径。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const chipState = (page) =>
  page.evaluate(() => {
    const chip = document.getElementById("statusDanger");
    return {
      exists: Boolean(chip),
      hidden: chip ? chip.classList.contains("hidden") : true,
      text: chip ? chip.textContent.trim() : "",
      stripHidden: document.getElementById("playerStatusStrip").classList.contains("hidden"),
      title: chip ? chip.getAttribute("title") : ""
    };
  });

// 直接摆位 + 冻结时间：paused 下 update() 只重绘不推进，windup 不会被 step 吃成出手。
const stage = (page, { pad, windup = 0.5, shape }) =>
  page.evaluate(
    ({ pad, windup, shape }) => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      api.setPaused(true);
      const st = api.state();
      const boss = st.entities.find((entity) => entity.boss);
      if (!boss) return { ok: false };
      boss.windup = windup;
      boss.windupTotal = 0.6;
      if (shape) boss.abilities = { ...(boss.abilities || {}), attack: shape };
      st.player.x = boss.x + boss.radius + pad;
      st.player.y = boss.y;
      st.player.hp = st.player.maxHp || st.player.hp;
      return { ok: true, radius: boss.radius, shape: boss.abilities?.attack || "normal" };
    },
    { pad, windup, shape }
  );

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await enterGame(page, BASE_URL);

    // A. 贴脸蓄力：半径外侧再 65px，落在 normal 形态 reach=(radius+70) 内。
    const near = await stage(page, { pad: 65 });
    assert.ok(near.ok, "第 1 关应存在区域首领");
    await page.waitForFunction(
      () => {
        const chip = document.getElementById("statusDanger");
        return chip && !chip.classList.contains("hidden");
      },
      null,
      { timeout: 8000 }
    );
    const shown = await chipState(page);
    assert.ok(shown.text.includes("退"), `徽标应写「退」，实际：${shown.text}`);
    assert.ok(/0\.5s/.test(shown.text), `徽标应显示真实剩余蓄力 0.5s，实际：${shown.text}`);
    assert.ok(shown.title.includes("蓄力"), `徽标 title 应说明蓄力，实际：${shown.title}`);
    assert.equal(shown.stripHidden, false, "有蓄力预警时玩家状态条应展开");

    // B. 同样在蓄力，但人撤到 reach 外（normal 形态 radius≈40 → reach≈110）→ 立刻收起。
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      const st = api.state();
      const boss = st.entities.find((entity) => entity.boss);
      st.player.x = boss.x + boss.radius + 100;
      st.player.y = boss.y;
    });
    await page.waitForFunction(() => document.getElementById("statusDanger")?.classList.contains("hidden"), null, {
      timeout: 8000
    });

    // C. 形态换成远程（rangeMult 1.6）：同一 100px 偏移重新落入 reach，预警必须跟着回来。
    await stage(page, { pad: 100, shape: "ranged" });
    await page.waitForFunction(
      () => {
        const chip = document.getElementById("statusDanger");
        return chip && !chip.classList.contains("hidden");
      },
      null,
      { timeout: 8000 }
    );
    // 收尾：撤掉蓄力并恢复时间，避免后续复用同一页面时继承冻结状态。
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__.testApi;
      const st = api.state();
      st.entities.forEach((entity) => {
        entity.windup = 0;
      });
      api.setPaused(false);
    });
    await page.waitForFunction(() => document.getElementById("statusDanger")?.classList.contains("hidden"), null, {
      timeout: 8000
    });

    // D. 设置面板的本局战绩汇总。
    await page.locator("#settingsBtn").click();
    await page.waitForFunction(() => !document.getElementById("settingsModal").classList.contains("hidden"), null, {
      timeout: 10000
    });
    await page.waitForFunction(() => document.querySelectorAll("#keybindList .skill-modal-tip").length > 0, null, {
      timeout: 20000
    });
    const tips = await page.evaluate(() =>
      Array.from(document.querySelectorAll("#keybindList .skill-modal-tip")).map((el) => el.textContent.trim())
    );
    assert.ok(tips.includes("本局战绩"), `设置面板应出现「本局战绩」标题，实际尾部：${tips.slice(-3).join(" | ")}`);
    const career = tips.find((text) => text.includes("死亡") && text.includes("最深深层"));
    assert.ok(career, "战绩行应同时给出死亡数与最深深层");
    assert.ok(/通关 \d+\/100 图/.test(career), `战绩行应给出通关进度，实际：${career}`);
    assert.ok(/Lv\.\d+/.test(career), `战绩行应给出等级，实际：${career}`);

    assert.deepEqual(errors, [], `页面不应抛错：${errors.join(" ; ")}`);
    console.log("UI OK | windup danger | 蓄力预警(范围内/范围外/远程形态) + 本局战绩汇总");
  } finally {
    await context.close();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
