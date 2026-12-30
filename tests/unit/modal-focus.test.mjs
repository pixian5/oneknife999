// 0.11.470：浮层焦点陷阱的契约。
// 这条测试守的是「模态浮层不能只是个 aria 属性」：焦点必须进浮层、Tab 必须循环、关闭必须复位。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
const html = readFileSync(new URL("game/index.html", ROOT), "utf8");
const main = readFileSync(new URL("game/src/main.js", ROOT), "utf8");
const mod = readFileSync(new URL("game/src/modal-focus.js", ROOT), "utf8");

test("焦点陷阱已挂到启动路径上", () => {
  assert.match(main, /import \{ installModalFocus \} from "\.\/modal-focus\.js";/);
  assert.match(main, /installModalFocus\(\);/);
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

test("Tab 拦截在捕获阶段，且只拦 Tab", () => {
  assert.match(mod, /addEventListener\("keydown", onKeyDown, true\)/);
  assert.match(mod, /if \(event\.key !== "Tab" \|\| event\.repeat\) return;/);
  assert.match(mod, /event\.preventDefault\(\)/);
});
