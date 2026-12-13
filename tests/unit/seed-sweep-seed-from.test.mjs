// 0.11.25 种子起点契约：`tools/seed-sweep.mjs` 新增 --seed-from，让「接着上一批继续跑」
// 成为可能（此前只能从 seed 1 开始，想拿 21–100 复核后段零死就得重跑前 20 个）。
// 这里锁住三件事：默认值必须是 1（原有行为不变）、循环区间是 [SEED_FROM, SEED_FROM+SEEDS)、
// 标题行要打印真实种区间——否则 100 种子的结论会被误读成「又是 seed 1–20」。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sweep = readFileSync(new URL("../../tools/seed-sweep.mjs", import.meta.url), "utf8");

test("--seed-from 默认 1，缺省时行为与旧版一致", () => {
  assert.match(sweep, /const SEED_FROM = Math\.max\(1, Number\(argValue\("seed-from", "1"\)\) \|\| 1\);/);
});

test("循环区间是左闭右开，且不再硬编码从 1 开始", () => {
  assert.match(sweep, /for \(let seed = SEED_FROM; seed < SEED_FROM \+ SEEDS; seed \+= 1\) \{/);
  assert.doesNotMatch(sweep, /for \(let seed = 1; seed <= SEEDS; seed \+= 1\) \{/);
});

test("标题行打印真实种区间，避免把扩样结果误读成 seed 1–20", () => {
  assert.match(sweep, /const seedLabel = SEED_FROM === 1 \? `1–\$\{SEEDS\}` : `\$\{SEED_FROM\}–\$\{SEED_FROM \+ SEEDS - 1\}`;/);
  assert.match(sweep, /console\.log\(`多种子巡检：seed \$\{seedLabel\}（\$\{SEEDS\} 个种子），统计 F\$\{FROM\}\+`\);/);
});
