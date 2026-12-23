// 0.11.227 模拟器「模板档 / 规则档」分离契约。
// 背景：0.11.226 发现深层「档位倒挂」（烬火战士 9.8 死/层 > 灰烬 7.9），
// 但无法判断是「规则更难」还是「该档玩家装备更差」。加 TEMPLATE_TIER 后可以四组正交对照。
// 这里锁三件事：开关存在且夹在合法档位、百图段前切到模板档、百图段结束必须切回目标档。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sim = readFileSync(new URL("../balance-sim.mjs", import.meta.url), "utf8");

test("TEMPLATE_TIER 开关存在，且与目标档不同才生效", () => {
  assert.match(sim, /const TEMPLATE_TIER = String\(process\.env\.TEMPLATE_TIER \|\| ""\);/);
  assert.match(sim, /if \(TEMPLATE_TIER && TEMPLATE_TIER !== TARGET_TIER\) applyTier\(TEMPLATE_TIER\);/);
});

test("模板档必须在百图段开始前切换，并在返回前切回目标档（否则深层会按错档跑）", () => {
  const switchIn = sim.indexOf("if (TEMPLATE_TIER && TEMPLATE_TIER !== TARGET_TIER) applyTier(TEMPLATE_TIER);");
  const switchBack = sim.indexOf("if (TEMPLATE_TIER && TEMPLATE_TIER !== TARGET_TIER) applyTier(TARGET_TIER);");
  const mapLoop = sim.indexOf("for (let index = TIER_CARRY > 0 ? Math.min(TIER_SKIP, MAX_MAPS) : 0; index < MAX_MAPS; index += 1)");
  assert.ok(switchIn > 0 && switchBack > switchIn, "必须有「切到模板档」和「切回目标档」两处，且顺序正确");
  assert.ok(mapLoop > switchIn && mapLoop < switchBack, "百图循环必须夹在两次切换之间");
});

test("模拟器不把 TEMPLATE_TIER 写进产物（只影响测试口径）", () => {
  const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
  assert.doesNotMatch(main, /TEMPLATE_TIER/);
});
