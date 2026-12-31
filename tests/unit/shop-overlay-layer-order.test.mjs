// 0.11.493：浮层层级契约。
// 背景：小屏（portrait）商店卡是 `position:fixed` 整张卡片、曾经给到 z-index 18，而技能/设置/图鉴/难度
// 这些模态浮层走 `.class-modal` 的 z-index 10。结果是「小屏开了商店再按 K 开技能面板」时，商店卡连同
// 它顶部 sticky 的标题条把面板压在下面：焦点环画在商店卡背后、面板按钮点不到（0.11.493 的
// `qa:order` 遮挡门禁就是这么抓到的：`OCCL shop-skill 焦点站被别的层盖住：shopClose/关闭`）。
// 层级口径（照 DOM 语义定，别再拍脑袋抬商店卡）：
//     bootFallback 100 > 深渊祝福 32 > toast 20 > travel-confirm 15 > 模态浮层 10
//   > 商店卡 9 > 暂停遮罩 8 > 动作条 5 > 画布内按钮 4
// 本用例锁三件事：
//   ① `.class-modal` 的 z-index 必须严格大于小屏商店卡（两种 fixed 形态都一样）；
//   ② 商店卡必须严格大于暂停遮罩（商店开着时遮罩被抑制，但商店卡仍要盖住画布内容）；
//   ③ 商店卡内部的 sticky 标题条不得被抬到浮层级（它只在卡片内部叠，z-index 必须是小值）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const css = readFileSync(join(ROOT, "game", "game.css"), "utf8");

// 取某个选择器块里的 z-index（CSS 里同一选择器可能出现多次，取第一个带 z-index 的声明）。
function zIndexOf(selectorPattern) {
  const hits = [];
  const re = /([^{}\n][^{}]*?)\{([^{}]*)\}/g;
  let match;
  while ((match = re.exec(css))) {
    const selector = match[1].trim();
    const body = match[2];
    if (!selectorPattern.test(selector)) continue;
    const z = /z-index:\s*(-?\d+)/.exec(body);
    if (z) hits.push({ selector, value: Number(z[1]) });
  }
  return hits;
}

const modal = zIndexOf(/^\.class-modal$/);
const shopFixed = zIndexOf(/^\.side-panel > section\.shop-card:not\(\.hidden\)$/);
const pause = zIndexOf(/^\.pause-overlay$/);
const shopHeading = zIndexOf(/shop-card:not\(\.hidden\) \.section-heading$/);

test("模态浮层必须盖在商店卡之上（小屏商店卡不得压住技能/设置/图鉴/难度面板）", () => {
  assert.ok(modal.length > 0, "没找到 .class-modal 的 z-index，层级口径失效");
  assert.ok(shopFixed.length > 0, "没找到小屏 fixed 商店卡的 z-index");
  const modalZ = Math.max(...modal.map((row) => row.value));
  for (const row of shopFixed) {
    assert.ok(
      modalZ > row.value,
      `模态浮层 z-index ${modalZ} 没有高于小屏商店卡 z-index ${row.value}（选择器 ${row.selector}）——面板会被商店卡盖住`
    );
  }
});

test("商店卡必须盖在暂停遮罩与画布按钮之上，但仍低于模态浮层", () => {
  assert.ok(pause.length > 0, "没找到 .pause-overlay 的 z-index");
  const pauseZ = Math.max(...pause.map((row) => row.value));
  for (const row of shopFixed) {
    assert.ok(row.value > pauseZ, `商店卡 z-index ${row.value} 不高于暂停遮罩 ${pauseZ}，遮罩会漏在商店卡上面`);
  }
});

test("商店卡顶部 sticky 标题条只在卡片内部叠层，不得被抬到浮层级", () => {
  assert.ok(shopHeading.length > 0, "没找到商店卡 sticky 标题条的 z-index");
  const modalZ = Math.max(...modal.map((row) => row.value));
  for (const row of shopHeading) {
    assert.ok(
      row.value <= 3,
      `商店卡标题条 z-index ${row.value} 太高了：它只需盖住卡片里的商品行，抬到浮层级会重新制造遮挡`
    );
    assert.ok(row.value < modalZ, "商店卡标题条 z-index 不应接近模态浮层");
  }
});
