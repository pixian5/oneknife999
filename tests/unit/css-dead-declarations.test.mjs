// 0.11.104：critical / deferred 里不得再有「被后文同 (media, selector) 覆盖的死声明」。
//
// 背景：0.11.100 在 critical 清掉 0.8.27 的旧窄屏动作条块，0.11.99/103 又发现 deferred 终态
// 被 critical 里的首帧手抄副本盖掉的倒挂。反过来 deferred 自己内部也积了大量 0.8.x 旧块的
// 残留声明：同一条 @media 条件、同一个选择器，后文又写了一遍同名属性（甚至简写覆盖长写），
// 前一条永远不可能生效。0.11.104 一次清掉 93 条（27 条整规则变空），deferred 57,741→55,757B。
//
// 判定规则（保守，只抓确定死的）：同一媒体/支持条件上下文 + 同一展开后的属性，后文存在覆盖声明
// （带 !important 的后文可覆盖普通前文；普通后文不能覆盖 !important 前文）。
// 0.11.106 起把选择器列表逗号拆开逐个判定：一条声明只有在规则里每个选择器都被后文（可以不是同一条规则）
// 完全覆盖时才算死，例如 `.equipment-grid,.inventory-grid{gap:5px}` 后续分别被两个单列规则改成 gap:4px。
// 0.11.112 起补两类此前漏报的覆盖：
//   1) 简写展开补齐 overflow / flex / border 系 / background / font / animation / transition / outline /
//      place-items 等常用简写，`overflow:hidden` 后文 `overflow-x:hidden;overflow-y:auto` 也能判定；
//   2) 不同选择器之间按「匹配集合包含 + 特指度不降」判定：后文选择器若匹配前文选择器的全部元素
//      （同链且每个复合选择器约束不增、组合器只放宽，如 `.a>.b` 后文写成 `.a .b`），且特指度 >= 前文，
//      则前文声明确定被后文覆盖；`.a.b` 与 `.b.a` 这类同集合换序也会命中。
// 含 :not()/:is()/:where()/:has() 或无法解析的复杂选择器保守跳过（只漏报不误报）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCriticalCss, buildDeferredCss } from "../../tools/css-split.mjs";

const SIDES = ["top", "right", "bottom", "left"];
const BORDER_SIDE = Object.fromEntries(
  SIDES.map((side) => [`border-${side}`, [`border-${side}-width`, `border-${side}-style`, `border-${side}-color`]])
);

const SHORTHAND = {
  margin: ["margin-top", "margin-right", "margin-bottom", "margin-left"],
  padding: ["padding-top", "padding-right", "padding-bottom", "padding-left"],
  inset: ["top", "right", "bottom", "left"],
  gap: ["row-gap", "column-gap"],
  overflow: ["overflow-x", "overflow-y"],
  flex: ["flex-grow", "flex-shrink", "flex-basis"],
  "border-radius": ["border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius"],
  "flex-flow": ["flex-direction", "flex-wrap"],
  ...BORDER_SIDE,
  border: SIDES.flatMap((side) => BORDER_SIDE[`border-${side}`]),
  "border-width": SIDES.map((side) => `border-${side}-width`),
  "border-style": SIDES.map((side) => `border-${side}-style`),
  "border-color": SIDES.map((side) => `border-${side}-color`),
  background: [
    "background-color",
    "background-image",
    "background-position",
    "background-size",
    "background-repeat",
    "background-origin",
    "background-clip",
    "background-attachment"
  ],
  font: ["font-style", "font-variant", "font-weight", "font-size", "line-height", "font-family"],
  animation: [
    "animation-duration",
    "animation-timing-function",
    "animation-delay",
    "animation-iteration-count",
    "animation-direction",
    "animation-fill-mode",
    "animation-play-state",
    "animation-name"
  ],
  transition: ["transition-property", "transition-duration", "transition-timing-function", "transition-delay"],
  outline: ["outline-color", "outline-style", "outline-width"],
  "place-items": ["align-items", "justify-items"],
  "text-decoration": ["text-decoration-line", "text-decoration-style", "text-decoration-color", "text-decoration-thickness"]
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

// 属性选择器规范化：引号外空白无意义，全部去掉（保留引号内原样）；不支持转义时返回 null。
function normalizeAttribute(raw) {
  let quote = null;
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quote) {
      out += ch;
      if (ch === "\\") return null;
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
    } else if (/\s/.test(ch)) {
      continue;
    } else if (ch === "\\") {
      return null;
    } else {
      out += ch;
    }
  }
  if (quote || !out) return null;
  return out.toLowerCase();
}

