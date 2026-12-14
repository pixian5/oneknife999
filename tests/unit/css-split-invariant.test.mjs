// 0.11.79：首屏关键 CSS 的边界守卫。
// 背景：`buildCriticalCss()` 之前把 `BOOT_FALLBACK_MARK` 到文件末尾**整段**内联，
// 于是「深层祝福三选一面板」「六技能槽媒体查询」这类进游戏后才出现的样式被塞进 index.html，
// 首屏白拿 4.9KB（gzip 约 0.8KB）；0.11.78 加横屏祝福改法时也正是踩到这个坑才发现的。
// 本用例锁三件事：
//   ① 深层/弹窗类组件样式不得出现在 critical（只能进 deferred）；
//   ② 启动与选职业真正需要的规则必须仍在 critical（否则首屏会闪一版裸样式）；
//   ③ critical 体积有上限，防止以后又整段内联。
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCriticalCss, buildDeferredCss } from "../../tools/css-split.mjs";

const critical = buildCriticalCss();
const deferred = buildDeferredCss();

// 进游戏后才可能出现、或只在深层出现的组件。
const POST_BOOT_TOKENS = [".abyss-blessing", ".abyss-card-", "@media (max-width:380px)"];
// 首屏（加载遮罩 / 选职业）必须有的规则。
const BOOT_REQUIRED = [".class-modal", ".hidden", "#bootSplash", "#bootFallback", ":root", "body"];

test("深层组件样式不得进首屏关键 CSS", () => {
  for (const token of POST_BOOT_TOKENS) {
    assert.equal(critical.includes(token), false, `critical 里出现了 ${token}——它应在 deferred`);
    assert.equal(deferred.includes(token), true, `deferred 里缺少 ${token}——拆分会把它丢掉`);
  }
});

test("启动与选职业需要的规则仍在首屏关键 CSS", () => {
  for (const token of BOOT_REQUIRED) {
    assert.equal(critical.includes(token), true, `critical 缺少 ${token}——首屏会裸样式`);
  }
});

test("首屏关键 CSS 体积上限", () => {
  // 0.11.79 实测 14,520B；上限留 1.5KB 余量，超了说明又把整段组件样式内联回来了。
  assert.ok(critical.length <= 16_000, `critical ${critical.length}B 超过 16,000B 上限`);
});

test("深层组件段只下发一次（deferred 不重复同一段）", () => {
  // 用一条只出现一次的基础声明做标记；`.abyss-blessing-modal{` 在 ≤700px 媒体块里还有一份 padding 覆写，
  // 不能拿它当判重依据（会假红）。
  const count = (source) => source.split(".abyss-blessing-tip{margin-top:8px").length - 1;
  assert.equal(count(deferred), 1, `deferred 里深层祝福基础段出现了 ${count(deferred)} 次`);
  assert.equal(count(critical), 0, "critical 里不应该有深层祝福基础段");
});
