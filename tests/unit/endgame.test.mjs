// 纯函数单元测试：终局与长线系统（endgame.js）。运行方式：npm run test:unit
// 0.6.0 P2：难度阶梯、无尽深层、图鉴与套装。
import test from "node:test";
import assert from "node:assert/strict";
import {
  DIFFICULTY_TIERS,
  resolveDifficulty,
  unlockedDifficulties,
  difficultyLockHint,
  scaleForDifficulty,
  upgradeQuality,
  ABYSS_RULES,
  abyssMultipliers,
  isAbyssBossFloor,
  abyssQualityBonus,
  abyssProgress,
  abyssGrowthText,
  abyssResumeFloor,
  abyssRelativeHpGain,
  abyssEntrySupplyGain,
  shouldDeferAbyssBossVictory,
  recordBestiary,
  bestiaryStats,
  SET_BONUSES,
  setCounts,
  setBonusTotals,
  nextSetTier
} from "../../game/src/endgame.js";
import { MAPS } from "../../game/src/maps.js";

// ============ 难度模式 ============
test("resolveDifficulty：未解锁时回退常规难度，通关百图后解锁烬火", () => {
  assert.equal(resolveDifficulty("ember", 0).id, "normal", "未通关不能进烬火");
  assert.equal(resolveDifficulty("ember", 99).id, "normal", "99 关仍锁定");
  assert.equal(resolveDifficulty("ember", 100).id, "ember", "100 关解锁");
  // 0.11.177：灰烬的口径从「通关 130 张图」（主线只有 100 张，永远达不到）改成
  // 「百图 + 深层 10 层」，所以这里按 (cleared, abyssBest) 两个参数断言。
  assert.equal(resolveDifficulty("ashen", 50, 99).id, "normal", "不到百图，深层再深也不解锁灰烬");
  assert.equal(resolveDifficulty("ashen", 100, 9).id, "normal", "深层不到 10 层不解锁灰烬");
  assert.equal(resolveDifficulty("ashen", 100, 10).id, "ashen", "百图 + 深层 10 层解锁灰烬");
  assert.equal(resolveDifficulty("不存在的难度", 200, 99).id, "normal", "未知难度回退常规");
});

test("unlockedDifficulties：随通关数与深层层数递增解锁数量", () => {
  assert.deepEqual(
    unlockedDifficulties(0).map((t) => t.id),
    ["normal"]
  );
  assert.deepEqual(
    unlockedDifficulties(100, 0).map((t) => t.id),
    ["normal", "ember"]
  );
  assert.deepEqual(
    unlockedDifficulties(100, 9).map((t) => t.id),
    ["normal", "ember"],
    "深层 9 层时灰烬仍未解锁"
  );
  assert.deepEqual(
    unlockedDifficulties(100, 30).map((t) => t.id),
    ["normal", "ember", "ashen"]
  );
});

test("scaleForDifficulty：常规难度倍率恒为 1（行为不变），高级难度放大数值", () => {
  const normal = resolveDifficulty("normal", 0);
  assert.deepEqual(scaleForDifficulty({ hp: 100, attack: 50, exp: 10 }, normal), { hp: 100, attack: 50, exp: 10 });
  const ember = resolveDifficulty("ember", 100);
  // 0.11.210：烬火档从 ×1.5/×1.4 下调到 ×1.35/×1.25（灰烬同步降到 ×1.6/×1.4 以拉开梯度）。
  assert.equal(scaleForDifficulty({ hp: 100, attack: 50, exp: 10 }, ember).hp, 135);
  assert.equal(scaleForDifficulty({ hp: 100, attack: 50, exp: 10 }, ember).attack, 63);
  assert.equal(scaleForDifficulty({ hp: 100, attack: 50, exp: 10 }, ember).exp, 13, "经验 +25%");
  // 缺省难度参数按常规处理，不抛错。
  assert.deepEqual(scaleForDifficulty({ hp: 10, attack: 5 }), { hp: 10, attack: 5, exp: 0 });
});

test("upgradeQuality：逐档提升并封顶橙", () => {
  assert.equal(upgradeQuality("white", 1), "blue");
  assert.equal(upgradeQuality("blue", 2), "orange");
  assert.equal(upgradeQuality("purple", 1), "orange");
  assert.equal(upgradeQuality("orange", 5), "orange", "封顶");
  assert.equal(upgradeQuality("white", 0), "white", "零加成不变");
  assert.equal(upgradeQuality("unknown", 3), "unknown", "未知品质原样返回");
});

