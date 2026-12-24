import { CLASSES, STORAGE_KEY, LEGACY_STORAGE_KEY, LEGACY_STORAGE_KEY_V2, EQUIPMENT_SLOT_KEYS, SKILL_UPGRADE } from "./config.js";
import { state } from "./runtime.js";
import { logDebug, logInfo, logWarn, logError } from "./logger.js";

// 《一刀999》存档读写：localStorage 存档落盘、版本迁移表驱动的 schema 升级与清理。

// 当前存档 schema 版本：每次结构变化 +1，并在下方迁移表补一个纯函数即可。
export const CURRENT_SAVE_VERSION = 4;

// 0.10.66 存档安全：主档之外保留上一份有效档；主档损坏 / 主键被误删时自动回退。
// 备份写在主档写入成功之后，配额不足只会导致备份失败，不会反过来阻断主档。
export const SAVE_BACKUP_KEY = `${STORAGE_KEY}-backup`;
export const SAVE_CORRUPT_KEY = `${STORAGE_KEY}-corrupt`;
const MAX_BACKUP_BYTES = 256 * 1024;

// 0.10.37：记录本次读档失败原因（只保留最近一次），由 main.js 转成可读提示。
// null = 本次没有坏档；读取成功或主动清除后消费掉，避免每次启动重复弹窗。
let lastReadIssue = null;
// 最近一次写入成功的原始 JSON：下一次写入时把它放进备份槽，无需每次解析旧档。
let lastGoodRaw = null;
// 更高版本存档被旧页面读到：在用户明确重置/导入前禁止写入，避免把新档降级覆盖。
let futureSaveDetected = false;
// 0.10.67：写入前守卫。多标签冲突检测放在 save-sync 懒模块，主包只留一个钩子。
let beforeSaveWrite = null;
// 0.10.66：写入失败不能静默；由 main.js 注册 toast，所有存档调用点共用。
let saveFailureHandler = null;
let lastFailureNoticeAt = 0;
const FAILURE_NOTICE_INTERVAL_MS = 5000;

export function setSaveFailureHandler(handler) {
  saveFailureHandler = typeof handler === "function" ? handler : null;
}

// 0.10.67：save-sync 懒模块注册写入前守卫；返回 false 表示本轮不写，返回字符串则写替换后的 JSON。
export function setBeforeSaveWrite(handler) {
  beforeSaveWrite = typeof handler === "function" ? handler : null;
}

function isQuotaError(error) {
  const name = String(error?.name || "");
  const code = Number(error?.code);
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" || code === 22 || code === 1014;
}

function notifySaveFailure(issue, error) {
  // 自动存档可能连续触发；5 秒内只提示一次，避免刷屏。
  const now = Date.now();
  if (now - lastFailureNoticeAt < FAILURE_NOTICE_INTERVAL_MS) return;
  lastFailureNoticeAt = now;
  try {
    saveFailureHandler?.(issue, error);
  } catch {
    // 提示本身失败不能反过来影响游戏主流程。
  }
}

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    logWarn("save", "storageGetFailed", { key, message: String(error?.message || error) });
    return null;
  }
}

function preserveCorruptRaw(raw, source) {
  if (!raw) return;
  try {
    // 内存里只保留一份最近坏档，避免坏档被下一次自动保存直接覆盖后无从排查。
    localStorage.setItem(SAVE_CORRUPT_KEY, raw.slice(0, MAX_BACKUP_BYTES));
    logWarn("save", "corruptPreserved", { bytes: raw.length, source });
  } catch (error) {
    logWarn("save", "corruptPreserveFailed", { source, message: String(error?.message || error) });
  }
}

// 解析单个候选档；不直接触碰“当前用哪个 key”的回退逻辑，便于主档/备份档复用。
function parseCandidate(raw, source) {
  if (!raw) return { ok: false, issue: "empty", source };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !CLASSES[parsed.classId]) return { ok: false, issue: "readRejected", parsed, source };
    const result = migrateSave(parsed);
    if (!result) return { ok: false, issue: "migrateFailed", parsed, source };
    return { ok: true, result, parsed, source };
  } catch (error) {
    return { ok: false, issue: "parseFailed", error, source };
  }
}

