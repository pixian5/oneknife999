#!/usr/bin/env node
// 0.11.194 §4 平衡矩阵：把 HANDOFF §4 里「未拍板但可以先出数据」的四个旋钮，
// 在固定种子批上跑一遍，输出一张可对照的 Markdown 表（只读，不改任何游戏数值）。
//
// 用法：node tools/balance-matrix.mjs [--seeds=20] [--classes=warrior,mage,taoist]
// 口径：每次调用 tests/balance-sim.mjs（正式速度、精英、威胁、毒、补给全开），读它导出的 CSV 自行聚合，
// 不解析屏幕表格文本——屏幕输出会随版本改排版，CSV 列名才是稳定契约。
import { execFileSync } from "node:child_process";
import { readFileSync, unlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const SEEDS = Math.max(1, Number(argValue("seeds", "20")) || 20);
// --only=a,b 只跑指定 key（全量 11 个配置要 6 分钟，补跑组合时别重跑整张表）。
const ONLY = argValue("only", "")
  .split(",")
  .map((row) => row.trim())
  .filter(Boolean);
const CLASSES = argValue("classes", "warrior,mage,taoist")
  .split(",")
  .map((row) => row.trim())
  .filter(Boolean);

// 配置矩阵：key 只用于表格标签，env 直接透传给模拟器。
// 注意 base 必须留空 env，否则「对照组」就不是线上口径了。
const CONFIGS = [
  { key: "baseline", label: "现状（对照组）", env: {} },
  { key: "f4-78", label: "F4 首领攻击 112→78", env: { BOSS_ATK_BY_STAGE: "4:78" } },
  { key: "f4-90", label: "F4 首领攻击 112→90", env: { BOSS_ATK_BY_STAGE: "4:90" } },
  // 0.11.204：F4 血连续递增（3000→3068→3135→3203）但攻击 78→112 后连续三关不变，疑为提前吃档；
  // 补一个插值候选，验证「F4 应约为 95」而不是直接跳到 112。
  { key: "f4-95", label: "F4 首领攻击 112→95（插值）", env: { BOSS_ATK_BY_STAGE: "4:95" } },
  { key: "no-poison", label: "首领毒叠层关闭（上界）", env: { NO_BOSS_POISON: "1" } },
  { key: "cap-1", label: "后段药水硬上限 1 瓶", env: { LATE_POTION_CAP: "1" } },
  { key: "chase-1.15", label: "首领追击 1.15（全关）", env: { BOSS_CHASE: "1.15" } },
  { key: "chase-1.15-f51", label: "首领追击 1.15（仅 F51+）", env: { BOSS_CHASE: "1.15", BOSS_CHASE_FROM: "51" } },
  // 0.11.195 §4-5：道士普攻从 kind="普通"（按近战吃 meleeReflect 反噬）改成专属远程 kind 后的对照。
  { key: "taoist-ranged", label: "道士普攻改远程 kind", env: { TAOIST_KIND: "道符" } },
  // 0.11.195 §4-7：单点旋钮对后段全部无效（见 1203 文档），这里跑「组合」——
  // 药水硬上限压住「5 瓶药全额兑付」，首领追击让首领真的走到玩家身边，两条同时开才可能出后段死亡。
  {
    key: "cap1+chase1.15f51",
    label: "药水上限1瓶 + 追击1.15(F51+)",
    env: { LATE_POTION_CAP: "1", BOSS_CHASE: "1.15", BOSS_CHASE_FROM: "51" }
  },
  {
    key: "cap1+chase1.05f51",
    label: "药水上限1瓶 + 追击1.05(F51+)",
    env: { LATE_POTION_CAP: "1", BOSS_CHASE: "1.05", BOSS_CHASE_FROM: "51" }
  },
  {
    key: "cap1+chase1.15f51+f4-90",
    label: "上限1瓶 + 追击1.15(F51+) + F4→90",
    env: { LATE_POTION_CAP: "1", BOSS_CHASE: "1.15", BOSS_CHASE_FROM: "51", BOSS_ATK_BY_STAGE: "4:90" }
  },
  // 0.11.198 §4-8：后段「破甲」——第 51 关起首领攻击有 X 比例无视防御减免。
  // 这是唯一能定向打「高防御战士」的旋钮（法师/道士本来就不吃首领普攻，破甲对他们无影响）。
  { key: "pierce-0.5", label: "首领破甲 50%（F51+）", env: { BOSS_ARMOR_PIERCE: "0.5" } },
  { key: "pierce-1", label: "首领破甲 100%（F51+，防御全失效）", env: { BOSS_ARMOR_PIERCE: "1" } },
  {
    key: "cap1+pierce-0.6",
    label: "药水上限1瓶 + 破甲60%(F51+)",
    env: { LATE_POTION_CAP: "1", BOSS_ARMOR_PIERCE: "0.6" }
  },
  { key: "cap1+pierce-1", label: "药水上限1瓶 + 破甲100%(F51+)", env: { LATE_POTION_CAP: "1", BOSS_ARMOR_PIERCE: "1" } },
  // 0.11.199 §4-9：首领灰烬形态（残血 ≤50% 攻击 ×X）。破甲被防御减免吃掉，这条不会——只影响打首领那一段。
  { key: "phase-1.2", label: "首领残血形态 攻击×1.2", env: { BOSS_ASHEN_PHASE: "1.2" } },
  { key: "phase-1.4", label: "首领残血形态 攻击×1.4", env: { BOSS_ASHEN_PHASE: "1.4" } },
  { key: "phase-1.4+cap1", label: "首领残血×1.4 + 药水上限1瓶", env: { BOSS_ASHEN_PHASE: "1.4", LATE_POTION_CAP: "1" } },
  // 0.11.200 §4-10：法师保命工具（只对法师生效）。基线法师 25 死全在前段，这里量化「缺一个保命键」的收益。
  { key: "mage-shield", label: "法师护盾（受击减 40%，冷却 8s）", env: { MAGE_SHIELD: "0.4" } },
  { key: "mage-blink", label: "法师闪避 25%", env: { MAGE_BLINK: "0.25" } },
  { key: "mage-both", label: "法师护盾40% + 闪避25%", env: { MAGE_SHIELD: "0.4", MAGE_BLINK: "0.25" } },
  // 0.11.200 落地版：致命一击留 1 血 + 驱毒，45 秒冷却（= 线上「余烬护体」口径）。
  { key: "mage-ember45", label: "法师余烬护体 45s + 驱毒", env: { MAGE_LASTSTAND_CD: "45", MAGE_LASTSTAND_CLEAN: "1" } },
  {
    key: "mage-ember45+shield",
    label: "法师余烬护体45s + 护盾40%",
    env: { MAGE_LASTSTAND_CD: "45", MAGE_LASTSTAND_CLEAN: "1", MAGE_SHIELD: "0.4" }
  },
  // 0.11.198 §4-9：破甲无效后把怀疑移到「回复侧」——后段每瓶药只回 0.32×X 的生命池。
  { key: "heal-0.5", label: "后段药水回复 50%（F51+）", env: { LATE_POTION_HEAL: "0.5" } },
  { key: "heal-0", label: "后段药水回复 0（药水失效上界）", env: { LATE_POTION_HEAL: "0" } },
  {
    key: "cap1+heal-0.5",
    label: "药水上限1瓶 + 后段回复50%",
    env: { LATE_POTION_CAP: "1", LATE_POTION_HEAL: "0.5" }
  },
  {
    key: "cap1+heal-0.5+pierce-1",
    label: "上限1瓶 + 回复50% + 破甲100%",
    env: { LATE_POTION_CAP: "1", LATE_POTION_HEAL: "0.5", BOSS_ARMOR_PIERCE: "1" }
  }
];

const CLASS_LABEL = { warrior: "战士", mage: "法师", taoist: "道士" };
// 后段 = 61–100 关（HANDOFF 里 D 段口径）。
const D_START = 60;
const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round1 = (n) => Math.round(n * 10) / 10;

function runOne(config, seed) {
  const out = join(tmpdir(), `oneknife-matrix-${config.key}-${seed}.csv`);
  execFileSync(
    process.execPath,
    [join(ROOT, "tests", "balance-sim.mjs"), `--seed=${seed}`, `--classes=${CLASSES.join(",")}`, `--out=${out}`],
    { cwd: ROOT, env: { ...process.env, ...config.env }, stdio: "ignore" }
  );
  const text = readFileSync(out, "utf8");
  if (existsSync(out)) unlinkSync(out);
  const [header, ...rows] = text.trim().split("\n");
  const cols = header.split(",");
  const index = Object.fromEntries(cols.map((name, position) => [name, position]));
  return rows
    .map((line) => line.split(","))
    .map((cells) => ({
      classId: cells[index.classId],
      stage: num(cells[index.index]) + 1,
      deaths: num(cells[index.deaths]),
      bossDamage: num(cells[index.bossDamage]),
      normalDamage: num(cells[index.normalDamage]),
      eliteDamage: num(cells[index.eliteDamage]),
      summonDamage: num(cells[index.summonDamage]),
      hazardDamage: num(cells[index.hazardDamage]),
      minHpPct: num(cells[index.minHpPct]),
      reflect: num(cells[index.reflectDamage])
    }));
}

function emptyStat() {
  return {
    deaths: 0,
    earlyDeaths: 0,
    midDeaths: 0,
    lateDeaths: 0,
    seedsWithLateDeath: 0,
    lateBossDamage: 0,
    lateAllDamage: 0,
    lateStagesUnder25: 0,
    lateStagesUnder50: 0,
    lateStages: 0,
    worstLateMinHp: 100,
    f4BossDamage: 0,
    f4Deaths: 0,
    reflectTotal: 0,
    allDamage: 0
  };
}

function collect(config) {
  const stats = Object.fromEntries(CLASSES.map((id) => [id, emptyStat()]));
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const rows = runOne(config, seed);
    const perClassLateDeath = new Set();
    for (const row of rows) {
      const stat = stats[row.classId];
      if (!stat) continue;
      stat.deaths += row.deaths;
      stat.reflectTotal += row.reflect;
      stat.allDamage += row.normalDamage + row.eliteDamage + row.bossDamage + row.summonDamage + row.hazardDamage;
      if (row.stage <= 30) stat.earlyDeaths += row.deaths;
      else if (row.stage <= 60) stat.midDeaths += row.deaths;
      else stat.lateDeaths += row.deaths;
      if (row.stage === 4) {
        stat.f4BossDamage += row.bossDamage;
        stat.f4Deaths += row.deaths;
      }
      if (row.stage > D_START) {
        stat.lateStages += 1;
        stat.lateAllDamage += row.normalDamage + row.eliteDamage + row.bossDamage + row.summonDamage + row.hazardDamage;
        stat.lateBossDamage += row.bossDamage;
        if (row.minHpPct < 25) stat.lateStagesUnder25 += 1;
        if (row.minHpPct < 50) stat.lateStagesUnder50 += 1;
        if (row.minHpPct < stat.worstLateMinHp) stat.worstLateMinHp = Math.round(row.minHpPct * 10) / 10;
        if (row.deaths > 0) perClassLateDeath.add(row.classId);
      }
    }
    for (const classId of perClassLateDeath) stats[classId].seedsWithLateDeath += 1;
  }
  return stats;
}

