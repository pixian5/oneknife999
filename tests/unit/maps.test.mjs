// 纯函数单元测试：地图数据契约与成长曲线。运行方式：npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import {
  MAPS,
  MAP_ORDER,
  CHAPTERS,
  MAP_DIFFICULTY_OVERRIDES,
  MAP_THREATS,
  mapThreatFor,
  EXCLUSIVE_ELITE_SLOTS,
  CHAPTER_ELITES,
  EXCLUSIVE_ELITE_AFFIXES,
  hexToRgba,
  mapDifficultyOverride,
  aggroRangeFor,
  campaignGrowth,
  mapsPerLevel,
  generatedLayout,
  mapLayoutSignature,
  buildAbyssMap,
  siteNodeDefinition,
  SITE_NODE_EFFECTS
} from "../../game/src/maps.js";
import { ELITE_AFFIXES, ELITE_MUTEX } from "../../game/src/elite.js";

const ALL_MAPS = MAP_ORDER.map((id) => MAPS[id]);

test("地图目录：100 张唯一地图，前 4 张为手工地图", () => {
  assert.equal(MAP_ORDER.length, 100);
  assert.equal(new Set(MAP_ORDER).size, 100);
  assert.deepEqual(MAP_ORDER.slice(0, 4), ["ash_outskirts", "pine_forest", "black_rock_mine", "red_sand_desert"]);
  for (const id of MAP_ORDER) assert.ok(MAPS[id], `缺少地图数据：${id}`);
});

test("每张地图都有出口链、首领与剧情字段", () => {
  ALL_MAPS.forEach((map, index) => {
    assert.ok(map.exits.length >= 1, `${map.id} 缺少出口`);
    assert.ok(map.boss && map.boss.name && map.boss.hp > 0, `${map.id} 首领数据不完整`);
    assert.ok([2, 3].includes(map.boss.phases), `${map.id} 首领阶段数异常：${map.boss.phases}`);
    assert.ok(map.monsterSpawns.length >= 12, `${map.id} 刷怪点过少：${map.monsterSpawns.length}`);
    assert.equal(map.stageNumber, index + 1, `${map.id} 关卡序号不一致`);
    assert.ok(map.story?.chapterTitle && map.story?.objective && map.story?.dialogue, `${map.id} 剧情字段缺失`);
    assert.ok(map.landmarks.length > 0, `${map.id} 缺少地标`);
  });
});

test("每张地图固定三个战术节点：篝火、秘藏补给箱、场景节点", () => {
  ALL_MAPS.forEach((map) => {
    const kinds = map.tacticalPoints.map((point) => point.kind).sort();
    assert.deepEqual(kinds, ["resource", "rest", "site"], `${map.id} 战术节点异常`);
    for (const point of map.tacticalPoints) {
      assert.ok(point.radius > 0 && Number.isFinite(point.x) && Number.isFinite(point.y), `${map.id} 节点坐标异常`);
    }
  });
});

test("章节结构：十章、每章 10 图，章末地图战区更大", () => {
  assert.equal(CHAPTERS.length, 10);
  ALL_MAPS.forEach((map, index) => {
    const expectedChapter = Math.floor(index / 10) + 1;
    assert.equal(map.chapter, expectedChapter, `${map.id} 章节归属错误`);
  });
  const chapterEnd = MAPS.stage_010;
  const standard = MAPS.stage_009;
  assert.ok(chapterEnd.specialRect.w >= 620 && chapterEnd.specialRect.h >= 520, "章末战区未扩大");
  assert.ok(standard.specialRect.w <= 520 + 1, "普通地图战区不应等同于章末战区");
});

