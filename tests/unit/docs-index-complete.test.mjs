// 0.11.119：文档索引完整性守卫。
// 背景：用户规则要求「文档索引.md 介绍 docs 文件夹里每个文档」，但索引是人手维护的，
// 新会话/分支产出的 docs 很容易漏收录（0.11.119 核对发现 18 份 0.4.4–0.8.39 的文档从未进索引）。
// 规则：docs/*.md 的每个文件名都必须以某种形式出现在 文档索引.md 里（链接或正文点名都算，
// 允许分组列表按「文中提到」计数）；反向则要求索引里的 docs/xxx.md 链接必须指向真实文件，
// 避免文档被删后留下死链。
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";

const ROOT = process.cwd();
const DOCS = path.join(ROOT, "docs");
const INDEX = path.join(ROOT, "文档索引.md");

/** 读索引正文（不存在则让测试直接红，不静默跳过）。 */
function readIndex() {
  assert.ok(existsSync(INDEX), "仓库根目录必须有 文档索引.md");
  return readFileSync(INDEX, "utf8");
}

/** docs 下全部 md 文件名。 */
function docNames() {
  return readdirSync(DOCS)
    .filter((name) => name.endsWith(".md"))
    .sort();
}

test("docs 下每份 md 都在 文档索引.md 中出现", () => {
  const index = readIndex();
  const missing = docNames().filter((name) => !index.includes(name));
  assert.deepEqual(missing, [], `以下文档未收录进 文档索引.md：\n${missing.join("\n")}`);
});

test("文档索引.md 里的 docs 链接都指向真实文件", () => {
  const index = readIndex();
  const links = new Set();
  // 仓库约定：含空格的文档名在链接里写成 %20（全索引 0 处裸空格），因此比较前要解码。
  const pattern = /\]\(docs\/([^)]+?\.md)\)/g;
  let match;
  while ((match = pattern.exec(index))) links.add(match[1]);
  assert.ok(links.size > 0, "文档索引.md 里应至少有 1 条 docs 链接");
  const decoded = [...links].map((rel) => {
    try {
      return decodeURIComponent(rel);
    } catch {
      return rel;
    }
  });
  const dead = decoded.filter((rel) => !existsSync(path.join(DOCS, rel))).sort();
  assert.deepEqual(dead, [], `文档索引.md 指向了不存在的文档：\n${dead.join("\n")}`);
});

test("文档索引.md 不含指向 docs 之外的相对链接", () => {
  // 索引只应指向 docs/ 下的文件，防止把根目录临时文件误收进索引。
  const index = readIndex();
  const strays = (index.match(/\]\(\.\.?\/[^)\s]+\)/g) || []).filter((link) => !link.includes("](docs/"));
  assert.deepEqual(strays, [], `文档索引.md 出现了 docs 之外的相对链接：\n${strays.join("\n")}`);
});
