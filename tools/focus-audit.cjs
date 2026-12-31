#!/usr/bin/env node
// 0.11.470：键盘可达性普查（桌面档 `npm run qa:focus`）。
//
// 为什么做：触摸普查把「手指能不能点到」量干净了，但桌面键盘用户是另一条路径——
// Tab 到某个元素、屏幕上有没有可见的焦点指示、能否 Tab 出去（焦点陷阱）。
// 现有 CSS 只写了 `button:focus-visible`，`[role=button]` / 带 tabindex 的容器 / select / input
// 这些同样能拿到焦点的元素没有兜底规则，指上去和没指上去长得一样。
//
// 口径：
//   - 场景内反复按 Tab，每步读 document.activeElement（穿透 shadow 不考虑，本作没有）。
//   - 判红：按 Tab 前先在「该元素未聚焦」时截同一块区域，按 Tab 后再截一次；
//     两张图字节一致 = 焦点变化在屏幕上不可见 = 无焦点指示。
//   - 焦点跑出场景容器（回到 body 或顶栏）时停止，本轮场景结束。
//   - 每个元素只判一次；同一选择器+同一尺寸的多条合并，避免 20 个装备格刷屏。
//
// 用法：npm run qa:focus [-- --scene=hud,shop] [--json] [--all]
// 退出码：0 全过；1 有「无可见焦点指示」的元素；2 环境不满足（本地服务没起）。
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");
const { enterGame } = require("../tests/game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const JSON_ONLY = process.argv.includes("--json");
const SHOW_ALL = process.argv.includes("--all");
// 0.11.473：`--order` 只记录真实 Tab 序列、判「视觉上是不是乱跳」，不截图像、不判红。
const ORDER_ONLY = process.argv.includes("--order");
// 0.11.474：`ORDER_STRICT=1` 才判红（同容器逆向 > 0 即失败）；默认仍只报告。
const ORDER_STRICT = process.env.ORDER_STRICT === "1";
// 逐站打印 Tab 序列，用来回答「这一下 Tab 到底跳到哪」。
const ORDER_VERBOSE = process.env.ORDER_VERBOSE === "1";
// 0.11.475：视口可覆盖（`ORDER_VIEWPORT=390x844`）。默认桌面 1280×800；
// 手机档只用改视口，触摸上下文交给场景本身判断——这里量的是 Tab 顺序，与指针类型无关。
// 0.11.478：视口窄不等于触屏。`qa:tap` 早就按「宽 ≤900 默认触控上下文」量了，
// 这里却一直用鼠标口径（fine pointer），于是 `@media (pointer:coarse)` 那一批规则在手机档根本没生效——
// 同一个页面两套口径，读数自然对不上。`ORDER_TOUCH=0|1` 可强制。
const TOUCH = process.env.ORDER_TOUCH === "1" ? true : process.env.ORDER_TOUCH === "0" ? false : null;
const VIEWPORT = (() => {
  const [w, h] = String(process.env.ORDER_VIEWPORT || "1280x800")
    .toLowerCase()
    .split("x")
    .map((n) => Number.parseInt(n, 10));
  return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? { width: w, height: h } : { width: 1280, height: 800 };
})();
const SCENE_ARG = (process.argv.find((arg) => arg.startsWith("--scene=")) || "").slice("--scene=".length);
// 每场景最多按这么多次 Tab（防止焦点陷阱把工具卡死）。
const MAX_TABS = Number(process.env.FOCUS_MAX_TABS || 60);
// 截图外扩：焦点环一般画在盒外 2–4px，clip 不带外扩会看不见指示。
const PAD = 10;

const MODAL_SCENES = {
  bestiary: { button: "#bestiaryBtn", modal: "#bestiaryModal" },
  settings: { button: "#settingsBtn", modal: "#settingsModal" },
  skills: { button: "#skillBtn", modal: "#skillModal" },
  difficulty: { button: "#difficultyBtn", modal: "#difficultyModal" }
};
const SCENES = SCENE_ARG
  ? SCENE_ARG.split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  : ["title", "hud", "pause", "shop", "pause-skill", "shop-skill", "shop-settings", "shop-bestiary", "abyss-choice", ...Object.keys(MODAL_SCENES)];

// 0.11.489：深渊三选一的存档夹具（与 tests/ui-abyss-choice.cjs 同源）——清层后必定弹三选一，
// 是「暂停 + 浮层」之外最后没量过的一种叠层（它同时也让世界暂停，作用域归属需要单独验）。
function makeAbyssSave() {
  const save = JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "saves", "taoist-100-complete.json"), "utf8"));
  const floor = 5;
  save.currentMapId = `abyss-F${floor}`;
  save.abyssFloor = floor;
  save.abyssBest = Math.max(floor, Number(save.abyssBest) || 0);
  save.player.x = 480;
  save.player.y = 780;
  save.abyssRun = { seed: 6, blessings: [] };
  save.mapProgress = save.mapProgress || {};
  save.mapProgress[`abyss-F${floor}`] = {
    kills: 5,
    need: 5,
    bossDefeated: true,
    completed: false,
    rewardClaimed: true,
    completionAnnounced: false,
    resourceClaimed: true,
    siteClaimed: true,
    killAnnounced: true,
    echoEarlyDefeated: false,
    bossMarksAwarded: true
  };
  return save;
}

