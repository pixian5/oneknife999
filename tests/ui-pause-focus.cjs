// 0.11.476：暂停时焦点交给遮罩。
// 0.11.477：遮罩里补「继续游戏」按钮（焦点落它，看得见焦点环），并把 Tab 圈在「继续键 + 顶栏」。
// 0.11.478：把「暂停卡片在各视口里装得下、点得到」也做成门禁——0.11.477 就是这么发现
//   320×480 的画布只有 104px、卡片 155px，按钮中心落到遮罩外（elementFromPoint 命中卡片文字），
//   鼠标根本点不到「继续游戏」的。
// 注意本作的口径：**Esc 只恢复、不暂停**（input.js 里 Esc = 关面板 + setPaused(false)），
// 暂停入口是画布上的「Ⅱ暂停」按钮（click / 键盘 Enter）。
// 契约：
//   1) 焦点在「F 交互」时点暂停 → 焦点自动进 #pauseOverlay 里的「继续游戏」（Enter 直接继续）；
//   2) 暂停中按 Tab 只在「遮罩 + 顶栏」里循环，绝不落到暂停时被拒绝的动作条/区域列表上；
//   3) Enter 继续时不许顺手触发一次游戏动作（城里暂停会直接开商店）；
//   4) Esc 继续 → 焦点还回暂停前的「F 交互」，世界恢复跑动；
//   5) 5 个视口（含 320×480 极矮档）下卡片完整在遮罩内、按钮中心确实能被点到。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const GEOMETRY_VIEWPORTS = [
  [320, 480],
  [360, 640],
  [390, 844],
  [844, 390],
  [1280, 800]
];

const snapshot = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    const overlay = document.getElementById("pauseOverlay");
    const top = document.querySelector(".top-actions");
    return {
      id: el?.id || "",
      cls: (el?.className || "").toString(),
      text: (el?.textContent || "").trim().slice(0, 8),
      inOverlay: Boolean(overlay?.contains(el)),
      inTop: Boolean(top?.contains(el)),
      deadZone: Boolean(el?.closest?.(".action-bar, .side-panel")),
      paused: document.body.classList.contains("paused"),
      overlayHidden: Boolean(overlay?.classList.contains("hidden")),
      shopOpen: Boolean(document.getElementById("shopCard") && !document.getElementById("shopCard").classList.contains("hidden"))
    };
  });

async function openPaused(browser, width, height) {
  const touch = width <= 900;
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", hasTouch: touch, isMobile: touch });
  const save = JSON.parse(JSON.stringify(require("../saves/mage-100-complete.json")));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  // 站在城里（300,1080）——这里暂停后按 Enter 会撞上「顺手开商店」的那条路径，正好当回归样本。
  save.player.x = 300;
  save.player.y = 1080;
  save.player.hp = save.player.maxHp;
  await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save });
  const page = await context.newPage();
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.waitForTimeout(400);
  return { context, page };
}

// 焦点陷阱是懒包（0.11.472）：玩家第一次动手才装配。这里显式「动一次手」并等装配完成，
// 否则下面全用 evaluate 触发，陷阱根本没装，Tab 会漏到后台按钮上（会把缺陷判成「不存在」或反过来）。
async function armTrap(page) {
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await page.waitForFunction(() => window.__modalFocusInstalled === true, null, { timeout: 5000 });
  await page.waitForTimeout(150);
}

