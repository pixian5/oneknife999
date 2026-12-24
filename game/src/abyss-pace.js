// 0.11.275：深层层均历史最好——从 endgame.js 下沉到独立懒包。
// 动机：首屏余量只剩两百多字节，这条规则只在「清层且本趟已清 ≥5 层」时用到，没必要进首屏。
// 背景：player.abyssSec / abyssFloors 每次「新行程」进深层就归零（见 main.js 的 loadMap），
// 只能回答「本趟多快」，答不了「我是不是比上次快」。这里把最好的一次层均钉在 player 上（随档落盘）。
// 口径：本趟已清 ≥5 层才参与评比——3 层样本太短，首层 30 秒就能把层均压到好看，是假纪录。
// 返回 null 表示不记录（层数不够 / 没变成更快）；返回对象时 main.js 用它报「新纪录」。
import { abyssFloorFromId } from "./maps-core.js";

export const ABYSS_PACE_MIN_FLOORS = 5;

// 0.11.292：深层里程碑只报「多快」，报不了「卡在哪」——层均再漂亮，玩家真正想知道的是哪一层反复把他打倒。
// 死亡上下文里已经有 mapId（`abyss-F123`），逐层计数就能回答；只在同一层死 ≥2 次才算「卡」，
// 死 1 次是运气（首领残血翻车、脚下红圈），不值得写成结论。
export const WORST_FLOOR_MIN_DEATHS = 2;

// 0.11.293（0.11.296 改扁平数组）：跨行程卡层——`player.abyssDeathLog` 是 `[层号, 怪名]` 的数组，
// 由 die() 每死一次 push 一条（最多 400 条），随档落盘。之前是两张嵌套表，归并成本比省下的字节更贵。
// 门槛 3 次：一次性翻车不算卡；要报就报「这层反复把你按住」。
export const STUCK_FLOOR_MIN = 3;

/**
 * 历来最卡的几层（次数降序，同次数浅层优先）。
 * @param {Array<[number, string]> | null | undefined} deathLog `player.abyssDeathLog`
 * @param {{limit?: number, min?: number}} [options]
 * @returns {Array<{floor: number, count: number}>}
 */
export function topStuckFloors(deathLog, { limit = 3, min = STUCK_FLOOR_MIN } = {}) {
  const tally = new Map();
  for (const row of Array.isArray(deathLog) ? deathLog : []) {
    const floor = Math.floor(Number(row?.[0]) || 0);
    if (floor <= 0) continue;
    tally.set(floor, (tally.get(floor) || 0) + 1);
  }
  return [...tally]
    .filter(([, count]) => count >= Math.max(1, min))
    .map(([floor, count]) => ({ floor, count }))
    .sort((a, b) => b.count - a.count || a.floor - b.floor)
    .slice(0, Math.max(0, Math.floor(limit) || 0));
}

/**
 * 本趟深层最「卡」的一层：同层死亡次数最多者（并列取更浅的那层，越浅越该先解决）。
 * @param {Array<{mapId?: string}>} deaths 死亡上下文（`state.diagnostics.deaths`）
 * @returns {{floor: number, count: number} | null} 没到门槛 / 没有深层死亡时返回 null
 */
export function worstAbyssFloor(deaths) {
  const tally = new Map();
  for (const row of Array.isArray(deaths) ? deaths : []) {
    const floor = abyssFloorFromId(row?.mapId);
    if (!floor) continue;
    tally.set(floor, (tally.get(floor) || 0) + 1);
  }
  let best = null;
  for (const [floor, count] of tally) {
    if (count < WORST_FLOOR_MIN_DEATHS) continue;
    if (!best || count > best.count || (count === best.count && floor < best.floor)) best = { floor, count };
  }
  return best;
}

// 0.11.294（0.11.296 改扁平数组）：只报层号等于让玩家自己猜装备方向——「F47 卡 12 次」还要知道死在谁手里。
// 门槛 2 次：同一层死 1 次在谁手上都可能是偶然。
export const STUCK_KILLER_MIN = 2;

/**
 * 某一层的头号死因（次数最多的那个怪；并列取先出现的，不制造随机波动）。
 * @param {Array<[number, string]> | null | undefined} deathLog `player.abyssDeathLog`
 * @param {number} floor 层号
 * @param {{min?: number}} [options]
 * @returns {{name: string, count: number} | null} 没到门槛 / 该层没记录时返回 null
 */