test("成长曲线：分段升级与文档基线一致（100 图 Lv.41）", () => {
  assert.equal(campaignGrowth(0).level, 1);
  assert.equal(campaignGrowth(10).level, 11);
  assert.equal(campaignGrowth(30).level, 21);
  assert.equal(campaignGrowth(60).level, 31);
  assert.equal(campaignGrowth(100).level, 41);
  assert.equal(mapsPerLevel(10), 1);
  assert.equal(mapsPerLevel(11), 2);
  assert.equal(mapsPerLevel(31), 3);
  assert.equal(mapsPerLevel(61), 4);
});

test("地图生成确定性：同关卡重复生成得到一致布局与签名", () => {
  const first = generatedLayout(50, CHAPTERS[4]);
  const second = generatedLayout(50, CHAPTERS[4]);
  assert.deepEqual(first, second);
  assert.equal(MAPS.stage_005.boss.x, 1976);
  assert.equal(MAPS.stage_005.boss.y, 833);
  assert.equal(mapLayoutSignature(MAPS.stage_050), mapLayoutSignature(MAPS.stage_050));
});

test("场景节点按十种场所母题轮转", () => {
  const effects = new Set();
  for (let stage = 1; stage <= 100; stage += 1) effects.add(siteNodeDefinition(stage).effect);
  assert.equal(effects.size, SITE_NODE_EFFECTS.length);
  assert.equal(effects.size, 10);
});

test("数值衔接：第 5 关怪物与装备不低于第 4 关水平（关4→5 无断崖）", () => {
  const fourth = MAPS.red_sand_desert;
  const fifth = MAPS.stage_005;
  const mobAttacks = (map) => map.monsterTypes.map((type) => type.attack);
  const mobHps = (map) => map.monsterTypes.map((type) => type.hp);
  const bestPower = (map, slot) => Math.max(0, ...map.drops.filter((drop) => drop.slot === slot).map((drop) => drop.power));
  // 第 5 关怪攻区间应覆盖第 4 关区间（衔接而非跌落），Boss 攻击不下降。
  assert.ok(Math.min(...mobAttacks(fifth)) <= Math.max(...mobAttacks(fourth)), "第 5 关最低怪攻应与第 4 关最高值衔接");
  assert.ok(Math.max(...mobAttacks(fifth)) >= Math.max(...mobAttacks(fourth)) - 2, "第 5 关最高怪攻不应明显低于第 4 关");
  assert.ok(Math.min(...mobHps(fifth)) >= Math.min(...mobHps(fourth)) - 6, "第 5 关怪血不应低于第 4 关");
  assert.ok(fifth.boss.attack >= fourth.boss.attack - 2 && fifth.boss.hp >= fourth.boss.hp, "第 5 关 Boss 数值应与第 4 关衔接");
  // 装备 power 不再倒退：第 5 关掉落不低于第 4 关（容差 4）。
  for (const slot of ["weapon", "neck", "boots"])
    assert.ok(
      bestPower(fifth, slot) >= bestPower(fourth, slot) - 4,
      `第 5 关 ${slot} power 不应倒退：${bestPower(fifth, slot)} vs ${bestPower(fourth, slot)}`
    );
  // 第 100 关峰值与旧曲线设计值一致（怪攻 123 / Boss 血 9480 / 武器 210）。
  const hundredth = MAPS.stage_100;
  assert.equal(Math.max(...mobAttacks(hundredth)), 123);
  assert.equal(hundredth.boss.hp, 9480);
  assert.equal(bestPower(hundredth, "weapon"), 210);
});

test("分段计数：encounterBands 声明与实际刷怪营位一致（生成图）", () => {
  for (const map of ALL_MAPS.slice(4)) {
    assert.ok(map.encounterBands.length >= 3, `${map.id} 分段缺失`);
    for (const band of map.encounterBands) {
      const actual = map.monsterSpawns.filter(
        ([, , , route, progress]) => route === band.route && progress >= band.from && progress <= band.to
      ).length;
      assert.equal(actual, band.count, `${map.id}/${band.id} 声明 ${band.count} 只、实际 ${actual} 只`);
      assert.ok(band.count >= 1, `${map.id}/${band.id} 分段为空`);
    }
  }
  // 手工图 spawn 无 progress 元组，只校验分段计数总和等于刷怪数。
  for (const map of ALL_MAPS.slice(0, 4)) {
    const total = map.encounterBands.reduce((sum, band) => sum + band.count, 0);
    assert.equal(total, map.monsterSpawns.length, `${map.id} 手工图分段计数与刷怪数不一致`);
  }
});

