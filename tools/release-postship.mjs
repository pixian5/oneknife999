#!/usr/bin/env node
// 发布后自检：只查真实发布通道 Hugging Face Space 与 Instabox。
// 1) 读取两端 /VERSION，核对版本；
// 2) 读取 age / cf-cache-status / x-cache / last-modified，判断是否命中旧缓存；
// 3) 用线上资源清单比对本地可部署资源（git 跟踪的 game/ 文件 + 根 VERSION），防漏传。
// 旧 GitHub Pages / GitCode Pages 检查已移除：两处均未启用，不是玩家入口。
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GAME_DIR = resolve(ROOT, "game");
const SEMVER = /^\d+\.\d+\.\d+$/;
const CURRENT_VERSION = readFileSync(resolve(ROOT, "VERSION"), "utf8").trim();
const DEFAULT_TARGETS = [
  {
    key: "hf",
    label: "Hugging Face",
    url: process.env.POSTSHIP_HF_URL || "https://xbzsb-oneknife999.static.hf.space"
  },
  {
    key: "instabox",
    label: "Instabox",
    url: process.env.POSTSHIP_INSTABOX_URL || "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech"
  }
];
const INSTABOX_RUN = process.env.POSTSHIP_INSTABOX_RUN || "/home/user/instabox-run.js";
const INSTABOX_DIR = process.env.POSTSHIP_INSTABOX_DIR || "/data/home/oneknife999/game";

function parseArgs(argv) {
  let expect = null;
  let bust = false;
  let channel = "all";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      console.log("用法：npm run release:postship -- [--expect 0.10.63] [--bust] [--channel all|instabox]");
      console.log("地址：POSTSHIP_HF_URL=... POSTSHIP_INSTABOX_URL=...");
      console.log("Instabox 清单：POSTSHIP_INSTABOX_RUN=... POSTSHIP_INSTABOX_DIR=...");
      process.exit(0);
    }
    if (arg === "--bust") {
      bust = true;
      continue;
    }
    if (arg === "--channel") {
      channel = argv[i + 1];
      i += 1;
      if (!["all", "instabox"].includes(channel)) throw new Error("--channel 只能是 all 或 instabox");
      continue;
    }
    if (arg.startsWith("--channel=")) {
      channel = arg.slice("--channel=".length);
      if (!["all", "instabox"].includes(channel)) throw new Error("--channel 只能是 all 或 instabox");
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
  return { expect, bust, channel };
}

function versionUrl(base) {
  const clean = base.replace(/\/+$/, "");
  return /\/VERSION$/i.test(clean) ? clean : `${clean}/VERSION`;
}

function header(headers, name) {
  const value = headers[name];
  return value === undefined ? "" : String(value);
}

function ttlSeconds(headers) {
  const cacheControl = header(headers, "cache-control");
  if (/no-store/i.test(cacheControl)) return 0;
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
  const cacheControl = header(headers, "cache-control");
  // no-store/no-cache 是显式不缓存，不应因为缺少 CDN 头而被记成 unknown。
  if (/no-store|no-cache/i.test(cacheControl)) return "miss";
  const cf = header(headers, "cf-cache-status").toUpperCase();
  const xCache = header(headers, "x-cache").toUpperCase();
  const age = Number(header(headers, "age") || 0);
  const text = `${cf} ${xCache}`;
  if (/(^|\s)HIT(\s|$)/.test(text) || age > 0) return "hit";
  if (/(MISS|DYNAMIC|EXPIRED|REVALIDATED)/.test(text)) return "miss";
  return "unknown";
}

function ttlText(headers) {
  const cacheControl = header(headers, "cache-control");
  const ttl = ttlSeconds(headers);
  if (ttl === 0 && /no-store/i.test(cacheControl)) return "TTL 0s（no-store）";
  if (ttl === null) return "TTL n/a";
  const age = Number(header(headers, "age") || 0);
  const remaining = Math.max(0, ttl - (Number.isFinite(age) ? age : 0));
  return `TTL≈${ttl}s（age ${age}s，剩余 ${remaining}s）`;
}

