// 0.11.256：主线闸门（tools/main-band.mjs）自身的自检。
// 用 --mock 喂假矩阵，秒级验证三条闸门会不会响——否则闸门写错了也只能等真跑 6 分钟才发现。
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const run = (mock) => spawnSync(process.execPath, ["tools/main-band.mjs", `--mock=${mock}`], { encoding: "utf8" });

test("主线闸门：0.11.255 基线（战 14/法 10/道 8）应 PASS", () => {
  const res = run("战士:14/7/1/3/3;法师:10/3/0/2/5;道士:8/1/0/1/6");
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /PASS 3 职业全部在带内/);
});

test("主线闸门：单职业超上限必须 FAIL", () => {
  const res = run("战士:26/8/2/4/12;法师:10/3/0/2/5;道士:8/1/0/1/6");
  assert.equal(res.status, 1);
  assert.match(res.stdout, /战士 平均 26 死 > 上限 20/);
});

test("主线闸门：A 段占比过高必须 FAIL（难度全压在开局）", () => {
  const res = run("战士:10/9/1/0/0;法师:8/3/0/2/3;道士:7/1/0/1/5");
  assert.equal(res.status, 1);
  assert.match(res.stdout, /A 段（1–10 关）占 90%/);
});

test("主线闸门：职业极差过大必须 FAIL", () => {
  const res = run("战士:18/6/2/3/7;法师:5/1/0/2/2;道士:4/1/0/1/2");
  assert.equal(res.status, 1);
  assert.match(res.stdout, /职业极差 4\.50 倍/);
});
