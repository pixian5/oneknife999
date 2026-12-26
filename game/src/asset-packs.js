// 0.10.36：章节素材包清单与「下一章」预热。
// 首屏只保证三职业立绘、Logo/图标与第一章底图；怪物、Boss、装备等仍由渲染层按需取。
// 预取只发生在进图 3 秒后的空闲时段，避免和首屏可交互抢带宽。
const PACK_URL = "asset-packs.json";
let packsPromise = null;
const prefetched = new Set();

function loadAssetPacks() {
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

// 0.11.370：底图手机档。清单里写的是 `map-cXX-YY.webp`（桌面档），
// 手机端预取时换成 `-sm.webp`（640×360），不然「提前帮下一章下载」下的是用不上的 1280 大图。
const MAP_BG_RE = /(map-c\d{2}-\d{2})\.webp$/;
// 0.11.373：章节回退图 chapter-XX.webp 同样走地面层，手机端预取也换 -sm。
const CHAPTER_RE = /(chapter-\d{2})\.webp$/;

// 预取下一章的章节图与 5 张地图底图；命中 SW/HTTP 缓存后离线可用。
export function prefetchNextChapter(currentChapter, options = {}) {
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
        for (const url of list) {
          const target = options.compact ? url.replace(MAP_BG_RE, "$1-sm.webp").replace(CHAPTER_RE, "$1-sm.webp") : url;
          fetch(target, { cache: "force-cache" }).catch(() => {});
        }
      });
    });
  }, 3000);
}