async function probe(target, bust) {
  const url = `${versionUrl(target.url)}${bust ? `?v=${Date.now()}` : ""}`;
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
      headers: {
        "user-agent": "oneknife999-postship/2.0",
        accept: "text/plain,*/*"
      }
    });
    const text = (await response.text()).trim();
    const headers = Object.fromEntries(response.headers.entries());
    const ttl = ttlSeconds(headers);
    const valid = response.ok && SEMVER.test(text);
    const version = valid ? text : "n/a";
    const state = valid ? cacheState(headers) : "unknown";
    const reason = !response.ok ? `HTTP ${response.status}` : valid ? "ok" : "响应不是纯版本号";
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
      xCache: header(headers, "x-cache") || "-",
      lastModified: header(headers, "last-modified") || "-",
      cacheControl: header(headers, "cache-control") || "-",
      ttl: ttlText(headers),
      ttlSec: ttl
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
      xCache: "-",
      lastModified: "-",
      cacheControl: "-",
      ttl: "TTL n/a",
      ttlSec: null
    };
  }
}

function refreshHint(result, expect) {
  const lines = [];
  const stamp = Math.floor(Date.now() / 1000);
  lines.push(`查询串：curl -sS "${result.url}?v=${stamp}"（只验证回源，不改玩家入口）`);
  if (result.key === "hf") {
    lines.push("purge：Hugging Face 静态站走 CloudFront，本工具无法 purge；优先用查询串确认回源，控制台清缓存或等 TTL");
  } else {
    lines.push("purge：Instabox 返回 no-store，不需要 purge；版本不对说明部署未完成或 nginx 回源旧文件");
  }
  if (result.ttlSec === 0) {
    lines.push("等 TTL：当前 TTL 为 0（no-store），无需等待；直接重跑部署后复查");
  } else if (result.ttlSec !== null) {
    const age = Number(result.age) || 0;
    lines.push(`等 TTL：约 ${Math.max(0, result.ttlSec - age)}s 后重试（TTL ${result.ttlSec}s，age ${age}s）`);
  } else {
    lines.push("等 TTL：响应没有 cache-control/expires，按 CDN 默认 TTL 观察或直接 purge");
  }
  lines.push(`期望版本 ${expect}；当前 ${result.version}`);
  return lines;
}

// 可部署资源口径：git 跟踪的 game/ 文件（排除 game/README.md）+ 根 VERSION。
// 不含 .br/.gz 侧车（部署端会重建，字节可能因压缩器不同而变化），也不含 _checkpoint 等诊断文件。
function isManifestPath(rel) {
  if (rel === "README.md" || rel === ".gitattributes") return false;
  if (/\.(?:gz|br)$/i.test(rel)) return false;
  const base = rel.split("/").pop() || "";
  if (base.startsWith("_")) return false;
  return true;
}

