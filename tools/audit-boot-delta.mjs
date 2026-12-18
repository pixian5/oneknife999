#!/usr/bin/env node
// 首屏优化审计（0.10.52 工具补丁）：硬约束是“先算 6 请求净变化，再谈优化”。
//
// 6 请求集合：main + vendor + start-map + warrior + render + render-hud。
// （0.11.90：monster-data 移出首屏，改由 maps.js 懒包依赖链按需加载。）
// 默认基线是 tools/boot-budget.json 的分项；也可以 --before 指定另一个构建根目录做 A/B。
// --file 只用于定位单文件，输出必带「未计净变化」，不能当成首屏优化结论。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BOOT_REQUEST_COUNT, BOOT_REQUEST_KEYS, resolveBootRequestFiles, sumBootRequestBytes } from "./boot-request-set.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const GAME = resolve(ROOT, "game");
const CONFIG = JSON.parse(readFileSync(resolve(ROOT, "tools/boot-budget.json"), "utf8"));
const args = process.argv.slice(2);

function readOption(name) {
  const index = args.indexOf(name);
  if (index >= 0) {
    if (!args[index + 1] || args[index + 1].startsWith("--")) throw new Error(`${name} 缺少路径参数`);
    return args[index + 1];
  }
  const prefix = `${name}=`;
  const hit = args.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

function signed(value) {
  return `${value > 0 ? "+" : ""}${value.toLocaleString("en-US")}B`;
}

function fail(message) {
  console.error(`[boot-audit] ${message}`);
  process.exit(2);
}

if (args.includes("--help") || args.includes("-h")) {
  console.log("用法：node tools/audit-boot-delta.mjs [--before <构建根目录>] [--after <构建根目录>] [--file <key>] [--json]");
  console.log("默认：基线取 tools/boot-budget.json，after=game；完整 6 请求净变化会标 [已计净变化]。");
  console.log("--file 只输出单文件 delta，并标 [未计净变化]。");
  process.exit(0);
}

const beforeDir = readOption("--before");
const afterDir = readOption("--after") || GAME;
const onlyKey = readOption("--file") || readOption("--only");
const asJson = args.includes("--json");
const unknown = [];
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (["--json", "--help", "-h"].includes(arg)) continue;
  if (["--before", "--after", "--file", "--only"].includes(arg)) {
    i += 1; // 跳过路径/key 值，避免把值误报为未知参数
    continue;
  }
  if (arg.startsWith("--before=") || arg.startsWith("--after=") || arg.startsWith("--file=") || arg.startsWith("--only=")) continue;
  unknown.push(arg);
}
if (unknown.length) fail(`未知参数：${unknown.join(" ")}`);
if (CONFIG.requestCount !== BOOT_REQUEST_COUNT) {
  fail(`boot-budget.json 请求数 ${CONFIG.requestCount} 与唯一集合 ${BOOT_REQUEST_COUNT} 不一致`);
}
for (const key of BOOT_REQUEST_KEYS) {
  if (typeof CONFIG.baselineFiles?.[key] !== "number") fail(`boot-budget.json 缺少基线分项：${key}`);
}

let beforeFiles;
let beforeLabel;
if (beforeDir) {
  beforeFiles = resolveBootRequestFiles(beforeDir);
  beforeLabel = beforeDir;
} else {
  const baselineSum = BOOT_REQUEST_KEYS.reduce((sum, key) => sum + CONFIG.baselineFiles[key], 0);
  if (baselineSum !== CONFIG.baselineBytes) fail(`boot-budget.json 基线分项 ${baselineSum}B != 合计 ${CONFIG.baselineBytes}B`);
  beforeFiles = BOOT_REQUEST_KEYS.map((key) => ({
    key,
    file: `baseline/${key}`,
    size: CONFIG.baselineFiles[key]
  }));
  beforeLabel = "tools/boot-budget.json";
}

const afterFiles = resolveBootRequestFiles(afterDir);
const beforeMap = new Map(beforeFiles.map((file) => [file.key, file]));
const afterMap = new Map(afterFiles.map((file) => [file.key, file]));
const rows = BOOT_REQUEST_KEYS.map((key) => {
  const before = beforeMap.get(key);
  const after = afterMap.get(key);
  return {
    key,
    file: after.file,
    beforeBytes: before.size,
    afterBytes: after.size,
    delta: after.size - before.size
  };
});
const beforeTotal = sumBootRequestBytes(beforeFiles);
const afterTotal = sumBootRequestBytes(afterFiles);
const netBytes = afterTotal - beforeTotal;

if (onlyKey) {
  const row = rows.find((item) => item.key === onlyKey || item.file.endsWith(onlyKey));
  if (!row) fail(`--file 找不到 ${onlyKey}；可用 key：${BOOT_REQUEST_KEYS.join(", ")}`);
  if (asJson) {
    console.log(
      JSON.stringify(
        {
          requestCount: BOOT_REQUEST_COUNT,
          keys: BOOT_REQUEST_KEYS,
          partial: true,
          netCalculated: false,
          warning: "未计净变化",
          file: row
        },
        null,
        2
      )
    );
    process.exit(0);
  }
  console.log(`[boot-audit] ${row.key} ${row.file}: ${signed(row.delta)} [未计净变化]（单文件 delta，不能作为首屏优化结论）`);
  process.exit(0);
}

if (asJson) {
  console.log(
    JSON.stringify(
      {
        requestCount: BOOT_REQUEST_COUNT,
        keys: BOOT_REQUEST_KEYS,
        before: { label: beforeLabel, totalBytes: beforeTotal },
        after: { label: afterDir, totalBytes: afterTotal },
        netBytes,
        netCalculated: true,
        partial: false,
        files: rows
      },
      null,
      2
    )
  );
  process.exit(0);
}

console.log(`[boot-audit] 6 请求集合：${BOOT_REQUEST_KEYS.join(" + ")}`);
console.log(`[boot-audit] 基线：${beforeLabel}；对照：${afterDir}`);
console.log(`[boot-audit] 6 请求净变化：${signed(netBytes)} [已计净变化]（${beforeTotal}B → ${afterTotal}B）`);
for (const row of rows) {
  console.log(
    `  ${row.key.padEnd(12)} ${String(row.beforeBytes).padStart(6)}B → ${String(row.afterBytes).padStart(6)}B  ${signed(row.delta)}`
  );
}
console.log("[boot-audit] 结论只能用上面的 6 请求净变化；单文件行仅为定位，不代表首屏收益。");
