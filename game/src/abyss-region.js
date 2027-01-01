// 0.11.317：深层区域导航（三段文案 + 「离开深层」入口）整段进懒包。
// 动机：这段模板是首屏 render-hud 里最长的一块，而它只在「当前在深层」时才会渲染；
// 首屏余量只剩两百多字节，把低频文案搬出首屏是最直接的省钱方式（口径见 tools/check-boot-budget.mjs）。
// 依赖：abyssGrowthText 来自已在首屏的 endgame.js，动态 import 不会再拉新请求。
import { ABYSS_OPEN_MAX_FLOOR, abyssGrowthText, abyssResumeFloor } from "./endgame.js";
// 0.11.323：离开深层要报清空几张祝福。runtime.state 已在首屏，lazy 只多加一个 import，首屏 0 字节。
import { state } from "./runtime.js";
import { keyLabel } from "./keybinds.js";

// 离开深层会丢什么：本趟祝福张数（`abyssRun` 只在深层内存在）。卡片面板选完卡也会调这个刷新，
// 否则站在已清层上，区域导航的签名没变不会重绘，玩家看到的是选卡前的旧张数。
// 0.11.554：张数按「叠层总数」算（与三选一页脚、深层尽头结算的「本轮祝福 N 张」同源）——
// 旧写法只取 blessings.length（种类数），坚韧×2 + 锋锐×1 会报 2 张，实际选了 3 张。
// 缺 stacks 的旧档条目按 1 张计，与深层尽头结算的兜底一致。
export function abyssLeaveLossText(blessings = state?.abyssRun?.blessings) {
  const count = (blessings || []).reduce((sum, entry) => sum + Math.max(1, Number(entry?.stacks) || 1), 0);
  return count ? `回主线 · 本趟 ${count} 张祝福清空` : "回主线 · 本趟没拿祝福，可直接回";
}

export function paintAbyssRegion(listEl, tipEl, floor, best, map, progress) {
  const { danger, dangerLabel } = map;
  const { kills, need, bossDefeated, completed } = progress;
  const atEnd = floor >= ABYSS_OPEN_MAX_FLOOR;
  const nextLabel = atEnd
    ? "已到内容尽头"
    : floor % 10 === 0 && !bossDefeated
      ? "击败本层回响后解锁"
      : completed
        ? `卡/按${keyLabel("travel")} 深入`
        : `完成目标后卡/按${keyLabel("travel")}`;
  if (tipEl) tipEl.textContent = `第 ${floor} 层 / 最深 ${best} 层`;
  listEl.innerHTML = [
    `<div class="region-node current" aria-current="true">
      <span class="region-name">F${String(floor).padStart(2, "0")} · ${map.name}</span>
      <span class="region-level">无尽深层 · 当前层</span>
      <span class="region-danger ${danger === "safe" ? "safe" : "danger"}">${dangerLabel}</span>
      <span class="region-progress ${completed ? "done" : ""}">${completed ? "本层已通关" : `进行中 ${kills}/${need}`}</span>
    </div>`,
    `<div class="region-node">
      <span class="region-name">${atEnd ? "内容尽头" : `F${String(floor + 1).padStart(2, "0")} · 下一层`}</span>
      <span class="region-level" title="深层倍率按基础值加法，不是每层复利">深层成长·${abyssGrowthText()}</span>
      <span class="region-progress">${nextLabel}</span>
    </div>`,
    // 第三格给「离开深层」：深层此前是单向门，玩家进深层后没有回主线的入口。
    // 0.11.323：只写「清空本趟祝福」等于让玩家盲赌——报出具体张数（0 张时改口，避免读成「0 张也要小心」）。
    `<button type="button" class="region-node region-leave" data-abyss-leave="1">
      <span class="region-name">离开深层</span>
      <span class="region-level">最深纪录 F${String(best).padStart(2, "0")} 保留</span>
      <span class="region-progress">${abyssLeaveLossText()}</span>
    </button>`
  ].join("");
}

// 0.11.319：主线区域导航补一格「继续深层」。
// 缺口：0.11.317 给了「离开深层」的回头路，但**回去没有路**——abyssFloor 归 0 之后按 T 只会沿主线出口走，
// 要重新进深层必须一路走到第 100 图再按 T（离开时若在别的主线图，等于要重走几十张图）。
// 有最深纪录就说明百图已通关、深层已解锁，此时主线导航最前面加一格，点一下直接回到 F<best+1>。
// 文案放懒包：首屏余量只剩三百多字节，这块只在「深层解锁过」的存档里才需要。
export function prependAbyssEntry(listEl, best, progress) {
  if (!listEl || listEl.querySelector("[data-abyss-enter]")) return;
  // 落点与 enterAbyss 同源：最深那层没打完就重打那层，不跳层（同一个 abyssResumeFloor）。
  const floor = abyssResumeFloor(best, progress);
  // 0.11.549：F330 已通关后 abyssResumeFloor 会算出 F331，但 F331 已被 ABYSS_OPEN_MAX_FLOOR 封存；
  // 继续渲染就会得到「下一层 F331」的死入口（点下去只弹不可进入）。尽头后不再补这一格。
  if (floor > ABYSS_OPEN_MAX_FLOOR) return;
  // 最深那层没打完时落点就是那层本身，别写「下一层」误导人（0.11.320）。
  const label =
    floor > (Number(best) || 0) ? `下一层 F${String(floor).padStart(2, "0")}` : `未完 F${String(floor).padStart(2, "0")} · 接着打`;
  listEl.insertAdjacentHTML(
    "afterbegin",
    `<button type="button" class="region-node region-enter" data-abyss-enter="1">
      <span class="region-name">继续深层</span>
      <span class="region-level">${label}</span>
      <span class="region-progress">最深 F${String(best).padStart(2, "0")} · 点此进入</span>
    </button>`
  );
}
