#!/usr/bin/env node
// 0.11.250：深层目标带闸门（Deep Band Gate）。
//
// 背景：0.11.248–0.11.249 的深层系数全部靠「人工读 tools/abyss-play-sim.mjs 的日志」验收，
// 一旦有人改了 DEEP_DMG_BY_CLASS / capDeepHit / potionRules，没有任何东西会拦住「死亡数回到每层一次」。
// 本脚本把三档 × 三职业的采样收成一张表，并按阈值断言——10 种子跑完约 30–40 秒，
// 足够放进发布前流程（不进 `npm run check`：那里只做静态检查）。
//
// 用法：
//   npm run deep:band                       # 三档 × 三职业 × 10 种子
//   node tools/deep-band.mjs --seeds=4 --from=311 --to=330
//   node tools/deep-band.mjs --tiers=normal,ember
//
// 闸门（可调）：
//   - 硬闸门：任一档任一职业「平均死/层」> 0.7 → FAIL。0.7 是 0.11.249 选系数的上限
//     （最差档灰烬法师 0.7），再高就是「每层必死一次」的死亡循环。
//   - 报告项：最低血最差。死亡一次就会归零，所以它只作报告，不作闸门
//     （0 死才可能 >0，见 0.11.247 的法师 16%）。
//   - 0.11.253 新增「档位单调」闸门：同职业下 常规 ≤ 烬火 ≤ 灰烬 不得倒挂，
//     且最难档的均值必须比中间档明显更狠（≥ MONO_GAP）。0.11.252 之前灰烬道士 0.5
//     与烬火道士 0.5 打平——那只靠人眼看表才发现，现在由闸门拦。
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const TIERS = String(argValue("tiers", "normal,ember,ashen"))
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const CLASSES = String(argValue("classes", "warrior,mage,taoist"))
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const FROM = Number(argValue("from", "311")) || 311;
const TO = Number(argValue("to", "330")) || 330;
const SEEDS = Math.max(1, Math.min(20, Number(argValue("seeds", "10")) || 10));
// 0.11.250：单档单职业的死亡上限。改这个值等于放宽验收标准，必须同步改 HANDOFF。
// 取 0.8 而不是实测最差的 0.7：10 种子最差是灰烬法师 0.7，但单种子会抖到 0.8 ——
// 闸门要拦「回到每层必死一次」的回归，不是拦种子噪声。显式写 0 也算合法值（不回落默认）。
const MAX_DEATHS = (() => {
  const raw = argValue("max-deaths", "");
  const num = Number(raw);
  return raw !== "" && Number.isFinite(num) ? num : 0.8;
})();

const here = dirname(fileURLToPath(import.meta.url));
const SAMPLER = join(here, "abyss-play-sim.mjs");

// 采样器把自己的行写 stdout、把 runClass 的百图明细静音，所以直接抓 stdout 即可。
const runTier = (tier) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [SAMPLER, `--from=${FROM}`, `--to=${TO}`, `--tier=${tier}`, `--classes=${CLASSES.join(",")}`, `--seeds=${SEEDS}`],
      { cwd: join(here, ".."), env: process.env }
    );
    let out = "";
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.stderr.on("data", (chunk) => {
      out += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`tier=${tier} 采样失败（exit ${code}）\n${out.slice(-2000)}`));
      resolve(out);
    });
  });

// 只认采样器最后那行职业汇总：「warrior：F311–F330 平均每层死亡 0.3 次（10 种子均值…）· 最低血最差 F311 5%」
const parseSummary = (text) => {
  const rows = new Map();
  const re = /^(\w+)：F(\d+)–F(\d+) 平均每层死亡 ([\d.]+) 次.*最低血最差 F(\d+) (\d+)%$/gm;
  let hit;
  while ((hit = re.exec(text))) {
    rows.set(hit[1], { deaths: Number(hit[4]), minFloor: Number(hit[5]), minHp: Number(hit[6]) });
  }
  return rows;
};

// 0.11.253：档位单调闸门。灰烬是「最难档」，它的均值必须至少比中间档高这么多，
// 否则说明有人把两档调成了同一个手感（0.11.252 前灰烬道士与烬火道士都是 0.5）。
const MONO_GAP = 0.05;
const TIER_ORDER = ["normal", "ember", "ashen"];

