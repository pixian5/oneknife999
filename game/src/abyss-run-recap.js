// 0.11.325：离开深层后的「本趟回顾」卡（懒加载 chunk）。
// 背景：深层是最后一段内容，玩家离开时只有一条 toast「已离开深层（最深 F90 保留）」——
// 走了多少层、叠了哪些祝福、死了几次、下次从哪继续，全都没有收尾。
// 约束（与 0.11.265 深渊尽头卡一致）：卡只落在懒包，不把 DOM/CSS 塞进首屏；
// 懒包之间可以互相 import，但不许 import 主包模块——`runtime.js` 是例外里的例外，
// 它本身已在首屏 chunk 里（abyss-region.js 同做法），这里只读 state，不再拉新请求。
import { state } from "./runtime.js";
import { ABYSS_OPEN_MAX_FLOOR, abyssResumeFloor } from "./endgame.js";
import { getBlessing } from "./abyss-blessings.js";
import { deathProfile, topDeathCause } from "./death-cause.js";

let overlay = null;
let timer = 0;

// 祝福明细：名×层数，最多列 8 项，其余折成「另 N 张」，窄屏不许换两行以上。
export function blessingLine(blessings) {
  const rows = (blessings || [])
    .map((entry) => ({ name: getBlessing(entry?.id)?.name, stacks: Math.max(0, Number(entry?.stacks) || 0) }))
    .filter((row) => row.name && row.stacks);
  if (!rows.length) return "本趟没拿祝福";
  const head = rows
    .slice(0, 8)
    .map((row) => `${row.name}×${row.stacks}`)
    .join(" · ");
  const rest = rows.length - Math.min(8, rows.length);
  return rest > 0 ? `${head} · 另 ${rest} 张` : head;
}

// 0.11.549：回顾卡的「去哪继续」必须与实际落点同源（abyssResumeFloor）。
// 旧实现固定写「会接着打 F{best} 起的未完层」：最深那层已通关时，点「继续深层」实际落到 best+1；
// 到 F330 内容尽头后既没有下一层、主线也会给一个指向 F331 的死入口，不能再承诺继续。
export function recapTip(best = 0, progress = null) {
  const deepest = Math.max(0, Math.floor(Number(best) || 0));
  const resume = abyssResumeFloor(deepest, progress);
  if (resume > ABYSS_OPEN_MAX_FLOOR) return `祝福已清空；已到 F${ABYSS_OPEN_MAX_FLOOR} 内容尽头，暂无更深的层可继续。`;
  if (!deepest) return "祝福已清空；想继续就从主线区域导航点「继续深层」，会从 F1 开始。";
  if (resume > deepest) return `祝福已清空；想继续就从主线区域导航点「继续深层」，会从 F${resume} 接着打下一层。`;
  return `祝福已清空；想继续就从主线区域导航点「继续深层」，会接着打 F${resume} 起的未完层。`;
}

// 本趟投入：清层数 / 用时 / 深层死亡数 / 主要死法。口径与深渊尽头卡 runSummary 一致，
// 但这里读玩家存档的 abyssFloors / abyssSec / abyssDeathsAt（每次新行程归零）。
export function runStatsLine(player = {}) {
  const floors = Math.max(0, Math.floor(Number(player.abyssFloors) || 0));
  const sec = Math.max(0, Number(player.abyssSec) || 0);
  const parts = [];
  if (floors) parts.push(`本趟清层 ${floors} 层`);
  if (floors >= 3 && sec) parts.push(`层均 ${Math.round(sec / floors)} 秒`);
  const since = Math.max(0, Number(player.deaths) || 0) - Math.max(0, Number(player.abyssDeathsAt) || 0);
  if (since > 0) parts.push(`深层死亡 ${since} 次`);
  return parts.join(" · ");
}