// 解析单个复合选择器（无组合器）：返回简单选择器约束集合与特指度 [id, class/attr/pseudo, element]。
// 含 :not()/:is()/:where()/:has()、转义或其他无法保证语义等价的写法返回 null（保守跳过）。
function parseCompound(source) {
  const simples = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "*") {
      i += 1; // 通配符不增加约束与特指度
      continue;
    }
    if (ch === "#" || ch === ".") {
      const match = (ch === "#" ? /^#([A-Za-z_][\w-]*)/ : /^\.([A-Za-z_][\w-]*)/).exec(source.slice(i));
      if (!match) return null;
      simples.push({ key: `${ch}${match[1]}`, weight: ch === "#" ? 100 : 10 });
      i += match[0].length;
      continue;
    }
    if (ch === "[") {
      let quote = null;
      let j = i + 1;
      for (; j < source.length; j += 1) {
        const c = source[j];
        if (quote) {
          if (c === "\\") return null;
          if (c === quote) quote = null;
        } else if (c === '"' || c === "'") quote = c;
        else if (c === "]") break;
      }
      if (j >= source.length) return null;
      const attr = normalizeAttribute(source.slice(i + 1, j));
      if (attr === null) return null;
      simples.push({ key: `[${attr}]`, weight: 10 });
      i = j + 1;
      continue;
    }
    if (ch === ":") {
      if (source[i + 1] === ":") {
        const match = /^::([A-Za-z-][\w-]*)/.exec(source.slice(i));
        if (!match) return null;
        simples.push({ key: `::${match[1].toLowerCase()}`, weight: 1 });
        i += match[0].length;
        continue;
      }
      const match = /^:([A-Za-z-][\w-]*)/.exec(source.slice(i));
      if (!match) return null;
      const name = match[1].toLowerCase();
      let end = i + match[0].length;
      if (source[end] === "(") {
        if (name === "not" || name === "is" || name === "where" || name === "has") return null;
        let depth = 0;
        let quote = null;
        let k = end;
        for (; k < source.length; k += 1) {
          const c = source[k];
          if (quote) {
            if (c === "\\") return null;
            if (c === quote) quote = null;
          } else if (c === '"' || c === "'") quote = c;
          else if (c === "(") depth += 1;
          else if (c === ")") {
            depth -= 1;
            if (depth === 0) break;
          }
        }
        if (depth !== 0) return null;
        const inner = source
          .slice(end + 1, k)
          .trim()
          .replace(/\s+/g, " ");
        simples.push({ key: `:${name}(${inner})`, weight: 10 });
        end = k + 1;
      } else {
        simples.push({ key: `:${name}`, weight: 10 });
      }
      i = end;
      continue;
    }
    const match = /^([A-Za-z][\w-]*)/.exec(source.slice(i));
    if (!match) return null;
    simples.push({ key: match[1].toLowerCase(), weight: 1 });
    i += match[0].length;
  }
  if (!simples.length) return null;
  const spec = [0, 0, 0];
  for (const simple of simples) {
    if (simple.weight >= 100) spec[0] += 1;
    else if (simple.weight >= 10) spec[1] += 1;
    else spec[2] += 1;
  }
  return { simples, spec };
}

// 把复杂选择器拆成 [复合, 组合器, 复合, ...]；不支持的写法返回 null。
function parseSelector(selector) {
  const tokens = [];
  let current = "";
  let quote = null;
  let bracket = 0;
  let paren = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i];
    if (quote) {
      current += ch;
      if (ch === "\\") return null;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "[" || ch === "(") {
      if (ch === "[") bracket += 1;
      else paren += 1;
      current += ch;
      continue;
    }
    if (ch === "]" || ch === ")") {
      if (ch === "]") bracket -= 1;
      else paren -= 1;
      current += ch;
      continue;
    }
    if (bracket === 0 && paren === 0 && /[\s>+~]/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = "";
      }
      if (ch === ">" || ch === "+" || ch === "~") {
        if (!tokens.length || tokens[tokens.length - 1] === " " || /[>+~]/.test(tokens[tokens.length - 1])) return null;
        tokens.push(ch);
      } else {
        let j = i;
        while (j + 1 < selector.length && /\s/.test(selector[j + 1])) j += 1;
        const next = selector[j + 1];
        i = j;
        if (
          tokens.length &&
          !tokens[tokens.length - 1].endsWith(" ") &&
          !/[>+~]/.test(tokens[tokens.length - 1]) &&
          next &&
          !/[>+~]/.test(next)
        ) {
          tokens.push(" ");
        }
      }
      continue;
    }
    current += ch;
  }
  if (quote || bracket !== 0 || paren !== 0) return null;
  if (current) tokens.push(current);
  if (!tokens.length || tokens[tokens.length - 1] === " " || /[>+~]/.test(tokens[tokens.length - 1])) return null;
  const comps = [];
  const combs = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (i % 2 === 1) {
      if (token !== " " && !/[>+~]/.test(token)) return null;
      combs.push(token);
    } else {
      if (token === " " || /[>+~]/.test(token)) return null;
      const comp = parseCompound(token);
      if (!comp) return null;
      comps.push(comp);
    }
  }
  if (comps.length !== combs.length + 1) return null;
  const spec = [0, 0, 0];
  for (const comp of comps) for (let k = 0; k < 3; k += 1) spec[k] += comp.spec[k];
  return { comps, combs, spec };
}

