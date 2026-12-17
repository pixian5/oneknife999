// 资产解析层（0.8.5）：把「地图数据名 → 实际素材文件名」收敛到一处。
//
// 0.6.0 的动作帧接入直接拼 `monster-full-${entity.name}-${action}.webp`，但生成图
// 会给怪物名加章节前缀（如「边境荒原战狼」），素材库却是无前缀的
// `monster-full-荒原战狼-idle.webp`，导致 5–100 关全部 404 并回退几何图形。
// 本模块负责：
// 1. 剥离章节前缀；
// 2. 把 40 个旧生成怪别名到 50 个有动作帧的物种；
// 3. 处理 4 个素材库中不存在的命名；
// 4. Boss 立绘 / 情报头像 / 每图底图的回退链。
//
// 纯数据 + 纯函数，不依赖 DOM，可被 Node 单测直接引用。

export const CHAPTER_SHORTS = ["边境", "苍月", "龙脉", "冰封", "烬火", "幽冥", "天穹", "星陨", "神魔", "帝陵"];

// 50 个带 idle/walk/attack/hit 四帧的物种（0.5.1 素材库）。
export const ACTION_MONSTERS = new Set([
  "冥河巨鳄",
  "冰川巨兽",
  "冰鳞鱼人",
  "噬魂将军",
  "地宫炎蝠",
  "寒霜狼卫",
  "幽冥骑士",
  "断刃老兵",
  "暴雪鹰王",
  "极地魔狼",
  "林间鬼鸮",
  "残破巨像",
  "沉渊海灵",
  "沙丘巨蟒",
  "沙魂亡灵",
  "深岩蠕兽",
  "深海巨章",
  "火焰战狼",
  "火狱邪龙",
  "灰烬影狼",
  "灰烬魔影",
  "灼心魔蝠",
  "烬焰巫侍",
  "烬甲巨虫",
  "热浪妖",
  "焦土鸦王",
  "焦焰飞龙",
  "熔岩蚁后",
  "熔核巨人",
  "玉髓守卫",
  "白骨射手",
  "石甲巨像",
  "矿毒邪蛛",
  "矿道巨虫",
  "礁岩魔龟",
  "祭坛邪灵",
  "苍月鲨卫",
  "苔冠树精",
  "荒原战狼",
  "荒漠毒蝎",
  "藤蔓缚妖",
  "赤甲巨蜥",
  "迷雾妖鸟",
  "金纹毒蟒",
  "铁屑蜥蜴",
  "铁锈傀儡",
  "雾隐蛟",
  "霜苔毒蛙",
  "鬼火妖灵",
  "黑曜石灵",
  // 0.8.40：第一批补全三帧（walk/attack/hit）的普通怪，idle 由原静态单帧复制而来。
  "沙虫",
  "沙蚁群",
  "洞穴邪灵",
  "流沙陷阱怪",
  "深坑蠕虫",
  "深海幼蛟",
  "火岩巨魔",
  "火花精灵",
  "灰烬侦察者",
  "灰烬秃鹫",
  // 2026-11-22：灰鬃狼 / 沙盗斥候 的缺失帧用同源帧派生补齐
  // （idle 复制 walk；attack/hit 由相对动作镜像缩放而来），属临时占位，
  // 真实原画到位后覆盖同名文件并删掉本注释即可。
  "灰鬃狼",
  "沙盗斥候",
  // 2026-11-22：前 4 关 12 种「只有静态单帧」的普通怪，用静态图派生四帧
  // （idle 归一化；walk/attack/hit 为小幅旋转/位移/缩放），属临时占位，
  // 真实原画到位后覆盖同名文件并删掉本注释即可。
  "腐烬矿工",
  "赤牙猎犬",
  "裂脊尸卫",
  "林皮蛛",
  "松鸦盗",
  "枯木菇人",
  "黑岩矿工",
  "落石魔",
  "矿脉蝙蝠",
  "腐毒僵尸",
  "赤砂蝎",
  "枯骨游魂",
  // 2026-11-23：0.8.45 美术线落地的 46 只「独立原画（仅静态单帧）」普通怪，
  // 用静态图派生四帧（idle 归一化；walk/attack/hit 小幅旋转/位移/缩放），属临时占位，
  // 真实动作原画到位后覆盖同名文件并删除本注释。
  "腐烬战奴",
  "赤牙猎兽",
  "残甲尸兵",
  "荒道斥候",
  "潮骨水鬼",
  "蓝鳞海妖",
  "礁甲兽",
  "逐浪刀客",
  "鲨卫",
  "石俑卫",
  "毒虫",
  "铜甲尸",
  "寻宝恶徒",
  "霜牙狼",
  "冻尸兵",
  "冰壳魔",
  "雪原猎手",
  "熔岩奴",
  "火翼魔",
  "焦骨卫",
  "炼狱行刑者",
  "摄魂鬼",
  "冥甲尸",
  "渡魂妖",
  "黄泉守卫",
  "骑士",
  "鬼鸮",
  "遗迹傀儡",
  "雷羽妖",
  "巡天卫",
  "断界法师",
  "陨晶兽",
  "虚空影",
  "星骸兵",
  "禁区猎杀者",
  "堕神卫",
  "魔血骑",
  "战场怨魂",
  "破军修罗",
  "熔岩蛇王",
  "虚影刺客",
  "灰烬魔像",
  "禁卫",
  "金甲尸王",
  "镇国妖师",
  "不灭战魂"
]);

