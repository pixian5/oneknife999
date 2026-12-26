// 0.11.115：共享素材可达性守卫（怪物/Boss 动作帧由 assets-dead-sprites.test.mjs 单独覆盖）。
//
// 背景：0.11.109 按运行时解析链清掉 236 张不可达怪物/Boss 贴图后，共享素材仍留有化石：
// - abyss-bg-01/02：0.11.66 改为四带 abyss-bg-03~06 后不再被 resolveMapBackgroundName 返回；
// - prop-herbs / prop-goldpile：美术批次入库但 TACTICAL_PROP / LANDMARK_PROP 从未映射到实体；
// - ui-divider：0.10.38 起标题饰条改纯 CSS 渐变，运行时无人再引用。
// 本用例从「源码字面量 + 动态解析函数 + 配置表」重建全部可达共享素材：
// 1. 磁盘上每个非怪物/Boss 素材都必须可达（防再混入无人引用的图）；
// 2. 可达集合里的文件都必须存在于磁盘（防删过头或解析名写错导致 404）；
// 3. 锁定本轮清理的 5 张化石不再回来。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { MAPS, MAP_ORDER, buildAbyssMap } from "../../game/src/maps.js";
import {
  SKILL_FX,
  PASSIVE_FX,
  ULTIMATE_FX,
  TACTICAL_PROP,
  LANDMARK_PROP,
  resolveBossUiPortrait,
  resolveMapBackgroundName
} from "../../game/src/assets.js";
import { EQUIPMENT_SLOT_KEYS } from "../../game/src/config.js";
import { SHOP_GOODS } from "../../game/src/shop.js";
import mage from "../../game/src/classes/mage.js";
import taoist from "../../game/src/classes/taoist.js";
import warrior from "../../game/src/classes/warrior.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const ASSETS = path.join(ROOT, "game", "assets");
const SPRITE_RE = /^(monster-full-|boss-full-)/;
const PLAYER_ACTIONS = ["idle", "walk", "attack", "cast", "hit", "death", "lowhp", "run", "victory", "guard"];

function listFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFiles(full, out);
    else if (/\.(js|html|css|webmanifest)$/.test(entry.name)) out.push(full);
  }
  return out;
}

// 磁盘上的共享素材（排除怪物/Boss 四帧、预压缩侧车与本地抠图报告）。
const DISK_FILES = new Set(
  fs
    .readdirSync(ASSETS)
    .filter((name) => !/\.(br|gz)$/.test(name))
    .filter((name) => name !== "_cutout_report.json")
    .filter((name) => !SPRITE_RE.test(name))
);

function collectReachableAssets() {
  const used = new Set();
  // 1) 运行时代码/HTML/CSS/manifest 里直接写死的 assets/xxx.webp|png 文件名。
  const runtimeFiles = listFiles(path.join(ROOT, "game", "src")).concat([
    path.join(ROOT, "game", "index.html"),
    path.join(ROOT, "game", "game.css"),
    path.join(ROOT, "game", "manifest.webmanifest")
  ]);
  const corpus = runtimeFiles.map((file) => fs.readFileSync(file, "utf8")).join("\n");
  for (const match of corpus.matchAll(/assets\/([A-Za-z0-9_\-\u4e00-\u9fff]+\.(?:webp|png|jpg))/g)) used.add(match[1]);

  // 2) 底图：主线 100 图 + 深层 330 层都走 resolveMapBackgroundName；章节氛围图 chapter-01~10。
  // 0.11.370：手机档 -sm（640×360）与桌面档同源，两个变体都算「被引用」。
  for (const id of MAP_ORDER) {
    used.add(resolveMapBackgroundName(MAPS[id]));
    used.add(resolveMapBackgroundName(MAPS[id], { compact: true }));
  }
  for (let floor = 1; floor <= 330; floor += 1) {
    used.add(resolveMapBackgroundName(buildAbyssMap(floor)));
    // 0.11.372：深层底图与主线底图走同一个地面层，同样有 -sm 档。
    used.add(resolveMapBackgroundName(buildAbyssMap(floor), { compact: true }));
  }
  for (let chapter = 1; chapter <= 10; chapter += 1) {
    const name = `chapter-${String(chapter).padStart(2, "0")}`;
    used.add(`${name}.webp`);
    // 0.11.373：章节回退图同样画进地面层，手机端有 -sm 档。
    used.add(`${name}-sm.webp`);
  }

  // 3) 首领情报头像（boss-xxx.webp）。
  for (const id of MAP_ORDER) used.add(resolveBossUiPortrait(MAPS[id]));

  // 4) 技能/被动/一刀时刻特效与地图物件（assets.js 映射表即运行时全量来源）。
  for (const key of [...Object.values(SKILL_FX), ...Object.values(PASSIVE_FX), ULTIMATE_FX]) used.add(`fx-skill-${key}.webp`);
  for (const key of [...Object.values(TACTICAL_PROP), ...Object.values(LANDMARK_PROP)]) used.add(`${key}.webp`);

  // 5) 装备/背包图标：12 部位按 equipIconKey 合并左右手镯/戒指，另加材料/消耗品/货币三类。
  const equipKeys = EQUIPMENT_SLOT_KEYS.map((slot) =>
    slot === "braceletL" || slot === "braceletR" ? "bracelet" : slot === "ringL" || slot === "ringR" ? "ring" : slot
  );
  for (const key of new Set([...equipKeys, "material", "consumable", "currency"])) used.add(`equip-${key}.webp`);

  // 6) 杂货商商品图：material 映射为 ore，其余沿用商品 id。
  for (const good of SHOP_GOODS) used.add(`goods-${good.id === "material" ? "ore" : good.id}.webp`);

  // 7) 技能图标、头像立绘、全身立绘与动作帧：按三职业真实技能数量与动作枚举生成。
  for (const [classId, klass] of Object.entries({ warrior, mage, taoist })) {
    klass.skills.forEach((_, index) => used.add(`skill-${classId}-${index}.webp`));
    used.add(`player-${classId}.webp`);
    used.add(`player-full-${classId}.webp`);
    for (const action of PLAYER_ACTIONS) used.add(`player-full-${classId}-${action}.webp`);
  }
  return used;
}

const REACHABLE = collectReachableAssets();

test("磁盘上的共享素材全部能被运行时引用或解析到（无不可达化石图）", () => {
  const unreachable = [...DISK_FILES].filter((name) => !REACHABLE.has(name)).sort();
  assert.deepEqual(unreachable, [], `存在 ${unreachable.length} 张共享死素材：${unreachable.join(", ")}`);
});

test("运行时可达的共享素材文件全部存在于磁盘", () => {
  const missing = [...REACHABLE].filter((name) => !fs.existsSync(path.join(ASSETS, name))).sort();
  assert.deepEqual(missing, [], `运行时引用的共享素材缺失 ${missing.length} 张：${missing.join(", ")}`);
});

test("0.11.115 清理的 5 张共享化石素材不再回来", () => {
  const fossils = ["abyss-bg-01.webp", "abyss-bg-02.webp", "prop-herbs.webp", "prop-goldpile.webp", "ui-divider.webp"];
  for (const name of fossils) assert.equal(DISK_FILES.has(name), false, `${name} 仍在素材目录中`);
});
