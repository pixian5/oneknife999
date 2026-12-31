// 0.11.168：底部浮层的定位基准。
//
// 背景：`.toast` 的 `bottom` 一直是写死的 100px。桌面能力条是 fixed 的 109px 高，
// 手机上能力条改成了 static 的 150px 高，于是：
//   桌面 1280×800 → toast 底边比能力条顶边低 10px（贴着边框）；
//   手机 390×640 → toast 底边比能力条顶边低 51px（整条压在技能键 / 攻击键上）。
// 「再次点击强化」这种两步确认就靠 toast 报价格与成功率，被压在按键上很难读。
//
// 做法：把能力条实测高度写成 CSS 变量 `--actionbar-h`，`.toast` 的 bottom 改成
// `calc(var(--actionbar-h) + 12px)`，随能力条高度（横竖屏、320 窄屏）自动贴合。
// 只测量不改布局，能力的 ResizeObserver 也只在高度真变时写一次变量。

const ACTION_BAR_SELECTOR = ".action-bar";
const DEFAULT_ACTION_BAR_HEIGHT = 88; // 与 CSS 兜底值一致：88 + 12 = 旧的 100px

let lastHeight = -1;

// 同步一次能力条高度到 `--actionbar-h`。高度没变就不写，避免每帧触发样式重算。
function syncActionBarHeight(root = document.documentElement) {
  const bar = document.querySelector(ACTION_BAR_SELECTOR);
  if (!bar) return null;
  const height = Math.round(bar.getBoundingClientRect().height) || DEFAULT_ACTION_BAR_HEIGHT;
  if (height === lastHeight) return height;
  lastHeight = height;
  root.style.setProperty("--actionbar-h", `${height}px`);
  return height;
}

// 启动时挂上：先同步一次，再跟随能力条尺寸（换设备方向、选职业后重排都会触发）。
export function trackActionBarHeight(root = document.documentElement) {
  const bar = document.querySelector(ACTION_BAR_SELECTOR);
  if (!bar) return;
  syncActionBarHeight(root);
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => syncActionBarHeight(root));
    observer.observe(bar);
  }
  window.addEventListener("resize", () => syncActionBarHeight(root), { passive: true });
}

// 0.11.494：顶栏高度同样写进 CSS 变量 `--topbar-h`。
//
// 背景：小屏（portrait）商店卡是整张 `position: fixed` 卡片、`top: 8px`，而小屏顶栏只有 33–43px 高，
// 于是商店一开，顶栏「技能 / 难度 / 图鉴 / 设置 / 音效」五个按钮全被卡片盖住——键盘还能 Tab 到它们
// （0.11.491 把顶栏纳入了商店作用域），手指却点不到，同一件事两种可达性。
// 做法：把顶栏实测高度写成 `--topbar-h`，商店卡的 `top` 改成 `calc(var(--topbar-h) + 6px)`，卡片从顶栏
// 下方开始，顶栏按钮重新可点。横屏（顶栏 36px）同样适用；顶栏在小屏会换行，所以用 ResizeObserver 跟着改。

const TOP_BAR_SELECTOR = ".topbar";
const DEFAULT_TOP_BAR_HEIGHT = 0; // 与 CSS 兜底值一致：没测到时卡片仍贴顶 6px，不至于突然下掉一截

let lastTopBarHeight = -1;

function syncTopBarHeight(root = document.documentElement) {
  const bar = document.querySelector(TOP_BAR_SELECTOR);
  if (!bar) return null;
  const height = Math.round(bar.getBoundingClientRect().height) || DEFAULT_TOP_BAR_HEIGHT;
  if (height === lastTopBarHeight) return height;
  lastTopBarHeight = height;
  root.style.setProperty("--topbar-h", `${height}px`);
  return height;
}

// 启动时挂上：先同步一次，再跟随顶栏尺寸（换设备方向、小屏顶栏换行都会触发）。
export function trackTopBarHeight(root = document.documentElement) {
  const bar = document.querySelector(TOP_BAR_SELECTOR);
  if (!bar) return;
  syncTopBarHeight(root);
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => syncTopBarHeight(root));
    observer.observe(bar);
  }
  window.addEventListener("resize", () => syncTopBarHeight(root), { passive: true });
}

// 0.11.496：地图栏（顶栏下面那一条标题 + 停靠目标卡）也要让出来。
//
// 背景：`--topbar-h` 只让出了顶栏，地图栏仍在商店卡下面。0.11.202 起极矮画布的目标卡会「停靠」进
// `.map-header` 右端（320×480、844×390 等），于是商店一开就把「当前在打什么 + 8/8」整条盖住：
// 实测 844×390 停靠卡 597–832 / 42–56 完全落在商店卡 496–836 / 44–310 里，320×480 连地图标题一起被盖。
// 做法：把「顶栏下沿 → 地图栏下沿」这段实际占位写成 `--mapheader-h`，商店卡的 `top` 再加这一项。
// 用「地图栏下沿减顶栏下沿」而不是「地图栏自身高度」，是因为地图栏与顶栏之间还有一段 gap，
// 只量高度会让卡片上沿落在 gap 里、跟标题擦边。

const MAP_HEADER_SELECTOR = ".map-header";
const DEFAULT_MAP_HEADER_BAND = 0; // 与 CSS 兜底值一致：没测到时卡片仍从顶栏下方开始

let lastMapHeaderBand = -1;

function syncMapHeaderBand(root = document.documentElement) {
  const header = document.querySelector(MAP_HEADER_SELECTOR);
  if (!header) return null;
  const headerRect = header.getBoundingClientRect();
  const bar = document.querySelector(TOP_BAR_SELECTOR);
  const barBottom = bar ? bar.getBoundingClientRect().bottom : 0;
  // 地图栏被隐藏（display:none）时高度为 0，这里归零，卡片回落到「顶栏 + 常量」的老位置。
  const band = headerRect.height > 0 ? Math.max(0, Math.round(headerRect.bottom - barBottom)) : DEFAULT_MAP_HEADER_BAND;
  if (band === lastMapHeaderBand) return band;
  lastMapHeaderBand = band;
  root.style.setProperty("--mapheader-h", `${band}px`);
  return band;
}

// 启动时挂上：先同步一次，再跟随地图栏与顶栏尺寸（换设备方向、标题换行、停靠态切换都会触发）。
export function trackMapHeaderBand(root = document.documentElement) {
  const header = document.querySelector(MAP_HEADER_SELECTOR);
  if (!header) return;
  syncMapHeaderBand(root);
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => syncMapHeaderBand(root));
    observer.observe(header);
    const bar = document.querySelector(TOP_BAR_SELECTOR);
    if (bar) observer.observe(bar);
  }
  window.addEventListener("resize", () => syncMapHeaderBand(root), { passive: true });
}
