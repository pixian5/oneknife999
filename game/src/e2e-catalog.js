// 0.10.86：E2E 专用地图目录拆出首屏。
// 只有测试/探针会调用 catalog；正式玩法不请求本模块，主包因此回收约 1KB Brotli。
import { MAPS, MAP_ORDER, MAP_CLEAR_RULES } from "./maps-store.js";
import { mapLayoutSignature, pathTurnCount } from "./maps-core.js";
import { pathLength } from "./geometry.js";

// 返回可结构化克隆的纯数据，避免 Playwright 序列化时遇到 Map/函数。
// 0.11.413：深层图是进层时才建进 MAPS 的，只遍历 MAP_ORDER 会让「深层补给点」在探针里凭空消失
// （实测按 id 找不到 abyss-F10 → 无法断言层内开店）。把已建出来的深层图一并列上。
export function catalog() {
  const deep = Object.keys(MAPS).filter((id) => id.startsWith("abyss-F"));
  return [...MAP_ORDER, ...deep].map((id) => ({
    id,
    need: MAP_CLEAR_RULES[id].kills,
    stageNumber: MAP_CLEAR_RULES[id].stageNumber,
    boss: MAPS[id].boss.name,
    bossPhases: MAPS[id].boss.phases,
    bossPoint: { x: MAPS[id].boss.x, y: MAPS[id].boss.y, radius: MAPS[id].boss.radius },
    monsterSpawns: MAPS[id].monsterSpawns.map(([x, y, type, route, progress]) => ({
      x,
      y,
      type,
      route: route || "main",
      progress: progress ?? null
    })),
    specialRect: MAPS[id].specialRect ? { ...MAPS[id].specialRect } : null,
    layoutId: MAPS[id].layoutId || `handcrafted-${id}`,
    layoutSignature: mapLayoutSignature(MAPS[id]),
    siteArchetype: MAPS[id].siteStyle?.arena || "handcrafted",
    siteDetail: MAPS[id].siteStyle?.detail || "手工地图",
    road: MAPS[id].siteStyle?.road || "handcrafted",
    pathCount: MAPS[id].paths?.length || 0,
    pathTurnCount: MAPS[id].paths?.[0] ? pathTurnCount(MAPS[id].paths[0]) : 0,
    pathLengths: (MAPS[id].paths || []).map(pathLength),
    branchPath: MAPS[id].branchPath ? [...MAPS[id].branchPath] : null,
    routePlan: MAPS[id].routePlan || null,
    encounterBands: MAPS[id].encounterBands || [],
    monsterProfiles: MAPS[id].monsterTypes.map(({ name, intro, skills }) => ({ name, intro, skills })),
    storyBeat: MAPS[id].story.beatTitle,
    storyObjective: MAPS[id].story.objective,
    tacticalPoints: (MAPS[id].tacticalPoints || []).map(({ kind, route, effect, x, y, radius, name, detail }) => ({
      kind,
      route,
      effect,
      x,
      y,
      radius,
      name,
      detail
    })),
    sitePoint: (MAPS[id].tacticalPoints || []).find((point) => point.kind === "site") || null,
    safePoint: { x: MAPS[id].townRect.x + MAPS[id].townRect.w / 2, y: MAPS[id].townRect.y + MAPS[id].townRect.h / 2 }
  }));
}
