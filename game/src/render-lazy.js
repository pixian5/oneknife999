// 0.11.344：重试条模块（load-retry-banner.js，5.7KB 源码）原来被 main.js / render-lazy.js 静态 import，
// 每局首屏都要背它，而它只在「懒包加载失败」这条路径上才会用到。改成动态 import：
// 首屏少一整块；真失败时模块一般早已在缓存里。若动态 import 自己也失败，就只剩 toast
// （等于 0.11.160 之前的行为），不至于把重试路径彻底断掉。
let retryBannerPromise = null;
function retryBannerModule() {
  retryBannerPromise ||= import("./load-retry-banner.js");
  return retryBannerPromise;
}
function showLoadRetryBanner(message, retry) {
  retryBannerModule()
    .then((mod) => mod.showLoadRetryBanner(message, retry))
    .catch(() => {});
}
function hideLoadRetryBanner() {
  if (!retryBannerPromise) return; // 没加载过就没有条可收
  void retryBannerPromise.then((mod) => mod.hideLoadRetryBanner()).catch(() => {});
}

// 0.10.39 首屏加载策略：把绘制层 render.js 从入口静态依赖里拆出来。
//
// 目标：主菜单/选职业/首图实体创建都不需要绘制模块；main.js 先执行，render.js
// 作为独立 chunk 在选职业后并行加载。加载完成前用轻量占位实现保证状态机照常推进，
// 加载完成后一次性接管画布并回放 toast / 文本 / 渲染请求。
//
// 约束：这里只做「加载时机」与空实现，不复制 render.js 的任何业务绘制逻辑。

const canvas = document.querySelector("#gameCanvas");
let renderModule = null;
let loadingPromise = null;
// 0.11.159：绘制层分块首次加载失败后，用带 query 的同一 URL 再试一次。
// 为什么必须带 query：浏览器 module map 会记住「同名 URL 的 import 失败」，之后再 import
// 同一个 URL 根本不再发请求（0.11.157 实测整局只发 1 次）。加 ?renderRetry=N 等于换一个
// URL，网络恢复后能自己长回来，不必强制玩家刷新。
let renderRetrySeq = 0;
let ready = false;
export let canvasSized = false;
let viewZoom = 1;
let toastTimer = null;
const toastQueue = [];
const pending = {
  logs: [],
  texts: [],
  sparks: [],
  renderAll: null,
  renderTarget: false,
  renderPlayer: false,
  renderInventory: null,
  renderTravelConfirm: null
};

function truthyDom(id) {
  return typeof document !== "undefined" ? document.getElementById(id) : null;
}

function sizeCanvasFallback() {
  if (!canvas) return false;
  const rect = canvas.getBoundingClientRect();
  const width = rect.width || window.innerWidth || 1;
  const height = rect.height || window.innerHeight || 1;
  // 与 render.js 保持一致：dpr 上限 1，避免首帧前后画布被重设两次。
  const dpr = Math.min(window.devicePixelRatio || 1, 1);
  const pixelWidth = Math.floor(width * dpr);
  const pixelHeight = Math.floor(height * dpr);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  canvasSized = true;
  return true;
}

function showToastFallback(message) {
  const text = String(message ?? "");
  if (!text) return;
  const toast = truthyDom("toast");
  if (!toast) {
    if (toastQueue[toastQueue.length - 1] !== text) toastQueue.push(text);
    return;
  }
  toast.textContent = text;
  toast.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
    toastTimer = null;
  }, 1800);
}

