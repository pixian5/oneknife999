// 0.11.43 源码契约：紧凑横屏媒体查询在 CSS 与两个 JS 使用方之间必须逐字一致。
// 背景：这条查询抄了三份（game/game.css 布局块 / main.js 引导 Toast 屏蔽 / render-hud-panels 短文案）。
// 0.11.43 把宽度上限 760→1000 时，CSS 与 render-hud-panels 改了，main.js 漏改，
// 844×390 首访又弹了与引导条重复的 Toast。
// 为什么不抽公共模块：layout-query.js 同时被 main 与懒加载的 render-hud-panels 引用，
// esbuild 会切出一个新的共享 chunk，main.js 变成 vendor + start-map + chunks/main-*.js，
// 直接撞 build-bundles 的「main.js 静态依赖应为 vendor + start-map」断言，还多一个首屏请求。
// 所以这里退一步：三处各留字面量，用测试钉住一致，并禁止再出现 760 版本。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../../game/game.css");
const mainSource = read("../../game/src/main.js");
const panelsSource = read("../../game/src/render-hud-panels.js");

// CSS 与 JS 的空格写法不同（CSS 里 @media (max-width: 1000px)，JS 里没有空格），
// 全部归一化成「去掉空白 + 小写」再比。
const normalize = (text) => text.toLowerCase().replace(/\s+/g, "");
const EXPECTED = normalize("(max-width:1000px) and (max-height:520px) and (orientation:landscape)");

function quotedQueries(source) {
  return [...source.matchAll(/"([^"\n]*max-width[^"\n]*)"/g)].map((m) => m[1]);
}

test("game.css 里紧凑横屏媒体查询为 1000 宽且最多两处（deferred 终态 + 0.11.103 首帧骨架）", () => {
  const blocks = [...css.matchAll(/@media\s*\(([^{]*)\)\s*\{/g)].map((m) => normalize(`(${m[1]})`));
  const hits = blocks.filter((block) => block === EXPECTED);
  // 0.11.103：critical 的首帧视口骨架（perf 段）要有一份逐字相同的查询，首帧 844×390 / 892×412
  // 才能拿到 58px 固定轨（此前首帧走桌面骨架：452+328 两列、行轨 198px，deferred 到了才跳成 58px）。
  // 两处都是同一字面量，漂移守卫（与 render-hud-panels.js 一致）仍由下面两条用例负责。
  assert.ok(
    hits.length === 1 || hits.length === 2,
    `game.css 等价媒体查询应为 1（仅终态）或 2（终态 + 首帧骨架）个，实际 ${hits.length}：${JSON.stringify(blocks.filter((b) => b.includes("orientation:landscape")))}`
  );
});

test("game.css 不再残留 760 宽的紧凑横屏查询", () => {
  const legacy = normalize("(max-width:760px) and (max-height:520px) and (orientation:landscape)");
  assert.equal(normalize(css).includes(legacy), false, "game.css 仍留着手抄的 760 版本");
});

test("render-hud-panels.js 的查询字面量与 CSS 一致", () => {
  const queries = quotedQueries(panelsSource).map(normalize);
  assert.ok(
    queries.includes(EXPECTED),
    `render-hud-panels.js 没有与 CSS 一致的紧凑横屏查询，实际：${JSON.stringify(quotedQueries(panelsSource))}`
  );
  assert.equal(queries.filter((query) => query.includes("orientation:landscape")).length, 1, "render-hud-panels.js 里横屏查询出现了多份");
});

// 0.11.86：main.js 的引导 Toast 不再按视口判断——1–3 步一律由 #guideBanner 承载，
// 只有 99 步才弹收尾 Toast。竖屏此前没有这条豁免，同一句话在引导条与 Toast 里各说一遍，
// 底部 Toast 还盖住技能栏第 3/4 槽。这里改成负向断言，防止有人又把视口判断加回去。
test("main.js 不再持有任何紧凑横屏查询（引导 Toast 已改为 1–3 步一律不弹）", () => {
  const queries = quotedQueries(mainSource).map(normalize);
  assert.equal(
    queries.filter((query) => query.includes("orientation:landscape")).length,
    0,
    `main.js 又出现了横屏查询：${JSON.stringify(quotedQueries(mainSource))}`
  );
  assert.ok(mainSource.includes("if (step !== 99) return;"), "showGuideToast 的 1–3 步静默判断被改动了，确认是否真的不再需要视口判断");
});

test("两个使用方都不再依赖 layout-query 公共模块（会切出共享 chunk）", () => {
  for (const [name, source] of [
    ["main.js", mainSource],
    ["render-hud-panels.js", panelsSource]
  ]) {
    assert.equal(source.includes('from "./layout-query.js"'), false, `${name} 又引用了 layout-query.js`);
  }
});
