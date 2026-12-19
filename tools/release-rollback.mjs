#!/usr/bin/env node
// 发版回滚，两种模式：
//   1) --to backup/pre-<ver>：回到 release:all 失败前的回滚点。恢复 7 个 bump 文件，
//      删本地 v<ver> tag 与备份 tag；若 HEAD 是失败的发版提交，同时退回回滚点。
//      默认直接执行；加 --dry-run 只打印计划，不写文件、不删 tag、不推远端。
//      --dry-run 会打印计划指纹；执行时加 --expect <指纹> 可在状态漂移时于改动前失败。
//      --record 把计划指纹写入 release/rollback/pre-<ver>.fingerprint.json（gitignore），
//      之后可用 --expect last 读取该记录。
//   2) --to <ver>：旧版发布回滚，从 release-history.tsv 恢复指定版本的 tag 并 force push 双远端。
//      默认空跑；加 --yes 才执行。--dry-run 与 --yes 不能同时使用。
// 回滚点清单在 release/rollback/（gitignore），不会进入提交。
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const HISTORY_PATH = resolve(ROOT, "release-history.tsv");
const STATE_PATH = resolve(ROOT, "release", ".all-state.json");
const ROLLBACK_DIR = resolve(ROOT, "release", "rollback");
const REMOTES = ["origin", "gitcode"];
const args = process.argv.slice(2);
let to = null;
let yes = false;
let dryRun = false;
let reason = null;
let keepPoint = false;
let expect = null;
let record = false;

for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--to") {
    const next = args[index + 1];
    if (!next || next.startsWith("--")) fail("--to <version|backup/pre-version> required");
    to = next;
    index += 1;
  } else if (arg.startsWith("--to=")) {
    to = arg.slice("--to=".length);
  } else if (arg === "--yes") {
    yes = true;
  } else if (arg === "--dry-run") {
    dryRun = true;
  } else if (arg === "--reason") {
    const next = args[index + 1];
    if (!next || next.startsWith("--")) fail("--reason <text> required");
    reason = next;
    index += 1;
  } else if (arg.startsWith("--reason=")) {
    reason = arg.slice("--reason=".length);
  } else if (arg === "--keep-point") {
    keepPoint = true;
  } else if (arg === "--expect") {
    const next = args[index + 1];
    if (!next || next.startsWith("--")) fail("--expect <fingerprint> required");
    expect = next;
    index += 1;
  } else if (arg.startsWith("--expect=")) {
    expect = arg.slice("--expect=".length);
  } else if (arg === "--record" || arg === "--save-fingerprint") {
    record = true;
  } else {
    fail(`args（未知参数：${arg}）`);
  }
}
if (!to) fail("--to <version|backup/pre-version> required");
if (dryRun && yes) fail("--dry-run 与 --yes 不能同时使用");
// --record 只用于空跑留痕：单独传不得顺手执行真实回滚，防止误操作。
if (record && !dryRun) fail("--record 只能与 --dry-run 一起使用（只记录计划，不执行回滚）");
if (expect && expect !== "last" && !/^[0-9a-f]{12,64}$/i.test(expect)) {
  fail("--expect 需要 12–64 位十六进制计划指纹，或 last（读取已记录指纹）");
}

function fail(message) {
  console.error(`ROLLBACK FAIL: ${message}`);
  process.exit(1);
}

function short(sha) {
  return sha ? sha.slice(0, 7) : "?";
}

function git(gitArgs, options = {}) {
  return spawnSync("git", gitArgs, { cwd: ROOT, encoding: "utf8", ...options });
}

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function shortHash(hash, length = 12) {
  return hash ? hash.slice(0, length) : "MISSING";
}

// 计划指纹：把空跑会展示的每一项（文件现状、HEAD 动作、额外文件、tag、镜像、state）
// 规范成固定顺序的 JSON 再取 SHA-256。任一项变化都会得到不同指纹，便于预览后核对。
function planFingerprint(plan) {
  return createHash("sha256").update("rollback-plan-v1\0").update(JSON.stringify(plan)).digest("hex");
}