function replay() {
  for (const item of pending.logs) renderModule.log(item.message, item.type);
  pending.logs.length = 0;
  for (const item of pending.texts) renderModule.textAt(item.message, item.x, item.y, item.color, item.size);
  pending.texts.length = 0;
  for (const item of pending.sparks) renderModule.spark(item.x, item.y, item.color, item.count);
  pending.sparks.length = 0;
  if (pending.renderInventory) renderModule.renderInventory();
  if (pending.renderTravelConfirm) renderModule.renderTravelConfirm(pending.renderTravelConfirm.pending);
  if (pending.renderTarget) renderModule.renderTarget();
  if (pending.renderPlayer) renderModule.renderPlayer();
  if (pending.renderAll) renderModule.renderAll(pending.renderAll);
  pending.renderInventory = null;
  pending.renderTravelConfirm = null;
  pending.renderTarget = false;
  pending.renderPlayer = false;
  pending.renderAll = null;
  for (const message of toastQueue.splice(0)) renderModule.showToast(message);
}

// 选职业 / 读档成功后才调用；不要在首屏入口求值阶段触发，否则又会和 main.js 抢带宽。
export function loadRender() {
  if (loadingPromise) return loadingPromise;
  // 注意：这个路径写的是「打包后」的位置（chunks/render.js，见 tools/build-bundles.mjs 的
  // chunkFileNames 固定名）。render-lazy 自身被并进根目录的 main.js，所以相对路径必须带 chunks/；
  // 首位不带 query 的那次仍用源码相对路径，交给打包器改写。
  const importChunk = () => (renderRetrySeq ? import(`./chunks/render.js?renderRetry=${renderRetrySeq}`) : import("./render.js"));
  loadingPromise = importChunk()
    .catch((error) => {
      // 第一次失败：先别打扰玩家，立刻换带 query 的 URL 重试一次（脆弱网络下大概率能成）。
      if (renderRetrySeq) throw error;
      renderRetrySeq += 1;
      console.warn("[oneknife999] 绘制模块首次加载失败，带 query 重试一次：", error);
      return importChunk();
    })
    .then((module) => {
      renderModule = module;
      ready = true;
      module.setViewZoom(viewZoom);
      // 首帧前画布可能已经用兜底尺寸画过 0×0；这里按真实布局再校准一次。
      module.syncCanvasSize();
      // 0.10.39 修复：真实绘制层赶在 releaseClassPending 的 16ms 定时器之前加载时，
      // syncCanvasSize() 会走 ready 分支而不再经过兜底实现；必须在这里同步标记尺寸已就绪，
      // 否则主循环会永远卡在 !canvasSized，首帧与 class-revealing 都无法结束。
      canvasSized = true;
      hideLoadRetryBanner();
      replay();
      window.dispatchEvent(new Event("oneknife:render-ready"));
      return module;
    })
    .catch((error) => {
      // 绘制层失败不应该阻断状态机；保留占位实现并让启动兜底卡片接管错误提示。
      // 0.11.158：失败的 promise 不能被缓存——否则本次会话里任何重试都直接拿到同一个 rejection
      // （浏览器 module map 还会让同名 import 不再发请求），等于「一次抖动，永久白屏」。
      loadingPromise = null;
      // 再自增一次：下次有人再调 loadRender() 时换一个新 URL，不会撞上刚失败的那个缓存。
      renderRetrySeq += 1;
      console.warn("[oneknife999] 绘制模块加载失败：", error);
      // 启动兜底卡只在 boot-ready 之前有效；已经进游戏（读到存档/选完职业）时它不再响应，
      // 玩家会毫无提示地看空白画布，所以这里补一条 DOM 级 toast，不依赖绘制模块。
      showToastFallback("画面加载失败：请刷新页面（F5）后重试");
      // 0.11.161：给一个真正能点的出口（手机没有 F5）。重试会换新 URL，绕开失败缓存。
      showLoadRetryBanner("画面加载失败", () =>
        loadRender().then(() => {
          hideLoadRetryBanner();
          showToastFallback("画面已恢复");
        })
      );
      window.__oneknifeShowBootError?.("渲染模块加载失败，请检查网络后重试。");
      throw error;
    });
  return loadingPromise;
}

export function isRenderReady() {
  return ready;
}

