#!/usr/bin/env node
// 首屏启动拆解（只读）：用真实浏览器打开 Instabox，分别记录建连、HTML、JS 执行、
// 布局渲染与“真正能操作角色”的时间。口径要点：
// 1. “可玩”不是画布出现，而是按下真实键盘后角色坐标发生变化（读取 localStorage 存档坐标验证）。
// 2. JS 执行取选职业后、按键前的 CDP Performance.getMetrics，避免把游戏主循环与保存点击算进来。
// 3. 资源加载 = 总可玩时间 - HTML 完成 - JS 执行 - 布局/样式，剩余部分主要是模块瀑布与网络等待。
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { chromium } from "playwright";

const DEFAULT_URL = process.env.BOOT_BREAKDOWN_URL || "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech";
const SAVE_KEY = "oneknife999-prototype-save-v4";

function parseArgs(argv) {
  const args = { url: DEFAULT_URL, rounds: 3, json: "dist/measure/boot-breakdown.json", timeout: 45000 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      console.log("用法：node tools/boot-breakdown.mjs [--url URL] [--rounds N] [--json PATH] [--timeout MS]");
      process.exit(0);
    }
    if (a === "--url") {
      args.url = argv[i + 1];
      i += 1;
      continue;
    }
    if (a.startsWith("--url=")) {
      args.url = a.slice(6);
      continue;
    }
    if (a === "--rounds") {
      args.rounds = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (a.startsWith("--rounds=")) {
      args.rounds = Number(a.slice(9));
      continue;
    }
    if (a === "--json") {
      args.json = argv[i + 1];
      i += 1;
      continue;
    }
    if (a.startsWith("--json=")) {
      args.json = a.slice(7);
      continue;
    }
    if (a === "--timeout") {
      args.timeout = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (a.startsWith("--timeout=")) {
      args.timeout = Number(a.slice(10));
      continue;
    }
    throw new Error(`未知参数：${a}`);
  }
  if (!Number.isFinite(args.rounds) || args.rounds < 1) throw new Error("--rounds 必须是正整数");
  return args;
}

function executablePath() {
  const env = process.env.ONEKNIFE_CHROMIUM_PATH;
  if (env && existsSync(env)) return env;
  const bundled = chromium.executablePath();
  if (bundled && existsSync(bundled)) return bundled;
  for (const p of ["/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome", "/usr/local/bin/chromium", "/opt/browser/chrome"])
    if (existsSync(p)) return p;
  return "";
}

const round = (n) => Math.round(Number(n) || 0);
const ms = (v) => round((Number(v) || 0) * 1000);
const pick = (obj, key) => Number(obj?.[key] ?? 0);

async function measureRound(url, timeout) {
  const browser = await chromium.launch({
    headless: process.env.BOOT_BREAKDOWN_HEADED !== "1",
    executablePath: executablePath(),
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.__bootLongTasks=[];try{new PerformanceObserver((list)=>{for(const e of list.getEntries())window.__bootLongTasks.push({start:e.startTime,dur:e.duration})}).observe({type:"longtask",buffered:true})}catch(e){}`
    });

    await page.goto(url, { waitUntil: "load", timeout });
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        return modal && !modal.classList.contains("hidden");
      },
      { timeout }
    );

    // 选职业前挂事件标记；只挂一次，避免覆盖 main.js 自己的 marks。
    await page.evaluate(() => {
      for (const [event, mark] of [
        ["oneknife:render-ready", "probe:render-ready"],
        ["oneknife:first-frame", "probe:first-frame"],
        ["oneknife:boot-ready", "probe:boot-ready"]
      ])
        window.addEventListener(event, () => performance.mark(mark), { once: true });
    });

    const menuMs = await page.evaluate(() => performance.now());
    await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        const canvas = document.querySelector("#gameCanvas");
        return (
          modal &&
          modal.classList.contains("hidden") &&
          canvas &&
          canvas.width > 100 &&
          !document.body.classList.contains("class-pending") &&
          !document.body.classList.contains("class-revealing")
        );
      },
      { timeout, polling: 50 }
    );
    const canvasMs = await page.evaluate(() => performance.now());

    // 关键：此时还没按键、没点保存，metrics 里的 ScriptDuration 是纯启动 JS 执行。
    const metricsAtCanvas = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
    const saveBefore = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
    const before = JSON.parse(saveBefore || "{}");

    let playableMs = null;
    let moved = false;
    for (let attempt = 0; attempt < 3 && !moved; attempt += 1) {
      const keyAt = await page.evaluate(() => performance.now());
      await page.keyboard.down("KeyD");
      await page.waitForTimeout(420);
      await page.keyboard.up("KeyD");
      await page.waitForTimeout(80);
      await page.evaluate(() => document.querySelector("#saveBtn")?.click());
      await page.waitForTimeout(120);
      const saveAfter = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
      const after = JSON.parse(saveAfter || "{}");
      if (before.player && after.player) {
        const distance = Math.hypot(Number(after.player.x) - Number(before.player.x), Number(after.player.y) - Number(before.player.y));
        if (distance > 5) {
          moved = true;
          playableMs = keyAt;
        }
      }
    }

    const data = await page.evaluate(() => ({
      nav: performance.getEntriesByType("navigation")[0]?.toJSON(),
      paints: performance.getEntriesByType("paint").map((e) => ({ name: e.name, start: e.startTime })),
      marks: Object.fromEntries(performance.getEntriesByType("mark").map((e) => [e.name, e.startTime])),
      resources: performance
        .getEntriesByType("resource")
        .map((e) => ({
          name: e.name.split("/").pop(),
          start: e.startTime,
          end: e.responseEnd,
          duration: e.duration,
          transfer: e.transferSize || 0,
          initiator: e.initiatorType
        }))
        .sort((a, b) => a.start - b.start),
      longTasks: window.__bootLongTasks || []
    }));

    const nav = data.nav || {};
    const paint = data.paints.find((p) => p.name === "first-contentful-paint") || data.paints[0];
    const marks = data.marks;
    const firstFrameMs = pick(marks, "boot:first-frame");
    const scriptMs = ms(metricsAtCanvas.ScriptDuration);
    const layoutMs = ms(metricsAtCanvas.LayoutDuration);
    const styleMs = ms(metricsAtCanvas.RecalcStyleDuration);
    const renderMs = layoutMs + styleMs;
    const htmlMs = round(nav.responseEnd);
    const resourceLoadMs = Math.max(0, round(playableMs - htmlMs - scriptMs - renderMs));
    const tcpMs = Math.max(0, round(nav.connectEnd - nav.connectStart));
    const tlsMs = nav.secureConnectionStart > 0 ? Math.max(0, round(nav.connectEnd - nav.secureConnectionStart)) : 0;

    const has = (name) => data.resources.filter((r) => r.name === name);
    const bundleRows = data.resources.filter((r) => ["main.js", "vendor.js", "start-map.js"].includes(r.name));
    const classRows = data.resources.filter((r) => r.name === "class-warrior.js");
    // 0.11.90：monster-data 已移出首屏且带内容哈希（文件名随构建变化），这里按前缀匹配避免硬编码过期。
    const renderRows = data.resources.filter((r) => r.name === "render.js" || /^monster-data-[\w-]+\.js$/.test(r.name));

    return {
      url,
      moved,
      menuMs: round(menuMs),
      canvasMs: round(canvasMs),
      playableMs: round(playableMs),
      firstFrameMs: round(firstFrameMs),
      fcpMs: round(paint?.start || 0),
      tcpMs,
      tlsMs,
      htmlMs,
      ttfbMs: round(nav.responseStart - nav.requestStart),
      htmlDownloadMs: round(nav.responseEnd - nav.responseStart),
      jsExecMs: scriptMs,
      layoutMs,
      styleMs,
      renderMs,
      taskMs: ms(metricsAtCanvas.TaskDuration),
      v8CompileMs: ms(metricsAtCanvas.V8CompileDuration),
      resourceLoadMs,
      shares: {
        html: Math.round((htmlMs / playableMs) * 1000) / 10,
        jsExec: Math.round((scriptMs / playableMs) * 1000) / 10,
        render: Math.round((renderMs / playableMs) * 1000) / 10,
        resourceLoad: Math.round((resourceLoadMs / playableMs) * 1000) / 10
      },
      waterfall: {
        mainBundle: bundleRows.length
          ? {
              start: round(Math.min(...bundleRows.map((r) => r.start))),
              end: round(Math.max(...bundleRows.map((r) => r.end))),
              transfer: bundleRows.reduce((s, r) => s + r.transfer, 0)
            }
          : null,
        classChunk: classRows.length
          ? { start: round(classRows[0].start), end: round(classRows[0].end), transfer: classRows[0].transfer }
          : null,
        renderChain: renderRows.length
          ? {
              start: round(Math.min(...renderRows.map((r) => r.start))),
              end: round(Math.max(...renderRows.map((r) => r.end))),
              transfer: renderRows.reduce((s, r) => s + r.transfer, 0)
            }
          : null
      },
      marks: Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, round(v)])),
      resources: data.resources.filter((r) => /\.(js|css|webp)$/.test(r.name)).slice(0, 60),
      longTasks: data.longTasks.map((t) => ({ start: round(t.start), dur: round(t.dur) })),
      metrics: {
        script: metricsAtCanvas.ScriptDuration,
        layout: metricsAtCanvas.LayoutDuration,
        style: metricsAtCanvas.RecalcStyleDuration,
        task: metricsAtCanvas.TaskDuration,
        v8: metricsAtCanvas.V8CompileDuration
      }
    };
  } finally {
    await browser.close();
  }
}

function median(values) {
  const list = values.map(Number).sort((a, b) => a - b);
  if (!list.length) return 0;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

function bottleneckOf(run) {
  const candidates = [
    ["resource-load", run.resourceLoadMs],
    ["html", run.htmlMs],
    ["tcp", run.tcpMs],
    ["js-exec", run.jsExecMs],
    ["render", run.renderMs]
  ];
  candidates.sort((a, b) => b[1] - a[1]);
  return candidates[0];
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  return (async () => {
    const runs = [];
    for (let i = 0; i < args.rounds; i += 1) {
      const url = `${args.url}${args.url.includes("?") ? "&" : "?"}bootbreakdown=${Date.now()}-${i + 1}`;
      const result = await measureRound(url, args.timeout);
      if (!result.moved) throw new Error(`第 ${i + 1} 轮键盘未能驱动角色，不能认定可玩`);
      runs.push(result);
      const b = bottleneckOf(result);
      console.log(
        `round ${i + 1}: tcp ${result.tcpMs} | html ${result.htmlMs} | js-exec ${result.jsExecMs} | render ${result.renderMs} | playable ${result.playableMs} | bottleneck ${b[0]} ${b[1]}`
      );
    }
    const summary = {
      url: args.url,
      rounds: args.rounds,
      generatedAt: new Date().toISOString(),
      median: {
        tcpMs: median(runs.map((r) => r.tcpMs)),
        tlsMs: median(runs.map((r) => r.tlsMs)),
        htmlMs: median(runs.map((r) => r.htmlMs)),
        ttfbMs: median(runs.map((r) => r.ttfbMs)),
        jsExecMs: median(runs.map((r) => r.jsExecMs)),
        renderMs: median(runs.map((r) => r.renderMs)),
        playableMs: median(runs.map((r) => r.playableMs)),
        firstFrameMs: median(runs.map((r) => r.firstFrameMs)),
        fcpMs: median(runs.map((r) => r.fcpMs)),
        resourceLoadMs: median(runs.map((r) => r.resourceLoadMs))
      },
      shares: {
        html: Math.round((median(runs.map((r) => r.htmlMs)) / median(runs.map((r) => r.playableMs))) * 1000) / 10,
        jsExec: Math.round((median(runs.map((r) => r.jsExecMs)) / median(runs.map((r) => r.playableMs))) * 1000) / 10,
        render: Math.round((median(runs.map((r) => r.renderMs)) / median(runs.map((r) => r.playableMs))) * 1000) / 10,
        resourceLoad: Math.round((median(runs.map((r) => r.resourceLoadMs)) / median(runs.map((r) => r.playableMs))) * 1000) / 10
      },
      runs
    };
    const med = summary.median;
    const b = bottleneckOf({
      ...med,
      resourceLoadMs: med.resourceLoadMs,
      htmlMs: med.htmlMs,
      tcpMs: med.tcpMs,
      jsExecMs: med.jsExecMs,
      renderMs: med.renderMs
    });
    summary.bottleneck = { phase: b[0], ms: b[1] };
    if (args.json) {
      const out = resolve(args.json);
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, JSON.stringify(summary, null, 2));
      console.log(`json: ${out}`);
    }
    const line = `BOOT BREAKDOWN | tcp ${round(med.tcpMs)} | html ${round(med.htmlMs)} | js-exec ${round(med.jsExecMs)} | render ${round(med.renderMs)} | playable ${round(med.playableMs)} | bottleneck ${b[0]} ${round(b[1])}ms`;
    console.log(line);
    return summary;
  })();
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
