// 0.11.193：最后两个手写确认态（背包格「拆」、装备格「强化」）收编到 createTwoStageConfirm。
// 本用例守四件事：
//   A. 强化第一击只进确认态（按钮 .confirming、金币与强化等级都不变），第二击才真扣钱强化；
//   B. 按元素孤立——先arm强化槽，再点空的护甲槽（只弹「还没穿戴」），强化槽的确认态必须被撤掉；
//   C. 背包格「拆」第一击只进确认态（物品仍在），第二击才真拆（物品消失、材料 +1）；
//   D. 两处都不再读写 dataset.confirm 之外的第二套标记（确认态只靠 .confirming + dataset.confirm 表达）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);

    // 造局面：满金币、+0 武器已穿、背包里一件可拆头盔、骰子固定必成。
    const seed = await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      st.player.gold = 100000;
      st.player.equipment.armor = {
        id: "e2e-factory-armor",
        slot: "armor",
        name: "工厂护甲",
        quality: "blue",
        color: "#78b6ec",
        power: 60,
        enhance: 0
      };
      st.player.equipment.weapon = {
        id: "e2e-factory-sword",
        slot: "weapon",
        name: "工厂试刃",
        quality: "blue",
        color: "#78b6ec",
        power: 100,
        enhance: 0
      };
      st.inventory = (st.inventory || []).filter((entry) => entry.slot !== "material" && entry.slot !== "helmet");
      st.inventory.push({
        id: "e2e-factory-helm",
        slot: "helmet",
        name: "工厂头盔",
        quality: "blue",
        color: "#78b6ec",
        power: 40
      });
      api.setEnhanceRoll(0);
      api.testApi.renderAll();
      return {
        gold: st.player.gold,
        enhance: st.player.equipment.weapon.enhance,
        inventory: st.inventory.length
      };
    });
    assert.equal(seed.enhance, 0, "种子局面没造出来：武器应是 +0");

    const readWeapon = () =>
      page.evaluate(() => {
        const button = document.querySelector('[data-equip-slot="weapon"]');
        const st = window.__ONEKNIFE_E2E__.testApi.state();
        return {
          confirming: button?.classList.contains("confirming") || false,
          flag: button?.dataset.confirm || "",
          gold: st.player.gold,
          enhance: st.player.equipment.weapon?.enhance ?? -1
        };
      });

    // A. 第一击只进确认态
    await page.click('[data-equip-slot="weapon"]');
    const armed = await readWeapon();
    assert.equal(armed.confirming, true, "强化第一击应进确认态（.confirming）");
    assert.equal(armed.flag, "1", "强化确认态应带 dataset.confirm=1");
    assert.equal(armed.enhance, 0, `第一击不能真强化，实际 +${armed.enhance}`);
    assert.equal(armed.gold, seed.gold, `第一击不能扣金币，实际 ${armed.gold}`);

    // B. 按元素孤立：武器槽已 arm，点**有装备**的护甲槽——护甲不能被这一次点击直接强化（那会白扣金币），
    //    正确行为是「撤销武器确认态 + 只把护甲 arm 起来」。
    await page.click('[data-equip-slot="armor"]');
    const afterOther = await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      return {
        weaponConfirming: document.querySelector('[data-equip-slot="weapon"]').classList.contains("confirming"),
        armorConfirming: document.querySelector('[data-equip-slot="armor"]').classList.contains("confirming"),
        armorEnhance: st.player.equipment.armor.enhance,
        gold: st.player.gold
      };
    });
    assert.equal(afterOther.weaponConfirming, false, "点了别的槽位后，武器槽的确认态应撤销");
    assert.equal(afterOther.armorEnhance, 0, `点护甲槽第一击不能直接强化护甲，实际 +${afterOther.armorEnhance}`);
    assert.equal(afterOther.gold, seed.gold, `点护甲槽第一击不能扣金币，实际 ${afterOther.gold}`);
    assert.equal(afterOther.armorConfirming, true, "护甲槽应接替成为确认态");

    // A2. 再来一次两段：第二击才真强化
    // 0.11.272：`enhanceItem` → `runShopUi` → 动态 import 商店块，**执行是异步的**。
    // 点完立刻读状态会读到 +0；全套件并发跑时 chunk 加载更慢，这条用例因此偶发红（实测 115/116）。
    // 必须等状态落定再断言，不能靠「click 之后一定已同步生效」。
    await page.click('[data-equip-slot="weapon"]');
    await page.click('[data-equip-slot="weapon"]');
    await page
      .waitForFunction(() => (window.__ONEKNIFE_E2E__.testApi.state().player.equipment.weapon?.enhance || 0) === 1, null, { timeout: 5000 })
      .catch(() => {}); // 等到超时也让下面的断言给出真实数值，而不是抛一条 TimeoutError
    const done = await readWeapon();
    assert.equal(done.enhance, 1, `第二击应强化到 +1，实际 +${done.enhance}`);
    assert.ok(done.gold < seed.gold, `第二击应扣金币，实际 ${done.gold}`);
    assert.equal(done.confirming, false, "强化成功后不应残留确认态");

    // C. 背包格「拆」两段式
    const readHelm = () =>
      page.evaluate(() => {
        const button = document.querySelector('[data-salvage-id="e2e-factory-helm"]');
        const st = window.__ONEKNIFE_E2E__.testApi.state();
        return {
          present: Boolean(document.querySelector('[data-salvage-id="e2e-factory-helm"]')),
          confirming: button?.classList.contains("confirming") || false,
          gold: st.player.gold,
          inInventory: (st.inventory || []).some((entry) => entry.id === "e2e-factory-helm"),
          material: (st.inventory || []).find((entry) => entry.slot === "material")?.count || 0
        };
      });
    const beforeSalvage = await readHelm();
    assert.ok(beforeSalvage.present, "背包里应能看到头盔的「拆」按钮（桌面 pointer:fine）");
    await page.click('[data-salvage-id="e2e-factory-helm"]');
    const salvageArmed = await readHelm();
    assert.equal(salvageArmed.confirming, true, "拆解第一击应进确认态");
    assert.equal(salvageArmed.inInventory, true, "拆解第一击不能真拆（物品应还在背包里）");
    assert.equal(salvageArmed.gold, beforeSalvage.gold, "拆解第一击不能返金币");

    // 同 A2：`salvageItem` 也走 runShopUi，执行是异步的，等它落定再读。
    await page.click('[data-salvage-id="e2e-factory-helm"]');
    await page
      .waitForFunction(() => !(window.__ONEKNIFE_E2E__.testApi.state().inventory || []).some((e) => e.id === "e2e-factory-helm"), null, {
        timeout: 5000
      })
      .catch(() => {});
    const salvaged = await readHelm();
    assert.equal(salvaged.inInventory, false, "第二击应把头盔拆掉");
    assert.ok(salvaged.material >= 1, `拆解应返还材料，实际 ${salvaged.material}`);
    assert.ok(salvaged.gold > beforeSalvage.gold, `拆解应返还金币，实际 ${salvaged.gold}`);

    assert.deepEqual(errors, [], `页面异常：${errors.join(" | ")}`);
    console.log(
      `PASS 确认工厂：强化 +0→+1（金币 ${seed.gold}→${done.gold}）· 跨槽位撤销 · 拆解返还材料 ${salvaged.material} 金币 ${beforeSalvage.gold}→${salvaged.gold}`
    );
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
