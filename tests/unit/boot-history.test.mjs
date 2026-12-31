// 0.11.513：线上 bootBr 趋势入档（dist/boot-history.json）+ 首屏余量进部署日志。
// 四档：模块纯函数（去重覆盖 / 坏档容错 / 上版对比）+ CLI 实跑（stdout 字段片段 / stderr 人话 / 预警 / 负余量）
//       + 预算配置读取（门限来自 tools/boot-budget.json，不写死）+ 部署脚本静态契约。
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadBootHistory, previousEntry, readBootBudget, recordBootHistory } from "../../tools/boot-history.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const NODE = process.execPath;
const SCRIPT = join(ROOT, "tools", "boot-history.mjs");
const BUDGET = JSON.parse(readFileSync(join(ROOT, "tools", "boot-budget.json"), "utf8"));

function makeTmp() {
  return mkdtempSync(join(tmpdir(), "oneknife-boot-history-"));
}

function writeBudget(dir, overrides = {}) {
  const file = join(dir, "boot-budget.json");
  writeFileSync(
    file,
    JSON.stringify({ limitBytes: 77000, warnMarginBytes: 600, minMarginBytes: 200, ...overrides }),
    "utf8"
  );
  return file;
}

function runCli(dir, args) {
  return spawnSync(NODE, [SCRIPT, "record", ...args], { cwd: dir, encoding: "utf8" });
}

