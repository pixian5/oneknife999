// 0.10.29：首屏固定图种子（由 tools/gen-maps-seed.mjs 从 maps.js 自动生成，请勿手改）。
// 只含新档首图 ash_outskirts 及规则；其余 99 张图与完整顺序仍在 chunks/maps.js 懒包。
export const SEED_MAPS = {
  ash_outskirts: {
    id: "ash_outskirts",
    name: "灰烬村外",
    subtitle: "腐烬矿道",
    levelMin: 1,
    levelMax: 2,
    danger: "safe",
    dangerLabel: "村口保护",
    width: 2400,
    height: 1500,
    palette: {
      ground: "#21362a",
      road: "rgba(173, 147, 90, .12)",
      roadHi: "rgba(232, 206, 139, .15)",
      grid: "rgba(205, 219, 183, .035)",
      town: "rgba(98, 213, 198, .08)",
      townBorder: "rgba(98, 213, 198, .22)",
      special: "rgba(34, 64, 65, .42)",
      specialBorder: "rgba(231, 179, 107, .22)",
      water: "rgba(114, 173, 178, .16)"
    },
    townRect: {
      x: 150,
      y: 950,
      w: 360,
      h: 300
    },
    specialRect: {
      x: 1760,
      y: 230,
      w: 440,
      h: 370
    },
    paths: [[240, 1120, 780, 1040, 870, 760, 1270, 790, 1620, 820, 1650, 500, 2190, 330]],
    landmarks: [
      {
        type: "tower",
        x: 218,
        y: 1016,
        r: 18,
        color: "#4b6b55"
      },
      {
        type: "tower",
        x: 282,
        y: 1100,
        r: 18,
        color: "#4b6b55"
      },
      {
        type: "tower",
        x: 388,
        y: 1060,
        r: 18,
        color: "#4b6b55"
      },
      {
        type: "rock",
        x: 1870,
        y: 326,
        r: 25,
        color: "#354d4c"
      },
      {
        type: "rock",
        x: 2020,
        y: 394,
        r: 25,
        color: "#354d4c"
      },
      {
        type: "rock",
        x: 2150,
        y: 310,
        r: 25,
        color: "#354d4c"
      }
    ],
    landmarkLabels: [
      {
        text: "村口篝火",
        x: 214,
        y: 1190
      },
      {
        text: "裂碑矿道",
        x: 1908,
        y: 565
      }
    ],
    monsterTypes: [
      {
        name: "腐烬矿工",
        color: "#bd8b68",
        hp: 84,
        attack: 13,
        defense: 3,
        exp: 28,
        gold: 8,
        radius: 17,
        intro: "被矿尘侵蚀的旧矿工，会挥动沉重矿镐追击闯入者。",
        skills: ["矿镐重击：近身造成高额物理伤害", "矿尘护体：短暂提高防御"]
      },
      {
        name: "赤牙猎犬",
        color: "#ca6b63",
        hp: 68,
        attack: 17,
        defense: 2,
        exp: 32,
        gold: 10,
        radius: 15,
        intro: "速度很快的矿道猎犬，防御较低但近身攻击频繁。",
        skills: ["撕咬：连续两次快速攻击", "嗜血追踪：玩家低血时移速提高"]
      },
      {
        name: "裂脊尸卫",
        color: "#71898a",
        hp: 132,
        attack: 19,
        defense: 8,
        exp: 52,
        gold: 15,
        radius: 20,
        intro: "披着残破甲片的守卫，生命与防御高于同区怪物。",
        skills: ["残甲冲撞：命中后短暂减速", "尸甲：受到的首次伤害降低"]
      },
      {
        name: "灰烬侦察者",
        color: "#b49b61",
        hp: 104,
        attack: 22,
        defense: 4,
        exp: 48,
        gold: 18,
        radius: 16,
        intro: "在矿道外围巡游的斥候，攻击较高且体型灵活。",
        skills: ["投掷火石：远距离小范围伤害", "警戒号角：附近怪物短暂加攻"]
      }
    ],
    monsterSpawns: [
      [820, 560, 0],
      [1010, 700, 1],
      [1180, 510, 2],
      [1360, 820, 3],
      [1550, 610, 0],
      [1740, 510, 1],
      [1930, 690, 2],
      [2100, 850, 3],
      [920, 1040, 0],
      [1140, 1120, 1],
      [1430, 1040, 2],
      [1700, 1060, 3],
      [2010, 1110, 0],
      [690, 1140, 1],
      [1510, 420, 2],
      [1880, 390, 3]
    ],
    boss: {
      id: "boss-ash",
      name: "裂碑领主",
      color: "#e99b5f",
      hp: 720,
      attack: 30,
      defense: 12,
      exp: 480,
      gold: 260,
      radius: 34,
      x: 1980,
      y: 760,
      phases: 2,
      phase1Trigger: 0.55,
      specialInterval: 7,
      specialKind: "crack"
    },
    drops: [
      {
        name: "矿道旧刃",
        slot: "weapon",
        quality: "blue",
        glyph: "刀",
        power: 12,
        value: 22,
        color: "#78b6ec",
        desc: "攻击 12 · 破甲斩伤害 +3%"
      },
      {
        name: "灰烬护符",
        slot: "neck",
        quality: "purple",
        glyph: "玉",
        power: 18,
        value: 46,
        color: "#a88ce3",
        desc: "生命 +45 · 一刀充能 +4%"
      },
      {
        name: "矿脉战靴",
        slot: "boots",
        quality: "blue",
        glyph: "靴",
        power: 9,
        value: 28,
        color: "#78b6ec",
        desc: "防御 +8 · 移速 +4"
      },
      {
        name: "裂碑余烬",
        slot: "material",
        quality: "orange",
        glyph: "核",
        power: 0,
        value: 120,
        color: "#e7b36b",
        desc: "首领铸魂材料 · 可交易"
      }
    ],
    exits: [],
    stageNumber: 1,
    chapter: 1,
    chapterName: "灰烬边境",
    story: {
      chapterTitle: "第1章 · 灰烬边境",
      beatTitle: "001 · 异兆",
      premise: "灰烬矿脉复燃，失踪多年的守碑军开始袭击故乡。",
      objective: "调查异象，夺回裂碑钥印",
      summary: "疆域信标忽然熄灭，地底传来与玄烬心脏同频的震动。",
      speaker: "巡碑少女阿禾",
      dialogue: "「疆域信标忽然熄灭，地底传来与玄烬心脏同频的震动。」",
      reveal: "线索继续指向边军统领赫连烬"
    },
    tacticalPoints: [
      {
        id: "rest-ash_outskirts",
        kind: "rest",
        x: 760,
        y: 1270,
        radius: 62,
        name: "灰烬村外前线篝火",
        detail: "靠近篝火可恢复生命、资源并净化毒层"
      },
      {
        id: "cache-ash_outskirts",
        kind: "resource",
        x: 1570,
        y: 1230,
        radius: 70,
        name: "灰烬村外秘藏补给箱",
        detail: "靠近后按 F 搜索一次，获得药水、金币与首领印记"
      },
      {
        effect: "rally",
        name: "灰烬村外点燃警戒塔",
        detail: "按 F 点燃警戒塔，立即充满破势槽，准备下一轮爆发。",
        id: "site-1",
        kind: "site",
        x: 1330,
        y: 640,
        radius: 66
      }
    ],
    routePlan: {
      type: "direct",
      summary: "主路直进 · 首领入口",
      mainLength: 2144,
      branchLength: 0,
      branchEntry: null,
      bossEntry: {
        x: 1650,
        y: 500
      },
      bossEntryBuffer: 420,
      encounterBands: [
        {
          id: "approach",
          route: "main",
          label: "前段警戒带",
          from: 0.08,
          to: 0.34,
          count: 6
        },
        {
          id: "pressure",
          route: "main",
          label: "中段压迫带",
          from: 0.35,
          to: 0.68,
          count: 6
        },
        {
          id: "rally",
          route: "main",
          label: "首领前集结",
          from: 0.69,
          to: 0.9,
          count: 4
        }
      ]
    },
    encounterBands: [
      {
        id: "approach",
        route: "main",
        label: "前段警戒带",
        from: 0.08,
        to: 0.34,
        count: 6
      },
      {
        id: "pressure",
        route: "main",
        label: "中段压迫带",
        from: 0.35,
        to: 0.68,
        count: 6
      },
      {
        id: "rally",
        route: "main",
        label: "首领前集结",
        from: 0.69,
        to: 0.9,
        count: 4
      }
    ]
  }
};
export const SEED_ORDER = ["ash_outskirts"];
export const SEED_RULES = {
  ash_outskirts: {
    kills: 8,
    boss: "裂碑领主",
    next: null,
    exit: "东侧出口",
    stageNumber: 1,
    mapsPerLevel: 1
  }
};
