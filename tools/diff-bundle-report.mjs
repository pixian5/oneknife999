#!/usr/bin/env node
// 0.11.281：两版构建报告对比工具。
//
// 背景：每次判「这轮改了 X 字节」都要人肉打开 `dist/bundle-report-<ver>.json` 对着看模块，
// 而且 br 侧与源码侧经常**不同向**（源码一字节没改，br 也可能涨 77B——见 `经验/04`）。
// 这里把两件事一次算清：
//   1) 源码侧：每个 chunk 的 renderedBytes 合计差（能定位到「是哪个懒包胖了」）；
//   2) 首屏侧：`boot-bytes-<ver>.json` 的三包（main/vendor/start-map）br 合计差（压缩后的真实开局成本）。
// 注意：per-chunk 的 br 需要构建产物 js 文件本身，`dist/` 里只留报告，所以 br 只能到「整包/首屏」粒度；
// 工具会明确打印这句限制，不假装能给出 chunk 级 br。
//
// 用法：node tools/diff-bundle-report.mjs <旧版本> <新版本>
//       node tools/diff-bundle-report.mjs            # 自动取 dist 里最新的两个版本
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");

/** 把 `chunks/chapter-end-DviLZcim.js` / `main.js` 归一成稳定 key（去掉 hash）。 */
export function chunkKey(file) {
  return String(file || "")
    .replace(/^.*\//, "")
    .replace(/-[\w-]{8}\.js$/, "")
    .replace(/\.js$/, "");
}

/** 一个 chunk 的源码渲染字节合计（没有 modules 明细时退回 chunk 文件字节）。 */
function chunkBytes(chunk) {
  const modules = Array.isArray(chunk?.modules) ? chunk.modules : [];
  const sum = modules.reduce((acc, m) => acc + (Number(m?.renderedBytes) || 0), 0);
  return sum || Number(chunk?.bytes) || 0;
}

/**
 * 对比两份 bundle-report。
 * @param {object} oldReport
 * @param {object} newReport
 * @returns {Array<{key: string, before: number, after: number, delta: number, status: "changed"|"added"|"removed"}>}
 */
export function diffReports(oldReport, newReport) {
  const collect = (report) => {
    const map = new Map();
    for (const chunk of report?.chunks || []) {
      const key = chunkKey(chunk.file);
      map.set(key, (map.get(key) || 0) + chunkBytes(chunk));
    }
    return map;
  };
  const before = collect(oldReport);
  const after = collect(newReport);
  const rows = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const oldBytes = before.get(key) || 0;
    const newBytes = after.get(key) || 0;
    const status = !before.has(key) ? "added" : !after.has(key) ? "removed" : "changed";
    rows.push({ key, before: oldBytes, after: newBytes, delta: newBytes - oldBytes, status });
  }
  // 变化大的排前面；不同 → 同按 key 排序，保证输出稳定（单测要能逐字比）。
  return rows.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.key.localeCompare(b.key));
}

/** 首屏三包 br 合计（boot-bytes 报告里 entry.bytesBr）。 */
export function bootBr(report) {
  const bytes = report?.entry?.bytesBr;
  return Number.isFinite(bytes) ? bytes : null;
}

function loadJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function pickVersions(argv) {
  if (argv.length >= 2) return [argv[0], argv[1]];
  const versions = readdirSync(DIST)
    .map((name) => /^bundle-report-(.+)\.json$/.exec(name))
    .filter(Boolean)
    .map((m) => m[1])
    .sort((a, b) => {
      const pa = a.split(".").map(Number);
      const pb = b.split(".").map(Number);
      for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
        const d = (pa[i] || 0) - (pb[i] || 0);
        if (d) return d;
      }
      return 0;
    });
  if (versions.length < 2) throw new Error("dist/ 里至少要有两个 bundle-report 才能自动取版本");
  return versions.slice(-2);
}

function fmt(n) {
  return n > 0 ? `+${n}` : `${n}`;
}

export function formatDiff(oldVersion, newVersion, rows, oldBr, newBr) {
  const lines = [`版本 ${oldVersion} -> ${newVersion}`, ""];
  lines.push("chunk                    源码Δ");
  for (const row of rows) {
    const tag = row.status === "added" ? " [新增]" : row.status === "removed" ? " [移除]" : "";
    lines.push(`${row.key.padEnd(22)}${fmt(row.delta).padStart(7)}${tag}`);
  }
  const total = rows.reduce((acc, row) => acc + row.delta, 0);
  lines.push("", `全部 chunk 源码合计：${fmt(total)}B`);
  if (oldBr != null && newBr != null) lines.push(`开局三包 br：${oldBr}B -> ${newBr}B（${fmt(newBr - oldBr)}）`);
  else lines.push("开局三包 br：缺少 boot-bytes 报告，跳过");
  lines.push("", "说明：per-chunk 的 br 需要构建产物 js 本身，dist/ 只留报告，所以 br 只到整包/首屏粒度。");
  return lines.join("\n");
}

function main(argv) {
  const [oldVersion, newVersion] = pickVersions(argv);
  const oldReportFile = path.join(DIST, `bundle-report-${oldVersion}.json`);
  const newReportFile = path.join(DIST, `bundle-report-${newVersion}.json`);
  for (const file of [oldReportFile, newReportFile]) if (!existsSync(file)) throw new Error(`缺少报告：${file}`);
  const rows = diffReports(loadJson(oldReportFile), loadJson(newReportFile));
  const bootFile = (ver) => path.join(DIST, `boot-bytes-${ver}.json`);
  const oldBr = existsSync(bootFile(oldVersion)) ? bootBr(loadJson(bootFile(oldVersion))) : null;
  const newBr = existsSync(bootFile(newVersion)) ? bootBr(loadJson(bootFile(newVersion))) : null;
  process.stdout.write(`${formatDiff(oldVersion, newVersion, rows, oldBr, newBr)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`[diff-bundle] ${error.message}\n`);
    process.exitCode = 1;
  }
}
