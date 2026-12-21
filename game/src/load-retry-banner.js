// 0.11.161：加载失败时的「游戏内重试」条。
//
// 背景：懒分块（商店 / 绘制层 / 存档界面）失败后，之前的做法只是 toast 提示「请刷新页面（F5）」。
// 手机上没有 F5，这句话对玩家等于死路；而桌面上玩家也未必知道该刷。
// 这里给一个真正能点的重试：重试时加载器会换新的 URL（带 ?retry=N），绕开浏览器对失败 URL 的缓存。
//
// 样式全部内联：这条提示的用途就是「别的资源可能没到手」，不能反过来依赖 deferred CSS 才看得见。
const BANNER_ID = "loadRetryBanner";
let banner = null;
let textEl = null;
let buttonEl = null;
let currentRetry = null;
// 0.11.162：失败后不能只等玩家发现按钮——网络恢复（online 事件）或等够时间就自己试一次。
// 上界 3 次：弱网下反复自动重试会把带宽抢光，反而不如让玩家自己点。
let autoTimer = null;
let autoAttempts = 0;
const AUTO_DELAYS = [8000, 15000, 30000];
let retrying = false;

function ensureBanner() {
  if (banner && banner.isConnected) return banner;
  if (typeof document === "undefined") return null;
  banner = document.createElement("div");
  banner.id = BANNER_ID;
  banner.setAttribute("role", "alert");
  banner.hidden = true;
  banner.style.cssText = [
    "position:fixed",
    "left:50%",
    "bottom:calc(16px + env(safe-area-inset-bottom, 0px))",
    "transform:translateX(-50%)",
    "z-index:60",
    "display:flex",
    "align-items:center",
    "gap:10px",
    "max-width:min(420px,calc(100vw - 24px))",
    "padding:10px 12px",
    "border:1px solid rgba(231,179,107,0.55)",
    "border-radius:8px",
    "background:rgba(23,36,42,0.98)",
    "box-shadow:0 12px 30px rgba(0,0,0,0.45)",
    "color:#f0c98e",
    "font-size:12px",
    "line-height:1.5"
  ].join(";");
  textEl = document.createElement("span");
  textEl.id = "loadRetryText";
  buttonEl = document.createElement("button");
  buttonEl.type = "button";
  buttonEl.id = "loadRetryBtn";
  // 触摸目标按 44px 起步：这个按钮是失败场景下唯一出口，不能做成小字链接。
  buttonEl.textContent = "重试";
  buttonEl.style.cssText = [
    "flex:0 0 auto",
    "min-width:64px",
    "min-height:44px",
    "padding:0 14px",
    "border:1px solid rgba(231,179,107,0.65)",
    "border-radius:6px",
    "background:rgba(231,179,107,0.16)",
    "color:#f6d9ac",
    "font:inherit",
    "font-size:13px",
    "cursor:pointer"
  ].join(";");
  buttonEl.addEventListener("click", () => runRetry());
  banner.append(textEl, buttonEl);
  document.body.appendChild(banner);
  return banner;
}

async function runRetry() {
  if (!currentRetry || retrying) return;
  retrying = true;
  clearTimeout(autoTimer);
  autoTimer = null;
  if (buttonEl) {
    buttonEl.disabled = true;
    buttonEl.textContent = "重试中…";
  }
  try {
    await currentRetry();
    // 成功由调用方 hideLoadRetryBanner() 收起，这里不再动 DOM。
  } catch (error) {
    retrying = false;
    // 失败就还原按钮，让玩家能再点一次；具体错误由加载器自己记日志。
    if (buttonEl) {
      buttonEl.disabled = false;
      buttonEl.textContent = "重试";
    }
    if (textEl) textEl.textContent = "仍然失败，请检查网络后再试，或刷新页面（F5）";
    console.warn("[oneknife999] 重试仍然失败：", error);
    scheduleAuto();
    return;
  }
  retrying = false;
}

function scheduleAuto() {
  if (autoAttempts >= AUTO_DELAYS.length) return;
  const delay = AUTO_DELAYS[autoAttempts];
  autoAttempts += 1;
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => runRetry(), delay);
}

// 网络恢复时立刻补一次，不必等退避计时器。
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    if (banner && !banner.hidden) runRetry();
  });
}

// 显示失败条：message 给玩家看，retry 是「再加载一次」的工厂函数。
export function showLoadRetryBanner(message, retry) {
  const node = ensureBanner();
  if (!node) return;
  currentRetry = typeof retry === "function" ? retry : null;
  if (textEl) textEl.textContent = String(message || "资源加载失败");
  if (buttonEl) {
    buttonEl.disabled = !currentRetry;
    buttonEl.textContent = "重试";
    buttonEl.hidden = !currentRetry;
  }
  node.hidden = false;
  autoAttempts = 0;
  retrying = false;
  // 0.11.166：底部还有别的浮层（物品详情条）。它比这条低（z 26 < 60），
  // 通知一声让它在条上方重新落位，别让「拆解」被盖住。
  // 0.11.166：物品详情条（z 26）也在底部、比这条低——把它的 bottom 抬到本条上方，
  // 否则条一出现就把「拆解 / 关闭」整条盖住。取实测高度，换行/安全区变化都能跟上。
  syncSheetOffset();
  scheduleAuto();
}

// 「详情条底边偏移」写进 CSS 变量：条可见时留出条高 + 8px 间隙，不可见时归零。
function syncSheetOffset() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (!banner || banner.hidden) {
    root.style.setProperty("--sheet-bottom", "0px");
    return;
  }
  // 用「视口底 → 条顶」的距离，条自身离底边的间隙和安全区都已经算在里面。
  const rect = banner.getBoundingClientRect();
  root.style.setProperty("--sheet-bottom", `${Math.round(window.innerHeight - rect.top + 8)}px`);
}

// 成功了就把条子收掉，不留残影。
export function hideLoadRetryBanner() {
  currentRetry = null;
  retrying = false;
  autoAttempts = 0;
  clearTimeout(autoTimer);
  autoTimer = null;
  if (banner) banner.hidden = true;
  syncSheetOffset();
}
