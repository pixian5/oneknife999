// 深层档位体检：打印指定层的有效属性（普通/深渊攻击、回响攻击与单次承伤、sting 伤害、回响 HP）。
// 用法：node tools/abyss_stats.mjs 321 322 ...（缺省打印 321–330）
import { buildAbyssMap } from "../game/src/maps.js";
import { abyssMultipliers } from "../game/src/endgame.js";
import { computeIncomingDamage } from "../game/src/combat.js";

const floors = process.argv.slice(2).map(Number);
const list = floors.length ? floors : Array.from({ length: 10 }, (_, i) => 321 + i);
console.log("层 | 危险区 | 普通攻 | 深渊攻 | 回响攻 | 单次承伤 | 3击 | 4击 | sting | 回响HP | 间隔");
for (const f of list) {
  const m = buildAbyssMap(f);
  const mult = abyssMultipliers(f);
  const normals = m.monsterTypes.filter((t) => !t.deepTuned).map((t) => Math.round(t.attack * mult.attack));
  const deeps = m.monsterTypes.filter((t) => t.deepTuned).map((t) => Math.round(t.attack * mult.attack));
  const bossAtk = Math.round(m.boss.attack * mult.attack);
  const hit = computeIncomingDamage({ attack: bossAtk, attackerLevel: 41, defense: 26 });
  const sting = Math.round(hit * 1.164 * (m.boss.hazardDamageMult ?? 1));
  const bossHp = Math.round(m.boss.hp * mult.hp);
  console.log(
    [
      f,
      m.boss.specialKind,
      Math.max(...normals),
      deeps.length ? Math.max(...deeps) : "-",
      bossAtk,
      hit,
      `×3=${hit * 3}`,
      `×4=${hit * 4}`,
      sting,
      bossHp,
      m.boss.specialInterval.toFixed(2)
    ].join(" | ")
  );
}
