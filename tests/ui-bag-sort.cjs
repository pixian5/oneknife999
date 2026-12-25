// 0.11.306 回归：背包「排序：战力」。
// 背景：12 格一直按拾取顺序排，强件弱件混在一起；战力序把最强的顶到最前，材料仍排最后。
// 本用例锁五条契约：① 默认仍是拾取顺序；② 点一下变战力降序、材料仍在最后；
// ③ 排序后 `data-item-index` 仍指回原数组下标（否则点到的格子和穿上的东西会错位）；
// ④ 再点回默认；⑤ 触屏上两颗按钮都是 44px。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 拾取顺序刻意打乱：中间强、开头弱、末尾最强，材料夹在中间。
const seed = () => {
  const st = window.__ONEKNIFE_E2E__.testApi.state();
  st.player.equipment = {};
  st.inventory = [
    { id: "g1", name: "磨损短剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 10, desc: "测试" },
    { id: "m1", name: "黑铁矿石", slot: "material", quality: "white", color: "#cdd6d5", power: 0, desc: "测试", count: 2 },
    { id: "g2", name: "精铁长剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 70, desc: "测试" },
    { id: "g3", name: "布甲", slot: "armor", quality: "white", color: "#cdd6d5", power: 40, desc: "测试" },
    { id: "g4", name: "古铁盔", slot: "helmet", quality: "white", color: "#cdd6d5", power: 100, desc: "测试" }
  ];
  window.__ONEKNIFE_E2E__.testApi.renderAll();
};

const readBag = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).map((el) => ({
      title: el.getAttribute("title") || "",
      index: el.dataset.itemIndex === undefined ? null : Number(el.dataset.itemIndex),
      empty: el.classList.contains("empty")
    }))
  );

// 只留「有东西的格」，按 DOM 顺序取名字（名字在 title 里，格子里只有战力/数量）。
const names = (bag) => bag.filter((slot) => !slot.empty).map((slot) => (slot.title || "").split(/[：:（(]/)[0].trim());

const sortButton = (page) => page.locator("#inventoryGrid .bag-sort");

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
    await page.waitForFunction(() => document.querySelectorAll("#inventoryGrid .inventory-slot").length === 12, null, {
      timeout: 8000
    });

    // A：默认是拾取顺序（装备按原顺序，材料在最后）。
    const before = await readBag(page);
    assert.deepEqual(
      names(before),
      ["磨损短剑", "精铁长剑", "布甲", "古铁盔", "黑铁矿石"],
      `默认顺序应是拾取顺序（材料垫底）：${names(before).join("/")}`
    );
    assert.equal(await sortButton(page).textContent(), "排序：默认", "默认态按钮文案不对");

    // B：点一下 → 战力降序，材料仍在最后。
    await sortButton(page).click();
    await page.waitForTimeout(250);
    const sorted = await readBag(page);
    assert.deepEqual(names(sorted), ["古铁盔", "精铁长剑", "布甲", "磨损短剑", "黑铁矿石"], `战力序不对：${names(sorted).join("/")}`);
    assert.equal((await sortButton(page).textContent()) || "", "排序：战力", "切到战力序后按钮文案没变");

    // C：排序只改显示顺序，`data-item-index` 必须仍指回原数组下标——否则点「古铁盔」会穿上别人。
    const helmetSlot = sorted.find((slot) => slot.title.startsWith("古铁盔"));
    assert.ok(helmetSlot, "战力序里找不到古铁盔");
    await page.evaluate((index) => {
      const el = document.querySelector(`#inventoryGrid .inventory-slot[data-item-index="${index}"]`);
      el.click();
    }, helmetSlot.index);
    await page.waitForTimeout(250);
    const equipped = await page.evaluate(() => window.__ONEKNIFE_E2E__.testApi.state().player.equipment?.helmet?.name || null);
    assert.equal(equipped, "古铁盔", `点排序后的格子穿错了东西：${equipped}`);

    // D：排序状态要能挺过其它重渲染（换装会触发 renderAll）。
    const stillSorted = await readBag(page);
    assert.equal(stillSorted.filter((slot) => !slot.empty).length, 4, `换装后背包格数不对：${names(stillSorted).join("/")}`);
    assert.equal((await sortButton(page).textContent()) || "", "排序：战力", "换装后排序状态被重置了");

    // E：再点回默认（装备按原顺序，材料仍垫底）。
    await sortButton(page).click();
    await page.waitForTimeout(250);
    const back = await readBag(page);
    assert.deepEqual(names(back), ["磨损短剑", "精铁长剑", "布甲", "黑铁矿石"], `切回默认顺序不对：${names(back).join("/")}`);

    // F：触屏档——排序与拆弱都要 44px，且不互相压住。
    // 0.11.313：工具行加了「只看更强」后，手机列宽 192px 放不下三颗，改为换行布局，
    // 所以这里不再断言「同一行」，改成两两不重叠（几何意图不变，布局实现变了）。
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const touch = await phone.newPage();
    touch.on("pageerror", (error) => errors.push(error.message));
    await touch.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await touch.locator('[data-class="warrior"]').tap();
    await touch.waitForTimeout(400);
    await ensureDeferredCss(touch);
    await touch.waitForFunction(() => !document.body.classList.contains("class-revealing"), null, { timeout: 8000 });
    await touch.evaluate(seed);
    await touch.waitForFunction(() => document.querySelector("#inventoryGrid .bag-sort") !== null, null, { timeout: 8000 });
    const boxes = await touch.evaluate(() => {
      const rect = (selector) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const box = el.getBoundingClientRect();
        return { height: box.height, width: box.width, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
      };
      return {
        sort: rect("#inventoryGrid .bag-sort"),
        upgrade: rect("#inventoryGrid .bag-upgrade"),
        weak: rect("#inventoryGrid .salvage-weak")
      };
    });
    const overlaps = (a, b) => !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1);
    const measured = [
      ["sort", boxes.sort],
      ["upgrade", boxes.upgrade],
      ["weak", boxes.weak]
    ].filter(([, box]) => box);
    for (const [name, box] of measured) {
      assert.ok(box.height >= 44, `触屏上 ${name} 按钮只有 ${box.height}px 高`);
    }
    for (let i = 0; i < measured.length; i += 1) {
      for (let j = i + 1; j < measured.length; j += 1) {
        assert.equal(overlaps(measured[i][1], measured[j][1]), false, `触屏上 ${measured[i][0]} 与 ${measured[j][0]} 叠在一起了`);
      }
    }
    await touch.locator("#inventoryGrid .bag-sort").tap();
    await touch.waitForTimeout(250);
    assert.equal((await readBag(touch)).filter((slot) => !slot.empty)[0].title.startsWith("古铁盔"), true, "触屏上点排序没生效");
    await phone.close();

    assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
    console.log("PASS ui-bag-sort：默认顺序 + 战力降序 + 下标不错位 + 状态保留 + 触屏 44px");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL ui-bag-sort：", error.message);
  process.exit(1);
});