// ============ 无尽深层 ============
test("abyssMultipliers：层数越高数值越强，第 0 层恒为 1", () => {
  assert.deepEqual(abyssMultipliers(0), { hp: 1, attack: 1, exp: 1 });
  const f10 = abyssMultipliers(10);
  assert.ok(f10.hp > 2 && f10.hp < 2.5, `第 10 层生命倍率约 2.4，实际 ${f10.hp}`);
  assert.ok(abyssMultipliers(50).attack > abyssMultipliers(10).attack, "越深越强");
  assert.deepEqual(abyssMultipliers(-5), { hp: 1, attack: 1, exp: 1 }, "负数按 0 处理");
});

test("isAbyssBossFloor：每 10 层一个 Boss", () => {
  assert.equal(isAbyssBossFloor(10), true);
  assert.equal(isAbyssBossFloor(20), true);
  assert.equal(isAbyssBossFloor(9), false);
  assert.equal(isAbyssBossFloor(15), false);
  assert.equal(isAbyssBossFloor(0), false);
});

test("abyssQualityBonus 与 abyssProgress：品质随深度提升、百图通关才解锁", () => {
  assert.equal(abyssQualityBonus(0), 0);
  assert.equal(abyssQualityBonus(7), 1, "floor(7*0.15)=1");
  assert.equal(abyssQualityBonus(20), 3);
  assert.deepEqual(abyssProgress({ clearedMaps: 99 }), { unlocked: false, bestFloor: 0, nextFloor: 1 });
  const unlocked = abyssProgress({ clearedMaps: 100, bestFloor: 7 });
  assert.equal(unlocked.unlocked, true);
  assert.equal(unlocked.nextFloor, 8);
});

// 0.11.320：回深层的落点不能跳过「到过但没打完」的最深那层。
test("abyssResumeFloor：最深那层打完才 +1，没打完就重打那层", () => {
  assert.equal(abyssResumeFloor(0), 1, "没纪录从第 1 层起");
  assert.equal(abyssResumeFloor(0, {}), 1);
  assert.equal(abyssResumeFloor(27, {}), 27, "没有该层进度（未打完）→ 落在 27");
  assert.equal(abyssResumeFloor(27, { "abyss-F27": { completed: false } }), 27);
  assert.equal(abyssResumeFloor(27, { "abyss-F27": { completed: true } }), 28, "该层已通关 → 下一层");
  assert.equal(abyssResumeFloor(27, null), 27, "progress 缺省按未通关处理，宁可重打不跳层");
  assert.equal(abyssResumeFloor(-3, null), 1, "负数兜到 1");
  assert.equal(abyssResumeFloor(12.9, { "abyss-F12": { completed: true } }), 13, "小数向下取整");
});

// ============ 图鉴 ============
test("recordBestiary：累加击杀次数且不修改入参", () => {
  const first = recordBestiary({}, "林皮蛛");
  assert.equal(first["林皮蛛"], 1);
  const second = recordBestiary(first, "林皮蛛");
  assert.equal(second["林皮蛛"], 2);
  assert.equal(first["林皮蛛"], 1, "原对象不被修改");
  assert.deepEqual(recordBestiary({}, ""), {}, "空名不记录");
});

test("bestiaryStats：按全部怪物名统计完成度与缺失清单", () => {
  const stats = bestiaryStats({ 林皮蛛: 3, 赤牙猎犬: 1 }, ["林皮蛛", "赤牙猎犬", "灰烬侦察者"]);
  assert.equal(stats.seen, 2);
  assert.equal(stats.total, 3);
  assert.ok(Math.abs(stats.ratio - 2 / 3) < 1e-9);
  assert.deepEqual(stats.missing, ["灰烬侦察者"]);
  assert.deepEqual(bestiaryStats({}, []), { seen: 0, total: 0, ratio: 0, missing: [] });
});

test("图鉴覆盖：全部游戏内怪物名都能被统计（与 maps.js 对齐）", () => {
  const names = new Set();
  for (const map of Object.values(MAPS)) for (const type of map.monsterTypes) names.add(type.name);
  const all = [...names];
  const bestiary = Object.fromEntries(all.map((n) => [n, 1]));
  const stats = bestiaryStats(bestiary, all);
  assert.equal(stats.seen, stats.total, "全收集时完成度 100%");
  assert.equal(stats.missing.length, 0);
});

