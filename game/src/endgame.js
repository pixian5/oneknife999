// 《一刀999》终局与长线系统（0.6.0 P2）：难度阶梯、无尽深层、图鉴与套装。
// 全部为纯函数 + 注入随机，不依赖 DOM / 全局状态，可直接单测。

// ============ 难度模式 ============
// 通关百图后解锁烬火难度：怪物数值放大、掉落品质提升、经验加成，可重复挑战。
// 难度不改变掉落池与掉落率（保持经济稳定），只调整数值与经验。
// 0.11.177：灰烬档原本要求 unlock=130，但主线只有 100 张图（MAP_ORDER 固定 100），
// 按「通关 X 张图」算到 100 就封顶 —— 这一档永远解锁不了，玩家只能看到常规 / 烬火，
// 切换难度的 tooltip 却还写着「百图通关后解锁烬火 / 灰烬」。
// 改成双门槛：百图通关 + 无尽深层历史最深 ≥ abyss 层（state.abyssBest 本来就在存档里）。
export const DIFFICULTY_TIERS = [
  {
    id: "normal",
    label: "常规",
    unlock: 0,
    abyss: 0,
    hpMult: 1,
    atkMult: 1,
    expB: 0,
    qBonus: 0,
    desc: "百图原始难度"
  },
  {
    id: "ember",
    label: "烬火",
    unlock: 100,
    abyss: 0,
    // 0.11.210：原本 ×1.5 生命 / ×1.4 攻击，在模拟器补齐难度档口径后实测 20 种子
    // 战 131 / 法 157 / 道 14（每 15 关死一次）——作为次高难度可用，但和灰烬的梯度太小。
    // 下调到 ×1.35 / ×1.25：20 种子 战 63 / 法 95 / 道 8（每 30 关死一次），把「明显更难」交给灰烬。
    hpMult: 1.35,
    atkMult: 1.25,
    expB: 0.25,
    qBonus: 1,
    // 0.11.236：深层药水预算（按职业）。0.11.235 的极端实验证明「远程在深层不死」的瓶颈不是伤害
    // （烬火 F311 法师单层吃 42,340、喝 139 瓶药仍 0 死），而是「回复 100% + 不限携带」的供给过剩。
    // 全局限 3 瓶会把靠药水硬撑近战的战士打到 4.3 死/层，所以只收远程。
    // 取值（F311–F330 / 6 种子 / 死每层）：法师 不限→0.0、3 瓶→0.9；道士 不限→0.0、3 瓶→0.4、
    // 2 瓶→1.0、1 瓶→1.1（2 瓶已饱和，1 瓶不再增益）；战士 不限→2.3、3 瓶→4.3（不能收）。
    // 取法师 3 / 道士 2：远程从「零死亡」进到 0.9–1.0，与战士 2.3 的差距从 3 倍量级收到 2.3 倍。
    // 0.11.452 真机验证结论（两套方案都被否）：烬火法师携带 4 → 6 能把 F40 从「90s 剩 26%、2.5 死」
    // 改善到「剩 9%、2 死」，但仍打不完；而混合口径（ENGAGE=0.5）烬火法师死/层 0.5 → 0.4，
    // 与常规档 0.4 打平，档位梯度塌陷（0.11.443 硬约束）。再把深层回复 1.0625 提到 1.3 能让 F40
    // 41.5/42.3s 0 死，但 ember mage 直接掉到 0.2 < normal 0.4 倒挂。两套都回滚，维持 4 瓶。
    deepCapByClass: { mage: 4, taoist: 2 },
    desc: "生命 +35% / 攻击 +25%，经验 +25%，品质 +1 档"
  },
  {
    id: "ashen",
    label: "灰烬",
    unlock: 100,
    abyss: 10,
    // 0.11.210：原本 ×2.2 生命 / ×1.9 攻击。模拟器补齐难度档口径后的 20 种子实测：
    // 战 994 / 法 1346 / 道 210 —— 每 2 关死一次，等于「这一档根本不可通关」。
    // 五组拆解（TIER_NO_MONSTER / ELITE / POTION / PHASE / CHASE）证明只有怪物数值缩放是决定性的
    // （关掉它 战 994→14、法 1346→29、道 210→0），其余四层都只是锦上添花。
    // 改成 ×1.6 生命 / ×1.4 攻击：20 种子 战 232 / 法 481 / 道 27（战每 8.6 关、法每 4.2 关死一次），
    // 比烬火档（×1.35/×1.25 → 63/95/8）硬一个量级，同时 100 关能推到尾声而不是卡在第 4 关。
    hpMult: 1.6,
    atkMult: 1.4,
    expB: 0.6,
    qBonus: 2,
    // 0.11.196 灰烬档第二层差异（词缀之外）：精英更密。
    // 精英率 0.12→0.30、每图上限 3→4：百图实测平均精英 1.61→3.27 只/图（约 2 倍，86% 的图不满上限），
    // 承伤上升但精英经验/金币×2、掉落品质 +2 档同步变好——「更危险也更肥」的档位性格，不是纯数值放大。
    // 0.11.211：0.30 → 0.22。20 种子（灰烬 ×1.6/×1.4）实测精英率对三个职业的敏感度完全不对称：
    //   0.30 → 战 232 / 法 481 / 道 27；0.26 → 211/470/25；0.22 → 248/359/24；0.18 → 247/364/26。
    // 法师单职业 −25%，战士/道士在噪声内（±8%）——因为法师吃「杂兵 + 精英 + 追击首领」三层叠加，
    // 战士基本只吃首领单体。0.22 与 0.18 结果已饱和，取 0.22 保留「精英比常规档密近 2 倍」的档位性格。
    eChance: 0.22,
    eCap: 4,
    // 0.11.214：后段药水回复 50% → 23%（近战职业唯一可加压的旋钮，法师走 healByClass 0.7 不受影响）。
    // 依据新口径 40 种子（切档接力，满装 Lv.41 打 F51+）：0.5 时 战 2 / 道 0 死每千关次，等于后段无压力；
    // 0.25 → 战 83 / 道 58；0.23 → 战 98 / 道 71；0.2 → 战士 79 反超法师 73（法师恒定 139）。
    // 0.11.198 灰烬档第四层差异（后段资源收紧）：第 51 关起每瓶药只回 50%，且每关入场最多带 1 瓶。
    // 依据 §4 矩阵：单开「破甲」或「药水回复减半」都撬不动战士后段（9 死/后段 0 死不变），
    // 只有「入场限 1 瓶 + 后段回复 50%」才把后段压出真死亡（20 种子后段 3 死、最低血 0%、38 关跌破 25%）。
    healMult: 0.23,
    potionMax: 1,
    capFrom: 51,
    // 0.11.218：按职业的后段药水规则合并成一张表 byClass[职业] = [每关上限, 每瓶回复倍率]。
    // 合并前是 capByClass / healByClass 两张表 + potionRules 里两段取值，首屏装不下（超门限 9B）；
    // 合并后与应用行为完全等价，只是把「同一职业的两个数」放在一行里。
    //   法师 [3, 0.7]：0.11.209 按职业给 3 瓶（依据 0.11.208 的 100 种子：全局 1 瓶时 战 58 / 法 364 / 道 20，
    //     法师被打崩是「杂兵 + 红圈 + 追击首领」三层叠加）；0.11.212 再放宽到每瓶回 70%
    //     （20 种子：0.50 → 法 359；0.60 → 329；0.70 → 284；0.85 → 255，战/道 全程不动）。
    // 未列出的职业沿用 potionMax / healMult（即 1 瓶 / 0.23）。
    // 0.11.219：第三位是「该职业吃到的怪物普攻倍率」——0.11.217/0.218 的归因显示
    // 道士每关承伤 997，比战士 1346 低 26%、比法师 1394 低 29%（远程站位 + 骨卫挡刀），
    // 压治疗/压药水都无效（治疗 5%→32% 只让死亡 73→50）。40 种子扫描：1.0 → 道 50（2.5/卷）、
    // 1.08 → 78（3.9/卷）、1.10 → 84（4.2/卷）。取 1.08 把道士拉进 3.0–4.0 死/卷目标区间，
    // 0.11.255：主线（1–100 关）第一次按档位量化，灰烬三职业死亡数极不均衡（3 种子：
    // 战 23.7 / 法 6.7 / 道 7.3，战士是另两职业 3 倍以上）。按「作用域窄优先」用第 3 位主线承伤系数
    // （不影响深层，深层另有 DEEP_DMG_BY_CLASS）：战士 0.85（→16）、法师 1.2（→10.3）、道士保持 1.08。
    byClass: { warrior: [1, 0.23, 0.85], mage: [3, 0.7, 1.2], taoist: [1, 0.23, 1.08] },
    // 0.11.209 第七层差异（首领开始追人）：第 51 关起首领以 1.15 倍基础移速接近玩家，走到普攻可及的 92% 处停。
    // 依据 0.11.208 的 100 种子：仅 F51+ 开启时死亡数完全不变（57/108/1），但法师峰值承伤 88.8%→283.8%、
    // 道士 59.8%→176.5%，法师后段跌破 50% 的关次 ×11 —— 这是「督战感」而不是「加死亡」的旋钮，
    // 正好补上灰烬档后段「站着不动也不死」的空白。常规 / 烬火档不配置即恒为 0，行为逐字不变。
    chaseRate: 1.15,
    // 0.11.199 灰烬档第五层差异（首领本人变强）：生命 ≤50% 后进入灰烬形态，攻击 ×1.2。
    // 依据 §4 矩阵：首领残血 ×1.2 让战士 F4 承伤 +10.9%（15917→17647）、20 种子多 1 死；
    // ×1.4 会多 6 死（9→15），对已经放大过的灰烬首领太狠，所以取 1.2。
    phaseMult: 1.2,
    // 0.11.201 灰烬档第六层差异（通关有额外收益）：每张图通关额外给一份「灰烬抽取」——金币 + 1 件必带专属词缀的装备。
    // 前五层差异全在「变难」，没有一层给「多打一遍的回报」；灰烬档要求百图通关 + 深层 10 层，
    // 缺回报时玩家只会打一次看个新鲜。数值刻意克制（金币接近一次通关奖励的 4 倍、装备 1 件），避免刷图通胀。
    reward: { gold: 240, drops: 1 },
    // 0.11.198：后段药水规则不写进 desc——640×360 的难度面板已经顶满（见 ui-difficulty 用例），
    // 再加一句就会让面板内部滚动。规则改为进图时用 toast + 日志告知（真正生效的那一刻才需要知道）。
    desc: "生命 +60% / 攻击 +40%，经验 +60%，品质 +2 档，专属词缀：收割/爆裂"
  }
];

