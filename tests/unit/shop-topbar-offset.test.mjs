// 0.11.494：小屏商店卡的定位基准是「顶栏下沿」，不是视口顶。
//
// 背景：小屏（portrait）商店卡是整张 `position: fixed` 卡片，`top: 8px`；小屏顶栏只有 33–43px 高，
// 商店一开「技能 / 难度 / 图鉴 / 设置 / 音效」五个按钮全被卡片压在下面。0.11.491 把顶栏纳入了商店
// 的 Tab 作用域（键盘能 Tab 到），触摸却点不到——同一件事两种可达性，是真缺陷。
// 做法：`overlay-metrics.js` 把顶栏实测高度写进 `--topbar-h`（顶栏在小屏会换行，得跟着 ResizeObserver），
// 商店卡（竖屏与横屏两种 fixed 形态）的 `top` 改成 `calc(var(--topbar-h) + 常量)`。
// 本用例锁四件事：
//   ① `overlay-metrics.js` 仍导出 `trackTopBarHeight` 且真的写 `--topbar-h`；
//   ② `main.js` 启动时确实调用它（只写不调用等于没接上）；
//   ③ 两个 fixed 形态的商店卡 `top` 基于 `var(--topbar-h`、`bottom` 基于 `var(--actionbar-h`，
//      不许退回写死像素（0.11.495：横屏 bottom:8px 压掉能力条 64px）；
//   ④ 真实浏览器门禁存在（`shopTopbarReachable`，三个视口量顶栏按钮中心）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

test("顶栏高度写成 --topbar-h，并在启动时接上", () => {
  const metrics = read("game/src/overlay-metrics.js");
  assert.match(metrics, /export function trackTopBarHeight/, "overlay-metrics.js 没有导出 trackTopBarHeight");
  assert.match(metrics, /setProperty\("--topbar-h"/, "没有把顶栏高度写进 --topbar-h");
  assert.match(metrics, /new ResizeObserver/, "顶栏在小屏会换行，必须跟 ResizeObserver 重新量");
  const main = read("game/src/main.js");
  assert.match(main, /trackTopBarHeight\(\)/, "main.js 没有调用 trackTopBarHeight，变量永远不会被写入");
});

test("两种 fixed 商店卡的 top 基于 --topbar-h、bottom 基于 --actionbar-h（不许退回写死像素）", () => {
  const css = read("game/game.css");
  // 收集所有 `.side-panel > section.shop-card:not(.hidden)` 块（横屏一个、竖屏 portrait 一个）。
  const blocks = [];
  const re = /\.side-panel > section\.shop-card:not\(\.hidden\)\s*\{([^}]*)\}/g;
  let match;
  while ((match = re.exec(css))) blocks.push(match[1]);
  assert.ok(blocks.length >= 2, `只找到 ${blocks.length} 个商店卡 fixed 块，口径变了要同步更新本用例`);
  const fixed = blocks.filter((body) => /position:\s*fixed/.test(body));
  assert.ok(fixed.length >= 2, "商店卡 fixed 形态数量不对");
  for (const raw of fixed) {
    // 先剥掉注释，否则 `top:` 前那一行注释会让「没有 top 声明」这条误红。
    const body = raw.replace(/\/\*[\s\S]*?\*\//g, "");
    const top = /(?:^|;)\s*top:\s*([^;]+);/.exec(body);
    assert.ok(top, "商店卡 fixed 块没有 top 声明");
    assert.match(top[1], /var\(--topbar-h/, `商店卡 top 写死了（${top[1].trim()}），小屏会重新盖住顶栏`);
    // 0.11.495：横向形态原先 bottom: 8px，844×390 实测卡片底 382 / 能力条顶 318，压掉 7 个按钮 64px。
    const bottom = /(?:^|;)\s*bottom:\s*([^;]+);/.exec(body);
    assert.ok(bottom, "商店卡 fixed 块没有 bottom 声明");
    assert.match(
      bottom[1],
      /var\(--actionbar-h/,
      `商店卡 bottom 写死了（${bottom[1].trim()}），横屏会压住能力条`
    );
  }
});

test("商店里顶栏可点有真实浏览器门禁", () => {
  const ui = read("tests/ui-pause-focus.cjs");
  assert.match(ui, /async function shopTopbarReachable\(browser\)/);
  assert.match(ui, /商店开着时顶栏按钮被商店卡盖住/);
  assert.match(ui, /const topbarReach = await shopTopbarReachable\(browser\);/);
  // 三个视口：小屏两档 + 横屏一档。
  assert.match(ui, /320, 480\][\s\S]{0,80}\[390, 844\][\s\S]{0,80}\[844, 390\]/);
});

// 0.11.496：顶栏下沿还不够——地图栏（标题 + 停靠目标卡）那一行也在卡片上方。
test("地图栏占位写成 --mapheader-h，商店卡 top 再让出这一项", () => {
  const metrics = read("game/src/overlay-metrics.js");
  assert.match(metrics, /export function trackMapHeaderBand/, "overlay-metrics.js 没有导出 trackMapHeaderBand");
  assert.match(metrics, /setProperty\("--mapheader-h"/, "没有把地图栏占位写进 --mapheader-h");
  // 用「地图栏下沿 − 顶栏下沿」而不是地图栏自身高度：中间还有 gap，只量高度会让卡片擦着标题。
  assert.match(metrics, /headerRect\.bottom - barBottom/, "--mapheader-h 必须量到地图栏下沿，不能只量高度");
  const main = read("game/src/main.js");
  assert.match(main, /trackMapHeaderBand\(\)/, "main.js 没有调用 trackMapHeaderBand，变量永远不会被写入");

  const css = read("game/game.css");
  const blocks = [];
  const re = /\.side-panel > section\.shop-card:not\(\.hidden\)\s*\{([^}]*)\}/g;
  let match;
  while ((match = re.exec(css))) blocks.push(match[1]);
  const fixed = blocks.filter((body) => /position:\s*fixed/.test(body));
  assert.ok(fixed.length >= 2, "商店卡 fixed 形态数量不对");
  for (const raw of fixed) {
    const body = raw.replace(/\/\*[\s\S]*?\*\//g, "");
    const top = /(?:^|;)\s*top:\s*([^;]+);/.exec(body);
    assert.match(top[1], /var\(--mapheader-h/, `商店卡 top 没让出地图栏（${top[1].trim()}），商店一开就盖住目标进度`);
  }
});
