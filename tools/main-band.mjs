#!/usr/bin/env node
// 0.11.256：主线目标带闸门（Main Band Gate）。
//
// 背景：深层有 `tools/deep-band.mjs` 拦「每层必死」的回归，主线（1–100 关）一直没有闸门。
// 0.11.255 才第一次量化主线，靠人工读 5 次 `node tests/balance-sim.mjs --seed=N` 的日志拼表——
// 一旦有人动了 `DIFFICULTY_TIERS.*.byClass` 或怪物曲线，没有任何东西会拦住「战士回到 24 死」。
//
// 用法：
//   npm run main:band                          # 灰烬档 × 3 职业 × 3 种子（约 6 分钟）
//   node tools/main-band.mjs --seeds=5
//   node tools/main-band.mjs --tier=ember
//
// 闸门（可调，改阈值等于改验收标准，必须同步 HANDOFF）：
//   1. 单职业均值 ≤ MAX_DEATHS（默认 20）：0.11.255 基线是战 14.2 / 法 10.2 / 道 7.6。
//   2. 职业间极差比值 ≤ RATIO_MAX（默认 2.5）：3 种子基线 1.6、5 种子 1.87，但单种子会抖到 2.6
//      （战士 13 / 法师 5），所以阈值留到 2.5——闸门拦「某个职业玩不下去」，不拦种子噪声。
//   3. A 段（1–10 关）占比 ≤ SEG_SHARE_MAX（默认 0.60）：基线战士 0.48，
//      超过这个比例说明难度全压在开局十关，属结构失衡而不是「这档更难」。
//
// 不进 `npm run check`：一次 6 分钟，只适合发布前或调完主线数值后按需跑。
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const TIER = argValue("tier", "ashen");
const CLASSES = String(argValue("classes", "warrior,mage,taoist"))
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
// 种子列表：--seeds=3 表示「默认种子 + 7 + 13」——与 0.11.255 手工拼表用的序列一致，便于对比。
const SEED_POOL = ["", "7", "13", "23", "31"];
const SEEDS = Math.max(1, Math.min(5, Number(argValue("seeds", "3")) || 3));

const MAX_DEATHS = (() => {
  const raw = argValue("max-deaths", "");
  const num = Number(raw);
  return raw !== "" && Number.isFinite(num) ? num : 20;
})();
const RATIO_MAX = (() => {
  const raw = argValue("ratio", "");
  const num = Number(raw);
  return raw !== "" && Number.isFinite(num) ? num : 2.5;
})();
const SEG_SHARE_MAX = (() => {
  const raw = argValue("seg-share", "");
  const num = Number(raw);
  return raw !== "" && Number.isFinite(num) ? num : 0.6;
})();

const here = dirname(fileURLToPath(import.meta.url));
const SIM = join(here, "..", "tests", "balance-sim.mjs");

const runSeed = (seed) =>
  new Promise((resolve, reject) => {
    const extra = seed === "" ? [] : [`--seed=${seed}`];
    const child = spawn(process.execPath, [SIM, ...extra], {
      cwd: join(here, ".."),
      env: { ...process.env, DIFFICULTY: TIER }
    });
    let out = "";
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.stderr.on("data", (chunk) => {
      out += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`seed=${seed || "默认"} 采样失败（exit ${code}）\n${out.slice(-1500)}`));
      resolve(out);
    });
  });

// 解析：`战士: 总死亡 13，…` + `死因·A段(1-10关, 共16死): 首领普攻×14 / …`
// 输出顺序是「每职业先打 死因分布 + 段行，最后才打 XX: 总死亡 汇总行」，
// 所以段块要用队列按「有死亡的职业顺序」配对——按行序直接挂名字会全部落空（0.11.256 首版实测全 0）。
const parseRun = (text) => {
  const rows = new Map();
  const blocks = [];
  let current = null;
  for (const line of text.split("\n")) {
    const summary = /^(\S+): 总死亡 (\d+)/.exec(line);
    if (summary) {
      rows.set(summary[1], { deaths: Number(summary[2]), seg: { A: 0, B: 0, C: 0, D: 0 } });
      current = null;
      continue;
    }
    if (/^死因分布:/.test(line)) {
      current = { A: 0, B: 0, C: 0, D: 0 };
      blocks.push(current);
      continue;
    }
    const seg = /^死因·([A-D])段\([^)]*共(\d+)死\)/.exec(line);
    if (seg) {
      if (current) current[seg[1]] = Number(seg[2]);
      continue;
    }
    if (line.trim()) current = null;
  }
  // 只有「死因分布」存在的职业才会有段块，按 rows 的顺序给 deaths>0 的职业依次配。
  let index = 0;
  for (const row of rows.values()) {
    if (row.deaths > 0 && index < blocks.length) row.seg = blocks[index++];
  }
  return rows;
};

