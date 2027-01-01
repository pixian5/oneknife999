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
// 用法：npm run qa:focus [-- --scene=hud,shop] [--json] [--all] [--dump=<path>]
// 0.11.497：`--dump=<path>` 落盘逐站清单（含每场景「DOM 里可聚焦但 Tab 没走到」的漏站），
// 让「120 站 vs 121 站」这种跨版本差一个人也能 diff，不用靠记忆数数。
// 退出码：0 全过；1 有「无可见焦点指示」的元素；2 环境不满足（本地服务没起）。
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("../tests/game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
// 0.11.531：顺序档门禁只量最终键盘焦点顺序，不量冷启动网络；title 页提前 modulepreload 生产 HUD 面板懒包
// （构建产物固定未哈希文件名，内部静态依赖会把 hashed render-hud chunk 一并预取/预编译）。
// modulepreload 只下载+解析模块、不执行模块代码，DOM/状态/焦点仍由生产代码按原路径生成；
// 文件不存在（非本地产物/旧构建）时不注入，不影响其他环境。
const HUD_PANEL_PRELOAD = (() => {
  const rel = "chunks/render-hud-panels.js";
  try {
    return fs.existsSync(path.join(__dirname, "..", "game", rel)) ? rel : "";
  } catch (error) {
    return "";
  }
})();

const SAVE_KEY = "oneknife999-prototype-save-v4";
const JSON_ONLY = process.argv.includes("--json");
const SHOW_ALL = process.argv.includes("--all");
// 0.11.473：`--order` 只记录真实 Tab 序列、判「视觉上是不是乱跳」，不截图像、不判红。
const ORDER_ONLY = process.argv.includes("--order");
// 0.11.474：`ORDER_STRICT=1` 才判红（同容器逆向 > 0 即失败）；默认仍只报告。
const ORDER_STRICT = process.env.ORDER_STRICT === "1";
// 0.11.523：顺序档（门禁）已提前消费装饰图补水，稳定窗可收紧到 100ms；普通截图型 qa:focus
// 仍保留 250ms，避免图片解码与首次布局变化落进失焦/聚焦两张截图的间隔造成假通过。
const HUD_STABLE_MS = ORDER_ONLY ? 100 : 250;
// 0.11.529：顺序档（门禁）只量静态键盘焦点顺序与几何，不判动画/过渡帧。
// 生产 HUD 上药水脉冲、首领红点、日志入场等 CSS 动画在无头软件光栅下每帧都要重绘，
// 即使主循环已冻结仍持续吃掉近 1 核 CPU（实测单档 pause-sheet 打开从 709ms CPU 降到 187ms）。
// 这里仅在 ORDER_ONLY 量具页里停掉动画/过渡并关掉平滑滚动，不改 DOM、可聚焦性、页面最终布局与焦点环；
// 普通截图型 qa:focus 保持原样，仍按真实渲染帧验「焦点指示在屏幕上可见」。
const ORDER_MOTION_CSS = "*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}";
async function disableOrderMotion(page) {
  if (page.__focusMotionOff) return;
  await page.addStyleTag({ content: ORDER_MOTION_CSS });
  page.__focusMotionOff = true;
}
// 逐站打印 Tab 序列，用来回答「这一下 Tab 到底跳到哪」。
const ORDER_VERBOSE = process.env.ORDER_VERBOSE === "1";
// 0.11.497：逐站清单落盘。给了这个参数才写文件，平时不多产生文件。
const DUMP_PATH = (process.argv.find((arg) => arg.startsWith("--dump=")) || "").slice("--dump=".length);
// 0.11.509：`--dump` 只写指定的 dump 文件，**不再自动写** dist/focus-dump/ 的门禁归档；
// 门禁基线只有显式 `--archive` 才会写（发布门禁 focus-dump-release.sh / qa:order:dump 用），`--no-archive` 优先。
// 教训（0.11.508）：手工探针 `--dump=…` 会自动归档，探针换一套场景集（6→14 全量）就把门禁基线的口径改了。
const ARCHIVE_FLAG = process.argv.includes("--archive");
const NO_ARCHIVE = process.argv.includes("--no-archive");
const WRITE_ARCHIVE = Boolean(DUMP_PATH) && ARCHIVE_FLAG && !NO_ARCHIVE;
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
// 0.11.515：pause-sheet 必须进默认场景集。0.11.498 写了这条场景（`--scene=pause-sheet` 手工能跑），
// 但默认清单漏了它 —— `qa:order:strict` / `qa:release-gate` 四档从没量过「暂停+详情条」叠层，
// 契约测试标题却写着「两条叠层场景进了默认场景集」，名不副实。现在默认 15 场景。
const DEFAULT_SCENES = [
  "title",
  "hud",
  "pause",
  "shop",
  "pause-skill",
  "shop-skill",
  "shop-settings",
  "shop-bestiary",
  "abyss-choice",
  "item-sheet",
  "pause-sheet",
  ...Object.keys(MODAL_SCENES)
];
const SCENES = SCENE_ARG
  ? SCENE_ARG.split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  : DEFAULT_SCENES;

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
  // 0.11.516：夹具里 1 号技能带 2.5 秒冷却，冷却中的技能键被 renderSkills 置 disabled，不进 DOM 可聚焦集。
  // 无头页的 dt 只有墙钟 ~0.44 倍，这 2.5 秒冷却实际要 ~7.5 秒才掉完：于是「量到 40 站还是 41 站」
  // 取决于页面加载快慢（串行 40、2 路并行偶发 41），四档 diff 会凭空冒出「消失站」假红。
  // 量具只看布局与焦点顺序，夹具冷却清零，站点数固定（hud 1280×800 恒 41 站）。
  save.player.cooldowns = (save.player.cooldowns || []).map(() => 0);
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
  await page.waitForFunction(() => window.__modalFocusInstalled === true, null, { timeout: 8000, polling: ORDER_ONLY ? 4 : "raf" }).catch(() => {});
  // 0.11.522：installModalFocus 同步完成激活，__modalFocusInstalled 为真后只需留一小段缓冲。
  // 0.11.526：顺序档只读 DOM 焦点，不再等这 40ms 绘制缓冲；截图型仍保留让焦点环先画出来。
  if (!ORDER_ONLY) await page.waitForTimeout(40);
}

// 0.11.497：列出「当前开着的浮层里，DOM 上可聚焦」的元素——用来和 Tab 实达站点对差。
// 口径与 TAB_STEP 一致（同样的 path 拼法），这样两边可以直接按 path 比对。
const MARK_FOCUSABLES = () => {
  const openOverlay = (() => {
    // 0.11.497：不能只看 `.hidden` 类——`#itemSheet` 是靠 inline `display` 开关的，
    // 按类判会把「已经关掉但带 role=dialog」的详情条当成本场景的浮层（实测每个场景都返回 itemSheet、dom 全 0）。
    // 用 checkVisibility() 统一判：display:none / visibility:hidden / content-visibility 跳过都算不可见。
    const visible = (el) => (typeof el.checkVisibility === "function" ? el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: false }) : true);
    const hidden = (el) => el.closest(".hidden") !== null || !visible(el);
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter((el) => !hidden(el));
    if (dialogs.length) return dialogs[dialogs.length - 1];
    for (const sel of ["#shopCard", "#pauseOverlay"]) {
      const el = document.querySelector(sel);
      if (el && !el.classList.contains("hidden") && !hidden(el)) return el;
    }
    return document.body;
  })();
  const DATA_KEYS = ["blessingChoice", "upgradeSkill", "buy", "buyMarks", "equipSlot", "bagSort", "closeSkill", "summonRune"];
  const pathOf = (el) => {
    const parts = [];
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      if (node.id) {
        parts.unshift(`#${node.id}`);
        break;
      }
      const cls = (node.className || "").toString().split(/\s+/).filter(Boolean)[0];
      parts.unshift(cls ? `${node.tagName.toLowerCase()}.${cls}` : node.tagName.toLowerCase());
    }
    const dataTag = [];
    for (const key of DATA_KEYS) {
      const value = el.dataset?.[key];
      if (value !== undefined) dataTag.push(`[${key}=${value}]`);
    }
    return `${parts.join(">")}${dataTag.join("")}`;
  };
  // 0.11.497：开屏就聚焦着的那个元素，Tab 一圈绕回来时会正好命中「元素身份重复」而收工，
  // 于是它永远不出现在 Tab 序列里 —— 旧口径把它算成「漏站」（实测 11 条全是它：面板关闭键、
  // 难度面板第一个按钮、三选一第一张卡）。它本身就是当前焦点，天然可达，单独标 opened 排除。
  const activeEl = document.activeElement;
  const candidates = openOverlay.querySelectorAll('button, [href], input, select, textarea, [tabindex]');
  const out = [];
  // 0.11.500：编号从「按候选顺序计数」改成「结构顺位」——只看「同父、同标签、同 class、同 data-*」的
  // DOM 顺位，不看这个元素此刻是否 disabled / 尺寸是否为 0。
  // 旧口径按候选顺序数：技能键上了冷却被 disabled 就从候选里掉出去，前面少一个 → 后面所有兄弟的序号
  // 整体前移一位（实测第 6 个键拿到 ~5、被当成「第 5 号已走过」，报成漏站；同一棵 DOM 冷却一过又绿）。
  // 顺位只看结构，冷却、重排、重渲染都不影响。
  const DATA_TAGS = ["blessingChoice", "upgradeSkill", "buy", "buyMarks", "equipSlot", "bagSort", "closeSkill", "summonRune"];
  const firstClass = (node) => (node.className || "").toString().split(/\s+/).filter(Boolean)[0] || "";
  const tagsOf = (node) => {
    const out = [];
    for (const key of DATA_TAGS) {
      const value = node.dataset?.[key];
      if (value !== undefined) out.push(`[${key}=${value}]`);
    }
    return out.join("");
  };
  const structuralIndex = (el) => {
    const parent = el.parentElement;
    if (!parent) return 1;
    const selfTags = tagsOf(el);
    let index = 0;
    for (const sib of parent.children) {
      if (sib.tagName !== el.tagName || firstClass(sib) !== firstClass(el)) continue;
      if (tagsOf(sib) !== selfTags) continue;
      index += 1;
      if (sib === el) break;
    }
    return index || 1;
  };
  for (const el of candidates) {
    if (el.disabled) continue;
    if (el.getAttribute("tabindex") === "-1") continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue; // display:none / 尺寸为 0 = 不参与 Tab
    const path = pathOf(el);
    const seen = structuralIndex(el) - 1;    const key = seen === 0 ? path : `${path}~${seen + 1}`;
    el.__focusAuditKey = key;
    // 0.11.501：每站带上几何诊断，漏站时能直接看出「为什么走不到」，不用另写探针：
    // inView=是否在视口内、clippedBy=被哪个 overflow 祖先裁掉、offscreenRun=露在视口外的边。
    const inView =
      rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
    let clippedBy = "";
    for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
      const cs = getComputedStyle(node);
      const clipsX = cs.overflowX !== "visible";
      const clipsY = cs.overflowY !== "visible";
      if (!clipsX && !clipsY) continue;
      const box = node.getBoundingClientRect();
      if ((clipsX && (rect.left < box.left || rect.right > box.right)) || (clipsY && (rect.top < box.top || rect.bottom > box.bottom))) {
        clippedBy = node.id ? `#${node.id}` : `${node.tagName.toLowerCase()}.${(node.className || "").toString().split(/\s+/).filter(Boolean)[0] || ""}`;
        break;
      }
    }
    out.push({
      path,
      key,
      opened: el === activeEl,
      label: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 16),
      box: `${Math.round(rect.left)},${Math.round(rect.top)} ${Math.round(rect.width)}x${Math.round(rect.height)}`,
      inView,
      clippedBy
    });
  }
  return { overlay: openOverlay.id || openOverlay.tagName.toLowerCase(), dom: out };
};
// 名字保留给老调用点（报告与 --dump 都是这个口径）。
const DOM_FOCUSABLES = MARK_FOCUSABLES;
// 0.11.500：「此刻不可达」的站 —— disabled / tabindex=-1 的元素本来就不进 Tab 环，
// 但游戏是活的：技能键上冷却会 disabled，冷却一过又恢复。走一圈的 1–2 秒里，
// 一个键可能在「走的时候 disabled、读完已经 enabled」，于是被报成漏站（实测 320×480 的「1雷矛术」，
// 同一棵 DOM 冷却一过就绿）。这里的口径是：走前、走后各采一次不可达清单，两次的并集算「本来就走不到」，
// 从漏站里剔除并单独计数 skippedDisabled —— 既不放过真漏站，也不把冷却噪声当缺陷。
const DOM_DISABLED_KEYS = () => {
  const DATA_KEYS = ["blessingChoice", "upgradeSkill", "buy", "buyMarks", "equipSlot", "bagSort", "closeSkill", "summonRune"];
  const firstClass = (node) => (node.className || "").toString().split(/\s+/).filter(Boolean)[0] || "";
  const tagsOf = (node) => {
    const out = [];
    for (const key of DATA_KEYS) {
      const value = node.dataset?.[key];
      if (value !== undefined) out.push(`[${key}=${value}]`);
    }
    return out.join("");
  };
  const pathOf = (el) => {
    const parts = [];
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      if (node.id) {
        parts.unshift(`#${node.id}`);
        break;
      }
      const cls = firstClass(node);
      parts.unshift(cls ? `${node.tagName.toLowerCase()}.${cls}` : node.tagName.toLowerCase());
    }
    return `${parts.join(">")}${tagsOf(el)}`;
  };
  const structuralIndex = (el) => {
    const parent = el.parentElement;
    if (!parent) return 1;
    const selfTags = tagsOf(el);
    let index = 0;
    for (const sib of parent.children) {
      if (sib.tagName !== el.tagName || firstClass(sib) !== firstClass(el)) continue;
      if (tagsOf(sib) !== selfTags) continue;
      index += 1;
      if (sib === el) break;
    }
    return index || 1;
  };
  const out = [];
  for (const el of document.querySelectorAll('button, [href], input, select, textarea, [tabindex]')) {
    const unreachable = el.disabled === true || el.getAttribute("tabindex") === "-1";
    if (!unreachable) continue;
    const path = pathOf(el);
    const index = structuralIndex(el);
    out.push(index === 1 ? path : `${path}~${index}`);
  }
  return out;
};



