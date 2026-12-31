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

// 0.11.480：暂停里点「重置」并二次确认，这一局就没了——暂停态必须跟着一起消失，
// 否则遮罩盖在职业选择页上、Tab 只圈「继续游戏 + 顶栏」，键盘玩家按不到职业卡。
async function resetWhilePaused(browser) {
  const { context, page } = await openPaused(browser, 1280, 800);
  await armTrap(page);
  await page.evaluate(() => document.getElementById("pauseBtn")?.click());
  await page.waitForTimeout(250);
  const paused = await snapshot(page);

  // 两段式确认：第一次只进确认态，第二次才清档。
  await page.evaluate(() => document.getElementById("resetBtn")?.click());
  await page.waitForTimeout(150);
  const armed = await page.evaluate(() => document.getElementById("resetBtn")?.classList.contains("confirming"));
  await page.evaluate(() => document.getElementById("resetBtn")?.click());
  await page.waitForTimeout(400);
  const afterReset = await page.evaluate(() => ({
    paused: document.body.classList.contains("paused"),
    bodyCls: document.body.className,
    overlayHidden: Boolean(document.getElementById("pauseOverlay")?.classList.contains("hidden")),
    classModalHidden: Boolean(document.getElementById("classModal")?.classList.contains("hidden")),
    pauseBtnActive: Boolean(document.getElementById("pauseBtn")?.classList.contains("active")),
    save: localStorage.getItem("oneknife999-prototype-save-v4"),
    toast: document.querySelector(".toast")?.textContent || ""
  }));

  // 重置后 Tab 必须能走到职业卡：暂停态的 Tab 作用域只含「继续游戏 + 顶栏」。
  const walk = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(70);
    walk.push(
      await page.evaluate(() => {
        const el = document.activeElement;
        return { cls: (el?.className || "").toString(), isClass: Boolean(el?.classList?.contains("class-option")) };
      })
    );
  }
  await context.close();

  assert.ok(paused.paused, "点暂停按钮后 body 没进 paused 态");
  assert.ok(armed, "第一次点「重置」没进确认态");
  assert.ok(!afterReset.paused, `重置后还停在暂停态（body="${afterReset.bodyCls}"）——职业卡按不到`);
  assert.ok(afterReset.overlayHidden, "重置后暂停遮罩还盖着画面");
  assert.ok(!afterReset.classModalHidden, "重置后没有回到职业选择页");
  assert.ok(!afterReset.pauseBtnActive, "重置后「暂停」按钮还是激活态");
  assert.equal(afterReset.save, null, "重置后本地存档没被清掉");
  // 确认态那句提示不能被「已清除」盖住后就再翻回来（0.11.480 用前挡播）。
  assert.match(afterReset.toast, /旧存档已清除/, `重置后第一句提示应是「旧存档已清除」：「${afterReset.toast}」`);
  assert.ok(
    walk.some((stop) => stop.isClass),
    `重置后 Tab 6 次都没到职业卡，实际：${walk.map((s) => s.cls).join(" → ")}`
  );
  // 设置面板入口：面板里也有「重置」，清档后若面板还盖着，职业页会被压住、Tab 落回面板关闭键。
  const settings = await openPaused(browser, 1280, 800);
  const page2 = settings.page;
  await armTrap(page2);
  await page2.evaluate(() => document.getElementById("settingsBtn")?.click());
  await page2.waitForTimeout(300);
  const settingsOpen = await page2.evaluate(() => !document.getElementById("settingsModal")?.classList.contains("hidden"));
  const sel = '#settingsModal [data-save-action="reset"]';
  await page2.evaluate((s) => document.querySelector(s)?.click(), sel);
  await page2.waitForTimeout(150);
  await page2.evaluate((s) => document.querySelector(s)?.click(), sel);
  await page2.waitForTimeout(400);
  const afterSettingsReset = await page2.evaluate(() => ({
    paused: document.body.classList.contains("paused"),
    settingsHidden: Boolean(document.getElementById("settingsModal")?.classList.contains("hidden")),
    classModalHidden: Boolean(document.getElementById("classModal")?.classList.contains("hidden"))
  }));
  await page2.keyboard.press("Tab");
  await page2.waitForTimeout(80);
  const tabAfter = await page2.evaluate(() => Boolean(document.activeElement?.classList?.contains("class-option")));
  await settings.context.close();

  assert.ok(settingsOpen, "设置面板没打开，这条用例前提不成立");
  assert.ok(afterSettingsReset.settingsHidden, "从设置面板重置后，设置面板还盖在职业选择页上");
  assert.ok(!afterSettingsReset.classModalHidden, "从设置面板重置后没有回到职业选择页");
  assert.ok(!afterSettingsReset.paused, "从设置面板重置后还停在暂停态");
  assert.ok(tabAfter, "从设置面板重置后按 Tab 没落到职业卡（焦点被面板抢走）");

  // 0.11.481：`body.paused` 与 pauseState 不同步时（深层祝福面板这类路径可能先把类名挂上），
  // 重置也不能把遮罩和 paused 留在职业页上——清理动作无条件执行。
  const desync = await openPaused(browser, 1280, 800);
  const page3 = desync.page;
  await page3.evaluate(() => {
    document.getElementById("abyssBlessingModal")?.classList.remove("hidden");
    document.body.classList.add("paused");
  });
  await page3.evaluate(() => document.getElementById("resetBtn")?.click());
  await page3.waitForTimeout(150);
  await page3.evaluate(() => document.getElementById("resetBtn")?.click());
  await page3.waitForTimeout(400);
  const afterDesync = await page3.evaluate(() => ({
    bodyCls: document.body.className,
    blessingHidden: Boolean(document.getElementById("abyssBlessingModal")?.classList.contains("hidden")),
    classModalHidden: Boolean(document.getElementById("classModal")?.classList.contains("hidden"))
  }));
  await desync.context.close();

  assert.ok(!/paused/.test(afterDesync.bodyCls), `类名与暂停态不同步时重置后仍留 paused（body="${afterDesync.bodyCls}"）`);
  assert.ok(afterDesync.blessingHidden, "重置后深层祝福面板还开着");
  assert.ok(!afterDesync.classModalHidden, "重置后没有回到职业选择页");

  return { stops: walk.findIndex((s) => s.isClass) + 1 };
}

