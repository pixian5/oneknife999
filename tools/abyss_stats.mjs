// 深层档位体检：打印指定层的有效属性（普通/深渊攻击、回响攻击与单次承伤、sting 伤害、回响 HP）。
// 用法：node tools/abyss_stats.mjs 321 322 ...（缺省打印 321–330）
//
// 0.11.220：修正口径——回响（首领）攻击必须先过 capAbyssBossAttack（F231 起硬上限 1,500），
// 与 main.js `bossScaled.attack = capAbyssBossAttack(state?.abyssFloor, bossScaled.attack)` 同源。
// 之前这里打印的是未封顶值（321 层 1,713），比线上真实值（1,500）高约 14%，
// 直接看这张表会误判「深层能不能活一下」。同时新增两列：
//   · 满血%：单次承伤占毕业满血（默认 1400，可用 BODY_HP 覆盖）的比例，>100% 即一击必杀；
//   · 怪满血%：普通 / 深渊杂兵单次承伤比例，用来判断「清怪段是否也已经一击必杀」。
import { buildAbyssMap } from "../game/src/maps.js";
import { abyssMultipliers, capAbyssBossAttack } from "../game/src/endgame.js";
import { computeIncomingDamage } from "../game/src/combat.js";

const BODY_HP = Math.max(1, Number(process.env.BODY_HP ?? 1400) || 1400);
const DEFENSE = Math.max(0, Number(process.env.BODY_DEFENSE ?? 26) || 26);

const floors = process.argv.slice(2).map(Number);
const list = floors.length ? floors : Array.from({ length: 10 }, (_, i) => 321 + i);
console.log(`毕业口径：满血 ${BODY_HP} / 防御 ${DEFENSE}；回响攻击已过 capAbyssBossAttack（F231+ 上限 1,500）`);
console.log("层 | 危险区 | 普通攻 | 深渊攻 | 回响攻 | 单次承伤 | 满血% | 怪满血% | 3击 | sting | 回响HP | 间隔");
for (const f of list) {
  const m = buildAbyssMap(f);
  const mult = abyssMultipliers(f);
  const normals = m.monsterTypes.filter((t) => !t.deepTuned).map((t) => Math.round(t.attack * mult.attack));
  const deeps = m.monsterTypes.filter((t) => t.deepTuned).map((t) => Math.round(t.attack * mult.attack));
  // 0.11.220：先乘档位倍率再封顶，顺序与 main.js 一致。
  const bossAtk = capAbyssBossAttack(f, Math.round(m.boss.attack * mult.attack));
  const hit = computeIncomingDamage({ attack: bossAtk, attackerLevel: 41, defense: DEFENSE });
  const mobHit = computeIncomingDamage({ attack: Math.max(...normals), attackerLevel: 41, defense: DEFENSE });
  const sting = Math.round(hit * 1.164 * (m.boss.hazardDamageMult ?? 1));
  const bossHp = Math.round(m.boss.hp * mult.hp);
  const pct = (value) => `${((value / BODY_HP) * 100).toFixed(0)}%`;
  console.log(
    [
      f,
      m.boss.specialKind,
      Math.max(...normals),
      deeps.length ? Math.max(...deeps) : "-",
      bossAtk,
      hit,
      pct(hit),
      pct(mobHit),
      `×3=${hit * 3}`,
      sting,
      bossHp,
      m.boss.specialInterval.toFixed(2)
    ].join(" | ")
  );
}
