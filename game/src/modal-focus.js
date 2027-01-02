// 0.11.470：浮层焦点陷阱。
//
// 问题：四个信息浮层（图鉴/设置/技能/难度）和深渊三选一、职业选择都声明了 `aria-modal="true"`，
// 但焦点根本没进浮层——`qa:focus` 实测：点开图鉴后按 Tab，焦点落在顶栏「设置 → 音效 → 导出 → 导入」，
// 也就是键盘用户既够不到浮层内容，又能在「模态」浮层开着的时候操作背后的顶栏。
//
// 做法（不改各浮层的开关代码，只观察它们）：
//   - MutationObserver 盯这批浮层的 `class` 属性：出现/消失 `.hidden` 即视为开/关。
//   - 打开时：记住原来的焦点元素 → 把焦点给浮层里第一个可聚焦元素（`preventScroll` 不跳屏）。
//   - 关闭时：焦点还给原来那个元素（它还在就还，不在就不动）。
//   - 浮层开着时捕获阶段拦 Tab / Shift+Tab：在浮层内的可聚焦元素之间循环。
//
// 只处理 Tab 与焦点复位，Escape / 点击遮罩关闭仍走 input.js 原有路径，避免两套逻辑打架。
// 0.11.565：换图确认层（travelConfirm，低等级进高压图时弹出）同样是 aria-modal 对话框，
// 加入焦点陷阱，避免 Tab 跑到顶栏/动作条、焦点留在 body 导致键盘用户无法用 Enter 确认或取消。
const MODAL_IDS = ["classModal", "bestiaryModal", "settingsModal", "skillModal", "difficultyModal", "abyssBlessingModal", "travelConfirm"];

// 0.11.471：物品详情条不走 `.hidden` 类，它用 inline `display` 开关（见 input.js closeItemSheet）。
// 单独观察它的 style 属性，打开判定为 computed display !== "none"。
const SHEET_ID = "itemSheet";

// 0.11.477：暂停遮罩（#pauseOverlay）也算键盘作用域。
// 它是个普通 div（role=button、tabindex=0），开关只切 `.hidden`，不在 MODAL_IDS 里；
// 但暂停时 `body.paused` 只关掉了动作条的 pointer-events，Tab 照样能落进去：
// 实测暂停后 Tab 一路是「区域列表 → 普攻 → 五个技能键」，全是按了没反应的死站，
// 键盘用户要从暂停里出来只能盲按 Esc。
// 这里只借它的可见性「圈住 Tab」；开合时的焦点交接仍由 main.js 的 setPaused 独占（0.11.476），
// 不把遮罩塞进 activate/deactivate，避免两套逻辑抢同一份 restoreTo。
const PAUSE_ID = "pauseOverlay";

// 0.11.491：商店卡（`#shopCard`）开着时也是「暂停 + 不能乱按」的形态，但它的暂停遮罩被抑制
// （`PAUSE_OVERLAY_SUPPRESSED_REASONS` 含 `shop`），于是 `pauseScope()` 返回 null、Tab 完全不设圈：
// 实测按 F 开店后 Tab 能一路走到动作条 —— 普攻 / 六个技能 / 大招 / 传送在 reason=shop 时全被 input.js
// 拒绝，只弹一条「游戏已暂停」，跟 0.11.477 修掉的暂停 8 个死站是同一类问题。
// 作用域与暂停完全同构：商店卡内可操作 + 顶栏（设置 / 图鉴 / 音效 / 技能面板暂停中仍放行）。
// 背包格、装备格、区域节点不纳入：背包/装备是纯 click 交互，但在暂停里配它们缺少可用性理由，
// 关店后操作即可；区域节点的传送在暂停中被拒，属死站。
const SHOP_ID = "shopCard";

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// 浮层内「真的能聚焦」的元素：可见、有尺寸、（作用域场景下）没被别的层盖住。
// 0.11.493：`occlusion` 打开时补一道 hit-test——元素中心点必须命中它自己或它的后代。
// 起因：320×480 开店后商店卡是 `position: fixed; z-index: 18` 的全屏浮层，卡片顶部 sticky 的
// `.section-heading` 正好盖住顶栏，Tab 圈却仍把顶栏 5 个按钮算进来：焦点环画在卡片标题背后，
// 键盘用户看不见自己停在哪，触摸也点不到那些位置。
// 只在「作用域」里开启（暂停/商店），activate() 的模态首站不启用——浮层刚切 `.hidden` 那一帧
// 还没绘制，hit-test 会误判成「被盖住」而丢掉首站焦点。
function focusablesIn(root, { occlusion = false } = {}) {
  const out = [];
  for (const el of root.querySelectorAll(FOCUSABLE)) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) continue;
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none") continue;
    // 滚出可视区的站点不算被遮挡：它只是需要补一次滚动（见 revealInScrollers）。
    // 漏这一步会把「200 金币」这类卡片下沿的按钮直接从 Tab 圈里删掉——比看不见更糟。
    if (occlusion && !clippedByScroller(el)) {
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      if (hit && hit !== el && !el.contains(hit)) continue;
    }
    out.push(el);
  }
  return out;
}

