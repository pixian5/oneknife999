// 0.11.91 守卫：别再让首领共用一个介绍。
// 背景：浅层只有 14 个章节首领有专属文案，其余 86 个「XX领主」全部回退成「当前区域的首领。」，
// 深层首领是动态拼出的「<章首领>回响」，一个都查不到表。这里把三条契约钉死：
// ① 100 张图的每个首领都必须有独立、互不重复的介绍；② BOSS_ZONE_FLAVOR 的键必须与缺失集合精确相等
// （首领改名/新增会立刻变红，而不是悄悄回退）；③ 深层回响也要有带本体名的介绍。
import test from "node:test";
import assert from "node:assert/strict";
import { MAPS, MAP_ORDER, buildAbyssMap } from "../../game/src/maps.js";
import { MONSTER_FLAVOR, BOSS_ZONE_FLAVOR, monsterProfile } from "../../game/src/monster-data.js";

const DEFAULT_INTRO = "当前区域的首领。";
const bossName = (map) => (typeof map.boss === "string" ? map.boss : map.boss.name);

test("首领介绍：100 张图逐条独立，不允许回退默认句", () => {
  const seen = new Map();
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    const name = bossName(map);
    const { intro } = monsterProfile({ name, boss: true }, map);
    assert.notEqual(intro, DEFAULT_INTRO, `${name}（${id}）回退成了默认介绍`);
    assert.ok(intro.trim().length >= 12, `${name} 的介绍太短：${intro}`);
    assert.ok(intro.length <= 60, `${name} 的介绍过长（tooltip 只折两行）：${intro.length}`);
    assert.equal(seen.has(intro), false, `${name} 与 ${seen.get(intro)} 用了同一句介绍：${intro}`);
    seen.set(intro, name);
  }
  assert.equal(MAP_ORDER.length, 100);
  assert.equal(seen.size, 100, "100 张图必须有 100 条不同介绍");
});

test("BOSS_ZONE_FLAVOR 的键必须精确等于「缺少专属文案的首领」集合", () => {
  const missing = MAP_ORDER.map((id) => bossName(MAPS[id])).filter((name) => !Object.prototype.hasOwnProperty.call(MONSTER_FLAVOR, name));
  assert.deepEqual(
    Object.keys(BOSS_ZONE_FLAVOR).sort(),
    missing.sort(),
    "首领改名或新增后，BOSS_ZONE_FLAVOR 的键必须同步，否则又会静默回退默认句"
  );
  assert.equal(Object.keys(BOSS_ZONE_FLAVOR).length, 86);
});

test("BOSS_ZONE_FLAVOR 自身不重复、不用模板腔", () => {
  const values = Object.values(BOSS_ZONE_FLAVOR);
  assert.equal(new Set(values).size, values.length, "86 条文案不允许重复");
  for (const [name, text] of Object.entries(BOSS_ZONE_FLAVOR)) {
    assert.equal(text.includes("当前区域"), false, `${name} 的文案里还带着「当前区域」`);
    assert.equal(text.includes("的首领"), false, `${name} 的文案退化成「XX的首领」句式`);
    assert.equal(/^这里|^强大的|^这是一只/.test(text), false, `${name} 的文案是空泛模板：${text}`);
  }
});

test("深层首领（回响）必须有带本体名的介绍，不能回退", () => {
  for (const floor of [10, 57, 100, 300]) {
    const map = buildAbyssMap(floor);
    const name = map.boss.name;
    const { intro } = monsterProfile({ name, boss: true }, map);
    assert.notEqual(intro, DEFAULT_INTRO, `F${floor} 的 ${name} 回退成了默认介绍`);
    const base = name.replace(/回响$/, "");
    assert.ok(intro.includes(base), `F${floor} 的介绍应点出本体名「${base}」：${intro}`);
    assert.ok(intro.length <= 60, `F${floor} 的介绍过长：${intro.length}`);
  }
});
