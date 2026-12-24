// 0.11.269：章末节奏横幅（懒加载 chunk）。
// 背景：0.11.268 把「本章用时」写进日志，但事件日志只留最近 8 条——再打两个怪就被刷走，
// 玩家刚看到「第4章 · 血色边境 完成：第 31–40 关用时 42 分」，回头就找不到了。
// 这里补一条**非阻塞**横幅：顶部居中、6 秒自动淡出、点一下就收，不遮画面、不暂停、不吃输入。
// 为什么不是庆典卡：主线有 10 个章末，10 次全屏弹窗会打断刷图节奏；章末只需要「被记住」，不需要「被庆祝」。
//
// 约束：懒包不得 import 主包模块（会被 rollup 拆共用 chunk 触发 build-bundles 硬约束），
// 数据全部由调用方传入；样式内联，不占首屏 CSS 字节。

const SHOW_MS = 6000;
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
  // 顶部居中、宽度自适应：宽屏一行，窄屏自动换行，不盖住玩家状态条与目标卡。
  banner.style.cssText =
    "position:fixed;left:50%;top:12px;transform:translate(-50%,-8px);z-index:55;" +
    "max-width:min(92vw,520px);padding:9px 16px;border-radius:12px;" +
    "border:1px solid rgba(231,179,107,.55);background:linear-gradient(180deg,rgba(28,22,14,.96),rgba(16,13,9,.96));" +
    "box-shadow:0 12px 32px rgba(0,0,0,.5);color:#f0dfc4;font-size:13px;line-height:1.5;" +
    "text-align:center;cursor:pointer;opacity:0;transition:opacity .28s ease,transform .28s ease;" +
    "pointer-events:auto;user-select:none;";
  banner.addEventListener("click", () => hide());
  document.body.appendChild(banner);
  return banner;
}

function hide() {
  if (!banner) return;
  clearTimeout(timer);
  banner.style.opacity = "0";
  banner.style.transform = "translate(-50%,-8px)";
}

/**
 * 显示章末横幅。
 * @param {{ title: string, seconds: number, deaths: number, kills: number }} info
 *   title 章节名（如「第4章 · 血色边境」），seconds/ deaths / kills 为本章增量。
 */
export function show(info) {
  const node = ensureBanner();
  const deaths = Math.max(0, Math.round(Number(info?.deaths) || 0));
  const kills = Math.max(0, Math.round(Number(info?.kills) || 0));
  const head = `<b style="color:#f3d9a8">${String(info?.title || "本章")} 完成</b>`;
  const parts = [`用时 ${spanText(info?.seconds)}`];
  parts.push(`击杀 ${kills}`);
  // 零死亡是值得说的事（说明这章没卡人），明确写出来，比省略更有信息量。
  parts.push(deaths ? `死亡 ${deaths} 次` : "零死亡");
  node.innerHTML = `${head}<span style="color:#a99a86"> · ${parts.join(" · ")}</span>`;
  node.style.opacity = "1";
  node.style.transform = "translate(-50%,0)";
  clearTimeout(timer);
  timer = setTimeout(hide, SHOW_MS);
}
