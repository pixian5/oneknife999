// 0.11.465：文字色变量的对比度契约。
// 起因：`qa:contrast` 实测 44 处 AA 失败，全部来自 `--muted-2:#627278`（9–11px 小字，比值 2.66–3.99）。
// 这里把「最低可接受的对比度」写成纯数学断言，防止以后有人把它调暗回去只看眼睛觉得「更高级」。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, ROOT), "utf8");

function hex(color) {
  const value = color.replace("#", "").trim();
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16)
  };
}
function channel(v) {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}
function luminance({ r, g, b }) {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
function ratio(fg, bg) {
  const a = luminance(hex(fg));
  const b = luminance(hex(bg));
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

// 实测到的最暗侧面板底色（0.11.465 的 qa:contrast 读数里出现过的背景，取最亮的那批做最坏情况）。
const PANEL_BACKGROUNDS = ["#293131", "#19272d", "#1e1c1f", "#0c151a", "#101b20", "#16252b"];

function varValue(text, name) {
  const match = text.match(new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})`));
  assert.ok(match, `找不到变量 ${name}`);
  return match[1];
}

test("--muted-2 在所有面板底色上都过 AA（4.5）", () => {
  for (const file of ["game/game.css", "game/index.html"]) {
    const color = varValue(read(file), "--muted-2");
    for (const bg of PANEL_BACKGROUNDS) {
      const value = ratio(color, bg);
      assert.ok(value >= 4.5, `${file} 的 ${color} 压在 ${bg} 上只有 ${value}:1，小字读不出`);
    }
  }
});

test("--muted 与 --ink 也不能退化", () => {
  const text = read("game/game.css");
  for (const [name, floor] of [
    ["--muted", 4.5],
    ["--ink", 7]
  ]) {
    const color = varValue(text, name);
    for (const bg of PANEL_BACKGROUNDS) {
      const value = ratio(color, bg);
      assert.ok(value >= floor, `${name}=${color} 压在 ${bg} 上只有 ${value}:1（要求 ≥ ${floor}）`);
    }
  }
});

test("两处 --muted-2 必须同值（内联关键 CSS 与 game.css 不能漂移）", () => {
  assert.equal(varValue(read("game/game.css"), "--muted-2"), varValue(read("game/index.html"), "--muted-2"));
});
