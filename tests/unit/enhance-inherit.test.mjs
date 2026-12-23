// 0.11.244：换装强化继承（按部位）的口径守卫。
// 背景：强化原本绑在单件装备上，玩家只要把身上那件练到 +10 以上，后续所有掉落都「更不值得换」，
// 深层的成长（0.11.242 归一化 + 0.11.243 斜率）在真实游戏里完全不可见。
import { test } from "node:test";
import assert from "node:assert/strict";
import { ENHANCE_RULES } from "../../game/src/config.js";
import { enhanceInheritQuote } from "../../game/src/enhance-inherit.js";

const prev = (level) => ({ slot: "weapon", name: "旧剑", power: 100, enhance: level });
const next = (level = 0) => ({ slot: "weapon", name: "新剑", power: 160, enhance: level });

test("继承报价：工费按等级线性（+12 = 1800 金），金币够才可继承", () => {
  const quote = enhanceInheritQuote(prev(12), next(), 5000);
  assert.equal(quote.canInherit, true);
  assert.equal(quote.level, 12);
  assert.equal(quote.fee, 1800);
  const poor = enhanceInheritQuote(prev(12), next(), 100);
  assert.equal(poor.canInherit, false);
  assert.equal(poor.level, 12, "金币不足也要回填等级，UI 才能告诉玩家差多少钱");
  assert.match(poor.reason, /金币不足/);
});

test("没有可继承的东西时一律不收费：旧件无强化 / 新件已更强 / 空槽", () => {
  for (const quote of [
    enhanceInheritQuote(prev(0), next(), 99999),
    enhanceInheritQuote(prev(3), next(5), 99999),
    enhanceInheritQuote(null, next(), 99999),
    enhanceInheritQuote(prev(9), null, 99999)
  ]) {
    assert.equal(quote.canInherit, false);
    assert.equal(quote.fee, 0);
  }
});

test("等级上限与强化上限同源：超过 +15 的部分不继承、不计费", () => {
  const quote = enhanceInheritQuote(prev(99), next(), 999999);
  assert.equal(quote.level, ENHANCE_RULES.max);
  assert.equal(quote.fee, ENHANCE_RULES.max * 150);
});
