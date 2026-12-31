// 0.11.503：门禁归档淘汰的契约。
// 为什么值得单测：归档只留最近 N 份时，密集发版会把「上一个 tag」的基线挤掉，
// 门禁就退化成「同一天两个小版本互比」—— 日内回归挡得住，跨周回归挡不住。
// 这里钉死：已打 tag（或显式钉住）的版本永远留；名额不足时先牺牲最旧的非钉住档案。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const { planArchivePrune, versionOfWorkflowTag, isPinnedArchive } = require("../../tools/focus-audit.cjs");

const entry = (file, at) => ({ file, at });

test("版本号从归档文件名解析：<版本>-<视口>.json", () => {
  assert.equal(versionOfWorkflowTag("0.11.502-320x480.json"), "0.11.502");
  assert.equal(versionOfWorkflowTag("0.11.10-1280x800.json"), "0.11.10");
  assert.equal(versionOfWorkflowTag("note.json"), "");
  assert.equal(versionOfWorkflowTag(""), "");
});

test("显式钉住的版本保留，最近 N 份照留（0.11.507：钉住不占最近名额）", () => {
  // 用仓库里不可能有 tag 的假版本号，避免真 git tag 干扰这条纯规则
  const entries = [
    entry("9.9.905-1280x800.json", 50),
    entry("9.9.904-1280x800.json", 40),
    entry("9.9.903-1280x800.json", 30),
    entry("9.9.902-1280x800.json", 20),
    entry("9.9.901-1280x800.json", 10)
  ];
  // 只留 2 份，但 9.9.901 被钉住 ⇒ 它必须活下来，名额再给最新的 9.9.905
  const old = process.env.FOCUS_ARCHIVE_KEEP_TAGS;
  process.env.FOCUS_ARCHIVE_KEEP_TAGS = "9.9.901";
  try {
    const { survivors, pinned } = planArchivePrune(entries, 2, isPinnedArchive);
    assert.equal(pinned, 1);
    // 钉住 1 份 + 最近 2 份（905、904），合计 3 份；而不是「钉住占掉 1 个名额只剩 1 个最近名额」
    assert.deepEqual([...survivors].sort(), ["9.9.901-1280x800.json", "9.9.904-1280x800.json", "9.9.905-1280x800.json"]);
  } finally {
    if (old === undefined) delete process.env.FOCUS_ARCHIVE_KEEP_TAGS;
    else process.env.FOCUS_ARCHIVE_KEEP_TAGS = old;
  }
});

test("真仓库里打过 tag 的版本自动钉住，没打 tag 的不钉", () => {
  const { execFileSync } = require("node:child_process");
  const tags = execFileSync("git", ["tag", "--list", "v*"], {
    cwd: new URL("../..", import.meta.url).pathname,
    encoding: "utf8"
  })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (!tags.length) {
    // 克隆里没有 tag（浅克隆/镜像）时不硬造断言，避免假红
    assert.ok(true);
    return;
  }
  const version = tags[tags.length - 1].replace(/^v/, "");
  assert.equal(isPinnedArchive(`${version}-1280x800.json`), true, `打 tag 的 ${version} 应钉住`);
  assert.equal(isPinnedArchive("9.9.997-1280x800.json"), false, "没 tag 的版本不该钉住");
});

test("钉住份数 ≥ 名额时：钉住全留，最近 N 份也照留（0.11.507 修复：最近写入的当前版本不能被挤掉）", () => {
  const entries = [
    entry("0.11.503-1280x800.json", 50),
    entry("0.11.501-1280x800.json", 40),
    entry("0.11.498-1280x800.json", 30),
    entry("0.11.490-1280x800.json", 20)
  ];
  const pinnedSet = new Set(["0.11.501-1280x800.json", "0.11.498-1280x800.json", "0.11.490-1280x800.json"]);
  const { survivors, pinned } = planArchivePrune(entries, 2, (file) => pinnedSet.has(file));
  assert.equal(pinned, 3);
  // 钉住 3 份全留 + 最近 2 份（503、501）；旧语义在这里会把 503（刚写入的最新档）删掉
  assert.deepEqual([...survivors].sort(), [
    "0.11.490-1280x800.json",
    "0.11.498-1280x800.json",
    "0.11.501-1280x800.json",
    "0.11.503-1280x800.json"
  ]);
});

