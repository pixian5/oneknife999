// 0.11.399：装备格顶部三枚角标（左下 MAX / 居中祝福 % / 右上 +N）同现时的互压回归。
//
// 0.11.390 的注释断言「三者同现极少且互不重叠」，实测直接推翻：
//   · 1440 档 47.7px 格子：MAX×祝福压 26.5px²、祝福×+N 压 4.5px²；
//   · 1024 档 41.3px：48.7 / 23.5px²；
//   · 390 档 28.7px：三枚互相压 57–98px²，还压到槽名（截图读作「12%武器」叠字）。
// 修法按信息优先级重排：满强化时 +N 与 MAX 同义只留 MAX（祝福去右上）；≤760 窄档只留祝福。
//
// 本用例锁五件事：
//   ① 四档几何：任一装备格里角标之间、角标与槽名/战力之间「零相交」；
//   ② 格子自身零溢出（scrollWidth/Height == client）；
//   ③ 满强化格在宽档必须 MAX 可见、+N 必须隐藏；
//   ④ ≤760 档只要有祝福，MAX 与 +N 都必须隐藏（26–28.7px 物理放不下两枚）；
//   ⑤ 全程无 pageerror。
//
// 用到的存档夹具在进程内派生（enhance:15 + blessing），不改 saves/ 里的既有文件。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const payload = require("../saves/mage-100-complete.json");

// slot 宽度实测：1440/1280 → 47.7、1024 → 41.3、800/900 → 41.3、760 及以下 → 26–28.7。
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, narrow: false },
  { name: "desktop-1024", width: 1024, height: 768, narrow: false },
  { name: "mobile", width: 390, height: 844, narrow: true },
  { name: "mobile-320", width: 320, height: 480, narrow: true }
];

function makeSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.player.x = 300;
  save.player.y = 700;
  // 三件角标齐全 + 一件只有祝福 + 一件只有强化，覆盖四种组合：
  save.equipment.weapon.enhance = 15; // 满强化 + 祝福（MAX / 12%）
  save.equipment.weapon.blessing = 12;
  save.equipment.belt.enhance = 15; // 两位数祝福（MAX / 99%）
  save.equipment.belt.blessing = 99;
  save.equipment.helmet.enhance = 7; // 未满 + 祝福（8% / +7）
  save.equipment.helmet.blessing = 8;
  save.equipment.neck.blessing = 30; // 只有祝福
  delete save.equipment.armor.enhance;
  delete save.equipment.armor.blessing;
  return save;
}

async function boot(browser, viewport) {
  const mobile = viewport.width < 1000;
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: mobile,
    isMobile: mobile,
    serviceWorkers: "block"
  });
  await context.addInitScript(
    ({ key, seed }) => {
      localStorage.setItem(key, JSON.stringify(seed));
    },
    { key: SAVE_KEY, seed: makeSave() }
  );
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  await page.goto(BASE_URL, { waitUntil: "load", timeout: 20000 });
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
  await waitForDeferredCss(page);
  await page.waitForFunction(() => !document.body.classList.contains("class-revealing"), { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  // 0.11.500：装备格是异步渲染的（并行负载下 400ms 常常不够，PROBE 读到 0 格就报「没渲染出来」假红）。
  // 改成等「至少 6 格」再采集；等不到才让下面的断言报错（真缺陷照样红）。
  await page
    .waitForFunction(() => document.querySelectorAll("#equipmentGrid .equipment-slot").length >= 6, null, { timeout: 15000 })
    .catch(() => {});
  return { context, page, pageErrors };
}

// 采集：每个装备格内所有可见角标的矩形 + 槽名/战力，返回相交明细。
const PROBE = () => {
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return {
      l: +r.left.toFixed(2),
      t: +r.top.toFixed(2),
      r: +r.right.toFixed(2),
      b: +r.bottom.toFixed(2),
      w: +r.width.toFixed(2),
      h: +r.height.toFixed(2)
    };
  };
  const area = (a, b) =>
    !a || !b ? 0 : Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
  const slots = [];
  document.querySelectorAll(".equipment-slot").forEach((slot) => {
    const box = rect(slot);
    if (box.w < 4) return; // 侧栏隐藏档（矮横屏）没有可量的格子
    const pick = (cls) => {
      const el = slot.querySelector(cls);
      if (!el) return null;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return null;
      return { box: rect(el), text: (el.textContent || "").trim(), fontSize: style.fontSize };
    };
    const parts = {
      name: pick(".slot-name"),
      power: pick(".slot-power"),
      enhance: pick(".slot-enhance"),
      max: pick(".slot-max"),
      bless: pick(".slot-bless")
    };
    const names = Object.keys(parts).filter((key) => parts[key]);
    const overlaps = [];
    for (let i = 0; i < names.length; i += 1)
      for (let j = i + 1; j < names.length; j += 1) {
        const hit = area(parts[names[i]].box, parts[names[j]].box);
        if (hit > 0.5) overlaps.push(`${names[i]}×${names[j]}=${hit.toFixed(1)}`);
      }
    slots.push({
      key: slot.dataset.equipSlot,
      maxed: slot.classList.contains("maxed"),
      box,
      parts,
      overlaps,
      overflow: slot.scrollWidth > slot.clientWidth + 0.5 || slot.scrollHeight > slot.clientHeight + 0.5
    });
  });
  return slots;
};

