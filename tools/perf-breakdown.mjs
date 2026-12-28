// 帧率分档诊断（0.11.424 配套工具，不进游戏包）：同屏怪物数对帧时间的影响。
//
// 背景：`tests/perf-probe.cjs` 只报一组「主线首张图 5 只怪」的数字，门限 p99 ≤ 4ms 在本机连采 3 段全红
// （p99 24.8ms / 长帧 18），但 avgFps 129 —— 分不清是环境口径问题还是深层高密度真掉帧。
// 本工具按「同屏怪物数」分档采样，给出每一档的 p50/p95/p99 与 20ms+ 长帧，用来判断要不要优化渲染。
//
// 用法：
//   python3 tools/serve_static.py 4174 game &
//   node tools/perf-breakdown.mjs                 # 默认 5 / 9 / 13 / 17 只
//   ONEKNIFE_PERF_COUNTS=5,13 node tools/perf-breakdown.mjs
import { chromium } from "playwright";
import { browserLaunchOptions } from "../tests/browser-options.cjs";

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAMPLE_MS = Number(process.env.ONEKNIFE_PERF_SAMPLE || 5000);
const WARMUP_MS = 1200;
const COUNTS = (process.env.ONEKNIFE_PERF_COUNTS || "5,9,13,17")
  .split(",")
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isFinite(value) && value > 0);

const round2 = (value) => Math.round(value * 100) / 100;

function summarize(frames) {
  const sorted = [...frames].sort((a, b) => a - b);
  const at = (ratio) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * ratio)))];
  const total = frames.reduce((sum, value) => sum + value, 0);
  return {
    frames: frames.length,
    avgFps: round2(frames.length / (total / 1000)),
    p50: round2(at(0.5)),
    p95: round2(at(0.95)),
    p99: round2(at(0.99)),
    worst: round2(sorted.at(-1)),
    over20ms: frames.filter((value) => value > 20).length,
    over33ms: frames.filter((value) => value > 33).length
  };
}

// 把同屏活怪数量调到 target：不够就克隆场上已有普通怪（复制位置、血量配置），多了就让多余的怪下场。
// 只动 state.entities，不改任何游戏规则常量 —— 这里的目的是压渲染负载，不是复现某种战斗设计。
async function setMobCount(page, target) {
  return page.evaluate((count) => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    const alive = st.entities.filter((entity) => entity.alive && !entity.npc && !entity.friendly);
    const template = alive[0] || st.entities.find((entity) => !entity.npc);
    if (!template) return { alive: 0, requested: count };
    let extra = 0;
    while (alive.length + extra < count) {
      const clone = JSON.parse(JSON.stringify(template));
      clone.id = `${template.id}-perf-${extra}`;
      clone.x = template.x + ((extra % 4) - 1.5) * 48;
      clone.y = template.y + (Math.floor(extra / 4) - 1.5) * 48;
      clone.alive = true;
      clone.hp = clone.maxHp;
      st.entities.push(clone);
      extra += 1;
    }
    const aliveNow = st.entities.filter((entity) => entity.alive && !entity.npc && !entity.friendly);
    // 多了就从尾部下线（保留原场上的怪，避免把目标/仇恨打乱）。
    for (let index = aliveNow.length - 1; index >= count; index -= 1) aliveNow[index].alive = false;
    api.testApi.renderAll();
    return { alive: st.entities.filter((entity) => entity.alive && !entity.npc && !entity.friendly).length, requested: count };
  }, target);
}

async function sampleAt(page, count) {
  const before = await setMobCount(page, count);
  await page.evaluate(() => {
    window.__PERF__ = { frames: [], running: true };
    let last = performance.now();
    const loop = (timestamp) => {
      window.__PERF__.frames.push(timestamp - last);
      last = timestamp;
      if (window.__PERF__.running) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const keys = ["d", "w", "a", "s"];
  const endAt = Date.now() + SAMPLE_MS;
  let step = 0;
  while (Date.now() < endAt) {
    const key = keys[step % keys.length];
    await page.keyboard.down(key);
    await page.keyboard.press("x");
    await page.waitForTimeout(500);
    await page.keyboard.up(key);
    step += 1;
  }
  const frames = await page.evaluate(() => {
    window.__PERF__.running = false;
    return window.__PERF__.frames.slice(2);
  });
  return { requested: count, entities: before.alive, steps: step, ...summarize(frames) };
}

(async () => {
  const browser = await chromium.launch({ ...browserLaunchOptions(), args: ["--disable-frame-rate-limit", "--disable-gpu-vsync"] });
  const rows = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(1200);
    // 预热：让首绘、素材解码与 JIT 的尖刺落在正式采样之外。
    await page.waitForTimeout(WARMUP_MS);
    for (const count of COUNTS) rows.push(await sampleAt(page, count));
    process.stdout.write(`PERF BREAKDOWN ${JSON.stringify({ url: BASE_URL, sampleMs: SAMPLE_MS, rows, errors })}\n`);
    for (const row of rows)
      process.stdout.write(
        `  同屏 ${String(row.entities).padStart(2)} 只 · avg ${row.avgFps}fps · p50 ${row.p50}ms · p95 ${row.p95}ms · p99 ${row.p99}ms · worst ${row.worst}ms · 20ms+ ${row.over20ms} / 33ms+ ${row.over33ms}\n`
      );
    if (errors.length) process.stdout.write(`  pageerror: ${errors.slice(0, 3).join(" / ")}\n`);
    await context.close();
  } finally {
    await browser.close();
  }
})();