// 单档是否解锁：主线通关数与深层历史最深两个门槛都要满足。
export function difficultyUnlocked(tier, clearedMaps = 0, abyssBest = 0) {
  if (!tier) return false;
  return clearedMaps >= (tier.unlock || 0) && abyssBest >= (tier.abyss || 0);
}

// 未解锁时缺什么：给 UI 一句能照做的提示（不让玩家对着「130 张图」这种数字干瞪眼）。
export function difficultyLockHint(tier, clearedMaps = 0, abyssBest = 0) {
  if (difficultyUnlocked(tier, clearedMaps, abyssBest)) return "";
  const parts = [];
  if (clearedMaps < (tier.unlock || 0)) parts.push(`通关 ${tier.unlock} 张图（当前 ${clearedMaps}/100）`);
  if (abyssBest < (tier.abyss || 0)) parts.push(`深层推进到第 ${tier.abyss} 层（当前最深 ${abyssBest} 层）`);
  return parts.join("，并");
}

// 解析难度：未解锁时回退常规。返回难度配置对象。
export function resolveDifficulty(tierId, clearedMaps = 0, abyssBest = 0) {
  const tier = DIFFICULTY_TIERS.find((entry) => entry.id === tierId) || DIFFICULTY_TIERS[0];
  if (!difficultyUnlocked(tier, clearedMaps, abyssBest)) return DIFFICULTY_TIERS[0];
  return tier;
}

