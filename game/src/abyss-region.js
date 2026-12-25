// 0.11.317：深层区域导航（三段文案 + 「离开深层」入口）整段进懒包。
// 动机：这段模板是首屏 render-hud 里最长的一块，而它只在「当前在深层」时才会渲染；
// 首屏余量只剩两百多字节，把低频文案搬出首屏是最直接的省钱方式（口径见 tools/check-boot-budget.mjs）。
// 依赖：abyssGrowthText 来自已在首屏的 endgame.js，动态 import 不会再拉新请求。
import { ABYSS_OPEN_MAX_FLOOR, abyssGrowthText } from "./endgame.js";

export function paintAbyssRegion(listEl, tipEl, floor, best, map, progress) {
  const { danger, dangerLabel } = map;
  const { kills, need, bossDefeated, completed } = progress;
  const atEnd = floor >= ABYSS_OPEN_MAX_FLOOR;
  const nextLabel = atEnd
    ? "已到内容尽头"
    : floor % 10 === 0 && !bossDefeated
      ? "击败本层回响后解锁"
      : completed
        ? "卡/按T 深入"
        : "完成目标后卡/按T";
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
    `<button type="button" class="region-node region-leave" data-abyss-leave="1">
      <span class="region-name">离开深层</span>
      <span class="region-level">最深纪录 F${String(best).padStart(2, "0")} 保留</span>
      <span class="region-progress">回主线 · 清空本趟祝福</span>
    </button>`
  ].join("");
}