export function takeSaveReadIssue() {
  const issue = lastReadIssue;
  lastReadIssue = null;
  return issue;
}

// 迁移表：键 = 源版本号，值 = 把存档从「键版本」升级到「键版本 + 1」的纯函数。
// 约定：纯函数只读写传入对象（可返回新对象），不触碰 localStorage 与游戏状态。
const SAVE_MIGRATIONS = {
  // v2 → v3：v2 存档没有 saveVersion 字段；迁移时记录等级下限，
  // 避免旧档在百图等级公式稀释后被降级（main.js 的 syncCampaignGrowth 会读取该字段）。
  2: (saved) => {
    saved.player ||= {};
    saved.player.migrationLevelFloor = Math.max(1, Number(saved.player.level) || 1);
    return saved;
  },
  // v3 → v4：装备从 3 部位扩展到 12 部位（缺失槽位补 null）；
  // 新增技能点（按既有等级折算，官方不直售技能等级，等级本身来自百图通关数）
  // 与技能等级数组、罪恶值字段。
  3: (saved) => {
    saved.player ||= {};
    const equipment = { ...(saved.equipment || saved.player.equipment || {}) };
    for (const slotKey of EQUIPMENT_SLOT_KEYS) equipment[slotKey] = equipment[slotKey] || null;
    saved.equipment = equipment;
    saved.player.equipment = equipment;
    const level = Math.max(1, Number(saved.player.level) || 1);
    saved.player.skillPoints = Math.max(0, (level - 1) * SKILL_UPGRADE.pointsPerLevel);
    saved.player.skillLevels = [0, 0, 0, 0, 0, 0];
    saved.player.sin = 0;
    return saved;
  }
};

// 纯函数：把任意版本的存档逐级迁移到 CURRENT_SAVE_VERSION。
// 返回 { saved, migrated, fromVersion }；无可用迁移路径或版本高于当前（拒绝降级）时返回 null。
export function migrateSave(saved) {
  if (!saved || typeof saved !== "object") return null;
  // 版本缺失视为 v2：v2 存档不写 saveVersion 字段。
  let version = Number(saved.saveVersion) || 2;
  if (version > CURRENT_SAVE_VERSION) return null;
  const fromVersion = version;
  let migrated = false;
  while (version < CURRENT_SAVE_VERSION) {
    const migration = SAVE_MIGRATIONS[version];
    if (!migration) return null;
    saved = migration(saved);
    version += 1;
    migrated = true;
  }
  saved.saveVersion = CURRENT_SAVE_VERSION;
  saved.abyssRun = sanitizeAbyssRun(saved.abyssRun);
  return { saved, migrated, fromVersion };
}

// 把当前运行时状态序列化为存档 JSON。导出走这里，不能因为 localStorage 写失败而拒绝导出。
export function serializeGame() {
  if (!state) return null;
  try {
    // 0.8.59：深层只保留“当前层”的进度键，避免 0.8.34 的无限增长，
    // 同时修复刷新后已清层进度归零、必须重打 5 只普通怪与回响的问题。
    const persistedMapProgress = Object.fromEntries(Object.entries(state.mapProgress || {}).filter(([id]) => !id.startsWith("abyss-")));
    if (state.currentMapId?.startsWith("abyss-") && state.mapProgress?.[state.currentMapId]) {
      persistedMapProgress[state.currentMapId] = state.mapProgress[state.currentMapId];
    }
    // 0.10.82：abyssRun.stats 是运行时派生缓存，禁止写进存档；
    // offerFloor 记录本层三选一是否已处理，防止刷新后重复抽卡。
    const run = state.abyssRun;
    const abyssRun = run ? { seed: run.seed, blessings: run.blessings || [], ...(run.offerFloor && { offerFloor: run.offerFloor }) } : null;
    return JSON.stringify({
      saveVersion: CURRENT_SAVE_VERSION,
      currentMapId: state.currentMapId,
      classId: state.classId,
      player: state.player,
      inventory: state.inventory || [],
      equipment: state.player.equipment,
      mapProgress: persistedMapProgress,
      // 0.6.0 P2：终局系统状态（难度档、怪物图鉴、深层最高层）。
      bestiary: state.bestiary || {},
      difficulty: state.difficulty || "normal",
      abyssBest: state.abyssBest || 0,
      abyssFloor: state.abyssFloor || 0,
      abyssRun
    });
  } catch (error) {
    logError("save", "serializeFailed", { message: String(error && error.message ? error.message : error) });
    return null;
  }
}

