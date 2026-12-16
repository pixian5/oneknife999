// HF 分阶段冷启动探针：每段独立超时，失败时输出卡住的阶段与三包请求状态。
// 用法：PLAYWRIGHT_BROWSERS_PATH=... node tools/hf-staged-smoke.cjs
const fs = require('fs');
const { chromium } = require('playwright');

const URL = process.env.HF_URL || 'https://xbzsb-oneknife999.static.hf.space/';
const RUNS = Number(process.env.RUNS || 10);
const GAP_MS = Math.max(5000, Number(process.env.GAP_MS || 5000));
const OUT = process.env.OUT || '/tmp/hf-staged-10.json';
const PER_RUN = process.env.PER_RUN || '/tmp/hf-staged-run';
const VIEWPORT = { width: 1440, height: 900 };
const THREE_PATHS = ['/main.js', '/vendor.js', '/chunks/start-map.js'];
const CANVAS_TOTAL_MS = 30000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pathOf(url) {
  try { return new URL(url).pathname; } catch { return null; }
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timeout ${ms}ms`)), ms);
    }),
  ]);
}

async function safeEval(page, fn, timeout = 2000) {
  try {
    return await withTimeout(page.evaluate(fn), timeout, 'evaluate');
  } catch {
    return null;
  }
}

async function closeQuietly(browser) {
  if (!browser) return;
  try { await withTimeout(browser.close(), 3000, 'browser.close'); } catch {}
}

async function snapshot(page, reqMap, navStarted) {
  const perf = await safeEval(page, () => {
    const resources = performance.getEntriesByType('resource')
      .filter((r) => /\.js(\?|$)/.test(r.name))
      .map((r) => ({
        path: new URL(r.name).pathname,
        start: Math.round(r.startTime * 10) / 10,
        requestStart: Math.round(r.requestStart * 10) / 10,
        queue: Math.round((r.requestStart - r.startTime) * 10) / 10,
        ttfb: Math.round((r.responseStart - r.startTime) * 10) / 10,
        download: Math.round((r.responseEnd - r.responseStart) * 10) / 10,
        duration: Math.round(r.duration * 10) / 10,
        transferSize: r.transferSize,
        encodedBodySize: r.encodedBodySize,
        decodedBodySize: r.decodedBodySize,
        responseStatus: r.responseStatus,
      }));
    return {
      marks: Object.fromEntries(performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime * 10) / 10])),
      resources,
      ready: document.readyState,
      title: document.title,
      bodyClass: document.body?.className || '',
      className: document.querySelector('#className')?.textContent?.trim() || '',
      canvas: (() => {
        const c = document.querySelector('#gameCanvas');
        const r = c?.getBoundingClientRect();
        return c ? { width: c.width, height: c.height, cssW: Math.round(r.width), cssH: Math.round(r.height) } : null;
      })(),
    };
  }, 2500);

  const byPath = Object.fromEntries((perf?.resources || []).map((r) => [r.path, r]));
  const three = THREE_PATHS.map((path) => {
    const p = byPath[path] || {};
    const e = reqMap.get(path) || {};
    const startedAt = e.startedAt ?? p.start ?? null;
    return {
      path,
      status: e.status ?? p.responseStatus ?? null,
      aborted: /err_aborted|aborted/i.test(String(e.failure || '')),
      failed: Boolean(e.failure),
      failure: e.failure || null,
      startedAtMs: startedAt,
      startTimeMs: p.start ?? null,
      requestStartMs: p.requestStart ?? null,
      queueMs: p.queue ?? null,
      responseAtMs: e.responseAt ?? (p.start != null && p.ttfb != null ? Math.round((p.start + p.ttfb) * 10) / 10 : null),
      responseEndMs: p.start != null && p.duration != null ? Math.round((p.start + p.duration) * 10) / 10 : null,
      durationMs: p.duration ?? (startedAt != null ? Date.now() - navStarted - startedAt : null),
      ttfbMs: p.ttfb ?? null,
      downloadMs: p.download ?? null,
      encodedBodySize: p.encodedBodySize ?? null,
      decodedBodySize: p.decodedBodySize ?? null,
      transferSize: p.transferSize ?? null,
    };
  });
  return { perf, three };
}

async function oneRun(run) {
  const runStart = Date.now();
  let browser;
  let page;
  const pageErrors = [];
  const consoleErrors = [];
  const badResponses = [];
  const reqMap = new Map();
  const stages = [];
  let navStarted = 0;
  let stage = 'navigation';
  let stageStart = 0;
  let currentDetail = '';
  const substages = [];
  let canvasDeadline = 0;
  let substage = '';
  let canvasSizeAtMs = null;
  let firstFrameAtMs = null;

  // canvas 段内的子阶段：每次只消耗剩余的总预算，避免子等待叠加超过 30s。
  async function runCanvasSubstage(name, action, maxMs = CANVAS_TOTAL_MS) {
    const remaining = canvasDeadline - Date.now();
    if (remaining <= 0) {
      const err = new Error(`canvas ${name} timeout: total ${CANVAS_TOTAL_MS}ms exhausted`);
      const at = navStarted ? Date.now() - navStarted : 0;
      substages.push({ stage: name, ms: 0, atMs: at, endAtMs: at, error: String(err) });
      substage = name;
      throw err;
    }
    const budget = Math.max(1, Math.min(maxMs, remaining));
    substage = name;
    const start = Date.now();
    currentDetail = `${name} (budget=${budget}ms)`;
    try {
      await withTimeout(action(budget), budget + 50, `canvas ${name}`);
      const end = Date.now();
      substages.push({
        stage: name,
        ms: end - start,
        atMs: start - navStarted,
        endAtMs: end - navStarted,
      });
    } catch (e) {
      const end = Date.now();
      substages.push({
        stage: name,
        ms: end - start,
        atMs: start - navStarted,
        endAtMs: end - navStarted,
        error: String(e),
      });
      throw e;
    }
  }

  try {
    browser = await chromium.launch({ headless: true, args: ['--no-proxy-server'] });
    const context = await browser.newContext({ viewport: VIEWPORT, serviceWorkers: 'block' });
    page = await context.newPage();
    page.on('pageerror', (e) => { if (pageErrors.length < 50) pageErrors.push(String(e)); });
    page.on('console', (m) => { if (m.type() === 'error' && consoleErrors.length < 50) consoleErrors.push(m.text()); });
    page.on('response', (r) => {
      if (r.status() >= 400 && badResponses.length < 50) badResponses.push({ status: r.status(), url: r.url() });
      const path = pathOf(r.url());
      const e = reqMap.get(path);
      if (e) { e.status = r.status(); e.responseAt = Date.now() - navStarted; }
    });
    page.on('request', (req) => {
      const path = pathOf(req.url());
      if (!THREE_PATHS.includes(path)) return;
      reqMap.set(path, { path, startedAt: Date.now() - navStarted, status: null, responseAt: null, failure: null, url: req.url() });
    });
    page.on('requestfailed', (req) => {
      const path = pathOf(req.url());
      const e = reqMap.get(path);
      if (e) e.failure = req.failure()?.errorText || 'requestfailed';
    });

    navStarted = Date.now();
    stageStart = navStarted;
    stage = 'navigation';
    currentDetail = 'waitUntil=domcontentloaded';
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 15000 });
    stages.push({ stage, ms: Date.now() - stageStart });

    stage = 'title';
    stageStart = Date.now();
    currentDetail = '.brand-lockup visible + document.title';
    await page.waitForFunction(
      () => Boolean(document.title?.trim()) && (() => { const b = document.querySelector('.brand-lockup'); return b && b.offsetWidth > 0 && b.offsetHeight > 0; })(),
      null,
      { timeout: 8000 },
    );
    stages.push({ stage, ms: Date.now() - stageStart });

    stage = 'cards';
    stageStart = Date.now();
    currentDetail = '#classOptions .class-option === 3 且可见';
    await page.waitForFunction(
      () => {
        const cards = [...document.querySelectorAll('#classOptions .class-option')];
        return cards.length === 3 && cards.every((c) => c.offsetWidth > 0 && c.offsetHeight > 0);
      },
      null,
      { timeout: 12000 },
    );
    stages.push({ stage, ms: Date.now() - stageStart });

    stage = 'canvas';
    stageStart = Date.now();
    canvasDeadline = stageStart + CANVAS_TOTAL_MS;

    await runCanvasSubstage('canvas:role', (budget) => page.waitForFunction(
      () => {
        const b = document.querySelector('[data-class="warrior"]');
        return Boolean(b && b.offsetWidth > 0 && b.offsetHeight > 0);
      },
      null,
      { timeout: budget },
    ), CANVAS_TOTAL_MS);

    await runCanvasSubstage('canvas:bound', (budget) => page.waitForFunction(
      () => document.querySelector('[data-class="warrior"]')?.dataset.bound === '1',
      null,
      { timeout: budget },
    ), CANVAS_TOTAL_MS);

    await runCanvasSubstage('canvas:click', () => page.evaluate(() => {
      const b = document.querySelector('[data-class="warrior"]');
      if (!b) throw new Error('warrior card missing');
      b.click();
    }), 5000);

    await runCanvasSubstage('canvas:modal', (budget) => page.waitForFunction(
      () => document.querySelector('#classModal')?.classList.contains('hidden'),
      null,
      { timeout: budget },
    ), CANVAS_TOTAL_MS);

    // 单独量 HUD 的 className；它可能等 render-hud chunk，不能混进“画布尺寸”。
    await runCanvasSubstage('canvas:className', (budget) => page.waitForFunction(
      () => (document.querySelector('#className')?.textContent || '').includes('战士'),
      null,
      { timeout: budget },
    ), CANVAS_TOTAL_MS);

    await runCanvasSubstage('canvas:size', (budget) => page.waitForFunction(
      () => {
        const c = document.querySelector('#gameCanvas');
        const r = c?.getBoundingClientRect();
        return r && r.width > 500 && r.height > 300;
      },
      null,
      { timeout: budget },
    ), CANVAS_TOTAL_MS);
    canvasSizeAtMs = Date.now() - navStarted;

    // 这里等“尺寸达标后的下一帧”，不是等页面的 boot:first-frame mark；
    // 后者可能早于 HUD/布局完成，另行记录为 firstFrameMarkMs。
    await runCanvasSubstage('canvas:firstFrame', () => page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    ), CANVAS_TOTAL_MS);
    const canvasEnd = Date.now();
    firstFrameAtMs = canvasEnd - navStarted;
    substage = '';
    stages.push({ stage, ms: canvasEnd - stageStart });
    await sleep(600);
    const enteredAtRaw = Date.now() - navStarted;
    const entered = await safeEval(page, () => {
      const c = document.querySelector('#gameCanvas');
      const r = c.getBoundingClientRect();
      return {
        className: document.querySelector('#className')?.textContent?.trim() || '',
        playerName: document.querySelector('#playerName')?.textContent?.trim() || '',
        modalHidden: document.querySelector('#classModal')?.classList.contains('hidden'),
        canvas: { width: c.width, height: c.height, cssW: Math.round(r.width), cssH: Math.round(r.height) },
        map: document.querySelector('.map-header h1')?.textContent?.trim() || '',
        stats: document.querySelector('#statsLine')?.textContent?.trim() || '',
      };
    }, 2000);
    const snap = await snapshot(page, reqMap, navStarted);
    const firstFrameMarkMs = snap.perf?.marks?.['boot:first-frame'] ?? null;
    const firstFrameMs = firstFrameAtMs;
    return {
      run,
      ok: true,
      startedAt: new Date(runStart).toISOString(),
      finishedAt: new Date().toISOString(),
      stages,
      substages,
      failedStage: null,
      failedSubstage: null,
      totalMs: Date.now() - navStarted,
      // 与上一轮可玩口径一致：className 与画布尺寸都就绪；首帧时间另记。
      playableMs: canvasSizeAtMs,
      playableFirstFrameMs: firstFrameMs,
      firstFrameMs,
      firstFrameMarkMs,
      firstFrameDetectedMs: firstFrameAtMs,
      canvasSizeAtMs,
      enteredAtRaw,
      interactive: snap.perf?.marks?.['boot:interactive'] ?? null,
      entered,
      three: snap.three,
      resources: snap.perf?.resources || [],
      marks: snap.perf?.marks || {},
      consoleErrors: consoleErrors.slice(0, 5),
      pageErrors: pageErrors.slice(0, 5),
      consoleErrorCount: consoleErrors.length,
      pageErrorCount: pageErrors.length,
      badResponses,
    };
  } catch (e) {
    const failedStage = stage;
    const stageElapsed = stageStart ? Date.now() - stageStart : null;
    const snap = page ? await snapshot(page, reqMap, navStarted) : { perf: null, three: [] };
    const firstFrameMarkMs = snap.perf?.marks?.['boot:first-frame'] ?? null;
    const firstFrameMs = firstFrameAtMs;
    return {
      run,
      ok: false,
      startedAt: new Date(runStart).toISOString(),
      finishedAt: new Date().toISOString(),
      stages,
      substages,
      failedStage,
      failedSubstage: stage === 'canvas' ? substage : null,
      failedDetail: currentDetail,
      stageElapsedMs: stageElapsed,
      totalMs: navStarted ? Date.now() - navStarted : Date.now() - runStart,
      playableMs: canvasSizeAtMs,
      playableFirstFrameMs: firstFrameMs,
      firstFrameMs,
      firstFrameMarkMs,
      firstFrameDetectedMs: firstFrameAtMs,
      canvasSizeAtMs,
      error: String(e),
      three: snap.three,
      resources: snap.perf?.resources || [],
      marks: snap.perf?.marks || {},
      consoleErrors: consoleErrors.slice(0, 5),
      pageErrors: pageErrors.slice(0, 5),
      consoleErrorCount: consoleErrors.length,
      pageErrorCount: pageErrors.length,
      badResponses,
    };
  } finally {
    await closeQuietly(browser);
  }
}

(async () => {
  const runs = [];
  for (let i = 1; i <= RUNS; i += 1) {
    process.stderr.write(`[hf-staged] run ${i}/${RUNS} start\n`);
    const result = await oneRun(i);
    runs.push(result);
    fs.writeFileSync(`${PER_RUN}${i}.json`, JSON.stringify(result, null, 2));
    const sub = (result.substages || []).map((s) => `${s.stage.replace('canvas:', '')}=${s.ms}`).join('/');
    process.stderr.write(`[hf-staged] run ${i} ${result.ok ? 'OK' : 'FAIL'} stage=${result.failedStage || '-'} sub=${result.failedSubstage || '-'} total=${result.totalMs} playable=${result.playableMs ?? '-'} canvas=[${sub}]\n`);
    if (i < RUNS) await sleep(GAP_MS);
  }
  fs.writeFileSync(OUT, JSON.stringify({ url: URL, at: new Date().toISOString(), runs }, null, 2));
  console.log(JSON.stringify({ url: URL, at: new Date().toISOString(), runs }, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
