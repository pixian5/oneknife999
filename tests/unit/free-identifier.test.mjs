// 0.11.401：自由标识符静态守卫。
//
// 背景：0.11.400 的线上缺陷是 `game/src/render-hud.js` 的区域卡回调里调用了从未导入的 `showToast`。
// 这类写法构建不报错（调用在回调里，模块图里没有这条依赖）、单测碰不到、控制台之外零痕迹，
// 只在玩家点下去那一刻抛 `ReferenceError` —— 体感就是「点了没反应」。
//
// 本用例用 acorn 解析 `game/src/*.js`，收集文件内所有声明名（import 绑定 / 变量声明 / 函数与类声明 /
// 函数参数 / 解构模式 / catch 参数），再找出所有**非成员访问**的标识符引用，
// 若该名字既不在文件声明集合里、也不在浏览器全局白名单里，就判红。
//
// 口径取舍（宁可漏报不误报）：
//   · 用「整文件声明集合」而不是精确作用域链 —— 局部作用域重名会让它漏报，但不会误报；
//     本轮实测全仓 0 命中（唯一命中是 `arguments` 这个隐式绑定，已白名单）。
//   · 成员访问 `.foo`、对象字面量键、标签都跳过。
//   · 反向验证过：把 `hudToast(\`` 改成 `showToast(\``（只改调用点、保留定义）后，
//     本用例能精确报出 `render-hud.js:626 showToast`。
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import * as acorn from "acorn";

const SRC_DIR = fileURLToPath(new URL("../../game/src/", import.meta.url));

// 浏览器 / 语言内置：这些名字不需要在文件里声明。
const GLOBALS = new Set(
  `window document console navigator location history localStorage sessionStorage
fetch Request Response Headers URL URLSearchParams Blob File FileReader FormData AbortController AbortSignal
setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame
requestIdleCallback cancelIdleCallback queueMicrotask structuredClone performance crypto atob btoa
Float32Array Float64Array Int8Array Int32Array Uint8Array Uint8ClampedArray Uint32Array ArrayBuffer
alert confirm prompt Math JSON Object Array String Number Boolean Symbol BigInt Promise Proxy Reflect
Map Set WeakMap WeakSet Date RegExp Error TypeError RangeError SyntaxError ReferenceError EvalError URIError
AggregateError Intl parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent encodeURI
decodeURI escape unescape undefined NaN Infinity globalThis self top parent frames arguments
CustomEvent Event EventTarget MouseEvent PointerEvent KeyboardEvent TouchEvent WheelEvent DragEvent FocusEvent
MutationObserver ResizeObserver IntersectionObserver PerformanceObserver ReportingObserver
Image Audio Option Path2D OffscreenCanvas createImageBitmap ImageData ImageBitmap WebSocket Worker
DOMParser XMLSerializer TextEncoder TextDecoder Text Node Element HTMLElement HTMLCanvasElement
HTMLImageElement CanvasRenderingContext2D OffscreenCanvasRenderingContext2D DOMRect DOMRectReadOnly
getComputedStyle matchMedia devicePixelRatio scrollTo scrollBy innerWidth innerHeight outerWidth outerHeight
AudioContext webkitAudioContext SpeechSynthesisUtterance speechSynthesis Notification screen visualViewport
ReadableStream WritableStream TransformStream TextStreamer`
    .split(/\s+/)
    .filter(Boolean)
);

function collectPattern(node, out) {
  if (!node) return;
  switch (node.type) {
    case "Identifier":
      out.push(node.name);
      break;
    case "ObjectPattern":
      for (const p of node.properties) {
        if (p.type === "RestElement") collectPattern(p.argument, out);
        else collectPattern(p.value, out);
      }
      break;
    case "ArrayPattern":
      for (const el of node.elements) collectPattern(el, out);
      break;
    case "RestElement":
      collectPattern(node.argument, out);
      break;
    case "AssignmentPattern":
      collectPattern(node.left, out);
      break;
    default:
      break;
  }
}

function collectDeclared(ast) {
  const names = new Set();
  (function walk(node) {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "ImportDeclaration") node.specifiers.forEach((s) => names.add(s.local.name));
    if (node.type === "VariableDeclarator") {
      const out = [];
      collectPattern(node.id, out);
      out.forEach((n) => names.add(n));
    }
    if ((node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") && node.id) names.add(node.id.name);
    if (/Function/.test(node.type)) {
      if (node.id) names.add(node.id.name);
      for (const p of node.params) {
        const out = [];
        collectPattern(p, out);
        out.forEach((n) => names.add(n));
      }
    }
    if (node.type === "CatchClause" && node.param) {
      const out = [];
      collectPattern(node.param, out);
      out.forEach((n) => names.add(n));
    }
    for (const key of Object.keys(node)) {
      if (["loc", "start", "end", "type", "range"].includes(key)) continue;
      const child = node[key];
      if (Array.isArray(child)) child.forEach((c) => c && typeof c.type === "string" && walk(c));
      else if (child && typeof child.type === "string") walk(child);
    }
  })(ast);
  return names;
}

function scanFile(fileName) {
  const code = readFileSync(join(SRC_DIR, fileName), "utf8");
  const ast = acorn.parse(code, { ecmaVersion: "latest", sourceType: "module", locations: true });
  const declared = collectDeclared(ast);
  const hits = [];

  (function walk(node, parent, key) {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "Identifier") {
      const isProperty =
        parent &&
        ((parent.type === "MemberExpression" && key === "property" && !parent.computed) ||
          ((parent.type === "Property" || parent.type === "MethodDefinition") && key === "key" && !parent.computed) ||
          parent.type === "LabeledStatement");
      if (!isProperty && !declared.has(node.name) && !GLOBALS.has(node.name)) {
        hits.push(`${fileName}:${node.loc.start.line} ${node.name}`);
      }
      return;
    }
    for (const k of Object.keys(node)) {
      if (["loc", "start", "end", "type", "range"].includes(k)) continue;
      const child = node[k];
      if (Array.isArray(child)) child.forEach((c) => c && typeof c.type === "string" && walk(c, node, k));
      else if (child && typeof child.type === "string") walk(child, node, k);
    }
  })(ast, null, null);

  return hits;
}

test("game/src 里没有「引用但未声明」的标识符（回调调错名字会在线上静默失败）", () => {
  const files = readdirSync(SRC_DIR).filter((f) => f.endsWith(".js"));
  assert.ok(files.length > 20, `game/src 文件数异常：${files.length}`);
  const hits = files.flatMap((f) => scanFile(f));
  assert.deepEqual(hits, [], `以下标识符被引用但文件里没有声明（构建不报错、线上点下去才抛 ReferenceError）：\n${hits.join("\n")}`);
});
