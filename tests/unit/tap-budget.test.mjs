// 0.11.467：`qa:tap` 触摸目标普查的契约。
// 这套量表的意义是「以后没人能悄悄把按钮改小」：脚本必须在、视口变体必须在、白名单必须写理由。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", ROOT), "utf8"));
const tool = readFileSync(new URL("tools/tap-audit.cjs", ROOT), "utf8");

test("npm 脚本齐全：qa:tap 与五个视口变体 + 滚到底档", () => {
  for (const name of ["qa:tap", "qa:tap:small", "qa:tap:xs", "qa:tap:mid", "qa:tap:land", "qa:tap:desk", "qa:tap:scroll"]) {
    assert.ok(pkg.scripts[name], `缺少 npm 脚本 ${name}`);
  }
  assert.match(pkg.scripts["qa:tap"], /tap-audit\.cjs/);
  // 竖屏两档要按 44 判（默认），横屏密集档按 24 判（WCAG 2.2 AA 的 Target Size Minimum）。
  assert.match(pkg.scripts["qa:tap:small"], /TAP_VIEWPORT=320x480/);
  assert.match(pkg.scripts["qa:tap:xs"], /TAP_VIEWPORT=320x568/);
  assert.match(pkg.scripts["qa:tap:desk"], /TAP_VIEWPORT=1280x800 TAP_MIN=24/);
  assert.match(pkg.scripts["qa:tap:scroll"], /TAP_SCROLL=1/);
  assert.match(pkg.scripts["qa:tap:land"], /TAP_MIN=24/);
});

test("手机档必须是触屏上下文：视口窄 ≠ pointer: coarse", () => {
  // 0.11.469：0.11.467/468 用默认上下文量手机视口，`@media (pointer: coarse)` 的一批 44 规则没生效。
  assert.match(tool, /const TOUCH =[\s\S]{0,120}VIEWPORT\.width <= 900/);
  assert.match(tool, /hasTouch: TOUCH/);
  assert.match(tool, /isMobile: TOUCH/);
  assert.match(tool, /process\.env\.TAP_TOUCH === "1" \? true/);
});

test("临时态场景：暂停遮罩与物品详情条必须量到，打不开要登记 skip", () => {
  assert.match(tool, /const DYNAMIC_SCENES = \{/);
  for (const scene of ["pause", "itemSheet"]) {
    assert.ok(tool.includes(`${scene}: {`), `DYNAMIC_SCENES 缺 ${scene}`);
  }
  const html = readFileSync(new URL("../../game/index.html", import.meta.url), "utf8");
  assert.match(html, /id="pauseOverlay"/);
  assert.match(html, /id="itemSheet"/);
  assert.match(tool, /skipped\.push\(\{ scene, reason/);
});

test("滚到底趟与首屏合并：同键只留一条", () => {
  assert.match(tool, /const SCROLL_PASS = process\.env\.TAP_SCROLL === "1"/);
  assert.match(tool, /const merged = new Map\(\)/);
  assert.match(tool, /hit\.passes\.add\(row\.pass\)/);
});

test("默认阈值仍是 44，且允许多场景一次跑完", () => {
  assert.match(tool, /TAP_MIN \|\| 44/);
  assert.match(tool, /\["title", "hud", "shop", \.\.\.Object\.keys\(MODAL_SCENES\), \.\.\.Object\.keys\(DYNAMIC_SCENES\)\]/);
});

test("白名单每条都必须写理由", () => {
  const block = tool.match(/const TAP_EXEMPT = \[([\s\S]*?)\];/);
  assert.ok(block, "找不到 TAP_EXEMPT 定义");
  const entries = [...block[1].matchAll(/\{[^}]*\}/g)].map((item) => item[0]);
  assert.ok(entries.length < 10, "白名单过长，说明在拿白名单糊失败");
  for (const entry of entries) {
    assert.match(entry, /selector:\s*"[^"]+"/, `白名单缺 selector：${entry}`);
    assert.match(entry, /reason:\s*"[^"]{6,}"/, `白名单缺理由：${entry}`);
  }
});
