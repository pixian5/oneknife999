// 模拟器口径自检（0.11.231）：把「模拟器必须与线上一致」的关键口径写成可执行断言。
//
// 背景：0.11.223–0.11.227 五轮调参都建立在一个错误前提上（深层不可通关），根因是模拟器有两处
// 把玩家算弱的口径偏差：0.11.228 发现「完全没建模深层祝福」，0.11.230 发现「复活血量用的是
// 0.4.4 就已删除的 55% 死代码」。两次都让「太难」的判断看起来成立。
//
// 这个脚本不做新测量，只把已经人工核对过的口径固化成机器检查：任何一侧被改动都会在这里红掉，
// 提醒「先核口径，再拿基线数据下结论」。用法：npm run sim:audit（或在 check 里单独调用）。
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

const main = read("game/src/main.js");
const runtime = read("game/src/runtime.js");
const endgame = read("game/src/endgame.js");
const maps = read("game/src/maps.js");
const sim = read("tests/balance-sim.mjs");
const tool = read("tools/abyss-play-sim.mjs");

// 非注释行文本（自检只看真正生效的代码）。
const codeLines = (text) =>
  text
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join("\n");
const simCode = codeLines(sim);

let failures = 0;
const rows = [];
function check(name, liveHint, assertions) {
  const problems = [];
  for (const { ok, hint } of assertions) if (!ok) problems.push(hint);
  if (problems.length) failures += 1;
  rows.push({ name, liveHint, ok: problems.length === 0, problems });
}

// 1. 复活血量：线上 die() 走 loadMap 满血重置，模拟器默认满血复活。
check("复活 = 满血 + 满资源", "main.js die() → loadMap()", [
  {
    ok: /loadMap\(mapId, safeSpawn\.x, safeSpawn\.y, true, true\);/.test(main),
    hint: "线上 die() 未再走 loadMap(mapId, x, y, true, true)"
  },
  { ok: /state\.player\.hp = playerMaxHp\(\);/.test(main), hint: "loadMap 内未把 hp 重置为上限" },
  {
    ok: /const deathHeal = process\.env\.DEATH_HEAL === "0" \? 0\.55 : 1;/.test(sim),
    hint: "模拟器复活口径开关缺失或被改"
  },
  {
    ok: /player\.hp = Math\.round\(maxHp\(player\) \* deathHeal\);/.test(sim),
    hint: "模拟器复活血量未使用 deathHeal"
  }
]);

// 2. 深层祝福六维：模拟器必须逐项接线（缺任一维都会让深层看起来更难）。
check("深层祝福六维接线", "game/src/abyss-blessings.js + main.js abyssStat()", [
  { ok: /function abyssBlessStats\(player\)/.test(sim), hint: "缺少 abyssBlessStats" },
  { ok: /damage \*= bless\.damageMult \|\| 1;/.test(sim), hint: "damageMult 未接" },
  { ok: /damage \*= bless\.skillDamageMult \|\| 1;/.test(sim), hint: "skillDamageMult 未接" },
  {
    ok: (sim.match(/abyssBlessStats\(player\)\.cooldownMult/g) || []).length >= 2,
    hint: "cooldownMult 应接在清怪段与首领段两处"
  },
  { ok: /abyssBlessStats\(player\)\.maxHpMult/.test(sim), hint: "maxHpMult 未接" },
  { ok: /abyssBlessStats\(player\)\.defenseMult/.test(sim), hint: "defenseMult 未接" },
  { ok: /advanceBlessingRegen\(player\)/.test(sim), hint: "regenPctPer5s 未接" },
  {
    ok: /potionDropMult: Number\(process\.env\.LATE_POTION_DROP \|\| 1\) \* abyssBlessStats\(player\)\.potionDropMult/.test(sim),
    hint: "potionDropMult 未接"
  }
]);

// 3. moveSpeedMult 故意不接：模拟器没有风筝走位，接上只会制造伪影。
check("moveSpeedMult 故意不接（防伪影）", "main.js:2542（线上移速）", [
  {
    ok: !/moveSpeedMult/.test(simCode),
    hint: "模拟器出现了 moveSpeedMult 使用；它需要风筝行为才能体现收益，接上会让远程职业被误判更难"
  }
]);

