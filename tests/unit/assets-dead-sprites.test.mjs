// 0.11.109：怪物/Boss 贴图可达性守卫。
//
// 背景：assets.js 的解析链只加载「地图怪物四动作帧 + 专属 Boss 动作帧/静态帧 +
// 通用首领的精英静态立绘」，普通怪不再读取 `monster-full-{名}.webp` 静态单帧；
// 旧物种的四帧与 236 张化石贴图因此永远不会被请求（2.23MB）。本用例按运行时同一组
// resolver 遍历主线 100 图 + 深层 330 层，收集真实可解析到的文件名：
// 1. 磁盘上所有 monster-full-* / boss-full-* 必须至少被一条路径解析到；
// 2. 运行时解析出的怪物/Boss 贴图必须都存在于磁盘（防删过头 404）；
// 3. 锁定本轮清理的化石贴图不再回来。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { MAPS, MAP_ORDER, buildAbyssMap } from "../../game/src/maps.js";
import { resolveMonsterSpriteName, resolveBossSprite, resolveBossUiPortrait } from "../../game/src/assets.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const ASSETS = path.join(ROOT, "game", "assets");
const ACTIONS = ["idle", "walk", "attack", "hit"];
const SPRITE_RE = /^(monster-full-|boss-full-).+\.webp$/;

const ASSET_FILES = new Set(fs.readdirSync(ASSETS).filter((name) => SPRITE_RE.test(name)));

function collectRuntimeSprites() {
  const used = new Set();
  const maps = [...MAP_ORDER.map((id) => MAPS[id]), ...Array.from({ length: 330 }, (_, index) => buildAbyssMap(index + 1))];
  for (const map of maps) {
    for (const type of map.monsterTypes || []) {
      for (const action of ACTIONS) {
        const name = resolveMonsterSpriteName(type.name, action, map);
        if (name) used.add(name);
      }
    }
    for (const action of ACTIONS) {
      const sprite = resolveBossSprite(map, action);
      if (!sprite) continue;
      used.add(sprite.path);
      used.add(sprite.fallbackPath || sprite.path);
    }
    used.add(resolveBossUiPortrait(map));
  }
  // 情报条无首领时的兜底头像（当前所有地图都有首领，保留以对齐解析层全部分支）。
  used.add("boss-liebei.webp");
  return used;
}

const RUNTIME_SPRITES = collectRuntimeSprites();

test("磁盘上的 monster-full/boss-full 贴图全部能被运行时解析到（无不可达化石图）", () => {
  const unreachable = [...ASSET_FILES].filter((name) => !RUNTIME_SPRITES.has(name)).sort();
  assert.deepEqual(unreachable, [], `存在 ${unreachable.length} 张运行时解析不到的死贴图：${unreachable.slice(0, 12).join(", ")}`);
});

test("运行时解析出的怪物/Boss 贴图文件全部存在于磁盘", () => {
  const referenced = [...RUNTIME_SPRITES].filter((name) => SPRITE_RE.test(name)).sort();
  const missing = referenced.filter((name) => !ASSET_FILES.has(name));
  assert.deepEqual(missing, [], `运行时需要的贴图缺失 ${missing.length} 张：${missing.slice(0, 12).join(", ")}`);
  assert.ok(referenced.length > 400, `可达贴图数量异常偏少：${referenced.length}`);
});

test("0.11.109 清理的 236 张化石贴图不再回来", () => {
  const fossils = [
    "boss-full-liebei.webp",
    "boss-full-liebei-attack.webp",
    "monster-full-冥河巨鳄-idle.webp",
    "monster-full-沙蚁群-attack.webp",
    "monster-full-骑士-idle.webp",
    "monster-full-潮汐幽灵-walk.webp",
    "monster-full-不灭战魂.webp"
  ];
  for (const name of fossils) assert.equal(ASSET_FILES.has(name), false, `${name} 仍在素材目录中`);
});
