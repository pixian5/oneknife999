// 0.11.294：通关收尾文案懒包。
// 背景：首屏余量只剩 276B（0.11.293），而「剧情揭示 / 下一关指引 / 百图征途完成 / 深层解锁」
// 这四条文案每张图**只在通关那一次**跑（主线共 100 次），却常驻在首屏 main.js 里。
// 这里只做纯文案拼装：状态变更（发奖励、弹章末横幅、灰烬抽取）仍留在 main.js，
// 所以即使懒包加载失败（离线首访），玩家也只是看不到这几行日志，不会丢奖励。
import { fmtCount } from "./util.js";
import { keyLabel } from "./keybinds.js";

export function announceMapClear({ mapName, reveal, exitText, nextName, gold, marks, log, showToast }) {
  log(`<b>剧情揭示</b>：${reveal}`, "loot");
  if (nextName) {
    log(`<b>${mapName}通关</b>：${fmtCount(gold)} 金币、${fmtCount(marks)} 印记已发。走${exitText}进<b>${nextName}</b>。`, "loot");
    showToast(`${mapName}已通关：前往${exitText}进入${nextName}`);
    return;
  }
  log("<b>百图征途完成</b>：100 张地图与 100 名区域首领全部通关。", "loot");
  showToast("恭喜通关：一刀999 百图征途完成");
  // 0.6.0 P2 无尽深层解锁提示（真正的进入由 enterAbyss 负责，按 T 或点击出口）。
  log(`无尽深层已解锁：在最终关按 <b>${keyLabel("travel")}</b>（或进入东侧出口）可深入下一层，层数越高怪物越强、掉落越好。`, "loot");
}