// 难度档的药水规则（0.11.198）：返回 { healMult, cap }。
// cap = -1 表示不限制；只有配置了 capFrom 的档位（当前仅灰烬）在「后段关卡」收紧。
// 门槛用当前地图的 stageNumber 而不是通关数：灰烬档本身要求百图通关（clearedMaps 恒为 100），
// 拿通关数当门槛会让「第 51 关」永远不成立。
// 0.11.209：第 5 参 classId 支持按职业给不同上限（灰烬档法师 3 瓶 / 其他 1 瓶）；
// 同时把「首领追击倍率」并进同一份档位规则（chase），让进图时算一次就够，updateBoss 直接读。
// 传空 classId 时退回全局 potionMax，保证旧调用点行为逐字不变。
// 0.11.248/0.11.249：深层承伤系数（按档位 × 按职业）。归因口径见 tools/abyss-play-sim.mjs 的
// 「死因占比 / 承伤桶占比」——三档深层的死因都是「首领普攻」占 70–97%，因为近战必须贴身，
// 而烬火/灰烬的首领又会追击远程（chaseRate 1.15），把 220 射程的距离优势抹平。
// 实测（F311–F330，1 种子，死/层）：常规 战 1.4→0.1（0.45）；烬火 战 1.9→0.3（0.4）；
// 灰烬 战 1.6→0.3（0.45）、法 1.9→0.5（0.35）、道 1.1→0.4（0.6）：追击让远程吃满普攻。
// 烬火远程**刻意不配**：这一档已经有「深层药水上限 法师 3 / 道士 2」的远程税（deepCapByClass），
// 再叠承伤系数会把这档性格抹掉；灰烬没有药水上限、只有首领追击，所以反过来用系数。
// 0.11.345：烬火战士 0.4 → 0.36。三档 × 三职业体检（ashen/normal/ember，F240–F330）发现
// **烬火战士是唯一还有墙的格子**：0.4 时区间死亡 7%（CI 5–10%）且 F255 下界 61%（100% 点估计、死药恒 0），
// 而灰烬战士已经 4% —— 中间档比最高档还难，属于梯度倒挂，且墙意味着「这一格玩家过不去」。
// 逐个实测（8 种子 n=728，只改这一个数）：0.40 → 7% + 墙 F255(61%)；0.38 → 4% + 墙 F255(53%)；
// **0.36 → 3%（CI 2–4%）无墙**；0.32 → 1%（过头，比常规档还软）。取 0.36：清墙且与灰烬 4% 同量级。
// 注意 0.38→0.36 之间是悬崖（F255 是「药够不够撑完」的二值结构），不是线性可插值的。
export const DEEP_DMG_BY_CLASS = {
  normal: { warrior: 0.45 },
  ember: { warrior: 0.36, mage: 0.6, taoist: 0.6 },
  ashen: { warrior: 0.45, mage: 0.7, taoist: 1.0 }
};

// 0.11.347：深层难度档金币系数（只对 abyssFloor>0 生效，主线不动）。
// 事实依据（0.11.347 新加的收益读数，warrior / F240–F330 / 6 种子）：
//   金币/层 常规 2097 · 烬火 2098 · 灰烬 2099 —— 三档完全一样，因为金币结算路径（main.js 的 goldGain）
//   只乘过「猎金」祝福，从来没接过难度档。也就是说：深层越高难度只换来更多承伤、更慢的经验，
//   金币（强化的唯一硬通货）一分不多。收益指数 灰烬÷烬火 = 26,742/22,575 = **1.18**，未过 1.2 判据线。
// 为什么不加 expB：0.11.347 的「升级/层」读数在深层恒为 0.00 —— 深层等级已封顶，经验在深层是死钱，
// 加 expB 玩家一点都感觉不到（这是本轮被数据否掉的方案，别再回头试）。
// 取值：烬火 1.15 / 灰烬 1.4 → 金币 2413 / 2940 每层，灰烬÷烬火 ≈ 1.22，越过判据线且不尖。
// 金币只经「买强化」间接抬高战力，不是直接加数值，所以不会像 attack/承伤系数那样把墙推倒；
// 改动后按惯例复测九格死亡，确认没把深层调软。
export const DEEP_GOLD_BY_TIER = Object.freeze({ normal: 1, ember: 1.15, ashen: 1.4 });

// 查表：不在深层、或档位不认识时返回 1（线上/模拟同源，两边都必须走这一个函数）。
export function deepGoldMult(floor, tierId) {
  if (!(Math.floor(Number(floor) || 0) > 0)) return 1;
  const mult = DEEP_GOLD_BY_TIER[tierId] ?? 1;
  return mult > 0 ? mult : 1;
}

// 0.11.344：深层药水回复 32% → 34%（= 1.0625 倍）。
// 依据（0.11.343 的「死药」读数）：深层 19 个有死亡的层，死亡瞬间背包剩余药水全为 0 ⇒ 死亡是「药喝光后裸奔」，
// 加供给有效、削峰值无效。预演三档（环境变量 LATE_POTION_HEAL，改码前测）：
//   32%：warrior 6%、余墙 F255；34%（本值）：warrior 4% 无墙、mage 17%→12%、taoist 8%→6%；36%：warrior 2%（过头）。
// 所以 34% 是最小必要值，不再往上加；要再降死亡只能动药水上限/掉落，不能靠继续加回复。
const DEEP_HEAL_MULT = 1.0625;

