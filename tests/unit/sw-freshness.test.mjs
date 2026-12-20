// 0.8.46 回归：Service Worker 对 JS/webmanifest 必须 network-first。
// 0.10.64：CSS 改为静态资源 cache-first，但缓存键带 ?v=APP_VERSION，避免旧样式跨版本复用。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const sw = readFileSync(new URL("../../game/sw.js", import.meta.url), "utf8");

test("JS 代码走 network-first 且失败时回退缓存", () => {
  assert.match(sw, /const isCode = \/\\\.\(js\|webmanifest\)\$\/\.test\(url\.pathname\)/);
  const branch = sw.slice(sw.indexOf("if (isCode)"), sw.indexOf("// 0.10.64：静态资源"));
  assert.match(branch, /fetch\(request, \{ cache: "no-cache" \}\)/);
  assert.match(branch, /catch\(\(\) => caches\.match\(request\)/);
  assert.doesNotMatch(branch, /caches\.match\(request\)\.then\(\(cached\) => \{\s*if \(cached\) return cached/);
});

test("CSS 等静态资源 cache-first，CSS 缓存键带版本", () => {
  assert.match(sw, /const isStatic = \/\\\.\(css\|webp\|png/);
  const branch = sw.slice(sw.indexOf("if (isStatic)"), sw.indexOf("// 其他静态资源"));
  assert.match(branch, /caches\.match\(cacheKey\)\.then\(\(cached\) => \{\s*if \(cached\) return cached/);
  assert.match(branch, /searchParams\.set\("v", APP_VERSION\)/);
  assert.match(branch, /fetch\(request\)/);
  assert.match(branch, /cache\.put\(cacheKey, copy\)/);
});

test("导航请求不做 HTTP 缓存复用", () => {
  assert.match(sw, /request\.mode === "navigate"[\s\S]*?fetch\(request, \{ cache: "no-cache" \}\)/);
});
