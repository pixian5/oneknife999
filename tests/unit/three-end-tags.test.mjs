// 三端 tag 门禁单测。
// 覆盖历史 tag 过滤、版本号逐段比较，以及本地/远端缺失、额外 tag 的 drift 与末行标签。
import test from "node:test";
import assert from "node:assert/strict";
import { parseReleaseTag, compareVersion, filterHistoricalTags, evaluateTags } from "../../tools/three-end-tags.mjs";

test("parseReleaseTag：只认 vX.Y.Z，backup/* 与非发布 tag 返回 null", () => {
  assert.deepEqual(parseReleaseTag("v0.10.73"), [0, 10, 73]);
  assert.deepEqual(parseReleaseTag("v10.2.0"), [10, 2, 0]);
  assert.equal(parseReleaseTag("backup/pre-0.10.73"), null);
  assert.equal(parseReleaseTag("nightly"), null);
  assert.equal(parseReleaseTag("v0.10"), null);
  assert.equal(parseReleaseTag("v0.10.73-rc1"), null);
});

test("compareVersion：按数字段比较，不能按字符串比", () => {
  assert.equal(compareVersion([0, 10, 9], [0, 10, 10]), -1);
  assert.equal(compareVersion([0, 10, 10], [0, 10, 9]), 1);
  assert.equal(compareVersion([0, 9, 99], [0, 10, 0]), -1);
  assert.equal(compareVersion([1, 0, 0], [0, 99, 99]), 1);
  assert.equal(compareVersion([0, 10, 73], [0, 10, 73]), 0);
});

test("filterHistoricalTags：忽略 backup、非 semver 和旧版本，保留当前及未来", () => {
  const tags = ["v0.10.72", "v0.10.73", "v0.10.74", "v0.11.0", "backup/pre-0.10.73", "nightly"];
  const result = filterHistoricalTags(tags, "0.10.73");
  assert.deepEqual([...result.kept].sort(), ["v0.10.73", "v0.10.74", "v0.11.0"]);
  assert.equal(result.ignored, 3);
});

test("filterHistoricalTags：VERSION 不是 x.y.z 时直接抛错", () => {
  assert.throws(() => filterHistoricalTags(["v0.10.73"], "0.10"), /VERSION 不是 x\.y\.z/);
  assert.throws(() => filterHistoricalTags(["v0.10.73"], "v0.10.73"), /VERSION 不是 x\.y\.z/);
});

test("evaluateTags：三端都有当前 tag 时 tags ok、drift 0", () => {
  const result = evaluateTags({
    currentVersion: "0.10.73",
    localTags: ["v0.10.72", "v0.10.73", "backup/pre-0.10.73"],
    gitcodeTags: ["v0.10.72", "v0.10.73"],
    githubTags: ["v0.10.73"]
  });
  assert.equal(result.currentTag, "v0.10.73");
  assert.equal(result.local.ignored, 2);
  assert.equal(result.gitcode.ignored, 1);
  assert.equal(result.github.ignored, 0);
  assert.equal(result.localMissingCurrentTag, false);
  assert.equal(result.missingTags, 0);
  assert.equal(result.extraTags, 0);
  assert.equal(result.tagsOk, true);
  assert.equal(result.tagsLabel, "ok");
  assert.equal(result.tagDrift, 0);
});

test("evaluateTags：远端缺当前 tag 或未来 tag 时分别计入 miss", () => {
  const result = evaluateTags({
    currentVersion: "0.10.73",
    localTags: ["v0.10.73", "v0.10.74"],
    gitcodeTags: ["v0.10.73"],
    githubTags: ["v0.10.73"]
  });
  assert.equal(result.missingTags, 2);
  assert.equal(result.extraTags, 0);
  assert.equal(result.tagsOk, false);
  assert.equal(result.tagsLabel, "miss2");
  assert.equal(result.tagDrift, 2);
  assert.deepEqual(result.gitcodeDiff.missing, ["v0.10.74"]);
  assert.deepEqual(result.githubDiff.missing, ["v0.10.74"]);
});

test("evaluateTags：本地缺当前 tag 时不能借远端 tag 静默放行", () => {
  const result = evaluateTags({
    currentVersion: "0.10.73",
    localTags: ["v0.10.72"],
    gitcodeTags: ["v0.10.73"],
    githubTags: ["v0.10.73"]
  });
  assert.equal(result.localMissingCurrentTag, true);
  assert.equal(result.missingTags, 0);
  assert.equal(result.tagsOk, false);
  assert.equal(result.tagsLabel, "local-miss1");
  assert.equal(result.tagDrift, 1);
});

test("evaluateTags：远端多出未来 tag 时计入 extra", () => {
  const result = evaluateTags({
    currentVersion: "0.10.73",
    localTags: ["v0.10.73"],
    gitcodeTags: ["v0.10.73", "v0.10.74"],
    githubTags: ["v0.10.73"]
  });
  assert.equal(result.missingTags, 0);
  assert.equal(result.extraTags, 1);
  assert.equal(result.tagsOk, false);
  assert.equal(result.tagsLabel, "extra1");
  assert.equal(result.tagDrift, 1);
  assert.deepEqual(result.gitcodeDiff.extra, ["v0.10.74"]);
});

test("evaluateTags：本地缺当前 tag 与未来 tag 缺失可组合成多段标签", () => {
  const result = evaluateTags({
    currentVersion: "0.10.73",
    localTags: ["v0.10.72"],
    gitcodeTags: ["v0.10.73", "v0.10.74"],
    githubTags: ["v0.10.73"]
  });
  assert.equal(result.localMissingCurrentTag, true);
  assert.equal(result.missingTags, 0);
  assert.equal(result.extraTags, 1);
  assert.equal(result.tagsLabel, "local-miss1+extra1");
  assert.equal(result.tagDrift, 2);
});

test("evaluateTags：缺失和多余同时出现时标签与 drift 都累加", () => {
  const result = evaluateTags({
    currentVersion: "0.10.73",
    localTags: ["v0.10.73", "v0.10.74"],
    gitcodeTags: ["v0.10.73", "v0.10.75"],
    githubTags: ["v0.10.73"]
  });
  assert.equal(result.missingTags, 2);
  assert.equal(result.extraTags, 1);
  assert.equal(result.tagsLabel, "miss2+extra1");
  assert.equal(result.tagDrift, 3);
});
