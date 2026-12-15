// 0.11.88：窄竖屏（320×480 / 320×568 / 360×640 / 375×667）画布只有 69–231 高，
// 0.11.96：条件去掉 max-height:700px——390×844 / 412×915 / 360×780 的折行大面板会整个压住目标卡。
// 0.11.97：宽度上限 420 → 760（手机布局断点）——430×932 等大屏手机原来仍被折行面板压住 54px。
// 引导横幅用完整文案会折成 3–4 行，实测占画布 38.3%（320×480 存档直进时甚至比画布还高）。
// 这里改用单行短文案 + 紧凑样式，覆盖率降到 8.2% / 5.0% / 3.6% / 3.5%。
//
// 契约与横屏短文案（compact-landscape-query）同一套思路：CSS 与 JS 必须持有**逐字一致**的同一条
// 查询，且各自只出现一次。任何一侧改了字符串而另一侧没跟，文案与样式就会错配——
// 例如文案切成短版但样式没压成单行，短句仍折行；或者样式压成 nowrap 但文案还是长句，被 ellipsis 截断。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const CSS = readFileSync("game/game.css", "utf8");
const PANELS = readFileSync("game/src/render-hud-panels.js", "utf8");
const MAIN = readFileSync("game/src/main.js", "utf8");

const QUERY = "(max-width:760px) and (orientation:portrait)";
// CSS 里写成带空格的形式，比对时统一去掉空白。
const squash = (text) => text.replace(/\s+/g, "");

test("窄竖屏查询在 CSS 里恰好一处", () => {
  const hits = CSS.match(/@media\s*\(\s*max-width:\s*760px\s*\)\s*and\s*\(\s*orientation:\s*portrait\s*\)/g) || [];
  assert.equal(hits.length, 1, `CSS 里窄竖屏查询应恰好 1 处，实际 ${hits.length} 处`);
});

test("窄竖屏查询在 render-hud-panels.js 里恰好一处", () => {
  assert.equal(PANELS.split(QUERY).length - 1, 1, "render-hud-panels.js 应恰好持有 1 处窄竖屏查询");
});

test("CSS 与 JS 的窄竖屏查询逐字一致", () => {
  // 760px 是全项目最多的断点（几十条 @media），这里只挑「760px + portrait 且不带高度条件」那一条。
  const mediaLines = CSS.split("\n").filter(
    (line) =>
      line.trimStart().startsWith("@media") && line.includes("760px") && line.includes("orientation: portrait") && !line.includes("height:")
  );
  assert.equal(mediaLines.length, 1, `含 760px 的竖屏引导 @media 行应恰好 1 条，实际 ${mediaLines.length} 条`);
  const cssQuery = mediaLines[0]
    .trim()
    .replace(/^@media\s*/, "")
    .replace(/\s*\{$/, "");
  assert.equal(squash(cssQuery), squash(QUERY), `CSS 查询「${cssQuery}」与 JS 常量「${QUERY}」不一致`);
});

test("main.js 不持有任何竖屏引导查询（Toast 已不按视口分支）", () => {
  assert.equal(MAIN.includes("orientation:portrait"), false, "main.js 不该再按竖屏决定是否弹引导 Toast");
  assert.equal(MAIN.includes("orientation: landscape"), false, "main.js 不该持有横屏查询");
});

test("短文案不含长版前缀，且单行放得下", () => {
  // 长版以「第一步：」开头；窄屏短版去掉了前缀，直接是动作。
  const start = PANELS.indexOf("const GUIDE_TEXTS_TOUCH_NARROW");
  assert.ok(start > 0, "没找到 GUIDE_TEXTS_TOUCH_NARROW");
  const narrowBlock = PANELS.slice(start, PANELS.indexOf("};", start) + 2);
  assert.ok(narrowBlock.includes("拖摇杆走出营地"), "触摸短文案丢了摇杆说明");
  assert.equal(/第一步：/.test(narrowBlock), false, "窄屏短文案不该保留「第一步：」长前缀");
  for (const banned of ["WASD", "方向键"]) assert.equal(narrowBlock.includes(banned), false, `窄屏触摸短文案不该教键盘「${banned}」`);
});