test("回归（0.11.507 实测踩坑）：12 份已打 tag 基线 + keepRecent 10 时，刚写入的当前版本归档必须活下来", () => {
  // 实测现场：dist/focus-dump 里 0.11.500~0.11.505 共 12 份全被 tag 钉住，keepRecent=10；
  // 旧公式 slots = 10 - 12 → 0，0.11.506 / 0.11.507 两轮门禁写的 4 份归档当场被 unlink，目录里最新只剩 0.11.505。
  const pinnedFiles = [];
  const entries = [];
  let at = 100;
  for (let i = 0; i < 12; i += 1) {
    const name = `9.9.${800 + i}-1280x800.json`;
    pinnedFiles.push(name);
    entries.push(entry(name, at++));
  }
  const pinnedSet = new Set(pinnedFiles);
  entries.push(entry("9.9.999-1280x800.json", 999)); // 刚写入的当前版本（未打 tag）
  entries.push(entry("9.9.999-320x480.json", 998));
  const { survivors, pinned } = planArchivePrune(entries, 10, (file) => pinnedSet.has(file));
  assert.equal(pinned, 12);
  assert.equal(survivors.has("9.9.999-1280x800.json"), true, "当前版本归档被淘汰 = 门禁静默比旧档");
  assert.equal(survivors.has("9.9.999-320x480.json"), true);
  assert.equal(survivors.size, 14, "12 份钉住 + 2 份未钉住的最近档");
});

test("钉住判据抛错时不连坐：当作未钉住处理，且不影响其它档案", () => {
  const entries = [entry("0.11.503-1280x800.json", 50), entry("0.11.502-1280x800.json", 40)];
  const { survivors } = planArchivePrune(entries, 1, () => {
    throw new Error("git 不可用");
  });
  assert.deepEqual([...survivors], ["0.11.503-1280x800.json"]);
});

test("没有钉住档案时退化成「只留最近 N 份」的老行为", () => {
  const entries = [entry("a-1.json", 3), entry("b-1.json", 2), entry("c-1.json", 1)];
  const { survivors, pinned } = planArchivePrune(entries, 2, () => false);
  assert.equal(pinned, 0);
  assert.deepEqual([...survivors].sort(), ["a-1.json", "b-1.json"]);
});

// ---- 0.11.514：归档体量预算（钉住只保最新 K 个 tag 版本，超出的退钉回普通池） ----

test("0.11.514 钉住预算：只钉最新 K 个 tag 版本，更老的退钉后按 mtime 竞争最近名额", () => {
  // 6 个 tag 版本 × 2 视口全部被钉住；预算 2 → 只保 9.9.906 / 9.9.905 两个版本共 4 份
  const entries = [];
  const pinnedSet = new Set();
  let at = 100;
  for (let i = 0; i < 6; i += 1) {
    for (const vp of ["1280x800", "320x480"]) {
      const name = `9.9.${901 + i}-${vp}.json`;
      entries.push(entry(name, at++));
      pinnedSet.add(name);
    }
  }
  const { survivors, pinned, demoted } = planArchivePrune(entries, 2, (f) => pinnedSet.has(f), 2);
  assert.equal(pinned, 4, "只钉最新 2 个版本 × 2 视口");
  assert.equal(demoted, 8, "更老 4 个版本共 8 份退钉");
  // 退钉的 8 份按 mtime 竞争 2 个最近名额 → 拿到 9.9.904 的两份（mtime 最新）
  assert.deepEqual([...survivors].sort(), [
    "9.9.904-1280x800.json",
    "9.9.904-320x480.json",
    "9.9.905-1280x800.json",
    "9.9.905-320x480.json",
    "9.9.906-1280x800.json",
    "9.9.906-320x480.json"
  ]);
});

