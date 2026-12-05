#!/usr/bin/env node
// 一键发版：bump → preflight → ship（tag push）→ verify。
// --dry-run 只预览：bump dry-run、ship dry-run、verify preview；不写版本、不打 tag、不推送。
// 任一步失败立即停止，打印 ALL ABORTED at <step>，exit 1；每步打印耗时。
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const VERSION_PATH = resolve(ROOT, "VERSION");
const argv = process.argv.slice(2);
const dryRun = argv.includes("--dry-run");
const skipUi = argv.includes("--skip-ui");
const strictThreeEnd = argv.includes("--strict-three-end");
const positional = argv.filter((arg) => !["--dry-run", "--skip-ui", "--strict-three-end"].includes(arg));
if (positional.length !== 1 || positional[0].startsWith("--")) {
  console.error("ALL ABORTED at args（usage: release:all <version> [--dry-run] [--skip-ui] [--strict-three-end]）");
  process.exit(1);
}
const version = positional[0];
const fromVersion = readFileSync(VERSION_PATH, "utf8").trim();
const totalStart = performance.now();

function runStep(name, scriptArgs) {
  console.log(`[release-all] step: ${name}`);
  const started = performance.now();
  const result = spawnSync(process.execPath, scriptArgs, {
    cwd: ROOT,
    env: process.env,
    stdio: "inherit"
  });
  const elapsed = performance.now() - started;
  if (result.error || result.status !== 0) {
    console.error(`[release-all] ${name} FAIL ${(elapsed / 1000).toFixed(1)}s`);
    console.error(`ALL ABORTED at ${name}`);
    process.exit(1);
  }
  console.log(`[release-all] ${name} OK ${(elapsed / 1000).toFixed(1)}s`);
}

if (dryRun) console.log("[release-all] DRY-RUN：不写版本、不打 tag、不推送");

runStep("bump", ["tools/release-bump.mjs", version, ...(dryRun ? ["--dry-run"] : [])]);
runStep("preflight", ["tools/release-preflight.mjs", ...(skipUi ? ["--skip-ui"] : []), ...(strictThreeEnd ? ["--strict-three-end"] : [])]);
runStep("ship", ["tools/release-ship.mjs", "--skip-preflight", "--no-history", ...(dryRun ? ["--dry-run"] : [])]);
runStep("verify", ["tools/release-verify.mjs", ...(dryRun ? ["--dry-run"] : [])]);

const totalSeconds = ((performance.now() - totalStart) / 1000).toFixed(1);
console.log(`ALL ${dryRun ? "DRY-RUN " : ""}OK | ${fromVersion} -> ${version} | total ${totalSeconds}s`);
