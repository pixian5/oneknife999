// 0.11.457：被动目录是「纯文档」，运行时只需要 id 列表。
// 首屏预算只剩 1,170B，值型中文描述（合计约 900B raw）绝不能再回到运行时。
// 这条测试就是那道闸门：谁把描述塞回 PASSIVE_IDS 的值里，它会立刻红。
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PASSIVE_IDS } from "../../game/src/monster-abilities.js";

const SRC = readFileSync(new URL("../../game/src/monster-abilities.js", import.meta.url), "utf8");

test("PASSIVE_IDS 是字符串数组（不是 id → 描述的对象）", () => {
  assert.ok(Array.isArray(PASSIVE_IDS), "必须是数组");
  assert.equal(PASSIVE_IDS.length, 18, "18 个被动 id");
  for (const id of PASSIVE_IDS) {
    assert.equal(typeof id, "string", `元素必须是字符串：${id}`);
    assert.match(id, /^[a-zA-Z]+$/, `id 只能是 ASCII 单词：${id}`);
  }
});

test("源码里不得再把中文描述写成对象值", () => {
  const block = SRC.slice(SRC.indexOf("export const PASSIVE_IDS"), SRC.indexOf("// ============ 行为表"));
  const bad = [...block.matchAll(/^\s*[a-zA-Z]+:\s*"/gm)].map((m) => m[0].trim());
  assert.deepEqual(bad, [], `被动描述必须留在注释里，不能进运行时：${bad.join(" , ")}`);
});

test("描述仍然留在注释里（可读性不能退）", () => {
  assert.match(SRC, /\/\/ poison：命中叠加中毒层数/, "poison 描述要在注释里");
  assert.match(SRC, /\/\/ skillLock：短暂封锁玩家技能冷却/, "skillLock 描述要在注释里");
});