test("生成怪命名不重复拼接章节前缀", () => {
  for (const map of ALL_MAPS.slice(4)) {
    const short = CHAPTERS[map.chapter - 1].short;
    for (const type of map.monsterTypes)
      assert.ok(!type.name.slice(short.length).startsWith(short), `${map.id} 怪物名前缀重复：${type.name}`);
  }
});

// ============ 0.4.2 地图几何属性测试：把 e2e catalog 的空间约束下沉到单测 ============
// 这些约束此前只在百图 e2e 里检查（每关一次、约 30 分钟一轮）；单测在 import 时
// 全量生成 100 图，任何生成器改动破坏空间契约都会在 npm run verify 阶段立刻暴露。

test("空间约束：战术节点互不重叠、避开首领战区与刷怪点", () => {
  for (const map of ALL_MAPS) {
    const points = map.tacticalPoints || [];
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1)
        assert.ok(
          distance(points[i], points[j]) >= points[i].radius + points[j].radius + 18,
          `${map.id} 节点重叠：${points[i].kind}/${points[j].kind}`
        );
      const boss = map.boss;
      assert.ok(distance(points[i], boss) >= points[i].radius + boss.radius + 100, `${map.id} 节点过近首领：${points[i].kind}`);
      for (const [x, y] of map.monsterSpawns)
        assert.ok(distance(points[i], { x, y }) >= points[i].radius + 82, `${map.id} 节点过近刷怪点：${points[i].kind}`);
      const rect = map.specialRect;
      if (rect) {
        const outside =
          points[i].x < rect.x - 78 ||
          points[i].x > rect.x + rect.w + 78 ||
          points[i].y < rect.y - 78 ||
          points[i].y > rect.y + rect.h + 78;
        assert.ok(outside, `${map.id} 节点落入首领战区：${points[i].kind}`);
      }
    }
  }
});

test("空间约束：普通怪刷新点不侵入首领战区（生成图）", () => {
  for (const map of ALL_MAPS.slice(4)) {
    const rect = map.specialRect;
    if (!rect) continue;
    for (const [x, y] of map.monsterSpawns) {
      const inside = x >= rect.x - 30 && x <= rect.x + rect.w + 30 && y >= rect.y - 30 && y <= rect.y + rect.h + 30;
      assert.ok(!inside, `${map.id} 刷怪点侵入战区：${Math.round(x)},${Math.round(y)}`);
    }
  }
});

test("构图签名：100 张地图实际构图互不重复", () => {
  const signatures = ALL_MAPS.map((map) => mapLayoutSignature(map));
  assert.equal(new Set(signatures).size, 100);
});

test("路线契约：主路 ≥ 8 营位，支路图 ≥ 4 支路守卫，支路锚定补给箱", () => {
  for (const map of ALL_MAPS) {
    const routes = map.monsterSpawns.reduce((counts, spawn) => {
      counts[spawn[3] || "main"] = (counts[spawn[3] || "main"] || 0) + 1;
      return counts;
    }, {});
    assert.ok((routes.main || 0) >= 8, `${map.id} 主路营位不足：${JSON.stringify(routes)}`);
    const road = map.siteStyle?.road;
    if (road === "fork" || road === "radial") {
      assert.ok((routes.branch || 0) >= 4, `${map.id} 支路守卫不足：${JSON.stringify(routes)}`);
      const branchCache = map.tacticalPoints.find((point) => point.kind === "resource" && point.route === "branch");
      assert.ok(branchCache, `${map.id} 支路图缺支路补给箱`);
    }
  }
});

