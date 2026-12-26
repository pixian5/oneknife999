// 0.11.355：地面掉落日志补「比当前 ±M」。
// 背景：深层装备 100% 橙（颜色零信息）、平均 0.46 条词缀（条数也弱），
// 玩家决定「值不值得跑过去按 F」只剩战力这一条硬指标；背包格里的 ±N 必须捡起来才看得到。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { dropPowerCompare, effectiveItemPower } from "../../game/src/config.js";

const main = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");

test("更强给 +N、更弱给 −N、同级给「与当前同级」，数值口径与 effectiveItemPower 一致", () => {
  const current = { slot: "weapon", power: 100 };
  const better = { slot: "weapon", power: 180 };
  const worse = { slot: "weapon", power: 40 };
  const same = { slot: "weapon", power: 100 };
  assert.equal(dropPowerCompare(better, current), `，比当前 +${effectiveItemPower(better) - effectiveItemPower(current)}`);
  assert.equal(dropPowerCompare(worse, current), `，比当前 −${effectiveItemPower(current) - effectiveItemPower(worse)}`);
  assert.equal(dropPowerCompare(same, current), "，与当前同级");
});

test("空位给「该部位空着」；非装备（无 slot / 无 power）不产出任何文案", () => {
  assert.equal(dropPowerCompare({ slot: "weapon", power: 120 }, null), "，该部位空着");
  assert.equal(dropPowerCompare({ name: "金币袋", quality: "white" }, null), "", "金币袋/药水没有 slot，不能带战力差");
  assert.equal(dropPowerCompare({ slot: "weapon" }, { slot: "weapon", power: 10 }), "", "没有 power 字段的条目直接跳过");
});

test("掉落日志真的把这段文案接上了（不是只有纯函数在空转）", () => {
  assert.match(main, /dropPowerCompare\(item, state\.player\.equipment\?\.\[item\.slot\]\)/, "spawnDrop 必须按部位取当前装备再比");
  assert.match(main, /\$\{tier\}\$\{affixTag\}\$\{powerTag\}，/, "顺序必须是 档位 → 词缀条数 → 战力差 → 拾取提示");
});
