import { wrapTextLines } from "./text-wrap.js";
import { MAPS, MAP_ORDER, MAP_CLEAR_RULES } from "./maps-store.js";
import { ATTACK_SHAPES, ELITE_AFFIXES } from "./combat-data.js";
import { TACTICAL_PROP, LANDMARK_PROP } from "./assets.js";
import { resolveMonsterSpriteName, resolveBossSprite, resolveMapBackgroundName } from "./assets.js";
import { abyssProgress } from "./endgame.js";
import { routePoint } from "./geometry.js";
import { $, clamp, rand, distance } from "./util.js";
import { logDebug } from "./logger.js";
import { hazardTelegraph, hazardFadeIn, hazardRingProgress, MIN_HAZARD_ALPHA } from "./hazard-telegraph.js";
import { state, moveTarget, activeMap, activeHero, mapProgress, playerMaxHp, isForwardExit, fx } from "./runtime.js";
import { COMBO_RULES, resolveGuideTarget } from "./feedback.js";

// 《一刀999》渲染层：Canvas 世界绘制、右侧 HUD 的 DOM 渲染与屏幕反馈。

// 图鉴全集只算一次：renderEndgameLine 每帧都会读，避免每帧遍历 100 图 × 9 怪。
// 0.10.27：maps 改为选职业后加载，图鉴名单不能在模块求值时冻结；
// 首次真正渲染图鉴时再计算并缓存，避免首屏读取空 MAPS。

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
  const base = Math.min(canvasCssWidth / 940, canvasCssHeight / 590) * viewZoom;
  // 0.11.44：视口不得大于地图。否则 camera 被钳到 0 之后，画布右侧会露出地图外的纯色空地——
  // 844×390 实测 171px 宽的 #1a2c23 竖条（占画布 20.7%），568×320 也有 60px。
  // 只在「视口比地图大」时才抬高缩放，正常视口（桌面/竖屏）的数字一位不变。
  const map = activeMap();
  if (!map || !map.width || !map.height) return base;
  return Math.max(base, canvasCssWidth / map.width, canvasCssHeight / map.height);
}

