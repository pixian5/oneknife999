#!/usr/bin/env node
// 0.11.513：首屏预算余量进部署日志 + 线上 bootBr 趋势入档（dist/boot-history.json）。
// 背景：首屏 6 请求 br 合计 76,137B / 门限 77,000B，余量只剩 863B（预警线 600B、硬下限 200B）——
// 部署日志此前只在 DEPLOY PASS 行印一个 bootBr=76137，既没有「离门限还差多少」，也没有跨版本趋势。
// 这里把「门限 / 余量 / 较上版增减」算出来：stdout 只回一行字段片段给 DEPLOY PASS 行拼，stderr 给人看，
// 同时把每版线上实测（部署脚本回读公网 6 请求 .br 得到的 ACTUAL_BYTES）记进本地趋势档 dist/boot-history.json。
// 只读预算配置与历史档、只写历史档；失败不抛到部署结论里（部署脚本里包了 `|| true`）。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// 读首屏预算配置（tools/boot-budget.json）：只取三值。坏配置直接抛错，不编默认门限。
export function readBootBudget(file) {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const limitBytes = Number(raw.limitBytes);
  if (!Number.isFinite(limitBytes) || limitBytes <= 0) {
    throw new Error(`boot-budget limitBytes 非法：${raw.limitBytes}`);
  }
  const warnMarginBytes = Number(raw.warnMarginBytes);
  const minMarginBytes = Number(raw.minMarginBytes);
  return {
    limitBytes,
    warnMarginBytes: Number.isFinite(warnMarginBytes) && warnMarginBytes > 0 ? warnMarginBytes : 0,
    minMarginBytes: Number.isFinite(minMarginBytes) && minMarginBytes > 0 ? minMarginBytes : 0
  };
}

// 读历史档：缺失 / 坏 JSON / 非数组一律当空（趋势档坏了不能拦住部署），只保留带 version 的对象条目。
export function loadBootHistory(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item === "object" && typeof item.version === "string");
  } catch {
    return [];
  }
}

// 写入一条记录：同版本重发是「覆盖」不是「追加」（按 version 去重，保留原位置），目录不存在自动建。
export function recordBootHistory(file, record) {
  const entries = loadBootHistory(file);
  const idx = entries.findIndex((item) => item.version === record.version);
  const replaced = idx >= 0;
  if (replaced) entries[idx] = record;
  else entries.push(record);
  mkdirSync(dirname(resolve(file)), { recursive: true });
  writeFileSync(file, `${JSON.stringify(entries, null, 2)}\n`, "utf8");
  return { entries, replaced };
}

// 取「上版」：按写入顺序从后往前找第一条版本号不是当前版本号的记录（同版重发时上版不是自己）。
export function previousEntry(entries, version) {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (entries[i] && entries[i].version !== version) return entries[i];
  }
  return null;
}

// 把 `--key value` 风格参数收成对象；缺值的当 true（本脚本只认显式带值的参数）。
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      out[key] = next;
      i += 1;
    } else {
      out[key] = "true";
    }
  }
  return out;
}

function main() {
  const argv = process.argv.slice(2);
  if (argv[0] !== "record") {
    process.stderr.write(
      "用法：node tools/boot-history.mjs record --version <v> --commit <sha> --boot-br <n> --boot-reqs <n> --budget tools/boot-budget.json --history dist/boot-history.json\n"
    );
    process.exit(2);
  }
  const args = parseArgs(argv.slice(1));
  const version = String(args.version || "").trim();
  const bootBr = Number(args["boot-br"]);
  if (!version || !Number.isFinite(bootBr) || bootBr <= 0) {
    process.stderr.write(`boot-history：缺少 --version 或 --boot-br 非法（${args["boot-br"]}）\n`);
    process.exit(2);
  }
  const budget = readBootBudget(args.budget || "tools/boot-budget.json");
  const marginBytes = budget.limitBytes - bootBr;
  const historyFile = args.history || "dist/boot-history.json";
  const record = {
    version,
    commit: String(args.commit || "").slice(0, 8),
    bootBr,
    bootReqs: Number(args["boot-reqs"]) || 0,
    limitBytes: budget.limitBytes,
    marginBytes,
    at: new Date().toISOString()
  };
  // 先取上版再写入：同版本重发时，对比对象应是上一版而不是被覆盖掉的旧自己
  const before = previousEntry(loadBootHistory(historyFile), version);
  const { entries, replaced } = recordBootHistory(historyFile, record);

  // stdout：只回一行字段片段，给 DEPLOY PASS 行拼（形如 bootMargin=863B bootLimit=77000B）
  process.stdout.write(`bootMargin=${marginBytes}B bootLimit=${budget.limitBytes}B\n`);

  // stderr：给人看的一行（含较上版增减与去向）
  let deltaText = "首版";
  if (before) {
    const delta = bootBr - Number(before.bootBr || 0);
    deltaText = `较 ${before.version} ${delta >= 0 ? "+" : ""}${delta}B`;
  }
  process.stderr.write(
    `[boot-history] ${version} bootBr=${bootBr}B（门限 ${budget.limitBytes}B / 余量 ${marginBytes}B / 预警线 ${budget.warnMarginBytes}B）` +
      `${deltaText} · ${replaced ? "覆盖同版记录" : "新增"}，${historyFile} 共 ${entries.length} 版\n`
  );
  if (budget.minMarginBytes > 0 && marginBytes < budget.minMarginBytes) {
    process.stderr.write(
      `[boot-history] 警告：余量 ${marginBytes}B 低于硬下限 ${budget.minMarginBytes}B（check:boot-budget 本应已拦截，先查是否跳过 verify）\n`
    );
  } else if (budget.warnMarginBytes > 0 && marginBytes < budget.warnMarginBytes) {
    process.stderr.write(`[boot-history] 预警：余量 ${marginBytes}B 低于预警线 ${budget.warnMarginBytes}B，下一次首屏改动前先腾挪\n`);
  }
}

// 只有直接 `node tools/boot-history.mjs …` 跑才进 CLI；被 import 做单测时不执行。
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