// 0.11.552：药水基础回复比例与展示百分比共用一份常量/换算；
// 商店说明与进图提示都调用 potionHealPercent，避免深层 34% / 灰烬 7%·22% 仍显示 32% 或「减半」。
export const POTION_HEAL_BASE = 0.32;

export function potionHealPercent(healMult = 1) {
  const mult = Number(healMult);
  return Math.round(POTION_HEAL_BASE * (Number.isFinite(mult) ? mult : 1) * 100);
}

export function potionRules(tierId, clearedMaps = 0, abyssBest = 0, stageNo = 0, classId = "", abyssFloor = 0) {
  const tier = resolveDifficulty(tierId, clearedMaps, abyssBest);
  // 0.11.218：一张 byClass 表同时给出 [上限, 回复倍率]，少一次查表也少一份首屏字节。
  const own = tier.byClass?.[classId];
  // 0.11.223：深层内药水回落到常规档（回复 100%），档位只收紧主线后段。
  // 依据：灰烬深层每层 35–37 死，主因是「1 瓶药 + 23% 回复」；放回常规后降到 1.3 死/层。
  // 0.11.236：但「不限携带」留下了另一个洞——烬火/常规档深层远程 0 死，因为药水供给过剩。
  // 改为按档位的 deepCapByClass 给深层携带上限（当前只有烬火配了法师 3 / 道士 3，战士不限）。
  // 这一段必须在 capFrom 早退之前：烬火/常规没有 capFrom，早退会把深层上限整个跳过。
  if (abyssFloor > 0)
    return {
      healMult: DEEP_HEAL_MULT,
      cap: tier.deepCapByClass?.[classId] ?? -1,
      chase: tier.chaseRate || 0,
      dmg: DEEP_DMG_BY_CLASS[tier.id]?.[classId] ?? own?.[2] ?? 1
    };
  const from = tier?.capFrom || 0;
  if (!from || stageNo < from) return { healMult: 1, cap: -1, chase: 0, dmg: 1 };
  return {
    healMult: own?.[1] ?? tier.healMult ?? 1,
    cap: own?.[0] ?? tier.potionMax ?? -1,
    chase: tier.chaseRate || 0,
    // 0.11.219：按职业的怪物普攻倍率（未配置恒 1），进图时写进 state.incomingMult。
    dmg: own?.[2] ?? 1
  };
}

// 首领灰烬形态（0.11.199）：生命 ≤50% 时的攻击倍率。纯函数，方便单测锁数值。
// 只有配置了 phaseMult 的难度档（当前仅灰烬）在残血时放大，其它档恒为 1。
export function bossPhaseAttackMult(tierId, hp = 1, maxHp = 1, clearedMaps = 0, abyssBest = 0) {
  const tier = resolveDifficulty(tierId, clearedMaps, abyssBest);
  const mult = tier?.phaseMult || 1;
  if (mult <= 1) return 1;
  return hp <= maxHp * 0.5 ? mult : 1;
}

// 灰烬档通关额外收益（0.11.201）：非灰烬档一律返回 0 / 0，保证常规与烬火的行为逐字不变。
export function rewardFor(tierId, clearedMaps = 0, abyssBest = 0) {
  const tier = resolveDifficulty(tierId, clearedMaps, abyssBest);
  const reward = tier?.reward;
  return reward ? { gold: reward.gold, drops: reward.drops } : { gold: 0, drops: 0 };
}

// 已解锁的难度列表（供 UI 展示与循环切换）。
export function unlockedDifficulties(clearedMaps = 0, abyssBest = 0) {
  return DIFFICULTY_TIERS.filter((tier) => difficultyUnlocked(tier, clearedMaps, abyssBest));
}

// 难度对怪物数值的缩放：一次算出 hp / attack / exp 的新值。
export function scaleForDifficulty({ hp, attack, exp = 0 }, difficulty) {
  const tier = difficulty || DIFFICULTY_TIERS[0];
  return {
    hp: Math.max(1, Math.round(hp * tier.hpMult)),
    attack: Math.max(1, Math.round(attack * tier.atkMult)),
    exp: Math.max(0, Math.round(exp * (1 + tier.expB)))
  };
}

// 掉落品质提升：white → blue → purple → orange，封顶 orange。
const QUALITY_ORDER = ["white", "blue", "purple", "orange"];
export function upgradeQuality(quality, bonus = 0) {
  const index = QUALITY_ORDER.indexOf(quality);
  if (index < 0) return quality;
  return QUALITY_ORDER[Math.min(QUALITY_ORDER.length - 1, index + Math.max(0, bonus))];
}

// 0.11.238：品质终于进结算了。0.11.237 查明 `quality` 此前只被掉落光束与日志读取——
// 档位 desc 里的「品质 +1/+2 档」在数值上零效果，「灰烬档更肥」只是一句文案。
// 现在每升一档品质，装备 base power 按系数放大（只缩放 power，不动 desc 文案：
// desc 是「基础描述」，强化 / 词缀本来也都单独叠加）。金币 / 药水 / 材料没有 power，不受影响。
const QUALITY_POWER_MULT = { white: 1, blue: 1.06, purple: 1.12, orange: 1.2 };
export function qualityPowerMult(quality) {
  return QUALITY_POWER_MULT[quality] || 1;
}

