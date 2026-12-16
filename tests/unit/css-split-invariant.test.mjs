// 0.11.79：首屏关键 CSS 的边界守卫。
// 背景：`buildCriticalCss()` 之前把 `BOOT_FALLBACK_MARK` 到文件末尾**整段**内联，
// 于是「深层祝福三选一面板」「六技能槽媒体查询」这类进游戏后才出现的样式被塞进 index.html，
// 首屏白拿 4.9KB（gzip 约 0.8KB）；0.11.78 加横屏祝福改法时也正是踩到这个坑才发现的。
// 本用例锁四件事：
//   ① 深层/弹窗类组件样式不得出现在 critical（只能进 deferred）；
//   ② 启动与选职业真正需要的规则必须仍在 critical（否则首屏会闪一版裸样式）；
//   ③ critical 体积有上限，防止以后又整段内联；
//   ④ 0.11.80：浏览器外框（顶栏/品牌/面板重试）不得回到 critical——它在选职业遮罩下不可见，
//      而 `body.class-pending .topbar{display:none}` 这条必须留着，否则外框会透过 0.9 遮罩露出来。
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCriticalCss, buildDeferredCss } from "../../tools/css-split.mjs";

const critical = buildCriticalCss();
const deferred = buildDeferredCss();

// 进游戏后才可能出现、或只在深层出现的组件。
const POST_BOOT_TOKENS = [
  ".abyss-blessing",
  ".abyss-card-",
  "@media (max-width:380px)",
  // 0.11.80：浏览器外框整段交给 deferred。判重必须带声明：`body.class-pending .topbar{display:none}`
  // 与 ≤760px 媒体查询里的 `.topbar{height:auto;...}` 都含 `.topbar{`，裸选择器当判重会假红。
  ".topbar{height:68px",
  ".brand-lockup{display:flex",
  ".brand-mark{object-fit:contain",
  ".server-status{color:var(--muted)",
  // 0.11.105：`.status-divider` 是 0.8.x 旧 DOM 的化石类（从未在 game/src / index.html 出现），
  // 连同 .zone-label/.town-label/.mine-label/.slot-glyph/.shop-good-glyph 一并删除；换同块仍在的活声明
  ".status-dot,.world-event i,.live-label i{display:inline-block",
  ".top-actions{margin-left:auto",
  ".panel-retry{grid-column:1/-1",
  ".icon-button,.link-button{border",
  // 0.11.83：hidden 段右边界从 `.point-badge` 收到 VIEWPORT_MARK，视口 HUD 覆写整批交给 deferred。
  // 这些是纯 HUD 覆写（首帧整片在 fixed 遮罩下），判重同样必须带声明。
  // 0.11.104：deferred 清掉 93 条被后文同 (media,selector) 覆盖的死声明后，其中 4 个 token
  // （.brand-mark display:block / .event-log max-height:none / .side-panel display:grid /
  // .potion-button position:absolute）本身已删，换成同块仍在的活声明，判重意图不变。
  ".player-card{padding:10px 12px",
  ".quest-card h2{margin-top:8px",
  ".event-log{max-height:168px",
  ".meter-group{margin-top:8px",
  // 0.11.84：块 20（≤760px 那个 2.8KB 混合块）按选择器拆成两份——`.class-*` 与 body.class-*
  // 留在 critical，24 条窄屏 HUD 规则移进 deferred。判重同样带声明，避免撞上同名基础规则。
  // 0.11.104：原 token `min(64vh,530px)`（0.8.x 旧块的 canvas-wrap min-height）已随死声明清理删除，换同块仍在的活声明
  ".map-header{align-items:flex-start",
  ".side-panel{grid-template-columns:1fr 1fr",
  ".potion-button{grid-area:1 / 4;position:static",
  ".region-list{grid-template-columns:repeat(4,1fr)",
  // 0.11.99：761–900 中间档的「动作条压缩块」不能进 critical——它是用来盖 deferred hud 段里的
  // 基础值（.action-bar gap:18 / .movement-controls 90 / .target-block 176）的，留在 critical
  // （inline，先应用）会被后加载的 deferred 整块盖掉 → 768×1024 药水按钮被挤成 14px。
  // 判重必须带完整声明：`@media (max-width:1050px)` 块里也有 `.action-bar{gap:10px;padding-...}`。
  ".action-bar{gap:10px;}",
  ".movement-controls{width:76px;flex-basis:76px;}"
];
// 首屏（加载遮罩 / 选职业）必须有的规则。
const BOOT_REQUIRED = [
  ".class-modal",
  ".hidden",
  "#bootSplash",
  "#bootFallback",
  ":root",
  "body",
  // 0.11.80：外框移走后，选职业阶段必须显式隐藏顶栏，否则没样式的 logo 会撑开页面。
  "body.class-pending .topbar{display:none;}",
  // 0.11.83：HUD 覆写移走后，首帧视口骨架必须仍在 critical——缺行轨会让画布被内容撑到 1023px
  // （1440×700 档实测，首帧守卫当场判红）。这两条是桌面与 ≤760px 的分界值。
  ".game-layout{grid-template-rows:minmax(0,1fr);}",
  // 0.11.103：≤760px 的固定轨从过期的 106px 对齐到 deferred 终态 140px，并补齐三档窄屏固定轨
  // （0.11.83 抄的 106px 早被终态的 140/172/144/127 盖掉；逐档「首帧 vs 终态」由
  // tests/ui-first-frame-skeleton.cjs 用浏览器量）。
  "grid-template-rows:minmax(0,1fr) 140px",
  "grid-template-rows:minmax(0,1fr) 172px",
  "grid-template-rows:minmax(0,1fr) 144px",
  "grid-template-rows:minmax(0,1fr) 127px",
  "grid-template-rows:minmax(0,1fr) 58px",
  // 0.11.84：拆块 20 后，这两条是「选职业阶段隐藏 HUD」与「窄屏单列职业卡」的唯一来源。
  "body.class-pending .side-panel,body.class-pending .game-layout,body.class-pending .action-bar{display:none;}",
  ".class-options{grid-template-columns:1fr;max-width:270px"
];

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
  // 0.11.84 实测 9,306B；上限留 1.7KB 余量，超了说明又把整段组件样式内联回来了。
  assert.ok(critical.length <= 11_000, `critical ${critical.length}B 超过 11,000B 上限`);
});