// 0.11.44：给 UI 回归用的只读探针，用来断言「可见世界不超出地图」。
export function worldView() {
  const map = activeMap();
  const scale = getViewScale();
  return {
    scale,
    visibleW: canvasCssWidth / scale,
    visibleH: canvasCssHeight / scale,
    mapW: map?.width ?? 0,
    mapH: map?.height ?? 0
  };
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
    drawFireballs();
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
    // 0.11.28：预警时长按危险区自带 telegraph 取（深层 sting 1.8s），不再硬编码 1.2。
    // 0.11.31：透明度带 0.4 可见地板，避免刚出现时几乎看不见。
    const telegraph = hazardTelegraph(h);
    const alpha = h.snap ? Math.max(0, h.fade * 2) : MIN_HAZARD_ALPHA + (1 - MIN_HAZARD_ALPHA) * hazardFadeIn(h.life, telegraph);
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
      const progress = hazardRingProgress(h.life, telegraph);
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

// 火球弹道（0.10.85）：带尾焰的发光球，命中点另由 fx.skillFx 播放爆炸贴图。
export function drawFireballs() {
  if (!fx.fireballs?.length) return;
  const sprite = loadSprite("fx-fireball", "assets/fx-skill-fireball.webp");
  if (!spriteReady(sprite)) return;
  for (const ball of fx.fireballs) {
    const size = ball.size || 34;
    ctx.drawImage(sprite, ball.x - size / 2, ball.y - size / 2, size, size);
  }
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
    // 0.11.3：第 8 关禁门力场边界。只画在 Boss 附近视野内，避免整张图出现一个巨大的淡圈。
    if (entity.rangeWard && distance(state.player, entity) < 320) {
      ctx.strokeStyle = "rgba(120, 182, 236, .32)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 9]);
      ctx.beginPath();
      ctx.arc(entity.x, entity.y, Number(entity.rangeWard.maxDistance) || 200, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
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
    Number(entity.armorBreakStacks) || 0,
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
  const armorBreakBaseline = (Number(entity.armorBreakTimer) || 0) > 0 ? top + NAMEPLATE_HEIGHT + 10 : null;
  if (armorBreakBaseline !== null) {
    target.fillStyle = "#e7b36b";
    target.font = "9px sans-serif";
    target.textAlign = "center";
    target.fillText(`⚔ 破甲 ×${Number(entity.armorBreakStacks) || 1} · ${Math.ceil(entity.armorBreakTimer)}s`, center, armorBreakBaseline);
  }
  target.textAlign = "start";
  // 0.11.95：铭牌画在离屏缓存上再 drawImage 到主画布，之前只有「看截图」能发现血条压字 / 越界。
  // 这里只在显式打开探针时记录几何，生产每帧多一次属性读取、不建对象。
  if (globalThis.__ONEKNIFE_DRAW_PROBE__) {
    const ratio = clamp(entity.hp / entity.maxHp, 0, 1);
    // 按实体 id 存：一屏几十个怪，单槽会被最后画的那只覆盖，用例就抓错人了。
    const store = (globalThis.__ONEKNIFE_PLATES__ ||= Object.create(null));
    const slot = (store[entity.id] ||= {});
    Object.assign(slot, {
      name: entity.name,
      boss: Boolean(entity.boss),
      elite: Boolean(entity.elite),
      plateWidth: width,
      plateHeight: NAMEPLATE_HEIGHT,
      padTop: NAMEPLATE_PAD_TOP,
      padBottom: NAMEPLATE_PAD_BOTTOM,
      totalHeight: NAMEPLATE_TOTAL_HEIGHT,
      nameBaseline: top + 11,
      hpTextBaseline: top + 21,
      barTop: top + 25,
      barHeight: 4,
      barLeft: left + 7,
      barRight: left + width - 7,
      barFillWidth: (width - 14) * ratio,
      barColor: entity.boss ? "#f16d66" : "#8fc7a2",
      hpRatio: ratio,
      armorBreakBaseline
    });
  }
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
  // 0.11.95：离屏画布上的几何（paintNameplate 探针）拿不到屏幕位置，这里补世界坐标给用例换算。
  if (globalThis.__ONEKNIFE_DRAW_PROBE__) {
    const store = (globalThis.__ONEKNIFE_PLATES__ ||= Object.create(null));
    const slot = (store[entity.id] ||= {});
    slot.id = entity.id;
    slot.name = entity.name;
    slot.pos = { x: entity.x - width / 2, y: top - NAMEPLATE_PAD_TOP, width, height: entry.totalHeight };
  }
}

// 0.11.90：怪物文案表（monster-data.js，5,085B br）移出首屏。它只被这块 tooltip 与懒包 maps.js 用到，
// 首帧绘制完全不需要。改成动态 import 后首屏请求 7 → 6，代价是**第一次悬停怪物的那一帧没有面板**
// （通常发生在进游戏后 1 秒内，面板本身要鼠标停住才出现，实际无感）。
let monsterProfileFn = null;
let monsterProfileLoading = false;

function drawMonsterTooltip(view, viewWidth, viewHeight) {
  const entity = state.entities.find((entry) => entry.id === state.hoveredEntityId && entry.alive);
  if (!entity) return;
  if (!monsterProfileFn) {
    if (!monsterProfileLoading) {
      monsterProfileLoading = true;
      import("./monster-data.js")
        .then((module) => {
          monsterProfileFn = module.monsterProfile;
        })
        .catch(() => {
          // 加载失败就保持静默：tooltip 是附加信息，不能因此报错打断渲染循环。
          monsterProfileLoading = false;
        });
    }
    return;
  }
  const profile = monsterProfileFn(entity, activeMap());
  const width = 244;
  // 0.6.0 P0：非普通形态多一行「形态：xxx」，面板相应加高，避免与技能列表重叠。
  const hasShape = entity.abilities?.attack && entity.abilities.attack !== "normal" && ATTACK_SHAPES[entity.abilities.attack];
  // 0.11.89：面板改为「按内容流式排版」。此前是固定 104/112 高 + 介绍用 fillText 横向压缩：
  // 百图 880 个怪物里 818 个介绍 ≥25 字，244px 宽下被压到约七成，字挤成一片；
  // 且「有形态 + 2 条技能」时第 2 条技能基线在 y+111，已经越出 104 高的面板底边。
  // 现在介绍按像素宽断成最多 2 行，面板高度与每行基线都由行数推出来。
  // 基线序列：标题 17 / 属性 33 / 介绍首行 49（每多一行 +13）/ 形态行 / 「技能」标题 / 技能条目每行 +14。
  const padX = 11;
  ctx.save();
  ctx.font = "9px sans-serif";
  const introLines = wrapTextLines((text) => ctx.measureText(text).width, profile.intro, 222, 2);
  const introLast = 49 + (introLines.length - 1) * 13;
  const skillTitle = introLast + 14 + (hasShape ? 14 : 0);
  const skillFirst = skillTitle + 16;
  const height = skillFirst + (profile.skills.length - 1) * 14 + 12;
  const x = clamp(entity.x + entity.radius + 18, view.x + 12, view.x + viewWidth - width - 12);
  const y = clamp(entity.y - entity.radius - 18, view.y + 12, view.y + viewHeight - height - 12);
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
  introLines.forEach((line, index) => ctx.fillText(line, x + padX, y + 49 + index * 13));
  // 0.6.0 P0：显示该怪的攻击形态（多段 / 蓄力重击 / 远程投掷 / 冲锋 / 横扫 / 拖拽），
  // 玩家在开打前就能预判节奏与站位要求——这正是「56 种怪行为不同」的可读入口。
  if (hasShape) {
    ctx.fillStyle = "#e7b36b";
    ctx.fillText(`形态：${ATTACK_SHAPES[entity.abilities.attack].label}`, x + padX, y + introLast + 14);
  }
  ctx.fillStyle = "#62d5c6";
  ctx.fillText("技能", x + padX, y + skillTitle);
  ctx.fillStyle = "#c7d2cb";
  profile.skills.forEach((skill, index) => ctx.fillText(`· ${skill}`, x + padX, y + skillFirst + index * 14));
  ctx.restore();
  // 0.11.92：tooltip 是纯 canvas 绘制，DOM 里没有任何痕迹，历史上「技能行越出面板底边」只能靠人眼看截图。
  // 这里给自动化留一个只读布局探针：只有显式打开 __ONEKNIFE_TOOLTIP_PROBE__ 时才写，
  // 生产每帧只多一次属性读取，不产生对象。
  if (globalThis.__ONEKNIFE_TOOLTIP_PROBE__) {
    globalThis.__ONEKNIFE_TOOLTIP__ = {
      name: displayName,
      x,
      y,
      width,
      height,
      viewWidth,
      viewHeight,
      introLines: introLines.length,
      introTruncated: introLines[introLines.length - 1].includes("…"),
      skillCount: profile.skills.length,
      // 最后一条技能文字的基线；面板底边必须在这之下留出 4px，否则文字压线或被裁掉。
      lastBaseline: skillFirst + (profile.skills.length - 1) * 14,
      bottomGap: height - (skillFirst + (profile.skills.length - 1) * 14),
      // 世界坐标 → 画布坐标：绘制前整层已按相机偏移平移，这里换算出屏幕位置供像素断言使用。
      screenX: x - view.x,
      screenY: y - view.y,
      overflowBottom: y + height > view.y + viewHeight,
      overflowTop: y < view.y
    };
  }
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
  const beamWidth = drop.quality === "orange" ? 14 : 10;
  const beamOffset = drop.quality === "orange" ? -7 : -5;
  ctx.fillStyle = gradient;
  ctx.fillRect(beamOffset, -beamHeight, beamWidth, beamHeight);
  // 0.11.95：光柱是「远处值不值得绕路」的唯一视觉信号，高度 / 宽度此前全靠眼看截图。
  if (globalThis.__ONEKNIFE_DRAW_PROBE__) {
    globalThis.__ONEKNIFE_DROP__ = {
      quality: drop.quality ?? null,
      beamHeight,
      beamWidth,
      beamOffset,
      premium,
      pulse,
      x: drop.x,
      y: drop.y,
      color: drop.color ?? null
    };
  }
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

// 0.10.42：HUD 已拆到 render-hud.js，首帧只加载世界绘制；HUD 由首帧后空闲回调动态加载。
// 这样首屏 JS 不再为右侧面板/商店/图鉴付出约 29KB 的传输与编译成本。
let hudModule = null;
let hudRequested = false;
let pendingHudOptions = null;

function ensureHud() {
  if (hudModule || hudRequested) return;
  hudRequested = true;
  const started = performance.now();
  import("./render-hud.js")
    .then((mod) => {
      hudModule = mod;
      logDebug("hud", "loaded", { ms: Math.round(performance.now() - started) });
      if (pendingHudOptions && state) {
        const options = pendingHudOptions;
        pendingHudOptions = null;
        mod.renderHud(options);
      }
    })
    .catch((error) => {
      hudRequested = false;
      logDebug("hud", "load-failed", { error: String(error) });
    });
}

function queueHud(options) {
  if (hudModule) {
    hudModule.renderHud(options);
    return;
  }
  pendingHudOptions = { ...options, skipWorld: true };
  ensureHud();
}

// 兼容 render-lazy 与 input 的旧导出：HUD 未就绪时只记录最新状态，加载后补渲染。
export function renderTarget() {
  if (hudModule) hudModule.renderTarget();
  else queueHud({ only: "target" });
}
export function renderLog() {
  if (hudModule) hudModule.renderLog();
  else queueHud({ only: "log" });
}
export function renderPlayer() {
  if (hudModule) hudModule.renderPlayer();
  else queueHud({ only: "player" });
}
export function renderInventory() {
  if (hudModule) hudModule.renderInventory();
  else queueHud({ only: "inventory" });
}
export function renderTravelConfirm(pending = null) {
  if (hudModule) hudModule.renderTravelConfirm(pending);
  else queueHud({ only: "travel", pending });
}

// HUD 未加载前的目标兜底：只读状态，不产生 DOM 写入，供输入提示即时使用。
export function objectiveView() {
  if (hudModule) return hudModule.objectiveView();
  const map = activeMap();
  const rule = MAP_CLEAR_RULES[map.id];
  const progress = mapProgress();
  const abyssFloor = Math.max(0, Number(state.abyssFloor) || Number(map.abyssFloor) || 0);
  if (rule.abyss && abyssFloor && progress.completed)
    return {
      step: "步骤 3 / 3",
      title: `深入第 ${abyssFloor + 1} 层（卡/按T）`,
      text: `第 ${abyssFloor} 层目标已完成；本层怪物不再重生，点卡或按 T 继续深入。`,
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
  return { step: "步骤 2 / 3", title: `击败 ${rule.boss}`, text: "普通怪清剿已完成，前往首领区域完成关卡。", complete: false };
}

let hudAfterFirstFrameScheduled = false;
function scheduleHudAfterFirstFrame() {
  if (hudAfterFirstFrameScheduled) return;
  hudAfterFirstFrameScheduled = true;
  // 0.10.34：HUD 首次构建也拆成两段空闲任务：先核心战斗栏，再背包/商店/日志/图鉴。
  // 单个空闲任务过重仍会形成 >300ms 长任务，拆开后每段只做一半 DOM 重建。
  // 0.10.42：HUD chunk 的下载/解析不能和首帧标记抢同一条 JS 连接。
  // 先让首帧完成并让出主线程，再从空闲回调拉取 HUD。
  setTimeout(() => {
    if (!state) {
      hudAfterFirstFrameScheduled = false;
      return;
    }
    renderAll({ skipWorld: true, hudPart: 1 });
    scheduleIdle(() => {
      hudAfterFirstFrameScheduled = false;
      if (state) renderAll({ skipWorld: true, hudPart: 2 });
    }, 120);
  }, 80);
}

export function renderAll(options = {}) {
  if (!state) return;
  if (!options.skipWorld) drawWorld(Number.isInteger(options.detail) ? options.detail : 4);
  // 0.10.34：首帧只画世界，HUD 的几十个 DOM 写入与整页重排挪到空闲回调。
  // 0.10.42：HUD 代码本身也改为首帧后动态加载，首屏不再下载 render-hud 片段。
  if (options.worldOnly) {
    if (options.scheduleHud) scheduleHudAfterFirstFrame();
    return;
  }
  queueHud(options);
}

// 键位设置面板：迁到 HUD 懒面板；未就绪时排入 HUD 队列，加载后补渲染。
export function renderKeybindPanel() {
  if (hudModule) hudModule.renderKeybindPanel();
  else queueHud({ only: "keybind" });
}

// 0.6.0 P2 深层入口：百图通关 + 已在最终关时，出口提示改为「进入无尽深层」。
export function abyssEntryAvailable() {
  const cleared = MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length;
  return abyssProgress({ clearedMaps: cleared, bestFloor: state.abyssBest || 0 }).unlocked;
}
