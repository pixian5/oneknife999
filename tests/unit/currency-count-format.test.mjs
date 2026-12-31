// 0.11.504：货币 / 资源计数的单一格式化口径。
// 缺陷原型：HUD 的首领印记是裸数字（12345），商店提示里的印记走千分位（12,345），
// 词缀重铸卷又是第三种（×12345）—— 同一个数在三个面板三种写法，玩家核对自己的资源对不上。
// 这里把 fmtCount 的契约钉死，并用源码契约保证三处调用点都改用它、没有裸数字回潮。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { fmtCount, formatNumber } from "../../game/src/util.js";

const read = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");

test("fmtCount 与 formatNumber 同口径：千分位、向下取整", () => {
  assert.equal(fmtCount(0), "0");
  assert.equal(fmtCount(999), "999");
  assert.equal(fmtCount(1000), "1,000");
  assert.equal(fmtCount(12345), "12,345");
  assert.equal(fmtCount(1234567), "1,234,567");
  assert.equal(fmtCount(12.9), formatNumber(12));
});

test("负值与脏值按 0 处理，绝不显示 -1 / NaN", () => {
  assert.equal(fmtCount(-1), "0");
  assert.equal(fmtCount(-1234), "0");
  assert.equal(fmtCount(NaN), "0");
  assert.equal(fmtCount(undefined), "0");
  assert.equal(fmtCount(null), "0");
  assert.equal(fmtCount("abc"), "0");
});

test("字符串数字仍按数字格式化（存档读回来的字段常是字符串）", () => {
  assert.equal(fmtCount("12345"), "12,345");
  assert.equal(fmtCount("0"), "0");
});

test("HUD 的金币与印记都走 fmtCount，不再有裸 state.player.marks", () => {
  const src = read("game/src/render-hud.js");
  assert.match(src, /import \{[^}]*fmtCount[^}]*\} from "\.\/util\.js"/);
  assert.match(src, /\$\{fmtCount\(state\.player\.gold\)\}/);
  assert.match(src, /\$\{fmtCount\(state\.player\.marks\)\}/);
  // 裸数字回潮检查：markText / goldText 的插值里不允许直接出现 state.player.*
  assert.equal(/\$\{state\.player\.(marks|gold)\}/.test(src), false, "货币显示不该再拼裸数字");
});

test("商店提示里金币 / 重铸卷 / 印记三项同一口径", () => {
  const src = read("game/src/render-hud-panels.js");
  assert.match(src, /import \{[^}]*fmtCount[^}]*\} from "\.\/util\.js"/);
  const line = src.split("\n").find((row) => row.includes('$("shopTip")'));
  assert.ok(line, "找不到 shopTip 那行");
  for (const field of ["gold", "scrolls", "marks"]) {
    assert.match(line, new RegExp(`fmtCount\\(${field}\\)`), `shopTip 里的 ${field} 没走 fmtCount`);
  }
  assert.equal(/×\$\{scrolls\}/.test(src), false, "重铸卷不该再裸拼");
});
