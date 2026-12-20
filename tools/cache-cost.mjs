#!/usr/bin/env node
// 首屏缓存代价测量（只读）：用真实浏览器打开 Instabox，记录首屏请求、字节与缓存头。
// 口径：冷浏览器 + 禁用 Service Worker，避免 SW 缓存掩盖 HTTP 缓存收益。
// 默认输出全部首屏请求；--first-screen-only 会剔除下一章预取（chapter-02 / map-c02-* / asset-packs.json）。
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const DEFAULT_URL = process.env.CACHE_COST_URL || "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech";

function parseArgs(argv) {
  const args = { url: DEFAULT_URL, firstScreenOnly: false, configurable: "unknown", json: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      console.log("用法：node tools/cache-cost.mjs [--url URL] [--first-screen-only] [--configurable y|n|unknown] [--json PATH]");
      process.exit(0);
    }
    if (a === "--first-screen-only") {
      args.firstScreenOnly = true;
      continue;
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
    if (a === "--configurable") {
      args.configurable = argv[i + 1];
      i += 1;
      continue;
    }
    if (a.startsWith("--configurable=")) {
      args.configurable = a.slice(15);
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
    throw new Error(`未知参数：${a}`);
  }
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

function kindOf(url, resourceType) {
  if (resourceType === "Document") return "document";
  if (resourceType === "Stylesheet") return "css";
  if (resourceType === "Script") return "js";
  if (resourceType === "Image") return "image";
  if (resourceType === "Font") return "font";
  if (/\.css(?:\?|$)/i.test(url)) return "css";
  if (/\.m?js(?:\?|$)/i.test(url)) return "js";
  if (/\.(?:png|jpe?g|webp|gif|svg|ico)(?:\?|$)/i.test(url)) return "image";
  if (/\.(?:woff2?|ttf|otf)(?:\?|$)/i.test(url)) return "font";
  return "other";
}

function isCacheable(row) {
  if (row.kind === "document") return false;
  const path = new URL(row.url).pathname;
  // Service Worker 与版本探针必须回源，不能进 1h 缓存。
  if (/(?:^|\/)sw\.js$/i.test(path) || /(?:^|\/)VERSION$/i.test(path)) return false;
  return (
    ["js", "css", "image", "font", "other"].includes(row.kind) &&
    /\.(?:m?js|css|webp|png|jpe?g|gif|svg|ico|woff2?|ttf|otf|webmanifest|json)(?:\?|$)/i.test(path)
  );
}

function isNextChapterPrefetch(url) {
  const path = new URL(url).pathname;
  return /\/asset-packs\.json$/i.test(path) || /\/chapter-02(?:\.|$)/i.test(path) || /\/map-c02-\d+\./i.test(path);
}

async function waitPlayable(page) {
  await page.waitForFunction(
    () => {
      const modal = document.querySelector("#classModal");
      const canvas = document.querySelector("#gameCanvas");
      return Boolean(
        canvas &&
        canvas.width > 100 &&
        canvas.height > 100 &&
        !document.body.classList.contains("class-pending") &&
        !document.body.classList.contains("class-revealing") &&
        modal &&
        modal.classList.contains("hidden")
      );
    },
    { timeout: 45000, polling: 50 }
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const browser = await chromium.launch({
    headless: true,
    executablePath: executablePath() || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: "block"
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  const rows = new Map();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e.message || e)));

  cdp.on("Network.requestWillBeSent", (e) => {
    if (!/^https?:/i.test(e.request.url)) return;
    rows.set(e.requestId, {
      url: e.request.url,
      method: e.request.method,
      resourceType: e.type,
      requestTs: e.timestamp
    });
  });
  cdp.on("Network.responseReceived", (e) => {
    const row = rows.get(e.requestId);
    if (!row) return;
    row.status = e.response.status;
    row.mimeType = e.response.mimeType;
    row.headers = e.response.headers;
    row.cacheControl = String(e.response.headers["cache-control"] || e.response.headers["Cache-Control"] || "");
    row.contentLength = Number(e.response.headers["content-length"] || e.response.headers["Content-Length"] || 0);
  });
  cdp.on("Network.loadingFinished", (e) => {
    const row = rows.get(e.requestId);
    if (!row) return;
    row.bytes = Number.isFinite(e.encodedDataLength) ? e.encodedDataLength : row.contentLength || 0;
    row.finishedTs = e.timestamp;
  });

  const started = Date.now();
  await page.goto(args.url, { waitUntil: "load", timeout: 45000 });
  await page.waitForFunction(
    () => {
      const modal = document.querySelector("#classModal");
      return Boolean(modal && !modal.classList.contains("hidden"));
    },
    { timeout: 45000 }
  );
  await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
  await waitPlayable(page);
  const playableMs = Date.now() - started;
  // 首帧后仍会补 HUD / 怪物 / 装备图；固定等 5s，覆盖当前章首屏尾部资源。
  await page.waitForTimeout(5000);

  const all = [...rows.values()]
    .filter((r) => r.status && r.status < 400)
    .map((r) => ({
      url: r.url,
      kind: kindOf(r.url, r.resourceType),
      status: r.status,
      cacheControl: r.cacheControl,
      bytes: Number.isFinite(r.bytes) ? r.bytes : r.contentLength || 0,
      requestTs: r.requestTs,
      finishedTs: r.finishedTs
    }));
  const selected = args.firstScreenOnly ? all.filter((r) => !isNextChapterPrefetch(r.url)) : all;
  const cacheable = selected.filter(isCacheable);
  const totalBytes = selected.reduce((sum, r) => sum + r.bytes, 0);
  const saveBytes = cacheable.reduce((sum, r) => sum + r.bytes, 0);
  const base = selected.length ? Math.min(...selected.map((r) => r.requestTs)) : 0;
  const lastTs = selected.length ? Math.max(...selected.map((r) => r.finishedTs || r.requestTs)) : base;
  const summary = {
    url: args.url,
    firstScreenOnly: args.firstScreenOnly,
    playableMs,
    lastResourceMs: Math.round((lastTs - base) * 1000),
    reqs: selected.length,
    bytes: totalBytes,
    cacheable: cacheable.length,
    saveReq: cacheable.length,
    saveBytes,
    configurable: args.configurable,
    pageErrors: pageErrors.length,
    rows: selected
  };

  if (args.json) {
    const { writeFileSync } = await import("node:fs");
    writeFileSync(args.json, JSON.stringify(summary, null, 2));
  }
  console.log(`MEASURE | playable ${summary.playableMs}ms | last ${summary.lastResourceMs}ms | errors ${summary.pageErrors}`);
  console.log(
    `CACHE COST | reqs ${summary.reqs} | bytes ${summary.bytes} | cacheable ${summary.cacheable} | save-req ${summary.saveReq} | save-bytes ${summary.saveBytes} | configurable ${summary.configurable}`
  );
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