/** 只对同时出现在 TIERS 里的相邻档位做比较，缺档就跳过（--tiers 子集跑时不误报）。 */
function checkMonotonic(table) {
  const problems = [];
  const present = TIER_ORDER.filter((tier) => table.has(tier));
  for (const classId of CLASSES) {
    for (let i = 1; i < present.length; i += 1) {
      const lo = present[i - 1];
      const hi = present[i];
      const a = table.get(lo).get(classId);
      const b = table.get(hi).get(classId);
      if (!a || !b) continue;
      // 倒挂：更难的档反而死得更少 —— 一定是系数配错。
      if (b.deaths + 1e-9 < a.deaths) {
        problems.push(`${classId}：${hi} ${b.deaths.toFixed(1)} < ${lo} ${a.deaths.toFixed(1)}（倒挂）`);
      }
    }
  }
  // 整体均值：最难档 vs 中间档。只有两档以上时才有意义。
  if (present.length >= 2) {
    const mean = (tier) => {
      const values = CLASSES.map((id) => table.get(tier).get(id)?.deaths ?? 0);
      return values.reduce((sum, v) => sum + v, 0) / values.length;
    };
    const top = present[present.length - 1];
    const mid = present[present.length - 2];
    const gap = mean(top) - mean(mid);
    if (gap < MONO_GAP) {
      problems.push(`${top} 均值 ${mean(top).toFixed(2)} 未比 ${mid} ${mean(mid).toFixed(2)} 高出 ${MONO_GAP}（两档手感塌成一样）`);
    } else {
      process.stdout.write(`[deep-band] 档位梯度 ${mid} ${mean(mid).toFixed(2)} → ${top} ${mean(top).toFixed(2)}（+${gap.toFixed(2)}）\n`);
    }
  }
  return problems;
}

// 0.11.253：--mock 用假数据直接把矩阵喂进闸门（单测用，秒级验证闸门本身会不会响）。
// 格式：--mock="normal:0.1/0/0,ember:0.3/0.4/0.2,ashen:0.3/0.5/0.4"（按 --classes 的顺序）。
const MOCK = argValue("mock", "");
function mockTable(spec) {
  const out = new Map();
  for (const chunk of spec.split(",")) {
    const [tier, values] = chunk.split(":");
    if (!tier || !values) continue;
    const nums = values.split("/").map((v) => Number(v));
    const rows = new Map();
    CLASSES.forEach((classId, index) => {
      rows.set(classId, { deaths: nums[index] ?? 0, minFloor: FROM, minHp: 0 });
    });
    out.set(tier, rows);
  }
  return out;
}

const table = MOCK ? mockTable(MOCK) : new Map();
for (const tier of MOCK ? [] : TIERS) {
  const rows = parseSummary(await runTier(tier));
  if (rows.size !== CLASSES.length) {
    console.error(`[deep-band] FAIL ${tier}：只解析到 ${rows.size}/${CLASSES.length} 个职业（采样器输出格式变了？）`);
    process.exit(1);
  }
  table.set(tier, rows);
}

const print = (line) => process.stdout.write(`${line}\n`);
// 表里真正有数据的档位（--tiers 子集、--mock 都可能少于 TIERS），按固定顺序排。
const RAN = TIER_ORDER.filter((tier) => table.has(tier));
const EXTRA = [...table.keys()].filter((tier) => !TIER_ORDER.includes(tier));
const shown = [...RAN, ...EXTRA];
print(`[deep-band] F${FROM}–F${TO} · ${SEEDS} 种子 · 硬闸门 平均死/层 ≤ ${MAX_DEATHS}`);
print(`档位    ${CLASSES.map((id) => id.padEnd(10)).join("")}`);
let failed = 0;
for (const tier of shown) {
  const rows = table.get(tier);
  const cells = CLASSES.map((classId) => {
    const row = rows.get(classId);
    const bad = row.deaths > MAX_DEATHS;
    if (bad) failed += 1;
    return `${bad ? "✗" : " "}${row.deaths.toFixed(1)}(${row.minHp}%)`.padEnd(10);
  });
  print(`${tier.padEnd(7)} ${cells.join("")}`);
}
if (failed) {
  console.error(`[deep-band] FAIL ${failed} 个「档位 × 职业」超出 ${MAX_DEATHS} 死/层`);
  process.exit(1);
}
const monoProblems = checkMonotonic(table);
if (monoProblems.length) {
  for (const item of monoProblems) console.error(`[deep-band] FAIL 档位单调：${item}`);
  process.exit(1);
}
print(`[deep-band] PASS ${shown.length} 档 × ${CLASSES.length} 职业全部在带内（含档位单调）`);
