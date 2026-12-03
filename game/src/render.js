import {
  monsterProfile,
  EQUIPMENT_SLOTS,
  EQUIPMENT_SLOT_KEYS,
  effectiveItemPower,
  SKILL_UPGRADE,
  PK_RULES,
  QUEST_REWARD,
  MARKS_SET,
  MARKS_SET_PRICE
} from "./config.js";
import { MAPS, MAP_ORDER, MAP_CLEAR_RULES } from "./maps-store.js";
import { campaignGrowth } from "./maps-core.js";
import { ATTACK_SHAPES, ELITE_AFFIXES } from "./combat-data.js";
import { SKILL_FX, TACTICAL_PROP, LANDMARK_PROP } from "./assets.js";
import { resolveMonsterSpriteName, resolveBossSprite, resolveBossUiPortrait, resolveMapBackgroundName } from "./assets.js";
import {
  resolveDifficulty,
  bestiaryStats,
  setBonusTotals,
  setCounts,
  nextSetTier,
  abyssProgress,
  abyssGrowthText,
  bestiaryChapterProgress
} from "./endgame.js";
import { routePoint } from "./geometry.js";
import { $, clamp, rand, formatNumber, distance } from "./util.js";
import { KEYBIND_ACTIONS, keyLabel } from "./keybinds.js";
import { SHOP_GOODS, reforgeQuote, MARKS_SET_ID } from "./shop.js";
import { equipmentSlotCount } from "./drops.js";
import { computeDamage } from "./combat.js";
import { logDebug } from "./logger.js";
import {
  state,
  moveTarget,
  activeMap,
  activeHero,
  mapProgress,
  playerMaxHp,
  playerDefense,
  setBonuses,
  equipmentItemStats,
  previewEquipStats,
  isForwardExit,
  questStatus,
  chapterStats,
  keybindCapture,
  fx
} from "./runtime.js";
import { COMBO_RULES, resolveGuideTarget } from "./feedback.js";

// 《一刀999》渲染层：Canvas 世界绘制、右侧 HUD 的 DOM 渲染与屏幕反馈。

// 图鉴全集只算一次：renderEndgameLine 每帧都会读，避免每帧遍历 100 图 × 9 怪。
// 0.10.27：maps 改为选职业后加载，图鉴名单不能在模块求值时冻结；
// 首次真正渲染图鉴时再计算并缓存，避免首屏读取空 MAPS。
let allMonsterNamesCache = null;
function allMonsterNames() {
  if (!allMonsterNamesCache) {
    allMonsterNamesCache = [...new Set(Object.values(MAPS).flatMap((map) => map.monsterTypes.map((type) => type.name)))];
  }
  return allMonsterNamesCache;
}

export const canvas = document.querySelector("#gameCanvas");
const ctx = canvas.getContext("2d");

// 战斗实体贴图缓存（0.4.4）：玩家 / 怪物 / Boss 用生成的美术贴图替换几何图形。
// Image 加载是异步的——首次帧可能未就绪，此时 img.complete 为假，自动回退原几何绘制；
// 加载完成后游戏每帧重绘自然生效，无需额外回调。
//
// 0.8.41 贴图内存治理（真实崩溃根因）：
// 素材库里的怪物动作帧是 2048×2048 的 PNG，单张解码后占 16MB；一关 4 种怪 × 4 帧 = 256MB，
// 旧实现永久缓存所有贴图，连跑 4–5 关就累计 1GB 以上，4GB 内存的机器直接杀掉渲染进程。
// 现在的策略：
// 1) 按用途把贴图降采样到实际显示所需尺寸（普通贴图 256、首领 512、底图 2048、章节图 1280）；
// 2) 解码完成后用 canvas 替换原 Image 并丢弃大图，避免浏览器继续持有 2048 解码位图；
// 3) 贴图缓存与染色缓存都做「字节预算 + LRU 淘汰」，总占用有硬上限；
// 4) 限制同时解码数量，避免一关十几张 2048 图同时解码造成瞬时峰值。
const SPRITE_BUDGET_BYTES = 128 * 1024 * 1024;
const TINT_BUDGET_BYTES = 24 * 1024 * 1024;
const MAX_IN_FLIGHT = 6;
const SPRITE_FALLBACK_SIDE = 256;
const spriteCache = new Map(); // key -> { key, src, drawable, bytes, ready, dead }
let spriteBytes = 0;
let spriteInFlight = 0;
const spriteQueue = [];
// 0.10.37：第一章的章节图/5 张底图共 6 张，等首帧画完再下载；首帧前用纯色地面，
// 避免 6 张图与 main.js 争 4G 带宽，把「点职业 → 第一只怪可动」拖过 2 秒。
const deferredSprites = new Set();
let firstFrameAssetsReleased = false;
function isChapterPackAsset(src) {
  return /\/assets\/(?:chapter-\d{2}|map-c\d{2}-\d{2})\.webp$/.test(String(src || ""));
}
function queueSpriteLoad(entry) {
  if (spriteInFlight < MAX_IN_FLIGHT) startSpriteLoad(entry);
  else spriteQueue.push(entry);
}
function releaseDeferredSprites() {
  if (firstFrameAssetsReleased) return;
  firstFrameAssetsReleased = true;
  for (const entry of deferredSprites) {
    if (entry.dead || spriteCache.get(entry.key) !== entry) continue;
    queueSpriteLoad(entry);
  }
  deferredSprites.clear();
}
if (typeof window !== "undefined") {
  // 首帧标记在 frame() 绘制前打点；再等两帧，确保第一章资源一定落在首帧之后。
  window.addEventListener("oneknife:first-frame", () => requestAnimationFrame(() => requestAnimationFrame(releaseDeferredSprites)), {
    once: true
  });
}

// 按 key 前缀决定降采样后的最大边（像素）。只降采样，不放大。
function spriteMaxSide(key) {
  if (key.startsWith("map-bg-")) return 2048;
  if (key.startsWith("chapter-bg-")) return 1280;
  if (key.startsWith("boss-")) return 512;
  if (key.startsWith("ui-") || key.startsWith("icon-")) return 128;
  return SPRITE_FALLBACK_SIDE;
}

function drawableSize(drawable) {
  if (!drawable) return { w: 0, h: 0 };
  return drawable.naturalWidth ? { w: drawable.naturalWidth, h: drawable.naturalHeight } : { w: drawable.width, h: drawable.height };
}

function releaseDrawable(drawable) {
  if (!drawable) return;
  // ImageBitmap 需要显式 close；canvas 主动清零才能让浏览器回收像素内存；Image 用空 src 解除引用
  if (typeof drawable.close === "function") {
    drawable.close();
    return;
  }
  if (typeof drawable.getContext === "function") {
    drawable.width = 0;
    drawable.height = 0;
  } else {
    drawable.src = "";
  }
}

function trimSpriteCache(keepKey = null) {
  let guard = 0;
  while (spriteBytes > SPRITE_BUDGET_BYTES && spriteCache.size > 1 && guard < 500) {
    guard += 1;
    let victimKey = null;
    for (const [key, entry] of spriteCache) {
      if (key === keepKey || !entry.ready) continue;
      victimKey = key;
      break;
    }
    if (!victimKey) break;
    const entry = spriteCache.get(victimKey);
    spriteCache.delete(victimKey);
    spriteBytes -= entry.bytes || 0;
    entry.dead = true;
    releaseDrawable(entry.drawable);
  }
}

// 0.10.34：图片 onload 后不再同步 drawImage 降采样（2048² → 256² 在 4× CPU 下会顶出长任务）。
// 把解码/降采样放进 requestIdleCallback，主线程有空才做；每帧最多处理一张，避免空闲回调自己变成长任务。
const scheduleIdle =
  typeof requestIdleCallback === "function" ? (fn, timeout = 300) => requestIdleCallback(fn, { timeout }) : (fn) => setTimeout(fn, 0);

function finishSpriteLoad(entry, img, ok) {
  if (entry.finished) return; // onload / onerror 可能因 src 清空再次触发，只结算一次
  entry.finished = true;
  if (!ok) {
    // 失败资源只重试 1 次：第一次失败后换 src 重发一次；第二次仍失败就放弃，
    // 不进入无限重试，也不阻塞后面的贴图队列。
    if (!entry.dead && !entry.retried && spriteCache.get(entry.key) === entry) {
      entry.retried = true;
      entry.finished = false;
      scheduleIdle(() => {
        if (entry.dead || spriteCache.get(entry.key) !== entry) {
          spriteInFlight = Math.max(0, spriteInFlight - 1);
          const next = spriteQueue.shift();
          if (next) startSpriteLoad(next);
          return;
        }
        img.src = entry.src;
      }, 120);
      return;
    }
    spriteInFlight = Math.max(0, spriteInFlight - 1);
    trimSpriteCache(entry.key);
    const next = spriteQueue.shift();
    if (next) startSpriteLoad(next);
    return;
  }
  scheduleIdle(() => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      spriteInFlight = Math.max(0, spriteInFlight - 1);
      trimSpriteCache(entry.key);
      const next = spriteQueue.shift();
      if (next) startSpriteLoad(next);
    };
    // 用 ImageBitmap 替换原 Image：解码/缩放发生在浏览器图像线程，不再落回游戏帧。
    const commitBitmap = (bitmap, targetW, targetH) => {
      if (entry.dead || spriteCache.get(entry.key) !== entry) {
        if (typeof bitmap.close === "function") bitmap.close();
        finish();
        return;
      }
      entry.drawable = bitmap;
      entry.bytes = targetW * targetH * 4;
      spriteBytes += entry.bytes;
      img.onload = null;
      img.onerror = null;
      img.src = ""; // 原图不再需要，释放源码流
      entry.ready = true;
      finish();
    };
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) {
      finish();
      return;
    }
    const maxSide = spriteMaxSide(entry.key);
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    // 现代浏览器：createImageBitmap 在 worker 侧解码并缩放，避免 img.decode/canvas 降采样本身成为长任务。
    if (typeof createImageBitmap === "function") {
      try {
        createImageBitmap(img, {
          resizeWidth: targetW,
          resizeHeight: targetH,
          resizeQuality: "medium"
        }).then(
          (bitmap) => commitBitmap(bitmap, targetW, targetH),
          () => decodeFallback()
        );
        return;
      } catch (_) {
        // 继续走下面的 decode 回退
      }
    }

    // 回退：老浏览器没有 createImageBitmap 时，先 decode 再决定是否降采样。
    function decodeFallback() {
      const finalize = () => {
        if (settled) return;
        if (!entry.dead && spriteCache.get(entry.key) === entry) {
          if (scale < 1) {
            // 降采样后只保留小图，原 2048 解码位图立刻放弃，避免常驻内存
            const small = document.createElement("canvas");
            small.width = targetW;
            small.height = targetH;
            const g = small.getContext("2d");
            g.drawImage(img, 0, 0, targetW, targetH);
            entry.drawable = small;
            entry.bytes = targetW * targetH * 4;
            spriteBytes += entry.bytes;
            img.onload = null;
            img.onerror = null;
            img.src = "";
          } else {
            entry.bytes = w * h * 4;
            spriteBytes += entry.bytes;
            img.__spritePending = false;
          }
          entry.ready = true;
        }
        finish();
      };
      try {
        const decoded = typeof img.decode === "function" ? img.decode() : null;
        if (decoded && typeof decoded.then === "function") decoded.then(finalize, finalize);
        else finalize();
      } catch (_) {
        finalize();
      }
    }
    decodeFallback();
  }, 300);
}

function startSpriteLoad(entry) {
  spriteInFlight += 1;
  const img = entry.drawable;
  img.onload = () => finishSpriteLoad(entry, img, true);
  img.onerror = () => finishSpriteLoad(entry, img, false);
  img.src = entry.src;
}

function loadSprite(key, src) {
  const hit = spriteCache.get(key);
  if (hit) {
    // LRU：命中后移到队尾，淘汰时优先清理最久未用的
    spriteCache.delete(key);
    spriteCache.set(key, hit);
    return hit.drawable;
  }
  const drawable = new Image();
  drawable.__spritePending = true;
  const entry = { key, src, drawable, bytes: 0, ready: false, dead: false, finished: false, retried: false };
  spriteCache.set(key, entry);
  if (!firstFrameAssetsReleased && isChapterPackAsset(src)) {
    deferredSprites.add(entry);
  } else {
    queueSpriteLoad(entry);
  }
  trimSpriteCache(key);
  return entry.drawable;
}
// pending 的 Image 虽已 complete，但首次 drawImage 会触发同步像素解码；必须等 idle/ImageBitmap 完成。
const spriteReady = (img) => !!img && !img.__spritePending && (img.naturalWidth ? img.complete && img.naturalWidth > 0 : img.width > 0);

const tintCache = new Map(); // `key|color` -> { canvas, bytes }
let tintBytes = 0;
function loadTintedSprite(key, src, color) {
  const sprite = loadSprite(key, src);
  if (!spriteReady(sprite)) return null;
  if (spriteCache.get(key)?.ready) {
    const cacheKey = `${key}|${color}`;
    const hit = tintCache.get(cacheKey);
    if (hit) {
      tintCache.delete(cacheKey);
      tintCache.set(cacheKey, hit);
      return hit.canvas;
    }
    const { w, h } = drawableSize(sprite);
    if (!w || !h) return null;
    const tinted = document.createElement("canvas");
    tinted.width = w;
    tinted.height = h;
    const g = tinted.getContext("2d");
    g.drawImage(sprite, 0, 0, w, h);
    g.globalCompositeOperation = "source-atop";
    g.globalAlpha = 0.22;
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    tintCache.set(cacheKey, { canvas: tinted, bytes: w * h * 4 });
    tintBytes += w * h * 4;
    // 染色图同样按预算淘汰，避免每种怪 × 每章配色无限堆积
    while (tintBytes > TINT_BUDGET_BYTES && tintCache.size > 1) {
      const victim = tintCache.keys().next().value;
      const old = tintCache.get(victim);
      tintCache.delete(victim);
      tintBytes -= old.bytes || 0;
      releaseDrawable(old.canvas);
    }
    return tinted;
  }
  return null;
}

// 供 e2e / 诊断面板核对贴图缓存占用（单位：MB）
export function spriteCacheStats() {
  return {
    sprites: spriteCache.size,
    spriteMB: Math.round((spriteBytes / 1048576) * 10) / 10,
    tints: tintCache.size,
    tintMB: Math.round((tintBytes / 1048576) * 10) / 10,
    inFlight: spriteInFlight
  };
}
const drawableReady = (source) => !!source && (source.naturalWidth ? source.complete && source.naturalWidth > 0 : source.width > 0);
const wrap = document.querySelector("#canvasWrap");

let dpr = 1;
export let canvasSized = false;

let toastTimer = null;

let skillSkeletonSignature = "";
let normalAttackSignature = "";

// HUD 计算层签名：每个面板缓存一个轻量签名，签名不变时跳过整段 DOM 构建，
// 避免每帧为脏检查本身支付字符串/数组分配（写入层 set* 缓存仍作为第二道防线）。
const panelSignatures = new WeakMap();
function panelChanged(keyElement, signature) {
  if (panelSignatures.get(keyElement) === signature) return false;
  panelSignatures.set(keyElement, signature);
  return true;
}

let resizeScheduled = false;
let canvasCssWidth = 0;
let canvasCssHeight = 0;
let canvasRect = { left: 0, top: 0, width: 0, height: 0 };

function applyCanvasSize() {
  if (!canvasCssWidth || !canvasCssHeight) return;
  dpr = Math.min(window.devicePixelRatio || 1, 1);
  const width = Math.floor(canvasCssWidth * dpr);
  const height = Math.floor(canvasCssHeight * dpr);
  // 只在尺寸真变化时重设 backing store；重复赋值会清空画布并触发样式失效。
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  canvasSized = true;
  logDebug("hud", "resize", {
    cssWidth: Math.round(canvasCssWidth),
    cssHeight: Math.round(canvasCssHeight),
    dpr,
    pixels: `${canvas.width}x${canvas.height}`
  });
}

// 0.10.34：用 ResizeObserver 拿画布 CSS 尺寸，替代首帧 / 每次指针事件里的
// getBoundingClientRect() 同步强制布局。4× CPU 下首帧 resizeCanvas 的 Layout
// 曾达到 390–485ms，占满整个长任务；observer 在布局完成后回调，不再把整页脏节点拖进来。
if (typeof ResizeObserver === "function") {
  const observer = new ResizeObserver((entries) => {
    const box = entries[0]?.contentRect;
    if (!box || box.width <= 0 || box.height <= 0) return;
    canvasCssWidth = box.width;
    canvasCssHeight = box.height;
    // observer 回调时布局已稳定，这里读一次位置供指针坐标换算缓存，避免 canvasPoint 每次强制布局。
    const rect = canvas.getBoundingClientRect();
    canvasRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    applyCanvasSize();
  });
  observer.observe(canvas);
}

// 0.10.35：手机从「选职业前隐藏游戏区」切回可见时，ResizeObserver 还没回调；
// 这里同步读一次画布尺寸并立刻设好 backing store，避免先用窗口尺寸画一帧、
// observer 纠正时又把画布清空，造成首帧闪空。
export function syncCanvasSize() {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  canvasCssWidth = rect.width;
  canvasCssHeight = rect.height;
  canvasRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  applyCanvasSize();
  return true;
}

export function resizeCanvas() {
  // 兜底：ResizeObserver 尚未回调时用窗口尺寸，不读 DOM；observer 回调会立刻纠正。
  if (!canvasCssWidth) {
    canvasCssWidth = window.innerWidth;
    canvasCssHeight = window.innerHeight;
    canvasRect = { left: 0, top: 0, width: canvasCssWidth, height: canvasCssHeight };
  }
  applyCanvasSize();
}

// resize 事件风暴（iOS 工具栏收展、窗口拖拽）合并到每帧最多一次画布重建。
export function scheduleResize() {
  if (resizeScheduled) return;
  resizeScheduled = true;
  requestAnimationFrame(() => {
    resizeScheduled = false;
    resizeCanvas();
  });
}

export function canvasPoint(event) {
  const rect = canvasRect.width ? canvasRect : canvas.getBoundingClientRect();
  const scale = getViewScale();
  const view = getCamera();
  return { x: (event.clientX - rect.left) / scale + view.x, y: (event.clientY - rect.top) / scale + view.y };
}

// 0.8.45 画面缩放：玩家可在设置里选 100% / 125% / 150%，只影响镜头比例，
// 不改画布分辨率。触屏与鼠标坐标都经 canvasPoint 换算，因此设置后点击仍然对齐。
const VIEW_ZOOM_KEY = "oneknife999-view-zoom-v1";
const VIEW_ZOOM_OPTIONS = [1, 1.25, 1.5];
let viewZoom = (() => {
  try {
    const saved = Number(localStorage.getItem(VIEW_ZOOM_KEY));
    return VIEW_ZOOM_OPTIONS.includes(saved) ? saved : 1;
  } catch {
    return 1;
  }
})();