// 40 个旧「章节前缀」生成怪 → 已有动作帧的物种。
// 键为剥离章节前缀后的基础名（与 monster-abilities.js 的 suffix 匹配一致）。
export const MONSTER_ALIASES = {
  腐烬战奴: "断刃老兵",
  赤牙猎兽: "灰烬影狼",
  残甲尸兵: "矿道巨虫",
  荒道斥候: "焦土鸦王",
  潮骨水鬼: "沉渊海灵",
  蓝鳞海妖: "深海巨章",
  礁甲兽: "礁岩魔龟",
  逐浪刀客: "苍月鲨卫",
  石俑卫: "石甲巨像",
  毒虫: "矿毒邪蛛",
  铜甲尸: "玉髓守卫",
  寻宝恶徒: "白骨射手",
  霜牙狼: "极地魔狼",
  冻尸兵: "冰川巨兽",
  冰壳魔: "冰鳞鱼人",
  雪原猎手: "暴雪鹰王",
  熔岩奴: "热浪妖",
  火翼魔: "火狱邪龙",
  焦骨卫: "熔核巨人",
  // 0.8.40：道士召唤物「骨卫」此前没有别名，渲染层拼出 monster-full-骨卫-idle.png → 每次召唤 404 一次。
  骨卫: "白骨射手",
  炼狱行刑者: "烬甲巨虫",
  摄魂鬼: "鬼火妖灵",
  冥甲尸: "幽冥骑士",
  渡魂妖: "噬魂将军",
  黄泉守卫: "冥河巨鳄",
  遗迹傀儡: "铁锈傀儡",
  雷羽妖: "迷雾妖鸟",
  巡天卫: "残破巨像",
  断界法师: "祭坛邪灵",
  陨晶兽: "深岩蠕兽",
  虚空影: "雾隐蛟",
  星骸兵: "灼心魔蝠",
  禁区猎杀者: "焦焰飞龙",
  堕神卫: "荒原战狼",
  魔血骑: "赤甲巨蜥",
  战场怨魂: "烬焰巫侍",
  破军修罗: "金纹毒蟒",
  禁卫: "黑曜石灵",
  金甲尸王: "沙魂亡灵",
  镇国妖师: "藤蔓缚妖",
  不灭战魂: "苔冠树精",
  // 4 个 0.6.0 新增命名在素材库里没有同名文件，显式映射到最接近的动作帧物种。
  鬼鸮: "林间鬼鸮",
  熔岩蛇王: "金纹毒蟒",
  虚影刺客: "灰烬魔影",
  灰烬魔像: "石甲巨像"
};

// 场所母题 → 精英怪立绘（通用「XX领主」复用，避免 89 个 Boss 全部回退几何圆）。
export const ARENA_ELITE_PORTRAITS = {
  outpost: "边境铁骑",
  trail: "雾林巨狼",
  stockade: "烬火屠夫",
  ravine: "黑岩魔像",
  altar: "烈焰魔君",
  maze: "苍月海王",
  court: "地宫龙卫",
  gate: "幽冥鬼将",
  sanctum: "冰霜巨人",
  throne: "沙暴巨蝎"
};

export const HANDCRAFTED_ARENA = {
  ash_outskirts: "outpost",
  pine_forest: "trail",
  black_rock_mine: "ravine",
  red_sand_desert: "throne"
};

// 有专属战场立绘的 11 个 Boss。
export const BOSS_PORTRAITS = new Set([
  "裂碑领主",
  "沧海妖皇",
  "地宫龙君",
  "玄冰魔王",
  "焚天魔尊",
  "幽冥鬼帝",
  "天穹圣主",
  "星陨邪神",
  "神魔战皇",
  "玄烬帝尊",
  "灰烬霸主"
]);

