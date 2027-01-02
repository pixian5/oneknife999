// 0.11.263：百图通关庆典卡（懒加载 chunk）。
// 背景：第 100 关此前只有一条 toast「恭喜通关：一刀999 百图征途完成」+ 一行 log，
// 对一款 100 关 + 三难度 + 无尽深层的刷图游戏来说，这是整个战役最该有分量的一刻，却是最空的。
// 约束：首屏余量只剩 200B 上下，所以整张卡必须落在懒包，且**不 import 任何主包模块**
// （懒包 import 主包模块会被 rollup 拆成共用 chunk，直接触发 build-bundles 的
// 「main.js 静态依赖只有 vendor + start-map」硬约束）。所有数据由调用方以 state 传入。
//
// 不暂停游戏：主线通关瞬间场上敌人都已清空（最快要 28–45 秒后才重生），
// 所以这里不做暂停逻辑（暂停要回到主包，字节与耦合都不划算），卡片覆盖在画面中央，
// 12 秒自动收起，点「继续」或背景即可关闭。

// 0.11.534：通关庆典卡里的「按 T 深入」随可改键的「前往出口」同步；keybinds 属于 vendor 共享模块。
import { keyLabel } from "./keybinds.js";

const DIFFICULTY_LABEL = { normal: "常规", ember: "烬火", ashen: "灰烬" };
const CLASS_LABEL = { warrior: "战士", mage: "法师", taoist: "道士" };

let overlay = null;
let hideTimer = 0;

function ensureOverlay() {
  if (overlay && document.body.contains(overlay)) return overlay;
  overlay = document.createElement("div");
  overlay.setAttribute("id", "campaignClear");
  overlay.style.cssText =
    // 0.11.386：align-items:center + 超高内容 = 上下两端被裁且滚不到（320×480 卡片 542px、844×390 418px 都中招）。
    // 改成 align-items:flex-start + 卡片 margin:auto：内容放得下时照样垂直居中，放不下时可滚动。
    "position:fixed;inset:0;z-index:60;display:flex;align-items:flex-start;justify-content:center;" +
    "background:radial-gradient(circle at 50% 40%,rgba(231,179,107,.16),rgba(6,8,12,.88) 62%);" +
    "backdrop-filter:blur(2px);padding:24px;overflow-y:auto;overscroll-behavior:contain;";

  const card = document.createElement("div");
  card.style.cssText =
    "max-width:560px;width:100%;margin:auto;border:1px solid rgba(231,179,107,.55);border-radius:16px;" +
    "background:linear-gradient(180deg,rgba(26,22,17,.98),rgba(14,13,12,.98));" +
    "box-shadow:0 24px 64px rgba(0,0,0,.6),0 0 0 1px rgba(231,179,107,.12) inset;" +
    "padding:26px 28px 22px;color:#e8e2d6;font-size:14px;line-height:1.6;";

  const title = document.createElement("h2");
  title.textContent = "一刀999 · 百图征途完成";
  title.style.cssText = "margin:0 0 6px;font-size:24px;letter-spacing:1px;color:#f4d9a6;text-align:center;";

  const sub = document.createElement("p");
  sub.setAttribute("id", "campaignClearSub");
  sub.style.cssText = "margin:0 0 16px;text-align:center;color:#a89b86;font-size:13px;";

  const stats = document.createElement("div");
  stats.setAttribute("id", "campaignClearStats");
  stats.style.cssText =
    "display:grid;grid-template-columns:repeat(3,1fr);gap:10px 14px;margin:0 0 16px;" +
    "padding:14px 16px;border-radius:12px;background:rgba(231,179,107,.07);";

  const tip = document.createElement("p");
  tip.setAttribute("id", "campaignClearTip");
  tip.style.cssText = "margin:0 0 16px;color:#c9bda8;font-size:13px;";
  tip.innerHTML = `战役已全部结束。按 <b style="color:#f4d9a6">${keyLabel("travel")}</b>（或走进东侧出口）可深入<b style="color:#f4d9a6">无尽深层</b>：层数越高怪物越强、掉落越好，每 10 层一次里程碑。`;

  const close = document.createElement("button");
  close.setAttribute("id", "campaignClearClose");
  close.type = "button";
  close.textContent = "继续";
  close.style.cssText =
    "display:block;margin:0 auto;padding:9px 34px;border-radius:999px;cursor:pointer;" +
    "border:1px solid rgba(231,179,107,.7);background:rgba(231,179,107,.16);color:#f4d9a6;font-size:14px;";
  close.addEventListener("click", () => hide());

  card.append(title, sub, stats, tip, close);
  overlay.appendChild(card);
  // 点背景也能关：通关后玩家最常见的动作就是「赶紧去看深层」，不该强迫找按钮。
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) hide();
  });
  document.body.appendChild(overlay);
  return overlay;
}

function hide() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = 0;
  }
  if (overlay) overlay.remove();
  overlay = null;
}

