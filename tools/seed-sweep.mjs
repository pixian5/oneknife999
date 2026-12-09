#!/usr/bin/env node
// 多种子巡检：批量跑 balance-sim，统计三职业死亡与「后段承伤/最大生命」峰值。
// 用法：node tools/seed-sweep.mjs --seeds=20 [--from=51] [--classes=warrior,mage,taoist]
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
const FROM = Math.max(1, Number(argValue("from", "51")) || 51);
const CLASSES = argValue("classes", "warrior,mage,taoist").split(",").map((s) => s.trim());

const fmt = (n) => (Number.isFinite(n) ? n.toFixed(1) : "-");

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
      taken:
        Number(cells[idx.normalDamage]) + Number(cells[idx.eliteDamage]) + Number(cells[idx.bossDamage]),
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
    { deaths: 0, lateDeaths: 0, stages: 0, worst: 0, worstAt: "", hurt: 0, below25: 0, below50: 0, lowHp: 100, lowHpAt: "" }
  ])
);

for (let seed = 1; seed <= SEEDS; seed += 1) {
  for (const row of sweepSeed(seed)) {
    const slot = stats[row.classId];
    if (!slot) continue;
    slot.deaths += row.deaths;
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

console.log(`多种子巡检：seed 1–${SEEDS}，统计 F${FROM}+`);
console.log("职业\t总死亡\t后段死亡\t后段关次\t峰值承伤/生命\t峰值关\t≥80%关次\t跌破25%\t跌破50%\t最低血量");
for (const [classId, s] of Object.entries(stats)) {
  console.log(
    `${classId}\t${s.deaths}\t${s.lateDeaths}\t${s.stages}\t${fmt(s.worst * 100)}%\t${s.worstAt || "-"}\t${s.hurt}\t` +
      `${s.below25}\t${s.below50}\t${Number.isFinite(s.lowHp) ? s.lowHp.toFixed(1) + "%" : "-"}(${s.lowHpAt || "-"})`
  );
}
if (false)
for (const [classId, s] of Object.entries(stats)) {
  console.log(
    `${classId}\t${s.deaths}\t${s.lateDeaths}\t${s.stages}\t${fmt(s.worst * 100)}%\t${s.worstAt || "-"}\t${s.hurt}`
  );
}