// 掉落品质统一入口：先提档，再按 from→to 的比值放大 power（一次掉落只放大一次）。
// 线上 spawnDrop 与模拟器 handleDrops 都必须走这里，否则「品质 → 战力」会两侧漂移。
export function applyDropQuality(item, bonus = 0) {
  if (!item || !item.quality) return item;
  const next = upgradeQuality(item.quality, bonus);
  if (next === item.quality) return item;
  const ratio = qualityPowerMult(next) / qualityPowerMult(item.quality);
  item.quality = next;
  if (item.power) item.power = Math.max(1, Math.round(item.power * ratio));
  return item;
}

// 0.11.241：深层掉落随层数变强（「越深越肥」缺的另一半）。
// 现状缺口：深层里怪物在长（生命 +14%/层、攻击 +7%/层），但玩家的装备来源只有百图那套
// 章节掉落——词缀数值按 map.levelMin/levelMax（章节等级）缩放、品质加成又在 F20 就顶到橙。
// 结果是 F20 之后再往下打，除了经验没有任何「变强」的理由，深层的正反馈只剩层数本身。
// 系数按层线性、不设上限（0.06%/层：F100 +6%、F311 +18.7%、F330 +19.8%），只放大装备基础 power，
// 不碰词缀/强化/战斗公式——差异全部落在「战力」这一个数字上，便于模拟器与原值对照。
export const ABYSS_DROP_POWER_PER_FLOOR = 0.0006;

// 0.11.243：浅层那 0.06%/层 在深层完全不够用——F311→F330 只有 +1.1%，
// 实测装备总战力到 F325 就彻底封顶（1515），玩家在深层看不到任何成长。
// 深层（>F300）改成 1.2%/层（20 层 +27%），基座保留浅层的 F300=1.18 不跳变：
// F311 ×1.34 / F320 ×1.46 / F330 ×1.61。仍然只放大装备基础 power，不碰词缀/强化/战斗公式。
// 与怪物侧对照：怪物生命 +14%/层，所以玩家永远追不上——「越玩越强，但越深越难」。
export const ABYSS_DROP_POWER_DEEP_FROM = 300;
export const ABYSS_DROP_POWER_DEEP_PER_FLOOR = 0.012;

// 0.11.247：深层「单次受击封顶」。深层首领与杂兵的单发伤害能达到玩家最大生命的 90%+，
// 表现是「血条从 60% 一发压到 4%」——玩家没有操作空间，只有运气（法师 F311 最低血 4%、
// 战士 1.4 死/层都是这一类尖峰）。深层内把单次受击压到 ≤35% 最大生命：
// 不改总输出、不改怪物数量，只削「一击穿底」的形态。主线（abyssFloor=0）原样返回，逐关校准不受影响。
export const DEEP_HIT_CAP = 0.3;
export function capDeepHit(amount, maxHp, abyssFloor) {
  if (!(abyssFloor > 0) || !(maxHp > 0)) return amount;
  return Math.min(amount, Math.max(1, Math.round(maxHp * DEEP_HIT_CAP)));
}

// 0.11.350：深层「高难档更肥」的成对实现（战力↑ + 怪物攻击↑）。
// 为什么必须成对：深层死亡是供给侧临界（见 经验/09），单加战力会直接把灰烬打软——
// 实测 ashen 1.25 倍战力：战/法/道 4/6/7% → 1/3/1%，等于把「灰烬更难」这条设计意图抹掉。
// 成对之后的语义是标准 ARPG 的高风险高回报：同一层灰烬掉得更肥，但也打得更痛。
// 主线（abyssFloor=0）两者都不生效，百图逐字不变。
export const DEEP_DROP_POWER_BY_TIER = Object.freeze({ normal: 1, ember: 1.06, ashen: 1.2 });
// 怪物攻击的档位放大要跟战力同步，否则死亡会掉；取值按「战力换算成有效减伤」的经验比例配。
export const DEEP_MONSTER_ATK_BY_TIER = Object.freeze({ normal: 1, ember: 1.05, ashen: 1.11 });

export function deepDropPowerMult(tierId) {
  const mult = DEEP_DROP_POWER_BY_TIER[tierId] ?? 1;
  return mult > 0 ? mult : 1;
}

export function deepMonsterAtkMult(tierId) {
  const mult = DEEP_MONSTER_ATK_BY_TIER[tierId] ?? 1;
  return mult > 0 ? mult : 1;
}

export function abyssDropPowerMult(floor) {
  const n = Math.max(0, Math.floor(Number(floor) || 0));
  const shallow = 1 + Math.min(n, ABYSS_DROP_POWER_DEEP_FROM) * ABYSS_DROP_POWER_PER_FLOOR;
  if (n <= ABYSS_DROP_POWER_DEEP_FROM) return shallow;
  return shallow * (1 + (n - ABYSS_DROP_POWER_DEEP_FROM) * ABYSS_DROP_POWER_DEEP_PER_FLOOR);
}

// 把层数系数落到一件装备上（与 applyDropQuality 同样是原地改，调用方与模拟器共用）。
// 没有 power 的掉落（药水/金币/材料/首领印记）原样返回，避免造出「战力 1」的空壳字段。
// 0.11.242：章节锯齿（每 10 层循环回新手档）改在 maps.js 的掉落表里归一化，
// 这里只负责「深一层更肥」的连续放大，两者正交、互不重复。
export function applyAbyssDropPower(item, floor, tierId) {
  if (!item || !item.power) return item;
  // 0.11.350：层数倍率 × 档位倍率（档位缺省 1，旧调用点行为不变）
  const mult = abyssDropPowerMult(floor) * deepDropPowerMult(tierId);
  if (mult <= 1) return item;
  item.power = Math.max(1, Math.round(item.power * mult));
  return item;
}

