// 0.11.280：章末逻辑下沉懒包后的口径契约。
// 这段原来在 main.js 里，靠 UI 用例（ui-pace-summary）间接盯着；搬到懒包后先有纯函数单测，
// 免得「用时算错 / 章初快照没推进」这类错只能靠浏览器发现。
import test from "node:test";
import assert from "node:assert/strict";
import { announceChapterEnd } from "../../game/src/chapter-end.js";

const makePlayer = (patch = {}) => ({
  playSeconds: 3800,
  chapterAt: 2600,
  deaths: 5,
  chapterDeathsAt: 2,
  kills: 40,
  chapterKillsAt: 28,
  ...patch
});

test("announceChapterEnd：算本章增量、写日志、推进章初快照", () => {
  const player = makePlayer();
  const lines = [];
  const result = announceChapterEnd({ player, done: 10, title: "第一章", log: (...args) => lines.push(args) });
  assert.deepEqual(result, { seconds: 1200, deaths: 3, kills: 12 });
  assert.equal(lines.length, 1, "章末必须写一条日志");
  assert.match(lines[0][0], /第一章 完成/);
  assert.match(lines[0][0], /第 1–10 关用时 20 分/, "用时按 spanText 口径（1200 秒 = 20 分）");
  assert.equal(lines[0][1], "warn");
  // 章初快照推进到当前值，否则下一章重复统计
  assert.equal(player.chapterAt, 3800);
  assert.equal(player.chapterDeathsAt, 5);
  assert.equal(player.chapterKillsAt, 40);
});

test("announceChapterEnd：脏数据不产生负数增量，缺字段按 0 处理", () => {
  const player = makePlayer({ playSeconds: undefined, chapterAt: 999, deaths: 1, chapterDeathsAt: 4, kills: 0, chapterKillsAt: 9 });
  const lines = [];
  const result = announceChapterEnd({ player, done: 20, title: "第二章", log: (...a) => lines.push(a) });
  assert.deepEqual(result, { seconds: 0, deaths: 0, kills: 0 }, "用时/击杀/死亡都不许为负");
  assert.match(lines[0][0], /第 11–20 关用时 <1 分/);
  assert.equal(player.chapterAt, 0);
});

test("announceChapterEnd：第 100 关不叠横幅，但仍记日志与快照", () => {
  const player = makePlayer();
  const lines = [];
  const result = announceChapterEnd({ player, done: 100, title: "终章", log: (...a) => lines.push(a) });
  assert.deepEqual(result, { seconds: 1200, deaths: 3, kills: 12 });
  assert.equal(lines.length, 1);
  assert.equal(player.chapterKillsAt, 40);
});

test("announceChapterEnd：没传 log 也不许抛（懒包异步落地时 main 可能还没就绪）", () => {
  const player = makePlayer();
  assert.doesNotThrow(() => announceChapterEnd({ player, done: 100, title: "终章" }));
});
