#!/usr/bin/env node
// 第二道门测量：从玩家点职业卡（“开始”）到真实键盘输入生效。
// 口径：
// - 菜单一出现就点击，不等待 load 事件，模拟玩家在首屏 2948ms 后立刻开始。
// - click-load：点击 → 场景可见（职业遮罩隐藏、画布有尺寸、UI 不再 pending/revealing）。
// - load-play：场景可见 → 第一次 KeyD 真正让角色坐标变化。
// - total：点击 → 第一次可操作；用 localStorage 存档坐标验证，不靠画布出现推断。
// 用法：node tools/second-gate.mjs --url https://127.0.0.1:PORT/ --rounds 3
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createSecureServer } from "node:http2";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const KEY = "/tmp/oneknife-second-gate-key.pem";
const CERT = "/tmp/oneknife-second-gate-cert.pem";
const SAVE_KEY = "oneknife999-prototype-save-v4";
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
    root: resolve(ROOT, "game"),
    url: "",
    rounds: 3,
    timeoutMs: 90000,
    firstGateMs: 2948,
    clickDelayMs: 0,
    throttle: true,
    encoding: "auto",
    json: "dist/measure/second-gate.json"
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
      console.log(`用法：node tools/second-gate.mjs [选项]
  --root PATH        本地 game 目录，默认 ./game；给了 --url 时忽略
  --url URL          直接测已有服务；不传则起本地 HTTP/2
  --rounds N         轮数，默认 3
  --timeout-ms N     单轮超时，默认 90000
  --first-gate-ms N  首屏基线，默认 2948
  --click-delay-ms N 菜单出现后延迟 N ms 再点，默认 0（最早点击）
  --encoding MODE    本地静态服务编码：auto（br 优先，gzip 兜底）/ br / gzip / identity，默认 auto
  --no-throttle      不在 CDP 里加 4G 假网；测公网时必须加
  --json PATH        报告路径，默认 dist/measure/second-gate.json`);
      process.exit(0);
    }
    if (a === "--root") args.root = resolve(take());
    else if (a === "--url") args.url = take();
    else if (a === "--rounds") args.rounds = Number(take());
    else if (a === "--timeout-ms") args.timeoutMs = Number(take());
    else if (a === "--first-gate-ms") args.firstGateMs = Number(take());
    else if (a === "--click-delay-ms") args.clickDelayMs = Number(take());
    else if (a === "--encoding") args.encoding = take();
    else if (a === "--no-throttle") args.throttle = false;
    else if (a === "--json") args.json = take();
    else throw new Error(`未知参数：${a}`);
  }
  if (!Number.isInteger(args.rounds) || args.rounds < 1) throw new Error("--rounds 必须是正整数");
  if (!["auto", "br", "gzip", "identity"].includes(args.encoding)) throw new Error("--encoding 只支持 auto/br/gzip/identity");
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

function startServer(root, encodingMode) {
  if (!existsSync(resolve(root, "index.html"))) throw new Error(`缺少 ${root}/index.html`);
  const server = createSecureServer({ key: readFileSync(KEY), cert: readFileSync(CERT), allowHTTP1: false });
  const encodingLog = [];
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
      // 默认 auto：浏览器要 br 且侧车存在就回 br，否则 gzip，再否则 identity。
      // 这是为了贴近线上宿主；显式 --encoding identity 可复现旧的未压缩口径。
      const accept = String(headers["accept-encoding"] || "");
      let bodyFile = file;
      let encoding = "identity";
      if (encodingMode !== "identity") {
        const wantBr = encodingMode === "br" || (encodingMode === "auto" && /\bbr\b/i.test(accept));
        const wantGzip = encodingMode === "gzip" || (encodingMode === "auto" && /\bgzip\b/i.test(accept));
        if (wantBr && existsSync(`${file}.br`)) {
          bodyFile = `${file}.br`;
          encoding = "br";
        } else if (wantGzip && existsSync(`${file}.gz`)) {
          bodyFile = `${file}.gz`;
          encoding = "gzip";
        }
      }
      const body = readFileSync(bodyFile);
      const responseHeaders = {
        ":status": 200,
        "content-type": MIME[extname(file)] || "application/octet-stream",
        "cache-control": "no-store",
        "content-length": body.length,
        vary: "Accept-Encoding"
      };
      if (encoding !== "identity") responseHeaders["content-encoding"] = encoding;
      encodingLog.push({ path: rel, encoding, bytes: body.length });
      stream.respond(responseHeaders);
      stream.end(body);
    } catch {
      stream.respond({ ":status": 404 });
      stream.end();
    }
  });
  return new Promise((resolvePromise) => {
    server.listen(0, "127.0.0.1", () => resolvePromise({ server, port: server.address().port, encodingLog }));
  });
}

