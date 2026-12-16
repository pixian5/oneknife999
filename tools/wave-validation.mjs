#!/usr/bin/env node
// 波次聚类判据验证：用本地 HTTP/2 + CDP 4G 模拟公网，对 0.10.64/0.10.65 各跑 N 轮，
// 检查阶段聚类在 150ms 固定阈值下是否真的得到 3 阶段/1 阶段，并打印最大跳变作安全区诊断。
// 用法：
//   node tools/wave-validation.mjs --old-root /tmp/oneknife-064/game --new-root game --rounds 2
// 说明：old-root 需先构建 0.10.64；本脚本不修改任何版本文件。
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createSecureServer } from "node:http2";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const KEY = "/tmp/oneknife-wave-key.pem";
const CERT = "/tmp/oneknife-wave-cert.pem";
const DEFAULT_THRESHOLDS = [150, 100, 80, 60];
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon"
};

function executablePath() {
  const env = process.env.ONEKNIFE_CHROMIUM_PATH;
  if (env && existsSync(env)) return env;
  for (const p of [
    "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome",
    "/opt/browser/chrome",
    "/usr/local/bin/chromium"
  ]) {
    if (existsSync(p)) return p;
  }
  const bundled = chromium.executablePath();
  if (bundled && existsSync(bundled)) return bundled;
  return "";
}

function parseArgs(argv) {
  const args = {
    oldRoot: "/tmp/oneknife-064/game",
    newRoot: resolve(ROOT, "game"),
    rounds: 2,
    thresholds: DEFAULT_THRESHOLDS.join(","),
    timeoutMs: 120000,
    json: "dist/measure/wave-validation.json"
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const take = () => {
      const v = argv[i + 1];
      if (v === undefined) throw new Error(`${a} 缺少参数`);
      i += 1;
      return v;
    };
    if (a === "--help" || a === "-h") {
      console.log(`用法：node tools/wave-validation.mjs [选项]
  --old-root PATH      0.10.64 构建后的 game 目录，默认 /tmp/oneknife-064/game
  --new-root PATH      0.10.65 构建后的 game 目录，默认 ./game
  --rounds N           每侧轮数，默认 2
  --thresholds LIST    逗号分隔的毫秒阈值，默认 150,100,80,60
  --timeout-ms N       单轮超时，默认 120000
  --json PATH          报告路径，默认 dist/measure/wave-validation.json`);
      process.exit(0);
    }
    if (a === "--old-root") args.oldRoot = resolve(take());
    else if (a === "--new-root") args.newRoot = resolve(take());
    else if (a === "--rounds") args.rounds = Number(take());
    else if (a === "--thresholds") args.thresholds = take();
    else if (a === "--timeout-ms") args.timeoutMs = Number(take());
    else if (a === "--json") args.json = take();
    else throw new Error(`未知参数：${a}`);
  }
  args.thresholds = args.thresholds
    .split(",")
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!args.thresholds.length) throw new Error("--thresholds 不能为空");
  if (!Number.isInteger(args.rounds) || args.rounds < 1) throw new Error("--rounds 必须是正整数");
  return args;
}

function ensureCert() {
  if (existsSync(KEY) && existsSync(CERT)) return;
  execFileSync(
    "openssl",
    ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", KEY, "-out", CERT, "-days", "1", "-subj", "/CN=localhost"],
    { stdio: "ignore" }
  );
}

function startServer(root) {
  if (!existsSync(resolve(root, "index.html"))) throw new Error(`缺少 ${root}/index.html`);
  const server = createSecureServer({ key: readFileSync(KEY), cert: readFileSync(CERT), allowHTTP1: false });
  server.on("stream", (stream, headers) => {
    const pathname = decodeURIComponent(new URL(headers[":path"], "https://localhost").pathname);
    const rel = pathname === "/" ? "/index.html" : pathname;
    const file = resolve(root, `.${rel}`);
    if (!file.startsWith(root)) {
      stream.respond({ ":status": 403 });
      stream.end();
      return;
    }
    try {
      const body = readFileSync(file);
      stream.respond({
        ":status": 200,
        "content-type": MIME[extname(file)] || "application/octet-stream",
        "cache-control": "no-store"
      });
      stream.end(body);
    } catch {
      stream.respond({ ":status": 404 });
      stream.end();
    }
  });
  return new Promise((resolvePromise) => {
    server.listen(0, "127.0.0.1", () => resolvePromise({ server, port: server.address().port }));
  });
}

function isKeyResource(name) {
  return (
    /^(main|vendor)\.js$/.test(name) ||
    /^start-map\.js$/.test(name) ||
    /^(warrior|mage|taoist)-.*\.js$/.test(name) ||
    /^render\.js$/.test(name) ||
    /^monster-data-.*\.js$/.test(name)
  );
}

function phaseOf(name) {
  if (/^(main|vendor)\.js$/.test(name) || /^start-map\.js$/.test(name)) return "main";
  if (/^(warrior|mage|taoist)-.*\.js$/.test(name)) return "class";
  if (/^render\.js$/.test(name) || /^monster-data-.*\.js$/.test(name)) return "renderChain";
  return null;
}

