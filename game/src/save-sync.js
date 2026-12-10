// 0.10.67：多标签存档同步（懒模块，首屏不加载）。
// 目标：A/B 两个标签同时玩时，旧标签保存前先看到 B 的修订号；如果 B 的进度更靠前，
// 旧标签拒绝写入并提示，避免“挂机标签一存就把新进度盖回去”。进度合并只覆盖可比较的
// 地图/深层/图鉴字段，玩家当前画面不被强制切走；需要完整同步时刷新页面。
import { STORAGE_KEY } from "./config.js";
import { state } from "./runtime.js";
import { logInfo, logWarn } from "./logger.js";

let installed = false;
let paused = false;
// 由 main.js 注入，避免 save-sync 动态包反向静态依赖 persist，导致 persist 被拆出首屏。
let setBeforeSaveWrite = null;
let lastNoticeAt = 0;
let notifyExternalAhead = null;
const NOTICE_INTERVAL_MS = 4000;

// 进度评分：等级 > 已通关地图数 > 深层最高层 > 当前深层。金币/装备不参与，避免正常消费被误判为倒退。
function progressScore(save) {
  const player = save?.player || {};
  const cleared = Object.values(save?.mapProgress || {}).filter((item) => item && item.completed).length;
  return (Number(player.level) || 1) * 1e9 + cleared * 1e6 + (Number(save?.abyssBest) || 0) * 1e3 + (Number(save?.abyssFloor) || 0);
}

function safeParse(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function readLatest() {
  try {
    return safeParse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

// 从实时 state 算本地分数；storage 事件不需要再序列化整份存档。
function stateScore() {
  const cleared = Object.values(state.mapProgress || {}).filter((item) => item && item.completed).length;
  return (Number(state.player?.level) || 1) * 1e9 + cleared * 1e6 + (Number(state.abyssBest) || 0) * 1e3 + (Number(state.abyssFloor) || 0);
}

function maxNumber(a, b) {
  return Math.max(Number(a) || 0, Number(b) || 0);
}

// 合并较靠前存档的地图进度：完成标记取并集，击杀数取较大值，避免合并后进度回退。
function mergeMapProgress(remote) {
  state.mapProgress ||= {};
  for (const [id, next] of Object.entries(remote.mapProgress || {})) {
    const current = state.mapProgress[id] || {};
    state.mapProgress[id] = {
      ...current,
      ...next,
      kills: maxNumber(current.kills, next.kills),
      completed: Boolean(current.completed || next.completed),
      bossDefeated: Boolean(current.bossDefeated || next.bossDefeated),
      rewardClaimed: Boolean(current.rewardClaimed || next.rewardClaimed),
      completionAnnounced: Boolean(current.completionAnnounced || next.completionAnnounced)
    };
  }
}

function mergeBestiary(remote) {
  state.bestiary ||= {};
  for (const [name, count] of Object.entries(remote.bestiary || {})) {
    state.bestiary[name] = maxNumber(state.bestiary[name], count);
  }
}

function notifyAhead(remote, scoreGap) {
  const now = Date.now();
  if (now - lastNoticeAt < NOTICE_INTERVAL_MS) return;
  lastNoticeAt = now;
  logWarn("save", "externalAhead", { level: remote.player?.level ?? null, gap: scoreGap });
  try {
    notifyExternalAhead?.("其他标签进度领先，已暂停保存");
  } catch {
    // 提示失败不能影响存档判断。
  }
}

function onStorage(event) {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  const remote = safeParse(event.newValue);
  if (!remote) return;
  const remoteScore = progressScore(remote);
  const localScore = stateScore();
  state.saveRevision = maxNumber(state.saveRevision, remote.saveRevision);
  state.savedAt = maxNumber(state.savedAt, remote.savedAt);
  if (remoteScore > localScore) {
    paused = true;
    mergeMapProgress(remote);
    mergeBestiary(remote);
    state.abyssBest = maxNumber(state.abyssBest, remote.abyssBest);
    state.abyssFloor = maxNumber(state.abyssFloor, remote.abyssFloor);
    notifyAhead(remote, remoteScore - localScore);
  } else {
    // 本地更靠前时不自动回写，避免两个标签互相触发 storage 事件形成 ping-pong。
    logInfo("save", "externalBehind", { localScore, remoteScore });
  }
}

function beforeWrite(payload) {
  const local = safeParse(payload);
  if (!local) return payload;
  const remote = readLatest();
  const remoteRev = Number(remote?.saveRevision) || 0;
  const remoteAt = Number(remote?.savedAt) || 0;
  const localScore = progressScore(local);
  const remoteScore = progressScore(remote);
  if (remote && remoteScore > localScore) {
    paused = true;
    notifyAhead(remote, remoteScore - localScore);
    return false;
  }
  // 本地已经追上/超过远端，解除暂停并继续写；修订号必须大于远端，旧标签不会再赢回去。
  paused = false;
  local.saveRevision = Math.max(Date.now(), remoteRev + 1);
  local.savedAt = Math.max(Date.now(), remoteAt + 1);
  state.saveRevision = local.saveRevision;
  state.savedAt = local.savedAt;
  return JSON.stringify(local);
}

export function installSaveSync(guard, onAhead) {
  if (installed) return;
  installed = true;
  setBeforeSaveWrite = typeof guard === "function" ? guard : null;
  notifyExternalAhead = typeof onAhead === "function" ? onAhead : null;
  setBeforeSaveWrite?.(beforeWrite);
  window.addEventListener("storage", onStorage);
  // 给 e2e 一个明确信号：守卫已装好，之后才能断言多标签冲突。
  if (window.__ONEKNIFE_E2E__) {
    window.__oneknifeSaveSyncReady = true;
  }
  logInfo("save", "syncReady", { paused });
}

export function isSavePaused() {
  return paused;
}
