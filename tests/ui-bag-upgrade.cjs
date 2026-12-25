// 0.11.313 回归：背包「只看更强」筛选。
// 背景：清包时真正要回答的是「哪些能直接扔」。0.11.306 的排序把强的顶上来，但弱件仍占着后半屏，
// 还得一格一格看 ±N。筛选只留「比当前穿戴强」的装备（材料仍保留，它不参与强弱比较）。
// 本用例锁五条契约：① 筛选只筛装备、材料保留；② 计数行必须写明「更强 N 件」（否则像背包空了）；
// ③ `data-item-index` 仍指回原数组下标；④ 状态挺得过重渲染（换装会触发 renderAll）；
// ⑤ 手机三颗按钮都要 44px 且互不遮挡（工具行只有 192px 宽，必须换行）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const seed = () => {
  const st = window.__ONEKNIFE_E2E__.testApi.state();
  st.player.equipment = {
    weapon: { id: "w-equipped", name: "身上长剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 50, desc: "测试" }
  };
  st.inventory = [
    { id: "i-up", name: "更强的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 80, desc: "测试" },
    { id: "i-down", name: "更弱的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 30, desc: "测试" },
    { id: "i-same", name: "同级的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 50, desc: "测试" },
    { id: "i-mat", name: "黑铁矿石", slot: "material", quality: "white", color: "#cdd6d5", power: 0, desc: "测试", count: 2 }
  ];
  window.__ONEKNIFE_E2E__.testApi.renderAll();
};

// 只读「非空格」的名字，用来判断筛掉了谁。
const visible = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot"))
      .map((el) => ({ title: el.getAttribute("title") || "", index: el.dataset.itemIndex, empty: el.classList.contains("empty") }))
      .filter((slot) => !slot.empty)
      .map((slot) => ({ name: slot.title.split("：")[0], index: slot.index }))
  );

const countText = (page) => page.evaluate(() => document.querySelector("#inventoryCount")?.textContent || "");
// 工具行常落在折叠线以下（1280×900 里 y≈1148），必须先滚进来再点——
// 直接读 boundingBox 再点会打到视口外（elementFromPoint 返回 null）。
const tapUpgrade = async (page) => {
  const button = page.locator("#inventoryGrid .bag-upgrade");
  await button.scrollIntoViewIfNeeded();
  await button.click();
  await page.waitForTimeout(250);
};

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const errors = [];
  try {
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await desktop.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(400);
    await ensureDeferredCss(page);
    await page.evaluate(seed);
    await page.waitForFunction(() => document.querySelector("#inventoryGrid .bag-upgrade") !== null, null, { timeout: 8000 });

    // A：默认全显示（等于没开筛选）。
    const all = await visible(page);
    assert.equal(all.length, 4, `默认应显示 4 件：${JSON.stringify(all)}`);
    assert.deepEqual(
      all.map((slot) => slot.name).sort(),
      ["更强的剑", "更弱的剑", "同级的剑", "黑铁矿石"].sort(),
      `默认显示不对：${JSON.stringify(all)}`
    );

    // B：开筛选——只留更强的那件，材料保留；弱件与同级件消失。
    await tapUpgrade(page);
    const filtered = await visible(page);
    assert.deepEqual(
      filtered.map((slot) => slot.name).sort(),
      ["更强的剑", "黑铁矿石"].sort(),
      `筛选后应只剩「更强的剑 + 材料」：${JSON.stringify(filtered)}`
    );

    // C：计数行必须写明「更强 N 件」，否则 12 格空着会被读成背包空了。
    const count = await countText(page);
    assert.ok(count.includes("更强 1 件"), `筛选后计数行没写件数：${count}`);

    // D：`data-item-index` 仍指回原数组下标（i-up 在 seed 里是第 0 件），否则点到的格子和穿上的东西错位。
    const upSlot = filtered.find((slot) => slot.name === "更强的剑");
    assert.equal(upSlot.index, "0", `更强的剑的下标不对：${upSlot.index}`);

    // E：开着筛选换装 → 换完不再有更强的件，筛选状态必须挺过这次重渲染（renderAll）。
    await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).find((node) =>
        (node.getAttribute("title") || "").includes("更强的剑")
      );
      el.click();
    });
    await page.waitForTimeout(400);
    const equippedAfter = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.equipment.weapon?.name);
    assert.equal(equippedAfter, "更强的剑", `点格子没穿上：${equippedAfter}`);
    const afterEquip = await visible(page);
    assert.deepEqual(
      afterEquip.map((slot) => slot.name),
      ["黑铁矿石"],
      `换装后筛选状态丢了：${JSON.stringify(afterEquip)}`
    );
    // 0.11.316：筛到 0 件时不能再写「更强 0 件」——12 格全空会被读成背包坏了，要明确说「是筛掉的」。
    assert.ok((await countText(page)).includes("暂无更强的装备"), `筛到 0 件时缺空态说明：${await countText(page)}`);

    // F：再点一次回到全显示。
    await tapUpgrade(page);
    const restored = await visible(page);
    assert.equal(restored.length, 4, `关掉筛选后应恢复 4 件：${JSON.stringify(restored)}`);
    assert.ok(!(await countText(page)).includes("更强"), `关掉筛选后计数行不该再写件数：${await countText(page)}`);
    await desktop.close();

    // G：手机档——工具行只有 192px，三颗按钮必须换行且互不遮挡，触摸目标 44px。
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const phone = await mobile.newPage();
    phone.on("pageerror", (error) => errors.push(error.message));
    await phone.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await phone.locator('[data-class="warrior"]').tap();
    await phone.waitForTimeout(400);
    await ensureDeferredCss(phone);
    await phone.waitForFunction(() => !document.body.classList.contains("class-revealing"), null, { timeout: 8000 });
    await phone.evaluate(seed);
    await phone.waitForFunction(() => document.querySelector("#inventoryGrid .bag-upgrade") !== null, null, { timeout: 8000 });
    const boxes = await phone.evaluate(() =>
      ["bag-sort", "bag-upgrade", "salvage-weak"].map((cls) => {
        const el = document.querySelector(`#inventoryGrid .${cls}`);
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return { cls, height: rect.height, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      })
    );
    for (const box of boxes) {
      assert.ok(box, `手机上缺了 ${JSON.stringify(boxes)}`);
      assert.ok(box.height >= 44, `手机上 ${box.cls} 只有 ${box.height}px 高`);
    }
    const overlaps = (a, b) => !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1);
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        assert.equal(overlaps(boxes[i], boxes[j]), false, `手机上 ${boxes[i].cls} 与 ${boxes[j].cls} 叠在一起了`);
      }
    }
    // 手机上也真的能筛：点一下，弱件与同级件消失。
    await phone.locator("#inventoryGrid .bag-upgrade").tap();
    await phone.waitForTimeout(300);
    const phoneFiltered = await visible(phone);
    assert.deepEqual(
      phoneFiltered.map((slot) => slot.name).sort(),
      ["更强的剑", "黑铁矿石"].sort(),
      `手机上筛选没生效：${JSON.stringify(phoneFiltered)}`
    );
    await mobile.close();

    assert.deepEqual(errors, [], `页面报错：${errors.join(" | ")}`);
    console.log("PASS ui-bag-upgrade A-G：只筛装备/材料保留/计数行/下标/换装保留状态/手机换行 44px");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(`FAIL ui-bag-upgrade：${error.message}`);
  process.exit(1);
});