// 0.11.482：两条手工验证过、原先没有门禁的路径——
//   1) 后台暂停（visibilitychange）期间重置，同样要收干净（reason=background 有自己的入口）；
//   2) 手动暂停中打开技能面板：面板浮在遮罩上，点面板外暗区/关面板都不许把世界「偷偷解冻」。
async function layeredPauseCoverage(browser) {
  const background = await openPaused(browser, 1280, 800);
  const page = background.page;
  await armTrap(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(250);
  const bg = await snapshot(page);
  await page.evaluate(() => document.getElementById("resetBtn")?.click());
  await page.waitForTimeout(150);
  await page.evaluate(() => document.getElementById("resetBtn")?.click());
  await page.waitForTimeout(400);
  const afterBgReset = await page.evaluate(() => ({
    bodyCls: document.body.className,
    overlayHidden: Boolean(document.getElementById("pauseOverlay")?.classList.contains("hidden")),
    classModalHidden: Boolean(document.getElementById("classModal")?.classList.contains("hidden"))
  }));
  await background.context.close();

  assert.ok(bg.paused, "切到后台没有自动暂停");
  assert.ok(!/paused/.test(afterBgReset.bodyCls), `后台暂停中重置后仍留 paused（body="${afterBgReset.bodyCls}"）`);
  assert.ok(afterBgReset.overlayHidden, "后台暂停中重置后遮罩还盖着");
  assert.ok(!afterBgReset.classModalHidden, "后台暂停中重置后没有回到职业选择页");

  const layered = await openPaused(browser, 1280, 800);
  const page2 = layered.page;
  await armTrap(page2);
  await page2.evaluate(() => document.getElementById("pauseBtn")?.click());
  await page2.waitForTimeout(250);
  await page2.evaluate(() => document.getElementById("skillBtn")?.click());
  await page2.waitForTimeout(300);
  const panel = await page2.evaluate(() => {
    const modal = document.getElementById("skillModal");
    const r = modal.getBoundingClientRect();
    return {
      open: !modal.classList.contains("hidden"),
      paused: document.body.classList.contains("paused"),
      outside: { x: Math.max(6, r.x - 40), y: Math.max(6, r.y - 30) }
    };
  });
  assert.ok(panel.open, "暂停中点「技能」没打开技能面板");
  await page2.mouse.click(panel.outside.x, panel.outside.y);
  await page2.waitForTimeout(250);
  const afterOutside = await snapshot(page2);
  await page2.evaluate(() => document.querySelector("#skillModal button.icon-button")?.click());
  await page2.waitForTimeout(250);
  const afterClose = await snapshot(page2);
  await page2.keyboard.press("Escape");
  await page2.waitForTimeout(250);
  const afterEsc = await snapshot(page2);
  await layered.context.close();

  assert.ok(panel.paused, "暂停中开面板把暂停解掉了");
  assert.ok(afterOutside.paused, "点面板外暗区把世界偷偷解冻了");
  assert.ok(!afterClose.shopOpen, "关面板顺手开了商店");
  assert.ok(afterClose.paused, "关掉面板后世界自己跑起来了（玩家没按继续）");
  assert.ok(!afterEsc.paused, "Esc 关面板后世界应当恢复运行");

  return { background: bg.paused, panel: panel.open };
}

// 0.11.486：暂停中开面板再关掉，焦点必须回到「继续游戏」。
// 键盘玩家的动线是 Tab → Enter 继续；如果关面板后焦点掉回 body，他得先盲按一次 Tab 才能继续，
// 更容易按到顶栏的「重置」上。
async function panelFocusHandoff(browser) {
  const { context, page } = await openPaused(browser, 1280, 800);
  await armTrap(page);
  await page.click("#pauseBtn");
  await page.waitForTimeout(250);
  const onPause = await snapshot(page);
  assert.ok(onPause.inOverlay && onPause.text.includes("继续"), `暂停后焦点不在「继续游戏」上（实际「${onPause.text}」）`);
  await page.keyboard.press("KeyK");
  await page.waitForTimeout(300);
  const inPanel = await page.evaluate(() => {
    const modal = document.getElementById("skillModal");
    return { open: !modal.classList.contains("hidden"), focusInside: modal.contains(document.activeElement) };
  });
  assert.ok(inPanel.open, "暂停中按 K 没打开技能面板");
  assert.ok(inPanel.focusInside, "暂停中开面板后焦点没进面板");
  // 点面板自带的「关闭」
  await page.evaluate(() => document.querySelector("#skillModal button.icon-button")?.click());
  await page.waitForTimeout(300);
  const afterMouseClose = await snapshot(page);
  // 再用键盘走一次：K 开 → Esc 关
  await page.keyboard.press("KeyK");
  await page.waitForTimeout(250);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const afterEscClose = await snapshot(page);
  await context.close();
  // 鼠标点「关闭」：面板收掉、暂停不动、焦点回「继续游戏」（键盘玩家接着按 Enter 就能继续）。
  assert.ok(afterMouseClose.paused, "点面板「关闭」把世界解冻了");
  assert.ok(afterMouseClose.overlayHidden === false, "点面板「关闭」后暂停遮罩不见了");
  assert.ok(
    afterMouseClose.inOverlay && afterMouseClose.text.includes("继续"),
    `点面板「关闭」后焦点没回到「继续游戏」（实际「${afterMouseClose.text}」）`
  );
  // Esc 是既定行为：暂停中按 Esc 一体地「关面板 + 恢复运行」（0.11.477 起就是这条契约）。
  assert.ok(!afterEscClose.paused, "暂停中按 Esc 没恢复运行");
  return { onPause, inPanel, afterMouseClose, afterEscClose };
}

// 0.11.488：商店认领的暂停不能被上层面板带走。
// 商店开着（reason=shop）再按 K 叠技能面板，关掉面板时如果 reason 直接清空，
// 玩家就会在商店还开着的情况下被怪贴脸打——0.11.171 起这条契约没进过门禁。
async function shopReasonHandoff(browser) {
  const { context, page } = await openPaused(browser, 1280, 800);
  await armTrap(page);
  // 先离开暂停，再用 F 开店（F 在暂停里被守卫拒绝，属设计）
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(350);
  const shopOpen = await snapshot(page);
  await page.keyboard.press("KeyK");
  await page.waitForTimeout(300);
  const layered = await page.evaluate(() => {
    const modal = document.getElementById("skillModal");
    return { open: !modal.classList.contains("hidden"), focusInside: modal.contains(document.activeElement) };
  });
  await page.evaluate(() => document.querySelector("#skillModal button.icon-button")?.click());
  await page.waitForTimeout(300);
  const afterClose = await snapshot(page);
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(350);
  const afterShopClose = await snapshot(page);
  await context.close();

  assert.ok(shopOpen.shopOpen, "按 F 没打开商店卡");
  assert.ok(shopOpen.paused, "开商店没有让世界停下来（0.11.171 契约）");
  assert.ok(layered.open, "商店开着按 K 没叠上技能面板");
  assert.ok(layered.focusInside, "商店 + 面板时焦点没进面板");
  assert.ok(afterClose.paused, "关掉面板后世界自己跑起来了——商店还开着，玩家会被怪贴脸打");
  assert.ok(afterClose.shopOpen, "关掉面板顺手把商店也关了");
  assert.ok(!afterShopClose.shopOpen, "按 F 没关掉商店");
  assert.ok(!afterShopClose.paused, "关掉商店后世界没恢复运行");
  return { layered, afterClose };
}

// 0.11.491：商店开着时（reason=shop，遮罩被抑制）Tab 必须留在「商店卡 + 顶栏」。
// 之前 Tab 能一路走到动作条：普攻 / 六个技能 / 大招 / 传送在 reason=shop 时全被 input.js 拒绝，
// 只弹一条「游戏已暂停」——和 0.11.477 修掉的暂停 8 个死站是同一类问题。
// 0.11.492：焦点落到滚动容器里的站点时，必须让玩家看得见——
// 320×480 的商店卡内容 1755px、可视 273px（overflow-y:auto），`focus({ preventScroll: true })`
// 把第 6 站「200 金币」停在卡片下沿之外（button 下半截落到卡外），焦点环只剩一半。
// 这里逐站量：站点（商店卡内）是否完整落在「最近可滚动祖先的可视区」里，并且整站仍在视口内。
async function shopScrollReveal(browser) {
  const { context, page } = await openPaused(browser, 320, 480);
  await armTrap(page);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(350);
  const stops = [];
  for (let i = 0; i < 10; i += 1) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      if (!el.closest("#shopCard")) return { inShop: false };
      const inner = el.getBoundingClientRect();
      let node = el.parentElement;
      let clipped = false;
      while (node && node !== document.body) {
        const cs = getComputedStyle(node);
        if (/(auto|scroll)/.test(cs.overflowY) && node.scrollHeight > node.clientHeight + 1) {
          const outer = node.getBoundingClientRect();
          if (inner.top < outer.top - 1 || inner.bottom > outer.bottom + 1) clipped = true;
          break;
        }
        node = node.parentElement;
      }
      return {
        inShop: true,
        label: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 10),
        clipped,
        offscreen: inner.top < 0 || inner.bottom > window.innerHeight
      };
    });
    if (!stop) break;
    if (stop.inShop) stops.push(stop);
  }
  await context.close();
  assert.ok(stops.length >= 5, `320×480 商店里只量到 ${stops.length} 个站点，量具没接上`);
  const bad = stops.filter((stop) => stop.clipped || stop.offscreen);
  assert.deepEqual(
    bad.map((stop) => `${stop.label}${stop.clipped ? "(被滚动容器裁掉)" : ""}${stop.offscreen ? "(出视口)" : ""}`),
    [],
    "商店卡某站焦点落在滚动容器可视区外，键盘用户看不见自己停在哪"
  );
  return { stops: stops.length };
}

