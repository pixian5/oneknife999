// 0.10.27 首屏轻量地图契约：只保留纯函数与小常量，不生成百图数据。
//
// maps.js 仍负责生成 100 张地图与深层地图；它在选职业后动态加载。
// 这些函数被首屏模块和地图包共同使用，放在这里避免把 maps.js 重新拖回首屏。

// 0.7.7 关卡局部难度修正：百图共用同一条成长曲线，个别关卡会因章节档位与装备节奏错位
// 出现死亡峰值。第 30 关实测（战士 n=8，seed 2000–2007）死亡中位 7、承伤中位 5741/百秒、
// 首死中位 33s，而第 60 / 75 / 90 关只有 0–2 死；致死来源集中在攻击最高的四只怪与首领上。
// 这里只登记「实测出峰值」的关卡，避免继续全局削形态系数把 100 张图一起变简单。
// attackMult 同时作用于该关普通怪与首领的输出（生命不变，可降可升；pressure=true 表示主动加压）。
// hazardMult 只作用于该关首领技能生成的地面危险区伤害（不动普通怪与首领本体输出）。
// aggroMult（0.8.34）作用于该关普通怪的初始仇恨半径（基准 190px）——
// 0.8.22 归因烬火章 41-50「入场小怪包 1 秒集火」后选定的方案②：压仇恨范围
// 让玩家有进图反应空间，不动数值不改布局确定性（删刷怪点会破坏 encounterBands 一致性）。
export const MAP_DIFFICULTY_OVERRIDES = {
  30: { attackMult: 0.88, reason: "战士 n=8 死亡中位 7、承伤 5741/百秒；相邻关 60/75/90 为 0–2 死" },
  // 0.8.3：第 75 关是「脱手伤害」型峰值——两职业致死来源都指向地面危险区
  // （战士 8/13、法师 6/15），且该关 specialKind=sting 的红圈直接落在玩家脚下、
  // 不看距离，专门惩罚远程职业「停在射程边缘」的正确打法。只降危险区伤害，
  // 保留「毒首领 + 最短特殊间隔」的设计辨识度，也不影响怪物正面输出。
  75: { hazardMult: 0.75, reason: "两职业致死来源均以地面危险区为主（战士 8/13、法师 6/15）" },
  // 0.8.20：烬火章（41-50）是百图通关实测的唯一死亡尖峰带（+13 死，占总死亡 45%）。
  // 第 41 关是章入口峰——玩家装备尚未跟上即遭全章最高的爆发压力：探针 n=3 死亡中位 4、
  // 首死中位 1s、承伤中位 5113/百秒，死因 100% 怪物正面输出（危险区 0%、毒 0%），
  // 与第 30 关当年同型同杠杆（中位 7 死 / 5224 每百秒 → attackMult 0.88）。
  41: {
    attackMult: 0.88,
    aggroMult: 0.63,
    reason: "烬火章入口峰：复测仅降承伤约 8%，死因为入场集火；保留小幅减伤。"
  },
  // 0.11.1：后段复查发现第 8 关 100 种子 0 死。武器中位 71、Boss 承伤中位 297，
  // 低于第 7 关 444；第 8 关 crack 又是不跟脚的随机落点。只给第 8 关本体输出 ×1.3，
  // 不动第 7/9 关，也不改生命与危险区，避免把整条后段曲线一起抬起来。
  // 0.11.3：法师 220 射程正好站在 crack 最大落点 200 外，本体倍率打不到它。
  // 只给第 8 关加「禁门力场」：距 Boss >200px 时对 Boss 伤害衰减，逼法师离开安全边缘；
  // 战士 70 / 道士 185 不受影响，crack 与 hazardMult 保持原样。
  // 0.11.4：0.75 的 100 种子中位只有 22s，低于 28–36s 验收线；按实测把口径定为 0.55（-45%）。
  8: {
    attackMult: 1.3,
    pressure: true,
    rangeWard: { maxDistance: 200, damageMult: 0.55 },
    reason: "后段 0 死：100 种子第 8 关 0→5 死，总 355→360；0.11.4 禁门力场定 0.55 压 220 射程"
  }
};