// 0.11.353：深层词缀数值也要随层放大——0.11.352 收尾实测的缺口：
// `applyAbyssDropPower` 从一开始只改 `item.power`，**从来没有碰过词缀数值**。深层复用的仍是百图章节图
// （levelMin/levelMax 只有 21–41），所以 F240 的攻击词缀≈12 点、F330≈11 点，而装备 power 已被 ×1.37–1.93
// 放大到数百 ⇒ 词缀对战力贡献只有 2–5%，深层重铸（花金币换一条 attack 词缀 +12）基本没有价值，
// 玩家看到「词缀 N 条」也感觉不到收益。
// 口径与 `applyAbyssDropPower` 完全同源（层数倍率 × 档位倍率），只放大绝对值词缀；
// **百分比词缀（regen 恢复 %）不放大**——它是比率型数值，跟着战力一起涨会变成隐藏乘区。
// 深层词缀基数额外放大：只跟 power 同倍率（×1.37–1.93）时，实测词缀仍只占有效战力 30–39‰（3–4%），
// 玩家完全感觉不到「深层词缀更值钱」。这里再乘一个固定基数，把词缀抬到「值得为它重铸」的量级。
export const ABYSS_AFFIX_DEEP_BONUS = 2;

// 单条词缀的深层放大（纯函数）。掉落与**重铸**必须走同一个入口，否则会分裂成两套数值：
// 重铸按玩家等级滚词缀、掉落按层放大，深层越深「捡的比铸的好」，重铸变废功能。
export function scaleAbyssAffixValue(affix, floor, tierId) {
  if (!affix) return affix;
  // 主线（floor ≤ 0）必须逐字不变：基数额外放大是深层的补偿，不能漏到百图。
  if (!(Number(floor) > 0)) return affix;
  if (affix.percent) return affix; // 比率型词缀不参与，避免变成隐藏乘区
  // 生命词缀同样不放大：hp 按层放大等于直接抬高生命池，把深层死亡整体压掉（实测把九格梯度抹平），
  // 而玩家体感不到「掉得更肥」。攻击 / 防御才是「词缀值钱」的主体。
  if (affix.key === "hp") return affix;
  const mult = abyssDropPowerMult(floor) * deepDropPowerMult(tierId) * ABYSS_AFFIX_DEEP_BONUS;
  if (mult <= 1) return affix;
  return { ...affix, value: Math.max(1, Math.round((Number(affix.value) || 0) * mult)) };
}

export function applyAbyssAffixValue(item, floor, tierId) {
  if (!item || !Array.isArray(item.affixes) || !item.affixes.length) return item;
  // 主线（floor ≤ 0）必须逐字不变：基数额外放大是深层的补偿，不能漏到百图。
  if (!(Number(floor) > 0)) return item;
  item.affixes = item.affixes.map((affix) => scaleAbyssAffixValue(affix, floor, tierId));
  return item;
}

// ============ 无尽深层 ============
// 百图通关后解锁：层数无上限，每层继承上一层的数值成长，每 10 层一个 Boss。
// 层数越高，怪物数值与掉落品质越高——这是百图之后的长期目标循环。
export const ABYSS_RULES = {
  hpGrowthPerFloor: 0.14,
  // 0.8.38：0.11→0.07。实测 F10 首领层毕业装 10 秒连死 6 次（死亡循环）——
  // 攻击成长直接乘 boss 基准（本就高于普通怪），10 层 ×2.1 达百图终关 2.3 倍。
  attackGrowthPerFloor: 0.07,
  expGrowthPerFloor: 0.18,
  bossEvery: 10,
  qualityGrowthPerFloor: 0.15 // 每层累积到 1 才升一档品质
};

// 深层第 N 层的怪物与 Boss 数值倍率。
export function abyssMultipliers(floor, tierId) {
  const n = Math.max(0, Math.floor(Number(floor) || 0));
  return {
    hp: 1 + n * ABYSS_RULES.hpGrowthPerFloor,
    // 0.11.350：档位也放大深层怪物攻击（与 DEEP_DROP_POWER_BY_TIER 成对，见上方注释）。
    attack: (1 + n * ABYSS_RULES.attackGrowthPerFloor) * deepMonsterAtkMult(tierId),
    exp: 1 + n * ABYSS_RULES.expGrowthPerFloor
  };
}

// 0.9.4：F231 起深层回响普攻硬上限 1,500。此前 F237 已到 1,583、F240 到 2,278，
// 任何命中都等于秒杀，5 瓶药水也无法覆盖；1,500 让满血吃一发剩 83，可喝药后再战。
export const ABYSS_BOSS_ATTACK_CAP = 1500;
const ABYSS_BOSS_ATTACK_CAP_FROM = 231;

export function capAbyssBossAttack(floor, attack) {
  const n = Math.max(0, Math.floor(Number(floor) || 0));
  const value = Math.max(0, Math.round(Number(attack) || 0));
  return n >= ABYSS_BOSS_ATTACK_CAP_FROM ? Math.min(value, ABYSS_BOSS_ATTACK_CAP) : value;
}

// 深层成长文案：old 版写“每层 +14%”，会被误读成复利；实际公式是相对基础值加法。
// 同一章内（F1–F10、F11–F20…）每层累加 14% 基础生命，换章后基础值提升。
export function abyssGrowthText() {
  const hp = Math.round(ABYSS_RULES.hpGrowthPerFloor * 100);
  const attack = Math.round(ABYSS_RULES.attackGrowthPerFloor * 100);
  return `同章每层 +${hp}% 基础生命 / +${attack}% 基础攻击，10 层换章`;
}

// 任意两层之间的“相对生命增幅”，用于解释为什么 F80→F90 不是 +140%。
export function abyssRelativeHpGain(fromFloor, toFloor) {
  const from = abyssMultipliers(fromFloor).hp;
  const to = abyssMultipliers(toFloor).hp;
  if (from <= 0) return 0;
  return (to / from - 1) * 100;
}

