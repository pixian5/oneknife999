#!/usr/bin/env node
// 0.11.239：深层平衡「配对 A/B」工具。
//
// 起因（必须记住）：0.11.238 拿两份「6 种子均值」比出 ember 2.6 / ashen 2.1，就写下「跨档倒挂」的结论，
// 还基于它准备改反伤公式。本轮复查发现两件事：
//   1) 深层模拟对随机序列极敏感——同一份代码连跑两次结果完全一致（确定性），但**代码任何微小改动
//      都会换一条 RNG 序列**（多打一下、少掉一件，后面所有抽卡顺序全变），于是组间均值差 0.3–1.0
//      完全可以来自「换了一条随机序列」而不是机制；
//   2) 反伤在这 20 层里总量只有 2,312（F319 1,654 + F323 658），平摊到每层约 116 点，
//      对 1,489 生命的战士不到 8%，根本撑不起 0.4 死/层的差。
//
// 所以结论必须用**配对**做：同一个种子跑 A 与 B，只看「逐种子差的符号」，
// 用符号检验（sign test）给 p 值——它不假设差值分布、也不受单点异常值支配。
//
// 用法：
//   node tools/abyss-ab.mjs --from=311 --to=330 --classes=warrior --seeds=12 \
//     --a="DIFFICULTY=ember" --b="DIFFICULTY=ember Q_POWER_SCALE=0"
//   node tools/abyss-ab.mjs --classes=warrior --seeds=12 --a="DIFFICULTY=ember" --b="DIFFICULTY=ashen"
//
// 输出：A/B 各自的均值、逐种子差的均值 ± 标准误、胜/负/平计数、双侧符号检验 p、结论。
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const SIM = join(HERE, "abyss-play-sim.mjs");

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const FROM = Math.max(1, Math.floor(Number(argValue("from", "311")) || 311));
const TO = Math.max(FROM, Math.floor(Number(argValue("to", "330")) || 330));
const CLASSES = String(argValue("classes", "warrior"))
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const SEEDS = Math.max(2, Math.min(20, Math.floor(Number(argValue("seeds", "12")) || 12)));
const BASE_SEED = Math.floor(Number(argValue("seed", "20261022")) || 20261022);
const ENV_A = String(argValue("a", "DIFFICULTY=ember"));
const ENV_B = String(argValue("b", "DIFFICULTY=ashen"));

// 解析 `K=V K=V` 形式的环境覆盖，空串表示不覆盖。
export function parseEnvSpec(spec) {
  const out = {};
  for (const token of String(spec || "")
    .split(/\s+/)
    .filter(Boolean)) {
    const at = token.indexOf("=");
    // 值不能为空：`A=` 这种残句当成注释掉，避免把「没给值」误当成覆盖成空字符串。
    if (at > 0 && at < token.length - 1) out[token.slice(0, at)] = token.slice(at + 1);
  }
  return out;
}

// 双侧符号检验（精确二项，p=0.5）：只有胜负、丢掉平局。返回 p ∈ [0,1]。
// 用途：判断「A 比 B 好」是不是系统性的，而不是几层随机序列走运。
export function signTestP(wins, losses) {
  const n = wins + losses;
  if (n === 0) return 1;
  const extreme = Math.max(wins, losses);
  let tail = 0;
  let all = 0;
  // 直接累加二项系数，n ≤ 40 时数字都在安全范围内。
  for (let k = 0; k <= n; k += 1) {
    let c = 1;
    for (let i = 0; i < k; i += 1) c = (c * (n - i)) / (i + 1);
    all += c;
    if (k >= extreme) tail += c;
  }
  return Math.min(1, (2 * tail) / all);
}

// 配对汇总：pairs = [{ a, b }]。返回均值、逐对差（a-b）的均值 ± 标准误、胜负平与符号检验 p。
export function summarizePairs(pairs) {
  const n = pairs.length;
  const mean = (list) => (list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : 0);
  const diffs = pairs.map((pair) => pair.a - pair.b);
  const avg = mean(diffs);
  const variance = n > 1 ? diffs.reduce((sum, d) => sum + (d - avg) ** 2, 0) / (n - 1) : 0;
  const se = n > 1 ? Math.sqrt(variance / n) : 0;
  let wins = 0;
  let losses = 0;
  let ties = 0;
  for (const d of diffs) {
    if (d > 1e-9) wins += 1;
    else if (d < -1e-9) losses += 1;
    else ties += 1;
  }
  return {
    n,
    meanA: mean(pairs.map((pair) => pair.a)),
    meanB: mean(pairs.map((pair) => pair.b)),
    diff: avg,
    se,
    wins,
    losses,
    ties,
    p: signTestP(wins, losses)
  };
}

// 跑一个 (职业, 种子, 环境) 组合：直接复用 abyss-play-sim，--seeds=1 保证「一个种子一次运行」。
function runOne({ classId, seed, env }) {
  const output = execFileSync(
    process.execPath,
    [SIM, `--from=${FROM}`, `--to=${TO}`, `--classes=${classId}`, "--seeds=1", `--seed=${seed}`],
    { env: { ...process.env, ...env }, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
  );
  const hit = output.match(/平均每层死亡\s*([\d.]+)/);
  if (!hit) throw new Error(`没能解析死亡数（${classId} seed=${seed}）：${output.slice(0, 200)}`);
  return Number(hit[1]);
}

// 只有 `node tools/abyss-ab.mjs` 直接执行时才跑；单测会 import 这里的纯函数，不能被顶层逻辑拖去跑模拟。
const MAIN = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (MAIN) {
  const envA = parseEnvSpec(ENV_A);
  const envB = parseEnvSpec(ENV_B);
  console.log(`[abyss-ab] F${FROM}–F${TO} · ${CLASSES.join("/")} · ${SEEDS} 个配对种子 · A={${ENV_A}} · B={${ENV_B}}`);

  for (const classId of CLASSES) {
    const pairs = [];
    for (let i = 0; i < SEEDS; i += 1) {
      const seed = BASE_SEED + i * 7919;
      const a = runOne({ classId, seed, env: envA });
      const b = runOne({ classId, seed, env: envB });
      pairs.push({ a, b, seed });
      process.stdout.write(`  · ${classId} seed#${i}(${seed}) A=${a} B=${b} Δ=${(a - b).toFixed(2)}\n`);
    }
    const s = summarizePairs(pairs);
    const ci = s.se > 0 ? 1.96 * s.se : 0;
    const verdict = s.p < 0.05 ? (s.diff > 0 ? "A 更差（显著）" : "A 更好（显著）") : "差异不显著（在种子噪声内）";
    console.log(
      `${classId}：A 均值 ${s.meanA.toFixed(2)} · B 均值 ${s.meanB.toFixed(2)} · 配对差 ${s.diff.toFixed(2)} ± ${ci.toFixed(
        2
      )}（95%）· 胜/负/平 ${s.wins}/${s.losses}/${s.ties} · 符号检验 p=${s.p.toFixed(3)} → ${verdict}`
    );
  }
}
