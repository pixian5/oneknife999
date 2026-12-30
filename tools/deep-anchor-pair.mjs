#!/usr/bin/env node
// 0.11.462：真机锚点「双距离对照」——同一层同 8 秒，分别站在首领 50px（贴脸）与 220px（法师射程）量承伤。
//
// 为什么需要：`deep:anchor` 单距离（默认 50）只能回答「贴脸有多疼」，回答不了
// 「拉开到射程边打，能不能少挨」——而后者正是「首领先锋追击 chaseRate 1.15 是不是远程税」这条
// 待决事项的直接证据。模拟器默认让法师永远处在射程内、承伤只有 49/s，所以**只能真机量**。
//
// 本工具只做编排：调用两次 `tools/deep-anchor.cjs --json`（ANCHOR_DIST=50 / 220），
// 解析两行 ANCHOR，算出承伤/输出的比值，给出一句结论。不复制任何测量逻辑。
//
// 用法：
//   npm run deep:anchor:pair                 # F40 · 50 与 220 各 8 秒（约 25 秒）
//   npm run deep:anchor:pair:json            # 只输出 PAIR {...} 一行
//   FLOOR=100 npm run deep:anchor:pair       # 换层（烬火档 chaseRate 1.15 会贴身，对比更明显）
//
// 退出码：0 两侧都量到 / 2 有一侧被并发保护拒跑 / 1 有页面错误或缺读数。
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ANCHOR = resolve(HERE, "deep-anchor.cjs");
const JSON_ONLY = process.argv.includes("--json");
const FAR = Math.max(60, Number(process.env.ANCHOR_FAR) || 220);
const NEAR = Math.max(20, Number(process.env.ANCHOR_NEAR) || 50);

