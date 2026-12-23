// 首屏预算负例：
// 用 6 个最小 .br 侧车搭一个隔离构建根，先验证基线 PASS，
// 再分别制造“超出当前门限”和“缺一个首屏 .br”，断言 check:boot-budget 必须 exit 1。
// 只读预算脚本与配置，不碰真实 game/ 产物。
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const NODE = process.execPath;
const CONFIG = JSON.parse(readFileSync(join(ROOT, "tools", "boot-budget.json"), "utf8"));
const BASELINE_TOTAL = Object.values(CONFIG.baselineFiles).reduce((sum, size) => sum + size, 0);
// 0.10.90：门限从 74584 抬到 76584 后，固定 +1000B 已不再超限；
// 负例改为“基线 + 刚好超过当前门限 1B”，继续验证门禁而不是验证某个历史数字。
const ADD_BYTES = CONFIG.limitBytes - BASELINE_TOTAL + 1;
const OVER_TOTAL = BASELINE_TOTAL + ADD_BYTES;
const OVER_BYTES = OVER_TOTAL - CONFIG.limitBytes;

// 6 个首屏请求的最小文件布局；大小直接取预算基线，保证基线态刚好 PASS。
// 0.11.90：monster-data 已移出首屏（改由 maps.js 懒包依赖链加载），这里不再构造它的侧车。
const BOOT_FILES = {
  "main.js.br": CONFIG.baselineFiles.main,
  "vendor.js.br": CONFIG.baselineFiles.vendor,
  "chunks/start-map.js.br": CONFIG.baselineFiles["start-map"],
  "chunks/class-warrior.js.br": CONFIG.baselineFiles.warrior,
  "chunks/render.js.br": CONFIG.baselineFiles.render,
  "chunks/render-hud-test.js.br": CONFIG.baselineFiles["render-hud"]
};

function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), "oneknife-boot-budget-"));
  mkdirSync(join(root, "tools"), { recursive: true });
  mkdirSync(join(root, "game", "chunks"), { recursive: true });
  for (const name of ["check-boot-budget.mjs", "boot-request-set.mjs", "boot-budget.json"]) {
    copyFileSync(join(ROOT, "tools", name), join(root, "tools", name));
  }
  for (const [rel, size] of Object.entries(BOOT_FILES)) {
    writeFileSync(join(root, "game", rel), Buffer.alloc(size, 0x20));
  }
  return root;
}

function runBudget(root) {
  return spawnSync(NODE, ["tools/check-boot-budget.mjs"], {
    cwd: root,
    encoding: "utf8"
  });
}

test("首屏预算：基线 6 文件 PASS，追加超过门限必须 FAIL", () => {
  const root = makeFixture();
  try {
    const pass = runBudget(root);
    assert.equal(pass.status, 0, `${pass.stdout}\n${pass.stderr}`);
    assert.match(
      pass.stdout,
      new RegExp(`实测 ${BASELINE_TOTAL}B / 门限 ${CONFIG.limitBytes}B / 余量 ${CONFIG.limitBytes - BASELINE_TOTAL}B`)
    );

    writeFileSync(join(root, "game", "main.js.br"), Buffer.alloc(CONFIG.baselineFiles.main + ADD_BYTES, 0x20));
    const fail = runBudget(root);
    assert.equal(fail.status, 1, `超限必须退出 1：\n${fail.stdout}\n${fail.stderr}`);
    assert.match(fail.stdout, new RegExp(`实测 ${OVER_TOTAL}B / 门限 ${CONFIG.limitBytes}B / 余量 -${OVER_BYTES}B`));
    assert.match(fail.stderr, new RegExp(`超出 ${OVER_BYTES}B`));
    assert.match(
      fail.stderr,
      new RegExp(`main\\s+${CONFIG.baselineFiles.main + ADD_BYTES}B\\s+基线\\s+${CONFIG.baselineFiles.main}B\\s+差额 \\+${ADD_BYTES}B`)
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("首屏预算：缺 vendor.js.br 必须 FAIL 并点名缺失请求", () => {
  const root = makeFixture();
  try {
    rmSync(join(root, "game", "vendor.js.br"));
    const fail = runBudget(root);
    assert.equal(fail.status, 1, `缺文件必须退出 1：\n${fail.stdout}\n${fail.stderr}`);
    assert.match(fail.stderr, /缺少 vendor 的 \.br 文件/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// 0.11.232：余量下限门禁。0.11.231 只剩 12B，任何业务改动都会顶穿，
// 逼得只能抬门限。这里断言「没超门限但余量不足」也必须红，并给出腾挪指引。
test("首屏预算：余量低于 minMarginBytes 必须 FAIL（即使没超门限）", () => {
  const root = makeFixture();
  try {
    // 让合计刚好落在「limit - minMargin + 1」，即余量只剩 minMargin - 1B。
    const tightTotal = CONFIG.limitBytes - CONFIG.minMarginBytes + 1;
    const extra = tightTotal - BASELINE_TOTAL;
    assert.ok(extra > 0 && extra < ADD_BYTES, `夹具前提不成立：extra=${extra}`);
    writeFileSync(join(root, "game", "main.js.br"), Buffer.alloc(CONFIG.baselineFiles.main + extra, 0x20));
    const fail = runBudget(root);
    assert.equal(fail.status, 1, `余量不足必须退出 1：\n${fail.stdout}\n${fail.stderr}`);
    assert.match(fail.stderr, new RegExp(`余量 ${CONFIG.minMarginBytes - 1}B 低于下限 ${CONFIG.minMarginBytes}B`));
    assert.match(fail.stderr, /不要抬 limitBytes/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