function expectMatches(expected, actual) {
  const value = expected.toLowerCase();
  return actual.toLowerCase() === value || actual.toLowerCase().startsWith(value);
}

function tagExists(tag) {
  return git(["rev-parse", "-q", "--verify", `refs/tags/${tag}`]).status === 0;
}

function tagCommit(tag) {
  const result = git(["rev-parse", "-q", "--verify", `refs/tags/${tag}^{commit}`]);
  return result.status === 0 ? result.stdout.trim() : null;
}

function remoteRef(remote, ref) {
  const result = git(["ls-remote", remote, ref]);
  if (result.status !== 0) return { ok: false, sha: null, error: (result.stderr || "").trim() };
  const line = result.stdout
    .split(/\r?\n/)
    .map((item) => item.trim().split(/\s+/))
    .find((parts) => parts[1] === ref);
  return { ok: true, sha: line ? line[0] : null };
}

function deleteRemoteTag(remote, tag) {
  return git(["push", "--no-verify", remote, `:refs/tags/${tag}`], { stdio: "inherit" });
}

function clearReleaseState() {
  for (const path of [STATE_PATH, `${STATE_PATH}.tmp`]) {
    if (existsSync(path)) unlinkSync(path);
  }
}

function shanghaiTimestamp(date = new Date()) {
  const local = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return `${local.toISOString().slice(0, 19)}+08:00`;
}

function historyRows() {
  let content = "";
  try {
    content = readFileSync(HISTORY_PATH, "utf8");
  } catch {
    return [];
  }
  return content
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const columns = line.split("\t");
      return {
        time: columns[0],
        version: columns[1],
        commit: columns[2],
        tagSha: columns[3],
        status: columns[4]
      };
    })
    .filter((row) => row.version && row.commit && row.tagSha && row.status === "OK");
}

function appendRollbackHistory(row, version) {
  const record = `${shanghaiTimestamp()}\t${version}\t${row.commit}\t${row.tagSha}\tROLLBACK`;
  const existing = readFileSync(HISTORY_PATH, "utf8");
  const prefix = existing && !existing.endsWith("\n") ? "\n" : "";
  appendFileSync(HISTORY_PATH, `${prefix}${record}\n`, "utf8");
  const added = git(["add", "release-history.tsv"]);
  if (added.status !== 0) fail("history add");
  const committed = git(["commit", "-m", `chore: 记录回滚 v${version}`], { stdio: "inherit" });
  if (committed.status !== 0) fail("history commit");
  console.log(`[rollback] history: ${record}`);
}

// 计划指纹记录文件：放在 gitignore 的 release/rollback/ 下，只在本机留痕。
// --record 写入，--expect last 读取；状态变化后旧记录会失配，这是预期的“复核点”。
function fingerprintRecordPath(version) {
  return resolve(ROLLBACK_DIR, `pre-${version}.fingerprint.json`);
}

function readFingerprintRecord(path, point) {
  if (!existsSync(path)) fail(`没有已记录的计划指纹：${path}（先跑 --dry-run --record）`);
  let saved;
  try {
    saved = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`计划指纹记录解析失败：${error.message}`);
  }
  if (saved.schema !== 1 || saved.point !== point || !/^[0-9a-f]{64}$/i.test(saved.fingerprint || "")) {
    fail(`计划指纹记录不完整或回滚点不匹配：${path}`);
  }
  return saved;
}

function writeFingerprintRecord(path, plan) {
  const saved = {
    schema: 1,
    point: plan.point,
    pointHead: plan.pointHead,
    fingerprint: plan.fingerprint,
    recordedAt: new Date().toISOString(),
    keepPoint: plan.keepPoint,
    head: plan.head,
    files: plan.files,
    extras: plan.extras,
    tags: plan.tags,
    remotes: plan.remotes,
    mirror: plan.mirror,
    state: plan.state
  };
  writeFileSync(path, `${JSON.stringify(saved, null, 2)}\n`, "utf8");
  return saved;
}

