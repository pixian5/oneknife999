// 0.10.66 存档安全单测：备份槽、坏档保留、配额失败、未来版本只读。
// 用内存 mock 替换 localStorage，不依赖浏览器；核心逻辑与线上 persist.js 同一份。
import test from "node:test";
import assert from "node:assert/strict";
import {
  CURRENT_SAVE_VERSION,
  SAVE_BACKUP_KEY,
  SAVE_CORRUPT_KEY,
  clearStorage,
  persistGame,
  readSavedGame,
  serializeGame,
  setSaveFailureHandler,
  takeSaveReadIssue
} from "../../game/src/persist.js";
import { setState } from "../../game/src/runtime.js";

class MemoryStorage {
  constructor() {
    this.map = new Map();
    this.failKey = null;
    this.failName = "QuotaExceededError";
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    if (key === this.failKey) {
      const error = new Error(this.failName);
      error.name = this.failName;
      throw error;
    }
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

const storage = new MemoryStorage();
globalThis.localStorage = storage;
const KEY = "oneknife999-prototype-save-v4";

function makeState(gold = 100) {
  return {
    classId: "warrior",
    currentMapId: "ash_outskirts",
    player: { level: 7, gold, equipment: {} },
    inventory: [],
    mapProgress: {},
    difficulty: "normal",
    bestiary: {},
    abyssBest: 0,
    abyssFloor: 0
  };
}

function reset(gold = 100) {
  storage.clear();
  storage.failKey = null;
  setState(makeState(gold));
}

function validSave(gold = 100) {
  return JSON.stringify({
    saveVersion: CURRENT_SAVE_VERSION,
    classId: "warrior",
    currentMapId: "ash_outskirts",
    player: { level: 7, gold, equipment: {} },
    inventory: [],
    mapProgress: {}
  });
}

test("persistGame：成功写入后把上一份有效档放进备份槽", () => {
  reset(100);
  const first = validSave(100);
  storage.setItem(KEY, first);
  const loaded = readSavedGame();
  assert.ok(loaded, "首份有效档应能读取");
  setState(makeState(250));
  assert.equal(persistGame(), true);
  assert.equal(JSON.parse(storage.getItem(SAVE_BACKUP_KEY)).player.gold, 100, "备份应是上一份有效档");
  assert.equal(JSON.parse(storage.getItem(KEY)).player.gold, 250, "主档应是当前进度");
});

test("readSavedGame：首次无档是正常状态，不报坏档也不留坏档副本", () => {
  reset();
  assert.equal(readSavedGame(), null);
  assert.equal(takeSaveReadIssue(), null, "没有存档不应提示读取失败");
  assert.equal(storage.getItem(SAVE_CORRUPT_KEY), null, "没有坏档就不该写坏档副本");
});

test("readSavedGame：主档缺失但备份损坏时仍返回备份的解析原因", () => {
  reset();
  storage.setItem(SAVE_BACKUP_KEY, "not-json");
  assert.equal(readSavedGame(), null);
  assert.equal(takeSaveReadIssue(), "parseFailed", "备份损坏应保留明确原因");
  assert.equal(storage.getItem(SAVE_CORRUPT_KEY), "not-json", "备份坏档应被保留");
});

test("readSavedGame：主档损坏时自动从备份恢复，并回填主档", () => {
  reset();
  storage.setItem(SAVE_BACKUP_KEY, validSave(888));
  storage.setItem(KEY, '{"saveVersion":4,"classId":"warrior"');
  const loaded = readSavedGame();
  assert.ok(loaded, "有有效备份时应恢复");
  assert.equal(loaded.backupRecovered, true);
  assert.equal(loaded.saved.player.gold, 888);
  assert.equal(JSON.parse(storage.getItem(KEY)).player.gold, 888, "恢复后主档应回填为备份内容");
  assert.equal(takeSaveReadIssue(), null, "恢复成功不应再报坏档");
});

test("readSavedGame：主档与备份都坏时保留坏档副本并返回明确原因", () => {
  reset();
  const corrupt = '{"saveVersion":4,"classId":"warrior"';
  storage.setItem(KEY, corrupt);
  storage.setItem(SAVE_BACKUP_KEY, "not-json");
  assert.equal(readSavedGame(), null);
  assert.equal(takeSaveReadIssue(), "parseFailed");
  assert.equal(storage.getItem(SAVE_CORRUPT_KEY), corrupt, "坏档应被保留，避免被下一次保存覆盖");
});

test("persistGame：配额失败返回 false、不抛出，并触发提示", () => {
  reset();
  let issue = null;
  setSaveFailureHandler((reason) => {
    issue = reason;
  });
  storage.failKey = KEY;
  assert.equal(persistGame(), false);
  assert.equal(issue, "quota");
  setSaveFailureHandler(null);
});

test("serializeGame：localStorage 写失败时仍能导出当前内存进度", () => {
  reset(12345);
  storage.failKey = KEY;
  const raw = serializeGame();
  assert.ok(raw);
  assert.equal(JSON.parse(raw).player.gold, 12345);
});

test("readSavedGame：更高版本存档只读，旧页面不能覆盖", () => {
  reset();
  const future = JSON.stringify({ saveVersion: CURRENT_SAVE_VERSION + 1, classId: "warrior", player: { level: 9 } });
  storage.setItem(KEY, future);
  assert.equal(readSavedGame(), null);
  assert.equal(takeSaveReadIssue(), "futureVersion");
  setState(makeState(999));
  assert.equal(persistGame(), false, "未来版本存档存在时写入应被拒绝");
  assert.equal(storage.getItem(KEY), future, "主档必须保持更新版本原样");
  clearStorage();
});

test("clearStorage：同时清理主档、备份与坏档副本", () => {
  reset();
  storage.setItem(KEY, validSave());
  storage.setItem(SAVE_BACKUP_KEY, validSave());
  storage.setItem(SAVE_CORRUPT_KEY, "bad");
  clearStorage();
  assert.equal(storage.getItem(KEY), null);
  assert.equal(storage.getItem(SAVE_BACKUP_KEY), null);
  assert.equal(storage.getItem(SAVE_CORRUPT_KEY), null);
});
