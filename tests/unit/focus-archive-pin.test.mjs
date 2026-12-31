// 0.11.503：门禁归档淘汰的契约。
// 为什么值得单测：归档只留最近 N 份时，密集发版会把「上一个 tag」的基线挤掉，
// 门禁就退化成「同一天两个小版本互比」—— 日内回归挡得住，跨周回归挡不住。
// 这里钉死：已打 tag（或显式钉住）的版本永远留；名额不足时先牺牲最旧的非钉住档案。
import assert from "node:assert/strict";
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

test("显式钉住的版本保留，剩余名额按 mtime 从新到旧补", () => {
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
    assert.deepEqual([...survivors].sort(), ["9.9.901-1280x800.json", "9.9.905-1280x800.json"]);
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

test("钉住份数超过名额时全留，不再淘汰任何钉住档案", () => {
  const entries = [
    entry("0.11.503-1280x800.json", 50),
    entry("0.11.501-1280x800.json", 40),
    entry("0.11.498-1280x800.json", 30),
    entry("0.11.490-1280x800.json", 20)
  ];
  const pinnedSet = new Set(["0.11.501-1280x800.json", "0.11.498-1280x800.json", "0.11.490-1280x800.json"]);
  const { survivors, pinned } = planArchivePrune(entries, 2, (file) => pinnedSet.has(file));
  assert.equal(pinned, 3);
  assert.deepEqual([...survivors].sort(), [
    "0.11.490-1280x800.json",
    "0.11.498-1280x800.json",
    "0.11.501-1280x800.json"
  ]);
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