// 生成回滚点空跑计划：只读文件与 git/远端状态，不写任何东西。
// 计划同时用于 --dry-run 展示和 --expect 指纹核对，保证“看到的”与“要执行的”是同一份状态。
function buildPointPlan({ point, pointHead, files, manifest, vTag }) {
  const fileStates = files.map((file) => {
    const full = resolve(ROOT, file.path);
    const current = existsSync(full) ? sha256File(full) : "MISSING";
    return { path: file.path, point: file.sha256, current, changed: current !== file.sha256 };
  });

  const currentHead = git(["rev-parse", "HEAD"]).stdout.trim();
  const subject = git(["log", "-1", "--format=%s", currentHead]).stdout.trim();
  let headAction = "keep";
  if (currentHead === pointHead) headAction = "at-point";
  else if (/^chore: (发布|记录发版|记录回滚) v/.test(subject)) headAction = "reset";

  const changed = git(["-c", "core.quotePath=false", "diff", "--name-only", pointHead, "--"])
    .stdout.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const manifestPaths = new Set(files.map((file) => file.path));
  const extras = changed.filter((path) => !manifestPaths.has(path));
  const restoreExtras = extras.filter((path) => git(["cat-file", "-e", `${pointHead}:${path}`]).status === 0);
  const removeExtras = extras.filter((path) => !restoreExtras.includes(path));

  const localTag = tagExists(vTag) ? "delete" : "absent";
  const pointTag = keepPoint ? "keep" : tagExists(point) ? "delete" : "absent";

  const remotes = {};
  for (const remote of REMOTES) {
    const baseline = manifest.remotes?.tags?.[remote];
    const current = remoteRef(remote, `refs/tags/${vTag}`);
    let action = "manual";
    if (current.ok && (!baseline || baseline.ok)) {
      if (baseline?.sha) action = "restore";
      else if (current.sha) action = "delete";
      else action = "absent";
    }
    remotes[remote] = {
      action,
      baselineOk: Boolean(baseline?.ok),
      baseline: baseline?.sha || null,
      currentOk: current.ok,
      current: current.sha || null
    };
  }

  const originMain = manifest.remotes?.originMain;
  const mirrorCurrent = originMain?.ok && originMain.sha ? remoteRef("origin", "refs/heads/main") : null;
  let mirrorAction = "manual";
  let mirrorReason = "baseline";
  if (originMain?.ok && originMain.sha) {
    if (!mirrorCurrent?.ok) {
      mirrorReason = "read";
    } else {
      mirrorAction = mirrorCurrent.sha === originMain.sha ? "present" : "restore";
      mirrorReason = null;
    }
  }

  const plan = {
    schema: 1,
    point,
    pointHead,
    files: fileStates,
    head: { current: currentHead, subject, action: headAction },
    extras: { restore: restoreExtras, remove: removeExtras },
    tags: { local: localTag, point: pointTag },
    remotes,
    mirror: {
      action: mirrorAction,
      reason: mirrorReason,
      baseline: originMain?.sha || null,
      current: mirrorCurrent?.sha || null
    },
    state: existsSync(STATE_PATH) ? "clear" : "absent",
    keepPoint
  };
  plan.fingerprint = planFingerprint(plan);
  return plan;
}

