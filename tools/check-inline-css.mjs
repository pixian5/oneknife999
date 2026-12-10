// 0.10.38：校验首屏内联 CSS 与 game-deferred.css 均由 game.css 确定性拆分生成。
// 只改源文件忘记 npm run build 时，这里会直接失败。
import { readFileSync } from "node:fs";
import { DEFERRED_PATH, buildCriticalCss, buildDeferredCss } from "./css-split.mjs";

const INDEX = new URL("../game/index.html", import.meta.url).pathname;
const html = readFileSync(INDEX, "utf8");
const start = html.indexOf('<style id="gameCss">');
const end = html.indexOf("</style>", start);
if (start < 0 || end < 0) {
  console.error("[inline-css] FAIL index.html 缺少 gameCss 内联块");
  process.exit(1);
}
const inline = html.slice(start + '<style id="gameCss">'.length, end).replace(/^\n|\n$/g, "");
const critical = buildCriticalCss().replace(/\n$/, "");
const deferred = buildDeferredCss();
const onDisk = readFileSync(DEFERRED_PATH, "utf8");

if (inline !== critical) {
  console.error(
    `[inline-css] FAIL 首屏 CSS 与 game.css 拆分结果不一致（inline=${inline.length} expected=${critical.length}），请运行 npm run build`
  );
  process.exit(1);
}
if (onDisk !== deferred) {
  console.error(
    `[inline-css] FAIL game-deferred.css 与 game.css 拆分结果不一致（disk=${onDisk.length} expected=${deferred.length}），请运行 npm run build`
  );
  process.exit(1);
}
console.log(`[inline-css] PASS critical=${critical.length} deferred=${deferred.length}`);