// 深层每层入口一次性补给：只有第一次进入该深层才发放。
// 用 visitedMaps 作为“已领过”的持久标记；死亡重进 / 刷新都不会重复领。
// 0.8.85：F90 终局入口一次补给 5 瓶。真实键鼠验收显示：普通怪降档后，
// 20 瓶起步的存档清完 5 只任务怪只剩约 4 瓶，而回响实战约需 5 瓶，差 1 瓶无法收尾。
// 终局层单独补 5 瓶，使 20 瓶起步拥有 25 瓶完整预算；F1–F89 仍只发 1 瓶。
// 0.8.90：F110 真实键鼠 584.7s/+52，回响 187,436 HP、39 次回响阶段死亡；
// 与 F90 同样属于“整十终局层只发 1 瓶药水”的补给缺口。F90 及 F100+ 的整十层
// 统一改为首进 5 瓶，让回响战有足够容错；F1–F89 的非整十层仍只发 1 瓶。
export function abyssEntrySupplyGain(mapId, floor, firstVisit) {
  if (!firstVisit) return 0;
  if (!String(mapId || "").startsWith("abyss-F")) return 0;
  const depth = Math.max(0, Math.floor(Number(floor) || 0));
  if (depth <= 0) return 0;
  if (depth >= 90 && depth % 10 === 0) return 5; // F90/F100/F110…整十终局层补给
  // 0.11.420 深层入口补给 +1：F21 起每层首访给 2 瓶（F1–F20 仍 1 瓶）。
  // 依据是「独占跑」的 3 次同配置基线：F25/180s 药水 21→0/0/1（≈7 瓶/层）、死亡 2/2/0，
  // 与理论模拟（0 死亡、0–1 瓶/层）差一个数量级 —— 差在机器人不拉扯，但「每层 7 瓶」说明
  // 药水预算确实紧：深层每层要清 5 只 + 击破回响，单瓶回血量追不上单次受击上限 30%。
  // 只补入口瓶数这一条轴，不动掉落权重、不动怪物强度、不动药水价格。
  if (depth >= 21) return 2;
  return 1;
}

// F90 回响 B 方案：只有“先清 5 只普通怪、再击破回响”才算通关。
// rule=clear-first 且 kills<need 时，首领死亡当帧不置 bossDefeated，等 42 秒重生后再杀。
// 其他整十层保持旧行为（rule=legacy），避免一次改动影响 F10–F80 的复玩节奏。
export function shouldDeferAbyssBossVictory(rule, kills, need) {
  if (rule !== "clear-first") return false;
  const targetKills = Math.max(1, Math.floor(Number(need) || 0));
  const currentKills = Math.max(0, Math.floor(Number(kills) || 0));
  return currentKills < targetKills;
}

// 0.11.220：深层开放上限与实验层封存名单。
// F321–F330 在 0.10.19/0.10.20 因「默认档 = 一击墙」被封存；0.11.220 已按 F311–F320 的方法逐层补表
// （普通/深渊怪单次 ≤791、回响 545–567 四击窗口、回响 HP 约 372k），因此解除封存、可玩上限推到 F330。
// F331 起仍是未设计层（默认档一击墙），继续由 ABYSS_OPEN_MAX_FLOOR 挡住。
// 将来再扩层必须先让 tests/unit/abyss-sealed-floors.test.mjs 失败、再改这里，不允许静默放开。
export const ABYSS_OPEN_MAX_FLOOR = 330;
export const ABYSS_SEALED_LABEL = "实验层·未开放";
// 封存名单当前为空：F321–F330 已开放。保留结构与 isAbyssFloorSealed 判定，便于下次扩层直接填名单。
export const ABYSS_SEALED_FLOORS = Object.freeze([]);

// 该层是否在封存名单里（当前为空，恒 false）。
export function isAbyssFloorSealed(floor) {
  return ABYSS_SEALED_FLOORS.includes(Math.floor(Number(floor) || 0));
}

// 该层是否允许进入：1–330 开放，331 起（含封存名单与更深层）一律不允许。
export function canEnterAbyssFloor(floor) {
  const f = Math.floor(Number(floor) || 0);
  return f >= 1 && f <= ABYSS_OPEN_MAX_FLOOR && !isAbyssFloorSealed(f);
}

// 该层是否为 Boss 层；每 10 层一次。
export function isAbyssBossFloor(floor) {
  return Math.max(1, Math.floor(Number(floor) || 1)) % ABYSS_RULES.bossEvery === 0;
}

// 该层掉落品质加成档数。
export function abyssQualityBonus(floor) {
  return Math.floor(Math.max(0, Math.floor(Number(floor) || 0)) * ABYSS_RULES.qualityGrowthPerFloor);
}

// 层数进度：百图通关 → 解锁深层；返回 { unlocked, bestFloor, nextFloor }。
export function abyssProgress({ clearedMaps = 0, bestFloor = 0 } = {}) {
  const unlocked = clearedMaps >= 100;
  return {
    unlocked,
    bestFloor: Math.max(0, Math.floor(Number(bestFloor) || 0)),
    nextFloor: Math.max(1, Math.floor(Number(bestFloor) || 0) + 1)
  };
}

// 0.11.320：回深层的落点。旧公式 `max(abyssFloor, abyssBest)+1` 把「最深层」当「已通关层」，
// 「到了 F12 没打完就离开/死掉」的人再进深层会直接落到 F13，没打完那层被永久跳过。
export function abyssResumeFloor(bestFloor = 0, progress = null) {
  const best = Math.max(0, Math.floor(Number(bestFloor) || 0));
  return !best ? 1 : progress?.[`abyss-F${best}`]?.completed ? best + 1 : best;
}

// ============ 图鉴（怪物）============
// 记录玩家击败过的怪物种类与次数。纯数据，驱动「收集感」与图鉴面板。
// 返回新对象（不修改入参），便于存档比对与单测。
export function recordBestiary(bestiary = {}, monsterName) {
  if (!monsterName) return { ...bestiary };
  const current = bestiary[monsterName] || 0;
  return { ...bestiary, [monsterName]: current + 1 };
}

