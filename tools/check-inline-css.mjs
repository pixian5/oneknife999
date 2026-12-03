// 0.10.37：校验 index.html 内联 CSS 与 game.css 完全一致，防止只改源文件忘记构建。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const html = readFileSync(resolve(ROOT, "game/index.html"), "utf8");
const css = readFileSync(resolve(ROOT, "game/game.css"), "utf8").replace(/<\/style/gi, "<\\/style");
const start = html.indexOf('<style id="gameCss">');
const end = html.indexOf("</style>", start);
if (start < 0 || end < 0) {
  console.error("[inline-css] FAIL index.html 缺少 gameCss 内联块");
  process.exit(1);
}
const inline = html.slice(start + '<style id="gameCss">'.length, end).replace(/^\n|\n$/g, "");
if (inline !== css) {
  console.error(`[inline-css] FAIL 内联 CSS 与 game.css 不一致（inline=${inline.length} css=${css.length}），请运行 npm run build`);
  process.exit(1);
}
console.log(`[inline-css] PASS bytes=${css.length}`);
