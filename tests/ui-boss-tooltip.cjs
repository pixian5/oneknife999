// 0.11.91：首领介绍从 1 句变成 100 句后，多了一条只有渲染时才暴露的约束——
// tooltip 的介绍区宽 222px、9px 字、最多折 2 行，超出会被省略号截掉。
// 单测能断言「文案存在且不重复」，但量不出宽度（Node 里没有 measureText）。
// 本用例在真实浏览器里跑真实字体 + 真实 wrapTextLines + 真实数据，把这条约束钉住。
//
// 同时覆盖深层：首领名是 `${chapter.boss}回响`，模板拼出来的名字查表查不到，
// 一旦有人改回默认文案，这里能立刻看出整段深层都是同一句。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const DEFAULT_INTRO = "当前区域的首领。";

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 900, height: 700 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(BASE_URL, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__), null, { timeout: 60000 });

  const report = await page.evaluate(async () => {
    const { wrapTextLines } = await import("/src/text-wrap.js");
    const md = await import("/src/monster-data.js");
    const maps = await import("/src/maps.js");
    // 与 drawMonsterTooltip 完全一致：9px sans-serif、可用宽 222、最多 2 行。
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    ctx.font = "9px sans-serif";
    const measure = (text) => ctx.measureText(text).width;

    const rows = [];
    for (const id of maps.MAP_ORDER) {
      const map = maps.MAPS[id];
      const name = typeof map.boss === "string" ? map.boss : map.boss.name;
      const { intro } = md.monsterProfile({ name, boss: true }, map);
      const lines = wrapTextLines(measure, intro, 222, 2);
      rows.push({
        name,
        intro,
        lines: lines.length,
        truncated: lines[lines.length - 1].includes("…"),
        widest: Math.round(measure(intro))
      });
    }

    const abyss = [];
    for (const floor of [10, 57, 100, 300]) {
      const map = maps.buildAbyssMap(floor);
      const { intro } = md.monsterProfile({ name: map.boss.name, boss: true }, map);
      const lines = wrapTextLines(measure, intro, 222, 2);
      abyss.push({ floor, name: map.boss.name, intro, lines: lines.length, truncated: lines[lines.length - 1].includes("…") });
    }

    return {
      total: rows.length,
      maxLines: Math.max(...rows.map((r) => r.lines)),
      truncated: rows.filter((r) => r.truncated).map((r) => `${r.name}：${r.intro}`),
      defaultIntro: rows.filter((r) => r.intro === "当前区域的首领。").map((r) => r.name),
      widest: rows
        .sort((a, b) => b.widest - a.widest)
        .slice(0, 3)
        .map((r) => `${r.name} ${r.widest}px`),
      abyss
    };
  });

  assert.equal(report.total, 100, `应覆盖 100 张图，实际 ${report.total}`);
  assert.deepEqual(report.defaultIntro, [], `这些首领又回退成默认介绍了：${report.defaultIntro.join("、")}`);
  assert.deepEqual(report.truncated, [], `这些介绍超过两行会被省略号截断：\n${report.truncated.join("\n")}`);
  assert.ok(report.maxLines <= 2, `介绍最多只能折 2 行，实际 ${report.maxLines} 行`);

  for (const row of report.abyss) {
    assert.notEqual(row.intro, DEFAULT_INTRO, `F${row.floor} 的 ${row.name} 回退成了默认介绍`);
    assert.equal(row.truncated, false, `F${row.floor} 的 ${row.name} 介绍被截断：「${row.intro}」`);
    assert.ok(row.lines <= 2, `F${row.floor} 的介绍折了 ${row.lines} 行，会越出面板`);
  }

  assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
  await context.close();
  await browser.close();
  console.log(
    JSON.stringify(
      { ok: true, maps: report.total, maxLines: report.maxLines, widest: report.widest, abyss: report.abyss.map((r) => r.name) },
      null,
      2
    )
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