// 0.11.473：按真实 Tab 键走一遍，记录每站的几何与所属容器。
// 只报告，不判红：先量几天噪声，再决定「视觉乱跳」的阈值要不要进门禁。
// 0.11.499：遮挡采样抽成独立的页内函数 —— 量具和自证测试（tests/ui-focus-cover-sample.cjs）
// 用同一份实现，免得「测试证明的是另一份逻辑」。
// 五点 = 中心 + 四角内收 15%：只量中心会漏「中心可点、边缘被别的层压住」（按钮下半截被 sticky
// 标题条压住、卡片只盖住左半边），那种情况下玩家点在边缘点不动。
const COVER_SAMPLE = (el, knownRect) => {
  const rect = knownRect || el.getBoundingClientRect();
  const chainOf = (hit) => {
    // 0.11.497：把命中元素的祖先链一起带上，才能看出是谁盖的。
    const chain = [];
    for (let node = hit; node && node !== document.body; node = node.parentElement) {
      chain.unshift(
        node.id
          ? `#${node.id}`
          : `${node.tagName.toLowerCase()}${(node.className || "")
              .toString()
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((c) => `.${c}`)
              .join("")}`
      );
      if (chain.length >= 4) break;
    }
    return chain.join(">");
  };
  const pts = [
    [0.5, 0.5, ""],
    [0.15, 0.15, "左上"],
    [0.85, 0.15, "右上"],
    [0.15, 0.85, "左下"],
    [0.85, 0.85, "右下"]
  ];
  // 0.11.529：裁剪祖先列表只算一次，五点共用。原实现把 getComputedStyle/getBoundingClientRect 放进
  // 五点循环里重复算 5 遍；四档并行门禁每档 100+ 站，这是逐站 CPU 的明显大头，结果口径完全不变。
  const clipAncestors = [];
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const cs = getComputedStyle(node);
    const clipsX = cs.overflowX !== "visible";
    const clipsY = cs.overflowY !== "visible";
    if (!clipsX && !clipsY) continue;
    const box = node.getBoundingClientRect();
    clipAncestors.push({ clipsX, clipsY, left: box.left, right: box.right, top: box.top, bottom: box.bottom });
  }
  const hits = [];
  for (const [gx, gy, tag] of pts) {
    const px = rect.x + rect.width * gx;
    const py = rect.y + rect.height * gy;
    // 视口外的点跳过：滚动列表里元素常只露一半，那不是遮挡（真被盖住的中心点仍会报）。
    if (px < 0 || py < 0 || px >= window.innerWidth || py >= window.innerHeight) continue;
    // 0.11.499：落在「裁剪祖先」可视框之外的采样点要跳过 —— 那是被 overflow 裁掉，不是被别的层盖住。
    // 实测 390×844 里 Tab 走到区域节点 004 时浏览器把横向列表滚到 scrollLeft=147，节点右半截
    // 落在 #regionList 可视框（宽 192）之外被裁，右侧两个采样点自然命中旁边的装备卡，
    // 若按「被盖住」判红就是假红：玩家看得见的左半截完好，右半截本来就该不可见。
    let clipped = false;
    for (const clip of clipAncestors) {
      if (
        (clip.clipsX && (px < clip.left || px >= clip.right)) ||
        (clip.clipsY && (py < clip.top || py >= clip.bottom))
      ) {
        clipped = true;
        break;
      }
    }
    if (clipped) continue;
    const hit = document.elementFromPoint(px, py);
    // 0.11.497：命中自己或祖先不算「被盖住」（元素盖不住自己的后代，那只是祖先的绘制区域）。
    if (!hit || hit === el || el.contains(hit) || hit.contains(el)) continue;
    hits.push(tag ? `${tag}@${chainOf(hit)}` : chainOf(hit));
  }
  return hits.join(" + ");
};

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
  // 0.11.497：环路判据改成「元素身份」，不再看 path。
  // 旧口径拿 path 去重，而同一容器里的兄弟按钮 path 完全一样（缩放 100%/125%/150%、12 个键位、
  // 10 个图鉴章节），走到第 2 个兄弟就被当成「回到走过的站」直接收工：
  // 实测设置面板 DOM 里 17 个可聚焦元素，报告只有 1 站；图鉴 12 个只报 2 站。
  // 站点数凭空少算，也正是「121 站 vs 120 站」查不出差在哪的原因。
  // 这里给元素打一个临时标记（只在量具页面里存在），第二次聚焦到同一元素时 repeat=true。
  const repeat = el.__focusAuditSeen === true;
  el.__focusAuditSeen = true;
  const selfPath = `${parts.join(">")}${dataTag.join("")}`;
  // 0.11.500：HUD 每次冷却/血量变化会重渲染技能栏，元素被换掉 → 预标的 __focusAuditKey 跟着丢。
  // 那时若干兄弟会一起退化成同一个 path，`repeat` 提前成立、Tab 一圈在半路就收工，
  // 后面的站（实测 320×480 的「6雷狱」）被误报成漏站。这里现场按「同 path 兄弟的 DOM 序号」补号，
  // 编号规则与 MARK_FOCUSABLES 一致（跳过 disabled / tabindex=-1 / 尺寸不足）。
  const lazilyNumbered = () => {
    // 0.11.500：按「同父下同 path 的 DOM 顺位」补号 —— 与 MARK_FOCUSABLES 同一套规则。
    // 不能再按「全局可见候选计数」补：那一刻被重排成 0 尺寸的兄弟会被漏数，补出来的序号撞上别人。
    const parent = el.parentElement;
    if (!parent) return selfPath;
    const first = (node) => (node.className || "").toString().split(/\s+/).filter(Boolean)[0] || "";
    const targetTag = el.tagName;
    const targetCls = first(el);
    let index = 0;
    for (const sib of parent.children) {
      if (sib.tagName !== targetTag || first(sib) !== targetCls) continue;
      // 结构顺位要连 data-* 一起比：装备格同父同 class，但 equipSlot 不同 → path 不同，各算第一站。
      const tags = [];
      for (const key of ["blessingChoice", "upgradeSkill", "buy", "buyMarks", "equipSlot", "bagSort", "closeSkill", "summonRune"]) {
        const value = sib.dataset?.[key];
        if (value !== undefined) tags.push(`[${key}=${value}]`);
      }
      const tagsSelf = [];
      for (const key of ["blessingChoice", "upgradeSkill", "buy", "buyMarks", "equipSlot", "bagSort", "closeSkill", "summonRune"]) {
        const value = el.dataset?.[key];
        if (value !== undefined) tagsSelf.push(`[${key}=${value}]`);
      }
      if (tags.join("") !== tagsSelf.join("")) continue;
      index += 1;
      if (sib === el) break;
    }
    return index > 1 ? `${selfPath}~${index}` : selfPath;
  };
  const lazy = !el.__focusAuditKey;
  return {
    path: selfPath,
    // 元素身上已经有 DOM 顺序定死的 key 就用它（见 MARK_FOCUSABLES）；被重渲染换掉的就现场补号。
    key: el.__focusAuditKey || lazilyNumbered(),
    parent: el.parentElement ? el.parentElement.id || el.parentElement.tagName.toLowerCase() : "none",
    lazy,
    repeat,
    ancestors,
    label: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 16),
    top: Math.round(rect.top),
    left: Math.round(rect.left),
    h: Math.round(rect.height),
    box: box.id || box.tagName.toLowerCase(),
    // 0.11.493：这一站是不是被别的层盖住了（中心点没命中自己/后代）。
    // 320×480 开店时商店卡（fixed，z-index 18）连顶栏一起盖住，Tab 却仍把顶栏算进圈里，
    // 焦点环画在卡片 sticky 标题背后——玩家看不见自己停在哪。
    // 0.11.499：改用五点采样（见 COVER_SAMPLE）。页内函数在 enterGame 之后注入，
    // 万一没注入（测试环境异常）就退回「不判遮挡」，不让量具自己崩。
    covered: (typeof window.__focusCoverSample === "function" ? window.__focusCoverSample(el, rect) : "")
  };
};