// 0.11.492：`focus({ preventScroll: true })` 只保证「不跳屏」，但滚动容器里的站点会停在可视区外——
// 320×480 的商店卡内容 1755px、可视 273px（`overflow-y: auto`），Tab 到第 6 站「200 金币」时按钮
// 下半截已经落到卡片外，焦点环只有一半；内容再多就直接看不见自己停在哪。
// 这里只在「真的露不出来」时补滚动：逐层看可滚动祖先（overflow-y auto/scroll），把 scrollTop 挪到
// 刚好露出元素（+8px 余量）。**不动 window 页面滚动**——那是整页跳屏，比看不见更糟。
const REVEAL_GAP = 8;

// 元素是不是被某个可滚动祖先裁掉了（需要补滚动才露得出来）。
function clippedByScroller(el) {
  let node = el.parentElement;
  const inner = el.getBoundingClientRect();
  while (node && node !== document.body && node !== document.documentElement) {
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) {
      const outer = node.getBoundingClientRect();
      return inner.top < outer.top || inner.bottom > outer.bottom;
    }
    node = node.parentElement;
  }
  return false;
}

function revealInScrollers(el) {
  let node = el.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) {
      const outer = node.getBoundingClientRect();
      const inner = el.getBoundingClientRect();
      if (inner.top < outer.top) node.scrollTop -= outer.top - inner.top + REVEAL_GAP;
      else if (inner.bottom > outer.bottom) node.scrollTop += inner.bottom - outer.bottom + REVEAL_GAP;
    }
    node = node.parentElement;
  }
}

// 焦点 + 保可见：先 focus（不跳屏），再把滚动容器挪到露出它。
function focusAndReveal(el) {
  if (!el || typeof el.focus !== "function") return;
  el.focus({ preventScroll: true });
  revealInScrollers(el);
}

// 详情条此刻是不是开着的（inline display 控制的「模态条」）。
function sheetOpen() {
  const el = document.getElementById(SHEET_ID);
  if (!el) return null;
  return getComputedStyle(el).display !== "none" ? el : null;
}

// 暂停遮罩此刻是不是开着的（只切 `.hidden`）。
function pauseOpen() {
  const el = document.getElementById(PAUSE_ID);
  if (!el || el.classList.contains("hidden")) return null;
  return el;
}

// 当前最上层的可见面板：详情条压在上面时优先它，其余按 DOM 顺序取最后一个可见的。
function topModal() {
  const sheet = sheetOpen();
  if (sheet) return sheet;
  let found = null;
  for (const id of MODAL_IDS) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains("hidden")) found = el;
  }
  return found;
}

// 商店作用域：商店卡 + 顶栏（与 pauseScope 同构，理由见 SHOP_ID 上方注释）。
function shopOpen() {
  const el = document.getElementById(SHOP_ID);
  if (!el || el.classList.contains("hidden")) return null;
  return el;
}

function shopScope() {
  const shop = shopOpen();
  if (!shop) return null;
  const list = focusablesIn(shop, { occlusion: true });
  const top = document.querySelector(".top-actions");
  if (top) list.push(...focusablesIn(top, { occlusion: true }));
  return list;
}