/** 从一次 anchor 输出里抓 ANCHOR {...}。抽成纯函数，单测直接喂文本。 */
export function parseAnchor(text) {
  const lines = String(text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].startsWith("ANCHOR {")) {
      try {
        return JSON.parse(lines[i].slice("ANCHOR ".length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * 纯函数：两张读数 → 对照结论。只比较「承伤」和「输出」两项——
 * 距离改变影响的就是这两者，出手节律不该变（变了说明走位打断了普攻，属另一种信息）。
 */
export function comparePair(near, far) {
  const problems = [];
  if (!near) problems.push("贴脸一侧没有读数");
  if (!far) problems.push("拉距一侧没有读数");
  if (problems.length) return { ok: false, problems };
  const inNear = near.incomingPerSecond || 0;
  const inFar = far.incomingPerSecond || 0;
  const outNear = near.dealtPerSecond || 0;
  const outFar = far.dealtPerSecond || 0;
  // 承伤保留率：拉距后还剩多少（0.5 = 少挨一半）
  const keep = inNear > 0 ? Number((inFar / inNear).toFixed(2)) : null;
  const dpsKeep = outNear > 0 ? Number((outFar / outNear).toFixed(2)) : null;
  // 0.11.462 实测发现的关键事实：这种「摆好位置就不动」的探针，起始 220px 会被首领
  // 在 8 秒内拉到 1px（F40 常规档 chaseRate 0 也一样），承伤和贴脸没差别（159 vs 160）。
  // 所以判词必须先分清「首领有没有贴上来」——否则会把「探针不风筝」误读成「追击把射程抹平」。
  const farMin = typeof far.minDist === "number" ? far.minDist : null;
  const collapsed = farMin !== null && farMin <= Math.max(30, FAR * 0.2);
  const chase = far.setup?.chaseRate ?? null;
  let verdict;
  if (keep === null) verdict = "贴脸侧零承伤，读不出比值（存档或层数不对）";
  else if (collapsed) verdict = `静止拉距无效（起始 ${FAR}px 被拉到 ${farMin}px，承伤保留 ${keep}）→ 免伤只能靠持续走位，不是靠站位`;
  else if (keep >= 0.85)
    verdict = `首领没贴上来（最近 ${farMin ?? "?"}px，chaseRate ${chase}），承伤保留 ${keep} → 站位本身就能免伤，可放宽追击口径`;
  else if (keep >= 0.6) verdict = `拉距能省一部分（保留 ${keep}）→ 省的是「白挨」，不是「打得更快」`;
  else verdict = `拉距能大幅免伤（保留 ${keep}）→ 站位比走位更重要，追击口径可放宽`;
  return {
    ok: true,
    problems,
    inNear,
    inFar,
    outNear,
    outFar,
    keep,
    dpsKeep,
    farEndDist: far.endDist ?? null,
    farMinDist: far.minDist ?? null,
    farChase: chase,
    collapsed,
    verdict
  };
}

function runAnchor(dist) {
  const result = spawnSync(process.execPath, [ANCHOR, "--json"], {
    encoding: "utf8",
    env: { ...process.env, ANCHOR_DIST: String(dist) }
  });
  const row = parseAnchor(result.stdout);
  return { dist, code: result.status ?? 1, row, text: `${result.stdout || ""}${result.stderr || ""}` };
}

function main() {
  const log = (line) => process.stdout.write(`${line}\n`);
  const runs = [NEAR, FAR].map((dist) => {
    if (!JSON_ONLY) log(`\n[pair] ▶ 锚点 ${dist}px（F${process.env.FLOOR || 40}，${process.env.SECS || 8} 秒）`);
    const run = runAnchor(dist);
    if (!JSON_ONLY)
      log(
        `[pair] ${run.row ? (run.row.incomingPerSecond ?? "?") + "/s 承伤 · " + (run.row.dealtPerSecond ?? "?") + "/s 输出" : `无读数（exit ${run.code}）`}`
      );
    return run;
  });
  const [near, far] = runs;
  // 任何一侧被并发保护拒跑（exit 2）→ 整条按 2 退出，夜间编排记 WARN 而不是 FAIL。
  if (runs.some((run) => run.code === 2)) {
    log("[pair] 有一侧被并发保护拒跑（exit 2），本次不判");
    process.exit(2);
  }
  const verdict = comparePair(near.row, far.row);
  if (!verdict.ok) {
    log(`[pair] FAIL ${verdict.problems.join("；")}`);
    runs.forEach((run) => log(`  · ${run.dist}px：${run.text.split("\n").slice(-3).join(" | ").slice(0, 200)}`));
    process.exit(1);
  }
  log(
    `[pair] 贴脸 ${NEAR}px 承伤 ${verdict.inNear}/s 输出 ${verdict.outNear}/s ` +
      `→ 拉距 ${FAR}px（实测最近 ${verdict.farMinDist}px）承伤 ${verdict.inFar}/s 输出 ${verdict.outFar}/s`
  );
  log(`[pair] 承伤保留 ${verdict.keep} · 输出保留 ${verdict.dpsKeep} · chaseRate ${verdict.farChase}`);
  log(`[pair] 结论：${verdict.verdict}`);
  const pageErrors = (near.row?.pageErrors || 0) + (far.row?.pageErrors || 0);
  process.stdout.write(
    `PAIR ${JSON.stringify({
      near: NEAR,
      far: FAR,
      inNear: verdict.inNear,
      inFar: verdict.inFar,
      outNear: verdict.outNear,
      outFar: verdict.outFar,
      keep: verdict.keep,
      dpsKeep: verdict.dpsKeep,
      farEndDist: verdict.farEndDist,
      farMinDist: verdict.farMinDist,
      chaseRate: verdict.farChase,
      verdict: verdict.verdict,
      pageErrors
    })}\n`
  );
  process.exit(pageErrors ? 1 : 0);
}

// 入口保护：单测会 import comparePair / parseAnchor，不能顺手把两次真机测量跑起来。
if (import.meta.url === pathToFileURL(resolve(process.argv[1] || "")).href) main();
