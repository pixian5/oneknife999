#!/usr/bin/env node
// 0.11.460：夜间档一次性聚合（Deep Night）。
//
// 起因：深层现在有两套口径（站桩 stall / 风筝 dodge）× 三种测量（单层闸门 / 三层矩阵 / 梯度带），
// 夜间巡检要人肉依次跑 4–7 条命令、记住每条退出码含义，还容易漏跑一条就下结论。
// 本脚本只做**串行编排 + 统一判据 + 一张汇总表**，不复刻任何测量逻辑——
// 数字仍由各工具自己出，避免出现第二份「口径」。
//
// 判据（纯函数 judgeNight，单测直接调）：
//   code 0 = PASS；code 2 = 不可判定（如 deep:band 的无信号档）→ 记 WARN，不判失败；
//   其余（含 1、超时、崩溃）→ FAIL。任一条 FAIL 整体 FAIL，退出码 3。
//
// 用法：
//   npm run deep:night           # 精简：站桩回归 + 风筝主闸门 + 风筝三层矩阵 + 梯度快档（约 8 分钟）
//   npm run deep:night:full      # 全量：再加站桩三层矩阵 + 六层风筝矩阵 + 梯度 10 种子（约 25 分钟）
//
// 注意：深层测量对 CPU 争抢敏感（同一命令能漂 ±20%），跑之前不要同时开全量 UI。
import { spawnSync } from "node:child_process";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const NPM = process.env.NPM_BIN || "npm";
const FULL = process.argv.includes("--full");
// 0.11.464：加「快速档」。lite 已经到 470s 量级，巡检每轮都跑不起；
// quick 只留「能判红/绿的最小集」（站桩回归 + 风筝主闸门 + 梯度带），约 180s，
// 口径对照（锚点三行矩阵）留给 lite —— 它只在要解释「模拟器偏乐观多少」时才需要。
const QUICK = process.argv.includes("--quick") || process.env.NIGHT_TIER === "quick";

// 顺序有讲究：先跑「读数更差」的站桩口径，再跑风筝口径——万一中途崩了，先拿到的就是保守读数。
const PLAN = [
  {
    name: "stall-boss",
    label: "站桩单层（F100，回归「没变松」）",
    npm: "deep:boss:stall"
  },
  {
    name: "dodge-boss",
    label: "风筝单层（F100，主闸门）",
    npm: "deep:boss"
  },
  {
    name: "dodge-matrix",
    label: "风筝三层矩阵（F60/F100/F200）",
    npm: "deep:boss:matrix:dodge"
  },
  {
    name: "band-fast",
    label: "梯度带（4 种子，模拟器口径）",
    npm: "deep:band:fast"
  },
  {
    // 0.11.461：口径对照。deep:band 经常「无信号」，而 anchor 是同一层真机实测量，
    // 两条并排看才知道模拟器偏乐观多少——缺了这条，梯度带的 PASS/无信号都无从解释。
    // 0.11.462：升级成双距离（50px 贴脸 vs 220px 射程边），直接回答「拉距能不能免伤」。
    // 0.11.463：再加第三行「拉距 + 会走位」——静止拉距已被证明无效，走位才是有意义的那一档。
    name: "anchor",
    label: "真机锚点（F40 三行矩阵：贴脸/拉距/走位）",
    npm: "deep:anchor:matrix:json"
  }
];

// 顺序同 lite：先站桩（读数更保守）再风筝。梯度带放最后（最便宜，失败也不影响前两条）。
const QUICK_PLAN = [PLAN[0], PLAN[1], PLAN[3]];

const FULL_EXTRA = [
  { name: "stall-matrix", label: "站桩三层矩阵（对照）", npm: "deep:boss:matrix" },
  { name: "dodge-matrix-full", label: "风筝六层矩阵（F60..F300）", npm: "deep:boss:matrix:full:dodge" },
  { name: "band-night", label: "梯度带（10 种子）", npm: "deep:band:night" }
];

/** 判据纯函数：只看各条退出码，不看数字（数字由各工具自己判）。 */
export function judgeNight(items, opts = {}) {
  const problems = [];
  const warnings = [];
  if (!items.length) problems.push("没有任何一条被测（编排表为空？）");
  for (const item of items) {
    if (typeof item.code !== "number") {
      problems.push(`${item.label}：没有退出码（进程被中断？）`);
      continue;
    }
    if (item.code === 0) continue;
    if (item.code === 2) {
      warnings.push(`${item.label}：不可判定（退出码 2，需人工看，如模拟器无信号）`);
      continue;
    }
    problems.push(`${item.label}：失败（退出码 ${item.code}）`);
  }
  if (opts.maxTotalSeconds && items.some((item) => item.seconds > opts.maxTotalSeconds)) {
    warnings.push(`有单条超过 ${opts.maxTotalSeconds}s，机器可能被抢 CPU，读数要打折`);
  }
  return { ok: problems.length === 0, problems, warnings };
}

