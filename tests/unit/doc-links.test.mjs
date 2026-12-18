// 文档链接检查的纯函数单测：
// 覆盖有效相对链接、标题锚点、重复标题后缀、代码块忽略、缺文件/缺锚点/绝对路径负例。
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkMarkdown, collectAnchors, extractLinks, maskMarkdown, slugifyHeading } from "../../tools/doc-links.mjs";

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), "oneknife-doc-links-"));
  for (const [rel, text] of Object.entries(files)) {
    const full = join(root, ...rel.split("/"));
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, text);
  }
  return root;
}

test("标题 slug：中文、数字、全角括号与重复标题", () => {
  assert.equal(slugifyHeading("怪物行为系统原型实现（0.6.0 起）"), "怪物行为系统原型实现060-起");
  assert.equal(slugifyHeading("变量 ONEKNIFE_PROBE_RUNS"), "变量-oneknife_probe_runs");
  const anchors = collectAnchors("# 标题\n## 重复\n## 重复\n## 带 `code` 的标题\n");
  assert.equal(anchors.has("标题"), true);
  assert.equal(anchors.has("重复"), true);
  assert.equal(anchors.has("重复-1"), true);
  assert.equal(anchors.has("带-code-的标题"), true);
});

test("代码块与行内代码里的伪链接必须忽略", () => {
  const raw = ["# 文档", "", "```md", "[坏链接](missing.md)", "```", "", "行内 `[坏链接](missing.md)` 不算。", "", "[好链接](sub.md)"].join(
    "\n"
  );
  const masked = maskMarkdown(raw);
  const links = extractLinks(masked, raw);
  assert.equal(links.length, 1);
  assert.equal(links[0].target, "sub.md");
});

test("有效相对链接与锚点 PASS", () => {
  const root = fixture({
    "a.md": "# 标题\n\n[子文档](sub/b.md#小节-一)\n[重复锚点](sub/b.md#重复-1)\n[本页](#标题)\n",
    "sub/b.md": "# 小节 一\n\n## 重复\n\n## 重复\n"
  });
  try {
    const result = checkMarkdown(root, "a.md");
    assert.deepEqual(result.errors, []);
    assert.equal(result.local, 3);
    assert.equal(result.anchorsChecked, 3);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("gitignore 的本地证据缺失时跳过，不算死链", () => {
  const root = fixture({
    "docs/a.md": "# 证据\n\n[截图](../saves/run/shot.png)\n"
  });
  try {
    const result = checkMarkdown(root, "docs/a.md", new Map(), (rel) => rel === "saves/run/shot.png");
    assert.deepEqual(result.errors, []);
    assert.equal(result.ignored, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("缺文件、缺锚点、开发机绝对路径必须 FAIL", () => {
  const root = fixture({
    "a.md": [
      "# 标题",
      "[缺文件](missing.md)",
      "[缺锚点](sub.md#不存在)",
      "[绝对路径](/Users/x/code/oneknife999/README.md)",
      "[越界](../../outside.md)"
    ].join("\n"),
    "sub.md": "# 存在\n"
  });
  try {
    const result = checkMarkdown(root, "a.md");
    assert.equal(result.errors.length, 4);
    assert.match(result.errors.map((item) => item.reason).join("\n"), /目标文件不存在/);
    assert.match(result.errors.map((item) => item.reason).join("\n"), /锚点不存在/);
    assert.match(result.errors.map((item) => item.reason).join("\n"), /绝对路径/);
    assert.match(result.errors.map((item) => item.reason).join("\n"), /越出仓库/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