// 章节末 Boss 的 UI 头像：通用领主按章节回退，避免全部显示裂碑领主。
export const CHAPTER_BOSS_PORTRAITS = [
  "灰烬霸主",
  "沧海妖皇",
  "地宫龙君",
  "玄冰魔王",
  "焚天魔尊",
  "幽冥鬼帝",
  "天穹圣主",
  "星陨邪神",
  "神魔战皇",
  "玄烬帝尊"
];

// 通用 Boss 的章节色调（source-atop 叠色，渲染层统一 0.22 透明度）。
export const CHAPTER_TINTS = ["#b06a3a", "#3a7ab0", "#7a6a3a", "#6aa0c0", "#c04a2a", "#6a4a8a", "#b09040", "#4a4a7a", "#a03a3a", "#c0a040"];

const MONSTER_ACTIONS = new Set(["idle", "walk", "attack", "hit"]);

// 0.8.27：已补齐 walk/attack/hit 动作帧的专属 Boss（素材名，含 liebei 英文名版）。
export const BOSS_ACTION_FRAMES = new Set([
  "裂碑领主",
  "沧海妖皇",
  "地宫龙君",
  "玄冰魔王",
  "焚天魔尊",
  "幽冥鬼帝",
  "天穹圣主",
  "星陨邪神",
  "神魔战皇",
  "玄烬帝尊",
  "灰烬霸主",
  "liebei"
]);

// 0.8.27：已补齐 walk/attack/hit 动作帧的 10 个精英（通用领主立绘也会复用）。
export const ELITE_ACTION_FRAMES = new Set([
  "冰霜巨人",
  "地宫龙卫",
  "幽冥鬼将",
  "沙暴巨蝎",
  "烈焰魔君",
  "烬火屠夫",
  "苍月海王",
  "边境铁骑",
  "雾林巨狼",
  "黑岩魔像"
]);

export function stripChapterPrefix(name, chapter = 1) {
  if (!name) return "";
  const short = CHAPTER_SHORTS[(Math.max(1, chapter || 1) - 1) % CHAPTER_SHORTS.length];
  return name.startsWith(short) && name.length > short.length ? name.slice(short.length) : name;
}

// 普通怪贴图：优先动作帧，其次静态单帧。所有返回值都对应 assets/ 下真实文件。
export function resolveMonsterSpriteName(name, action = "idle", map) {
  if (!name) return null;
  // 0.11.109：深层深渊化怪名由 maps.js 拼成「深渊 + 章节短名 + 基础名」；
  // 先剥掉「深渊」前缀再走同一条解析链，否则会拼出不存在的静态文件并 404。
  const normalized = name.startsWith("深渊") ? name.slice(2) : name;
  // 先看完整名是否本身就是动作帧物种 / 别名键（如「苍月鲨卫」「幽冥骑士」本身就以章节短名开头，
  // 不能无条件剥前缀）；再尝试剥离章节前缀。
  // 2026-11-23：自身已有动作帧时优先用自己，别名只作为「无自有帧」时的回退。
  // 之前 exact = 别名优先，会让 0.8.45 新增独立原画的怪仍去借别人的帧。
  const self = ACTION_MONSTERS.has(normalized) ? normalized : null;
  const base = stripChapterPrefix(normalized, map?.chapter || 1);
  const baseSelf = ACTION_MONSTERS.has(base) ? base : null;
  const target = self || baseSelf || MONSTER_ALIASES[normalized] || MONSTER_ALIASES[base] || null;
  if (!target) return `monster-full-${base}.webp`;
  const safeAction = MONSTER_ACTIONS.has(action) ? action : "idle";
  return `monster-full-${target}-${safeAction}.webp`;
}

export function resolveEliteSpriteName(map, action = "idle") {
  const arena = map?.siteStyle?.arena || HANDCRAFTED_ARENA[map?.id] || "outpost";
  const name = ARENA_ELITE_PORTRAITS[arena] || ARENA_ELITE_PORTRAITS.outpost;
  const safe = MONSTER_ACTIONS.has(action) ? action : "idle";
  // 0.8.27：有动作帧的精英按动作拼后缀，否则回退单帧静态立绘。
  if (safe !== "idle" && ELITE_ACTION_FRAMES.has(name)) {
    return `monster-full-精英-${name}-${safe}.webp`;
  }
  return `monster-full-精英-${name}.webp`;
}

