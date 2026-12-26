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
// 0.11.372：深层四带 abyss-bg-03..06 与主线底图走同一个地面层，同样必须有 sm 档。
let abyssSm = 0;
for (const band of ["03", "04", "05", "06"]) {
  const rel = `assets/abyss-bg-${band}.webp`;
  const smRel = `assets/abyss-bg-${band}-sm.webp`;
  const smPath = resolve(root, "game", smRel);
  const fullPath = resolve(root, "game", rel);
  if (!existsSync(fullPath) || !existsSync(smPath)) {
    errors.push(`缺深层手机档 ${smRel}`);
    continue;
  }
  if (statSync(smPath).size >= statSync(fullPath).size) errors.push(`深层手机档 ${smRel} 没有更小`);
  abyssSm += 1;
}
if (abyssSm !== 4) errors.push(`深层手机档应为 4 张，实际 ${abyssSm}`);
// 0.11.373：章节回退图 chapter-01..10 也在预取清单里（每章第一条），手机端要换 -sm。
let chapterSm = 0;
for (let chapter = 1; chapter <= 10; chapter += 1) {
  const id = String(chapter).padStart(2, "0");
  const full = resolve(root, "game", `assets/chapter-${id}.webp`);
  const sm = resolve(root, "game", `assets/chapter-${id}-sm.webp`);
  if (!existsSync(full) || !existsSync(sm)) {
    errors.push(`缺章节手机档 assets/chapter-${id}-sm.webp`);
    continue;
  }
  if (statSync(sm).size >= statSync(full).size) errors.push(`章节手机档 chapter-${id}-sm 没有更小`);
  chapterSm += 1;
}
if (chapterSm !== 10) errors.push(`章节手机档应为 10 张，实际 ${chapterSm}`);
if (smChecked !== 50) errors.push(`手机档应为 50 张，实际 ${smChecked}`);

for (const rel of packs.boot) {
  if (seen.has(rel)) errors.push(`boot 与章节重复 ${rel}`);
  if (!existsSync(resolve(root, "game", rel))) errors.push(`缺文件 ${rel}`);
}
if (chapterFiles !== 60) errors.push(`章节文件应为 60，实际 ${chapterFiles}`);
for (const error of errors) console.error(`[asset-packs] FAIL ${error}`);
if (errors.length) process.exit(1);
console.log(
  `[asset-packs] PASS boot=${packs.boot.length} chapters=10 files=${packs.boot.length + chapterFiles} 手机档=${smChecked + abyssSm + chapterSm} version=${version}`
);
