#!/usr/bin/env node
// 0.11.467：真机「触摸目标尺寸」普查（移动端可用性）。
//
// 为什么做：0.11.366/0.11.378 几轮都是「发现某个按钮太小 → 手工加 min-height:44」，
// 一次只补一个，补完没人知道还剩多少。这里把 WCAG 2.5.5 / Apple HIG 的 44×44 做成可重复的量表：
// 把所有可点元素按其**命中盒**量一遍，小于 44（任一维）就列出来。
//
// 口径：
//   - 只量手机上真要手指点的场景：hud / shop / 四个浮层（title 页也量，新人第一屏就是它）。
//   - 命中盒 = `getBoundingClientRect()`（transform 后的真实盒），不减去 padding 也不看视觉图标尺寸。
//   - 判红：宽 < 44 或 高 < 44。允许「高 44 但宽略小」的例外白名单（图标位 40×44 这类），
//     白名单写在 `TAP_EXEMPT` 里，每条都要有理由，避免变成「见红就加白名单」。
//   - 同一选择器 + 同尺寸的多条只报一条（带数量），避免 20 个装备格刷屏。
//
// 用法：npm run qa:tap [-- --scene=hud,shop] [--json] [--all]
// 退出码：0 全过；1 有小于 44 的目标；2 环境不满足（本地服务没起）。
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");
const { enterGame } = require("../tests/game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const JSON_ONLY = process.argv.includes("--json");
const SHOW_ALL = process.argv.includes("--all");
const SCENE_ARG = (process.argv.find((arg) => arg.startsWith("--scene=")) || "").slice("--scene=".length);
const MIN = Number(process.env.TAP_MIN || 44);
// 0.11.468：TAP_SCROLL=1 时，每场景先量首屏，再把可见滚动容器拉到底量一次——
// 长列表（图鉴/设置/技能/难度/商店）的下半段元素平时没人看见，最容易残留小目标。
const SCROLL_PASS = process.env.TAP_SCROLL === "1";
// 视口：VIEWPORT=desktop|mobile（默认 mobile 390×844），或直接给 TAP_VIEWPORT=360x640 指定尺寸——
// 0.11.369 压过 ≤560 高那一档的顶栏，小屏是最可能踩线的地方，必须能逐档量。
function pickViewport() {
  const explicit = (process.env.TAP_VIEWPORT || "").match(/^(\d{3,4})x(\d{3,4})$/);
  if (explicit) return { width: Number(explicit[1]), height: Number(explicit[2]) };
  return (process.env.VIEWPORT || "mobile") === "desktop" ? { width: 1280, height: 800 } : { width: 390, height: 844 };
}
const VIEWPORT = pickViewport();
// 0.11.469：视口窄不等于触屏。0.11.467/468 用默认（fine pointer）上下文量手机视口，
// `@media (pointer: coarse)` 的一批 44 规则根本没生效——量出来的「44 全绿」有一半是量具口径错。
// 现在手机档（宽 ≤900）默认开 hasTouch/isMobile，桌面档仍用鼠标口径；`TAP_TOUCH=0|1` 可强制。
const TOUCH = process.env.TAP_TOUCH === "1" ? true : process.env.TAP_TOUCH === "0" ? false : VIEWPORT.width <= 900;

const MODAL_SCENES = {
  bestiary: { button: "#bestiaryBtn", modal: "#bestiaryModal" },
  settings: { button: "#settingsBtn", modal: "#settingsModal" },
  skills: { button: "#skillBtn", modal: "#skillModal" },
  difficulty: { button: "#difficultyBtn", modal: "#difficultyModal" }
};
// 0.11.469：临时态场景。静态场景量不到「战斗中才会出现的按钮」——
// 暂停遮罩、物品详情条、商店购买浮层这些要么几秒就消失，要么要先做一步操作才出现。
const DYNAMIC_SCENES = {
  // 暂停：点画布暂停键 → 全屏遮罩（本身 role=button，整块可点）。
  pause: {
    modal: "#pauseOverlay",
    hiddenClass: "hidden",
    open: async (page) => {
      await page.click("#pauseBtn");
    }
  },
  // 物品详情条：「穿戴 / 拆解 / 关闭」在触屏是长按背包格才出来（0.11.164）。
  itemSheet: {
    modal: "#itemSheet",
    open: async (page) => {
      const slot = page.locator(".inventory-slot:not(.empty)").first();
      await slot.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
      await page.waitForTimeout(120);
      const box = await slot.boundingBox();
      if (!box) return { skip: "本档没有可见的背包格（面板折叠），量不到详情条" };
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(700);
      await page.mouse.up();
      await page.waitForTimeout(150);
    }
  }
};
const SCENES = SCENE_ARG
  ? SCENE_ARG.split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  : ["title", "hud", "shop", ...Object.keys(MODAL_SCENES), ...Object.keys(DYNAMIC_SCENES)];

// 例外：视觉上是小图标/小胶囊，但命中盒由父级代理或被 44 高行包住，手指实际不会点空。
// 每条都必须写清理由；新增白名单要同步在 docs 里说明。
const TAP_EXEMPT = [
  { selector: ".affix-chip", reason: "触屏档整行换行后高度 44，宽度随文字，命中盒由整行承接" },
  { selector: ".equipment-slot", reason: "格子本体 ≥44，内部图标不单独承接点击" }
];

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

// 页面内：收集所有「可点」元素 → 量命中盒 → 按选择器+尺寸归并。
const MEASURE = ({ min, exempt }) => {
  const INTERACTIVE = [
    "button",
    "a[href]",
    "[role='button']",
    "[data-save-action]",
    "[data-reforge]",
    "input[type='checkbox']",
    "select"
  ].join(",");
  const exemptSel = exempt.map((item) => item.selector);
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
  const label = (el) => (el.textContent || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 18);

  const buckets = new Map();
  for (const el of document.querySelectorAll(INTERACTIVE)) {
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) continue;
    if (el.disabled) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) continue;
    // 被滚动容器裁掉的不算（它当前点不到，也看不清，属于别的缺陷类别）。
    let clipped = false;
    let node = el.parentElement;
    while (node && node !== document.body) {
      const ns = getComputedStyle(node);
      const sx = /(auto|scroll|hidden)/.test(ns.overflowX);
      const sy = /(auto|scroll|hidden)/.test(ns.overflowY);
      if (sx || sy) {
        const box = node.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const outside = (sx && (cx < box.left || cx > box.right)) || (sy && (cy < box.top || cy > box.bottom));
        // 只露出一部分也算「滚到边上」：此刻量到的命中高度只是可见片段（实测 360×640 图鉴末章 38、键位末行 39），
        // 它的真实盒仍是 44，不是缺陷。
        const partial =
          (sy && (rect.top < box.top || rect.bottom > box.bottom)) || (sx && (rect.left < box.left || rect.right > box.right));
        if (outside || partial) {
          clipped = true;
          break;
        }
      }
      node = node.parentElement;
    }
    if (clipped) continue;
    const isExempt = exemptSel.some((sel) => el.matches(sel));
    // 0.11.467：命中区可能比布局盒大（透明 ::after 扩边界是移动端常见做法）。
    // 用 elementFromPoint 从中心按 1px 步进上下/左右探，量「实际能点到的跨度」，
    // 这样「布局 26 高、命中 44」的按钮算合格，而不会被白名单糊过去。
    const isSelf = (node) => Boolean(node && (node === el || el.contains(node)));
    const hitsSafe = (x, y) =>
      !(x < 1 || y < 1 || x >= window.innerWidth - 1 || y >= window.innerHeight - 1) && isSelf(document.elementFromPoint(x, y));
    const span = (probe) => {
      let pos = 0;
      while (pos < 60 && probe(pos + 1)) pos += 1;
      let neg = 0;
      while (neg < 60 && probe(-(neg + 1))) neg += 1;
      return pos + neg;
    };
    // 中心点都点不到自己 = 当前被别的层盖住（浮层打开时顶栏就被遮罩盖住了），这一刻不可点，不参与度量。
    if (!isSelf(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))) continue;
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    // span 从中心往两侧数，本身已含半个盒，所以命中尺寸 = 正负两个方向之和 + 中心那 1 个像素。
    const hitW = span((step) => hitsSafe(rect.left + rect.width / 2 + step, rect.top + rect.height / 2)) + 1;
    const hitH = span((step) => hitsSafe(rect.left + rect.width / 2, rect.top + rect.height / 2 + step)) + 1;
    const tiny = Math.min(hitW, hitH) < min;
    const key = `${path(el)}|${hitW}x${hitH}|${tiny ? "small" : "ok"}`;
    const prev = buckets.get(key);
    if (prev) {
      prev.count += 1;
      continue;
    }
    buckets.set(key, { selector: path(el), text: label(el), w, h, hitW, hitH, tiny, exempt: isExempt, count: 1 });
  }
  return [...buckets.values()];
};

