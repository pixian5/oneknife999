#!/usr/bin/env node
// 公网复测一键脚本：3 轮 warmup 丢弃 + 5 轮采样。
// 只访问传入的 URL，不部署、不改线上；--dry 只打印将访问的 URL。
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = "tools/public-recheck.mjs";
const SECOND_GATE = resolve(ROOT, "tools/second-gate.mjs");
const DEFAULT_JSON = resolve(ROOT, "dist/measure/public-recheck.json");
const BASELINE_MS = 2948;
const ALERT_PCT = 10;
const WARMUP = 3;
const SAMPLES = 5;

const args = process.argv.slice(2);
const readArg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const hasFlag = (name) => args.includes(name);
const url = readArg("--url");
const dry = hasFlag("--dry");
const jsonPath = resolve(readArg("--json") || DEFAULT_JSON);

if (hasFlag("--help") || hasFlag("-h")) {
  console.log(`用法：node ${SCRIPT} --url <公网URL> [--dry] [--json PATH]
  3 轮 warmup 丢弃 + 5 轮采样；total 中位或最差 > ${BASELINE_MS}ms × ${1 + ALERT_PCT / 100} 时输出 ALERT 并退出 2。
  --dry 只打印将访问的 URL，不发请求。`);
  process.exit(0);
}
if (!url) {
  console.error(`缺少 --url；用法：node ${SCRIPT} --url <公网URL> [--dry]`);
  process.exit(1);
}

const probeUrls = Array.from({ length: WARMUP + SAMPLES }, (_, i) => {
  const u = new URL(url);
  u.searchParams.set("publicrecheck", `${Date.now()}-${i + 1}`);
  return u.toString();
});

if (dry) {
  console.log(`DRY | ${probeUrls.length} visits | ${WARMUP} warmup + ${SAMPLES} samples | no request sent`);
  for (const u of probeUrls) console.log(`DRY GET ${u}`);
  console.log(`PUBLIC READY | script ${SCRIPT} | rounds ${SAMPLES} | baseline ${BASELINE_MS} | alert ${ALERT_PCT}% | dry y`);
  process.exit(0);
}

if (!existsSync(SECOND_GATE)) {
  console.error(`缺少 ${SECOND_GATE}`);
  process.exit(1);
}
mkdirSync(dirname(jsonPath), { recursive: true });

// second-gate 自己起浏览器并逐轮新开 context；这里一次跑 8 轮，前 3 轮只用于暖边缘/丢弃。
const result = spawnSync(
  process.execPath,
  [SECOND_GATE, "--url", url, "--rounds", String(WARMUP + SAMPLES), "--no-throttle", "--json", jsonPath],
  { cwd: ROOT, stdio: "inherit" }
);
if (result.status !== 0) {
  console.error(`second-gate 失败，退出码 ${result.status}`);
  process.exit(result.status || 1);
}
if (!existsSync(jsonPath)) {
  console.error(`缺少报告 ${jsonPath}`);
  process.exit(1);
}

const report = JSON.parse(readFileSync(jsonPath, "utf8"));
const samples = (report.rounds || []).slice(WARMUP).filter((r) => r.moved && r.totalMs !== null);
if (samples.length < SAMPLES) {
  console.error(`有效采样不足：${samples.length}/${SAMPLES}；不输出结论`);
  process.exit(1);
}

const median = (values) => {
  const list = values.map(Number).sort((a, b) => a - b);
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
};
const round = (n) => Math.round(Number(n) || 0);
const stats = (key) => {
  const values = samples.map((r) => r[key]).filter((n) => n !== null && Number.isFinite(Number(n)));
  return { median: round(median(values)), worst: round(Math.max(...values)), n: values.length };
};

const click = stats("clickLoadMs");
const first = stats("menuAt");
const load = stats("loadPlayMs");
const total = stats("totalMs");
const alertAt = round(BASELINE_MS * (1 + ALERT_PCT / 100));
const alert = total.median > alertAt || total.worst > alertAt;

console.log(`PUBLIC RECHECK | ${url}`);
console.log(`warmup ${WARMUP} discarded | samples ${samples.length} | baseline ${BASELINE_MS}ms | alert > ${alertAt}ms (+${ALERT_PCT}%)`);
console.log("metric          median    worst");
console.log(`click-load      ${String(click.median).padStart(6)}    ${String(click.worst).padStart(6)}`);
console.log(`first-screen    ${String(first.median).padStart(6)}    ${String(first.worst).padStart(6)}`);
console.log(`load-play       ${String(load.median).padStart(6)}    ${String(load.worst).padStart(6)}`);
console.log(`total           ${String(total.median).padStart(6)}    ${String(total.worst).padStart(6)}`);
if (alert) {
  console.log(`ALERT | total median ${total.median} / worst ${total.worst} > ${alertAt}ms (baseline ${BASELINE_MS} +${ALERT_PCT}%)`);
}
console.log(`PUBLIC READY | script ${SCRIPT} | rounds ${SAMPLES} | baseline ${BASELINE_MS} | alert ${ALERT_PCT}% | dry n`);
process.exit(alert ? 2 : 0);
