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
//   bytes    = 该块原文 UTF-8 字节（含注释，真实搬运收益只会更小）
//   refs     = 块内引用到的「main.js 顶层符号」个数（越大越难搬，>8 基本别碰）
//   calls    = 该块在 main.js 其它位置被提到的次数（越小越冷）
//   br估     = bytes × 0.30（实测 main 37,122B br / 122,251B 原文 ≈ 0.304，粗略估算用）
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const SRC = "game/src/main.js";
const args = process.argv.slice(2);
const opt = { min: 0, name: "", json: "", top: 30 };
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === "--min") opt.min = Number(args[(i += 1)]);
  else if (a === "--name") opt.name = args[(i += 1)];
  else if (a === "--json") opt.json = args[(i += 1)];
  else if (a === "--top") opt.top = Number(args[(i += 1)]);
  else if (a === "--help" || a === "-h") {
    console.log("用法：node tools/main-block-sizes.mjs [--min B] [--name F] [--top N] [--json PATH]");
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

const blocks = [];
for (let i = 0; i < lines.length; i += 1) {
  const m = declRe.exec(lines[i]);
  if (!m) continue;
  const name = m[2];
  const end = blockEnd(i);
  const body = lines.slice(i, end + 1).join("\n");
  const bytes = Buffer.byteLength(body, "utf8");
  // 该块在文件其余位置的提及次数（判断冷热度）
  const others = text.replace(body, "");
  const calls = (others.match(new RegExp(`\\b${name}\\b`, "g")) || []).length;
  blocks.push({ name, startLine: i + 1, endLine: end + 1, bytes, calls, body });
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
    `${b.name} 行 ${b.startLine}-${b.endLine} | 原文 ${b.bytes}B（估 br≈${Math.round(b.bytes * 0.3)}）| ` +
      `引用顶层符号 ${b.refs} 个 | 文件内被提及 ${b.calls} 次`
  );
  console.log(`引用清单：${b.refNames || "（无）"}`);
  process.exit(0);
}

const picked = blocks.filter((b) => b.bytes >= opt.min).sort((a, b) => b.bytes - a.bytes);
console.log("name                        行区间        原文B   估br   引用  提及");
for (const b of picked.slice(0, opt.top)) {
  console.log(
    `${b.name.padEnd(27)} ${`${b.startLine}-${b.endLine}`.padEnd(13)} ${String(b.bytes).padStart(6)}  ` +
      `${String(Math.round(b.bytes * 0.3)).padStart(5)}  ${String(b.refs).padStart(4)}  ${String(b.calls).padStart(4)}`
  );
}

if (opt.json) {
  mkdirSync(dirname(opt.json), { recursive: true });
  writeFileSync(opt.json, JSON.stringify({ total, blocks: blocks.map(({ body, ...rest }) => rest) }, null, 2));
  console.log(`json: ${opt.json}`);
}
