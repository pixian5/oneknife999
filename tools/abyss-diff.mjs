#!/usr/bin/env node
// 0.11.343：深层模拟结果对照工具（abyss-play-sim 的 `--json=` 产物专用）。
//
// 为什么需要它：0.11.339–0.11.342 每轮 A/B 都是「跑两遍、人眼看两份长表、手抄数字」，
// 抄错过一次口径（把每瓶药 32% 抄成 100%，据此推出「供给远大于需求却必死」的假结论，
// 白写了一整节诊断）。数字对照必须由机器做，人只负责看结论。
//
// 用法：
//   node tools/abyss-diff.mjs /tmp/base-warrior.json /tmp/new-warrior.json
//   node tools/abyss-diff.mjs a.json b.json --min=0.2      ← 只显示 |Δ死%| ≥ 20 个百分点的层
//
// 输出：
//   1) 口径核验（层段/档位/职业/种子数/药水回复比例/跨层携带/祝福）——不一致直接报错退出；
//   2) 区间汇总（死亡概率、疑墙列表 前→后）；
//   3) 逐层差异，按 |Δ死%| 降序，只列变动超过门限的层。
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const flags = args.filter((arg) => arg.startsWith("--"));
const files = args.filter((arg) => !arg.startsWith("--"));
const flagValue = (name, fallback) => {
  const hit = flags.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

if (files.length !== 2) {
  console.error("用法：node tools/abyss-diff.mjs <基线.json> <对照.json> [--min=0.2]");
  process.exit(2);
}

const load = (path) => {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  // 兼容两种形状：工具当前把 meta 摊平在顶层；将来若改成 { meta, rows } 也能读。
  const meta = raw.meta || raw;
  const rows = raw.rows || [];
  if (!rows.length) throw new Error(`${path} 里没有 rows —— 确认它是 --json= 的产物`);
  return { path, meta, rows };
};

const base = load(files[0]);
const next = load(files[1]);

// 口径不一致的对照没有意义（比如档位不同、种子数不同），必须硬失败。
const CHECK_KEYS = ["from", "to", "tier", "classId", "seeds", "baseSeed", "runSeed", "carry", "blessings", "potionBaseHealRatio"];
const mismatches = CHECK_KEYS.filter((key) => String(base.meta[key]) !== String(next.meta[key]));
if (mismatches.length) {
  console.error("口径不一致，拒绝比较：");
  for (const key of mismatches) console.error(`  ${key}: ${base.meta[key]} → ${next.meta[key]}`);
  process.exit(1);
}

const pct = (value) => `${Math.round((value || 0) * 100)}%`;
const signed = (value, digits = 1) => `${value >= 0 ? "+" : ""}${value.toFixed(digits)}`;
const signedPct = (value) => `${value >= 0 ? "+" : ""}${Math.round(value * 100)}pt`;
const MIN = Number(flagValue("min", "0.1"));

const meta = next.meta;
console.log(
  `口径：F${meta.from}–F${meta.to} · ${meta.tier} · ${meta.classId} · ${meta.seeds} 种子 · ` +
    `药水回复 ${Math.round((meta.potionBaseHealRatio || 0) * 100)}% · 跨层携带 ${meta.carry ? "开" : "关"} · 祝福 ${meta.blessings ? "开" : "关"}`
);
console.log(`基线：${base.path}\n对照：${next.path}\n`);

const summarize = (set) => {
  const rp = set.meta.rangeProb || {};
  return {
    prob: rp.p ?? 0,
    lo: rp.lo ?? 0,
    hi: rp.hi ?? 0,
    n: rp.n ?? 0,
    walls: set.meta.walls || set.rows.filter((row) => row.probLo >= 0.5).map((row) => row.floor)
  };
};
const before = summarize(base);
const after = summarize(next);
console.log(
  `区间死亡概率：${pct(before.prob)}（${pct(before.lo)}–${pct(before.hi)}，n=${before.n}） → ` +
    `${pct(after.prob)}（${pct(after.lo)}–${pct(after.hi)}，n=${after.n}）  差 ${signedPct(after.prob - before.prob)}`
);
const wallsText = (walls) => (walls.length ? walls.map((floor) => `F${floor}`).join(" ") : "无");
console.log(`疑墙：${wallsText(before.walls)}  →  ${wallsText(after.walls)}\n`);

const byFloor = new Map(next.rows.map((row) => [row.floor, row]));
const diffs = [];
for (const row of base.rows) {
  const other = byFloor.get(row.floor);
  if (!other) continue;
  diffs.push({
    floor: row.floor,
    dProb: (other.prob || 0) - (row.prob || 0),
    dPool: (other.pool || 0) - (row.pool || 0),
    dBossPool: (other.bossPool || 0) - (row.bossPool || 0),
    dReflect: (other.reflectPct || 0) - (row.reflectPct || 0),
    dPotion: (other.potion || 0) - (row.potion || 0),
    beforeDeathPotion: row.deathPotion || 0,
    afterDeathPotion: other.deathPotion || 0,
    before: row,
    after: other
  });
}
const visible = diffs.filter((item) => Math.abs(item.dProb) >= MIN).sort((a, b) => Math.abs(b.dProb) - Math.abs(a.dProb));
if (!visible.length) {
  console.log(`没有任何层的 |Δ死%| ≥ ${Math.round(MIN * 100)}pt —— 改动对这段区间无效，不要据此下结论。`);
} else {
  console.log(
    `逐层变化（按 |Δ死%| 降序，门限 ${Math.round(MIN * 100)}pt）：\n` + `层    死%           池         首池       反%       药       死药`
  );
  for (const item of visible) {
    console.log(
      `F${String(item.floor).padEnd(4) || ""} ${`${pct(item.before.prob)}→${pct(item.after.prob)}(${signedPct(item.dProb)})`.padEnd(16)} ` +
        `${`${item.before.pool.toFixed(1)}→${item.after.pool.toFixed(1)}(${signed(item.dPool)})`.padEnd(13)} ` +
        `${`${item.before.bossPool.toFixed(1)}→${item.after.bossPool.toFixed(1)}(${signed(item.dBossPool)})`.padEnd(12)} ` +
        `${`${item.before.reflectPct}%→${item.after.reflectPct}%`.padEnd(11)} ` +
        `${`${item.before.potion.toFixed(1)}→${item.after.potion.toFixed(1)}`.padEnd(11)} ` +
        `${item.beforeDeathPotion.toFixed(1)}→${item.afterDeathPotion.toFixed(1)}`
    );
  }
}

// 附一条口径提醒：死药 > 0 的层加供给毫无意义，必须削爆发；死药 = 0 才是真缺药。
const supplyBound = next.rows.filter((row) => (row.prob || 0) > 0 && row.deathPotion === 0).map((row) => row.floor);
if (supplyBound.length) {
  console.log(`\n死药 = 0（真缺供给，加回复比例/药量才有效）的层：${wallsText(supplyBound)}`);
}