// 0.11.530：顺序档页内辅助函数一次性装配——原先每场景/每站都把 MARK_FOCUSABLES / DOM_DISABLED_KEYS /
// DOM_FOCUSABLES / TAB_STEP 整段源码重新序列化进页面并重新编译（15 场景累计 ~100 次 evaluate）；
// COVER_SAMPLE 也单占一次 evaluate（0.11.529 剖面 44ms，卡在读档转基线关键路径上）。
// 现在一页只装配一次（title 新页 / 新开基线页各一次），之后全部用短表达式调用页内函数。
async function ensureOrderHelpers(page) {
  if (!ORDER_ONLY || page.__focusOrderHelpersInstalled) return;
  await page.evaluate(`window.__focusCoverSample = ${COVER_SAMPLE.toString()};
window.__focusTabStep = ${TAB_STEP.toString()};
window.__focusMarkFocusables = ${MARK_FOCUSABLES.toString()};
window.__focusDomDisabledKeys = ${DOM_DISABLED_KEYS.toString()};
window.__focusHudSignature = ${HUD_SIGNATURE.toString()};`);
  page.__focusOrderHelpersInstalled = true;
}

// 自带 context 的场景（目前只有 abyss-choice）要连 context 一起关，否则会漏一个浏览器上下文。
async function closeScenePage(page) {
  if (page.__ownContext) {
    await page.__ownContext.close();
    return;
  }
  await page.close();
}

// 0.11.524：顺序档同一份 makeSave 夹具的场景共用一张基线页（0.11.525 起连详情条两场景共 13 个）。
// 这些场景（hud/pause/shop/各叠层/四个顶栏模态）进入游戏后的存档与初始 DOM 完全相同，
// 只是后续打开不同浮层；以前每个场景都要整页 newPage + enterGame + waitForHudSettled，
// 单档 15 场景里重复启动 ~7s（四路并行时整页加载/解析还要抢 2 核 CPU）。
// 复用边界：只剩 title（无存档职业卡）仍开新页。
// 0.11.525：item-sheet / pause-sheet 与基线同为 mage 存档，只多一件可装备长锋；
// 顺序档改为复用基线页并在页内用测试桥临时塞入长锋（退出时移除并 renderAll），不再各开 ownContext 新页。
// 0.11.527：abyss-choice 顺序档也复用基线页——执行顺序挪到最后（结果仍按原 SCENES 顺序输出），
// 进入前用 e2e 桥把页内状态切到 F5 深渊清层夹具并触发三选一（与读档首帧同一条 checkMapCompletion 路径），
// 量完直接关页，不再为它单开 context + 整页启动；截图型 qa:focus 与单独 --scene=abyss-choice 首场景仍走原独立页。
function canReuseBaselinePage(scene) {
  return scene !== "title";
}

function isSheetScene(scene) {
  return scene === "item-sheet" || scene === "pause-sheet";
}

// 只用于顺序档页内夹具；与原先 addInitScript 塞进 save 的同一件长锋保持完全一致。
const FOCUS_BLADE = {
  id: "audit-focus-blade",
  name: "审计长锋",
  slot: "weapon",
  quality: "orange",
  glyph: "刃",
  power: 100,
  value: 100,
  color: "#e7b36b",
  desc: "量具夹具 · 仅用于摆出可穿戴的详情条",
  count: 1
};

async function ensureFocusBlade(page) {
  // 0.11.531：状态检查与塞入长锋合并为一次 evaluate；已有（例如刚从 item-sheet 到 pause-sheet）就不重渲染。
  const inserted = await page.evaluate((blade) => {
    const api = window.__ONEKNIFE_E2E__?.testApi;
    const state = api?.state?.();
    if (!api || !state) throw new Error("顺序档复用页缺少 e2e 测试桥，无法塞入详情条夹具");
    if (state.inventory?.some((item) => item.id === blade.id)) return false;
    state.inventory = [blade, ...(state.inventory || []).filter((item) => item.id !== blade.id)];
    // 顺序档此时 HUD 懒包已就绪（waitForHudSettled 过），renderAll 会同步重渲染背包 DOM。
    api.renderAll();
    return true;
  }, FOCUS_BLADE);
  if (!inserted) return;
  await page.waitForFunction(
    (name) => {
      const slot = document.querySelector('.inventory-slot[data-item-index="0"]');
      return Boolean(slot && (slot.title || "").includes(name));
    },
    FOCUS_BLADE.name,
    { timeout: 8000, polling: 4 }
  );
}

// 0.11.527：顺序档把基线页切到 abyss-choice 的 F5 清层夹具（与 makeAbyssSave 同源字段）。
// 关键：不能只改 state.abyssRun——三选一面板由 renderAbyssBlessings 在 renderAll 后检查
// 「F5 进度 completed 且 offerFloor != 5」才懒加载；这里调生产 checkMapCompletion() 把 completed 置真，
// 再 renderAll 触发，路径与真实清层一致，不另造假弹层。
async function enterAbyssFixture(page) {
  await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    const state = api?.testApi?.state?.();
    if (!api || !state) throw new Error("顺序档复用页缺少 e2e 测试桥，无法切到深渊三选一夹具");
    // 首屏地图懒加载：基线页只注册了初始种子图，切深层前先载入地图包并注册 F5（与读档进入深层同一条 ensureAbyssMap）。
    const mapsModule = await api.maps.load();
    mapsModule.ensureAbyssMap(5);
    state.abyssFloor = 5;
    state.abyssBest = Math.max(5, Number(state.abyssBest) || 0);
    state.abyssRun = { seed: 6, blessings: [] };
    state.mapProgress = state.mapProgress || {};
    state.mapProgress["abyss-F5"] = {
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
    api.testApi.loadMap("abyss-F5", 480, 780, true);
    api.modules.main.checkMapCompletion();
    api.testApi.renderAll();
  });
}

// 0.11.528：顺序档 title 页量完后，不关页——在页内写入 mage 基线存档并调生产 loadGame() 转成基线页，
// 后续 13 个复用场景（hud/各叠层/详情条/abyss-choice）全部吃这张页，省掉整页 newPage + goto + 冷启动。
// 只走测试桥已经透出的生产 loadGame / loadRender；读取/状态机/落图/HUD 渲染与正常读档同一条路径。
async function enterBaselineFixture(page) {
  const save = makeSave();
  // 0.11.529：把读档前的同步准备合并成一次 evaluate（原为还原 rAF / 写存档 / 焦点归零 / 重启主循环四次往返）。
  // - 还原 title 量完后被 freezeGameLoop 换掉的 rAF；
  // - 写 mage 基线存档；
  // - title 的 modal-focus 已把焦点放进 #classModal；loadGame 把它藏起来后 Chromium 的顺序聚焦起点
  //   会卡在隐藏的模态按钮位置，随后 Tab 落空（0.11.528 实测 hud 首圈只量到 1 站 @body 并触发整页重开）。
  //   先给 body 显式 tabindex=-1 并 focus，把顺序聚焦起点拨回文档开头（与新开基线页首次 Tab 落点一致）。
  // - 主循环已停（freezeGameLoop 期间挂起的下一帧被替换成 ()=>0）；先重启生产 frame 循环再读档，
  //   否则 releaseClassPending 虽会直接 renderAll 一次，但后续 HUD 懒包/首帧永远不会再跑（0.11.528 实测 8s 超时）。
  await page.evaluate(
    ({ key, save }) => {
      const api = window.__ONEKNIFE_E2E__;
      if (!api?.modules?.main?.restartFrame) throw new Error("title 页缺少 e2e 主循环重启桥，无法转基线页");
      if (window.__focusOriginalRaf) {
        window.requestAnimationFrame = window.__focusOriginalRaf;
        window.__focusOriginalRaf = null;
      }
      api.modules.main.restartFrame();
      localStorage.setItem(key, JSON.stringify(save));
      sessionStorage.setItem("__focusSeeded", "1");
      document.body.setAttribute("tabindex", "-1");
      document.body.focus({ preventScroll: true });
      // 借 tabindex 只为把顺序聚焦起点拨回文档开头；属性必须立刻摘掉，否则后续场景里
      // 主循环的 body.focus() 会从「空操作」变成真把焦点抢回 body，焦点陷阱一圈全部错位一站（0.11.528 实测）。
      document.body.removeAttribute("tabindex");
      return { ok: true };
    },
    { key: SAVE_KEY, save }
  );
  // 注意：loadGame / loadRender 分两次 page.evaluate 调用并把结果包成普通对象返回。
  // 合在一个 async evaluate 里串着 await 再调用 renderAll，Playwright 偶发报
  // `Resulting promise was garbage collected.`（0.11.528 首版实测），拆开各自 await 稳定。
  const loaded = await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    if (!api?.modules?.main?.loadGame) throw new Error("title 页缺少 e2e 读档桥，无法转基线页");
    const ok = await api.modules.main.loadGame();
    return { ok: Boolean(ok) };
  });
  if (!loaded?.ok) throw new Error("title 页 loadGame() 未恢复基线存档");
  await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    if (!api?.modules?.main?.loadRender) throw new Error("title 页缺少 e2e 绘制层桥，无法转基线页");
    const module = await api.modules.main.loadRender();
    return { ok: Boolean(module) };
  });
  // 与 enterGame 的 eagerUi 分支同口径：撤首屏门闩、消费装饰图占位。
  // 0.11.529：deferred CSS link 的挂载也并进这次 evaluate（与 tests/game-entry.cjs 的 ensureDeferredCss 同 URL 同口径）：
  // 先只插 link 不等加载，紧接着等 HUD 懒包/稳定窗，让 CSS 下载与 render-hud 加载重叠；
  // HUD 落定后再等 CSS 规则生效与两帧几何稳定。title 页 eagerUi 通常已挂好 link，这里只是兜底。
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__;
    document.body.classList.remove("class-pending", "class-revealing");
    for (const attr of ["data-status-src", "data-ui-src"]) {
      for (const img of document.querySelectorAll(`img[${attr}]`)) {
        if (img.hasAttribute("src")) continue;
        img.src = img.getAttribute(attr);
        img.removeAttribute(attr);
      }
    }
    if (!document.querySelector('link[data-deferred-css="1"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.dataset.deferredCss = "1";
      link.href = "game-deferred.css?v=e2e";
      document.head.appendChild(link);
    }
    api.testApi.renderAll();
    return { ok: true };
  });
  await waitForHudSettled(page);
  await waitForDeferredCss(page);
  await page
    .waitForFunction(
      () => {
        const body = document.body;
        const canvas = document.querySelector("#gameCanvas");
        const actionBar = document.querySelector(".action-bar");
        return (
          !body.classList.contains("class-pending") &&
          !body.classList.contains("class-revealing") &&
          canvas &&
          canvas.width > 100 &&
          canvas.height > 100 &&
          actionBar &&
          actionBar.getBoundingClientRect().bottom <= window.innerHeight + 1
        );
      },
      { timeout: 30000, polling: ORDER_ONLY ? 8 : 50 }
    );
  await page.waitForFunction(() => document.documentElement.dataset.objectiveDock === "1", null, { timeout: 5000, polling: ORDER_ONLY ? 8 : "raf" }).catch(() => {});
}

