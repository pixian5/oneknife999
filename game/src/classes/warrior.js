// 0.10.45：warrior 职业完整数值/技能配置，由 config.js 在选定职业时动态加载。
export default {
  name: "战士",
  glyph: "刃",
  color: "#e7b36b",
  subtitle: "贴身爆发 · 追击 · 承伤",
  hp: 350,
  resource: 100,
  resourceName: "怒气",
  attack: 33,
  defense: 22,
  speed: 218,
  range: 70,
  cooldown: 0.62,
  skills: [
    {
      name: "破甲斩",
      cost: 10,
      cd: 3,
      damage: 1.45,
      range: 90,
      kind: "破甲",
      desc: "斩击锁定目标，造成 145% 攻击伤害，并使目标防御降低 4%，最多 3 层，持续 3 秒。"
    },
    {
      name: "旋风扫",
      cost: 20,
      cd: 6,
      damage: 1.08,
      range: 125,
      kind: "范围",
      area: 125,
      areaLabel: "半径 4 格",
      desc: "以自身为中心横扫，最多命中 5 个敌人，每个目标承受 108% 攻击伤害。"
    },
    {
      name: "震地冲",
      cost: 25,
      cd: 12,
      damage: 1.25,
      range: 180,
      kind: "冲锋",
      desc: "向锁定目标突进最多 140 像素并击退，造成 125% 攻击伤害，突进瞬间获得 0.2 秒无敌。"
    },
    {
      name: "焚天斩",
      cost: 40,
      cd: 10,
      damage: 2.4,
      range: 105,
      kind: "爆发",
      desc: "对锁定目标施放重斩，造成 240% 攻击伤害；满破势时可被一刀时刻强化。"
    }
  ]
};
