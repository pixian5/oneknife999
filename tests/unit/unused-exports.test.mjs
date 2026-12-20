// 0.11.110：无用导出守卫。
// 背景：入口 main.js 与懒加载 chunk 的每个 export 都会保留在产物 export 列表里（名称不可压短），
// 源码里仅本文件使用、甚至全仓无人调用的符号如果仍带 export，就会白白增加首屏/懒包字节，
// 也把模块公开面越撑越大。规则：game/src 下每个导出符号必须至少在本文件之外出现一次
// （静态 import、动态 module.name 访问和测试/工具直接引用都算；注释里提到也保守判活）。
// 极短名字 `$` 无法用词边界可靠扫描，跳过。
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SRC = path.join(ROOT, "game", "src");
const SKIP_NAMES = new Set(["$"]);

function walk(dir, exts, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, exts, out);
    else if (exts.some((ext) => name.endsWith(ext))) out.push(full);
  }
  return out;
}

function exportNames(code) {
  const names = [];
  const declaration = /^export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;
  let match;
  while ((match = declaration.exec(code))) names.push(match[1]);
  // 兼容 `export { a, b }` 形式（跳过 `export { a } from` 的转导出）。
  const list = /^export\s*\{([^}]*)\}\s*;?\s*$/gm;
  while ((match = list.exec(code))) {
    for (const part of match[1].split(",")) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        .trim();
      if (name) names.push(name);
    }
  }
  return [...new Set(names)];
}

function mentioned(name, code) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![A-Za-z0-9_$])${escaped}(?![A-Za-z0-9_$])`).test(code);
}

const sourceFiles = walk(SRC, [".js"]);
const allFiles = [
  ...sourceFiles,
  ...walk(path.join(ROOT, "tests"), [".mjs", ".cjs"]),
  ...walk(path.join(ROOT, "tools"), [".mjs"]),
  path.join(ROOT, "game", "index.html")
];
const contents = new Map(allFiles.map((file) => [file, readFileSync(file, "utf8")]));

test("game/src 没有只在本文件内部出现或全仓无引用的导出", () => {
  const problems = [];
  for (const file of sourceFiles) {
    for (const name of exportNames(contents.get(file))) {
      if (SKIP_NAMES.has(name)) continue;
      const external = allFiles.some((other) => other !== file && mentioned(name, contents.get(other)));
      if (!external) problems.push(`${path.relative(ROOT, file)}: ${name}`);
    }
  }
  assert.equal(problems.length, 0, `发现 ${problems.length} 个无外部引用的导出：\n${problems.join("\n")}`);
});
