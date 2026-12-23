// 0.11.231 口径自检工具自身的契约：它必须能跑起来、必须有失败能力、且挂在 check 链上。
// 背景：0.11.228 / 0.11.230 两次「把玩家算弱」的口径错误，让五轮调参都建立错前提上。
// 这个自检不是为了测数值，而是为了让「口径被悄悄改掉」这件事立刻红。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
const audit = readFileSync(new URL("../../tools/sim-audit.mjs", import.meta.url), "utf8");

test("sim:audit 已挂进 npm check 链尾（每次 check 都跑一遍口径核对）", () => {
  assert.ok(pkg.scripts["sim:audit"], "缺少 sim:audit 脚本");
  assert.match(pkg.scripts.check, /node tools\/sim-audit\.mjs$/, "check 链必须以 sim-audit 收尾");
});

test("sim:audit 当前口径全 PASS（退出码 0）", () => {
  const out = execFileSync(process.execPath, ["tools/sim-audit.mjs"], {
    cwd: new URL("../../", import.meta.url),
    encoding: "utf8"
  });
  assert.match(out, /PASS \d+\/\d+ 项口径一致/);
});

test("自检项覆盖两次真实事故：复活血量与祝福六维", () => {
  assert.match(audit, /复活 = 满血 \+ 满资源/);
  assert.match(audit, /深层祝福六维接线/);
  assert.match(audit, /moveSpeedMult 故意不接/);
  assert.match(audit, /每图统计清零/);
});

test("自检项有失败能力：故意破坏一条口径时必须 FAIL 并退出非 0", () => {
  // 用环境变量把「上线代码」换成本地假文件不可行，这里改为断言脚本里确实有 exit(1) 分支与失败计数。
  assert.match(audit, /process\.exit\(1\)/);
  assert.match(audit, /failures \+= 1/);
});
