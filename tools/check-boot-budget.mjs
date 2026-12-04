#!/usr/bin/env node
// 0.10.52 工具补丁：首屏 7 请求字节预算：实测 / 门限 / 余量三值；超限时列出相对基线上涨的文件。
// 硬约束：首屏结论只能按 7 请求集合的合计算；单文件 delta 只用于定位，不能单独当优化收益。
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { BOOT_REQUEST_COUNT, BOOT_REQUEST_KEYS, resolveBootRequestFiles } from "./boot-request-set.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const GAME = resolve(ROOT, "game");
const CONFIG = JSON.parse(readFileSync(resolve(ROOT, "tools/boot-budget.json"), "utf8"));

if (CONFIG.requestCount !== BOOT_REQUEST_COUNT) {
  throw new Error(`boot-budget.json 请求数 ${CONFIG.requestCount} 与唯一集合 ${BOOT_REQUEST_COUNT} 不一致`);
}
for (const key of BOOT_REQUEST_KEYS) {
  if (typeof CONFIG.baselineFiles?.[key] !== "number") throw new Error(`boot-budget.json 缺少基线：${key}`);
}

// 从唯一集合解析 7 个 .br；缺文件/重复 chunk 会在这里直接抛错，而不是静默少数一个。
const files = resolveBootRequestFiles(GAME);
const baselineSum = BOOT_REQUEST_KEYS.reduce((sum, key) => sum + CONFIG.baselineFiles[key], 0);
if (baselineSum !== CONFIG.baselineBytes) {
  throw new Error(`boot-budget.json 基线不一致：分项 ${baselineSum}B != 合计 ${CONFIG.baselineBytes}B`);
}
for (const file of files) {
  file.label = file.file.split("/").pop();
  file.baseline = CONFIG.baselineFiles[file.key];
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
    console.error("[boot-budget] 相对基线上涨的文件（单文件明细，未计净变化）：");
    for (const file of grown) {
      console.error(`  ${file.key} ${file.label} ${file.size}B（+${file.delta}B，基线 ${file.baseline}B） [未计净变化]`);
    }
  } else {
    console.error(`[boot-budget] 相对基线无文件上涨；门限低于当前基线 ${total - limit}B`);
  }
  process.exit(1);
}

console.log("[boot-budget] PASS");
