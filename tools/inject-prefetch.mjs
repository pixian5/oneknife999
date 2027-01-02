#!/usr/bin/env node
// 0.10.53：把构建产物的动态 chunk 文件名注入 index.html 的标题预取清单。
//
// 为什么不在源码里写死 chunk 名：
// - monster-data / render-hud 带 hash，源码写死会在下一次构建后 404；
// - 新增独立 manifest 请求会破坏“首屏 0 JS / 6 请求”口径。
// 因此由 build 读取 bundle-report，在生成阶段替换注释标记后的数组。
// 只改 index.html 内联 bootstrap，不改 6 个首屏 JS 的字节预算。
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const VERSION = readFileSync(resolve(ROOT, "VERSION"), "utf8").trim();
const REPORT = resolve(ROOT, `dist/bundle-report-${VERSION}.json`);
const INDEX = resolve(ROOT, "game/index.html");

const report = JSON.parse(readFileSync(REPORT, "utf8"));
const files = (report.chunks || []).map((chunk) => chunk.file);
function pick(label, pattern) {
  const matches = files.filter((file) => pattern.test(file));
  if (matches.length !== 1) {
    throw new Error(`[prefetch] ${label} 匹配到 ${matches.length} 个文件，期望 1 个：${matches.join(", ") || "无"}`);
  }
  return matches[0];
}

// 0.11.90：monster-data 从预取清单里彻底移除。
// 它是 maps.js 的依赖（懒包），选职业后才加载地图包，浏览器会顺着依赖链自动带上它；
// 再预取一次等于「一边把它移出首屏预算、一边又在首屏真去下载」，账实不符。
// 悬停 tooltip 的首次调用也走动态 import，两条路径共用同一份缓存。
const critical = [
  pick("warrior", /^chunks\/class-warrior\.js$/),
  pick("mage", /^chunks\/class-mage\.js$/),
  pick("taoist", /^chunks\/class-taoist\.js$/),
  pick("render", /^chunks\/render\.js$/)
];
const wanted = [
  pick("render-hud", /^chunks\/render-hud-(?!panels)[^/]+\.js$/),
  pick("render-hud-panels", /^chunks\/render-hud-panels\.js$/),
  // 0.11.157：商店懒包（shop-ui）也进 idle 预取。
  // 浏览器会把「动态 import 失败」按 URL 记进 module map，同一次页面生命周期里再 import 同一 URL
  // 不会重新发请求（实测只发 1 次），所以进镇按 F 才第一次拉这个包时，一次网络抖动就等于
  // 「这一局商店永远打不开」。提前在标题 idle 预取，把失败窗口压到几乎为零。
  pick("shop-ui", /^chunks\/shop-ui(-[^/]+)?\.js$/),
  // 0.11.358：地面静态装饰懒包（render-ground-extras）也进 idle 预取。
  // 它只在进图第一次 paintGroundLayer 时才被 import ⇒ 未预热的首个访客会看到「首帧缺引导线 / 战区装饰」，
  // 等一次往返 + 一次地面层重建才补上。预取后 import 立即 resolve，重建落在 1–2 帧内，视觉无感。
  // 注意：它必须留在首屏 6 请求预算之外（只走 idle modulepreload），否则等于没搬出首屏。
  pick("ground-extras", /^chunks\/render-ground-extras-[^/]+\.js$/),
  // 0.11.572：虚拟摇杆懒包（joystick）也进 idle 预取，首次按住摇杆前已预热，不丢第一下拖拽；
  // 固定名 chunks/joystick.js 与 SW 预缓存同名，且同样不计入首屏 6 请求预算。
  pick("joystick", /^chunks\/joystick\.js$/)
];

const html = readFileSync(INDEX, "utf8");
const criticalMarker = /\/\* __ONEKNIFE_CRITICAL_CHUNKS__ \*\/\s*\[[^\]]*\]/;
const marker = /\/\* __ONEKNIFE_PREFETCH_CHUNKS__ \*\/\s*\[[^\]]*\]/;
if (!criticalMarker.test(html) || !marker.test(html)) {
  throw new Error("[prefetch] index.html 缺少 __ONEKNIFE_CRITICAL_CHUNKS__ 或 __ONEKNIFE_PREFETCH_CHUNKS__ 注入标记");
}
const next = html
  .replace(criticalMarker, `/* __ONEKNIFE_CRITICAL_CHUNKS__ */ ${JSON.stringify(critical)}`)
  .replace(marker, `/* __ONEKNIFE_PREFETCH_CHUNKS__ */ ${JSON.stringify(wanted)}`);
writeFileSync(INDEX, next);
console.log(`[prefetch] 菜单期并行预取 ${critical.length} 个 chunk：${critical.join(" + ")}`);
console.log(`[prefetch] 标题 idle 预取 ${wanted.length} 个 chunk：${wanted.join(" + ")}`);
