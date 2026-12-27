// 0.8.14 布局回归：把「一屏内能不能看全、有没有被静默裁切」变成断言。
//
// 背景：ui-smoke 只覆盖 1440 / 390 / 360 三个视口，且只校验顶栏按钮不溢出，
// 所以 1024×768、900×700、768×1024 三个常见尺寸里「保存/重置」跑出视口、
// 桌面侧栏 7 个面板有 6 个被 overflow:hidden 裁掉，一直没被发现。
// 这个脚本把视口矩阵铺开，校验四件事：
//   1. 一屏之内：document 不出现纵向/横向滚动，动作条不越界；
//   2. 顶栏：可见按钮不溢出、单行、中心点可命中；
//   3. 侧栏：≥761px 下面板内容不被裁切（装备 12 格全部可见）；
//   4. 画布：每个视口都留出可玩面积。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900, minCanvasHeight: 420 },
  { name: "laptop-1280", width: 1280, height: 720, minCanvasHeight: 320 },
  { name: "ipad-land-1024", width: 1024, height: 768, minCanvasHeight: 320 },
  { name: "mid-900", width: 900, height: 700, minCanvasHeight: 300 },
  { name: "tablet-768", width: 768, height: 1024, minCanvasHeight: 420 },
  { name: "phone-lg-430", width: 430, height: 932, minCanvasHeight: 360 },
  { name: "phone-390", width: 390, height: 844, minCanvasHeight: 340 },
  { name: "phone-sm-360", width: 360, height: 640, minCanvasHeight: 220 },
  { name: "phone-xs-320", width: 320, height: 568, minCanvasHeight: 190 }
];

