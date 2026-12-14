// 0.10.36：章节素材包清单与「下一章」预热。
// 首屏只保证三职业立绘、Logo/图标与第一章底图；怪物、Boss、装备等仍由渲染层按需取。
// 预取只发生在进图 3 秒后的空闲时段，避免和首屏可交互抢带宽。
const PACK_URL = "asset-packs.json";
let packsPromise = null;
const prefetched = new Set();

export function loadAssetPacks() {
  if (!packsPromise) {
    packsPromise = fetch(PACK_URL, { cache: "no-cache" })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
  }
  return packsPromise;
}

function idle(callback, timeout = 5000) {
  if (typeof requestIdleCallback === "function") requestIdleCallback(callback, { timeout });
  else setTimeout(callback, 1200);
}

// 预取下一章的章节图与 5 张地图底图；命中 SW/HTTP 缓存后离线可用。
export function prefetchNextChapter(currentChapter) {
  if (typeof window === "undefined" || typeof fetch !== "function") return;
  if (!navigator.onLine || currentChapter >= 10) return;
  const next = currentChapter + 1;
  if (prefetched.has(next)) return;
  prefetched.add(next);
  setTimeout(() => {
    if (document.visibilityState === "hidden") return;
    idle(() => {
      loadAssetPacks().then((packs) => {
        const list = packs?.chapters?.[String(next)] || [];
        for (const url of list) fetch(url, { cache: "force-cache" }).catch(() => {});
      });
    });
  }, 3000);
}
