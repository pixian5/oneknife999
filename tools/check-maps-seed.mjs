// 0.10.29：CI 首图种子一致性门禁。
// 必须在 npm run build 之前运行：build 会重新生成 maps-seed.js，先构建会把「忘记重跑生成器」掩盖掉。
// 校验 SEED_MAPS / SEED_RULES 与完整 maps.js 中 ash_outskirts 的转换结果逐字节一致，并输出 SHA-256。
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MAPS, MAP_CLEAR_RULES } from "../game/src/maps.js";
import { SEED_IDS, buildSeedData } from "./maps-seed-utils.mjs";

// 0.10.30：允许单测传入临时种子文件，验证「篡改种子必须 exit 1」；
// 默认仍读仓库生成物，CI 口径不变。
const seedArg = process.argv.indexOf("--seed-path");
const seedPath = resolve(seedArg >= 0 ? process.argv[seedArg + 1] : fileURLToPath(new URL("../game/src/maps-seed.js", import.meta.url)));
const { SEED_MAPS, SEED_ORDER, SEED_RULES } = await import(pathToFileURL(seedPath).href);
const expected = buildSeedData(MAPS, MAP_CLEAR_RULES);
const errors = [];
let checks = 0;

checks += 1;
if (!isDeepStrictEqual(SEED_ORDER, SEED_IDS)) {
  errors.push(`SEED_ORDER=${JSON.stringify(SEED_ORDER)}，应为 ${JSON.stringify(SEED_IDS)}`);
}
checks += 1;
if (!isDeepStrictEqual(Object.keys(SEED_MAPS), SEED_IDS)) {
  errors.push(`SEED_MAPS 键=${JSON.stringify(Object.keys(SEED_MAPS))}，应为 ${JSON.stringify(SEED_IDS)}`);
}
checks += 1;
if (!isDeepStrictEqual(Object.keys(SEED_RULES), SEED_IDS)) {
  errors.push(`SEED_RULES 键=${JSON.stringify(Object.keys(SEED_RULES))}，应为 ${JSON.stringify(SEED_IDS)}`);
}
for (const id of SEED_IDS) {
  checks += 1;
  if (!isDeepStrictEqual(SEED_MAPS[id], expected.maps[id])) {
    errors.push(`SEED_MAPS["${id}"] 与 maps.js 首图不一致；改过 ash_outskirts 后必须重跑 npm run gen:maps-seed`);
  }
  checks += 1;
  if (!isDeepStrictEqual(SEED_RULES[id], expected.rules[id])) {
    errors.push(`SEED_RULES["${id}"] 与 MAP_CLEAR_RULES 不一致；改过首图规则后必须重跑 npm run gen:maps-seed`);
  }
}

const actualBytes = JSON.stringify({ maps: SEED_MAPS, rules: SEED_RULES });
const expectedBytes = JSON.stringify({ maps: expected.maps, rules: expected.rules });
const actualHash = createHash("sha256").update(actualBytes).digest("hex");
const expectedHash = createHash("sha256").update(expectedBytes).digest("hex");
checks += 1;
if (actualHash !== expectedHash) {
  errors.push(`种子逐字节哈希不一致：seed=${actualHash} full=${expectedHash}`);
}

if (errors.length) {
  console.error("[maps-seed-check] FAIL");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`[maps-seed-check] PASS checks=${checks} maps=${SEED_IDS.length} 张首图，逐字节一致，sha256=${actualHash}`);
