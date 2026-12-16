// 0.11.104：critical / deferred 里不得再有「被后文同 (media, selector) 覆盖的死声明」。
//
// 背景：0.11.100 在 critical 清掉 0.8.27 的旧窄屏动作条块，0.11.99/103 又发现 deferred 终态
// 被 critical 里的首帧手抄副本盖掉的倒挂。反过来 deferred 自己内部也积了大量 0.8.x 旧块的
// 残留声明：同一条 @media 条件、同一个选择器，后文又写了一遍同名属性（甚至简写覆盖长写），
// 前一条永远不可能生效。0.11.104 一次清掉 93 条（27 条整规则变空），deferred 57,741→55,757B。
//
// 判定规则（保守，只抓确定死的）：同一媒体/支持条件上下文 + 完全相同的单个选择器 + 同一展开后的属性，
// 后文存在覆盖声明（带 !important 的后文可覆盖普通前文；普通后文不能覆盖 !important 前文）。
// 0.11.106 起把选择器列表逗号拆开逐个判定：一条声明只有在规则里每个选择器都被后文（可以不是同一条规则）
// 完全覆盖时才算死，例如 `.equipment-grid,.inventory-grid{gap:5px}` 后续分别被两个单列规则改成 gap:4px。
// 简写展开只做最常用的 margin / padding / inset / gap / border-radius / flex-flow，
// 未展开的写法只会漏报、不会误报。不比较不同选择器之间的特指度（那需要完整选择器引擎，容易假阳性）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCriticalCss, buildDeferredCss } from "../../tools/css-split.mjs";

const SHORTHAND = {
  margin: ["margin-top", "margin-right", "margin-bottom", "margin-left"],
  padding: ["padding-top", "padding-right", "padding-bottom", "padding-left"],
  inset: ["top", "right", "bottom", "left"],
  gap: ["row-gap", "column-gap"],
  "border-radius": ["border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius"],
  "flex-flow": ["flex-direction", "flex-wrap"]
};

function expand(prop) {
  return SHORTHAND[prop] || [prop];
}

// 拆分选择器列表（只按顶层逗号拆，跳过引号/括号/属性选择器里的逗号），并压缩空白。
function splitSelectors(prelude) {
  const out = [];
  let depth = 0;
  let quote = null;
  let current = "";
  for (let i = 0; i < prelude.length; i += 1) {
    const ch = prelude[i];
    if (quote) {
      current += ch;
      if (ch === "\\") {
        current += prelude[i + 1] || "";
        i += 1;
      } else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === "(" || ch === "[") {
      depth += 1;
      current += ch;
    } else if (ch === ")" || ch === "]") {
      depth -= 1;
      current += ch;
    } else if (ch === "," && depth === 0) {
      out.push(current.trim().replace(/\s+/g, " "));
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) out.push(current.trim().replace(/\s+/g, " "));
  return out;
}

function parseBlocks(source, context, out) {
  let i = 0;
  while (i < source.length) {
    const open = source.indexOf("{", i);
    if (open < 0) break;
    const prelude = source.slice(i, open).trim();
    let depth = 1;
    let k = open + 1;
    while (k < source.length && depth > 0) {
      if (source[k] === "{") depth += 1;
      else if (source[k] === "}") depth -= 1;
      k += 1;
    }
    const body = source.slice(open + 1, k - 1);
    if (prelude.startsWith("@media") || prelude.startsWith("@supports")) {
      const next = `${context ? `${context} && ` : ""}${prelude.replace(/\s+/g, " ")}`;
      parseBlocks(body, next, out);
    } else if (prelude.startsWith("@")) {
      // @keyframes / @font-face 等不参与普通级联比较
    } else {
      out.push({ context, selector: prelude, selectors: splitSelectors(prelude), body });
    }
    i = k;
  }
  return out;
}

// 返回所有死声明（附可读描述）
export function findDeadDeclarations(css) {
  const rules = parseBlocks(css, "", []);
  const all = [];
  for (const rule of rules) {
    for (const piece of rule.body.split(";")) {
      const raw = piece.trim();
      if (!raw) continue;
      const colon = raw.indexOf(":");
      if (colon < 0) continue;
      const prop = raw.slice(0, colon).trim();
      const value = raw.slice(colon + 1).trim();
      all.push({
        context: rule.context,
        selector: rule.selector,
        selectors: rule.selectors,
        raw,
        prop,
        important: /!important\s*$/.test(value),
        index: all.length
      });
    }
  }
  // 后文按「单个选择器 × 展开属性」记最后赢家，这样后文的选择器列表里包含这个选择器也算覆盖。
  const last = new Map();
  for (const decl of all) {
    for (const selector of decl.selectors) {
      for (const c of expand(decl.prop)) last.set(`${decl.context}||${selector}||${c}`, decl);
    }
  }
  const dead = [];
  // 旧引擎回退写法（先 vh/vw、后 dvh/dvw/svh/lvh）不是死声明：不支持新单位的浏览器就靠前一条。
  const FALLBACK_UNIT = /\d(?:dvh|dvw|svh|svw|lvh|lvw|dvi|dvb|svi|lvb|dvb)\b/i;
  for (const decl of all) {
    const covered = decl.selectors.every((selector) =>
      expand(decl.prop).every((c) => {
        const winner = last.get(`${decl.context}||${selector}||${c}`);
        if (!winner || winner.index <= decl.index) return false;
        if (!winner.important && decl.important) return false;
        if (!FALLBACK_UNIT.test(decl.raw) && FALLBACK_UNIT.test(winner.raw)) return false;
        return true;
      })
    );
    if (covered) dead.push(decl);
  }
  return dead;
}

for (const [name, build] of [
  ["deferred", buildDeferredCss],
  ["critical", buildCriticalCss]
]) {
  test(`${name} CSS 不含被后文同 (media, selector) 覆盖的死声明`, () => {
    const dead = findDeadDeclarations(build());
    const sample = dead
      .slice(0, 8)
      .map((d) => `${d.context || "(base)"} || ${d.selector.replace(/\s+/g, " ")} → ${d.raw.slice(0, 60)}`)
      .join(" | ");
    assert.equal(dead.length, 0, `${name} 有 ${dead.length} 条死声明（同条件下同选择器的后文已覆盖）：${sample}`);
  });
}