export function topStuckKiller(deathLog, floor, { min = STUCK_KILLER_MIN } = {}) {
  const want = Math.floor(Number(floor) || 0);
  const tally = new Map();
  for (const row of Array.isArray(deathLog) ? deathLog : []) {
    if (Math.floor(Number(row?.[0]) || 0) !== want || !want) continue;
    const name = String(row?.[1] ?? "").trim();
    if (name) tally.set(name, (tally.get(name) || 0) + 1);
  }
  let best = null;
  for (const [name, count] of tally) {
    if (count < Math.max(1, min)) continue;
    if (!best || count > best.count) best = { name, count };
  }
  return best;
}

export function recordAbyssPace(player) {
  const floors = Math.max(0, Math.floor(Number(player?.abyssFloors) || 0));
  const sec = Math.max(0, Number(player?.abyssSec) || 0);
  if (floors < ABYSS_PACE_MIN_FLOORS || sec <= 0) return null;
  const avg = Math.round(sec / floors);
  const prev = Math.max(0, Number(player.bestPaceSec) || 0);
  if (prev && avg >= prev) return null;
  player.bestPaceSec = avg;
  player.bestPaceFloors = floors;
  return { avg, prev, floors };
}

// 0.11.275：深层每 10 层的首通里程碑文案也搬进懒包——主包只传数据与两个回调（log / toast），
// 这样 `spanText` / `paceText` 可以从主包彻底移出（首屏回收 ~200B 源码）。
// 秒 → 人话：不足 1 分「<1 分」，不足 1 时「N 分」，否则「N 时 M 分」。
export function spanText(sec) {
  const m = Math.max(0, Math.round((Number(sec) || 0) / 60));
  return m < 1 ? "<1 分" : m < 60 ? `${m} 分` : `${Math.floor(m / 60)} 时 ${m % 60} 分`;
}

// 层均：不足 90 秒报秒（前几层很快，报「0.1 分」没意义），否则一位小数分钟。
function paceText(sec, floors) {
  if (!floors) return "层均 —";
  const avg = Math.round((Number(sec) || 0) / floors);
  return avg < 90 ? `层均 ${avg} 秒` : `层均 ${(avg / 60).toFixed(1)} 分`;
}

/**
 * 深层第 10/20/…/330 层首通：日志 + toast。文案全在懒包里拼。
 * @param {{player: object, floor: number, ps: number, best: number, log: Function, toast: Function}} info
 */
export function announceAbyssMilestone(info) {
  const player = info?.player || {};
  const floor = Math.max(0, Math.floor(Number(info?.floor) || 0));
  if (!floor) return;
  const ps = Number(info?.ps) || 0;
  // 注意 `abyssT0` 可能是 0（新档直接进深层时起点就是 0 秒），不能用 `||` 兜底——
  // 否则 0 被当成「没设过」，本轮耗时永远显示「<1 分」。只在缺失时才回落到 ps。
  const t0 = player.abyssT0;
  const base = t0 === undefined || t0 === null ? ps : Math.max(0, Number(t0) || 0);
  const pace = `${paceText(player.abyssSec, player.abyssFloors)} · 本轮 ${spanText(ps - base)}`;
  // 0.11.292：卡层只进日志行（里程碑 toast 已经在报层均，再塞一层会超宽）。
  const worst = worstAbyssFloor(info?.deaths);
  const stuck = worst ? ` · 最卡 F${worst.floor}（死 ${worst.count} 次）` : "";
  if (typeof info?.log === "function")
    info.log(`<b>深层里程碑</b>：第 ${floor} 层首通 · ${pace}${stuck} · 最深纪录 ${Number(info?.best) || floor} 层。`, "loot");
  if (typeof info?.toast === "function") info.toast(`深层里程碑：第 ${floor} 层首通 · ${paceText(player.abyssSec, player.abyssFloors)}`);
}

// 0.11.275：破纪录日志也在懒包里拼（主包只把 log 传进来）。
export function notifyPaceRecord(rec, log) {
  if (!rec || typeof log !== "function") return;
  log(`<b>层均新纪录</b>：${paceText(rec.avg, 1)}（本趟 ${rec.floors} 层，上次 ${paceText(rec.prev, 1)}）。`, "warn");
}
