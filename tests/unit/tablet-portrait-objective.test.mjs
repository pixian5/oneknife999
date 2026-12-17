// 0.11.102：761–900 宽竖屏平板（768×1024 / 820×1180）的目标卡原本只有 152×140。
// 基础宽度公式 min(300px, calc(100% - 280px)) 要给左上 239 宽的首领情报卡让位，
// 432 宽画布（768）上只剩 152 宽：标题、说明、三项进度竖着摞 5 行，占画布 18.8%。
// 修法：这一档目标卡改到首领卡下方（top 90 = 16 + 首领卡 66 + 8），宽度放宽到 min(300px, calc(100% - 32px))；
// 首领卡被隐藏（已通关深层 / 无首领）时用相邻兄弟选择器把目标卡送回 top 16。
//
// 这里守「改动本身」：查询只能有一条、两条规则必须都在块内、且必须写在基础 .map-objective 之后
// （同权重靠源码顺序覆盖，挪前面等于失效）。渲染结果由 tests/ui-layout.cjs 的 9 档视口验。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const CSS = readFileSync("game/game.css", "utf8");
const squash = (text) => text.replace(/\s+/g, "");
const QUERY_RE = /@media\s*\(\s*min-width:\s*761px\s*\)\s*and\s*\(\s*max-width:\s*900px\s*\)\s*and\s*\(\s*orientation:\s*portrait\s*\)/;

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

test("平板竖屏目标卡：查询在 CSS 里恰好一处", () => {
  const hits = CSS.match(new RegExp(QUERY_RE.source, "g")) || [];
  assert.equal(hits.length, 1, `761–900 竖屏目标卡查询应恰好 1 处，实际 ${hits.length} 处`);
});

test("平板竖屏目标卡：下移到 top 90、宽度 300；首领卡隐藏时回 top 16", () => {
  const block = blockOf();
  assert.notEqual(block, "", "找不到 761–900 竖屏目标卡的媒体块");
  const flat = squash(block);
  assert.ok(
    flat.includes(".map-objective{top:90px;width:min(300px,calc(100%-32px));}"),
    "块内必须把 .map-objective 下移到 top:90px 并放宽到 min(300px, calc(100% - 32px))"
  );
  assert.ok(flat.includes(".boss-alert.hidden+.map-objective{top:16px;}"), "首领卡隐藏时相邻兄弟选择器必须把目标卡送回 top:16px");
});

test("平板竖屏目标卡：必须写在基础 .map-objective 的宽度公式之后（同权重靠顺序生效）", () => {
  const mine = CSS.search(QUERY_RE);
  const base = CSS.indexOf("width: min(300px, calc(100% - 280px))");
  assert.ok(base > 0, "找不到基础 .map-objective 的宽度公式（280px 为左上首领卡让位）");
  assert.ok(mine > base, "761–900 竖屏块必须写在基础 .map-objective 之后，否则 152 宽公式会盖回");
});