async function keyboardContract(browser) {
  const { context, page } = await openPaused(browser, 1280, 800);
  await armTrap(page);

  await page.evaluate(() => document.getElementById("interactBtn")?.focus());
  const before = await snapshot(page);
  await page.evaluate(() => document.getElementById("pauseBtn")?.click());
  await page.waitForTimeout(250);
  const paused = await snapshot(page);

  const walk = [paused];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(60);
    walk.push(await snapshot(page));
  }
  await page.keyboard.press("Shift+Tab");
  await page.waitForTimeout(60);
  const back = await snapshot(page);

  await page.evaluate(() => document.querySelector(".pause-resume")?.focus());
  await page.keyboard.press("Enter");
  await page.waitForTimeout(250);
  const resumed = await snapshot(page);

  await page.evaluate(() => document.getElementById("interactBtn")?.focus());
  await page.evaluate(() => document.getElementById("pauseBtn")?.click());
  await page.waitForTimeout(200);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  const escResumed = await snapshot(page);
  await context.close();

  assert.equal(before.id, "interactBtn", `准备阶段焦点没到交互键，实际「${before.id}」`);
  assert.ok(paused.paused, "点暂停按钮后 body 没进 paused 态");
  assert.ok(paused.inOverlay, `暂停后焦点应进遮罩，实际「${paused.id}」`);
  assert.equal(paused.cls, "pause-resume", `暂停后焦点应落在「继续游戏」按钮上，实际「${paused.id}/${paused.cls}」`);

  const stray = walk.filter((item) => !item.inOverlay && !item.inTop);
  assert.equal(stray.length, 0, `暂停中 Tab 漏出作用域：${stray.map((i) => `${i.id || i.cls}(${i.text})`).join(" / ")}`);
  const dead = walk.filter((item) => item.deadZone);
  assert.equal(dead.length, 0, `暂停中 Tab 落进了暂停时不生效的区域：${dead.map((i) => i.id || i.cls).join(" / ")}`);
  const seen = walk.map((item) => item.id || item.cls);
  assert.ok(seen.filter((s) => s === "pause-resume").length >= 2, `Tab 序列没有绕回「继续游戏」，实际：${seen.join(" → ")}`);
  assert.ok(back.inOverlay || back.inTop, `Shift+Tab 反向漏出作用域，实际「${back.id || back.cls}」`);

  assert.ok(!resumed.paused, "按 Enter 没继续游戏");
  assert.equal(resumed.id, "interactBtn", `继续后焦点应还回交互键，实际「${resumed.id}」`);
  assert.ok(resumed.overlayHidden, "继续后遮罩应隐藏");
  // 0.11.477：Enter 只许继续，不许顺手触发一次游戏动作（实测会在城里直接开商店，把玩家再暂停回去）。
  assert.ok(!resumed.shopOpen, "按 Enter 继续时顺手把商店打开了：按键冒泡没拦住");
  assert.ok(!escResumed.paused && escResumed.overlayHidden, "Esc 没能继续游戏");
  assert.equal(escResumed.id, "interactBtn", `Esc 继续后焦点应还回交互键，实际「${escResumed.id}」`);

  return seen;
}

async function geometryMatrix(browser) {
  const rows = [];
  for (const [width, height] of GEOMETRY_VIEWPORTS) {
    const { context, page } = await openPaused(browser, width, height);
    const geo = await page.evaluate(() => {
      document.getElementById("pauseBtn")?.click();
      const btn = document.querySelector(".pause-resume");
      const overlay = document.getElementById("pauseOverlay");
      const card = document.querySelector(".pause-card");
      const b = btn.getBoundingClientRect();
      const o = overlay.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      const cx = Math.round(b.x + b.width / 2);
      const cy = Math.round(b.y + b.height / 2);
      const hit = document.elementFromPoint(cx, cy);
      return {
        button: { w: Math.round(b.width), h: Math.round(b.height) },
        cardOut: Math.round(Math.max(0, o.top - c.top) + Math.max(0, c.bottom - o.bottom)),
        hitOk: hit === btn,
        hitName: hit?.className || hit?.tagName || "（空）",
        cx,
        cy
      };
    });
    await page.mouse.click(geo.cx, geo.cy);
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => ({
      paused: document.body.classList.contains("paused"),
      hidden: document.getElementById("pauseOverlay").classList.contains("hidden")
    }));
    await context.close();
    rows.push({ viewport: `${width}x${height}`, ...geo, resumed: !after.paused && after.hidden });
    assert.ok(geo.hitOk, `${width}x${height}：「继续游戏」中心点不到，elementFromPoint 命中「${geo.hitName}」`);
    assert.ok(geo.cardOut <= 1, `${width}x${height}：暂停卡片被遮罩裁掉 ${geo.cardOut}px（画布太矮时卡片要收）`);
    assert.ok(geo.button.h >= 44 && geo.button.w >= 44, `${width}x${height}：继续键 ${geo.button.w}×${geo.button.h} 小于 44`);
    assert.ok(!after.paused && after.hidden, `${width}x${height}：点「继续游戏」没继续（paused=${after.paused}）`);
  }
  return rows;
}

