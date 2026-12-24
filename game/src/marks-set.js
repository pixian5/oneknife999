// 首领印记兑换的八件「烬誓·过渡橙装」数据表。
// 0.11.245：从 config.js 移出 —— 只有懒包 shop.js / render-hud-panels.js 用它，
// 留在 vendor 里等于把 8 件装备的名字和词缀白送给首屏。
export const MARKS_SET_PRICE = 800;
// 0.11.300：击破一个首领层发的印记数。与 `combat.js` 的 `computeKillReward` 同值，
// 商店能据此把「还差 680 枚」翻成「约再打 20 个首领」——玩家真正算不出来的是这一步。
// 不能把常量搬进 combat.js 让两边共享：combat.js 在主包，import 懒包模块会把整张套装表拉进首屏。
export const BOSS_MARKS_GAIN = 35;
export const MARKS_SET = [
  {
    slot: "weapon",
    name: "烬誓·过渡长锋",
    power: 210,
    affixes: [
      { group: "主属性", key: "attack", label: "攻击", value: 28 },
      { group: "生存", key: "hp", label: "生命", value: 80 }
    ]
  },
  {
    slot: "armor",
    name: "烬誓·过渡胸甲",
    power: 170,
    affixes: [
      { group: "生存", key: "hp", label: "生命", value: 120 },
      { group: "生存", key: "defense", label: "防御", value: 6 }
    ]
  },
  {
    slot: "helmet",
    name: "烬誓·过渡面甲",
    power: 140,
    affixes: [
      { group: "生存", key: "hp", label: "生命", value: 90 },
      { group: "生存", key: "defense", label: "防御", value: 4 }
    ]
  },
  {
    slot: "neck",
    name: "烬誓·过渡颈环",
    power: 120,
    affixes: [
      { group: "主属性", key: "attack", label: "攻击", value: 16 },
      { group: "生存", key: "hp", label: "生命", value: 70 }
    ]
  },
  {
    slot: "boots",
    name: "烬誓·过渡战靴",
    power: 110,
    affixes: [
      { group: "生存", key: "hp", label: "生命", value: 60 },
      { group: "资源", key: "regen", label: "恢复", value: 2, percent: true }
    ]
  },
  {
    slot: "belt",
    name: "烬誓·过渡束带",
    power: 105,
    affixes: [
      { group: "生存", key: "hp", label: "生命", value: 70 },
      { group: "生存", key: "defense", label: "防御", value: 3 }
    ]
  },
  {
    slot: "medal",
    name: "烬誓·过渡勋章",
    power: 95,
    affixes: [
      { group: "主属性", key: "attack", label: "攻击", value: 12 },
      { group: "生存", key: "defense", label: "防御", value: 3 }
    ]
  },
  {
    slot: "talisman",
    name: "烬誓·过渡玉佩",
    power: 95,
    affixes: [
      { group: "主属性", key: "attack", label: "攻击", value: 10 },
      { group: "生存", key: "hp", label: "生命", value: 50 }
    ]
  }
];
