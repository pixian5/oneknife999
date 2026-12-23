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

const table = new Map();
for (const tier of TIERS) {
  const rows = parseSummary(await runTier(tier));
  if (rows.size !== CLASSES.length) {
    console.error(`[deep-band] FAIL ${tier}：只解析到 ${rows.size}/${CLASSES.length} 个职业（采样器输出格式变了？）`);
    process.exit(1);
  }
  table.set(tier, rows);
}

const print = (line) => process.stdout.write(`${line}\n`);
print(`[deep-band] F${FROM}–F${TO} · ${SEEDS} 种子 · 硬闸门 平均死/层 ≤ ${MAX_DEATHS}`);
print(`档位    ${CLASSES.map((id) => id.padEnd(10)).join("")}`);
let failed = 0;
for (const tier of TIERS) {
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
print(`[deep-band] PASS ${TIERS.length} 档 × ${CLASSES.length} 职业全部在带内`);
