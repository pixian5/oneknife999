// 0.11.269：章末节奏字幕（懒加载 chunk）。
// 背景：0.11.268 把「本章用时」写进日志，但事件日志只留最近 8 条——再打两个怪就被刷走，
// 玩家刚看到「第4章 · 血色边境 完成：第 31–40 关用时 42 分」，回头就找不到了。
// 这里补一条**非阻塞**字幕：屏幕中偏上、3.6 秒淡出、`pointer-events:none`（绝不挡点击）、不暂停。
// 为什么不是庆典卡：主线有 10 个章末，10 次全屏弹窗会打断刷图节奏；章末只需要「被记住」，不需要「被庆祝」。
// 为什么不贴顶部：顶部是玩家状态条 / 区域名 / 设置按钮，360px 宽下贴顶会压住按钮（实测过一版并否决）。
//
// 约束：懒包不得 import 主包模块（会被 rollup 拆共用 chunk 触发 build-bundles 硬约束），
// 数据全部由调用方传入；样式内联，不占首屏 CSS 字节。

const SHOW_MS = 3600;
let banner = null;
let timer = 0;

// 秒 → 人话：不足 1 分「<1 分」，不足 1 时「N 分」，否则「N 时 M 分」。
function spanText(sec) {
  const m = Math.max(0, Math.round((Number(sec) || 0) / 60));
  return m < 1 ? "<1 分" : m < 60 ? `${m} 分` : `${Math.floor(m / 60)} 时 ${m % 60} 分`;
}

function ensureBanner() {
  if (banner && document.body.contains(banner)) return banner;
  banner = document.createElement("div");
  banner.setAttribute("id", "chapterBanner");
  // width:max-content + max-width：不写 width 时，绝对定位元素的 shrink-to-fit 只拿到 left 之后的一半宽度，
  // 文案会被挤成 4 行（390/360 实测每行 6 个字）。max-content 让它先按一行排，超宽才换行。
  banner.style.cssText =
    "position:fixed;left:50%;top:30%;transform:translate(-50%,-50%) scale(.985);z-index:55;" +
    "width:max-content;max-width:88vw;padding:10px 20px;border-radius:14px;" +
    "border:1px solid rgba(231,179,107,.42);background:linear-gradient(180deg,rgba(26,20,13,.9),rgba(14,11,8,.88));" +
    "box-shadow:0 14px 36px rgba(0,0,0,.45);color:#f0dfc4;font-size:14px;line-height:1.55;" +
    "text-align:center;pointer-events:none;user-select:none;" +
    "opacity:0;transition:opacity .3s ease,transform .3s ease;";
  document.body.appendChild(banner);
  return banner;
}

function hide() {
  if (!banner) return;
  clearTimeout(timer);
  banner.style.opacity = "0";
  banner.style.transform = "translate(-50%,-50%) scale(.985)";
}

/**
 * 显示章末字幕。
 * @param {{ title: string, seconds: number, deaths: number, kills: number }} info
 *   title 章节名（如「第4章 · 血色边境」），seconds / deaths / kills 为本章增量。
 */
export function show(info) {
  const node = ensureBanner();
  const deaths = Math.max(0, Math.round(Number(info?.deaths) || 0));
  const kills = Math.max(0, Math.round(Number(info?.kills) || 0));
  const parts = [`用时 ${spanText(info?.seconds)}`, `击杀 ${kills}`];
  // 零死亡是值得说的事（说明这章没卡人），明确写出来，比省略更有信息量。
  parts.push(deaths ? `死亡 ${deaths} 次` : "零死亡");
  node.innerHTML =
    `<b style="display:block;font-size:17px;letter-spacing:.5px;color:#f3d9a8">${String(info?.title || "本章")} 完成</b>` +
    `<span style="color:#b3a48f;font-size:13px">${parts.join(" · ")}</span>`;
  node.style.opacity = "1";
  node.style.transform = "translate(-50%,-50%) scale(1)";
  clearTimeout(timer);
  timer = setTimeout(hide, SHOW_MS);
}