// Boss 战场贴图：有专属立绘直接用；通用领主用精英图 + 章节色调。
export function resolveBossSprite(map, action = "idle") {
  const name = map?.boss?.name;
  if (!name) return null;
  const safe = MONSTER_ACTIONS.has(action) ? action : "idle";
  // 0.8.27：命中动作帧白名单时按动作取图，同时返回 fallbackPath 供渲染层逐级回退。
  if (BOSS_PORTRAITS.has(name)) {
    const basePath = `boss-full-${name}.webp`;
    const actionPath = safe !== "idle" && BOSS_ACTION_FRAMES.has(name) ? `boss-full-${name}-${safe}.webp` : basePath;
    return { name, path: actionPath, fallbackPath: basePath, tint: null };
  }
  const arena = map?.siteStyle?.arena || HANDCRAFTED_ARENA[map?.id] || "outpost";
  const elite = ARENA_ELITE_PORTRAITS[arena] || ARENA_ELITE_PORTRAITS.outpost;
  const basePath = `monster-full-精英-${elite}.webp`;
  const actionPath = safe !== "idle" && ELITE_ACTION_FRAMES.has(elite) ? `monster-full-精英-${elite}-${safe}.webp` : basePath;
  return {
    name: `精英-${elite}`,
    path: actionPath,
    fallbackPath: basePath,
    tint: CHAPTER_TINTS[(Math.max(1, map?.chapter || 1) - 1) % CHAPTER_TINTS.length]
  };
}

// 右侧首领情报条头像：有专属 jpg 用专属，否则回退本章章末 Boss。
export function resolveBossUiPortrait(map) {
  const name = map?.boss?.name;
  if (!name) return "boss-liebei.webp";
  if (BOSS_PORTRAITS.has(name)) return `boss-${name}.webp`;
  const chapter = Math.max(1, Math.min(10, map?.chapter || 1));
  return `boss-${CHAPTER_BOSS_PORTRAITS[chapter - 1]}.webp`;
}

// 每图底图：50 张 map-cXX-YY（每章 5 张，按关卡序号循环）。
export function resolveMapBackgroundName(map) {
  // 0.8.40 深层专属底图：abyss 层不再轮换百图章节氛围图。
  // 0.11.66：从「按层在 2 张程序化调色图之间交替」改为「每 80 层换一带专属场景」——
  // F1-80 幽紫地宫 / F81-160 青铜祭坛 / F161-240 血月荒原 / F241-330 虚空神殿，
  // 330 层（含 321-330 封印层）全部落在第 4 带；层数越深，画面语言跟着换，不再原地打转。
  if (map?.abyssFloor > 0) {
    const floor = Math.max(1, Number(map.abyssFloor) || 1);
    const band = Math.min(3, Math.floor((floor - 1) / 80));
    return `abyss-bg-${String(band + 3).padStart(2, "0")}.webp`;
  }
  const chapter = Math.max(1, Math.min(10, map?.chapter || 1));
  const stage = Math.max(1, map?.stageNumber || 1);
  return `map-c${String(chapter).padStart(2, "0")}-${String(((stage - 1) % 5) + 1).padStart(2, "0")}.webp`;
}

// ============ 0.8.29 技能特效贴图与地图物件（豆包 11-06 批次接入） ============

// 技能名 → 施放特效贴图（fx-skill-*.png，四角透明，目标点一次渐隐闪光）。
// 12 张全用上：战士震地冲无贴图（保持粒子+震屏），freeze/frost 用于怪物减速/打断命中玩家的被动视觉。
// 一刀时刻（oneMoment）不走 castSkill 流程，由 main.js 显式以本 key 挂载爆发特效。
export const ULTIMATE_FX = "ultimate";

export const SKILL_FX = {
  破甲斩: "shield", // 护甲碎裂意象
  旋风扫: "whirlwind",
  雷矛术: "chain", // 闪电链
  雷狱: "chain", // 0.10.92：雷狱复用闪电链命中特效
  炎弹术: "fireball", // 0.10.89：与火球共用命中爆炸贴图
  焰痕地带: "fireball",
  烈焰震环: "inferno",
  天火陨星: "meteor",
  蚀骨咒: "poison",
  召唤骨卫: "shadow",
  生息法阵: "heal",
  镇魂符: "holy"
};

// 怪物被动命中玩家时的状态特效（0.8.29）。
export const PASSIVE_FX = { slow: "frost", stun: "freeze" };

// 地图物件：战术节点与地标 → 贴图（prop-*.png）。
export const TACTICAL_PROP = { rest: "prop-campfire", resource: "prop-chest" };
export const LANDMARK_PROP = { watchtower: "prop-watchtower", signpost: "prop-signpost", banner: "prop-banner", rock: "prop-rockpile" };
