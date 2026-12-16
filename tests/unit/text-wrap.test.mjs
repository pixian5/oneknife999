// 0.11.89：怪物信息面板的介绍原来用 ctx.fillText(text, x, y, maxWidth) 单行渲染——
// fillText 的第 4 个参数只是「超宽时横向压缩」，不会换行。百图 880 个怪物里 818 个介绍 ≥25 字，
// 在 244px 宽面板（可用 222px）上被压到约七成。现在按像素宽断成最多 2 行。
//
// measure 由调用方注入（先在 canvas 上设好 ctx.font 再测），因此这里是纯逻辑，可在 Node 里测。
import { test } from "node:test";
import assert from "node:assert/strict";
import { wrapTextLines } from "../../game/src/text-wrap.js";

// 每个字符固定 10px 宽，等价于「9px 中文字」的近似量级，便于算准断行位置。
const measure = (text) => [...text].length * 10;
const W = 100; // 每行 10 字

test("短文本单行返回", () => {
  assert.deepEqual(wrapTextLines(measure, "腐烬矿工", W, 2), ["腐烬矿工"]);
});

test("正好放满一行不折行", () => {
  const exactly = "一二三四五六七八九十"; // 10 字 = 100px
  assert.deepEqual(wrapTextLines(measure, exactly, W, 2), [exactly]);
});

test("超一行折成两行，不丢字", () => {
  const text = "一二三四五六七八九十一二三四五六七八"; // 18 字，2×10 容量够放
  const lines = wrapTextLines(measure, text, W, 2);
  assert.equal(lines.length, 2, `应折成 2 行，实际 ${lines.length}`);
  assert.equal(lines.join(""), text, "折行不应丢字");
  for (const line of lines) assert.ok(measure(line) <= W, `行宽超限：${line}`);
});

test("超过上限的两行时末行补省略号且不超宽", () => {
  const text = "帝陵终殿永不熄灭的战魂，拒绝承认第千次轮回可以选择不同答案。"; // 30 字
  const lines = wrapTextLines(measure, text, W, 2);
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith("…"), `末行应带省略号：${lines[1]}`);
  assert.ok(measure(lines[1]) <= W, `末行超宽：${lines[1]}`);
  assert.ok(lines[1].length < text.length, "末行不该是原文");
});

test("空文本返回一个空行，不抛错", () => {
  assert.deepEqual(wrapTextLines(measure, "", W, 2), [""]);
  assert.deepEqual(wrapTextLines(measure, null, W, 2), [""]);
  assert.deepEqual(wrapTextLines(measure, "   ", W, 2), [""]);
});

test("单字符就超过行宽时也要放得下（不死循环）", () => {
  const wide = (text) => [...text].length * 500;
  // 每字 500px 远超 100px：仍要一字一行，第三字放不下就截断成「字…」。
  assert.deepEqual(wrapTextLines(wide, "十字超", 100, 2), ["十", "字…"]);
});

test("连续空白被压成单个空格", () => {
  assert.deepEqual(wrapTextLines(measure, "甲   乙\n丙", W, 1), ["甲 乙 丙"]);
});