function phaseStarts(resources) {
  const rows = resources.filter((r) => isKeyResource(r.name));
  const phases = ["main", "class", "renderChain"]
    .map((name) => {
      const members = rows.filter((r) => phaseOf(r.name) === name);
      return members.length ? { name, start: Math.min(...members.map((r) => round(r.start))) } : null;
    })
    .filter(Boolean);
  return {
    phases,
    rawStarts: rows.map((r) => round(r.start)).sort((a, b) => a - b)
  };
}

function analyze(resources, threshold) {
  const { phases, rawStarts } = phaseStarts(resources);
  const starts = phases.map((p) => p.start).sort((a, b) => a - b);
  const unique = [...new Set(starts)];
  const gaps = unique.slice(1).map((v, i) => v - unique[i]);
  const clusters = [];
  for (const start of starts) {
    if (!clusters.length || start - clusters[clusters.length - 1].at(-1) > threshold) clusters.push([start]);
    else clusters[clusters.length - 1].push(start);
  }
  return { starts, rawStarts, phases, gaps, clusters, waves: clusters.length };
}

function round(n) {
  return Math.round(Number(n) || 0);
}

function maxJumpStats(resources) {
  const { phases } = phaseStarts(resources);
  const starts = phases.map((p) => p.start).sort((a, b) => a - b);
  const unique = [...new Set(starts)];
  const gaps = unique.slice(1).map((v, i) => v - unique[i]);
  // 最大相邻跳变只作“波界强度”诊断，不能单独判三阶段；固定阈值是否安全要看它与 gap 的距离。
  return { maxJump: gaps.length ? Math.max(...gaps) : 0, gaps };
}

async function runOne(browser, url, timeoutMs) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: true,
    serviceWorkers: "block"
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 400,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
    connectionType: "cellular4g"
  });
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        return modal && !modal.classList.contains("hidden");
      },
      { timeout: timeoutMs }
    );
    await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        const canvas = document.querySelector("#gameCanvas");
        return modal && modal.classList.contains("hidden") && canvas && canvas.width > 100;
      },
      { timeout: timeoutMs, polling: 50 }
    );
    await page.waitForTimeout(1500);
    const resources = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map((e) => ({
          name: e.name.split("/").pop(),
          start: e.startTime,
          end: e.responseEnd,
          duration: e.duration,
          transfer: e.transferSize || 0
        }))
        .sort((a, b) => a.start - b.start)
    );
    return { resources, url };
  } finally {
    await context.close();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  ensureCert();
  const oldServer = await startServer(args.oldRoot);
  const newServer = await startServer(args.newRoot);
  const browser = await chromium.launch({
    headless: true,
    executablePath: executablePath(),
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
  });
  const report = {
    generatedAt: new Date().toISOString(),
    network: { latencyMs: 400, downloadMbps: 1.6, uploadMbps: 0.75 },
    thresholds: args.thresholds,
    oldRoot: args.oldRoot,
    newRoot: args.newRoot,
    old: { runs: [] },
    new: { runs: [] }
  };
  try {
    for (const [label, root] of [
      ["old", oldServer],
      ["new", newServer]
    ]) {
      for (let i = 1; i <= args.rounds; i += 1) {
        const url = `https://127.0.0.1:${root.port}/?wavevalidation=${label}-${Date.now()}-${i}`;
        const run = await runOne(browser, url, args.timeoutMs);
        const byThreshold = Object.fromEntries(args.thresholds.map((t) => [t, analyze(run.resources, t).waves]));
        const detail = analyze(run.resources, args.thresholds[0]);
        const maxJump = maxJumpStats(run.resources);
        report[label].runs.push({
          url,
          wavesByThreshold: byThreshold,
          threshold150: detail,
          maxJump,
          resources: run.resources
        });
        console.log(
          `[${label}] round ${i}: phases=[${detail.starts.join(",")}] gaps=[${detail.gaps.join(",")}] raw=[${detail.rawStarts.join(",")}] waves=${JSON.stringify(byThreshold)} maxJump=${maxJump.maxJump}`
        );
      }
    }
  } finally {
    await browser.close();
    oldServer.server.close();
    newServer.server.close();
  }

  const oldWaves = report.old.runs.map((r) => r.wavesByThreshold[args.thresholds[0]]);
  const newWaves = report.new.runs.map((r) => r.wavesByThreshold[args.thresholds[0]]);
  const oldOk = oldWaves.every((n) => n === 3);
  const newOk = newWaves.every((n) => n === 1);
  const pass = oldOk && newOk;
  const threshold = args.thresholds[0];
  const summarize = (values) => (values.every((n) => n === values[0]) ? String(values[0]) : values.join("/"));
  report.result = { oldWaves, newWaves, expected: "3/1", pass, threshold };
  const out = resolve(ROOT, args.json);
  mkdirSync(resolve(out, ".."), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`json: ${out}`);
  console.log(
    `WAVE VALIDATION | old ${summarize(oldWaves)} | new ${summarize(newWaves)} | expect 3/1 | pass ${pass ? "y" : "n"} | threshold ${threshold}`
  );
  if (!pass) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
