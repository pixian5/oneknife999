// 0.11.94：矮竖屏（320×480 / 320×568 / 360×640 / 375×667）的目标卡原本 208×66，
// 画布只有 115 / 190 / 231 / 228，一开打就盖掉 57.4% / 34.7% / 28.6% / 28.9%。
// 0.11.93 只盖了 320 两档，0.11.94 把上限提到 680 统一压成单行，降到 17.9% / 10.9% / 8.9% / 9.1%。
//
// 这里守的是「改动本身」：查询只能有一条、三个条件必须精确、块里必须真的隐藏步骤行、
// 且必须排在后置的手机媒体查询之后（CSS 同权重靠顺序覆盖，挪前面等于失效）。
// 渲染结果由 tests/ui-compact-portrait.cjs 在两种进入路径上验。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const CSS = readFileSync("game/game.css", "utf8");
const squash = (text) => text.replace(/\s+/g, "");

const QUERY = "(max-width:400px) and (max-height:680px) and (orientation:portrait)";
// CSS 里写成带空格的形式，定位时统一用正则。
const QUERY_RE = /@media\s*\(\s*max-width:\s*400px\s*\)\s*and\s*\(\s*max-height:\s*680px\s*\)\s*and\s*\(\s*orientation:\s*portrait\s*\)/;

function blockOf() {
  const start = CSS.search(QUERY_RE);
  if (start < 0) return "";
  // 从 @media 起找第一个配对的右花括号：块内没有嵌套 @media，按大括号计数即可。
  let depth = 0;
  for (let i = CSS.indexOf("{", start); i < CSS.length; i += 1) {
    if (CSS[i] === "{") depth += 1;
    else if (CSS[i] === "}") {
      depth -= 1;
      if (depth === 0) return CSS.slice(start, i + 1);
    }
  }
  return "";
}

test("极矮竖屏目标卡：查询在 CSS 里恰好一处，且三个条件精确", () => {
  const hits =
    CSS.match(/@media\s*\(\s*max-width:\s*400px\s*\)\s*and\s*\(\s*max-height:\s*680px\s*\)\s*and\s*\(\s*orientation:\s*portrait\s*\)/g) ||
    [];
  assert.equal(hits.length, 1, `该查询应恰好 1 处，实际 ${hits.length} 处`);
  // 上限不能继续放宽：390×844（0.11.206 实测 5.6%，此前 9.0%）、412×915（4.5%）画布够大，再压纯属白丢信息：
  // 只检查「含 .map-objective 的 portrait 块」，别的块（引导横幅、侧栏布局）本来就该覆盖更大范围。
  const portraitBlocks = [];
  const re = /@media[^{]*orientation:\s*portrait[^{]*\{/g;
  let match;
  while ((match = re.exec(CSS))) {
    let depth = 1;
    let i = match.index + match[0].length;
    while (i < CSS.length && depth > 0) {
      if (CSS[i] === "{") depth += 1;
      else if (CSS[i] === "}") depth -= 1;
      i += 1;
    }
    portraitBlocks.push({ head: match[0], body: CSS.slice(match.index, i) });
  }
  const tooWide = portraitBlocks
    .filter((block) => block.body.includes(".map-objective"))
    .filter((block) => {
      const maxH = /max-height:\s*(\d+)px/.exec(block.head);
      const maxW = /max-width:\s*(\d+)px/.exec(block.head);
      return maxH && Number(maxH[1]) > 680 && maxW && Number(maxW[1]) > 375;
    })
    .map((block) => block.head.trim().replace(/\s*\{$/, ""));
  assert.deepEqual(tooWide, [], `这些 portrait 查询把目标卡单行规则带到了更大的档位：${tooWide.join(" | ")}`);
});

test("极矮竖屏目标卡：块内必须隐藏步骤行、标题与进度不换行", () => {
  const block = blockOf();
  assert.notEqual(block, "", "找不到极矮竖屏目标卡的媒体块");
  const flat = squash(block);
  assert.ok(flat.includes(".map-objective.objective-step{display:none"), "块内必须把「步骤 N/3」行隐藏");
  assert.ok(flat.includes(".map-objective{"), "块内必须重排 .map-objective 自身");
  assert.ok(flat.includes("display:flex"), "容器必须改成 flex 才能让标题与进度并排");
  assert.ok(flat.includes(".objective-checks{"), "块内必须约束进度行");
  assert.ok(flat.includes("flex-wrap:nowrap"), "进度行必须禁止换行，否则又变两行");
});

test("极矮竖屏目标卡：必须排在后置手机媒体查询之后（同权重靠顺序生效）", () => {
  const mine = CSS.search(QUERY_RE);
  const phoneBlock = CSS.indexOf("width: min(208px, calc(100% - 16px))");
  assert.ok(phoneBlock > 0, "找不到手机档的目标卡宽度规则（208px）");
  assert.ok(mine > phoneBlock, "极矮竖屏块必须写在手机档之后，否则宽度/内边距会被 208px 规则盖回");
});

test("极矮竖屏目标卡：不得顺手把「前往出口」按钮一起隐藏", () => {
  const block = blockOf();
  const flat = squash(block);
  assert.equal(/objective-travel\{[^}]*display:none/.test(flat), false, "触屏唯一的出口入口不能被隐藏");
  assert.ok(flat.includes("objective-travel"), "「前往出口」按钮需要单独占一行，必须留规则");
});