test("0.11.100：0.8.27 旧窄屏动作条块不得回到 critical", () => {
  // 0.11.100：这 8 条 0.8.27 的 ≤760px 规则一直夹在 hidden 段里被内联。0.11.x 把手机动作条改成
  // grid 显式 grid-area 后，其中 7 处声明被 deferred 的同 (media,selector) 规则覆盖，其余也随网格化失效。
  // 删掉后 15 档几何（320–760 竖屏 / 667–892 横屏）零差异，critical 8,637→8,242B。
  const dead = [
    ".action-bar{min-height:158px;align-items:center;}",
    ".skill-stack{order:3;width:100%;min-width:0;flex-basis:100%;}",
    ".skill-stack .skill-bar{width:100%;gap:5px;}",
    ".normal-attack-button{flex-basis:68px;width:68px;}",
    ".skill-button{width:55px;height:53px;}",
    ".skill-tooltip{bottom:calc(100% + 8px);width:200px;}",
    ".action-resource{width:min(410px,100%);}",
    ".game-layout{padding-bottom:190px;}"
  ];
  for (const token of dead) {
    assert.equal(critical.includes(token), false, `critical 里又出现了旧窄屏动作条块 ${token}——它早被 deferred 覆盖`);
  }
});

test("深层组件段只下发一次（deferred 不重复同一段）", () => {
  // 用一条只出现一次的基础声明做标记；`.abyss-blessing-modal{` 在 ≤700px 媒体块里还有一份 padding 覆写，
  // 不能拿它当判重依据（会假红）。
  const count = (source) => source.split(".abyss-blessing-tip{margin-top:8px").length - 1;
  assert.equal(count(deferred), 1, `deferred 里深层祝福基础段出现了 ${count(deferred)} 次`);
  assert.equal(count(critical), 0, "critical 里不应该有深层祝福基础段");
});
