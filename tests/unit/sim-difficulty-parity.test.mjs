// 0.11.210：模拟器必须真的建模难度档，且数值从 endgame.js 读、不许手抄。
// 背景：0.11.209 给灰烬档上线「按职业限药 + 首领追击」时，模拟器里灰烬档的怪物 ×2.2 生命 / ×1.9 攻击、
// 精英率 0.30 / 上限 4、药水回复 ×0.5、首领残血 ×1.2 全都是缺席的——等于在常规档怪物数值上判断最高难度档。
// 这组契约锁住四件事：
//   1. 模拟器 import 了线上纯函数（resolveDifficulty / potionRules / bossPhaseAttackMult）；
//   2. 怪物与首领的 hp / attack 真的乘了档位倍率，且倍率变量取自 tier；
//   3. 精英率 / 上限取「档位与基线更高者」，不是写死 0.3；
//   4. 默认 DIFFICULTY 必须是 normal（否则历史 100 种子数据全部失效）；
//   5. 灰烬档跑一次，输出头上要自报难度档口径（含 mage 3 上限与 1.15 追击），别让人再猜。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const { DIFFICULTY_TIERS, resolveDifficulty, potionRules } = await import("../../game/src/endgame.js");

test("模拟器从 endgame.js 读档位，不手抄常数", () => {
  // 0.11.221：import 改成多行（新增 abyssMultipliers / capAbyssBossAttack），正则按「同一模块、含四者」匹配。
  assert.match(
    sim,
    /import \{[\s\S]*?potionRules as tierPotionRules[\s\S]*?resolveDifficulty[\s\S]*?bossPhaseAttackMult[\s\S]*?\} from "\.\.\/game\/src\/endgame\.js";/
  );
  assert.match(sim, /let DIFFICULTY_ID = process\.env\.DIFFICULTY \|\| "normal";/, "默认必须 normal");
  assert.match(sim, /let tier = resolveDifficulty\(DIFFICULTY_ID, 100, 10\);/, "灰烬档要按已解锁口径解析");
  // 0.11.210：倍率变量允许被 TIER_HP / TIER_ATK 覆盖（扫新值用），但默认仍必须取自 tier。
  assert.match(sim, /let TIER_MONSTER_HP = TIER_NO_MONSTER \? 1 : TIER_HP_OVERRIDE > 0 \? TIER_HP_OVERRIDE : tier\?\.hpMult \|\| 1;/);
  assert.match(sim, /let TIER_MONSTER_ATK = TIER_NO_MONSTER \? 1 : TIER_ATK_OVERRIDE > 0 \? TIER_ATK_OVERRIDE : tier\?\.atkMult \|\| 1;/);
  assert.match(
    sim,
    /let TIER_ELITE_CHANCE = TIER_NO_ELITE \? 0 : ELITE_CHANCE_ENV > 0 \? ELITE_CHANCE_ENV : tier\?\.eChance \|\| 0;/,
    "精英率默认仍必须取自 tier，ELITE_CHANCE 只是实验覆盖"
  );
  assert.match(sim, /let TIER_ELITE_CAP = TIER_NO_ELITE \? 0 : tier\?\.eCap \|\| 0;/);
});

// 0.11.213：难度档要能中途切换（接力口径），而线上 setDifficulty 只换倍率、保留等级/装备。
// 这组契约锁住「口径本身是真的按线上语义跑的」，否则后面所有调值都会重犯 0.11.210 的错误。
test("接力口径：切档保留玩家进度，但关号改用当前地图", () => {
  assert.match(sim, /const TIER_CARRY = Math\.max\(0, Math\.floor\(Number\(process\.env\.TIER_CARRY\) \|\| 0\)\);/);
  assert.match(sim, /const TIER_SKIP = Math\.max\(0, Math\.floor\(Number\(process\.env\.TIER_SKIP\) \|\| 0\)\);/);
  assert.match(sim, /function applyTier\(tierId\)/, "切档必须整体重算档位派生值，不能只改 DIFFICULTY_ID");
  assert.match(sim, /player\.stageNo = __stageNo;/, "关号必须写给 player（药水收紧/章节补给/追击都读它）");
  // 线上 potionRules 的门槛是 stageNumber，不是通关数；模拟器不许再用 completedMaps + 1 当关号。
  assert.doesNotMatch(sim, /mapThreatFor\(player\.completedMaps \+ 1\)/);
  assert.doesNotMatch(sim, /supplyTargetFor\(player\.completedMaps\)/);
  assert.doesNotMatch(sim, /bossReachMultiplier\(player\.completedMaps\)/);
});

