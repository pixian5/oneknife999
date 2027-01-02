// 0.11.520：商店 / 重铸 / 背包面板的货币显示统一走 fmtCount。
// 缺陷原型：重铸 +15 锁词缀报价 1728，按钮写「重铸 1728 金」，同屏 shopTip 却写「金币 12,345」；
// 买完东西 toast 的「剩余金币 12345」、拆解返还、商店失败原因也全是裸数字。
// 本组测试锁：懒包内所有商店/重铸/背包货币展示点都走 fmtCount，且大额报价的行为输出带千分位。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { enhanceInheritQuote } from "../../game/src/enhance-inherit.js";
import { enhanceQuote } from "../../game/src/config.js";
import { reforgeQuote } from "../../game/src/shop.js";
import { buyGoods, closeShop, reforgeEquipped, salvageItem } from "../../game/src/shop-ui.js";

const read = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");

const SHOP_UI = read("game/src/shop-ui.js");
const SHOP = read("game/src/shop.js");
const CONFIG = read("game/src/config.js");
const PANELS = read("game/src/render-hud-panels.js");
const MAIN = read("game/src/main.js");

test("shop-ui：购买/买满/重铸/拆解/兑换的日志与 toast 全部走 fmtCount", () => {
  assert.match(SHOP_UI, /import \{ fmtCount \} from "\.\/util\.js"/);
  for (const expected of [
    "-${fmtCount(purchase.price)} 印记",
    "花费 ${fmtCount(quote.price)} 金币",
    "剩余金币 ${fmtCount(state.player.gold)}",
    "花费 ${fmtCount(purchase.price)} 金币购买",
    "消耗 ${fmtCount(quote.cost)} 金币与 ${fmtCount(quote.scrollNeeded)} 张词缀重铸卷",
    "返还 ${fmtCount(materials)} 黑铁矿石与 ${fmtCount(gold)} 金币",
    "+${fmtCount(materials)} 黑铁矿石 · +${fmtCount(gold)} 金币",
    "与 ${fmtCount(gold)} 金币"
  ]) {
    assert.ok(SHOP_UI.includes(expected), `shop-ui 缺少格式化文案：${expected}`);
  }
  for (const raw of [
    /剩余金币 \$\{state\.player\.gold\}/,
    /花费 \$\{quote\.price\} 金币/,
    /花费 \$\{purchase\.price\} 金币/,
    /消耗 \$\{quote\.cost\} 金币/,
    /返还 \$\{materials\} 黑铁矿石与 \$\{gold\} 金币/,
    /与 \$\{gold\} 金币/,
    /-\$\{purchase\.price\} 印记/
  ]) {
    assert.equal(raw.test(SHOP_UI), false, `shop-ui 仍有裸货币插值：${raw}`);
  }
});

test("shop.js：兑换说明与不足原因走 fmtCount，大额重铸报价不再裸露", () => {
  assert.match(SHOP, /import \{ fmtCount \} from "\.\/util\.js"/);
  for (const expected of [
    "首领印记兑换（${fmtCount(MARKS_SET_PRICE)} 印记）",
    "首领印记不足（需要 ${fmtCount(MARKS_SET_PRICE)}，当前 ${fmtCount(marks)}）",
    "金币不足（需要 ${fmtCount(price)}）",
    "金币不足（每瓶 ${fmtCount(unit)}，当前 ${fmtCount(gold)}）",
    "缺少词缀重铸卷 ×${fmtCount(scrollNeeded)}",
    "金币不足（需要 ${fmtCount(cost)}）"
  ]) {
    assert.ok(SHOP.includes(expected), `shop.js 缺少格式化文案：${expected}`);
  }
  for (const raw of [
    /首领印记兑换（\$\{MARKS_SET_PRICE\} 印记）/,
    /首领印记不足（需要 \$\{MARKS_SET_PRICE\}，当前 \$\{marks\}）/,
    /金币不足（需要 \$\{price\}）/,
    /金币不足（每瓶 \$\{unit\}，当前 \$\{gold\}）/,
    /金币不足（需要 \$\{cost\}）/
  ]) {
    assert.equal(raw.test(SHOP), false, `shop.js 仍有裸货币插值：${raw}`);
  }
});