test("boot-history 纯函数：同版重发覆盖不追加、坏档当空、缺目录自动建", () => {
  const dir = makeTmp();
  try {
    const file = join(dir, "nested", "boot-history.json");
    const first = recordBootHistory(file, { version: "0.11.513", bootBr: 76137 });
    assert.equal(first.replaced, false);
    assert.equal(first.entries.length, 1);

    const second = recordBootHistory(file, { version: "0.11.514", bootBr: 76500 });
    assert.equal(second.replaced, false);
    assert.equal(second.entries.length, 2);
    assert.deepEqual(
      loadBootHistory(file).map((item) => item.version),
      ["0.11.513", "0.11.514"]
    );

    // 同版本重发：覆盖原位置，不新增条目
    const again = recordBootHistory(file, { version: "0.11.513", bootBr: 76140, commit: "abcdef12" });
    assert.equal(again.replaced, true);
    assert.equal(again.entries.length, 2);
    assert.equal(loadBootHistory(file)[0].bootBr, 76140);
    assert.equal(loadBootHistory(file)[0].commit, "abcdef12");

    // 坏 JSON / 非数组：一律当空，重写后仍可读
    writeFileSync(file, "{坏档", "utf8");
    assert.deepEqual(loadBootHistory(file), []);
    const rewritten = recordBootHistory(file, { version: "0.11.515", bootBr: 76000 });
    assert.equal(rewritten.entries.length, 1);
    assert.equal(JSON.parse(readFileSync(file, "utf8")).length, 1);

    writeFileSync(file, JSON.stringify({ not: "array" }), "utf8");
    assert.deepEqual(loadBootHistory(file), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("boot-history 上版对比：跳过当前版本，单条同版无上版", () => {
  const entries = [
    { version: "0.11.513", bootBr: 76137 },
    { version: "0.11.514", bootBr: 76500 }
  ];
  assert.equal(previousEntry(entries, "0.11.514").version, "0.11.513");
  assert.equal(previousEntry(entries, "0.11.515").version, "0.11.514");
  assert.equal(previousEntry([{ version: "0.11.513", bootBr: 76137 }], "0.11.513"), null);
  assert.equal(previousEntry([], "0.11.513"), null);
});

test("boot-history 预算读取：门限/预警线/下限来自 tools/boot-budget.json", () => {
  const budget = readBootBudget(join(ROOT, "tools", "boot-budget.json"));
  assert.equal(budget.limitBytes, BUDGET.limitBytes);
  assert.equal(budget.warnMarginBytes, BUDGET.warnMarginBytes);
  assert.equal(budget.minMarginBytes, BUDGET.minMarginBytes);
  const dir = makeTmp();
  try {
    assert.throws(() => readBootBudget(writeBudget(dir, { limitBytes: 0 })), /limitBytes 非法/);
    // 缺 warn/min 字段时退成 0（不编默认值）
    const partial = writeBudget(dir, { warnMarginBytes: undefined, minMarginBytes: undefined });
    const parsed = readBootBudget(partial);
    assert.equal(parsed.warnMarginBytes, 0);
    assert.equal(parsed.minMarginBytes, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("boot-history CLI：stdout 字段片段 / stderr 较上版增减 / 同版重发覆盖 / 低于预警线告警", () => {
  const dir = makeTmp();
  try {
    const budget = writeBudget(dir);
    const history = join(dir, "dist", "boot-history.json");
    const base = ["--budget", budget, "--history", history, "--commit", "abcdef123456", "--boot-reqs", "6"];

    const first = runCli(dir, ["--version", "0.11.513", "--boot-br", "76137", ...base]);
    assert.equal(first.status, 0, first.stderr);
    assert.equal(first.stdout.trim(), "bootMargin=863B bootLimit=77000B");
    assert.match(
      first.stderr,
      /\[boot-history\] 0\.11\.513 bootBr=76137B（门限 77000B \/ 余量 863B \/ 预警线 600B）首版 · 新增，.*共 1 版/
    );
    const firstEntries = JSON.parse(readFileSync(history, "utf8"));
    assert.equal(firstEntries.length, 1);
    assert.equal(firstEntries[0].commit, "abcdef12");
    assert.equal(firstEntries[0].bootReqs, 6);
    assert.equal(firstEntries[0].limitBytes, 77000);
    assert.equal(firstEntries[0].marginBytes, 863);
    assert.ok(!Number.isNaN(Date.parse(firstEntries[0].at)), "at 必须是可解析的 ISO 时间");

    // 第二版：多 363B → 余量 500B 跌破预警线 600B
    const second = runCli(dir, ["--version", "0.11.514", "--boot-br", "76500", ...base]);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(second.stdout.trim(), "bootMargin=500B bootLimit=77000B");
    assert.match(second.stderr, /较 0\.11\.513 \+363B/);
    assert.match(second.stderr, /预警：余量 500B 低于预警线 600B/);
    assert.equal(JSON.parse(readFileSync(history, "utf8")).length, 2);

    // 同版本重发：覆盖不追加，对比对象仍是上一版
    const redo = runCli(dir, ["--version", "0.11.514", "--boot-br", "76400", ...base]);
    assert.equal(redo.status, 0, redo.stderr);
    assert.equal(redo.stdout.trim(), "bootMargin=600B bootLimit=77000B");
    assert.match(redo.stderr, /较 0\.11\.513 \+263B · 覆盖同版记录，.*共 2 版/);
    assert.doesNotMatch(redo.stderr, /预警：/, "余量恰好 600B 不应触发低于预警线");
    const entries = JSON.parse(readFileSync(history, "utf8"));
    assert.equal(entries.length, 2);
    assert.equal(entries[1].bootBr, 76400);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("boot-history CLI：负余量印 -NB 并告警硬下限；参数缺失退出 2", () => {
  const dir = makeTmp();
  try {
    const budget = writeBudget(dir);
    const history = join(dir, "boot-history.json");
    const over = runCli(dir, ["--version", "0.11.599", "--boot-br", "77050", "--budget", budget, "--history", history]);
    assert.equal(over.status, 0, over.stderr);
    assert.equal(over.stdout.trim(), "bootMargin=-50B bootLimit=77000B");
    assert.match(over.stderr, /警告：余量 -50B 低于硬下限 200B/);

    const missing = runCli(dir, ["--version", "0.11.599", "--budget", budget, "--history", history]);
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /缺少 --version 或 --boot-br 非法/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("部署脚本契约：Instabox 部署调 boot-history 并把 BOOT_FIELDS 拼进 DEPLOY PASS 行", () => {
  const script = readFileSync(join(ROOT, "tools", "deploy-instabox.sh"), "utf8");
  assert.match(
    script,
    /BOOT_FIELDS="\$\(node tools\/boot-history\.mjs record --version "\$VERSION" --commit "\$COMMIT" --boot-br "\$ACTUAL_BYTES" --boot-reqs "\$COUNT" --budget tools\/boot-budget\.json --history dist\/boot-history\.json \|\| true\)"/,
    "部署脚本没用线上回读的 ACTUAL_BYTES 调 boot-history"
  );
  assert.match(script, /BOOT_FIELDS="bootMargin=unknown"/, "记录失败时缺少降级字段");
  assert.match(
    script,
    /DEPLOY PASS version=\$VERSION commit=\$COMMIT bootBr=\$ACTUAL_BYTES bootReqs=\$COUNT \$BOOT_FIELDS host=\$HOST \$GATE_FIELDS/,
    "DEPLOY PASS 行没带 BOOT_FIELDS"
  );
  // 调用的行号必须排在 DEPLOY PASS 之前（否则字段还没算出来）
  assert.ok(script.indexOf("node tools/boot-history.mjs record") < script.indexOf("DEPLOY PASS version="), "boot-history 必须在 PASS 行之前");
});