export function persistGame() {
  if (futureSaveDetected) {
    notifySaveFailure("futureVersion", null);
    return false;
  }
  let payload = serializeGame();
  if (!payload) {
    notifySaveFailure("serializeFailed", null);
    return false;
  }
  if (beforeSaveWrite) {
    try {
      const guarded = beforeSaveWrite(payload);
      if (guarded === false) {
        // 其他标签的存档更靠前：本轮拒绝写入，避免旧标签覆盖新进度。
        notifySaveFailure("externalNewer", null);
        return false;
      }
      if (typeof guarded === "string" && guarded) payload = guarded;
    } catch (error) {
      // 守卫自身失败时宁可不写，也不能盲目覆盖其他标签的进度。
      logWarn("save", "guardError", { message: String(error) });
      notifySaveFailure("writeFailed", error);
      return false;
    }
  }
  try {
    // 先取上一份“读档时验证过”的原始 JSON；写入成功后再落备份，主档优先。
    const previousRaw = lastGoodRaw;
    localStorage.setItem(STORAGE_KEY, payload);
    lastGoodRaw = payload;
    if (previousRaw && previousRaw !== payload && previousRaw.length <= MAX_BACKUP_BYTES) {
      try {
        localStorage.setItem(SAVE_BACKUP_KEY, previousRaw);
      } catch (error) {
        // 备份失败不改变主档已保存的事实；配额紧张时用户仍可通过导出保底。
        logWarn("save", "backupFailed", { message: String(error && error.message ? error.message : error) });
      }
    }
    // 0.8.7：存档字节数进日志——配额不足 / 数据异常膨胀时能直接看到体积变化。
    logDebug("save", "write", { bytes: payload.length, map: state.currentMapId, level: state.player.level });
    return true;
  } catch (error) {
    // 0.8.7：localStorage 可能因隐私模式 / 配额满而抛错，旧实现会直接把主循环打崩。
    const issue = isQuotaError(error) ? "quota" : "writeFailed";
    logError("save", "writeFailed", { reason: issue, message: String(error && error.message ? error.message : error) });
    notifySaveFailure(issue, error);
    return false;
  }
}

