#!/usr/bin/env node
// 首屏腾挪选块的只读分析器：扫 game/src/main.js，按顶层函数/常量块给「原文字节数 + 被引用次数」，
// 帮下一轮挑「体积大、外部依赖少、低频」的可搬块，避免像 0.11.428 那样凭感觉去搬 enterAbyss（依赖 20+ 内部符号）。
//
// 用法：
//   node tools/main-block-sizes.mjs                # 体积 Top 30
//   node tools/main-block-sizes.mjs --min 800      # 只看原文 ≥800B 的块
//   node tools/main-block-sizes.mjs --name renderBestiary   # 看单块的外部引用清单
//   node tools/main-block-sizes.mjs --json dist/main-blocks.json
//
// 口径：
//   bytes    = 该块原文 UTF-8 字节（含注释，只作参考）
//   code     = 去掉注释与多余空白后的字节（≈ 压缩后真正留下的字符数，选块看这一列）
//   refs     = 块内引用到的「main.js 顶层符号」个数（越大越难搬，>8 基本别碰）
//   calls    = 该块在 main.js 其它位置被提到的次数（越小越冷）
//   br估     = code × 0.30（0.11.430 实测：搬走 5,428B 原文的净化段，首屏只降 642B ——
//              因为注释不参与压缩。所以必须按 code 估，不能按原文估，否则会高估 5–8 倍）
//   排序     = 按 code 降序（默认），--sort raw 可回到按原文排
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const SRC = "game/src/main.js";
const args = process.argv.slice(2);
const opt = { min: 0, name: "", json: "", top: 30, sort: "code" };
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === "--min") opt.min = Number(args[(i += 1)]);
  else if (a === "--name") opt.name = args[(i += 1)];
  else if (a === "--json") opt.json = args[(i += 1)];
  else if (a === "--sort") opt.sort = args[(i += 1)];
  else if (a === "--top") opt.top = Number(args[(i += 1)]);
  else if (a === "--help" || a === "-h") {
    console.log("用法：node tools/main-block-sizes.mjs [--min B] [--name F] [--top N] [--sort code|raw] [--json PATH]");
    process.exit(0);
  }
}

const text = readFileSync(SRC, "utf8");
const lines = text.split("\n");

// 行首的顶层声明：function / export function / const / let / export const
const declRe = /^(?:export\s+)?(?:async\s+)?(function\*?|const|let)\s+([A-Za-z_$][\w$]*)/;

// 用花括号配对找块尾（字符串/注释内不配平，这里只做粗粒度估算，够选块用）
function blockEnd(startLine) {
  let depth = 0;
  let seen = false;
  for (let i = startLine; i < lines.length; i += 1) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === "{") {
        depth += 1;
        seen = true;
      } else if (ch === "}") {
        depth -= 1;
        if (seen && depth === 0) return i;
      }
    }
    // 单行常量（const X = 1;）没有花括号：遇到以 ; 结尾且还没进过块就结束
    if (!seen && /;\s*(\/\/.*)?$/.test(line) && i > startLine) return i;
  }
  return lines.length - 1;
}

// 去掉注释与缩进空白后的字节数：压缩产物里注释不会留下，用 «原文» 估收益会高估好几倍
// （0.11.430 实测：5,428B 原文的净化段搬走，首屏只降 642B —— 大头都是注释）
function codeOf(src) {
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, "") // 块注释
    .replace(/(^|[^:\\])\/\/[^\n]*/g, "$1") // 行注释（跳过 http:// 这类协议头）
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ");
  return Buffer.byteLength(stripped, "utf8");
}

const blocks = [];
for (let i = 0; i < lines.length; i += 1) {
  const m = declRe.exec(lines[i]);
  if (!m) continue;
  const name = m[2];
  const end = blockEnd(i);
  const body = lines.slice(i, end + 1).join("\n");
  const bytes = Buffer.byteLength(body, "utf8");
  const code = codeOf(body);
  // 该块在文件其余位置的提及次数（判断冷热度）
  const others = text.replace(body, "");
  const calls = (others.match(new RegExp(`\\b${name}\\b`, "g")) || []).length;
  blocks.push({ name, startLine: i + 1, endLine: end + 1, bytes, code, calls, body });
}

// 顶层符号名集合，用来数「块内引用到了多少别的顶层符号」
const names = new Set(blocks.map((b) => b.name));
for (const b of blocks) {
  const ids = new Set(b.body.match(/[A-Za-z_$][\w$]*/g) || []);
  ids.delete(b.name);
  b.refs = [...ids].filter((id) => names.has(id)).length;
  b.refNames = [...ids].filter((id) => names.has(id)).join(",");
  delete b.body;
}

const total = Buffer.byteLength(text, "utf8");
console.log(`[main-blocks] ${SRC} 原文 ${total}B，顶层块 ${blocks.length} 个`);

if (opt.name) {
  const b = blocks.find((x) => x.name === opt.name);
  if (!b) {
    console.log(`没找到 ${opt.name}`);
    process.exit(1);
  }
  console.log(
    `${b.name} 行 ${b.startLine}-${b.endLine} | 原文 ${b.bytes}B / 代码 ${b.code}B（估 br≈${Math.round(b.code * 0.3)}）| ` +
      `引用顶层符号 ${b.refs} 个 | 文件内被提及 ${b.calls} 次`
  );
  console.log(`引用清单：${b.refNames || "（无）"}`);
  process.exit(0);
}

const key = opt.sort === "raw" ? "bytes" : "code";
const picked = blocks.filter((b) => b.bytes >= opt.min).sort((a, b) => b[key] - a[key]);
console.log("name                        行区间        原文B   代码B   估br   引用  提及");
for (const b of picked.slice(0, opt.top)) {
  console.log(
    `${b.name.padEnd(27)} ${`${b.startLine}-${b.endLine}`.padEnd(13)} ${String(b.bytes).padStart(6)}  ` +
      `${String(b.code).padStart(6)}  ${String(Math.round(b.code * 0.3)).padStart(5)}  ` +
      `${String(b.refs).padStart(4)}  ${String(b.calls).padStart(4)}`
  );
}

if (opt.json) {
  mkdirSync(dirname(opt.json), { recursive: true });
  writeFileSync(opt.json, JSON.stringify({ total, blocks: blocks.map(({ body, ...rest }) => rest) }, null, 2));
  console.log(`json: ${opt.json}`);
}
