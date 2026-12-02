// 0.10.29：首图种子的唯一转换入口。
// 生成器与 CI 校验器共用同一份逻辑，避免两边各写一套过滤规则后悄悄漂移。
export const SEED_IDS = ["ash_outskirts"];

export function buildSeedData(MAPS, MAP_CLEAR_RULES) {
  const fixed = new Set(SEED_IDS);
  const maps = {};
  const rules = {};
  for (const id of SEED_IDS) {
    const map = structuredClone(MAPS[id]);
    // 种子阶段只有首图：去掉指向后续地图的出口，避免首图导航读到不存在的目标。
    map.exits = (map.exits || []).filter((exit) => fixed.has(exit.target));
    maps[id] = map;
    rules[id] = {
      ...MAP_CLEAR_RULES[id],
      next: fixed.has(MAP_CLEAR_RULES[id].next) ? MAP_CLEAR_RULES[id].next : null
    };
  }
  return { maps, rules };
}
