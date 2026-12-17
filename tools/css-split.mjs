// 0.10.38：首屏关键 CSS 拆分。
//
// 背景：0.10.37 把 67KB 的 game.css 全量塞进 index.html，4G 下 HTML 本身
// 就占掉约 460ms 带宽，main.js 只能排队。这里只把“选职业/启动层/首帧”必需的
// 规则内联，其余进游戏后才用的面板、弹窗、图鉴样式拆到 game-deferred.css，
// 由 main.js 在 oneknife:first-frame 之后异步加载。
//
// game.css 仍是唯一编辑入口；本模块只做确定性的拆分与轻量压缩，构建时生成。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const ROOT = resolve(new URL("..", import.meta.url).pathname);
export const CSS_PATH = resolve(ROOT, "game/game.css");
export const DEFERRED_PATH = resolve(ROOT, "game/game-deferred.css");

const VIEWPORT_MARK = "/* The game HUD occupies one viewport;";
const VIEWPORT_END = "@media (max-height: 760px) and (min-width: 761px) {";
const BOOT_FALLBACK_MARK = "/* 0.10.34：选职业弹窗阶段";
// 0.11.79：首帧几何之后、深层祝福之前是「进游戏后才可能出现」的组件（三选一面板、六技能槽媒体查询）。
// 之前 buildCriticalCss 把 BOOT_FALLBACK_MARK 到文件末尾整段内联，导致三选一面板样式进了首屏关键 CSS。
const POST_BOOT_MARK = "/* 0.10.82 深层祝福";
// 0.11.80：浏览器外框（顶栏/品牌/状态点/顶栏按钮/面板重试提示）首帧整片被 .class-modal（fixed + 不透明底）
// 盖住，不是首帧必需的。base 拆成 core（变量/重置/body/按钮）与 chrome 两段，chrome 交给 deferred。
const CHROME_MARK = "/* 0.11.80：浏览器外框";
// 0.11.83：hidden 段原本一路切到 `.point-badge {`，把紧随其后的 3.5KB 视口 HUD 覆写
// （.app-shell/.game-layout/.side-panel/.player-card 等 19 个块 + 两条 HUD 媒体查询）
// 也内联进了 critical。这些区块首帧整片在 fixed 遮罩下，且 deferred 的 tail 本就以
// VIEWPORT_MARK 为起点、已完整包含它们。这里把右边界收到 VIEWPORT_MARK，只额外留下
// 紧随其后的 html/body 视口规则——它是首帧「不出滚动条」的唯一来源（perf 段没有副本）。
const VIEWPORT_BASE_END = "\n.app-shell {";

function blockAfter(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  if (start < 0) throw new Error(`CSS 拆分：找不到 ${startMarker.slice(0, 40)}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  if (end < 0) throw new Error(`CSS 拆分：找不到 ${endMarker.slice(0, 40)}`);
  return source.slice(start, end);
}

function blockFromTo(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  if (start < 0) throw new Error(`CSS 拆分：找不到 ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  if (end < 0) throw new Error(`CSS 拆分：找不到 ${endMarker}`);
  return source.slice(start, end);
}

/**
 * 轻量 CSS 压缩：只去掉注释与无意义空白，保留字符串、calc 运算符和选择器后代空格。
 * 不引入新依赖，避免构建链变化。
 */
export function minifyCss(source) {
  let stripped = "";
  let quote = null;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      stripped += ch;
      if (ch === "\\") {
        stripped += source[i + 1] || "";
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      stripped += ch;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      if (end < 0) throw new Error("CSS 压缩：注释未闭合");
      stripped += " ";
      i = end + 1;
      continue;
    }
    stripped += ch;
  }

  let out = "";
  let pendingSpace = false;
  const punctuation = new Set(["{", "}", ";", ":", ","]);
  quote = null;
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (quote) {
      out += ch;
      if (ch === "\\") {
        out += stripped[i + 1] || "";
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      if (pendingSpace && out && !punctuation.has(out.at(-1))) out += " ";
      pendingSpace = false;
      out += ch;
      continue;
    }
    if (/\s/.test(ch)) {
      pendingSpace = true;
      continue;
    }
    if (punctuation.has(ch)) {
      pendingSpace = false;
      out += ch;
      continue;
    }
    if (pendingSpace && out && !punctuation.has(out.at(-1))) out += " ";
    pendingSpace = false;
    out += ch;
  }
  return `${out.trim()}\n`;
}

