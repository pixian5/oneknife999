import { EQUIPMENT_SLOTS } from "./config.js";
import { MONSTER_FLAVOR, MONSTER_BEHAVIORS } from "./monster-data.js";
import { seededRandom, distanceToPath, pathLength, routePoint } from "./geometry.js";
import {
  MAP_DIFFICULTY_OVERRIDES,
  mapDifficultyOverride,
  aggroRangeFor,
  ABYSS_MAP_PREFIX,
  abyssMapId,
  abyssFloorFromId,
  DEEP_STING_POLICY,
  campaignGrowth,
  mapLayoutSignature,
  pathTurnCount
} from "./maps-core.js";
import { MAPS, MAP_ORDER, MAP_CLEAR_RULES } from "./maps-store.js";
import { keyLabel } from "./keybinds.js";

// 0.10.27：这些纯函数/常量搬到 maps-core.js，首屏模块可直接引用；
// 这里继续 re-export，保持单测与旧脚本的 import 路径不变。
export {
  MAP_DIFFICULTY_OVERRIDES,
  mapDifficultyOverride,
  aggroRangeFor,
  ABYSS_MAP_PREFIX,
  abyssMapId,
  abyssFloorFromId,
  DEEP_STING_POLICY,
  campaignGrowth,
  mapLayoutSignature,
  pathTurnCount
} from "./maps-core.js";
// 地图对象由 maps-store.js 持有，maps.js 只负责填充；测试仍可从本文件导入。
export { MAPS, MAP_ORDER, MAP_CLEAR_RULES };

// 《一刀999》地图数据：4 张手工地图 + 96 张确定性生成地图，
// 以及关卡顺序、通关规则、剧情节点与战术节点契约。

// 0.6.0 刷怪档位：0-5 为常规档，6-8 为精英档（仅章内后半段出现）。
// slot 为章内序号 0-9：前 5 关只用常规档，后 5 关混入精英档。
function spawnTier(index, stageNumber, slot) {
  if (slot >= 5) return (index + stageNumber) % 9;
  return (index + stageNumber) % 6;
}

