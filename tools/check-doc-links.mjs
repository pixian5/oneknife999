#!/usr/bin/env node
// 文档本地链接检查：扫描仓库内所有受版本控制的 Markdown。
// 只查相对路径、开发机绝对路径和 Markdown 标题锚点；外链（http/https 等）跳过，
// 因为历史 aka 分享短链会自然过期，不能放进 CI 门禁。
import { execFileSync, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkMarkdown } from "./doc-links.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const args = process.argv.slice(2);
const unknown = args.filter((arg) => arg !== "--quiet");
if (unknown.length > 0) {
  console.error(`[doc-links] FAIL 未知参数：${unknown.join(" ")}`);
  process.exit(1);
}
const quiet = args.includes("--quiet");

let files;
try {
  files = execFileSync("git", ["ls-files", "-z", "--", "*.md"], {
    cwd: ROOT,
    encoding: "utf8"
  })
    .split("\0")
    .filter(Boolean)
    .sort();
} catch (error) {
  console.error(`[doc-links] FAIL 无法读取 git 文件列表：${error.message}`);
  process.exit(1);
}

if (files.length === 0) {
  console.log("[doc-links] SKIP 没有 Markdown 文件");
  process.exit(0);
}

const cache = new Map();
const isIgnored = (relPath) => spawnSync("git", ["check-ignore", "--quiet", "--", relPath], { cwd: ROOT }).status === 0;
const errors = [];
let links = 0;
let local = 0;
let external = 0;
let anchors = 0;
let ignored = 0;

for (const file of files) {
  try {
    const result = checkMarkdown(ROOT, file, cache, isIgnored);
    links += result.links;
    local += result.local;
    external += result.external;
    anchors += result.anchorsChecked;
    ignored += result.ignored;
    errors.push(...result.errors);
  } catch (error) {
    errors.push({ file, line: 0, target: "-", reason: `读取/解析失败：${error.message}` });
  }
}

if (errors.length > 0) {
  for (const error of errors) {
    console.error(`[doc-links] FAIL ${error.file}:${error.line} ${error.target}：${error.reason}`);
  }
  console.error(`[doc-links] FAIL files=${files.length} links=${links} local=${local} errors=${errors.length}`);
  process.exit(1);
}

if (!quiet) {
  console.log(
    `[doc-links] PASS files=${files.length} links=${links} local=${local} external=${external} ignored=${ignored} anchors=${anchors}`
  );
}
