// 0.11.197 灰烬档第三层差异：精英必掉 + 掉落装备必带专属词缀。
// 锁四件事：
//   1. 灰烬档精英掉落次数保底 1（注入「必不出」的骰子也必须是 1），常规档仍是原 42% 口径；
//   2. 保底不改首领 / 普通怪口径；
//   3. rollAffixes 的 guaranteeExtra 在「一条专属都没抽到」时补齐一条，且只补一条；
//   4. spawnDrop 只在「灰烬 + 精英」时把 guaranteeExtraAffix 打开（不能变成全档位白送词缀）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { rollAffixes, rollDropCountFor } from "../../game/src/drops.js";
import { ASHEN_AFFIX_POOL } from "../../game/src/config.js";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const neverDrops = () => 0.99; // 0.99 ≥ 0.42 → 常规口径下必定 0 次

test("灰烬档精英保底掉 1 次，常规档维持 42% 口径", () => {
  const elite = { name: "铜甲尸", elite: { affixes: [] } };
  assert.equal(rollDropCountFor({ source: elite, difficultyId: "ashen", random: neverDrops }), 1);
  assert.equal(rollDropCountFor({ source: elite, difficultyId: "normal", random: neverDrops }), 0);
  assert.equal(rollDropCountFor({ source: elite, difficultyId: "ember", random: neverDrops }), 0);
});

test("保底不影响首领与普通怪口径", () => {
  const boss = { name: "裂碑领主", boss: true };
  const normal = { name: "灰烬鼠" };
  assert.equal(rollDropCountFor({ source: boss, difficultyId: "ashen", random: neverDrops }), 2);
  assert.equal(rollDropCountFor({ source: normal, difficultyId: "ashen", random: neverDrops }), 0);
});

test("guaranteeExtra 在没抽到专属词缀时补一条，且只补一条", () => {
  const pool = ASHEN_AFFIX_POOL;
  // 骰子序列 [抽词缀下标=0（基础池「攻击」）, 数值倍率=0.5, 补齐下标=0（收割）, 数值倍率=0.5]：
  // 第一次抽取只拿到基础词缀 → 必须由补齐逻辑兜住一条专属词缀。
  const seq = [0, 0.5, 0, 0.5];
  let cursor = 0;
  const dice = () => seq[cursor++ % seq.length];
  const withGuarantee = rollAffixes({ level: 30, count: 1, extraPool: pool, guaranteeExtra: true, random: dice });
  const ashenRows = withGuarantee.filter((row) => pool.some((entry) => entry.key === row.key));
  assert.equal(ashenRows.length, 1, `应恰好补 1 条专属词缀，实际 ${ashenRows.length}`);
  assert.equal(withGuarantee.length, 2, "补齐后应为「1 基础 + 1 专属」两条");
  // 同一条词缀不能出现两次（「灰烬」组同样受同组最多 1 条约束）。
  const keys = withGuarantee.map((row) => row.key);
  assert.equal(new Set(keys).size, keys.length, `词缀 key 重复：${keys.join(",")}`);
});

test("guaranteeExtra 不会给非灰烬池加词缀", () => {
  const empty = rollAffixes({ level: 10, count: 0, extraPool: [], guaranteeExtra: true, random: () => 0.99 });
  assert.deepEqual(empty, [], "没有 extraPool 时保底不应凭空造词缀");
});

test("spawnDrop 只在灰烬 + 精英时打开保底词缀", () => {
  // 0.11.201：灰烬通关抽取也要必带专属词缀，所以保底开关多了 forceEquipment 一条入口。
  assert.match(main, /guaranteeExtraAffix: difficulty\.id === "ashen" && Boolean\(source\?\.elite \|\| forceEquipment\)/);
  assert.match(main, /const dropRolls = rollDropCountFor\(\{ source: target, difficultyId: difficulty\.id, guideFirstKill \}\);/);
});
