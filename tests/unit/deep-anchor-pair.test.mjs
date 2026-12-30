// 0.11.462：deep:anchor-pair 的纯函数契约。
// 重点锁两件事：①解析只认最后的 ANCHOR 行；②「拉距免伤」的判词按保留率分档，别靠人眼。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareKite, comparePair, parseAnchor } from "../../tools/deep-anchor-pair.mjs";

const row = (dist, incoming, dealt) => ({
  endDist: dist,
  minDist: dist,
  dealtPerSecond: dealt,
  incomingPerSecond: incoming,
  setup: { startDist: dist, chaseRate: 0 }
});

test("parseAnchor 只取最后一条 ANCHOR 行", () => {
  const text = 'x\nANCHOR {"incomingPerSecond":1}\ny\nANCHOR {"incomingPerSecond":2}\n';
  assert.equal(parseAnchor(text).incomingPerSecond, 2);
  assert.equal(parseAnchor("no marker here"), null);
  assert.equal(parseAnchor('ANCHOR {"broken'), null, "坏 JSON 不能抛，要返回 null");
});

test("comparePair：首领贴上来时先判「静止拉距无效」", () => {
  // 0.11.462 实测形态：起始 220px、8 秒内被拉到 1px、承伤 159→160。
  const real = comparePair(row(50, 159, 1932), { ...row(220, 160, 1975), minDist: 1, endDist: 1 });
  assert.equal(real.keep, 1.01);
  assert.equal(real.collapsed, true);
  assert.match(real.verdict, /静止拉距无效（起始 220px 被拉到 1px/);
});

test("comparePair：保留率分三档给判词", () => {
  // 首领真的没贴上来（最近 200px）才算「站位能免伤」。
  const tight = comparePair(row(50, 160, 1928), { ...row(220, 150, 1900), minDist: 200 });
  assert.equal(tight.keep, 0.94);
  assert.match(tight.verdict, /首领没贴上来/);

  const mid = comparePair(row(50, 160, 1928), row(220, 96, 1810));
  assert.equal(mid.keep, 0.6);
  assert.equal(mid.dpsKeep, 0.94);
  assert.match(mid.verdict, /省的是「白挨」/);

  const loose = comparePair(row(50, 160, 1928), row(220, 40, 1800));
  assert.equal(loose.collapsed, false, "最近距离仍是 220 时不算被贴上来");
  assert.equal(loose.ok, true);
  assert.match(loose.verdict, /大幅免伤/);
});

test("comparePair：缺读数或零承伤不硬算比值", () => {
  const missing = comparePair(row(50, 160, 1928), null);
  assert.equal(missing.ok, false);
  assert.match(missing.problems.join(), /拉距一侧没有读数/);
  const zero = comparePair(row(50, 0, 100), row(220, 0, 100));
  assert.equal(zero.keep, null, "贴脸零承伤时不能算 0/0");
  assert.match(zero.verdict, /读不出比值/);
});

test("入口保护：被 import 时不得自动跑真机测量", () => {
  const src = readFileSync(new URL("../../tools/deep-anchor-pair.mjs", import.meta.url), "utf8");
  assert.match(src, /import\.meta\.url === pathToFileURL/, "必须有入口保护，否则单测会把测量跑起来");
  assert.match(src, /deep-anchor\.cjs/, "只能调用既有工具，不复刻测量逻辑");
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.scripts["deep:anchor:pair"], "node tools/deep-anchor-pair.mjs");
});

test("compareKite：同距下「站桩 vs 走位」要同时看承伤与输出", () => {
  // 0.11.463 实测形态：F40 起始 220px，站桩 161/s 输出 2003/s，走位 57/s 输出 1704/s，最近 115px（reach 104）。
  const real = compareKite(
    { ...row(220, 161, 2003), minDist: 1, setup: { startDist: 220, chaseRate: 0, bossReach: 104 } },
    { ...row(220, 57, 1704), minDist: 115, setup: { startDist: 220, chaseRate: 0, bossReach: 104 } }
  );
  assert.equal(real.keep, 0.35);
  assert.equal(real.dpsKeep, 0.85);
  assert.equal(real.held, true, "最近 115 > reach 104，探针确实站到了首领射程外");
  assert.match(real.verdict, /省承伤但掉输出/);

  const free = compareKite(row(220, 161, 2003), row(220, 60, 1990));
  assert.equal(free.held, null, "缺 minDist/reach 时不能臆断「站到射程外」");
  assert.match(free.verdict, /既省承伤又基本不掉输出/);

  const useless = compareKite(row(220, 161, 2003), row(220, 155, 1980));
  assert.match(useless.verdict, /几乎不免伤/);

  const broken = compareKite(row(220, 161, 2003), null);
  assert.equal(broken.ok, false);
  assert.match(broken.problems.join(), /走位一侧没有读数/);
});