// 4. 药水规则必须能识别「这是深层层」（0.11.223 起 abyssFloor>0 回落到常规档）。
check("深层药水规则回落", "endgame.js potionRules(…, abyssFloor)", [
  { ok: /player\.abyssFloor = map\.abyssFloor \|\| 0;/.test(sim), hint: "模拟器未把 abyssFloor 写给 player" },
  {
    ok: /const floor = abyssFloor \|\| player\.abyssFloor \|\| 0;/.test(sim),
    hint: "tierRulesFor 未读取 abyssFloor"
  }
]);

// 5. 中毒节奏：线上 1.2 秒一跳、每跳 poison × 4。
check("中毒节奏 1.2s / poison×4", "main.js:2380 起", [
  { ok: /state\.player\.poisonTimer = 1\.2;/.test(main), hint: "线上中毒间隔不再是 1.2s" },
  // 0.11.348：单跳从「poison×4」变成「poison×4×深层按职业承伤系数」（非深层系数为 1，主线不变）。
  {
    ok: /const amount = Math\.round\(state\.player\.poison \* 4 \* \(state\.incomingMult \|\| 1\)\);/.test(main),
    hint: "线上中毒单跳不再是 poison×4×incomingMult"
  },
  { ok: /player\.poisonTimer = 1\.2;/.test(sim), hint: "模拟器中毒间隔与线上不一致" },
  {
    ok: /Math\.round\(player\.poison \* 4 \* \(player\.incomingMult \|\| 1\)\)/.test(sim),
    hint: "模拟器中毒单跳与线上不一致（必须同样是 poison×4×incomingMult）"
  }
]);

// 6. 深层每层清怪数：buildAbyssMap 写死 5 只，模拟器默认也必须是 5。
check("深层每层清怪 5 只", "maps.js buildAbyssMap kills", [
  { ok: /kills: 5,/.test(maps), hint: "线上深层 kills 不再是 5" },
  {
    ok: /process\.env\.CLEAR_KILLS|const CLEAR_KILLS = 5|--kills=/.test(tool),
    hint: "模拟工具未声明清怪数口径"
  }
]);

// 7. 首领攻击上限：深层首领攻击有封顶，模拟器同源调用。
check("深层首领攻击封顶", "endgame.js capAbyssBossAttack", [
  { ok: /capAbyssBossAttack/.test(sim), hint: "模拟器未调用 capAbyssBossAttack" },
  { ok: /ABYSS_BOSS_ATTACK_CAP/.test(endgame), hint: "线上缺少 ABYSS_BOSS_ATTACK_CAP" }
]);

// 8. 每图统计必须清零（0.11.225 的 DPS 归因事故）。
check("每图统计清零", "tests/balance-sim.mjs simulateMap", [
  { ok: /player\.bossDamageDealt = 0;/.test(sim), hint: "bossDamageDealt 未按图清零" },
  { ok: /player\.byKind = \{\};/.test(sim), hint: "byKind 未按图清零" }
]);

// 9. 法师普攻法力口径：线上常数与模拟器默认值必须一致（0.11.233 把 8 改成 0，否则深层法师打不动）。
check("法师普攻耗蓝口径一致", "main.js MAGE_BASIC_COST / balance-sim 默认值", [
  {
    ok: /const MAGE_BASIC_COST = (\d+);/.test(main),
    hint: "线上 main.js 找不到 MAGE_BASIC_COST 常量"
  },
  {
    ok: /normalAttackCost = state\.classId === "mage" \? MAGE_BASIC_COST : 0;/.test(main),
    hint: "线上 normalAttack 未使用 MAGE_BASIC_COST"
  },
  {
    ok: /return player\.resource >= MAGE_BASIC_COST;/.test(sim),
    hint: "模拟器 manaReady 未按 MAGE_BASIC_COST 判门槛"
  },
  {
    ok: /MAGE_BASIC_COST/.test(sim) && /const MAGE_BASIC_COST = Number\.isFinite/.test(sim),
    hint: "模拟器未声明可覆盖的 MAGE_BASIC_COST"
  },
  {
    ok: new RegExp(`const MAGE_BASIC_COST = \\d+;`).test(main),
    hint: "线上 MAGE_BASIC_COST 不是字面常量（无法核对）"
  }
]);

