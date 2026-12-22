// 0.11.85：320×480 竖屏（安卓最小常见档）进游戏后的布局回归。
//
// 这一档的画布只有 **302×69**：480 高要分给顶栏 41 + 侧栏 127 + 动作条 150，再扣外边距就只剩 69。
// 因此 `enterGame()` 用不了——它的门槛是 `canvas.height > 100`（那是给常规档位防「还没布局好」用的）。
// 本用例改走「播种存档 + 等 E2E 桥的 player」，与 ui-abyss-choice 同一套路。
//
// 顺带纠正一个被反复写错的事实：320×480 与 480×320 是两回事。
//   · 320×480 竖屏：画布 302×69，6 个技能槽折 3×2（每槽约 99×44），全部在视口内，可玩；
//   · 480×320 横屏：画布约 60–69 高（矮横屏），`enterGame` 同样过不去。
// 「canvas 115」只在「无存档、首次点击职业卡」那条路径的中间态出现过，不是稳定几何。
//
// 锁七件事：① 存档被正确加载（level 41，没被误判坏档回退新档）；② 画布 attr 与 rect 一致且真的画了东西；
// ③ 页面两种方向都不溢出；④ 顶栏→画布→侧栏→动作条四段不重叠；⑤ 动作条底边不出屏；
// ⑥ 6 个技能槽全部在视口内、命中区 ≥44×44 且中心可点；⑦ 无 pageerror。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORT = { width: 320, height: 480 };
// 法师存档带满 10 级技能，槽位是 6——这一档最挤的情况。
const payload = require("../saves/mage-100-complete.json");
const SAVE_KEY = "oneknife999-prototype-save-v4";