async function resetSharedScene(page, { keepBlade = false } = {}) {
  // 0.11.531：还原 rAF 与「当前有没有开着浮层/是否暂停」合并成一次 evaluate；
  // 没有开着的层且未暂停时跳过 Escape 与 waitForFunction（例如 title 转基线后的首个 hud 场景），
  // 滚动归零、清零 __focusAuditSeen 与摘除详情条临时长锋也合并在同一次 evaluate 里。
  const state = await page.evaluate(() => {
    // 场景测量期间 window.requestAnimationFrame 被冻结（见 freezeGameLoop）；回到场景动作前必须还原，
    // 否则开店等依赖 rAF 的收尾（例如 shop-ui 两帧后 scrollIntoView）不会发生。
    if (window.__focusOriginalRaf) window.requestAnimationFrame = window.__focusOriginalRaf;
    const hidden = (id) => {
      const el = document.getElementById(id);
      return !el || el.classList.contains("hidden");
    };
    const sheet = document.getElementById("itemSheet");
    const hasOpenLayer =
      !hidden("shopCard") ||
      !hidden("pauseOverlay") ||
      !hidden("settingsModal") ||
      !hidden("skillModal") ||
      !hidden("bestiaryModal") ||
      !hidden("difficultyModal") ||
      Boolean(sheet && getComputedStyle(sheet).display !== "none");
    const paused = Boolean(window.__ONEKNIFE_E2E__?.testApi?.paused?.());
    return { hasOpenLayer, paused };
  });
  if (state.hasOpenLayer) await page.keyboard.press("Escape");
  if (state.hasOpenLayer || state.paused) {
    await page.waitForFunction(
      () => {
        const hidden = (id) => {
          const el = document.getElementById(id);
          return !el || el.classList.contains("hidden");
        };
        const sheet = document.getElementById("itemSheet");
        const paused = window.__ONEKNIFE_E2E__?.testApi?.paused?.();
        return (
          hidden("shopCard") &&
          hidden("pauseOverlay") &&
          hidden("settingsModal") &&
          hidden("skillModal") &&
          hidden("bestiaryModal") &&
          hidden("difficultyModal") &&
          (!sheet || getComputedStyle(sheet).display === "none") &&
          !paused
        );
      },
      null,
      { timeout: 8000, polling: 4 }
    );
  }
  await page.evaluate(
    ({ bladeId, keepBladeFlag }) => {
      // 上一场景量 Tab 时 focusAndReveal 会把滚动容器挪位；新页初始都在 0，这里一并归零，
      // 保证复用页与 fresh page 的布局/遮挡判定同口径（尤其商店卡、顶栏的 hit-test）。
      window.scrollTo(0, 0);
      for (const el of document.querySelectorAll("*")) {
        if (el.scrollTop) el.scrollTop = 0;
        if (el.scrollLeft) el.scrollLeft = 0;
        // 上一场景走 Tab 时 TAB_STEP 会把 __focusAuditSeen 永久标在 DOM 元素上；复用页里
        // 同一批顶栏按钮再次入圈时会被误判为 repeat 提前收工（商店 14 站变 6 站），逐场景清零。
        delete el.__focusAuditSeen;
      }
      if (keepBladeFlag) return;
      // 0.11.525：离开详情条场景组后把临时长锋摘掉并重渲染背包，后续模态场景的页内夹具回到干净基线。
      const api = window.__ONEKNIFE_E2E__?.testApi;
      const state = api?.state?.();
      if (!state?.inventory?.some((item) => item.id === bladeId)) return;
      state.inventory = state.inventory.filter((item) => item.id !== bladeId);
      api.renderAll();
    },
    { bladeId: FOCUS_BLADE.id, keepBladeFlag: keepBlade }
  );
}


// 0.11.500：HUD 进游戏后并不是一次画齐 —— 技能栏、区域列表、装备格、背包工具条分批长出来。
// 以前 enterGame 后只等 500ms 就开始按 Tab，2 核并行跑时会撞上「第 6 个技能键刚补上来」或
// 「技能栏整体重渲染」，于是出现两种假数：
//   1) 走的时候只有 5 个技能键，走完 DOM 读成 6 个 → 第 6 站永远漏（实测 320×480「6雷狱」）；
//   2) 走到一半按钮被换掉，预标 key 丢失、两个兄弟撞同一个补号 → 站点 38 / 去重 37。
// 这里等「四个会异步长的容器数量连续 400ms 不变」再开始走，把「DOM 还在变」这个变量从测量里摘掉。
// 0.11.516：把「技能键里 disabled 的个数」也算进签名（配合 makeSave 清零冷却 + waitForHudSettled 里的禁用守卫），
// 让「有禁用键」也成为一种签名变化，不会在冷却中途被当成已稳定。
const HUD_SIGNATURE = () =>
  [
    document.querySelectorAll("#skillBar>button.skill-button").length,
    document.querySelectorAll("#skillBar>button.skill-button:disabled").length,
    document.querySelectorAll("#regionList>button.region-node").length,
    document.querySelectorAll("#equipmentGrid .equipment-slot").length,
    document.querySelectorAll("#inventoryGrid .bag-tools button").length
  ].join("/");

async function waitForHudSettled(page) {
  // 0.11.522：HUD 面板懒包加载完成后打 dataset.hudPanels=1，先等就绪再留稳定窗。
  // 0.11.523：顺序档在稳定窗后即冻结 rAF 并在空档期只读 DOM，稳定窗收到 100ms（四档多轮 diff 0）；
  // 普通截图型 qa:focus 仍用 250ms，防止图片加载/布局变化被误判成焦点指示变化。
  await page.waitForFunction(() => document.documentElement.dataset.hudPanels === "1", null, { timeout: 8000, polling: ORDER_ONLY ? 4 : "raf" }).catch(() => {});
  // 0.11.530：HUD 懒包到位后可能又补进新的 data-ui-src / data-status-src 图标；按 hydrateImages 同一手法
  // 在同一个 waitForFunction 里消费占位属性并确认全部消费完（原为一次 evaluate + 一次 waitForFunction 两次往返）。
  // 只改 img 的 src 属性，不动任何可聚焦元素。
  await page
    .waitForFunction(
      () => {
        for (const attr of ["data-status-src", "data-ui-src"]) {
          for (const img of document.querySelectorAll(`img[${attr}]`)) {
            if (img.hasAttribute("src")) continue;
            img.src = img.getAttribute(attr);
            img.removeAttribute(attr);
          }
        }
        return !document.querySelector("img[data-ui-src], img[data-status-src]");
      },
      null,
      { timeout: 3000, polling: ORDER_ONLY ? 4 : "raf" }
    )
    .catch(() => {});
  await page
    .waitForFunction(
      ({ signatureSource, minStableMs }) => {
        // 传进来的是函数源码：页内重新编译一份，避免依赖外部作用域。
        const signature = window.__focusHudSignature ? window.__focusHudSignature() : new Function(`return (${signatureSource})()`)();
        const state = window.__focusHudSettle || (window.__focusHudSettle = { sig: null, at: 0 });
        // 0.11.516：只要还有冷却禁用的技能键就继续等——禁用键不进 Tab，此刻采样必然少站。
        if (document.querySelectorAll("#skillBar>button.skill-button:disabled").length > 0) {
          state.sig = null;
          state.at = 0;
          return false;
        }
        if (state.sig !== signature) {
          state.sig = signature;
          state.at = Date.now();
          return false;
        }
        return Date.now() - state.at >= minStableMs;
      },
      { signatureSource: HUD_SIGNATURE.toString(), minStableMs: HUD_STABLE_MS },
      { timeout: 10000, polling: ORDER_ONLY ? 4 : "raf" }
    )
    .catch(() => {});
}

// 0.11.531：顺序档用 CDP 直接发真实 Tab（Input.dispatchKeyEvent，与 Playwright 内部同一协议路径），
// 省掉 Playwright keyboard.press 逐键等待两层封装；keyUp 与 Runtime.evaluate 并行，只等 Tab 按下已生效即可读焦点。
// 量具仍是真实浏览器键盘事件，焦点顺序/浏览器默认 Tab 行为与 Playwright 按键一致。
async function ensureFocusCdp(page) {
  if (!page.__focusCdp) page.__focusCdp = await page.context().newCDPSession(page);
  return page.__focusCdp;
}

function tabKeyEvent(type, modifiers = 0) {
  const base = { type, modifiers, key: "Tab", windowsVirtualKeyCode: 9, code: "Tab", location: 0 };
  return type === "keyUp" ? base : { ...base, autoRepeat: false, isKeypad: false };
}

async function pressTabCdp(cdp, modifiers = 0) {
  await cdp.send("Input.dispatchKeyEvent", tabKeyEvent("rawKeyDown", modifiers));
  await cdp.send("Input.dispatchKeyEvent", tabKeyEvent("keyUp", modifiers));
}

// 0.11.531：场景开走前的 Tab / Shift+Tab（进入键盘模态并回绕到文档首）直接用 CDP 两键；
// Shift+Tab 用 modifiers=8，不再像 Playwright 那样额外发 ShiftLeft 按下/抬起。
async function armOrderKeyboard(page) {
  if (!ORDER_ONLY) {
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    return;
  }
  const cdp = await ensureFocusCdp(page);
  await pressTabCdp(cdp, 0);
  await pressTabCdp(cdp, 8);
}

// 0.11.531：冻结 rAF + 开场景首站采样 + 走前不可达清单 + 初始 DOM 定 key 合并为一次 evaluate；
// 顺序与原四步一致（openFocus 的 TAB_STEP 先给首站打 seen，再读 disabled 清单，最后 MARK_FOCUSABLES 定 key）。
async function snapshotOrderStart(page) {
  return page.evaluate(() => {
    window.__focusOriginalRaf = window.__focusOriginalRaf || window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = () => 0;
    const openFocus = window.__focusTabStep();
    const disabledKeys = window.__focusDomDisabledKeys();
    window.__focusMarkFocusables();
    return { openFocus, disabledKeys };
  });
}

// 0.11.531：一圈走完后的「走后不可达清单 + 最终可聚焦 DOM 清单」合并为一次 evaluate（原为两次往返）。
async function snapshotOrderEnd(page) {
  return page.evaluate(() => ({
    disabledKeys: window.__focusDomDisabledKeys(),
    dom: window.__focusMarkFocusables()
  }));
}

async function recordTabOrder(page, { premarked = false } = {}) {
  const steps = [];
  // 0.11.530：页内辅助函数一次装配（TAB_STEP / MARK_FOCUSABLES / COVER_SAMPLE / HUD_SIGNATURE），
  // 逐站与逐场景只回传短表达式调用，不再重新序列化/编译整段函数。
  await ensureOrderHelpers(page);
  // 先按 DOM 顺序给当前浮层的可聚焦元素定 key，Tab 序列才能和「漏站」对差一一对齐。
  // 0.11.531：主循环已在 snapshotOrderStart 里合并调用过 MARK_FOCUSABLES 时不再重复一次往返。
  if (!premarked) await page.evaluate("window.__focusMarkFocusables()");
  const cdp = await ensureFocusCdp(page);
  for (let i = 0; i < MAX_TABS; i += 1) {
    await cdp.send("Input.dispatchKeyEvent", tabKeyEvent("rawKeyDown"));
    const upP = cdp.send("Input.dispatchKeyEvent", tabKeyEvent("keyUp"));
    const evalResult = await cdp.send("Runtime.evaluate", {
      expression: "window.__focusTabStep()",
      returnByValue: true,
      awaitPromise: true
    });
    await upP;
    if (evalResult.exceptionDetails) {
      throw new Error(`顺序档 CDP Runtime.evaluate 失败：${JSON.stringify(evalResult.exceptionDetails)}`);
    }
    const step = evalResult.result?.value ?? null;
    // 0.11.490：焦点掉到 body（陷阱没装 / 漏了这一层）时 TAB_STEP 返回 null，原来直接 break——
    // 报告只剩「2 站、两站不判」照样全绿，而屏幕上已经是完全没有焦点框的状态。
    // 这里补一条哨兵站再收工，让逃逸检测能看见它。
    if (!step) {
      steps.push({ path: "@body", ancestors: [], label: "焦点掉到页面根", top: 0, left: 0, h: 0, box: "body" });
      break;
    }
    // 焦点陷阱开着时 Tab 会在面板内打转：一旦回到「同一个元素」就停，别把 60 次全刷进报告。
    // 0.11.497：判据从 path 改成 TAB_STEP 的 repeat（元素身份），兄弟按钮不再被误当环路。
    if (step.repeat) break;
    steps.push(step);
  }
  return steps;
}

