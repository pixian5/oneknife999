// 0.11.120：文档索引完整性守卫（收紧为「每份文档都必须可点」）。
// 背景：用户规则要求「文档索引.md 介绍 docs 文件夹里每个文档」。0.11.119 只断言「文件名在索引全文出现」，
// 但索引里曾有 109 份文档写成裸路径 `` `docs/xxx.md` ``（纯文本、点不进去），文件名确实出现了，规则却只兑现了一半。
// 0.11.120 起把索引全部改成 markdown 链接，并把守卫收紧为「链接覆盖」：
//   1) docs 下每份 md（含子目录，如 `设计-v0.0.6-分卷版备份/`）都必须以 `](docs/...)` 链接出现；
//   2) 索引里每条 `docs/...md` 链接都必须指向真实文件，避免文档删除/改名后留下死链；
//   3) 索引不得出现 `docs/` 之外的相对链接，防止根目录临时文件被误收。
// 仓库约定：文件名含空格时链接写 `%20`（全索引 0 处裸空格），因此比较前统一 decodeURIComponent。
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const DOCS = path.join(ROOT, "docs");
const INDEX = path.join(ROOT, "文档索引.md");

/** 读索引正文（不存在则让测试直接红，不静默跳过）。 */
function readIndex() {
  assert.ok(existsSync(INDEX), "仓库根目录必须有 文档索引.md");
  return readFileSync(INDEX, "utf8");
}

/** docs 下全部 md（递归，返回相对 docs 的 POSIX 路径）；跳过隐藏目录。 */
function docFiles(dir = DOCS, out = []) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) docFiles(full, out);
    else if (name.endsWith(".md")) out.push(path.relative(DOCS, full).split(path.sep).join("/"));
  }
  return out.sort();
}

/** 索引里所有 docs 链接（已解码）。 */
function indexLinks(index) {
  const links = new Set();
  const pattern = /\]\(docs\/([^)]+?\.md)\)/g;
  let match;
  while ((match = pattern.exec(index))) {
    try {
      links.add(decodeURIComponent(match[1]));
    } catch {
      links.add(match[1]);
    }
  }
  return links;
}

test("docs 下每份 md 都以链接形式出现在 文档索引.md", () => {
  const links = indexLinks(readIndex());
  const missing = docFiles().filter((rel) => !links.has(rel));
  assert.deepEqual(missing, [], `以下文档没有可点击的索引链接：\n${missing.join("\n")}`);
});

test("文档索引.md 里的 docs 链接都指向真实文件", () => {
  const links = indexLinks(readIndex());
  assert.ok(links.size > 0, "文档索引.md 里应至少有 1 条 docs 链接");
  const dead = [...links].filter((rel) => !existsSync(path.join(DOCS, rel))).sort();
  assert.deepEqual(dead, [], `文档索引.md 指向了不存在的文档：\n${dead.join("\n")}`);
});

test("文档索引.md 不含指向 docs 之外的相对链接", () => {
  // 索引只应指向 docs/ 下的文件，防止把根目录临时文件误收进索引。
  const index = readIndex();
  const strays = (index.match(/\]\(\.\.?\/[^)\s]+\)/g) || []).filter((link) => !link.includes("](docs/"));
  assert.deepEqual(strays, [], `文档索引.md 出现了 docs 之外的相对链接：\n${strays.join("\n")}`);
});