// release:all 失败点回滚：清单 + 本地备份 tag，不碰远端。
function rollbackToPoint(version) {
  const point = `backup/pre-${version}`;
  const vTag = `v${version}`;
  const manifestPath = resolve(ROLLBACK_DIR, `pre-${version}.json`);
  if (!existsSync(manifestPath)) fail(`缺少回滚清单 release/rollback/pre-${version}.json`);

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    fail(`回滚清单解析失败：${error.message}`);
  }
  if (manifest.point !== point || !Array.isArray(manifest.files) || manifest.files.length === 0) {
    fail(`回滚清单不完整：${manifestPath}`);
  }

  const pointHead = tagCommit(point);
  if (!pointHead) fail(`回滚点 tag ${point} 不存在`);
  if (manifest.head && manifest.head !== pointHead) {
    fail(`回滚点 tag/清单不一致（tag ${short(pointHead)} / manifest ${short(manifest.head)}）`);
  }

  const files = manifest.files;
  for (const file of files) {
    if (
      typeof file.path !== "string" ||
      file.path.startsWith("/") ||
      file.path.split("/").includes("..") ||
      typeof file.sha256 !== "string"
    ) {
      fail(`回滚清单含非法条目：${JSON.stringify(file)}`);
    }
  }

  console.log(`[rollback] point: ${point} -> ${short(pointHead)}（${files.length} files）`);

  // 只有空跑、--expect 或 --record 才计算计划指纹：默认真实回滚不额外读远端，保持原有恢复路径。
  let plan = null;
  const recordPath = fingerprintRecordPath(version);
  if (dryRun || expect || record) {
    plan = buildPointPlan({ point, pointHead, files, manifest, vTag });
    if (expect === "last") {
      const saved = readFingerprintRecord(recordPath, point);
      expect = saved.fingerprint;
      console.log(`[rollback] loaded fingerprint: ${shortHash(expect)}（${recordPath}）`);
    }
    if (expect && !expectMatches(expect, plan.fingerprint)) {
      fail(`计划指纹不匹配：--expect ${expect} / 当前 ${shortHash(plan.fingerprint)}（状态已变化，重新 --dry-run 后再执行）`);
    }
    if (record) {
      writeFingerprintRecord(recordPath, plan);
      console.log(`[rollback] plan fingerprint recorded: ${recordPath}（${shortHash(plan.fingerprint)}）`);
    }
  }

  // 空跑只打印计划：不 checkout、不删 tag、不推远端、不清理 state。
  if (dryRun) {
    const changedFiles = plan.files.filter((file) => file.changed).length;
    console.log(`[rollback] would restore files: ${changedFiles}/${files.length} 个与回滚点不一致`);
    for (const file of plan.files) {
      console.log(
        `[rollback] file ${file.path}: point ${shortHash(file.point)} / now ${shortHash(file.current)}（${file.changed ? "不一致" : "一致"}）`
      );
    }

    if (plan.head.action === "at-point") {
      console.log(`[rollback] HEAD 已在回滚点 ${short(pointHead)}`);
    } else if (plan.head.action === "reset") {
      console.log(`[rollback] would reset HEAD: ${short(plan.head.current)} -> ${short(pointHead)}（${plan.head.subject}）`);
    } else {
      console.log(`[rollback] would keep HEAD ${short(plan.head.current)}（非发版提交：${plan.head.subject}）`);
    }

    if (plan.extras.restore.length > 0) {
      console.log(`[rollback] would restore extras (${plan.extras.restore.length}): ${plan.extras.restore.slice(0, 8).join("、")}`);
    }
    if (plan.extras.remove.length > 0) {
      console.log(`[rollback] would remove extras (${plan.extras.remove.length}): ${plan.extras.remove.slice(0, 8).join("、")}`);
    }

    const localTagPlan = plan.tags.local === "delete" ? `would delete ${vTag}` : `${vTag} absent`;
    console.log(`[rollback] local tag: ${localTagPlan}`);
    if (!keepPoint) {
      console.log(
        plan.tags.point === "delete" ? `[rollback] would delete point: ${point}` : `[rollback] point ${point} absent（不会重复删除）`
      );
    }

    let remoteTagPlan = "plan";
    for (const remote of REMOTES) {
      const remotePlan = plan.remotes[remote];
      if (remotePlan.action === "manual") {
        console.log(`[rollback] ${remote} tag ${vTag} 状态/基线未知，真实回滚需人工处理`);
        remoteTagPlan = "manual";
      } else if (remotePlan.action === "restore") {
        console.log(`[rollback] would restore ${remote} tag ${vTag} -> ${short(remotePlan.baseline)}`);
      } else if (remotePlan.action === "delete") {
        console.log(`[rollback] would delete ${remote} tag ${vTag}`);
      } else {
        console.log(`[rollback] ${remote} tag ${vTag} already absent`);
      }
    }

    let mirrorPlan = "plan";
    if (plan.mirror.action === "manual") {
      console.log(
        plan.mirror.reason === "read"
          ? "[rollback] GitHub main 状态读取失败，真实回滚需人工恢复"
          : "[rollback] GitHub main 基线未知，真实回滚需人工恢复"
      );
      mirrorPlan = "manual";
    } else if (plan.mirror.action === "restore") {
      console.log(`[rollback] would force push GitHub main: ${short(plan.mirror.current)} -> ${short(plan.mirror.baseline)}`);
    } else {
      console.log(`[rollback] GitHub main already at ${short(plan.mirror.baseline)}`);
    }

    const statePlan = plan.state === "clear" ? "would clear state" : "state absent";
    console.log(`[rollback] state: ${statePlan}`);
    console.log(`[rollback] plan fingerprint: ${plan.fingerprint}`);
    if (expect) console.log(`[rollback] fingerprint match: ${shortHash(plan.fingerprint)}（--expect 已核对）`);
    console.log(
      `ROLLBACK DRY-RUN | point ${point} | files ${files.length} | changed ${changedFiles} | fingerprint ${shortHash(plan.fingerprint)} | local-tag ${localTagPlan} | remote-tag ${remoteTagPlan} | mirror ${mirrorPlan} | state ${statePlan}`
    );
    process.exit(0);
  }

  if (expect) console.log(`[rollback] fingerprint match: ${shortHash(plan.fingerprint)}（--expect 已核对）`);

  // 真实回滚只允许从干净工作区开始，避免把用户未提交的改动一起 checkout 或收尾提交。
  const initialStatus = git(["status", "--porcelain"]).stdout.trim();
  if (initialStatus) {
    fail("工作区不干净，拒绝真实回滚；先提交或清理后再执行（--dry-run 仍可用于预览）");
  }

  // 先判定 HEAD 类型：非发版提交会在恢复后自动收尾提交，必须提前确认 git 身份可用，
  // 避免文件已经恢复、tag 还没删时才发现无法 commit，留下半回滚状态。
  const headBefore = git(["rev-parse", "HEAD"]).stdout.trim();
  const headSubject = git(["log", "-1", "--format=%s", headBefore]).stdout.trim();
  const willResetToPoint = headBefore !== pointHead && /^chore: (发布|记录发版|记录回滚) v/.test(headSubject);
  const willCommit = headBefore !== pointHead && !willResetToPoint;
  if (willCommit) {
    const author = git(["var", "GIT_AUTHOR_IDENT"]);
    const committer = git(["var", "GIT_COMMITTER_IDENT"]);
    if (author.status !== 0 || committer.status !== 0) {
      fail("缺少 git 提交身份，无法生成回滚收尾提交；先设置 user.name/user.email（--dry-run 不受影响）");
    }
  }

  const checkout = git(["checkout", point, "--", ...files.map((file) => file.path)]);
  if (checkout.status !== 0) {
    fail(`checkout 失败：${(checkout.stderr || checkout.stdout || "").trim()}`);
  }

  // build 还会改 game/main.js 等被跟踪产物；7 个 bump 文件之外也一并恢复到回滚点，避免回滚后工作区仍脏。
  const changed = git(["-c", "core.quotePath=false", "diff", "--name-only", pointHead, "--"])
    .stdout.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const manifestPaths = new Set(files.map((file) => file.path));
  const extras = changed.filter((path) => !manifestPaths.has(path));
  if (extras.length > 0) {
    for (const path of extras) {
      const inPoint = git(["cat-file", "-e", `${pointHead}:${path}`]);
      if (inPoint.status === 0) {
        const extraCheckout = git(["checkout", point, "--", path]);
        if (extraCheckout.status !== 0) {
          fail(`构建产物恢复失败：${(extraCheckout.stderr || extraCheckout.stdout || "").trim()}`);
        }
      } else {
        // 发版过程中新建的 release-history.tsv 等文件，回滚点里没有，直接删掉。
        const full = resolve(ROOT, path);
        if (existsSync(full)) unlinkSync(full);
      }
    }
    console.log(`[rollback] 额外恢复/清理 ${extras.length} 个发版产物：${extras.join("、")}`);
  }

  // ship 失败时 release:all 已经生成过发版 commit；若当前 HEAD 就是这类提交，退回回滚点。
  let resetToPoint = false;
  if (headBefore !== pointHead) {
    if (willResetToPoint) {
      const reset = git(["reset", "--mixed", pointHead]);
      if (reset.status !== 0) fail(`HEAD 退回回滚点失败：${(reset.stderr || "").trim()}`);
      resetToPoint = true;
      console.log(`[rollback] HEAD: ${short(headBefore)} -> ${short(pointHead)}（${headSubject}）`);
    } else {
      console.log(`[rollback] HEAD 保持 ${short(headBefore)}（非发版提交，不 reset）`);
    }
  }

  let restoredCount = 0;
  for (const file of files) {
    const full = resolve(ROOT, file.path);
    if (existsSync(full) && sha256File(full) === file.sha256) restoredCount += 1;
    else console.error(`[rollback] 未恢复：${file.path}`);
  }
  const restored = restoredCount === files.length;
  console.log(`[rollback] files: ${restoredCount}/${files.length} SHA-256 匹配`);

  // 晚回滚：HEAD 是发版后的文档/工具提交，不能 reset，否则会丢掉这些提交。
  // 此时把回滚后的全部已跟踪改动收尾成一个“记录回滚”提交，保证工作区干净、状态可审计。
  if (!resetToPoint && headBefore !== pointHead) {
    const pending = git(["status", "--porcelain"]).stdout.trim();
    if (pending) {
      const staged = git(["add", "-u"]);
      if (staged.status !== 0) fail(`回滚收尾暂存失败：${(staged.stderr || staged.stdout || "").trim()}`);
      const committed = git(["commit", "-m", `chore: 记录回滚 v${version}`], { stdio: "inherit" });
      if (committed.status !== 0) fail("回滚收尾提交失败");
      const newHead = git(["rev-parse", "HEAD"]).stdout.trim();
      console.log(`[rollback] 回滚收尾提交: ${short(newHead)}（chore: 记录回滚 v${version}）`);
    }
  }

  const remoteTagRef = `refs/tags/${vTag}`;
  const remoteBefore = {
    origin: remoteRef("origin", remoteTagRef),
    gitcode: remoteRef("gitcode", remoteTagRef)
  };
  const afterShip = Boolean(remoteBefore.origin.sha || remoteBefore.gitcode.sha);

  if (tagExists(vTag)) {
    const removed = git(["tag", "-d", vTag]);
    if (removed.status !== 0) fail(`删除本地 tag ${vTag} 失败`);
    console.log(`[rollback] deleted tag: ${vTag}`);
  } else {
    console.log(`[rollback] tag ${vTag} 不存在（无需删除）`);
  }

  clearReleaseState();
  console.log("[rollback] state cleared");

  // 晚回滚：双远端 tag 按回滚点基线恢复（基线不存在则删除）。
  let remoteTagDel = true;
  for (const remote of ["origin", "gitcode"]) {
    const baseline = manifest.remotes?.tags?.[remote];
    const current = remoteRef(remote, remoteTagRef);
    if (!current.ok) {
      console.error(`[rollback] ${remote} tag 状态未知，远端需手动处理：${remote} ${remoteTagRef}`);
      remoteTagDel = false;
      continue;
    }
    if (baseline && !baseline.ok) {
      console.error(`[rollback] ${remote} tag 基线未知，远端需手动处理：git push ${remote} :${remoteTagRef}`);
      remoteTagDel = false;
      continue;
    }
    if (baseline?.sha) {
      const pushed = git(["push", "--no-verify", "--force", remote, `${baseline.sha}:${remoteTagRef}`], { stdio: "inherit" });
      if (pushed.status !== 0) {
        console.error(`[rollback] ${remote} tag 恢复失败，需手动：git push --force ${remote} ${baseline.sha}:${remoteTagRef}`);
        remoteTagDel = false;
      } else {
        console.log(`[rollback] ${remote} tag 恢复：${vTag} -> ${short(baseline.sha)}`);
      }
    } else if (current.sha) {
      const removed = deleteRemoteTag(remote, vTag);
      if (removed.status !== 0) {
        console.error(`[rollback] ${remote} tag 删除失败，需手动：git push ${remote} :${remoteTagRef}`);
        remoteTagDel = false;
      } else {
        console.log(`[rollback] ${remote} tag 删除：${vTag}`);
      }
    }
    const check = remoteRef(remote, remoteTagRef);
    const expected = baseline?.sha || null;
    if (!check.ok || check.sha !== expected) remoteTagDel = false;
  }

  // 晚回滚：GitHub main 恢复回滚点记录的 orphan sha。
  let mirrorRestored = true;
  const originMain = manifest.remotes?.originMain;
  if (!originMain || !originMain.ok || !originMain.sha) {
    console.error("[rollback] GitHub mirror 基线未知，远端需手动恢复 origin/main");
    mirrorRestored = false;
  } else {
    const current = remoteRef("origin", "refs/heads/main");
    if (!current.ok) {
      console.error("[rollback] GitHub mirror 状态读取失败，远端需手动恢复 origin/main");
      mirrorRestored = false;
    } else if (current.sha !== originMain.sha) {
      const object = git(["cat-file", "-e", `${originMain.sha}^{commit}`]);
      if (object.status !== 0) {
        const fetched = git(["fetch", "--no-tags", "origin", originMain.sha]);
        if (fetched.status !== 0) {
          console.error(
            `[rollback] 缺少 mirror 原提交 ${short(originMain.sha)}，需手动：git push --force origin ${originMain.sha}:refs/heads/main`
          );
          mirrorRestored = false;
        }
      }
      if (mirrorRestored) {
        const pushed = git(["push", "--no-verify", "--force", "origin", `${originMain.sha}:refs/heads/main`], { stdio: "inherit" });
        if (pushed.status !== 0) {
          console.error(`[rollback] GitHub mirror 恢复失败，需手动：git push --force origin ${originMain.sha}:refs/heads/main`);
          mirrorRestored = false;
        } else {
          console.log(`[rollback] GitHub mirror 恢复：origin/main -> ${short(originMain.sha)}`);
        }
      }
    } else {
      console.log(`[rollback] GitHub mirror 未变化：origin/main -> ${short(originMain.sha)}`);
    }
    const check = remoteRef("origin", "refs/heads/main");
    if (!check.ok || check.sha !== originMain.sha) mirrorRestored = false;
  }

  // release-history.tsv 若是本次才新建的未跟踪文件，reset 后会残留；删掉它才干净。
  if (existsSync(HISTORY_PATH)) {
    const tracked = git(["ls-files", "--error-unmatch", "release-history.tsv"]);
    if (tracked.status !== 0) {
      unlinkSync(HISTORY_PATH);
      console.log("[rollback] removed untracked release-history.tsv");
    }
  }

  if (!keepPoint) {
    if (tagExists(point)) {
      const removed = git(["tag", "-d", point]);
      if (removed.status !== 0) fail(`删除回滚点 tag ${point} 失败`);
      console.log(`[rollback] deleted point: ${point}`);
    }
  }

  const tagDel = !tagExists(vTag);
  const tagsClean = tagDel && (keepPoint || !tagExists(point));
  const clean = git(["status", "--porcelain"]).stdout.trim() === "";
  const failure = reason || manifest.failure || "manual";
  console.log(
    `RELEASE ROLLBACK | point ${point} | files ${files.length} | ${failure} | restored ${restored ? "y" : "n"} | tags-clean ${tagsClean ? "y" : "n"}`
  );
  console.log(
    `ROLLBACK LATE | after-ship ${afterShip ? "y" : "n"} | tag-del ${tagDel ? "y" : "n"} | remote-tag-del ${remoteTagDel ? "y" : "n"} | files-restored ${restored ? "y" : "n"} | mirror-restored ${mirrorRestored ? "y" : "n"} | clean ${clean ? "y" : "n"}`
  );
  process.exit(tagDel && remoteTagDel && restored && mirrorRestored && clean ? 0 : 1);
}

