// 0.11.470：浮层焦点陷阱的契约。
// 这条测试守的是「模态浮层不能只是个 aria 属性」：焦点必须进浮层、Tab 必须循环、关闭必须复位。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
const html = readFileSync(new URL("game/index.html", ROOT), "utf8");
const main = readFileSync(new URL("game/src/main.js", ROOT), "utf8");
const mod = readFileSync(new URL("game/src/modal-focus.js", ROOT), "utf8");

test("焦点陷阱已挂到启动路径上（0.11.472 起走懒包）", () => {
  // 首屏预算吃紧，模块不再静态 import：启动时只留一对一次性监听，
  // 玩家第一次动手（指针或键盘）才 import 并装配。
  assert.match(main, /import\("\.\/modal-focus\.js"\)/);
  assert.match(main, /module\.installModalFocus\(\)/);
  assert.match(main, /addEventListener\("pointerdown", arm, true\)/);
  assert.match(main, /addEventListener\("keydown", arm, true\)/);
  assert.doesNotMatch(main, /^import \{ installModalFocus \}/m, "不应回到静态 import（会吃首屏预算）");
});

test("陷阱覆盖的浮层都在 index.html 里，且都是 aria-modal", () => {
  const ids = [...mod.matchAll(/"([a-zA-Z]+Modal)"/g)].map((item) => item[1]);
  const unique = [...new Set(ids)];
  assert.ok(unique.length >= 4, `浮层清单过短：${unique.join(",")}`);
  for (const id of unique) {
    assert.match(html, new RegExp(`id="${id}"`), `index.html 里没有 ${id}`);
    const tag = html.slice(html.indexOf(`id="${id}"`) - 400, html.indexOf(`id="${id}"`) + 200);
    assert.match(tag, /aria-modal="true"|role="dialog"/, `${id} 附近没有 aria-modal/role=dialog`);
  }
});

test("物品详情条也算模态：观察 style、按 display 判开合", () => {
  // 0.11.471：详情条用 inline display 开关，不挂 .hidden；只看 class 会漏掉它。
  assert.match(mod, /const SHEET_ID = "itemSheet"/);
  assert.match(mod, /attributeFilter: \["style"\]/);
  assert.match(mod, /getComputedStyle\(el\)\.display !== "none"/);
  assert.match(html, /id="itemSheet"/);
  assert.match(html, /id="itemSheet"[\s\S]{0,120}role="dialog"/);
});

test("Tab 拦截在捕获阶段，且只拦 Tab", () => {
  assert.match(mod, /addEventListener\("keydown", onKeyDown, true\)/);
  assert.match(mod, /if \(event\.key !== "Tab" \|\| event\.repeat\) return;/);
  assert.match(mod, /event\.preventDefault\(\)/);
});