// 9b. 法师出手回蓝：线上常数与模拟器默认值必须一致（0.11.234 补成 4，与战士 +6 / 道士 +4 同构）。
check("法师出手回蓝口径一致", "main.js MAGE_HIT_RESOURCE / balance-sim 默认值", [
  { ok: /const MAGE_HIT_RESOURCE = \d+;/.test(main), hint: "线上缺少 MAGE_HIT_RESOURCE 常量" },
  {
    ok: /MAGE_HIT_RESOURCE - normalAttackCost/.test(main),
    hint: "线上普攻资源结算未使用 MAGE_HIT_RESOURCE"
  },
  {
    ok: /MAGE_HIT_RESOURCE - MAGE_BASIC_COST/.test(sim),
    hint: "模拟器普攻资源结算未使用 MAGE_HIT_RESOURCE"
  },
  {
    ok: /\? Math\.max\(0, Number\(process\.env\.MAGE_HIT_RESOURCE\)\)/.test(sim),
    hint: "模拟器 MAGE_HIT_RESOURCE 默认值不可覆盖或缺失"
  }
]);

// 10. 火球灼烧：线上 3 秒 / 每跳 8% 实伤，模拟器必须建模（否则法师实伤被低估）。
check("火球灼烧 3s / 8% 建模", "main.js updateFireballs 灼烧挂载", [
  { ok: /entity\.burnDamage \|\| 1/.test(main), hint: "线上灼烧结算逻辑不见了" },
  { ok: /MAGE_BURN_RATIO = 0\.08/.test(sim), hint: "模拟器缺少灼烧比例常量" },
  { ok: /MAGE_BURN_SECONDS = 3/.test(sim), hint: "模拟器灼烧秒数不是 3" },
  { ok: /target\.burnTimer = MAGE_BURN_SECONDS;/.test(sim), hint: "模拟器未在命中后挂灼烧" },
  { ok: /const tickBurns = \(\) =>/.test(sim), hint: "模拟器缺少逐帧灼烧结算" }
]);

// 12/13（0.11.235）：首领追击停步与深层「震地追踪」——这两个数决定远程职业到底吃不吃首领伤害，
// 而 0.11.234 之前的基线里它们全都是错的：停步用 100% reach（浮点边界外），震波根本不存在。
check("首领追击停步 = reach × 0.92", "main.js updateBoss / balance-sim 追击块", [
  { ok: /bossReachFor\(boss, hpRatio\) \* 0\.92/.test(main), hint: "线上追击停步不是 bossReachFor × 0.92" },
  {
    ok: /bossReachMultiplier\(player\.stageNo\) \* \(chaseShape\.rangeMult \|\| 1\) \* 0\.92/.test(sim),
    hint: "模拟器追击停步与线上不同源（旧版停在 100% reach，远程职业靠浮点误差决定吃不吃伤害）"
  }
]);

