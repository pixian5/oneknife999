// 0.11.466：`qa:contrast` 的场景清单契约。
// 工具扩到 7 个场景后，最容易出的错是「按钮/浮层 id 写错 → 点击无效 → 那个场景量到 0 处文字却算 PASS」。
// 这里断言：7 个默认场景都在、每个浮层场景引用的 id 在 index.html 里真实存在。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
const tool = readFileSync(new URL("tools/contrast-audit.cjs", ROOT), "utf8");
const html = readFileSync(new URL("game/index.html", ROOT), "utf8");

const blocks = [...tool.matchAll(/(\w+):\s*\{\s*button:\s*"#([\w-]+)",\s*modal:\s*"#([\w-]+)"\s*\}/g)].map((match) => ({
  scene: match[1],
  button: match[2],
  modal: match[3]
}));

test("浮层场景至少覆盖 图鉴/设置/技能/难度", () => {
  const names = blocks.map((item) => item.scene);
  for (const scene of ["bestiary", "settings", "skills", "difficulty"]) {
    assert.ok(names.includes(scene), `缺少场景 ${scene}`);
  }
});

test("默认场景清单包含 title/hud/shop 与全部浮层场景", () => {
  const defaults = tool.match(/: \["title", "hud", "shop", \.\.\.Object\.keys\(MODAL_SCENES\)\]/);
  assert.ok(defaults, "默认场景清单被改动，请同步本测试");
  for (const scene of ["title", "hud", "shop"]) {
    assert.ok(tool.includes(`"${scene}"`), `默认清单缺少 ${scene}`);
  }
});

test("每个浮层场景引用的按钮与浮层 id 都存在于 index.html", () => {
  for (const { scene, button, modal } of blocks) {
    assert.ok(html.includes(`id="${button}"`), `场景 ${scene} 的按钮 #${button} 在 index.html 里找不到`);
    assert.ok(html.includes(`id="${modal}"`), `场景 ${scene} 的浮层 #${modal} 在 index.html 里找不到`);
  }
});