test("生成器鲁棒性：101–110 关（未来关号）也能生成合法布局", () => {
  for (let stage = 101; stage <= 110; stage += 1) {
    const chapter = CHAPTERS[Math.floor((stage - 1) / 10) % 10];
    const layout = generatedLayout(stage, chapter);
    assert.ok(layout.monsterSpawns.length >= 12, `stage ${stage} 营位异常`);
    assert.ok(layout.tacticalPoints.length === 3, `stage ${stage} 节点异常`);
  }
});

// 0.7.7：关卡局部难度修正（MAP_DIFFICULTY_OVERRIDES）只登记实测出现死亡峰值的关卡。
// 这里锁住三件事：登记值合法、只作用登记关卡、确实把该关压到相邻关之下。
test("关卡局部难度修正：只作用于登记过的关卡，且不误伤相邻关", () => {
  const keys = Object.keys(MAP_DIFFICULTY_OVERRIDES).map(Number);
  assert.ok(keys.length > 0, "至少登记一个修正关卡");
  for (const stage of keys) {
    const override = MAP_DIFFICULTY_OVERRIDES[stage];
    assert.ok(Number.isInteger(stage) && stage >= 5 && stage <= 100, `修正关号 ${stage} 越界`);
    assert.ok(String(override.reason || "").length > 0, `第 ${stage} 关必须写明登记理由`);
    // 两个系数正交：可以只登记其中一个，但登记了就必须落在合理区间。
    // 0.11.1：pressure=true 是主动加压（>1），其余削峰仍必须 <1；两类都要落在安全区间。
    assert.ok(
      override.attackMult === undefined ||
        (override.pressure ? override.attackMult > 1 && override.attackMult <= 1.5 : override.attackMult > 0.8 && override.attackMult < 1),
      `第 ${stage} 关 attackMult 区间不合法`
    );
    assert.ok(
      override.hazardMult === undefined || (override.hazardMult > 0.5 && override.hazardMult < 1),
      `第 ${stage} 关 hazardMult 应落在 (0.5, 1)`
    );
    const map = MAPS[`stage_${String(stage).padStart(3, "0")}`];
    assert.equal(map.difficulty.attackMult, override.attackMult ?? 1, `第 ${stage} 关 attackMult 应生效`);
    assert.equal(map.difficulty.hazardMult, override.hazardMult ?? 1, `第 ${stage} 关 hazardMult 应生效`);
  }
  // 未登记的关卡一律 1.0，避免「顺手把整条曲线压低」；前 4 张手工图不参与生成曲线，无该字段。
  for (const map of ALL_MAPS.filter((item) => item.difficulty)) {
    if (keys.includes(map.stageNumber)) continue;
    assert.equal(map.difficulty.attackMult, 1, `${map.id} 的 attackMult 不应被修正`);
    assert.equal(map.difficulty.hazardMult, 1, `${map.id} 的 hazardMult 不应被修正`);
  }
  for (const map of ALL_MAPS.filter((item) => item.stageNumber <= 4)) {
    assert.equal(map.difficulty, undefined, `${map.id} 为手工地图，不应带生成曲线修正`);
  }
  // 第 30 关修正后，其最强普通怪与首领的输出应低于相邻的第 31 关（否则修正没有意义）。
  const maxAttack = (map) => Math.max(...map.monsterTypes.map((type) => type.attack));
  assert.ok(maxAttack(MAPS.stage_030) < maxAttack(MAPS.stage_031), "第 30 关最强普通怪应低于第 31 关");
  assert.ok(MAPS.stage_030.boss.attack < MAPS.stage_031.boss.attack, "第 30 关首领攻击应低于第 31 关");
  // 第 75 关只降危险区：本体输出必须与第 74 / 76 关同曲线（不能被 attackMult 牵连）。
  assert.equal(MAPS.stage_075.difficulty.attackMult, 1, "第 75 关不应改本体输出");
  assert.ok(MAPS.stage_075.difficulty.hazardMult < 1, "第 75 关应降低危险区伤害");
  // 0.8.20：第 41 关（烬火章入口峰）登记 attackMult 后，输出必须低于相邻的第 42 关。
  assert.ok(maxAttack(MAPS.stage_041) < maxAttack(MAPS.stage_042), "第 41 关最强普通怪应低于第 42 关");
  assert.ok(MAPS.stage_041.boss.attack < MAPS.stage_042.boss.attack, "第 41 关首领攻击应低于第 42 关");
  assert.equal(mapDifficultyOverride(40), null, "相邻关不应被修正");
  // 0.8.34：42-50 起整段烬火章登记 aggroMult（方案②入场压力修复），42 不再是"未登记相邻关"。
  assert.ok(mapDifficultyOverride(42)?.aggroMult < 1, "第 42 关起应有仇恨半径修正");
  assert.equal(mapDifficultyOverride(51), null, "烬火章之后的相邻关不应被修正");
  assert.equal(mapDifficultyOverride(29), null, "相邻关不应被修正");
  assert.equal(mapDifficultyOverride(31), null, "相邻关不应被修正");
  // 0.11.1：第 8 关是唯一主动加压关；第 7/9 关必须保持 1.0，不能误伤邻关。
  assert.equal(mapDifficultyOverride(8)?.attackMult, 1.3, "第 8 关应 ×1.3");
  assert.equal(mapDifficultyOverride(8)?.pressure, true, "第 8 关应标记为主动加压");
  // 0.11.4：第 8 关禁门力场只在 >200px 时把对 Boss 伤害降到 55%，且必须透传到实体配置。
  assert.deepEqual(mapDifficultyOverride(8)?.rangeWard, { maxDistance: 200, damageMult: 0.55 }, "第 8 关应登记禁门力场");
  assert.deepEqual(MAPS.stage_008.boss.rangeWard, { maxDistance: 200, damageMult: 0.55 }, "第 8 关 Boss 应带禁门力场");
  assert.deepEqual(MAPS.stage_008.difficulty.rangeWard, { maxDistance: 200, damageMult: 0.55 }, "第 8 关难度应记录禁门力场");
  assert.equal(MAPS.stage_007.boss.rangeWard, null, "第 7 关不应带禁门力场");
  assert.equal(MAPS.stage_009.boss.rangeWard, null, "第 9 关不应带禁门力场");
  // 0.11.6：法师零死——第 5–10 关仇恨 190→228，覆盖法师 220 射程；
  // 只动仇恨，攻击倍率仍为 1，第 8 关的 1.3 与禁门力场不能被覆盖。
  for (let stage = 5; stage <= 10; stage += 1) {
    assert.equal(mapDifficultyOverride(stage)?.aggroMult, 1.2, `第 ${stage} 关应登记 aggroMult 1.2`);
    assert.equal(MAPS[`stage_${String(stage).padStart(3, "0")}`].difficulty.aggroMult, 1.2, `第 ${stage} 关地图应透传 aggroMult`);
  }
  assert.equal(mapDifficultyOverride(4), null, "第 4 关不应被仇恨加压");
  assert.equal(mapDifficultyOverride(11), null, "第 11 关不应被仇恨加压");
  assert.equal(MAPS.stage_007.difficulty.attackMult, 1, "第 7 关攻击倍率应保持 1.0");
  assert.equal(MAPS.stage_009.difficulty.attackMult, 1, "第 9 关攻击倍率应保持 1.0");
  assert.equal(MAPS.stage_008.difficulty.aggroMult, 1.2, "第 8 关仇恨倍率应与 5–10 关一致");
  assert.equal(MAPS.stage_008.difficulty.attackMult, 1.3, "第 8 关攻击加压不能被仇恨合并覆盖");
  assert.ok(maxAttack(MAPS.stage_008) > maxAttack(MAPS.stage_009), "第 8 关加压后最强普通怪应高于第 9 关");
  assert.equal(mapDifficultyOverride(74), null, "相邻关不应被修正");
  assert.equal(mapDifficultyOverride(76), null, "相邻关不应被修正");
});

