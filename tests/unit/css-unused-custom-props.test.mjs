// 0.11.108：critical / deferred 里定义的 CSS 自定义属性必须真的有人用。
//
// 背景：`game/game.css :root` 里还留着 `--panel`、`--panel-2`、`--panel-3`、`--teal-dark`、
// `--violet` 五个早期面板配色变量；源码/页面/构建 CSS 里既没有 `var(--...)` 消费，也没有
// JS 读取，却在首屏 critical 内联 CSS 里占约 96B。本用例按「变量名是否在源码/页面/构建 CSS
// 全文出现过」保守判定：只要还用于 `var()`、内联样式、`setProperty` 或 `getPropertyValue` 就判活，
// 只有彻底消失才判死。未引用类守卫（css-unused-selectors）之外单列，避免混类名扫描。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { buildCriticalCss, buildDeferredCss } from "../../tools/css-split.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");

function listJs(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listJs(full, out);
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

// 注意：game/index.html 内联了 critical CSS，判活前必须剥掉 <style> 块，
// 否则任何定义在 CSS 里的变量都会因“出现在内联样式里”而恒被判活。
const JS_TEXT = listJs(path.join(ROOT, "game/src"))
  .map((file) => fs.readFileSync(file, "utf8"))
  .join("\n");
const HTML_TEXT = fs.readFileSync(path.join(ROOT, "game/index.html"), "utf8").replace(/<style[\s\S]*?<\/style>/gi, "");
const ALL_CSS = `${buildCriticalCss()}\n${buildDeferredCss()}`;

// 收集 CSS 声明里定义的自定义属性名（排除 `var(--x)` 这种消费引用）
function collectCustomPropDefs(css) {
  const names = new Set();
  for (const match of css.matchAll(/(?:^|[{;\s])(--[a-zA-Z_][\w-]*)\s*:/g)) names.add(match[1]);
  return names;
}

function findUnusedCustomProps(css) {
  return [...collectCustomPropDefs(css)]
    .filter((name) => {
      // CSS 侧只认 var(--name) 形式的消费；JS/HTML 侧按名字全文出现判活（含 setProperty/getPropertyValue）。
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const consumedInCss = new RegExp(`var\\(\\s*${escaped}(?![\\w-])`).test(ALL_CSS);
      return !consumedInCss && !JS_TEXT.includes(name) && !HTML_TEXT.includes(name);
    })
    .sort();
}

test("critical 样式不含无人引用的自定义属性定义", () => {
  const unused = findUnusedCustomProps(buildCriticalCss());
  assert.deepEqual(unused, [], `critical 存在未引用自定义属性：${unused.join(", ")}`);
});

test("deferred 样式不含无人引用的自定义属性定义", () => {
  const unused = findUnusedCustomProps(buildDeferredCss());
  assert.deepEqual(unused, [], `deferred 存在未引用自定义属性：${unused.join(", ")}`);
});

test("0.11.108 清理的五个化石自定义属性不再出现在构建 CSS", () => {
  const fossils = ["--panel", "--panel-2", "--panel-3", "--teal-dark", "--violet"];
  for (const name of fossils) {
    assert.equal(ALL_CSS.includes(name), false, `${name} 仍在构建 CSS 中`);
  }
});
