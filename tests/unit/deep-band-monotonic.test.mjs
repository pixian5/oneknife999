// 0.11.253：deep:band 的「档位单调」闸门自检。
// 用 --mock 把假矩阵直接喂进工具，秒级验证闸门会不会响，不跑 30s 采样。
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const run = (mock) =>
  spawnSync(process.execPath, ["tools/deep-band.mjs", `--mock=${mock}`], {
    cwd: new URL("../..", import.meta.url).pathname,
    encoding: "utf8"
  });

test("档位单调：灰烬均值明显高于烬火 → PASS", () => {
  const out = run("normal:0.1/0/0,ember:0.3/0.4/0.2,ashen:0.3/0.5/0.4");
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /PASS .*含档位单调/);
  assert.match(out.stdout, /档位梯度 ember 0\.30 → ashen 0\.40/);
});

test("档位单调：三档塌成一样（0.11.252 前的灰烬道士）→ FAIL", () => {
  const out = run("normal:0.1/0/0,ember:0.3/0.4/0.2,ashen:0.3/0.4/0.2");
  assert.equal(out.status, 1);
  assert.match(out.stderr, /未比 ember 0\.30 高出 0\.05/);
});

test("档位单调：更难档反而更安全（倒挂）→ FAIL", () => {
  const out = run("normal:0.1/0/0,ember:0.3/0.4/0.2,ashen:0.3/0.5/0.1");
  assert.equal(out.status, 1);
  assert.match(out.stderr, /taoist：ashen 0\.1 < ember 0\.2（倒挂）/);
});

test("档位单调：只给单档时不做梯度比较，只查阈值", () => {
  const out = run("ashen:0.3/0.5/0.4");
  assert.equal(out.status, 0, out.stderr);
  assert.doesNotMatch(out.stdout, /档位梯度/);
});

test("档位单调：超阈值仍然拦（硬闸门没被单调检查挤掉）", () => {
  const out = run("normal:0.1/0/0,ember:0.3/0.4/0.2,ashen:0.3/0.9/0.4");
  assert.equal(out.status, 1);
  assert.match(out.stderr, /超出 0\.8 死\/层/);
});

// 0.11.436：整张表都没有死亡信号时，闸门既不能判 PASS、也不能报「两档塌成一样」——
// 这是模拟器（完美走位模型）与真机分叉，必须用独立退出码 2 指路真机锚点。
test("无信号：三档全 0 死 → NOREF（退出码 2），不再误报档位单调", () => {
  const out = run("normal:0/0/0,ember:0/0/0,ashen:0/0/0");
  assert.equal(out.status, 2, `期望退出码 2，实际 ${out.status}\n${out.stderr}`);
  assert.match(out.stderr, /NOREF .*没有死亡信号/);
  assert.match(out.stderr, /npm run deep:anchor/);
  assert.doesNotMatch(out.stderr, /塌成一样/);
  assert.doesNotMatch(out.stdout, /PASS/);
});

test("无信号：只要有一档有死亡信号，就回到正常闸门逻辑", () => {
  const out = run("normal:0/0/0,ember:0/0/0,ashen:0.1/0/0");
  assert.equal(out.status, 1, "有信号但梯度不足时应走单调 FAIL");
  assert.match(out.stderr, /未比 ember 0\.00 高出/);
});

// 0.11.436：最难档全 0 死、其余档 0.0–0.1（真机对照过的现实量级）时，0 与 0.1 的差在噪声内，
// 既不能判 PASS 也不能判「倒挂」，必须报 NOREF-WEAK 并指路真机锚点。
test("弱信号：最难档全 0 死、全表最大 0.1 → NOREF-WEAK（退出码 2）", () => {
  const out = run("normal:0/0/0,ember:0/0/0.1,ashen:0/0/0");
  assert.equal(out.status, 2, `期望退出码 2，实际 ${out.status}\n${out.stderr}`);
  assert.match(out.stderr, /NOREF-WEAK .*最难档 ashen 全职业 0 死/);
  assert.doesNotMatch(out.stderr, /塌成一样|倒挂/);
});
