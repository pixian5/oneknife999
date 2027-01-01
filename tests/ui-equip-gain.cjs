// 0.11.312 回归：穿戴后要能立刻看出「这趟换完我强在哪」。
// 背景：穿戴是全局最高频动作，此前换完只看到「战力 N」和一句每次都念的
// 「死亡掉落资格仍按绑定与区域规则判定」——前者不含对比，后者只在第一次有意义。
// 本用例锁两条契约：① 日志写出真正变化的项（攻击/生命/防御，没变的不写）；
// ② 那句掉落规则每局只提示一次，之后只说「已装备」。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 造一组固定装备：身上白剑 power 50；包里一把 power 80 + hp20 + 防御3 的强剑，再一把 power 90 的替换件。
const seed = () => {
  const st = window.__ONEKNIFE_E2E__.testApi.state();
  st.player.equipment = {
    weapon: { id: "w-equipped", name: "身上长剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 50, desc: "测试" }
  };
  st.inventory = [
    {
      id: "i-up",
      name: "更强的剑",
      slot: "weapon",
      quality: "white",
      color: "#cdd6d5",
      power: 80,
      desc: "测试",
      affixes: [
        { key: "hp", value: 20 },
        { key: "defense", value: 3 }
      ]
    },
    { id: "i-next", name: "又一把剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 90, desc: "测试" }
  ];
  window.__ONEKNIFE_E2E__.testApi.renderAll();
};

// 在页面内点：背包可能落在折叠线以下，locator.click() 的命中测试会打空
// （HUD 层盖住背包），而穿戴委托只看 [data-item-index]，用 el.click() 更稳。
const equipByName = async (page, name) => {
  const ok = await page.evaluate((needle) => {
    const el = Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).find((node) =>
      (node.getAttribute("title") || "").includes(needle)
    );
    if (!el) return false;
    el.scrollIntoView({ block: "center" });
    el.click();
    return true;
  }, name);
  assert.ok(ok, `背包里找不到「${name}」`);
  await page.waitForTimeout(300);
};

const logText = (page) => page.evaluate(() => document.querySelector("#eventLog")?.textContent || "");
const toastText = (page) => page.evaluate(() => document.querySelector("#toast")?.textContent || "");

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(400);
    await ensureDeferredCss(page);
    await page.evaluate(seed);
    await page.waitForFunction(() => document.querySelectorAll("#inventoryGrid .inventory-slot").length === 12, null, { timeout: 8000 });

    // A. 换上一件强剑：日志要写净变化，且只写真的变了的项。
    await equipByName(page, "更强的剑");
    const firstLog = await logText(page);
    assert.ok(firstLog.includes("更强的剑"), `日志里没有这件装备：${firstLog.slice(-120)}`);
    // 攻击 = round((80-50)*0.9) = 27；生命 = 词缀 20；防御 = 词缀 3。
    assert.ok(firstLog.includes("攻击 +27"), `攻击净变化没写对：${firstLog.slice(-120)}`);
    assert.ok(firstLog.includes("生命 +20"), `生命净变化没写对：${firstLog.slice(-120)}`);
    assert.ok(firstLog.includes("防御 +3"), `防御净变化没写对：${firstLog.slice(-120)}`);

    // B. 第一次穿戴仍给全提示（新玩家需要知道掉落规则），但只能出现一次。
    const firstToast = await toastText(page);
    assert.ok(firstToast.includes("更强的剑") && firstToast.includes("已装备"), `第一次穿戴的提示丢了：${firstToast}`);
    assert.ok(firstToast.includes("死亡掉落资格"), `第一次穿戴应保留掉落规则提示：${firstToast}`);

    // C. 第二次穿戴：只说「已装备」，不再重复那句规则（高频噪音）。
    await equipByName(page, "又一把剑");
    // 提示条是队列（1.8s 一条），第一条会继续显示一会儿，等它换到第二条再断言。
    const secondToast = await page
      .waitForFunction(() => (document.querySelector("#toast")?.textContent || "").includes("又一把剑"), null, { timeout: 6000 })
      .then(() => toastText(page))
      .catch(() => toastText(page));
    assert.equal(secondToast, "又一把剑 已装备", `第二次穿戴的提示不对：${secondToast}`);
    assert.ok(!secondToast.includes("死亡掉落资格"), "掉落规则每局只应提示一次");
    // 90 比 80 强 10：「+10」这种逼着玩家自己算的数字不该出现，但换了件必须能看出来。
    const secondLog = await logText(page);
    assert.ok(secondLog.includes("又一把剑"), `第二次穿戴没进日志：${secondLog.slice(-120)}`);

    // D. 0.11.541：事件日志写满 8 条后，再记一条与上一条同文案的日志，列表仍要滚动更新。
    // 旧签名只有「条数|最后一条文案」：条数保持 8 且文案相同就早退，
    // 新条目（可能还换了 type 样式）不出现，被挤掉的最旧条目也一直赖在面板里。
    const duplicateLog = await page.evaluate(() => {
      const e2e = window.__ONEKNIFE_E2E__;
      const st = e2e.testApi.state();
      st.logs = ["日志一", "日志二", "日志三", "日志四", "日志五", "日志六", "日志七", "日志八"].map((message) => ({
        message,
        type: ""
      }));
      e2e.testApi.renderAll();
      const read = () => {
        const entries = Array.from(document.querySelectorAll("#eventLog .event-entry"));
        return {
          count: entries.length,
          topClass: entries[0]?.className || "",
          warnCount: entries.filter((el) => el.classList.contains("warn")).length,
          texts: entries.map((el) => el.textContent)
        };
      };
      const first = read();
      const pushSame = () => {
        st.logs.push({ message: "日志八", type: "warn" });
        st.logs = st.logs.slice(-8);
        e2e.testApi.renderAll();
      };
      pushSame();
      const second = read();
      pushSame();
      const third = read();
      return { first, second, third };
    });
    assert.equal(duplicateLog.first.count, 8, "事件日志初始应显示 8 条");
    assert.equal(duplicateLog.first.texts[0], "日志八", "事件日志应按最新在前排序");
    assert.equal(duplicateLog.first.texts[7], "日志一", "事件日志最底下应是最旧一条");
    assert.equal(duplicateLog.second.count, 8, "重复文案日志到达后仍应只保留 8 条");
    assert.equal(duplicateLog.second.texts[0], "日志八", "重复文案的新日志应出现在最上方");
    assert.ok(duplicateLog.second.topClass.includes("warn"), `重复文案换了 type 后样式应更新：${duplicateLog.second.topClass}`);
    assert.equal(duplicateLog.second.warnCount, 1, "重复文案的新日志应带 warn 样式");
    assert.ok(!duplicateLog.second.texts.includes("日志一"), "重复文案日志到达后最旧一条应被挤出面板");
    assert.equal(duplicateLog.second.texts.filter((text) => text === "日志八").length, 2, "重复文案日志到达后应同时保留新旧两条日志八");
    assert.equal(duplicateLog.third.count, 8, "再记一次相同文案与 type 时仍应只保留 8 条");
    assert.equal(duplicateLog.third.warnCount, 2, "第二次重复日志应追加第二条 warn 样式");
    assert.ok(!duplicateLog.third.texts.includes("日志二"), "第二次重复日志到达后次旧一条也应被挤出面板");
    assert.equal(duplicateLog.third.texts.filter((text) => text === "日志八").length, 3, "第二次重复日志到达后应保留三条日志八");

    assert.deepEqual(errors, [], `页面报错：${errors.join(" | ")}`);
    await context.close();
    console.log("PASS ui-equip-gain A-D");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(`FAIL ui-equip-gain：${error.message}`);
  process.exit(1);
});
