#!/usr/bin/env node
// 三端版本方向性检查：本地 package.json、HF 首页、Instabox 首页。
// 默认：本地 < 线上 FAIL（禁止回退）；本地 > 线上 OK（待部署）；本地 == 线上 OK。
// --strict：要求三端严格相等；首页没有可见版本号时，沿首页加载的 main.js 读取打包时的应用版本常量。
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGE_PATH = resolve(ROOT, "package.json");
const SEMVER_RE = /\b\d+\.\d+\.\d+\b/g;
const FETCH_TIMEOUT_MS = 25_000;
const args = process.argv.slice(2);
const unknown = args.filter((arg) => arg !== "--strict");
if (unknown.length > 0) {
  console.error(`[three-end] ERROR：未知参数 ${unknown.join(" ")}`);
  process.exit(1);
}
const strict = args.includes("--strict");

const ALL_TARGETS = [
  {
    label: "HF",
    base: process.env.ONEKNIFE_HF_URL || "https://xbzsb-oneknife999.static.hf.space"
  },
  {
    label: "Instabox",
    base: process.env.ONEKNIFE_INSTABOX_URL || "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech"
  }
];
// release:ship:full --channel instabox 通过环境变量下传，preflight/verify 的三端检查只读 Instabox。
const CHANNEL = process.env.ONEKNIFE_CHANNEL || "all";
if (!["all", "instabox"].includes(CHANNEL)) {
  console.error(`[three-end] ERROR：ONEKNIFE_CHANNEL 只能是 all 或 instabox（当前 ${CHANNEL}）`);
  process.exit(1);
}
const TARGETS = CHANNEL === "instabox" ? ALL_TARGETS.filter((target) => target.label === "Instabox") : ALL_TARGETS;

function pickUniqueVersion(text, source) {
  // 优先识别打包后仍保留的显式版本常量；再退回“全文件唯一 semver”。
  const explicitPatterns = [
    /CURRENT_APP_VERSION\s*=\s*["'](\d+\.\d+\.\d+)["']/,
    /BUILD_VERSION\s*=\s*["'](\d+\.\d+\.\d+)["']/,
    /const\s+[\w$]+\s*=\s*["'](\d+\.\d+\.\d+)["']\s*,\s*[\w$]+\s*=\s*[\w$]+/
  ];
  for (const pattern of explicitPatterns) {
    const match = text.match(pattern);
    if (match) return match[1];
  }

  const versions = [...new Set(text.match(SEMVER_RE) || [])];
  if (versions.length === 1) return versions[0];
  if (versions.length === 0) throw new Error(`${source} 中没有找到 semver 版本串`);
  throw new Error(`${source} 中找到多个 semver，无法确定应用版本：${versions.join(", ")}`);
}

async function fetchText(url) {
  const response = await fetch(url, {
    redirect: "follow",
    cache: "no-store",
    headers: {
      "user-agent": "oneknife999-three-end-version/1.0",
      "cache-control": "no-cache"
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`${url} 返回 HTTP ${response.status}`);
  return { text: await response.text(), finalUrl: response.url };
}

function extractHtmlVersion(html) {
  // 兼容未来在首页加 meta / data 属性的情况；当前线上没有显式标记。
  const patterns = [
    /<meta[^>]+name=["']app-version["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*name=["']app-version["']/i,
    /data-app-version=["']([^"']+)["']/i
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return match[1];
  }
  return null;
}

function findMainModuleUrl(html, base) {
  // 首屏当前用 import("./main.js") 预载；同时兼容普通 module script。
  const importMatch = html.match(/import\(\s*["'](\.?\/?[^"']+\.js)["']\s*\)/);
  const scriptMatch = html.match(/<script[^>]+src=["']([^"']+\.js)["']/i);
  const path = importMatch?.[1] || scriptMatch?.[1] || "main.js";
  // 首页可能被重定向到 /index.html；以最终 URL 的目录为基准解析相对路径。
  return new URL(path, new URL(".", base)).href;
}

async function readHomepageVersion(label, base) {
  const homepage = await fetchText(`${base.replace(/\/+$/, "")}/`);
  const inlineVersion = extractHtmlVersion(homepage.text);
  if (inlineVersion) {
    return { version: inlineVersion, source: "首页 meta" };
  }

  const mainUrl = findMainModuleUrl(homepage.text, homepage.finalUrl || base);
  const main = await fetchText(mainUrl);
  return {
    version: pickUniqueVersion(main.text, `${label} 首页 main.js`),
    source: `首页 → ${new URL(mainUrl).pathname}`
  };
}

function parseVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`无法比较版本：${version}`);
  return match.slice(1).map(Number);
}

function compareVersions(left, right) {
  // 只比较 x.y.z 数字段；三端发布版本不使用 prerelease。
  const a = parseVersion(left);
  const b = parseVersion(right);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

async function run() {
  const localVersion = JSON.parse(readFileSync(PACKAGE_PATH, "utf8")).version;
  const rows = [{ label: "本地", version: localVersion, source: "package.json" }];

  for (const target of TARGETS) {
    const result = await readHomepageVersion(target.label, target.base);
    rows.push({ label: target.label, version: result.version, source: result.source });
  }

  for (const row of rows) {
    console.log(`[three-end] ${row.label.padEnd(8)} ${row.version} (${row.source})`);
  }

  const onlineRows = rows.filter((row) => row.label !== "本地");

  if (strict) {
    const mismatched = onlineRows.filter((row) => row.version !== localVersion);
    if (mismatched.length > 0) {
      console.error(`[three-end] FAIL：--strict 要求三端严格相等（local ${localVersion}）`);
      for (const row of onlineRows) {
        const diff = row.version === localVersion ? "" : `（≠ 本地 ${localVersion}）`;
        console.error(`  - ${row.label}: ${row.version}${diff}`);
      }
      process.exitCode = 1;
      return;
    }
    console.log(`[three-end] PASS：--strict 三端版本严格相等，均为 ${localVersion}`);
    return;
  }

  const behind = onlineRows.filter((row) => compareVersions(localVersion, row.version) < 0);
  if (behind.length > 0) {
    const online = behind.map((row) => `${row.label} ${row.version}`).join(" / ");
    console.error(`[three-end] FAIL：本地 ${localVersion} 低于线上 ${online}（禁止回退）`);
    for (const row of rows) {
      const diff = row.version === localVersion ? "" : `（≠ 本地 ${localVersion}）`;
      console.error(`  - ${row.label}: ${row.version}${diff}`);
    }
    process.exitCode = 1;
    return;
  }

  const ahead = onlineRows.filter((row) => compareVersions(localVersion, row.version) > 0);
  if (ahead.length === 0) {
    console.log(`[three-end] PASS：三端版本一致，均为 ${localVersion}`);
    return;
  }

  const onlineVersions = [...new Set(ahead.map((row) => row.version))];
  const onlineText = onlineVersions.length === 1 ? onlineVersions[0] : ahead.map((row) => `${row.label} ${row.version}`).join(" / ");
  console.log(`THREE-END AHEAD: local ${localVersion} > online ${onlineText}（待部署）`);
  console.log(`[three-end] AHEAD：待部署 ${ahead.map((row) => row.label).join(" / ")}`);
}

run().catch((error) => {
  console.error(`[three-end] ERROR：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