function loadLocalManifest() {
  const gitPaths = execFileSync("git", ["ls-files", "-z", "game"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024
  })
    .split("\0")
    .filter(Boolean)
    .map((path) => path.replace(/^game\//, ""))
    .filter(isManifestPath)
    .sort();
  const files = gitPaths.map((rel) => ({ path: rel, size: statSync(resolve(GAME_DIR, rel)).size }));
  files.push({ path: "VERSION", size: statSync(resolve(ROOT, "VERSION")).size });
  return summarize(files);
}

function summarize(files) {
  return {
    files,
    count: files.length,
    bytes: files.reduce((sum, item) => sum + item.size, 0)
  };
}

async function headManifest(base, expected) {
  // HF 的 tree API 有速率限制（本轮实测 429）；回退为逐文件 HEAD，直接核对线上原始字节。
  const map = new Map();
  const errors = [];
  let next = 0;
  const root = `${base.replace(/\/+$/, "")}/`;
  async function worker() {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= expected.files.length) return;
      const item = expected.files[index];
      const url = new URL(item.path, root).href;
      let done = false;
      for (let attempt = 0; attempt < 2 && !done; attempt += 1) {
        try {
          const response = await fetch(url, {
            method: "HEAD",
            redirect: "follow",
            signal: AbortSignal.timeout(15000),
            headers: {
              "user-agent": "oneknife999-postship/2.0",
              accept: "*/*",
              "accept-encoding": "identity"
            }
          });
          if (response.ok) {
            const size = Number(header(Object.fromEntries(response.headers.entries()), "content-length"));
            if (Number.isFinite(size)) {
              map.set(item.path, size);
            } else {
              errors.push(`${item.path}: 无 content-length`);
            }
            done = true;
          } else if (attempt === 1) {
            errors.push(`${item.path}: HTTP ${response.status}`);
          }
        } catch (error) {
          if (attempt === 1) errors.push(`${item.path}: ${error.message}`);
          else await new Promise((resolve) => setTimeout(resolve, 200));
        }
      }
    }
  }
  await Promise.all(Array.from({ length: 16 }, () => worker()));
  if (errors.length > 0) {
    console.log(`[postship] hf HEAD fallback: ${errors.length} 个失败，示例 ${errors.slice(0, 3).join(" | ")}`);
  }
  return map;
}

async function fetchHfManifest(expected, base) {
  let url = "https://huggingface.co/api/spaces/xbzsb/oneknife999/tree/main?recursive=true&limit=1000";
  try {
    const map = new Map();
    for (let page = 0; page < 20 && url; page += 1) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(20000),
        headers: { "user-agent": "oneknife999-postship/2.0", accept: "application/json" }
      });
      if (!response.ok) throw new Error(`HF 清单 HTTP ${response.status}`);
      const rows = await response.json();
      for (const row of rows) {
        if (row.type === "file" && isManifestPath(row.path)) map.set(row.path, Number(row.size));
      }
      const link = response.headers.get("link") || "";
      const next = link.match(/<([^>]+)>;\s*rel="next"/);
      url = next ? next[1] : null;
    }
    if (map.size < expected.count) throw new Error(`HF 清单只有 ${map.size}/${expected.count}`);
    return map;
  } catch (error) {
    console.log(`[postship] hf manifest API：${error.message}；回退逐文件 HEAD`);
    return headManifest(base, expected);
  }
}

function fetchInstaboxManifest() {
  if (!statSync(INSTABOX_RUN, { throwIfNoEntry: false })) return null;
  if (!/^[A-Za-z0-9_./-]+$/.test(INSTABOX_DIR)) throw new Error(`Instabox 目录不合法：${INSTABOX_DIR}`);
  const command = `cd '${INSTABOX_DIR}' && find . -type f -printf '%P\\t%s\\n' | sort`;
  const output = execFileSync(process.execPath, [INSTABOX_RUN, command], {
    encoding: "utf8",
    timeout: 60000,
    maxBuffer: 5 * 1024 * 1024
  });
  if (!output.includes("EXIT:0")) throw new Error("Instabox 清单命令未返回 EXIT:0");
  const map = new Map();
  for (const line of output.split(/\r?\n/)) {
    if (!line.includes("\t")) continue;
    const [path, size] = line.split("\t");
    if (!path || path === "EXIT:0" || !isManifestPath(path)) continue;
    map.set(path, Number(size));
  }
  return map;
}

function compareManifest(label, expected, remoteMap, error) {
  if (!remoteMap) {
    console.log(`[postship] manifest ${label}: n/a | ${error || "无清单接口"}`);
    return { label, ok: false, count: 0, bytes: 0, missing: expected.files.length, sizeMismatch: 0 };
  }
  const missing = [];
  const sizeMismatch = [];
  let matchedBytes = 0;
  for (const item of expected.files) {
    if (!remoteMap.has(item.path)) {
      missing.push(item.path);
      continue;
    }
    const remoteSize = remoteMap.get(item.path);
    matchedBytes += remoteSize;
    if (remoteSize !== item.size) sizeMismatch.push(`${item.path} ${remoteSize}B != ${item.size}B`);
  }
  const count = expected.count - missing.length;
  const ok = missing.length === 0 && sizeMismatch.length === 0;
  console.log(
    `[postship] manifest ${label}: files ${count}/${expected.count} | bytes ${matchedBytes}/${expected.bytes} | missing ${missing.length} | size-mismatch ${sizeMismatch.length}`
  );
  for (const path of missing.slice(0, 10)) console.log(`[postship]   missing ${path}`);
  for (const item of sizeMismatch.slice(0, 10)) console.log(`[postship]   size ${item}`);
  return { label, ok, count, bytes: matchedBytes, missing: missing.length, sizeMismatch: sizeMismatch.length };
}

