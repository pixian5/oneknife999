#!/usr/bin/env node
// 0.10.52 首屏 7 请求字节预算：实测 / 门限 / 余量三值；超限时列出相对基线上涨的文件。
// 口径固定为 7 个 .br 侧车之和，不含 render-hud-panels（面板懒 chunk）。
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const GAME = resolve(ROOT, "game");
const CONFIG = JSON.parse(readFileSync(resolve(ROOT, "tools/boot-budget.json"), "utf8"));

const exactSpecs = [
  { key: "main", file: "main.js.br" },
  { key: "vendor", file: "vendor.js.br" },
  { key: "start-map", file: "chunks/start-map.js.br" },
  { key: "render", file: "chunks/render.js.br" }
];
const globSpecs = [
  { key: "warrior", dir: "chunks", re: /^warrior-.*\.js\.br$/ },
  { key: "monster-data", dir: "chunks", re: /^monster-data-.*\.js\.br$/ },
  { key: "render-hud", dir: "chunks", re: /^render-hud-(?!panels).+\.js\.br$/ }
];

function sizeOf(rel) {
  return statSync(resolve(GAME, rel)).size;
}

function resolveGlob(spec) {
  const dir = resolve(GAME, spec.dir);
  const matches = readdirSync(dir).filter((name) => spec.re.test(name));
  if (matches.length !== 1) {
    throw new Error(`${spec.key} 匹配到 ${matches.length} 个文件，期望 1 个：${matches.join(", ") || "无"}`);
  }
  return `${spec.dir}/${matches[0]}`;
}

const files = [];
for (const spec of exactSpecs) files.push({ ...spec, size: sizeOf(spec.file) });
for (const spec of globSpecs) {
  const file = resolveGlob(spec);
  files.push({ key: spec.key, file, size: sizeOf(file) });
}

const baselineSum = Object.values(CONFIG.baselineFiles).reduce((sum, value) => sum + value, 0);
if (baselineSum !== CONFIG.baselineBytes) {
  throw new Error(`boot-budget.json 基线不一致：分项 ${baselineSum}B != 合计 ${CONFIG.baselineBytes}B`);
}
for (const file of files) {
  file.label = file.file.split("/").pop();
  file.baseline = CONFIG.baselineFiles[file.key];
  if (typeof file.baseline !== "number") throw new Error(`boot-budget.json 缺少基线：${file.key}`);
  file.delta = file.size - file.baseline;
}

let limit = CONFIG.limitBytes;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--limit") {
    limit = Number(args[i + 1]);
    i += 1;
  } else if (arg.startsWith("--limit=")) {
    limit = Number(arg.slice("--limit=".length));
  }
}
if (!Number.isFinite(limit) || limit <= 0) throw new Error("--limit 必须是正数");

const total = files.reduce((sum, file) => sum + file.size, 0);
const margin = limit - total;
const marginText = margin >= 0 ? `${margin}B` : `-${Math.abs(margin)}B`;
const panelPath = resolve(GAME, CONFIG.excluded.replace(/\.js$/, ".js.br"));
let panelText = "";
try {
  panelText = `，当前 ${statSync(panelPath).size}B`;
} catch {}
console.log(`[boot-budget] 实测 ${total}B / 门限 ${limit}B / 余量 ${marginText}`);
console.log(`[boot-budget] 口径：${CONFIG.requestCount} 请求 .br 合计；不含 ${CONFIG.excluded}${panelText}`);

if (total > limit) {
  console.error(`[boot-budget] FAIL：超出 ${total - limit}B`);
  const grown = files.filter((file) => file.delta > 0);
  if (grown.length > 0) {
    console.error("[boot-budget] 相对基线上涨的文件：");
    for (const file of grown) {
      console.error(`  ${file.key} ${file.label} ${file.size}B（+${file.delta}B，基线 ${file.baseline}B）`);
    }
  } else {
    console.error(`[boot-budget] 相对基线无文件上涨；门限低于当前基线 ${total - limit}B`);
  }
  process.exit(1);
}

console.log("[boot-budget] PASS");