// 暂停时真正「按了有用」的东西：遮罩里的继续键 + 顶栏（设置/音效/面板在暂停中一律放行，
// 见 input.js 的 panelOnly）。动作条与区域列表暂停时全被拒绝（只弹一条「游戏已暂停」提示），
// 所以不能把它们算进 Tab 序列——那就是 0.11.477 前实测的 8 个死站。
function pauseScope() {
  const overlay = pauseOpen();
  if (!overlay) return null;
  const list = focusablesIn(overlay, { occlusion: true });
  const top = document.querySelector(".top-actions");
  if (top) list.push(...focusablesIn(top, { occlusion: true }));
  if (!list.length && overlay.matches(FOCUSABLE)) list.push(overlay);
  return list;
}

let restoreTo = null;
let activeModal = null;

function activate(modal) {
  if (activeModal === modal) return;
  activeModal = modal;
  if (!restoreTo || !restoreTo.isConnected) restoreTo = document.activeElement;
  const list = focusablesIn(modal);
  const first = list[0] || modal;
  if (!modal.hasAttribute("tabindex")) modal.setAttribute("tabindex", "-1");
  focusAndReveal(first);
}

function deactivate(modal) {
  if (activeModal !== modal) return;
  activeModal = null;
  const back = restoreTo;
  restoreTo = null;
  if (back && back.isConnected && typeof back.focus === "function") back.focus({ preventScroll: true });
}

function onKeyDown(event) {
  if (event.key !== "Tab" || event.repeat) return;
  // 0.11.485：暂停 + 浮层叠着时，作用域是那个浮层。
  // 之前是「暂停优先」（paused ? null : topModal()），于是暂停里按 K 开技能面板后，
  // Tab 序列只有「继续游戏 → 顶栏 9 个按钮」，画面最上层的面板内容一个都够不到，只能盲按 Esc。
  // 浮层 z-index 10 恒高于遮罩 z-index 8，可见浮层存在即说明它盖在遮罩之上，作用域归它。
  const modal = topModal();
  const paused = modal ? null : pauseScope();
  // 0.11.491：商店卡没有遮罩（reason=shop 时遮罩被抑制），暂停作用域取不到它，单独补一层。
  const shop = modal || paused ? null : shopScope();
  if (!paused && !shop && !modal) return;
  const list = paused || shop || focusablesIn(modal);
  if (!list.length && modal && modal.matches(FOCUSABLE)) list.push(modal);
  if (!list.length) return;
  event.preventDefault();
  event.stopPropagation();
  const index = list.indexOf(document.activeElement);
  const dir = event.shiftKey ? -1 : 1;
  let next;
  if (index === -1) {
    next = dir > 0 ? list[0] : list[list.length - 1];
  } else {
    next = list[(index + dir + list.length) % list.length];
  }
  focusAndReveal(next);
}

export function installModalFocus() {
  if (typeof document === "undefined" || window.__modalFocusInstalled) return;
  window.__modalFocusInstalled = true;
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      const el = record.target;
      if (el.id === SHEET_ID) {
        if (sheetOpen()) activate(el);
        else deactivate(el);
        continue;
      }
      if (!MODAL_IDS.includes(el.id)) continue;
      const open = !el.classList.contains("hidden");
      if (open) activate(el);
      else deactivate(el);
    }
  });
  for (const id of MODAL_IDS) {
    const el = document.getElementById(id);
    if (el) observer.observe(el, { attributes: true, attributeFilter: ["class"] });
  }
  const sheet = document.getElementById(SHEET_ID);
  if (sheet) observer.observe(sheet, { attributes: true, attributeFilter: ["style"] });
  // 0.11.491：商店卡只切 `.hidden`。开合时不动焦点（它不像模态那样接管焦点），只让 Tab 圈跟着变。
  const shop = document.getElementById(SHOP_ID);
  if (shop) observer.observe(shop, { attributes: true, attributeFilter: ["class"] });
  // 捕获阶段：比 input.js / abyss 面板的 keydown 更早，Tab 不会漏到后台按钮上。
  window.addEventListener("keydown", onKeyDown, true);
  // 首次加载时职业卡就是开着的（classModal 不带 .hidden），补一次激活。
  const current = topModal();
  if (current) activate(current);
}
