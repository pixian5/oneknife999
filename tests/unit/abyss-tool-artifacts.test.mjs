// 0.11.343 深层模拟工具链契约：本轮给 abyss-play-sim 加了三样东西——
//   ① `死药` 列（死亡瞬间背包剩余药水）：0.11.342 的供需算式「供给 = 1 + 药 × 32%」只有
//      「死时药已喝光」才成立，若死时包里还有药，加供给就是无效动作；
//   ② `--json=` / `--csv=` 落盘，供 tools/abyss-diff.mjs 做前后对照（人肉抄表抄错过一次口径）；
//   ③ tools/abyss-diff.mjs：口径核验 + 区间/逐层差异。
// 这里锁四件事：死药读数口径正确、落盘产物带 meta 与药水口径、diff 能比对且拒绝跨口径比较、
// 药水基础回复比例是显式常量（防止再出现「每瓶回 100%」那种凭印象的口径错误）。
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const tool = readFileSync(new URL("../../tools/abyss-play-sim.mjs", import.meta.url), "utf8");
const diffPath = fileURLToPath(new URL("../../tools/abyss-diff.mjs", import.meta.url));

test("死亡瞬间药水数：按关清零 + 死亡时累加 + sample 透出 deathPotion", () => {
  // 每关清零（跨层累计会让读数全废）。
  assert.match(sim, /player\.deathPotionSum = 0;/, "deathPotionSum 必须在每图重置段清零");
  // 死亡唯一收口处累加死亡瞬间背包药水。
  assert.match(
    sim,
    /player\.deathPotionSum = \(player\.deathPotionSum \|\| 0\) \+ \(player\.potion \|\| 0\);/,
    "handleDeath 必须累加死亡瞬间背包药水"
  );
  // 透出到单图明细，且无死亡时记 0（否则「没死」会被算成「死时 0 瓶」）。
  assert.match(sim, /deathPotion: stats0\.deaths > 0 \?/, "无死亡的图必须记 0，不能把 0 平均进去");
  // 工具有对应列与集合。
  assert.match(tool, /deathPotion: avg\(samples/, "工具必须对死亡瞬间药水求均值");
  assert.match(tool, /死药/, "表头必须出现「死药」列名");
});

test("药水基础回复比例是显式常量，工具表尾注直接引用它", () => {
  assert.match(sim, /export const POTION_BASE_HEAL_RATIO = 0\.32;/, "0.32 必须作为导出的常量存在");
  assert.match(sim, /return POTION_BASE_HEAL_RATIO \* late \* tierHeal;/, "potionHealRatio 必须用该常量，不能再写裸数字");
  assert.match(tool, /POTION_BASE_HEAL_RATIO \* 100/, "表尾注必须打印真实回复比例，防止再凭印象写成 100%");
});

test("--json / --csv 落盘带 meta（层段/档位/职业/种子数/药水口径）", () => {
  assert.match(tool, /--json/, "工具必须支持 --json=");
  assert.match(tool, /--csv/, "工具必须支持 --csv=");
  for (const key of ["potionBaseHealRatio", "rangeProb", "walls", "classId", "seeds"]) {
    assert.match(tool, new RegExp(`${key}`), `落盘 meta 必须含 ${key}，否则 diff 无法核验是不是同一个实验`);
  }
});

test("abyss-diff：同口径能比、跨口径必须硬失败", () => {
  const dir = mkdtempSync(join(tmpdir(), "abyss-diff-"));
  const meta = {
    from: 255,
    to: 256,
    tier: "ashen",
    classId: "warrior",
    seeds: 8,
    baseSeed: 20261022,
    runSeed: 20261022,
    carry: true,
    blessings: true,
    potionBaseHealRatio: 0.32,
    rangeProb: { p: 0.5, lo: 0.3, hi: 0.7, n: 16 },
    walls: [255]
  };
  const rows = [
    { floor: 255, prob: 0.9, pool: 3.2, bossPool: 2, reflectPct: 18, potion: 6.8, deathPotion: 0 },
    { floor: 256, prob: 0, pool: 2.4, bossPool: 1.6, reflectPct: 0, potion: 5.1, deathPotion: 0 }
  ];
  const basePath = join(dir, "base.json");
  const nextPath = join(dir, "next.json");
  const otherPath = join(dir, "other.json");
  writeFileSync(basePath, JSON.stringify({ ...meta, rows }));
  writeFileSync(
    nextPath,
    JSON.stringify({ ...meta, rangeProb: { ...meta.rangeProb, p: 0.1 }, walls: [], rows: [{ ...rows[0], prob: 0.2, pool: 2.6 }, rows[1]] })
  );
  // 跨口径（种子数不同）必须拒绝比较，退出码 1。
  writeFileSync(otherPath, JSON.stringify({ ...meta, seeds: 4, rows }));

  const same = spawnSync(process.execPath, [diffPath, basePath, nextPath], { encoding: "utf8" });
  assert.equal(same.status, 0, `同口径应正常退出，stderr=${same.stderr}`);
  assert.match(same.stdout, /区间死亡概率/, "必须打印区间汇总");
  assert.match(same.stdout, /F255/, "必须列出发生变化（|Δ死%| 超门限）的层");

  const cross = spawnSync(process.execPath, [diffPath, basePath, otherPath], { encoding: "utf8" });
  assert.equal(cross.status, 1, "跨口径（种子数不同）必须硬失败，不能静默出对照结论");
  assert.match(cross.stderr, /口径不一致/, "失败时必须说明是口径问题");
});

// 0.11.346：默认窗口必须是 240–330。
// F321 起跑是 0.11.331 之前的窄层段遗留，任何「不传 --from」的调用都会得到伪影读数
// （0.11.343 的「远程深层 0 死」就是窄层段 + 单种子的伪影）。默认值被改回去必须立刻变红。
test("模拟器默认窗口是 240–330，不是旧的 321 起跑", () => {
  const sim = readFileSync(new URL("../../tools/abyss-play-sim.mjs", import.meta.url), "utf8");
  assert.match(sim, /const FROM = Math\.max\(1, Math\.floor\(Number\(argValue\("from", "240"\)\)/, "默认起跑层被改回去了");
  assert.match(sim, /const TO = Math\.max\(FROM, Math\.floor\(Number\(argValue\("to", "330"\)\)/, "默认结束层不是 330");
  // 表头必须打印本次窗口，读结论时不会脱离层段上下文。
  assert.match(sim, /\[abyss-play-sim\] F\$\{FROM\}–F\$\{TO\}/, "表头没打印本次窗口");
});
