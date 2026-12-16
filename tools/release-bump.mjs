#!/usr/bin/env node
// 发版前 bump 版本：同步 VERSION / package / package-lock / 应用版本 / PWA 缓存版本 / 素材包版本，
// 并在 CHANGELOG 顶部插入待发布占位。默认直接写；--dry-run 只打印计划。
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const VERSION_PATH = resolve(ROOT, "VERSION");
const PACKAGE_PATH = resolve(ROOT, "package.json");
const LOCK_PATH = resolve(ROOT, "package-lock.json");
const MAIN_PATH = resolve(ROOT, "game/src/main.js");
const SW_PATH = resolve(ROOT, "game/sw.js");
const ASSET_PACKS_PATH = resolve(ROOT, "game/asset-packs.json");
const CHANGELOG_PATH = resolve(ROOT, "CHANGELOG.md");
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const argv = process.argv.slice(2);
const dryRun = argv.includes("--dry-run");
const positional = argv.filter((arg) => arg !== "--dry-run");
if (positional.length !== 1 || positional[0].startsWith("--")) {
  fail("usage: release:bump <version> [--dry-run]");
}
const target = positional[0];

function fail(message) {
  console.error(`BUMP FAIL: ${message}`);
  process.exit(1);
}

function parseSemver(value) {
  const match = value.match(SEMVER_RE);
  if (!match) return null;
  const prerelease = match[4] ? match[4].split(".") : [];
  for (const identifier of prerelease) {
    if (/^\d+$/.test(identifier) && identifier.length > 1 && identifier.startsWith("0")) return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease
  };
}

function compareSemver(left, right) {
  for (const key of ["major", "minor", "patch"]) {
    if (left[key] !== right[key]) return left[key] - right[key];
  }
  if (left.prerelease.length === 0 && right.prerelease.length > 0) return 1;
  if (left.prerelease.length > 0 && right.prerelease.length === 0) return -1;
  const count = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < count; index += 1) {
    const a = left.prerelease[index];
    const b = right.prerelease[index];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    const aNumeric = /^\d+$/.test(a);
    const bNumeric = /^\d+$/.test(b);
    if (aNumeric && bNumeric) {
      if (a.length !== b.length) return a.length - b.length;
      if (a !== b) return a < b ? -1 : 1;
    } else if (aNumeric) {
      return -1;
    } else if (bNumeric) {
      return 1;
    } else if (a !== b) {
      return a < b ? -1 : 1;
    }
  }
  return 0;
}

const currentText = readFileSync(VERSION_PATH, "utf8").trim();
const current = parseSemver(currentText);
const next = parseSemver(target);
if (!next) fail(`invalid semver: ${target}`);
if (!current) fail(`invalid current version: ${currentText}`);
if (compareSemver(next, current) <= 0) fail(`version ${target} is not greater than ${currentText}`);

const packageText = readFileSync(PACKAGE_PATH, "utf8");
const packageJson = JSON.parse(packageText);
if (packageJson.version !== currentText) fail(`package.json version ${packageJson.version} != VERSION ${currentText}`);

const lockText = readFileSync(LOCK_PATH, "utf8");
const packageLock = JSON.parse(lockText);
if (packageLock.version !== currentText || packageLock.packages?.[""]?.version !== currentText) {
  fail(`package-lock.json version != VERSION ${currentText}`);
}

const mainText = readFileSync(MAIN_PATH, "utf8");
const mainMatch = mainText.match(/CURRENT_APP_VERSION\s*=\s*"([^"]+)"/);
if (!mainMatch || mainMatch[1] !== currentText) fail(`game/src/main.js CURRENT_APP_VERSION != VERSION ${currentText}`);

const swText = readFileSync(SW_PATH, "utf8");
const swMatch = swText.match(/CACHE_VERSION\s*=\s*"oneknife999-v([^"]+)"/);
if (!swMatch || swMatch[1] !== currentText) fail(`game/sw.js CACHE_VERSION != VERSION ${currentText}`);

const assetPacksText = readFileSync(ASSET_PACKS_PATH, "utf8");
const assetPacks = JSON.parse(assetPacksText);
if (assetPacks.version !== currentText) fail(`game/asset-packs.json version ${assetPacks.version} != VERSION ${currentText}`);

const changelogText = readFileSync(CHANGELOG_PATH, "utf8");
const changelogMarker = /^# Changelog\r?\n\r?\n/;
if (!changelogMarker.test(changelogText)) fail("CHANGELOG.md missing '# Changelog' header");
const eol = changelogText.includes("\r\n") ? "\r\n" : "\n";
const placeholder = `## ${target} — 待发布${eol}${eol}`;
const nextChangelog = changelogText.replace(changelogMarker, (match) => `${match}${placeholder}`);

packageJson.version = target;
packageLock.version = target;
packageLock.packages[""].version = target;
assetPacks.version = target;
const nextMain = mainText.replace(/(CURRENT_APP_VERSION\s*=\s*")[^"]+(")/, `$1${target}$2`);
const nextSw = swText.replace(/(CACHE_VERSION\s*=\s*"oneknife999-v)[^"]+(")/, `$1${target}$2`);

const writes = [
  { path: VERSION_PATH, content: `${target}\n`, label: "VERSION" },
  { path: PACKAGE_PATH, content: `${JSON.stringify(packageJson, null, 2)}\n`, label: "package.json" },
  { path: LOCK_PATH, content: `${JSON.stringify(packageLock, null, 2)}\n`, label: "package-lock.json（2 处）" },
  { path: MAIN_PATH, content: nextMain, label: "game/src/main.js" },
  { path: SW_PATH, content: nextSw, label: "game/sw.js" },
  { path: ASSET_PACKS_PATH, content: `${JSON.stringify(assetPacks, null, 2)}\n`, label: "game/asset-packs.json" },
  { path: CHANGELOG_PATH, content: nextChangelog, label: `CHANGELOG（${target} — 待发布）` }
];

console.log(`[release-bump] current ${currentText} -> ${target}`);
console.log(`[release-bump] ${dryRun ? "would update" : "update"}: ${writes.map((item) => item.label).join("、")}`);

if (dryRun) {
  console.log(`BUMP DRY-RUN OK | ${currentText} -> ${target}`);
  process.exit(0);
}

for (const item of writes) {
  writeFileSync(item.path, item.content, "utf8");
}

const writtenVersion = readFileSync(VERSION_PATH, "utf8").trim();
const writtenPackage = JSON.parse(readFileSync(PACKAGE_PATH, "utf8"));
const writtenLock = JSON.parse(readFileSync(LOCK_PATH, "utf8"));
const writtenMain = readFileSync(MAIN_PATH, "utf8");
const writtenSw = readFileSync(SW_PATH, "utf8");
const writtenChangelog = readFileSync(CHANGELOG_PATH, "utf8");
const writtenMainVersion = writtenMain.match(/CURRENT_APP_VERSION\s*=\s*"([^"]+)"/)?.[1];
const writtenSwVersion = writtenSw.match(/CACHE_VERSION\s*=\s*"oneknife999-v([^"]+)"/)?.[1];
const okay =
  writtenVersion === target &&
  writtenPackage.version === target &&
  writtenLock.version === target &&
  writtenLock.packages?.[""]?.version === target &&
  writtenMainVersion === target &&
  writtenSwVersion === target &&
  JSON.parse(readFileSync(ASSET_PACKS_PATH, "utf8")).version === target &&
  writtenChangelog.includes(`## ${target} — 待发布`);
if (!okay) fail("post-write verification failed");

console.log(`BUMP OK | ${currentText} -> ${target}`);
