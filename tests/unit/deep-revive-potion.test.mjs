// 0.11.453：深层死亡复活补给 2 瓶（打断「药水耗尽 → 裸奔 → 再死」的死亡螺旋）。
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");

test("复活补给只在深层 + 死亡复活（keepBossHp）时生效，主线不受影响", () => {
  const block = main.slice(main.indexOf("复活补给"), main.indexOf("复活补给") + 900);
  assert.match(block, /keepBossHp/, "条件必须包含死亡复活");
  assert.match(block, /abyssFloor \|\| 0\) > 0/, "条件必须限定深层（abyssFloor > 0）");
  assert.match(block, /Math\.min\(2, potionRule\.cap\)/, "补到 2 瓶且不超过本层上限");
  assert.match(block, /state\.player\.potion = revivePotion/, "只补不削（已有更多药水时不动）");
});

test("复活补给不重置首访标记 / 不重复发层内补给", () => {
  // 层内一次性补给靠 abyssEntryFirstVisit 判首访，补给块必须在它之后且自己不动 visitedMaps。
  const supplyAt = main.indexOf("abyssEntryFirstVisit");
  const reviveAt = main.indexOf("复活补给");
  assert.ok(supplyAt > 0 && reviveAt > supplyAt, "复活补给要排在「首访补给」之后");
  const block = main.slice(reviveAt, reviveAt + 900);
  assert.doesNotMatch(block, /visitedMaps/, "复活补给不得改首访标记");
});