// ============ 套装 ============
test("setCounts：按 setKey 统计件数，无套装装备不计", () => {
  const equipment = {
    weapon: { setKey: "边境" },
    neck: { setKey: "边境" },
    helmet: { setKey: "苍月" },
    armor: {},
    boots: null
  };
  assert.deepEqual(setCounts(equipment), { 边境: 2, 苍月: 1 });
  assert.deepEqual(setCounts({}), {});
});

test("setBonusTotals：2/4/6 件取最高档，不叠加低档", () => {
  const mk = (n, key = "边境") => Object.fromEntries(Array.from({ length: n }, (_, i) => [`slot${i}`, { setKey: key }]));
  // 边境 2 件：攻击 +12
  assert.deepEqual((({ attack, hp, defense }) => ({ attack, hp, defense }))(setBonusTotals(mk(2))), { attack: 12, hp: 0, defense: 0 });
  // 边境 4 件：取 4 件档（生命 +120 / 防御 +8），不与 2 件档叠加
  const four = setBonusTotals(mk(4));
  assert.equal(four.attack, 0, "4 件档不含攻击，不叠加 2 件档的 +12");
  assert.equal(four.hp, 120);
  assert.equal(four.defense, 8);
  // 6 件：攻击 +40 / 生命 +300 / 防御 +20
  const six = setBonusTotals(mk(6));
  assert.deepEqual({ attack: six.attack, hp: six.hp, defense: six.defense }, { attack: 40, hp: 300, defense: 20 });
  assert.equal(six.active[0].tier, 6);
});

test("setBonusTotals：多套装同时生效、1 件不触发、未知套装忽略", () => {
  const equipment = {
    a: { setKey: "边境" },
    b: { setKey: "边境" },
    c: { setKey: "帝陵" },
    d: { setKey: "帝陵" },
    e: { setKey: "不存在的套装" },
    f: { setKey: "苍月" }
  };
  const totals = setBonusTotals(equipment);
  // 边境 2 件档攻击 +12，帝陵 2 件档（攻击 +20 / 防御 +8）
  assert.equal(totals.attack, 32);
  assert.equal(totals.defense, 8);
  assert.equal(totals.active.length, 2, "两块套装生效，苍月只有 1 件不触发");
});

test("nextSetTier：提示离下一档还差几件", () => {
  assert.deepEqual(nextSetTier(0), { tier: 2, missing: 2 });
  assert.deepEqual(nextSetTier(2), { tier: 4, missing: 2 });
  assert.deepEqual(nextSetTier(5), { tier: 6, missing: 1 });
  assert.equal(nextSetTier(6), null, "满套后无下一档");
});

test("SET_BONUSES 与地图掉落 setKey 对齐（无孤儿套装）", () => {
  const dropSets = new Set();
  for (const map of Object.values(MAPS)) for (const drop of map.drops || []) if (drop.setKey) dropSets.add(drop.setKey);
  for (const key of dropSets) assert.ok(SET_BONUSES[key], `掉落里的套装「${key}」必须有加成定义`);
  for (const [key, tiers] of Object.entries(SET_BONUSES)) {
    assert.ok(Array.isArray(Object.keys(tiers).map(Number)), key);
    assert.deepEqual(Object.keys(tiers).map(Number).sort(), [2, 4, 6], `${key} 应有 2/4/6 三档`);
  }
});

test("DIFFICULTY_TIERS：等级递进且常规档倍率恒为 1", () => {
  assert.equal(DIFFICULTY_TIERS[0].id, "normal");
  assert.equal(DIFFICULTY_TIERS[0].hpMult, 1);
  assert.equal(DIFFICULTY_TIERS[0].atkMult, 1);
  for (let i = 1; i < DIFFICULTY_TIERS.length; i += 1) {
    const prev = DIFFICULTY_TIERS[i - 1];
    const tier = DIFFICULTY_TIERS[i];
    assert.ok(tier.hpMult > prev.hpMult, "难度越高生命倍率越大");
    // 0.11.177：门槛不再只按「通关张数」单增——主线只有 100 张图，跟着写成递增就等于
    // 把灰烬档写成永远解不开。改成「张数不降 + 深层层数不降，且两档之间至少有一项真的更高」。
    assert.ok(tier.unlock >= prev.unlock, "通关门槛不能比上一档低");
    assert.ok((tier.abyss || 0) >= (prev.abyss || 0), "深层门槛不能比上一档低");
    assert.ok(tier.unlock > prev.unlock || (tier.abyss || 0) > (prev.abyss || 0), `${tier.id} 与上一档门槛完全一样（等于没门槛）`);
  }
  assert.equal(ABYSS_RULES.bossEvery, 10);
});