// 读取存档并升级到当前版本：优先当前 key，再依次回退 v3 / v2 旧 key（不删除旧档）。
// 0.10.66：主档损坏 / 缺失时回退到备份槽；恢复成功后把备份写回主档。
// 返回 { saved, migrated, fromVersion, backupRecovered? }，无存档或无法迁移时返回 null。
export function readSavedGame() {
  lastReadIssue = null;
  futureSaveDetected = false;
  let raw = null;
  let source = STORAGE_KEY;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY);
      source = LEGACY_STORAGE_KEY;
    }
    if (!raw) {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY_V2);
      source = LEGACY_STORAGE_KEY_V2;
    }
  } catch (error) {
    lastReadIssue = "storageUnavailable";
    logWarn("save", "readFailed", { message: String(error && error.message ? error.message : error) });
    return null;
  }

  const primary = parseCandidate(raw, source);
  if (primary.ok) {
    lastGoodRaw = raw;
    logInfo("save", "read", {
      bytes: raw.length,
      fromVersion: primary.result.fromVersion,
      migrated: primary.result.migrated,
      classId: primary.parsed.classId,
      level: primary.parsed.player?.level ?? null,
      map: primary.parsed.currentMapId || null
    });
    return primary.result;
  }

  if (primary.issue === "empty") {
    logInfo("save", "readEmpty");
  } else {
    logWarn("save", primary.issue, {
      bytes: raw.length,
      source,
      classId: primary.parsed?.classId || null,
      version: primary.parsed?.saveVersion ?? 2
    });
  }

  // 更高版本存档不能被旧页面用新档覆盖；只提示，不拿旧备份降级。
  if (primary.issue === "migrateFailed" && Number(primary.parsed?.saveVersion) > CURRENT_SAVE_VERSION) {
    lastReadIssue = "futureVersion";
    futureSaveDetected = true;
    return null;
  }

  const backupRaw = safeGet(SAVE_BACKUP_KEY);
  const backup = parseCandidate(backupRaw, SAVE_BACKUP_KEY);
  if (backup.ok) {
    lastGoodRaw = backupRaw;
    // 主档已损坏/缺失，备份恢复后立即回填主档；回填失败不影响本次读档。
    try {
      localStorage.setItem(STORAGE_KEY, backupRaw);
    } catch (error) {
      logWarn("save", "backupRestoreWriteFailed", { message: String(error && error.message ? error.message : error) });
    }
    logWarn("save", "backupRecovered", {
      bytes: backupRaw.length,
      fromVersion: backup.result.fromVersion,
      classId: backup.parsed.classId,
      level: backup.parsed.player?.level ?? null,
      source
    });
    return { ...backup.result, backupRecovered: true };
  }

  // 主档与备份都不可用：优先保留主档坏数据，避免下一次自动保存把它彻底覆盖；
  // 主档为空时才保留备份坏数据，防止后一次写入把前一份坏档覆盖掉。
  //
  // 0.11.34：首次进入没有存档是正常状态，不能当成坏档提示。
  // 旧实现把 primary.issue="empty" 写成 noValidSave，新玩家一进选职业页就看到
  // 「存档读取失败，已回退到新档」，既吓人又盖住职业卡。
  if (primary.issue === "empty" && backup.issue === "empty") {
    lastReadIssue = null;
    return null;
  }
  preserveCorruptRaw(raw || backupRaw, raw ? source : SAVE_BACKUP_KEY);
  lastReadIssue = primary.issue === "empty" ? backup.issue : primary.issue;
  return null;
}

// 清除 v4 当前存档、备份槽、坏档副本与 v3 / v2 旧存档。
export function clearStorage() {
  lastReadIssue = null;
  lastGoodRaw = null;
  futureSaveDetected = false;
  // 隐私模式下 removeItem 也可能抛错；清档失败只记录，不能让“重置”按钮把页面打崩。
  for (const key of [STORAGE_KEY, SAVE_BACKUP_KEY, SAVE_CORRUPT_KEY, LEGACY_STORAGE_KEY, LEGACY_STORAGE_KEY_V2]) {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      logWarn("save", "clearFailed", { key, message: String(error && error.message ? error.message : error) });
    }
  }
}

