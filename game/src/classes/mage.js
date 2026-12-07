// 0.10.45：mage 职业完整数值/技能配置，由 config.js 在选定职业时动态加载。
export default {
  name: "法师",
  glyph: "焰",
  color: "#78b6ec",
  subtitle: "远程群攻 · 区域控制 · 清怪",
  hp: 235,
  resource: 240,
  resourceName: "法力",
  attack: 41,
  defense: 10,
  speed: 205,
  range: 220,
  // 0.8.40 F4（部分）：0.86 → 0.76。法师攻速最慢，深度 100 的首领战（~49 刀）会顶到 42s，
  // 超出「首领 12–40s」的设计上限；回调到 0.76 后 37s，与战士/道士同区间。
  cooldown: 0.76,
  // 0.10.90：法师技能栏扩到 6 槽；第 6 槽预留给雷狱，当前仍只有 5 个已实现技能。
  slotCount: 6,
  skills: [
    {
      name: "雷矛术",
      cost: 14,
      cd: 2.5,
      damage: 1.65,
      range: 260,
      kind: "穿透",
      desc: "向锁定目标射出雷矛，沿直线穿透最多 3 个敌人，每个承受 165% 魔法伤害；可在 9 格内施放。"
    },
    {
      name: "焰痕地带",
      cost: 35,
      cd: 10,
      damage: 1.15,
      range: 180,
      kind: "范围",
      area: 180,
      areaLabel: "半径 6 格",
      desc: "以自身为中心铺开焰痕，范围内最多 5 个敌人承受 115% 魔法伤害。"
    },
    {
      name: "烈焰震环",
      cost: 25,
      cd: 12,
      damage: 1.2,
      range: 125,
      kind: "范围",
      area: 125,
      areaLabel: "半径 4 格",
      desc: "向周围爆开烈焰，造成 120% 魔法伤害并推开近身敌人。"
    },
    {
      name: "天火陨星",
      cost: 90,
      cd: 18,
      damage: 3.1,
      range: 300,
      kind: "爆发",
      desc: "召下天火锁定目标，造成 310% 魔法伤害；满破势时获得额外爆发。"
    },
    {
      // 0.10.89：补上设计表的炎弹术。追加在第 5 槽，旧档前 4 槽技能等级不移位。
      name: "炎弹术",
      cost: 8,
      cd: 1.2,
      damage: 1.0,
      range: 260,
      kind: "炎弹",
      desc: "凝聚炎弹射向锁定目标，造成 100% 魔法伤害并附加 3 秒灼烧；可与火球普攻交替施放。"
    }
  ]
};