function main() {
  const results = [];
  for (const config of CONFIGS.filter((row) => ONLY.length === 0 || ONLY.includes(row.key))) {
    const started = Date.now();
    const stats = collect(config);
    results.push({ config, stats });
    console.error(`[matrix] ${config.key} done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }

  const lines = [];
  lines.push(`# §4 平衡矩阵（${SEEDS} 种子 × ${CLASSES.length} 职业）`);
  lines.push("");
  lines.push("> 生成：`node tools/balance-matrix.mjs --seeds=" + SEEDS + "`（只读模拟，不改线上数值）");
  lines.push("");
  lines.push("## 总死亡与分段死亡");
  lines.push("");
  lines.push("| 配置 | " + CLASSES.map((id) => `${CLASS_LABEL[id] || id} 总死`).join(" | ") + " | 后段死亡（61–100） |");
  lines.push("| --- | " + CLASSES.map(() => "---").join(" | ") + " | --- |");
  for (const { config, stats } of results) {
    const late = CLASSES.map((id) => stats[id].lateDeaths).reduce((a, b) => a + b, 0);
    lines.push(`| ${config.label} | ` + CLASSES.map((id) => stats[id].deaths).join(" | ") + ` | ${late} |`);
  }
  lines.push("");
  lines.push("## 后段承伤：首领占比 / 最低血线 / 跌破 25% 的关数");
  lines.push("");
  lines.push(
    "| 配置 | " +
      CLASSES.map((id) => `${CLASS_LABEL[id] || id} 首领占比`).join(" | ") +
      " | " +
      CLASSES.map((id) => `${CLASS_LABEL[id] || id} 最低血`).join(" | ") +
      " | " +
      CLASSES.map((id) => `${CLASS_LABEL[id] || id} <25% 关`).join(" | ") +
      " |"
  );
  lines.push(
    "| --- | " +
      Array(CLASSES.length * 3)
        .fill("---")
        .join(" | ") +
      " |"
  );
  for (const { config, stats } of results) {
    const share = (stat) => (stat.lateAllDamage > 0 ? `${round1((stat.lateBossDamage / stat.lateAllDamage) * 100)}%` : "-");
    lines.push(
      `| ${config.label} | ` +
        CLASSES.map((id) => share(stats[id])).join(" | ") +
        " | " +
        CLASSES.map((id) => `${stats[id].worstLateMinHp}%`).join(" | ") +
        " | " +
        CLASSES.map((id) => stats[id].lateStagesUnder25).join(" | ") +
        " |"
    );
  }
  lines.push("");
  lines.push("## F4（红沙大漠前一张图）首领压力");
  lines.push("");
  lines.push(
    "| 配置 | " +
      CLASSES.map((id) => `${CLASS_LABEL[id] || id} F4 承伤`).join(" | ") +
      " | " +
      CLASSES.map((id) => `${CLASS_LABEL[id] || id} F4 死亡`).join(" | ") +
      " |"
  );
  lines.push(
    "| --- | " +
      Array(CLASSES.length * 2)
        .fill("---")
        .join(" | ") +
      " |"
  );
  for (const { config, stats } of results) {
    lines.push(
      `| ${config.label} | ` +
        CLASSES.map((id) => stats[id].f4BossDamage).join(" | ") +
        " | " +
        CLASSES.map((id) => stats[id].f4Deaths).join(" | ") +
        " |"
    );
  }
  lines.push("");
  lines.push("## 反伤占比（全百图：带 meleeReflect 的怪反噬给玩家的伤害）");
  lines.push("");
  lines.push(
    "| 配置 | " +
      CLASSES.map((id) => `${CLASS_LABEL[id] || id} 反伤合计`).join(" | ") +
      " | " +
      CLASSES.map((id) => `${CLASS_LABEL[id] || id} 占比`).join(" | ") +
      " |"
  );
  lines.push(
    "| --- | " +
      Array(CLASSES.length * 2)
        .fill("---")
        .join(" | ") +
      " |"
  );
  for (const { config, stats } of results) {
    lines.push(
      `| ${config.label} | ` +
        CLASSES.map((id) => stats[id].reflectTotal).join(" | ") +
        " | " +
        CLASSES.map((id) => (stats[id].allDamage > 0 ? `${round1((stats[id].reflectTotal / stats[id].allDamage) * 100)}%` : "-")).join(
          " | "
        ) +
        " |"
    );
  }
  console.log(lines.join("\n"));
}

main();
