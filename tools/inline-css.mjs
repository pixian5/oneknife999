// 0.10.37：把唯一源文件 game.css 全量内联进 index.html。
// 目的：首屏少一个 65KB/13KB(gzip) 的阻塞请求，FCP 不再等 CSS；game.css 仍是唯一编辑入口。
// 幂等：每次构建用 <style id="gameCss"> 包裹的内容替换为当前 game.css 全文。
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const INDEX = resolve(ROOT, "game/index.html");
const CSS = resolve(ROOT, "game/game.css");
const START = '<style id="gameCss">';
const END = "</style>";

const css = readFileSync(CSS, "utf8").replace(/<\/style/gi, "<\\/style");
const html = readFileSync(INDEX, "utf8");
const start = html.indexOf(START);
if (start < 0) throw new Error('index.html 缺少 <style id="gameCss"> 占位');
const end = html.indexOf(END, start);
if (end < 0) throw new Error("index.html 的 gameCss style 未闭合");
const next = `${html.slice(0, start)}${START}\n${css}\n${html.slice(end)}`;
if (next !== html) writeFileSync(INDEX, next);
console.log(`[inline-css] ${css.length} bytes -> index.html`);