async function boot(browser) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: "block"
  });
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.player.x = 300;
  save.player.y = 700;
  // 0.11.113：固定有 99 点技能点，顺带锁住「角标可见时 320 顶栏不被挤成两行」。
  save.player.skillPoints = 99;
  await context.addInitScript(
    ({ key, seed }) => {
      if (sessionStorage.getItem("__compactSeeded")) return;
      localStorage.setItem(key, JSON.stringify(seed));
      sessionStorage.setItem("__compactSeeded", "1");
    },
    { key: SAVE_KEY, seed: save }
  );
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  await page.goto(BASE_URL, { waitUntil: "load", timeout: 20000 });
  // 不走 enterGame：等 E2E 桥已经有 player，就说明存档读完了、游戏已进。
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
  await waitForDeferredCss(page);
  // 0.11.101：deferred CSS 改成选职业/读档一开始就请求后，waitForDeferredCss 可能在首帧后
  // 800ms 的 class-revealing 窗口内就返回；本档（≤760 宽）class-revealing 下侧栏 display:none，
  // rect 全 0，会量出「侧栏顶 0 压到画布底」。与 enterGame/ui-landscape-game 一致，等揭示结束再量。
  await page.waitForFunction(() => !document.body.classList.contains("class-revealing"), { timeout: 8000 });
  // 0.11.202：目标卡停靠是懒包，量几何前等它搬完 DOM。
  await page.waitForFunction(() => document.documentElement.dataset.objectiveDock === "1", { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  return { context, page, pageErrors };
}

function readLayout(page) {
  return page.evaluate(() => {
    const box = (selector) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return {
        left: Number(rect.left.toFixed(1)),
        top: Number(rect.top.toFixed(1)),
        right: Number(rect.right.toFixed(1)),
        bottom: Number(rect.bottom.toFixed(1)),
        width: Number(rect.width.toFixed(1)),
        height: Number(rect.height.toFixed(1))
      };
    };
    const canvas = document.querySelector("#gameCanvas");
    // 画布真的画了东西：抽样看有没有非黑像素（69 高也不能是空白）。
    let painted = 0;
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      for (let index = 0; index < data.length; index += 256) {
        if (data[index] || data[index + 1] || data[index + 2]) painted += 1;
      }
    }
    return {
      viewport: { width: innerWidth, height: innerHeight },
      scroll: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
      player: {
        level: window.__ONEKNIFE_E2E__?.snapshot()?.player?.level ?? null,
        classId: window.__ONEKNIFE_E2E__?.snapshot()?.player?.class ?? null
      },
      canvasAttr: canvas ? { width: canvas.width, height: canvas.height } : null,
      painted,
      canvas: box("#gameCanvas"),
      // 0.11.93：极矮竖屏把目标卡压成单行。卡片本身可能因为「前往出口」按钮多占一行
      // （那个按钮只在清完怪后出现，且必须保持 44 高可点），所以这里分开量：
      // 标题行 / 进度行是否并排、步骤行是否隐藏、按钮是否仍达标。
      objective: box(".map-objective"),
      objectiveTitle: box(".map-objective strong"),
      objectiveChecks: box(".map-objective .objective-checks"),
      objectiveStepShown: (() => {
        const step = document.querySelector(".map-objective .objective-step");
        if (!step) return null;
        const style = getComputedStyle(step);
        return style.display !== "none" && style.visibility !== "hidden";
      })(),
      // 0.11.96：引导横幅与目标卡都是画布内绝对定位，窄屏上曾经整条叠在目标卡上
      // （320/360/375 全叠 21px、390/412 叠 60–68px），开局第一屏文字糊成一团。
      guide: (() => {
        const node = document.querySelector(".guide-banner");
        if (!node) return null;
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden" || node.classList.contains("hidden")) {
          return { visible: false };
        }
        const rect = node.getBoundingClientRect();
        return {
          visible: true,
          left: Number(rect.left.toFixed(1)),
          top: Number(rect.top.toFixed(1)),
          right: Number(rect.right.toFixed(1)),
          bottom: Number(rect.bottom.toFixed(1)),
          height: Number(rect.height.toFixed(1))
        };
      })(),
      // 0.11.202：极矮档（≤400×≤680 竖屏 / ≤1000×≤520 横屏）目标卡停靠进 .map-header，
      // 完成态的「前往出口」按钮也从卡内搬到画布右下角——这里直接用 #travelBtn，
      // 并判断按钮是否真的落在画布矩形内（浮在画布外的按钮等于又一个遮挡物）。
      objectiveDocked: (() => {
        const node = document.querySelector(".map-objective");
        return Boolean(node && node.classList.contains("objective-docked"));
      })(),
      objectiveParent: (() => {
        const node = document.querySelector(".map-objective");
        return node?.parentElement?.className ?? null;
      })(),
      // 目标卡与画布的真实交集面积（px²）：停靠后必须是 0，才叫「不遮挡战斗区」。
      objectiveCanvasOverlap: (() => {
        const card = document.querySelector(".map-objective");
        const canvas = document.querySelector("#gameCanvas");
        if (!card || !canvas) return null;
        const a = card.getBoundingClientRect();
        const b = canvas.getBoundingClientRect();
        const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        return Math.round(w * h);
      })(),
      objectiveTravel: (() => {
        const btn = document.getElementById("travelBtn");
        if (!btn) return null;
        const style = getComputedStyle(btn);
        if (style.display === "none" || style.visibility === "hidden" || btn.classList.contains("hidden")) {
          return { visible: false };
        }
        const rect = btn.getBoundingClientRect();
        const canvas = document.querySelector("#gameCanvas")?.getBoundingClientRect();
        return {
          visible: true,
          width: Number(rect.width.toFixed(1)),
          height: Number(rect.height.toFixed(1)),
          insideCanvas: Boolean(
            canvas &&
            rect.left >= canvas.left - 0.5 &&
            rect.top >= canvas.top - 0.5 &&
            rect.right <= canvas.right + 0.5 &&
            rect.bottom <= canvas.bottom + 0.5
          )
        };
      })(),
      topbar: box(".topbar"),
      skillBadge: (() => {
        const node = document.getElementById("skillPointBadge");
        if (!node) return null;
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden") return { visible: false };
        const rect = node.getBoundingClientRect();
        return {
          visible: true,
          left: Number(rect.left.toFixed(1)),
          top: Number(rect.top.toFixed(1)),
          right: Number(rect.right.toFixed(1)),
          bottom: Number(rect.bottom.toFixed(1))
        };
      })(),
      side: box(".side-panel"),
      actionBar: box(".action-bar"),
      slots: [...document.querySelectorAll(".skill-stack .skill-button")].map((node) => {
        const rect = node.getBoundingClientRect();
        const hit = document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2);
        return {
          slot: Number(node.dataset.skill),
          left: Number(rect.left.toFixed(1)),
          top: Number(rect.top.toFixed(1)),
          right: Number(rect.right.toFixed(1)),
          bottom: Number(rect.bottom.toFixed(1)),
          width: Number(rect.width.toFixed(1)),
          height: Number(rect.height.toFixed(1)),
          hit: Boolean(hit && (node === hit || node.contains(hit)))
        };
      })
    };
  });
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const { context, page, pageErrors } = await boot(browser);
    try {
      const layout = await readLayout(page);
      const label = `${VIEWPORT.width}×${VIEWPORT.height}`;

      // ① 存档必须被正确加载：level 41 是新档不可能有的值。这条同时防「误判坏档回退新档」
      //    与「测试播种没生效」——两者都会让后面所有布局断言失去意义。
      assert.equal(layout.player.level, 41, `${label}：读到的不是播种存档（level ${layout.player.level}）`);
      assert.ok(layout.skillBadge?.visible, `${label}：99 点技能点时角标应可见`);
      assert.ok(
        layout.skillBadge.left >= 0 && layout.skillBadge.right <= layout.viewport.width,
        `${label}：技能点角标（${layout.skillBadge.left}–${layout.skillBadge.right}）超出视口`
      );
      assert.ok(
        layout.skillBadge.top >= 0 && layout.skillBadge.bottom <= layout.topbar.bottom + 0.5,
        `${label}：技能点角标（top ${layout.skillBadge.top} / bottom ${layout.skillBadge.bottom}）超出顶栏底 ${layout.topbar.bottom}`
      );
      assert.ok(layout.topbar.height <= 56, `${label}：技能点角标可见时顶栏被挤成两行（高 ${layout.topbar.height}）`);

      // ② 画布 attr 与 rect 一致，且真的画了东西。
      assert.ok(layout.canvas, `${label}：找不到 #gameCanvas`);
      // 0.11.93：目标卡曾经 66 高，在 69–115 的画布里盖掉一半以上。改成单行后：
      // 战斗态（没有出口按钮）整卡 ≤26；通关态因 44 高的「前往出口」按钮多一行，这时只守住「标题与进度并排」。
      assert.ok(layout.objective, `${label}：找不到 .map-objective`);
      assert.ok(layout.objectiveTitle, `${label}：找不到目标卡标题`);
      assert.ok(layout.objectiveChecks, `${label}：找不到目标卡进度行`);
      assert.ok(
        Math.abs(layout.objectiveTitle.top - layout.objectiveChecks.top) <= 6,
        `${label}：标题（top ${layout.objectiveTitle.top}）与进度（top ${layout.objectiveChecks.top}）没有并排，卡片又被拆成多行`
      );
      if (layout.objectiveTravel?.visible) {
        assert.ok(layout.objectiveTravel.height >= 40, `${label}：「前往出口」按钮高 ${layout.objectiveTravel.height}，低于 40 不好点`);
        // 0.11.202：按钮是画布右下角浮键，必须落在画布内。
        assert.ok(layout.objectiveTravel.insideCanvas, `${label}：「前往出口」浮键不在画布矩形内`);
      } else {
        assert.ok(layout.objective.height <= 26, `${label}：战斗态目标卡高 ${layout.objective.height}，极矮档必须单行（≤26）`);
      }
      // 0.11.202：极矮档目标卡停靠进地图栏，与画布矩形零交集。改动前 320×480 存档态实测压住 87.7%。
      assert.equal(layout.objectiveDocked, true, `${label}：极矮档目标卡应停靠（objective-docked）`);
      assert.ok(
        String(layout.objectiveParent).includes("map-header"),
        `${label}：目标卡父节点是「${layout.objectiveParent}」，应在地图栏 .map-header 内`
      );
      assert.equal(layout.objectiveCanvasOverlap, 0, `${label}：目标卡与画布重叠 ${layout.objectiveCanvasOverlap}px²，停靠后必须为 0`);
      assert.ok(layout.objective.height <= 18, `${label}：停靠后目标卡高 ${layout.objective.height}，单行应 ≤18`);
      assert.ok(
        layout.objective.right <= layout.canvas.right + 1,
        `${label}：目标卡右边 ${layout.objective.right} 超出画布右边 ${layout.canvas.right}`
      );
      assert.equal(layout.objectiveStepShown, false, `${label}：极矮档的「步骤 N/3」行应隐藏，给画布让位置`);
      assert.ok(layout.canvasAttr.height >= 60, `${label}：画布 attr 高 ${layout.canvasAttr.height} 小于 60，这一档被压没了`);
      assert.equal(
        Math.round(layout.canvas.height),
        layout.canvasAttr.height,
        `${label}：画布 rect 高 ${layout.canvas.height} 与 attr 高 ${layout.canvasAttr.height} 不一致（被拉伸）`
      );
      assert.equal(
        Math.round(layout.canvas.width),
        layout.canvasAttr.width,
        `${label}：画布 rect 宽 ${layout.canvas.width} 与 attr 宽 ${layout.canvasAttr.width} 不一致（被拉伸）`
      );
      assert.ok(layout.painted > 0, `${label}：画布一个非黑像素都没有，等于没渲染`);

      // ③ 两种方向都不许溢出。
      assert.equal(layout.scroll.width, layout.viewport.width, `${label}：横向溢出，scrollWidth=${layout.scroll.width}`);
      assert.equal(layout.scroll.height, layout.viewport.height, `${label}：纵向溢出，scrollHeight=${layout.scroll.height}`);

      // ④ 四段纵向堆叠不重叠：顶栏 → 画布 → 侧栏 → 动作条。
      assert.ok(layout.topbar.height > 0, `${label}：顶栏没渲染`);
      assert.ok(layout.side && layout.actionBar, `${label}：侧栏或动作条缺失`);
      assert.ok(layout.canvas.top >= layout.topbar.bottom - 1, `${label}：画布顶 ${layout.canvas.top} 压到顶栏底 ${layout.topbar.bottom}`);
      assert.ok(layout.side.top >= layout.canvas.bottom - 1, `${label}：侧栏顶 ${layout.side.top} 压到画布底 ${layout.canvas.bottom}`);
      assert.ok(
        layout.actionBar.top >= layout.side.bottom - 1,
        `${label}：动作条顶 ${layout.actionBar.top} 压到侧栏底 ${layout.side.bottom}`
      );

      // ⑤ 动作条不出屏。
      assert.ok(
        layout.actionBar.bottom <= layout.viewport.height,
        `${label}：动作条底 ${layout.actionBar.bottom} 超出视口 ${layout.viewport.height}`
      );

      // ⑥ 6 个技能槽全在视口内、命中区达标、中心可点（320 档折 3×2，每槽约 99×44）。
      assert.equal(layout.slots.length, 6, `${label}：法师应有 6 个技能槽，实测 ${layout.slots.length}`);
      assert.deepEqual(
        layout.slots.map((slot) => slot.slot),
        [0, 1, 2, 3, 4, 5],
        `${label}：技能槽序号不对——${layout.slots.map((slot) => slot.slot)}`
      );
      for (const slot of layout.slots) {
        assert.ok(slot.right <= layout.viewport.width, `${label}：第 ${slot.slot + 1} 槽右缘 ${slot.right} 出屏`);
        assert.ok(slot.bottom <= layout.viewport.height, `${label}：第 ${slot.slot + 1} 槽底 ${slot.bottom} 出屏`);
        assert.ok(slot.width >= 44 && slot.height >= 44, `${label}：第 ${slot.slot + 1} 槽 ${slot.width}×${slot.height} 小于 44`);
        assert.ok(slot.hit, `${label}：第 ${slot.slot + 1} 槽中心点被挡住`);
      }

      // ⑦ 整段交互没有页面级异常。
      // 0.11.96：引导条必须让开目标卡——两者都是画布内浮层，整条压上去等于文字全糊。
      if (layout.guide?.visible) {
        const overlap = Math.max(
          0,
          Math.min(layout.guide.bottom, layout.objective.bottom) - Math.max(layout.guide.top, layout.objective.top)
        );
        assert.equal(
          overlap,
          0,
          `${label}：引导条（${layout.guide.top}–${layout.guide.bottom}）压住了目标卡（${layout.objective.top}–${layout.objective.bottom}），纵向重叠 ${overlap}px`
        );
        assert.ok(layout.guide.height <= 30, `${label}：引导条高 ${layout.guide.height}，窄竖屏应压成单行（≤30）`);
      }
      assert.deepEqual(pageErrors, [], `${label}：页面异常 ${JSON.stringify(pageErrors)}`);

      const rows = new Set(layout.slots.map((slot) => Math.round(slot.top))).size;
      console.log(
        `[compact] ${label} PASS：画布 ${layout.canvasAttr.width}×${layout.canvasAttr.height}（非黑采样 ${layout.painted}）、` +
          `6 槽/${rows} 行、顶栏 ${Math.round(layout.topbar.height)}、侧栏 ${Math.round(layout.side.height)}、` +
          `动作条 ${Math.round(layout.actionBar.height)}、条底 ${Math.round(layout.actionBar.bottom)}`
      );
    } finally {
      await context.close();
    }

    // 第二段：新档战斗态。存档路径是「已通关、出口按钮可见」，卡片必然多一行；
    // 真正决定战斗视野的是新档（清怪阶段，没有出口按钮）——这一档必须压成单行且不出画布。
    // 0.11.94：360×640 / 375×667 也落到单行档（原 28.6% / 28.9% 盖掉近三成战斗视野），
    // 与 320 两档共用同一套断言。
    for (const vp of [
      { width: 320, height: 480 },
      { width: 360, height: 640 },
      { width: 375, height: 667 }
    ]) {
      const fresh = await browser.newContext({
        viewport: vp,
        hasTouch: true,
        isMobile: true,
        serviceWorkers: "block"
      });
      try {
        const page = await fresh.newPage();
        const pageErrors = [];
        page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
        await enterGame(page, BASE_URL);
        await waitForDeferredCss(page);
        const layout = await readLayout(page);
        const label = `${vp.width}×${vp.height} 新档`;
        assert.ok(layout.canvas, `${label}：找不到 #gameCanvas`);
        assert.ok(layout.objective, `${label}：找不到 .map-objective`);
        assert.equal(layout.objectiveTravel?.visible ?? false, false, `${label}：新档不该出现「前往出口」按钮`);
        // 0.11.202：停靠后卡在地图栏，与画布零交集（改动前 320×480 新档也压住约 30%）。
        assert.equal(layout.objectiveDocked, true, `${label}：极矮档目标卡应停靠（objective-docked）`);
        assert.equal(layout.objectiveCanvasOverlap, 0, `${label}：目标卡与画布重叠 ${layout.objectiveCanvasOverlap}px²，停靠后必须为 0`);
        assert.ok(layout.objective.height <= 26, `${label}：战斗态目标卡高 ${layout.objective.height}，极矮档必须单行（≤26）`);
        assert.ok(
          layout.objective.bottom <= layout.canvas.bottom + 1,
          `${label}：目标卡底 ${layout.objective.bottom} 掉出画布底 ${layout.canvas.bottom}`
        );
        assert.equal(layout.objectiveStepShown, false, `${label}：极矮档的「步骤 N/3」行应隐藏`);
        // 0.11.202：旧口径「卡高 / 画布高 ≤24%」在停靠后失去意义（卡已不在画布内），
        // 改为真实遮挡面积比：停靠后必须是 0%。
        const overlapPct = (layout.objectiveCanvasOverlap / (layout.canvas.width * layout.canvas.height)) * 100;
        assert.equal(Math.round(overlapPct * 10) / 10, 0, `${label}：目标卡遮挡画布 ${overlapPct.toFixed(1)}%，极矮档必须为 0%`);
        // 0.11.96：引导条必须让开目标卡（窄屏下两者都贴着画布顶部，整条压上去等于文字全糊）。
        if (layout.guide?.visible) {
          const overlap = Math.max(
            0,
            Math.min(layout.guide.bottom, layout.objective.bottom) - Math.max(layout.guide.top, layout.objective.top)
          );
          assert.equal(
            overlap,
            0,
            `${label}：引导条（${layout.guide.top}–${layout.guide.bottom}）压住目标卡（${layout.objective.top}–${layout.objective.bottom}），重叠 ${overlap}px`
          );
          assert.ok(layout.guide.height <= 30, `${label}：引导条高 ${layout.guide.height}，窄竖屏应压成单行（≤30）`);
        }
        assert.deepEqual(pageErrors, [], `${label}：页面异常 ${JSON.stringify(pageErrors)}`);
        console.log(
          `[compact] ${label} PASS：画布 ${layout.canvas.width}×${layout.canvas.height}、目标卡 ${layout.objective.width}×${layout.objective.height}（遮挡画布 0%）、` +
            `引导 ${layout.guide?.visible ? `${layout.guide.height} 高 @${layout.guide.top}` : "隐藏"}`
        );
      } finally {
        await fresh.close();
      }
    }
    // 第三段：中高窄屏（390×844 / 412×915 / 430×932 / 600×960）。这一档目标卡仍是 208×66（不压），
    // 引导横幅原本是折行的居中大面板（71 高、top 14），实测整块压在目标卡上 60–68px。
    // 0.11.97：430×932（iPhone 14–16 Pro Max）与 600×960 原来在 420px 上限之外，仍叠 54px；
    // 现在查询上限跟手机布局断点走（760px）。
    // 只断言「两者不重叠 + 引导压成单行」，卡片高度这里不设限。
    for (const vp of [
      { width: 390, height: 844 },
      { width: 412, height: 915 },
      { width: 430, height: 932 },
      { width: 600, height: 960 }
    ]) {
      const tall = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, serviceWorkers: "block" });
      try {
        const page = await tall.newPage();
        const pageErrors = [];
        page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
        await enterGame(page, BASE_URL);
        await waitForDeferredCss(page);
        const layout = await readLayout(page);
        const label = `${vp.width}×${vp.height} 中高窄屏`;
        assert.ok(layout.objective, `${label}：找不到 .map-objective`);
        if (layout.guide?.visible) {
          const overlap = Math.max(
            0,
            Math.min(layout.guide.bottom, layout.objective.bottom) - Math.max(layout.guide.top, layout.objective.top)
          );
          assert.equal(
            overlap,
            0,
            `${label}：引导条（${layout.guide.top}–${layout.guide.bottom}）压住目标卡（${layout.objective.top}–${layout.objective.bottom}），重叠 ${overlap}px`
          );
          assert.ok(layout.guide.height <= 30, `${label}：引导条高 ${layout.guide.height}，应压成单行（≤30）`);
        }
        assert.deepEqual(pageErrors, [], `${label}：页面异常 ${JSON.stringify(pageErrors)}`);
        console.log(
          `[compact] ${label} PASS：目标卡 ${layout.objective.width}×${layout.objective.height}、引导 ${layout.guide?.visible ? `${layout.guide.height} 高 @${layout.guide.top}` : "隐藏"}`
        );
      } finally {
        await tall.close();
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
