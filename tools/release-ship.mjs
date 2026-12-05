#!/usr/bin/env node
// 发版串行入口：release:preflight 全绿后，才执行 release:tag --push。
//   --dry-run  只让 tag 步骤走 dry-run，preflight 仍完整执行。
//   --skip-ui  透传给 preflight，跳过 UI smoke。
//   --allow-existing-tag  允许复用已指向 HEAD 的 tag；指向别处仍拒绝。
//   --verify  发版后核对本地 tag、双远端 tag sha 与三端版本；dry-run 只打印清单。
// 任一步失败立即停止，打印 SHIP ABORTED at <步骤>，exit 1；preflight 失败时不会触碰 tag。
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const args = process.argv.slice(2);
const unknown = args.filter((arg) => !["--dry-run", "--skip-ui", "--allow-existing-tag", "--verify"].includes(arg));
if (unknown.length > 0) {
  console.error(`SHIP ABORTED at args（未知参数：${unknown.join(" ")}）`);
  process.exit(1);
}
const dryRun = args.includes("--dry-run");
const skipUi = args.includes("--skip-ui");
const allowExistingTag = args.includes("--allow-existing-tag");
const verify = args.includes("--verify");
const VERSION = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")).version;
const TAG = `v${VERSION}`;

function short(sha) {
  return sha.slice(0, 7);
}

function gitText(gitArgs) {
  return spawnSync("git", gitArgs, { cwd: ROOT, encoding: "utf8" });
}

function failVerify(item) {
  console.error(`SHIP VERIFY FAIL: ${item}`);
  process.exit(1);
}

function printVerifyPreview() {
  console.log("[release-ship] would verify:");
  console.log(`  - 本地 tag ${TAG} -> HEAD`);
  console.log(`  - origin refs/tags/${TAG} == 本地 tag sha`);
  console.log(`  - gitcode refs/tags/${TAG} == 本地 tag sha`);
  console.log("  - three-end 三端版本一致");
}

function verifyShip() {
  const head = gitText(["rev-parse", "HEAD"]);
  if (head.status !== 0) failVerify("local");
  const tagObject = gitText(["rev-parse", `refs/tags/${TAG}`]);
  if (tagObject.status !== 0) failVerify("local");
  const tagCommit = gitText(["rev-parse", `${TAG}^{commit}`]);
  if (tagCommit.status !== 0) failVerify("local");
  const headSha = head.stdout.trim();
  const tagCommitSha = tagCommit.stdout.trim();
  const localTagSha = tagObject.stdout.trim();
  if (tagCommitSha !== headSha) failVerify("local");

  for (const remote of ["origin", "gitcode"]) {
    const result = gitText(["ls-remote", "--tags", remote, `refs/tags/${TAG}`]);
    if (result.status !== 0) failVerify(remote);
    const line = result.stdout
      .split(/\r?\n/)
      .map((item) => item.trim().split(/\s+/))
      .find((parts) => parts[1] === `refs/tags/${TAG}`);
    if (!line || line[0] !== localTagSha) failVerify(remote);
  }

  const threeEnd = spawnSync(NPM, ["run", "check:three-end"], {
    cwd: ROOT,
    env: process.env,
    stdio: "inherit"
  });
  if (threeEnd.status !== 0) failVerify("three-end");

  console.log(`SHIP VERIFY OK | tag ${TAG} -> ${short(tagCommitSha)} | origin OK | gitcode OK | three-end OK`);
}

function runStep(name, npmArgs) {
  console.log(`[release-ship] step: ${name}`);
  const result = spawnSync(NPM, npmArgs, {
    cwd: ROOT,
    env: process.env,
    stdio: "inherit"
  });
  if (result.error) {
    console.error(`[release-ship] 启动失败：${result.error.message}`);
    return false;
  }
  return result.status === 0;
}

if (dryRun) console.log("[release-ship] DRY-RUN：preflight 全跑，tag 仅预览");

const preflightArgs = ["run", "release:preflight"];
if (skipUi) preflightArgs.push("--", "--skip-ui");
if (!runStep(`preflight${skipUi ? "（--skip-ui）" : ""}`, preflightArgs)) {
  console.error("SHIP ABORTED at preflight");
  process.exit(1);
}
console.log("[release-ship] preflight OK");

const tagArgs = ["run", "release:tag", "--"];
if (dryRun) tagArgs.push("--dry-run");
if (allowExistingTag) tagArgs.push("--allow-existing-tag");
tagArgs.push("--push");
if (!runStep(`tag${dryRun ? "（--dry-run --push）" : "（--push）"}`, tagArgs)) {
  console.error("SHIP ABORTED at tag");
  process.exit(1);
}

if (verify) {
  if (dryRun) {
    printVerifyPreview();
    console.log("SHIP DRY-RUN OK | preflight + tag preview + verify preview");
  } else {
    verifyShip();
  }
} else {
  console.log(dryRun ? "SHIP DRY-RUN OK | preflight + tag preview" : "SHIP OK | preflight + tag pushed");
}