// 图鉴完成度：已记录种类 / 全部种类。返回 { seen, total, ratio, missing }。
export function bestiaryStats(bestiary = {}, allNames = []) {
  const seen = allNames.filter((name) => (bestiary[name] || 0) > 0).length;
  const total = allNames.length;
  return {
    seen,
    total,
    ratio: total ? seen / total : 0,
    missing: allNames.filter((name) => !(bestiary[name] || 0))
  };
}

// ============ 套装 ============
// docs/03 的 6 套套装原型实现：装备带 setKey 字段，穿戴 2 / 4 / 6 件触发阶梯加成。
// 套装加成只作用于「有效战力 / 生命 / 防御」三项，与 equipmentTotals 同源。
export const SET_BONUSES = {
  边境: { 2: { attack: 12 }, 4: { hp: 120, defense: 8 }, 6: { attack: 40, hp: 300, defense: 20 } },
  苍月: { 2: { defense: 10 }, 4: { attack: 22, hp: 90 }, 6: { defense: 34, attack: 55 } },
  龙脉: { 2: { hp: 90 }, 4: { attack: 20, defense: 12 }, 6: { hp: 420, attack: 48 } },
  冰封: { 2: { defense: 12 }, 4: { hp: 160 }, 6: { defense: 40, attack: 62 } },
  烬火: { 2: { attack: 16 }, 4: { attack: 30, hp: 130 }, 6: { attack: 78, hp: 260 } },
  帝陵: { 2: { attack: 20, defense: 8 }, 4: { hp: 220, defense: 16 }, 6: { attack: 90, hp: 520, defense: 40 } }
};

// 统计已穿戴装备的套装件数：返回 { 套装名: 件数 }。
export function setCounts(equipment = {}) {
  const counts = {};
  for (const item of Object.values(equipment || {})) {
    const key = item?.setKey;
    if (key) counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

// 套装加成汇总：按件数取已激活的最高档（2/4/6），累加三项属性。
// 返回 { attack, hp, defense, active: [{ setKey, pieces, tier, bonus }] }。
export function setBonusTotals(equipment = {}, bonuses = SET_BONUSES) {
  const counts = setCounts(equipment);
  let attack = 0;
  let hp = 0;
  let defense = 0;
  const active = [];
  for (const [setKey, pieces] of Object.entries(counts)) {
    const tiers = bonuses[setKey];
    if (!tiers) continue;
    const reached = Object.keys(tiers)
      .map(Number)
      .filter((tier) => pieces >= tier)
      .sort((a, b) => b - a)[0];
    if (!reached) continue;
    const bonus = tiers[reached];
    attack += bonus.attack || 0;
    hp += bonus.hp || 0;
    defense += bonus.defense || 0;
    active.push({ setKey, pieces, tier: reached, bonus });
  }
  return { attack, hp, defense, active };
}

// 某件装备穿上后离下一档还差几件（供 UI 提示「再穿 1 件触发 4 件套」）。
export function nextSetTier(pieces = 0) {
  for (const tier of [2, 4, 6]) if (pieces < tier) return { tier, missing: tier - pieces };
  return null;
}

// ============ 图鉴称号（0.8.27 P2：零数值收集反馈） ============
// 针对「长线目标感弱」（见 docs/20261106-2130 当前进度分析）的最小解法：
// 集齐一章（该章全部怪物击杀过至少一次）点亮该章图鉴，点亮数量达到门槛授予称号。
// 刻意零数值：不加属性、不掉落，只做展示与收集动机，避免破坏数值平衡。
export const BESTIARY_TITLE_TIERS = [
  { chapters: 1, title: "见闻者" },
  { chapters: 3, title: "博物学徒" },
  { chapters: 6, title: "怪物学者" },
  { chapters: 10, title: "百图全鉴" }
];

// 统计各章图鉴完成度。chapterGroups 形如 [{ name, names: [怪物名...] }]（render 层按章分组）。
// 返回 { perChapter: [{ name, seen, total, done }], doneChapters, totalChapters, title }。
export function bestiaryChapterProgress(chapterGroups, bestiary = {}) {
  const perChapter = (chapterGroups || []).map((group) => {
    const seen = group.names.filter((name) => (bestiary[name] || 0) > 0).length;
    return { name: group.name, seen, total: group.names.length, done: seen >= group.names.length && group.names.length > 0 };
  });
  const doneChapters = perChapter.filter((chapter) => chapter.done).length;
  let title = "";
  for (const tier of BESTIARY_TITLE_TIERS) if (doneChapters >= tier.chapters) title = tier.title;
  return { perChapter, doneChapters, totalChapters: perChapter.length, title };
}

// 0.11.188：已通关图数按**存档**统计，不按 MAP_ORDER。
// 首屏只装 4 张手工图种子，96 张生成图在 chunks/maps.js 懒加载，
// 原来 9 处都用 MAP_ORDER.filter(completed)，懒包到位前「已通关 100 张」会被算成 4，
// resolveDifficulty 随即回落到常规——怪的生命/攻击、击杀经验、掉落品质在头几秒按低难度结算。
export function clearedMapCount(progress) {
  if (!progress || typeof progress !== "object") return 0;
  let cleared = 0;
  // 0.11.324：深层（abyss-F*）不是主线图，不能算进「通关 x/100」。真实档是 100 主线 + abyss-F90，
  // 旧口径会把它显示成 101/100，还会让 syncCampaignGrowth / 章末横幅按「深层清层」触发。
  for (const id of Object.keys(progress)) {
    const entry = progress[id];
    if (entry && entry.completed && !id.startsWith("abyss-")) cleared += 1;
  }
  return cleared;
}