test("怪物与首领的生命/攻击真的乘档位倍率", () => {
  // 0.11.221：深层地图多一层 abyssMultipliers 因子（普通地图 abyssHp/abyssAtk 恒 1）。
  // 0.11.223：档位倍率改由 tierHp/tierAtk 承载——深层内恒为 1（难度档不叠怪物数值），
  // 主线仍取 TIER_MONSTER_HP / TIER_MONSTER_ATK，两者不可互相替代。
  // 0.11.226：深层内回落为 1 的口径保留，但改成 `1 + (x-1)*K` 形式，K 默认 0（= 回落为 1），
  // 只作为模拟器诊断开关（0.11.226 用它证伪「深层保留部分档位倍率」）。
  assert.match(
    sim,
    /const ABYSS_TIER_KEEP = Math\.max\(0, Math\.min\(1, Number\(process\.env\.ABYSS_TIER_KEEP \|\| 0\)\)\);/,
    "ABYSS_TIER_KEEP 必须默认 0 且夹在 [0,1]"
  );
  assert.match(
    sim,
    /const tierHp = map\.abyssFloor \? 1 \+ \(TIER_MONSTER_HP - 1\) \* ABYSS_TIER_KEEP : TIER_MONSTER_HP;/,
    "深层内档位生命倍率必须回落到 1（K=0 时）"
  );
  assert.match(
    sim,
    /const tierAtk = map\.abyssFloor \? 1 \+ \(TIER_MONSTER_ATK - 1\) \* ABYSS_TIER_KEEP : TIER_MONSTER_ATK;/,
    "深层内档位攻击倍率必须回落到 1（K=0 时）"
  );
  assert.match(sim, /maxHp: Math\.round\(type\.hp \* (?:abyssHp \* )?tierHp\)/, "普通怪生命必须缩放");
  assert.match(sim, /attack: Math\.round\(type\.attack \* (?:abyssAtk \* )?tierAtk\)/, "普通怪攻击必须缩放");
  assert.match(sim, /maxHp: Math\.round\(bossBase\.hp \* (?:abyssHp \* )?tierHp\)/, "首领生命必须缩放");
  assert.match(sim, /Math\.round\(bossBase\.attack \* (?:abyssAtk \* )?tierAtk\)/, "首领攻击必须缩放");
});

