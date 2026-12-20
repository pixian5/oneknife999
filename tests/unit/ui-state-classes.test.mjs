// 0.11.114：JS 动态增删的状态 class 必须有对应 CSS 规则。
//
// 背景：0.11.113 修复的技能点角标 bug 有一个很轻的征兆——render-hud.js 里写着
// `skillBtn.classList.toggle("has-points", points > 0)`，但 game/game.css 里根本没有 `.has-points`。
// 补跳之前还有一处同型死钩子 `setClass(button, "on-cooldown", remaining > 0)`，同样没有任何样式或测试消费。
// 死钩子本身不一定报错，但它会让后续维护者误以为「状态已经被表达」，也让上一轮那种「有状态没样式」的
// 回归可以静悄悄留在仓库里。本用例把「动态切换的 class 必须在构建后的 critical + deferred CSS 里有规则」
// 固化成静态守卫：只抓确定死的（classList 增删/查询、setClass/setClassName 的字面量参数），
// 参数是变量或模板字符串时保守跳过，宁可漏报不误报。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCriticalCss, buildDeferredCss } from "../../tools/css-split.mjs";

const SRC_DIR = fileURLToPath(new URL("../../game/src/", import.meta.url));

// 注释里的示例代码（含上一轮修好的 has-points）不算动态钩子。
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return entry.name.endsWith(".js") ? [full] : [];
  });
}

// 从 CSS 选择器前导里取 class 名：只看 `{` 前的 prelude，避免把声明里的 url(.webp) 误当 class。
function cssClassSet(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const names = new Set();
  for (const match of clean.matchAll(/([^{}]+)\{/g)) {
    const prelude = match[1];
    if (/^\s*@/.test(prelude)) continue;
    for (const cls of prelude.matchAll(/\.([A-Za-z_][\w-]*)/g)) names.add(cls[1]);
  }
  return names;
}

// 返回 [{ token, file, line }]：只收字面量参数，变量/模板字符串一律跳过。
function dynamicStateClasses(source, file = "<source>") {
  const code = stripComments(source);
  const out = [];
  const add = (match, value) => {
    const line = code.slice(0, match.index).split("\n").length;
    for (const token of value.split(/\s+/).filter(Boolean)) out.push({ token, file, line });
  };
  // add/remove 可以一次传多个 class；toggle/contains 只看第一个参数。
  for (const match of code.matchAll(/\bclassList\.(?:add|remove)\(([^)]*)\)/g)) {
    for (const arg of match[1].matchAll(/["']([^"']+)["']/g)) add(match, arg[1]);
  }
  for (const match of code.matchAll(/\bclassList\.(?:toggle|contains)\(\s*["']([^"']+)["']/g)) add(match, match[1]);
  for (const pattern of [
    /\bsetClass\(\s*[^,]+,\s*["']([^"']+)["']/g,
    /\bsetClassName\(\s*[^,]+,\s*["']([^"']+)["']/g,
    /\.className\s*=\s*["']([^"']+)["']/g
  ]) {
    for (const match of code.matchAll(pattern)) add(match, match[1]);
  }
  return out;
}

function repoViolations() {
  const styles = cssClassSet(`${buildCriticalCss()}\n${buildDeferredCss()}`);
  const bad = [];
  for (const file of jsFiles(SRC_DIR)) {
    for (const hit of dynamicStateClasses(readFileSync(file, "utf8"), file.slice(SRC_DIR.length))) {
      if (!styles.has(hit.token)) bad.push(`${hit.file}:${hit.line} .${hit.token}`);
    }
  }
  return [...new Set(bad)].sort();
}

test("JS 动态切换的状态 class 必须在构建后的 CSS 中有规则", () => {
  const bad = repoViolations();
  assert.deepEqual(
    bad,
    [],
    `以下动态 class 没有对应 CSS，属于只写状态不表达样式的死钩子（像 0.11.113 前的 .has-points）：${bad.join("、")}。` +
      `若确实只是逻辑标记，请改为 data-* 或普通变量，不要往 classList 里塞没有样式的 class。`
  );
});

test("动态状态 class 扫描能识别字面量钩子并忽略非字面量参数", () => {
  const sample = `
    // 注释里的 setClass(el, "ghost", true) 不算
    el.classList.add("visible", "is-open");
    el.classList.remove("is-open");
    setClass(btn, "has-points", n > 0);
    setClassName(pill, "pill danger");
    el.className = "plain";
    el.classList.toggle(dynamicName, true);
    setClass(el, \`cooldown-\${n}\`, true);
  `;
  const tokens = [...new Set(dynamicStateClasses(sample).map((hit) => hit.token))].sort();
  assert.deepEqual(tokens, ["danger", "has-points", "is-open", "pill", "plain", "visible"]);

  const styles = cssClassSet(`
    .visible { display: block; }
    .is-open { opacity: 1; }
    @media (max-width: 360px) { .pill.danger { color: red; } }
  `);
  const missing = [...new Set(tokens)].filter((token) => !styles.has(token)).sort();
  assert.deepEqual(missing, ["has-points", "plain"]);
});
