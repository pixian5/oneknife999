// 0.11.180：四个信息弹窗的「还有内容」提示。
// 背景（实测 320×568，框内可视 464px）：技能面板内容 785px（4 个技能只看到 2 个，第 3 个被截半行）、
// 键位设置 1,226px（导出/导入/保存/重置全在折叠线以下）、图鉴 2,387px（10 章 106 种）。
// 这些内容长度不可预知、也不该为了塞进一屏去压字，所以只做一件事：能继续滚就显式说一声。
// 这里只读写 DOM class，不碰存档 / 暂停 / 战斗状态，可在任何时刻重复调用。
const PANEL_IDS = ["skillModal", "bestiaryModal", "difficultyModal", "settingsModal"];
// 距底部 4px 内视为已到底：不同浏览器与缩放比下 clientHeight 会四舍五入。
const REACH_BOTTOM_PX = 4;
let initialized = false;

function boxOf(panelId) {
  return document.getElementById(panelId)?.querySelector(".skill-modal-box") || null;
}

// 单个滚动框判定：还能往下滚就显示提示，到底或无溢出就收起。
function syncScrollHint(box) {
  if (!box) return false;
  const hint = box.querySelector(".modal-scroll-hint");
  if (!hint) return false;
  const remaining = box.scrollHeight - box.scrollTop - box.clientHeight;
  const more = remaining > REACH_BOTTOM_PX;
  hint.classList.toggle("hidden", !more);
  return more;
}

function syncScrollHints() {
  for (const id of PANEL_IDS) syncScrollHint(boxOf(id));
}

// 只绑一次：滚动、内容变化（面板懒渲染）、尺寸变化、面板开合（父级 class 变化）都会重算。
export function initScrollHints() {
  if (initialized) return;
  initialized = true;
  for (const id of PANEL_IDS) {
    const box = boxOf(id);
    if (!box) continue;
    box.addEventListener("scroll", () => syncScrollHint(box), { passive: true });
    if (typeof MutationObserver === "function") {
      // 懒加载面板先渲染空壳、后填内容；内容变化后必须重新判定，否则提示会一直停在隐藏态。
      new MutationObserver(() => syncScrollHint(box)).observe(box, { childList: true, subtree: true, characterData: true });
      // 打开面板只是把父级 .hidden 去掉，滚动框本身没有变化，所以要盯父级属性。
      const panel = box.parentElement;
      if (panel) {
        new MutationObserver(() => requestAnimationFrame(() => syncScrollHint(box))).observe(panel, {
          attributes: true,
          attributeFilter: ["class"]
        });
      }
    }
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => syncScrollHint(box)).observe(box);
    }
  }
  syncScrollHints();
}