// 旧版发布回滚：按 release-history.tsv 恢复 tag，force push origin + gitcode。
function rollbackReleasedVersion() {
  if (expect) fail("--expect 仅支持回滚点模式（--to backup/pre-<版本>）");
  if (record) fail("--record 仅支持回滚点模式（--to backup/pre-<版本>）");
  const version = to.startsWith("v") ? to.slice(1) : to;
  const tag = `v${version}`;

  const row = historyRows()
    .filter((item) => item.version === version)
    .at(-1);
  if (!row) fail(`${version} not in history`);

  const commitCheck = git(["cat-file", "-e", `${row.commit}^{commit}`]);
  if (commitCheck.status !== 0) fail(`commit ${short(row.commit)} not found`);
  const tagType = git(["cat-file", "-t", row.tagSha]);
  if (tagType.status !== 0) fail(`tag ${short(row.tagSha)} not found`);
  const tagCommitSha = git(["rev-parse", `${row.tagSha}^{commit}`]);
  if (tagCommitSha.status !== 0 || tagCommitSha.stdout.trim() !== row.commit) {
    fail(`tag/commit mismatch（tag ${short(row.tagSha)} / commit ${short(row.commit)}）`);
  }

  const current = git(["rev-parse", "-q", "--verify", `refs/tags/${tag}`]);
  const currentSha = current.status === 0 ? current.stdout.trim() : null;

  console.log(`[rollback] history: ${row.time} ${version} commit ${short(row.commit)} tag ${short(row.tagSha)}`);
  if (currentSha) {
    console.log(`[rollback] current tag: ${tag} -> ${short(currentSha)}`);
  } else {
    console.log(`[rollback] current tag: ${tag} 不存在`);
  }
  console.log(`[rollback] plan: tag ${tag} -> ${short(row.tagSha)}（tag sha，commit ${short(row.commit)}）`);
  console.log(`[rollback] plan: force push ${REMOTES.join(" + ")}`);

  if (!yes) {
    console.log("[rollback] dry-run：未修改 tag、未推送（加 --yes 才执行）");
    console.log(`ROLLBACK DRY-RUN | tag ${tag} -> ${short(row.tagSha)} | commit ${short(row.commit)} | force push ${REMOTES.join(" + ")}`);
    process.exit(0);
  }

  const updated = git(["update-ref", `refs/tags/${tag}`, row.tagSha]);
  if (updated.status !== 0) fail("tag");
  console.log(`[rollback] tag updated: ${tag} -> ${short(row.tagSha)}`);

  for (const remote of REMOTES) {
    const pushed = git(["push", "--force", remote, `refs/tags/${tag}`], { stdio: "inherit" });
    if (pushed.status !== 0) fail(`push ${remote}`);
  }
  console.log(`[rollback] pushed: ${REMOTES.join(" + ")}`);
  appendRollbackHistory(row, version);
  console.log(`ROLLBACK OK | tag ${tag} -> ${short(row.tagSha)} | commit ${short(row.commit)} | history ROLLBACK`);
}

const prePoint = /^backup\/pre-(\d+\.\d+\.\d+)$/.exec(to);
if (prePoint) rollbackToPoint(prePoint[1]);
else rollbackReleasedVersion();