// 同容器网格换行判据（见 summarizeOrder 里的注释）。
function sameParent(parentOf, prev, now) {
  if (parentOf(prev.path) !== parentOf(now.path)) return false;
  // 行内多列才算网格：列表（单列）换行时左右不变，仍按逆向判。
  // 装备格实测：右手镯（y=632 第 1 行末列）→ 左戒指（y=356 第 2 行首列），纵向上跳 276px、横向回到更小的 left。
  if (now.top >= prev.top) return false;
  if (Math.abs(now.left - prev.left) <= 4) return false;
  return prev.top - now.top >= Math.max(now.h, 24) - 4;
}

function summarizeOrder(scene, steps, openFocus) {
  // 0.11.474：逆向按「同容器 / 跨容器」分开记。跨容器（顶栏 → 画布）是设计使然，不算乱序；
  // 站点只有 2 个的面板不判顺序——难度面板只有「关闭」+「切换」，Tab 必然来回，回跳是循环本身。
  const backSame = [];
  const backCross = [];
  const hops = [];
  const wraps = [];
  const gridWraps = [];
  // 0.11.490：回绕不算逆向。焦点陷阱把 Tab 圈住后，序列的最后一跳必然从末站回到首站——
  // 竖排布局里这一跳的 y 会跳回最上方（小屏三张祝福卡：y=319 → 136），旧判据照抄就假红。
  // 判据改成「这一站此前没走过」才比 y：走过就是回绕，只记读数不判红。
  // 初值要带上开屏焦点：循环闭合的那一站是「回到开屏焦点」，它此前没在 steps 里出现过，
  // 只看 steps 会把这一跳当成新站（小屏三张竖排卡正是这样被判成逆向）。
  // 0.11.497：去重键用 key（path + 兄弟序号），不再用 path —— 否则同容器的第二个兄弟会被当成回绕。
  const OPEN_KEY = openFocus ? `${openFocus.path}` : null;
  const seen = new Set([OPEN_KEY, steps[0]?.key].filter(Boolean));
  for (let i = 1; i < steps.length; i += 1) {
    const prev = steps[i - 1];
    const now = steps[i];
    if (now.box !== prev.box) hops.push(`${prev.box} → ${now.box}`);
    const wrapped = seen.has(now.key || now.path);
    seen.add(now.key || now.path);
    if (wrapped) {
      wraps.push(`${prev.label || prev.path} → ${now.label || now.path}`);
      continue;
    }
    // 逆向跳跃：下一站整体落在上一站上方 100px 以上，键盘序列和眼睛看到的顺序不一致。
    if (now.top + now.h <= prev.top - 100) {
      const pair = `${prev.label || prev.path} → ${now.label || now.path}`;
      // 0.11.497：同容器的「网格换行」不算乱序。2 列网格（装备格 6 行 × 2 列：右手镯 → 左戒指）
      // 的下一格本来就在上一行的下一列，按 path 去重修好之后这类站点才第一次被看见（实测 1 处，跳 276px）。
      // 判据：同一个父容器 + 横坐标右移 + 纵坐标上升，即「读到本行末 → 回到上一行开头」。
      const parentOf = (path) => path.slice(0, path.lastIndexOf(">"));
      const gridWrap = sameParent(parentOf, prev, now);
      if (gridWrap) {
        gridWraps.push(`${pair}（纵向上跳 ${prev.top - now.top}px）`);
      } else if (now.box === prev.box) backSame.push(pair);
      else backCross.push(pair);
    }
  }
  const unique = new Set(steps.map((step) => step.key || step.path)).size;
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
  // 0.11.499：明细里带上 path（同容器兄弟的 label 完全一样，只印 label 时看不出是哪一站被盖住）。
  const occluded = steps
    .filter((step) => step.covered)
    .map((step) => `${step.covered}/${step.path}${step.label ? `「${step.label}」` : ""}`);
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
    gridWraps,
    escapes,
    outsideScope,
    occluded,
    steps
  };
}

// 0.11.526：顺序档叠层打开后不再固定睡 60/80ms——改为等焦点陷阱把焦点真正送进目标叠层（与 ORDER_TRAP_SCOPES 同源）。
// 截图形 qa:focus 仍需保留原固定等待让首帧绘制稳定，避免焦点环像素采样过早。
async function settleFocusTrap(page, selector, { display = null, fallbackMs = 80 } = {}) {
  if (!ORDER_ONLY) {
    await page.waitForTimeout(fallbackMs);
    return;
  }
  await page.waitForFunction(
    ({ selector, display }) => {
      const el = document.querySelector(selector);
      if (!el) return false;
      if (display ? el.style.display !== display : el.classList.contains("hidden")) return false;
      return Boolean(document.activeElement && el.contains(document.activeElement));
    },
    { selector, display },
    { timeout: 8000, polling: 4 }
  );
}

// 0.11.528：顺序档开店后等 shop-ui 自己排的「两帧后 scrollIntoView」落完，再交给主循环 freezeGameLoop。
// 不解冻后的竞态：toggleShop 打开卡片后会 requestAnimationFrame(() => requestAnimationFrame(scrollIntoView))；
// 旧代码只等卡片 visible 就去冻结 rAF，若两帧跑在冻窗前（并行/时序抖动）卡片被滚进视口（#shopPotionBtn 99px），
// 若没跑到则停在外面、Tab 聚焦时被浏览器只滚到底（646px）——同版本两次跑就会冒「位移 1 站」假红（0.11.527 旧版同源码也复现）。
// 这里在卡片可见（dynamic import 后的 toggleShop 已同步排好外层 rAF）后，再排两帧 rAF 等滚动回调执行完；
// 截图型 qa:focus 保持原路径（wait visible + 固定 60/80ms 绘制稳定）。
async function openShopCard(page) {
  await page.keyboard.press("KeyF");
  await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000, polling: ORDER_ONLY ? 4 : "raf" });
  if (ORDER_ONLY) {
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        })
    );
  }
}

// 0.11.530：顺序档开浮层用的都是屏幕上本来就能点的顶栏/暂停按钮（可见性由真页面保证），
// force:true 跳过 Playwright 的可操作性稳定帧等待；仍发真实鼠标事件（聚焦/click 路径不变），
// 截图型 qa:focus 保留默认可操作性检查。
async function clickLayerButton(page, selector) {
  if (ORDER_ONLY) await page.click(selector, { force: true });
  else await page.click(selector);
}

// 0.11.531：长按前把背包格滚到视口中间并确认命中点已经落到格子上。
// 320×480 档侧栏 section 带 content-visibility:auto（index.html），scrollIntoView 之后首帧渲染才会把
// 原本按 90px 占位的卡片撑成真实高度，格子随之位移；若紧接着就 mouse.down，pointerdown 会落到卡片空白
// （实测 320×480 偶发「长按 3s 不开条 → settleFocusTrap 8s 超时」）。顺序档在 scrollIntoView 后等到
// elementFromPoint(格子中心) 命中格子本身或其后代再取坐标，截图型保持原 50ms 等待。
async function prepareLongPressSlot(page, slot) {
  await slot.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  if (!ORDER_ONLY) {
    await page.waitForTimeout(50);
    return slot.boundingBox();
  }
  const handle = await slot.elementHandle();
  if (!handle) return null;
  try {
    await page
      .waitForFunction(
        (el) => {
          if (!el || !el.isConnected) return false;
          const rect = el.getBoundingClientRect();
          if (rect.width < 4 || rect.height < 4) return true;
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          return Boolean(hit && (hit === el || el.contains(hit)));
        },
        handle,
        { timeout: 2000, polling: 4 }
      )
      .catch(() => {});
  } finally {
    await handle.dispose();
  }
  return slot.boundingBox();
}