export function getViewZoom() {
  return viewZoom;
}

export function setViewZoom(value) {
  const next = Number(value);
  if (!VIEW_ZOOM_OPTIONS.includes(next)) return viewZoom;
  viewZoom = next;
  try {
    localStorage.setItem(VIEW_ZOOM_KEY, String(next));
  } catch {
    // 隐私模式下 localStorage 可能不可用，缩放只在本次会话生效。
  }
  logDebug("hud", "viewZoom", { zoom: next });
  return viewZoom;
}

export function getViewScale() {
  return Math.min(canvasCssWidth / 940, canvasCssHeight / 590) * viewZoom;
}

export function getCamera(scale = getViewScale()) {
  const map = activeMap();
  const halfW = canvasCssWidth / scale / 2;
  const halfH = canvasCssHeight / scale / 2;
  return { x: clamp(state.player.x - halfW, 0, map.width - halfW * 2), y: clamp(state.player.y - halfH, 0, map.height - halfH * 2) };
}

// 0.8.9：toast 改为队列，避免连续提示互相覆盖（例如购买成功后立刻被「附近没有可攻击目标」顶掉）。
const toastQueue = [];

function pumpToast() {
  const toast = $("toast");
  if (!toast) return;
  if (!toastQueue.length) {
    toast.classList.remove("show");
    toastTimer = null;
    return;
  }
  toast.textContent = toastQueue.shift();
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
    toastTimer = setTimeout(pumpToast, 200);
  }, 1800);
}

export function showToast(message) {
  const text = String(message ?? "");
  if (!text) return;
  if (toastQueue[toastQueue.length - 1] === text) return;
  toastQueue.push(text);
  if (toastQueue.length > 5) toastQueue.shift();
  if (!toastTimer) pumpToast();
}

// 0.8.8：结构化事件流（仅内存、上限 800 条）。给 e2e 提供可断言的流程时间线，
// 比逐张截图更可靠；生产环境不写 localStorage、不打印，只占极小的数组。
const eventTrace = [];
const TRACE_LIMIT = 800;

export function traceEvents(limit = 300) {
  return eventTrace.slice(-limit).map((entry) => ({ ...entry }));
}

export function clearTraceEvents() {
  eventTrace.length = 0;
}

export function log(message, type = "") {
  state.logs.push({ message, type });
  state.logs = state.logs.slice(-8);
  eventTrace.push({
    t: Math.round(typeof performance !== "undefined" ? performance.now() : 0),
    type: type || "info",
    text: String(message).replace(/<[^>]+>/g, "")
  });
  if (eventTrace.length > TRACE_LIMIT) eventTrace.splice(0, eventTrace.length - TRACE_LIMIT);
  renderLog();
}

export function textAt(message, x, y, color = "#eef3f4", size = 13) {
  state.texts.push({ message, x, y, color, size, life: 1, vy: -26 });
}

export function spark(x, y, color, count = 8) {
  for (let i = 0; i < count; i += 1)
    state.particles.push({ x, y, vx: rand(-70, 70), vy: rand(-95, 20), life: rand(0.35, 0.7), color, size: rand(2, 4) });
}

export function roundedRect(target, x, y, width, height, radius) {
  target.beginPath();
  target.roundRect(x, y, width, height, radius);
}

// 静态地图层离屏缓存：地形、道路、战区装饰、水道、网格与地标只在切换地图时绘制一次，
// 每帧只做一次 drawImage，避免每帧重复描边整张地图（只保留当前地图的缓存）。
// 0.4.6 章节氛围图作为地图底层背景：异步加载，就绪后重建缓存层（bgReady 参与缓存键）。
let groundLayer = null;

function paintGroundLayer(target, map, bgImg) {
  const ctx = target;
  const p = map.palette;
  if (bgImg) {
    // 章节氛围图 cover 铺满地图（等比裁切居中），底部压暗保证道路/网格/实体可读
    const s = Math.max(map.width / bgImg.width, map.height / bgImg.height);
    const w = bgImg.width * s;
    const h = bgImg.height * s;
    ctx.drawImage(bgImg, (map.width - w) / 2, (map.height - h) / 2, w, h);
    ctx.fillStyle = "rgba(10, 15, 13, 0.66)";
    ctx.fillRect(0, 0, map.width, map.height);
  } else {
    ctx.fillStyle = p.ground;
    ctx.fillRect(0, 0, map.width, map.height);
  }
  // 道路
  ctx.strokeStyle = p.road;
  ctx.lineWidth = 70;
  map.paths.forEach((path) => {
    ctx.beginPath();
    ctx.moveTo(path[0], path[1]);
    ctx.bezierCurveTo(path[2], path[3], path[4], path[5], path[6], path[7]);
    if (path[8] !== undefined) ctx.bezierCurveTo(path[8], path[9], path[10], path[11], path[12], path[13]);
    ctx.stroke();
  });
  ctx.strokeStyle = p.roadHi;
  ctx.lineWidth = 30;
  map.paths.forEach((path) => {
    ctx.beginPath();
    ctx.moveTo(path[0], path[1]);
    ctx.bezierCurveTo(path[2], path[3], path[4], path[5], path[6], path[7]);
    if (path[8] !== undefined) ctx.bezierCurveTo(path[8], path[9], path[10], path[11], path[12], path[13]);
    ctx.stroke();
  });
  // 城镇与特殊区
  if (map.townRect) {
    ctx.fillStyle = p.town;
    ctx.fillRect(map.townRect.x, map.townRect.y, map.townRect.w, map.townRect.h);
    ctx.strokeStyle = p.townBorder;
    ctx.lineWidth = 3;
    ctx.strokeRect(map.townRect.x, map.townRect.y, map.townRect.w, map.townRect.h);
  }
  if (map.specialRect) {
    ctx.fillStyle = p.special;
    ctx.fillRect(map.specialRect.x, map.specialRect.y, map.specialRect.w, map.specialRect.h);
    ctx.strokeStyle = p.specialBorder;
    ctx.strokeRect(map.specialRect.x, map.specialRect.y, map.specialRect.w, map.specialRect.h);
  }
  drawRouteGuides(target, map);
  drawSiteDetails(target, map);
  // 水道
  ctx.strokeStyle = p.water;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(20, 300);
  ctx.bezierCurveTo(500, 420, 680, 250, 1050, 390);
  ctx.bezierCurveTo(1470, 550, 1660, 210, map.width - 10, 280);
  ctx.stroke();
  // 网格
  ctx.strokeStyle = p.grid;
  ctx.lineWidth = 1;
  for (let x = 0; x < map.width; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, map.height);
    ctx.stroke();
  }
  for (let y = 0; y < map.height; y += 80) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(map.width, y);
    ctx.stroke();
  }
  drawLandmarks(target, map, false);
}

// 0.10.34：静态地面层改为 1× 生成 + 视口裁剪绘制。
// 原实现按 dpr=2 生成 3840×2160 级别的大画布，每帧整张 drawImage；4× CPU 下
// drawWorld 自耗时 200ms、getGroundLayer 141ms，是首帧 642ms 长任务的主因。
// 手机视口下地图本身被缩小到 0.4–0.6 倍，1× 已足够清晰；每帧只裁当前视口几百万像素。
// 地标贴图不再烘进地面层（避免贴图异步就绪后整层重建），改为每帧只画少量已就绪贴图。
const GROUND_LAYER_SCALE = 0.5;
let groundLayerRebuilding = false;

function buildGroundLayer(map, bgKey, bg) {
  const layer = document.createElement("canvas");
  layer.width = Math.ceil(map.width * GROUND_LAYER_SCALE);
  layer.height = Math.ceil(map.height * GROUND_LAYER_SCALE);
  const layerCtx = layer.getContext("2d");
  layerCtx.scale(GROUND_LAYER_SCALE, GROUND_LAYER_SCALE);
  paintGroundLayer(layerCtx, map, bg);
  return { mapId: map.id, scale: GROUND_LAYER_SCALE, canvas: layer, bgKey };
}

function getGroundLayer(map) {
  // 按 1× 绘制静态层；0.8.5：优先每图底图 map-cXX-YY，加载前回退章节氛围图。
  const mapBgName = resolveMapBackgroundName(map);
  const mapBg = loadSprite(`map-bg-${mapBgName}`, `assets/${mapBgName}`);
  const chapterBg = loadSprite(`chapter-bg-${map.chapter}`, `assets/chapter-${String(map.chapter).padStart(2, "0")}.webp`);
  const bgKey = spriteReady(mapBg) ? mapBgName : spriteReady(chapterBg) ? `chapter-${map.chapter}` : "none";
  const cacheKey = `${bgKey}|${GROUND_LAYER_SCALE}`;
  if (groundLayer?.mapId === map.id && groundLayer?.bgKey === cacheKey) {
    return groundLayer.canvas;
  }
  const bg = bgKey === mapBgName ? mapBg : bgKey === "none" ? null : chapterBg;
  // 底图异步就绪后不把整层重建塞进当前帧：先继续用旧层，空闲时重建，下一帧自然切换。
  if (groundLayer && groundLayer.mapId === map.id && !groundLayerRebuilding) {
    groundLayerRebuilding = true;
    const stale = groundLayer;
    scheduleIdle(() => {
      try {
        if (groundLayer === stale) groundLayer = buildGroundLayer(map, cacheKey, bg);
      } finally {
        groundLayerRebuilding = false;
      }
    }, 500);
    return stale.canvas;
  }
  groundLayer = buildGroundLayer(map, cacheKey, bg);
  return groundLayer.canvas;
}

// 地标贴图独立绘制：只画已经解码完成的少量 prop，不再触发地面层重建。
function drawLandmarkProps(map) {
  map.landmarks.forEach((l) => {
    const propKey = LANDMARK_PROP[l.type];
    if (!propKey) return;
    const prop = loadSprite(propKey, `assets/${propKey}.webp`);
    if (!spriteReady(prop)) return;
    const size = l.r * 2.4;
    ctx.drawImage(prop, l.x - size / 2, l.y - size * 0.78, size, size);
  });
}

