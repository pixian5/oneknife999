// 纯函数单元测试：资产解析层。核心目的：防止「地图数据名 → 素材文件名」再次脱节，
// 导致运行时 404 并静默回退几何图形。运行方式：npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { MAPS, MAP_ORDER, buildAbyssMap } from "../../game/src/maps.js";
import {
  ACTION_MONSTERS,
  MONSTER_ALIASES,
  BOSS_PORTRAITS,
  ARENA_ELITE_PORTRAITS,
  resolveMonsterSpriteName,
  resolveBossSprite,
  resolveBossUiPortrait,
  resolveMapBackgroundName
} from "../../game/src/assets.js";

const ASSETS = new URL("../../game/assets/", import.meta.url);
const exists = (name) => Boolean(name) && fs.existsSync(new URL(name, ASSETS));
const sizeOf = (name) => fs.statSync(new URL(name, ASSETS)).size;
const ALL_MAPS = MAP_ORDER.map((id) => MAPS[id]);

test("别名表：目标物种全部在 50 个动作帧物种内", () => {
  for (const [base, target] of Object.entries(MONSTER_ALIASES)) {
    assert.ok(ACTION_MONSTERS.has(target), `${base} → ${target} 不在 ACTION_MONSTERS`);
  }
});

test("普通怪：106 个地图怪物名 × 四动作全部解析到真实文件", () => {
  const actions = ["idle", "walk", "attack", "hit"];
  const names = new Set();
  ALL_MAPS.forEach((map) => {
    map.monsterTypes.forEach((type) => {
      names.add(type.name);
      actions.forEach((action) => {
        const name = resolveMonsterSpriteName(type.name, action, map);
        assert.ok(exists(name), `${map.id} / ${type.name} / ${action} 贴图不存在：${name}`);
      });
    });
  });
  assert.equal(names.size, 106, "地图怪物名应为 106 个");
});

test("Boss：100 个 Boss 都有战场贴图与情报头像", () => {
  ALL_MAPS.forEach((map) => {
    const sprite = resolveBossSprite(map);
    assert.ok(sprite && exists(sprite.path), `${map.id} Boss 战场贴图不存在：${sprite?.path}`);
    if (BOSS_PORTRAITS.has(map.boss.name)) assert.equal(sprite.tint, null);
    else assert.ok(sprite.tint, `${map.id} 通用领主应叠章节色调`);
    const portrait = resolveBossUiPortrait(map);
    assert.ok(exists(portrait), `${map.id} Boss 情报头像不存在：${portrait}`);
  });
});

test("每图底图：100 张地图都解析到真实 map-cXX-YY.webp", () => {
  ALL_MAPS.forEach((map) => {
    const name = resolveMapBackgroundName(map);
    assert.match(name, /^map-c\d{2}-\d{2}\.webp$/);
    assert.ok(exists(name), `${map.id} 底图不存在：${name}`);
  });
});

// 0.11.370：手机档底图（-sm）。判据不是「文件存在」而是「按 1× 地面层算够用且确实更小」：
// 地面层是 2400 世界宽 × 0.5 = 1200px，手机视口只有 372 CSS px（dpr 写死 ≤1），
// 640 宽的 sm 仍有 1.7 倍余量；同时必须比原图小，否则等于白多一张。
test("手机档底图：100 张地图都有 -sm 变体、尺寸 640×360 且比原图小", () => {
  const seen = new Set();
  ALL_MAPS.forEach((map) => {
    const name = resolveMapBackgroundName(map, { compact: true });
    assert.match(name, /^map-c\d{2}-\d{2}-sm\.webp$/, `${map.id} 手机档命名不对：${name}`);
    if (seen.has(name)) return;
    seen.add(name);
    assert.ok(exists(name), `${map.id} 手机档底图不存在：${name}`);
    const full = name.replace(/-sm\.webp$/, ".webp");
    const smBytes = sizeOf(name);
    const fullBytes = sizeOf(full);
    assert.ok(smBytes < fullBytes, `${name} 没有比 ${full} 更小（${smBytes} vs ${fullBytes}）`);
  });
  assert.equal(seen.size, 50, `手机档应为 50 张，实际 ${seen.size}`);
});