test("0.8.11：hexToRgba 只转换合法 #rrggbb，其余原样返回", () => {
  assert.equal(hexToRgba("#324b3c", 0.45), "rgba(50, 75, 60, 0.45)");
  assert.equal(hexToRgba("#000000", 1), "rgba(0, 0, 0, 1)");
  assert.equal(hexToRgba("  #ffffff ", 0.5), "rgba(255, 255, 255, 0.5)");
  // 非法输入不能静默变成黑块，原值透传更安全。
  assert.equal(hexToRgba("rgba(34, 64, 65, .42)", 0.45), "rgba(34, 64, 65, .42)");
  assert.equal(hexToRgba("#12345", 0.45), "#12345");
  assert.equal(hexToRgba("#gggggg", 0.45), "#gggggg");
});

test("0.8.11：100 张地图的首领战区填充必须是半透明，避免整块实色盖住底图", () => {
  // 4 张手工地图本来就写 rgba；96 张生成地图此前用章节实色 #xxxxxx，截图里像调试色块。
  ALL_MAPS.forEach((map) => {
    const fill = map.palette.special;
    assert.ok(/^rgba\(/.test(fill), `${map.id} 战区填充不是 rgba：${fill}`);
    const alpha = Number(String(fill).split(",")[3]?.replace(")", "").trim());
    assert.ok(alpha > 0 && alpha < 1, `${map.id} 战区透明度异常：${fill}`);
  });
  // 地标装饰仍保留章节实色（半透明会让地标几乎看不见）。
  for (const chapter of CHAPTERS) assert.match(chapter.special, /^#[0-9a-f]{6}$/i);
});

test("aggroRangeFor：烬火章仇恨半径 190→120，未登记关卡保持 190", () => {
  assert.equal(aggroRangeFor(mapDifficultyOverride(41)), 120, "第 41 关应按 aggroMult 0.63 缩到 120");
  assert.equal(aggroRangeFor(mapDifficultyOverride(5)), 228, "第 5 关应按 aggroMult 1.2 扩到 228");
  assert.equal(aggroRangeFor(mapDifficultyOverride(10)), 228, "第 10 关应按 aggroMult 1.2 扩到 228");
  assert.equal(aggroRangeFor(undefined), 190, "未登记关卡保持基准 190");
  assert.equal(aggroRangeFor({ aggroMult: 1 }), 190);
});

test("0.8.79：生成图阵容 4~6 种、相邻重叠 ≤50%、同章至少 5 种组合", () => {
  const stageId = (stage) => `stage_${String(stage).padStart(3, "0")}`;
  for (let chapter = 0; chapter < 10; chapter += 1) {
    const first = chapter === 0 ? 5 : chapter * 10 + 1;
    const last = (chapter + 1) * 10;
    const rosters = [];
    for (let stage = first; stage <= last; stage += 1) {
      const map = MAPS[stageId(stage)];
      const roster = map.monsterRoster;
      assert.ok(Array.isArray(roster), `${map.id} 缺少 monsterRoster`);
      assert.ok(roster.length >= 4 && roster.length <= 6, `${map.id} 阵容应为 4~6 种，实际 ${roster.length}`);
      assert.equal(new Set(roster).size, roster.length, `${map.id} 阵容有重复类型`);
      const used = new Set(map.monsterSpawns.map(([, , tier]) => roster[tier % roster.length]));
      assert.equal(used.size, roster.length, `${map.id} 有阵容物种未实际出场`);
      if (rosters.length) {
        const previous = rosters[rosters.length - 1];
        const overlap = roster.filter((index) => previous.includes(index)).length;
        const limit = Math.floor(Math.min(roster.length, previous.length) / 2);
        assert.ok(overlap <= limit, `${map.id} 与上一图重叠 ${overlap} 超过一半（上限 ${limit}）`);
      }
      rosters.push(roster);
    }
    assert.ok(new Set(rosters.map((roster) => roster.join(","))).size >= 5, `第 ${chapter + 1} 章阵容组合少于 5 种`);
  }
});

test("0.8.79：每张生成图带威胁标签，且同章每两张图轮换", () => {
  for (let stage = 5; stage <= 100; stage += 1) {
    const map = MAPS[`stage_${String(stage).padStart(3, "0")}`];
    assert.ok(map.threat, `${map.id} 缺少 threat`);
    assert.ok(
      MAP_THREATS.some((threat) => threat.id === map.threat.id),
      `${map.id} threat id 不在池内`
    );
    assert.equal(map.threat, mapThreatFor(stage), `${map.id} threat 与 mapThreatFor 不一致`);
  }
  const chapterTwo = Array.from({ length: 5 }, (_, pair) => MAPS[`stage_${String(11 + pair * 2).padStart(3, "0")}`].threat.id);
  assert.ok(new Set(chapterTwo).size >= 3, "同一章前五组威胁没有轮换");
});

test("0.8.80：每章 3 张图有专属精英，名称唯一、词缀合法且不互斥", () => {
  const owned = ALL_MAPS.filter((map) => map.exclusiveElite);
  assert.equal(owned.length, 30, "应有 10 章 × 3 张专属精英图");
  const names = new Set();
  for (const map of owned) {
    const stage = Number(map.id.slice(6));
    assert.ok(EXCLUSIVE_ELITE_SLOTS.includes((stage - 1) % 10), `${map.id} 不在专属精英槽位`);
    const elite = map.exclusiveElite;
    assert.ok(CHAPTER_ELITES.flat().includes(elite.name), `${map.id} 专属名不在章节表`);
    assert.equal(names.has(elite.name), false, `${map.id} 专属名重复：${elite.name}`);
    names.add(elite.name);
    assert.equal(elite.affixes.length, 2, `${map.id} 专属精英应有两条词缀`);
    for (const id of elite.affixes) {
      assert.ok(ELITE_AFFIXES[id], `${map.id} 非法词缀 ${id}`);
      assert.ok(!ELITE_MUTEX.some(([a, b]) => a === id && elite.affixes.includes(b)), `${map.id} 词缀互斥 ${id}`);
    }
    assert.ok(Number.isInteger(elite.spawnIndex), `${map.id} spawnIndex 非整数`);
    assert.ok(elite.spawnIndex >= 0 && elite.spawnIndex < map.monsterSpawns.length, `${map.id} spawnIndex 越界`);
    assert.equal(EXCLUSIVE_ELITE_AFFIXES.flat(2).includes(elite.affixes[0]), true, `${map.id} 词缀不在章节配置`);
  }
  assert.equal(new Set(owned.map((map) => map.chapter)).size, 10, "十章都应覆盖专属精英");
  const without = ALL_MAPS.filter((map) => !map.exclusiveElite);
  assert.equal(without.length, 70, "其余 70 张不应有专属精英");
  for (const map of without) {
    const stage = Number(map.id.slice(6));
    assert.equal(EXCLUSIVE_ELITE_SLOTS.includes((stage - 1) % 10), false, `${map.id} 空专属图落在专属槽位`);
  }
});

test("buildAbyssMap：F90 回响采用 clear-first，其他整十层保持 legacy", () => {
  assert.equal(buildAbyssMap(90).echoVictoryRule, "clear-first");
  assert.equal(buildAbyssMap(80).echoVictoryRule, "legacy");
  assert.equal(buildAbyssMap(91).echoVictoryRule, "legacy");
  assert.equal(buildAbyssMap(120).echoVictoryRule, "legacy", "F120 不使用 F90 的 clear-first，普通怪降档后按 legacy 通关");
});