// 0.11.479：暂停中鼠标点「区域列表」给的是「请走到出口触发切换」——暂停里根本走不了，
// 这句指令做不到。鼠标侧原来完全没有暂停守卫（键盘侧 travel 动作有），这里把它补上并锁住。
async function pausedRegionHint(browser) {
  const { context, page } = await openPaused(browser, 1280, 800);
  const read = () =>
    page.evaluate(() => {
      const toast = document.querySelector(".toast");
      return {
        toast: toast && !toast.classList.contains("hidden") ? toast.textContent.trim() : "",
        paused: document.body.classList.contains("paused")
      };
    });
  await page.evaluate(() => document.getElementById("pauseBtn")?.click());
  await page.waitForTimeout(250);
  const spot = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll(".region-node")].filter((n) => n.dataset?.mapId);
    const target = nodes.find((n) => !n.classList.contains("current"));
    if (!target) return null;
    const r = target.getBoundingClientRect();
    // 节点文案是「001 · 灰烬村外」这种带序号的，取「·」后面那段才是地图名。
    const raw = (target.textContent || "").replace(/\s+/g, " ").trim();
    const name = (raw.match(/\d+\s*·\s*([^\s·]+)/)?.[1] || raw).trim().slice(0, 6);
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, name };
  });
  assert.ok(spot, "区域列表里没找到可点的非当前区域");
  await page.mouse.click(spot.x, spot.y);
  await page.waitForTimeout(250);
  const whilePaused = await read();
  await page.evaluate(() => document.querySelector(".pause-resume")?.focus());
  await page.keyboard.press("Enter");
  await page.waitForTimeout(250);
  await page.mouse.click(spot.x, spot.y);
  // 提示是排队播的（队列 5 条、逐条 2s 左右），刚点完读到的可能还是上一条暂停提示，等它换掉。
  await page.waitForFunction(
    () => {
      const t = document.querySelector(".toast");
      const text = t?.textContent || "";
      return Boolean(t) && !/游戏已暂停/.test(text) && /出口/.test(text);
    },
    null,
    { timeout: 12000 }
  );
  const afterResume = await read();
  await context.close();

  assert.ok(whilePaused.paused, "点区域列表不该把暂停解掉");
  assert.match(whilePaused.toast, /游戏已暂停/, `暂停中点头部区域给的提示不对：「${whilePaused.toast}」`);
  assert.ok(whilePaused.toast.includes(spot.name), `暂停提示里没带目标区域名（${spot.name}）：「${whilePaused.toast}」`);
  assert.ok(!afterResume.paused, "继续之后世界应当恢复运行");
  assert.doesNotMatch(afterResume.toast, /游戏已暂停/, `继续之后还残留暂停提示：「${afterResume.toast}」`);
  assert.match(afterResume.toast, /出口/, `继续之后点击区域应回到「走到出口」的指引：「${afterResume.toast}」`);
  return { paused: whilePaused.toast, resumed: afterResume.toast };
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  const walk = await keyboardContract(browser);
  const rows = await geometryMatrix(browser);
  const hint = await pausedRegionHint(browser);
  await browser.close();
  console.log(
    `PASS 暂停焦点：焦点进「继续游戏」；Tab 圈内 ${walk.slice(0, 6).join("→")}… 无死站；Enter/Esc 继续后还回 F 交互、商店没被带走`
  );
  console.log(`PASS 暂停卡片几何：${rows.map((r) => `${r.viewport}(裁${r.cardOut}px/${r.button.w}×${r.button.h})`).join(" · ")} 全部可点`);
  console.log(`PASS 暂停中区域提示：「${hint.paused}」→ 继续后「${hint.resumed}」`);
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
