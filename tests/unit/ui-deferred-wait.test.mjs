// 0.11.81：deferred CSS 的时序守卫（静态检查）。
//
// 背景：0.11.80 把 deferred 从 52,507B 长到 54,495B（+3.8%），一次全量跑红两条用例
// （`ui-abyss-choice` 桌面露出手机祝福条、`ui-blessing-landscape` 480×320 三列变单列）——
// 两条都不是产品回归，是「测几何/可见性 + 用固定 waitForTimeout 猜样式到没到」。
// 这类用例会随 deferred 体积线性变脆，而且失败时表现成「布局坏了」，很容易被误判成产品 bug。
//
// 本用例把这条经验固化成可执行规则：凡是 TEST_PATTERN 命中的脚本，
//   · 出现了几何/样式测量（GEO_PATTERN），且
//   · 出现了固定 sleep（SLEEP_PATTERN），
// 就必须同时出现 waitForDeferredCss / ensureDeferredCss，否则判红。
//
// 白名单只放两类合法的「就是不能等」：
//   · ui-class-entry：测的是选职业这一屏，此时 main.js 还没到 first-frame、deferred 根本没请求；
//   · ui-boot-first-paint：故意把 deferred 请求挂死，量的就是纯 critical 的首帧。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TESTS_DIR = fileURLToPath(new URL("..", import.meta.url));
const GEO_PATTERN =
  /getBoundingClientRect|getComputedStyle|offsetWidth|clientWidth|scrollHeight|isVisible|elementFromPoint|gridTemplateColumns/;
const SLEEP_PATTERN = /waitForTimeout\(/;
const WAIT_PATTERN = /await\s+(?:waitForDeferredCss|ensureDeferredCss)\(/;

// 注释里出现函数名不算数：把「注释掉调用」当成修好了是这类守卫最容易被骗过的地方。
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const EXEMPT = new Map([
  ["ui-class-entry.cjs", "测选职业首帧，deferred 尚未请求，不能强等"],
  ["ui-boot-first-paint.cjs", "故意挂住 deferred，量纯 critical 首帧"]
]);

function offenders() {
  const files = readdirSync(TESTS_DIR).filter((name) => /^ui-.*\.cjs$/.test(name));
  return files
    .filter((name) => !EXEMPT.has(name))
    .filter((name) => {
      const source = stripComments(readFileSync(join(TESTS_DIR, name), "utf8"));
      return SLEEP_PATTERN.test(source) && GEO_PATTERN.test(source) && !WAIT_PATTERN.test(source);
    });
}

test("测几何又用固定 sleep 的 UI 用例必须显式等 deferred CSS", () => {
  const bad = offenders();
  assert.deepEqual(
    bad,
    [],
    `以下用例靠 waitForTimeout 猜样式是否到位，deferred 一变就假红：${bad.join("、")}。` +
      `请改用 waitForDeferredCss / ensureDeferredCss（tests/game-entry.cjs）。`
  );
});

test("game-entry 同时导出两种等待入口", async () => {
  const entry = readFileSync(join(TESTS_DIR, "game-entry.cjs"), "utf8");
  assert.match(entry, /module\.exports = \{[^}]*waitForDeferredCss/, "game-entry 缺少 waitForDeferredCss 导出");
  assert.match(entry, /module\.exports = \{[^}]*ensureDeferredCss/, "game-entry 缺少 ensureDeferredCss 导出");
});

test("白名单里的文件确实还存在", () => {
  const files = new Set(readdirSync(TESTS_DIR));
  for (const name of EXEMPT.keys()) {
    assert.ok(files.has(name), `白名单里的 ${name} 已经不存在，请从 EXEMPT 里删掉`);
  }
});