async function main() {
  const { expect, bust, channel } = parseArgs(process.argv.slice(2));
  const instaboxOnly = channel === "instabox";
  const targets = instaboxOnly ? DEFAULT_TARGETS.filter((target) => target.key === "instabox") : DEFAULT_TARGETS;
  const results = await Promise.all(targets.map((target) => probe(target, bust)));

  console.log(`[postship] expect ${expect} | channel ${channel}`);
  for (const result of results) {
    console.log(
      `[postship] ${result.key}: HTTP ${result.status} | version ${result.version} | cache ${result.state} | age ${result.age} | cf-cache-status ${result.cf} | x-cache ${result.xCache} | last-modified ${result.lastModified} | ${result.ttl} | ${result.reason}`
    );
  }

  const local = loadLocalManifest();
  console.log(
    `[postship] local manifest: files ${local.count} | bytes ${local.bytes}（tracked game - README + VERSION；不含 .br/.gz/诊断文件）`
  );

  const manifestErrors = { hf: "", instabox: "" };
  const [hfMap, instaboxMap] = await Promise.all([
    instaboxOnly
      ? Promise.resolve(null)
      : fetchHfManifest(local, DEFAULT_TARGETS[0].url).catch((error) => {
          manifestErrors.hf = error.message;
          return null;
        }),
    Promise.resolve()
      .then(fetchInstaboxManifest)
      .catch((error) => {
        manifestErrors.instabox = error.message;
        return null;
      })
  ]);
  const manifests = [
    ...(instaboxOnly ? [] : [compareManifest("hf", local, hfMap, manifestErrors.hf)]),
    compareManifest("instabox", local, instaboxMap, manifestErrors.instabox)
  ];

  const versionMatch = results.every((result) => result.valid && result.version === expect);
  const manifestMatch = manifests.every((item) => item.ok);
  const match = versionMatch && manifestMatch;
  const cache = results.some((result) => result.state === "hit") ? "hit" : "miss";
  const bad = results.filter((result) => !result.valid || result.version !== expect);
  if (bad.length > 0) {
    for (const result of bad) {
      const why = result.valid ? `版本 ${result.version} != 期望 ${expect}` : result.reason;
      console.log(`[postship] STALE/UNVERIFIED ${result.key}: ${why}`);
      for (const hint of refreshHint(result, expect)) console.log(`[postship]   ${hint}`);
      console.log(`[postship]   TTL 明细：${result.ttl}，cache-control=${result.cacheControl}`);
    }
  } else if (cache === "hit") {
    console.log("[postship] 版本一致但命中 CDN 缓存；若刚发版，建议 purge 或等 TTL 归零后再抽样。");
  }

  const hfVersion = instaboxOnly ? "skipped" : results[0].version;
  const instaboxVersion = instaboxOnly ? results[0].version : results[1].version;
  console.log(
    `POSTSHIP REAL | hf ${hfVersion} | instabox ${instaboxVersion} | match ${match ? "y" : "n"} | files ${local.count} | bytes ${local.bytes} | dead-channel removed y`
  );
  process.exit(match ? 0 : 1);
}

try {
  await main();
} catch (error) {
  console.error(`[postship] ERROR: ${error.message}`);
  console.log("POSTSHIP REAL | hf n/a | instabox n/a | match n | files 0 | bytes 0 | dead-channel removed y");
  process.exit(1);
}
