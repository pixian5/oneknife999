// 0.10.45：taoist 职业完整数值/技能配置，由 config.js 在选定职业时动态加载。
export default {
  name: "道士",
  glyph: "符",
  color: "#a88ce3",
  subtitle: "持续输出 · 治疗 · 召唤",
  hp: 280,
  resource: 160,
  resourceName: "符力",
  attack: 30,
  defense: 16,
  speed: 210,
  range: 185,
  cooldown: 0.74,
  skills: [
    {
      name: "蚀骨咒",
      cost: 18,
      cd: 6,
      damage: 1.1,
      range: 205,
      kind: "削弱",
      desc: "对锁定目标施放蚀骨咒，造成 110% 道术伤害并积累一刀势能。"
    },
    {
      name: "召唤骨卫",
      cost: 35,
      cd: 20,
      damage: 0.8,
      range: 180,
      kind: "召唤",
      desc: "在身边召唤骨卫：单强 1 只（40% 伤害，12 秒）或双弱 2 只（各 22%，10 秒），自动跟随索敌。"
    },
    {
      name: "生息法阵",
      cost: 50,
      cd: 15,
      damage: 0,
      range: 120,
      kind: "治疗",
      area: 120,
      areaLabel: "半径 4 格",
      desc: "在脚下展开 4 秒生息法阵：站在阵中每秒回复 8% 最大生命，离开立即失效。"
    },
    {
      name: "镇魂符",
      cost: 10,
      cd: 2,
      damage: 1.55,
      range: 220,
      kind: "爆发",
      desc: "向锁定目标发射镇魂符，造成 155% 道术伤害；中毒目标更容易被终结。"
    }
  ]
};