async function audit(browser, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  // 0.11.81：HUD/动作条/提示条的样式都在 deferred，此前靠下面的固定 sleep 猜样式到没到。
  await ensureDeferredCss(page);
  await page.waitForTimeout(400);

  const data = await page.evaluate(() => {
    const visible = (element) => element.getBoundingClientRect().width > 0;
    const canvasRect = document.querySelector("#gameCanvas").getBoundingClientRect();
    const actionBar = document.querySelector(".action-bar").getBoundingClientRect();
    const buttons = [...document.querySelectorAll(".top-actions .icon-button")].filter(visible);
    const side = document.querySelector(".side-panel");
    const slots = [...document.querySelectorAll(".equipment-slot")].map((slot) => slot.getBoundingClientRect());
    const sideRect = side.getBoundingClientRect();
    const sections = [...side.querySelectorAll(":scope > section")].filter(visible).map((section) => {
      const rect = section.getBoundingClientRect();
      const style = getComputedStyle(section);
      return {
        name: (section.className || "").split(" ")[0],
        overflow: section.scrollHeight - section.clientHeight,
        height: Math.round(rect.height),
        // 0.11.47：卡片比容器高时，卡片底部会被 .side-panel 的 overflow 直接切掉——
        // 只比较 section 自身 scrollHeight 量不到这一层，必须量卡片底边相对容器底边的距离。
        below: Math.round(rect.bottom - sideRect.bottom),
        overflowY: style.overflowY
      };
    });
    return {
      doc: {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        scrollHeight: document.documentElement.scrollHeight,
        clientHeight: document.documentElement.clientHeight
      },
      bodyScroll: [document.body.scrollHeight, document.body.clientHeight],
      canvas: { width: canvasRect.width, height: canvasRect.height },
      actionBar: { top: actionBar.top, bottom: actionBar.bottom, height: actionBar.height },
      // 0.11.99：动作条每个可见子元素都要完整落在视口内——之前只看 actionBar.bottom 越不越界，
      // 768×1024 的药水按钮被 flex 挤成 14px（736..796 出屏 28px）没人报。
      actionKids: [...document.querySelectorAll(".action-bar > *")].filter(visible).map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: (el.className || el.id || el.tagName).split(" ")[0],
          left: Math.round(r.left),
          right: Math.round(r.right),
          width: Math.round(r.width),
          height: Math.round(r.height)
        };
      }),
      buttons: buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return {
          label: button.textContent.trim(),
          left: rect.left,
          right: rect.right,
          height: rect.height,
          hit: hit === button || (hit && button.contains(hit))
        };
      }),
      archiveVisibleInTopbar:
        !!document.querySelector(".top-actions .icon-button.top-archive") &&
        document.querySelector(".top-actions .icon-button.top-archive").getBoundingClientRect().width > 0,
      sideOverflowY: side.scrollHeight - side.clientHeight,
      sections,
      slotCount: slots.length,
      slotsVisible: slots.filter((rect) => rect.width > 0 && rect.height >= 22).length,
      slotMinHeight: Math.min(...slots.map((rect) => rect.height)),
      // 0.11.396：槽名7px 在手机上糊成一团，抬到 8px；顺手把「槽名 × 战力」纵向相交钉住
      // （0.11.390 之前两者同处 bottom:2px，横向重叠 12.4px 读作「武238」）。
      slotNameFs: (() => {
        const name = document.querySelector(".equipment-slot .slot-name");
        return name ? parseFloat(getComputedStyle(name).fontSize) : 0;
      })(),
      slotNameOverlap: [...document.querySelectorAll(".equipment-slot")].filter((slot) => {
        const name = slot.querySelector(".slot-name");
        const power = slot.querySelector(".slot-power");
        if (!name || !power) return false;
        const n = name.getBoundingClientRect();
        const p = power.getBoundingClientRect();
        return (
          n.width > 0 &&
          p.width > 0 &&
          Math.min(n.right, p.right) - Math.max(n.left, p.left) > 0.5 &&
          Math.min(n.bottom, p.bottom) - Math.max(n.top, p.top) > 0.5
        );
      }).length,
      // 0.11.98：画布内四块绝对定位浮层——引导条不许压住目标卡 / 首领告警 / 底部操作提示。
      overlays: (() => {
        const box = (selector) => {
          const el = document.querySelector(selector);
          if (!el) return null;
          const rect = el.getBoundingClientRect();
          if (rect.width < 1 || rect.height < 1) return null;
          return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
        };
        return {
          guide: box("#guideBanner"),
          objective: box("#mapObjective"),
          bossAlert: box("#bossAlert"),
          combatHint: box(".combat-hint")
        };
      })()
    };
  });

  const tag = `${viewport.name} ${viewport.width}x${viewport.height}`;
  assert.deepEqual(errors, [], `${tag} 页面异常`);

  // 1. 一屏之内
  assert.ok(data.doc.scrollWidth <= data.doc.clientWidth, `${tag} 出现横向滚动：${JSON.stringify(data.doc)}`);
  assert.ok(data.doc.scrollHeight <= data.doc.clientHeight, `${tag} document 纵向滚动：${JSON.stringify(data.doc)}`);
  assert.ok(data.bodyScroll[0] <= data.bodyScroll[1], `${tag} body 纵向滚动：${JSON.stringify(data.bodyScroll)}`);
  assert.ok(data.actionBar.bottom <= viewport.height + 1, `${tag} 动作条越界：${JSON.stringify(data.actionBar)}`);

  // 2. 顶栏
  for (const button of data.buttons) {
    assert.ok(button.left >= -0.5 && button.right <= viewport.width + 0.5, `${tag} 顶栏按钮「${button.label}」溢出视口`);
    assert.ok(button.height <= 40, `${tag} 顶栏按钮「${button.label}」被压成 ${Math.round(button.height)}px 多行`);
    assert.ok(button.hit, `${tag} 顶栏按钮「${button.label}」中心点不可命中`);
  }

  // 3. 侧栏：>=761 是整列面板，任何面板都不该被裁；手机是横滑卡片，固定高度裁切是设计。
  if (viewport.width > 760) {
    for (const section of data.sections) {
      assert.ok(section.overflow <= 2, `${tag} 侧栏面板 ${section.name} 被裁切 ${section.overflow}px（可视 ${section.height}px）`);
      // 面板被压成一条边（高度 < 40px）与裁切一样是信息丢失，单独拦一层。
      assert.ok(section.height >= 40, `${tag} 侧栏面板 ${section.name} 被压到 ${section.height}px`);
    }
    // 侧栏允许滚动，但必须真的能滚到最后一个面板（背包），否则等于藏起来了。
    const reachable = await page.evaluate(() => {
      const side = document.querySelector(".side-panel");
      side.scrollTop = side.scrollHeight;
      // shop-card 等面板平时 display:none，最后一块要取「最后一个可见面板」。
      const visible = [...side.querySelectorAll(":scope > section")].filter((section) => section.getBoundingClientRect().height > 0);
      const last = visible[visible.length - 1].getBoundingClientRect();
      const box = side.getBoundingClientRect();
      return last.bottom <= box.bottom + 2 && last.height >= 40;
    });
    assert.ok(reachable, `${tag} 侧栏滚到底仍看不到最后一个面板`);
    await page.evaluate(() => {
      document.querySelector(".side-panel").scrollTop = 0;
    });
  }
  // 3.1 手机横滑卡片：玩家卡必须完整可见（0.8.32 之前固定 96/106px，内容 225px 被裁 60%）。
  // 0.11.47：卡片之前固定 172px、容器只有 140px，底边 32px 被容器直接切开
  // （金币/印记、任务 meta、日志末两行都被切），而旧断言只量 section 自身滚动量。
  // 现在的硬口径：任何卡片都不能探出容器；内容放得下就完整显示，放不下就必须能滚（不能再静默裁切）。
  if (viewport.width <= 760) {
    for (const section of data.sections) {
      assert.ok(section.below <= 1, `${tag} 卡片 ${section.name} 探出容器 ${section.below}px（容器裁切，底部内容不可滚到）`);
      const scrollable = section.overflowY === "auto" || section.overflowY === "scroll";
      assert.ok(
        section.overflow <= 2 || scrollable,
        `${tag} 卡片 ${section.name} 内容超出 ${section.overflow}px 且不可滚动（overflow-y=${section.overflowY}）`
      );
    }
    const playerCard = data.sections.find((section) => section.name === "player-card");
    assert.ok(playerCard, `${tag} 未找到玩家卡`);
    assert.ok(
      playerCard.overflow <= 2 || playerCard.overflowY === "auto",
      `${tag} 玩家卡仍被裁切 ${playerCard.overflow}px（可视 ${playerCard.height}px，overflow-y=${playerCard.overflowY}）`
    );
    // 0.11.52：最窄档（320×568）已把「难度·图鉴·套装」让位给金币/印记行，玩家卡必须整卡完整。
    // 0.11.54：任务卡同一档收到 padding 4px，底部「进度/奖励」不再被裁。
    const questCard = data.sections.find((section) => section.name === "quest-card");
    if (viewport.width <= 360 && viewport.height <= 600) {
      assert.ok(playerCard.overflow <= 2, `${tag} 最窄档玩家卡仍溢出 ${playerCard.overflow}px（应整卡完整）`);
      assert.ok(questCard, `${tag} 未找到任务卡`);
      assert.ok(questCard.overflow <= 2, `${tag} 最窄档任务卡仍溢出 ${questCard.overflow}px（底部进度/奖励应完整）`);
      // 0.11.55：区域卡（横滑四节点）同档也不再裁列表底部。
      const regionCard = data.sections.find((section) => section.name === "region-card");
      assert.ok(regionCard, `${tag} 未找到区域卡`);
      assert.ok(regionCard.overflow <= 2, `${tag} 最窄档区域卡仍溢出 ${regionCard.overflow}px（区域节点应完整）`);
    }
  }
  // 0.11.58：技能弹窗里的「升级（1 点）」「单强/双弱」是 .link-button，原只有 58×15 / 42×25；
  // 技能行本身 113–129px 高，抬到 44 不会撑高行。只在最窄档验一次，避免九档重复开弹窗。
  if (viewport.width === 320) {
    await page.click("#skillBtn");
    await page.waitForFunction(
      () => [...document.querySelectorAll(".skill-modal .skill-row .link-button")].some((button) => button.offsetParent),
      { timeout: 15000 }
    );
    const touchButtons = await page.evaluate(() =>
      [...document.querySelectorAll(".skill-modal .skill-row .link-button")]
        .filter((button) => button.offsetParent)
        .map((button) => {
          const box = button.getBoundingClientRect();
          return { text: button.textContent.trim(), width: Math.round(box.width), height: Math.round(box.height) };
        })
    );
    assert.ok(touchButtons.length > 0, `${tag} 技能弹窗没有可见的升级按钮`);
    for (const button of touchButtons) {
      assert.ok(button.width >= 43, `${tag} 技能弹窗「${button.text}」宽 ${button.width}px，低于 44px`);
      assert.ok(button.height >= 43, `${tag} 技能弹窗「${button.text}」高 ${button.height}px，低于 44px`);
    }
    await page.click(".skill-modal .modal-close");
  }

  assert.equal(data.slotCount, 12, `${tag} 装备格数量异常：${data.slotCount}`);
  // 手机横滑卡片只有 198px 宽，6 列均分后单格约 26px；桌面必须留出可点面积。
  const minSlot = viewport.width > 760 ? 28 : 22;
  assert.equal(
    data.slotsVisible,
    12,
    `${tag} 装备格有 ${12 - data.slotsVisible} 个不可见或矮于 ${minSlot}px（最小 ${Math.round(data.slotMinHeight)}px）`
  );

  // 3.1 0.11.396：装备槽名 ≥8px（7px 中文在 320/360 上不可读），且与战力数字不得相交。
  assert.ok(data.slotNameFs >= 8, `${tag} 装备槽名 ${data.slotNameFs}px < 8px`);
  assert.equal(data.slotNameOverlap, 0, `${tag} 有 ${data.slotNameOverlap} 个装备格的槽名与战力数字相交`);

  // 4. 画布可玩面积
  assert.ok(data.canvas.width > 260, `${tag} 画布宽度不足：${Math.round(data.canvas.width)}px`);
  assert.ok(
    data.canvas.height >= viewport.minCanvasHeight,
    `${tag} 画布高度 ${Math.round(data.canvas.height)}px 低于基线 ${viewport.minCanvasHeight}px`
  );

  // 4.1 0.11.98：画布内浮层不许互相压。旧口径只比 y 轴（「纵向重叠」）会漏掉 1440 那种
  // 引导条 x 已经错开的场景，所以这里要求 2D 交集为 0：引导条 × 目标卡 / 首领告警 / 操作提示。
  if (data.overlays.guide) {
    for (const [label, key] of [
      ["目标卡", "objective"],
      ["首领告警", "bossAlert"],
      ["操作提示", "combatHint"]
    ]) {
      const other = data.overlays[key];
      if (!other) continue;
      const overlapX = Math.min(data.overlays.guide.right, other.right) - Math.max(data.overlays.guide.left, other.left);
      const overlapY = Math.min(data.overlays.guide.bottom, other.bottom) - Math.max(data.overlays.guide.top, other.top);
      assert.ok(
        overlapX <= 0 || overlapY <= 0,
        `${tag} 引导条压住${label} ${Math.round(overlapX)}×${Math.round(overlapY)}（引导条 ${JSON.stringify(data.overlays.guide)} / ${label} ${JSON.stringify(other)}）`
      );
    }
  }

  // 4.1b 0.11.102：目标卡 × 首领告警也不许重叠。761–900 竖屏平板上（768×1024）目标卡基础宽度只有
  // 152（min(300px, calc(100% - 280px)) 要给左上 239 宽首领卡让位），5 行竖塔占画布 18.8%；
  // 0.11.102 把它移到首领卡下方（top 90）并放宽到 300——两者上下相邻，这里锁住不重叠。
  if (data.overlays.objective && data.overlays.bossAlert) {
    const a = data.overlays.objective;
    const b = data.overlays.bossAlert;
    const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    assert.ok(
      overlapX <= 0 || overlapY <= 0,
      `${tag} 目标卡压住首领告警 ${Math.round(overlapX)}×${Math.round(overlapY)}（目标卡 ${JSON.stringify(a)} / 首领 ${JSON.stringify(b)}）`
    );
  }
  // 0.11.102 定点：768×1024 目标卡由 152 宽竖塔改为 300 宽（占画布 18.8% → 14.1%）。
  if (viewport.name === "tablet-768" && data.overlays.objective) {
    const objectiveWidth = Math.round(data.overlays.objective.right - data.overlays.objective.left);
    assert.ok(objectiveWidth >= 280, `${tag} 目标卡仍是被挤窄的 ${objectiveWidth}px（应 ≥280）`);
  }

  // 4.2 0.11.99：动作条子元素不得越出视口，也不得被 flex 挤成一条边（< 28px 就点不了）。
  // 起因：0.11.98 之前「761–900 压缩块」被 css-split 拆到 critical 里、又被 deferred 的
  // 基础规则盖掉（整块没生效），768×1024 实测 .potion-button 只剩 14px（736..796 出屏 28px）。
  for (const kid of data.actionKids) {
    assert.ok(kid.left >= -0.5 && kid.right <= viewport.width + 0.5, `${tag} 动作条子元素「${kid.name}」越出视口：${JSON.stringify(kid)}`);
    assert.ok(kid.width >= 28, `${tag} 动作条子元素「${kid.name}」被挤成 ${kid.width}px（< 28px）`);
  }

  // 5. 存档入口：顶栏看不到时必须能在设置面板里找到
  if (!data.archiveVisibleInTopbar) {
    await page.locator("#settingsBtn").click();
    assert.ok(await page.locator(".settings-save-row").isVisible(), `${tag} 顶栏隐藏存档按钮但设置面板没有入口`);
    await page.locator("[data-close-settings]").click();
  }

  // 6. 0.10.24 窄屏弹窗：滚动内容高于视口时，关闭按钮必须仍在视口内且可命中。
  // 320×568 的技能列表会把滚动区撑到 688px；修复前「关闭」在列表末尾，量到 1×1。
  await page.locator("#skillBtn").click();
  await page.waitForTimeout(250);
  const minClose = viewport.width <= 760 ? 44 : 32;
  const modal = await page.evaluate((minSize) => {
    const close = document.querySelector("#skillModal [data-close-modal]");
    const box = document.querySelector("#skillModal .skill-modal-box");
    const rect = close.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      width: rect.width,
      height: rect.height,
      top: rect.top,
      bottom: rect.bottom,
      inViewport: rect.width >= minSize && rect.height >= minSize && rect.top >= 0 && rect.bottom <= innerHeight,
      hittable: hit === close || (hit && close.contains(hit)),
      scrollable: box.scrollHeight > box.clientHeight + 2
    };
  }, minClose);
  assert.ok(modal.inViewport, `${tag} 弹窗关闭按钮不在视口内或小于 ${minClose}px：${JSON.stringify(modal)}`);
  assert.ok(modal.hittable, `${tag} 弹窗关闭按钮中心点不可命中：${JSON.stringify(modal)}`);
  await page.locator("#skillModal [data-close-modal]").click();
  assert.ok(!(await page.locator("#skillModal").isVisible()), `${tag} 弹窗关闭按钮点击后未关闭`);

  process.stdout.write(
    `LAYOUT ${tag}: PASS  画布 ${Math.round(data.canvas.width)}×${Math.round(data.canvas.height)} · 动作条高 ${Math.round(data.actionBar.height)}${
      modal.scrollable ? " · 弹窗滚动关闭可见" : ""
    }\n`
  );
  await context.close();
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) await audit(browser, viewport);
    process.stdout.write("ALL LAYOUT TESTS PASSED\n");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