export function buildCriticalCss() {
  const css = readFileSync(CSS_PATH, "utf8");
  const viewportStart = css.indexOf(VIEWPORT_MARK);
  if (viewportStart < 0) throw new Error("CSS 拆分：缺少首屏 HUD 段");

  // 只保留选职业遮罩真正会用到的基础壳、弹窗、Toast、手机弹窗和启动兜底。
  // HUD/侧栏/动作条都在遮罩下，首帧前不参与可见布局，全部交给 deferred。
  // 0.11.80：base 里 `.topbar` 到 `body.panel-retrying` 是浏览器外框，同样在遮罩下，不进首屏。
  const base = css.slice(0, css.indexOf(CHROME_MARK));
  // 0.10.40：旧写法把 modal / mobile / hidden 三段重叠拼接，关键 CSS 里有约 4.5KB
  // 完全重复的选择器。这里按不重叠边界重组：单条弹窗壳 + 从 .hidden 到 .point-badge
  // 的菜单段（已包含移动端媒体查询与 Toast），首屏规则不重复。
  const modalStart = css.indexOf(".class-modal {");
  const modalEnd = css.indexOf(".class-modal.hidden {", modalStart);
  if (modalStart < 0 || modalEnd < 0) throw new Error("CSS 拆分：缺少 .class-modal 规则");
  const modal = css.slice(modalStart, modalEnd);
  const hidden = blockFromTo(css, ".hidden {", `\n${VIEWPORT_MARK}`);
  const viewportBase = blockFromTo(css, VIEWPORT_MARK, VIEWPORT_BASE_END);
  const bootSplash = blockFromTo(css, "#bootSplash {", "\n#bootFallback {");
  const bootFallback = blockFromTo(css, "#bootFallback {", `\n${BOOT_FALLBACK_MARK}`);
  // 首帧几何段（content-visibility / canvas 尺寸）仍内联；深层组件段交给 deferred。
  const perf = blockFromTo(css, BOOT_FALLBACK_MARK, `\n${POST_BOOT_MARK}`);

  return minifyCss(`${base}\n${modal}\n${hidden}\n${viewportBase}\n${bootSplash}\n${bootFallback}\n${perf}`);
}

export function buildDeferredCss() {
  const css = readFileSync(CSS_PATH, "utf8");
  const viewportStart = css.indexOf(VIEWPORT_MARK);
  if (viewportStart < 0) throw new Error("CSS 拆分：缺少首屏 HUD 段");

  // 首帧后补齐：浏览器外框（顶栏/品牌/面板重试）+ HUD/侧栏/动作条基础样式 + 完整页面的视口布局与后续所有组件。
  const chrome = css.slice(css.indexOf(CHROME_MARK), css.indexOf(".game-layout {"));
  const hud = css.slice(css.indexOf(".game-layout {"), css.indexOf(".class-modal {"));
  const hidden = blockFromTo(css, ".hidden {", `\n${VIEWPORT_MARK}`);
  const viewportBase = blockFromTo(css, VIEWPORT_MARK, VIEWPORT_BASE_END);
  const bootSplash = blockFromTo(css, "#bootSplash {", "\n#bootFallback {");
  const bootFallback = blockFromTo(css, "#bootFallback {", `\n${BOOT_FALLBACK_MARK}`);
  const perf = blockFromTo(css, BOOT_FALLBACK_MARK, `\n${POST_BOOT_MARK}`);

  // 这些块已内联；避免重复下载。tail 从 VIEWPORT_MARK 起，已含 0.11.83 移出 critical 的 HUD 覆写。
  let tail = css.slice(viewportStart);
  for (const block of [hidden, viewportBase, bootSplash, bootFallback, perf]) {
    tail = tail.replace(block, "");
  }
  // 注：tail 从 VIEWPORT_MARK 起算，本身已包含 POST_BOOT_MARK 之后的深层组件段，
  // 这里不要再追加一次，否则 deferred 里会重复一份。
  return minifyCss(`${chrome}\n${hud}\n${tail}`);
}
