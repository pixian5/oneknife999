// 0.11.265：深渊尽头庆典卡（懒加载 chunk）。
// 背景：无尽深层 F1–F330 是本作最后一段内容，但走到 F330 打完只有「每 10 层首通」的一条 toast，
// 玩家拿不到「打完了」的确认，也不知道 F331 之后不是漏了而是还没设计。
// 约束与 0.11.263 的百图庆典一致：整张卡落在懒包、**不 import 任何主包模块**
// （懒包 import 主包模块会被 rollup 拆成共用 chunk，触发 build-bundles 的
// 「main.js 静态依赖只有 vendor + start-map」硬约束）。所有数据由调用方以 state 传入。
//
// 不暂停游戏：F330 清层瞬间场上已清空（回响被击破才算通关），卡片覆盖在画面中央，
// 12 秒自动收起，点「继续」或点背景即可关闭。

import { deathProfile, topDeathCause } from "./death-cause.js";

const DIFFICULTY_LABEL = { normal: "常规", ember: "烬火", ashen: "灰烬" };
const CLASS_LABEL = { warrior: "战士", mage: "法师", taoist: "道士" };
// F330 是目前最后设计层，和主包 endgame.js 的 ABYSS_OPEN_MAX_FLOOR 对齐（懒包不能 import，故镜像常量）。
const APEX_FLOOR = 330;
const APEX_MILESTONES = APEX_FLOOR / 10;

let overlay = null;
let hideTimer = 0;

// 金币动辄几十万，不引 Intl（多一份 locale 数据），自己加千分位。
// 0.11.267：本趟用时（player.playSeconds，暂停不计）。与 campaign-clear-panel 同口径，
// 但本文件不许 import 主包模块，只能各存一份（两份都是懒包，不进首屏）。
function durText(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (total < 60) return "";
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  return hours ? `用时 ${hours} 小时 ${minutes} 分` : `用时 ${minutes} 分钟`;
}

