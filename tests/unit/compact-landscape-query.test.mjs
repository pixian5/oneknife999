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

test("game.css 里紧凑横屏媒体查询恰好一处且为 1000 宽", () => {
  const blocks = [...css.matchAll(/@media\s*\(([^{]*)\)\s*\{/g)].map((m) => normalize(`(${m[1]})`));
  const hits = blocks.filter((block) => block === EXPECTED);
  assert.equal(
    hits.length,
    1,
    `game.css 等价媒体查询应恰好 1 个，实际 ${hits.length}：${JSON.stringify(blocks.filter((b) => b.includes("orientation:landscape")))}`
  );
});

test("game.css 不再残留 760 宽的紧凑横屏查询", () => {
  const legacy = normalize("(max-width:760px) and (max-height:520px) and (orientation:landscape)");
  assert.equal(normalize(css).includes(legacy), false, "game.css 仍留着手抄的 760 版本");
});

test("main.js 与 render-hud-panels.js 的查询字面量与 CSS 一致", () => {
  for (const [name, source] of [
    ["main.js", mainSource],
    ["render-hud-panels.js", panelsSource]
  ]) {
    const queries = quotedQueries(source).map(normalize);
    assert.ok(queries.includes(EXPECTED), `${name} 没有与 CSS 一致的紧凑横屏查询，实际：${JSON.stringify(quotedQueries(source))}`);
    assert.equal(queries.filter((query) => query.includes("orientation:landscape")).length, 1, `${name} 里横屏查询出现了多份`);
  }
});

test("两个使用方都不再依赖 layout-query 公共模块（会切出共享 chunk）", () => {
  for (const [name, source] of [
    ["main.js", mainSource],
    ["render-hud-panels.js", panelsSource]
  ]) {
    assert.equal(source.includes('from "./layout-query.js"'), false, `${name} 又引用了 layout-query.js`);
  }
});