// ============ 0.4.4 导入存档净化（P3：导入是唯一外部存档入口） ============
// 物品的字符串字段（name / desc / glyph / source / 词缀 label）会被渲染层拼进 innerHTML
// 与 title / style 属性（renderEquipment / renderInventory），伪造存档可注入任意 HTML。
// 导入时统一：剥除 HTML 危险字符、截断长度、校验颜色格式、数值字段强制非负整数。
const cleanText = (value, max = 64) => (typeof value === "string" ? value.replace(/[<>&"']/g, "").slice(0, max) : "");

// 0.10.80：深层祝福行程存档。这里只校验结构与范围，不校验卡牌 id 是否在当前卡池：
// 卡池定义留给 abyss-blessings.js，避免整套卡牌进入首屏；消费时 sanitizeBlessings() 会丢弃未知 id。
// seed 必填且为正整数，blessings 最多 10 条、单卡最多 3 层，重复 id 合并。
export function sanitizeAbyssRun(raw) {
  if (!raw || typeof raw !== "object") return null;
  const seed = Math.floor(Number(raw.seed));
  if (!Number.isFinite(seed) || seed <= 0) return null;
  const merged = new Map();
  const source = Array.isArray(raw.blessings) ? raw.blessings : [];
  for (const entry of source.slice(0, 20)) {
    const id = typeof entry === "string" ? entry : entry?.id;
    if (typeof id !== "string" || !/^[a-z][a-z0-9_-]{0,23}$/.test(id)) continue;
    const stacks = Math.min(3, Math.max(0, Math.floor(Number(typeof entry === "string" ? 1 : entry?.stacks) || 0)));
    if (!stacks) continue;
    merged.set(id, Math.min(3, (merged.get(id) || 0) + stacks));
  }
  const offerFloor = Math.min(9999, raw.offerFloor | 0);
  return {
    seed: Math.min(0xffffffff, seed),
    blessings: [...merged].slice(0, 10).map(([id, stacks]) => ({ id, stacks })),
    // 0.10.82：旧档没有该字段；只有真正抽过卡才写入，保持旧存档结构不变。
    ...(offerFloor > 0 && { offerFloor })
  };
}

// 0.8.31：slot 会拼进 <img src="assets/equip-${slot}.webp">，setKey 会拼进 title，
// 旧净化没有校验这两个字段，恶意存档可借此注入属性。这里改为白名单 + 严格截断。
const ITEM_SLOTS = new Set([...EQUIPMENT_SLOT_KEYS, "consumable", "currency", "material"]);
// 物品数值上限：逐字段钳制，避免导入 1e308 战力/拆解价值破坏战斗与经济。
const ITEM_LIMITS = { power: 100000, value: 1000000, amount: 9999999, enhance: 15, blessing: 100, count: 999999 };

function sanitizeItem(item) {
  if (!item || typeof item !== "object") return null;
  const cleaned = { ...item };
  if (item.slot !== undefined && !ITEM_SLOTS.has(String(item.slot))) return null;
  cleaned.id = cleanText(item.id, 80) || `imported-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  cleaned.name = cleanText(item.name, 40) || "未知物品";
  cleaned.desc = cleanText(item.desc, 200);
  cleaned.glyph = cleanText(item.glyph, 4);
  cleaned.source = cleanText(item.source, 40);
  cleaned.color = /^#[0-9a-fA-F]{6}$/.test(String(item.color)) ? item.color : "#78b6ec";
  cleaned.slot = item.slot;
  cleaned.setKey = cleanText(item.setKey, 12);
  for (const key of ["power", "value", "amount", "enhance", "blessing", "count"]) {
    if (item[key] === undefined) continue;
    const numeric = Number(item[key]);
    cleaned[key] = Number.isFinite(numeric) ? Math.max(0, Math.min(ITEM_LIMITS[key], Math.round(numeric))) : 0;
  }
  if (Array.isArray(item.affixes))
    cleaned.affixes = item.affixes
      .slice(0, 4)
      .map((affix) =>
        affix && typeof affix === "object"
          ? {
              ...affix,
              group: cleanText(affix.group, 12),
              key: cleanText(affix.key, 20),
              label: cleanText(affix.label, 12),
              value: Math.max(0, Math.min(999, Math.round(Number(affix.value) || 0)))
            }
          : null
      )
      .filter(Boolean);
  return cleaned;
}

// 0.8.9：导入存档的玩家数值上限。导入是唯一外部入口，此前金币可被写成 123456 并原样生效，
// 与「服务器权威」叙事不符；这里把可兑换成战力/经济的字段统一钳制。
const SAVE_LIMITS = {
  gold: 9999999,
  level: 60,
  exp: 9999999,
  hp: 999999,
  marks: 999999,
  potion: 999,
  reforgeScroll: 999,
  skillPoints: 99
};

// 净化整份导入存档：背包过滤非对象项，装备按 12 槽位白名单重建（多余键丢弃），
// 顶层 equipment 与 player.equipment 同步净化结果（loadGame 优先读顶层）。
export function sanitizeSavedGame(saved) {
  if (!saved || typeof saved !== "object") return saved;
  const cleaned = { ...saved, player: { ...(saved.player || {}) } };
  if (Array.isArray(saved.inventory)) cleaned.inventory = saved.inventory.map(sanitizeItem).filter(Boolean);
  const equipment = {};
  // 0.8.31：v2/v3 旧档的装备可能只存在于 player.equipment，净化阶段必须回退读取，
  // 否则会先生成 12 槽全 null 再覆盖，导入后装备永久丢失。
  const sourceEquipment = saved.equipment ?? saved.player?.equipment ?? {};
  for (const slotKey of EQUIPMENT_SLOT_KEYS) equipment[slotKey] = sanitizeItem(sourceEquipment[slotKey]);
  cleaned.equipment = equipment;
  if (cleaned.player.equipment) cleaned.player.equipment = equipment;
  // 终局字段净化：防止导入存档把深层层数写成 Infinity / 超大值导致怪物数值溢出。
  cleaned.abyssBest = Math.max(0, Math.min(9999, Math.floor(Number(saved.abyssBest) || 0)));
  cleaned.abyssFloor = Math.max(0, Math.min(cleaned.abyssBest, Math.floor(Number(saved.abyssFloor) || 0)));
  cleaned.abyssRun = sanitizeAbyssRun(saved.abyssRun);
  const clampInt = (value, min, max, fallback = min) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.max(min, Math.min(max, Math.round(numeric)));
  };
  const player = cleaned.player;
  const clampField = (key, min, max) => {
    if (player[key] !== undefined) player[key] = clampInt(player[key], min, max);
  };
  clampField("gold", 0, SAVE_LIMITS.gold);
  clampField("level", 1, SAVE_LIMITS.level);
  clampField("exp", 0, SAVE_LIMITS.exp);
  clampField("hp", 0, SAVE_LIMITS.hp);
  clampField("maxHp", 1, SAVE_LIMITS.hp);
  clampField("marks", 0, SAVE_LIMITS.marks);
  clampField("potion", 0, SAVE_LIMITS.potion);
  clampField("reforgeScroll", 0, SAVE_LIMITS.reforgeScroll);
  clampField("skillPoints", 0, SAVE_LIMITS.skillPoints);
  if (Array.isArray(player.skillLevels)) player.skillLevels = player.skillLevels.slice(0, 6).map((level) => clampInt(level, 0, 99));
  // 0.11.293：历来卡层（层号 → 死亡次数）也是导入面：键必须是 1–9999 的整数、次数 0–99999，
  // 只保留前 400 层，防止篡改档塞进超大表把设置面板撑爆。
  if (player.abyssFloorDeaths && typeof player.abyssFloorDeaths === "object") {
    const tally = {};
    for (const [key, value] of Object.entries(player.abyssFloorDeaths).slice(0, 400)) {
      const floor = Math.floor(Number(key));
      const count = clampInt(value, 0, 99999, 0);
      // 越界的层号直接丢，不做「钳到 1」——那会把脏键伪装成合法卡层。
      if (!(floor >= 1 && floor <= 9999) || !count) continue;
      tally[floor] = count;
    }
    player.abyssFloorDeaths = tally;
  } else delete player.abyssFloorDeaths;
  // 0.11.294：卡层死因（层号 → { 怪名: 次数 }）同样是导入面：层号 1–9999、每层最多 8 个名字、
  // 名字 1–24 字、次数 1–9999；越界整条丢，不钳制（钳制会把脏数据伪装成合法记录）。
  if (player.abyssFloorKillers && typeof player.abyssFloorKillers === "object") {
    const killers = {};
    for (const [key, value] of Object.entries(player.abyssFloorKillers).slice(0, 400)) {
      const floor = Math.floor(Number(key));
      if (!(floor >= 1 && floor <= 9999) || !value || typeof value !== "object") continue;
      const table = {};
      let kept = 0;
      for (const [rawName, rawCount] of Object.entries(value)) {
        const name = String(rawName || "")
          .trim()
          .slice(0, 24);
        const count = clampInt(rawCount, 0, 9999, 0);
        if (!name || !count) continue;
        table[name] = count;
        kept += 1;
        if (kept >= 8) break;
      }
      if (kept) killers[floor] = table;
    }
    // 全被过滤掉时删键，不留空对象（存档越小越好，面板也不用判空壳）。
    if (Object.keys(killers).length) player.abyssFloorKillers = killers;
    else delete player.abyssFloorKillers;
  } else delete player.abyssFloorKillers;
  return cleaned;
}
