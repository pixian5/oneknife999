// 0.10.98 模拟器词缀接入自检：同一 seed 下，开/关四条新增词缀必须产生不同结算。
// 只测“有没有接上”，不锁具体数值，避免后续调平衡时测试变脆。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

function runSim(name, extraArgs) {
  const out = join(tmpdir(), `oneknife-affix-${name}-${process.pid}.csv`);
  const run = spawnSync(
    process.execPath,
    [
      "tests/balance-sim.mjs",
      "--classes=warrior",
      "--seed=1",
      "--maps=10",
      "--no-supply",
      "--no-guarantee",
      "--no-cooldown",
      `--out=${out}`,
      ...extraArgs
    ],
    { cwd: fileURLToPath(new URL("../..", import.meta.url)), encoding: "utf8", timeout: 120000 }
  );
  assert.equal(run.status, 0, run.stderr || run.stdout);
  return readFileSync(out, "utf8");
}

function sumEliteDamage(csv) {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const keys = header.split(",");
  const index = keys.indexOf("eliteDamage");
  assert.ok(index >= 0, "CSV 缺少 eliteDamage 列");
  return lines.reduce((sum, line) => sum + Number(line.split(",")[index] || 0), 0);
}

test("balance-sim：四条精英词缀接入后同 seed 结算必须变化", () => {
  const off = runSim("off", ["--no-affixes"]);
  const on = runSim("on", []);
  assert.notEqual(on, off, "开/关词缀输出完全相同，说明词缀没有接入结算");
  assert.ok(sumEliteDamage(on) > sumEliteDamage(off), "回响等词缀应提高精英承伤，实际没有提高");
});
