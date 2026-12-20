// 0.10.56：存档导出/导入从 main.js 拆到懒模块。
// 只有用户点击导出或选择存档文件时才 import，首屏 7 请求不再携带这段 DOM/FileReader 代码。
// 依赖由 main.js 通过位置参数注入，避免把 persist/runtime 等首屏模块重新拖成静态依赖。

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
export function importSave(storageKey, classes, migrateSave, sanitizeSavedGame, showToast, logInfo, logWarn, file) {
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
