#!/usr/bin/env node
// 0.10.24 首屏传输瘦身：为文本资源生成 br/gzip 侧车文件。
//
// 设计说明：
// - 只在 .js/.mjs/.css/.json/.svg/.webmanifest/.html 上生成，图片（WebP/PNG/JPG）本身已压缩，跳过；
// - br 用 quality 11 + 文本模式（发布期一次性成本，换最小传输字节；文本模式比默认通用模式更稳），gzip 用 level 9 作为回退；
// - 侧车比源文件大就不写（极小文件压缩后反而膨胀），并顺手清理过期侧车；
// - 服务端 tools/serve_static.py 会校验侧车 mtime 不旧于源文件，过期自动回退原文件。
import { brotliCompressSync, gzipSync, constants as zlibConstants } from "node:zlib";
import fs from "node:fs";
import path from "node:path";

const EXTS = new Set([".js", ".mjs", ".css", ".json", ".svg", ".webmanifest", ".html"]);
const ROOT = process.argv[2] || "game";
// 0.10.25：报告路径不能写死版本，否则下一轮重跑会覆盖上一版证据。
const VERSION = fs.readFileSync("VERSION", "utf8").trim();
const REPORT = process.argv[3] || `dist/precompress-${VERSION}.json`;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = walk(ROOT).filter((file) => EXTS.has(path.extname(file).toLowerCase()));
const rows = [];
let rawTotal = 0;
let brTotal = 0;
let gzTotal = 0;

for (const file of files) {
  const raw = fs.readFileSync(file);
  const rawSize = raw.length;
  const br = brotliCompressSync(raw, {
    params: {
      [zlibConstants.BROTLI_PARAM_QUALITY]: 11,
      [zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_TEXT,
      [zlibConstants.BROTLI_PARAM_SIZE_HINT]: rawSize
    }
  });
  const gz = gzipSync(raw, { level: 9 });
  const written = [];
  for (const [suffix, buf] of [
    [".br", br],
    [".gz", gz]
  ]) {
    const side = file + suffix;
    if (buf.length < rawSize) {
      fs.writeFileSync(side, buf);
      written.push(suffix);
    } else if (fs.existsSync(side)) {
      fs.unlinkSync(side);
    }
  }
  rawTotal += rawSize;
  if (written.includes(".br")) brTotal += br.length;
  if (written.includes(".gz")) gzTotal += gz.length;
  rows.push({
    file,
    raw: rawSize,
    br: written.includes(".br") ? br.length : rawSize,
    gz: written.includes(".gz") ? gz.length : rawSize
  });
}

// 清理源文件已不存在的孤儿侧车，避免部署目录越积越多。
const all = walk(ROOT);
let removed = 0;
for (const file of all) {
  if (!/\.(br|gz)$/.test(file)) continue;
  const base = file.replace(/\.(br|gz)$/, "");
  if (!fs.existsSync(base)) {
    fs.unlinkSync(file);
    removed += 1;
  }
}

rows.sort((a, b) => b.raw - a.raw);
const report = {
  generatedAt: new Date().toISOString(),
  root: ROOT,
  files: rows.length,
  rawBytes: rawTotal,
  brBytes: brTotal,
  gzBytes: gzTotal,
  brRatio: rawTotal ? Number((brTotal / rawTotal).toFixed(3)) : 0,
  removedOrphans: removed,
  top: rows.slice(0, 15)
};
fs.mkdirSync(path.dirname(REPORT), { recursive: true });
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + "\n");
console.log(
  `[precompress] ${rows.length} 个文本资源：原始 ${(rawTotal / 1024).toFixed(1)}KB → br ${(brTotal / 1024).toFixed(
    1
  )}KB / gzip ${(gzTotal / 1024).toFixed(1)}KB（清理孤儿 ${removed} 个）`
);
