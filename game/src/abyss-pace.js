// 0.11.275：深层层均历史最好——从 endgame.js 下沉到独立懒包。
// 动机：首屏余量只剩两百多字节，这条规则只在「清层且本趟已清 ≥5 层」时用到，没必要进首屏。
// 背景：player.abyssSec / abyssFloors 每次「新行程」进深层就归零（见 main.js 的 loadMap），
// 只能回答「本趟多快」，答不了「我是不是比上次快」。这里把最好的一次层均钉在 player 上（随档落盘）。
// 口径：本趟已清 ≥5 层才参与评比——3 层样本太短，首层 30 秒就能把层均压到好看，是假纪录。
// 返回 null 表示不记录（层数不够 / 没变成更快）；返回对象时 main.js 用它报「新纪录」。
export const ABYSS_PACE_MIN_FLOORS = 5;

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
