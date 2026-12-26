// 0.11.357：地图静态装饰（引导线 / 战区细节）搬进 render-ground-extras.js 懒包。
// 背景：首屏余量在 0.11.356 只剩 505B（已触发 600B 预警），而 chunks/render.js 比基线 +513B 是最大超标项。
// 「搬小函数」实测负收益（+24B），这次改搬大块：drawRouteGuides（68 行）+ drawSiteDetails（71 行）
// 只画在离屏静态地面层，不是每帧热路径 ⇒ 可懒加载，到位后置空 groundLayer 重建一次即补齐。
// 本测试守住四条不变量，防止后续重构把它们搬回首屏或把懒包变成静态依赖。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import * as extras from "../../game/src/render-ground-extras.js";

const renderSrc = readFileSync(new URL("../../game/src/render.js", import.meta.url), "utf8");
const extrasPath = new URL("../../game/src/render-ground-extras.js", import.meta.url);

test("懒包存在且导出两个绘制函数", () => {
  assert.equal(existsSync(extrasPath), true);
  assert.equal(typeof extras.drawRouteGuides, "function");
  assert.equal(typeof extras.drawSiteDetails, "function");
});

test("render.js 不再包含这两个函数的定义（已彻底搬走）", () => {
  assert.equal(/function drawRouteGuides\s*\(/.test(renderSrc), false);
  assert.equal(/function drawSiteDetails\s*\(/.test(renderSrc), false);
});

test("render.js 用动态 import 拉懒包，并给加载中的状态兜底", () => {
  assert.match(renderSrc, /import\("\.\/render-ground-extras\.js"\)/);
  // 加载中/失败都不能抛：地面层只是少画装饰
  assert.match(renderSrc, /groundExtrasPending/);
  assert.match(renderSrc, /\.catch\(/);
  // 懒包到位后必须让静态地面层失效，否则首屏那张缺引导线的缓存层会一直用到换图
  assert.match(renderSrc, /groundLayer = null;/);
});

test("paintGroundLayer 通过 drawGroundExtras 单点调用（不再直连两个函数）", () => {
  assert.match(renderSrc, /drawGroundExtras\(target, map\)/);
  // 静态地面层里不能残留裸调用（只允许 groundExtras.xxx 前缀那两处），否则搬走也白搬
  assert.equal(/[^.\w]drawRouteGuides\(target, map\)/.test(renderSrc), false);
  assert.equal(/[^.\w]drawSiteDetails\(target, map\)/.test(renderSrc), false);
  assert.equal((renderSrc.match(/drawRouteGuides\(/g) || []).length, 1);
  assert.equal((renderSrc.match(/drawSiteDetails\(/g) || []).length, 1);
});

test("懒包不反向静态依赖 render.js（避免循环与把首屏包拖进来）", () => {
  const extrasSrc = readFileSync(extrasPath, "utf8");
  assert.equal(/from\s+"\.\/render\.js"/.test(extrasSrc), false);
  assert.match(extrasSrc, /from\s+"\.\/geometry\.js"/);
});

test("懒包在标题 idle 预取清单里（否则首个访客进图首帧缺引导线）", () => {
  // 0.11.358：懒包只在进图第一次 paintGroundLayer 才被 import，未预热时会有一次往返的「首帧缺装饰」。
  // 同时必须守住：预取只走 idle modulepreload，不得进首屏 6 请求预算（否则等于没搬出首屏）。
  const prefetch = readFileSync(new URL("../../tools/inject-prefetch.mjs", import.meta.url), "utf8");
  assert.match(prefetch, /pick\("ground-extras", \/\^chunks\\\/render-ground-extras-\[\^\/\]\+\\\.js\$\//);
  const budget = JSON.parse(readFileSync(new URL("../../tools/boot-budget.json", import.meta.url), "utf8"));
  assert.equal(budget.requestCount, 6);
  const requestSet = readFileSync(new URL("../../tools/boot-request-set.mjs", import.meta.url), "utf8");
  assert.equal(/render-ground-extras/.test(requestSet), false, "懒包不得进首屏 6 请求集合");
});