async function run() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) {
      const { context, page, pageErrors } = await boot(browser, viewport);
      const slots = await page.evaluate(PROBE);
      const tag = `${viewport.name}(${viewport.width}×${viewport.height})`;
      assert.ok(slots.length >= 6, `${tag} 装备格没渲染出来（只有 ${slots.length} 格）`);

      for (const slot of slots) {
        assert.deepEqual(slot.overlaps, [], `${tag} ${slot.key} 角标互压：${slot.overlaps.join(" ")}`);
        assert.equal(slot.overflow, false, `${tag} ${slot.key} 格子内容溢出`);
      }

      const byKey = Object.fromEntries(slots.map((slot) => [slot.key, slot]));
      // 满强化 + 祝福（weapon / belt）：宽档 MAX 与祝福双显且 +N 隐藏；窄档只留祝福。
      for (const key of ["weapon", "belt"]) {
        const slot = byKey[key];
        assert.ok(slot, `${tag} 缺少 ${key} 格`);
        assert.ok(slot.parts.bless, `${tag} ${key} 祝福角标不见了`);
        assert.equal(slot.parts.enhance, null, `${tag} ${key} 满强化后仍显示 +N（与 MAX 同义，应隐藏）`);
        if (viewport.narrow) {
          assert.equal(slot.parts.max, null, `${tag} ${key} 窄档应让位给祝福，MAX 应隐藏`);
        } else {
          assert.ok(slot.parts.max, `${tag} ${key} 宽档 MAX 应可见`);
          assert.equal(slot.parts.max.text, "MAX");
        }
      }
      // 未满强化 + 祝福（helmet）：窄档只留祝福，宽档「祝福靠左、+N 靠右」分列两端。
      const helmet = byKey.helmet;
      assert.ok(helmet.parts.bless, `${tag} helmet 祝福角标不见了`);
      if (viewport.narrow) {
        assert.equal(helmet.parts.enhance, null, `${tag} helmet 窄档应只留祝福`);
      } else {
        assert.ok(helmet.parts.enhance, `${tag} helmet 宽档 +N 应可见`);
        assert.ok(helmet.parts.bless.box.r <= helmet.parts.enhance.box.l + 0.5, `${tag} helmet 祝福与 +N 应分列两端`);
      }
      // 只有祝福（neck）：任何档位都只显示祝福。
      assert.equal(byKey.neck.parts.bless?.text, "30%", `${tag} neck 祝福数值不对`);
      assert.equal(byKey.neck.parts.enhance, null);
      assert.equal(byKey.neck.parts.max, null);
      // 无角标（armor）：顶部应干净。
      assert.equal(byKey.armor.parts.bless, null, `${tag} armor 不该有祝福`);
      assert.equal(byKey.armor.parts.enhance, null, `${tag} armor 不该有强化角标`);

      assert.deepEqual(pageErrors, [], `${tag} 出现 pageerror：${pageErrors.join(" | ")}`);
      const slotW = slots[0].box.w;
      console.log(
        `[slot-badges] ${tag} 格宽 ${slotW}px · ${slots.length} 格 · 相交 0 · ` +
          (viewport.narrow ? "窄档只留祝福" : "宽档 MAX+祝福/+N+祝福 分列两端")
      );
      await context.close();
    }
  } finally {
    await browser.close();
  }
  console.log("[slot-badges] 通过 4/4 档：角标零相交、零溢出、优先级正确、无 pageerror");
}

run().catch((error) => {
  console.error("[slot-badges] 失败：", error);
  process.exit(1);
});
