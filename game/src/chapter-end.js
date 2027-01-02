// 0.11.280：章末（每 10 关）整体下沉懒包。
// 背景：这段逻辑原来长在 main.js 的 checkMapCompletion 里——章节用时、击杀/死亡增量、章末日志、
// 横幅调度、最后一个 `spanText` 全在主包，占着首屏预算却不常跑（每 10 关一次）。
// 现在主包只判断 `done % 10 === 0` 并把 player / 图数 / log 传进来，其余都在这里。
//
// 约束：懒包可以互相 import（build-bundles 只禁止懒包 import 主包模块），
// 所以 `spanText` 直接从 abyss-pace 复用，不再各写一份。
import { spanText } from "./abyss-pace.js";
import { state } from "./runtime.js";

/**
 * 记录本章用时/击杀/死亡，写章末日志，并在需要时弹横幅。
 * @param {{player: object, done: number, title: string, log?: Function, causes?: Array<object>}} info
 * @returns {{seconds: number, deaths: number, kills: number}} 本章增量（便于测试与后续扩展）
 */
export function announceChapterEnd({ player, done, title, log, causes }) {
  const p = player || {};
  const ps = Number(p.playSeconds) || 0;
  // 章初快照可能大于当前累计用时（换档、导入旧档），用时不许为负——spanText 会显示「<1 分」，
  // 但返回值会被后续逻辑拿去比较，所以在这里就夹住。
  const seconds = Math.max(0, ps - (Number(p.chapterAt) || 0));
  const deaths = Math.max(0, (Number(p.deaths) || 0) - (Number(p.chapterDeathsAt) || 0));
  const kills = Math.max(0, (Number(p.kills) || 0) - (Number(p.chapterKillsAt) || 0));
  if (typeof log === "function") log(`<b>${title} 完成</b>：第 ${done - 9}–${done} 关用时 ${spanText(seconds)}。`, "warn");
  // 章初快照必须同步推进，否则下一章会重复统计本章数据。
  p.chapterAt = ps;
  p.chapterDeathsAt = Number(p.deaths) || 0;
  p.chapterKillsAt = Number(p.kills) || 0;
  // 第 100 关有自己的庆典卡，不再叠横幅。
  if (done < 100) {
    // 0.11.559：章末横幅是二级懒包；等待加载期间可能已重置新档/换局，旧章横幅不能弹进新档。
    const owner = state;
    void import("./chapter-banner.js")
      .then((module) => {
        // 无 state（纯函数单测）或状态身份已变时都不挂 DOM 横幅。
        if (!owner || state !== owner) return;
        module.show({
          title,
          seconds,
          deaths,
          kills,
          causes: deaths ? (Array.isArray(causes) ? causes : []).slice(-deaths) : []
        });
      })
      .catch(console.error);
  }
  return { seconds, deaths, kills };
}
