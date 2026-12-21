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
export function syncActionBarHeight(root = document.documentElement) {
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

// 仅测试与诊断用：读回当前写入的值。
export function actionBarHeight() {
  return lastHeight;
}
