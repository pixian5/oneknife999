// 0.10.36：章节素材包完整性与首包边界校验。
// 断言：章节 1–10 各 6 张（章节图 + 5 张地图）；boot 6 张；路径存在、无重复。
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const version = readFileSync(resolve(root, "VERSION"), "utf8").trim();
const packs = JSON.parse(readFileSync(resolve(root, "game/asset-packs.json"), "utf8"));
const errors = [];
if (packs.version !== version) errors.push(`版本 ${packs.version} != ${version}`);
if (!Array.isArray(packs.boot) || packs.boot.length !== 6) errors.push(`boot 应为 6 张，实际 ${packs.boot?.length}`);
const seen = new Set();
let chapterFiles = 0;
for (let ch = 1; ch <= 10; ch += 1) {
  const list = packs.chapters?.[String(ch)];
  if (!Array.isArray(list) || list.length !== 6) {
    errors.push(`第 ${ch} 章应为 6 张，实际 ${list?.length ?? 0}`);
    continue;
  }
  for (const rel of list) {
    chapterFiles += 1;
    if (seen.has(rel)) errors.push(`重复路径 ${rel}`);
    seen.add(rel);
    if (!existsSync(resolve(root, "game", rel))) errors.push(`缺文件 ${rel}`);
  }
}
for (const rel of packs.boot) {
  if (seen.has(rel)) errors.push(`boot 与章节重复 ${rel}`);
  if (!existsSync(resolve(root, "game", rel))) errors.push(`缺文件 ${rel}`);
}
if (chapterFiles !== 60) errors.push(`章节文件应为 60，实际 ${chapterFiles}`);
for (const error of errors) console.error(`[asset-packs] FAIL ${error}`);
if (errors.length) process.exit(1);
console.log(`[asset-packs] PASS boot=${packs.boot.length} chapters=10 files=${packs.boot.length + chapterFiles} version=${version}`);