test("render-hud-panels：商店价格 / 印记 / 重铸 / 继承工费统一 fmtCount", () => {
  for (const expected of [
    "工费 ${fmtCount(inheritQuote.fee)} 金",
    "还差 ${fmtCount(need)} 枚印记 · 首领每次 +${fmtCount(BOSS_MARKS_GAIN)}",
    "${fmtCount(MARKS_SET_PRICE)} 印记",
    "深层军需 ${fmtCount(DEEP_POTION_PRICE)}（城镇 ${fmtCount(good.price)}）",
    'aria-label="${good.name} · ${full ? "已带满" : `${fmtCount(price)} 金币`}"',
    "重铸 ${fmtCount(quote.cost)} 金",
    "消耗 ${fmtCount(quote.cost)} 金币 + ${fmtCount(quote.scrollNeeded)} 张词缀重铸卷"
  ]) {
    assert.ok(PANELS.includes(expected), `面板缺少格式化展示：${expected}`);
  }
  for (const raw of [
    /工费 \$\{inheritQuote\.fee\} 金/,
    /还差 \$\{need\} 枚印记/,
    /aria-label="\$\{owned \? `已兑换 \$\{def\.name\}` : `\$\{def\.name\} · \$\{MARKS_SET_PRICE\} 印记`\}"/,
    /\$\{MARKS_SET_PRICE\} 印记<\/button>/,
    /深层军需 \$\{DEEP_POTION_PRICE\}（城镇 \$\{good\.price\}）/,
    /\$\{price\} 金币/,
    /重铸 \$\{quote\.cost\} 金/,
    /消耗 \$\{quote\.cost\} 金币/
  ]) {
    assert.equal(raw.test(PANELS), false, `面板仍有裸货币插值：${raw}`);
  }
});

test("重铸报价过千时，失败原因带千分位（+15 四词缀锁词缀 = 1,728）", () => {
  const item = {
    slot: "weapon",
    name: "测试长锋",
    enhance: 15,
    affixes: [
      { key: "attack", label: "攻击", value: 10 },
      { key: "hp", label: "生命", value: 10 },
      { key: "defense", label: "防御", value: 1 },
      { key: "regen", label: "恢复", value: 1, percent: true }
    ]
  };
  const poor = reforgeQuote(item, { gold: 0, scrolls: 1, lockIndex: 0 });
  assert.equal(poor.cost, 1728);
  assert.equal(poor.canReforge, false);
  assert.equal(poor.reason, "金币不足（需要 1,728）");
});

test("强化继承工费过千时，原因带千分位（+15 = 2,250）", () => {
  const poor = enhanceInheritQuote({ enhance: 15 }, { enhance: 0 }, 0);
  assert.equal(poor.fee, 2250);
  assert.equal(poor.canInherit, false);
  assert.equal(poor.reason, "金币不足（继承 +15 需要 2,250）");
});

test("强化报价过千时，失败原因带千分位（+14 → +15 = 30,653）", () => {
  assert.match(CONFIG, /import \{ fmtCount \} from "\.\/util\.js"/);
  assert.ok(CONFIG.includes("金币不足（需要 ${fmtCount(cost)}）"));
  assert.equal(/金币不足（需要 \$\{cost\}）/.test(CONFIG), false);
  const poor = enhanceQuote({ slot: "weapon", enhance: 14 }, 0, [{ slot: "material" }]);
  assert.equal(poor.cost, 30653);
  assert.equal(poor.canEnhance, false);
  assert.equal(poor.reason, "金币不足（需要 30,653）");
});

function makeCtx(state, out) {
  return {
    state,
    nearTown: () => true,
    showToast: (text) => out.toasts.push(text),
    renderAll: () => {},
    logDebug: () => {},
    logInfo: () => {},
    logWarn: () => {},
    log: (text) => out.logs.push(text),
    persistGame: () => {},
    sfx: { pickup: () => {}, enhanceSuccess: () => {}, enhanceFail: () => {}, salvage: () => {} },
    textAt: () => {},
    floatYAbovePlayer: () => 0,
    activeHero: () => ({}),
    setPaused: () => {},
    pauseState: {},
    getState: () => state
  };
}

test("shop-ui 购买：剩余金币与已有数量带千分位（12345 → 12,255）", () => {
  const state = {
    shopOpen: true,
    currentMapId: "village-1",
    potionCap: -1,
    inventory: [],
    player: { gold: 12345, potion: 999, reforgeScroll: 0, marks: 0, equipment: {}, level: 1 }
  };
  const out = { logs: [], toasts: [] };
  buyGoods(makeCtx(state, out), "potion");
  assert.equal(state.player.gold, 12255);
  assert.ok(
    out.logs.some((line) => line.includes("花费 90 金币购买") && line.includes("生命药水 ×1,000")),
    out.logs.join("\n")
  );
  assert.ok(
    out.toasts.some((text) => text.includes("剩余金币 12,255")),
    out.toasts.join("\n")
  );
});

