// 回滚空跑冒烟：
// 在临时裸仓库里造一个“0.10.76 已发、当前 HEAD 是后续文档提交”的场景，
// 跑 release:rollback --dry-run，断言输出计划且文件/HEAD/tag/state 全部不变。
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const TOOL = join(ROOT, "tools", "release-rollback.mjs");
const NODE = process.execPath;
const FILES = ["VERSION", "package.json", "package-lock.json", "game/src/main.js", "game/sw.js", "game/asset-packs.json", "CHANGELOG.md"];

const git = (cwd, args) => {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, `git ${args.join(" ")}\n${result.stderr}${result.stdout}`);
  return result.stdout.trim();
};

const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

function writeVersion(root, version) {
  const write = (rel, content) => {
    const full = join(root, rel);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, content);
  };
  write("VERSION", `${version}\n`);
  write("package.json", `${JSON.stringify({ name: "rollback-smoke", version }, null, 2)}\n`);
  write("package-lock.json", `${JSON.stringify({ name: "rollback-smoke", version, lockfileVersion: 3 }, null, 2)}\n`);
  write("game/src/main.js", `const VERSION = "${version}";\n`);
  write("game/sw.js", `const VERSION = "${version}";\n`);
  write("game/asset-packs.json", `${JSON.stringify({ version }, null, 2)}\n`);
  write("CHANGELOG.md", `# ${version}\n`);
}