function makeSave() {
  const save = JSON.parse(JSON.stringify(require("../saves/mage-100-complete.json")));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  save.player.x = 300;
  save.player.y = 1080;
  save.player.hp = save.player.maxHp;
  return save;
}

// 0.11.472：启动路径上的无障碍模块改成了「首次动手即加载」（首屏瘦身 -563B br）。
// 量具必须先把懒包装配完再开始量：否则装配动作（把焦点收进当前浮层）可能正好落在
// 第一个被测元素的 blur 与聚焦之间，让「失焦截图」也带着焦点环，造假失败。
async function armLazyA11y(page) {
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await page.waitForFunction(() => window.__modalFocusInstalled === true, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(150);
}

// 0.11.473：按真实 Tab 键走一遍，记录每站的几何与所属容器。
// 只报告，不判红：先量几天噪声，再决定「视觉乱跳」的阈值要不要进门禁。
const TAB_STEP = () => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return null;
  const rect = el.getBoundingClientRect();
  const box = el.closest('[role="dialog"]') || el.closest("header,main,aside,section,footer") || document.body;
  const parts = [];
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    if (node.id) {
      parts.unshift(`#${node.id}`);
      break;
    }
    const cls = (node.className || "").toString().split(/\s+/).filter(Boolean)[0];
    parts.unshift(cls ? `${node.tagName.toLowerCase()}.${cls}` : node.tagName.toLowerCase());
  }
  // 0.11.477：祖先 id 链——判「开屏焦点在不在这个浮层里」不能只看 path 前缀，
  // 深层按钮的 path 只从能取到 id 的那一层开始拼（标题页实测是 #classOptions>button.class-option，
  // 而它确实在 #classModal 里）。
  // 0.11.489：同一容器的「兄弟按钮」path 原本完全一样（三张祝福卡、六行技能升级按钮），
  // 去重后会被当成同一站，量到的站点数与真实可聚焦元素数不符。这里把元素自身的标识性
  // data-* 拼进 path，同一个容器内的兄弟节点就能分开。
  const DATA_KEYS = ["blessingChoice", "upgradeSkill", "buy", "buyMarks", "equipSlot", "bagSort", "closeSkill", "summonRune"];
  const dataTag = [];
  for (const key of DATA_KEYS) {
    const value = el.dataset?.[key];
    if (value !== undefined) dataTag.push(`[${key}=${value}]`);
  }
  const ancestors = [];
  for (let node = el; node && node !== document.body; node = node.parentElement) if (node.id) ancestors.push(node.id);
  return {
    path: `${parts.join(">")}${dataTag.join("")}`,
    ancestors,
    label: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 16),
    top: Math.round(rect.top),
    left: Math.round(rect.left),
    h: Math.round(rect.height),
    box: box.id || box.tagName.toLowerCase(),
    // 0.11.493：这一站是不是被别的层盖住了（中心点没命中自己/后代）。
    // 320×480 开店时商店卡（fixed，z-index 18）连顶栏一起盖住，Tab 却仍把顶栏算进圈里，
    // 焦点环画在卡片 sticky 标题背后——玩家看不见自己停在哪。
    covered: (() => {
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return hit && hit !== el && !el.contains(hit) ? `${hit.id || hit.className || hit.tagName}` : "";
    })()
  };
};

// 自带 context 的场景（目前只有 abyss-choice）要连 context 一起关，否则会漏一个浏览器上下文。
async function closeScenePage(page) {
  if (page.__ownContext) {
    await page.__ownContext.close();
    return;
  }
  await page.close();
}