test("焦点量具先装配懒包再量（0.11.472）", () => {
  // 懒加载会让「装配动作」落在测量中间：第一个被测元素的失焦截图也会带焦点环，
  // 于是被误判成「无可见焦点指示」。量具必须显式等装配完。
  const audit = readFileSync(new URL("tools/focus-audit.cjs", ROOT), "utf8");
  assert.match(audit, /__modalFocusInstalled === true/);
  assert.match(audit, /dispatchEvent\(new PointerEvent\("pointerdown"/);
});

test("暂停遮罩也是键盘作用域：Tab 只圈「继续键 + 顶栏」（0.11.477）", () => {
  // 暂停时动作条/区域列表全被 input.js 拒绝，只弹一条「游戏已暂停」提示；
  // Tab 落进去就是死站（实测 8 个），所以圈的范围必须显式排除它们。
  assert.match(mod, /const PAUSE_ID = "pauseOverlay"/);
  assert.match(mod, /function pauseScope\(\)/);
  assert.match(mod, /document\.querySelector\("\.top-actions"\)/);
  const input = readFileSync(new URL("game/src/input.js", ROOT), "utf8");
  const overlayKeys = input.slice(
    input.indexOf('$("pauseOverlay").addEventListener("keydown"'),
    input.indexOf('document.addEventListener("visibilitychange"')
  );
  assert.match(overlayKeys, /event\.preventDefault\(\)/, "遮罩内的 Enter/空格没有拦默认行为");
  assert.match(overlayKeys, /event\.stopPropagation\(\)/, "遮罩内的 Enter/空格会冒泡到全局按键，继续的同时触发一个游戏动作");
  assert.match(html, /class="pause-resume" type="button"/, "暂停卡片里没有「继续游戏」按钮，键盘焦点没有可见落点");
});

test("商店卡也是键盘作用域：Tab 只圈「商店卡 + 顶栏」（0.11.491）", () => {
  // reason=shop 的暂停遮罩被抑制，pauseScope() 返回 null，于是 Tab 一路走到动作条——
  // 普攻/技能/大招/传送在 input.js 的暂停守卫里全被拒绝，只弹「游戏已暂停」，是死站。
  assert.match(mod, /const SHOP_ID = "shopCard"/);
  assert.match(mod, /function shopScope\(\)/);
  // 作用域必须和暂停同构：商店卡内可操作 + 顶栏（设置/图鉴/音效/技能面板暂停中仍放行）。
  // 0.11.493：商店卡与暂停遮罩都开遮挡过滤——小屏商店卡是整张 fixed 卡片，会把顶栏按钮盖在
  // 卡片背后，那些站虽然能拿到焦点却看不见也点不到，必须从 Tab 圈里剔掉。
  assert.match(mod, /const list = focusablesIn\(shop, \{ occlusion: true \}\);/);
  assert.match(mod, /const list = focusablesIn\(overlay, \{ occlusion: true \}\);/);
  assert.match(mod, /const top = document\.querySelector\("\.top-actions"\)/);
  // 优先级：模态浮层 > 暂停遮罩 > 商店卡（浮层永远盖在上面）。
  assert.match(mod, /const shop = modal \|\| paused \? null : shopScope\(\);/);
  assert.match(mod, /const list = paused \|\| shop \|\| focusablesIn\(modal\);/);
  // 商店卡只切 .hidden：要观察它的 class 才能让 Tab 圈跟着开合。
  assert.match(mod, /observer\.observe\(shop, \{ attributes: true, attributeFilter: \["class"\] \}\)/);
});

test("商店 Tab 作用域有真实浏览器门禁（0.11.491）", () => {
  // 静态契约挡不住「作用域写错方向」：必须有一条真进游戏、真按 Tab 的断言。
  const ui = readFileSync(new URL("tests/ui-pause-focus.cjs", ROOT), "utf8");
  assert.match(ui, /async function shopTabScope\(browser\)/);
  assert.match(ui, /assert\.equal\(inActions\.length, 0/);
  assert.match(ui, /商店开着时 Tab 跑出了「商店卡 \+ 顶栏」作用域/);
  assert.match(ui, /const shopScope = await shopTabScope\(browser\);/);
});

test("滚动容器里的 Tab 站点必须保可见（0.11.492）", () => {
  // `focus({ preventScroll: true })` 只保证不跳屏；320×480 商店卡 1755px 内容里第 6 站
  // 「200 金币」会停在卡片下沿之外，焦点环只剩一半。这里锁住「补滚动」的实现与调用点。
  assert.match(mod, /function revealInScrollers\(el\)/);
  assert.match(mod, /function focusAndReveal\(el\)/);
  assert.match(mod, /el\.focus\(\{ preventScroll: true \}\);/);
  assert.match(mod, /revealInScrollers\(el\);/);
  // 只滚可滚动祖先，不动 window——整页跳屏比看不见更糟。
  assert.match(mod, /\(auto|scroll\)\.test\(style\.overflowY\)/);
  assert.match(mod, /node\.scrollTop -= /);
  assert.match(mod, /node\.scrollTop \+= /);
  assert.doesNotMatch(mod, /window\.scroll/, "补滚动不许动页面滚动");
  // 开屏焦点与 Tab 换站都要走这条路径，否则只有一半场景保可见。
  assert.match(mod, /focusAndReveal\(first\);/);
  assert.match(mod, /focusAndReveal\(next\);/);
});

test("滚动保可见有真实浏览器门禁（0.11.492）", () => {
  const ui = readFileSync(new URL("tests/ui-pause-focus.cjs", ROOT), "utf8");
  assert.match(ui, /async function shopScrollReveal\(browser\)/);
  assert.match(ui, /键盘用户看不见自己停在哪/);
  assert.match(ui, /const shopReveal = await shopScrollReveal\(browser\);/);
});