check("深层震地追踪口径一致", "main.js WAVE_RULES / balance-sim WAVE_*", [
  {
    ok: /WAVE_RULES = Object\.freeze\(\{ interval: 3\.2, damageMult: 0\.35, radius: 70, telegraph: 1\.2 \}\)/.test(main),
    hint: "线上 WAVE_RULES 数值被改（四处同源，改这里就要同步模拟器/单测/docs）"
  },
  { ok: /state\.abyssFloor > 0 && boss\.alive/.test(main), hint: "线上震波没有「只在无尽深层」闸门（会污染百图主线 100 张图）" },
  { ok: /spawnHazard\(boss, \{\s*atPlayer: true/.test(main), hint: "线上震波未走 spawnHazard(atPlayer) 落点" },
  { ok: /opts\.atPlayer/.test(main) && /opts\.damageMult/.test(main), hint: "spawnHazard 缺少 opts 覆盖（atPlayer / damageMult）" },
  { ok: /const WAVE_INTERVAL = Number\(process\.env\.WAVE_INTERVAL\) \|\| 3\.2;/.test(sim), hint: "模拟器 WAVE_INTERVAL 默认值不是 3.2" },
  {
    ok: /WAVE_DAMAGE_MULT = process\.env\.WAVE_DAMAGE_MULT === undefined \? 0\.35/.test(sim),
    hint: "模拟器 WAVE_DAMAGE_MULT 默认值不是 0.35"
  },
  { ok: /if \(map\.abyssFloor > 0 && boss\.alive && player\.hp > 0\)/.test(sim), hint: "模拟器震波没有深层闸门" }
]);

// 14（0.11.236）：深层药水预算——烬火档深层收远程携带量，两侧必须同源。
// 依据：0.11.235 把震波推到极端（命中 100% / 1.5s / 倍率 1.0），烬火 F311 法师单层吃 42,340 仍 0 死，
// 说明瓶颈在「回复 100% + 不限携带」的供给；若模拟器仍按不限携带跑，会把这次改动测成「没变化」。
check("深层药水预算同源", "endgame.js potionRules(abyssFloor) / balance-sim latePotionCap", [
  {
    ok: /if \(abyssFloor > 0\)\s*\n\s*return \{\s*\n\s*healMult: DEEP_HEAL_MULT,\s*\n\s*cap: tier\.deepCapByClass\?\.\[classId\] \?\? -1,/.test(
      endgame
    ),
    hint: "线上深层分支没有再读 deepCapByClass（或被挪到 capFrom 早退之后）"
  },
  { ok: /deepCapByClass: \{ mage: 4, taoist: 2 \}/.test(endgame), hint: "烬火档深层上限不是 法师4/道士2（0.11.348 法师 3→4 修梯度倒挂）" },
  { ok: /const tierCap = tierRulesFor\(player, stageNo\)\.cap;/.test(sim), hint: "模拟器上限没走整份档位规则（深层拿不到 cap）" },
  // 0.11.344：深层药水回复 32% → 34%，只许改这一个常量，模拟器必须继续读 potionRules 而不是自带一套数字。
  { ok: /const DEEP_HEAL_MULT = 1\.0625;/.test(endgame), hint: "深层药水回复倍率不是 34%（1.0625）" },
  { ok: !/LATE_POTION_HEAL\s*\?\?\s*1\.0\d/.test(sim), hint: "模拟器又自带了一份深层回复倍率" }
]);

// 15（0.11.237）：深层入口补给——线上每层首访 +1（整十 +5），模拟器此前完全没建模。
check("深层入口补给建模", "endgame.js abyssEntrySupplyGain / balance-sim 进关补给段", [
  { ok: /if \(depth >= 90 && depth % 10 === 0\) return 5;/.test(endgame), hint: "整十层补给 +5 被改（改这里要同步模拟器与 docs）" },
  {
    ok: /return 1;\n\}/.test(endgame) && /abyssEntrySupplyGain\(map\.id, map\.abyssFloor, true\)/.test(sim),
    hint: "模拟器没建模深层入口补给"
  },
  {
    ok:
      simCode.indexOf("abyssEntrySupplyGain(map.id, map.abyssFloor, true)") >= 0 &&
      simCode.indexOf("abyssEntrySupplyGain(map.id, map.abyssFloor, true)") < simCode.indexOf("const lateCap = latePotionCap(player);"),
    hint: "模拟器补给段必须排在削瓶之前（线上是「先补后削」）"
  }
]);

// 16（0.11.238）：档位掉落奖励——品质提档要真加战力，灰烬的专属词缀池与精英保底也要进模拟器。
// 起因：0.11.237 查明 `quality` 此前只喂掉落光束，档位 desc 的「品质 +1/+2 档」是零效果文案。
check("档位掉落奖励同源", "endgame.js applyDropQuality / main.js spawnDrop / balance-sim handleDrops", [
  {
    ok: /const QUALITY_POWER_MULT = \{ white: 1, blue: 1\.06, purple: 1\.12, orange: 1\.2 \};/.test(endgame),
    hint: "品质战力系数被改（四处同源，改这里要同步 docs 与单测）"
  },
  { ok: /applyDropQuality\(item, difficulty\.qBonus \+ abyssBonus\)/.test(main), hint: "线上 spawnDrop 没走 applyDropQuality" },
  { ok: /affixExtraPool: DIFFICULTY_ID === "ashen" \? ASHEN_AFFIX_POOL : \[\]/.test(sim), hint: "模拟器没接灰烬档专属词缀池" },
  { ok: /guaranteeExtraAffix: DIFFICULTY_ID === "ashen" && Boolean\(source\?\.elite\)/.test(sim), hint: "模拟器没接灰烬精英必带专属词缀" },
  {
    ok: /rollDropCountFor\(\{ source, difficultyId: DIFFICULTY_ID, random: RNG \}\)/.test(sim),
    hint: "模拟器掉落次数没走 rollDropCountFor（灰烬精英至少 1 次掉落会丢）"
  },
  {
    // 0.11.350：第三参是难度档（掉落战力按档放大，与怪物攻击档位成对）。
    ok: /if \(state\.abyssFloor > 0\) applyAbyssDropPower\(item, state\.abyssFloor, difficulty\.id\);/.test(main),
    hint: "线上 spawnDrop 没走 applyAbyssDropPower（深层「越深越肥」会丢）"
  },
  {
    ok: /if \(map\.abyssFloor > 0 && !NO_ABYSS_POWER\) \{[\s\S]{0,400}?applyAbyssDropPower\(item, map\.abyssFloor, DIFFICULTY_ID\);/.test(
      sim
    ),
    hint: "模拟器没接深层战力系数（ABYSS_POWER=0 对照会失真）"
  },

  {
    ok: /ABYSS_DROP_POWER_PER_FLOOR = 0\.0006/.test(endgame),
    hint: "深层战力系数被改（改这里要同步 docs 与单测）"
  },
  // 0.11.243：深层（>F300）独立斜率 1.2%/层，解决「F325 后装备战力封顶」。
  {
    ok: /ABYSS_DROP_POWER_DEEP_PER_FLOOR = 0\.012/.test(endgame) && /ABYSS_DROP_POWER_DEEP_FROM = 300/.test(endgame),
    hint: "深层掉落斜率被改（F311→F330 需要 ≥+20%，否则装备战力会再次封顶）"
  },
  // 0.11.242：深层掉落的章节锯齿归一化——F311 不能再掉回第 1 章新手档（power 37–58）。
  {
    ok:
      /drops: abyssNormalisedDrops\(baseStage, dropPowerMult\)/.test(maps) &&
      /dropPowerMult = abyssDropPowerTierMult\(chapterIndex\)/.test(maps),
    hint: "深层掉落表没做章节锯齿归一化（F311 会掉回第 1 章新手档）"
  },
  {
    ok: /const NO_ABYSS_DROP_NORM = process\.env\.ABYSS_DROP_NORM === "0";/.test(sim),
    hint: "模拟器没接深层掉落归一化的反归一化对照（ABYSS_DROP_NORM=0）"
  }
]);

// 17. 强化继承必须「只在深层」：主线 F1–F100 逐关校准，不能被继承削弱。
check("强化继承只在深层生效", "main.js equipItem / balance-sim tryEquip", [
  {
    ok: /state\.abyssFloor > 0 && previous && previous !== item/.test(main),
    hint: "线上 equipItem 的强化继承没限定在 aabyssFloor>0（主线会被继承削弱）".replace("aabyss", "abyss")
  },
  {
    ok: /\(player\.abyssFloor \|\| 0\) <= 0/.test(sim),
    hint: "模拟器 tryEquip 主线分支没走旧口径（主线数字会与线上不一致）"
  },
  { ok: /enhanceInheritQuote\(current, candidate, player\.gold\)/.test(sim), hint: "模拟器未与线上同源调用 enhanceInheritQuote" }
]);

// 18. 深层单次受击封顶必须同源（endgame.capDeepHit + main.js 三处 + balance-sim 四处）
check("深层单次受击封顶同源", "endgame.js capDeepHit / main.js 三处 / balance-sim 四处", [
  {
    ok: /export function capDeepHit/.test(endgame) && /DEEP_HIT_CAP = 0\.3/.test(endgame),
    hint: "endgame.js 缺 capDeepHit 或 DEEP_HIT_CAP 不是 0.3"
  },
  {
    ok: (main.match(/capDeepHit\(/g) || []).length >= 3,
    hint: "main.js 的封顶落点少于 3 处（怪物普攻 / 危险区 / 威胁热度）"
  },
  {
    ok: (sim.match(/capDeepHit\(/g) || []).length >= 4,
    hint: "balance-sim 的封顶落点少于 4 处"
  }
]);

check("深层近战承伤补偿同源", "endgame.js DEEP_DMG_BY_CLASS / potionRules / balance-sim 走 potionRules", [
  {
    ok:
      /normal: \{ warrior: 0\.45 \}/.test(endgame) &&
      /ember: \{ warrior: 0\.36, mage: 0\.6, taoist: 0\.6 \}/.test(endgame) &&
      /ashen: \{ warrior: 0\.45, mage: 0\.7, taoist: 1\.0 \}/.test(endgame),
    hint: "endgame.js 的 DEEP_DMG_BY_CLASS 三档取值被改动（0.11.442：烬火远程 0.6、灰烬法师 0.7 / 道士 1.0）"
  },
  {
    ok: /dmg: DEEP_DMG_BY_CLASS\[tier\.id\]\?\.\[classId\]/.test(endgame),
    hint: "potionRules 深层分支没有按档位查 DEEP_DMG_BY_CLASS（会把烬火/灰烬一起改掉）"
  },
  {
    ok: /tierPotionRules\(DIFFICULTY_ID/.test(sim),
    hint: "balance-sim 没有走 potionRules 取深层系数（会把校准和线上拆成两套）"
  },
  {
    // 0.11.348：中毒跳伤必须吃深层按职业承伤系数（线上与模拟同源）。
    // 改前它是唯一完全绕开 incomingMult 的伤害来源，灰烬法师 F255 死因 100% 是毒。
    ok: /poison \* 4 \* \(state\.incomingMult \|\| 1\)/.test(main) && /poison \* 4 \* \(player\.incomingMult \|\| 1\)/.test(sim),
    hint: "毒跳伤没同时接上 main.js / balance-sim 的深层承伤系数（两边会分裂成两套口径）"
  },
  {
    ok: /ashen: 1\.4 \}/.test(endgame) && /ember: 1\.15/.test(endgame),
    hint: "endgame.js 的 DEEP_GOLD_BY_TIER 三档取值被改动（0.11.347 标定：常规 1 / 烬火 1.15 / 灰烬 1.4）"
  },
  {
    ok: /deepGoldMult\(map\.abyssFloor, DIFFICULTY_ID\)/.test(sim) && /deepGoldMult\(state\.abyssFloor, difficulty\.id\)/.test(main),
    hint: "深层金币系数没有同时接在 balance-sim 与 main.js 上（会出现「模拟器读数涨了、线上不涨」）"
  },
  {
    // 0.11.350：深层掉落战力按档放大（此前三档同层掉落的装备战力完全相同）。
    ok: /DEEP_DROP_POWER_BY_TIER = Object\.freeze\(\{ normal: 1, ember: 1\.06, ashen: 1\.2 \}\)/.test(endgame),
    hint: "endgame.js 的 DEEP_DROP_POWER_BY_TIER 取值被改动（0.11.350 标定：常规 1 / 烬火 1.06 / 灰烬 1.2）"
  },
  {
    ok:
      /applyAbyssDropPower\(item, map\.abyssFloor, DIFFICULTY_ID\)/.test(sim) &&
      /applyAbyssDropPower\(item, state\.abyssFloor, difficulty\.id\)/.test(main),
    hint: "深层掉落战力没有同时把档位传给 balance-sim 与 main.js（两边会分裂）"
  },
  {
    // 0.11.350：与战力成对的怪物攻击档位放大——只加战力不加攻击会把灰烬直接打软。
    ok: /DEEP_MONSTER_ATK_BY_TIER = Object\.freeze\(\{ normal: 1, ember: 1\.05, ashen: 1\.11 \}\)/.test(endgame),
    hint: "endgame.js 的 DEEP_MONSTER_ATK_BY_TIER 取值被改动（0.11.353 标定：常规 1 / 烬火 1.05 / 灰烬 1.11）"
  },
  {
    ok:
      /abyssMultipliers\(map\.abyssFloor, DIFFICULTY_ID\)/.test(sim) &&
      /abyssMultipliers\(state\.abyssFloor, state\.difficulty\)/.test(main),
    hint: "深层怪物攻击没有同时带档位传给 balance-sim 与 main.js（成对关系会断，灰烬会变软）"
  }
]);

// 9. 首屏预算：任何 game/src 改动前都要知道余量。
let budget = "（未读取）";
try {
  const packs = JSON.parse(read("game/asset-packs.json"));
  const budgetCfg = JSON.parse(read("tools/boot-budget.json"));
  budget = `门限 ${budgetCfg.limitBytes}B / ${budgetCfg.requestCount} 请求 · asset-packs 版本 ${packs.version}`;
} catch {
  budget = "（asset-packs / 门限读取失败）";
}

// 输出表格
process.stdout.write("[sim-audit] 模拟器口径自检\n");
for (const row of rows) {
  process.stdout.write(`  ${row.ok ? "PASS" : "FAIL"} ${row.name}  ←  ${row.liveHint}\n`);
  for (const problem of row.problems) process.stdout.write(`       ! ${problem}\n`);
}
process.stdout.write(`[sim-audit] 首屏预算：${budget}\n`);

if (failures) {
  process.stdout.write(`[sim-audit] FAIL ${failures}/${rows.length} 项不一致 —— 先修口径，再用基线数据下结论\n`);
  process.exit(1);
}
process.stdout.write(`[sim-audit] PASS ${rows.length}/${rows.length} 项口径一致\n`);