test("深层地图按线上口径叠层数成长并封顶首领攻击", () => {
  // 0.11.221：深层（map.abyssFloor 存在）必须复用线上两条函数，不许在模拟器里另写一套。
  // 0.11.350：第二个参数是难度档（深层怪攻击按档放大，与掉落战力成对）。
  assert.match(
    sim,
    /const abyssMult = map\.abyssFloor \? abyssMultipliers\(map\.abyssFloor, DIFFICULTY_ID\) : null;/,
    "深层要走 abyssMultipliers（且带档位）"
  );
  assert.match(sim, /capAbyssBossAttack\(map\.abyssFloor \|\| 0, Math\.round\(bossBase\.attack/, "首领攻击必须过封顶");
  assert.match(
    sim,
    /const __stageNo = map\.abyssFloor \? map\.stageNumber : MAP_ORDER\.indexOf\(map\.id\) \+ 1;/,
    "深层关号取 stageNumber"
  );
});

test("精英率与上限取「档位与基线更高者」", () => {
  assert.match(sim, /forceChance: Math\.max\(map\.riftFloor \? 0\.3 : ELITE_TUNING\.chance, TIER_ELITE_CHANCE\)/);
  assert.match(sim, /const eCapMax = Math\.max\(ELITE_TUNING\.maxPerMap, TIER_ELITE_CAP\);/);
});

test("后段药水回复与上限跟随档位（含按职业）", () => {
  assert.match(sim, /let tierHeal = tierRulesFor\(player, player\.stageNo \|\| player\.completedMaps \+ 1\)\.healMult;/);
  // 0.11.223：第 6 参 abyssFloor 让深层药水回落到常规档（主线后段仍按档位收紧）。
  assert.match(sim, /const floor = abyssFloor \|\| player\.abyssFloor \|\| 0;/);
  assert.match(sim, /const rules = tierPotionRules\(DIFFICULTY_ID, 100, 10, stageNo, player\.classId, floor\);/);
  assert.match(sim, /if \(TIER_NO_CHASE\) rules\.chase = 0;/, "拆解开关只清追击，不影响其余档位规则");
  // 0.11.236：上限直接取整份档位规则的 cap——深层要能带出 deepCapByClass（法师/道士 3 瓶），
  // 旧写法只在 potionMax 存在时才查规则，烬火 / 常规档的深层上限会被整个丢掉。
  assert.match(sim, /const tierCap = tierRulesFor\(player, stageNo\)\.cap;/);
});

test("灰烬档实测口径与 endgame.js 一致", () => {
  const ashen = resolveDifficulty("ashen", 100, 10);
  assert.equal(ashen.id, "ashen", "百图 + 深 10 才能解析到灰烬");
  // 0.11.210 修正：原 ×2.2/×1.9 在 20 种子下 战 994 / 法 1346 / 道 210（每 2 关死一次，不可通关），
  // 降到 ×1.6/×1.4（战 232 / 法 481 / 道 27），并把烬火下调到 ×1.35/×1.25 拉开梯度。
  assert.equal(ashen.hpMult, 1.6);
  assert.equal(ashen.atkMult, 1.4);
  const ember = resolveDifficulty("ember", 100, 0);
  assert.equal(ember.hpMult, 1.35, "烬火档必须比灰烬弱一档");
  assert.equal(ember.atkMult, 1.25);
  assert.ok(ashen.hpMult > ember.hpMult && ashen.atkMult > ember.atkMult, "灰烬必须严格难于烬火");
  assert.equal(ashen.eChance, 0.22);
  assert.equal(ashen.eCap, 4);
  assert.equal(ashen.chaseRate, 1.15);
  assert.equal(ashen.phaseMult, 1.2);
  // 0.11.255：主线按职业承伤三职业都配（战 0.85 减负 / 法 1.2 加压 / 道 1.08 加压）。
  assert.deepEqual(potionRules("ashen", 100, 10, 51, "mage"), { healMult: 0.7, cap: 3, chase: 1.15, dmg: 1.2 });
  // 0.11.214：近战两职业的后段药水回复由 0.5 降到 0.23（法师走 healByClass 0.7 不受影响）。
  assert.deepEqual(potionRules("ashen", 100, 10, 51, "warrior"), { healMult: 0.23, cap: 1, chase: 1.15, dmg: 0.85 });
  // 常规档必须完全没有档位加成，否则历史数据不可比。
  const normal = DIFFICULTY_TIERS.find((row) => row.id === "normal");
  assert.equal(normal.hpMult, 1);
  assert.equal(normal.atkMult, 1);
  assert.equal(normal.eChance, undefined);
  assert.deepEqual(potionRules("normal", 100, 0, 51, "mage"), { healMult: 1, cap: -1, chase: 0, dmg: 1 });
});

test("输出头自报难度档口径", () => {
  assert.match(sim, /\[难度档\] \$\{DIFFICULTY_ID\}/);
  assert.match(sim, /首领追击 \$\{\s*tier\.chaseRate \|\| 0/, "输出头必须写追击倍率");
});