// --mock 用假数据直接喂闸门（单测秒级验证闸门会不会响）。
// 格式：--mock="战士:14/7/1/3/3,法师:10/3/0/2/5,道士:8/1/0/1/6"（总/A/B/C/D）
const MOCK = argValue("mock", "");
function mockTable(spec) {
  const table = new Map();
  for (const chunk of spec.split(";")) {
    const [name, values] = chunk.split(":");
    if (!name || !values) continue;
    const [total, a, b, c, d] = values.split("/").map(Number);
    table.set(name.trim(), { deaths: total || 0, seg: { A: a || 0, B: b || 0, C: c || 0, D: d || 0 } });
  }
  return table;
}

function judge(table, { checkRatio = true } = {}) {
  const problems = [];
  const entries = [...table.entries()];
  if (!entries.length) return ["没有采到任何职业数据（解析失败？）"];
  for (const [name, row] of entries) {
    if (row.deaths > MAX_DEATHS) problems.push(`${name} 平均 ${row.deaths} 死 > 上限 ${MAX_DEATHS}`);
    const segTotal = row.seg.A + row.seg.B + row.seg.C + row.seg.D;
    if (segTotal > 0) {
      const share = row.seg.A / segTotal;
      if (share > SEG_SHARE_MAX) {
        problems.push(`${name} A 段（1–10 关）占 ${(share * 100).toFixed(0)}% > ${(SEG_SHARE_MAX * 100).toFixed(0)}%（难度全压在开局）`);
      }
    }
  }
  const values = entries.map(([, row]) => row.deaths).filter((v) => v > 0);
  // 单种子方差能到 2.6 倍（战士 13 / 法师 5），样本太少时这条只会制造假红，直接跳过。
  if (!checkRatio) return problems;
  if (values.length >= 2) {
    const ratio = Math.max(...values) / Math.min(...values);
    if (ratio > RATIO_MAX) problems.push(`职业极差 ${ratio.toFixed(2)} 倍 > ${RATIO_MAX}（最难/最易）`);
  }
  return problems;
}

// 0.11.257：结构摘要。总死数对局部系数不敏感（三次实验 12.6–15.0），
// 真正能反映「体验在哪一段崩」的是段占比，所以表后再打一列结构。
function printStructure(table) {
  const rows = [...table.entries()].map(([name, row]) => {
    const segTotal = row.seg.A + row.seg.B + row.seg.C + row.seg.D;
    if (!segTotal) return `${name} —`;
    return `${name} A ${((row.seg.A / segTotal) * 100).toFixed(0)}% / D ${((row.seg.D / segTotal) * 100).toFixed(0)}%`;
  });
  process.stdout.write(`[main-band] 结构：${rows.join(" · ")}
`);
}

function printTable(table) {
  const pad = (text, width) => String(text).padEnd(width, " ");
  process.stdout.write(
    `\n${pad("职业", 8)}${pad("总死", 8)}${pad("A 1-10", 9)}${pad("B 11-30", 9)}${pad("C 31-60", 9)}${pad("D 61-100", 10)}\n`
  );
  for (const [name, row] of table) {
    process.stdout.write(
      `${pad(name, 8)}${pad(row.deaths.toFixed(1), 8)}${pad(row.seg.A.toFixed(1), 9)}${pad(row.seg.B.toFixed(1), 9)}${pad(row.seg.C.toFixed(1), 9)}${pad(row.seg.D.toFixed(1), 10)}\n`
    );
  }
}

async function main() {
  if (MOCK) {
    const table = mockTable(MOCK);
    printTable(table);
    printStructure(table);
    const problems = judge(table);
    if (problems.length) {
      for (const item of problems) process.stdout.write(`[main-band] FAIL ${item}\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write(`[main-band] PASS ${table.size} 职业全部在带内\n`);
    return;
  }

  process.stdout.write(`[main-band] 主线 1–100 关 · 档位 ${TIER} · 职业 ${CLASSES.join("/")} · ${SEEDS} 种子\n`);
  const totals = new Map();
  for (let i = 0; i < SEEDS; i += 1) {
    const seed = SEED_POOL[i] ?? String(i * 97 + 1);
    process.stdout.write(`[main-band] 采样 seed=${seed || "默认"} …\n`);
    const rows = parseRun(await runSeed(seed));
    for (const [name, row] of rows) {
      if (!totals.has(name)) totals.set(name, { deaths: 0, seg: { A: 0, B: 0, C: 0, D: 0 } });
      const acc = totals.get(name);
      acc.deaths += row.deaths;
      for (const key of ["A", "B", "C", "D"]) acc.seg[key] += row.seg[key];
    }
  }
  for (const acc of totals.values()) {
    acc.deaths /= SEEDS;
    for (const key of ["A", "B", "C", "D"]) acc.seg[key] /= SEEDS;
  }

  printTable(totals);
  printStructure(totals);
  const problems = judge(totals, { checkRatio: SEEDS >= 3 });
  if (problems.length) {
    for (const item of problems) process.stdout.write(`[main-band] FAIL ${item}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`[main-band] PASS ${totals.size} 职业全部在带内\n`);
}

main().catch((error) => {
  process.stderr.write(`[main-band] 异常：${error.message}\n`);
  process.exitCode = 1;
});