test("shop-ui 重铸：日志里的 1,728 金币与同屏 shopTip 同口径", () => {
  const item = {
    id: "w1",
    slot: "weapon",
    name: "测试长锋",
    quality: "orange",
    color: "#f0a030",
    power: 200,
    enhance: 15,
    affixes: [
      { key: "attack", label: "攻击", value: 10 },
      { key: "hp", label: "生命", value: 10 },
      { key: "defense", label: "防御", value: 1 },
      { key: "regen", label: "恢复", value: 1, percent: true }
    ]
  };
  const state = {
    shopOpen: true,
    currentMapId: "village-1",
    inventory: [],
    reforgeLocks: { weapon: 0 },
    player: { gold: 3000, potion: 0, reforgeScroll: 1, marks: 0, equipment: { weapon: item }, level: 1 }
  };
  const out = { logs: [], toasts: [] };
  reforgeEquipped(makeCtx(state, out), "weapon");
  assert.equal(state.player.gold, 3000 - 1728);
  assert.ok(
    out.logs.some((line) => line.includes("消耗 1,728 金币与 1 张词缀重铸卷")),
    out.logs.join("\n")
  );
});

test("shop-ui 拆解：返还 2,500 金币在日志与 toast 都带千分位", () => {
  const item = { id: "w2", slot: "weapon", name: "重器", quality: "orange", color: "#f0a030", power: 500, value: 25000 };
  const state = {
    shopOpen: true,
    currentMapId: "village-1",
    inventory: [item],
    player: { gold: 100, potion: 0, reforgeScroll: 0, marks: 0, equipment: {}, level: 1 }
  };
  const out = { logs: [], toasts: [] };
  salvageItem(makeCtx(state, out), "w2");
  assert.equal(state.player.gold, 2600);
  assert.ok(
    out.logs.some((line) => line.includes("返还 1 黑铁矿石与 2,500 金币")),
    out.logs.join("\n")
  );
  assert.ok(
    out.toasts.some((text) => text.includes("获得基础材料与 2,500 金币")),
    out.toasts.join("\n")
  );
});

test("main：深层补给点首次提示药水价走 DEEP_POTION_PRICE / POTION_PRICE，不再写死 72/90", () => {
  assert.match(MAIN, /\bPOTION_PRICE,/, "main.js 应从 config.js 导入 POTION_PRICE");
  assert.ok(
    MAIN.includes(
      '深层补给点：站进去按 ${keyLabel("pickup")} 开杂货商补药（${fmtCount(DEEP_POTION_PRICE)} 金币/瓶，城镇 ${fmtCount(POTION_PRICE)}）'
    ),
    "main.js 深层首次进层提示应使用 fmtCount(DEEP_POTION_PRICE) / fmtCount(POTION_PRICE)"
  );
  assert.equal(/开杂货商补药（72 金币\/瓶，城镇 90）/.test(MAIN), false, "main.js 深层首次进层提示仍写死 72/90 药水价");
});

test("shop-ui 非城镇防御分支：单买/买满被拒关店后必须回收 shop 暂停", () => {
  for (const goodId of ["potion", "potion-bulk"]) {
    const state = {
      shopOpen: true,
      currentMapId: "village-1",
      potionCap: -1,
      inventory: [],
      player: { gold: 500, potion: 0, reforgeScroll: 0, marks: 0, equipment: {}, level: 1 }
    };
    const out = { logs: [], toasts: [] };
    const pauseCalls = [];
    const pauseState = { paused: true, reason: "shop" };
    const ctx = {
      ...makeCtx(state, out),
      nearTown: () => false,
      pauseState,
      setPaused: (paused) => {
        pauseCalls.push(paused);
      }
    };
    buyGoods(ctx, goodId);
    assert.equal(state.shopOpen, false, `${goodId}：离开城镇后商店应关闭`);
    assert.equal(state.player.gold, 500, `${goodId}：被拒时不能扣钱`);
    assert.deepEqual(pauseCalls, [false], `${goodId}：商店关闭后没回收 reason=shop 的暂停，世界会冻死`);
  }
});

test("shop-ui closeShop：商店已关但暂停仍停在 shop 时也要回收暂停", () => {
  const state = {
    shopOpen: false,
    currentMapId: "village-1",
    inventory: [],
    player: { gold: 0, potion: 0, reforgeScroll: 0, marks: 0, equipment: {}, level: 1 }
  };
  const out = { logs: [], toasts: [] };
  const pauseCalls = [];
  const ctx = {
    ...makeCtx(state, out),
    pauseState: { paused: true, reason: "shop" },
    setPaused: (paused) => pauseCalls.push(paused)
  };
  closeShop(ctx);
  assert.deepEqual(pauseCalls, [false], "closeShop 看到 shopOpen=false 就早退，没解掉残留的 shop 暂停");
});