function compareSpec(a, b) {
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

// 判断选择器 early 的匹配集合是否被 later 完全包含：
// 复合选择器约束只减不增（later 要求的前文都有 → 前文元素必满足 later），组合器只放宽：
// `>` → 后代空格；`+` → `~`。链长度必须相同（不推断跨层传递）。
function selectorImplies(early, later) {
  if (early.comps.length !== later.comps.length) return false;
  for (let i = 0; i < early.comps.length; i += 1) {
    const earlyKeys = new Set(early.comps[i].simples.map((simple) => simple.key));
    for (const simple of later.comps[i].simples) if (!earlyKeys.has(simple.key)) return false;
  }
  for (let i = 0; i < early.combs.length; i += 1) {
    const a = early.combs[i];
    const b = later.combs[i];
    if (a === b) continue;
    if (a === ">" && b === " ") continue;
    if (a === "+" && b === "~") continue;
    return false;
  }
  return true;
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

// 旧引擎回退写法（先 vh/vw、后 dvh/dvw/svh/lvh）不是死声明：不支持新单位的浏览器就靠前一条。
const FALLBACK_UNIT = /\d(?:dvh|dvw|svh|svw|lvh|lvw|dvi|dvb|svi|lvb|dvb)\b/i;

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
  // 后文按「单个选择器 × 展开属性」登记候选；同一属性同条件下按出现顺序比较。
  const byKey = new Map();
  const parsedCache = new Map();
  const parsedOf = (selector) => {
    if (!parsedCache.has(selector)) parsedCache.set(selector, parseSelector(selector));
    return parsedCache.get(selector);
  };
  for (const decl of all) {
    for (const selector of decl.selectors) {
      const parsed = parsedOf(selector);
      for (const component of expand(decl.prop)) {
        const key = `${decl.context}||${component}`;
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push({ decl, selector, parsed });
      }
    }
  }
  const winnerFor = (decl, selector, parsed, component) => {
    const list = byKey.get(`${decl.context}||${component}`) || [];
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const entry = list[i];
      const winner = entry.decl;
      if (winner.index <= decl.index) break;
      if (!winner.important && decl.important) continue;
      const sameSelector = entry.selector === selector;
      const implied = parsed && entry.parsed && compareSpec(entry.parsed.spec, parsed.spec) >= 0 && selectorImplies(parsed, entry.parsed);
      if (!sameSelector && !implied) continue;
      if (!FALLBACK_UNIT.test(decl.raw) && FALLBACK_UNIT.test(winner.raw)) return null;
      return winner;
    }
    return null;
  };
  const dead = [];
  for (const decl of all) {
    const covered = decl.selectors.every((selector) => {
      const parsed = parsedOf(selector);
      return expand(decl.prop).every((component) => Boolean(winnerFor(decl, selector, parsed, component)));
    });
    if (covered) dead.push(decl);
  }
  return dead;
}

for (const [name, build] of [
  ["deferred", buildDeferredCss],
  ["critical", buildCriticalCss]
]) {
  test(`${name} CSS 不含被后文覆盖的死声明`, () => {
    const dead = findDeadDeclarations(build());
    const sample = dead
      .slice(0, 8)
      .map((d) => `${d.context || "(base)"} || ${d.selector.replace(/\s+/g, " ")} → ${d.raw.slice(0, 60)}`)
      .join(" | ");
    assert.equal(dead.length, 0, `${name} 有 ${dead.length} 条死声明（同条件下后文已覆盖）：${sample}`);
  });
}

test("死声明判定覆盖简写展开（overflow / border / flex）", () => {
  const css = `
    .a { overflow: hidden; border: 1px solid #fff; flex: 1; }
    .a { overflow-x: hidden; overflow-y: auto; border-color: red; }
    .b { border: 0; flex-basis: 10px; }
    .b:hover { border: 2px solid red; flex: 0 0 auto; }
  `;
  const dead = findDeadDeclarations(css).map((d) => `${d.selector} → ${d.raw}`);
  // .a 的 overflow 两个长写都被覆盖；border 只覆盖颜色、flex 只覆盖 basis，都不能算死。
  assert.deepEqual(dead, [".a → overflow: hidden"]);
});

test("死声明判定覆盖跨选择器匹配集合包含（同链放宽组合器/约束与换序）", () => {
  const css = `
    .a > .b { color: red; padding: 1px; }
    .a .b { color: blue; }
    .x .y { margin: 0; }
    .x > .y { margin: 2px; }
    .p.q { width: 10px; height: 10px; }
    .q.p { width: 12px; height: 12px; }
    .m, .n > .o { opacity: 0.5; }
    .m { opacity: 1; }
    .n .o { opacity: 1; }
    .k.l { top: 1px; }
    .k { top: 2px; }
  `;
  const dead = findDeadDeclarations(css).map((d) => `${d.selector} → ${d.raw}`);
  // .a>.b 的 color 被 .a .b 完全覆盖；padding 不在后文，仍活。
  // .x .y 不能被更窄的 .x>.y 覆盖；.p.q 与 .q.p 同集合换序被覆盖；
  // 列表声明被两条不同后文分别覆盖；.k.l 特指度高于 .k，不能被覆盖。
  assert.deepEqual(dead, [".a > .b → color: red", ".p.q → width: 10px", ".p.q → height: 10px", ".m, .n > .o → opacity: 0.5"]);
});