test("回滚空跑只打印计划，不改文件/HEAD/tag/state", () => {
  const root = join(tmpdir(), `oneknife-rollback-smoke-${process.pid}-${Date.now()}`);
  try {
    mkdirSync(join(root, "tools"), { recursive: true });
    copyFileSync(TOOL, join(root, "tools", "release-rollback.mjs"));
    git(root, ["init", "-q"]);
    git(root, ["config", "user.email", "smoke@example.com"]);
    git(root, ["config", "user.name", "rollback-smoke"]);
    git(root, ["checkout", "-q", "-b", "main"]);

    // 回滚点：0.10.75 的 7 个 bump 文件。
    writeVersion(root, "0.10.75");
    git(root, ["add", "-A"]);
    git(root, ["commit", "-q", "-m", "base 0.10.75"]);
    const point = git(root, ["rev-parse", "HEAD"]);
    git(root, ["tag", "backup/pre-0.10.76"]);

    // 回滚清单：记录回滚点 head 与 7 文件哈希。
    mkdirSync(join(root, "release", "rollback"), { recursive: true });
    const manifest = {
      point: "backup/pre-0.10.76",
      target: "0.10.76",
      fromVersion: "0.10.75",
      head: point,
      failure: null,
      remotes: {
        originMain: { ok: true, sha: point },
        tags: { origin: { ok: true, sha: null }, gitcode: { ok: true, sha: null } }
      },
      files: FILES.map((path) => ({ path, sha256: sha256(join(root, path)) }))
    };
    writeFileSync(join(root, "release", "rollback", "pre-0.10.76.json"), `${JSON.stringify(manifest, null, 2)}\n`);

    // 发版提交 + 后续文档提交，模拟“已发 0.10.76，但 HEAD 不是发版提交”。
    writeVersion(root, "0.10.76");
    git(root, ["add", "-A"]);
    git(root, ["commit", "-q", "-m", "chore: 发布 v0.10.76"]);
    git(root, ["tag", "v0.10.76"]);
    writeFileSync(join(root, "CURRENT.md"), "后续文档\n");
    git(root, ["add", "CURRENT.md"]);
    git(root, ["commit", "-q", "-m", "docs: 后续文档"]);

    // 两个裸远端：有 v0.10.76 tag，main 指向当前 HEAD。
    mkdirSync(join(root, "remotes"), { recursive: true });
    for (const name of ["origin", "gitcode"]) {
      const bare = join(root, "remotes", `${name}.git`);
      git(root, ["init", "--bare", "-q", bare]);
      git(root, ["remote", "add", name, bare]);
      git(root, ["push", "-q", name, "main", "refs/tags/v0.10.76"]);
    }
    writeFileSync(join(root, "release", ".all-state.json"), '{"version":"0.10.76"}\n');

    const snapshot = () => ({
      head: git(root, ["rev-parse", "HEAD"]),
      status: git(root, ["status", "--porcelain"]),
      tags: git(root, ["tag", "-l"]),
      files: FILES.map((path) => sha256(join(root, path))),
      state: existsSync(join(root, "release", ".all-state.json"))
    });
    const before = snapshot();

    const run = (args) => {
      const result = spawnSync(NODE, ["tools/release-rollback.mjs", ...args], { cwd: root, encoding: "utf8" });
      return { status: result.status, output: `${result.stdout}${result.stderr}` };
    };
    const fingerprint = (text) => {
      const match = text.match(/\[rollback\] plan fingerprint: ([0-9a-f]{64})/);
      assert.ok(match, `缺少计划指纹：${text}`);
      return match[1];
    };

    const result = run(["--to", "backup/pre-0.10.76", "--dry-run"]);
    const output = result.output;
    assert.equal(result.status, 0, output);
    assert.match(output, /ROLLBACK DRY-RUN \| point backup\/pre-0\.10\.76/);
    assert.match(output, /would delete v0\.10\.76/);
    assert.match(output, /would delete origin tag v0\.10\.76/);
    assert.match(output, /would delete gitcode tag v0\.10\.76/);
    assert.match(output, /would force push GitHub main: .* -> /);
    assert.match(output, /state: would clear state/);
    assert.match(output, /file VERSION: point [0-9a-f]{12} \/ now [0-9a-f]{12}（不一致）/);
    const fp = fingerprint(output);

    // 指纹必须可重复：同一状态连续两次空跑应得到同一指纹。
    const again = run(["--to", "backup/pre-0.10.76", "--dry-run"]);
    assert.equal(again.status, 0, again.output);
    assert.equal(fingerprint(again.output), fp);

    // 任一被回滚文件变化，指纹必须变化；恢复内容后指纹回到原值。
    const versionPath = join(root, "VERSION");
    const versionBytes = readFileSync(versionPath);
    writeFileSync(versionPath, "0.10.76-tampered\n");
    const tampered = run(["--to", "backup/pre-0.10.76", "--dry-run"]);
    assert.equal(tampered.status, 0, tampered.output);
    const fpTampered = fingerprint(tampered.output);
    assert.notEqual(fpTampered, fp, "VERSION 变化后计划指纹不应相同");
    writeFileSync(versionPath, versionBytes);
    const restored = run(["--to", "backup/pre-0.10.76", "--dry-run"]);
    assert.equal(fingerprint(restored.output), fp);

    // --expect 命中放行；不匹配时 dry-run 与真实执行都在改动前失败。
    const matched = run(["--to", "backup/pre-0.10.76", "--dry-run", "--expect", fp]);
    assert.equal(matched.status, 0, matched.output);
    assert.match(matched.output, /fingerprint match: [0-9a-f]{12}（--expect 已核对）/);

    for (const args of [
      ["--to", "backup/pre-0.10.76", "--dry-run", "--expect", "deadbeefdeadbeef"],
      ["--to", "backup/pre-0.10.76", "--expect", "deadbeefdeadbeef"]
    ]) {
      const mismatch = run(args);
      assert.equal(mismatch.status, 1, mismatch.output);
      assert.match(mismatch.output, /计划指纹不匹配：--expect deadbeefdeadbeef \/ 当前 [0-9a-f]{12}/);
      assert.deepEqual(snapshot(), before);
    }

    // --expect 只属于回滚点模式，旧版 tag 回滚必须拒绝，避免误以为已核对。
    const released = run(["--to", "0.10.76", "--expect", fp]);
    assert.equal(released.status, 1);
    assert.match(released.output, /--expect 仅支持回滚点模式/);

    // 关键断言：空跑与指纹核对都没有产生任何实际改动。
    assert.deepEqual(snapshot(), before);

    const conflict = run(["--to", "backup/pre-0.10.76", "--dry-run", "--yes"]);
    assert.equal(conflict.status, 1);
    assert.match(conflict.output, /--dry-run 与 --yes 不能同时使用/);
    assert.deepEqual(snapshot(), before);

    // --record 落盘计划指纹；--expect last 读取记录，状态漂移时仍在改动前失败。
    const recordPath = join(root, "release", "rollback", "pre-0.10.76.fingerprint.json");
    const recorded = run(["--to", "backup/pre-0.10.76", "--dry-run", "--record"]);
    assert.equal(recorded.status, 0, recorded.output);
    assert.match(recorded.output, /plan fingerprint recorded: .*pre-0\.10\.76\.fingerprint\.json/);
    assert.ok(existsSync(recordPath), "应生成计划指纹记录");
    const saved = JSON.parse(readFileSync(recordPath, "utf8"));
    assert.equal(saved.fingerprint, fp);
    assert.equal(saved.point, "backup/pre-0.10.76");

    const viaLast = run(["--to", "backup/pre-0.10.76", "--dry-run", "--expect", "last"]);
    assert.equal(viaLast.status, 0, viaLast.output);
    assert.match(viaLast.output, /loaded fingerprint: [0-9a-f]{12}/);
    assert.match(viaLast.output, /fingerprint match: [0-9a-f]{12}/);

    const versionOriginal = readFileSync(versionPath);
    writeFileSync(versionPath, "0.10.76-drifted\n");
    const stale = run(["--to", "backup/pre-0.10.76", "--dry-run", "--expect", "last"]);
    assert.equal(stale.status, 1, stale.output);
    assert.match(stale.output, /计划指纹不匹配：--expect [0-9a-f]{64} \/ 当前 [0-9a-f]{12}/);
    writeFileSync(versionPath, versionOriginal);
    const reloaded = run(["--to", "backup/pre-0.10.76", "--dry-run", "--expect", "last"]);
    assert.equal(reloaded.status, 0, reloaded.output);

    // 单独 --record 不得触发真实回滚，必须在开头拒绝且零改动。
    const beforeNoDry = snapshot();
    const recordNoDry = run(["--to", "backup/pre-0.10.76", "--record"]);
    assert.equal(recordNoDry.status, 1, recordNoDry.output);
    assert.match(recordNoDry.output, /--record 只能与 --dry-run 一起使用/);
    assert.deepEqual(snapshot(), beforeNoDry);

    const releasedRecord = run(["--to", "0.10.76", "--dry-run", "--record"]);
    assert.equal(releasedRecord.status, 1);
    assert.match(releasedRecord.output, /--record 仅支持回滚点模式/);

    console.log(
      "ROLLBACK SMOKE OK | dry-run 零改动 | 计划指纹稳定且随文件变化 | 指纹记录/--expect last | 单独 --record 拒绝 | --expect 命中/不匹配 | 双远端 tag 计划 | state 保留 | 参数互斥"
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("晚回滚保留 HEAD 时自动收尾提交并保持工作区干净", () => {
  const root = join(tmpdir(), `oneknife-rollback-late-${process.pid}-${Date.now()}`);
  try {
    mkdirSync(join(root, "tools"), { recursive: true });
    copyFileSync(TOOL, join(root, "tools", "release-rollback.mjs"));
    git(root, ["init", "-q"]);
    git(root, ["config", "user.email", "smoke@example.com"]);
    git(root, ["config", "user.name", "rollback-smoke"]);
    git(root, ["checkout", "-q", "-b", "main"]);

    // release/ 下的回滚清单与指纹是本机状态，不应出现在 git status 里。
    writeFileSync(join(root, ".gitignore"), "release/\nremotes/\n");
    writeVersion(root, "0.10.75");
    git(root, ["add", "-A"]);
    git(root, ["commit", "-q", "-m", "base 0.10.75"]);
    const point = git(root, ["rev-parse", "HEAD"]);
    git(root, ["tag", "backup/pre-0.10.76"]);

    mkdirSync(join(root, "release", "rollback"), { recursive: true });
    const manifest = {
      point: "backup/pre-0.10.76",
      target: "0.10.76",
      fromVersion: "0.10.75",
      head: point,
      failure: null,
      remotes: {
        originMain: { ok: true, sha: point },
        tags: { origin: { ok: true, sha: null }, gitcode: { ok: true, sha: null } }
      },
      files: FILES.map((path) => ({ path, sha256: sha256(join(root, path)) }))
    };
    writeFileSync(join(root, "release", "rollback", "pre-0.10.76.json"), `${JSON.stringify(manifest, null, 2)}\n`);

    // 发版提交后又有文档提交，模拟当前 HEAD 不是发版提交的晚回滚场景。
    writeVersion(root, "0.10.76");
    git(root, ["add", "-A"]);
    git(root, ["commit", "-q", "-m", "chore: 发布 v0.10.76"]);
    git(root, ["tag", "v0.10.76"]);
    writeFileSync(join(root, "CURRENT.md"), "发版后的文档\n");
    git(root, ["add", "CURRENT.md"]);
    git(root, ["commit", "-q", "-m", "docs: 发版后文档"]);
    const docsHead = git(root, ["rev-parse", "HEAD"]);

    mkdirSync(join(root, "remotes"), { recursive: true });
    for (const name of ["origin", "gitcode"]) {
      const bare = join(root, "remotes", `${name}.git`);
      git(root, ["init", "--bare", "-q", bare]);
      git(root, ["remote", "add", name, bare]);
      git(root, ["push", "-q", name, "main", "refs/tags/v0.10.76"]);
    }

    // 缺少提交身份时必须在 checkout 前失败，不能留下半回滚工作区。
    git(root, ["config", "--unset", "user.email"]);
    git(root, ["config", "--unset", "user.name"]);
    const blocked = spawnSync(NODE, ["tools/release-rollback.mjs", "--to", "backup/pre-0.10.76"], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" }
    });
    const blockedOutput = `${blocked.stdout}${blocked.stderr}`;
    assert.equal(blocked.status, 1, blockedOutput);
    assert.match(blockedOutput, /缺少 git 提交身份/);
    assert.equal(git(root, ["rev-parse", "HEAD"]), docsHead, "身份检查失败时 HEAD 不能变化");
    assert.equal(readFileSync(join(root, "VERSION"), "utf8"), "0.10.76\n");
    assert.equal(git(root, ["status", "--porcelain"]), "", "身份检查失败时工作区不能变化");

    git(root, ["config", "user.email", "smoke@example.com"]);
    git(root, ["config", "user.name", "rollback-smoke"]);
    const result = spawnSync(NODE, ["tools/release-rollback.mjs", "--to", "backup/pre-0.10.76"], {
      cwd: root,
      encoding: "utf8"
    });
    const output = `${result.stdout}${result.stderr}`;
    assert.equal(result.status, 0, output);
    assert.match(output, /回滚收尾提交: [0-9a-f]{7}（chore: 记录回滚 v0\.10\.76）/);
    assert.match(output, /ROLLBACK LATE .*clean y/);

    assert.equal(git(root, ["status", "--porcelain"]), "", "晚回滚后工作区应为空");
    assert.equal(readFileSync(join(root, "VERSION"), "utf8"), "0.10.75\n");
    assert.equal(existsSync(join(root, "CURRENT.md")), false, "回滚点没有的文档应被清理");
    assert.equal(git(root, ["log", "-1", "--format=%s"]), "chore: 记录回滚 v0.10.76");
    assert.equal(git(root, ["rev-parse", "HEAD^"]), docsHead, "回滚收尾提交应接在原 HEAD 上，不丢文档历史");
    assert.equal(git(root, ["tag", "-l"]), "", "本地发版 tag 与回滚点 tag 都应删除");
    assert.equal(git(root, ["ls-remote", "origin", "refs/tags/v0.10.76"]), "");
    assert.equal(git(root, ["ls-remote", "gitcode", "refs/tags/v0.10.76"]), "");
    assert.equal(git(root, ["ls-remote", "origin", "refs/heads/main"]).split(/\s+/)[0], point);

    console.log("ROLLBACK LATE OK | 保留文档提交 | 自动收尾提交 | 工作区干净 | tag/mirror 已回退");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