// 0.8.11：章节 special 是实色（地标装饰仍用原色），但用它实心填充首领战区会完全盖住底图，
// 远看就是一块「调试色块」；填充前统一转半透明，与 4 张手工地图的 rgba 战区写法保持一致。
export function hexToRgba(hex, alpha) {
  const value = String(hex).trim().replace("#", "");
  if (value.length !== 6 || /[^0-9a-fA-F]/.test(value)) return hex;
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// 0.7.7 关卡局部难度修正：百图共用同一条成长曲线，个别关卡会因章节档位与装备节奏错位
// 出现死亡峰值。第 30 关实测（战士 n=8，seed 2000–2007）死亡中位 7、承伤中位 5741/百秒、
// 首死中位 33s，而第 60 / 75 / 90 关只有 0–2 死；致死来源集中在攻击最高的四只怪与首领上。
// 这里只登记「实测出峰值」的关卡，避免继续全局削形态系数把 100 张图一起变简单。
// attackMult 同时作用于该关普通怪与首领的输出（生命不变，只降承伤速率）。
// hazardMult 只作用于该关首领技能生成的地面危险区伤害（不动普通怪与首领本体输出）。
// aggroMult（0.8.34）作用于该关普通怪的初始仇恨半径（基准 190px）——
// 0.8.22 归因烬火章 41-50「入场小怪包 1 秒集火」后选定的方案②：压仇恨范围
// 让玩家有进图反应空间，不动数值不改布局确定性（删刷怪点会破坏 encounterBands 一致性）。
// 深层每层的场景词（与十章主题轮换错开一位）。
const ABYSS_SITE_NAMES = ["裂隙", "回廊", "蚀窟", "寒渊", "熔道", "冥河", "浮台", "残骸", "战场", "帝寝"];

// 深层剧情：不引用百图剧情弧，消除「第 57 层套着第 3 关文案」的错位感。
function abyssStory(floor, chapter) {
  const siteName = ABYSS_SITE_NAMES[(floor - 1) % ABYSS_SITE_NAMES.length];
  return {
    chapterTitle: `无尽深层 · ${chapter.name}`,
    beatTitle: `深层 F${floor} · ${siteName}`,
    premise: "百图之下是被玄烬余烬反复重熔的深层，地形没有尽头。",
    // 0.11.321：这里不再写层号。旧文案是「深入第 ${floor} 层」——玩家正站在第 floor 层，
    // 任务链拼出来就是「深入第 90 层…；…按 T 深入第 91 层」，同屏两个层号互相打架（目标卡写的是 91）。
    // 深层「下一层」唯一口径是 abyssFloor + 1（目标卡 / 区域导航 / 任务链尾部同一处），这里只说本层目标。
    objective: `击破${chapter.boss}的回响`,
    summary: `第 ${floor} 层由${chapter.name}的余烬重熔而成，怪物的强度随深度不断攀升。`,
    speaker: "深层回声",
    dialogue: `「第 ${floor} 层……你比上一次走得更深。」`,
    reveal: "深层的尽头，还没有人见过。"
  };
}

// 0.11.333 怪池功率归一化（只削峰口径）——深层每层出场怪。
//
// 为什么需要：每种怪的攻/血档位由它在章内的**原始索引** typeIndex 决定
// （attack = 70 + typeIndex*2.785、hp = 480 + typeIndex*17.5），所以在「章内 9 种怪洗牌取 5~7 种」
// 的旧做法下，出场组合的**索引和**就是这个层的池功率。9 取 5 共 126 种组合，
// 索引和在 10–30 之间乱跳（中位 20），层间池功率实测摆动 2.5×，
// 而层数倍率每层只涨 +7% 攻击 —— 抽签噪声远大于设计成长，
// 这就是 0.11.331 量到的「同一深度有的层稳过、有的层必死」的根因（F305 抽到全高索引怪）。
//
// 为什么只削峰不抬谷：
//   - 抽到「高于章内中位」的怪组合，是玩家被判死的唯一方向；抽到低位组合只是这层轻松一点，
//     不构成危险，反而给了节奏起伏。
//   - 只削峰时，原本就在中位以下的层**抽签路径完全不变**（先按旧规则抽，合格就原样保留），
//     因此上百层手调档位（F99 0.75/0.75、F126 双深渊、F127–F129 ≤774 攻击…）的实测红线
//     与单测里的实体数值断言不会被连带推翻，改动可归因。
//   - 全量钉中位（每层都取中位组合）实测会把 29 层既有超线层扩到 54 层，等于用新墙换旧墙，
//     还要重调几十层档位 —— 记录在 docs/2026-12-25-2359-怪池功率归一化-豆包.md §4，本轮不采用。
const ABYSS_POOL_SOFTEN_WINDOW = 2; // 削峰后允许比中位低 ≤2（5 只时均值 3.6–4.0，不至于过度变软）
const abyssPoolComboCache = new Map();

// 枚举「索引和 ∈ [中位×只数 − window, 中位×只数]」的组合（纯函数，按 count/pick 缓存，9 选 5 只有 126 种）。
function abyssPoolCombos(count, pick) {
  const key = `${count}:${pick}`;
  if (abyssPoolComboCache.has(key)) return abyssPoolComboCache.get(key);
  const target = ((count - 1) / 2) * pick;
  const combos = [];
  const cursor = [];
  const walk = (start) => {
    if (cursor.length === pick) {
      const sum = cursor.reduce((acc, idx) => acc + idx, 0);
      if (sum <= target && sum >= target - ABYSS_POOL_SOFTEN_WINDOW) combos.push(cursor.slice());
      return;
    }
    const remain = pick - cursor.length;
    for (let i = start; i <= count - remain; i += 1) {
      cursor.push(i);
      walk(i + 1);
      cursor.pop();
    }
  };
  walk(0);
  abyssPoolComboCache.set(key, combos);
  return combos;
}

// 削峰：传入「旧规则抽到的名字」，池和没超过中位就原样返回（保证低/中位层零变化）；
// 超过则改从中位档组合里按层种子随机取一组，先后顺序仍沿用洗牌结果。
function abyssPoolSoften(monsters, pick, shuffled, rng, hasDeep) {
  const drawn = shuffled.slice(0, pick);
  const idxOf = (name) => monsters.indexOf(name);
  const target = ((monsters.length - 1) / 2) * pick;
  const drawnSum = drawn.reduce((acc, name) => acc + Math.max(0, idxOf(name)), 0);
  if (drawnSum <= target) return drawn;
  // 只降不升，两条约束：
  // ① 「最硬的普通怪不比原来更硬」——否则会出现「池和降了、峰值反而升高」的伪降档（F212/F233/F256 实测过）。
  // ② 本层会出深渊化怪（f % 3 === 0）时，额外要求「没出场那批里最硬的也不比原来更硬」——
  //    深渊怪取自 leftovers（未出场），普通池一变软就会把更硬的怪挤进深渊位，
  //    实测 F252 深渊攻从 774 跳到 913、越过 791 线。这条耦合目前只有「不动这类层」这一种安全解法；
  //    真要连这类层一起削，得先把深渊怪改成独立档位表（记在 docs/2026-12-25-2359-怪池功率归一化-豆包.md §5）。
  const drawnSet = new Set(drawn.map((name) => idxOf(name)));
  const drawnMax = Math.max(...drawn.map((name) => idxOf(name)));
  const outsideMaxOf = (chosen) => {
    let best = -1;
    for (let i = 0; i < monsters.length; i += 1) if (!chosen.has(i)) best = Math.max(best, i);
    return best;
  };
  const drawnOutsideMax = outsideMaxOf(drawnSet);
  const combos = abyssPoolCombos(monsters.length, pick).filter(
    (combo) => combo[combo.length - 1] <= drawnMax && (!hasDeep || outsideMaxOf(new Set(combo)) <= drawnOutsideMax)
  );
  if (!combos.length) return drawn;
  const combo = combos[Math.max(0, Math.min(combos.length - 1, Math.floor(rng() * combos.length)))];
  const chosen = new Set(combo);
  // 沿用洗牌顺序：把整章按洗牌序过一遍，只留下选中的（保证同层布局稳定、可复现）。
  return shuffled.filter((name) => chosen.has(idxOf(name)));
}

// 构建第 floor 层的完整地图（纯函数：同层同布局，供 ensureAbyssMap 注册与单测复现）。
// 数值锚 = 主题章首张生成图（chapterIndex*10+5），基础曲线与百图同源；
// 深层成长由 createEntities 的 abyssMultipliers(floor) 在实体层叠加（本函数不乘）。
export function buildAbyssMap(floor) {
  const f = Math.max(1, Math.floor(Number(floor) || 1));
  const chapterIndex = (f - 1) % CHAPTERS.length;
  const chapter = CHAPTERS[chapterIndex];
  const layout = generatedAbyssLayout(f, chapter);
  const baseStage = chapterIndex * 10 + 5;
  const dropPowerMult = abyssDropPowerTierMult(chapterIndex);
  // 0.10.2：深层 sting 只对 F301 起、且本层 specialKind 真的是 sting 的层生效（F303/F307/F311…）。
  const bossSpecialKind = ["crack", "logs", "devour", "sting"][f % 4];
  const deepSting = f >= DEEP_STING_POLICY.fromFloor && bossSpecialKind === "sting";
  // 0.11.333 怪池功率归一化（只削峰）：先按旧规则洗牌取前 pick 种；只有当这组的池和超过
  // 章内中位时，才改从中位档组合里重取 —— 中位以下的层抽签路径完全不变（详见 abyssPoolCombos 注释）。
  const shuffle = seededRandom(f * 40503 + 977);
  const order = [...chapter.monsters];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(shuffle() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const pick = Math.min(order.length, 5 + ((f - 1) % 3));
  const picked = abyssPoolSoften(chapter.monsters, pick, order, shuffle, f % 3 === 0);
  // 0.8.34 P2 深层专属怪：每 3 层（f%3===0）掺入 2 只，从专属池按层种子轮转确定选取。
  // 0.8.34 P2 深渊化怪：每 3 层从该章**未出场**的怪里确定性取 2 只强化（hp×1.6/攻×1.15/金币×2），
  // 名字加「深渊」前缀、复用同名动作帧素材——素材库 12 物种经实证已全部分配进十章（0.6.0），
  // 不存在"真正专属"物种，故走强化变体而非新物种。
  const leftovers = chapter.monsters.filter((name) => !picked.includes(name));
  const abyssOnly = [];
  if (f % 3 === 0) {
    for (let i = 0; i < 2 && i < leftovers.length; i += 1) {
      abyssOnly.push({ name: leftovers[(Math.floor(f / 3) + i) % leftovers.length], deep: true });
    }
  }
  // 数值公式与 generatedMap 完全同源（typeIndex 用洗牌后位置，实现档位重排）。
  const anchored = (base, slope) => Math.round(base + (baseStage - 4) * slope);
  // 0.8.85：F90 终局普通怪单独降档。
  // 真实键鼠验收显示：12→6 只只减少了「任务需求之外」的杂兵，前 5 只任务怪仍按原数值
  // 把 20 瓶药水耗尽；因此终局必须同时降低任务怪的生命 / 攻击 / 防御。
  // 只作用于 F90，F1–F89 与 F91+ 仍使用原公式。
  // 0.8.86：F99 单层降档（方案 A）。F99 同时踩中「第 9 章基础档位更高」和
  // 「f%3===0 两只深渊化怪」两个尖峰；0.8.85 真实键鼠 120 次普通怪循环只完成 1/5、
  // 死亡 +42，属于单层数值断层，不是药水经济问题。这里只降 F99 的普通怪，
  // F98/F100 与 F91–F98 全部保持原公式，确保改动可归因。
  // 深渊化怪最终倍率：HP 1.6×0.75=1.2、攻击 1.15×0.75=0.8625，仍高于同层普通怪。
  // 0.8.90：F108 与 F99 同型（f%3===0 两只深渊化怪 + 高基础档位），
  // 真实键鼠 502.7s/+49、120 次循环只到 4/5；在 0.8.90 取消“深渊化+精英”叠加后
  // 仍只到 2/5，说明还需要单层数值降档。采用与 F99 相同的 0.75/0.75/0.8。
  // 0.8.91：F120 真实键鼠 666.7s/+69、120 次循环 0/5，两只深渊化怪 27,626/31,364 HP
  // 已越过“死亡即满血重建”的 DPS 阈值；F120 同时是整十首领层，普通怪必须再降一档。
  // 采用 0.65/0.75/0.8：普通怪 10,449–13,510、深渊怪 17,942–20,399 HP，
  // 回到 F117 附近的清层区间，同时保留首领层 121,836 回响的终局压力。
  // 0.8.92：F126 是 f%3===0 的双深渊化层，真实键鼠 397.4s/+44、120 次循环只到 3/5，
  // 普通怪 13,365–16,795、深渊怪 23,747/27,643 HP；没喝完药就被单只深渊鬼鸮拖死，
  // 随后提前打死回响导致 kills=3、completed=false。按 F108/F110 同档 0.75/0.75/0.8 降。
  // 0.8.93：F127–F129 出现新的连续断层。F128 实测 3/5 时已死亡 33 次，
  // 普通怪单次 956–1191 伤害对 1583 血玩家是两击必死，死亡后怪物满血重建，
  // 形成“永远打不完一只”的死循环；F127 也因此 347.5s/+35。
  // 统一按 0.65 攻击降到 621–774（两击后仍剩 35 血以上，第三击才死），
  // 生命同步 0.65 缩短击杀窗口。F130 是整十层，普通怪再降一档到 0.60，
  // 把压力留给 0.8125 倍回响，而不是清怪阶段。
  // F126 及以前已验收的层保持不变，避免改动回溯影响既有样本。
  // 0.8.94：F131 起换章回到第 1 章（chapterIndex 0），基础 HP 回落，但层数攻击倍率继续线性上升；
  // 实测 F131 默认普通怪攻击 712–915，仍有 4/6 越过 791.5 的两击必死阈值。
  // 因此不再逐层补丁：F131–F137 用 0.65/0.65/0.8，F138–F139 因层数攻击倍率再涨一档降到 0.63，
  // F140 作为整十层用 0.60/0.60/0.8。F130 与 F140 同档，但 F140 的 chapterIndex 回到 9、
  // 基础 HP 更高，压力应留在回响；深渊化怪仍允许保留两击压力。
  // 0.8.95：F141 重新回到第 1 章，但层数攻击倍率已到 10.87 倍；默认普通怪攻击 794–978，
  // 仍是两击必死。F141–F147 用 0.65 生命 / 0.62 攻击；F148–F149 基础攻击再上一档，
  // 用 0.60 / 0.58；F150 整十层用 0.58 / 0.56，把普通怪攻击压到 791 以下，压力留给回响。
  // 0.8.96：F151 起进入第二个十层循环，层数攻击倍率升到 11.57 倍，且 F155/F156/F159/F160
  // 会逐章抬高基础攻击。默认普通怪已到 1,076–1,476，仍是两击必死。按章节分段压到 791 以下：
  // F151–F154 用 0.65/0.65；F155 用 0.62/0.60；F156–F158 用 0.58/0.56；
  // F159 用 0.55/0.53；F160 整十层用 0.52/0.52，压力继续留给回响。
  // 0.8.97：F161 起进入第三个十层循环，层数攻击倍率到 12.27 倍；F161 默认普通怪 866–1,137，
  // 整段最高 1,553，F168 深渊化怪到 1,595。普通怪最高压到 761–778，深渊化怪在 F165/F168 仍保留 829–904：
  // F161 0.65/0.68、F162 0.63/0.65、F163 0.62/0.67、F164 0.60/0.64；
  // F165 0.55/0.60、F166 0.55/0.56、F167 0.53/0.54、F168 0.50/0.52；
  // F169 0.52/0.51、F170 整十层 0.48/0.49，压力继续留给 184,239 HP 的回响。
  // 0.8.98：F171 起进入第四个十层循环，层数攻击倍率 12.97–13.60；F171 普通怪 908–1,206，
  // F180 到 1,646，F171/F174/F177/F180 还有深渊化怪尖峰。逐层压到普通怪 754–779：
  // F171 0.60/0.64、F172 0.58/0.62、F173 0.56/0.60、F174 0.54/0.59、F175 0.52/0.55；
  // F176 0.50/0.53、F177 0.48/0.52、F178 0.46/0.50、F179 0.45/0.48、F180 0.42/0.46。
  // 普通怪生命同步下调，F180 整十回响 194,640 HP 继续由 5 瓶和回响机制承担压力。
  // 0.8.99：F181 起进入第五个十层循环，层数攻击倍率 13.67–14.30；F181 普通怪 998–1,271，
  // F190 到 1,502–1,702，F183/F186/F189 还有深渊化怪尖峰。逐层压到普通怪 599–766：
  // F181 0.56/0.60、F182 0.54/0.58、F183 0.52/0.56、F184 0.50/0.54、F185 0.48/0.52；
  // F186 0.46/0.50、F187 0.44/0.48、F188 0.42/0.46、F189 0.40/0.44、F190 0.38/0.42。
  // F183 深渊怪 813、F186 深渊怪 855 仍保留两击压力；F190 整十回响 205,040 HP 由 5 瓶承担。
  // 0.9.0：F191 起进入第六个十层循环，层数攻击倍率 14.37–15.00；F191 普通怪 1,006–1,207，
  // F200 到 1,530–1,815，F192/F195/F198 还有深渊化怪尖峰。逐层压到普通怪 596–764：
  // F191 0.56/0.62、F192 0.54/0.56、F193 0.52/0.53、F194 0.50/0.54、F195 0.48/0.49；
  // F196 0.46/0.47、F197 0.44/0.47、F198 0.42/0.44、F199 0.40/0.43、F200 0.38/0.42。
  // F192 深渊怪 890、F195 847、F198 804 仍保留两击压力；F200 整十回响 215,441 HP 由 5 瓶承担。
  const normalTuningLegacy =
    f === 90
      ? { hp: 0.55, attack: 0.6, defense: 0.8 }
      : f === 120
        ? { hp: 0.65, attack: 0.75, defense: 0.8 }
        : f === 130 || f === 140
          ? { hp: 0.6, attack: 0.6, defense: 0.8 }
          : f === 138 || f === 139
            ? { hp: 0.63, attack: 0.63, defense: 0.8 }
            : f >= 141 && f <= 147
              ? { hp: 0.65, attack: 0.62, defense: 0.8 }
              : f === 148 || f === 149
                ? { hp: 0.6, attack: 0.58, defense: 0.8 }
                : f === 150
                  ? { hp: 0.58, attack: 0.56, defense: 0.8 }
                  : f >= 151 && f <= 154
                    ? { hp: 0.65, attack: 0.65, defense: 0.8 }
                    : f === 155
                      ? { hp: 0.62, attack: 0.6, defense: 0.8 }
                      : f >= 156 && f <= 158
                        ? { hp: 0.58, attack: 0.56, defense: 0.8 }
                        : f === 159
                          ? { hp: 0.55, attack: 0.53, defense: 0.8 }
                          : f === 160
                            ? { hp: 0.52, attack: 0.52, defense: 0.8 }
                            : f === 161
                              ? { hp: 0.65, attack: 0.68, defense: 0.8 }
                              : f === 162
                                ? { hp: 0.63, attack: 0.65, defense: 0.8 }
                                : f === 163
                                  ? { hp: 0.62, attack: 0.67, defense: 0.8 }
                                  : f === 164
                                    ? { hp: 0.6, attack: 0.64, defense: 0.8 }
                                    : f === 165
                                      ? { hp: 0.55, attack: 0.6, defense: 0.8 }
                                      : f === 166
                                        ? { hp: 0.55, attack: 0.56, defense: 0.8 }
                                        : f === 167
                                          ? { hp: 0.53, attack: 0.54, defense: 0.8 }
                                          : f === 168
                                            ? { hp: 0.5, attack: 0.52, defense: 0.8 }
                                            : f === 169
                                              ? { hp: 0.52, attack: 0.51, defense: 0.8 }
                                              : f === 170
                                                ? { hp: 0.48, attack: 0.49, defense: 0.8 }
                                                : f === 171
                                                  ? { hp: 0.6, attack: 0.64, defense: 0.8 }
                                                  : f === 172
                                                    ? { hp: 0.58, attack: 0.62, defense: 0.8 }
                                                    : f === 173
                                                      ? { hp: 0.56, attack: 0.6, defense: 0.8 }
                                                      : f === 174
                                                        ? { hp: 0.54, attack: 0.59, defense: 0.8 }
                                                        : f === 175
                                                          ? { hp: 0.52, attack: 0.55, defense: 0.8 }
                                                          : f === 176
                                                            ? { hp: 0.5, attack: 0.53, defense: 0.8 }
                                                            : f === 177
                                                              ? { hp: 0.48, attack: 0.52, defense: 0.8 }
                                                              : f === 178
                                                                ? { hp: 0.46, attack: 0.5, defense: 0.8 }
                                                                : f === 179
                                                                  ? { hp: 0.45, attack: 0.48, defense: 0.8 }
                                                                  : f === 180
                                                                    ? { hp: 0.42, attack: 0.46, defense: 0.8 }
                                                                    : f === 181
                                                                      ? { hp: 0.56, attack: 0.6, defense: 0.8 }
                                                                      : f === 182
                                                                        ? { hp: 0.54, attack: 0.58, defense: 0.8 }
                                                                        : f === 183
                                                                          ? { hp: 0.52, attack: 0.56, defense: 0.8 }
                                                                          : f === 184
                                                                            ? { hp: 0.5, attack: 0.54, defense: 0.8 }
                                                                            : f === 185
                                                                              ? { hp: 0.48, attack: 0.52, defense: 0.8 }
                                                                              : f === 186
                                                                                ? { hp: 0.46, attack: 0.5, defense: 0.8 }
                                                                                : f === 187
                                                                                  ? { hp: 0.44, attack: 0.48, defense: 0.8 }
                                                                                  : f === 188
                                                                                    ? { hp: 0.42, attack: 0.46, defense: 0.8 }
                                                                                    : f === 189
                                                                                      ? { hp: 0.4, attack: 0.44, defense: 0.8 }
                                                                                      : f === 190
                                                                                        ? { hp: 0.38, attack: 0.42, defense: 0.8 }
                                                                                        : f === 191
                                                                                          ? { hp: 0.56, attack: 0.62, defense: 0.8 }
                                                                                          : f === 192
                                                                                            ? { hp: 0.54, attack: 0.56, defense: 0.8 }
                                                                                            : f === 193
                                                                                              ? { hp: 0.52, attack: 0.53, defense: 0.8 }
                                                                                              : f === 194
                                                                                                ? { hp: 0.5, attack: 0.54, defense: 0.8 }
                                                                                                : f === 195
                                                                                                  ? { hp: 0.48, attack: 0.49, defense: 0.8 }
                                                                                                  : f === 196
                                                                                                    ? {
                                                                                                        hp: 0.46,
                                                                                                        attack: 0.47,
                                                                                                        defense: 0.8
                                                                                                      }
                                                                                                    : f === 197
                                                                                                      ? {
                                                                                                          hp: 0.44,
                                                                                                          attack: 0.47,
                                                                                                          defense: 0.8
                                                                                                        }
                                                                                                      : f === 198
                                                                                                        ? {
                                                                                                            hp: 0.42,
                                                                                                            attack: 0.44,
                                                                                                            defense: 0.8
                                                                                                          }
                                                                                                        : f === 199
                                                                                                          ? {
                                                                                                              hp: 0.4,
                                                                                                              attack: 0.43,
                                                                                                              defense: 0.8
                                                                                                            }
                                                                                                          : f === 200
                                                                                                            ? {
                                                                                                                hp: 0.38,
                                                                                                                attack: 0.42,
                                                                                                                defense: 0.8
                                                                                                              }
                                                                                                            : f === 127 ||
                                                                                                                f === 128 ||
                                                                                                                f === 129 ||
                                                                                                                (f >= 131 && f <= 137)
                                                                                                              ? {
                                                                                                                  hp: 0.65,
                                                                                                                  attack: 0.65,
                                                                                                                  defense: 0.8
                                                                                                                }
                                                                                                              : f === 99 ||
                                                                                                                  f === 108 ||
                                                                                                                  f === 110 ||
                                                                                                                  f === 126
                                                                                                                ? {
                                                                                                                    hp: 0.75,
                                                                                                                    attack: 0.75,
                                                                                                                    defense: 0.8
                                                                                                                  }
                                                                                                                : {
                                                                                                                    hp: 1,
                                                                                                                    attack: 1,
                                                                                                                    defense: 1
                                                                                                                  };
  // 0.9.1：F201 起进入第七个十层循环，层数攻击倍率 15.07–15.70；默认普通怪攻击 1,055–1,868，
  // F204/F207/F210 的深渊化怪到 1,742–2,182。逐层压到普通怪 580–774：
  // F201 0.56/0.55、F202 0.54/0.53、F203 0.52/0.52、F204 0.50/0.50、F205 0.48/0.48；
  // F206 0.46/0.46、F207 0.44/0.45、F208 0.42/0.43、F209 0.40/0.41、F210 0.38/0.39。
  // F204 深渊怪 871/894、F207 899、F210 771/851 仍保留两击压力；F210 整十回响 225,842 HP 由 5 瓶承担。
  const normalTuning201to210 = {
    201: { hp: 0.56, attack: 0.55, defense: 0.8 },
    202: { hp: 0.54, attack: 0.53, defense: 0.8 },
    203: { hp: 0.52, attack: 0.52, defense: 0.8 },
    204: { hp: 0.5, attack: 0.5, defense: 0.8 },
    205: { hp: 0.48, attack: 0.48, defense: 0.8 },
    206: { hp: 0.46, attack: 0.46, defense: 0.8 },
    207: { hp: 0.44, attack: 0.45, defense: 0.8 },
    208: { hp: 0.42, attack: 0.43, defense: 0.8 },
    209: { hp: 0.4, attack: 0.41, defense: 0.8 },
    210: { hp: 0.38, attack: 0.39, defense: 0.8 }
  };
  // 0.9.2：F211 起进入第八个十层循环，默认普通怪攻击 1,104–1,902；逐层压到 ≤790：
  // F211 0.56/0.53、F212 0.54/0.53、F213 0.52/0.49、F214 0.50/0.48、F215 0.48/0.47；
  // F216 0.46/0.46、F217 0.44/0.47、F218 0.42/0.42、F219 0.40/0.41、F220 0.38/0.41。
  // 深渊怪 F213 875、F216 935、F219 817 保留两击压力；F220 是整十回响，Boss 单层降档见下方。
  const normalTuning211to220 = {
    211: { hp: 0.56, attack: 0.53, defense: 0.8 },
    212: { hp: 0.54, attack: 0.53, defense: 0.8 },
    213: { hp: 0.52, attack: 0.49, defense: 0.8 },
    214: { hp: 0.5, attack: 0.48, defense: 0.8 },
    215: { hp: 0.48, attack: 0.47, defense: 0.8 },
    216: { hp: 0.46, attack: 0.46, defense: 0.8 },
    217: { hp: 0.44, attack: 0.47, defense: 0.8 },
    218: { hp: 0.42, attack: 0.42, defense: 0.8 },
    219: { hp: 0.4, attack: 0.41, defense: 0.8 },
    220: { hp: 0.38, attack: 0.41, defense: 0.8 }
  };
  // 0.9.3：F221 起进入第九个十层循环，层数攻击倍率 16.47–17.10；默认普通怪攻击 1,202–2,035。
  // 按每层默认峰值反算攻击系数，普通怪压到 ≤784：
  // F221 0.51、F222 0.49、F223 0.47、F224 0.46、F225 0.44；
  // F226 0.43、F227 0.41、F228 0.41、F229 0.40、F230 0.38。
  // 深渊怪 F222 835、F225 796、F228 918 保留两击压力；F230 整十回响单层降档见下方。
  const normalTuning221to230 = {
    221: { hp: 0.56, attack: 0.51, defense: 0.8 },
    222: { hp: 0.54, attack: 0.49, defense: 0.8 },
    223: { hp: 0.52, attack: 0.47, defense: 0.8 },
    224: { hp: 0.5, attack: 0.46, defense: 0.8 },
    225: { hp: 0.48, attack: 0.44, defense: 0.8 },
    226: { hp: 0.46, attack: 0.43, defense: 0.8 },
    227: { hp: 0.44, attack: 0.41, defense: 0.8 },
    228: { hp: 0.42, attack: 0.41, defense: 0.8 },
    229: { hp: 0.4, attack: 0.4, defense: 0.8 },
    230: { hp: 0.38, attack: 0.38, defense: 0.8 }
  };
  // 0.9.4：F231 起进入第十个十层循环，层数攻击倍率 17.17–17.80；默认普通怪攻击 1,202–2,118。
  // 按每层默认峰值反算攻击系数，普通怪压到 ≤791：
  // F231 0.49、F232 0.48、F233 0.47、F234 0.44、F235 0.45；
  // F236 0.42、F237 0.39、F238 0.40、F239 0.37、F240 0.35。
  // 深渊怪 F231 841、F234 856、F237 858、F240 866 保留两击压力；F240 整十回响单独降档见下方。
  const normalTuning231to240 = {
    231: { hp: 0.56, attack: 0.49, defense: 0.8 },
    232: { hp: 0.54, attack: 0.48, defense: 0.8 },
    233: { hp: 0.52, attack: 0.47, defense: 0.8 },
    234: { hp: 0.5, attack: 0.44, defense: 0.8 },
    235: { hp: 0.48, attack: 0.45, defense: 0.8 },
    236: { hp: 0.46, attack: 0.42, defense: 0.8 },
    237: { hp: 0.44, attack: 0.39, defense: 0.8 },
    238: { hp: 0.42, attack: 0.39, defense: 0.8 },
    239: { hp: 0.4, attack: 0.37, defense: 0.8 },
    240: { hp: 0.38, attack: 0.35, defense: 0.8 }
  };
  // 0.9.5：F241 起进入第十一个十层循环，层数攻击倍率 17.87–18.50；默认普通怪攻击 1,608–2,239。
  // 按每层默认峰值反算攻击系数，普通怪压到 ≤791：F241 0.49、F242 0.47、F243 0.45、F244 0.42、F245 0.41；
  // F246 0.39、F247 0.38、F248 0.37、F249 0.36、F250 0.35。
  // 首轮实测 F243 473.7s/+52、只清 3/5：深渊炎蝠 21,747 HP / 919 攻，98 次深渊怪命中造成 52 死。
  // 因此三个带深渊化怪的层再降一档：F243 0.46/0.38（深渊攻 780）、F246 0.42/0.37（735）、
  // F249 0.36/0.32（767）；普通层保持 0.49→0.35 的连续曲线，普通怪峰值仍 ≤791。
  // F250 整十回响仍走默认 1.25×0.65 档。
  const normalTuning241to250 = {
    241: { hp: 0.56, attack: 0.49, defense: 0.8 },
    242: { hp: 0.54, attack: 0.47, defense: 0.8 },
    243: { hp: 0.46, attack: 0.38, defense: 0.8 },
    244: { hp: 0.5, attack: 0.42, defense: 0.8 },
    245: { hp: 0.48, attack: 0.41, defense: 0.8 },
    246: { hp: 0.42, attack: 0.37, defense: 0.8 },
    247: { hp: 0.44, attack: 0.38, defense: 0.8 },
    248: { hp: 0.42, attack: 0.37, defense: 0.8 },
    249: { hp: 0.36, attack: 0.32, defense: 0.8 },
    250: { hp: 0.38, attack: 0.35, defense: 0.8 }
  };
  // 0.9.6：F251 起进入第十二个十层循环，层数攻击倍率 18.57–19.20；默认普通怪攻击 1,727–2,323。
  // 普通层按峰值 ≤791 反算：F251 0.45、F253 0.43、F254 0.42、F256 0.39、F257 0.37、F259 0.36、F260 0.34。
  // 三个带深渊化怪的层（F252/F255/F258）单独留余量：0.44、0.34、0.33，深渊峰值分别 746/773/781。
  // F260 首轮实测 0/5、66 死：帝陵精英 22k HP，玩家单次 919 伤害需 24 刀，而 787 攻两击必死，
  // 每次复活只能打 2–3 刀，精英回满血形成硬墙。把 F260 的 hp 系数降到 0.24（精英约 14k），
  // 攻击仍保持 0.34（峰值 787），保留终层两击压力但不至于清怪不可推进。
  const normalTuning251to260 = {
    251: { hp: 0.56, attack: 0.45, defense: 0.8 },
    252: { hp: 0.52, attack: 0.44, defense: 0.8 },
    253: { hp: 0.52, attack: 0.43, defense: 0.8 },
    254: { hp: 0.5, attack: 0.42, defense: 0.8 },
    255: { hp: 0.42, attack: 0.34, defense: 0.8 },
    256: { hp: 0.46, attack: 0.39, defense: 0.8 },
    257: { hp: 0.44, attack: 0.37, defense: 0.8 },
    258: { hp: 0.36, attack: 0.33, defense: 0.8 },
    259: { hp: 0.4, attack: 0.36, defense: 0.8 },
    260: { hp: 0.24, attack: 0.34, defense: 0.8 }
  };
  // 0.9.7：F261 起进入第十三个十层循环，层数攻击倍率 19.27–19.90；默认普通怪攻击 1,792–2,408，
  // F261/F264/F267/F270 还各带两只深渊化怪，默认深渊攻击最高 2,104–2,726。
  // 重新回到第 1 章基础档，HP 回落，压力主要来自层数攻击倍率。
  // 普通层按峰值 ≤791 反算：F262 0.42、F263 0.42、F265 0.39、F266 0.36、F268 0.35、F269 0.33。
  // 首轮实测 F261 0/5、约 1 分钟 +8：两只深渊怪 16k–18k HP，玩家单刀 909 需 20 刀，
  // 每次复活只能打 3 刀就再次死亡。F261 的 hp 从 0.56 降到 0.30（深渊约 10k）、攻击 0.44→0.40，
  // 把清怪暴露时间砍半，保留三击压力。四个带深渊化怪的层按同型再留余量：
  // F261 0.30/0.40、F264 0.30/0.37、F267 0.24/0.32、F270 0.20/0.28。
  // F270 是整十层，hp 0.20 压双深渊到约 14k，攻击 0.28 让深渊峰值仍低于 791。
  const normalTuning261to270 = {
    261: { hp: 0.3, attack: 0.4, defense: 0.8 },
    262: { hp: 0.54, attack: 0.42, defense: 0.8 },
    263: { hp: 0.52, attack: 0.42, defense: 0.8 },
    264: { hp: 0.3, attack: 0.37, defense: 0.8 },
    265: { hp: 0.48, attack: 0.39, defense: 0.8 },
    266: { hp: 0.46, attack: 0.36, defense: 0.8 },
    267: { hp: 0.24, attack: 0.32, defense: 0.8 },
    268: { hp: 0.42, attack: 0.35, defense: 0.8 },
    269: { hp: 0.4, attack: 0.33, defense: 0.8 },
    270: { hp: 0.2, attack: 0.28, defense: 0.8 }
  };
  // 0.9.8：F271 起进入第十四个十层循环，层数攻击倍率 19.97–20.60；默认普通怪攻击 1,857–2,493，
  // F273/F276/F279 还各带两只深渊化怪，默认深渊攻击 2,293/2,540/2,792。
  // 普通层按峰值 ≤791 反算：F271 0.42、F272 0.41、F274 0.39、F275 0.37、F277 0.34、F278 0.33、F280 0.31。
  // 三个深渊化层同时压普通与深渊：F273 hp 0.38/attack 0.34（峰值 784）、
  // F276 hp 0.32/attack 0.30（772）、F279 hp 0.28/attack 0.28（780）。
  // 深渊层 HP 不再统一压到 0.20–0.30，而是保留 17.8k–19.9k，避免像 F264 一样 90 秒空过。
  // F280 为整十层，普通层 hp 0.34/attack 0.31；回响默认 1.25×0.65，约 298,646 HP，比 F270 高 3.6%。
  const normalTuning271to280 = {
    271: { hp: 0.56, attack: 0.42, defense: 0.8 },
    272: { hp: 0.54, attack: 0.41, defense: 0.8 },
    273: { hp: 0.38, attack: 0.34, defense: 0.8 },
    274: { hp: 0.5, attack: 0.39, defense: 0.8 },
    275: { hp: 0.48, attack: 0.37, defense: 0.8 },
    276: { hp: 0.32, attack: 0.3, defense: 0.8 },
    277: { hp: 0.44, attack: 0.34, defense: 0.8 },
    278: { hp: 0.42, attack: 0.33, defense: 0.8 },
    279: { hp: 0.28, attack: 0.28, defense: 0.8 },
    280: { hp: 0.34, attack: 0.31, defense: 0.8 }
  };
  // 0.9.8 真实键鼠发现：F271–F280 的回响普攻统一 1,500（两击必死），
  // F277 483.6s/+40、F279 581.4s/+47，F280 在 600s 上限内打不完。
  // 这里只调回响 Boss：攻击按层反算到实体 737–775（保留三击窗口），
  // HP 按层降到 35,825–220,546；普通怪、深渊怪与地面危险区全部不动。
  // 0.11.340 首领「承伤池预算」重标定（attack 轴，第一次动这条轴）：
  // 0.11.336/337 只按「时长预算」改过 hp，attack 一直走默认档（整十 0.85 / 其他 0.65）。
  // 本轮给工具加 `首池`＝首领段承伤 ÷ 本层最大生命，F240–F330/8 种子实测发现全段中位 1.4，
  // 而四层远超 2.0，且死亡 100%：
  //   F240 首池 4.7（70 手 / 9,182 伤害）、F250 首池 4.7（71 手 / 9,420）、
  //   F249 首池 3.3（47 手 / 6,397）、F259 首池 2.6（42 手 / 5,156）。
  // 这几层的回响普攻频率高（约 0.56–0.9 秒一次）且单次 120–135，玩家 5 瓶药只补 1.6 池，
  // 所以「必吃一次复活」不是血量问题而是攻击轴没标定过。
  // 目标：首池 ≈2.0（整十层仍靠三阶段与血量表达强度，不再靠伤害尖峰），系数 = 旧系数 × 2.0/实测首池。
  const bossTuning231to240 = {
    240: { attack: 0.28 } // 迭代二：首池仍 3.1（→ 目标 2.0）
  };
  const bossTuning241to270 = {
    // 0.11.353：0.3 → 0.26。深层词缀数值按层放大（ABYSS_AFFIX_DEEP_BONUS）后供给侧变强，
    // 灰烬道士在 F249 触发 53% 墙（整窗 n=728）；本层回响段本身就是全段第二高的承伤尖峰。
    249: { attack: 0.26 },
    250: { attack: 0.22 }, // 迭代二：首池仍 3.4
    // 0.11.342：F255 是 0.11.340/341 之后唯一残留的墙，供需算清后是「正好打平」：
    // 每瓶药回 32% 最大生命 → 供给 = 1.0 + 6.9×0.32 ≈ 3.2 池，而本层需求 3.2 池，任何一次爆发都破防。
    // 回响段 3,891（1.95 池）是最大单项，压到 0.55（−15%）后 池 3.0、死亡 100%→75%。
    // 再往下压（0.45）死亡仍是 75%、首池掉到 1.6，属于过度削首领，所以停在这里；
    // 剩余的 25% 要动全局「深层药水回复 32%→36%」旋钮才能解，留待四个平衡旋钮定序时一起做。
    255: { attack: 0.55 },
    259: { attack: 0.42 }, // 迭代二：首池仍 2.6
    // 0.11.344：整十层 F260/F270 一直走默认 attack 0.85，从没标定过。0.11.343 的跨职业读数把它暴露出来：
    // 法师 F260 首池 5.37（整层 5.59 池、单层喝 11.3 瓶仍 100% 死）、F270 首池 5.30；道士 F270 首池 4.78。
    // 战士这两层首池 0.00（首领几乎打不到人），所以此前只看战士的「全段判墙」完全没发现。
    // 初值按 0.85 × 2.0/5.37 ≈ 0.32 起，再按实测迭代（attack 轴弹性 ≠1，见 0.11.340）。
    260: { attack: 0.32 },
    270: { attack: 0.32 }
  };
  const bossTuning271to280 = {
    271: { hp: 0.3, attack: 0.34 },
    272: { attack: 0.318 },
    273: { attack: 0.307 },
    274: { attack: 0.297 },
    275: { hp: 0.35, attack: 0.288 },
    276: { hp: 0.3, attack: 0.28 },
    277: { hp: 0.3, attack: 0.275 },
    278: { hp: 0.35, attack: 0.256 },
    279: { hp: 0.32, attack: 0.249 },
    280: { hp: 0.6, attack: 0.242 }
  };
  // 0.9.9：F281 起进入第十五个十层循环。F281 的 chapterIndex 回到 0、baseStage 回到 5，
  // 但层数攻击倍率仍在 20.67–21.30，默认普通怪攻击 1,860–2,577、深渊峰值 2,730，
  // 必须继续逐层反算，不能把 F281 当成“回到默认”。
  // 普通/深渊攻击统一压到 ≤791：F281 0.42、F282 0.39、F283 0.38、F284 0.36、
  // F285 0.33、F286 0.35、F287 0.33、F288 0.28、F289 0.31、F290 0.30。
  // HP 仍保持普通最高约 12k–15k、深渊最高约 18k–19k，避免章节重置后出现 90 秒空过。
  const normalTuning281to290 = {
    281: { hp: 0.56, attack: 0.42, defense: 0.8 },
    282: { hp: 0.5, attack: 0.39, defense: 0.8 },
    283: { hp: 0.46, attack: 0.38, defense: 0.8 },
    284: { hp: 0.44, attack: 0.36, defense: 0.8 },
    285: { hp: 0.36, attack: 0.33, defense: 0.8 },
    286: { hp: 0.38, attack: 0.35, defense: 0.8 },
    287: { hp: 0.36, attack: 0.33, defense: 0.8 },
    288: { hp: 0.28, attack: 0.28, defense: 0.8 },
    289: { hp: 0.32, attack: 0.31, defense: 0.8 },
    290: { hp: 0.3, attack: 0.3, defense: 0.8 }
  };
  // 0.9.9 回响 Boss 继续表驱动。F281 章节重置后 Boss 基础 HP 只有 83,759（乘档前），
  // 若仍走默认 0.8125 会从 F280 的 220,546 直接跌到 68,054；这里按层反算成
  // 110,169→266,240 的连续曲线，F290 仍高于 F280。攻击保持 752–788，保留三击窗口。
  const bossTuning281to290 = {
    281: { hp: 0.89, attack: 0.331 },
    282: { hp: 0.87, attack: 0.322 },
    283: { hp: 0.857, attack: 0.305 },
    284: { hp: 0.843, attack: 0.287 },
    285: { hp: 0.826, attack: 0.277 },
    286: { hp: 0.813, attack: 0.268 },
    287: { hp: 0.792, attack: 0.269 },
    288: { hp: 0.761, attack: 0.26 },
    289: { hp: 0.718, attack: 0.248 },
    290: { hp: 0.7, attack: 0.24 }
  };
  // 0.10.0：F291 起进入第十六个十层循环。F291 的 chapterIndex 再次回到 0、baseStage 回到 5，
  // 但层数攻击倍率已到 21.37–22.00，默认普通怪攻击 1,987–2,662、深渊怪 2,331–2,926，
  // 仍然不能回默认。F291/F294/F297/F300 是四个深渊化层，攻击系数必须按深渊峰值反算。
  // 普通/深渊攻击统一压到 ≤791：F291 0.39、F292 0.37、F293 0.36、F294 0.33、
  // F295 0.34、F296 0.33、F297 0.29、F298 0.31、F299 0.30、F300 0.26。
  // HP 保持普通 9.5k–16.1k、深渊 17.4k–20.7k；F297/F300 的普通攻击偏低，
  // 是因为两只深渊化怪吃 1.15 倍攻击，必须先保深渊峰值 ≤791。
  const normalTuning291to300 = {
    291: { hp: 0.56, attack: 0.39, defense: 0.8 },
    292: { hp: 0.5, attack: 0.37, defense: 0.8 },
    293: { hp: 0.46, attack: 0.36, defense: 0.8 },
    294: { hp: 0.36, attack: 0.33, defense: 0.8 },
    295: { hp: 0.42, attack: 0.34, defense: 0.8 },
    296: { hp: 0.4, attack: 0.33, defense: 0.8 },
    297: { hp: 0.3, attack: 0.29, defense: 0.8 },
    298: { hp: 0.36, attack: 0.31, defense: 0.8 },
    299: { hp: 0.34, attack: 0.3, defense: 0.8 },
    300: { hp: 0.26, attack: 0.26, defense: 0.8 }
  };
  // 0.10.0 回响继续表驱动：F291 章节重置后基础 HP 只有 70,415，若走默认 0.55 倍会从
  // F290 的 266,240 跌到 70,415；这里反算成 134,445→306,676 的连续曲线，F300 仍高于 F290。
  // 攻击系数按取整后的基础攻击反算，F291–F300 实体攻击 753–791，保留三击窗口。
  const bossTuning291to300 = {
    291: { hp: 1.05, attack: 0.33 },
    292: { hp: 0.98, attack: 0.31 },
    293: { hp: 0.92, attack: 0.29 },
    294: { hp: 0.87, attack: 0.29 },
    295: { hp: 0.83, attack: 0.28 },
    296: { hp: 0.79, attack: 0.27 },
    297: { hp: 0.729, attack: 0.26 },
    298: { hp: 0.664, attack: 0.25 },
    299: { hp: 0.609, attack: 0.24 },
    300: { hp: 0.628, attack: 0.235 }
  };
  // 0.10.1：F301 起进入第十七个十层循环。F301 的 chapterIndex 回到 0、baseStage 回到 5，
  // 但层数攻击倍率已到 22.07–22.70，默认普通怪攻击 2,053–2,701、深渊峰值 2,803–3,078，
  // 仍然不能回默认。F303/F306/F309 是三个深渊化层，攻击系数按深渊峰值反算。
  // 普通/深渊攻击统一压到 ≤791：F301 0.38、F302 0.366、F303 0.277、F304 0.343、
  // F305 0.348、F306 0.242、F307 0.327、F308 0.300、F309 0.220、F310 0.288。
  // HP 保持普通约 9.5k–16.5k、深渊约 17.5k–20.8k；F310 略高于 F300，给终局留压力。
  const normalTuning301to310 = {
    301: { hp: 0.56, attack: 0.38, defense: 0.8 },
    302: { hp: 0.5, attack: 0.366, defense: 0.8 },
    303: { hp: 0.36, attack: 0.277, defense: 0.8 },
    304: { hp: 0.36, attack: 0.343, defense: 0.8 },
    305: { hp: 0.42, attack: 0.348, defense: 0.8 },
    306: { hp: 0.3, attack: 0.242, defense: 0.8 },
    307: { hp: 0.3, attack: 0.327, defense: 0.8 },
    308: { hp: 0.36, attack: 0.3, defense: 0.8 },
    309: { hp: 0.26, attack: 0.22, defense: 0.8 },
    310: { hp: 0.28, attack: 0.288, defense: 0.8 }
  };
  // 0.10.3：F311 起进入第十八个十层循环。F311 的 chapterIndex 回到 0、baseStage 回到 5，
  // 层数攻击倍率已到 22.77–23.40，默认普通怪攻击 1,594–2,838，必须继续表驱动。
  // 深渊化层是 F312/F315/F318（本轮 311 起 3 的倍数错位），攻击系数按深渊峰值反算。
  // 普通/深渊攻击统一压到 ≤791：F311 .370、F312 .350、F313 .347、F314 .335、
  // F315 .255、F316 .310、F317 .300、F318 .295、F319 .260、F320 .276。
  // 0.10.5：F315 杂兵 -11.1%、F319 杂兵 -12.2%；F315 另挂 sting 伤害倍率 0.82。
  // 0.10.6：F319 杂兵 0.260→0.244（满血三击约 1,548<1,583，改成四击窗口）；
  // F319 回响 HP/攻击不动，只给该层 sting 新增 hazardDamageMult=0.90。
  // 0.10.7：方案 B，F319 回响 attack 0.161→0.152、hp 1.004→0.960；
  // 杂兵 0.244 与 hazardDamageMult=0.90 保留，sting 随回响攻击同比略降。
  // 0.10.8：方案 C，F319 杂兵 0.244→0.228、回响 hp 0.960→0.920、
  // hazardDamageMult 0.90→0.78（把 sting 打进三击不死/四击死的窗口）；回响 attack 0.152 不动。
  // 0.10.10：B7+B8 两轮 28/29、均值 28.5 仍高于 26；hazardDamageMult 0.78→0.72，
  // 让 sting 单跳从 517 降到约 477，满血三跳 1,431<1,583 留出更厚的四跳窗口。
  // 0.10.12：执行器修好后 D1/D2 只有 23/20（均值 21.5），低于 24–29 设计带；
  // hazardDamageMult 回调 0.72→0.78，sting 单跳约 517，满血三跳 1,551<1,583，
  // 仍是四跳窗口，只把阶段二地面压力抬回设计值。
  // 0.10.14：危险区可读性小步实验（预警 2.0s / 间隔 2.4s / 半径 60），实测 G1 21、G2 22，
  // 均值 21.5 掉出 24–29 —— 原因是 sting 落点恒等于玩家当前位置，半径补偿无效，
  // 只有频次能改变命中数。0.10.15 已回滚到 0.10.13 的 1.8s / 2.0s / 55，只保留三旋钮的代码能力。
  // 0.10.13：E1 只有 20（495.3s），0.78 只把地面死从 10 抬到 11，仍不够；
  // hazardDamageMult 0.78→0.90（回到 0.10.7 口径），sting 单跳约 597、
  // 满血两跳 1,194、三跳 1,791，恢复「三跳必死」，把阶段二地面压力真正抬起来。
  // 阶段一已由 0.10.11 的杂兵预清 + 0.10.9 的贴脸撤退兜住，不会像 0.10.7 那样叠成 +31/+40。
  // HP 保持普通约 9.4k–15.6k、深渊约 15.6k–20.0k；F312/F315/F318 的 hp 系数单独压低，
  // 避免深渊化怪的 1.6 倍 HP 把峰值推到 22k+。
  const normalTuning311to320 = {
    311: { hp: 0.56, attack: 0.37, defense: 0.8 },
    312: { hp: 0.46, attack: 0.35, defense: 0.8 },
    313: { hp: 0.36, attack: 0.347, defense: 0.8 },
    314: { hp: 0.36, attack: 0.335, defense: 0.8 },
    315: { hp: 0.31, attack: 0.255, defense: 0.8 },
    316: { hp: 0.3, attack: 0.31, defense: 0.8 },
    317: { hp: 0.3, attack: 0.3, defense: 0.8 },
    318: { hp: 0.29, attack: 0.295, defense: 0.8 },
    319: { hp: 0.26, attack: 0.228, defense: 0.8 },
    320: { hp: 0.28, attack: 0.276, defense: 0.8 }
  };
  // 0.10.1 回响继续表驱动：F301 章节重置后基础 HP 只有 72,777（默认档），会从 F300 的
  // 306,676 直接跌到 7 万；这里按层反算成 312,000→348,000 的连续曲线，F310 仍高于 F300。
  // 攻击系数按取整后的基础攻击反算，F301–F309 实体攻击 769–790；F310 单独降到 0.167。
  // 0.10.2：F310 42 死中 29 死来自 bossNormal（42,067 / 59 命中，均值 713）；772 攻两击后只剩 157 血，
  // 第三击必死。把 0.229 降到 0.167 后实体攻击 568、单次 523，满血可吃三击（1,569 / 1,583），
  // 仍保留「第四击死」的终局压力，不改 HP/阶段/devour。
  // 0.11.337：首领战时长预算重标定（F297–F330）。此前每层 HP 被逐层抬到 306k–372k 实体血，
  // 换算成 45–60 秒首领战；0.11.335 的分段实测证明「药清=0、死清=0」——每一瓶药、每一次死
  // 都发生在这一段，而药水携带上限只有 5 瓶。本轮按 tools/abyss-boss-seconds.mjs 反推：
  // 非整十层目标 34 秒、整十层 38 秒（保留尖点），DPS 锚 6500。实体血因此压到 221k / 247k。
  // 只改 hp，attack 轴一个数没动——四击/三击窗口与 sting 预警全部保持原样。
  const bossTuning301to310 = {
    301: { hp: 1.67, attack: 0.315 },
    302: { hp: 1.365, attack: 0.301 },
    303: { hp: 1.152, attack: 0.29 },
    304: { hp: 0.996, attack: 0.28 },
    305: { hp: 0.877, attack: 0.27 },
    306: { hp: 0.783, attack: 0.261 },
    307: { hp: 0.706, attack: 0.251 },
    308: { hp: 0.643, attack: 0.243 },
    309: { hp: 0.59, attack: 0.236 },
    310: { hp: 0.609, attack: 0.167 }
  };
  // 0.10.3：F311–F320 回响继续连续曲线，HP 352,000→392,369，比 F310 的 347,918 逐层抬升；
  // 攻击目标是保留四击窗口（实体 ≤572）：F311/F312 为 569/571，F313 因 121 基础攻的取整台阶
  // 落到 550，之后 552→562 缓慢回升；没有采用 573+，避免 F310 的 bossNormal 墙在第十八循环复发。
  const bossTuning311to320 = {
    311: { hp: 1.617, attack: 0.2188 },
    312: { hp: 1.322, attack: 0.2095 },
    313: { hp: 1.116, attack: 0.1943 },
    314: { hp: 0.965, attack: 0.1881 },
    315: { hp: 0.85, attack: 0.1822, hazardDamageMult: 0.82 },
    316: { hp: 0.758, attack: 0.1767 },
    317: { hp: 0.684, attack: 0.1703 },
    318: { hp: 0.623, attack: 0.1655 },
    319: { hp: 0.572, attack: 0.152, hazardDamageMult: 0.9 },
    320: { hp: 0.59, attack: 0.1567 }
  };
  // 0.11.220：F321–F330 深层第十九循环。此前 F321 起所有档位回到默认 1，实测普通怪单次 2,183–2,916、
  // 回响（封顶前）1,713–3,085，对 1,583 血玩家都是「一击即死」，清怪段根本走不动。
  // 方法沿用 F311–F320：普通/深渊怪单次压到 ≤791，回响压到单次 ≈500（三击存活 1,500 ≤1,583、四击致死 2,000 >1,583）。
  // 回响 HP 统一抬到约 372k（F330 本来就是整十层 350,649，不再上调）。
  // 逐层数值 = 目标 / (该层基础值 × 层数倍率)，因此 attack 档随层数逐级递减。
  const normalTuning321to330 = {
    321: { hp: 0.29, attack: 0.3083, defense: 0.8 },
    322: { hp: 0.28, attack: 0.3066, defense: 0.8 },
    323: { hp: 0.275, attack: 0.2869, defense: 0.8 },
    324: { hp: 0.27, attack: 0.2766, defense: 0.8 },
    325: { hp: 0.265, attack: 0.267, defense: 0.8 },
    326: { hp: 0.26, attack: 0.2561, defense: 0.8 },
    327: { hp: 0.255, attack: 0.2555, defense: 0.8 },
    328: { hp: 0.25, attack: 0.2466, defense: 0.8 },
    329: { hp: 0.245, attack: 0.2459, defense: 0.8 },
    330: { hp: 0.24, attack: 0.2322, defense: 0.8 }
  };
  const bossTuning321to330 = {
    321: { hp: 1.568, attack: 0.2108 },
    322: { hp: 1.282, attack: 0.204 },
    323: { hp: 1.082, attack: 0.196 },
    324: { hp: 0.936, attack: 0.1859 },
    325: { hp: 0.824, attack: 0.1778 },
    326: { hp: 0.735, attack: 0.1729 },
    327: { hp: 0.664, attack: 0.1657 },
    328: { hp: 0.604, attack: 0.1586 },
    329: { hp: 0.555, attack: 0.1546 },
    // F330 是整十/三阶段层：默认 HP 系数 0.8125 会放大到 431k，需回压到约 372k。
    330: { hp: 0.572, attack: 0.156 }
  };
  const bossTuning =
    bossTuning321to330[f] ||
    bossTuning311to320[f] ||
    bossTuning301to310[f] ||
    bossTuning291to300[f] ||
    bossTuning281to290[f] ||
    bossTuning271to280[f] ||
    bossTuning241to270[f] ||
    bossTuning231to240[f];
  const normalTuning =
    normalTuning321to330[f] ||
    normalTuning311to320[f] ||
    normalTuning301to310[f] ||
    normalTuning291to300[f] ||
    normalTuning281to290[f] ||
    normalTuning271to280[f] ||
    normalTuning261to270[f] ||
    normalTuning251to260[f] ||
    normalTuning241to250[f] ||
    normalTuning231to240[f] ||
    normalTuning221to230[f] ||
    normalTuning211to220[f] ||
    normalTuning201to210[f] ||
    normalTuningLegacy; // 数值按该怪在主题章内的**原始索引**计算（与基准关同名怪完全同源，回归 5 断言守住）；
  // 洗牌只决定「哪些怪出场」，不重排数值档——同种怪在任何层强度一致，玩家可预期。
  const originalIndex = (name) => chapter.monsters.indexOf(name);
  const monsterTypes = picked.concat(abyssOnly.map((entry) => entry.name)).map((name) => {
    const deep = abyssOnly.some((entry) => entry.deep && entry.name === name);
    const typeIndex = originalIndex(name);
    const rawName = deep
      ? `深渊${name.startsWith(chapter.short) ? name : chapter.short + name}`
      : name.startsWith(chapter.short)
        ? name
        : `${chapter.short}${name}`;
    const attack = anchored(70 + typeIndex * 2.785, DIFFICULTY_TUNING.atkMultSlope);
    return {
      name: rawName,
      color: [chapter.accent, "#89999c", "#7b6a58", "#9a6b72", "#6f8b7a", "#8a7f9c", "#a1766b", "#71839b", "#9b8f6f"][typeIndex % 9],
      hp: Math.round((480 + typeIndex * 17.5) * (1 + (baseStage - 4) * DIFFICULTY_TUNING.monsterHpGrowth) * normalTuning.hp),
      attack: Math.round(attack * normalTuning.attack),
      defense: Math.round(anchored(16 + typeIndex * 0.4875, 0.35) * normalTuning.defense),
      exp: 0,
      gold: anchored(36 + typeIndex * 1.125, 1.4),
      radius: 16 + Math.floor(typeIndex * 0.44),
      intro: `深层第 ${f} 层的${name}，被余烬重熔后比表层同类更凶。`,
      skills: [`${name}回响：基础伤害 ${attack}`, `${name}深层形态：受伤后更加狂暴`],
      // 0.8.34 深渊化：hp×1.6 / 攻×1.15 / 金币×2（调参对齐精英），成长倍率仍在实体层叠加。
      ...(deep
        ? {
            deepTuned: true,
            hp: Math.round(
              Math.round((480 + typeIndex * 17.5) * (1 + (baseStage - 4) * DIFFICULTY_TUNING.monsterHpGrowth) * normalTuning.hp) * 1.6
            ),
            attack: Math.round(attack * normalTuning.attack * 1.15),
            gold: anchored(36 + typeIndex * 1.125, 1.4) * 2
          }
        : {})
    };
  });
  // Boss：主题章首领做「回响」，首领层（每 10 层）×1.35、守门层 ×0.55；
  // 深层成长倍率仍在 createEntities 层叠加。
  // 0.8.38：hp 首领 1.35→1.25（缩短 boss 战时长）；attack 补偿见下方（防攻击成长叠加爆炸）。
  // 0.8.85：F90 回响单独降到 0.90 倍，目标 155434→约 111900；其他整十层不变。
  // 0.8.87：F100 回响单层降档。两轮真实键鼠样本 F100 为 394.9s/+25 与 436.6s/+29，
  // 清 5 只仅 +3/+4，回响阶段却 +22/+25；F100 的普通怪并不构成墙。
  // 先只把 F100 回响在 1.25 倍首领档上再乘 0.85（实体约 171435→145710），
  // F99 普通怪、F90 与 F101+ 全部不变，保证单层可归因；营位与额外杂兵留待下一轮量。
  // 0.8.90：F110 回响 187,436 HP、39 次回响阶段死亡（584.7s/+52）。
  // F100 已是 1.25×0.85，F110 仍按 1.25 原档，造成整十层第二次尖峰；
  // F110 起的整十层统一乘 0.65，F90/F100 与 F101–F109 不动。
  // 0.8.93：F127–F129 的守门回响仍按 0.55 倍结算，实测单次 916 伤害同样两击必死。
  // 这三层单独降到 0.45（伤害约 750，可吃三击），整十层 F130 仍保留 0.8125 倍终局压力。
  const bossScale =
    bossTuning?.hp ??
    (f === 90
      ? 0.9
      : f === 100
        ? 1.25 * 0.85
        : f === 210 || f === 220 || f === 230
          ? 1.25 * 0.65 * 0.75
          : f === 240
            ? 1.25 * 0.65 * 0.86
            : f >= 110 && f % 10 === 0
              ? 1.25 * 0.65
              : f === 127 || f === 128 || f === 129
                ? 0.45
                : f % 10 === 0
                  ? 1.25
                  : 0.55);
  const bossAttackScale = bossTuning?.attack ?? (f === 230 ? 0.6 : f === 210 || f === 220 ? 0.62 : f % 10 === 0 ? 0.85 : 0.65);
  const siteName = ABYSS_SITE_NAMES[(f - 1) % ABYSS_SITE_NAMES.length];
  const id = abyssMapId(f);
  // 0.8.34 P2 裂隙层：每 5 层一次（f%5===0 且非首领层），精英概率与词缀数提升（createEntities 读取）。
  const riftFloor = f % 5 === 0 && f % 10 !== 0;
  return {
    id,
    abyssFloor: f,
    riftFloor,
    stageNumber: 100 + f,
    chapter: chapterIndex + 1,
    chapterName: chapter.name,
    story: abyssStory(f, chapter),
    name: `深层·${chapter.short}${siteName}`,
    // 0.11.327：副标题原为「无尽深层 · 第 N 层」，而 name 已经是「深层·XX」——
    // HUD 与入场 toast 都写成「深层·边境裂隙 · 无尽深层 · 第 1 层」，一句话两个「深层」。
    // 副标题只保留层号，重复语义由 name 承担。
    subtitle: `第 ${f} 层`,
    levelMin: 41,
    levelMax: 41,
    danger: chapter.danger,
    dangerLabel: "深层禁区",
    layoutId: layout.layoutId,
    width: 2400,
    height: 1500,
    palette: {
      ground: chapter.ground,
      road: "rgba(210, 184, 125, .12)",
      roadHi: "rgba(235, 210, 150, .16)",
      grid: "rgba(220, 230, 220, .035)",
      town: "rgba(98, 213, 198, .08)",
      townBorder: "rgba(98, 213, 198, .22)",
      special: chapter.special,
      specialBorder: `${chapter.accent}66`,
      water: "rgba(100, 150, 170, .14)"
    },
    townRect: layout.townRect,
    specialRect: layout.specialRect,
    paths: layout.paths,
    branchPath: layout.branchPath,
    landmarks: layout.landmarks,
    tacticalPoints: layout.tacticalPoints,
    siteStyle: layout.siteStyle,
    // 0.8.81：回响层通关顺序规则。F90 采用 B 方案：必须先清 5 只普通怪，再击破回响；
    // 提前用 AOE 把回响打死只算“提前击破”，回响 42 秒后重生，且不会清空周边小怪。
    // 其他整十层保持 legacy，避免重玩 F10–F80 的节奏被一次改动整体改写。
    echoVictoryRule: f === 90 ? "clear-first" : "legacy",
    // 0.8.85：本层普通怪的全局降档系数，单测据此守住终局数值不被后续改动悄悄改回。
    normalTuning,
    routePlan: layout.routePlan,
    encounterBands: layout.routePlan.encounterBands,
    landmarkLabels: [
      { text: `深层补给点 F${f}`, x: layout.townRect.x + 70, y: layout.townRect.y + layout.townRect.h + 25 },
      { text: `${chapter.boss}回响`, x: layout.boss.x - 80, y: layout.boss.y + 95 }
    ],
    monsterTypes,
    // 布局层刷怪档位按「九档全开」生成（0-8），但本层只选取了 5~7 种怪——
    // 档位必须对本层实际种数取模，否则 monsterTypes[7] 越界（实测 PageError: undefined.hp，
    // 且异常发生在 persistGame 之前导致层数不落盘）。
    // 0.8.39：布局只产出 0..6 档，纯取模永远落不到深渊档（7/8）。每 3 层把前两只刷怪点
    // 固定落在深渊档位，其余仍按基础档位取模。
    monsterSpawns: layout.monsterSpawns.map(([x, y, tier, route, progress], index) => [
      x,
      y,
      index < abyssOnly.length ? pick + index : tier % pick,
      route,
      progress
    ]),
    boss: {
      id: `boss-${id}`,
      name: `${chapter.boss}回响`,
      color: chapter.accent,
      hp: Math.round(anchored(3000, 67.5) * bossScale),
      // 0.8.38 攻击补偿：boss 基准本高于普通怪，再乘 abyss 攻击成长会指数化——
      // 首领层 1.1→0.85、守门层 0.8→0.65（实测 F10 修正前为百图终关攻击 2.3 倍，10 秒死亡循环）。
      // 0.9.2：F210/F220 回响本体攻击 2,010/2,099 高于玩家 1,583 满血，任何命中都必死，
      // 5 瓶药水也无法覆盖；这两层改为 0.62，让满血可以吃一发后立刻喝药，保留“接近斩杀线”的压力。
      // 0.9.3：F230 默认攻击 2,189，0.62 仍为 1,596 > 1,583；单独用 0.60 压到 1,545。
      // 0.9.4：F237+ 的默认回响攻击已越过 1,583，F240 到 2,278；整十层不再逐层写分支，
      // 统一由 main.js 的 ABYSS_BOSS_ATTACK_CAP 在实体层压到 1,500。
      attack: Math.round(anchored(112, 0.42) * bossAttackScale),
      defense: anchored(60, 0.05),
      exp: 0,
      gold: anchored(1100, 6.5),
      radius: 34,
      x: layout.boss.x,
      y: layout.boss.y,
      phases: f % 10 === 0 ? 3 : 2,
      phase1Trigger: f % 10 === 0 ? 0.68 : 0.5,
      phase2Trigger: f % 10 === 0 ? 0.34 : undefined,
      specialInterval: Math.max(3.2, 6.5 - f * 0.025),
      specialKind: bossSpecialKind,
      poisonStacks: f % 4 === 3,
      // 0.10.2：只给深层 sting 挂伤害上限与预警；其他形态继续走 70% / 1.2s 默认。
      // 0.10.5：F315 单独挂 sting 伤害倍率 0.82，只压危险区，不动回响普攻。
      // 0.10.6：F319 挂 0.90，同样只压危险区；回响 HP/攻击与预警/密度均不变。
      ...(deepSting ? { hazardCapRatio: DEEP_STING_POLICY.capRatio, hazardTelegraph: DEEP_STING_POLICY.telegraph } : {}),
      ...(bossTuning?.hazardDamageMult ? { hazardDamageMult: bossTuning.hazardDamageMult } : {}),
      // 0.10.14：危险区可读性旋钮按层挂（不碰 hazardDamageMult）。
      ...(bossTuning?.hazardTelegraph ? { hazardTelegraph: bossTuning.hazardTelegraph } : {}),
      ...(bossTuning?.hazardRadius ? { hazardRadius: bossTuning.hazardRadius } : {}),
      ...(bossTuning?.specialInterval ? { specialInterval: bossTuning.specialInterval } : {})
    },
    // 掉落沿用该章基准关的掉落表（含 setKey 套装件），品质提档由 spawnDrop 的深层加成处理。
    // 0.11.242：深层每 10 层循环回到第 1 章，掉落表也跟着回到新手档（power 37–58），
    // 而第 10 章档是 96–202 —— F311 掉新手档、F320 掉终章档、F321 又跌回新手档，
    // 「越深越肥」在这条线上是反的。这里直接把掉落表的 power 按「终章均值 / 本章均值」抬到同一档，
    // 章节差异只保留名字/套装/部位构成，不再体现为数值倒退；
    // 「深一层更肥」仍由 spawnDrop 的 applyAbyssDropPower 连续放大，两件事正交。
    drops: abyssNormalisedDrops(baseStage, dropPowerMult),
    // 系数留在图上：模拟器要用它做 ABYSS_DROP_NORM=0 的反归一化对照，审计也据此校验。
    dropPowerMult,
    // 深层无出口：下层唯一途径是按 T（首领层需击败首领）。
    // 这同时根治「isForwardExit 对非 MAP_ORDER id 判 indexOf=-1，把百图出口当深层前进出口」的错位。
    exits: []
  };
}

// 0.11.242：把一章的基准掉落表整体抬到「终章档」。
// 只动有 power 的条目（装备），材料/药水/印记原样返回；每次新建对象，绝不改 generatedMap 缓存里的原件。
function abyssNormalisedDrops(baseStage, mult) {
  const drops = generatedMap(baseStage).drops;
  if (!mult || mult <= 1) return drops;
  return drops.map((item) => (item.power > 0 ? { ...item, power: Math.max(1, Math.round(item.power * mult)) } : item));
}

// 0.11.242：深层掉落的「章节锯齿」归一化。
// 基准 = 第 10 章（终章）基准关掉落表的平均 power；分子分母都只按装备（有 slot、非材料、有 power）算，
// 避免材料/药水数量变化影响系数。结果缓存在 Map 里：一章只生成一次基准图。
const ABYSS_DROP_TIER_CACHE = new Map();
function chapterDropMeanPower(chapterIndex) {
  if (ABYSS_DROP_TIER_CACHE.has(chapterIndex)) return ABYSS_DROP_TIER_CACHE.get(chapterIndex);
  const items = generatedMap(chapterIndex * 10 + 5).drops.filter((item) => item.slot && item.slot !== "material" && item.power > 0);
  const mean = items.length ? items.reduce((sum, item) => sum + item.power, 0) / items.length : 1;
  ABYSS_DROP_TIER_CACHE.set(chapterIndex, mean || 1);
  return ABYSS_DROP_TIER_CACHE.get(chapterIndex);
}

function abyssDropPowerTierMult(chapterIndex) {
  const index = Math.max(0, Math.min(CHAPTERS.length - 1, Math.floor(Number(chapterIndex) || 0)));
  return chapterDropMeanPower(CHAPTERS.length - 1) / chapterDropMeanPower(index);
}

// 幂等注册第 floor 层：注册进 MAPS/MAP_CLEAR_RULES 但不进 MAP_ORDER——
// 通关计数、难度解锁、任务链、区域导航（全部基于 MAP_ORDER）天然忽略深层。
// rule.abyss 标记供 checkMapCompletion 短路百图通关结算（防误发「百图征途完成」）。
export function ensureAbyssMap(floor) {
  const f = Math.max(1, Math.floor(Number(floor) || 1));
  const id = abyssMapId(f);
  if (MAPS[id]) return MAPS[id];
  const map = buildAbyssMap(f);
  MAPS[id] = map;
  MAP_CLEAR_RULES[id] = {
    kills: 5,
    boss: map.boss.name,
    next: null,
    // 0.11.534：动态读取当前「前往出口」键位，改键后深层无出口提示同步。
    get exit() {
      return `无出口（按 ${keyLabel("travel")} 深入）`;
    },
    stageNumber: 100 + f,
    mapsPerLevel: 4,
    abyss: true
  };
  return map;
}

// 0.6.0 P2 套装键：10 章映射到 6 套（与 endgame.js 的 SET_BONUSES 对齐）。
const SET_KEYS = ["边境", "苍月", "龙脉", "冰封", "烬火", "帝陵", "烬火", "帝陵", "烬火", "帝陵"];

// 12 部位生成掉落的命名辅助（槽位定义见 config.js 的 EQUIPMENT_SLOTS）。
const slotLabel = (slotKey) => EQUIPMENT_SLOTS[slotKey]?.label || slotKey;
const slotGlyph = (slotKey) => EQUIPMENT_SLOTS[slotKey]?.glyph || "装";

const fixedMaps = {};
Object.assign(fixedMaps, {
  ash_outskirts: {
    id: "ash_outskirts",
    name: "灰烬村外",
    subtitle: "腐烬矿道",
    levelMin: 1,
    levelMax: 10,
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
    townRect: { x: 150, y: 950, w: 360, h: 300 },
    specialRect: { x: 1760, y: 230, w: 440, h: 370 },
    paths: [[240, 1120, 780, 1040, 870, 760, 1270, 790, 1620, 820, 1650, 500, 2190, 330]],
    landmarks: [
      { type: "tower", x: 218, y: 1016, r: 18, color: "#4b6b55" },
      { type: "tower", x: 282, y: 1100, r: 18, color: "#4b6b55" },
      { type: "tower", x: 388, y: 1060, r: 18, color: "#4b6b55" },
      { type: "rock", x: 1870, y: 326, r: 25, color: "#354d4c" },
      { type: "rock", x: 2020, y: 394, r: 25, color: "#354d4c" },
      { type: "rock", x: 2150, y: 310, r: 25, color: "#354d4c" }
    ],
    landmarkLabels: [
      { text: "村口篝火", x: 214, y: 1190 },
      { text: "裂碑矿道", x: 1908, y: 565 }
    ],
    monsterTypes: [
      { name: "腐烬矿工", color: "#bd8b68", hp: 84, attack: 13, defense: 3, exp: 28, gold: 8, radius: 17 },
      { name: "赤牙猎犬", color: "#ca6b63", hp: 68, attack: 17, defense: 2, exp: 32, gold: 10, radius: 15 },
      { name: "裂脊尸卫", color: "#71898a", hp: 132, attack: 19, defense: 8, exp: 52, gold: 15, radius: 20 },
      { name: "灰烬侦察者", color: "#b49b61", hp: 104, attack: 22, defense: 4, exp: 48, gold: 18, radius: 16 }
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
      // 0.8.54：真人 Lv2 无装备实测 9 死只打掉 9% 血；第一关首领降到 720/30/12，
      // 保证第一关是“要躲技能但能过”的入门首领，不是装备墙。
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
      { name: "矿脉战靴", slot: "boots", quality: "blue", glyph: "靴", power: 9, value: 28, color: "#78b6ec", desc: "防御 +8 · 移速 +4" },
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
    exits: [{ x: 2330, y: 540, w: 60, h: 360, target: "pine_forest", spawn: { x: 90, y: 760 }, label: "雾松林", sub: "推荐 Lv.8" }]
  },
  pine_forest: {
    id: "pine_forest",
    name: "雾松林",
    subtitle: "翠木回廊",
    levelMin: 8,
    levelMax: 18,
    danger: "normal",
    dangerLabel: "野外可争夺",
    width: 2400,
    height: 1500,
    palette: {
      ground: "#1c2e22",
      road: "rgba(120, 180, 110, .12)",
      roadHi: "rgba(160, 220, 130, .15)",
      grid: "rgba(180, 220, 170, .035)",
      town: "rgba(98, 213, 198, .08)",
      townBorder: "rgba(98, 213, 198, .22)",
      special: "rgba(40, 70, 50, .55)",
      specialBorder: "rgba(120, 200, 130, .25)",
      water: "rgba(120, 180, 178, .14)"
    },
    townRect: { x: 80, y: 950, w: 280, h: 280 },
    specialRect: { x: 1700, y: 220, w: 540, h: 460 },
    paths: [[180, 1080, 620, 1100, 820, 780, 1280, 800, 1620, 720, 1980, 460]],
    landmarks: [
      { type: "tree", x: 180, y: 1010, r: 22, color: "#2a4a32" },
      { type: "tree", x: 250, y: 1140, r: 22, color: "#2a4a32" },
      { type: "tree", x: 1750, y: 280, r: 26, color: "#1f3a26" },
      { type: "tree", x: 1900, y: 320, r: 26, color: "#1f3a26" },
      { type: "tree", x: 2050, y: 260, r: 26, color: "#1f3a26" },
      { type: "tree", x: 2150, y: 420, r: 26, color: "#1f3a26" },
      { type: "log", x: 1400, y: 540, r: 18, color: "#3a2a1c" },
      { type: "log", x: 1620, y: 880, r: 18, color: "#3a2a1c" }
    ],
    landmarkLabels: [
      { text: "采药人营地", x: 150, y: 1255 },
      { text: "巨猿巢穴", x: 1900, y: 690 }
    ],
    monsterTypes: [
      { name: "灰鬃狼", color: "#9ca39a", hp: 168, attack: 26, defense: 8, exp: 70, gold: 16, radius: 17 },
      { name: "林皮蛛", color: "#6b8c5a", hp: 142, attack: 30, defense: 5, exp: 78, gold: 18, radius: 15 },
      { name: "松鸦盗", color: "#7d9bb0", hp: 196, attack: 24, defense: 10, exp: 88, gold: 22, radius: 17 },
      { name: "枯木菇人", color: "#a07b54", hp: 232, attack: 22, defense: 14, exp: 96, gold: 20, radius: 19 }
    ],
    monsterSpawns: [
      [600, 620, 0],
      [820, 820, 1],
      [980, 540, 2],
      [1180, 740, 0],
      [1360, 480, 1],
      [1500, 880, 3],
      [1700, 700, 0],
      [1840, 540, 2],
      [1260, 1020, 3],
      [1480, 1180, 0],
      [1720, 1080, 1],
      [1980, 760, 2],
      [780, 1080, 3],
      [1100, 280, 0],
      [1900, 980, 1]
    ],
    boss: {
      id: "boss-pine",
      name: "森林巨猿",
      color: "#5c7d52",
      hp: 1400,
      attack: 52,
      defense: 28,
      exp: 820,
      gold: 420,
      radius: 36,
      x: 1980,
      y: 700,
      phases: 2,
      phase1Trigger: 0.5,
      specialInterval: 5.5,
      specialKind: "logs"
    },
    drops: [
      {
        name: "狼皮护腕",
        slot: "weapon",
        quality: "blue",
        glyph: "腕",
        power: 18,
        value: 36,
        color: "#78b6ec",
        desc: "攻击 18 · 灰鬃狼掉落"
      },
      { name: "蛛丝项链", slot: "neck", quality: "blue", glyph: "玉", power: 14, value: 32, color: "#78b6ec", desc: "生命 +35 · 暴击 +2%" },
      {
        name: "采药人短靴",
        slot: "boots",
        quality: "purple",
        glyph: "靴",
        power: 22,
        value: 72,
        color: "#a88ce3",
        desc: "防御 +14 · 移速 +6"
      },
      {
        name: "翠木之心",
        slot: "material",
        quality: "purple",
        glyph: "核",
        power: 0,
        value: 180,
        color: "#a88ce3",
        desc: "巨猿铸魂材料 · 可交易"
      }
    ],
    exits: [
      { x: 20, y: 540, w: 50, h: 360, target: "ash_outskirts", spawn: { x: 2280, y: 760 }, label: "灰烬村外", sub: "Lv.1-10" },
      { x: 2330, y: 540, w: 60, h: 360, target: "black_rock_mine", spawn: { x: 90, y: 760 }, label: "黑岩矿坑", sub: "推荐 Lv.15" }
    ]
  },
  black_rock_mine: {
    id: "black_rock_mine",
    name: "黑岩矿坑",
    subtitle: "深井回响",
    levelMin: 15,
    levelMax: 28,
    danger: "normal",
    dangerLabel: "野外可争夺",
    width: 2400,
    height: 1500,
    palette: {
      ground: "#1a1d22",
      road: "rgba(180, 140, 80, .14)",
      roadHi: "rgba(220, 170, 100, .18)",
      grid: "rgba(200, 190, 170, .04)",
      town: "rgba(98, 213, 198, .08)",
      townBorder: "rgba(98, 213, 198, .22)",
      special: "rgba(50, 40, 30, .55)",
      specialBorder: "rgba(220, 170, 100, .25)",
      water: "rgba(100, 130, 150, .12)"
    },
    townRect: { x: 80, y: 950, w: 280, h: 280 },
    specialRect: { x: 1640, y: 220, w: 600, h: 460 },
    paths: [[180, 1080, 620, 1120, 880, 800, 1280, 820, 1640, 760, 2100, 480]],
    landmarks: [
      { type: "lantern", x: 220, y: 1020, r: 14, color: "#d9954a" },
      { type: "lantern", x: 320, y: 1140, r: 14, color: "#d9954a" },
      { type: "beam", x: 1700, y: 280, r: 14, color: "#3a3028" },
      { type: "beam", x: 1820, y: 320, r: 14, color: "#3a3028" },
      { type: "beam", x: 1980, y: 280, r: 14, color: "#3a3028" },
      { type: "beam", x: 2120, y: 400, r: 14, color: "#3a3028" },
      { type: "beam", x: 2200, y: 540, r: 14, color: "#3a3028" },
      { type: "cart", x: 1400, y: 580, r: 18, color: "#4a3a2c" }
    ],
    landmarkLabels: [
      { text: "矿工营", x: 150, y: 1255 },
      { text: "尸皇棺室", x: 1980, y: 700 }
    ],
    monsterTypes: [
      { name: "黑岩矿工", color: "#8a7a5a", hp: 320, attack: 48, defense: 18, exp: 130, gold: 26, radius: 18 },
      { name: "落石魔", color: "#6a6258", hp: 460, attack: 42, defense: 26, exp: 150, gold: 30, radius: 22 },
      { name: "矿脉蝙蝠", color: "#4a3a4a", hp: 220, attack: 56, defense: 10, exp: 120, gold: 22, radius: 14 },
      { name: "腐毒僵尸", color: "#5a7050", hp: 380, attack: 50, defense: 14, exp: 158, gold: 28, radius: 19 }
    ],
    monsterSpawns: [
      [600, 620, 0],
      [820, 820, 1],
      [980, 540, 2],
      [1180, 740, 0],
      [1360, 480, 1],
      [1500, 880, 3],
      [1700, 700, 0],
      [1840, 540, 2],
      [1260, 1020, 3],
      [1480, 1180, 0],
      [1720, 1080, 1],
      [1980, 540, 2],
      [780, 1080, 3],
      [1100, 280, 0],
      [2080, 980, 1]
    ],
    boss: {
      id: "boss-mine",
      name: "坑道尸皇",
      color: "#7a5a3a",
      hp: 2100,
      attack: 78,
      defense: 42,
      exp: 1600,
      gold: 760,
      radius: 38,
      x: 2080,
      y: 700,
      phases: 3,
      phase1Trigger: 0.7,
      phase2Trigger: 0.35,
      specialInterval: 5,
      specialKind: "devour",
      summonInterval: 8,
      summonMob: 0,
      summonMax: 4
    },
    drops: [
      {
        name: "黑铁长剑",
        slot: "weapon",
        quality: "purple",
        glyph: "剑",
        power: 32,
        value: 110,
        color: "#a88ce3",
        desc: "攻击 32 · 破甲斩伤害 +6%"
      },
      {
        name: "矿主项链",
        slot: "neck",
        quality: "purple",
        glyph: "玉",
        power: 28,
        value: 96,
        color: "#a88ce3",
        desc: "生命 +90 · 怒气 +5"
      },
      {
        name: "落石战靴",
        slot: "boots",
        quality: "purple",
        glyph: "靴",
        power: 26,
        value: 88,
        color: "#a88ce3",
        desc: "防御 +22 · 反伤 +3%"
      },
      {
        name: "技能书残页",
        slot: "material",
        quality: "orange",
        glyph: "卷",
        power: 0,
        value: 280,
        color: "#e7b36b",
        desc: "15-28 级技能书候选 · 可交易"
      },
      {
        name: "黑铁矿石",
        slot: "material",
        quality: "blue",
        glyph: "矿",
        power: 0,
        value: 60,
        color: "#78b6ec",
        desc: "强化材料 +1~+5 必成"
      }
    ],
    exits: [
      { x: 20, y: 540, w: 50, h: 360, target: "pine_forest", spawn: { x: 2280, y: 760 }, label: "雾松林", sub: "Lv.8-18" },
      { x: 2330, y: 540, w: 60, h: 360, target: "red_sand_desert", spawn: { x: 90, y: 760 }, label: "赤砂大漠", sub: "推荐 Lv.20" }
    ]
  },
  red_sand_desert: {
    id: "red_sand_desert",
    name: "赤砂大漠",
    subtitle: "枯井商道",
    levelMin: 20,
    levelMax: 35,
    danger: "danger",
    dangerLabel: "危险区·爆装",
    width: 2400,
    height: 1500,
    palette: {
      ground: "#3a2a1c",
      road: "rgba(220, 180, 110, .14)",
      roadHi: "rgba(240, 200, 130, .18)",
      grid: "rgba(220, 200, 160, .04)",
      town: "rgba(98, 213, 198, .08)",
      townBorder: "rgba(98, 213, 198, .22)",
      special: "rgba(70, 40, 20, .45)",
      specialBorder: "rgba(240, 180, 90, .28)",
      water: "rgba(120, 160, 200, .14)"
    },
    townRect: { x: 80, y: 950, w: 280, h: 280 },
    specialRect: { x: 1640, y: 220, w: 600, h: 460 },
    paths: [[180, 1080, 620, 1100, 880, 800, 1280, 820, 1640, 760, 2100, 480]],
    landmarks: [
      { type: "well", x: 220, y: 1020, r: 16, color: "#5a7090" },
      { type: "well", x: 320, y: 1140, r: 16, color: "#5a7090" },
      { type: "dune", x: 1700, y: 280, r: 30, color: "#5a3a20" },
      { type: "dune", x: 1880, y: 320, r: 30, color: "#5a3a20" },
      { type: "dune", x: 2040, y: 260, r: 30, color: "#5a3a20" },
      { type: "dune", x: 2180, y: 420, r: 30, color: "#5a3a20" },
      { type: "ruin", x: 1400, y: 540, r: 22, color: "#7a5a3a" },
      { type: "ruin", x: 1560, y: 880, r: 22, color: "#7a5a3a" },
      { type: "well", x: 1980, y: 540, r: 16, color: "#5a7090" }
    ],
    landmarkLabels: [
      { text: "商队驿站", x: 150, y: 1255 },
      { text: "蝎王枯井", x: 1980, y: 700 }
    ],
    monsterTypes: [
      { name: "赤砂蝎", color: "#c08a4a", hp: 540, attack: 78, defense: 30, exp: 220, gold: 38, radius: 18 },
      { name: "沙虫", color: "#9a7a4a", hp: 620, attack: 70, defense: 22, exp: 240, gold: 36, radius: 22 },
      { name: "沙盗斥候", color: "#8a5a3a", hp: 480, attack: 92, defense: 18, exp: 260, gold: 48, radius: 16 },
      { name: "枯骨游魂", color: "#9ab0a0", hp: 560, attack: 84, defense: 16, exp: 250, gold: 42, radius: 18 }
    ],
    monsterSpawns: [
      [600, 620, 0],
      [820, 820, 1],
      [980, 540, 2],
      [1180, 740, 0],
      [1360, 480, 1],
      [1500, 880, 3],
      [1700, 700, 0],
      [1840, 540, 2],
      [1260, 1020, 3],
      [1480, 1180, 0],
      [1720, 1080, 1],
      [1980, 540, 2],
      [780, 1080, 3],
      [1100, 280, 0],
      [2080, 980, 1]
    ],
    boss: {
      id: "boss-desert",
      name: "沙蝎王",
      color: "#d09050",
      hp: 3000,
      attack: 112,
      defense: 60,
      exp: 2400,
      gold: 1100,
      radius: 40,
      x: 2080,
      y: 700,
      phases: 2,
      phase1Trigger: 0.5,
      specialInterval: 4.5,
      specialKind: "sting",
      poisonStacks: true
    },
    drops: [
      {
        name: "蝎尾匕首",
        slot: "weapon",
        quality: "orange",
        glyph: "匕",
        power: 56,
        value: 280,
        color: "#e7b36b",
        desc: "攻击 56 · 暴击 +6% · 沙蝎王掉落"
      },
      {
        name: "沙漠之星",
        slot: "neck",
        quality: "orange",
        glyph: "玉",
        power: 48,
        value: 240,
        color: "#e7b36b",
        desc: "生命 +160 · 毒抗 +12%"
      },
      {
        name: "游牧皮靴",
        slot: "boots",
        quality: "purple",
        glyph: "靴",
        power: 36,
        value: 130,
        color: "#a88ce3",
        desc: "防御 +30 · 移速 +8"
      },
      {
        name: "蝎王毒腺",
        slot: "material",
        quality: "orange",
        glyph: "核",
        power: 0,
        value: 320,
        color: "#e7b36b",
        desc: "橙装铸魂材料 · 可交易"
      }
    ],
    exits: [{ x: 20, y: 540, w: 50, h: 360, target: "black_rock_mine", spawn: { x: 2280, y: 760 }, label: "黑岩矿坑", sub: "Lv.15-28" }]
  }
});

export const CHAPTERS = [
  {
    name: "灰烬边境",
    short: "边境",
    danger: "normal",
    dangerLabel: "边境荒野",
    ground: "#21362a",
    special: "#324b3c",
    accent: "#c28b57",
    monsters: ["腐烬战奴", "赤牙猎兽", "残甲尸兵", "荒道斥候", "荒原战狼", "断刃老兵", "铁屑蜥蜴", "铁锈傀儡", "焦土鸦王"],
    boss: "灰烬霸主"
  },
  {
    name: "苍月群岛",
    short: "苍月",
    danger: "normal",
    dangerLabel: "海岛争夺",
    ground: "#17313a",
    special: "#244d59",
    accent: "#6fa8b6",
    monsters: ["潮骨水鬼", "蓝鳞海妖", "礁甲兽", "逐浪刀客", "苍月鲨卫", "礁岩魔龟", "沉渊海灵", "深海巨章", "冰鳞鱼人"],
    boss: "沧海妖皇"
  },
  {
    name: "龙脉地宫",
    short: "龙脉",
    danger: "danger",
    dangerLabel: "地宫险域",
    ground: "#29261f",
    special: "#4b3f2a",
    accent: "#c6a15b",
    monsters: ["石俑卫", "龙脉毒虫", "铜甲尸", "寻宝恶徒", "矿道巨虫", "矿毒邪蛛", "石甲巨像", "沙魂亡灵", "地宫炎蝠"],
    boss: "地宫龙君"
  },
  {
    name: "冰封北境",
    short: "冰封",
    danger: "danger",
    dangerLabel: "极寒禁区",
    ground: "#23333a",
    special: "#36525d",
    accent: "#91bdc9",
    monsters: ["霜牙狼", "冻尸兵", "冰壳魔", "雪原猎手", "寒霜狼卫", "极地魔狼", "暴雪鹰王", "冰川巨兽", "霜苔毒蛙"],
    boss: "玄冰魔王"
  },
  {
    name: "烬火魔域",
    short: "烬火",
    danger: "desolate",
    dangerLabel: "魔域爆装",
    ground: "#35201c",
    special: "#5b2d22",
    accent: "#d56d45",
    monsters: ["熔岩奴", "火翼魔", "焦骨卫", "炼狱行刑者", "火焰战狼", "烬甲巨虫", "热浪妖", "烬焰巫侍", "熔岩蚁后"],
    boss: "焚天魔尊"
  },
  {
    name: "幽冥鬼蜮",
    short: "幽冥",
    danger: "desolate",
    dangerLabel: "幽冥死地",
    ground: "#252033",
    special: "#40305a",
    accent: "#9b76c4",
    monsters: ["摄魂鬼", "冥甲尸", "渡魂妖", "黄泉守卫", "幽冥骑士", "白骨射手", "鬼火妖灵", "噬魂将军", "幽冥鬼鸮"],
    boss: "幽冥鬼帝"
  },
  {
    name: "天穹遗迹",
    short: "天穹",
    danger: "desolate",
    dangerLabel: "遗迹禁区",
    ground: "#202d35",
    special: "#334d5a",
    accent: "#69aabd",
    monsters: ["遗迹傀儡", "雷羽妖", "巡天卫", "断界法师", "残破巨像", "祭坛邪灵", "雾隐蛟", "迷雾妖鸟", "林间鬼鸮"],
    boss: "天穹圣主"
  },
  {
    name: "星陨禁区",
    short: "星陨",
    danger: "desolate",
    dangerLabel: "星陨绝地",
    ground: "#262536",
    special: "#433f62",
    accent: "#8f88d1",
    monsters: ["陨晶兽", "虚空影", "星骸兵", "禁区猎杀者", "灰烬影狼", "灰烬魔影", "黑曜石灵", "灼心魔蝠", "焦焰飞龙"],
    boss: "星陨邪神"
  },
  {
    name: "神魔战场",
    short: "神魔",
    danger: "desolate",
    dangerLabel: "神魔战场",
    ground: "#312522",
    special: "#594037",
    accent: "#ce8a64",
    monsters: ["堕神卫", "魔血骑", "战场怨魂", "破军修罗", "熔核巨人", "火狱邪龙", "熔岩蛇王", "虚影刺客", "灰烬魔像"],
    boss: "神魔战皇"
  },
  {
    name: "帝陵终境",
    short: "帝陵",
    danger: "desolate",
    dangerLabel: "终境皇陵",
    ground: "#29241c",
    special: "#4c412c",
    accent: "#d1aa55",
    monsters: ["帝陵禁卫", "金甲尸王", "镇国妖师", "不灭战魂", "玉髓守卫", "藤蔓缚妖", "苔冠树精", "金纹毒蟒", "沙丘巨蟒"],
    boss: "玄烬帝尊"
  }
];
const STAGE_SITES = ["前哨", "荒径", "古寨", "深谷", "祭坛", "迷宫", "王庭", "禁门", "圣台", "终殿"];
const FIXED_MAP_IDS = ["ash_outskirts", "pine_forest", "black_rock_mine", "red_sand_desert"];
const SITE_LAYOUTS = [
  {
    arena: "outpost",
    road: "direct",
    landmarks: ["watchtower", "barricade", "lantern", "cart"],
    detail: "警戒塔、拒马与补给车组成边境防线"
  },
  { arena: "trail", road: "fork", landmarks: ["signpost", "tree", "rock", "lantern"], detail: "岔路、路标与散落营火标记追踪路线" },
  {
    arena: "stockade",
    road: "direct",
    landmarks: ["palisade", "watchtower", "cart", "lantern"],
    detail: "寨墙、角楼和辎重围出可辨识的古寨轮廓"
  },
  { arena: "ravine", road: "zigzag", landmarks: ["cliff", "rock", "bridgepost", "ruin"], detail: "崖柱与桥桩把道路压缩成峡谷通道" },
  { arena: "altar", road: "radial", landmarks: ["shrine", "obelisk", "lantern", "rune"], detail: "同心祭环、方尖碑与符文围绕仪式中心" },
  { arena: "maze", road: "fork", landmarks: ["mazewall", "ruin", "obelisk", "lantern"], detail: "断墙和错位路口形成残缺迷宫" },
  { arena: "court", road: "direct", landmarks: ["courtpost", "banner", "lantern", "statue"], detail: "对称柱阵、战旗与石像构成王庭轴线" },
  {
    arena: "gate",
    road: "zigzag",
    landmarks: ["gatepost", "barricade", "obelisk", "beam"],
    detail: "巨型门柱、封锁线与引火梁强调破门目标"
  },
  { arena: "sanctum", road: "radial", landmarks: ["rune", "shrine", "lantern", "beam"], detail: "浮光符文与圣火灯环绕高台" },
  { arena: "throne", road: "direct", landmarks: ["throne", "courtpost", "banner", "obelisk"], detail: "王座、环柱与章主徽记构成终殿决战场" }
];
// 每种场所母题都有一个一次性场景节点。节点不改变通关条件，但让玩家
// 在安全路线、补给路线和首领路线之间做出有即时收益的选择。
export const SITE_NODE_EFFECTS = [
  { effect: "rally", name: "点燃警戒塔", detail: "按 F 点燃警戒塔，立即充满破势槽，准备下一轮爆发。" },
  { effect: "scout", name: "标记追迹路标", detail: "按 F 标记追迹路标，恢复 25% 职业资源并锁定最近敌人。" },
  { effect: "fortify", name: "加固拒马", detail: "按 F 加固拒马，恢复 35% 最大生命并获得 4 秒免伤。" },
  { effect: "bridge", name: "稳固桥桩", detail: "按 F 稳固桥桩，清除场上危险区与毒层，并获得 3 秒免伤。" },
  { effect: "resonance", name: "启动共鸣祭坛", detail: "按 F 启动祭坛，恢复 50% 职业资源并增加 30 点破势。" },
  { effect: "compass", name: "启动迷宫罗盘", detail: "按 F 启动罗盘，优先锁定当前区域首领或最近敌人。" },
  { effect: "banner", name: "夺下战旗", detail: "按 F 夺下战旗，恢复 20% 最大生命并增加 50 点破势。" },
  { effect: "breach", name: "燃烧破门火油", detail: "按 F 点燃火油，增加 75 点破势并恢复 20% 职业资源。" },
  { effect: "purify", name: "圣台净光", detail: "按 F 接受圣台净光，清除毒层并补满职业资源。" },
  { effect: "decree", name: "宣告王座遗诏", detail: "按 F 宣告遗诏，生命、职业资源与破势槽全部补满。" }
];

export function siteNodeDefinition(stageNumber, shortName = "场景") {
  const definition = SITE_NODE_EFFECTS[(Math.max(1, stageNumber) - 1) % SITE_NODE_EFFECTS.length];
  return { ...definition, id: `site-${stageNumber}`, kind: "site", name: `${shortName}${definition.name}` };
}
const STORY_BEATS = [
  { title: "异兆", action: "调查异象", text: "疆域信标忽然熄灭，地底传来与玄烬心脏同频的震动。" },
  { title: "遗痕", action: "追踪残留", text: "敌人留下被刻意抹去的军印，线索指向更深处的旧王朝密道。" },
  { title: "盟约", action: "接应盟友", text: "一名掌握禁忌史的幸存者提出合作，却隐瞒了自己与首领的关系。" },
  { title: "代价", action: "夺回补给", text: "前路被封，救援百姓与追击魂火车队只能在同一场战斗中完成。" },
  { title: "夺印", action: "破坏仪式", text: "首领正以生灵记忆铸造玄烬之印，失败者会被从所有人的记忆中抹去。" },
  { title: "潜城", action: "潜入核心", text: "密道通向一座仍在运转的古代城机，真正的战争并非始于今日。" },
  { title: "裂盟", action: "识破背叛", text: "同行者交出半枚钥印，承认此前的引路也在替幕后者筛选合格容器。" },
  { title: "破门", action: "开启禁门", text: "门后封存着上一代守烬人的证词：玄烬既是灾祸，也是大陆火种。" },
  { title: "真相", action: "守住证据", text: "敌军试图销毁真相，玩家必须决定公开代价，还是独自背负秘密。" },
  { title: "章决", action: "击败章主", text: "章主以自身为祭开启下一重疆域，遗言将此前敌我关系彻底改写。" }
];
const CHAPTER_STORIES = [
  {
    premise: "灰烬矿脉复燃，失踪多年的守碑军开始袭击故乡。",
    ally: "巡碑少女阿禾",
    foe: "边军统领赫连烬",
    relic: "裂碑钥印",
    truth: "守碑军并未叛变，他们在阻止矿脉吞噬村民记忆。",
    climax: "赫连烬自愿成为灰烬霸主，只为封住第一道烬门。"
  },
  {
    premise: "苍月潮汐倒流，沉船载着百年前未送达的求援信归来。",
    ally: "潮语者洛汐",
    foe: "沧海妖皇",
    relic: "月潮罗盘",
    truth: "群岛海妖曾是护送火种的水军，诅咒来自王朝灭口。",
    climax: "妖皇交出航路，要求玩家替被抹去的水军向大陆作证。"
  },
  {
    premise: "龙脉地宫重新计数活人，石俑把玩家称为失踪的第九位皇嗣。",
    ally: "盗陵医师顾七",
    foe: "地宫龙君",
    relic: "龙骨玉册",
    truth: "皇嗣并非血脉，而是能够承受玄烬的九个容器编号。",
    climax: "龙君确认玩家是最后仍保有人性的容器，并开启北境逃生门。"
  },
  {
    premise: "北境长夜冻结时间，失踪者仍在冰层中重复战争最后一天。",
    ally: "雪哨长宁霜",
    foe: "玄冰魔王",
    relic: "停时冰镜",
    truth: "宁霜早在百年前战死，如今只是冰镜为完成军令保存的记忆。",
    climax: "玩家击碎冰镜让亡军解脱，也释放了被时间囚禁的烬火。"
  },
  {
    premise: "烬火魔域吞噬北境，魔族却宣称自己才是玄烬最初的看守者。",
    ally: "魔匠赤鸢",
    foe: "焚天魔尊",
    relic: "初火炉心",
    truth: "人族王朝曾夺走初火并篡改史书，魔域战争是一场千年追索。",
    climax: "魔尊败后拒绝复仇，将炉心托付玩家检验其是否仍会选择人族。"
  },
  {
    premise: "幽冥河出现无名亡魂，他们没有死因，只留下被删去的人生。",
    ally: "摆渡人无咎",
    foe: "幽冥鬼帝",
    relic: "万名生死簿",
    truth: "玄烬每次稳定都要消耗一座城的记忆，鬼帝一直保存被献祭者姓名。",
    climax: "玩家夺回生死簿，第一次听见玄烬内部无数人的求救。"
  },
  {
    premise: "天穹遗迹从云层坠落，古代机关宣告大陆将在三十日后重置。",
    ally: "机关师弥星",
    foe: "天穹圣主",
    relic: "重置星盘",
    truth: "重置会毁灭文明却保住大陆躯壳，是历代守烬人留下的保险。",
    climax: "圣主要求玩家选择执行重置，或承担寻找第三条道路的责任。"
  },
  {
    premise: "星陨禁区记录所有失败未来，每块陨晶都映出玩家不同的死亡。",
    ally: "未来残影九歌",
    foe: "星陨邪神",
    relic: "逆命星核",
    truth: "九歌是未来玩家主动切下的人性，用来阻止自己成为新帝尊。",
    climax: "玩家收回九歌，获得改写一次结局的力量，也继承成为暴君的可能。"
  },
  {
    premise: "神魔战场重新开战，双方都持有证明对方先背叛的真实史书。",
    ally: "停战使苏烈",
    foe: "神魔战皇",
    relic: "双史战旗",
    truth: "两部史书都是真的：玄烬让两个时间分支重叠，以战争持续供能。",
    climax: "玩家斩断战旗合并时间线，百万战魂终于看到同一个黎明。"
  },
  {
    premise: "帝陵终境开启，玄烬帝尊以玩家的面容等待最后一位容器归位。",
    ally: "历代同伴的记忆回声",
    foe: "玄烬帝尊",
    relic: "完整玄烬之心",
    truth: "帝尊是每次轮回选择独自承担一切的玩家，世界已重复九百九十九次。",
    climax: "第千次轮回中，玩家让大陆共同记住代价并分担火种，终止独自封印。"
  }
];

function storyForStage(stageNumber) {
  const chapterIndex = Math.floor((stageNumber - 1) / 10);
  const slot = (stageNumber - 1) % 10;
  const chapter = CHAPTERS[chapterIndex];
  const arc = CHAPTER_STORIES[chapterIndex];
  const beat = STORY_BEATS[slot];
  return {
    chapterTitle: `第${chapterIndex + 1}章 · ${chapter.name}`,
    beatTitle: `${String(stageNumber).padStart(3, "0")} · ${beat.title}`,
    premise: arc.premise,
    objective: `${beat.action}，夺回${arc.relic}`,
    summary: beat.text,
    speaker: slot < 7 ? arc.ally : slot === 9 ? arc.foe : "守烬回声",
    dialogue: slot === 9 ? `「打败我，然后带着${arc.relic}去见下一段真相。」` : slot === 7 ? `「${arc.truth}」` : `「${beat.text}」`,
    reveal: slot === 9 ? arc.climax : slot >= 7 ? arc.truth : `线索继续指向${arc.foe}`
  };
}

export function mapsPerLevel(stageNumber) {
  if (stageNumber <= 10) return 1;
  if (stageNumber <= 30) return 2;
  if (stageNumber <= 60) return 3;
  return 4;
}

// 0.8.40 调参面板：难度曲线的乘数只在这里改，别再对文件做 sed。
// 当前值 = 0.8.39/0.8.40 线上行为（默认零变化）。改完跑 `node tests/balance-envelope.mjs --sim`。
const DIFFICULTY_TUNING = {
  monsterHpGrowth: 0.0097,
  atkMultSlope: 0.32,
  // 每张图的清怪目标。实测 8/8/7/8/10/12 + 血量 0.045 能把 Boss 占比压到 53–55%。
  killsFor: (index) => (index === 0 ? 8 : index < 4 ? 10 : index < 10 ? 5 : index < 40 ? 6 : index < 70 ? 7 : 8)
};

// 布局核心（0.8.33 参数化）：key 同时充当种子源与站点/纵向位的取模输入；
// 百图壳传 stageNumber（行为与旧版逐字节一致），深层壳传独立种子空间的 key，互不撞布局。
function buildLayout(key, siteIndex, chapter, townWidth, eliteAll, spawnLimit = Infinity) {
  const random = seededRandom(key * 982451653 + 104729);
  const site = SITE_LAYOUTS[siteIndex];
  const townY = [180, 565, 950][key % 3];
  const townRect = { x: 80, y: townY, w: townWidth, h: 280 };
  const boss = { x: Math.round(1810 + random() * 380), y: Math.round(260 + random() * 840) };
  const start = { x: townRect.x + townRect.w / 2, y: townRect.y + townRect.h / 2 };
  const path = [start.x, start.y];
  for (let point = 1; point <= 5; point += 1) {
    const ratio = point / 6;
    let x = start.x + (boss.x - start.x) * ratio + (random() - 0.5) * 230;
    let y = start.y + (boss.y - start.y) * ratio + (random() - 0.5) * 270;
    if (site.road === "zigzag") {
      // 折返道路必须在控制点上产生实际回摆，而不是只换一个标签。
      const fold = 320 + (key % 3) * 20;
      x += point % 2 ? fold : -fold;
      y += point % 2 ? 210 : -210;
    }
    path.push(Math.round(Math.max(120, Math.min(2240, x))));
    path.push(Math.round(Math.max(100, Math.min(1400, y))));
  }
  path.push(boss.x, boss.y);
  const landmarks = Array.from({ length: 10 }, (_, index) => ({
    type: site.landmarks[(index + key) % site.landmarks.length],
    x: Math.round(420 + random() * 1740),
    y: Math.round(150 + random() * 1180),
    r: Math.round(14 + random() * 16),
    color: index % 2 ? chapter.special : chapter.accent
  }));
  const chapterEnd = key % 10 === 0;
  const specialRect = {
    x: Math.max(1380, Math.min(1780, boss.x - 260)),
    y: Math.max(90, Math.min(930, boss.y - 220)),
    w: chapterEnd ? 620 : 520,
    h: chapterEnd ? 520 : 440,
    tier: chapterEnd ? "chapter" : "standard",
    label: chapterEnd ? "章末决战战区" : "区域首领战区"
  };
  const outsideBossZone = (point, padding = 34) =>
    point.x < specialRect.x - padding ||
    point.x > specialRect.x + specialRect.w + padding ||
    point.y < specialRect.y - padding ||
    point.y > specialRect.y + specialRect.h + padding;
  const paths = [path];
  let branchPath = null;
  if (site.road === "fork" || site.road === "radial") {
    const forkX = path[6];
    const forkY = path[7];
    const edgeY = Math.max(140, Math.min(1360, forkY + (key % 2 ? 390 : -390)));
    branchPath = [
      forkX,
      forkY,
      forkX + 160,
      forkY,
      forkX + 260,
      edgeY,
      forkX + 430,
      edgeY,
      forkX + 560,
      edgeY,
      boss.x - 180,
      boss.y,
      boss.x,
      boss.y
    ];
    paths.push(branchPath);
  }
  // 战斗营位贴着路线生成：玩家沿路清怪时会自然经历前段警戒、中段压迫和首领前集结，
  // 分支图则把四只守卫放进支路中段，给“绕路换补给”一个真实战斗代价。
  const mainProgresses = branchPath
    ? [0.12, 0.22, 0.33, 0.45, 0.58, 0.7, 0.79, 0.86]
    : [0.1, 0.17, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.71, 0.77, 0.83, 0.88];
  // 支路守卫全部落在声明的主路区间之外、支路守卫带之内，保证元数据与实际营位一致。
  const branchProgresses = [0.3, 0.42, 0.54, 0.66];
  const monsterRoutes = branchPath
    ? mainProgresses
        .map((progress, index) => ({ route: "main", progress, lateral: (index % 2 ? 1 : -1) * (28 + ((key + index) % 3) * 16) }))
        .concat(
          branchProgresses.map((progress, index) => ({
            route: "branch",
            progress,
            lateral: (index % 2 ? -1 : 1) * (30 + ((key + index) % 2) * 18)
          }))
        )
    : mainProgresses.map((progress, index) => ({
        route: "main",
        progress,
        lateral: (index % 2 ? 1 : -1) * (28 + ((key + index) % 3) * 16)
      }));
  // 0.8.85：F90 终局层只保留 6 个刷怪营位（5 只任务怪 + 1 只巡逻压力），
  // 不做“地图仍刷 12 只、只藏任务计数”的假削减；routePlan 的计数也在裁剪后统计。
  // 0.8.88：F100 同样收到 6 营位。0.8.87 的承伤拆分显示，F100 全程 57,564 承伤中
  // 深层杂兵占 50,563（约 88%）、回响普攻仅 5,676、回响特殊技 1,325；
  // 12 营位留下的 7 只额外杂兵才是回响阶段的主要成本，不是回响 HP 或 crack。
  const limitedMonsterRoutes = Number.isFinite(spawnLimit) ? monsterRoutes.slice(0, Math.max(5, Math.floor(spawnLimit))) : monsterRoutes;
  const monsterSpawns = limitedMonsterRoutes.map(({ route, progress, lateral }, index) => {
    const routePath = route === "branch" ? branchPath : path;
    let adjustedProgress = progress;
    let point = routePoint(routePath, adjustedProgress, lateral);
    // 首领前集结必须停在战区外，给 Boss 留出完整的阶段走位和撤离空间。
    while (!outsideBossZone(point, 70) && adjustedProgress > 0.18) {
      adjustedProgress = Math.max(0.12, adjustedProgress - 0.045);
      point = routePoint(routePath, adjustedProgress, lateral);
    }
    if (!outsideBossZone(point, 34)) {
      const lateralCandidates = [lateral + 110, lateral - 110, lateral + 180, lateral - 180, lateral + 250, lateral - 250];
      const alternate = lateralCandidates
        .map((offset) => routePoint(routePath, adjustedProgress, offset))
        .find((candidate) => outsideBossZone(candidate, 70));
      if (alternate) point = alternate;
    }
    const jittered = { x: point.x + (random() - 0.5) * 24, y: point.y + (random() - 0.5) * 24 };
    if (!outsideBossZone(jittered, 58)) {
      jittered.x = point.x;
      jittered.y = point.y;
    }
    return [
      Math.round(Math.max(430, Math.min(2100, jittered.x))),
      Math.round(Math.max(130, Math.min(1370, jittered.y))),
      // 0.6.0：每章怪物从 4 种扩到 9 种（新增 5 种带四动作帧素材的野怪）。
      // 前 6 档（索引 0-5）为常规刷怪；索引 6-8 为「精英档」（更硬），只在章内后半段关卡出现，
      // 让高关号有额外的强度层次，同时避免低关号被高血量怪压死
      // （实测低关就取满 9 档会让第 15 关死亡中位数从 1 升到 5）。
      // eliteAll（深层）：九档全开，压力由 abyssMultipliers 全权调节；百图沿用分段档位。
      eliteAll ? (index + key) % 9 : spawnTier(index, key, (key - 1) % 10),
      route,
      adjustedProgress
    ];
  });
  const bossEntry = { x: path[10], y: path[11] };
  // 分段计数从实际营位统计（含战区回拉后的 adjustedProgress），保证元数据与场景一致。
  const countIn = (route, from, to) =>
    monsterSpawns.filter(([, , , spawnRoute, progress]) => spawnRoute === route && progress >= from && progress <= to).length;
  const routePlan = {
    type: site.road,
    summary:
      site.road === "fork"
        ? "主路 + 支路秘藏"
        : site.road === "radial"
          ? "环线分流 · 支路补给"
          : site.road === "zigzag"
            ? "折返峡道 · 逐段清场"
            : "主路直进 · 首领入口",
    mainLength: pathLength(path),
    branchLength: branchPath ? pathLength(branchPath) : 0,
    branchEntry: branchPath ? { x: branchPath[0], y: branchPath[1] } : null,
    bossEntry,
    bossEntryBuffer: Math.round(Math.hypot(boss.x - bossEntry.x, boss.y - bossEntry.y)),
    encounterBands: branchPath
      ? [
          { id: "approach", route: "main", label: "前段警戒带", from: 0.08, to: 0.33, count: countIn("main", 0.08, 0.33) },
          { id: "pressure", route: "main", label: "中段压迫带", from: 0.34, to: 0.7, count: countIn("main", 0.34, 0.7) },
          { id: "branch_guard", route: "branch", label: "支路守卫带", from: 0.18, to: 0.66, count: countIn("branch", 0.18, 0.66) },
          { id: "rally", route: "main", label: "首领前集结", from: 0.71, to: 0.88, count: countIn("main", 0.71, 0.88) }
        ]
      : [
          { id: "approach", route: "main", label: "前段警戒带", from: 0.08, to: 0.32, count: countIn("main", 0.08, 0.32) },
          { id: "pressure", route: "main", label: "中段压迫带", from: 0.33, to: 0.68, count: countIn("main", 0.33, 0.68) },
          { id: "rally", route: "main", label: "首领前集结", from: 0.69, to: 0.9, count: countIn("main", 0.69, 0.9) }
        ]
  };
  const occupied = [start, boss, ...monsterSpawns.map(([x, y]) => ({ x, y }))];
  const pointOutsideRect = (point, rect, padding = 0) =>
    point.x < rect.x - padding || point.x > rect.x + rect.w + padding || point.y < rect.y - padding || point.y > rect.y + rect.h + padding;
  const freePoint = (base, minDistance = 120, routePath = null, maxRouteDistance = 132) => {
    const offsets = [
      [0, 0],
      [120, -86],
      [-140, 92],
      [166, 118],
      [-176, -104],
      [250, 0],
      [-250, 0],
      [0, 230],
      [0, -230],
      [300, 170],
      [-300, 170],
      [300, -170],
      [-300, -170],
      [420, 0],
      [-420, 0],
      [0, 360],
      [0, -360],
      [520, 0],
      [-520, 0],
      [0, 480],
      [0, -480]
    ];
    const candidates = offsets.map(([dx, dy]) => ({ x: base.x + dx, y: base.y + dy }));
    const normalized = candidates.map((point) => ({
      x: Math.round(Math.max(410, Math.min(2160, point.x))),
      y: Math.round(Math.max(120, Math.min(1380, point.y)))
    }));
    const valid = normalized
      .filter((point, index, all) => all.findIndex((other) => other.x === point.x && other.y === point.y) === index)
      .filter((point) => pointOutsideRect(point, specialRect, 78))
      .filter((point) => occupied.every((other) => Math.hypot(point.x - other.x, point.y - other.y) >= minDistance))
      .filter((point) => !routePath || distanceToPath(point, routePath) <= maxRouteDistance);
    if (valid.length) return valid[0];
    // Fallback must preserve hard map-safety and route constraints. It only
    // changes candidate priority, never permits a node to enter a Boss zone.
    const constrained = normalized
      .filter((point, index, all) => all.findIndex((other) => other.x === point.x && other.y === point.y) === index)
      .filter((point) => pointOutsideRect(point, specialRect, 78))
      .filter((point) => !routePath || distanceToPath(point, routePath) <= maxRouteDistance);
    const expanded = [];
    for (let x = 430; x <= 2100; x += 85) {
      for (let y = 130; y <= 1370; y += 85) {
        const point = { x, y };
        if (
          pointOutsideRect(point, specialRect, 78) &&
          (!routePath || distanceToPath(point, routePath) <= maxRouteDistance) &&
          occupied.every((other) => Math.hypot(point.x - other.x, point.y - other.y) >= minDistance)
        )
          expanded.push(point);
      }
    }
    if (expanded.length) return expanded[0];
    // 末级兜底：放弃间距约束、取离已占用点最远的安全候选；网格已覆盖全图，
    // 走到这里仍为空说明地图参数本身非法，直接抛错暴露问题。
    const fallback = constrained.sort((a, b) => {
      const score = (point) => Math.min(...occupied.map((other) => Math.hypot(point.x - other.x, point.y - other.y)));
      return score(b) - score(a);
    })[0];
    if (fallback) return fallback;
    throw new Error(`地图节点没有安全候选：${key}/${routePath ? "branch" : "main"}`);
  };
  const restPoint = freePoint({ x: path[4], y: path[5] }, 144);
  occupied.push(restPoint);
  // 支路线上的秘藏锚在分支中段，而不是靠近汇入首领区的末端；资源节点
  // 还须为 Boss 半径、交互半径和额外战斗缓冲预留完整安全距离。
  const branchCachePoint = branchPath
    ? (() => {
        const progresses = [0.06, 0.1, 0.14, 0.18, 0.22, 0.26, 0.3];
        const laterals = [-120, -90, 90, 120];
        for (const progress of progresses) {
          for (const lateral of laterals) {
            const point = routePoint(branchPath, progress, lateral);
            if (
              pointOutsideRect(point, specialRect, 78) &&
              distanceToPath(point, branchPath) <= 132 &&
              occupied.every((other) => Math.hypot(point.x - other.x, point.y - other.y) >= 158)
            )
              return point;
          }
        }
        return null;
      })()
    : null;
  const cachePoint =
    branchCachePoint ||
    (branchPath ? freePoint(routePoint(branchPath, 0.22), 208, branchPath) : freePoint({ x: path[8], y: path[9] }, 208));
  occupied.push(cachePoint);
  const sitePoint = freePoint({ x: path[6], y: path[7] }, 154);
  occupied.push(sitePoint);
  const siteNode = siteNodeDefinition(key, chapter.short);
  const tacticalPoints = [
    {
      id: `rest-${key}`,
      kind: "rest",
      route: "main",
      x: restPoint.x,
      y: restPoint.y,
      radius: 62,
      name: `${chapter.short}前线篝火`,
      detail: "靠近篝火可恢复生命、资源并净化毒层"
    },
    {
      id: `cache-${key}`,
      kind: "resource",
      route: branchPath ? "branch" : "main",
      x: cachePoint.x,
      y: cachePoint.y,
      radius: 70,
      name: `${chapter.short}${branchPath ? "支路秘藏补给箱" : "秘藏补给箱"}`,
      detail: branchPath ? "沿支路探索后按 F 搜索一次，获得药水、金币与首领印记" : "靠近后按 F 搜索一次，获得药水、金币与首领印记"
    },
    { ...siteNode, route: "main", x: sitePoint.x, y: sitePoint.y, radius: 66 }
  ];
  return {
    townRect,
    boss,
    monsterSpawns,
    paths,
    branchPath,
    landmarks,
    specialRect,
    tacticalPoints,
    siteStyle: site,
    routePlan,
    layoutId: `layout-${key}-${townY}-${boss.x}-${boss.y}-${site.arena}`
  };
}

export function generatedLayout(stageNumber, chapter) {
  return buildLayout(stageNumber, (stageNumber - 1) % 10, chapter, 280, false);
}

// 0.8.33 深层布局：独立种子空间（floor × 2654435761 + 977，避开百图 5-100 的种子区间），
// 站点选择按 (floor×3+4)%10 与百图 (stageNumber-1)%10 错位，营地加宽至 320（深层补给更慷慨）。
function generatedAbyssLayout(floor, chapter) {
  // 0.8.85：F90 是 5 杀 + 回响的终局层，只放 6 个营位；F91–F99 保持原 12 个营位。
  // 0.8.88：F100 与 F90 同为整十终局层，也收到 6 营位。
  // 0.8.89：F105 两样本 353.85s/+24.5，abyssMob 占 85%–88%、回响本体仅 6.3k–7.1k；
  // 裂隙层的 12 营位 + 3 只双词缀精英是墙，因此 F105 起的非整十裂隙层也收到 6 营位。
  // 0.8.90：F108 真实键鼠 502.7s/+49，120 次循环只清到 4/5，说明 12 营位在 F106 之后
  // 已不是“裂隙层专属问题”，而是所有非整十深层层的通用死亡放大器；统一收到 6 营位。
  const f = Math.max(1, Math.floor(Number(floor) || 1));
  const lateDeep = f >= 105 && f % 10 !== 0;
  // 0.8.90：F110 12 营位清层 +13；整十终局层与 F90/F100 一样只保留 6 个营位。
  const abyssBossFloor = f >= 100 && f % 10 === 0;
  const spawnLimit = f === 90 || abyssBossFloor || lateDeep ? 6 : Infinity;
  return buildLayout(f * 2654435761 + 977, (f * 3 + 4) % 10, chapter, 320, true, spawnLimit);
}

// 0.8.79：每张生成图从本章 9 种怪里确定性取 4~6 种，相邻图重叠不超过较小阵容的一半。
// 只返回类型索引，不直接裁剪 monsterTypes：精英/召唤/图鉴仍共用完整章节数值表。
function shuffledIndices(seed, source) {
  const random = seededRandom(seed);
  const out = [...source];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function generatedMonsterRoster(stageNumber) {
  const stage = Math.max(5, Math.floor(Number(stageNumber) || 5));
  const chapterIndex = Math.floor((stage - 1) / 10);
  const firstGeneratedStage = chapterIndex === 0 ? 5 : chapterIndex * 10 + 1;
  const size = 4 + ((stage + chapterIndex * 2) % 3);
  const source = Array.from({ length: 9 }, (_, index) => index);
  if (stage === firstGeneratedStage) {
    return shuffledIndices(`roster:${stage}`, source)
      .slice(0, size)
      .sort((a, b) => a - b);
  }
  const previous = generatedMonsterRoster(stage - 1);
  // 重叠预算取「本图一半」与「上一图一半」的较小值，保证相对两张图都不超过 50%。
  const keepCount = Math.min(Math.floor(size / 2), Math.floor(previous.length / 2));
  const keep = shuffledIndices(`roster:${stage}:keep`, previous).slice(0, keepCount);
  // 新怪只能从上一图没有的物种里取；否则 freshPool 仍可能抽到上一图的其他怪，重叠会超标。
  const freshPool = source.filter((index) => !previous.includes(index));
  const fresh = shuffledIndices(`roster:${stage}:fresh`, freshPool).slice(0, size - keep.length);
  return [...keep, ...fresh].sort((a, b) => a - b);
}

export const MAP_THREATS = [
  { id: "dust", label: "矿尘", desc: "细碎矿尘遮蔽远处目标" },
  { id: "heat", label: "灼热", desc: "地面余温持续烘烤" },
  { id: "rot", label: "腐雾", desc: "腐化雾气压低恢复" },
  { id: "storm", label: "雷暴", desc: "短促雷击打断走位" },
  { id: "tide", label: "潮汐", desc: "水位反复冲刷路径" }
];

export function mapThreatFor(stageNumber) {
  const chapterIndex = Math.floor((stageNumber - 1) / 10);
  const slot = (stageNumber - 1) % 10;
  return MAP_THREATS[(chapterIndex * 2 + Math.floor(slot / 2)) % MAP_THREATS.length];
}

// 0.8.80：每章 3 张地图放一名“地图专属精英”。它不是新物种，而是本图最高档刷怪点
// 上的唯一命名精英；保留基础怪的行为/图鉴名，只额外挂一个金色称号与固定词缀组合。
export const EXCLUSIVE_ELITE_SLOTS = [4, 6, 8];
export const CHAPTER_ELITES = [
  ["焦土督军", "断旗老兵", "荒道刽子手"],
  ["潮葬舵手", "礁牙猎王", "沉船祭司"],
  ["矿脉监工", "龙纹石卫", "地宫掘墓人"],
  ["霜塬猎王", "冻河守誓者", "冰棺侍女"],
  ["熔炉典狱", "烬旗战魔", "火刑执吏"],
  ["黄泉引路人", "鬼门戍卫", "冥河摆渡者"],
  ["断界巡守", "雷羽司命", "祭坛守望"],
  ["陨坑猎首", "黑曜审判者", "星骸拾荒王"],
  ["破军督战", "魔血旗手", "战场收尸人"],
  ["帝陵守灯人", "金纹殉葬卫", "终殿执戟者"]
];
export const EXCLUSIVE_ELITE_AFFIXES = [
  // 每章 3 张专属精英图各一套固定词缀，避免三张图同质。
  [
    ["guardian", "enrage"],
    ["hunt", "echo"],
    ["hoard", "purge"]
  ],
  [
    ["enrage", "toxic"],
    ["split", "hunt"],
    ["echo", "guardian"]
  ],
  [
    ["purge", "enrage"],
    ["split", "hoard"],
    ["toxic", "guardian"]
  ],
  [
    ["enrage", "split"],
    ["guardian", "echo"],
    ["hunt", "toxic"]
  ],
  [
    ["split", "purge"],
    ["echo", "hoard"],
    ["enrage", "guardian"]
  ],
  [
    ["hunt", "toxic"],
    ["guardian", "purge"],
    ["echo", "split"]
  ],
  [
    ["hoard", "enrage"],
    ["toxic", "hunt"],
    ["purge", "echo"]
  ],
  [
    ["split", "guardian"],
    ["enrage", "hoard"],
    ["hunt", "purge"]
  ],
  [
    ["echo", "toxic"],
    ["guardian", "split"],
    ["enrage", "echo"]
  ],
  [
    ["purge", "guardian"],
    ["hoard", "toxic"],
    ["split", "echo"]
  ]
];

export function generatedMap(stageNumber) {
  const chapterIndex = Math.floor((stageNumber - 1) / 10);
  const chapter = CHAPTERS[chapterIndex];
  const slot = (stageNumber - 1) % 10;
  const expectedLevel = campaignGrowth(stageNumber - 1).level;
  const id = `stage_${String(stageNumber).padStart(3, "0")}`;
  const layout = generatedLayout(stageNumber, chapter);
  // 数值曲线以第 4 关（手工图「赤砂大漠」）为锚点：第 5 关起与关 4 数值衔接并线性增长，
  // 消除手工图与生成图之间的难度/装备断崖；第 100 关峰值与旧曲线基本一致。
  const anchored = (base, slope) => Math.round(base + (stageNumber - 4) * slope);
  // 0.7.7：局部难度修正只降输出，不动生命（耗时基本不变，便于用承伤速率判定是否生效）。
  // 0.8.3：拆成两个正交系数——attackMult 管普通怪与首领本体，hazardMult 只管首领技能的危险区。
  const difficulty = mapDifficultyOverride(stageNumber);
  const attackMult = difficulty?.attackMult || 1;
  const hazardMult = difficulty?.hazardMult || 1;
  // 0.11.3：第 8 关「禁门力场」只作用远程距离，和 attackMult / hazardMult 正交。
  const rangeWard = difficulty?.rangeWard || null;
  const monsterRoster = generatedMonsterRoster(stageNumber);
  const eliteSlotIndex = EXCLUSIVE_ELITE_SLOTS.indexOf(slot);
  // 本图专属精英：固定落在本图最高刷怪档位（同图确定性），由 createEntities 强制标记。
  const exclusiveElite =
    eliteSlotIndex >= 0
      ? {
          name: CHAPTER_ELITES[chapterIndex][eliteSlotIndex],
          affixes: EXCLUSIVE_ELITE_AFFIXES[chapterIndex][eliteSlotIndex],
          reward: "material",
          spawnIndex: layout.monsterSpawns.reduce((best, spawn, index) => (spawn[2] > layout.monsterSpawns[best][2] ? index : best), 0)
        }
      : null;
  const threat = mapThreatFor(stageNumber);
  const monsterTypes = chapter.monsters.map((name, typeIndex) => {
    // 9 档步长 2.785：第 8 档（最强）在第 100 关仍等于旧曲线峰值的 123。
    const attack = Math.round(anchored(70 + typeIndex * 2.785, 0.32) * attackMult);
    return {
      // 章节前缀与怪物名重复时不再二次拼接（避免「龙脉龙脉毒虫」式 stutter）。
      name: name.startsWith(chapter.short) ? name : `${chapter.short}${name}`,
      color: [chapter.accent, "#89999c", "#7b6a58", "#9a6b72", "#6f8b7a", "#8a7f9c", "#a1766b", "#71839b", "#9b8f6f"][typeIndex % 9],
      // 9 档数值：覆盖与原 4 档相同的区间（480 → 620），步长 = 原步长 × 3/8。
      // 若按 20.8 步长会把最高档抬到 646（比原第 4 档强 20%），实测第 15 关死亡中位数因此从 1 升到 4。
      hp: Math.round((480 + typeIndex * 17.5) * (1 + (stageNumber - 4) * DIFFICULTY_TUNING.monsterHpGrowth)),
      attack,
      defense: anchored(16 + typeIndex * 0.4875, 0.35),
      exp: 0,
      gold: anchored(36 + typeIndex * 1.125, 1.4),
      radius: 16 + Math.floor(typeIndex * 0.44),
      intro: `${chapter.name}中负责巡逻的${name}，会根据玩家距离选择攻击方式。`,
      skills: [`${name}攻击：基础伤害 ${attack}`, `${name}本能：受到伤害后继续追击`]
    };
  });
  const bossName = slot === 9 ? chapter.boss : `${chapter.short}${STAGE_SITES[slot]}领主`;
  return {
    id,
    stageNumber,
    chapter: chapterIndex + 1,
    chapterName: chapter.name,
    story: storyForStage(stageNumber),
    name: `${chapter.short}${STAGE_SITES[slot]}`,
    subtitle: `${chapter.name} · 第 ${slot + 1} 战区`,
    levelMin: expectedLevel,
    levelMax: expectedLevel + 1,
    danger: chapter.danger,
    dangerLabel: chapter.dangerLabel,
    threat,
    layoutId: layout.layoutId,
    width: 2400,
    height: 1500,
    palette: {
      ground: chapter.ground,
      road: "rgba(210, 184, 125, .12)",
      roadHi: "rgba(235, 210, 150, .16)",
      grid: "rgba(220, 230, 220, .035)",
      town: "rgba(98, 213, 198, .08)",
      townBorder: "rgba(98, 213, 198, .22)",
      special: hexToRgba(chapter.special, 0.45),
      specialBorder: `${chapter.accent}66`,
      water: "rgba(100, 150, 170, .14)"
    },
    townRect: layout.townRect,
    specialRect: layout.specialRect,
    paths: layout.paths,
    branchPath: layout.branchPath,
    landmarks: layout.landmarks,
    tacticalPoints: layout.tacticalPoints,
    siteStyle: layout.siteStyle,
    routePlan: layout.routePlan,
    encounterBands: layout.routePlan.encounterBands,
    landmarkLabels: [
      { text: `${chapter.short}补给营`, x: layout.townRect.x + 70, y: layout.townRect.y + layout.townRect.h + 25 },
      { text: `${bossName}领域`, x: layout.boss.x - 80, y: layout.boss.y + 95 }
    ],
    monsterTypes,
    // 0.8.79：实际出场阵容（长度为 4~6 的 typeIndex 数组）。布局仍产 0..8 档，
    // createEntities 用 spawn[2] % roster.length 映射到本图阵容，保留原档位用于等级差。
    monsterRoster,
    exclusiveElite,
    monsterSpawns: layout.monsterSpawns,
    // 0.7.7：局部难度修正记录在关卡对象上，单测据此确认「只作用于登记过的关卡」。
    difficulty: { attackMult, hazardMult, aggroMult: difficulty?.aggroMult || 1, rangeWard, reason: difficulty?.reason || null },
    boss: {
      id: `boss-${id}`,
      name: bossName,
      color: chapter.accent,
      hp: anchored(3000, 67.5),
      attack: Math.round(anchored(112, 0.42) * attackMult),
      defense: anchored(60, 0.05),
      exp: 0,
      gold: anchored(1100, 6.5),
      radius: 34 + Math.min(6, Math.floor(stageNumber / 20)),
      x: layout.boss.x,
      y: layout.boss.y,
      phases: stageNumber % 10 === 0 ? 3 : 2,
      phase1Trigger: stageNumber % 10 === 0 ? 0.68 : 0.5,
      phase2Trigger: stageNumber % 10 === 0 ? 0.34 : undefined,
      specialInterval: Math.max(3.2, 6.5 - stageNumber * 0.025),
      specialKind: ["crack", "logs", "devour", "sting"][stageNumber % 4],
      poisonStacks: stageNumber % 4 === 3,
      rangeWard
    },
    drops: [
      {
        // 0.6.0 P2 套装：每关掉落的装备带 setKey（按章节命名，与 endgame.SET_BONUSES 对齐），
        // 集齐同章 2/4/6 件触发阶梯加成。
        setKey: SET_KEYS[chapterIndex] || null,
        name: `${chapter.short}战刃·${stageNumber}`,
        slot: "weapon",
        quality: stageNumber > 70 ? "orange" : "purple",
        glyph: "刃",
        power: anchored(56, 1.6),
        value: anchored(280, 5.7),
        color: stageNumber > 70 ? "#e7b36b" : "#a88ce3",
        desc: `第 ${stageNumber} 关武器 · 攻击 ${anchored(56, 1.6)}`
      },
      {
        setKey: SET_KEYS[chapterIndex] || null,
        name: `${chapter.short}魂链·${stageNumber}`,
        slot: "neck",
        quality: "purple",
        glyph: "玉",
        power: anchored(48, 0.67),
        value: anchored(240, 4),
        color: "#a88ce3",
        desc: `第 ${stageNumber} 关护符 · 生命与战力成长`
      },
      // 12 部位轮转：每关除武器/项链/战靴外再掉两个轮转部位，96 关覆盖全身 12 槽位。
      ...["helmet", "armor", "belt", "medal", "talisman", "ringL", "ringR", "braceletL", "braceletR"]
        .slice((stageNumber - 5) % 9, ((stageNumber - 5) % 9) + 2)
        .map((slotKey, index) => ({
          setKey: SET_KEYS[chapterIndex] || null,
          name: `${chapter.short}${slotLabel(slotKey)}·${stageNumber}`,
          slot: slotKey,
          quality: index === 0 ? "purple" : "blue",
          glyph: slotGlyph(slotKey),
          power: anchored(40 - index * 4, 0.66),
          value: anchored(150, 4),
          color: index === 0 ? "#a88ce3" : "#78b6ec",
          desc: `第 ${stageNumber} 关${slotLabel(slotKey)} · 攻守成长`
        })),
      {
        setKey: SET_KEYS[chapterIndex] || null,
        name: `${chapter.short}行靴·${stageNumber}`,
        slot: "boots",
        quality: "blue",
        glyph: "靴",
        power: anchored(44, 0.65),
        value: anchored(130, 4),
        color: "#78b6ec",
        desc: `第 ${stageNumber} 关战靴 · 防御与移速成长`
      },
      {
        // 基础强化材料（docs/03：普通怪 -> 基础材料）：与拆解返还的黑铁矿石同名，堆叠共用。
        name: "黑铁矿石",
        slot: "material",
        quality: "blue",
        glyph: "矿",
        power: 0,
        value: anchored(30, 1),
        color: "#78b6ec",
        desc: `基础强化材料，+8 起强化消耗 1 件；可堆叠`
      },
      {
        name: `${chapter.short}首领魂核·${stageNumber}`,
        slot: "material",
        quality: "orange",
        glyph: "核",
        power: 0,
        value: anchored(320, 10),
        color: "#e7b36b",
        desc: `第 ${stageNumber} 关首领铸魂材料`
      }
    ],
    exits: []
  };
}

// 0.10.35：96 张地图的模块求值曾在 4× CPU 下形成 430ms+ 的长任务。
// 每 8 关让出一次主线程，把「解析 + 生成」拆成多个任务；所有中间结果先写进
// pendingMaps / pendingOrder，模块求值完成前绝不暴露半成品。动态 import 仍会在
// 全部批次完成后才 resolve，外部看到的 MAPS 依旧是完整、不可变的最终状态。
const yieldToMain = () => new Promise((resolve) => setTimeout(resolve, 0));
const pendingMaps = { ...MAPS, ...fixedMaps };
const pendingOrder = [...FIXED_MAP_IDS, ...Array.from({ length: 96 }, (_, index) => `stage_${String(index + 5).padStart(3, "0")}`)];
for (let stageNumber = 5; stageNumber <= 100; stageNumber += 1) {
  const map = generatedMap(stageNumber);
  pendingMaps[map.id] = map;
  if (stageNumber % 8 === 0) await yieldToMain();
}

function placeTacticalPoints(map, stageNumber, chapterShort) {
  const pointDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const start = { x: map.townRect.x + map.townRect.w / 2, y: map.townRect.y + map.townRect.h / 2 };
  const boss = { x: map.boss.x, y: map.boss.y };
  const occupied = [start, boss, ...map.monsterSpawns.map(([x, y]) => ({ x, y }))];
  const pointOutsideRect = (point, rect, padding = 0) =>
    !rect ||
    point.x < rect.x - padding ||
    point.x > rect.x + rect.w + padding ||
    point.y < rect.y - padding ||
    point.y > rect.y + rect.h + padding;
  const pick = (base, minDistance) => {
    const offsets = [
      [0, 0],
      [170, 0],
      [-170, 0],
      [0, 170],
      [0, -170],
      [280, 120],
      [-280, 120],
      [280, -120],
      [-280, -120],
      [420, 0],
      [-420, 0],
      [0, 330],
      [0, -330],
      [520, 180],
      [-520, 180],
      [520, -180],
      [-520, -180]
    ];
    const candidates = offsets.map(([dx, dy]) => ({
      x: Math.round(Math.max(410, Math.min(2160, base.x + dx))),
      y: Math.round(Math.max(120, Math.min(1380, base.y + dy)))
    }));
    const unique = candidates.filter((point, index, all) => all.findIndex((other) => other.x === point.x && other.y === point.y) === index);
    const valid = unique.filter(
      (point) => pointOutsideRect(point, map.specialRect, 78) && occupied.every((other) => pointDistance(point, other) >= minDistance)
    );
    const chosen =
      valid[0] ||
      unique.sort(
        (a, b) =>
          Math.min(...occupied.map((other) => pointDistance(b, other))) - Math.min(...occupied.map((other) => pointDistance(a, other)))
      )[0];
    occupied.push(chosen);
    return chosen;
  };
  const rest = pick({ x: map.townRect.x + map.townRect.w + 250, y: map.townRect.y + map.townRect.h / 2 }, 144);
  const resource = pick({ x: map.boss.x - 410, y: map.boss.y + 300 }, 152);
  const site = pick({ x: map.boss.x - 650, y: map.boss.y - 120 }, 148);
  const siteNode = siteNodeDefinition(stageNumber, chapterShort);
  return [
    {
      id: `rest-${map.id}`,
      kind: "rest",
      x: rest.x,
      y: rest.y,
      radius: 62,
      name: `${chapterShort}前线篝火`,
      detail: "靠近篝火可恢复生命、资源并净化毒层"
    },
    {
      id: `cache-${map.id}`,
      kind: "resource",
      x: resource.x,
      y: resource.y,
      radius: 70,
      name: `${chapterShort}秘藏补给箱`,
      detail: "靠近后按 F 搜索一次，获得药水、金币与首领印记"
    },
    { ...siteNode, x: site.x, y: site.y, radius: 66 }
  ];
}

// 第一遍：等级、剧情与节点归一（含手工图）。必须先于出口构建执行，
// 否则出口文案会读到手工图未归一的旧 levelMin，出现路牌与地图自述矛盾。
pendingOrder.forEach((id, index) => {
  const map = pendingMaps[id];
  map.stageNumber = index + 1;
  map.chapter = Math.floor(index / 10) + 1;
  map.chapterName ||= CHAPTERS[map.chapter - 1].name;
  map.story ||= storyForStage(index + 1);
  map.levelMin = campaignGrowth(index).level;
  map.levelMax = map.levelMin + 1;
  if (!map.tacticalPoints) {
    map.tacticalPoints = placeTacticalPoints(map, index + 1, map.name);
  }
  if (!map.routePlan) {
    const mainPath = map.paths?.[0] || [];
    const bossEntry = mainPath.length >= 12 ? { x: mainPath[10], y: mainPath[11] } : { x: map.boss.x - 120, y: map.boss.y };
    map.routePlan = {
      type: map.paths?.length > 1 ? "fork" : "direct",
      summary: map.paths?.length > 1 ? "主路 + 支路秘藏" : "主路直进 · 首领入口",
      mainLength: pathLength(mainPath),
      branchLength: map.paths?.[1] ? pathLength(map.paths[1]) : 0,
      branchEntry: map.paths?.[1] ? { x: map.paths[1][0], y: map.paths[1][1] } : null,
      bossEntry,
      bossEntryBuffer: Math.round(Math.hypot(map.boss.x - bossEntry.x, map.boss.y - bossEntry.y))
    };
  }
  if (!map.routePlan.encounterBands) {
    const third = Math.ceil(map.monsterSpawns.length / 3);
    map.routePlan.encounterBands = [
      { id: "approach", route: "main", label: "前段警戒带", from: 0.08, to: 0.34, count: Math.max(2, third) },
      { id: "pressure", route: "main", label: "中段压迫带", from: 0.35, to: 0.68, count: Math.max(2, third) },
      { id: "rally", route: "main", label: "首领前集结", from: 0.69, to: 0.9, count: Math.max(2, map.monsterSpawns.length - third * 2) }
    ];
  }
  map.encounterBands = map.routePlan.encounterBands;
});

// 第二遍：出口文案基于归一后的 levelMin 生成，与地图自述保持一致。
await yieldToMain();
pendingOrder.forEach((id, index) => {
  const map = pendingMaps[id];
  const exits = [];
  if (index > 0) {
    const previous = pendingMaps[pendingOrder[index - 1]];
    exits.push({
      x: 20,
      y: 540,
      w: 50,
      h: 360,
      target: previous.id,
      spawn: { x: 2280, y: 760 },
      label: previous.name,
      sub: `推荐 Lv.${previous.levelMin}`
    });
  }
  if (index < pendingOrder.length - 1) {
    const next = pendingMaps[pendingOrder[index + 1]];
    exits.push({
      x: 2330,
      y: 540,
      w: 60,
      h: 360,
      target: next.id,
      spawn: { x: 90, y: 760 },
      label: next.name,
      sub: `推荐 Lv.${next.levelMin}`
    });
  }
  map.exits = exits;
});

await yieldToMain();
const pendingRules = Object.fromEntries(
  pendingOrder.map((id, index) => {
    const map = pendingMaps[id];
    const kills = DIFFICULTY_TUNING.killsFor(index);
    return [
      id,
      {
        kills,
        boss: map.boss.name,
        next: pendingOrder[index + 1] || null,
        exit: "东侧出口",
        stageNumber: index + 1,
        mapsPerLevel: mapsPerLevel(index + 1)
      }
    ];
  })
);

await yieldToMain();
Object.values(pendingMaps).forEach((map) => {
  map.monsterTypes.forEach((type) => {
    const base = Object.keys(MONSTER_BEHAVIORS).find((name) => type.name.endsWith(name));
    if (!base) return;
    const behavior = MONSTER_BEHAVIORS[base];
    type.intro = behavior.intro || MONSTER_FLAVOR[base] || type.intro;
    // 0.6.0：MONSTER_BEHAVIORS 已统一为对象 schema（见 config.js）。
    type.skills = behavior.skills || [];
  });
});

// 全部准备完成后再一次性提交，避免其它模块在 await 间隙看到半成品。
Object.assign(MAPS, pendingMaps);
MAP_ORDER.splice(0, MAP_ORDER.length, ...pendingOrder);
Object.assign(MAP_CLEAR_RULES, pendingRules);
