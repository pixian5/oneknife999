// 0.10.38：把 game.css 拆成“首屏关键 CSS（内联）+ 进游戏后 CSS（外链）”。
//
// 0.10.37 曾把 67KB 全量内联，4G 下 HTML 先占满带宽，main.js 被拖到 800ms。
// 本版只内联启动/选职业/首帧必需规则；其余写入 game-deferred.css，
// 由 main.js 在 oneknife:first-frame 后异步加载。game.css 仍是唯一编辑入口。
import { readFileSync, writeFileSync } from "node:fs";
import { DEFERRED_PATH, buildCriticalCss, buildDeferredCss } from "./css-split.mjs";

const INDEX = new URL("../game/index.html", import.meta.url).pathname;
const START = '<style id="gameCss">';
const END = "</style>";

const critical = buildCriticalCss();
const deferred = buildDeferredCss();
const html = readFileSync(INDEX, "utf8");
const start = html.indexOf(START);
if (start < 0) throw new Error('index.html 缺少 <style id="gameCss"> 占位');
const end = html.indexOf(END, start);
if (end < 0) throw new Error("index.html 的 gameCss style 未闭合");

writeFileSync(DEFERRED_PATH, deferred);
const next = `${html.slice(0, start)}${START}\n${critical}${html.slice(end)}`;
if (next !== html) writeFileSync(INDEX, next);
console.log(`[inline-css] critical ${critical.length} bytes -> index.html；deferred ${deferred.length} bytes -> game-deferred.css`);
