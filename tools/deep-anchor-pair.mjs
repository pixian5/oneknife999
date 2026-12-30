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
// 0.11.463：PAIR_KITE=1 时多跑一条「远端 + 会走位」。三行并排才看得出
// 「省下的承伤有多少是站位换来的、多少是走位换来的，代价是不是输出」。
const WITH_KITE = process.env.PAIR_KITE === "1";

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

function runAnchor(dist, kite = false) {
  const env = { ...process.env, ANCHOR_DIST: String(dist) };
  if (kite) env.ANCHOR_KITE = "1";
  else delete env.ANCHOR_KITE;
  const result = spawnSync(process.execPath, [ANCHOR, "--json"], {
    encoding: "utf8",
    env
  });
  const row = parseAnchor(result.stdout);
  return { dist, kite, code: result.status ?? 1, row, text: `${result.stdout || ""}${result.stderr || ""}` };
}

/**
 * 纯函数：同一起始距离下「站桩 vs 走位」的对照。
 * 这是 0.11.463 的核心问句——0.11.462 已证明**静止**拉距无效，那么一直在动呢？
 * 判据看两件事：承伤降了多少（免伤）、输出掉了多少（代价）。只看一边都会得出偏颇结论。
 */
export function compareKite(stall, kite) {
  const problems = [];
  if (!stall) problems.push("站桩一侧没有读数");
  if (!kite) problems.push("走位一侧没有读数");
  if (problems.length) return { ok: false, problems };
  const inStall = stall.incomingPerSecond || 0;
  const inKite = kite.incomingPerSecond || 0;
  const outStall = stall.dealtPerSecond || 0;
  const outKite = kite.dealtPerSecond || 0;
  const keep = inStall > 0 ? Number((inKite / inStall).toFixed(2)) : null;
  const dpsKeep = outStall > 0 ? Number((outKite / outStall).toFixed(2)) : null;
  const minDist = kite.minDist ?? null;
  const reach = kite.setup?.bossReach ?? null;
  const held = typeof minDist === "number" && typeof reach === "number" ? minDist > reach : null;
  let verdict;
  if (keep === null) verdict = "站桩侧零承伤，读不出比值";
  else if (keep >= 0.85) verdict = `走位几乎不免伤（保留 ${keep}）→ 首领贴得住，动也躲不开`;
  else if (dpsKeep !== null && dpsKeep < 0.9)
    verdict = `走位省承伤但掉输出（承伤保留 ${keep}，输出保留 ${dpsKeep}）→ 免伤不是白拿，代价是出手窗口`;
  else verdict = `走位既省承伤又基本不掉输出（承伤保留 ${keep}，输出保留 ${dpsKeep}）→ 动就该动`;
  return { ok: true, problems, inStall, inKite, outStall, outKite, keep, dpsKeep, minDist, reach, held, verdict };
}

function main() {
  const log = (line) => process.stdout.write(`${line}\n`);
  const plan = [
    { dist: NEAR, kite: false, label: "贴脸站桩" },
    { dist: FAR, kite: false, label: "拉距站桩" }
  ];
  if (WITH_KITE) plan.push({ dist: FAR, kite: true, label: "拉距走位" });
  const runs = plan.map((step) => {
    if (!JSON_ONLY) log(`\n[pair] ▶ ${step.label} ${step.dist}px（F${process.env.FLOOR || 40}，${process.env.SECS || 8} 秒）`);
    const run = runAnchor(step.dist, step.kite);
    if (!JSON_ONLY)
      log(
        `[pair] ${run.row ? `${run.row.incomingPerSecond ?? "?"}/s 承伤 · ${run.row.dealtPerSecond ?? "?"}/s 输出` : `无读数（exit ${run.code}）`}`
      );
    return run;
  });
  const [near, far, kite] = runs;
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
  // 0.11.463：三行矩阵时再给「同距站桩 vs 走位」的对照判词。
  let kiteVerdict = null;
  if (WITH_KITE) {
    kiteVerdict = compareKite(far.row, kite.row);
    if (kiteVerdict.ok) {
      log(
        `[pair] 同距 ${FAR}px 站桩承伤 ${kiteVerdict.inStall}/s 输出 ${kiteVerdict.outStall}/s ` +
          `→ 走位承伤 ${kiteVerdict.inKite}/s 输出 ${kiteVerdict.outKite}/s（最近 ${kiteVerdict.minDist}px / reach ${kiteVerdict.reach}）`
      );
      log(`[pair] 承伤保留 ${kiteVerdict.keep} · 输出保留 ${kiteVerdict.dpsKeep} · 站到 reach 外 ${kiteVerdict.held}`);
      log(`[pair] 走位结论：${kiteVerdict.verdict}`);
    } else {
      log(`[pair] 走位对照 FAIL ${kiteVerdict.problems.join("；")}`);
    }
  }
  const pageErrors = runs.reduce((sum, run) => sum + (run.row?.pageErrors || 0), 0);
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
      kite:
        kiteVerdict && kiteVerdict.ok
          ? {
              inStall: kiteVerdict.inStall,
              inKite: kiteVerdict.inKite,
              outStall: kiteVerdict.outStall,
              outKite: kiteVerdict.outKite,
              keep: kiteVerdict.keep,
              dpsKeep: kiteVerdict.dpsKeep,
              minDist: kiteVerdict.minDist,
              held: kiteVerdict.held,
              verdict: kiteVerdict.verdict
            }
          : null,
      pageErrors
    })}\n`
  );
  process.exit(pageErrors || (kiteVerdict && !kiteVerdict.ok) ? 1 : 0);
}

// 入口保护：单测会 import comparePair / parseAnchor，不能顺手把两次真机测量跑起来。
if (import.meta.url === pathToFileURL(resolve(process.argv[1] || "")).href) main();