async function recordTabOrder(page) {
  const steps = [];
  for (let i = 0; i < MAX_TABS; i += 1) {
    await page.keyboard.press("Tab");
    const step = await page.evaluate(TAB_STEP);
    // 0.11.490：焦点掉到 body（陷阱没装 / 漏了这一层）时 TAB_STEP 返回 null，原来直接 break——
    // 报告只剩「2 站、两站不判」照样全绿，而屏幕上已经是完全没有焦点框的状态。
    // 这里补一条哨兵站再收工，让逃逸检测能看见它。
    if (!step) {
      steps.push({ path: "@body", ancestors: [], label: "焦点掉到页面根", top: 0, left: 0, h: 0, box: "body" });
      break;
    }
    // 焦点陷阱开着时 Tab 会在面板内打转：一旦回到走过的站点就停，别把 60 次全刷进报告。
    if (steps.some((item) => item.path === step.path)) break;
    steps.push(step);
  }
  return steps;
}

function summarizeOrder(scene, steps, openFocus) {
  // 0.11.474：逆向按「同容器 / 跨容器」分开记。跨容器（顶栏 → 画布）是设计使然，不算乱序；
  // 站点只有 2 个的面板不判顺序——难度面板只有「关闭」+「切换」，Tab 必然来回，回跳是循环本身。
  const backSame = [];
  const backCross = [];
  const hops = [];
  const wraps = [];
  // 0.11.490：回绕不算逆向。焦点陷阱把 Tab 圈住后，序列的最后一跳必然从末站回到首站——
  // 竖排布局里这一跳的 y 会跳回最上方（小屏三张祝福卡：y=319 → 136），旧判据照抄就假红。
  // 判据改成「这一站此前没走过」才比 y：走过就是回绕，只记读数不判红。
  // 初值要带上开屏焦点：循环闭合的那一站是「回到开屏焦点」，它此前没在 steps 里出现过，
  // 只看 steps 会把这一跳当成新站（小屏三张竖排卡正是这样被判成逆向）。
  const seen = new Set([openFocus?.path, steps[0]?.path].filter(Boolean));
  for (let i = 1; i < steps.length; i += 1) {
    const prev = steps[i - 1];
    const now = steps[i];
    if (now.box !== prev.box) hops.push(`${prev.box} → ${now.box}`);
    const wrapped = seen.has(now.path);
    seen.add(now.path);
    if (wrapped) {
      wraps.push(`${prev.label || prev.path} → ${now.label || now.path}`);
      continue;
    }
    // 逆向跳跃：下一站整体落在上一站上方 100px 以上，键盘序列和眼睛看到的顺序不一致。
    if (now.top + now.h <= prev.top - 100) {
      const pair = `${prev.label || prev.path} → ${now.label || now.path}`;
      if (now.box === prev.box) backSame.push(pair);
      else backCross.push(pair);
    }
  }
  const unique = new Set(steps.map((step) => step.path)).size;
  const trivial = unique <= 2;
  // 0.11.490：逃逸检测。开屏焦点落在某个浮层里时，Tab 序列必须一直留在那一层——
  // 之前的量具只看「站点数 / 逆向 / 开屏焦点」，焦点陷阱整个没装（或中途失效）时序列会
  // 直接走到顶栏和画布上，照样显示「N 站、0 逆向」全绿。实测在没装陷阱的页面上量过：
  // 三张祝福卡之后 Tab 落到 body 再到顶栏，报告仍然漂亮。
  // `pause` 豁免：暂停的作用域是「遮罩 + 顶栏」（见 modal-focus.js 的 pauseScope），跨到顶栏是设计。
  const allowed = ORDER_EXPECT_SCOPE[scene];
  const outsideScope = allowed ? steps.filter((step) => !allowed.includes(step.box)).map((step) => `${step.box}/${step.label || step.path}`) : [];
  const scope = openFocus?.box || null;
  const trapped = scope && ORDER_TRAP_SCOPES.has(scope);
  const escapes = trapped ? steps.filter((step) => step.box !== scope).map((step) => `${step.box}/${step.label || step.path}`) : [];
  // 0.11.493：遮挡站。可达但看不见的站点和死站一样糟——键盘用户会停在看不见的位置。
  const occluded = steps.filter((step) => step.covered).map((step) => `${step.covered}/${step.label || step.path}`);
  return {
    scene,
    openFocus,
    stops: steps.length,
    unique,
    trivial,
    looping: steps.length < MAX_TABS,
    backSame: trivial ? [] : backSame,
    backCross,
    hops,
    wraps,
    escapes,
    outsideScope,
    occluded,
    steps
  };
}