async function shopTabScope(browser) {
  const { context, page } = await openPaused(browser, 1280, 800);
  await armTrap(page);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(350);
  const stops = [];
  for (let i = 0; i < 16; i += 1) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      return {
        inShop: Boolean(el.closest("#shopCard")),
        inTop: Boolean(el.closest(".top-actions")),
        inActions: Boolean(el.closest(".action-bar")),
        label: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 8)
      };
    });
    if (!stop) break;
    stops.push(stop);
  }
  const shopStillOpen = await page.evaluate(() => !document.getElementById("shopCard")?.classList.contains("hidden"));
  const paused = await page.evaluate(() => document.body.classList.contains("paused"));
  await context.close();

  assert.ok(stops.length >= 6, `商店开着时 Tab 只量到 ${stops.length} 站，量具没接上`);
  const inActions = stops.filter((stop) => stop.inActions);
  assert.equal(inActions.length, 0, `商店开着时 Tab 落进了动作条死站：${inActions.map((s) => s.label).join("/")}`);
  const outside = stops.filter((stop) => !stop.inShop && !stop.inTop);
  assert.deepEqual(outside.map((stop) => stop.label), [], "商店开着时 Tab 跑出了「商店卡 + 顶栏」作用域");
  assert.ok(stops.some((stop) => stop.inShop), "Tab 一站都没进商店卡");
  assert.ok(shopStillOpen, "量 Tab 的过程中商店被关了");
  assert.ok(paused, "商店开着却没有暂停（0.11.171 契约）");
  return { stops: stops.length, shops: stops.filter((stop) => stop.inShop).length, top: stops.filter((stop) => stop.inTop).length };
}