async function openScene(context, scene, reusePage = null) {
  let page;
  if (reusePage) {
    // 0.11.524：复用同一张基线页——只做浮层回收与场景专属动作，不再重复整页启动。
    // 0.11.525：中间可能穿插 abyss-choice 新 context 页，复用前先置前保证键盘焦点落在文档内。
    page = reusePage;
    await page.bringToFront();
    await resetSharedScene(page, { keepBlade: isSheetScene(scene) });
    // 0.11.527：复用页切到深渊夹具（只在顺序档；执行顺序已把它挪到末尾，量完即关页，不污染后续场景）。
    if (ORDER_ONLY && scene === "abyss-choice") await enterAbyssFixture(page);
  } else {
    // 0.11.489：addInitScript 挂在 context 上，同一 context 里先前场景注册的存档脚本会一起跑，
    // 实测最终生效的是先注册那份（mage 城镇档），深渊档写不进去 → abyss-choice 永远等不到三选一。
    // 所以这一场景单开一个 context，跑完连 context 一起关（见 closeScenePage）。
    // 0.11.498：item-sheet / pause-sheet 也要单开 context——它们的存档夹具多塞了一件可装备长锋，
    // 而同一 context 里 addInitScript 是「先注册的那份生效」（0.11.489 的三选一坑），
    // 联跑时会被前面场景的 mage 存档覆盖掉，于是「前 8 格没有可装备件」直接报错。
    // 0.11.525：仅截图型 qa:focus（非 ORDER_ONLY）保留它们的 ownContext；顺序档改走共享基线页 + 页内塞夹具。
    const ownContext =
      scene === "abyss-choice" || (!ORDER_ONLY && isSheetScene(scene))
        ? await context.browser().newContext({
            viewport: VIEWPORT,
            serviceWorkers: "block",
            hasTouch: TOUCH ?? VIEWPORT.width <= 900,
            isMobile: TOUCH ?? VIEWPORT.width <= 900
          })
        : null;
    const saveContext = ownContext || context;
    page = await saveContext.newPage();
    // 0.11.522：四路并行/连续开页时新页偶尔不是活动页，Tab 走到末站会漏到浏览器 UI 变成 @body 哨兵。
    // 每个场景开页后先置前，保证键盘焦点留在文档内，回绕稳定落在首站。
    await page.bringToFront();
    if (ownContext) page.__ownContext = ownContext;
    if (scene === "title") {
      await page.goto(BASE_URL, { waitUntil: "load" });
      // 0.11.531：顺序档在 title 页提前 modulepreload HUD 面板懒包，和职业卡等待/量 Tab/读档重叠；
      // modulepreload 不执行模块，不改变 DOM/焦点顺序（见文件头 HUD_PANEL_PRELOAD 注释）。
      if (ORDER_ONLY && HUD_PANEL_PRELOAD) {
        await page.evaluate((href) => {
          const link = document.createElement("link");
          link.rel = "modulepreload";
          link.href = href;
          link.dataset.focusPreload = href;
          document.head.appendChild(link);
        }, HUD_PANEL_PRELOAD);
      }
      await page.waitForFunction(
        () => {
          const modal = document.querySelector("#classModal");
          return window.__oneknifeGameBooted === true && modal && !modal.classList.contains("hidden");
        },
        { timeout: 30000 }
      );
      // 0.11.525：静态职业卡在 index.html 就可见，旧版只等「modal 可见」再固定睡 500ms 掩盖 main.js 异步 import 竞态；
      // 改为等 __oneknifeGameBooted（main.js 顶层 await 收尾、arm 监听已挂）后再装配焦点陷阱。
      await armLazyA11y(page);
      if (ORDER_ONLY) await ensureOrderHelpers(page);
      return page;
    }
    const save = scene === "abyss-choice" ? makeAbyssSave() : makeSave();
    if (!ORDER_ONLY && isSheetScene(scene)) {
      // 夹具（mage-100-complete）的背包里 13 件全是材料，「穿戴」键不出现 → 详情条只剩关闭键 1 站，
      // 量不到 穿戴/拆解/关闭 三点环。这里塞一件可装备的长锋进去，只为把三键形态摆出来。
      // 顺序档不在存档里塞，改在页内注入（见下方 ensureFocusBlade），截图型保持原样。
      save.inventory = [FOCUS_BLADE, ...(save.inventory || [])];
    }
    await saveContext.addInitScript(
      ({ key, save }) => {
        if (sessionStorage.getItem("__focusSeeded")) return;
        localStorage.setItem(key, JSON.stringify(save));
        sessionStorage.setItem("__focusSeeded", "1");
      },
      { key: SAVE_KEY, save }
    );
    await enterGame(page, BASE_URL, { tailWait: 0, eagerUi: ORDER_ONLY });
    // 0.11.530：顺序档页内辅助函数统一在一次 evaluate 里装配（截图型不走这段；截图型也不用五点采样/顺序档函数）。
    if (ORDER_ONLY) await ensureOrderHelpers(page);
    // 0.11.516：这里原来是一句固定 `waitForTimeout(500)`。0.11.500 加的 waitForHudSettled
    // （「四个会异步长的容器数量连续 400ms 不变」）被错插进了上面 `scene === "title"` 分支里，
    // 只在 title 那一档生效——其余 14 个场景从来没用过它。实测 2 路并行跑 hud 场景会量出 41 站
    // （归档 40 站，「第 6 个技能键刚补上来」的老问题），就是因为这里还在靠固定 500ms 赌时序。
    // 现在所有场景都走条件等待：签名稳定 400ms 才开走 Tab。
    await waitForHudSettled(page);
  }
  // 0.11.525：顺序档详情条场景在共享基线页上临时塞入可装备长锋（截图型由 save 夹具自带）。
  if (ORDER_ONLY && isSheetScene(scene)) await ensureFocusBlade(page);
  if (scene === "shop") {
    await openShopCard(page);
    if (!ORDER_ONLY) await page.waitForTimeout(80);
  } else if (scene === "pause") {
    await clickLayerButton(page, "#pauseBtn");
    // 0.11.530：顺序档 settleFocusTrap 本身就等浮层可见 + 焦点入层，不再先单等一次可见。
    if (!ORDER_ONLY) await page.waitForFunction(() => !document.getElementById("pauseOverlay")?.classList.contains("hidden"), null, { timeout: 8000 });
    await settleFocusTrap(page, "#pauseOverlay", { fallbackMs: 80 });
  } else if (scene === "abyss-choice") {
    // 0.11.489：三选一浮层自己就是暂停源，等它弹出后再量。
    // 同一条用例里排在后面的页面会被无头浏览器判成后台页、RAF 被节流，三选一就不弹；
    // 先置前并手动补一帧（与 tests/ui-abyss-choice.cjs 的 boot 同口径）。
    await page.bringToFront();
    await page.evaluate(() => window.__ONEKNIFE_E2E__?.testApi?.renderAll());
    // 0.11.526：顺序档 renderAll 后懒包弹层就绪即用轮询接住（实测 <10ms 就已弹出，原 120ms 是纯等待）；
    // 截图型仍保留 120ms 让首帧绘制稳定。
    if (!ORDER_ONLY) await page.waitForTimeout(120);
    await page.waitForFunction(() => {
      const modal = document.getElementById("abyssBlessingModal");
      return modal && !modal.classList.contains("hidden");
    }, null, { timeout: 15000, polling: ORDER_ONLY ? 4 : "raf" });
    await settleFocusTrap(page, "#abyssBlessingModal", { fallbackMs: 80 });
  } else if (scene === "shop-settings") {
    // 0.11.488：商店卡开着再开设置页——两层都不是 role=dialog 的主路径（商店是画布内卡片），
    // 焦点作用域应归最后打开的设置浮层。
    await openShopCard(page);
    if (!ORDER_ONLY) await page.waitForTimeout(60);
    await clickLayerButton(page, "#settingsBtn");
    if (!ORDER_ONLY) await page.waitForFunction(() => !document.getElementById("settingsModal")?.classList.contains("hidden"), null, { timeout: 8000 });
    await settleFocusTrap(page, "#settingsModal", { fallbackMs: 80 });
  } else if (scene === "shop-bestiary") {
    // 0.11.488：商店卡开着点顶栏「图鉴」——商店是画布内卡片（不挡顶栏），图鉴浮层盖上来后
    // 焦点作用域必须归图鉴。反过来的「图鉴 + 设置」在鼠标路径下不成立：图鉴是全屏浮层，顶栏点不到。
    await openShopCard(page);
    if (!ORDER_ONLY) await page.waitForTimeout(60);
    await clickLayerButton(page, "#bestiaryBtn");
    if (!ORDER_ONLY) await page.waitForFunction(() => !document.getElementById("bestiaryModal")?.classList.contains("hidden"), null, { timeout: 8000 });
    await settleFocusTrap(page, "#bestiaryModal", { fallbackMs: 80 });
  } else if (scene === "shop-skill") {
    // 0.11.486：商店卡开着再按 K 叠技能面板。这里是「reason 停在下面一层」的历史问题区
    // （暂停由 shop 认领，面板又要盖在商店上），焦点作用域归最上层面板才正确。
    await openShopCard(page);
    if (!ORDER_ONLY) await page.waitForTimeout(60);
    await page.keyboard.press("KeyK");
    if (!ORDER_ONLY) await page.waitForFunction(() => !document.getElementById("skillModal")?.classList.contains("hidden"), null, { timeout: 8000 });
    await settleFocusTrap(page, "#skillModal", { fallbackMs: 80 });
  } else if (scene === "pause-skill") {
    // 0.11.485：暂停中打开技能面板。暂停时顶栏被遮罩盖住点不到，只能走快捷键（默认 K）。
    // 这一层是「暂停 + 面板」叠着的形态，历史缺陷（面板开着但 Tab 逃到遮罩/暂停没解冻）都出在这里。
    await clickLayerButton(page, "#pauseBtn");
    if (!ORDER_ONLY) {
      await page.waitForFunction(() => !document.getElementById("pauseOverlay")?.classList.contains("hidden"), null, { timeout: 8000 });
    }
    await page.keyboard.press("KeyK");
    if (!ORDER_ONLY) await page.waitForFunction(() => !document.getElementById("skillModal")?.classList.contains("hidden"), null, { timeout: 8000 });
    await settleFocusTrap(page, "#skillModal", { fallbackMs: 80 });
  } else if (scene === "item-sheet") {
    // 0.11.498：物品详情条（#itemSheet）打开时的键盘环。触摸档（qa:tap）一直有这条场景，
    // 键盘档从来没有——而详情条在 ORDER_TRAP_SCOPES 白名单里，意味着「陷阱应该管住它」是既定口径，
    // 却一直没有被量过：条内只有「穿戴 / 拆解 / 关闭」三个 44px 按钮，Tab 是绕圈还是逃到背后顶栏，
    // 之前完全靠猜（Escape 关闭走 input.js，不在这条链路上）。
    // 夹具第一个非空格往往是材料（「穿戴」键被隐藏，条内只剩关闭键 = 1 站）。
    // 逐个试开，直到出现带「穿戴」的可装备件，才能量到 穿戴 / 拆解 / 关闭 三点环。
    const openSheet = async (index) => {
      const slot = page.locator(".inventory-slot:not(.empty)").nth(index);
      // 0.11.515：格子零尺寸（844×390 折叠侧栏）→ 直接按「本档量不到」跳过，
      // 别再落到「前 8 个背包格里没有可装备件」那种会误导成夹具问题的报错。
      const box = await prepareLongPressSlot(page, slot);
      if (!box) throw new Error("SKIP:item-sheet 本档背包格不可见（面板折叠，取不到坐标）");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      // 0.11.530：生产长按阈值 480ms（input.js LONG_PRESS_MS），按下后条一出现就松手，
      // 仍完整走真实长按路径，只去掉固定 700ms 里空耗的 220ms。
      await page.waitForFunction(() => document.getElementById("itemSheet")?.style.display === "flex", null, { timeout: 3000, polling: ORDER_ONLY ? 4 : "raf" }).catch(() => {});
      await page.mouse.up();
      if (!ORDER_ONLY) {
        await page.waitForFunction(() => document.getElementById("itemSheet")?.style.display === "flex", null, { timeout: 8000 }).catch(() => {});
      }
      await settleFocusTrap(page, "#itemSheet", { display: "flex", fallbackMs: 60 });
      return true;
    };
    const slotTotal = await page.locator(".inventory-slot:not(.empty)").count();
    if (!slotTotal) throw new Error("SKIP:item-sheet 本档没有可见的非空背包格（面板折叠）");
    let found = false;
    for (let i = 0; i < Math.min(slotTotal, 8); i += 1) {
      if (!(await openSheet(i))) continue;
      found = await page.evaluate(() => {
        const equip = document.getElementById("itemSheetEquip");
        return Boolean(equip && equip.checkVisibility && equip.checkVisibility({ checkVisibilityCSS: true, checkOpacity: false }));
      });
      if (found) break;
      await page.keyboard.press("Escape");
      await page.waitForTimeout(60);
    }
    if (!found) throw new Error("SKIP:item-sheet 前 8 个背包格里没有可装备件");
  } else if (scene === "pause-sheet") {
    // 0.11.498：「暂停 + 详情条」叠层。详情条 z-index 26 压在暂停遮罩 8 之上，而暂停时的
    // 作用域口径是「遮罩里的继续键 + 顶栏」（pauseScope）——两层同时开着时 Tab 该归谁，
    // 历史上（0.11.485 技能面板、0.11.491 商店）都是在这一类叠层上翻车的，这里补量。
    // 0.11.515：纳入默认 15 场景（之前只在 --scene=pause-sheet 手工跑得到）。
    await clickLayerButton(page, "#pauseBtn");
    if (!ORDER_ONLY) await page.waitForFunction(() => !document.getElementById("pauseOverlay")?.classList.contains("hidden"), null, { timeout: 8000 });
    await settleFocusTrap(page, "#pauseOverlay", { fallbackMs: 60 });
    const slotP = page.locator(".inventory-slot:not(.empty)").first();
    if (!(await slotP.count())) throw new Error("SKIP:pause-sheet 本档没有可见的非空背包格（面板折叠）");
    const boxP = await prepareLongPressSlot(page, slotP);
    // 0.11.515：844×390 折叠侧栏下格子还在 DOM 里（count=1）但零尺寸、boundingBox 为 null。
    // 以前这里抛的是硬错误（整轮退出码 2），把「这一档量不到」当成「量红了」，与 item-sheet 的
    // SKIP 口径不一致；改成 SKIP 前缀，主循环记 skipped 后继续跑下一场景。
    if (!boxP) throw new Error("SKIP:pause-sheet 本档背包格不可见（面板折叠，取不到坐标）");
    await page.mouse.move(boxP.x + boxP.width / 2, boxP.y + boxP.height / 2);
    await page.mouse.down();
    await page.waitForFunction(() => document.getElementById("itemSheet")?.style.display === "flex", null, { timeout: 3000, polling: ORDER_ONLY ? 4 : "raf" }).catch(() => {});
    await page.mouse.up();
    if (!ORDER_ONLY) await page.waitForFunction(() => document.getElementById("itemSheet")?.style.display === "flex", null, { timeout: 8000 });
    await settleFocusTrap(page, "#itemSheet", { display: "flex", fallbackMs: 60 });
  } else if (MODAL_SCENES[scene]) {
    const { button, modal } = MODAL_SCENES[scene];
    await clickLayerButton(page, button);
    if (!ORDER_ONLY) await page.waitForFunction((id) => !document.getElementById(id)?.classList.contains("hidden"), modal.slice(1), { timeout: 8000 });
    await settleFocusTrap(page, modal, { fallbackMs: 80 });
  }
  // 0.11.524：复用页的焦点陷阱在首次建页时已装好（armLazyA11y 装完一直保持），不必每场景再等 40ms。
  if (!reusePage) await armLazyA11y(page);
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
  // 0.11.524：仅顺序档复用同一张基线页（普通截图型 qa:focus 仍每场景新页，不共享任何状态）。
  let sharedPage = null;
  // 0.11.527：顺序档把 abyss-choice 挪到最后执行——它会改写基线页的地图/祝福状态，
  // 放最后就不需要把基线的怪物/地图状态倒回去；输出前按 SCENES 原顺序重排，归档与日志顺序不变。
  const EXEC_SCENES =
    ORDER_ONLY && SCENES.includes("abyss-choice") ? [...SCENES.filter((scene) => scene !== "abyss-choice"), "abyss-choice"] : SCENES;
  for (const scene of EXEC_SCENES) {
    const reusable = ORDER_ONLY && canReuseBaselinePage(scene);
    // 0.11.498：openScene 抛 `SKIP:` 前缀 = 这一档量不到该场景（例如 844×390 背包面板折叠，
    // 没有可见的背包格就长按不出详情条）。跳过 ≠ 判红，但要单独记一条，别让它静默消失。
    let page;
    try {
      page = await openScene(context, scene, reusable ? sharedPage : null);
    } catch (error) {
      const message = String(error?.message || error);
      if (message.startsWith("SKIP:")) {
        skipped.push({ scene, reason: message.slice(5) });
        continue;
      }
      throw error;
    }
    if (ORDER_ONLY) await disableOrderMotion(page);
    if (reusable && !sharedPage) sharedPage = page;
    // 0.11.531：浮层滚动容器归零（仅复用页）与焦点复位合并成一次 evaluate；
    // 先按一次 Tab/Shift+Tab 让 Chromium 进入「键盘模态」——之后 programmatic focus 才会命中 :focus-visible。
    await page.evaluate((reuse) => {
      if (reuse) {
        // 面板隐藏时浏览器会记住内部滚动位置，hide 状态重置 scrollTop 不生效；重新打开后
        // 在测量前把浮层滚动容器归零（商店卡不算对话框，保留自己 scrollIntoView 的结果）。
        for (const el of document.querySelectorAll('[role="dialog"], [role="dialog"] *')) {
          if (el.scrollTop) el.scrollTop = 0;
          if (el.scrollLeft) el.scrollLeft = 0;
        }
      }
      document.body.focus?.();
    }, reusable);
    await armOrderKeyboard(page);
    if (ORDER_ONLY) {
      // 0.11.500：漏站复走一次。
      // 2 核并行跑时，某一次 Tab 可能正好落在浮层收放/重排的中间态，于是有一站被跳过、报成漏站——
      // 实测同一棵 DOM 单独跑是 0 漏站，并行跑偶发 1 站。漏站是严格判据，假红会把发布卡住，
      // 所以「有漏站就重开场景再走一遍」：两次取漏站更少的那份，仍漏才算真缺陷（走两遍还漏）。
      // 0.11.523：顺序档只看 DOM 焦点顺序，不截图；冻结游戏 rAF 循环，避免四路并行时绘制抢占 CPU。
      const freezeGameLoop = (target) =>
        target.evaluate(() => {
          window.__focusOriginalRaf = window.__focusOriginalRaf || window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame = () => 0;
        });
      let best = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (attempt > 0) {
          // 漏站复走仍换一张全新页，隔离上一次 Tab 留下的焦点/滚动状态；若是复用页则换新后继续作为后续基线。
          await closeScenePage(page);
          page = await openScene(context, scene);
          if (ORDER_ONLY) await disableOrderMotion(page);
          if (reusable) sharedPage = page;
          await freezeGameLoop(page);
          await page.evaluate(() => document.body.focus?.());
          await armOrderKeyboard(page);
        }
        // 0.11.531：开场景首站采样、走前不可达清单、初始定 key、冻结 rAF 合并为一次 evaluate；
        // 走完后的走后不可达清单与最终可聚焦清单同样合并为一次 evaluate（原每场景 6 次往返）。
        const start = await snapshotOrderStart(page);
        const openFocus = start.openFocus;
        const disabledBefore = new Set(start.disabledKeys);
        const steps = await recordTabOrder(page, { premarked: true });
        const post = await snapshotOrderEnd(page);
        const disabledAfter = new Set(post.disabledKeys);
        const summary = summarizeOrder(scene, steps, openFocus);
        // ORDER_TRACE=1：把这一圈的站点序列打出来（定位「某站为什么走不到」时不用另写探针）。
        if (process.env.ORDER_TRACE) {
          console.log(`[trace] ${scene} attempt=${attempt} steps=${steps.length}`);
          steps.forEach((item, index) => {
            console.log(`  ${String(index + 1).padStart(2)} ${item.repeat ? "R" : " "} ${item.key} parent=${item.parent || ""} 补齐=${item.lazy ? "是" : "否"} 「${item.label}」`);
          });
        }
        // 0.11.500：漏站清单无条件读（只读 DOM，成本一次 evaluate）。
        // 以前这段包在 `if (DUMP_PATH)` 里，于是不带 `--dump` 的严格档 `missCount` 恒为 0——
        // 「漏站进严格判据」实际上只在带 dump 时成立，`qa:order:strict` 一直是假严格。
        const dom = post.dom;
        const visited = new Set(steps.map((item) => item.key || item.path).filter((item) => item && item !== "@body"));
        const unreachable = new Set([...disabledBefore, ...disabledAfter]);
        const missed = dom.dom.filter(
          (item) => !item.opened && !visited.has(item.key || item.path) && !unreachable.has(item.key || item.path)
        );
        const skippedDisabled = dom.dom.filter((item) => unreachable.has(item.key || item.path)).length;
        summary.dump = { overlay: dom.overlay, dom: DUMP_PATH ? dom.dom : dom.dom.length, missed, skippedDisabled };
        const missedCount = summary.dump?.missed?.length || 0;
        if (attempt > 0) summary.retried = true;
        if (!best || missedCount < (best.dump?.missed?.length || 0)) best = summary;
        if (missedCount === 0) break;
      }
      orders.push(best);
      // 0.11.528：title 页就是唯一新建的页；若后面还有复用场景，页内读档转基线页，省掉第二次整页冷启动。
      // 转换失败则关掉回退，让下一场景按原逻辑新开基线页（量具自身绝不因优化卡死门禁）。
      const laterReusable =
        ORDER_ONLY && scene === "title" && !sharedPage && EXEC_SCENES.slice(EXEC_SCENES.indexOf(scene) + 1).some((item) => canReuseBaselinePage(item));
      if (laterReusable) {
        try {
          await enterBaselineFixture(page);
          sharedPage = page;
          // 转换时重启的主循环只服务读档/HUD 建页；进入复用场景前立刻再冻结，后续 reset/打开/长按全程不逐帧画世界。
          await freezeGameLoop(page);
        } catch (error) {
          console.warn(`[focus] title 页内读档转基线失败，回退新开基线页：${error?.message || error}`);
          await closeScenePage(page);
        }
        continue;
      }
      // 复用页留给下一个同夹具场景；独立 context/特殊夹具场景照旧立即关页。
      if (!reusable) await closeScenePage(page);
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
  if (sharedPage) await closeScenePage(sharedPage);
  await browser.close();
  // 0.11.527：执行顺序把 abyss-choice 放最后，这里恢复用户/门禁配置的 SCENES 顺序（dump/日志/统计同口径）。
  if (ORDER_ONLY) orders.sort((a, b) => SCENES.indexOf(a.scene) - SCENES.indexOf(b.scene));

  const fails = rows.filter((row) => !row.changed);
  if (!JSON_ONLY) {
    process.stdout.write(`\n[focus] 视口 1280x800 · 场景 ${SCENES.join("/")} · 焦点站 ${rows.length} 个 · 无可见指示 ${fails.length} 个\n`);
    for (const item of skipped) {
      // 0.11.498：整场景跳过（量不到）与「某个元素跳过」两种都要能读出来，前者没有 path。
      const where = item.path ? `${item.scene}/${item.path}` : item.scene;
      process.stdout.write(`  SKIP   ${where} 未判：${item.reason}\n`);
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
    // 0.11.497：漏站（DOM 可聚焦、Tab 走不到）也是硬缺陷——键盘用户永远碰不到那个按钮。
    // 以前这条只能在 --dump 里人工看；量具修好后它才首次可信（stem 里跑一次 122 站 / 0 漏站），
    // 现在直接进严格判据。
    const missCount = orders.reduce((sum, item) => sum + (item.dump?.missed?.length || 0), 0);
    const gridWrapCount = orders.reduce((sum, item) => sum + item.gridWraps.length, 0);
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
        ORDER_STRICT ? "（严格模式：同容器逆向、逃逸、越界、遮挡与漏站必须为 0）" : "（只报告，不判红）"
      }\n`
    );
    for (const item of orders) {
      process.stdout.write(
        `  ${item.scene.padEnd(12)} 开屏 ${(item.openFocus?.label || "（无）").slice(0, 10).padEnd(10)} 站点 ${String(item.stops).padStart(2)} · 去重 ${String(item.unique).padStart(2)} · 同容器 ${item.backSame.length} · 跨容器 ${item.backCross.length} · 层跳 ${item.hops.length}${item.dump?.missed?.length ? ` · 漏站 ${item.dump.missed.length}` : ""}${item.looping ? " · 循环" : ""}${item.trivial ? " · 两站不判" : ""}\n`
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
    const missedAll = orders.flatMap((item) => (item.dump?.missed || []).map((miss) => ({ scene: item.scene, ...miss })));
    for (const miss of missedAll.slice(0, 12)) {
      // 0.11.501：漏站打印带上诊断（是否在视口内、被哪个 overflow 祖先裁掉），
      // 一眼能分清「真漏站」和「这站本来就在滚动区外 / 被裁掉」。
      const why = [miss.inView === false ? "视口外" : "", miss.clippedBy ? `被 ${miss.clippedBy} 裁掉` : ""]
        .filter(Boolean)
        .join(" · ");
      process.stdout.write(
        `  MISS ${miss.scene} DOM 可聚焦但 Tab 没走到：${miss.path} 「${miss.label}」${miss.box ? ` @${miss.box}` : ""}${why ? `（${why}）` : ""}\n`
      );
    }
    if (DUMP_PATH) {
      const payload = {
        viewport: `${VIEWPORT.width}x${VIEWPORT.height}`,
        touch: TOUCH ?? VIEWPORT.width <= 900,
        at: new Date().toISOString(),
        stops: orders.reduce((sum, item) => sum + item.stops, 0),
        missed: missedAll,
        scenes: orders.map((item) => ({
          scene: item.scene,
          stops: item.stops,
          unique: item.unique,
          overlay: item.dump?.overlay || null,
          domCount: item.dump?.dom?.length ?? null,
          tabs: (item.steps || []).map((step) => ({ path: step.path, key: step.key, label: step.label, box: step.box, top: step.top, left: step.left, h: step.h })),
          missed: item.dump?.missed || []
        }))
      };
      const dumpText = `${JSON.stringify(payload, null, 2)}\n`;
      require("node:fs").writeFileSync(DUMP_PATH, dumpText, "utf8");
      // 0.11.509：归档默认关闭。dump 文件照写（`.tmp-logs/` 这类临时位置），
      // 只有带 `--archive`（且没带 `--no-archive`）才会更新 dist/focus-dump/ 里的门禁基线。
      if (!WRITE_ARCHIVE) {
        process.stdout.write(
          `ARCHIVE 跳过：--dump 默认不写门禁归档（要更新门禁基线请加 --archive）${ARCHIVE_FLAG && NO_ARCHIVE ? "；--no-archive 优先" : ""}\n`
        );
      } else {
      // 0.11.500：同一份清单再归档到 dist/focus-dump/<版本>-<视口>.json，只留最近 10 份。
      // 以前 dump 都落在 .tmp-logs/（gitignore），跨版本比对只能靠人翻历史文件。
      const archive = require("node:path").join("dist", "focus-dump");
      try {
        require("node:fs").mkdirSync(archive, { recursive: true });
        const version = require("node:fs").readFileSync("VERSION", "utf8").trim() || "unknown";
        const name = `${version}-${VIEWPORT.width}x${VIEWPORT.height}.json`;
        const archiveFile = require("node:path").join(archive, name);
        const newScenes = orders.map((item) => item.scene);
        let skipWrite = false;
        if (require("node:fs").existsSync(archiveFile)) {
          try {
            const existing = JSON.parse(require("node:fs").readFileSync(archiveFile, "utf8"));
            const oldScenes = (existing.scenes || []).map((item) => item.scene);
            if (!shouldReplaceArchive(oldScenes, newScenes)) {
              skipWrite = true;
              process.stdout.write(
                `ARCHIVE 跳过写入 ${archiveFile}：本次只有 ${newScenes.length} 个场景，已有更全的 ${oldScenes.length} 场景归档（0.11.507 保护）\n`
              );
            }
          } catch (error) {
            // 旧档读不出来（坏 JSON）就当没有，直接覆盖
          }
        }
        if (!skipWrite) require("node:fs").writeFileSync(archiveFile, dumpText, "utf8");
        const kept = require("node:fs")
          .readdirSync(archive)
          .filter((file) => file.endsWith(".json"))
          .map((file) => ({ file, at: require("node:fs").statSync(require("node:path").join(archive, file)).mtimeMs }))
          .sort((a, b) => b.at - a.at);
        // 0.11.503：淘汰时保护「已打 tag 的版本」的归档。
        // 只按 mtime 留最近 10 份，密集发版会把上一个 tag 的基线挤掉，门禁就退化成「同一天两个小版本互比」，
        // 挡得住日内回归，挡不住跨周回归。tag 版本必须一直留着，最近 N 份只是兜底。
        // 0.11.514：归档体量预算——钉住不能无限涨（0.11.513 已 40 份 / 36 份钉住，每版再 +4 份）。
        // 只钉最新 FOCUS_ARCHIVE_PIN_VERSIONS 个 tag 版本（默认 6），更老的 tag 归档退钉，回到普通候选池按 mtime 竞争。
        const keepRecent = Number(process.env.FOCUS_ARCHIVE_KEEP || 10) || 10;
        const pinVersions = Number(process.env.FOCUS_ARCHIVE_PIN_VERSIONS || 6) || 6;
        const { survivors, pinned: pinnedCount, demoted } = planArchivePrune(kept, keepRecent, isPinnedArchive, pinVersions);
        for (const item of kept) {
          if (survivors.has(item.file)) continue;
          try {
            require("node:fs").unlinkSync(require("node:path").join(archive, item.file));
          } catch (error) {
            // 0.11.516：四档并行时两个进程可能同时 prune 同一批旧归档，后手会撞 ENOENT——已被别人删掉不算错
            if (!error || error.code !== "ENOENT") throw error;
          }
        }
        const pinNote = demoted > 0 ? `，超出钉住预算退钉 ${demoted} 份` : "";
        process.stdout.write(
          skipWrite
            ? `ARCHIVE 保留旧档 ${archiveFile}（本次场景更少，未覆盖）· 归档 ${survivors.size} 份（tag 保护 ${pinnedCount} 份${pinNote}）\n`
            : `ARCHIVE ${archiveFile} · 归档 ${survivors.size} 份（tag 保护 ${pinnedCount} 份${pinNote}）\n`
        );
      } catch (error) {
        process.stdout.write(`ARCHIVE 归档失败（不影响判定）：${error?.message || error}\n`);
      }
      }
      process.stdout.write(`DUMP ${DUMP_PATH} · 站点 ${payload.stops} 个 · 漏站 ${missedAll.length} 个\n`);
    }
    const ok = !ORDER_STRICT || (same === 0 && escapes === 0 && scopeMiss === 0 && occludedCount === 0 && missCount === 0 && openFocusMiss.length === 0);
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
        missCount,
        gridWrap: gridWrapCount,
        openFocusMiss,
        skipped,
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

// 0.11.499：自证测试要 require 这个文件拿 COVER_SAMPLE，所以只在直接运行时才跑 main。
// 0.11.507：归档覆盖策略（纯函数）。同版本同视口的归档只能被「更全或相同」的场景集覆盖：
// 临时探针（`--scene=hud,pause --dump=…`）只有 2 个场景，覆盖掉 14 场景的发布基线后，
// 下一版拿完整场景去 diff 时缺的 12 个场景会被 quietly continue —— 汇总仍是 0 变化、退出码 0（假绿）。
// 判据：旧场景集是新场景集的子集（含相等）才允许覆盖；否则保留更全的旧档。
function shouldReplaceArchive(oldScenes, newScenes) {
  const oldList = Array.isArray(oldScenes) ? oldScenes : [];
  const newSet = new Set(Array.isArray(newScenes) ? newScenes : []);
  if (oldList.length === 0) return true;
  return oldList.every((name) => newSet.has(name));
}

// 0.11.514：版本号比较（按数字段，不是字典序）——"0.11.10" 必须排在 "0.11.9" 前面；
// 段数不同时缺的段当 0，非数字段退成字符串比较兜底。
function compareVersionNumbers(a, b) {
  const pa = String(a).split(".").map((n) => Number.parseInt(n, 10));
  const pb = String(b).split(".").map((n) => Number.parseInt(n, 10));
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const x = Number.isFinite(pa[i]) ? pa[i] : 0;
    const y = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (x !== y) return x - y;
  }
  return String(a).localeCompare(String(b));
}

// 0.11.503：淘汰计划（纯函数，单测直接钉）。输入按 mtime 倒序排好的 [{file, at}]，
// 规则：先全留「钉住」的（已打 tag 的版本），剩余名额给最新的 N 份之外再按 mtime 从新到旧补满。
// 返回 survivors（要留的文件名集合）与 pinned（钉住份数），删哪些由调用方按差集做。
// 0.11.514：归档体量预算。此前钉住是「全留」→ 每发一版 +4 份只增不减；现在只钉「最新 maxPinnedVersions 个 tag 版本」
// （按版本号数字比较），更老的钉住档案退钉（demoted）：不再保底，但仍留在普通候选池里按 mtime 竞争最近 keepRecent 份。
// 文件总数上界 ≈ 4 × maxPinnedVersions + keepRecent（默认 6 → 24 + 10 = 34 份）。
// 不传 / 0 / 非数 → 不设预算，保持 0.11.503 的「钉住全留」老行为（既有三参调用不受影响）。
// 解析不出版本号的钉住文件（手工命名）不参与预算，永远钉住。
function planArchivePrune(entries, keepRecent, pinnedPredicate, maxPinnedVersions) {
  const list = [...(entries || [])].sort((a, b) => (b.at || 0) - (a.at || 0));
  const pinned = list.filter((item) => {
    try {
      return Boolean(pinnedPredicate(item.file));
    } catch (error) {
      return false;
    }
  });
  const pinBudget = Math.floor(Number(maxPinnedVersions));
  let keptPinned = pinned;
  let demoted = 0;
  if (Number.isFinite(pinBudget) && pinBudget > 0) {
    const unnamed = pinned.filter((item) => versionOfWorkflowTag(item.file) === "");
    const named = pinned.filter((item) => versionOfWorkflowTag(item.file) !== "");
    const versions = [...new Set(named.map((item) => versionOfWorkflowTag(item.file)))].sort(compareVersionNumbers).reverse();
    const keepVersions = new Set(versions.slice(0, pinBudget));
    const keptNamed = named.filter((item) => keepVersions.has(versionOfWorkflowTag(item.file)));
    keptPinned = [...unnamed, ...keptNamed];
    demoted = named.length - keptNamed.length;
  }
  const pinnedSet = new Set(keptPinned.map((item) => item.file));
  // 0.11.507 实测踩坑：原先是「slots = keepRecent - 钉住份数」。已打 tag 的基线攒到 12 份（> keepRecent=10）后
  // slots 变成 0，每次门禁刚写进来的「当前版本」归档（还没打 tag、不算钉住）立刻被淘汰删掉，
  // 跨版本 diff 只能拿旧版本互比（0.11.506 / 0.11.507 两轮门禁实际比的是 0.11.505 vs 0.11.504）—— 静默假绿。
  // 改为：钉住的基线全留，另外永远按 mtime 留最近 N 份（钉住不占这 N 个名额；0.11.514 起钉住本身也有预算上限）。
  const slots = Math.max(1, Math.floor(Number(keepRecent)) || 10);
  const others = list.filter((item) => !pinnedSet.has(item.file));
  const survivors = new Set([...pinnedSet, ...others.slice(0, slots).map((item) => item.file)]);
  return { survivors, pinned: pinnedSet.size, demoted };
}

// 0.11.503：判断一份归档是否要「钉住」（不打 tag 就淘汰）。两条来源：
//   ① 文件名里的版本号已经有对应 tag（`git tag --list v<版本>` 命中）——已发布基线，必须留；
//   ② 环境变量 FOCUS_ARCHIVE_KEEP_TAGS 显式列出的版本（测试与手工补钉用）。
// 拿不到 git 时（临时目录/无 git 环境）返回 false，退化成「只按 mtime 留 N 份」的老行为，不报错。
function versionOfWorkflowTag(file) {
  const hit = String(file || "").match(/^(.+?)-\d+x\d+\.json$/);
  return hit ? hit[1] : "";
}

function isPinnedArchive(file) {
  const version = versionOfWorkflowTag(file);
  if (!version) return false;
  const listed = String(process.env.FOCUS_ARCHIVE_KEEP_TAGS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (listed.includes(version)) return true;
  try {
    const out = require("node:child_process").execFileSync("git", ["tag", "--list", `v${version}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 3000
    });
    return out.trim() !== "";
  } catch (error) {
    return false;
  }
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error?.stack || error}\n`);
    process.exit(2);
  });
}

module.exports = { COVER_SAMPLE, DEFAULT_SCENES, isPinnedArchive, versionOfWorkflowTag, compareVersionNumbers, planArchivePrune, shouldReplaceArchive };
