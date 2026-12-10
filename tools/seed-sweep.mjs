#!/usr/bin/env node
// 多种子巡检：批量跑 balance-sim，统计三职业死亡与「后段承伤/最大生命」峰值。
// 用法：node tools/seed-sweep.mjs --seeds=20 [--seed-from=1] [--from=51] [--classes=warrior,mage,taoist]
// 说明：只读分析工具，不改游戏数值；每次调用 balance-sim 会写临时 CSV 到系统临时目录。
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const args = process.argv.slice(2);
const argValue = (name, fallback = null) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const SEEDS = Math.max(1, Number(argValue("seeds", "20")) || 20);
// 0.11.25：新增 --seed-from，支持「接着上一批继续跑」扩大样本量。
// 之前只能从 1 开始，想拿种子 21–100 复核「后段 0 死」只能重跑前 20 个。
const SEED_FROM = Math.max(1, Number(argValue("seed-from", "1")) || 1);
const FROM = Math.max(1, Number(argValue("from", "51")) || 51);
const CLASSES = argValue("classes", "warrior,mage,taoist")
  .split(",")
  .map((s) => s.trim());

const fmt = (n) => (Number.isFinite(n) ? n.toFixed(1) : "-");
// 0.11.21：把「死在哪几关」压成一行，最多列 3 个主力关卡，其余合并成「其他」。
const stageBreakdown = (map) => {
  if (!map.size) return "-";
  const list = [...map.entries()].sort((a, b) => b[1] - a[1]);
  const shown = list
    .slice(0, 3)
    .map(([stage, n]) => `F${stage}:${n}`)
    .join(" ");
  const rest = list.slice(3).reduce((sum, [, n]) => sum + n, 0);
  return rest > 0 ? `${shown} 其他:${rest}` : shown;
};

function sweepSeed(seed) {
  const out = join(tmpdir(), `oneknife-seed-${seed}.csv`);
  const extra = (process.env.SIM_ARGS || "").split(/\s+/).filter(Boolean);
  execFileSync("node", ["tests/balance-sim.mjs", `--seed=${seed}`, `--out=${out}`, ...extra], {
    cwd: ROOT,
    stdio: "ignore"
  });
  const lines = readFileSync(out, "utf8").trim().split("\n");
  if (existsSync(out)) unlinkSync(out);
  const header = lines[0].split(",");
  const idx = Object.fromEntries(header.map((key, i) => [key, i]));
  const rows = lines.slice(1).map((line) => {
    const cells = line.split(",");
    return {
      classId: cells[idx.classId],
      index: Number(cells[idx.index]) + 1,
      deaths: Number(cells[idx.deaths]),
      // 0.11.26 口径修正：峰值承伤必须把全部来源加起来。0.11.24 加了 threat 桶、
      // 0.11.26 把首领红圈拆成 hazard 桶之后，这里仍在只加「普通+精英+首领」三项，
      // 导致 heat/storm 的直伤与红圈伤害被漏计，峰值承伤被低估（越到后段越明显）。
      // 旧 CSV 没有这两列时按 0 处理，保证还能读历史文件。
      taken:
        Number(cells[idx.normalDamage]) +
        Number(cells[idx.eliteDamage]) +
        Number(cells[idx.bossDamage]) +
        (idx.summonDamage === undefined ? 0 : Number(cells[idx.summonDamage])) +
        (idx.hazardDamage === undefined ? 0 : Number(cells[idx.hazardDamage])) +
        (idx.threatDamage === undefined ? 0 : Number(cells[idx.threatDamage])),
      maxHp: Number(cells[idx.maxHp]) || 1,
      // 0.11.12：关内最低血量（%），旧 CSV 可能没有这两列，取 NaN 时跳过。
      minHp: idx.minHpPct === undefined ? NaN : Number(cells[idx.minHpPct])
    };
  });
  return rows;
}

const stats = Object.fromEntries(
  CLASSES.map((c) => [
    c,
    {
      deaths: 0,
      lateDeaths: 0,
      stages: 0,
      worst: 0,
      worstAt: "",
      hurt: 0,
      below25: 0,
      below50: 0,
      lowHp: 100,
      lowHpAt: "",
      // 0.11.21：死亡按关分布。只报「总死亡 N」会被前段单个尖峰独吞，
      // 后段 0 死的职业看起来也像「本来就会死」——这里把死在哪几关直接打出来。
      byStage: new Map()
    }
  ])
);

for (let seed = SEED_FROM; seed < SEED_FROM + SEEDS; seed += 1) {
  for (const row of sweepSeed(seed)) {
    const slot = stats[row.classId];
    if (!slot) continue;
    slot.deaths += row.deaths;
    if (row.deaths > 0) slot.byStage.set(row.index, (slot.byStage.get(row.index) || 0) + row.deaths);
    if (row.index >= FROM) {
      slot.stages += 1;
      slot.lateDeaths += row.deaths;
      const ratio = row.taken / row.maxHp;
      if (ratio > slot.worst) {
        slot.worst = ratio;
        slot.worstAt = `F${row.index}`;
      }
      if (ratio >= 0.8) slot.hurt += 1;
      if (Number.isFinite(row.minHp)) {
        if (row.minHp < 25) slot.below25 += 1;
        if (row.minHp < 50) slot.below50 += 1;
        if (row.minHp < slot.lowHp) {
          slot.lowHp = row.minHp;
          slot.lowHpAt = `F${row.index}`;
        }
      }
    }
  }
}

const seedLabel = SEED_FROM === 1 ? `1–${SEEDS}` : `${SEED_FROM}–${SEED_FROM + SEEDS - 1}`;
console.log(`多种子巡检：seed ${seedLabel}（${SEEDS} 个种子），统计 F${FROM}+`);
console.log("职业\t总死亡\t死亡关分布\t后段死亡\t后段关次\t峰值承伤/生命\t峰值关\t≥80%关次\t跌破25%\t跌破50%\t最低血量");
for (const [classId, s] of Object.entries(stats)) {
  console.log(
    `${classId}\t${s.deaths}\t${stageBreakdown(s.byStage)}\t${s.lateDeaths}\t${s.stages}\t${fmt(s.worst * 100)}%\t${
      s.worstAt || "-"
    }\t${s.hurt}\t` + `${s.below25}\t${s.below50}\t${Number.isFinite(s.lowHp) ? s.lowHp.toFixed(1) + "%" : "-"}(${s.lowHpAt || "-"})`
  );
}
