// 平衡模拟器闸门自检：用单图子进程验证默认口径不会再出现 0.5 秒内连续出手。
// 运行方式：npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("balance-sim：默认硬闸门口径下单图无异常连击", () => {
  const out = join(tmpdir(), `oneknife-balance-gate-${process.pid}.csv`);
  const run = spawnSync(process.execPath, ["tests/balance-sim.mjs", "--classes=warrior", "--maps=1", "--seed=1", `--out=${out}`], {
    cwd: fileURLToPath(new URL("../..", import.meta.url)),
    encoding: "utf8"
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.match(run.stdout, /异常连击 0 次/, "0.5 秒内连续出手应为 0");
  assert.match(run.stdout, /武器保底 1 把/, "前 3 图首杀应触发一次武器保底");
});
