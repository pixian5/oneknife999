// 0.11.232：强化/拆解已迁到商店懒包，调用返回 Promise，evaluate 内必须 await（否则读到迁移前的中间态）。
// 0.11.155 回归：拆解链路（docs/03：返还 1 件基础材料 + 10% 价值金币）。
// 锁四件事：
//   1. 装备格有「拆」按钮，点击后该件从背包消失、金币 +round(value×0.1)、材料并入同名堆叠；
//   2. 消耗品 / 货币格不渲染「拆」（点下去只会弹「该物品不能拆解」，是纯误导）；
//   3. 材料格本身也没有「拆」；
//   4. 不存在的 id 调 salvagItem 被拒（日志 salvageBlocked），背包与金币不变。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.waitForFunction(() => document.querySelectorAll("#inventoryGrid .inventory-slot").length > 0, null, {
    timeout: 20000
  });

  const seed = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.player.gold = 500;
    st.inventory = [
      {
        id: "e2e-salvage-sword",
        slot: "weapon",
        name: "灰烬试刃",
        quality: "blue",
        color: "#78b6ec",
        power: 120,
        value: 300,
        desc: "e2e 拆解件"
      },
      { id: "e2e-salvage-potion", slot: "consumable", name: "生命药水", value: 90, desc: "e2e 消耗品" },
      { id: "e2e-salvage-material", slot: "material", name: "黑铁矿石", quality: "blue", color: "#78b6ec", count: 3, power: 0 }
    ];
    api.testApi.renderAll();
    return { gold: st.player.gold, count: st.inventory.length };
  });
  assert.equal(seed.count, 3, "种子背包没造出来");

  // 按钮渲染规则：装备有、消耗品与材料没有。
  const buttons = await page.evaluate(async () => {
    const read = (id) => {
      const slot = document.querySelector(`#inventoryGrid .salvage-btn[data-salvage-id="${id}"]`);
      return Boolean(slot);
    };
    return {
      sword: read("e2e-salvage-sword"),
      potion: read("e2e-salvage-potion"),
      material: read("e2e-salvage-material")
    };
  });
  assert.equal(buttons.sword, true, "装备格应该有「拆」按钮");
  assert.equal(buttons.potion, false, "消耗品格不该有「拆」按钮（点了只会弹不能拆解）");
  assert.equal(buttons.material, false, "材料格不该有「拆」按钮");

  // 真点击拆解：先滚进可视区，再点。
  const btn = page.locator('#inventoryGrid .salvage-btn[data-salvage-id="e2e-salvage-sword"]');
  await btn.scrollIntoViewIfNeeded();
  // 0.11.156 起「拆」是两段式（第一次只进确认态），这里点两次；确认态本身由 ui-salvage-confirm 单独覆盖。
  await btn.click();
  await page.waitForTimeout(120);
  await btn.click();
  await page.waitForTimeout(400);

  const after = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const material = st.inventory.find((entry) => entry.slot === "material");
    return {
      gold: st.player.gold,
      names: st.inventory.map((entry) => entry.name),
      materialCount: material?.count ?? 0,
      hasSword: st.inventory.some((entry) => entry.id === "e2e-salvage-sword")
    };
  });

  assert.equal(after.hasSword, false, "拆解后装备仍在背包里");
  assert.equal(after.materialCount, 4, `返还材料应并入同名堆叠（3→4），实际 ${after.materialCount}`);
  assert.equal(after.gold - seed.gold, 30, `应返还 10% 价值金币（300×0.1=30），实际 ${after.gold - seed.gold}`);
  assert.ok(after.names.includes("生命药水"), "拆解误伤了其他条目");

  // 拒绝分支：不存在的 id。
  const blocked = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const before = { gold: st.player.gold, count: st.inventory.length };
    await api.salvage("e2e-not-exist");
    return { before, after: { gold: st.player.gold, count: st.inventory.length } };
  });
  assert.deepEqual(blocked.after, blocked.before, "拆解不存在的 id 不应改动背包或金币");

  assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
  await context.close();
  await browser.close();
  console.log(JSON.stringify({ ok: true, buttons, goldGain: after.gold - seed.gold, materialCount: after.materialCount }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
