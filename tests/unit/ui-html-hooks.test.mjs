// 0.11.116：静态 HTML 钩子可达性守卫。
//
// 背景：0.11.114 清掉 4 处死 HTML 钩子（id normalAttackTooltip/viewZoomOptions，
// class hero-stats/bestiary-list）时没有守卫兜底；此后新增的静态 id/class 若无人消费，
// 会一直躺在 index.html 里既占传输字节又误导后续维护。
// 本守卫把 index.html 的静态标记拆成「声明」与「引用」两侧：
// 1. 每个静态 id 必须被运行时 JS/CSS（含 inline <style>/<script>）、测试或工具引用；
// 2. 每个静态 class 必须出现在 CSS 选择器（含 inline style）或运行时/测试/工具引用中；
// 3. id 不得重复，for / aria-labelledby / aria-describedby / aria-controls / aria-owns 不得指向不存在的 id。
// tests/ui-inventory-hint.cjs 把 .equipment-card 当滚动选择器，属于合法测试钩子，不由本守卫误杀。
// 0.11.118 起补「只写不读」守卫：HTML/JS 模板产出的 data-* 必须至少有一处消费
// （closest/querySelector 的 [data-x]、dataset.x、getAttribute/hasAttribute，或 hydrateImages("data-x") 这类字符串参数），
// 否则就是只躺在 DOM 里的化石属性。
// 0.11.117 起补反向守卫：运行时 JS 里的 $("id") / getElementById / querySelector 字面量，
// 以及 CSS 的 #id 选择器，必须能在静态 HTML 或 JS 字面量模板里找到对应声明/产出；
// 否则拼错 id/class/data-* 时 querySelector 只会静默返回 null，没有测试会察觉。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "../..");
const INDEX = path.join(ROOT, "game", "index.html");
const SELF = path.resolve(import.meta.filename);
const REF_ATTRS = ["for", "aria-labelledby", "aria-describedby", "aria-controls", "aria-owns"];

function walkFiles(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, exts, out);
    else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasToken(text, token) {
  return new RegExp(`(?<![\\w-])${escapeRegExp(token)}(?![\\w-])`).test(text);
}

function stripBlocks(html) {
  return html.replace(/<script\b[\s\S]*?<\/script>/gi, "").replace(/<style\b[\s\S]*?<\/style>/gi, "");
}

function extractBlocks(html, tag) {
  return [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi"))].map((m) => m[1]).join("\n");
}

// 从静态标记（已剥 script/style）提取 id/class 声明与残留的 for/aria-* 引用。
function parseStaticMarkup(markup) {
  const ids = [];
  const classes = [];
  const attrRefs = [];
  for (const tag of markup.match(/<[a-zA-Z][^>]*>/g) || []) {
    for (const match of tag.matchAll(/\bid="([^"]+)"/g)) ids.push(match[1]);
    for (const match of tag.matchAll(/\bclass="([^"]*)"/g)) {
      for (const token of match[1].split(/\s+/).filter(Boolean)) classes.push(token);
    }
    for (const attr of REF_ATTRS) {
      for (const match of tag.matchAll(new RegExp(`\\b${attr}="([^"]+)"`, "g"))) {
        for (const token of match[1].split(/\s+/).filter(Boolean)) attrRefs.push({ attr, value: token });
      }
    }
  }
  return { ids, classes, attrRefs };
}

// 剥离标记里的 id/class 声明，保留 for/aria 引用；脚本与样式块由调用方单独纳入引用源。
function stripDeclarations(markup) {
  return markup.replace(/\bid="[^"]*"/g, "").replace(/\bclass="[^"]*"/g, "");
}

// 核心判定：返回未找到引用的 id / class。cssText 含外部 CSS + inline style；
// runtimeText 含运行时 JS、内联 script、测试与工具；markupRest 含静态标记除声明外的残留引用。
function findDeadStaticHooks({ markup, cssText, runtimeText, markupRest = stripDeclarations(markup) }) {
  const { ids, classes } = parseStaticMarkup(markup);
  const cssAndRuntime = `${cssText}\n${runtimeText}`;
  const deadIds = [...new Set(ids)].filter((id) => !hasToken(cssAndRuntime, id) && !hasToken(markupRest, id));
  const deadClasses = [...new Set(classes)].filter((cls) => {
    const inSelector = new RegExp(`\\.${escapeRegExp(cls)}(?![\\w-])`).test(cssText);
    return !inSelector && !hasToken(runtimeText, cls) && !hasToken(markupRest, cls);
  });
  return { deadIds: deadIds.sort(), deadClasses: deadClasses.sort() };
}

