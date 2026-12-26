// 0.10.36：章节素材包完整性与首包边界校验。
// 断言：章节 1–10 各 6 张（章节图 + 5 张地图）；boot 6 张；路径存在、无重复。
import { readFileSync, existsSync, statSync } from "node:fs";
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
// 0.11.370：地图底图必须有手机档（-sm 640×360），否则手机进关卡会 404 回退章节图。
// 清单本身仍是「每章 6 张」—— 手机档是同一张底图的另一档，由客户端按视口宽换名，不额外进预取清单。
let smChecked = 0;
for (const rel of seen) {
  if (!/^assets\/map-c\d{2}-\d{2}\.webp$/.test(rel)) continue;
  const smRel = rel.replace(/\.webp$/, "-sm.webp");
  const smPath = resolve(root, "game", smRel);
  if (!existsSync(smPath)) {
    errors.push(`缺手机档 ${smRel}`);
    continue;
  }
  const smBytes = statSync(smPath).size;
  const fullBytes = statSync(resolve(root, "game", rel)).size;
  if (smBytes >= fullBytes) errors.push(`手机档 ${smRel} 没有更小（${smBytes} vs ${fullBytes}）`);
  smChecked += 1;
}
if (smChecked !== 50) errors.push(`手机档应为 50 张，实际 ${smChecked}`);

for (const rel of packs.boot) {
  if (seen.has(rel)) errors.push(`boot 与章节重复 ${rel}`);
  if (!existsSync(resolve(root, "game", rel))) errors.push(`缺文件 ${rel}`);
}
if (chapterFiles !== 60) errors.push(`章节文件应为 60，实际 ${chapterFiles}`);
for (const error of errors) console.error(`[asset-packs] FAIL ${error}`);
if (errors.length) process.exit(1);
console.log(
  `[asset-packs] PASS boot=${packs.boot.length} chapters=10 files=${packs.boot.length + chapterFiles} 手机档=${smChecked} version=${version}`
);