// 把页面上所有「真的能滚、且滚得动」的容器一次拉到底（不等动画，直接给 scrollTop）。
const SCROLL_ALL = () => {
  let moved = 0;
  for (const el of document.querySelectorAll("*")) {
    const style = getComputedStyle(el);
    if (!/(auto|scroll)/.test(style.overflowY)) continue;
    if (el.scrollHeight - el.clientHeight < 40) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) continue;
    el.scrollTop = el.scrollHeight;
    moved += 1;
  }
  return moved;
};

async function openScene(context, scene) {
  const page = await context.newPage();
  page.on("pageerror", () => {});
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
    return page;
  }
  const save = makeSave();
  await context.addInitScript(
    ({ key, save }) => {
      if (sessionStorage.getItem("__tapSeeded")) return;
      localStorage.setItem(key, JSON.stringify(save));
      sessionStorage.setItem("__tapSeeded", "1");
    },
    { key: SAVE_KEY, save }
  );
  await enterGame(page, BASE_URL);
  await page.waitForTimeout(500);
  if (scene === "shop") {
    await page.keyboard.press("KeyF");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(300);
  } else if (DYNAMIC_SCENES[scene]) {
    const { modal, hiddenClass, open } = DYNAMIC_SCENES[scene];
    const opened = await open(page);
    if (opened && opened.skip) return { page, skip: opened.skip };
    // 两种约定：浮层用 .hidden 类，详情条用 inline display。
    await page.waitForFunction(
      ({ id, cls }) => {
        const el = document.getElementById(id);
        if (!el) return false;
        if (cls) return !el.classList.contains(cls);
        return getComputedStyle(el).display !== "none" && el.offsetHeight > 0;
      },
      { id: modal.slice(1), cls: hiddenClass || "" },
      { timeout: 10000 }
    );
    await page.waitForTimeout(300);
  } else if (MODAL_SCENES[scene]) {
    const { button, modal } = MODAL_SCENES[scene];
    await page.click(button);
    await page.waitForFunction((id) => !document.getElementById(id)?.classList.contains("hidden"), modal.slice(1), { timeout: 8000 });
    await page.waitForTimeout(300);
  }
  return page;
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({
    viewport: VIEWPORT,
    serviceWorkers: "block",
    hasTouch: TOUCH,
    isMobile: TOUCH
  });
  const all = [];
  const skipped = [];
  for (const scene of SCENES) {
    const opened = await openScene(context, scene);
    if (opened && opened.skip) {
      skipped.push({ scene, reason: opened.skip });
      await opened.page.close();
      continue;
    }
    const page = opened;
    const rows = await page.evaluate(MEASURE, { min: MIN, exempt: TAP_EXEMPT });
    all.push(...rows.map((row) => ({ ...row, scene, pass: "top" })));
    if (SCROLL_PASS) {
      const moved = await page.evaluate(SCROLL_ALL);
      if (moved > 0) {
        await page.waitForTimeout(400);
        const bottom = await page.evaluate(MEASURE, { min: MIN, exempt: TAP_EXEMPT });
        all.push(...bottom.map((row) => ({ ...row, scene, pass: "bottom" })));
      }
    }
    await page.close();
  }
  // 首屏/滚到底两趟会把同一元素量两次：同选择器同尺寸合并成一条，只在标签上记 pass。
  const merged = new Map();
  for (const row of all) {
    const key = `${row.scene}|${row.selector}|${row.w}x${row.h}|${row.hitW}x${row.hitH}`;
    const hit = merged.get(key);
    if (hit) {
      hit.count += row.count;
      hit.passes.add(row.pass);
      continue;
    }
    merged.set(key, { ...row, passes: new Set([row.pass]) });
  }
  all.length = 0;
  for (const row of merged.values()) all.push({ ...row, passes: [...row.passes] });
  await browser.close();

  const fails = all.filter((row) => row.tiny && !row.exempt);
  const warns = all.filter((row) => row.tiny && row.exempt);
  const sorted = [...all].sort((a, b) => Math.min(a.hitW, a.hitH) - Math.min(b.hitW, b.hitH));
  if (!JSON_ONLY) {
    process.stdout.write(
      `\n[tap] 视口 ${VIEWPORT.width}x${VIEWPORT.height}${TOUCH ? "（触屏）" : "（鼠标）"} · 场景 ${SCENES.join("/")} · 归并后 ${all.length} 组 · 小于 ${MIN}px ${fails.length} 组 · 白名单 ${warns.length} 组\n`
    );
    const shown = SHOW_ALL ? sorted : sorted.filter((row) => row.tiny).slice(0, 16);
    for (const item of skipped) {
      process.stdout.write(`  SKIP   场景 ${item.scene} 未测量：${item.reason}\n`);
    }
    for (const row of shown) {
      const status = row.exempt ? "EXEMPT" : row.tiny ? "FAIL" : "OK";
      process.stdout.write(
        `  ${status.padEnd(6)} 命中 ${row.hitW}×${row.hitH}（盒 ${row.w}×${row.h}）${row.count > 1 ? ` ×${row.count}` : ""} ${row.scene}/${row.selector} · 「${row.text}」${row.passes.includes("bottom") ? " · 滚到底" : ""}\n`
      );
    }
  }
  process.stdout.write(
    `TAP ${JSON.stringify({
      ok: fails.length === 0,
      viewport: `${VIEWPORT.width}x${VIEWPORT.height}`,
      min: MIN,
      scenes: SCENES,
      scrollPass: SCROLL_PASS,
      touch: TOUCH,
      skipped,
      groups: all.length,
      fails: fails.length,
      warns: warns.length,
      worst: fails
        .slice()
        .sort((a, b) => Math.min(a.hitW, a.hitH) - Math.min(b.hitW, b.hitH))
        .slice(0, 8)
    })}\n`
  );
  process.exit(fails.length === 0 ? 0 : 1);
}

main().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exit(2);
});
