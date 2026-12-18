// 0.11.101：deferred CSS 时序守卫（静态检查）。
//
// 背景：0.10.38 起 deferred CSS 只在「首帧后 700ms」才请求（0.10.41 为 P95 采样窗口刻意延后）。
// 4G 节流实测：点击职业后 ~1.5s 页面是无样式裸布局——顶栏裸 logo 325px（0.11.80 把外框移出
// critical 后更明显）、动作条 display:block 撑高、日志原文；直到首帧 +700ms 之后样式才到。
// 0.11.101 把请求提前到 chooseClass / loadGame 的开头（与职业配置、绘制层并行），窗口缩到 ~0.2s。
//
// 这里锁住三件事：两个入口都必须在网络 await 之前发起请求；first-frame 的 700ms 退路保留；
// 幂等守卫还在（不能重复插第二张 link）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

const MAIN = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");

test("chooseClass 在等职业配置之前就发 deferred CSS 请求", () => {
  const start = MAIN.indexOf("export async function chooseClass");
  assert.ok(start > 0, "找不到 chooseClass");
  const ensure = MAIN.indexOf("await ensureClassConfig(classId)", start);
  const call = MAIN.indexOf("loadDeferredCss();", start);
  assert.ok(call > start, "chooseClass 里找不到 loadDeferredCss() 调用");
  assert.ok(call < ensure, "loadDeferredCss() 必须在 await ensureClassConfig 之前调用，否则还是串行等待");
});

test("loadGame 在读档资产之前就发 deferred CSS 请求", () => {
  const start = MAIN.indexOf("export async function loadGame");
  assert.ok(start > 0, "找不到 loadGame");
  const assets = MAIN.indexOf("await loadBootAssets(", start);
  const call = MAIN.indexOf("loadDeferredCss();", start);
  assert.ok(call > start, "loadGame 里找不到 loadDeferredCss() 调用");
  assert.ok(call < assets, "loadDeferredCss() 必须在 await loadBootAssets 之前调用");
});

test("首帧后 700ms 的 hydrateDecor 退路保留", () => {
  assert.match(MAIN, /setTimeout\(hydrateDecor,\s*700\)/, "first-frame 的 700ms 退路被删了，其它路径会永远等不到 deferred CSS");
  assert.match(MAIN, /if \(deferredCssRequested\) return;/, "loadDeferredCss 的幂等守卫丢失");
});
