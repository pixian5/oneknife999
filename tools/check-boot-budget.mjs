#!/usr/bin/env node
// 0.10.52 工具补丁：首屏 7 请求字节预算：实测 / 门限 / 余量三值。
// CI 门禁补强：超限时列出全部 7 项的实际字节、基线与差额，便于直接定位；仍以 7 项合计为唯一口径。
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
if (!Number.isInteger(CONFIG.baselineBytes) || CONFIG.baselineBytes <= 0) {
  throw new Error(`boot-budget.json baselineBytes 必须是正整数：${CONFIG.baselineBytes}`);
}
if (!Number.isInteger(CONFIG.limitBytes) || CONFIG.limitBytes <= 0) {
  throw new Error(`boot-budget.json limitBytes 必须是正整数：${CONFIG.limitBytes}`);
}
// 0.11.232：余量下限。0.11.231 只剩 12B——任意一次业务改动都会顶穿，逼得人只能临时抬门限。
// 这里把「余量必须留够」写成门禁：跌破 200B 就红，逼下一轮先做首屏腾挪（移出低频功能），
// 而不是抬 limitBytes 或删测试。
if (!Number.isInteger(CONFIG.minMarginBytes) || CONFIG.minMarginBytes <= 0) {
  throw new Error(`boot-budget.json minMarginBytes 必须是正整数：${CONFIG.minMarginBytes}`);
}
for (const key of BOOT_REQUEST_KEYS) {
  if (typeof CONFIG.baselineFiles?.[key] !== "number") throw new Error(`boot-budget.json 缺少基线：${key}`);
}

function signed(value) {
  return `${value > 0 ? "+" : ""}${value}B`;
}

// 从唯一集合解析 7 个 .br；缺文件/重复 chunk 会在这里直接抛错，而不是静默少数一个。
const files = resolveBootRequestFiles(GAME);
const baselineSum = BOOT_REQUEST_KEYS.reduce((sum, key) => sum + CONFIG.baselineFiles[key], 0);
if (baselineSum !== CONFIG.baselineBytes) {
  throw new Error(`boot-budget.json 基线不一致：分项 ${baselineSum}B != 合计 ${CONFIG.baselineBytes}B`);
}
for (const file of files) {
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
  console.error(`[boot-budget] FAIL：超出 ${total - limit}B（合计 ${total}B / 门限 ${limit}B）`);
  console.error("[boot-budget] 7 项分项差额（实际 - 基线；单文件仅定位，合计才是首屏口径）：");
  for (const file of files) {
    console.error(
      `  ${file.key.padEnd(12)} ${String(file.size).padStart(6)}B  基线 ${String(file.baseline).padStart(6)}B  差额 ${signed(file.delta)}`
    );
  }
  console.error(`[boot-budget] 合计相对基线 ${signed(total - baselineSum)}（基线 ${baselineSum}B）`);
  process.exit(1);
}

if (margin < CONFIG.minMarginBytes) {
  console.error(`[boot-budget] FAIL：余量 ${marginText} 低于下限 ${CONFIG.minMarginBytes}B（合计 ${total}B / 门限 ${limit}B）`);
  console.error("[boot-budget] 处理方式：把低频功能移出首屏包（例如面板/强化/图鉴类逻辑移到懒包），不要抬 limitBytes、不要删测试。");
  for (const file of files) {
    console.error(
      `  ${file.key.padEnd(12)} ${String(file.size).padStart(6)}B  基线 ${String(file.baseline).padStart(6)}B  差额 ${signed(file.delta)}`
    );
  }
  process.exit(1);
}

// 预警不阻断：余量已够发布，但下一两次业务改动就可能顶穿。
if (margin < CONFIG.warnMarginBytes) {
  console.warn(
    `[boot-budget] WARN：余量 ${marginText} 低于预警线 ${CONFIG.warnMarginBytes}B（硬下限 ${CONFIG.minMarginBytes}B）——` +
      "下一次首屏改动前先腾挪：把低频功能移出 main（面板/图鉴/强化类逻辑走懒包），不要抬 limitBytes。"
  );
}
console.log(`[boot-budget] PASS（余量下限 ${CONFIG.minMarginBytes}B / 预警线 ${CONFIG.warnMarginBytes}B）`);