test("0.11.177：难度档在「百图 + 深层」双门槛下真的能解锁", () => {
  const ids = (cleared, best) => unlockedDifficulties(cleared, best).map((tier) => tier.id);
  assert.deepEqual(ids(0, 0), ["normal"], "没通关只有常规");
  assert.deepEqual(ids(99, 999), ["normal"], "未满百图时深层再深也不放烬火");
  assert.deepEqual(ids(100, 0), ["normal", "ember"], "百图通关解锁烬火");
  assert.deepEqual(ids(100, 9), ["normal", "ember"], "深层不足 10 层不解灰烬");
  assert.deepEqual(ids(100, 10), ["normal", "ember", "ashen"], "百图 + 深层 10 层解锁灰烬");
  // 主线只有 100 张图：老口径 unlock=130 永远达不到，这就是 0.11.177 修掉的死档。
  assert.deepEqual(ids(100, 0).includes("ashen"), false);
  assert.equal(resolveDifficulty("ashen", 100, 9).id, "normal", "未解锁的难度必须回退常规");
  assert.equal(resolveDifficulty("ashen", 100, 10).id, "ashen");
  assert.equal(resolveDifficulty("ember", 100, 0).id, "ember");
  assert.equal(resolveDifficulty("ember", 50, 30).id, "normal", "深层再深也不能跳过百图");
  assert.match(difficultyLockHint(DIFFICULTY_TIERS[2], 100, 3), /深层推进到第 10 层（当前最深 3 层）/);
  assert.match(difficultyLockHint(DIFFICULTY_TIERS[1], 42, 0), /通关 100 张图（当前 42\/100）/);
  assert.equal(difficultyLockHint(DIFFICULTY_TIERS[2], 100, 10), "", "已解锁不该再给缺口提示");
});

// ============ 0.8.27 图鉴称号（零数值收集反馈） ============
import { BESTIARY_TITLE_TIERS, bestiaryChapterProgress } from "../../game/src/endgame.js";

test("bestiaryChapterProgress：按章统计完成度并授予称号", () => {
  const groups = [
    { name: "第 1 章", names: ["甲", "乙"] },
    { name: "第 2 章", names: ["丙", "丁", "戊"] }
  ];
  // 空图鉴：0 章完成、无称号
  const empty = bestiaryChapterProgress(groups, {});
  assert.equal(empty.doneChapters, 0);
  assert.equal(empty.title, "");
  assert.equal(empty.perChapter[0].seen, 0);
  // 集齐第 1 章：1 章完成 → 「见闻者」
  const one = bestiaryChapterProgress(groups, { 甲: 1, 乙: 3 });
  assert.equal(one.doneChapters, 1);
  assert.equal(one.title, "见闻者");
  assert.equal(one.perChapter[0].done, true);
  assert.equal(one.perChapter[1].done, false);
  // 集齐两章：仍只到「见闻者」（2 < 3 章门槛）
  const two = bestiaryChapterProgress(groups, { 甲: 1, 乙: 1, 丙: 1, 丁: 1, 戊: 1 });
  assert.equal(two.doneChapters, 2);
  assert.equal(two.title, "见闻者");
});

test("bestiaryChapterProgress：称号按最高档授予，10 章全齐为百图全鉴", () => {
  const tiers = BESTIARY_TITLE_TIERS.map((t) => t.chapters);
  assert.deepEqual(tiers, [1, 3, 6, 10]);
  const groups = Array.from({ length: 10 }, (_, i) => ({ name: `第 ${i + 1} 章`, names: ["怪"] }));
  const all = bestiaryChapterProgress(groups, Object.fromEntries(groups.flatMap((g) => g.names.map((n) => [n, 1]))));
  assert.equal(all.doneChapters, 10);
  assert.equal(all.title, "百图全鉴");
  // 6 章档：怪物学者
  const six = bestiaryChapterProgress(
    groups.slice(0, 6).map((g) => ({ name: g.name, names: g.names })),
    Object.fromEntries(groups.slice(0, 6).flatMap((g) => g.names.map((n) => [n, 1])))
  );
  assert.equal(six.doneChapters, 6);
  assert.equal(six.title, "怪物学者");
});

