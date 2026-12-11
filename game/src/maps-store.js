// 0.10.28 首屏地图仓库：先装 4 张手工图种子，选职业后立刻可进首图；
// 96 张生成图与完整 100 图顺序仍由 chunks/maps.js 懒加载，绝不放回首屏。
//
// 为什么用可变对象而不是重新导出：runtime.js / render.js 在模块求值时就会捕获 MAPS、
// MAP_ORDER、MAP_CLEAR_RULES 的引用。保持对象身份不变，只在本对象上填充，才能让
// 已加载的模块看到地图；ensureAbyssMap 注册深层时也会写回同一份对象。
import { SEED_MAPS, SEED_ORDER, SEED_RULES } from "./maps-seed.js";

export const MAPS = { ...SEED_MAPS };
export const MAP_ORDER = [...SEED_ORDER];
export const MAP_CLEAR_RULES = { ...SEED_RULES };

let mapsModule = null;
let mapsPromise = null;

// 地图是否已完成加载（供 E2E 桥与冷启动证明使用）。
export function mapsLoaded() {
  return mapsModule !== null;
}

// 地图包只加载一次；并发调用复用同一 Promise。
// 0.10.34 弱网：动态 import 失败只重试 1 次，不做无限重试，避免弱网下反复请求拖垮首屏。
// 0.11.31：两次都失败时清空缓存的 rejected Promise——启动层还要再重试一轮；
// 旧实现会把失败永久缓存到刷新为止，重试调用直接拿到同一个 rejection。
export function loadMaps() {
  if (mapsPromise) return mapsPromise;
  mapsPromise = import("./maps.js")
    .catch(() => import("./maps.js"))
    .then((module) => {
      Object.assign(MAPS, module.MAPS);
      MAP_ORDER.splice(0, MAP_ORDER.length, ...module.MAP_ORDER);
      Object.assign(MAP_CLEAR_RULES, module.MAP_CLEAR_RULES);
      mapsModule = module;
      return module;
    })
    .catch((error) => {
      mapsPromise = null;
      throw error;
    });
  return mapsPromise;
}

// 深层地图注册必须落到 maps.js 内部的同一份 MAPS / MAP_CLEAR_RULES；
// 外部调用统一走这里，避免拿到另一份模块实例。
export function ensureAbyssMap(floor) {
  if (!mapsModule) throw new Error("maps.js 尚未加载，不能注册深层地图");
  return mapsModule.ensureAbyssMap(floor);
}

// 调试/测量用快照：只读计数，不复制地图数据。
export function mapsStats() {
  return {
    ready: mapsLoaded(),
    maps: Object.keys(MAPS).length,
    order: MAP_ORDER.length,
    rules: Object.keys(MAP_CLEAR_RULES).length
  };
}