const group = (value) => String(Math.max(0, Math.round(Number(value) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

function ensureOverlay() {
  if (overlay && document.body.contains(overlay)) return overlay;
  overlay = document.createElement("div");
  overlay.setAttribute("id", "abyssApex");
  overlay.style.cssText =
    // 0.11.386：同百图庆典卡——align-items:center 遇到高于视口的内容会上下两端都被裁且滚不到，
    // 改成 flex-start + 卡片 margin:auto（放得下照样居中，放不下可滚动）。
    "position:fixed;inset:0;z-index:60;display:flex;align-items:flex-start;justify-content:center;" +
    "background:radial-gradient(circle at 50% 38%,rgba(120,182,236,.18),rgba(5,7,11,.9) 62%);" +
    "backdrop-filter:blur(2px);padding:24px;overflow-y:auto;overscroll-behavior:contain;";

  const card = document.createElement("div");
  card.style.cssText =
    "max-width:560px;width:100%;margin:auto;border:1px solid rgba(120,182,236,.55);border-radius:16px;" +
    "background:linear-gradient(180deg,rgba(16,24,32,.98),rgba(10,13,18,.98));" +
    "box-shadow:0 24px 64px rgba(0,0,0,.62),0 0 0 1px rgba(120,182,236,.14) inset;" +
    "padding:26px 28px 22px;color:#dfe7ef;font-size:14px;line-height:1.6;";

  const title = document.createElement("h2");
  title.textContent = "一刀999 · 深渊尽头";
  title.style.cssText = "margin:0 0 6px;font-size:24px;letter-spacing:1px;color:#bfe0ff;text-align:center;";

  const sub = document.createElement("p");
  sub.setAttribute("id", "abyssApexSub");
  sub.style.cssText = "margin:0 0 16px;text-align:center;color:#8fa3b6;font-size:13px;";

  const stats = document.createElement("div");
  stats.setAttribute("id", "abyssApexStats");
  stats.style.cssText =
    "display:grid;grid-template-columns:repeat(3,1fr);gap:10px 14px;margin:0 0 16px;" +
    "padding:14px 16px;border-radius:12px;background:rgba(120,182,236,.08);";

  // 0.11.276：本趟收官小结（层数 / 层均 / 深层死亡 / 主要死因）。统计仍走 death-cause.js，
  // 本文件只负责拼一行字，懒包互 import 不进首屏。
  const run = document.createElement("p");
  run.setAttribute("id", "abyssApexRun");
  run.style.cssText =
    "margin:0 0 14px;padding:10px 12px;border-radius:10px;background:rgba(120,182,236,.06);" +
    "color:#c2cfdb;font-size:13px;text-align:center;line-height:1.55;";

  const tip = document.createElement("p");
  tip.setAttribute("id", "abyssApexTip");
  tip.style.cssText = "margin:0 0 16px;color:#c2cfdb;font-size:13px;";
  tip.innerHTML =
    "F330 是目前最后设计的一层。想继续变强可以换难度重打主线、刷深层祝福，或在深层里继续练装备；" + "后续扩层会直接从这里接着往上。";

  const close = document.createElement("button");
  close.setAttribute("id", "abyssApexClose");
  close.type = "button";
  close.textContent = "继续";
  close.style.cssText =
    "display:block;margin:0 auto;padding:9px 34px;border-radius:999px;cursor:pointer;" +
    "border:1px solid rgba(120,182,236,.7);background:rgba(120,182,236,.16);color:#bfe0ff;font-size:14px;";
  close.addEventListener("click", () => hide());

  card.append(title, sub, stats, run, tip, close);
  overlay.appendChild(card);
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

// 0.11.562：深渊尽头卡同样盖住顶栏且不拦键盘 Tab；清档回选职业页时立刻收起旧卡。
if (typeof window !== "undefined") window.addEventListener("oneknife:run-reset", hide);

// 0.11.276：本趟小结文案。抽成纯函数便于单测，DOM 侧只负责塞进 #abyssApexRun。
// 口径：层均 <3 层不报（样本太短）；死因只在「本趟深层死亡 ≥2 次」且能取到原因时报。
export function runSummary(state) {
  const p = state?.player || {};
  const floors = Math.max(0, Math.floor(Number(p.abyssFloors) || 0));
  if (!floors) return "";
  const parts = [`本趟清层 ${floors} 层`];
  const sec = Math.max(0, Number(p.abyssSec) || 0);
  if (floors >= 3 && sec) {
    const avg = Math.round(sec / floors);
    parts.push(avg < 90 ? `层均 ${avg} 秒` : `层均 ${(avg / 60).toFixed(1)} 分`);
  }
  const since = Math.max(0, Number(p.deaths) || 0) - Math.max(0, Number(p.abyssDeathsAt) || 0);
  if (since > 0) parts.push(`深层死亡 ${since} 次`);
  if (since >= 2) {
    const rows = (state?.diagnostics?.deaths || []).slice(-since);
    // 0.11.298：与设置面板「本趟深坑死法」、章末字幕同口径——≥2 类死法过门槛时报前两类，
    // 只有一类时保留「主要死因 X ×N」（收官小结是窄条，两类就要占两段文字，单类不必换词）。
    const profile = deathProfile(rows, { limit: 2, min: 2 });
    if (profile.length >= 2) parts.push(`死法 ${profile.map((row) => `${row.label}×${row.count}`).join(" · ")}`);
    else {
      const best = topDeathCause(rows);
      if (best) parts.push(`主要死因 ${best.label} ×${best.count}`);
    }
  }
  return parts.join(" · ");
}

// 0.11.270：击杀/死亡比（与百图庆典卡同口径）。注意：懒包之间**可以**互相 import，
// 只是不许 import 主包模块；早期注释写成「不许互相 import」是错的。
function kdCell(kills, deaths) {
  const k = Math.max(0, Math.round(Number(kills) || 0));
  const d = Math.max(0, Math.round(Number(deaths) || 0));
  const value = d ? `${(k / d).toFixed(1)} : 1` : "零死亡";
  return (
    // 0.11.386：窄屏三块加起来 226px > 内容盒，flex 不让换行就各自被压窄内折，读序被打乱。
    `<div style="grid-column:1/-1;display:flex;align-items:baseline;justify-content:center;flex-wrap:wrap;` +
    `gap:0 6px;row-gap:2px;padding-top:8px;border-top:1px solid rgba(120,182,236,.16)">` +
    `<span style="color:#7e8fa0;font-size:12px;white-space:nowrap">击杀/死亡比</span>` +
    `<span style="color:#e8f1f9;font-size:15px;font-weight:600;white-space:nowrap">${value}</span>` +
    `<span style="color:#6b7a88;font-size:12px;white-space:nowrap">（${group(k)} ÷ ${d}）</span>` +
    `</div>`
  );
}

function statCell(label, value, px = 16) {
  return (
    `<div style="min-width:0">` +
    `<div style="color:#7e8fa0;font-size:12px">${label}</div>` +
    `<div style="color:#e8f1f9;font-size:${px}px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${value}</div>` +
    `</div>`
  );
}

// 0.11.386：与 campaign-clear-panel 同口径（两份都在懒包，各自留一份，不进首屏）。
// 320 宽内容盒 184px → 三列每格 51px，「241,176」16px 要 58px，会被省略号静默吃掉。
const MIN_CELL = 60;
function fitStats(stats) {
  if (!stats || !stats.clientWidth) return { cols: 3, px: 16 };
  const content = stats.clientWidth - 32;
  const cols = content >= MIN_CELL * 3 + 28 ? 3 : 2;
  stats.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  const cell = (content - (cols - 1) * 14) / cols;
  return { cols, px: cell >= 70 ? 16 : 15 };
}

// state：主包运行时状态（只读）。返回 true 表示卡片已挂上。
export function show(state) {
  if (!state?.player) return false;
  const root = ensureOverlay();
  const player = state.player;
  const run = state.abyssRun || {};
  const blessings = Array.isArray(run.blessings) ? run.blessings : [];
  // 本轮祝福张数按「卡数 × 层数」累计，玩家视角的「拿到几张」就是堆叠总数。
  const blessingStacks = blessings.reduce((sum, entry) => sum + Math.max(1, Number(entry?.stacks) || 1), 0);
  const sub = root.querySelector("#abyssApexSub");
  if (sub) {
    const dur = durText(player.playSeconds);
    sub.textContent = `${DIFFICULTY_LABEL[state.difficulty] || "常规"}难度 · ${CLASS_LABEL[state.classId] || "未知职业"} · 无尽深层 ${APEX_FLOOR}/${APEX_FLOOR} 层${dur ? ` · ${dur}` : ""}`;
  }
  const stats = root.querySelector("#abyssApexStats");
  if (stats) {
    const { px } = fitStats(stats);
    stats.innerHTML = [
      statCell("最深深层", `F${Math.max(APEX_FLOOR, Number(state.abyssBest) || 0)}`, px),
      statCell("里程碑", `${APEX_MILESTONES}/${APEX_MILESTONES}`, px),
      statCell("本轮祝福", `${blessingStacks} 张`, px),
      statCell("累计死亡", `${Math.max(0, Number(player.deaths) || 0)} 次`, px),
      statCell("金币", group(player.gold), px),
      statCell("等级", `Lv.${player.level || 1}`, px),
      kdCell(player.kills, player.deaths)
    ].join("");
  }
  const runLine = root.querySelector("#abyssApexRun");
  if (runLine) {
    const summary = runSummary(state);
    runLine.textContent = summary;
    runLine.style.display = summary ? "" : "none";
  }
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => hide(), 12000);
  return true;
}

// 供测试与调试：卡片是否可见 + 渲染文本（断言字段而不依赖样式）。
export function visible() {
  return Boolean(overlay && document.body.contains(overlay));
}

export function text() {
  return overlay ? overlay.textContent.trim() : "";
}
