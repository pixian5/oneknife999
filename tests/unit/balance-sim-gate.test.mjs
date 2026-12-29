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

// 0.11.440：`ENGAGE=melee` 必须是「首领普攻无视距离」的近战打法开关。
// 用同一层、同一颗种子跑两遍，验证开关确实会把「贴脸打法」的死亡率抬起来；
// 否则近战场景形同虚设，深层闸门就永远只看得到「站射程不死」这一种打法。
test("ENGAGE=melee 把贴脸打法的死亡率抬起来", () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const runSim = (extraEnv, tag) => {
    const run = spawnSync(
      process.execPath,
      ["tools/abyss-play-sim.mjs", "--from=40", "--to=40", "--tier=normal", "--classes=mage", "--seeds=1"],
      { cwd: root, encoding: "utf8", env: { ...process.env, ...extraEnv } }
    );
    assert.equal(run.status, 0, `${tag}: ${run.stderr || run.stdout}`);
    // 明细行形如 `F40 0.0±0.0 …`，首列是「平均每层死亡」。
    const m = run.stdout.match(/^F40 (\d+\.\d+)/m);
    assert.ok(m, `${tag}: 应打印 F40 明细行`);
    return Number(m[1]);
  };
  const plain = runSim({}, "默认");
  const melee = runSim({ ENGAGE: "melee" }, "melee");
  assert.ok(melee > plain, `ENGAGE=melee 的死亡应高于默认（${plain} → ${melee}）`);
  assert.ok(melee >= 1, `melee 打法下 F40 应至少 1 死/层（实测 ${melee}）`);
});
