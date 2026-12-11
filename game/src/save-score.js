// 0.11.29：存档进度评分（纯函数），供多标签存档守卫判断「另一个标签是否更靠前」。
// 抽成独立模块的原因：口径必须可单测——历史上这里把深层通关也算进 cleared，
// 而 persistGame 序列化会剔除历史深层层（只保留当前层），
// 于是旧档里多一个「已通关深层层」远端分数就凭空高 1e6，进下一层时被误判成落后、
// 拒绝落盘并弹「其他标签进度更靠前」（实测 F90→F91 刷新退回 F90）。
import { ABYSS_MAP_PREFIX } from "./maps-core.js";

// 只数主线 100 图的通关数；深层层数由 abyssBest / abyssFloor 单独计分。
export function clearedMainMaps(save) {
  return Object.entries(save?.mapProgress || {}).filter(([id, item]) => item && item.completed && !id.startsWith(ABYSS_MAP_PREFIX)).length;
}

// 评分：等级 > 主线通关数 > 深层最高层 > 当前深层。金币/装备不参与，避免正常消费被误判为倒退。
export function progressScore(save) {
  const player = save?.player || {};
  return (
    (Number(player.level) || 1) * 1e9 +
    clearedMainMaps(save) * 1e6 +
    Math.max(0, Number(save?.abyssBest) || 0) * 1e3 +
    Math.max(0, Number(save?.abyssFloor) || 0)
  );
}
