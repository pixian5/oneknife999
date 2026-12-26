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
// 0.11.374：game.css 的括号平衡校验。
// 起因：一次「按字符串区间替换整段媒体查询」的编辑多留了一个 `}`，浏览器把它当成顶层多余右括号
// 丢弃后，紧跟其后的 `.objective-travel.travel-float { position:absolute; width:46px }` 整条失效，
// 出口浮键在完成态被撑成整行宽（342×44）。CSS 语法错误不会报错，只会静默失效，
// 而 split 校验比的是「源文件与产物是否一致」，两边一起坏时照样通过 —— 所以在源头补一道括号检查。
{
  const SRC_PATH = new URL("../game/game.css", import.meta.url).pathname;
  const css = readFileSync(SRC_PATH, "utf8");
  let depth = 0;
  let line = 1;
  let negativeAt = 0;
  for (const ch of css) {
    if (ch === "\n") line += 1;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth < 0 && !negativeAt) negativeAt = line;
      if (depth < 0) depth = 0;
    }
  }
  if (negativeAt) {
    console.error(`[inline-css] FAIL game.css 第 ${negativeAt} 行出现多余的 \`}\`（大括号提前闭合）`);
    process.exit(1);
  }
  if (depth !== 0) {
    console.error(`[inline-css] FAIL game.css 大括号未闭合，末尾还剩 ${depth} 个 \`{\``);
    process.exit(1);
  }
}
console.log(`[inline-css] PASS critical=${critical.length} deferred=${deferred.length}`);