/** 从 npm run 的混编输出里抓最后几行有用信息，作为汇总表的摘要列。 */
export function pickSummary(text, code) {
  const lines = String(text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const markers = ["BOSS-RUN {", "[matrix] PASS", "[matrix] FAIL", "[deep-band]", "MATRIX {", "ANCHOR {", "PAIR {"];
  const hits = lines.filter((line) => markers.some((marker) => line.includes(marker)));
  const tail = hits.length ? hits[hits.length - 1] : lines[lines.length - 1] || "";
  if (tail.startsWith("BOSS-RUN {")) {
    try {
      const data = JSON.parse(tail.slice("BOSS-RUN ".length));
      const deaths = data.deaths ?? 0;
      return `F${data.floor} ${data.killed ? `${data.killSeconds}s` : "未击杀"} · 死 ${deaths} · 承伤 ${data.incomingPerSecond}`;
    } catch {
      return tail.slice(0, 120);
    }
  }
  if (tail.startsWith("ANCHOR {")) {
    try {
      const data = JSON.parse(tail.slice("ANCHOR ".length));
      return `F${data.floor} 输出 ${data.dealtPerSecond}/s · 承伤 ${data.incomingPerSecond}/s · ${data.swingsPerSecond} 手/秒 · 距 ${data.setup?.startDist}→${data.endDist}`;
    } catch {
      return tail.slice(0, 120);
    }
  }
  if (tail.startsWith("PAIR {")) {
    try {
      const data = JSON.parse(tail.slice("PAIR ".length));
      const base = `${data.near}px 承伤 ${data.inNear}/s → ${data.far}px ${data.inFar}/s（保留 ${data.keep}）· 输出 ${data.outNear}→${data.outFar}/s`;
      // 0.11.463：三行矩阵时把「走位那一档」也压进同一列，否则汇总里看不出真正的免伤来自哪里。
      return data.kite ? `${base} · 同距走位 承伤 ${data.kite.inKite}/s（保留 ${data.kite.keep}）/ 输出保留 ${data.kite.dpsKeep}` : base;
    } catch {
      return tail.slice(0, 120);
    }
  }
  if (tail.startsWith("MATRIX {")) {
    try {
      const data = JSON.parse(tail.slice("MATRIX ".length));
      const rows = (data.rows || []).map((row) => `F${row.floor} ${row.killSeconds}s/${row.deaths}死`);
      return `${rows.join(" · ")}${data.problems?.length ? ` · ${data.problems.length} 个问题` : ""}`;
    } catch {
      return tail.slice(0, 120);
    }
  }
  return `${tail.slice(0, 140)}${code ? " ✗" : ""}`;
}

function runOne(item) {
  const startedAt = Date.now();
  process.stdout.write(`\n[night] ▶ ${item.label}（npm run ${item.npm}）\n`);
  // stdio: 继承 stdout/stderr 会让汇总表淹没在几千行输出里；这里只收不显，
  // 失败时把尾部原文打出来给人看。
  const result = spawnSync(NPM, ["run", item.npm], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    env: process.env
  });
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  const code = result.status ?? 1;
  const text = `${result.stdout || ""}${result.stderr || ""}`;
  const summary = pickSummary(text, code);
  const status = code === 0 ? "PASS" : code === 2 ? "WARN" : "FAIL";
  process.stdout.write(`[night] ${status} ${item.label} · ${seconds}s · ${summary}\n`);
  if (status === "FAIL") {
    const tail = text.split("\n").slice(-12).join("\n");
    process.stdout.write(`[night] ── ${item.name} 尾部输出 ──\n${tail}\n`);
  }
  return { name: item.name, label: item.label, code, seconds, summary, status };
}

// 入口保护：本文件同时被单测 import（拿 judgeNight / pickSummary），
// 顶层若直接执行就会在 `node --test` 里真去跑 8 分钟的深层测量。
// 0.11.460 踩过一次：单测 import 直接把整晚的测量跑起来了。
function main() {
  // 三档互斥：--quick 优先，其次 --full，默认 lite。
  const plan = QUICK ? QUICK_PLAN : FULL ? [...PLAN, ...FULL_EXTRA] : PLAN;
  const mode = QUICK ? "quick" : FULL ? "full" : "lite";
  const items = [];
  const startedAll = Date.now();
  for (const item of plan) items.push(runOne(item));
  const totalSeconds = Math.round((Date.now() - startedAll) / 1000);

  const verdict = judgeNight(items, { maxTotalSeconds: Number(process.env.NIGHT_MAX_ITEM_SECONDS) || 900 });

  process.stdout.write("\n[night] ── 汇总 ──\n");
  for (const item of items) {
    process.stdout.write(`  ${item.status.padEnd(4)} ${item.label.padEnd(34)} ${String(item.seconds).padStart(4)}s  ${item.summary}\n`);
  }
  for (const warning of verdict.warnings) process.stdout.write(`  WARN ${warning}\n`);
  for (const problem of verdict.problems) process.stdout.write(`  FAIL ${problem}\n`);
  process.stdout.write(`[night] 总用时 ${totalSeconds}s · ${verdict.ok ? "PASS" : "FAIL"}\n`);
  process.stdout.write(
    `NIGHT ${JSON.stringify({
      ok: verdict.ok,
      mode,
      totalSeconds,
      items: items.map(({ name, status, code, seconds, summary }) => ({ name, status, code, seconds, summary })),
      warnings: verdict.warnings,
      problems: verdict.problems
    })}\n`
  );
  process.exit(verdict.ok ? 0 : 3);
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invokedDirectly) main();
