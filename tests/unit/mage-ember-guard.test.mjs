// 0.11.200 单测：法师「余烬护体」被动配置与主循环接线。
// UI 端行为由 tests/ui-mage-ember-guard.cjs 覆盖，这里守三件容易回退的事：
//   1. 冷却只写在法师职业配置里，别把战士/道士也带上；
//   2. 主循环必须挂在唯一死亡收口 `if (hp <= 0) die()` 之前，否则只挡一部分死因；
//   3. 触发时必须清毒 + 给短无敌 + 起冷却（少一条就等于白触发）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const mage = read("game/src/classes/mage.js");
const warrior = read("game/src/classes/warrior.js");
const taoist = read("game/src/classes/taoist.js");
const main = read("game/src/main.js");

test("法师职业配置声明余烬护体，冷却 45 秒", () => {
  assert.match(mage, /emberGuard:\s*\{\s*cooldown:\s*45\s*\}/, "法师应配置 emberGuard.cooldown = 45");
});

test("战士与道士不带余烬护体", () => {
  assert.equal(/emberGuard/.test(warrior), false, "战士不应有 emberGuard 配置");
  assert.equal(/emberGuard/.test(taoist), false, "道士不应有 emberGuard 配置");
});

test("余烬护体挂在死亡收口之前", () => {
  const guard = main.indexOf("tryEmberGuard();");
  const dieCall = main.indexOf("if (state.player.hp <= 0) die();");
  assert.ok(guard > 0, "主循环应调用 tryEmberGuard()");
  assert.ok(dieCall > 0, "主循环应保留 die() 收口");
  assert.ok(guard < dieCall, "tryEmberGuard() 必须在 die() 之前，才能兜住地面危险区/中毒/普攻全部死因");
});

test("触发时清毒 + 短无敌 + 起冷却", () => {
  const body = main.slice(main.indexOf("export function tryEmberGuard()"));
  assert.match(body.slice(0, 1200), /state\.player\.poison = 0/, "触发时应驱散中毒");
  assert.match(body.slice(0, 1200), /state\.player\.invulnerable = Math\.max/, "触发时应给短无敌");
  assert.match(body.slice(0, 1200), /state\.player\.emberGuardCd = cd/, "触发时应起冷却");
  assert.match(body.slice(0, 1200), /state\.player\.hp = 1/, "触发时应留 1 血");
});

test("冷却来自职业配置，缺省为 0（其他职业天然关闭）", () => {
  const body = main.slice(main.indexOf("export function emberGuardCooldown()"));
  assert.match(body.slice(0, 400), /activeHero\(\)\?\.emberGuard\?\.cooldown/, "冷却时长应读当前职业配置");
  assert.match(body.slice(0, 400), /\|\|\s*0/, "没有该配置的职业应返回 0");
});
