// 0.10.28：从 maps.js 生成首屏固定图种子。
// 只导出新档首图及其规则，100 张地图仍留在 maps.js 懒包；构建前自动刷新，避免快照漂移。
import { writeFileSync } from "node:fs";
import prettier from "prettier";
import { resolve } from "node:path";
import { MAPS, MAP_CLEAR_RULES } from "../game/src/maps.js";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
// 只前置新档首图；不把 4 张手工图都塞进首屏，减少 vendor 体积与 4G 传输。
const SEED_IDS = ["ash_outskirts"];
const fixed = new Set(SEED_IDS);
const maps = {};
const rules = {};
for (const id of SEED_IDS) {
  const map = structuredClone(MAPS[id]);
  // 种子阶段只有首图：去掉指向后续地图的出口，避免首图导航读到不存在的目标。
  map.exits = (map.exits || []).filter((exit) => fixed.has(exit.target));
  maps[id] = map;
  rules[id] = { ...MAP_CLEAR_RULES[id], next: fixed.has(MAP_CLEAR_RULES[id].next) ? MAP_CLEAR_RULES[id].next : null };
}
const body = `// 0.10.28：首屏固定图种子（由 tools/gen-maps-seed.mjs 从 maps.js 自动生成，请勿手改）。
// 只含新档首图 ash_outskirts 及规则；其余 99 张图与完整顺序仍在 chunks/maps.js 懒包。
export const SEED_MAPS = ${JSON.stringify(maps, null, 2)};
export const SEED_ORDER = ${JSON.stringify(SEED_IDS, null, 2)};
export const SEED_RULES = ${JSON.stringify(rules, null, 2)};
`;
const prettierConfig = await prettier.resolveConfig(resolve(ROOT, "game/src/maps-seed.js"));
const formatted = await prettier.format(body, { ...prettierConfig, parser: "babel" });
writeFileSync(resolve(ROOT, "game/src/maps-seed.js"), formatted);
console.log(`[maps-seed] ${SEED_IDS.length} 张起始图，${Buffer.byteLength(formatted)}B`);
