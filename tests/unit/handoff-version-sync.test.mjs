// 0.11.121：交接文档版本同步守卫。
// 背景：`docs/HANDOFF.md` 是仓库对外的「接手入口」（README 首屏就写着「先读交接文档」），
// 但它的「当前版本 / Tag / 首屏预算 / 请求数」全靠手抄，实测到 0.11.120 时还停在 0.11.74：
// 版本差 46 版、首屏预算写着 76,827B（实际 71,920B）、口径写着 7 请求（0.11.90 起是 6）。
// 过期的交接文档比没有更糟——它会把人直接带进错误的前提（比如「首屏只剩 173B 余量，别动」）。
// 规则：HANDOFF 的版本号必须等于 VERSION 文件；Tag 行必须写同一个 tag；
// 首屏预算行里的门限与请求数必须与 tools/boot-budget.json 一致（字节实测值允许随版本变，不比对）。
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const VERSION = readFileSync(path.join(ROOT, "VERSION"), "utf8").trim();
const HANDOFF = path.join(ROOT, "docs", "HANDOFF.md");
const BUDGET = JSON.parse(readFileSync(path.join(ROOT, "tools", "boot-budget.json"), "utf8"));

/** 读交接文档正文；缺失直接红。 */
function readHandoff() {
  assert.ok(existsSync(HANDOFF), "docs/HANDOFF.md 必须存在（README 把它当作接手入口）");
  return readFileSync(HANDOFF, "utf8");
}

test("docs/HANDOFF.md 的当前版本与 VERSION 一致", () => {
  const text = readHandoff();
  const match = text.match(/\|\s*当前版本\s*\|\s*\**([0-9]+\.[0-9]+\.[0-9]+)\**\s*\|/);
  assert.ok(match, "docs/HANDOFF.md 里找不到「| 当前版本 | x.y.z |」表格行");
  assert.equal(match[1], VERSION, `交接文档写的版本是 ${match[1]}，VERSION 是 ${VERSION}`);
});

test("docs/HANDOFF.md 的 Tag 行与 VERSION 一致", () => {
  const text = readHandoff();
  const match = text.match(/\|\s*Tag\s*\|\s*`v([0-9]+\.[0-9]+\.[0-9]+)`/);
  assert.ok(match, "docs/HANDOFF.md 里找不到「| Tag | `vx.y.z` … |」表格行");
  assert.equal(match[1], VERSION, `交接文档写的 tag 是 v${match[1]}，当前版本是 ${VERSION}`);
});

test("docs/HANDOFF.md 的首屏预算行与 tools/boot-budget.json 口径一致", () => {
  const text = readHandoff();
  const line = text.split("\n").find((row) => row.includes("首屏预算"));
  assert.ok(line, "docs/HANDOFF.md 里找不到「首屏预算」行");
  const limit = BUDGET.limitBytes.toLocaleString("en-US");
  assert.ok(line.includes(`/ ${limit}B`), `首屏门限应写 ${limit}B（来自 tools/boot-budget.json），实际行：${line}`);
  assert.ok(
    line.includes(`${BUDGET.requestCount} 请求`),
    `首屏口径应写 ${BUDGET.requestCount} 请求（来自 tools/boot-budget.json），实际行：${line}`
  );
});
