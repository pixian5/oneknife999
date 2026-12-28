// 0.10.56：存档导出/导入从 main.js 拆到懒模块。
// 只有用户点击导出或选择存档文件时才 import，首屏 7 请求不再携带这段 DOM/FileReader 代码。
// 依赖由 main.js 通过位置参数注入，避免把 persist/runtime 等首屏模块重新拖成静态依赖。

// 0.11.430：导入存档的净化逻辑整体从 persist.js 搬到这里。
// 理由：`sanitizeItem` / `sanitizeSavedGame` / 三张上限表只在「用户导入 JSON 存档」这一条路径上用到，
// 却一直躺在首屏 main 包里（persist.js 静态进 main）。搬到懒包后首屏少约 5.4KB 原文（≈1.6KB br），
// 而导入存档本来就是懒加载路径，行为不变：main.js 不再把 sanitizeSavedGame 当参数传进来。
import { EQUIPMENT_SLOT_KEYS } from "./config.js";

// sanitizeAbyssRun 仍在 persist.js（读档迁移 `migrateSave` 要用它）。懒包**不能**静态 import persist：
// 一旦这样做，rollup 会把 persist 提成独立 chunk，main 的静态依赖变成 3 个，build-bundles 硬校验直接红。
// 改为由 importSave 把依赖注入到这个模块级槽位。
let sanitizeAbyssRunImpl = () => null;

// 供单元测试直接注入（线上由 importSave 的第一件事注入，两条路径同一个槽位）。
// 只接受函数：传 undefined/null 时保留兜底实现，避免把槽位写成非函数后在校验时报 TypeError
// （导入存档是玩家自选文件触发的路径，出错也不能炸在 FileReader 回调里）。
export function setAbyssRunSanitizer(fn) {
  if (typeof fn !== "function") return false;
  sanitizeAbyssRunImpl = fn;
  return true;
}

// 导出存档为 JSON 文件（换设备 / 备份）。
// 参数按依赖顺序传入，避免在首屏 main.js 里构造带属性名的 context 对象。
export function exportSave(persistGame, serializeGame, storageKey, saveVersion, currentState, showToast, logInfo, logWarn) {
  // 0.10.66：先序列化当前内存状态，再尝试落盘。配额满/隐私模式下 localStorage 写失败，
  // 也不能阻止玩家把当前进度导出成 JSON；旧实现会在这里直接 return，等于“存档坏了还不让备份”。
  let raw = null;
  try {
    raw = typeof serializeGame === "function" ? serializeGame() : null;
  } catch (error) {
    logWarn("save", "exportSerializeFailed", { message: String(error && error.message ? error.message : error) });
  }
  const persisted = persistGame();
  if (!persisted) logWarn("save", "exportPersistFailed", {});
  if (!raw) {
    try {
      raw = localStorage.getItem(storageKey);
    } catch (error) {
      logWarn("save", "exportReadFailed", { message: String(error && error.message ? error.message : error) });
    }
  }
  if (!raw) {
    logWarn("save", "exportBlocked", { reason: "noData" });
    showToast("没有可导出的存档");
    return;
  }
  logInfo("save", "export", { bytes: raw.length, version: saveVersion, map: currentState?.currentMapId || null, persisted });
  const blob = new Blob([raw], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `oneknife999-save-v${saveVersion}-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast(persisted ? "存档已导出为 JSON 文件" : "本机存档写入失败，已导出当前进度 JSON 备份");
}

// 导入存档 JSON：校验职业字段后写入并刷新。
export function importSave(storageKey, classes, migrateSave, sanitizeAbyssRun, showToast, logInfo, logWarn, file) {
  setAbyssRunSanitizer(sanitizeAbyssRun);
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (!parsed || !classes[parsed.classId]) throw new Error("invalid save");
      // 0.8.31：先迁移再净化。旧档装备可能只在 player.equipment，若先净化会被清空成 12 槽 null。
      const migrated = migrateSave(parsed);
      if (!migrated) throw new Error("unsupported save");
      localStorage.setItem(storageKey, JSON.stringify(sanitizeSavedGame(migrated.saved)));
      logInfo("save", "import", {
        bytes: String(reader.result).length,
        classId: parsed.classId,
        level: parsed.player?.level ?? null,
        map: parsed.currentMapId || null
      });
      showToast("存档已导入，正在刷新……");
      setTimeout(() => window.location.reload(), 400);
    } catch (error) {
      logWarn("save", "importFailed", { message: String(error && error.message ? error.message : error) });
      showToast("导入失败：不是有效的存档文件");
    }
  };
  reader.readAsText(file);
}

// ============ 0.4.4 导入存档净化（P3：导入是唯一外部存档入口） ============
// 物品的字符串字段（name / desc / glyph / source / 词缀 label）会被渲染层拼进 innerHTML
// 与 title / style 属性（renderEquipment / renderInventory），伪造存档可注入任意 HTML。
// 导入时统一：剥除 HTML 危险字符、截断长度、校验颜色格式、数值字段强制非负整数。
const cleanText = (value, max = 64) => (typeof value === "string" ? value.replace(/[<>&"']/g, "").slice(0, max) : "");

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
  cleaned.abyssRun = sanitizeAbyssRunImpl(saved.abyssRun);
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
  // 0.11.296：卡层记录 `[层号, 怪名]` 扁平数组也是导入面：层号 1–9999、怪名 1–24 字、最多 400 条。
  // 越界整条丢（不钳到 1，那会把脏键伪装成合法卡层）；全空删键——存档越小越好，面板也不用判空壳。
  if (Array.isArray(player.abyssDeathLog)) {
    player.abyssDeathLog = player.abyssDeathLog
      .filter((row) => Array.isArray(row) && row.length >= 2)
      .map((row) => [
        Math.floor(Number(row[0])),
        String(row[1] ?? "")
          .trim()
          .slice(0, 24)
      ])
      .filter((row) => row[0] >= 1 && row[0] <= 9999 && row[1])
      .slice(-400);
    if (!player.abyssDeathLog.length) delete player.abyssDeathLog;
  } else delete player.abyssDeathLog;
  return cleaned;
}
