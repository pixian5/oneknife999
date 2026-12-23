// 0.11.153 回归：强化失败分支（+6 起 70% / +9 起 40% / +13 起 20%）此前零覆盖。
// 线上冒烟只能点到 +1~+5（必成），失败分支碰不到；单测只能验 enhanceQuote 的报价表。
// 这里用 e2e 注入骰子（__ONEKNIFE_E2E__.setEnhanceRoll）把「失败」变成确定事件，锁住四件事：
//   1. 失败不降级、不销毁：enhance 保持原级、装备仍在原槽位；
//   2. +10 起失败积累祝福值（tier 9~12 每失败 +12），+8 起仍照扣 1 件材料；
//   3. 金币按报价扣，不因失败退还；
//   4. 祝福值满 100 后即使骰子点满（0.9999）下一次也必成，且成功后祝福值清零。
// 0.11.232：强化/拆解已迁到商店懒包，调用返回 Promise，evaluate 内必须 await（否则读到中间态）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);

  // 造一个「+9 武器 + 满金币 + 1 件材料」的确定局面。
  // 直接改 state 而不用真实掉落，是为了让这条用例只依赖强化逻辑本身。
  const seed = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.gold = 100000;
    st.player.equipment.weapon = {
      id: "e2e-enhance-sword",
      slot: "weapon",
      name: "灰烬试刃",
      quality: "blue",
      color: "#78b6ec",
      power: 120,
      enhance: 9,
      blessing: 0
    };
    st.inventory = (st.inventory || []).filter((entry) => entry.slot !== "material");
    st.inventory.push({ id: "e2e-material-1", slot: "material", name: "黑铁矿石", count: 2, quality: "blue", power: 0 });
    api.testApi.renderAll();
    return {
      gold: st.player.gold,
      enhance: st.player.equipment.weapon.enhance,
      material: st.inventory.find((entry) => entry.slot === "material")?.count
    };
  });
  assert.equal(seed.enhance, 9, "种子局面没造出来：武器应是从 +9 起强化");
  assert.equal(seed.material, 2, "种子局面没造出来：材料应为 2 件");

  // 第一段：骰子 0.99 > 40%（+9→+10 档）→ 必失败。
  const fail = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    api.clearTimeline();
    api.setEnhanceRoll(0.99);
    const before = { gold: st.player.gold, material: st.inventory.find((e) => e.slot === "material")?.count ?? 0 };
    await api.enhance("weapon");
    const item = st.player.equipment.weapon;
    return {
      before,
      after: { gold: st.player.gold, material: st.inventory.find((e) => e.slot === "material")?.count ?? 0 },
      enhance: item?.enhance,
      blessing: item?.blessing || 0,
      stillEquipped: Boolean(item)
    };
  });

  assert.equal(fail.enhance, 9, `失败后等级被改了：${fail.enhance}（必须保持 +9，不降级）`);
  assert.equal(fail.stillEquipped, true, "失败后装备从槽位消失了（必须不销毁）");
  assert.equal(fail.blessing, 12, `+10 档失败应积累 12 点祝福值，实际 ${fail.blessing}`);
  assert.ok(fail.after.gold < fail.before.gold, "失败也应扣金币，实际金币没变");
  assert.equal(
    fail.after.material,
    fail.before.material - 1,
    `+8 起每次强化都扣 1 件材料，实际 ${fail.before.material}→${fail.after.material}`
  );
  // 注：强化日志走 logger.js（logInfo → 控制台/文件 sink），不进 render 的 eventTrace 时间线，
  // 所以这里不靠 timeline 判失败——「等级不变 + 祝福值 +12 + 材料少 1」本身就是失败分支的指纹。

  // 第二段：祝福值堆到 100 → 即使骰子 0.9999 也必成，且成功后祝福值清零。
  const blessed = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.equipment.weapon.blessing = 100;
    st.player.gold = 100000;
    api.clearTimeline();
    api.setEnhanceRoll(0.9999);
    await api.enhance("weapon");
    const item = st.player.equipment.weapon;
    return { enhance: item.enhance, blessing: item.blessing || 0, gold: st.player.gold };
  });
  assert.equal(blessed.enhance, 10, `祝福值满 100 时下一次必成，实际停在 +${blessed.enhance}`);
  assert.equal(blessed.blessing, 0, `强化成功后祝福值应清零，实际 ${blessed.blessing}`);

  // 第三段：普通成功路径（骰子 0）与失败路径对称，+10→+11 走 40% 档。
  const success = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.gold = 100000;
    // 第二段消耗了唯一的材料（+8 起每次都要），这里补回来，否则会被「需要材料」挡住。
    if (!(st.inventory || []).some((entry) => entry.slot === "material")) {
      st.inventory.push({ id: "e2e-material-2", slot: "material", name: "黑铁矿石", count: 1, quality: "blue", power: 0 });
    }
    api.setEnhanceRoll(0);
    const goldBefore = st.player.gold;
    await api.enhance("weapon");
    return { enhance: st.player.equipment.weapon.enhance, goldSpent: goldBefore - st.player.gold };
  });
  assert.equal(success.enhance, 11, `骰子 0 时应成功到 +11，实际 +${success.enhance}`);
  assert.ok(success.goldSpent > 0, "强化成功也要扣金币，实际没扣");

  // 第四段（0.11.155）：三条拒绝分支——上限 +15 / 金币不足 / +8 起缺材料。
  // 拒绝必须「一分钱不扣、等级不动」，否则玩家会在点不动的情况下看着金币掉。
  const rejects = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const item = st.player.equipment.weapon;
    const snapshot = () => ({ gold: st.player.gold, enhance: item.enhance, blessing: item.blessing || 0 });

    // ① 上限 +15
    item.enhance = 15;
    item.blessing = 0;
    st.player.gold = 100000;
    (st.inventory || []).push({ id: "e2e-material-3", slot: "material", name: "黑铁矿石", count: 1, quality: "blue", power: 0 });
    const atCapBefore = snapshot();
    api.setEnhanceRoll(0);
    await api.enhance("weapon");
    const atCapAfter = snapshot();

    // ② 金币不足（+14→+15 报价 round(70×1.5^15)=30667）
    item.enhance = 14;
    st.player.gold = 100;
    const poorBefore = snapshot();
    await api.enhance("weapon");
    const poorAfter = snapshot();

    // ③ +8 起缺材料（+9→+10 需要 1 件材料）
    item.enhance = 9;
    st.player.gold = 100000;
    st.inventory = (st.inventory || []).filter((entry) => entry.slot !== "material");
    const noMatBefore = snapshot();
    await api.enhance("weapon");
    const noMatAfter = snapshot();

    // 收尾把武器换成正常可强化状态，避免影响后续人工调试。
    item.enhance = 5;
    item.blessing = 0;
    st.player.gold = 100000;
    st.inventory.push({ id: "e2e-material-4", slot: "material", name: "黑铁矿石", count: 2, quality: "blue", power: 0 });
    api.testApi.renderAll();
    return { atCap: [atCapBefore, atCapAfter], poor: [poorBefore, poorAfter], noMat: [noMatBefore, noMatAfter] };
  });
  assert.deepEqual(rejects.atCap[1], rejects.atCap[0], "已到 +15 上限仍被扣费或改等级");
  assert.deepEqual(rejects.poor[1], rejects.poor[0], "金币不足时被扣费或改等级");
  assert.deepEqual(rejects.noMat[1], rejects.noMat[0], "+8 起缺材料时被扣费或改等级");

  // 收尾：把骰子恢复真实随机，避免影响同页面后续断言。
  await page.evaluate(async () => window.__ONEKNIFE_E2E__.setEnhanceRoll(null));

  assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
  await context.close();
  await browser.close();
  console.log(
    JSON.stringify(
      {
        ok: true,
        fail: { enhance: fail.enhance, blessing: fail.blessing, goldSpent: fail.before.gold - fail.after.gold },
        blessed,
        success
      },
      null,
      2
    )
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
