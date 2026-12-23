// 0.11.230 复活血量口径契约：线上 die() 直接走 loadMap(mapId, x, y, true, true)，
// loadMap 里统一 `state.player.hp = playerMaxHp()` —— 复活是**满血 + 满资源 + 3 秒无敌 + 清毒**。
// 「55% 血 / 45% 资源」是 0.4.4 就已删除的误导性死代码，但 balance-sim 一直沿用，
// 导致复活后更容易连续死亡、深层死亡数被系统性高估。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");
const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");

test("线上复活是满血：die() 走 loadMap，loadMap 内把 hp 重置为上限", () => {
  // die() 必须调 loadMap（不再自己赋 55% 血）。
  assert.match(main, /loadMap\(mapId, safeSpawn\.x, safeSpawn\.y, true, true\);/);
  // loadMap 内统一重置：满血 + 满资源 + 3 秒无敌。
  assert.match(main, /state\.player\.hp = playerMaxHp\(\);/);
  assert.match(main, /state\.player\.resource = activeHero\(\)\.resource;/);
  assert.match(main, /state\.player\.invulnerable = 3;/);
});

test("模拟器默认按满血复活，且保留 DEATH_HEAL=0 的旧口径对照", () => {
  assert.match(sim, /const deathHeal = process\.env\.DEATH_HEAL === "0" \? 0\.55 : 1;/);
  assert.match(sim, /player\.hp = Math\.round\(maxHp\(player\) \* deathHeal\);/);
  // 默认口径下资源也回满。
  assert.match(sim, /player\.resource = player\.hero\.resource \* \(deathHeal === 1 \? 1 : 0\.45\);/);
});

test("handleDeath 不再硬编码 0.55 血量", () => {
  const hardcoded = sim
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .filter((line) => /maxHp\(player\) \* 0\.55/.test(line));
  assert.equal(hardcoded.length, 0, "复活血量不应硬编码 0.55");
});
