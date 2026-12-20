#!/usr/bin/env node
// 发版 E2E 结果缓存：
//   1) 只按“发布工具链”指纹缓存，不按应用代码缓存；
//   2) 同一 HEAD 的重复 push、release:all 的 pre-push 可复用成功结果；
//   3) 任何 tools/scripts/.githooks/.gitcode、package.json scripts、package-lock.json 变更都会让缓存失效；
//   4) 缓存写在 .git/release-e2e-cache.json，不进入版本库，默认 7 天过期。
// 用法：
//   node tools/release-e2e-cache.mjs fingerprint
//   node tools/release-e2e-cache.mjs write --tested-root <dir>
//   node tools/release-e2e-cache.mjs check [--head <sha>] [--fingerprint]
//   node tools/release-e2e-cache.mjs show
//   node tools/release-e2e-cache.mjs clear
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const CACHE_NAME = "release-e2e-cache.json";
const SCHEMA = 1;
const TTL_SECONDS = 7 * 24 * 60 * 60;
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const argv = process.argv.slice(2);
const command = argv[0] || "check";

function fail(message) {
  console.error(`E2E CACHE FAIL | ${message}`);
  process.exit(2);
}

function git(args, cwd = ROOT) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.error || result.status !== 0) {
    throw new Error(`${args.join(" ")}：${(result.stderr || result.stdout || result.error?.message || "").trim()}`);
  }
  return result.stdout;
}

function gitDir(root = ROOT) {
  return git(["rev-parse", "--absolute-git-dir"], root).trim();
}

function cachePath(root = ROOT) {
  return resolve(gitDir(root), CACHE_NAME);
}

function readCache(root = ROOT) {
  const path = cachePath(root);
  if (!existsSync(path)) return { path, cache: null };
  try {
    return { path, cache: JSON.parse(readFileSync(path, "utf8")) };
  } catch (error) {
    return { path, cache: null, error: error.message };
  }
}

function listTracked(root) {
  const output = git(["ls-files", "-z", "--", "tools", "scripts", ".githooks", ".gitcode", "package.json", "package-lock.json"], root);
  return output
    .split("\0")
    .map((item) => item.trim())
    .filter(Boolean)
    .sort();
}

function hashFile(root, relativePath) {
  const path = resolve(root, relativePath);
  if (!existsSync(path)) return "MISSING";
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

// 只取会影响发版链行为的字段，排除 package.json 的 version，避免每次发版都失效。
function packageRelevant(root) {
  const parsed = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  return {
    scripts: parsed.scripts || {},
    engines: parsed.engines || {}
  };
}

// package-lock 的根 version 会被 bump 改写；只剔除这两个版本字段，依赖树全部保留。
function packageLockRelevant(root) {
  const parsed = JSON.parse(readFileSync(resolve(root, "package-lock.json"), "utf8"));
  delete parsed.version;
  if (parsed.packages && parsed.packages[""]) delete parsed.packages[""].version;
  return parsed;
}

function fingerprint(root) {
  const hash = createHash("sha256");
  for (const relativePath of listTracked(root)) {
    if (relativePath === "package.json" || relativePath === "package-lock.json") continue;
    hash.update(`${relativePath}\0${hashFile(root, relativePath)}\n`);
  }
  hash.update(`package.json#release-fields\0${JSON.stringify(packageRelevant(root))}\n`);
  hash.update(`package-lock.json#deps\0${JSON.stringify(packageLockRelevant(root))}\n`);
  return hash.digest("hex");
}

function parseOptions() {
  const options = { testedRoot: ROOT, head: null, fingerprintOnly: false, target: null, sourceHead: null };
  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--tested-root") {
      options.testedRoot = resolve(argv[index + 1] || "");
      index += 1;
    } else if (arg === "--head") {
      options.head = argv[index + 1] || null;
      index += 1;
    } else if (arg === "--target") {
      options.target = argv[index + 1] || null;
      index += 1;
    } else if (arg === "--source-head") {
      options.sourceHead = argv[index + 1] || null;
      index += 1;
    } else if (arg === "--fingerprint") {
      options.fingerprintOnly = true;
    } else {
      fail(`未知参数 ${arg}`);
    }
  }
  return options;
}

function check() {
  const options = parseOptions();
  const { path, cache, error } = readCache();
  if (error) {
    console.log(`E2E CACHE MISS | 缓存无法解析：${error}`);
    process.exit(1);
  }
  if (!cache) {
    console.log(`E2E CACHE MISS | 无缓存（${path}）`);
    process.exit(1);
  }
  if (cache.schema !== SCHEMA || cache.result !== "E2E OK") {
    console.log("E2E CACHE MISS | schema 或 result 不匹配");
    process.exit(1);
  }
  const current = fingerprint(ROOT);
  if (cache.fingerprint !== current) {
    console.log(`E2E CACHE MISS | 工具链指纹变化 ${String(cache.fingerprint).slice(0, 12)} -> ${current.slice(0, 12)}`);
    process.exit(1);
  }
  if (!options.fingerprintOnly && options.head && cache.sourceHead !== options.head) {
    console.log(`E2E CACHE MISS | HEAD ${String(cache.sourceHead).slice(0, 7)} != ${options.head.slice(0, 7)}`);
    process.exit(1);
  }
  const at = Date.parse(cache.at);
  if (!Number.isFinite(at)) {
    console.log("E2E CACHE MISS | at 时间无效");
    process.exit(1);
  }
  const age = (Date.now() - at) / 1000;
  if (age < 0 || age > (cache.ttlSeconds || TTL_SECONDS)) {
    console.log(`E2E CACHE MISS | 缓存过期 ${Math.round(age)}s`);
    process.exit(1);
  }
  console.log(
    `E2E CACHE HIT | ${options.fingerprintOnly ? "工具链" : "HEAD"} ${String(cache.sourceHead).slice(0, 7)} | ` +
      `${cache.target || "?"} | ${Math.round(age)}s 前 | ${path}`
  );
  process.exit(0);
}

function write() {
  const options = parseOptions();
  const testedRoot = options.testedRoot;
  const value = {
    schema: SCHEMA,
    fingerprint: fingerprint(testedRoot),
    // E2E 的 testedRoot 是临时快照提交；缓存要记录真实待推 HEAD，才能命中重试。
    sourceHead: options.sourceHead || git(["rev-parse", "HEAD"], testedRoot).trim(),
    target: options.target,
    result: "E2E OK",
    at: new Date().toISOString(),
    ttlSeconds: TTL_SECONDS
  };
  const path = cachePath(ROOT);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  console.log(`E2E CACHE WRITE | ${value.sourceHead.slice(0, 7)} | ${value.fingerprint.slice(0, 12)} | ${path}`);
}

function main() {
  if (command === "fingerprint") {
    console.log(fingerprint(ROOT));
    return;
  }
  if (command === "write") {
    write();
    return;
  }
  if (command === "show") {
    const { path, cache } = readCache();
    console.log(cache ? JSON.stringify({ path, ...cache }, null, 2) : `E2E CACHE MISS | 无缓存（${path}）`);
    return;
  }
  if (command === "clear") {
    const path = cachePath(ROOT);
    if (existsSync(path)) {
      unlinkSync(path);
      console.log(`E2E CACHE CLEAR | ${path}`);
    } else {
      console.log("E2E CACHE CLEAR | 无缓存");
    }
    return;
  }
  if (command === "check") {
    check();
    return;
  }
  fail(`未知命令 ${command}`);
}

main();