const round = (n) => Math.round(Number(n) || 0);
const median = (values) => {
  const list = values.map(Number).sort((a, b) => a - b);
  if (!list.length) return 0;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
};

async function measureRound(browser, url, timeout, clickDelayMs, throttle) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: true,
    serviceWorkers: "block"
  });
  const page = await context.newPage();
  // 记录主包与 CSS 的真实 HTTP 状态和 TTFB；CSS 内联时列表为空，由上层显示 inline。
  const httpStatuses = [];
  page.on("response", (response) => {
    try {
      const pathname = new URL(response.url()).pathname;
      if (!pathname.endsWith("/main.js") && !pathname.endsWith(".css")) return;
      const timing = response.request().timing();
      const ttfb = timing && Number.isFinite(timing.responseStart) ? Math.max(0, round(timing.responseStart - timing.requestStart)) : null;
      httpStatuses.push({ name: pathname.split("/").pop(), status: response.status(), ttfb });
    } catch {
      // 失败请求/已销毁页面不阻断测量。
    }
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  if (throttle) {
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 400,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
      connectionType: "cellular4g"
    });
  }
  try {
    // 只等导航提交，菜单 DOM 一出现就点击；不能等 load，否则 main.js 已经加载完，
    // 测出来的“第二道门”会偏小。
    await page.goto(url, { waitUntil: "commit", timeout });
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        // readyState 至少 interactive：内联脚本已挂好 pickClass 监听，但 module 脚本
        // 还可以在 4G 下载中；这样既不会点空，也不会等到 main.js 完成才点。
        return (
          document.readyState !== "loading" &&
          modal &&
          !modal.classList.contains("hidden") &&
          document.querySelector("#classOptions .class-option")
        );
      },
      null,
      { timeout, polling: 16 }
    );
    // 菜单真正可见的时刻；与 clickAt 分开，避免把“玩家点击时刻”误当菜单时刻。
    const menuVisibleAt = await page.evaluate(() => performance.now());
    if (clickDelayMs > 0) {
      // 模拟“首屏 2948ms 已过，玩家此刻才点开始”：等页面时间到点再点。
      await page.waitForFunction((target) => performance.now() >= target, clickDelayMs, { timeout, polling: 16 });
    }
    const clickAt = await page.evaluate(() => {
      const now = performance.now();
      if (typeof performance !== "undefined" && performance.mark) performance.mark("probe:second-click");
      document.querySelector('#classOptions [data-class="warrior"]')?.click();
      return now;
    });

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
      null,
      { timeout, polling: 16 }
    );
    const sceneAt = await page.evaluate(() => performance.now());
    const marks = await page.evaluate(() => Object.fromEntries(performance.getEntriesByType("mark").map((e) => [e.name, e.startTime])));
    const net = await page.evaluate(() => ({
      navigation: performance.getEntriesByType("navigation")[0]
        ? {
            requestStart: performance.getEntriesByType("navigation")[0].requestStart,
            responseStart: performance.getEntriesByType("navigation")[0].responseStart
          }
        : null,
      resources: performance.getEntriesByType("resource").map((e) => ({
        name: e.name.split("/").pop(),
        start: e.startTime,
        responseStart: e.responseStart,
        end: e.responseEnd,
        transferSize: e.transferSize,
        encodedBodySize: e.encodedBodySize
      })),
      paints: performance.getEntriesByType("paint").map((e) => ({ name: e.name, start: e.startTime }))
    }));
    const mainEntry = net.resources.find((r) => r.name === "main.js");
    const vendorEntry = net.resources.find((r) => r.name === "vendor.js");
    const docTtfbMs = net.navigation ? round(Math.max(0, net.navigation.responseStart - net.navigation.requestStart)) : null;
    const mainHttp = httpStatuses.find((item) => item.name === "main.js") || null;
    const cssStatuses = httpStatuses.filter((item) => item.name.endsWith(".css"));
    const menuAt = round(menuVisibleAt);
    const fcp = net.paints.find((p) => p.name === "first-contentful-paint") || net.paints[0];
    // 0.10.66 观测：主包从请求到首字节/下载完/执行完，以及 5 个 critical 与主包的重叠。
    const criticalEntries = net.resources.filter(
      (r) => /^(warrior|mage|taoist)-/.test(r.name) || r.name === "render.js" || /^monster-data-/.test(r.name)
    );
    const mainStart = mainEntry ? mainEntry.start : 0;
    const mainEnd = mainEntry ? mainEntry.end : 0;
    const overlapIntervals = criticalEntries
      .map((r) => [Math.max(mainStart, r.start), Math.min(mainEnd, r.end)])
      .filter(([a, b]) => b > a)
      .sort((a, b) => a[0] - b[0]);
    let criticalOverlapMs = 0;
    let cursor = null;
    for (const [a, b] of overlapIntervals) {
      if (cursor === null) cursor = [a, b];
      else if (a <= cursor[1]) cursor[1] = Math.max(cursor[1], b);
      else {
        criticalOverlapMs += cursor[1] - cursor[0];
        cursor = [a, b];
      }
    }
    if (cursor) criticalOverlapMs += cursor[1] - cursor[0];
    const criticalBytes = criticalEntries.reduce((sum, r) => sum + (r.transferSize || r.encodedBodySize || 0), 0);
    const mainBytes = mainEntry ? mainEntry.transferSize || mainEntry.encodedBodySize || 0 : 0;
    const criticalByteSharePct = mainBytes + criticalBytes > 0 ? (criticalBytes / (mainBytes + criticalBytes)) * 100 : 0;
    const mainExecStartAt = marks["boot:main-body"] ?? marks["boot:first-js"] ?? null;
    const mainExecDoneAt = marks["boot:state-ready"] ?? marks["boot:save-ready"] ?? null;
    const criticalTimeline = criticalEntries.map((r) => ({
      name: r.name,
      start: round(r.start),
      responseStart: round(r.responseStart),
      end: round(r.end),
      bytes: r.transferSize || r.encodedBodySize || 0
    }));

    let playableAt = null;
    let moved = false;
    let attempts = 0;
    let saveBefore = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
    for (let i = 0; i < 4 && !moved; i += 1) {
      attempts = i + 1;
      const before = JSON.parse(saveBefore || "{}");
      const keyAt = await page.evaluate(() => performance.now());
      await page.keyboard.down("KeyD");
      await page.waitForTimeout(320);
      await page.keyboard.up("KeyD");
      await page.waitForTimeout(60);
      await page.evaluate(() => document.querySelector("#saveBtn")?.click());
      await page.waitForTimeout(100);
      const saveAfter = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
      const after = JSON.parse(saveAfter || "{}");
      if (before.player && after.player) {
        const distance = Math.hypot(Number(after.player.x) - Number(before.player.x), Number(after.player.y) - Number(before.player.y));
        if (distance > 5) {
          moved = true;
          playableAt = keyAt;
        }
      }
      saveBefore = saveAfter;
    }

    const clickLoadMs = Math.max(0, round(sceneAt - clickAt));
    const loadPlayMs = playableAt === null ? null : Math.max(0, round(playableAt - sceneAt));
    const totalMs = playableAt === null ? null : Math.max(0, round(playableAt - clickAt));
    return {
      clickAt: round(clickAt),
      menuAt,
      sceneAt: round(sceneAt),
      playableAt: playableAt === null ? null : round(playableAt),
      clickLoadMs,
      loadPlayMs,
      totalMs,
      moved,
      attempts,
      marks: Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, round(v)])),
      mainRequestAt: mainEntry ? round(mainEntry.start) : null,
      mainResponseStartAt: mainEntry ? round(mainEntry.responseStart) : null,
      mainResponseEndAt: mainEntry ? round(mainEntry.end) : null,
      mainTtfbMs: mainEntry ? round(mainEntry.responseStart - mainEntry.start) : null,
      mainDownloadMs: mainEntry ? round(mainEntry.end - mainEntry.start) : null,
      mainExecStartAt: mainExecStartAt === null ? null : round(mainExecStartAt),
      mainExecDoneAt: mainExecDoneAt === null ? null : round(mainExecDoneAt),
      vendorRequestAt: vendorEntry ? round(vendorEntry.start) : null,
      fcpMs: fcp ? round(fcp.start) : null,
      docTtfbMs,
      mainStatus: mainHttp ? mainHttp.status : null,
      mainHttpTtfbMs: mainHttp ? mainHttp.ttfb : null,
      cssStatuses,
      mainBeforeMenuMs: mainEntry ? round(menuAt - mainEntry.start) : null,
      criticalOverlapMs,
      criticalBytes,
      mainBytes,
      criticalByteSharePct: Math.round(criticalByteSharePct * 10) / 10,
      criticalTimeline
    };
  } finally {
    await context.close();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let server = null;
  let url = args.url;
  if (!url) {
    ensureCert();
    server = await startServer(args.root, args.encoding);
    url = `https://127.0.0.1:${server.port}/`;
  }
  const browser = await chromium.launch({
    headless: true,
    executablePath: executablePath(),
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
  });
  const report = {
    generatedAt: new Date().toISOString(),
    url,
    network: args.throttle ? { latencyMs: 400, downloadMbps: 1.6, uploadMbps: 0.75 } : "real",
    firstGateMs: args.firstGateMs,
    clickDelayMs: args.clickDelayMs,
    encodingMode: args.encoding,
    encodingLog: [],
    rounds: []
  };
  try {
    for (let i = 1; i <= args.rounds; i += 1) {
      const data = await measureRound(browser, `${url}?secondgate=${Date.now()}-${i}`, args.timeoutMs, args.clickDelayMs, args.throttle);
      report.rounds.push(data);
      console.log(
        `[round ${i}] menu=${data.menuAt} main-req=${data.mainRequestAt} click-load=${data.clickLoadMs} load-play=${data.loadPlayMs} total=${data.totalMs} moved=${data.moved ? "y" : "n"} attempts=${data.attempts}`
      );
    }
  } finally {
    await browser.close();
    if (server) {
      report.encodingLog = server.encodingLog;
      server.server.close();
    }
  }

  const ok = report.rounds.filter((r) => r.moved && r.totalMs !== null);
  if (!ok.length) throw new Error("没有任何一轮确认输入生效");
  const clickLoad = round(median(ok.map((r) => r.clickLoadMs)));
  const loadPlay = round(median(ok.map((r) => r.loadPlayMs)));
  const total = round(median(ok.map((r) => r.totalMs)));
  const worstTotal = Math.max(...ok.map((r) => r.totalMs));
  const worst = worstTotal / args.firstGateMs;
  const encodings = [...new Set(report.encodingLog.filter((x) => x.path.endsWith("/main.js")).map((x) => x.encoding))];
  report.result = {
    clickLoadMs: clickLoad,
    encoding: encodings.join("/") || (args.url ? "external" : "identity"),
    loadPlayMs: loadPlay,
    totalMs: total,
    worstRatio: worst,
    roundsUsed: ok.length,
    menuAt: round(median(ok.map((r) => r.menuAt))),
    mainRequestAt: round(median(ok.map((r) => r.mainRequestAt).filter((n) => n !== null))),
    mainResponseStartAt: round(median(ok.map((r) => r.mainResponseStartAt).filter((n) => n !== null))),
    mainResponseEndAt: round(median(ok.map((r) => r.mainResponseEndAt).filter((n) => n !== null))),
    mainTtfbMs: round(median(ok.map((r) => r.mainTtfbMs).filter((n) => n !== null))),
    mainDownloadMs: round(median(ok.map((r) => r.mainDownloadMs).filter((n) => n !== null))),
    mainExecStartAt: round(median(ok.map((r) => r.mainExecStartAt).filter((n) => n !== null))),
    mainExecDoneAt: round(median(ok.map((r) => r.mainExecDoneAt).filter((n) => n !== null))),
    criticalOverlapMs: round(median(ok.map((r) => r.criticalOverlapMs))),
    criticalBytes: round(median(ok.map((r) => r.criticalBytes))),
    mainBytes: round(median(ok.map((r) => r.mainBytes))),
    criticalByteSharePct: Math.round(median(ok.map((r) => r.criticalByteSharePct)) * 10) / 10,
    fcpMs: round(median(ok.map((r) => r.fcpMs).filter((n) => n !== null)))
  };
  const out = resolve(ROOT, args.json);
  mkdirSync(resolve(out, ".."), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`json: ${out}`);
  console.log(`SECOND GATE | click-load ${clickLoad} | load-play ${loadPlay} | total ${total} | worst ${worst.toFixed(2)}x`);
  if (worstTotal > 3000) {
    const bottleneck = clickLoad >= loadPlay ? "resource-load" : "init/render";
    const advice =
      bottleneck === "resource-load"
        ? "把点击后的首包/职业/绘制链继续前移到菜单可见前，或让已下载的 pendingClass 先开局再补渲染"
        : "把 loadMap/首帧初始化拆到可操作之后，先放行输入再补场景细节";
    console.log(`BOTTLENECK | ${bottleneck} | worst-total ${worstTotal}ms | ${advice}`);
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