export function canvasPoint(event) {
  if (ready) return renderModule.canvasPoint(event);
  const rect = canvas?.getBoundingClientRect?.() || { left: 0, top: 0 };
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

export function resizeCanvas() {
  if (ready) {
    const result = renderModule.resizeCanvas();
    canvasSized = true;
    return result;
  }
  sizeCanvasFallback();
}

export function syncCanvasSize() {
  if (ready) {
    const result = renderModule.syncCanvasSize();
    canvasSized = true;
    return result;
  }
  return sizeCanvasFallback();
}

export function scheduleResize() {
  if (ready) return renderModule.scheduleResize();
  requestAnimationFrame(() => sizeCanvasFallback());
}

export function getViewZoom() {
  return ready ? renderModule.getViewZoom() : viewZoom;
}

export function setViewZoom(value) {
  viewZoom = Number(value) || 1;
  if (ready) renderModule.setViewZoom(viewZoom);
}

export function getViewScale() {
  return ready ? renderModule.getViewScale() : 1;
}

// 0.11.44：视口只读探针（可见世界宽高 vs 地图宽高），供 UI 回归断言不露地图外空地。
export function worldView() {
  return ready ? renderModule.worldView() : { scale: 1, visibleW: 0, visibleH: 0, mapW: 0, mapH: 0 };
}

export function getCamera(scale = getViewScale()) {
  return ready ? renderModule.getCamera(scale) : { x: 0, y: 0, scale };
}

// 0.11.326：front 必须透传给真正的渲染包——早期这里是单参转发，main.js 传的 `true`
// 被静默丢掉，复活提示依旧排在「继续游戏」后面十秒才出现（UI 用例红的核心原因）。
export function showToast(message, front = false) {
  if (ready) return renderModule.showToast(message, front);
  showToastFallback(message);
}

export function log(message, type = "") {
  if (ready) return renderModule.log(message, type);
  pending.logs.push({ message, type });
  if (pending.logs.length > 40) pending.logs.shift();
}

export function textAt(message, x, y, color = "#eef3f4", size = 13) {
  if (ready) return renderModule.textAt(message, x, y, color, size);
  pending.texts.push({ message, x, y, color, size });
  if (pending.texts.length > 40) pending.texts.shift();
}

export function spark(x, y, color, count = 8) {
  if (ready) return renderModule.spark(x, y, color, count);
  pending.sparks.push({ x, y, color, count });
  if (pending.sparks.length > 40) pending.sparks.shift();
}

export function traceEvents(limit = 300) {
  return ready ? renderModule.traceEvents(limit) : [];
}

export function clearTraceEvents() {
  if (ready) renderModule.clearTraceEvents();
}

export function floatYAboveNameplate() {
  return ready ? renderModule.floatYAboveNameplate(...arguments) : -22;
}

export function floatYAbovePlayer() {
  return ready ? renderModule.floatYAbovePlayer(...arguments) : -30;
}

export function renderAll(options = {}) {
  if (ready) return renderModule.renderAll(options);
  pending.renderAll = options;
}

export function objectiveView() {
  return ready ? renderModule.objectiveView() : { step: "", title: "", text: "", complete: false };
}

export function renderTarget() {
  if (ready) renderModule.renderTarget();
  else pending.renderTarget = true;
}

export function renderPlayer() {
  if (ready) renderModule.renderPlayer();
  else pending.renderPlayer = true;
}

export function renderInventory() {
  if (ready) renderModule.renderInventory();
  else pending.renderInventory = true;
}

export function renderTravelConfirm(pendingTravel = null) {
  if (ready) renderModule.renderTravelConfirm(pendingTravel);
  else pending.renderTravelConfirm = { pending: pendingTravel };
}

export function renderKeybindPanel() {
  if (ready) renderModule.renderKeybindPanel();
}

export function spriteCacheStats() {
  return ready ? renderModule.spriteCacheStats() : { sprites: 0, spriteMB: 0, tints: 0, tintMB: 0, inFlight: 0 };
}

export function spriteHeight(entity) {
  if (ready) return renderModule.spriteHeight(entity);
  return entity?.boss ? 150 : 70;
}

export { canvas };