// 0.11.562：卡片 z-index 60 盖住顶栏且不拦键盘 Tab，玩家仍可聚焦被遮住的「重置」清档；
// 清档回选职业页时必须立刻收起旧通关卡（与章末横幅一致走主包拆局广播），不能残留到 12 秒自动隐藏。
if (typeof window !== "undefined") window.addEventListener("oneknife:run-reset", hide);

// 金币动辄 24 万，不加千分位很难一眼读出量级（不引 Intl，避免多一份 locale 数据）。
const group = (value) => String(Math.max(0, Math.round(Number(value) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

// 0.11.267：本趟用时（player.playSeconds，暂停不计）。0 或缺失时不显示，避免新档误报「0 分钟」。
function durText(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (total < 60) return "";
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  return hours ? `用时 ${hours} 小时 ${minutes} 分` : `用时 ${minutes} 分钟`;
}

// 0.11.270：击杀/死亡比——跨整行的一条汇总（6 格已占满 2 行，第 7 格通栏读起来像小结而不是补丁）。
// 零死亡显示「零死亡」而不是 ∞：这是夸奖，不是数值。
function kdCell(kills, deaths) {
  const k = Math.max(0, Math.round(Number(kills) || 0));
  const d = Math.max(0, Math.round(Number(deaths) || 0));
  const value = d ? `${(k / d).toFixed(1)} : 1` : "零死亡";
  return (
    // 0.11.386：窄屏（320 宽、内容盒 182px）三块加起来 226px，flex 不让换行就各自被压窄内折，
    // 读成「击杀/死亡」「比」「10.6 :」「1」「（1,402 ÷」「132）」。改成一整块可换行、每块 nowrap。
    `<div style="grid-column:1/-1;display:flex;align-items:baseline;justify-content:center;flex-wrap:wrap;` +
    `gap:0 6px;row-gap:2px;padding-top:8px;border-top:1px solid rgba(231,179,107,.16)">` +
    `<span style="color:#8d8272;font-size:12px;white-space:nowrap">击杀/死亡比</span>` +
    `<span style="color:#f0e6d4;font-size:15px;font-weight:600;white-space:nowrap">${value}</span>` +
    `<span style="color:#7d7364;font-size:12px;white-space:nowrap">（${group(k)} ÷ ${d}）</span>` +
    `</div>`
  );
}

function statCell(label, value, px = 16) {
  return (
    `<div style="min-width:0">` +
    `<div style="color:#8d8272;font-size:12px">${label}</div>` +
    `<div style="color:#f0e6d4;font-size:${px}px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${value}</div>` +
    `</div>`
  );
}

// 0.11.386：列数与数值字号按**实测**内容盒宽决定，而不是猜视口。
// 320 宽时内容盒 184px → 三列每格 51px，而「241,176」在 16px 下要 58px，
// 被 text-overflow:ellipsis 静默截成「241,...」；900 屏没有这一档，所以只有 320 档中招。
const MIN_CELL = 60; // 六位带千分位「241,176」在 16px 下 58.3px，留 1.7px 余量
function fitStats(stats) {
  if (!stats || !stats.clientWidth) return { cols: 3, px: 16 };
  const content = stats.clientWidth - 32; // 左右各 16px 内边
  const cols = content >= MIN_CELL * 3 + 28 ? 3 : 2;
  stats.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  const cell = (content - (cols - 1) * 14) / cols;
  // 每格不足 70px 时数值降到 15px：七位带千分位「2,241,176」约 64px，65px 格里也塞得下。
  return { cols, px: cell >= 70 ? 16 : 15 };
}

// state：主包的运行时状态（只读使用）。返回 true 表示卡片已挂上。
export function show(state) {
  if (!state?.player) return false;
  const root = ensureOverlay();
  const player = state.player;
  const sub = root.querySelector("#campaignClearSub");
  if (sub) {
    const dur = durText(player.playSeconds);
    sub.textContent = `${DIFFICULTY_LABEL[state.difficulty] || "常规"}难度 · ${CLASS_LABEL[state.classId] || "未知职业"} · 100 张地图 / 100 名区域首领${dur ? ` · ${dur}` : ""}`;
  }
  const stats = root.querySelector("#campaignClearStats");
  if (stats) {
    const { px } = fitStats(stats);
    stats.innerHTML = [
      statCell("最终等级", `Lv.${player.level || 1}`, px),
      statCell("累计击杀", group(player.kills), px),
      statCell("累计死亡", `${Math.max(0, Number(player.deaths) || 0)} 次`, px),
      statCell("金币", group(player.gold), px),
      statCell("首领印记", group(player.marks), px),
      statCell("最深深层", `${Math.max(0, Number(state.abyssBest) || 0)} 层`, px),
      kdCell(player.kills, player.deaths)
    ].join("");
  }
  // 自动收起：给「看完就走」的玩家兜底；重复调用重置计时，不叠卡片。
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => hide(), 12000);
  return true;
}

// 供测试与调试：卡片当前是否可见 + 渲染出的纯文本（便于断言字段而不依赖样式）。
export function visible() {
  return Boolean(overlay && document.body.contains(overlay));
}

export function text() {
  return overlay ? overlay.textContent.trim() : "";
}