async function openScene(context, scene) {
  // 0.11.489：addInitScript 挂在 context 上，同一 context 里先前场景注册的存档脚本会一起跑，
  // 实测最终生效的是先注册那份（mage 城镇档），深渊档写不进去 → abyss-choice 永远等不到三选一。
  // 所以这一场景单开一个 context，跑完连 context 一起关（见 closeScenePage）。
  const ownContext =
    scene === "abyss-choice"
      ? await context.browser().newContext({
          viewport: VIEWPORT,
          serviceWorkers: "block",
          hasTouch: TOUCH ?? VIEWPORT.width <= 900,
          isMobile: TOUCH ?? VIEWPORT.width <= 900
        })
      : null;
  const saveContext = ownContext || context;
  const page = await saveContext.newPage();
  if (ownContext) page.__ownContext = ownContext;
  if (scene === "title") {
    await page.goto(BASE_URL, { waitUntil: "load" });
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        return modal && !modal.classList.contains("hidden");
      },
      { timeout: 30000 }
    );
    await page.waitForTimeout(500);
    await armLazyA11y(page);
    return page;
  }
  const save = scene === "abyss-choice" ? makeAbyssSave() : makeSave();
  await saveContext.addInitScript(
    ({ key, save }) => {
      if (sessionStorage.getItem("__focusSeeded")) return;
      localStorage.setItem(key, JSON.stringify(save));
      sessionStorage.setItem("__focusSeeded", "1");
    },
    { key: SAVE_KEY, save }
  );
  await enterGame(page, BASE_URL);
  await page.waitForTimeout(500);
  if (scene === "shop") {
    await page.keyboard.press("KeyF");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(300);
  } else if (scene === "pause") {
    await page.click("#pauseBtn");
    await page.waitForFunction(() => !document.getElementById("pauseOverlay")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(300);
  } else if (scene === "abyss-choice") {
    // 0.11.489：三选一浮层自己就是暂停源，等它弹出后再量。
    // 同一条用例里排在后面的页面会被无头浏览器判成后台页、RAF 被节流，三选一就不弹；
    // 先置前并手动补一帧（与 tests/ui-abyss-choice.cjs 的 boot 同口径）。
    await page.bringToFront();
    await page.evaluate(() => window.__ONEKNIFE_E2E__?.testApi?.renderAll());
    await page.waitForTimeout(250);
    await page.waitForFunction(() => {
      const modal = document.getElementById("abyssBlessingModal");
      return modal && !modal.classList.contains("hidden");
    }, null, { timeout: 15000 });
    await page.waitForTimeout(300);
  } else if (scene === "shop-settings") {
    // 0.11.488：商店卡开着再开设置页——两层都不是 role=dialog 的主路径（商店是画布内卡片），
    // 焦点作用域应归最后打开的设置浮层。
    await page.keyboard.press("KeyF");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(200);
    await page.click("#settingsBtn");
    await page.waitForFunction(() => !document.getElementById("settingsModal")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(300);
  } else if (scene === "shop-bestiary") {
    // 0.11.488：商店卡开着点顶栏「图鉴」——商店是画布内卡片（不挡顶栏），图鉴浮层盖上来后
    // 焦点作用域必须归图鉴。反过来的「图鉴 + 设置」在鼠标路径下不成立：图鉴是全屏浮层，顶栏点不到。
    await page.keyboard.press("KeyF");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(200);
    await page.click("#bestiaryBtn");
    await page.waitForFunction(() => !document.getElementById("bestiaryModal")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(300);
  } else if (scene === "shop-skill") {
    // 0.11.486：商店卡开着再按 K 叠技能面板。这里是「reason 停在下面一层」的历史问题区
    // （暂停由 shop 认领，面板又要盖在商店上），焦点作用域归最上层面板才正确。
    await page.keyboard.press("KeyF");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(200);
    await page.keyboard.press("KeyK");
    await page.waitForFunction(() => !document.getElementById("skillModal")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(300);
  } else if (scene === "pause-skill") {
    // 0.11.485：暂停中打开技能面板。暂停时顶栏被遮罩盖住点不到，只能走快捷键（默认 K）。
    // 这一层是「暂停 + 面板」叠着的形态，历史缺陷（面板开着但 Tab 逃到遮罩/暂停没解冻）都出在这里。
    await page.click("#pauseBtn");
    await page.waitForFunction(() => !document.getElementById("pauseOverlay")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.keyboard.press("KeyK");
    await page.waitForFunction(() => !document.getElementById("skillModal")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(300);
  } else if (MODAL_SCENES[scene]) {
    const { button, modal } = MODAL_SCENES[scene];
    await page.click(button);
    await page.waitForFunction((id) => !document.getElementById(id)?.classList.contains("hidden"), modal.slice(1), { timeout: 8000 });
    await page.waitForTimeout(300);
  }
  await armLazyA11y(page);
  return page;
}

// 页内：收集「理论上能拿到焦点」的元素（tabindex ≥0、原生可聚焦、role=button），
// 只留当前可见的。顺序不重要——这里量的是「有没有可见指示」，不是 Tab 顺序。
const FOCUSABLES = () => {
  const sel = [
    "button",
    "a[href]",
    "input:not([type='hidden'])",
    "select",
    "textarea",
    "[tabindex]:not([tabindex='-1'])",
    "[role='button']"
  ].join(",");
  const path = (el) => {
    const parts = [];
    let node = el;
    for (let depth = 0; node && node !== document.body && depth < 4; depth += 1) {
      const id = node.id ? `#${node.id}` : "";
      const cls = node.classList.length ? `.${[...node.classList].slice(0, 2).join(".")}` : "";
      parts.unshift(`${node.tagName.toLowerCase()}${id}${cls}`);
      node = node.parentElement;
    }
    return parts.join(">");
  };
  const out = [];
  // 把过滤后的真实节点存到 window 上：索引按这份清单走，
  // 否则「焦点/滚动让遮挡关系变化 → 二次过滤结果位移 → 索引指到别的元素」会造出一堆假 SKIP。
  const nodes = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el.disabled) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) continue;
    if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= innerHeight || rect.left >= innerWidth) continue;
    if (getComputedStyle(el).visibility === "hidden" || getComputedStyle(el).pointerEvents === "none") continue;
    // 0.11.470：被浮层盖住的元素不算——它此刻在屏幕上本来就看不见，
    // 聚焦画不画出环都会因为没有像素变化被误判成「无焦点指示」（实测浮层场景里的「前往出口」就是这样假红）。
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    if (hit && hit !== el && !el.contains(hit)) continue;
    nodes.push(el);
    out.push({
      path: path(el),
      label: (el.textContent || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 18),
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute("role") || "",
      w: Math.round(rect.width),
      h: Math.round(rect.height),
      index: nodes.length - 1
    });
  }
  window.__focusList = nodes;
  return out;
};

// 按索引聚焦/失焦，返回该元素聚焦后的截图矩形。
const focusByIndex = ({ index, on }) => {
  const el = window.__focusList?.[index];
  if (!el || !el.isConnected) return null;
  el.scrollIntoView({ block: "center", inline: "center" });
  if (on) {
    el.focus({ preventScroll: true });
  } else {
    el.blur();
    document.activeElement?.blur?.();
  }
  const rect = el.getBoundingClientRect();
  return {
    x: rect.x,
    y: rect.y,
    w: Math.round(rect.width),
    h: Math.round(rect.height),
    focused: document.activeElement === el
  };
};

async function shot(page, rect) {
  const clip = {
    x: Math.max(0, rect.x - PAD),
    y: Math.max(0, rect.y - PAD),
    width: Math.min(page.viewportSize().width, rect.w + PAD * 2),
    height: Math.min(page.viewportSize().height, rect.h + PAD * 2)
  };
  clip.width = Math.max(1, Math.round(clip.width));
  clip.height = Math.max(1, Math.round(clip.height));
  return page.screenshot({ clip, animations: "disabled" });
}

// 0.11.477：信息浮层的「开屏焦点必须在浮层里」。焦点陷阱装好时会把焦点送进浮层，
// 但如果浮层自己没声明 tabindex，或装好时玩家已经在别处，焦点就会留在后面——键盘用户
// 看到浮层却没落进去。这张表把「哪个场景应该落在哪个容器」写死，严格模式据此判红。
// 0.11.490：逃逸检测只对「真模态」生效。焦点陷阱（modal-focus.js）管的容器只有下面这些：
// 六个 aria-modal 浮层 + 暂停遮罩 + 物品详情条。商店卡 `#shopCard`、侧栏、顶栏、动作条都
// 不是模态，Tab 在其中穿行本来就是正常路径——把它算成逃逸会让 `shop` 场景假红 8 站。
// 0.11.491：作用域白名单——比「开屏焦点落在哪」更贴产品语义的一层断言。
// `shop` 开店后 Tab 必须留在「商店卡 + 顶栏」：动作条（普攻/六个技能/大招/传送）在 reason=shop 时
// 全被 input.js 拒绝，落进去就是死站；背包格/装备格/区域节点同理不进作用域。
// 值用 TAB_STEP 的 `box`（closest 到 role=dialog / header,main,aside,section,footer 的那一层，
// 有 id 时取 id）：商店卡是 `section#shopCard` → `shopCard`，顶栏是 `header`。
const ORDER_EXPECT_SCOPE = {
  shop: ["shopCard", "header"]
};

const ORDER_TRAP_SCOPES = new Set([
  "classModal",
  "bestiaryModal",
  "settingsModal",
  "skillModal",
  "difficultyModal",
  "abyssBlessingModal",
  "pauseOverlay",
  "itemSheet"
]);

const ORDER_EXPECT_OPEN_FOCUS = {
  title: "#classModal",
  pause: "#pauseOverlay",
  "pause-skill": "#skillModal",
  "shop-skill": "#skillModal",
  "shop-settings": "#settingsModal",
  "shop-bestiary": "#bestiaryModal",
  "abyss-choice": "#abyssBlessingModal",
  bestiary: "#bestiaryModal",
  settings: "#settingsModal",
  skills: "#skillModal",
  difficulty: "#difficultyModal"
};

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  // 键盘可达性是桌面口径：固定鼠标指针上下文，视口 1280×800。
  const context = await browser.newContext({
    viewport: VIEWPORT,
    serviceWorkers: "block",
    hasTouch: TOUCH ?? VIEWPORT.width <= 900,
    isMobile: TOUCH ?? VIEWPORT.width <= 900
  });
  const rows = [];
  const skipped = [];
  const orders = [];
  for (const scene of SCENES) {
    const page = await openScene(context, scene);
    // 先按一次 Tab，让 Chromium 进入「键盘模态」——之后 programmatic focus 才会命中 :focus-visible。
    await page.evaluate(() => document.body.focus?.());
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    if (ORDER_ONLY) {
      // 0.11.476：面板打开那一瞬间焦点落在哪（焦点陷阱装配时的第一站），单独记一列。
      const openFocus = await page.evaluate(TAB_STEP);
      const steps = await recordTabOrder(page);
      orders.push(summarizeOrder(scene, steps, openFocus));
      await closeScenePage(page);
      continue;
    }
    const list = await page.evaluate(FOCUSABLES);
    for (const item of list) {
      // 失焦状态截图 → 聚焦 → 再截一次；两张图一致 = 屏幕上没有任何变化。
      const plain = await page.evaluate(focusByIndex, { index: item.index, on: false });
      if (!plain) continue;
      await page.waitForTimeout(80);
      const plainShot = await shot(page, plain);
      const focused = await page.evaluate(focusByIndex, { index: item.index, on: true });
      if (!focused || !focused.focused) {
        skipped.push({ scene, path: item.path, reason: "程序化聚焦没拿到焦点（可能被 disabled 或 tabindex=-1）" });
        continue;
      }
      await page.waitForTimeout(80);
      const focusShot = await shot(page, focused);
      rows.push({ ...item, scene, changed: !plainShot.equals(focusShot) });
    }
    await closeScenePage(page);
  }
  await browser.close();

  const fails = rows.filter((row) => !row.changed);
  if (!JSON_ONLY) {
    process.stdout.write(`\n[focus] 视口 1280x800 · 场景 ${SCENES.join("/")} · 焦点站 ${rows.length} 个 · 无可见指示 ${fails.length} 个\n`);
    for (const item of skipped) {
      process.stdout.write(`  SKIP   ${item.scene}/${item.path} 未判：${item.reason}\n`);
    }
    const shown = SHOW_ALL ? rows : fails.slice(0, 20);
    for (const row of shown) {
      const status = row.changed ? "OK" : "FAIL";
      process.stdout.write(
        `  ${status.padEnd(4)} ${row.scene}/${row.path} · 「${row.label}」${row.role ? ` role=${row.role}` : ""}${
          row.changed ? "" : " 聚焦前后像素一致（无可见焦点指示）"
        }\n`
      );
    }
  }
  if (ORDER_ONLY) {
    const same = orders.reduce((sum, item) => sum + item.backSame.length, 0);
    const cross = orders.reduce((sum, item) => sum + item.backCross.length, 0);
    const escapes = orders.reduce((sum, item) => sum + item.escapes.length, 0);
    const scopeMiss = orders.reduce((sum, item) => sum + item.outsideScope.length, 0);
    const occludedCount = orders.reduce((sum, item) => sum + item.occluded.length, 0);
    const openFocusMiss = [];
    for (const item of orders) {
      const want = ORDER_EXPECT_OPEN_FOCUS[item.scene];
      if (!want) continue;
      const got = item.openFocus?.path || "";
      const chain = item.openFocus?.ancestors || [];
      if (!chain.includes(want.slice(1))) openFocusMiss.push({ scene: item.scene, want, got: got || "（无）" });
    }
    process.stdout.write(
      `\n[order] 视口 ${VIEWPORT.width}x${VIEWPORT.height} · 场景 ${SCENES.join("/")} · 同容器逆向 ${same} 处 / 跨容器逆向 ${cross} 处 / 逃逸 ${escapes} 站 / 越界 ${scopeMiss} 站 / 遮挡 ${occludedCount} 站${
        ORDER_STRICT ? "（严格模式：同容器逆向、逃逸、越界与遮挡必须为 0）" : "（只报告，不判红）"
      }\n`
    );
    for (const item of orders) {
      process.stdout.write(
        `  ${item.scene.padEnd(12)} 开屏 ${(item.openFocus?.label || "（无）").slice(0, 10).padEnd(10)} 站点 ${String(item.stops).padStart(2)} · 去重 ${String(item.unique).padStart(2)} · 同容器 ${item.backSame.length} · 跨容器 ${item.backCross.length} · 层跳 ${item.hops.length}${item.looping ? " · 循环" : ""}${item.trivial ? " · 两站不判" : ""}\n`
      );
      if (ORDER_VERBOSE) {
        for (const step of item.steps) process.stdout.write(`    TAB  ${step.box}/${step.path} 「${step.label}」 y=${step.top}\n`);
      }
      for (const jump of [...item.backSame, ...item.backCross].slice(0, 5)) process.stdout.write(`    BACK ${jump}\n`);
      for (const escape of item.escapes.slice(0, 5)) process.stdout.write(`    ESCAPE ${item.scene} 焦点跑到「${item.openFocus.box}」外：${escape}\n`);
      for (const out of item.outsideScope.slice(0, 5)) {
        process.stdout.write(`    SCOPE ${item.scene} 焦点越出作用域（${ORDER_EXPECT_SCOPE[item.scene].join(" / ")}）：${out}\n`);
      }
      for (const covered of item.occluded.slice(0, 5)) {
        process.stdout.write(`    OCCL ${item.scene} 焦点站被别的层盖住（看不见）：${covered}\n`);
      }
    }
    for (const item of openFocusMiss) {
      process.stdout.write(`  OPENFOCUS ${item.scene} 焦点不在「${item.want}」里，实际 ${item.got}\n`);
    }
    const ok = !ORDER_STRICT || (same === 0 && escapes === 0 && scopeMiss === 0 && occludedCount === 0 && openFocusMiss.length === 0);
    process.stdout.write(
      `ORDER ${JSON.stringify({
        ok,
        strict: ORDER_STRICT,
        report: true,
        scenes: orders.map((item) => item.scene),
        viewport: `${VIEWPORT.width}x${VIEWPORT.height}`,
        touch: TOUCH ?? VIEWPORT.width <= 900,
        backSame: same,
        backCross: cross,
        escapes,
        scopeMiss,
        occluded: occludedCount,
        openFocusMiss,
        detail: orders.map(({ steps, ...rest }) => rest)
      })}\n`
    );
    process.exit(ok ? 0 : 1);
  }
  process.stdout.write(
    `FOCUS ${JSON.stringify({
      ok: fails.length === 0,
      scenes: SCENES,
      stops: rows.length,
      fails: fails.length,
      skipped,
      worst: fails.slice(0, 12)
    })}\n`
  );
  process.exit(fails.length === 0 ? 0 : 1);
}

main().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exit(2);
});