export function drawWorld(detail = 4) {
  const map = activeMap();
  const scale = getViewScale();
  const view = getCamera(scale);
  const width = canvasCssWidth / scale;
  const height = canvasCssHeight / scale;
  ctx.save();
  ctx.scale(scale, scale);
  // 0.3.3 震屏：只偏移绘制，不影响点击命中与相机几何（render 层临时视觉）。
  if (fx.shake > 0) {
    const power = Math.max(0, fx.shakePower) * Math.min(1, fx.shake / 0.22);
    ctx.translate(rand(-power, power), rand(-power, power));
  }
  ctx.translate(-view.x, -view.y);
  ctx.fillStyle = "#1a2c23";
  ctx.fillRect(view.x, view.y, width, height);
  // 只把视口覆盖到的地面区域从离屏层裁出来，避免每帧缩放整张 2MP+ 大图。
  const ground = getGroundLayer(map);
  const sxWorld = Math.max(0, view.x);
  const syWorld = Math.max(0, view.y);
  const exWorld = Math.min(map.width, view.x + width);
  const eyWorld = Math.min(map.height, view.y + height);
  if (exWorld > sxWorld && eyWorld > syWorld) {
    const gx = ground.width / map.width;
    const gy = ground.height / map.height;
    ctx.drawImage(
      ground,
      sxWorld * gx,
      syWorld * gy,
      (exWorld - sxWorld) * gx,
      (eyWorld - syWorld) * gy,
      sxWorld,
      syWorld,
      exWorld - sxWorld,
      eyWorld - syWorld
    );
  }
  if (detail >= 1) {
    drawLandmarkProps(map);
    drawTacticalPoints(map);
    drawExits(map);
    drawHazards();
    drawHealZones();
  }
  if (detail >= 1) {
    state.drops.forEach(drawDrop);
    for (const entity of state.entities) {
      if (entity.alive) drawEntity(entity);
    }
    drawPierceBeam();
    drawSkillRangePreview();
    drawAttackRange();
  }
  drawPlayer();
  // 0.8.29 技能特效贴图：命中点渐隐闪光（缩放 0.6→1.15）。
  if (detail >= 2)
    for (const item of fx.skillFx || []) {
      const sprite = loadSprite(`fx-skill-${item.key}`, `assets/fx-skill-${item.key}.webp`);
      if (!spriteReady(sprite)) continue;
      const ratio = 1 - item.life / item.total;
      const size = 34 + ratio * 30;
      ctx.save();
      ctx.globalAlpha = clamp(item.life / item.total, 0, 1) * 0.95;
      ctx.drawImage(sprite, item.x - size / 2, item.y - size / 2, size, size);
      ctx.restore();
    }
  // 0.3.3：目标指引箭头 + 升级光环在世界坐标系内绘制，跟随相机但不受 HUD 布局影响。
  if (detail >= 2) {
    drawGuideArrow();
    drawLevelUpFx();
    state.particles.forEach(drawParticle);
    state.texts.forEach((text) => drawText(text, view, width));
  }
  // 0.4.1 铭牌最后画：粒子、飘字、技能特效都在世界内绘制，若铭牌先画会被它们盖住
  // 名字与血条（尤其伤害飘字原本正好落在铭牌三行上）。统一收到最上层，读血更稳。
  // 同一层内按 y 升序（远→近）绘制，重叠时让更靠近镜头的角色铭牌压在上面。
  // 0.4.2 阶梯避让：怪群贴脸时铭牌互相遮挡（0.4.1 复测最差 57.7%）。
  // 同屏铭牌按纵深排序后逐个放置，与已放置铭牌水平重叠时整牌向上错开一级（高度+3px 台阶，最多 3 级），
  // 保证读血不被邻牌盖住；代价是邻牌进出重叠区时位置有轻微跳动。
  // 0.10.34：第 3 帧只画玩家铭牌，怪物铭牌留到第 4 帧；首次创建小画布的开销不再叠在实体帧上。
  const nameplates =
    detail < 4
      ? []
      : state.entities
          .filter((entity) => entity.alive)
          .map((entity) => ({
            baseY: entity.y,
            top: nameplateTop(entity),
            height: NAMEPLATE_HEIGHT,
            width: entity.boss ? 160 : 118,
            centerX: entity.x,
            draw: (top) => drawNameplate(entity, top)
          }));
  if (detail >= 3)
    nameplates.push({
      baseY: state.player.y,
      top: playerNameplateTop(),
      height: PLAYER_NAMEPLATE_HEIGHT,
      width: 88,
      centerX: state.player.x,
      draw: (top) => drawPlayerNameplate(top)
    });
  nameplates.sort((a, b) => a.baseY - b.baseY);
  const placedPlates = [];
  for (const entry of nameplates) {
    let top = entry.top;
    for (let step = 0; step < 3; step += 1) {
      const overlaps = placedPlates.some(
        (plate) =>
          Math.abs(entry.centerX - plate.centerX) < (entry.width + plate.width) / 2 - 6 &&
          Math.abs(top - plate.top) < Math.max(entry.height, plate.height) - 2
      );
      if (!overlaps) break;
      top -= entry.height + 3;
    }
    placedPlates.push({ centerX: entry.centerX, width: entry.width, top });
    entry.draw(top);
  }
  if (detail >= 4) drawMonsterTooltip(view, width, height);
  if (detail >= 4 && moveTarget) {
    ctx.strokeStyle = "rgba(98, 213, 198, .7)";
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(moveTarget.x, moveTarget.y, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
  // 连击 HUD 使用屏幕坐标绘制，不随相机移动（世界坐标恢复后再画）。
  if (detail >= 4) drawComboHud();
}

// 目标指引箭头：按关卡阶段指向「最近的普通怪 → 首领 → 前进出口」，箭头绕玩家 54px，
// 下方显示目标名与格数（30px = 1 格），解决百图大地图里找不到目标的问题。
export function drawGuideArrow() {
  const map = activeMap();
  const progress = mapProgress();
  const forwardExit = map.exits.find((exit) => isForwardExit(exit, map.id));
  const guide = resolveGuideTarget({
    player: state.player,
    entities: state.entities,
    progress,
    boss: { x: map.boss.x, y: map.boss.y, name: map.boss.name },
    forwardExit
  });
  if (!guide?.target) return;
  const target = guide.target;
  const dx = target.x - state.player.x;
  const dy = target.y - state.player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 80) return;
  const angle = Math.atan2(dy, dx);
  const radius = 54;
  const x = state.player.x + Math.cos(angle) * radius;
  const y = state.player.y + Math.sin(angle) * radius;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // 0.4.8 指引箭头用美术贴图（fx-arrow 金色火焰箭头，替代程序化三角形）
  const arr = loadSprite("fx-arrow", "assets/fx-arrow.webp");
  if (spriteReady(arr)) {
    ctx.globalAlpha = 0.95;
    ctx.drawImage(arr, -20, -20, 40, 40);
  } else {
    ctx.fillStyle = guide.color;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-5, -6);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.72;
  drawTextLabel(`${guide.label} · ${Math.round(dist / 30)} 格`, state.player.x, state.player.y + 82, "10px sans-serif", guide.color);
  ctx.restore();
}

// 升级光环：fx.levelUp 在 1.1 秒内衰减，画一圈向外扩散的金色圆环。
export function drawLevelUpFx() {
  if (fx.levelUp <= 0) return;
  const ratio = clamp(fx.levelUp / 1.1, 0, 1);
  ctx.save();
  ctx.globalAlpha = ratio * 0.9;
  ctx.strokeStyle = "#e7b36b";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(state.player.x, state.player.y, 26 + (1 - ratio) * 70, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// 连击 HUD：屏幕顶部居中显示当前连击，临近结束（<0.8s）逐帧淡出。
export function drawComboHud() {
  if (fx.combo < 2) return;
  const width = canvasCssWidth;
  const alpha = clamp(fx.comboTimer / 0.8, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.fillStyle = "#e7b36b";
  ctx.font = `700 ${18 + Math.min(18, fx.combo)}px Georgia, sans-serif`;
  ctx.fillText(`${fx.combo} 连击`, width / 2, 38);
  ctx.fillStyle = "rgba(238, 243, 244, .72)";
  ctx.font = "10px sans-serif";
  ctx.fillText(`每 ${COMBO_RULES.bonusEvery} 连击额外金币 · ${fx.comboTimer.toFixed(1)}s`, width / 2, 55);
  ctx.restore();
  ctx.textAlign = "start";
}

export function drawRouteGuides(target, map) {
  const ctx = target;
  const plan = map.routePlan;
  if (!plan) return;
  ctx.save();
  const label = (text, x, y, color = "#e7b36b") => {
    ctx.font = "600 11px sans-serif";
    const width = ctx.measureText(text).width + 16;
    ctx.fillStyle = "rgba(8, 16, 20, .78)";
    roundedRect(ctx, x - width / 2, y - 14, width, 22, 3);
    ctx.fill();
    ctx.strokeStyle = `${color}88`;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.fillText(text, x, y + 1);
  };
  const start = { x: map.townRect.x + map.townRect.w / 2, y: map.townRect.y + map.townRect.h / 2 };
  const entry = plan.bossEntry || { x: map.boss.x - 120, y: map.boss.y };
  ctx.fillStyle = "rgba(231, 179, 107, .75)";
  ctx.strokeStyle = "rgba(231, 179, 107, .62)";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.moveTo(entry.x, entry.y);
  ctx.lineTo(map.boss.x, map.boss.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(entry.x, entry.y, 16, 0, Math.PI * 2);
  ctx.stroke();
  label("首领入口", entry.x, entry.y - 22, "#f3b1a8");
  if (plan.branchEntry) {
    ctx.fillStyle = "rgba(98, 213, 198, .8)";
    ctx.strokeStyle = "rgba(98, 213, 198, .75)";
    ctx.beginPath();
    ctx.arc(plan.branchEntry.x, plan.branchEntry.y, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    label("支路入口", plan.branchEntry.x, plan.branchEntry.y - 22, "#62d5c6");
    label("主路", Math.round((start.x + entry.x) / 2), Math.round((start.y + entry.y) / 2) - 34, "#e7b36b");
  } else if (plan.type === "zigzag") {
    label("折返战线", Math.round((start.x + entry.x) / 2), Math.round((start.y + entry.y) / 2) - 34, "#e7b36b");
  } else {
    label("主路", Math.round((start.x + entry.x) / 2), Math.round((start.y + entry.y) / 2) - 34, "#e7b36b");
  }
  if (map.specialRect?.tier === "chapter")
    label("章末决战战区", map.specialRect.x + map.specialRect.w / 2, map.specialRect.y - 16, "#f3b1a8");
  (plan.encounterBands || []).forEach((band, index) => {
    const route = band.route === "branch" ? map.branchPath : map.paths?.[0];
    if (!route) return;
    const point = routePoint(route, (band.from + band.to) / 2, band.route === "branch" ? 54 : -54);
    ctx.strokeStyle = band.route === "branch" ? "rgba(98, 213, 198, .5)" : "rgba(231, 179, 107, .45)";
    ctx.fillStyle = band.route === "branch" ? "#62d5c6" : "#e7b36b";
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.arc(point.x, point.y, 19, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = "9px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${index + 1} · ${band.label} · ${band.count}只`, point.x, point.y + 3);
  });
  ctx.textAlign = "start";
  ctx.restore();
}

export function drawSiteDetails(target, map) {
  const ctx = target;
  if (!map.siteStyle) return;
  const boss = map.boss;
  const rect = map.specialRect;
  ctx.save();
  ctx.strokeStyle = map.palette.specialBorder;
  ctx.fillStyle = map.palette.roadHi;
  ctx.lineWidth = 5;
  const post = (x, y, width = 18, height = 64) => {
    ctx.fillRect(x - width / 2, y - height / 2, width, height);
    ctx.strokeRect(x - width / 2, y - height / 2, width, height);
  };
  const ring = (radius) => {
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, radius, 0, Math.PI * 2);
    ctx.stroke();
  };
  if (map.siteStyle.arena === "outpost") {
    [
      [rect.x + 35, rect.y + 35],
      [rect.x + rect.w - 35, rect.y + 35],
      [rect.x + 35, rect.y + rect.h - 35],
      [rect.x + rect.w - 35, rect.y + rect.h - 35]
    ].forEach(([x, y]) => post(x, y, 24, 80));
  } else if (map.siteStyle.arena === "trail") {
    ctx.setLineDash([18, 14]);
    ring(118);
    ctx.setLineDash([]);
  } else if (map.siteStyle.arena === "stockade") {
    ctx.setLineDash([28, 10]);
    ctx.strokeRect(rect.x + 22, rect.y + 22, rect.w - 44, rect.h - 44);
    ctx.setLineDash([]);
  } else if (map.siteStyle.arena === "ravine") {
    for (let offset = -150; offset <= 150; offset += 75) {
      post(boss.x + offset, rect.y + 32, 34, 82);
      post(boss.x + offset, rect.y + rect.h - 32, 34, 82);
    }
  } else if (map.siteStyle.arena === "altar") {
    [74, 126, 184].forEach(ring);
  } else if (map.siteStyle.arena === "maze") {
    [
      [-180, -120, 190, 22],
      [20, -55, 190, 22],
      [-145, 45, 190, 22],
      [55, 115, 180, 22]
    ].forEach(([dx, dy, width, height]) => {
      ctx.fillRect(boss.x + dx, boss.y + dy, width, height);
      ctx.strokeRect(boss.x + dx, boss.y + dy, width, height);
    });
  } else if (map.siteStyle.arena === "court") {
    [-155, -80, 80, 155].forEach((offset) => {
      post(boss.x + offset, boss.y - 135, 20, 72);
      post(boss.x + offset, boss.y + 135, 20, 72);
    });
  } else if (map.siteStyle.arena === "gate") {
    post(boss.x - 105, boss.y, 40, 230);
    post(boss.x + 105, boss.y, 40, 230);
    ctx.fillRect(boss.x - 105, boss.y - 118, 210, 24);
  } else if (map.siteStyle.arena === "sanctum") {
    [62, 122, 180].forEach(ring);
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4)
      post(boss.x + Math.cos(angle) * 150, boss.y + Math.sin(angle) * 150, 13, 38);
  } else if (map.siteStyle.arena === "throne") {
    ring(190);
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 3)
      post(boss.x + Math.cos(angle) * 170, boss.y + Math.sin(angle) * 170, 24, 82);
    ctx.strokeRect(boss.x - 55, boss.y - 46, 110, 92);
  }
  ctx.restore();
}

export // 0.10.34：地图静态文字离屏缓存。
// 4× CPU 下 drawTacticalPoints / drawExits / drawGuideArrow 每帧重复 measureText + fillText，
// 单个回调自耗时 120–225ms。文字内容只在「已激活/未开启/距离格数」变化时变，
// 缓存成小画布后每帧只 drawImage；出口整块标签（底板+两行字）也一起缓存。
const labelCanvasCache = new Map();
const labelMeasure = document.createElement("canvas").getContext("2d");
function getTextLabel(text, font, color) {
  const key = `${font}|${color}|${text}`;
  const hit = labelCanvasCache.get(key);
  if (hit) return hit;
  labelMeasure.font = font;
  const fontSize = Number.parseInt(font, 10) || 12;
  const width = Math.max(1, Math.ceil(labelMeasure.measureText(text).width) + 4);
  const height = Math.max(1, Math.ceil(fontSize * 1.5));
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const target = canvas.getContext("2d");
  target.scale(scale, scale);
  target.font = font;
  target.fillStyle = color;
  target.textAlign = "center";
  target.fillText(text, width / 2, fontSize);
  const entry = { canvas, width, height, fontSize };
  if (labelCanvasCache.size >= 256) labelCanvasCache.clear();
  labelCanvasCache.set(key, entry);
  return entry;
}
function drawTextLabel(text, x, baselineY, font, color) {
  const entry = getTextLabel(text, font, color);
  ctx.drawImage(entry.canvas, x - entry.width / 2, baselineY - entry.fontSize, entry.width, entry.height);
}

const exitLabelCache = new Map();
function getExitLabel(exit, forward, unlocked, color) {
  const key = `${exit.label}|${forward}|${unlocked}|${color}`;
  const hit = exitLabelCache.get(key);
  if (hit) return hit;
  const width = 110;
  const height = 38;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const target = canvas.getContext("2d");
  target.scale(scale, scale);
  target.fillStyle = "rgba(9, 16, 19, .8)";
  roundedRect(target, 0, 0, width, height, 4);
  target.fill();
  target.strokeStyle = `rgba(${color}, .5)`;
  target.lineWidth = 1;
  target.stroke();
  target.fillStyle = unlocked ? (forward ? "#e7b36b" : "#62d5c6") : "#ee9b91";
  target.font = "600 12px sans-serif";
  target.textAlign = "center";
  target.fillText(`${forward ? "→" : "←"} ${exit.label}`, width / 2, 16);
  target.fillStyle = "#8d9ca0";
  target.font = "10px sans-serif";
  target.fillText(unlocked ? (forward ? "已开启 · 进入下一关" : "返回上一关") : "未开启 · 完成当前关卡", width / 2, 30);
  const entry = { canvas, width, height };
  if (exitLabelCache.size >= 32) exitLabelCache.clear();
  exitLabelCache.set(key, entry);
  return entry;
}

function drawTacticalPoints(map) {
  const progress = mapProgress(map.id);
  const pulse = 0.55 + Math.sin(Date.now() / 520) * 0.18;
  ctx.save();
  (map.tacticalPoints || []).forEach((point) => {
    const claimed = (point.kind === "resource" && progress.resourceClaimed) || (point.kind === "site" && progress.siteClaimed);
    const accent = point.kind === "rest" ? "98, 213, 198" : point.kind === "site" ? "185, 155, 234" : "231, 179, 107";
    // 0.8.29 地图物件贴图：篝火（rest）/ 宝箱（resource）替代纯几何，未就绪时走原几何。
    const propKey = TACTICAL_PROP[point.kind];
    let propDrawn = false;
    if (propKey) {
      const prop = loadSprite(propKey, `assets/${propKey}.webp`);
      if (spriteReady(prop)) {
        // 0.8.29：贴图就绪即替代几何（篝火/宝箱居中，缩放呼吸感由外圈脉动承担）。
        const size = point.kind === "rest" ? 64 : 58;
        ctx.save();
        ctx.globalAlpha = claimed ? 0.45 : 1;
        ctx.drawImage(prop, point.x - size / 2, point.y - size / 2 - 6, size, size);
        ctx.restore();
        propDrawn = true;
      }
    }
    ctx.globalAlpha = claimed ? 0.34 : 1;
    ctx.fillStyle = `rgba(${accent}, ${point.kind === "rest" ? 0.12 : 0.16})`;
    ctx.strokeStyle = `rgba(${accent}, ${point.kind === "rest" ? 0.48 : pulse})`;
    ctx.lineWidth = 2;
    ctx.setLineDash(point.kind === "rest" ? [7, 5] : point.kind === "site" ? [3, 6] : []);
    ctx.beginPath();
    ctx.arc(point.x, point.y, point.kind === "rest" ? 34 : 25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    if (point.kind === "rest") {
      // 0.8.29：贴图已画篝火时跳过青色三角与竖线（此前叠加遮挡火焰）。
      if (!propDrawn) {
        ctx.fillStyle = "rgba(98, 213, 198, .78)";
        ctx.beginPath();
        ctx.moveTo(point.x, point.y - 18);
        ctx.lineTo(point.x - 13, point.y + 10);
        ctx.lineTo(point.x + 13, point.y + 10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(231, 179, 107, .9)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(point.x, point.y + 6);
        ctx.lineTo(point.x, point.y - 9);
        ctx.stroke();
      }
    } else if (point.kind === "site") {
      ctx.fillStyle = claimed ? "rgba(150, 140, 170, .55)" : "rgba(185, 155, 234, .92)";
      ctx.beginPath();
      ctx.moveTo(point.x, point.y - 18);
      ctx.lineTo(point.x + 16, point.y);
      ctx.lineTo(point.x, point.y + 18);
      ctx.lineTo(point.x - 16, point.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(35, 45, 47, .85)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = claimed ? "rgba(230, 220, 255, .38)" : "rgba(230, 220, 255, " + pulse + ")";
      ctx.beginPath();
      ctx.arc(point.x, point.y, 28, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      if (!propDrawn) {
        ctx.fillStyle = claimed ? "rgba(120, 140, 140, .55)" : "rgba(231, 179, 107, .9)";
        ctx.beginPath();
        ctx.moveTo(point.x, point.y - 13);
        ctx.lineTo(point.x + 15, point.y);
        ctx.lineTo(point.x, point.y + 13);
        ctx.lineTo(point.x - 15, point.y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(35, 45, 47, .8)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    drawTextLabel(
      claimed ? (point.kind === "site" ? point.name + "（已激活）" : point.name + "（已搜空）") : point.name,
      point.x,
      point.y + 49,
      "11px sans-serif",
      claimed ? "rgba(160, 170, 170, .55)" : "rgba(244, 234, 201, .72)"
    );
  });
  ctx.textAlign = "start";
  ctx.restore();
}

export function drawLandmarks(target, map, withProps = true) {
  const ctx = target;
  ctx.save();
  map.landmarks.forEach((l) => {
    // 0.8.29 地标贴图：瞭望塔/路牌/旗帜/岩石四类有对应 prop，未就绪回退几何。
    const propKey = LANDMARK_PROP[l.type];
    if (withProps && propKey) {
      const prop = loadSprite(propKey, `assets/${propKey}.webp`);
      if (spriteReady(prop)) {
        const size = l.r * 2.4;
        ctx.drawImage(prop, l.x - size / 2, l.y - size * 0.78, size, size);
        return;
      }
    }
    ctx.fillStyle = l.color;
    ctx.strokeStyle = "rgba(236, 202, 134, .35)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
    ctx.fill();
    if (["tower", "tree", "beam", "dune", "ruin", "watchtower", "bridgepost", "obelisk", "courtpost", "gatepost"].includes(l.type))
      ctx.fillRect(l.x - 3, l.y - l.r - 15, 6, 13);
    if (["barricade", "palisade", "mazewall", "cliff"].includes(l.type)) {
      ctx.fillRect(l.x - l.r * 1.5, l.y - 5, l.r * 3, 10);
      ctx.strokeRect(l.x - l.r * 1.5, l.y - 5, l.r * 3, 10);
    }
    if (["shrine", "rune"].includes(l.type)) {
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r + 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (["signpost", "banner"].includes(l.type)) {
      ctx.fillRect(l.x - 2, l.y - l.r - 18, 4, l.r + 18);
      ctx.fillRect(l.x + 2, l.y - l.r - 16, l.r + 10, 12);
    }
    if (l.type === "throne" || l.type === "statue") ctx.strokeRect(l.x - l.r * 0.65, l.y - l.r, l.r * 1.3, l.r * 2);
    if (l.type === "lantern") {
      ctx.fillStyle = "rgba(255, 180, 90, .65)";
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r + 6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (l.type === "well") {
      ctx.fillStyle = "rgba(120, 160, 200, .55)";
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r - 4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.fillStyle = "rgba(231, 179, 107, .55)";
  ctx.font = "12px Georgia";
  map.landmarkLabels.forEach((l) => ctx.fillText(l.text, l.x, l.y));
  ctx.restore();
}

export function drawExits(map) {
  ctx.save();
  map.exits.forEach((exit) => {
    const target = MAPS[exit.target];
    const forward = isForwardExit(exit, map.id);
    const unlocked = !forward || mapProgress(map.id).completed;
    const pulse = 0.4 + Math.sin(Date.now() / 400) * 0.2;
    const color = unlocked ? (forward ? "231, 179, 107" : "98, 213, 198") : "241, 109, 102";
    ctx.fillStyle = `rgba(${color}, ${unlocked ? pulse * 0.35 : 0.12})`;
    ctx.fillRect(exit.x, exit.y, exit.w, exit.h);
    ctx.strokeStyle = `rgba(${color}, ${unlocked ? 0.5 + pulse * 0.3 : 0.55})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(exit.x, exit.y, exit.w, exit.h);
    ctx.setLineDash([]);
    // 标签整块（底板 + 两行字）离屏缓存，避免每帧 2 次 fillText。
    const label = getExitLabel(exit, forward, unlocked, color);
    const lx = exit.x + exit.w / 2 - label.width / 2;
    const ly = exit.y + exit.h / 2 - label.height / 2;
    ctx.drawImage(label.canvas, lx, ly, label.width, label.height);
  });
  ctx.restore();
}

export function drawHazards() {
  ctx.save();
  state.hazards.forEach((h) => {
    const alpha = h.snap ? Math.max(0, h.fade * 2) : (1.2 - h.life) / 1.2;
    if (h.snap) {
      // 爆发瞬间
      ctx.fillStyle = `rgba(241, 109, 102, ${alpha * 0.7})`;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 200, 100, ${alpha})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      // 蓄力预警
      ctx.fillStyle = `rgba(241, 109, 102, ${alpha * 0.25})`;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(241, 109, 102, ${alpha * 0.8})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      // 倒计时圆环
      const progress = h.life / 1.2;
      ctx.strokeStyle = `rgba(255, 180, 90, ${alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r - 4, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.stroke();
    }
  });
  ctx.restore();
}

// 生息法阵（0.3.4）：紫色回复圈，剩余时间越少外环越淡；玩家在圈内时加亮内圈提示生效。
export function drawHealZones() {
  if (!state.healZones?.length) return;
  ctx.save();
  state.healZones.forEach((zone) => {
    const ratio = clamp(zone.life / 4, 0, 1);
    const inside = distance(state.player, zone) <= zone.radius;
    ctx.fillStyle = `rgba(168, 140, 227, ${inside ? 0.18 : 0.1})`;
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(168, 140, 227, ${0.35 + ratio * 0.45})`;
    ctx.lineWidth = inside ? 3 : 2;
    ctx.setLineDash([9, 6]);
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // 剩余时间刻度环：外圈按剩余秒数收缩，直观提示法阵还剩多久。
    ctx.strokeStyle = "rgba(198, 176, 240, .8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, zone.radius + 6, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
    ctx.stroke();
  });
  ctx.restore();
}

// 雷矛穿透光束（0.3.4）：短暂的一道直线，只做视觉提示，伤害已在 skills.pickPierceTargets 结算。
export function drawPierceBeam() {
  if (!fx.pierce) return;
  const beam = fx.pierce;
  const alpha = clamp(beam.life / 0.18, 0, 1);
  ctx.save();
  ctx.strokeStyle = `rgba(120, 182, 236, ${alpha})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(beam.x1, beam.y1);
  ctx.lineTo(beam.x2, beam.y2);
  ctx.stroke();
  ctx.strokeStyle = `rgba(214, 238, 255, ${alpha * 0.7})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(beam.x1, beam.y1);
  ctx.lineTo(beam.x2, beam.y2);
  ctx.stroke();
  ctx.restore();
}

// 0.6.0 P1：怪物当前动作帧选择（纯函数，可单测）。
// 优先级：受击 > 出手/前摇 > 移动 > 待机；未配置动作帧的怪由调用方回退静态立绘。
export function monsterAction(entity) {
  if ((entity.hitFlash || 0) > 0) return "hit";
  if ((entity.windup || 0) > 0) return "attack";
  if ((entity.attackCooldown || 0) > 0 && entity.attackCooldown < 0.4) return "attack";
  if (entity.moving) return "walk";
  return "idle";
}

export function drawEntity(entity) {
  ctx.save();
  const selected = entity.id === state.player.targetId;
  const scale = entity.boss ? 1.22 : 1;
  // 0.8.13 精英光环：脚下旋转的金色虚线弧，远看就能和普通怪区分。
  if (entity.elite) {
    const auraT = Date.now() / 1000;
    ctx.strokeStyle = "#e7b36b";
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(entity.x, entity.y, entity.radius + 7, auraT * 0.6, auraT * 0.6 + Math.PI * 1.6);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  if (selected) {
    ctx.strokeStyle = activeHero().color;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(entity.x, entity.y, entity.radius + 9, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (entity.hitFlash > 0) ctx.globalAlpha = 0.45;
  // 0.4.5 全身立绘精灵：monster-full-{名}.webp / boss-full-{名}.webp（透明抠图），
  // 程序化动作动画——呼吸浮动 / 前摇蓄力压低 / 出手前扑 / 受击抖动。
  // 0.6.0 P1 四动作帧：优先按状态取 monster-full-{名}-{action}.webp（idle/walk/attack/hit），
  // 素材缺失时逐级回退——动作帧 → 单帧静态立绘 → 程序化几何图形，任何一环缺失都不影响可玩性。
  const map = activeMap();
  const action = monsterAction(entity);
  let sprite = null;
  if (!entity.npc) {
    if (entity.boss) {
      // 0.8.27：按动作取帧（walk/attack/hit），动作帧未就绪时回退静态单帧立绘。
      const bossSprite = resolveBossSprite(map, action);
      if (bossSprite) {
        const bossKey = `boss-${bossSprite.name}-${action}`;
        const primarySrc = `assets/${bossSprite.path}`;
        const fallbackSrc = `assets/${bossSprite.fallbackPath || bossSprite.path}`;
        if (bossSprite.tint) {
          loadSprite(bossKey, primarySrc); // 先触发动作帧加载
          sprite = loadTintedSprite(bossKey, primarySrc, bossSprite.tint);
        } else {
          sprite = loadSprite(bossKey, primarySrc);
        }
        if (!spriteReady(sprite) && fallbackSrc !== primarySrc) {
          const fbKey = `boss-${bossSprite.name}-static`;
          sprite = bossSprite.tint ? loadTintedSprite(fbKey, fallbackSrc, bossSprite.tint) : loadSprite(fbKey, fallbackSrc);
        }
      }
    } else {
      const spriteName = resolveMonsterSpriteName(entity.name, action, map);
      if (spriteName) sprite = loadSprite(`monster-${spriteName}`, `assets/${spriteName}`);
    }
  }
  const sprH = entity.npc ? entity.radius * 1.6 : spriteHeight(entity);
  const t = Date.now() / 1000;
  const ph = (Number(entity.id) || 0) * 0.37; // 相位错开，避免同屏怪物步调一致
  if (drawableReady(sprite)) {
    const w = (sprH * sprite.width) / sprite.height;
    const footY = entity.y + entity.radius * (entity.boss ? 0.9 : 0.55); // 脚底锚点
    let dx = 0;
    let dy = 0;
    let rot = 0;
    if (entity.hitFlash > 0) dx = Math.sin(t * 46 + ph) * 2.5; // 受击抖动
    if (entity.windup > 0 && entity.windupTotal > 0) {
      const r = entity.windup / entity.windupTotal; // 前摇蓄力：压低 + 微颤
      dy += (1 - r) * 4;
      dx += Math.sin(t * 30 + ph) * 1.5;
    }
    if (entity.attackCooldown > 0 && entity.attackCooldown < 0.4) {
      const r = entity.attackCooldown / 0.4; // 出手瞬间前扑 + 前倾
      dx += (1 - r) * 6;
      rot += (1 - r) * 0.1;
    }
    dy += Math.sin(t * (entity.boss ? 2 : 3.2) + ph) * (entity.boss ? 2 : 1.6); // 呼吸浮动
    ctx.save();
    ctx.translate(entity.x + dx, footY + dy);
    ctx.rotate(rot);
    ctx.drawImage(sprite, -w / 2, -sprH, w, sprH);
    ctx.restore();
  } else if (entity.npc) {
    // 流浪武者：菱形轮廓 + 白名，与怪物在画面上直接区分。
    ctx.fillStyle = entity.color;
    ctx.save();
    ctx.translate(entity.x, entity.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-entity.radius * 0.8, -entity.radius * 0.8, entity.radius * 1.6, entity.radius * 1.6);
    ctx.restore();
  } else {
    ctx.fillStyle = entity.color;
    ctx.beginPath();
    ctx.arc(entity.x, entity.y, entity.radius * scale, 0, Math.PI * 2);
    ctx.fill();
    // 四类怪形变：尖刺 / 双环 / 方肩 / 双角，让同类怪在画面上可辨识。
    const morph = entity.morph ?? 0;
    if (morph === 1) {
      ctx.beginPath();
      ctx.arc(entity.x - entity.radius * 0.45, entity.y, entity.radius * 0.36, 0, Math.PI * 2);
      ctx.arc(entity.x + entity.radius * 0.45, entity.y, entity.radius * 0.36, 0, Math.PI * 2);
      ctx.fill();
    } else if (morph === 2) {
      ctx.fillRect(entity.x - entity.radius, entity.y - entity.radius * 0.4, entity.radius * 2, entity.radius * 0.8);
    } else if (morph === 3) {
      ctx.beginPath();
      ctx.moveTo(entity.x - entity.radius * 0.7, entity.y - entity.radius * 0.9);
      ctx.lineTo(entity.x - entity.radius * 0.2, entity.y - entity.radius * 0.3);
      ctx.lineTo(entity.x - entity.radius * 0.9, entity.y - entity.radius * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(entity.x + entity.radius * 0.7, entity.y - entity.radius * 0.9);
      ctx.lineTo(entity.x + entity.radius * 0.2, entity.y - entity.radius * 0.3);
      ctx.lineTo(entity.x + entity.radius * 0.9, entity.y - entity.radius * 0.2);
      ctx.closePath();
      ctx.fill();
    }
  }
  // 眼睛点只在无贴图时绘制（贴图自带形象）
  if (!drawableReady(sprite)) {
    ctx.fillStyle = entity.boss ? "#f4c484" : "rgba(242, 220, 174, .7)";
    ctx.beginPath();
    ctx.arc(entity.x - entity.radius * 0.28, entity.y - entity.radius * 0.3, entity.boss ? 6 : 4, 0, Math.PI * 2);
    ctx.fill();
  }
  if (entity.boss) {
    const ringR = sprH / 2; // 0.4.5 状态圈随全身贴图尺寸
    ctx.strokeStyle = "rgba(241, 109, 102, .65)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(entity.x, entity.y, ringR + 8, 0, Math.PI * 2);
    ctx.stroke();
    if (entity.phase >= 2) {
      ctx.strokeStyle = "rgba(255, 180, 90, .8)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(entity.x, entity.y, ringR + 14, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // 0.3.4 攻击前摇：红色蓄力环随前摇收拢，收拢到底即出手；玩家可据此走位躲开（落空）。
  if (entity.windup > 0 && entity.windupTotal > 0) {
    const ratio = clamp(entity.windup / entity.windupTotal, 0, 1);
    const ringR = sprH / 2;
    ctx.strokeStyle = `rgba(241, 109, 102, ${0.4 + (1 - ratio) * 0.5})`;
    ctx.lineWidth = 2 + (1 - ratio) * 2;
    ctx.beginPath();
    ctx.arc(entity.x, entity.y, ringR + 10 + ratio * 26, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 0.8.40 深渊化怪：紫色光环标识（deepTuned 由 buildAbyssMap 标记），一眼区分深层强化变体。
  if (entity.deepTuned) {
    ctx.strokeStyle = "rgba(168, 140, 227, .75)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 3]);
    ctx.beginPath();
    ctx.arc(entity.x, entity.y, (sprH || entity.radius * 2) / 2 + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // 召唤物（骨卫）：青色虚线环标识友军，避免误认为可攻击怪物。
  if (entity.friendly) {
    ctx.strokeStyle = "rgba(98, 213, 198, .6)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(entity.x, entity.y, entity.radius + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // 0.3.3 怪物命中玩家的瞬间：朝玩家方向闪一道红色挥击弧（纯视觉反馈，不改变伤害结算）。
  if (entity.attackFlash > 0) {
    const angle = Math.atan2(state.player.y - entity.y, state.player.x - entity.x);
    ctx.strokeStyle = "rgba(241, 109, 102, .85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(entity.x, entity.y, sprH / 2 + 7, angle - 0.45, angle + 0.45);
    ctx.stroke();
  }
  ctx.restore();
}

// 0.4.5 全身立绘高度（融合自美术线）：怪物随体型放大，首领显著更大；铭牌 / 状态圈 / 飘字共用。
export function spriteHeight(entity) {
  if (entity.npc) return entity.radius * 1.6;
  if (entity.boss) return clamp(entity.radius * 2.8, 110, 210);
  return clamp(entity.radius * 4.2, 54, 110);
}

// 铭牌几何常量：名字 / 血量 / 血条三行共用一套纵向偏移，被 drawNameplate 与
// 飘字避让（textAt 的 nameplateTop）共同引用，避免两处各写一份数字后走偏。
const NAMEPLATE_HEIGHT = 31;
// 铭牌宽度：drawNameplate 与视野裁剪共用，避免两处数字走偏。
const NAMEPLATE_WIDTH = { normal: 118, boss: 160 };

export function nameplateTop(entity) {
  // 0.4.7 语义（美术线）：名牌锚定贴图头顶上方（脚底 y - 贴图高 - 间距），不再压进身体；
  // 融入 0.4.2 阶梯避让体系后，drawWorld 仍可在 nameplateTop 基础上整牌上移。
  const footY = entity.y + entity.radius * (entity.boss ? 0.9 : 0.55);
  return footY - spriteHeight(entity) - (entity.boss ? 44 : 36);
}

// 飘字基线：伤害数字、落空等世界内文字一律画在铭牌**上方**，
// 否则 fillText 会在铭牌之后绘制，直接把名字与血条盖掉。
export function floatYAboveNameplate(entity, offset = 4) {
  return nameplateTop(entity) - offset;
}

// 玩家铭牌：玩家不是 state.entities 成员（单独绘制），但同样需要「往上抬 + 飘字避让」。
// 0.4.5 起玩家为全身立绘精灵（高 112、脚底基准 y+24，见 drawPlayer），铭牌锚定贴图头顶。
const PLAYER_SPRITE_HEIGHT = 112;
const PLAYER_FOOT_OFFSET = 24;
const PLAYER_NAMEPLATE_HEIGHT = 24;
const PLAYER_NAMEPLATE_WIDTH = 88;

export function playerNameplateTop() {
  return state.player.y + PLAYER_FOOT_OFFSET - PLAYER_SPRITE_HEIGHT - 8 - PLAYER_NAMEPLATE_HEIGHT;
}

export function floatYAbovePlayer(offset = 6) {
  return playerNameplateTop() - offset;
}

// 0.10.34：名牌离屏缓存。
// 画像显示 4× CPU 下 drawNameplate 自耗时 531.9ms（7.9s 采样），其中大量是每帧重复
// 排版/描边同一块名字与血条。名字、精英词缀、等级在实体生命周期内基本不变，
// 血条只在受伤/回血时变化；因此按「实体 + 显示签名」缓存成小画布，平时只 drawImage。
// 签名含血量整数、阶段、破甲剩余秒与 dpr：数值一变才重画，避免血条长期不更新。
const NAMEPLATE_PAD_TOP = 14;
const NAMEPLATE_PAD_BOTTOM = 18;
const NAMEPLATE_TOTAL_HEIGHT = NAMEPLATE_HEIGHT + NAMEPLATE_PAD_TOP + NAMEPLATE_PAD_BOTTOM;
const nameplateCache = new WeakMap();
let playerNameplateCache = null;

function nameplateSignature(entity) {
  return [
    entity.level,
    entity.name,
    entity.npc ? 1 : 0,
    entity.boss ? 1 : 0,
    entity.phase,
    entity.elite?.title || "",
    entity.elite?.exclusive ? 1 : 0,
    (entity.elite?.affixes || []).join(","),
    Math.ceil(entity.hp),
    entity.maxHp,
    Math.ceil(Number(entity.armorBreakTimer) || 0),
    dpr
  ].join("|");
}

function paintNameplate(target, entity, width, top) {
  const left = 0;
  const center = width / 2;
  target.fillStyle = "rgba(9, 16, 19, .82)";
  roundedRect(target, left, top, width, NAMEPLATE_HEIGHT, 3);
  target.fill();
  // 0.8.13 精英：金色描边 + 名字金色 + 上方词缀名（接战前就能读到，满足 04 分卷的「可读提示」）。
  if (entity.elite) {
    target.strokeStyle = "#e7b36b";
    target.lineWidth = 1;
    roundedRect(target, left + 0.5, top + 0.5, width - 1, NAMEPLATE_HEIGHT - 1, 3);
    target.stroke();
  }
  target.fillStyle = entity.elite ? "#f0d29a" : entity.npc ? "#eef4ef" : entity.boss ? "#f3b1a8" : "#c7d2cb";
  target.font = `${entity.boss || entity.npc ? 11 : 9}px sans-serif`;
  target.textAlign = "center";
  // 0.8.80：专属精英把唯一称号放等级行，基础怪名留给目标栏 / tooltip；这样 118px 名牌不压缩。
  const displayName = entity.elite?.title || entity.name;
  // 专属精英的称号与普通怪名都可能接近 118px 名牌宽度；maxWidth 让 Canvas 自动横向压缩，
  // 不截断名字，也不会压出名牌外。
  target.fillText(
    `Lv.${entity.level} ${entity.elite ? "◆ " : ""}${displayName}${entity.npc ? " · 玩家" : ""}${entity.boss ? ` · P${entity.phase}` : ""}`,
    center,
    top + 11,
    width - 8
  );
  if (entity.elite) {
    // 0.8.80：词缀行只放「专属 + 词缀」；称号已经在等级行，避免重复导致两行都过长。
    const label = [entity.elite.exclusive ? "专属" : null, ...(entity.elite.affixes || []).map((id) => ELITE_AFFIXES[id]?.name)]
      .filter(Boolean)
      .join(" · ");
    if (label) {
      target.fillStyle = "#e7b36b";
      target.font = "9px sans-serif";
      target.fillText(label, center, top - 4, width + 30);
    }
  }
  target.fillStyle = "#8d9ca0";
  target.font = "8px sans-serif";
  target.fillText(`${Math.ceil(entity.hp)} / ${entity.maxHp}`, center, top + 21);
  target.fillStyle = "#0c1518";
  target.fillRect(left + 7, top + 25, width - 14, 4);
  target.fillStyle = entity.boss ? "#f16d66" : "#8fc7a2";
  target.fillRect(left + 7, top + 25, (width - 14) * clamp(entity.hp / entity.maxHp, 0, 1), 4);
  // 0.4.2 破甲可视化：目标仍处于破甲窗口时，铭牌下方给出图标与剩余秒数。
  if ((Number(entity.armorBreakTimer) || 0) > 0) {
    target.fillStyle = "#e7b36b";
    target.font = "9px sans-serif";
    target.textAlign = "center";
    target.fillText(`⚔ 破甲 -15% · ${Math.ceil(entity.armorBreakTimer)}s`, center, top + NAMEPLATE_HEIGHT + 10);
  }
  target.textAlign = "start";
}

function getNameplateCanvas(entity, width) {
  const signature = nameplateSignature(entity);
  const hit = nameplateCache.get(entity);
  if (hit && hit.signature === signature && hit.width === width) return hit;
  const scale = Math.min(2, Math.max(1, dpr || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(NAMEPLATE_TOTAL_HEIGHT * scale);
  const target = canvas.getContext("2d");
  target.scale(scale, scale);
  target.translate(0, NAMEPLATE_PAD_TOP);
  paintNameplate(target, entity, width, 0);
  const entry = { canvas, width, signature, totalHeight: NAMEPLATE_TOTAL_HEIGHT };
  nameplateCache.set(entity, entry);
  return entry;
}

export function drawNameplate(entity, topOverride) {
  const width = entity.boss ? NAMEPLATE_WIDTH.boss : NAMEPLATE_WIDTH.normal;
  const top = topOverride ?? nameplateTop(entity);
  const entry = getNameplateCanvas(entity, width);
  // 缓存画布含顶部词缀/底部破甲留白，绘制时把原点抬回 top-PAD_TOP。
  ctx.drawImage(entry.canvas, entity.x - width / 2, top - NAMEPLATE_PAD_TOP, width, entry.totalHeight);
}

export function drawMonsterTooltip(view, viewWidth, viewHeight) {
  const entity = state.entities.find((entry) => entry.id === state.hoveredEntityId && entry.alive);
  if (!entity) return;
  const profile = monsterProfile(entity, activeMap());
  const width = 244;
  // 0.6.0 P0：非普通形态多一行「形态：xxx」，面板相应加高，避免与技能列表重叠。
  const hasShape = entity.abilities?.attack && entity.abilities.attack !== "normal" && ATTACK_SHAPES[entity.abilities.attack];
  const height = (entity.boss ? 112 : 104) + (hasShape ? 14 : 0);
  const skillTop = (y) => (hasShape ? y + 14 : y);
  const x = clamp(entity.x + entity.radius + 18, view.x + 12, view.x + viewWidth - width - 12);
  const y = clamp(entity.y - entity.radius - 18, view.y + 12, view.y + viewHeight - height - 12);
  ctx.save();
  ctx.fillStyle = "rgba(8, 16, 20, .96)";
  ctx.strokeStyle = entity.boss ? "rgba(241, 109, 102, .55)" : "rgba(98, 213, 198, .42)";
  ctx.lineWidth = 1;
  roundedRect(ctx, x, y, width, height, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = entity.boss ? "#f3b1a8" : "#eef3f4";
  ctx.font = "600 11px sans-serif";
  const displayName = entity.elite?.title ? `${entity.elite.title}·${entity.name}` : entity.name;
  ctx.fillText(`Lv.${entity.level} ${displayName}${entity.boss ? " · 区域首领" : ""}`, x + 11, y + 17);
  ctx.fillStyle = "#e7b36b";
  ctx.font = "9px sans-serif";
  ctx.fillText(`生命 ${Math.ceil(entity.hp)}/${entity.maxHp} · 攻击 ${entity.attack} · 防御 ${entity.defense}`, x + 11, y + 33);
  ctx.fillStyle = "#9fadaf";
  ctx.fillText(profile.intro, x + 11, y + 49, width - 22);
  // 0.6.0 P0：显示该怪的攻击形态（多段 / 蓄力重击 / 远程投掷 / 冲锋 / 横扫 / 拖拽），
  // 玩家在开打前就能预判节奏与站位要求——这正是「56 种怪行为不同」的可读入口。
  ctx.fillStyle = "#e7b36b";
  ctx.fillText(hasShape ? `形态：${ATTACK_SHAPES[entity.abilities.attack].label}` : "", x + 11, y + 63);
  ctx.fillStyle = "#62d5c6";
  ctx.fillText("技能", x + 11, skillTop(y + 67));
  ctx.fillStyle = "#c7d2cb";
  profile.skills.forEach((skill, index) => ctx.fillText(`· ${skill}`, x + 11, skillTop(y + 83) + index * 14));
  ctx.restore();
}

// 0.4.3 品质光柱（P1-5）：掉落按品质显示不同高度的光柱，紫 / 橙带缓慢脉动，
// 玩家在远处即可判断是否值得绕路（docs/03「高品质装备有地面表现」的核心承诺）。
const QUALITY_BEAM = { white: 24, blue: 32, purple: 44, orange: 58 };

export function drawDrop(drop) {
  const beamHeight = QUALITY_BEAM[drop.quality] || 24;
  const premium = drop.quality === "purple" || drop.quality === "orange";
  const pulse = premium ? 0.72 + Math.sin(Date.now() / (drop.quality === "orange" ? 260 : 380)) * 0.2 : 0.66;
  ctx.save();
  ctx.translate(drop.x, drop.y);
  // 0.4.4 品质光柱（白/蓝/紫/橙四档高度与脉动，docs/03 品质地面表现的核心）+
  // 0.4.8 金色光束贴图叠加（美术线，未就绪时静默跳过、品质光柱仍然独立成立）。
  const gradient = ctx.createLinearGradient(0, -beamHeight, 0, 0);
  gradient.addColorStop(0, "rgba(0,0,0,0)");
  gradient.addColorStop(0.55, drop.color + "55");
  gradient.addColorStop(1, drop.color + (premium ? "bb" : "88"));
  ctx.fillStyle = gradient;
  ctx.fillRect(drop.quality === "orange" ? -7 : -5, -beamHeight, drop.quality === "orange" ? 14 : 10, beamHeight);
  const beam = loadSprite("fx-beam", "assets/fx-beam.webp");
  if (spriteReady(beam)) {
    ctx.globalAlpha = 0.4;
    ctx.drawImage(beam, -30, -98, 60, 98);
    ctx.globalAlpha = 1;
  }
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = drop.color;
  ctx.globalAlpha = 0.9 * pulse + 0.1;
  ctx.fillRect(-6, -6, 12, 12);
  ctx.globalAlpha = 0.28;
  ctx.fillRect(-11, -11, 22, 22);
  ctx.restore();
}
export function drawSkillRangePreview() {
  const index = state.player.previewSkill;
  if (!Number.isInteger(index)) return;
  const skill = activeHero().skills[index];
  if (!skill?.area) return;
  const hero = activeHero();
  ctx.save();
  ctx.fillStyle = `${hero.color}22`;
  ctx.strokeStyle = hero.color;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.arc(state.player.x, state.player.y, skill.area, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = hero.color;
  ctx.font = "11px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${skill.name} · ${skill.areaLabel}`, state.player.x, state.player.y + skill.area + 16);
  ctx.restore();
}

// 0.6.0 P1：玩家当前动作帧（纯函数，可单测）。优先级：死亡 > 受击 > 施法 > 普攻 > 移动 > 待机。
export function playerSpriteAction(player = state.player) {
  // hp 缺失（或未初始化）不视为死亡：只有明确 hp <= 0 才用 death 帧，避免新档首帧误判。
  if (typeof player.hp === "number" && player.hp <= 0) return "death";
  // 0.8.26 新增主角四动作帧（纯函数判定，缺图会自动回退到无后缀静态立绘）：
  // victory 击败 Boss 后 3 秒庆祝；guard 受击瞬间的防御姿态；run 持续移动超过 0.7 秒；
  // lowhp 血量 ≤25% 且静止时的重伤虚弱。
  if ((player.victoryTimer || 0) > 0) return "victory";
  if ((player.hitFlash || 0) > 0) return "hit";
  if ((player.castTimer || 0) > 0) return "cast";
  if ((player.attackTimer || 0) > 0) return "attack";
  if ((player.guardTimer || 0) > 0) return "guard";
  if (player.moving) return (player.runTimer || 0) > 0.7 ? "run" : "walk";
  if (player.maxHp > 0 && typeof player.hp === "number" && player.hp / player.maxHp <= 0.25) return "lowhp";
  return "idle";
}

// 0.4.5 玩家移动检测（供行走浮动动画使用）：比较前后帧坐标。
let lastPlayerX = 0;
let lastPlayerY = 0;

// 0.8.43：把普攻射程画出来。此前只有一条极细的挥砍弧，玩家在怪堆里根本判断不出
// “看着贴脸但还差 300 距离”。锁定目标时圈变实，超出射程时圈与连线转红。
export function drawAttackRange() {
  if (!state) return;
  const hero = activeHero();
  const range = hero?.range;
  if (!range) return;
  const target = state.entities.find((entity) => entity.id === state.player.targetId && entity.alive);
  const dist = target ? distance(state.player, target) : null;
  const inRange = Boolean(target && dist <= range);
  ctx.save();
  ctx.globalAlpha = target ? (inRange ? 0.16 : 0.1) : 0.05;
  ctx.fillStyle = inRange ? "#62d5c6" : "#c8553d";
  ctx.beginPath();
  ctx.arc(state.player.x, state.player.y, range, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = target ? (inRange ? 0.75 : 0.55) : 0.2;
  ctx.strokeStyle = inRange ? "#62d5c6" : "#d96b52";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.arc(state.player.x, state.player.y, range, 0, Math.PI * 2);
  ctx.stroke();
  if (target && !inRange) {
    // 超出射程：从角色到目标画一条红色虚线，明确“还差这一段”。
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = "#d96b52";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(state.player.x, state.player.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawPlayer() {
  const hero = activeHero();
  // 0.4.5 玩家全身立绘精灵：player-full-{class}.webp（透明抠图），程序化动作动画——
  // 攻击前倾（attackTimer 期间）/ 移动浮动 / 待机呼吸。
  // 融合说明：美术线原把血条铭牌画在这里，现改由 drawPlayerNameplate 在 drawWorld
  // 最上层统一绘制（0.4.1 可读性重构），铭牌锚定贴图头顶（playerNameplateTop）。
  ctx.save();
  ctx.globalAlpha = state.player.invulnerable > 0 && Math.floor(state.player.invulnerable * 8) % 2 === 0 ? 0.45 : 1;
  // 0.6.0 P1 玩家六动作帧：player-full-{class}-{action}.webp（idle/walk/attack/cast/hit/death），
  // 缺失动作回退到无后缀静态立绘。cast 只在技能前摇的短窗口出现，death 在复活无敌期间。
  // 0.8.26 奔跑计时：用当帧 moving 标记累计（约 1/60 秒一帧），连续移动 0.7 秒以上切 run 帧。
  if (state.player.moving) state.player.runTimer = (state.player.runTimer || 0) + 1 / 60;
  else state.player.runTimer = 0;
  const playerAction = playerSpriteAction();
  const actionSprite = loadSprite(
    `player-full-${state.classId}-${playerAction}`,
    `assets/player-full-${state.classId}-${playerAction}.webp`
  );
  const playerSprite = spriteReady(actionSprite)
    ? actionSprite
    : loadSprite(`player-full-${state.classId}`, `assets/player-full-${state.classId}.webp`);
  const pT = Date.now() / 1000;
  const pH = PLAYER_SPRITE_HEIGHT;
  const moving = Math.abs(state.player.x - lastPlayerX) + Math.abs(state.player.y - lastPlayerY) > 0.4;
  lastPlayerX = state.player.x;
  lastPlayerY = state.player.y;
  if (spriteReady(playerSprite)) {
    const pW = (pH * playerSprite.width) / playerSprite.height;
    const footY = state.player.y + PLAYER_FOOT_OFFSET;
    let rot = 0;
    let dx = 0;
    let dy = 0;
    if (state.player.attackTimer > 0 && hero.cooldown > 0) {
      const r = clamp(state.player.attackTimer / hero.cooldown, 0, 1); // 前倾+前冲
      rot = r * 0.16;
      dx = r * 5;
      // 0.4.5 攻击挥击刀光：金色弧线随前倾闪现，增加传奇页游挥砍感
      const target = state.entities.find((e) => e.id === state.player.targetId && e.alive);
      const ang = target ? Math.atan2(target.y - state.player.y, target.x - state.player.x) : 0;
      ctx.save();
      ctx.translate(state.player.x + dx, state.player.y - 6);
      ctx.rotate(ang);
      ctx.globalAlpha = r;
      ctx.strokeStyle = "#f5d78a";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, 42, -0.85, 0.85);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 235, 180, .5)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 50, -0.6, 0.6);
      ctx.stroke();
      ctx.restore();
    }
    dy += Math.sin(pT * (moving ? 11 : 3.4)) * (moving ? 3 : 1.6); // 移动浮动 vs 待机呼吸
    ctx.save();
    ctx.translate(state.player.x + dx, footY + dy);
    ctx.rotate(rot);
    ctx.drawImage(playerSprite, -pW / 2, -pH, pW, pH);
    ctx.restore();
  } else {
    // 贴图未就绪时的几何兜底（美术线语义保留）。
    ctx.fillStyle = hero.color;
    ctx.beginPath();
    ctx.arc(state.player.x, state.player.y, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#102027";
    ctx.beginPath();
    ctx.arc(state.player.x + 6, state.player.y - 5, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (state.player.poison > 0) {
    ctx.fillStyle = `rgba(168, 140, 227, ${0.3 + state.player.poison * 0.12})`;
    ctx.beginPath();
    ctx.arc(state.player.x, state.player.y + 24, 30, 0, Math.PI * 2);
    ctx.fill();
  }
  if (state.player.charge >= 100) {
    ctx.strokeStyle = "#e7b36b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(state.player.x, state.player.y + 24, 34, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// 玩家铭牌与怪物铭牌一样收到场景最上层绘制（drawWorld 调用），
// 避免伤害飘字、连击光环等后画内容盖住生命条。
function paintPlayerNameplate(target, top) {
  const width = PLAYER_NAMEPLATE_WIDTH;
  const left = 0;
  const center = width / 2;
  target.fillStyle = "rgba(8, 15, 18, .82)";
  roundedRect(target, left, top, width, PLAYER_NAMEPLATE_HEIGHT, 3);
  target.fill();
  target.fillStyle = "#eef3f4";
  target.font = "10px sans-serif";
  target.textAlign = "center";
  target.fillText(`Lv.${state.player.level} 灰烬旅人`, center, top + 10);
  target.fillStyle = "#0c1518";
  target.fillRect(left + 6, top + 15, 76, 5);
  target.fillStyle = "#f16d66";
  target.fillRect(left + 6, top + 15, 76 * clamp(state.player.hp / playerMaxHp(), 0, 1), 5);
  target.textAlign = "start";
}

function getPlayerNameplateCanvas() {
  const maxHp = playerMaxHp();
  const signature = `${state.player.level}|${Math.ceil(state.player.hp)}|${maxHp}|${dpr}`;
  if (playerNameplateCache && playerNameplateCache.signature === signature) return playerNameplateCache;
  const scale = Math.min(2, Math.max(1, dpr || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(PLAYER_NAMEPLATE_WIDTH * scale);
  canvas.height = Math.ceil(PLAYER_NAMEPLATE_HEIGHT * scale);
  const target = canvas.getContext("2d");
  target.scale(scale, scale);
  paintPlayerNameplate(target, 0);
  playerNameplateCache = { canvas, signature };
  return playerNameplateCache;
}

export function drawPlayerNameplate(topOverride) {
  const top = topOverride ?? playerNameplateTop();
  const entry = getPlayerNameplateCanvas();
  ctx.save();
  ctx.globalAlpha = state.player.invulnerable > 0 && Math.floor(state.player.invulnerable * 8) % 2 === 0 ? 0.45 : 1;
  ctx.drawImage(entry.canvas, state.player.x - PLAYER_NAMEPLATE_WIDTH / 2, top, PLAYER_NAMEPLATE_WIDTH, PLAYER_NAMEPLATE_HEIGHT);
  ctx.restore();
}
export function drawParticle(particle) {
  ctx.save();
  ctx.globalAlpha = clamp(particle.life * 2, 0, 1);
  ctx.fillStyle = particle.color;
  ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
  ctx.restore();
}
export function drawText(text, view = null, viewWidth = 0) {
  ctx.save();
  ctx.globalAlpha = clamp(text.life * 2, 0, 1);
  ctx.fillStyle = text.color;
  ctx.font = `700 ${text.size}px sans-serif`;
  ctx.textAlign = "center";
  // 0.4.2 飘字视口裁剪：上浮（vy -26）与贴边出生的飘字会被画布裁掉，绘制位置内缩到可视区。
  const x = view ? clamp(text.x, view.x + 24, view.x + viewWidth - 24) : text.x;
  const y = view ? Math.max(text.y, view.y + 16) : text.y;
  ctx.fillText(text.message, x, y);
  ctx.restore();
}

// HUD 写入缓存：内容未变化时跳过 DOM 写入，避免每帧重建（WeakMap 随元素一起回收）。
const textCache = new WeakMap();
const htmlCache = new WeakMap();
const styleCache = new WeakMap();
const classCache = new WeakMap();

function setText(element, text) {
  const value = String(text);
  if (textCache.get(element) === value) return;
  textCache.set(element, value);
  element.textContent = value;
}

function setHtml(element, html) {
  if (htmlCache.get(element) === html) return;
  htmlCache.set(element, html);
  element.innerHTML = html;
}

function setStyle(element, property, value) {
  const cache = styleCache.get(element) || {};
  if (cache[property] === value) return;
  cache[property] = value;
  styleCache.set(element, cache);
  element.style[property] = value;
}

function setClass(element, name, enabled) {
  const cache = classCache.get(element) || {};
  if (cache[name] === enabled) return;
  cache[name] = enabled;
  classCache.set(element, cache);
  element.classList.toggle(name, enabled);
}

function setClassName(element, className) {
  const cache = classCache.get(element) || {};
  if (cache.__className === className) return;
  cache.__className = className;
  classCache.set(element, cache);
  element.className = className;
}

export function renderTarget() {
  const target = state?.entities.find((entity) => entity.id === state.player.targetId && entity.alive);
  const range = activeHero().range;
  const dist = target ? Math.round(distance(state.player, target)) : null;
  // 0.8.67：深层清层后场上已没有敌怪，目标栏若继续写“未锁定目标 / 靠近怪物后按 X 攻击”，
  // 会把“本层已通关、按 T 深入”的下一步藏起来。这里优先切成清层态提示。
  const map = activeMap();
  const abyssCleared = Boolean(map?.abyssFloor) && mapProgress().completed;
  const nextFloor = abyssCleared ? Number(map.abyssFloor) + 1 : null;
  // 0.8.43：目标栏补“距离 / 是否在射程内”。此前只显示血条，玩家看不出为什么按 X 不掉血。
  const autoApproach = Boolean(target && state.player.autoAttackId === target.id);
  if (
    state &&
    !panelChanged(
      $("targetText"),
      `${state.player.targetId}|${target ? Math.ceil(target.hp) : 0}|${dist}|${autoApproach ? 1 : 0}|${abyssCleared ? nextFloor : 0}`
    )
  )
    return;
  const targetName = target?.elite?.title ? `${target.elite.title}·${target.name}` : target?.name;
  setText($("targetText"), abyssCleared ? "本层已通关" : target ? targetName : "未锁定目标");
  if (abyssCleared) {
    setText($("targetHint"), `按 T 深入第 ${nextFloor} 层`);
    setStyle($("targetHint"), "color", "var(--teal)");
  } else if (target) {
    const inRange = dist <= range;
    setText(
      $("targetHint"),
      `${Math.max(0, Math.round(target.hp))}/${target.maxHp} · 距 ${dist} · ${inRange ? "射程内" : `超射程 ${range}`}${autoApproach && !inRange ? " · 自动接近中" : ""}`
    );
    setStyle($("targetHint"), "color", inRange ? "var(--muted)" : "#e08a72");
  } else {
    setText($("targetHint"), "靠近怪物后按 X 攻击");
    setStyle($("targetHint"), "color", "var(--muted)");
  }
}
export function renderLog() {
  const last = state.logs[state.logs.length - 1];
  if (!panelChanged($("eventLog"), `${state.logs.length}|${last?.message}`)) return;
  setHtml(
    $("eventLog"),
    state.logs
      .slice()
      .reverse()
      .map((entry) => `<div class="event-entry ${entry.type}">${entry.message}</div>`)
      .join("")
  );
}

export function renderStatusIcons() {
  if (!state?.player) return;
  const player = state.player;
  const poison = Math.max(0, Number(player.poison) || 0);
  const slow = Math.max(0, Number(player.slowTimer) || 0);
  const stun = Math.max(0, Number(player.stunTimer) || 0);
  const blind = Math.max(0, Number(player.blindTimer) || 0);
  const hasPlayerStatus = poison > 0 || slow > 0 || stun > 0 || blind > 0;

  const toggle = (id, active, count = "") => {
    const el = $(id);
    if (!el) return;
    el.classList.toggle("hidden", !active);
    if (active && count) setText($(`${id}Count`), count);
  };

  toggle("statusPoison", poison > 0, poison > 0 ? `×${poison}` : "");
  // 秒数向上取整，和破甲铭牌文字保持同一口径；0.1 秒内立即隐藏。
  toggle("statusSlow", slow > 0, slow > 0 ? `${Math.ceil(slow)}s` : "");
  toggle("statusStun", stun > 0);
  toggle("statusBlind", blind > 0, blind > 0 ? `${Math.ceil(blind)}s` : "");
  $("playerStatusStrip")?.classList.toggle("hidden", !hasPlayerStatus);

  // 破甲挂在当前目标身上，不是玩家自身状态；目标切走后立即收起。
  const target = state.entities?.find((entity) => entity.id === player.targetId && entity.alive);
  const armorBreak = Math.max(0, Number(target?.armorBreakTimer) || 0);
  $("targetStatus")?.classList.toggle("hidden", armorBreak <= 0);
  if (armorBreak > 0) setText($("statusArmorBreakCount"), `${Math.ceil(armorBreak)}s`);
}

export function renderPlayer() {
  const hero = activeHero();
  const maxResource = hero.resource;
  // 战力汇总：装备按「有效战力」计入（含强化 +15 与攻击词缀收益，docs/03），
  // 使 HUD 数值能反映强化与词缀的实际提升，而非只显示基础 power。
  const equippedPower = Object.values(state.player.equipment).reduce((sum, item) => sum + (item ? effectiveItemPower(item) : 0), 0);
  const power = hero.attack + state.player.level * 4 + equippedPower + hero.defense * 2;
  // 0.3.8 三围展示：此前玩家重铸出「防御」词缀后完全看不到收益（面板只有综合战力）。
  // - 攻击与 computeDamage 的 base 公式一致（装备战力 ×0.9），不是简单相加；
  // - 生命取 playerMaxHp()（含部位基础加成与生命词缀）；
  // - 防御取 playerDefense()（职业基础 + 防御词缀），与承伤结算同源。
  const attackStat = Math.round(hero.attack + state.player.level * 4 + equippedPower * 0.9 + setBonuses().attack);
  const hpMax = playerMaxHp();
  const hpNow = Math.max(0, Math.min(hpMax, Math.ceil(state.player.hp)));
  const defenseStat = playerDefense();
  const signature = [
    state.classId,
    power,
    attackStat,
    hpNow,
    hpMax,
    defenseStat,
    Math.ceil(state.player.resource),
    state.player.exp,
    state.player.nextExp,
    state.player.gold,
    state.player.marks,
    state.player.potion,
    // 0.8.31：技能点与技能等级进入签名，否则升级加点后按钮 Lv 与角标不刷新。
    state.player.skillPoints || 0,
    (state.player.skillLevels || []).join(","),
    state.quest.kills,
    state.quest.bossDefeated
  ].join("|");
  if (!panelChanged($("powerText"), signature)) return;
  const avatar = $("avatar");
  // 0.4.8 头像改用职业头像贴图（0.4.4 已生成 player-{class}.webp，此前一直显示文字字形）
  avatar.innerHTML = `<img class="avatar-img" src="assets/player-${state.classId}.webp" alt="">`;
  setText($("className"), hero.name);
  setText($("playerName"), `${hero.name} · 灰烬旅人`);
  setText($("powerText"), formatNumber(power));
  // 0.8.51：显示“当前 / 最大”，并让血条随受伤实时缩短；低于 25% 变亮红。
  setText($("hpStat"), `${formatNumber(hpNow)} / ${formatNumber(hpMax)}`);
  setStyle($("hpBar"), "width", `${hpMax > 0 ? clamp((hpNow / hpMax) * 100, 0, 100) : 0}%`);
  setClass($("hpBar"), "low", hpMax > 0 && hpNow / hpMax <= 0.25);
  setText($("attackStat"), formatNumber(attackStat));
  setText($("defenseStat"), formatNumber(defenseStat));
  setText($("actionResourceName"), hero.resourceName);
  setText($("actionResourceText"), `${Math.ceil(state.player.resource)} / ${maxResource}`);
  setStyle($("actionResourceBar"), "width", `${clamp((state.player.resource / maxResource) * 100, 0, 100)}%`);
  // 0.3.2：经验条真实可升，副标题同时显示本关等级上限，避免玩家误以为「打怪永远不升级」。
  // 上限 = 主线曲线等级 + 1（终局封顶 41），与 main.js 的 currentLevelCap 保持一致。
  const clearedMaps = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
  const levelCap = Math.min(41, campaignGrowth(clearedMaps).level + 1);
  setText($("expLabel"), `升级进度 · 本关最高 Lv.${levelCap}`);
  setText($("expText"), `${state.player.exp} / ${state.player.nextExp}`);
  setStyle($("expBar"), "width", `${clamp((state.player.exp / state.player.nextExp) * 100, 0, 100)}%`);
  setText($("potionKey"), keyLabel("potion"));
  // 0.4.8 金币/首领印记前加货币美术图标
  setHtml($("goldText"), `<img class="currency-ico" src="assets/currency-gold.webp" alt=""> ${formatNumber(state.player.gold)}`);
  // 0.8.16：去掉「/ 800」分母——全工程已无任何消费 800 印记的门槛，通关后段显示
  // 「2189 / 800」属误导；口径与金币一致，只显示持有量。
  setHtml($("markText"), `<img class="currency-ico" src="assets/currency-mark.webp" alt=""> ${state.player.marks}`);
  setText($("potionCount"), state.player.potion);
  // 战斗统计与罪恶值：PK 状态一眼可见（红名用红色胶囊）。
  const cleared = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
  setText($("statsLine"), `击杀 ${formatNumber(state.player.totalKills || 0)} · 死亡 ${state.player.deaths || 0} · 通关 ${cleared}/100`);
  // 0.4.2 伤害估算（P1-7）：复用 computeDamage 对「本区中位防御怪」的普攻期望（方差取 1.0），
  // 让强化 / 重铸 / 换装的攻击收益直接可读；破甲期一并提供对照。
  const defenses = activeMap()
    .monsterTypes.map((type) => type.defense)
    .sort((a, b) => a - b);
  const medianDefense = defenses[Math.floor(defenses.length / 2)] ?? 0;
  const estimate = computeDamage({
    target: { defense: medianDefense, maxHp: 1, boss: false },
    hero,
    player: state.player,
    multiplier: 1,
    kind: "普通",
    random: () => 0.5
  });
  const brokenTarget = { defense: Math.round(medianDefense * 0.85), maxHp: 1, boss: false, armorBreakTimer: 1 };
  const brokenEstimate = computeDamage({
    target: brokenTarget,
    hero,
    player: state.player,
    multiplier: 1,
    kind: "普通",
    random: () => 0.5
  });
  setText($("damageEstimate"), `普攻期望(本区怪) ≈ ${formatNumber(estimate.damage)} · 破甲期 ≈ ${formatNumber(brokenEstimate.damage)}`);
  const sin = state.player.sin || 0;
  const sinEl = $("sinPill");
  if (sin > 0) {
    sinEl.classList.remove("hidden");
    setText(sinEl, sin >= PK_RULES.redNameThreshold ? `红名 · 罪恶 ${sin}` : `罪恶 ${sin}`);
    setClass(sinEl, "red", sin >= PK_RULES.redNameThreshold);
  } else sinEl.classList.add("hidden");
  const points = state.player.skillPoints || 0;
  $("skillBtn").classList.toggle("has-points", points > 0);
  setText($("skillPointBadge"), String(points));
  const questProgress = state.quest.completed ? 100 : (state.quest.kills / state.quest.need) * 70 + (state.quest.bossDefeated ? 30 : 0);
  setStyle($("questBar"), "width", `${questProgress}%`);
  setText($("questText"), `${state.quest.kills} / ${state.quest.need} 普通怪 · Boss ${state.quest.bossDefeated ? "已击败" : "未击败"}`);
  renderEndgameLine(clearedMaps);
  // 0.8.27 图鉴称号徽章：零数值收集反馈，集齐章节授予（见 endgame.bestiaryChapterProgress）。
  const progress = bestiaryChapterProgress(collectChapterGroups(), state.bestiary || {});
  const badge = $("bestiaryBadge");
  if (badge) {
    setClass(badge, "hidden", !progress.title);
    setText(badge, progress.title);
  }
}

// 0.6.0 P2 终局信息条：难度档 + 怪物图鉴完成度 + 当前套装进度。
export function renderEndgameLine(clearedMaps = 0) {
  const el = $("endgameLine");
  if (!el) return;
  const difficulty = resolveDifficulty(state.difficulty, clearedMaps);
  const stats = bestiaryStats(state.bestiary || {}, allMonsterNames());
  const counts = setCounts(state.player.equipment || {});
  const setEntries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  let setTextValue = "套装无";
  if (setEntries.length) {
    const [topKey, pieces] = setEntries[0];
    const next = nextSetTier(pieces);
    setTextValue = `${topKey} ${pieces} 件${next ? `（再 ${next.missing} 件 → ${next.tier} 件套）` : "（满套）"}`;
  }
  const signature = `${difficulty.id}|${stats.seen}|${stats.total}|${setTextValue}`;
  if (!panelChanged(el, signature)) return;
  setText(el, `难度 ${difficulty.label} · 图鉴 ${stats.seen}/${stats.total} · ${setTextValue}`);
}

export function objectiveView() {
  const map = activeMap();
  const rule = MAP_CLEAR_RULES[map.id];
  const progress = mapProgress();
  // 0.8.58：深层没有 next，不能复用主线“百图征途已通关”的终局文案。
  // 否则清完 F1 后目标卡不提示按 T，玩家会以为深层到此结束。
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  if (rule.abyss && abyssFloor && progress.completed)
    return {
      step: "步骤 3 / 3",
      title: `按 T 深入第 ${abyssFloor + 1} 层`,
      text:
        abyssFloor % 10 === 0
          ? `第 ${abyssFloor} 层里程碑已达成；本层怪物不再重生，按 T 继续深入。`
          : `第 ${abyssFloor} 层目标已完成；本层怪物不再重生，按 T 继续深入。`,
      complete: true
    };
  if (progress.completed && !rule.next)
    return { step: "全部完成", title: "百图征途已通关", text: "100 张地图与 100 名区域首领均已完成。", complete: true };
  if (progress.completed)
    return { step: "步骤 3 / 3", title: `前往${rule.exit}`, text: `走入金色出口，进入下一关 ${MAPS[rule.next].name}。`, complete: true };
  if (progress.kills < progress.need)
    return {
      step: "步骤 1 / 3",
      title: "清剿区域怪物",
      text: `击败 ${progress.need} 只普通怪物，当前 ${progress.kills}/${progress.need}。`,
      complete: false
    };
  // 0.8.50：新手在首领区被周围小怪围死是真实试玩里的高频死因。
  // 打完 8/8 后把“首领身边还有几只小怪”写进目标卡，提示先清小怪或用范围技能。
  const boss = state?.entities?.find((entity) => entity.boss && entity.alive);
  const adds = boss
    ? state.entities.filter((entity) => entity.alive && !entity.boss && !entity.friendly && !entity.npc && distance(entity, boss) < 260)
        .length
    : 0;
  const text = adds
    ? `普通怪清剿已完成。首领附近还有 ${adds} 只小怪，先清小怪或用范围技能再打首领。`
    : "普通怪清剿已完成，前往首领区域完成关卡。";
  return { step: "步骤 2 / 3", title: `击败 ${rule.boss}`, text, complete: false };
}

export function renderMapObjective() {
  const map = activeMap();
  const rule = MAP_CLEAR_RULES[map.id];
  const progress = mapProgress();
  const view = objectiveView();
  // 0.8.58：深层任务的标题/描述/第三项都必须走独立文案，不能把“最终结算”和
  // “击败玄烬帝尊”套到每一层。abyssFloor 同时兼容旧档里 map 自带层数的情况。
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  const isAbyss = Boolean(rule.abyss && abyssFloor);
  const signature = [
    map.id,
    progress.kills,
    progress.need,
    progress.bossDefeated,
    progress.completed,
    progress.rewardClaimed,
    view.step,
    view.text,
    abyssFloor
  ].join("|");
  if (!panelChanged($("mapObjective"), signature)) return;
  setClass($("mapObjective"), "complete", view.complete);
  setText($("mapObjectiveState"), view.step);
  setText($("mapObjectiveTitle"), view.title);
  setText($("mapObjectiveText"), map.threat ? `${view.text}（地图威胁：${map.threat.label}）` : view.text);
  // 三条勾选项拆成数组拼接，避免单行模板字符串超过 400 字符；输出 HTML 与拆分前一致。
  const killDone = progress.kills >= progress.need;
  const bossClass = progress.bossDefeated ? "done" : killDone ? "current" : "";
  const abyssNextLabel =
    abyssFloor % 10 === 0 && !progress.bossDefeated ? `击败回响后按 T 深入第 ${abyssFloor + 1} 层` : `按 T 深入第 ${abyssFloor + 1} 层`;
  const exitCheck = rule.next
    ? { cls: progress.completed ? "current" : "", mark: progress.completed ? "→" : "○", label: rule.exit }
    : isAbyss
      ? { cls: progress.completed ? "current" : "", mark: progress.completed ? "→" : "○", label: abyssNextLabel }
      : { cls: progress.completed ? "done" : "", mark: progress.completed ? "✓" : "○", label: "最终结算" };
  setHtml(
    $("mapObjectiveChecks"),
    [
      `<span class="${killDone ? "done" : "current"}">${killDone ? "✓" : "○"} 普通怪 ${progress.kills}/${progress.need}</span>`,
      `<span class="${bossClass}">${progress.bossDefeated ? "✓" : "○"} ${rule.boss}</span>`,
      `<span class="${exitCheck.cls}">${exitCheck.mark} ${exitCheck.label}</span>`
    ].join("")
  );
  setText($("questTitle"), `${map.story.beatTitle} · ${map.name}`);
  setText(
    $("questDescription"),
    isAbyss
      ? `${map.story.objective}；清剿 ${progress.need} 只普通怪并击破回响后，按 T 深入第 ${abyssFloor + 1} 层。`
      : rule.next
        ? `${map.story.objective}；完成清怪与首领目标后进入${MAPS[rule.next].name}。`
        : `${map.story.objective}；击败玄烬帝尊，结束第千次轮回。`
  );
  setText(
    $("questTag"),
    progress.completed
      ? isAbyss
        ? "本层已通关"
        : rule.next
          ? "出口已开启"
          : "已通关"
      : isAbyss && abyssFloor % 10 === 0
        ? "首领层"
        : "进行中"
  );
  setText(
    $("questReward"),
    isAbyss
      ? progress.completed
        ? "本层首通已记录 · 回响掉落已结算"
        : "深层奖励：回响掉落 · 层数越高品质越高"
      : progress.rewardClaimed
        ? "通关奖励已领取"
        : `通关奖励：${QUEST_REWARD.gold} 金币 · ${QUEST_REWARD.marks} 印记`
  );
}

export function renderMapHeader() {
  const map = activeMap();
  // 区域动态：首领刷新读秒直接取实体 respawn，避免状态副本与实体脱节
  const bossEntity = state.entities.find((entity) => entity.boss);
  const progress = mapProgress();
  // 0.8.58：深层地图不属于 MAP_ORDER，不能显示“100/100 通关”（深度 100 层也未必到）。
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  const signature = [
    map.id,
    bossEntity?.alive,
    bossEntity && !bossEntity.alive ? Math.ceil(bossEntity.respawn) : bossEntity?.phase || 1,
    progress.completed,
    progress.siteClaimed,
    progress.resourceClaimed,
    abyssFloor
  ].join("|");
  if (!panelChanged($("mapDynamics"), signature)) return;
  setText($("mapTitle"), `${map.name} · ${map.subtitle}`);
  setText($("mapLevelRange"), `推荐 Lv.${map.levelMin}-${map.levelMax}`);
  const dangerEl = $("mapDanger");
  setText(dangerEl, map.dangerLabel);
  setClassName(dangerEl, `pill ${map.danger === "safe" ? "safe" : map.danger === "danger" || map.danger === "desolate" ? "danger" : ""}`);
  const dynamics = [];
  if (abyssFloor && progress.completed)
    dynamics.push('<span class="world-event ready"><i class="gold"></i> 本层已通关 · 首领与怪物不再重生</span>');
  else if (bossEntity && !bossEntity.alive)
    dynamics.push(
      `<span class="world-event"><i></i> 首领已击破 · ${Math.ceil(bossEntity.respawn)}s 后${abyssFloor ? "回响重生" : "刷新"}</span>`
    );
  else dynamics.push(`<span class="world-event"><i></i> 首领在场 · 阶段 ${bossEntity?.phase || 1}</span>`);
  const rule = MAP_CLEAR_RULES[map.id];
  if (abyssFloor)
    dynamics.push(
      `<span class="world-event ${progress.completed ? "ready" : "locked"}"><i class="gold"></i> ${
        progress.completed ? "按 T 深入" : "本层进行中 · 完成目标后按 T 深入"
      }第 ${abyssFloor + 1} 层</span>`
    );
  else if (!rule.next && progress.completed)
    dynamics.push(`<span class="world-event ready"><i class="gold"></i> 100/100 通关 · 百图征途完成</span>`);
  else if (rule.next)
    dynamics.push(
      `<span class="world-event ${progress.completed ? "ready" : "locked"}"><i class="gold"></i> ${rule.exit}${progress.completed ? `已开启 · 前往 ${MAPS[rule.next].name}` : "未开启 · 完成清怪与首领目标"}</span>`
    );
  const restCount = (map.tacticalPoints || []).filter((point) => point.kind === "rest").length;
  const cache = (map.tacticalPoints || []).find((point) => point.kind === "resource");
  const site = (map.tacticalPoints || []).find((point) => point.kind === "site");
  if (site)
    dynamics.push(
      '<span class="world-event"><i class="gold"></i> ' + (progress.siteClaimed ? site.name + "已激活" : "F " + site.name) + "</span>"
    );
  const cacheHint =
    cache && progress.resourceClaimed ? "秘藏已搜空" : cache?.route === "branch" ? "可选支路 · F 搜寻秘藏补给箱" : "F 搜寻秘藏补给箱";
  dynamics.push(`<span class="world-event"><i class="gold"></i> ${restCount} 处篝火 · ${cacheHint}</span>`);
  if (map.routePlan) {
    const plan = map.routePlan;
    const routeText =
      plan.type === "fork" || plan.type === "radial"
        ? `主路 ${plan.mainLength} · 支路 ${plan.branchLength}`
        : `${plan.summary} · ${plan.mainLength}`;
    dynamics.push(`<span class="world-event route-plan"><i></i> ${routeText} · 首领入口缓冲 ${plan.bossEntryBuffer}px</span>`);
  }
  setHtml($("mapDynamics"), dynamics.join(""));
}

// 区域导航点击使用事件委托，只在模块加载时绑定一次，避免随列表重建反复绑定监听器。
$("regionList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-map-id]");
  if (!button) return;
  const map = activeMap();
  const id = button.dataset.mapId;
  if (id === map.id) return;
  const target = MAPS[id];
  const exit = map.exits.find((e) => e.target === id);
  if (!exit) {
    showToast(`${target.name} 不相邻，需要先走到相邻地图`);
    return;
  }
  if (isForwardExit(exit) && !mapProgress().completed) {
    const progress = mapProgress();
    const rule = MAP_CLEAR_RULES[map.id];
    showToast(`尚未通关：普通怪 ${progress.kills}/${progress.need}，${rule.boss}${progress.bossDefeated ? "已击败" : "未击败"}`);
    return;
  }
  showToast(`${target.name} 在场景边缘的发光出口处，请走到出口触发切换`);
});

export function renderRegion() {
  const map = activeMap();
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  // 0.8.58：深层不在 MAP_ORDER 里，idx=-1 会把“区域导航”算成第 0/100 关。
  // 这里改成只展示当前层、下一层与最深纪录，不再暴露主线 100 图的错误进度。
  if (abyssFloor) {
    const progress = mapProgress();
    const best = Math.max(abyssFloor, state.abyssBest || 0);
    const signature = ["abyss", abyssFloor, best, progress.kills, progress.need, progress.bossDefeated, progress.completed].join("|");
    if (!panelChanged($("regionList"), signature)) return;
    setText(document.querySelector(".region-tip"), `第 ${abyssFloor} 层 / 最深 ${best} 层`);
    const nextLabel =
      abyssFloor % 10 === 0 && !progress.bossDefeated ? "击败本层回响后解锁" : progress.completed ? "按 T 深入" : "完成本层目标后按 T 深入";
    setHtml(
      $("regionList"),
      [
        `<div class="region-node current" aria-current="true">
          <span class="region-name">F${String(abyssFloor).padStart(2, "0")} · ${map.name}</span>
          <span class="region-level">无尽深层 · 当前层</span>
          <span class="region-danger ${map.danger === "safe" ? "safe" : "danger"}">${map.dangerLabel}</span>
          <span class="region-progress ${progress.completed ? "done" : ""}">${progress.completed ? "本层已通关" : `进行中 ${progress.kills}/${progress.need}`}</span>
        </div>`,
        `<div class="region-node">
          <span class="region-name">F${String(abyssFloor + 1).padStart(2, "0")} · 下一层</span>
          <span class="region-level" title="深层倍率按基础值加法，不是每层复利">深层成长·${abyssGrowthText()}</span>
          <span class="region-progress">${nextLabel}</span>
        </div>`,
        `<div class="region-node">
          <span class="region-name">最深纪录 F${String(best).padStart(2, "0")}</span>
          <span class="region-level">存档记录 · 可继续刷新</span>
          <span class="region-progress">${best >= 10 ? `每 10 层首领 · 里程碑 F${Math.floor(best / 10) * 10}` : "每 10 层为首领层"}</span>
        </div>`
      ].join("")
    );
    return;
  }
  const idx = MAP_ORDER.indexOf(map.id);
  const windowSize = 6;
  const start = clamp(idx - 2, 0, MAP_ORDER.length - windowSize);
  const visibleIds = MAP_ORDER.slice(start, start + windowSize);
  const signature = `${map.id}|${visibleIds
    .map((id) => {
      const progress = mapProgress(id);
      return [id, state.player.visitedMaps[id] ? 1 : 0, progress.completed, progress.kills, progress.bossDefeated].join(".");
    })
    .join("|")}`;
  if (!panelChanged($("regionList"), signature)) return;
  const html = visibleIds
    .map((id) => {
      const i = MAP_ORDER.indexOf(id);
      const m = MAPS[id];
      const isCurrent = id === map.id;
      const isVisited = state.player.visitedMaps[id];
      const accessible = Math.abs(i - idx) <= 1;
      const progress = mapProgress(id);
      const progressLabel = progress.completed
        ? "已通关"
        : isCurrent || progress.kills > 0 || progress.bossDefeated
          ? `进行中 ${progress.kills}/${progress.need}`
          : "未开始";
      const dangerCls = m.danger === "safe" ? "safe" : m.danger === "danger" || m.danger === "desolate" ? "danger" : "";
      return `<button class="region-node ${isCurrent ? "current" : ""} ${isVisited ? "visited" : ""} ${accessible ? "accessible" : ""}" data-map-id="${id}"${isCurrent ? ' aria-current="true"' : ""} title="${m.name}：推荐 Lv.${m.levelMin}-${m.levelMax}，${m.dangerLabel}${isVisited ? "" : "（未到访）"}">
      <span class="region-name">${String(i + 1).padStart(3, "0")} · ${m.name}</span>
      <span class="region-level">第 ${m.chapter} 章 · Lv.${m.levelMin}-${m.levelMax}</span>
      <span class="region-danger ${dangerCls}">${m.dangerLabel}</span>
      <span class="region-progress ${progress.completed ? "done" : ""}">${progressLabel}</span>
    </button>`;
    })
    .join("");
  setText(document.querySelector(".region-tip"), `第 ${idx + 1} / 100 关`);
  setHtml($("regionList"), html);
}

export function renderNormalAttack() {
  const hero = activeHero();
  // 签名包含当前普攻键位：改键后立即重建按钮上的按键角标。
  const signature = `${hero.name}|${keyLabel("attack")}`;
  if (normalAttackSignature === signature) return;
  normalAttackSignature = signature;
  const resourceEffect =
    state.classId === "warrior" ? "命中额外获得 6 怒气。" : state.classId === "mage" ? "发射炎弹并消耗 8 法力。" : "命中获得 4 符力。";
  setHtml(
    $("normalAttackBtn"),
    `<span class="attack-key">${keyLabel("attack")}</span><strong>普攻</strong><small>100% 攻击</small><span class="skill-tooltip"><b>普通攻击</b><span>对当前锁定目标造成 100% 主属性伤害。${resourceEffect}</span><em>靠近目标后可连续使用 · 可在「设置」中修改按键</em></span>`
  );
}

export function renderSkills() {
  const hero = activeHero();
  // 骨架只在换职业或改技能键位时重建；冷却角标与禁用态逐按钮更新，
  // 避免冷却期间每秒整段 innerHTML 重建导致键盘焦点丢失（可访问性回归）。
  const skillKeys = [0, 1, 2, 3].map((index) => keyLabel(`skill${index + 1}`)).join("");
  // 0.8.31：技能等级必须进入骨架签名，否则升级后按钮上的 Lv 不会重新渲染。
  const skeletonSignature = `${state.classId}|${skillKeys}|${(state.player.skillLevels || []).join(",")}`;
  if (skillSkeletonSignature !== skeletonSignature) {
    skillSkeletonSignature = skeletonSignature;
    setHtml(
      $("skillBar"),
      hero.skills
        .map((skill, index) => {
          // 拆出范围文案，避免单行模板字符串超过 400 字符；输出 HTML 与拆分前一致。
          const rangeText = skill.area ? `范围：以角色为中心 ${skill.areaLabel}` : `施法距离：${Math.round(skill.range / 30)} 格`;
          const skillLevel = state.player.skillLevels?.[index] || 0;
          return (
            `<button class="skill-button" data-skill="${index}" aria-label="${skill.name}${skillLevel ? ` Lv.${skillLevel}` : ""}">` +
            `<img class="skill-icon" src="assets/skill-${state.classId}-${index}.webp" alt="">` +
            `<span class="skill-key">${keyLabel(`skill${index + 1}`)}${skillLevel ? `·${skillLevel}` : ""}</span><strong>${skill.name}</strong><small>${skill.cost} ${hero.resourceName}</small>` +
            `<span class="skill-tooltip"><b>${skill.name} · ${skill.kind}</b><span>${skill.desc}</span><em>${rangeText} · 冷却 ${skill.cd} 秒</em></span>` +
            `<span class="cooldown"></span>` +
            `</button>`
          );
        })
        .join("")
    );
  }
  $("skillBar")
    .querySelectorAll("[data-skill]")
    .forEach((button) => {
      const index = Number(button.dataset.skill);
      const remaining = state.player.cooldowns[index];
      const badge = button.querySelector(".cooldown");
      if (badge) {
        setText(badge, remaining > 0 ? String(Math.ceil(remaining)) : "");
        setStyle(badge, "display", remaining > 0 ? "grid" : "none");
      }
      setClass(button, "on-cooldown", remaining > 0);
      // 0.3.3：资源不足时按钮变暗，玩家不必点一下才知道放不出来。
      const skill = activeHero().skills[index];
      setClass(button, "no-resource", remaining <= 0 && state.player.resource < skill.cost);
      const shouldBeDisabled = remaining > 0;
      if (button.disabled !== shouldBeDisabled) button.disabled = shouldBeDisabled;
    });
}

// 0.8.42：装备图标统一入口。左右手镯共用 equip-bracelet.webp、左右戒指共用 equip-ring.webp；
// 此前装备面板做了映射，但商店/重铸/背包各写各的，ringL/braceletL 会去请求不存在的 equip-ringL.png（实玩 404）。
function equipIconKey(slot) {
  if (slot === "braceletL" || slot === "braceletR") return "bracelet";
  if (slot === "ringL" || slot === "ringR") return "ring";
  return slot || "weapon";
}

export function renderEquipment() {
  // 12 部位（docs/03）；点击已穿戴的槽位 = 尝试强化。
  // 签名必须覆盖「本件贡献」展示的所有输入：词缀变化（重铸）也要重建，否则标题一直显示旧数值。
  const signature = EQUIPMENT_SLOT_KEYS.map((slotKey) => {
    const item = state.player.equipment?.[slotKey];
    return item
      ? `${item.id}:${item.enhance || 0}:${item.blessing || 0}:${(item.affixes || []).map((affix) => `${affix.key}${affix.value}`).join("&")}`
      : "-";
  }).join("|");
  if (!panelChanged($("equipmentGrid"), signature)) return;
  setHtml(
    $("equipmentGrid"),
    EQUIPMENT_SLOT_KEYS.map((slotKey) => {
      const item = state.player.equipment?.[slotKey];
      const label = EQUIPMENT_SLOTS[slotKey].label;
      // 装备图标：左右手镯/左右戒指共用一张图
      const iconKey = equipIconKey(slotKey);
      const icon = `<img class="slot-icon" src="assets/equip-${iconKey}.webp" alt="">`;
      if (!item)
        return `<button class="equipment-slot" data-equip-slot="${slotKey}" title="${label}空位：拾取对应部位装备后自动穿戴位">${icon}<span class="slot-name">${label}</span></button>`;
      const affixText = (item.affixes || []).map((affix) => `${affix.label} +${affix.value}${affix.percent ? "%" : ""}`).join("、");
      const powerValue = effectiveItemPower(item);
      const maxed = (item.enhance || 0) >= 15;
      // 0.4.0：已穿戴装备直接标出本件贡献，方便判断哪件在「拖后腿」。
      const own = equipmentItemStats(item);
      const title = `${item.name}${item.enhance ? ` +${item.enhance}` : ""}：${item.desc}${affixText ? `；词缀：${affixText}` : ""}\n有效战力 ${powerValue}；本件贡献：攻击 +${own.attack} · 生命 +${own.hp} · 防御 +${own.defense}\n点击强化（+8 起需材料，失败不降级）`;
      return `<button class="equipment-slot filled${maxed ? " maxed" : ""}" data-equip-slot="${slotKey}" title="${title}">${icon}<span class="slot-name">${label}</span>${item.enhance ? `<span class="slot-enhance">+${item.enhance}</span>` : ""}${maxed ? `<span class="slot-max">MAX</span>` : ""}<span class="slot-power">${powerValue}</span>${item.blessing ? `<span class="slot-bless">${item.blessing}%</span>` : ""}</button>`;
    }).join("")
  );
}
// 0.6.0 P2：某件装备的套装进度提示（无 setKey 返回空串）。
function setHintFor(item) {
  if (!item?.setKey) return "";
  const counts = setCounts(state.player.equipment || {});
  // 背包装备尚未穿戴，按「穿上后」的件数计算。
  const pieces = (counts[item.setKey] || 0) + 1;
  const next = nextSetTier(pieces);
  return `套装「${item.setKey}」· 穿上后 ${pieces} 件${next ? `（再 ${next.missing} 件触发 ${next.tier} 件套）` : "（满套）"}`;
}

export function renderInventory() {
  const inventory = state.inventory || [];
  // 签名含 id 与 count：材料堆叠数量变化（count）也触发背包重渲染。
  // 0.4.0：预览依赖「同部位当前穿戴」，所以已穿戴装备的词缀 / 强化也要进签名，
  // 否则换装或重铸后背包里的「装备后：旧→新」会停留在旧对比值。
  const equippedSignature = EQUIPMENT_SLOT_KEYS.map((slotKey) => {
    const item = state.player.equipment?.[slotKey];
    return item ? `${item.id}:${item.enhance || 0}:${(item.affixes || []).map((affix) => `${affix.key}${affix.value}`).join("&")}` : "-";
  }).join("|");
  const signature = `${equippedSignature}||${inventory.map((item) => `${item.id}:${item.count || 1}:${item.enhance || 0}`).join(",")}`;
  if (!panelChanged($("inventoryGrid"), signature)) return;
  // 0.8.56：材料不占装备容量，但旧渲染仍按原数组取前 12 件——12 种材料会把新装备挤到
  // 不可见的第 13 格。现在先排装备、再排材料，并把计数改为“装备 N/12 · 材料 M 种”。
  const gearSlots = equipmentSlotCount(inventory);
  const materialKinds = inventory.length - gearSlots;
  setText($("inventoryCount"), materialKinds ? `${gearSlots}/12 装 · 材料 ${materialKinds} 种` : `${gearSlots}/12`);
  const visibleEntries = [
    ...inventory.map((item, index) => ({ item, index })).filter((entry) => entry.item.slot !== "material"),
    ...inventory.map((item, index) => ({ item, index })).filter((entry) => entry.item.slot === "material")
  ].slice(0, 12);
  setHtml(
    $("inventoryGrid"),
    Array.from({ length: 12 }, (_, slotIndex) => {
      const entry = visibleEntries[slotIndex];
      if (!entry) return `<div class="inventory-slot empty" data-item-index="${slotIndex}" data-slot-index="${slotIndex}"></div>`;
      const { item, index } = entry;
      if (item.slot === "material") {
        // 材料格：只显示数量（×N）与品质点，不显示战力（材料 power 0 无意义）。
        const count = item.count || 1;
        return `<div class="inventory-slot" data-item-index="${index}" title="${item.name}：${item.desc}；持有 ×${count}"><span class="quality-line" style="color:${item.color}"></span><img class="slot-icon" src="assets/equip-material.webp" alt=""><span class="slot-power">×${count}</span></div>`;
      }
      const affixText = (item.affixes || []).map((affix) => `${affix.label} +${affix.value}${affix.percent ? "%" : ""}`).join("、");
      const powerValue = effectiveItemPower(item);
      // 0.4.0 装备预览：拾取 / 背包里就能看到「穿上后三围变成多少」，
      // 已穿同部位时显示 旧→新，让换装决策有数字依据（公式与 renderPlayer 同源）。
      const preview = previewEquipStats(item);
      const delta = (before, after) => (before === after ? `${after}` : `${before}→${after}`);
      const previewText = preview
        ? `装备后：攻击 ${delta(preview.before.attack, preview.after.attack)} · 生命 ${delta(preview.before.hp, preview.after.hp)} · 防御 ${delta(preview.before.defense, preview.after.defense)}`
        : "";
      // 0.6.0 P2 套装提示：带 setKey 的装备显示「套装 X · 已穿 N 件 · 再 M 件触发 T 件套」。
      const setHint = setHintFor(item);
      const title = `${item.name}${item.enhance ? ` +${item.enhance}` : ""}：${item.desc}${affixText ? `；词缀：${affixText}` : ""}；有效战力 ${powerValue}${setHint ? `\n${setHint}` : ""}${previewText ? `\n${previewText}` : ""}`;
      // 背包格图标按物品类型映射（消耗品/货币/材料用各自图，装备用部位图，左右手镯/戒指共用）
      const invIcon = equipIconKey(item.slot || "weapon");
      return `<div class="inventory-slot" data-item-index="${index}" title="${title}"><span class="quality-line" style="color:${item.color}"></span><img class="slot-icon" src="assets/equip-${invIcon}.webp" alt="">${item.enhance ? `<span class="enhance">+${item.enhance}</span>` : ""}<span class="slot-power">${powerValue}</span><button class="salvage-btn" data-salvage-id="${item.id}" title="拆解：返还 1 黑铁矿石与 10% 价值金币">拆</button></div>`;
    }).join("")
  );
}

// 城镇杂货商面板（0.3.5）：只在城镇内展示。
// 价格与购买资格来自 shop.js；写回金币 / 背包由 main.js 的 buyGoods / reforgeEquipped 负责。
export function renderShopPanel() {
  const card = $("shopCard");
  if (!card || !state) return;
  setClass(card, "hidden", !state.shopOpen);
  if (!state.shopOpen) return;
  const gold = state.player.gold;
  const scrolls = state.player.reforgeScroll || 0;
  const marks = state.player.marks || 0;
  setText($("shopTip"), `金币 ${formatNumber(gold)} · 词缀重铸卷 ×${scrolls} · 首领印记 ${formatNumber(marks)}（按 F 关闭）`);
  // 签名包含金币、卷轴与已穿戴装备的词缀状态：任一变化都重建商品 / 重铸列表。
  // 0.8.7：重铸后的 2 秒高亮不再进签名——此前它每帧都变，导致高亮期内整个重铸列表每帧重建，
  // 按钮在 pointerdown 与 pointerup 之间被替换，真实点击与自动化点击都会丢事件。
  // 高亮只需切 class，所以到期时只在原节点上移除 pulse。
  const pulse = state.reforgePulse && performance.now() < state.reforgePulse.until ? state.reforgePulse.slotKey : "";
  const reforgeList = $("shopReforge");
  if (!pulse && reforgeList?.querySelector(".shop-reforge-row.pulse"))
    reforgeList.querySelectorAll(".shop-reforge-row.pulse").forEach((row) => setClass(row, "pulse", false));
  const equipmentSignature = EQUIPMENT_SLOT_KEYS.map((slotKey) => {
    const item = state.player.equipment?.[slotKey];
    return item ? `${item.id}:${item.enhance || 0}:${(item.affixes || []).map((affix) => `${affix.key}${affix.value}`).join("&")}` : "-";
  }).join("|");
  // 0.4.2：词缀锁定状态也进签名，锁定 / 解锁后面板价格与芯片立即刷新。
  const lockSignature = JSON.stringify(state.reforgeLocks || {});
  // 0.8.25 印记兑换行：已兑换部位从背包 + 穿戴按 setId 派生；签名带上印记余额与已兑集合。
  const ownedMarksSlots = [...Object.values(state.player.equipment || {}), ...(state.inventory || [])]
    .filter((item) => item && item.setId === MARKS_SET_ID)
    .map((item) => item.slot);
  const marksRows = MARKS_SET.map((def) => {
    const owned = ownedMarksSlots.includes(def.slot);
    const affordable = !owned && marks >= MARKS_SET_PRICE;
    return `<div class="shop-good${affordable ? "" : " unaffordable"}"><img class="shop-good-ico" src="assets/equip-${equipIconKey(def.slot)}.webp" alt=""><div class="shop-good-info"><strong>${def.name}</strong><small>绑定过渡橙装 · ${EQUIPMENT_SLOTS[def.slot].label} · 战力 ${def.power}</small></div><button class="link-button" data-buy-marks="${def.slot}" ${affordable ? "" : "disabled"}>${owned ? "已兑换" : `${MARKS_SET_PRICE} 印记`}</button></div>`;
  }).join("");
  if (!panelChanged($("shopGoods"), `v4|${gold}|${scrolls}|${marks}|${ownedMarksSlots.join(",")}|${lockSignature}|${equipmentSignature}`))
    return;
  setHtml(
    $("shopGoods"),
    [
      ...SHOP_GOODS.map((good) => {
        const affordable = gold >= good.price;
        // 0.4.8 商品用美术图标（material 商品对应黑铁矿石图）
        const icon = good.id === "material" ? "ore" : good.id;
        return `<div class="shop-good${affordable ? "" : " unaffordable"}"><img class="shop-good-ico" src="assets/goods-${icon}.webp" alt=""><div class="shop-good-info"><strong>${good.name}</strong><small>${good.desc}</small></div><button class="link-button" data-buy="${good.id}" ${affordable ? "" : "disabled"}>${good.price} 金币</button></div>`;
      }),
      marksRows
    ].join("")
  );
  const rows = EQUIPMENT_SLOT_KEYS.map((slotKey) => {
    const item = state.player.equipment?.[slotKey];
    if (!item) return "";
    const lockIndex = state.reforgeLocks?.[slotKey];
    const lockActive = Number.isInteger(lockIndex) && lockIndex >= 0 && lockIndex < (item.affixes?.length || 0);
    const quote = reforgeQuote(item, { gold, scrolls, lockIndex: lockActive ? lockIndex : null });
    // 0.4.2 词缀锁定（P1-4）：≥2 条词缀时可点击芯片锁定 1 条，锁定后重铸不重掷它、报价 ×1.8。
    const affixChips = (item.affixes || []).map((affix, affixIndex) => {
      const locked = lockActive && lockIndex === affixIndex;
      const chip = `${affix.label} +${affix.value}${affix.percent ? "%" : ""}`;
      const lockable = (item.affixes?.length || 0) >= 2;
      return lockable
        ? `<span class="affix-chip${locked ? " locked" : ""}" data-reforge-lock="${slotKey}:${affixIndex}" title="${locked ? "已锁定：重铸不会重掷（报价 ×1.8），点击解锁" : "点击锁定：重铸保留此词缀，报价 ×1.8"}">${locked ? "🔒 " : ""}${chip}</span>`
        : `<span class="affix-chip static">${chip}</span>`;
    });
    const owned = equipmentItemStats(item);
    // 重铸行同时给出「本件贡献」，让玩家知道这条词缀值多少，再决定是否花卷重掷。
    // 融合：装备图标用美术线贴图（equip-{slot}.webp），词缀锁定芯片保留 0.4.2 逻辑（≥2 条可锁 1 条、报价 ×1.8）。
    return `<div class="shop-reforge-row${pulse === slotKey ? " pulse" : ""}"><img class="shop-good-ico" src="assets/equip-${equipIconKey(slotKey)}.webp" alt=""><div class="shop-good-info"><strong>${EQUIPMENT_SLOTS[slotKey].label}：${item.name}${item.enhance ? ` +${item.enhance}` : ""}</strong><small>词缀 ${item.affixes?.length || 0} 条 · ${affixChips.join(" ") || "无词缀"}<br>本件贡献：攻击 +${owned.attack} · 生命 +${owned.hp} · 防御 +${owned.defense}</small></div><button class="link-button" data-reforge="${slotKey}" ${quote.canReforge ? "" : "disabled"} title="${quote.reason || `消耗 ${quote.cost} 金币 + ${quote.scrollNeeded} 张词缀重铸卷${lockActive ? "（已锁定 ×1.8）" : ""}`}">重铸 ${quote.cost} 金${lockActive ? " 🔒" : ""}</button></div>`;
  }).join("");
  setHtml($("shopReforge"), rows || `<p class="shop-empty">没有穿戴装备可重铸：先拾取并穿戴一件装备。</p>`);
}
export function renderBoss() {
  const boss = state.entities.find((entity) => entity.boss);
  const map = activeMap();
  // 0.8.66：深层刚清层时死亡首领实体仍留在场景里，但已不再重生；
  // 必须同步收起首领情报卡，否则会显示“已击破 · 0 秒后刷新”，和“本层已通关、不再重生”矛盾。
  const abyssCleared = Boolean(map?.abyssFloor) && mapProgress(map.id).completed;
  // 0.8.60：已通关深层读档后没有首领实体，必须收起首领情报卡；
  // 否则静态占位会留下“裂碑领主正在苏醒”，和“本层已通关”互相矛盾。
  const alert = $("bossAlert");
  if (!boss || abyssCleared) {
    alert?.classList.add("hidden");
    return;
  }
  alert?.classList.remove("hidden");
  // 首领立绘按 Boss 名映射（assets/boss-{名字}.webp）；无对应美术时保留默认裂碑领主图
  const portrait = $("bossPortrait");
  if (portrait) {
    const portraitName = resolveBossUiPortrait(activeMap());
    if (portrait.dataset.boss !== portraitName) {
      portrait.dataset.boss = portraitName;
      portrait.src = `assets/${portraitName}`;
      portrait.onerror = () => {
        portrait.src = "assets/boss-liebei.webp";
        portrait.onerror = null;
      };
    }
  }
  if (
    !panelChanged(
      $("bossAlertText"),
      `${boss.alive ? 1 : 0}|${Math.ceil(boss.alive ? (boss.hp / boss.maxHp) * 100 : boss.respawn)}|${boss.phase}`
    )
  )
    return;
  setText(
    $("bossAlertText"),
    boss.alive
      ? `${boss.name} · ${Math.ceil((boss.hp / boss.maxHp) * 100)}% 生命 · 阶段 ${boss.phase}/${activeMap().boss.phases}`
      : `已击破 · ${Math.ceil(boss.respawn)} 秒后刷新`
  );
}
// 技能升级弹窗：每行展示旧值 → 新值与升级按钮（docs/02：面板展示旧/新值）。
export function renderSkillModal() {
  const modal = $("skillModal");
  if (modal.classList.contains("hidden")) return;
  const hero = activeHero();
  const points = state.player.skillPoints || 0;
  setText($("skillModalPoints"), `可用技能点：${points}`);
  setHtml(
    $("skillModalList"),
    hero.skills
      .map((skill, index) => {
        const level = state.player.skillLevels?.[index] || 0;
        const nextMultiplier = Math.round(skill.damage * (1 + SKILL_UPGRADE.multiplierPerLevel * (level + 1)) * 100);
        const nowMultiplier = Math.round(skill.damage * (1 + SKILL_UPGRADE.multiplierPerLevel * level) * 100);
        const maxed = level >= SKILL_UPGRADE.maxLevel;
        return (
          `<div class="skill-row">` +
          `<div class="skill-row-info"><strong>${skill.name}</strong><small>Lv.${level} · 倍率 ${nowMultiplier}%${maxed ? "" : ` → ${nextMultiplier}%`}</small><span>${skill.desc}</span></div>` +
          `<button class="link-button" data-upgrade-skill="${index}" ${maxed || points < 1 ? "disabled" : ""}>${maxed ? "已满级" : "升级（1 点）"}</button>` +
          `</div>`
        );
      })
      .join("")
  );
}

// 任务链（原型 v2，0.2.9）：两级状态机展示——当前任务卡（步骤/奖励/经验进度）
// + 当前章 10 个剧情节点三态（✓ 完成 / ◉ 当前 / ○ 未到）+ 章末承接提示。
// 状态由 questStatus / chapterStats 从 mapProgress 派生，奖励在通关时自动发放。
export function renderQuestChain() {
  const map = activeMap();
  const progress = mapProgress();
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  // 0.8.58：deep 地图不属于十章任务链，chapterStats 会算出 0/0。
  // 改为展示本层击杀、回响状态和下一层入口，保证深层有明确的“当前进度”。
  if (abyssFloor) {
    const best = Math.max(abyssFloor, state.abyssBest || 0);
    const signature = ["abyss-chain", abyssFloor, best, progress.kills, progress.need, progress.bossDefeated, progress.completed].join("|");
    if (!panelChanged($("questChainList"), signature)) return;
    setText($("questChainTitle"), `无尽深层 · 第 ${abyssFloor} 层`);
    setText($("questChainTip"), `最深 ${best} 层`);
    setHtml(
      $("questChainList"),
      `<div class="quest-current">
        <div class="qc-reward">普通怪 ${progress.kills}/${progress.need} · 回响${progress.bossDefeated ? "已击破" : "未击破"} · ${
          progress.completed ? `按 T 深入第 ${abyssFloor + 1} 层` : "完成本层目标后开启下一层"
        }</div>
      </div>
      <div class="quest-chain-list">
        <span class="quest-chain-node ${progress.kills >= progress.need ? "done" : "current"}">${progress.kills >= progress.need ? "✓" : "◉"} 清剿普通怪</span>
        <span class="quest-chain-node ${progress.bossDefeated ? "done" : progress.kills >= progress.need ? "current" : ""}">${progress.bossDefeated ? "✓" : "○"} 击破回响</span>
        <span class="quest-chain-node ${progress.completed ? "current" : ""}">${progress.completed ? "◉" : "○"} 深入第 ${abyssFloor + 1} 层</span>
      </div>`
    );
    return;
  }
  const stats = chapterStats();
  const view = objectiveView();
  const signature = [
    "v2",
    map.chapter,
    stats.done,
    progress.kills,
    progress.need,
    progress.bossDefeated,
    progress.completed,
    progress.rewardClaimed,
    state.player.exp,
    state.currentMapId
  ].join("|");
  if (!panelChanged($("questChainList"), signature)) return;
  const chapterName = map.story.chapterTitle;
  setText($("questChainTitle"), `${chapterName} · 任务链`);
  setText($("questChainTip"), `${stats.done}/${stats.total} 完成`);
  const expText = `经验 ${state.player.exp}/${state.player.nextExp}（击杀可升级，本关上限 Lv.${Math.min(41, campaignGrowth(MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length).level + 1)}）`;
  const rewardText = progress.rewardClaimed
    ? `通关奖励已领：${QUEST_REWARD.gold} 金币 + ${QUEST_REWARD.marks} 首领印记`
    : `通关奖励：${QUEST_REWARD.gold} 金币 + ${QUEST_REWARD.marks} 首领印记`;
  const nextChapter = stats.complete ? (map.chapter < 10 ? `第 ${map.chapter + 1} 章已解锁` : "十章已全部完成") : "";
  const nodes = stats.ids
    .map((id, index) => {
      const entry = MAPS[id];
      const qs = questStatus(id);
      const mark = qs.completed ? "✓" : qs.status === "active" ? "◉" : "○";
      const cls = qs.completed ? "done" : qs.status === "active" ? "current" : "";
      return `<span class="quest-chain-node ${cls}" title="${entry.story.beatTitle}：${entry.story.summary}">${mark} ${entry.story.beatTitle}</span>`;
    })
    .join("");
  setHtml(
    $("questChainList"),
    // 0.8.14：「当前任务 · 关卡名」「击败 N 只 · 首领未破」与右侧「当前关卡」卡完全重复，
    // 这里只留任务链独有的奖励与经验行，把 80px 高度还给装备与背包。
    `<div class="quest-current">
       <div class="qc-reward">${view.complete ? "本关已完成 · " : ""}${rewardText} · ${expText}</div>
     </div>
     <div class="quest-chain-list">${nodes}</div>
     ${nextChapter ? `<div class="qc-chapter-done">${nextChapter}</div>` : ""}`
  );
}

// 低等级进图确认弹层（替代 window.confirm；传 null / 空对象隐藏）。
export function renderTravelConfirm(pending = null) {
  const overlay = $("travelConfirm");
  const { exit, target } = pending || {};
  if (!exit || !target) {
    overlay.classList.add("hidden");
    return;
  }
  overlay.classList.remove("hidden");
  // 章节氛围图作弹层背景（chapter-0N.webp），增强跨章征途的视觉记忆
  const chapterNo = target.chapter ? String(target.chapter).padStart(2, "0") : "";
  if (chapterNo) {
    overlay.style.setProperty("--travel-bg", `url(assets/chapter-${chapterNo}.webp)`);
  }
  setText(
    $("travelConfirmText"),
    `即将进入 ${target.name}（推荐 Lv.${target.levelMin}-${target.levelMax}），你当前 Lv.${state.player.level}。危险等级：${target.dangerLabel}`
  );
}

// 0.4.3 新手引导横幅：三步状态 + 文案；完成或旧档隐藏。
const GUIDE_TEXTS = {
  1: "第一步：WASD / 方向键 / 摇杆 移动，走出营地一段距离",
  2: "第二步：靠近怪物按 X 普攻（或点击怪物锁定），击败 1 只",
  3: "第三步：靠近掉落光柱拾取（消耗品自动拾取，装备按 F）"
};

export function renderGuide() {
  const banner = $("guideBanner");
  if (!banner) return;
  const step = state?.player?.guideStep;
  if (!step || step >= 99 || !GUIDE_TEXTS[step]) {
    banner.classList.add("hidden");
    return;
  }
  banner.classList.remove("hidden");
  setText($("guideStep"), `${step}/3`);
  setText($("guideText"), GUIDE_TEXTS[step]);
}

let hudAfterFirstFrameScheduled = false;
function scheduleHudAfterFirstFrame() {
  if (hudAfterFirstFrameScheduled) return;
  hudAfterFirstFrameScheduled = true;
  // 0.10.34：HUD 首次构建也拆成两段空闲任务：先核心战斗栏，再背包/商店/日志/图鉴。
  // 单个空闲任务过重仍会形成 >300ms 长任务，拆开后每段只做一半 DOM 重建。
  scheduleIdle(() => {
    if (!state) {
      hudAfterFirstFrameScheduled = false;
      return;
    }
    renderAll({ skipWorld: true, hudPart: 1 });
    scheduleIdle(() => {
      hudAfterFirstFrameScheduled = false;
      if (state) renderAll({ skipWorld: true, hudPart: 2 });
    }, 120);
  }, 0);
}

export function renderAll(options = {}) {
  if (!state) return;
  if (!options.skipWorld) drawWorld(Number.isInteger(options.detail) ? options.detail : 4);
  // 0.10.34：首帧只画世界，HUD 的几十个 DOM 写入与整页重排挪到空闲回调。
  // 4× CPU 下首帧 renderAll 的 JS + Layout 合计 300ms+，拆开后首帧长任务显著下降；
  // HUD 最迟 400ms 内补齐，玩家在首帧就能看到场景与角色。
  if (options.worldOnly) {
    if (options.scheduleHud) scheduleHudAfterFirstFrame();
    return;
  }
  const hudPart = Number(options.hudPart) || 0;
  if (hudPart === 0 || hudPart === 1) {
    renderMapHeader();
    renderMapObjective();
    renderQuestChain();
    renderRegion();
    renderPlayer();
    renderTarget();
    renderStatusIcons();
    renderNormalAttack();
    renderSkills();
  }
  if (hudPart === 0 || hudPart === 2) {
    renderSkillModal();
    renderEquipment();
    renderInventory();
    renderShopPanel();
    renderLog();
    renderBoss();
    renderGuide();
    renderBestiary();
  }
  setText($("coords"), `坐标 ${Math.round(state.player.x)}, ${Math.round(state.player.y)}`);
  // 操作提示与弹窗说明跟随自定义键位，避免玩家改键后看到旧按键。
  // 0.8.14：≤760px 只留一行能放下的操作，WASD 在触屏上没有意义。
  const compactHint = window.innerWidth <= 760;
  setText(
    $("combatHint"),
    compactHint
      ? `摇杆移动 · ${keyLabel("attack")} 普攻 · ${keyLabel("skill1")}-${keyLabel("skill4")} 技能 · ${keyLabel("pickup")} 拾取`
      : `WASD / 摇杆移动 · ${keyLabel("attack")} 普攻 · ${keyLabel("skill1")}-${keyLabel("skill4")} 技能 · ${keyLabel("pickup")} 拾取 · ${keyLabel("travel")} 前往目标出口 · 前进出口需完成当前关卡`
  );
  setText(
    $("skillModalTip"),
    `升级获得技能点；每级提高该技能倍率 +6%（原型简化，上限 10 级）。按 ${keyLabel("skillUpgrade")} 或点击右上角「技能」关闭。`
  );
  $("skillBtn").title = `技能升级（快捷键 ${keyLabel("skillUpgrade")}）`;
  $("potionBtn").title = `使用生命药水（快捷键 ${keyLabel("potion")}）`;
}

// 键位设置面板：只在打开弹窗 / 改键 / 重置时重建，静止帧不参与逐帧渲染。
export function renderKeybindPanel() {
  const capturing = keybindCapture.action;
  setHtml(
    $("keybindList"),
    KEYBIND_ACTIONS.map((action) => {
      const isCapturing = capturing === action.id;
      return (
        `<div class="keybind-row"><div class="keybind-row-info"><strong>${action.label}</strong><span>${action.hint}</span></div>` +
        `<button class="keybind-key${isCapturing ? " capturing" : ""}" data-keybind-action="${action.id}">${isCapturing ? "按任意键…" : keyLabel(action.id)}</button></div>`
      );
    }).join("")
  );
  setText($("settingsHint"), capturing ? "等待新的按键（Esc 取消）" : "点击右侧按键后再按新键");
}

// 0.6.0 P2 怪物图鉴面板：按章节分组列出全部怪物，未击败的置灰。
// 只在弹窗打开时重建（同 renderSkillModal 的惰性策略），静止帧零成本。
// 0.8.27：按章节分组全部怪物名（图鉴面板与称号共用）。
function collectChapterGroups() {
  const byChapter = new Map();
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    if (!byChapter.has(map.chapter)) byChapter.set(map.chapter, { name: map.story.chapterTitle, names: [] });
    for (const type of map.monsterTypes) {
      if (byChapter.get(map.chapter).names.includes(type.name)) continue;
      byChapter.get(map.chapter).names.push(type.name);
    }
  }
  return [...byChapter.entries()].map(([chapter, group]) => ({ chapter, ...group }));
}

export function renderBestiary() {
  const modal = $("bestiaryModal");
  if (!modal || modal.classList.contains("hidden")) return;
  const bestiary = state.bestiary || {};
  const cleared = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
  const chapterGroups = collectChapterGroups();
  const allNames = chapterGroups.flatMap((g) => g.names);
  const progress = bestiaryChapterProgress(chapterGroups, bestiary);
  const stats = bestiaryStats(bestiary, allNames);
  setText($("bestiaryStats"), `${stats.seen} / ${stats.total}（${Math.round(stats.ratio * 100)}%）`);
  const signature = `${stats.seen}|${stats.total}|${progress.title}|${Object.values(bestiary).reduce((a, b) => a + b, 0)}`;
  if (!panelChanged($("bestiaryList"), signature)) return;
  setHtml(
    $("bestiaryList"),
    chapterGroups
      .map((group) => {
        const entries = group.names
          .map((name) => {
            const count = bestiary[name] || 0;
            return count > 0
              ? `<div class="bestiary-entry">${name}<span class="count">×${count}</span></div>`
              : `<div class="bestiary-entry unknown">???（未收集）</div>`;
          })
          .join("");
        const per = progress.perChapter.find((p) => p.name === group.name) || { seen: 0, total: group.names.length, done: false };
        return `<div class="bestiary-chapter${per.done ? " done" : ""}"><strong>${group.name}<span class="chapter-count">${per.seen}/${per.total}${per.done ? " ✓" : ""}</span></strong><div class="bestiary-grid">${entries}</div></div>`;
      })
      .join("")
  );
}

// 0.6.0 P2 深层入口：百图通关 + 已在最终关时，出口提示改为「进入无尽深层」。
export function abyssEntryAvailable() {
  const cleared = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
  return abyssProgress({ clearedMaps: cleared, bestFloor: state.abyssBest || 0 }).unlocked;
}