// 0.11.493：商店卡盖住模态浮层。
// 小屏（portrait）商店卡是 position:fixed 的全卡片，曾经给到 z-index 18；而技能/设置/图鉴/难度
// 这些浮层走 .class-modal 的 z-index 10。于是「小屏开了商店再按 K 开技能面板」时，商店卡连同它
// 顶部 sticky 的标题条把面板一起压在下面——焦点环画在商店卡背后，鼠标点不到面板按钮，
// 键盘用户看得见「关闭」却不知道自己停在哪。层级口径定为：模态浮层 10 > 商店卡 9 > 暂停遮罩 8，
// 同时商店卡仍要盖住顶栏与画布（tab 作用域里顶栏属于商店场景）。本段就是这条口径的门禁：
//   1) 商店 + 技能面板：面板关闭按钮中心 elementFromPoint 必须落在面板内（没被商店卡盖住）；
//   2) 商店 + 设置面板同理（另一个 modal）；
//   3) 面板关掉、只剩商店时，商店卡的购买按钮中心必须落在商店卡内（没被反向压扁）。
async function shopPanelLayering(browser) {
  const { context, page } = await openPaused(browser, 320, 480);
  await armTrap(page);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  await page.keyboard.press("KeyF");
  await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
  await page.waitForTimeout(200);

  const probeCenter = (target) =>
    page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const box = el.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return {
        ok: Boolean(hit && (hit === el || el.contains(hit))),
        hit: hit ? `${hit.tagName.toLowerCase()}${hit.id ? `#${hit.id}` : ""}.${(hit.className || "").toString().split(" ")[0]}` : "(空)",
        label: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 8)
      };
    }, target);

  // 只有技能面板能与商店叠加（K 键）；设置/图鉴走顶栏按钮，而小屏顶栏正被商店卡盖住，
  // 且「打开设置会顺手关掉商店」——所以叠层只量技能面板这一种，其余面板的层级由 focus-audit 量。
  await page.keyboard.press("KeyK");
  await page.waitForFunction(() => !document.getElementById("skillModal")?.classList.contains("hidden"), null, { timeout: 8000 });
  await page.waitForTimeout(200);
  const skillButton = "#skillModal > .modal-close";
  const panelHit = await probeCenter(skillButton);
  // 面板关掉，回到「只有商店」的形态。这里故意点面板自己的关闭按钮：既能验证面板在最上层，
  // 又能验证「关面板不解冻商店」（Esc 会连商店一起关掉，量不到只剩商店的形态）。
  await page.click(skillButton, { timeout: 4000 });
  await page.waitForTimeout(300);
  const afterClose = await page.evaluate(() => ({
    shop: !document.getElementById("shopCard")?.classList.contains("hidden"),
    paused: document.body.classList.contains("paused")
  }));
  const shopOnly = await probeCenter("#shopGoods button.link-button");
  const shopOpen = await page.evaluate(() => !document.getElementById("shopCard")?.classList.contains("hidden"));
  await context.close();

  assert.ok(shopOpen, "量层级的过程中商店自己关掉了，量具没接上");
  assert.ok(panelHit?.ok, `小屏商店卡把技能面板的「${panelHit?.label}」压在下面（中心命中 ${panelHit?.hit}），键盘/触摸都点不到面板`);
  assert.ok(afterClose.shop && afterClose.paused, "点面板关闭按钮把商店一起关了，叠层关闭路径串味");
  assert.ok(shopOnly?.ok, `只剩商店时商店按钮中心被 ${shopOnly?.hit} 盖住，层级改过头了`);
  return { panel: panelHit.label, shopHit: shopOnly.label };
}