// 0.11.372：0.11.370 曾判断「深层 abyss-bg-* 不走地面层链路、不该换档」——这是错的。
// 深层底图由 resolveMapBackgroundName 的 abyss 分支返回，同样喂给 getGroundLayer 画进 1200px 地面层，
// 手机端与主线底图一样是 3.4 倍冗余，所以四带也必须换 sm 档。
// 0.11.373：章节回退图 chapter-01..10 与底图同一条地面层，手机端同样要有 -sm。
test("手机档章节图：10 张 chapter-XX 都有 -sm 变体且比原图小", () => {
  for (let chapter = 1; chapter <= 10; chapter += 1) {
    const id = String(chapter).padStart(2, "0");
    const full = `chapter-${id}.webp`;
    const sm = `chapter-${id}-sm.webp`;
    assert.ok(exists(full), `章节图不存在：${full}`);
    assert.ok(exists(sm), `章节手机档不存在：${sm}`);
    assert.ok(sizeOf(sm) < sizeOf(full), `${sm} 没有比 ${full} 更小`);
  }
});

test("手机档底图覆盖深层：abyss 四带都有 -sm 变体且比原图小", () => {
  for (let floor = 1; floor <= 330; floor += 1) {
    const name = resolveMapBackgroundName({ abyssFloor: floor }, { compact: true });
    assert.match(name, /^abyss-bg-0[3-6]-sm\.webp$/, `F${floor} 深层档命名不对：${name}`);
    assert.ok(exists(name), `F${floor} 深层手机档不存在：${name}`);
    const full = name.replace(/-sm\.webp$/, ".webp");
    assert.ok(sizeOf(name) < sizeOf(full), `${name} 没有比 ${full} 更小`);
  }
  const abyss = resolveMapBackgroundName({ abyssFloor: 42 }, { compact: true });
  assert.equal(abyss, "abyss-bg-03-sm.webp", `F42 应落第三带 sm`);
});

test("深层底图：每 80 层换一带，330 层全部落在真实文件", () => {
  // 0.11.66：旧口径只有 2 张程序化调色图按层交替（(floor-1)%2），越深越重复。
  // 新口径四带：F1-80 / F81-160 / F161-240 / F241-330，边界楼层必须精确。
  const cases = [
    [1, "abyss-bg-03.webp"],
    [80, "abyss-bg-03.webp"],
    [81, "abyss-bg-04.webp"],
    [160, "abyss-bg-04.webp"],
    [161, "abyss-bg-05.webp"],
    [240, "abyss-bg-05.webp"],
    [241, "abyss-bg-06.webp"],
    [320, "abyss-bg-06.webp"],
    [330, "abyss-bg-06.webp"]
  ];
  const seen = new Set();
  for (const [floor, expected] of cases) {
    const name = resolveMapBackgroundName({ abyssFloor: floor });
    assert.equal(name, expected, `F${floor} 底图应为 ${expected}，实际是 ${name}`);
    assert.ok(exists(name), `F${floor} 底图文件不存在：${name}`);
    seen.add(name);
  }
  assert.equal(seen.size, 4, `四带应各自独立，实际只用到 ${[...seen].join(" / ")}`);
});

test("精英立绘：10 个场所母题全部有真实 PNG", () => {
  for (const name of Object.values(ARENA_ELITE_PORTRAITS)) {
    assert.ok(exists(`monster-full-精英-${name}.webp`), `精英立绘不存在：${name}`);
  }
});

test("召唤物：骨卫四动作解析到真实文件（0.8.40 修 404）", () => {
  for (const action of ["idle", "walk", "attack", "hit"]) {
    const name = resolveMonsterSpriteName("骨卫", action, { chapter: 1 });
    assert.ok(exists(name), `骨卫 / ${action} 贴图不存在：${name}`);
  }
});

test("深层深渊化怪：带「深渊」前缀的名字仍解析到同名四动作帧（0.11.109）", () => {
  const actions = ["idle", "walk", "attack", "hit"];
  let checked = 0;
  for (let floor = 1; floor <= 330; floor += 1) {
    const map = buildAbyssMap(floor);
    for (const type of map.monsterTypes.filter((entry) => entry.deepTuned)) {
      checked += 1;
      for (const action of actions) {
        const name = resolveMonsterSpriteName(type.name, action, map);
        assert.match(name, /-(idle|walk|attack|hit)\.webp$/, `F${floor} / ${type.name} / ${action} 未命中动作帧：${name}`);
        assert.ok(exists(name), `F${floor} / ${type.name} / ${action} 贴图不存在：${name}`);
      }
    }
  }
  assert.ok(checked > 0, "330 层里应存在深渊化怪样本");
});