function ensureOverlay() {
  if (overlay && document.body.contains(overlay)) return overlay;
  overlay = document.createElement("div");
  overlay.setAttribute("id", "abyssRunRecap");
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;" +
    "background:radial-gradient(circle at 50% 38%,rgba(120,182,236,.16),rgba(5,7,11,.88) 62%);" +
    "padding:24px;";

  const card = document.createElement("div");
  card.style.cssText =
    "max-width:480px;width:100%;border:1px solid rgba(120,182,236,.5);border-radius:16px;" +
    "background:linear-gradient(180deg,rgba(16,24,32,.98),rgba(10,13,18,.98));" +
    "box-shadow:0 24px 64px rgba(0,0,0,.6);padding:22px 24px 18px;color:#dfe7ef;font-size:14px;line-height:1.6;";

  const title = document.createElement("h2");
  title.textContent = "本趟深层 · 回顾";
  title.style.cssText = "margin:0 0 4px;font-size:20px;letter-spacing:1px;color:#bfe0ff;text-align:center;";

  const sub = document.createElement("p");
  sub.setAttribute("id", "abyssRunRecapSub");
  sub.style.cssText = "margin:0 0 14px;text-align:center;color:#8fa3b6;font-size:13px;";

  const stats = document.createElement("p");
  stats.setAttribute("id", "abyssRunRecapStats");
  stats.style.cssText =
    "margin:0 0 10px;padding:10px 12px;border-radius:10px;background:rgba(120,182,236,.08);" +
    "color:#c2cfdb;font-size:13px;text-align:center;";

  const bless = document.createElement("p");
  bless.setAttribute("id", "abyssRunRecapBless");
  bless.style.cssText =
    "margin:0 0 12px;padding:10px 12px;border-radius:10px;background:rgba(120,182,236,.05);" +
    "color:#c2cfdb;font-size:13px;line-height:1.5;";

  const tip = document.createElement("p");
  tip.setAttribute("id", "abyssRunRecapTip");
  tip.style.cssText = "margin:0 0 14px;color:#93a6b8;font-size:12.5px;";

  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "知道了";
  close.style.cssText =
    "display:block;margin:0 auto;padding:8px 30px;border-radius:999px;cursor:pointer;" +
    "border:1px solid rgba(120,182,236,.7);background:rgba(120,182,236,.16);color:#bfe0ff;font-size:14px;";
  close.addEventListener("click", () => hide());

  card.append(title, sub, stats, bless, tip, close);
  overlay.appendChild(card);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) hide();
  });
  document.body.appendChild(overlay);
  return overlay;
}

function hide() {
  if (timer) {
    clearTimeout(timer);
    timer = 0;
  }
  if (overlay) overlay.remove();
  overlay = null;
}

// 0.11.562：本趟回顾卡同样盖住顶栏且不拦键盘 Tab；清档回选职业页时立刻收起旧卡。
if (typeof window !== "undefined") window.addEventListener("oneknife:run-reset", hide);

// 由 main.js 的 leaveAbyss() 调用：run 是刚被清空的那趟行程（必须在置空前抓下来）。
export function showAbyssRunRecap({ run = null, floor = 0, best = 0 } = {}) {
  const el = ensureOverlay();
  const from = Math.max(0, Number(floor) || 0);
  const deepest = Math.max(0, Number(best) || 0);
  el.querySelector("#abyssRunRecapSub").textContent = from
    ? `离开时在第 ${from} 层 · 最深纪录 F${deepest} 保留`
    : `最深纪录 F${deepest} 保留`;
  const statsText = runStatsLine(state?.player || {});
  const statsEl = el.querySelector("#abyssRunRecapStats");
  statsEl.textContent = statsText || "本趟没有清层记录";
  statsEl.style.display = statsText ? "block" : "none";
  el.querySelector("#abyssRunRecapBless").textContent = `本趟祝福（已清空）：${blessingLine(run?.blessings)}`;
  // 死亡 ≥2 次才报死法，与设置面板 / 章末字幕同口径（一次死亡大概率是意外，不归纳）。
  const rows = (state?.diagnostics?.deaths || []).slice(-8);
  const profile = deathProfile(rows, { limit: 2, min: 2 });
  const cause = profile.length >= 2 ? profile.map((row) => `${row.label}×${row.count}`).join(" · ") : (topDeathCause(rows) || {}).label;
  el.querySelector("#abyssRunRecapTip").textContent = (cause ? `近期死法：${cause}。` : "") + recapTip(deepest, state?.mapProgress);
  if (timer) clearTimeout(timer);
  timer = setTimeout(hide, 12000);
}
