#!/usr/bin/env node
// 发布后自检：读取 GitHub Pages / GitCode Pages 的 /VERSION，核对版本与 CDN 缓存状态。
// 默认检查当前 VERSION；可用 --expect 指定期望版本，用 POSTSHIP_GH_PAGES / POSTSHIP_GITCODE_PAGES 覆盖地址。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SEMVER = /^\d+\.\d+\.\d+$/;
const CURRENT_VERSION = readFileSync(resolve(ROOT, "VERSION"), "utf8").trim();
const DEFAULT_TARGETS = [
  {
    key: "gh-pages",
    label: "GitHub Pages",
    url: process.env.POSTSHIP_GH_PAGES || "https://pixian5.github.io/oneknife999"
  },
  {
    key: "gitcode",
    label: "GitCode Pages",
    url: process.env.POSTSHIP_GITCODE_PAGES || "https://laotongtian.gitcode.io/oneknife999"
  }
];

function versionUrl(base) {
  const clean = base.replace(/\/+$/, "");
  return /\/VERSION$/i.test(clean) ? clean : `${clean}/VERSION`;
}

function parseArgs(argv) {
  let expect = null;
  let bust = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      console.log("用法：npm run release:postship -- [--expect 0.10.63] [--bust]");
      console.log("地址：POSTSHIP_GH_PAGES=... POSTSHIP_GITCODE_PAGES=...");
      process.exit(0);
    }
    if (arg === "--bust") {
      bust = true;
      continue;
    }
    if (arg === "--expect") {
      expect = argv[i + 1];
      i += 1;
      if (!expect) throw new Error("--expect 缺少版本号");
      continue;
    }
    if (arg.startsWith("--expect=")) {
      expect = arg.slice("--expect=".length);
      continue;
    }
    throw new Error(`未知参数：${arg}`);
  }
  if (!expect) expect = CURRENT_VERSION;
  if (!SEMVER.test(expect)) throw new Error(`期望版本格式不合法：${expect}`);
  return { expect, bust };
}

function header(headers, name) {
  const value = headers[name];
  return value === undefined ? "" : String(value);
}

function ttlSeconds(headers) {
  const cacheControl = header(headers, "cache-control");
  const smax = cacheControl.match(/s-maxage=(\d+)/i);
  const max = cacheControl.match(/(?:^|,)\s*max-age=(\d+)/i);
  if (smax) return Number(smax[1]);
  if (max) return Number(max[1]);
  const expires = Date.parse(header(headers, "expires"));
  const date = Date.parse(header(headers, "date"));
  if (Number.isFinite(expires) && Number.isFinite(date) && expires > date) {
    return Math.round((expires - date) / 1000);
  }
  return null;
}

function cacheState(headers) {
  const cf = header(headers, "cf-cache-status").toUpperCase();
  const xCache = header(headers, "x-cache").toUpperCase();
  const age = Number(header(headers, "age") || 0);
  const text = `${cf} ${xCache}`;
  if (/(^|\s)HIT(\s|$)/.test(text) || age > 0) return "hit";
  if (/(MISS|DYNAMIC|EXPIRED|REVALIDATED)/.test(text)) return "miss";
  return "unknown";
}

function ttlText(headers) {
  const ttl = ttlSeconds(headers);
  if (ttl === null) return "TTL n/a";
  const age = Number(header(headers, "age") || 0);
  const remaining = Math.max(0, ttl - (Number.isFinite(age) ? age : 0));
  return `TTL≈${ttl}s（age ${age}s，剩余 ${remaining}s）`;
}