// 0.11.6：法师零死归因——第 5–10 关法师射程 220 比基础仇恨 190 多 30px，
// 清怪阶段站在射程边缘时近战怪永远进不了仇恨圈。只把这 6 关的仇恨半径抬到 228，
// 让 220 射程也会被锁定；不动攻击/生命，避免误伤战士（70）与道士（185）。
// 第 8 关原有 attackMult 1.3 与禁门力场保留，用展开合并而不是覆盖。
for (let stage = 5; stage <= 10; stage += 1) {
  const previous = MAP_DIFFICULTY_OVERRIDES[stage] || {};
  MAP_DIFFICULTY_OVERRIDES[stage] = {
    ...previous,
    aggroMult: 1.2,
    ...(previous.reason ? {} : { reason: "0.11.6 法师零死：仇恨 190→228，覆盖 220 射程；只动仇恨，不动攻击与生命" })
  };
}

// 0.8.34 烬火章 42-50：与 41 同款仇恨半径下调（方案②，0.8.22 归因的入场爆发带覆盖全章）。
for (let stage = 42; stage <= 50; stage += 1) {
  MAP_DIFFICULTY_OVERRIDES[stage] = { aggroMult: 0.63, reason: "烬火章入场爆发带（0.8.22 归因）：仇恨半径 190→120，保留数值与布局" };
}

export function mapDifficultyOverride(stageNumber) {
  return MAP_DIFFICULTY_OVERRIDES[stageNumber] || null;
}

// 0.8.39：仇恨半径由关卡难度决定（基准 190）。此前 41–50 关登记的 aggroMult 只被透传到
// map.difficulty，没有任何读者；抽成纯函数后既可被 createEntities 使用，也能被单测直接断言。
export function aggroRangeFor(difficulty) {
  return Math.round(190 * (difficulty?.aggroMult || 1));
}

export const ABYSS_MAP_PREFIX = "abyss-F";

export function abyssMapId(floor) {
  return `${ABYSS_MAP_PREFIX}${Math.max(1, Math.floor(Number(floor) || 1))}`;
}

// 从地图 id 解析层数（非深层 id 返回 0）。
export function abyssFloorFromId(mapId) {
  const match = /^abyss-F(\d+)$/.exec(String(mapId || ""));
  return match ? Number(match[1]) : 0;
}

// 0.10.2：F301+ 的 sting 跟脚红圈继续保留「必须走位」的辨识度，但把单次伤害从 70% 最大生命
// 降到 50%，并把预警从 1.2s 延到 1.8s。0.10.1 实测 F303/F307 地面死 18/15，占两层 64 死的 51.6%；
// 18 次 F303 地面死对应 37 次命中（48.6% 命中即死），说明 70% 上限在深层已经接近斩杀线。
// 只作用于 F301 起的 sting，不改 F203/F207 等旧层，也不动 logs/devour。
export const DEEP_STING_POLICY = { fromFloor: 301, capRatio: 0.5, telegraph: 1.8 };

export function campaignGrowth(clearedMaps) {
  const cleared = Math.max(0, Math.min(100, Math.floor(Number(clearedMaps) || 0)));
  if (cleared <= 10) return { level: 1 + cleared, exp: 0, nextExp: 100, mapsPerLevel: 1 };
  if (cleared <= 30) return { level: 11 + Math.floor((cleared - 10) / 2), exp: ((cleared - 10) % 2) * 50, nextExp: 100, mapsPerLevel: 2 };
  if (cleared <= 60)
    return { level: 21 + Math.floor((cleared - 30) / 3), exp: Math.floor((((cleared - 30) % 3) * 100) / 3), nextExp: 100, mapsPerLevel: 3 };
  return { level: 31 + Math.floor((cleared - 60) / 4), exp: ((cleared - 60) % 4) * 25, nextExp: 100, mapsPerLevel: 4 };
}

export function mapLayoutSignature(map) {
  return JSON.stringify({
    town: map.townRect,
    boss: [map.boss.x, map.boss.y],
    spawns: map.monsterSpawns,
    paths: map.paths,
    landmarks: map.landmarks.map(({ type, x, y }) => [type, x, y]),
    tacticalPoints: (map.tacticalPoints || []).map(({ kind, route, x, y, radius }) => [kind, route, x, y, radius]),
    site: map.siteStyle?.arena || "handcrafted"
  });
}

export function pathTurnCount(path) {
  const xPoints = Array.from({ length: path.length / 2 }, (_, index) => path[index * 2]);
  let previousDirection = 0;
  let turns = 0;
  for (let index = 1; index < xPoints.length; index += 1) {
    const delta = xPoints[index] - xPoints[index - 1];
    if (Math.abs(delta) < 20) continue;
    const direction = Math.sign(delta);
    if (previousDirection && direction !== previousDirection) turns += 1;
    previousDirection = direction;
  }
  return turns;
}
