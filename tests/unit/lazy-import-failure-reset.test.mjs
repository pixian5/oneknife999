// 0.11.158 守卫：所有「懒包 promise 缓存」的加载器，失败时必须把缓存清空。
// 背景（0.11.157 线上事故）：`shopUiPromise` 缓存了 rejected promise，一次冷启动抖动就让
// 「商店 / 强化 / 技能升级 / 召唤形态」在这一局里永久失效；更麻烦的是浏览器 module map
// 对同名 URL 的失败 import 不再发请求，in-page 重试根本救不回来。
// 这条用例不跑浏览器，直接读源码做结构守卫——它会在有人删掉 `.catch(... = null)` 时立刻变红。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const read = (file) => readFileSync(resolve(ROOT, file), "utf8");

// 取某个具名函数的函数体（从签名到下一个顶层 `}`，够用的启发式：顶层函数都在行首）。
function functionBody(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `源码里找不到 ${signature}`);
  const rest = source.slice(start);
  const end = rest.indexOf("\n}\n");
  assert.notEqual(end, -1, `${signature} 的函数体没有正常收尾`);
  return rest.slice(0, end);
}

test("loadShopUi 失败后清空 shopUiPromise（0.11.157 事故点）", () => {
  const body = functionBody(read("game/src/main.js"), "function loadShopUi()");
  assert.match(body, /\.catch\(/, "loadShopUi 没有 catch 分支");
  assert.match(body, /shopUiPromise = null;/, "loadShopUi 的 catch 里没有清空 shopUiPromise（失败会被缓存一局）");
});

test("loadSaveIo 失败后清空 saveIoPromise", () => {
  const body = functionBody(read("game/src/main.js"), "function loadSaveIo()");
  assert.match(body, /\.catch\(/, "loadSaveIo 没有 catch 分支");
  assert.match(body, /saveIoPromise = null;/, "loadSaveIo 的 catch 里没有清空 saveIoPromise");
  assert.match(body, /刷新页面/, "loadSaveIo 失败时应提示玩家刷新页面，而不是静默");
});

test("深层祝福懒包失败后清空 abyssBlessingPromise", () => {
  const source = read("game/src/main.js");
  assert.match(
    source,
    /abyssBlessingPromise \|\|= import\("\.\/abyss-blessings\.js"\)\.catch/,
    "abyssBlessingPromise 没有在 import 上挂 catch"
  );
  assert.match(source, /abyssBlessingPromise = null;/, "abyssBlessingPromise 的失败分支没有清空缓存");
});

test("loadRender 失败后清空 loadingPromise", () => {
  const body = functionBody(read("game/src/render-lazy.js"), "export function loadRender()");
  assert.match(body, /loadingPromise = null;/, "loadRender 的 catch 里没有清空 loadingPromise（一次失败就永久白屏）");
  // 0.11.159：浏览器 module map 会缓存失败的同名 URL，重试必须换 URL（带 query），
  // 且相对路径要指向打包后的 chunks/render.js（本模块被并进根目录的 main.js）。
  assert.match(body, /renderRetry=/, "loadRender 的重试没有带 ?renderRetry= query（撞浏览器失败缓存，重试等于没重试）");
  assert.match(body, /\.\/chunks\/render\.js\?renderRetry=/, "重试路径不是打包后的 chunks/render.js（根目录下没有 render.js）");
});

test("maps-store 保持 0.11.31 的清缓存行为", () => {
  const body = functionBody(read("game/src/maps-store.js"), "export function loadMaps()");
  assert.match(body, /mapsPromise = null;/, "loadMaps 的失败分支没有清空 mapsPromise");
});

// 0.11.161：失败提示不能只有「刷新页面（F5）」——手机没有 F5，必须有可点的重试。
test("三个懒包失败都挂了「游戏内重试」条", () => {
  const main = read("game/src/main.js");
  const lazy = read("game/src/render-lazy.js");
  assert.match(main, /showLoadRetryBanner\("界面加载失败"/, "商店失败没有挂重试条");
  assert.match(main, /showLoadRetryBanner\("存档界面加载失败"/, "存档界面失败没有挂重试条");
  assert.match(lazy, /showLoadRetryBanner\("画面加载失败"/, "绘制层失败没有挂重试条");
  // 重试按钮必须满足触摸下限，否则失败场景下点不准等于没有出口。
  const banner = read("game/src/load-retry-banner.js");
  assert.match(banner, /min-height:44px/, "重试按钮没设 44px 触摸高度");
  // 0.11.162：失败后网络恢复要能自己试一次，且自动重试必须有上界（弱网下反复重试会抢带宽）。
  assert.match(banner, /addEventListener\("online"/, "网络恢复（online）时没有自动重试");
  assert.match(banner, /AUTO_DELAYS/, "自动重试没有退避节奏");
  assert.match(banner, /autoAttempts >= AUTO_DELAYS\.length/, "自动重试没有次数上界");
});