test("0.11.514 钉住预算：版本号按数字段比较，0.11.10 必须排在 0.11.9 前面（不是字典序）", () => {
  const entries = [
    entry("0.11.8-1280x800.json", 30),
    entry("0.11.9-1280x800.json", 20),
    entry("0.11.10-1280x800.json", 10), // 故意给最小 mtime：只有按数字比较才不会被当成最旧
    entry("0.11.11-1280x800.json", 40) // 未钉住的最新当前版本，占走唯一 recent 名额
  ];
  const pinnedSet = new Set(["0.11.8-1280x800.json", "0.11.9-1280x800.json", "0.11.10-1280x800.json"]);
  const { survivors, pinned, demoted } = planArchivePrune(entries, 1, (f) => pinnedSet.has(f), 2);
  assert.equal(pinned, 2);
  assert.equal(demoted, 1);
  assert.equal(survivors.has("0.11.10-1280x800.json"), true, "0.11.10 必须算最新 2 个版本之一");
  assert.equal(survivors.has("0.11.9-1280x800.json"), true);
  assert.equal(survivors.has("0.11.8-1280x800.json"), false, "0.11.8 退钉且 recent 名额被当前版本占走 → 淘汰");
  assert.equal(survivors.has("0.11.11-1280x800.json"), true);
});

test("0.11.514 钉住预算：文件总数有上界 = 4×预算版本 + 最近 N 份，当前版本永不被挤掉", () => {
  const entries = [];
  const pinnedSet = new Set();
  let at = 1;
  for (let i = 0; i < 30; i += 1) {
    for (const vp of ["1280x800", "320x480", "844x390", "390x844"]) {
      const name = `1.0.${i}-${vp}.json`;
      entries.push(entry(name, at++));
      pinnedSet.add(name);
    }
  }
  for (const vp of ["1280x800", "320x480", "844x390", "390x844"]) entries.push(entry(`1.0.30-${vp}.json`, at++));
  const { survivors, pinned, demoted } = planArchivePrune(entries, 10, (f) => pinnedSet.has(f), 6);
  assert.equal(pinned, 24, "6 个版本 × 4 视口");
  assert.equal(demoted, 120 - 24);
  assert.equal(survivors.size, 34, "24 钉住 + 10 最近");
  for (const vp of ["1280x800", "320x480", "844x390", "390x844"]) {
    assert.equal(survivors.has(`1.0.30-${vp}.json`), true, "未打 tag 的当前版本必须活下来");
    assert.equal(survivors.has(`1.0.29-${vp}.json`), true, "最新 tag 版本 1.0.29 钉住");
  }
});

test("0.11.514 钉住预算：三参调用保持钉住全留；显式 0 同旧行为；解析不出版本号的钉住文件不参与预算", () => {
  const entries = [
    entry("keep-me.json", 10),
    entry("9.9.2-1280x800.json", 5),
    entry("9.9.1-1280x800.json", 4),
    entry("9.9.3-1280x800.json", 6) // 未钉住的当前版本
  ];
  const pinnedSet = new Set(["keep-me.json", "9.9.1-1280x800.json", "9.9.2-1280x800.json"]);
  const legacy = planArchivePrune(entries, 1, (f) => pinnedSet.has(f));
  assert.equal(legacy.pinned, 3);
  assert.equal(legacy.demoted, 0);
  assert.equal(legacy.survivors.size, 4);

  const zero = planArchivePrune(entries, 1, (f) => pinnedSet.has(f), 0);
  assert.equal(zero.pinned, 3);
  assert.equal(zero.demoted, 0);

  const budget = planArchivePrune(entries, 1, (f) => pinnedSet.has(f), 1);
  assert.equal(budget.pinned, 2, "keep-me（无版本号，永不退钉）+ 最新版本 9.9.2");
  assert.equal(budget.demoted, 1, "9.9.1 退钉");
  assert.deepEqual([...budget.survivors].sort(), ["9.9.2-1280x800.json", "9.9.3-1280x800.json", "keep-me.json"]);
});

test("0.11.514 静态契约：focus-audit.cjs 传钉住预算（FOCUS_ARCHIVE_PIN_VERSIONS 默认 6）并把退钉数打进 ARCHIVE 行", () => {
  const src = readFileSync(new URL("../../tools/focus-audit.cjs", import.meta.url), "utf8");
  assert.match(src, /const pinVersions = Number\(process\.env\.FOCUS_ARCHIVE_PIN_VERSIONS \|\| 6\) \|\| 6;/);
  assert.match(src, /planArchivePrune\(kept, keepRecent, isPinnedArchive, pinVersions\)/);
  assert.match(src, /超出钉住预算退钉 \$\{demoted\} 份/);
});