async function probe(target, expect, bust) {
  const url = `${versionUrl(target.url)}${bust ? `?v=${Date.now()}` : ""}`;
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
      headers: { "user-agent": "oneknife999-postship/1.0", accept: "text/plain,*/*" }
    });
    const text = (await response.text()).trim();
    const headers = Object.fromEntries(response.headers.entries());
    const ttl = ttlSeconds(headers);
    const valid = response.ok && SEMVER.test(text);
    const version = valid ? text : "n/a";
    const state = valid ? cacheState(headers) : "unknown";
    const reason = !response.ok ? `HTTP ${response.status}` : valid ? "ok" : "响应不是纯版本号（Pages 未配置或返回 HTML）";
    return {
      ...target,
      url,
      status: response.status,
      version,
      valid,
      state,
      reason,
      age: header(headers, "age") || "-",
      cf: header(headers, "cf-cache-status") || "-",
      lastModified: header(headers, "last-modified") || "-",
      ttl: ttlText(headers),
      ttlSec: ttl,
      cacheControl: header(headers, "cache-control") || "-"
    };
  } catch (error) {
    return {
      ...target,
      url,
      status: 0,
      version: "n/a",
      valid: false,
      state: "unknown",
      reason: `请求失败：${error.message}`,
      age: "-",
      cf: "-",
      lastModified: "-",
      ttl: "TTL n/a",
      ttlSec: null,
      cacheControl: "-"
    };
  }
}

function refreshHint(result, expect, ttl) {
  const lines = [];
  const stamp = Math.floor(Date.now() / 1000);
  lines.push(`查询串：curl -sS "${result.url}?v=${stamp}"（只验证回源，不改玩家入口）`);
  lines.push(`purge：在 Cloudflare/GitCode Pages 控制台清缓存（本工具不代执行）`);
  if (ttl !== null) {
    const age = Number(result.age) || 0;
    const remaining = Math.max(0, ttl - age);
    lines.push(`等 TTL：约 ${remaining}s 后重试（TTL ${ttl}s，age ${age}s）`);
  } else {
    lines.push("等 TTL：响应没有 cache-control/expires，按 CDN 默认 TTL 观察或直接 purge");
  }
  lines.push(`期望版本 ${expect}；当前 ${result.version}`);
  return lines;
}

async function main() {
  const { expect, bust } = parseArgs(process.argv.slice(2));
  const results = [];
  for (const target of DEFAULT_TARGETS) {
    results.push(await probe(target, expect, bust));
  }

  console.log(`[postship] expect ${expect}`);
  for (const result of results) {
    console.log(
      `[postship] ${result.key}: HTTP ${result.status} | version ${result.version} | cache ${result.state} | age ${result.age} | cf-cache-status ${result.cf} | last-modified ${result.lastModified} | ${result.ttl} | ${result.reason}`
    );
  }

  const match = results.every((result) => result.valid && result.version === expect);
  const cache = results.some((result) => result.state === "hit") ? "hit" : "miss";
  const bad = results.filter((result) => !result.valid || result.version !== expect);
  if (bad.length > 0) {
    for (const result of bad) {
      const why = result.valid ? `版本 ${result.version} != 期望 ${expect}` : result.reason;
      console.log(`[postship] STALE/UNVERIFIED ${result.key}: ${why}`);
      for (const hint of refreshHint(result, expect, result.ttlSec)) {
        console.log(`[postship]   ${hint}`);
      }
      console.log(`[postship]   TTL 明细：${result.ttl}，cache-control=${result.cacheControl}`);
    }
  } else if (cache === "hit") {
    console.log("[postship] 版本一致但命中 CDN 缓存；若刚发版，建议 purge 或等 TTL 归零后再抽样。");
  }

  console.log(
    `POSTSHIP VERIFY | expect ${expect} | gh-pages ${results[0].version} | gitcode ${results[1].version} | cache ${cache} | match ${match ? "y" : "n"}`
  );
  process.exit(match ? 0 : 1);
}

try {
  await main();
} catch (error) {
  console.error(`[postship] ERROR: ${error.message}`);
  console.log("POSTSHIP VERIFY | expect ? | gh-pages n/a | gitcode n/a | cache miss | match n");
  process.exit(1);
}