test("bestiaryChapterProgress：空章组与空图鉴安全", () => {
  assert.deepEqual(bestiaryChapterProgress([], {}), { perChapter: [], doneChapters: 0, totalChapters: 0, title: "" });
  const weird = bestiaryChapterProgress([{ name: "空章", names: [] }], {});
  assert.equal(weird.perChapter[0].done, false, "空章节不算完成");
});

// ============ 0.8.81 深层终局修复 ============
test("abyssGrowthText：文案写“基础值加法”，不再暗示每层复利", () => {
  const text = abyssGrowthText();
  assert.match(text, /基础生命/);
  assert.match(text, /基础攻击/);
  assert.match(text, /10 层换章/);
  assert.doesNotMatch(text, /深层成长 \+14%/);
});

test("abyssRelativeHpGain：F80→F90 约 +11.5%，不是 +140%", () => {
  const gain = abyssRelativeHpGain(80, 90);
  assert.ok(gain > 11.4 && gain < 11.6, `F80→F90 实际相对增幅 ${gain}%`);
  assert.equal(Math.round(abyssRelativeHpGain(0, 0)), 0);
  assert.equal(Math.round(abyssRelativeHpGain(90, 90)), 0);
});

test("shouldDeferAbyssBossVictory：仅 clear-first 规则且未清完普通怪时延后通关", () => {
  assert.equal(shouldDeferAbyssBossVictory("clear-first", 0, 5), true);
  assert.equal(shouldDeferAbyssBossVictory("clear-first", 4, 5), true);
  assert.equal(shouldDeferAbyssBossVictory("clear-first", 5, 5), false);
  assert.equal(shouldDeferAbyssBossVictory("legacy", 0, 5), false, "旧整十层不受 B 方案影响");
  assert.equal(shouldDeferAbyssBossVictory(null, 0, 5), false);
  assert.equal(shouldDeferAbyssBossVictory("clear-first", 0, 0), true, "need 兜底为 1");
});

test("abyssEntrySupplyGain：非整十每层首次进入 +1（F21 起 +2），整十终局 +5，重进 / 死亡 / 普通图不给", () => {
  // 0.11.420：F21 起入口补给 +1（2 瓶），F1–F20 保持 1 瓶。
  assert.equal(abyssEntrySupplyGain("abyss-F91", 91, true), 2);
  assert.equal(abyssEntrySupplyGain("abyss-F91", 91, false), 0, "死亡重进不能重复领");
  assert.equal(abyssEntrySupplyGain("abyss-F1", 1, true), 1);
  assert.equal(abyssEntrySupplyGain("abyss-F20", 20, true), 1, "F20 及更浅仍是 1 瓶（浅层不缺药）");
  assert.equal(abyssEntrySupplyGain("abyss-F21", 21, true), 2, "F21 起入口补给 +1");
  assert.equal(abyssEntrySupplyGain("abyss-F90", 90, true), 5, "F90 终局入口给 5 瓶");
  assert.equal(abyssEntrySupplyGain("abyss-F90", 90, false), 0, "F90 重进不能重复领");
  // 0.8.90：F100/F110 及后续整十层与 F90 同档，避免深层整十层药水预算断档。
  assert.equal(abyssEntrySupplyGain("abyss-F100", 100, true), 5, "F100 整十层入口给 5 瓶");
  assert.equal(abyssEntrySupplyGain("abyss-F110", 110, true), 5, "F110 整十层入口给 5 瓶");
  assert.equal(abyssEntrySupplyGain("abyss-F109", 109, true), 2, "F109 非整十层给 2 瓶（F21 起 +1）");
  assert.equal(abyssEntrySupplyGain("stage_100", 100, true), 0, "百图不给深层补给");
  assert.equal(abyssEntrySupplyGain("abyss-F0", 0, true), 0);
});
