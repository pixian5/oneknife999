// 0.11.572：虚拟摇杆（joystick）搬进 chunks/joystick.js 懒包。
// 背景：首屏 6 请求账面 504B 余量低于 600B 预警线，而摇杆只在触屏 / 鼠标按住 #joystickPad 时用得到，
// 属于低频交互逻辑。迁出后首屏余量回到 600B 以上，且改为「标题 idle 预取 + 首次按住才 import」，
// 不在启动时立刻多拉一次请求。
// 本测试守住不变量：不回流首屏、懒包不反向依赖、固定 chunk 名进离线壳、预取只走 idle 且不占 6 请求预算。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import * as joystick from "../../game/src/joystick.js";

const inputSrc = readFileSync(new URL("../../game/src/input.js", import.meta.url), "utf8");
const joystickPath = new URL("../../game/src/joystick.js", import.meta.url);
const joystickSrc = readFileSync(joystickPath, "utf8");

test("摇杆懒包存在且导出 setupJoystick", () => {
  assert.equal(existsSync(joystickPath), true);
  assert.equal(typeof joystick.setupJoystick, "function");
});

test("input.js 不再定义 setupJoystick，也没有静态 import 摇杆模块", () => {
  assert.equal(/function setupJoystick\s*\(/.test(inputSrc), false);
  assert.equal(/import\s*\{[^}]*\bjoystick\b[^}]*\}\s*from\s*"\.\/runtime\.js"/.test(inputSrc), false);
});

test("input.js 首次按住摇杆才动态 import，并保留加载完成前按下的回放", () => {
  assert.match(inputSrc, /import\("\.\/joystick\.js"\)/);
  assert.match(inputSrc, /joystickPad\.addEventListener\("pointerdown", armJoystick\)/);
  assert.match(inputSrc, /module\.setupJoystick\(released \? null : event\)/);
  assert.match(inputSrc, /\.catch\(/);
  assert.match(joystickSrc, /export function setupJoystick\(initialEvent = null\)/);
  assert.match(joystickSrc, /if \(initialEvent\) down\(initialEvent\);/);
});

test("摇杆懒包只读 runtime.js 的 joystick，不反向依赖 input/main/render", () => {
  assert.match(joystickSrc, /from\s+"\.\/runtime\.js"/);
  assert.equal(/from\s+"\.\/(input|main|render)\.js"/.test(joystickSrc), false);
});

test("构建固定 chunk 名为 chunks/joystick.js，且离线壳预缓存", () => {
  const buildSrc = readFileSync(new URL("../../tools/build-bundles.mjs", import.meta.url), "utf8");
  assert.match(buildSrc, /chunk\.name === "joystick"/);
  assert.match(buildSrc, /return "chunks\/joystick\.js"/);
  const swSrc = readFileSync(new URL("../../game/sw.js", import.meta.url), "utf8");
  assert.match(swSrc, /"\.\/chunks\/joystick\.js"/);
});

test("摇杆懒包在标题 idle 预取清单里，且不进首屏 6 请求预算", () => {
  const prefetch = readFileSync(new URL("../../tools/inject-prefetch.mjs", import.meta.url), "utf8");
  assert.match(prefetch, /pick\("joystick", \/\^chunks\\\/joystick\\\.js\$\//);
  const budget = JSON.parse(readFileSync(new URL("../../tools/boot-budget.json", import.meta.url), "utf8"));
  assert.equal(budget.requestCount, 6);
  const requestSet = readFileSync(new URL("../../tools/boot-request-set.mjs", import.meta.url), "utf8");
  assert.equal(/joystick/.test(requestSet), false, "摇杆懒包不得进首屏 6 请求集合");
});
