// 0.11.400：HUD chunk 弹 toast 的边界守卫。
//
// 现场：`game/src/render-hud.js` 的区域导航点击回调里直接写了三处 `showToast(...)`，
// 但这个模块从来没有 import 过它。因为调用在事件回调里，构建不报错、单测也碰不到；
// 线上（0.11.399 及更早）每次点非当前区域卡都是
// `ReferenceError: showToast is not defined` —— toast 不出现、玩家只看到「点了没反应」。
// 这正是「点了没反应」这类缺陷最难查的形态：没有布局溢出、没有控制台以外的痕迹。
//
// 三条规则（都对应一次真实踩坑）：
//   ① render-hud.js 不得出现裸 `showToast(` 调用，必须走本模块的 `hudToast()` 事件封装；
//   ② 不允许为了拿 toast 去 `import ... from "./render-lazy.js"` 或 `./render.js`：
//      实测会让 main 多一个静态依赖 chunk，构建断言
//      `main.js 静态依赖应为 vendor + start-map` 立刻红、首屏请求数 3 → 4；
//   ③ render.js 必须注册 `oneknife:toast` 监听，否则 hudToast() 发出去没人接（静默丢失）。
import { readFileSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const read = (rel) => readFileSync(path.join(ROOT, rel), "utf8");
// 去掉行注释与块注释，避免注释里提到的 `import` / `showToast(` 造成假红。
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

test("render-hud.js 不得直接调用 showToast（必须走 hudToast 事件封装）", () => {
  const code = stripComments(read("game/src/render-hud.js"));
  assert.equal(
    /(^|[^.\w])showToast\s*\(/.test(code),
    false,
    "render-hud.js 出现裸 showToast( 调用：该模块没有它，线上会抛 ReferenceError 且 toast 静默丢失；请改用 hudToast()"
  );
  assert.match(code, /oneknife:toast/, "render-hud.js 的 hudToast() 应派发 oneknife:toast 事件");
});

test("render-hud.js 的静态 import 不得包含 render.js / render-lazy.js（会破坏首屏三包）", () => {
  const code = stripComments(read("game/src/render-hud.js"));
  const imports = [...code.matchAll(/from\s+"\.\/([a-z0-9-]+\.js)"/g)].map((m) => m[1]);
  for (const banned of ["render.js", "render-lazy.js"]) {
    assert.equal(
      imports.includes(banned),
      false,
      `render-hud.js 不允许静态 import ${banned}：实测会让 main 多出一个静态依赖 chunk（首屏请求 3 → 4），构建断言直接红`
    );
  }
});

test("render.js 必须注册 oneknife:toast 监听", () => {
  const code = stripComments(read("game/src/render.js"));
  assert.match(
    code,
    /addEventListener\("oneknife:toast"/,
    "render.js 缺少 oneknife:toast 监听：hudToast() 派发后没有人接，toast 会静默丢失"
  );
});
