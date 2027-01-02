// 0.11.304 回归：背包格左下角「比当前穿戴强/弱多少」。
// 背景：桌面能悬停 title 逐件对比，手机上只能一件件长按详情条看战力——12 格要拆谁全靠猜。
// 本用例锁住四条契约：强 → +N（绿）、弱 → −N（红）、同级不标、材料格不标；
// 另外锁住「标不挡拆按钮」与「触屏下同样可见」。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 造一组固定背包：比穿戴强 / 弱 / 同级 各一件，外加一种材料。
const seed = () => {
  const st = window.__ONEKNIFE_E2E__.testApi.state();
  st.player.equipment = {
    weapon: { id: "w-equipped", name: "身上长剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 50, desc: "测试" }
  };
  st.inventory = [
    { id: "i-up", name: "更强的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 80, desc: "测试" },
    { id: "i-down", name: "更弱的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 30, desc: "测试" },
    { id: "i-same", name: "同级的剑", slot: "weapon", quality: "white", color: "#cdd6d5", power: 50, desc: "测试" },
    { id: "i-mat", name: "黑铁矿石", slot: "material", quality: "white", color: "#cdd6d5", power: 0, desc: "测试", count: 3 }
  ];
  window.__ONEKNIFE_E2E__.testApi.renderAll();
};

const readSlots = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).map((el) => {
      const badge = el.querySelector(".slot-delta");
      const salvage = el.querySelector(".salvage-btn");
      return {
        text: (el.textContent || "").trim(),
        // 格子只显示战力/差值，物品名在 title 里——按 title 认件，别靠顺序猜。
        title: el.getAttribute("title") || "",
        delta: badge ? badge.textContent : null,
        up: badge ? badge.classList.contains("up") : false,
        down: badge ? badge.classList.contains("down") : false,
        badgeBox: badge ? badge.getBoundingClientRect().toJSON() : null,
        salvageBox: salvage ? salvage.getBoundingClientRect().toJSON() : null
      };
    })
  );

const overlaps = (a, b) => Boolean(a && b) && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const errors = [];
  try {
    // 桌面：四条基本契约 + 不遮挡拆解按钮。
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await desktop.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(400);
    // 本用例要量几何（差值标与拆按钮是否重叠），必须先等 deferred CSS 落地，
    // 否则量到的是没有样式的布局（boot-deferred-css 守卫会直接把这条用例判红）。
    await ensureDeferredCss(page);
    await page.evaluate(seed);
    await page.waitForFunction(() => document.querySelectorAll("#inventoryGrid .inventory-slot").length === 12, null, { timeout: 8000 });

    const slots = await readSlots(page);
    const up = slots.find((slot) => slot.title.includes("更强的剑"));
    const down = slots.find((slot) => slot.title.includes("更弱的剑"));
    const same = slots.find((slot) => slot.title.includes("同级的剑"));
    const mat = slots.find((slot) => slot.title.includes("黑铁矿石"));
    assert.ok(up && down && same && mat, `背包没按预期渲染：${JSON.stringify(slots.map((s) => s.title || s.text))}`);

    assert.equal(up.delta, "+30", `更强的那件没标 +30：${up.delta}`);
    assert.equal(up.up, true, "更强的那件没用 up 样式");
    assert.equal(down.delta, "−20", `更弱的那件没标 −20：${down.delta}`);
    assert.equal(down.down, true, "更弱的那件没用 down 样式");
    assert.equal(same.delta, null, `同级不该标差值：${same.delta}`);
    assert.equal(mat.delta, null, `材料格不该标差值：${mat.delta}`);
    // 差值标在左下、拆解按钮在右下：两者不能叠在一起，否则点拆时会看不清数字。
    assert.equal(overlaps(up.badgeBox, up.salvageBox), false, "差值标与拆解按钮重叠");

    // 0.11.540：升级后「装备后三围」预览必须跟着刷新（攻击每级 +4、生命每级 +18）。
    // 旧缓存签名不含 player.level，升级后格内 title 的预览停在旧等级数值。
    const previewOf = (title) => (title.match(/装备后：[^\n]*/) || [""])[0];
    const previewMatch = previewOf(up.title).match(/装备后：攻击 (\d+)(?:→(\d+))? · 生命 (\d+)(?:→(\d+))? · 防御 (\d+)(?:→(\d+))?/);
    assert.ok(previewMatch, `没找到装备后三围预览：${previewOf(up.title)}`);
    const bump = (value, gain) => String(Number(value) + gain);
    const paired = (a, b, gain) => `${bump(a, gain)}${b ? `→${bump(b, gain)}` : ""}`;
    const expectedPreview = `装备后：攻击 ${paired(previewMatch[1], previewMatch[2], 4)} · 生命 ${paired(
      previewMatch[3],
      previewMatch[4],
      18
    )} · 防御 ${previewMatch[5]}${previewMatch[6] ? `→${previewMatch[6]}` : ""}`;
    await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.player.level += 1;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    try {
      await page.waitForFunction(
        ({ expected }) =>
          Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).some((node) =>
            (node.getAttribute("title") || "").includes(expected)
          ),
        { expected: expectedPreview },
        { timeout: 3000 }
      );
    } catch (error) {
      const actual = await page.evaluate(() => {
        const el = Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).find((node) =>
          (node.getAttribute("title") || "").includes("更强的剑")
        );
        return el?.getAttribute("title") || "";
      });
      throw new Error(`升级后背包「装备后三围」未刷新：期望含「${expectedPreview}」，实际「${previewOf(actual)}」`);
    }

    // 空部位：没有可比的穿戴物时，差值是本件全战力（仍是「穿上能涨多少」的同一口径）。
    const emptySlotPower = await page.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.player.equipment.armor = null;
      st.inventory.push({ id: "i-armor", name: "空位护甲", slot: "armor", quality: "white", color: "#cdd6d5", power: 42, desc: "测试" });
      window.__ONEKNIFE_E2E__.testApi.renderAll();
      const el = Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).find((node) =>
        (node.getAttribute("title") || "").includes("空位护甲")
      );
      return el?.querySelector(".slot-delta")?.textContent ?? null;
    });
    assert.equal(emptySlotPower, "+42", `空部位没按全战力标：${emptySlotPower}`);
    await desktop.close();

    // 触屏：pointer: coarse 下格内「拆」会隐藏，但差值标必须还在——它本来就是给手机看的。
    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true
    });
    const phone = await mobile.newPage();
    phone.on("pageerror", (error) => errors.push(error.message));
    await phone.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await phone.locator('[data-class="warrior"]').click();
    await phone.waitForTimeout(400);
    await ensureDeferredCss(phone);
    await phone.evaluate(seed);
    await phone.waitForFunction(() => document.querySelectorAll("#inventoryGrid .inventory-slot").length === 12, null, { timeout: 8000 });
    const phoneSlots = await readSlots(phone);
    const phoneUp = phoneSlots.find((slot) => slot.title.includes("更强的剑"));
    assert.ok(phoneUp, "手机上没渲染出那件更强的装备");
    assert.equal(phoneUp.delta, "+30", `手机上没标差值：${phoneUp.delta}`);
    const phoneSalvageHidden = await phone.evaluate(() => {
      const btn = document.querySelector("#inventoryGrid .inventory-slot .salvage-btn");
      return btn ? getComputedStyle(btn).display === "none" : true;
    });
    assert.equal(phoneSalvageHidden, true, "触屏下格内拆解按钮应保持隐藏（0.11.164 契约）");

    // 0.11.309：长按详情条要能补齐桌面 title 里的决策信息——「比当前穿戴强多少」+「装备后三围」。
    // （手机没有悬停，长按就是做「穿不穿」决定的那一刻，只写「有效战力 30」等于没给对比。）
    // 直接对目标格子派发 pointerdown/pointerup：elementFromPoint 会命中盖在上面的 HUD 层，
    // 而长按处理器只用 clientX/Y 判移动、用 dataset.itemIndex 认件，不需要真命中。
    const firePointer = (needle, type) =>
      phone.evaluate(
        ({ needle, type }) => {
          const el = Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).find((node) =>
            (node.getAttribute("title") || "").includes(needle)
          );
          if (!el) return false;
          el.scrollIntoView({ block: "center" });
          const rect = el.getBoundingClientRect();
          el.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              clientX: rect.x + rect.width / 2,
              clientY: rect.y + rect.height / 2,
              pointerType: "touch"
            })
          );
          return true;
        },
        { needle, type }
      );
    const longPressSlot = async (name) => {
      assert.equal(await firePointer(name, "pointerdown"), true, `找不到「${name}」那一格`);
      await phone.waitForFunction(() => document.querySelector("#itemSheet")?.style.display === "flex", null, { timeout: 5000 });
      await firePointer(name, "pointerup");
      const sheet = await phone.evaluate(() => ({
        meta: document.querySelector("#itemSheetMeta").textContent,
        desc: document.querySelector("#itemSheetDesc").textContent
      }));
      await phone.evaluate(() => document.querySelector("#itemSheetClose")?.click());
      await phone.waitForFunction(() => document.querySelector("#itemSheet")?.style.display !== "flex", null, { timeout: 5000 });
      return sheet;
    };

    const upSheet = await longPressSlot("更强的剑");
    assert.match(upSheet.meta, /比当前穿戴 \+30/, `更强那件的详情条没写差值：${upSheet.meta}`);
    assert.match(upSheet.desc, /装备后：攻击 \d+→\d+/, `详情条没给装备后三围：${upSheet.desc}`);
    const downSheet = await longPressSlot("更弱的剑");
    assert.match(downSheet.meta, /比当前穿戴 −20/, `更弱那件的详情条没写差值：${downSheet.meta}`);
    const sameSheet = await longPressSlot("同级的剑");
    assert.match(sameSheet.meta, /与当前穿戴同级/, `同级那件应写「同级」：${sameSheet.meta}`);
    // E 段（0.11.311）：深层换装的两条决策信息——套装进度与「强化 +N 继承工费」——桌面写在 title 里，
    // 手机上只能靠详情条；面板包把这段纯文本写在格子 data-sheet-note 上，主包原样转贴。
    await phone.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.abyssFloor = 40;
      // 0.11.540：先给不够工费的金币（+2 继承要 300），下一步再抬到 900 验证提示会刷新。
      st.player.gold = 100;
      st.player.equipment = {
        weapon: { id: "w-iron", name: "铁剑", slot: "weapon", quality: "blue", color: "#6cb2ff", power: 50, desc: "测试", setKey: "iron" },
        armor: {
          id: "a-iron",
          name: "铁甲",
          slot: "armor",
          quality: "blue",
          color: "#6cb2ff",
          power: 60,
          desc: "测试",
          enhance: 2,
          setKey: "iron",
          affixes: [{ key: "defense", label: "防御", value: 10 }]
        }
      };
      st.inventory = [
        {
          id: "i-iron-plate",
          name: "铁鳞甲",
          slot: "armor",
          quality: "blue",
          color: "#6cb2ff",
          power: 95,
          desc: "测试",
          setKey: "iron"
        },
        // 后面的材料段还要用这一格：E/F 段整包换了背包，别把它换丢。
        { id: "i-mat", name: "黑铁矿石", slot: "material", quality: "white", color: "#cdd6d5", power: 0, desc: "测试", count: 3 }
      ];
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await phone.waitForFunction(
      () => (document.querySelector("#inventoryGrid .inventory-slot")?.dataset.sheetNote || "").includes("不可继承"),
      null,
      { timeout: 8000 }
    );
    const poorNote = await phone.evaluate(() => document.querySelector("#inventoryGrid .inventory-slot")?.dataset.sheetNote || "");
    assert.match(poorNote, /强化 \+2 不可继承：金币不足（继承 \+2 需要 300）/, `金币不足时详情条没说明继承工费：${poorNote}`);
    // 0.11.540：金币跨过继承工费（100 → 900）后，详情条必须从「不可继承：金币不足」变成「继承（工费 300 金）」。
    // 旧缓存签名不含 player.gold，金币变化不会触发重绘，玩家拿到钱后仍看到旧结论。
    await phone.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.player.gold = 900;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    try {
      await phone.waitForFunction(
        () => (document.querySelector("#inventoryGrid .inventory-slot")?.dataset.sheetNote || "").includes("强化 +2 继承（工费 300 金）"),
        null,
        { timeout: 3000 }
      );
    } catch (error) {
      const actual = await phone.evaluate(() => document.querySelector("#inventoryGrid .inventory-slot")?.dataset.sheetNote || "");
      throw new Error(`金币够工费后强化继承提示未刷新：实际「${actual}」`);
    }
    const abyssSheet = await longPressSlot("铁鳞甲");
    assert.match(abyssSheet.desc, /套装「iron」· 穿上后 3 件/, `详情条没写套装进度：${abyssSheet.desc}`);
    assert.match(abyssSheet.desc, /强化 \+2 继承（工费 \d+ 金）/, `详情条没写继承工费：${abyssSheet.desc}`);
    assert.match(abyssSheet.desc, /深层档位 ×\d/, `详情条没写深层档位：${abyssSheet.desc}`);

    // 0.11.543：深层祝福「坚韧 / 铁壁」倍率必须进入背包「装备后三围」预览，并需要进渲染签名。
    // 旧 previewEquipStats 没乘 maxHpMult / defenseMult，且签名只看 abyssFloor——同层拿到祝福后预览不刷新、数值也比 HUD 小一截。
    await phone.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.abyssRun = { seed: 1, blessings: [], stats: { damageMult: 1, maxHpMult: 1, defenseMult: 1 } };
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await phone.waitForFunction(
      () =>
        Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).some((node) =>
          (node.getAttribute("title") || "").includes("铁鳞甲")
        ),
      null,
      { timeout: 5000 }
    );
    const readPreview = () =>
      phone.evaluate(() => {
        const el = Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).find((node) =>
          (node.getAttribute("title") || "").includes("铁鳞甲")
        );
        const match = (el?.getAttribute("title") || "").match(/装备后：攻击 \d+(?:→\d+)? · 生命 (\d+)(?:→(\d+))? · 防御 (\d+)(?:→(\d+))?/);
        return {
          beforeHp: match ? Number(match[1]) : 0,
          afterHp: match ? Number(match[2] || match[1]) : 0,
          beforeDef: match ? Number(match[3]) : 0,
          afterDef: match ? Number(match[4] || match[3]) : 0,
          hpStat: document.querySelector("#hpStat")?.textContent || "",
          defenseStat: document.querySelector("#defenseStat")?.textContent || ""
        };
      });
    const plainPreview = await readPreview();
    assert.ok(plainPreview.beforeHp > 0 && plainPreview.afterHp > 0, `没读到深层基础装备预览：${JSON.stringify(plainPreview)}`);
    // 0.11.547：深层「本件贡献」也要乘坚韧 / 铁壁倍率，并进入装备面板与商店重铸行的缓存签名。
    const readOwnContribution = () =>
      phone.evaluate(() => {
        const el = Array.from(document.querySelectorAll("#equipmentGrid .equipment-slot.filled")).find((node) =>
          (node.getAttribute("title") || "").includes("铁甲")
        );
        const title = el?.getAttribute("title") || "";
        const match = title.match(/本件贡献：攻击 \+(\d+) · 生命 \+(\d+) · 防御 \+(\d+)/);
        return {
          attack: match ? Number(match[1]) : 0,
          hp: match ? Number(match[2]) : 0,
          def: match ? Number(match[3]) : 0,
          title
        };
      });
    const readShopOwn = () =>
      phone.evaluate(() => {
        const row = Array.from(document.querySelectorAll("#shopReforge .shop-reforge-row")).find((node) =>
          (node.textContent || "").includes("铁甲")
        );
        const text = row?.textContent || "";
        const match = text.match(/本件贡献：攻击 \+(\d+) · 生命 \+(\d+) · 防御 \+(\d+)/);
        return { attack: match ? Number(match[1]) : 0, hp: match ? Number(match[2]) : 0, def: match ? Number(match[3]) : 0, text };
      });
    const plainOwn = await readOwnContribution();
    assert.ok(plainOwn.hp > 0 && plainOwn.def > 0, `没读到深层装备面板本件贡献：${plainOwn.title}`);
    await phone.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.shopOpen = true;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await phone.waitForFunction(() => (document.querySelector("#shopReforge")?.textContent || "").includes("铁甲"), null, {
      timeout: 5000
    });
    const plainShopOwn = await readShopOwn();
    assert.equal(plainShopOwn.hp, plainOwn.hp, `基础深层商店本件贡献与装备面板不一致：${plainShopOwn.text}`);
    await phone.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.shopOpen = false;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await phone.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.abyssRun.stats.maxHpMult = 1.36;
      st.abyssRun.stats.defenseMult = 1.3;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    const expectedHp = Math.round(plainPreview.beforeHp * 1.36);
    const expectedDef = Math.round(plainPreview.beforeDef * 1.3);
    try {
      await phone.waitForFunction(
        ({ expectedHp, expectedDef }) => {
          const el = Array.from(document.querySelectorAll("#inventoryGrid .inventory-slot")).find((node) =>
            (node.getAttribute("title") || "").includes("铁鳞甲")
          );
          const match = (el?.getAttribute("title") || "").match(/生命 (\d+)(?:→\d+)? · 防御 (\d+)(?:→\d+)?/);
          return match && Number(match[1]) === expectedHp && Number(match[2]) === expectedDef;
        },
        { expectedHp, expectedDef },
        { timeout: 3000 }
      );
    } catch (error) {
      const actual = await readPreview();
      throw new Error(`深层坚韧/铁壁倍率后背包预览未刷新：期望生命 ${expectedHp} / 防御 ${expectedDef}，实际 ${JSON.stringify(actual)}`);
    }
    const deepPreview = await readPreview();
    assert.equal(deepPreview.beforeHp, expectedHp, `坚韧 ×1.36 未进入背包预览生命：${JSON.stringify(deepPreview)}`);
    assert.equal(
      deepPreview.afterHp,
      Math.round(plainPreview.afterHp * 1.36),
      `坚韧 ×1.36 未进入背包预览换装后生命：${JSON.stringify(deepPreview)}`
    );
    assert.equal(deepPreview.beforeDef, expectedDef, `铁壁 ×1.3 未进入背包预览防御：${JSON.stringify(deepPreview)}`);
    assert.equal(
      deepPreview.afterDef,
      Math.round(plainPreview.afterDef * 1.3),
      `铁壁 ×1.3 未进入背包预览换装后防御：${JSON.stringify(deepPreview)}`
    );
    const hudMaxHp = Number(String(deepPreview.hpStat).split("/").pop().replace(/,/g, "").trim());
    assert.equal(
      hudMaxHp,
      deepPreview.beforeHp,
      `背包预览当前生命与 HUD 最大生命不一致：HUD ${deepPreview.hpStat} / 预览 ${deepPreview.beforeHp}`
    );
    const hudDefense = Number(String(deepPreview.defenseStat).replace(/,/g, "").trim());
    assert.equal(
      hudDefense,
      deepPreview.beforeDef,
      `背包预览当前防御与 HUD 防御不一致：HUD ${deepPreview.defenseStat} / 预览 ${deepPreview.beforeDef}`
    );
    const expectedOwnHp = Math.round(plainOwn.hp * 1.36);
    const expectedOwnDef = Math.round(plainOwn.def * 1.3);
    try {
      await phone.waitForFunction(
        ({ expectedOwnHp, expectedOwnDef }) => {
          const el = Array.from(document.querySelectorAll("#equipmentGrid .equipment-slot.filled")).find((node) =>
            (node.getAttribute("title") || "").includes("铁甲")
          );
          const title = el?.getAttribute("title") || "";
          const match = title.match(/本件贡献：攻击 \+(\d+) · 生命 \+(\d+) · 防御 \+(\d+)/);
          return match && Number(match[2]) === expectedOwnHp && Number(match[3]) === expectedOwnDef;
        },
        { expectedOwnHp, expectedOwnDef },
        { timeout: 3000 }
      );
    } catch (error) {
      const actual = await readOwnContribution();
      throw new Error(
        `深层坚韧/铁壁倍率后装备面板本件贡献未刷新：期望生命 ${expectedOwnHp} / 防御 ${expectedOwnDef}，实际 ${JSON.stringify(actual)}`
      );
    }
    await phone.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.shopOpen = true;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    try {
      await phone.waitForFunction(
        ({ expectedOwnHp, expectedOwnDef }) => {
          const row = Array.from(document.querySelectorAll("#shopReforge .shop-reforge-row")).find((node) =>
            (node.textContent || "").includes("铁甲")
          );
          const match = (row?.textContent || "").match(/本件贡献：攻击 \+(\d+) · 生命 \+(\d+) · 防御 \+(\d+)/);
          return match && Number(match[2]) === expectedOwnHp && Number(match[3]) === expectedOwnDef;
        },
        { expectedOwnHp, expectedOwnDef },
        { timeout: 3000 }
      );
    } catch (error) {
      const actual = await readShopOwn();
      throw new Error(
        `深层坚韧/铁壁倍率后商店本件贡献未刷新：期望生命 ${expectedOwnHp} / 防御 ${expectedOwnDef}，实际 ${JSON.stringify(actual)}`
      );
    }
    await phone.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.shopOpen = false;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });

    // F 段：回到百图（abyssFloor=0）时，这三段深层专属信息不该继续冒出来。
    await phone.evaluate(() => {
      const st = window.__ONEKNIFE_E2E__.testApi.state();
      st.abyssFloor = 0;
      st.abyssRun = null;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await phone.waitForFunction(
      () => !(document.querySelector("#inventoryGrid .inventory-slot")?.dataset.sheetNote || "").includes("深层档位"),
      null,
      { timeout: 8000 }
    );
    const shallowSheet = await longPressSlot("铁鳞甲");
    assert.doesNotMatch(shallowSheet.desc, /深层档位|强化 \+2 继承/, `百图不该出现深层专属信息：${shallowSheet.desc}`);
    assert.match(shallowSheet.desc, /套装「iron」/, `套装进度与层数无关，应该仍在：${shallowSheet.desc}`);

    const matSheet = await longPressSlot("黑铁矿石");
    assert.match(matSheet.meta, /材料 ×3/, `材料条应写件数：${matSheet.meta}`);
    assert.doesNotMatch(matSheet.desc, /装备后/, `材料不该出现装备后三围：${matSheet.desc}`);
    await mobile.close();

    assert.deepEqual(errors, [], `页面报错：${errors.join(" | ")}`);
    console.log(
      JSON.stringify({ ok: true, up: up.delta, down: down.delta, same: same.delta, empty: emptySlotPower, phone: phoneUp.delta })
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
