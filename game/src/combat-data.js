// 《一刀999》战斗展示共享常量（0.10.24 首屏瘦身）。
//
// 背景：render.js 只为了画「攻击形态标签」和「精英词缀铭牌」两个查表，
// 却把 monster-abilities.js（22.8KB）与 elite.js（6KB）整份拖进首屏模块图。
// 这里把两张纯数据表抽出来，render 只依赖本文件；真正的战斗规则仍留在原模块，
// 由 main.js 在选职业 / 读档时按需 import（主菜单不加载）。

export const ATTACK_SHAPES = {
  normal: { label: "基础近战", multiHit: 1, rangeMult: 1, damageMult: 1, gateMult: 1 },
  // 多段连击：撕咬 / 连射 / 破军连斩 / 逐浪三斩 / 星骸斩。每段独立结算，总伤按 multiHit 均分。
  multi: { label: "多段连击", multiHit: 2, rangeMult: 1, damageMult: 0.92, gateMult: 1 },
  multi3: { label: "三段连击", multiHit: 3, rangeMult: 1, damageMult: 0.8, gateMult: 1 },
  // 蓄力重击：前摇更长、伤害更高、可击退（矿镐重击 / 重锤 / 神陨锤 / 铜棺砸击）。
  heavy: { label: "蓄力重击", multiHit: 1, rangeMult: 1.1, damageMult: 1.15, knockback: 20, windupMult: 1.45, gateMult: 1.35 },
  // 远程投掷：在更远距离出手（掷刃 / 投掷火石 / 冰弩 / 猎杀箭 / 雷羽 / 引魂灯 / 断界弹 / 魂火 / 怨火）。
  ranged: { label: "远程投掷", multiHit: 1, rangeMult: 1.6, damageMult: 0.85, gateMult: 1.15 },
  // 直线冲锋：向前突进并击退（晶角冲锋 / 魔血冲锋 / 礁壳冲撞 / 残甲冲撞 / 撕裂突进 / 跃袭 / 俯冲）。
  charge: { label: "冲锋", multiHit: 1, rangeMult: 1.35, damageMult: 1.1, knockback: 24, dash: 64, gateMult: 1.2 },
  // 范围横扫 / 震击（石戟横扫 / 帝陵戟 / 黄泉戟 / 金甲重踏 / 冰壳震荡）：命中范围更大。
  sweep: { label: "范围横扫", multiHit: 1, rangeMult: 1.5, damageMult: 1.05, gateMult: 1.1 },
  // 锁链拖拽：命中把玩家拉近（炼狱行刑者）。
  pull: { label: "锁链拖拽", multiHit: 1, rangeMult: 2.0, damageMult: 0.75, gateMult: 1.15 }
};

export const ELITE_AFFIXES = {
  enrage: { name: "狂怒", desc: "残血时攻速大增", color: "#f16d66" },
  guardian: { name: "护卫", desc: "为首领分摊伤害", color: "#78b6ec" },
  echo: { name: "回响", desc: "复制你的技能余波", color: "#c79bf0" },
  split: { name: "分裂", desc: "死亡后裂成两只弱体", color: "#e7b36b" },
  hunt: { name: "追猎", desc: "追击时移速更快", color: "#f0a35e" },
  hoard: { name: "守财", desc: "离开刷新点后减伤", color: "#e7c66b" },
  purge: { name: "净化", desc: "命中时驱散破势", color: "#dff3ff" },
  toxic: { name: "毒爆", desc: "死亡时留下毒区", color: "#8fc7a2" }
};