// 0.11.494：小屏商店卡盖住顶栏。
// 商店卡在小屏（portrait）是整张 fixed 卡片，原先 `top: 8px` —— 而小屏顶栏只有 33–43px 高，商店一开，
// 「技能 / 难度 / 图鉴 / 设置 / 音效」五个按钮全被卡片压在下面。键盘还能 Tab 到它们（0.11.491 把顶栏
// 纳入了商店作用域），手指却点不到，同一件事两种可达性。修法是把顶栏实测高度写进 `--topbar-h`，
// 商店卡从顶栏下沿展开。本段在三个视口各量一次：商店开着时顶栏 5 个按钮的中心必须命中按钮自己。
async function shopTopbarReachable(browser) {
  const rows = [];
  // 0.11.495：加 640×360 一档（更矮的横屏），并顺带断言卡片底边不越过能力条顶边——
  // 横屏商店卡原先 `bottom: 8px`，844×390 实测卡片底 382 / 能力条顶 318，压掉 7 个按钮 64px。
  for (const [width, height] of [
    [320, 480],
    [390, 844],
    [844, 390],
    [640, 360]
  ]) {
    const { context, page } = await openPaused(browser, width, height);
    await armTrap(page);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    await page.keyboard.press("KeyF");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(300);
    const row = await page.evaluate((viewport) => {
      const ids = ["skillBtn", "difficultyBtn", "bestiaryBtn", "settingsBtn", "muteBtn"];
      const blocked = [];
      for (const id of ids) {
        const el = document.getElementById(id);
        const box = el.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (!hit || !el.contains(hit)) {
          blocked.push(`${id}<-${hit ? `${hit.tagName.toLowerCase()}${hit.id ? `#${hit.id}` : ""}` : "(空)"}`);
        }
      }
      const card = document.getElementById("shopCard").getBoundingClientRect();
      const bar = document.querySelector(".action-bar").getBoundingClientRect();
      // 0.11.496：地图栏（标题 + 停靠目标卡）也在卡片上方，商店一开不能把它整条吃掉。
      const header = document.querySelector(".map-header").getBoundingClientRect();
      const objective = document.getElementById("mapObjective");
      const objCovered = [];
      for (const node of [objective.querySelector("strong"), ...objective.querySelectorAll(".objective-checks span")]) {
        if (!node) continue;
        const box = node.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) continue;
        const hit = document.elementFromPoint(box.left + Math.min(6, box.width / 2), box.top + box.height / 2);
        if (hit && document.getElementById("shopCard").contains(hit)) objCovered.push(node.textContent.trim());
      }
      return {
        viewport,
        topbarH: Math.round(document.querySelector(".topbar").getBoundingClientRect().height),
        headerBottom: Math.round(header.bottom),
        docked: objective.classList.contains("objective-docked"),
        objCovered,
        cardTop: Math.round(card.top),
        cardBottom: Math.round(card.bottom),
        barTop: Math.round(bar.top),
        blocked
      };
    }, `${width}x${height}`);
    rows.push(row);
    await context.close();
  }
  const bad = rows.filter((row) => row.blocked.length);
  assert.deepEqual(
    bad.map((row) => `${row.viewport}：${row.blocked.join("、")}`),
    [],
    "商店开着时顶栏按钮被商店卡盖住，触摸点不到（键盘却能 Tab 到）"
  );
  // 卡片必须真的从顶栏下沿开始，否则「没被盖住」可能只是按钮恰好压在卡片边缘之外。
  for (const row of rows) {
    assert.ok(
      row.cardTop >= row.topbarH,
      `${row.viewport} 商店卡 top=${row.cardTop} 没有从顶栏下沿（${row.topbarH}）开始`
    );
  }
  // 0.11.496：卡片必须从地图栏下沿开始。地图栏里停靠着「当前在打什么 + 8/8」——
  // 844×390 实测卡片 44 起、停靠卡 42–56，标题与三项进度整条被盖（商店一开就看不到目标进度）。
  for (const row of rows) {
    assert.ok(
      row.cardTop >= row.headerBottom,
      `${row.viewport} 商店卡 top=${row.cardTop} 没有越过地图栏下沿（${row.headerBottom}）`
    );
  }
  // 只对「停靠态」判：停靠的目标卡搬进了地图栏（画布外），它必须一直可见；
  // 竖屏未停靠时目标卡还在画布里，而竖屏商店卡本来就是盖住画布的整块面板（390×844 实测 83–693），
  // 那是产品形态、不是遮挡缺陷。
  const objHidden = rows.filter((row) => row.docked && row.objCovered.length);
  assert.deepEqual(
    objHidden.map((row) => `${row.viewport}：${row.objCovered.join("、")}`),
    [],
    "商店开着时停靠在地图栏里的目标进度被商店卡盖住"
  );
  // 卡片底边必须落在能力条顶边之上，否则技能/攻击/药水的状态被商店卡压掉一截。
  const overlapping = rows.filter((row) => row.cardBottom > row.barTop);
  assert.deepEqual(
    overlapping.map((row) => `${row.viewport}：卡底 ${row.cardBottom} > 能力条顶 ${row.barTop}`),
    [],
    "商店卡压住了能力条（技能/攻击/药水按钮被盖）"
  );
  return rows.map((row) => `${row.viewport}(顶栏${row.topbarH}/卡${row.cardTop}-${row.cardBottom}/条${row.barTop})`).join(" · ");
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  const walk = await keyboardContract(browser);
  const rows = await geometryMatrix(browser);
  const hint = await pausedRegionHint(browser);
  const reset = await resetWhilePaused(browser);
  const layeredPause = await layeredPauseCoverage(browser);
  const handoff = await panelFocusHandoff(browser);
  const shopHandoff = await shopReasonHandoff(browser);
  const shopScope = await shopTabScope(browser);
  const shopReveal = await shopScrollReveal(browser);
  const layering = await shopPanelLayering(browser);
  const topbarReach = await shopTopbarReachable(browser);
  await browser.close();
  console.log(
    `PASS 暂停焦点：焦点进「继续游戏」；Tab 圈内 ${walk.slice(0, 6).join("→")}… 无死站；Enter/Esc 继续后还回 F 交互、商店没被带走`
  );
  console.log(`PASS 暂停卡片几何：${rows.map((r) => `${r.viewport}(裁${r.cardOut}px/${r.button.w}×${r.button.h})`).join(" · ")} 全部可点`);
  console.log(`PASS 暂停中区域提示：「${hint.paused}」→ 继续后「${hint.resumed}」`);
  console.log(`PASS 暂停中重置：二次确认后回到职业页，暂停态/遮罩/按钮态一起清掉，Tab 第 ${reset.stops} 站即职业卡`);
  console.log(
    `PASS 面板焦点交接：开面板进面板（${handoff.inPanel.focusInside}）· 关面板后焦点「${handoff.afterMouseClose.text}」/「${handoff.afterEscClose.text}」· 暂停 ${handoff.afterMouseClose.paused}/${handoff.afterEscClose.paused}`
  );
  console.log(
    `PASS 商店认领：面板叠在商店上（焦点进面板 ${shopHandoff.layered.focusInside}）· 关面板后仍按商店暂停 ${shopHandoff.afterClose.paused}、商店 ${shopHandoff.afterClose.shopOpen}`
  );
  console.log(
    `PASS 商店 Tab 作用域：${shopScope.stops} 站 = 商店卡 ${shopScope.shops} + 顶栏 ${shopScope.top}，动作条 0 站、越界 0 站`
  );
  console.log(`PASS 商店滚动保可见：320×480 下商店卡 ${shopReveal.stops} 站全部落在滚动容器可视区内`);
  console.log(`PASS 商店叠面板层级：320×480 商店卡不再压住浮层（「${layering.panel}」中心可点、关掉后商店仍在）；只剩商店时「${layering.shopHit}」照旧在最上层`);
  console.log(
    `PASS 商店里顶栏可点、不压能力条、不盖地图栏：${topbarReach}，5 个顶栏按钮中心全部命中自身，地图栏目标进度 0 遮挡`
  );
  console.log(`PASS 暂停分层：后台暂停中重置同样收干净；暂停中开技能面板点暗区/关面板都不解冻（Esc 才恢复）`);
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
