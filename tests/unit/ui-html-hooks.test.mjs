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
    runtimeText: `${runtimeJs}\n${inlineJs}\n${testText}\n${toolText}`
  };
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
