// 0.11.105：critical / deferred 的类选择器必须能在源码或页面里找到出处。
//
// 背景：0.8.x 早期地图/装备/商店 DOM 改版后，`.status-divider`、`.zone-label`、`.town-label`、
// `.mine-label`、`.slot-glyph`、`.shop-good-glyph` 六个类名已从 game/src 与 game/index.html
// 彻底消失，但样式仍留在 deferred 里（约 614B）。本用例按「类名是否在 game/index.html +
// game/src/**/*.js 全文出现过」做保守扫描：只要源码/页面里有这个字符串（class 属性、
// classList 调用、模板拼装、CSS 选择器自拼等）就判活，未出现即判死。
// 这是子串级扫描，只会漏报不会误报；跨选择器特指度覆盖仍不在此守卫范围。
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

const SOURCE_TEXT = [path.join(ROOT, "game/index.html"), ...listJs(path.join(ROOT, "game/src"))]
  .map((file) => fs.readFileSync(file, "utf8"))
  .join("\n");

// 收集样式表里出现的所有类名（只看每条规则的选择器段，不进声明体）
function collectClassNames(css) {
  const names = new Set();
  const preludes = css.matchAll(/([^{}]+)\{/g);
  for (const match of preludes) {
    for (const cls of match[1].matchAll(/\.([a-zA-Z_][\w-]*)/g)) names.add(cls[1]);
  }
  return names;
}

function findUnusedClasses(css) {
  return [...collectClassNames(css)].filter((name) => !SOURCE_TEXT.includes(name)).sort();
}

test("critical 样式不含源码/页面里找不到的类选择器", () => {
  const unused = findUnusedClasses(buildCriticalCss());
  assert.deepEqual(unused, [], `critical 存在未引用类：${unused.join(", ")}`);
});

test("deferred 样式不含源码/页面里找不到的类选择器", () => {
  const unused = findUnusedClasses(buildDeferredCss());
  assert.deepEqual(unused, [], `deferred 存在未引用类：${unused.join(", ")}`);
});

test("0.11.105 清理的六个化石类不再出现在任何构建 CSS", () => {
  const fossils = ["status-divider", "zone-label", "town-label", "mine-label", "slot-glyph", "shop-good-glyph"];
  const built = `${buildCriticalCss()}\n${buildDeferredCss()}`;
  for (const name of fossils) {
    assert.equal(built.includes(`.${name}`), false, `.${name} 仍在构建 CSS 中`);
  }
});