function findHtmlIntegrityIssues(markup) {
  const { ids, attrRefs } = parseStaticMarkup(markup);
  const seen = new Set();
  const duplicates = new Set();
  for (const id of ids) {
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  const dangling = attrRefs.filter((entry) => !seen.has(entry.value)).map((entry) => `${entry.attr}="${entry.value}"`);
  return { duplicates: [...duplicates].sort(), dangling: [...new Set(dangling)].sort() };
}

function loadRepoContext() {
  const html = fs.readFileSync(INDEX, "utf8");
  const markup = stripBlocks(html);
  const inlineCss = extractBlocks(html, "style");
  const inlineJs = extractBlocks(html, "script");
  const externalCss = fs.readFileSync(path.join(ROOT, "game", "game.css"), "utf8");
  const runtimeJs = walkFiles(path.join(ROOT, "game", "src"), [".js"])
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n");
  const testFiles = walkFiles(path.join(ROOT, "tests"), [".cjs", ".mjs"]).filter((file) => path.resolve(file) !== SELF);
  const testText = testFiles.map((file) => fs.readFileSync(file, "utf8")).join("\n");
  const toolFiles = walkFiles(path.join(ROOT, "tools"), [".mjs", ".py", ".sh"]);
  const toolText = toolFiles.map((file) => fs.readFileSync(file, "utf8")).join("\n");
  return {
    markup,
    cssText: `${externalCss}\n${inlineCss}`,
    runtimeJs,
    inlineJs,
    runtimeText: `${runtimeJs}\n${inlineJs}\n${testText}\n${toolText}`
  };
}

// ===== 0.11.117 反向引用守卫 =====
// 从选择器字面量里提取 id / class / data-*（先去掉引号内字符串与属性选择器，避免把属性值当钩子）。
function collectSelectorHooks(selector) {
  const withoutQuotes = selector.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, " ");
  const withoutAttrs = withoutQuotes.replace(/\[[^\]]*\]/g, " ");
  const ids = [...withoutAttrs.matchAll(/#([A-Za-z_][\w-]*)/g)].map((match) => match[1]);
  const classes = [...withoutAttrs.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((match) => match[1]);
  const dataAttrs = [...selector.matchAll(/\[(data-[a-z0-9-]+)(?=[\s\]^$*~|]|=)/g)].map((match) => match[1]);
  return { ids, classes, dataAttrs };
}

// 收集运行时 JS 字面量里的钩子读取：$(id)、getElementById、querySelector 系列与 dataset.x。
function collectJsHookReferences(jsText) {
  const ids = new Set();
  const classes = new Set();
  const dataAttrs = new Set();
  for (const match of jsText.matchAll(/\$\(\s*["']([^"']+)["']\s*\)/g)) ids.add(match[1]);
  for (const match of jsText.matchAll(/\bgetElementById\(\s*["']([^"']+)["']\s*\)/g)) ids.add(match[1]);
  for (const match of jsText.matchAll(/\b(?:querySelector|querySelectorAll|closest|matches)\(\s*(["\'])([^"\']+)\1/g)) {
    const hooks = collectSelectorHooks(match[2]);
    for (const id of hooks.ids) ids.add(id);
    for (const cls of hooks.classes) classes.add(cls);
    for (const attr of hooks.dataAttrs) dataAttrs.add(attr);
  }
  for (const match of jsText.matchAll(/\.dataset\.([A-Za-z0-9_]+)/g)) {
    dataAttrs.add(`data-${match[1].replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}`);
  }
  return { ids, classes, dataAttrs };
}

// 收集 CSS 每条规则前导里的 #id 与 [data-*] 选择器（不进声明体，避免把颜色值 #fff 当 id）。
function collectCssHookReferences(cssText) {
  const ids = new Set();
  const classes = new Set();
  const dataAttrs = new Set();
  const stripped = cssText.replace(/\/\*[\s\S]*?\*\//g, " ");
  for (const match of stripped.matchAll(/([^{}]+)\{/g)) {
    const hooks = collectSelectorHooks(match[1]);
    for (const id of hooks.ids) ids.add(id);
    for (const cls of hooks.classes) classes.add(cls);
    for (const attr of hooks.dataAttrs) dataAttrs.add(attr);
  }
  return { ids, classes, dataAttrs };
}

// 收集 HTML 与运行时 JS 字面量模板能产出的钩子声明。
function collectHookProducers({ markup, runtimeJs }) {
  const { ids, classes } = parseStaticMarkup(markup);
  const idSet = new Set(ids);
  const classSet = new Set(classes);
  const dataSet = new Set(markup.match(/\bdata-[a-z0-9-]+\b/g) || []);
  // JS 模板里写死的 id（动态拼接的保守跳过）。
  for (const match of runtimeJs.matchAll(/\bid=["']([A-Za-z][\w-]*)["']/g)) idSet.add(match[1]);
  for (const match of runtimeJs.matchAll(/setAttribute\(\s*["']id["']\s*,\s*["']([^"']+)["']\s*\)/g)) idSet.add(match[1]);
  // JS 模板 class="..." 里的静态 token（模板插值整体剔除，不猜动态类别名）。
  const addClassTokens = (value) => {
    const cleaned = value.replace(/\$\{[\s\S]*?\}/g, " ");
    for (const token of cleaned.split(/\s+/)) if (/^[A-Za-z_][\w-]*$/.test(token)) classSet.add(token);
  };
  // class 属性值里可能嵌 ${cond ? " done" : ""} 这种带引号的模板插值，需按 ${} 深度配对取完整值。
  for (const match of runtimeJs.matchAll(/\bclass=(["'])/g)) {
    const quote = match[1];
    let i = match.index + match[0].length;
    let depth = 0;
    let value = "";
    for (; i < runtimeJs.length; i += 1) {
      const ch = runtimeJs[i];
      if (depth === 0 && ch === quote) break;
      if (depth === 0 && ch === "$" && runtimeJs[i + 1] === "{") {
        depth = 1;
        value += "${";
        i += 1;
      } else if (depth > 0) {
        if (ch === "{") depth += 1;
        else if (ch === "}") depth -= 1;
        value += ch;
      } else {
        value += ch;
      }
    }
    addClassTokens(value);
  }
  for (const match of runtimeJs.matchAll(/\bsetClass\(\s*[^,]+,\s*["']([^"']+)["']/g)) addClassTokens(match[1]);
  for (const match of runtimeJs.matchAll(/\bsetClassName\(\s*[^,]+,\s*["'`]([^"'`]+)["'`]/g)) addClassTokens(match[1]);
  for (const match of runtimeJs.matchAll(/\.classList\.(?:add|remove|toggle|contains)\(([^)]*)\)/g)) {
    for (const token of match[1].matchAll(/["']([^"']+)["']/g)) addClassTokens(token[1]);
  }
  for (const match of runtimeJs.matchAll(/\bclassName\s*=\s*["'`]([^"'`]+)["'`]/g)) addClassTokens(match[1]);
  // data-* 产出：模板/标签属性 data-x="..."（排除 [data-x="..."] 选择器写法）、setAttribute、dataset.x =。
  for (const match of runtimeJs.matchAll(/(?<!\[)\bdata-[a-z0-9-]+(?==["'`])/g)) dataSet.add(match[0]);
  for (const match of runtimeJs.matchAll(/\bsetAttribute\(\s*["'](data-[a-z0-9-]+)["']/g)) dataSet.add(match[1]);
  for (const match of runtimeJs.matchAll(/\.dataset\.([A-Za-z0-9_]+)\s*=(?!=)/g)) {
    dataSet.add(`data-${match[1].replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}`);
  }
  return { ids: idSet, classes: classSet, dataAttrs: dataSet };
}

// 返回运行时字面量引用但 HTML/JS/CSS 从未声明的悬空钩子。
function findDanglingHookReferences({ markup, cssText, runtimeJs }) {
  const producers = collectHookProducers({ markup, runtimeJs });
  const jsRefs = collectJsHookReferences(runtimeJs);
  const cssRefs = collectCssHookReferences(cssText);
  const missingIds = [...new Set([...jsRefs.ids, ...cssRefs.ids])].filter((id) => !producers.ids.has(id)).sort();
  // class 只查运行时 JS 字面量查询（CSS 类可能由模板插值/数据常量动态拼出，交给 css-unused-selectors 做宽松扫描）。
  const missingClasses = [...new Set(jsRefs.classes)].filter((cls) => !producers.classes.has(cls)).sort();
  const missingDataAttrs = [...new Set([...jsRefs.dataAttrs, ...cssRefs.dataAttrs])]
    .filter((attr) => !producers.dataAttrs.has(attr))
    .sort();
  return { missingIds, missingClasses, missingDataAttrs };
}

const CONTEXT = loadRepoContext();

test("静态 HTML 的 id 全部被运行时 JS/CSS 或测试引用（无死 id）", () => {
  const { deadIds } = findDeadStaticHooks(CONTEXT);
  assert.deepEqual(deadIds, [], `存在 ${deadIds.length} 个无人引用的静态 id：${deadIds.join(", ")}`);
});

test("静态 HTML 的 class 全部被 CSS 选择器或运行时/测试引用（无死 class）", () => {
  const { deadClasses } = findDeadStaticHooks(CONTEXT);
  assert.deepEqual(deadClasses, [], `存在 ${deadClasses.length} 个无人引用的静态 class：${deadClasses.join(", ")}`);
});

test("静态 HTML id 不重复且 for / aria 引用不悬空", () => {
  const { duplicates, dangling } = findHtmlIntegrityIssues(CONTEXT.markup);
  assert.deepEqual(duplicates, [], `存在重复 id：${duplicates.join(", ")}`);
  assert.deepEqual(dangling, [], `存在悬空引用：${dangling.join(", ")}`);
});

test("守卫合成用例：能抓死 id/class 与悬空引用，并放行 CSS/JS/内联样式引用", () => {
  const markup = [
    '<div id="usedByJs" class="usedByCss inlineClass dead-class"></div>',
    '<div id="dead-id" class="live-by-js"></div>',
    '<label for="missing-id"></label>',
    '<button aria-labelledby="ok-id also-missing"></button>',
    '<span id="ok-id"></span>'
  ].join("");
  const cssText = ".usedByCss { color: red; } .inlineClass { color: blue; }";
  const runtimeText = 'document.getElementById("usedByJs"); setClass(el, "live-by-js", true);';
  const dead = findDeadStaticHooks({ markup, cssText, runtimeText });
  assert.deepEqual(dead.deadIds, ["dead-id"]);
  assert.deepEqual(dead.deadClasses, ["dead-class"]);
  const integrity = findHtmlIntegrityIssues(markup);
  assert.deepEqual(integrity.duplicates, []);
  assert.deepEqual(integrity.dangling, ['aria-labelledby="also-missing"', 'for="missing-id"']);
});

// ===== 0.11.117 反向守卫测试 =====

// 收集所有 data-* 产出（静态 HTML 标签属性 + JS 模板属性 + setAttribute + dataset.x =）。
function collectDataAttrProducers({ markup, runtimeJs }) {
  const produced = new Set(markup.match(/(?<!\[)\bdata-[a-z0-9-]+\b/g) || []);
  for (const match of runtimeJs.matchAll(/(?<!\[)\bdata-[a-z0-9-]+(?==["'`])/g)) produced.add(match[0]);
  for (const match of runtimeJs.matchAll(/setAttribute\(\s*["'](data-[a-z0-9-]+)["']/g)) produced.add(match[1]);
  for (const match of runtimeJs.matchAll(/\.dataset\.([A-Za-z0-9_]+)\s*=(?!=)/g)) {
    produced.add(`data-${match[1].replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}`);
  }
  return produced;
}

// 收集 data-* 消费：整串字符串参数、[data-x] 选择器、dataset.x、getAttribute/hasAttribute。
function collectDataAttrReaders({ runtimeJs, cssText }) {
  const read = new Set(runtimeJs.match(/["'](data-[a-z0-9-]+)["']/g)?.map((token) => token.slice(1, -1)) || []);
  for (const source of [runtimeJs, cssText]) {
    for (const match of source.matchAll(/\[(data-[a-z0-9-]+)/g)) read.add(match[1]);
  }
  for (const match of runtimeJs.matchAll(/(?:getAttribute|hasAttribute)\(\s*["'](data-[a-z0-9-]+)["']/g)) read.add(match[1]);
  for (const match of runtimeJs.matchAll(/\.dataset\.([A-Za-z0-9_]+)/g)) {
    read.add(`data-${match[1].replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}`);
  }
  return read;
}

// 返回写了但无人读的 data-* 属性。
function findWriteOnlyDataAttrs({ markup, runtimeJs, cssText }) {
  const produced = collectDataAttrProducers({ markup, runtimeJs });
  const read = collectDataAttrReaders({ runtimeJs, cssText });
  return [...produced].filter((name) => !read.has(name)).sort();
}

const RUNTIME_CONTEXT = { markup: CONTEXT.markup, cssText: CONTEXT.cssText, runtimeJs: `${CONTEXT.runtimeJs}\n${CONTEXT.inlineJs}` };

test("运行时 JS/CSS 字面量引用的 id 都能在 HTML/JS 里找到声明（无悬空 id）", () => {
  const { missingIds } = findDanglingHookReferences(RUNTIME_CONTEXT);
  assert.deepEqual(missingIds, [], `存在 ${missingIds.length} 个悬空 id 引用：${missingIds.join(", ")}`);
});

test("运行时 JS 查询的 class 都能在 HTML/JS 模板里找到产出（无悬空 class）", () => {
  const { missingClasses } = findDanglingHookReferences(RUNTIME_CONTEXT);
  assert.deepEqual(missingClasses, [], `存在 ${missingClasses.length} 个悬空 class 引用：${missingClasses.join(", ")}`);
});

test("运行时 JS/CSS 引用的 data-* 钩子都有 HTML/JS 产出（无悬空 data-*）", () => {
  const { missingDataAttrs } = findDanglingHookReferences(RUNTIME_CONTEXT);
  assert.deepEqual(missingDataAttrs, [], `存在 ${missingDataAttrs.length} 个悬空 data-* 引用：${missingDataAttrs.join(", ")}`);
});

test("反向守卫合成用例：能抓悬空 id/class/data-*，并放行 JS 模板动态产出", () => {
  const markup = '<div id="exists" class="btn" data-ok></div><button data-panel-retry></button>';
  const cssText = "#exists { color: red; } #ghost { color: blue; } .btn[data-ok] {} [data-css-only] {}";
  const runtimeJs = [
    '$("exists"); $("missing-id"); getElementById("gone-id");',
    'querySelector(".btn"); querySelector(".missing-class"); querySelector("[data-missing]");',
    'const html = `<span id="made" class="made-class" data-made="1" data-buy="${x}"></span>`;',
    'setClass(el, "dyn", true); querySelector(".dyn");',
    'setAttribute("data-set", "1"); selector.query("[data-set]");'
  ].join("\n");
  const missing = findDanglingHookReferences({ markup, cssText, runtimeJs });
  assert.deepEqual(missing.missingIds, ["ghost", "gone-id", "missing-id"]);
  assert.deepEqual(missing.missingClasses, ["missing-class"]);
  assert.deepEqual(missing.missingDataAttrs, ["data-css-only", "data-missing"]);
});

test("没有只写不读的 data-* 属性（产物必须有人消费）", () => {
  const writeOnly = findWriteOnlyDataAttrs(RUNTIME_CONTEXT);
  assert.deepEqual(writeOnly, [], `存在 ${writeOnly.length} 个只写不读的 data-*：${writeOnly.join(", ")}`);
});

test("只写不读守卫合成用例：能抓无消费的属性，并放行选择器/dataset/字符串参数消费", () => {
  const markup = '<div data-used></div><div data-by-js="1"></div><div data-dead="2"></div><div data-dead-boolean></div>';
  const runtimeJs = [
    'closest("[data-used]");',
    "el.dataset.byJs;",
    'hydrateImages("data-hydrated");',
    'const html = `<span data-hydrated="1" data-dead="3" data-dead-boolean></span>`;'
  ].join("\n");
  const writeOnly = findWriteOnlyDataAttrs({ markup, runtimeJs, cssText: "" });
  assert.deepEqual(writeOnly, ["data-dead", "data-dead-boolean"]);
});
