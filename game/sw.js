// 《一刀999》Service Worker（0.8.36 PWA 应用化）
//
// 策略（克制为上——素材 108MB 不能全量预缓存）：
// - install：只预缓存「应用壳」（index.html / game-deferred.css / manifest / 三个首屏
//   JS bundle / 两枚 manifest 图标），装完即可离线打开到职业选择界面并选职业；
// - fetch：导航与代码（js/webmanifest）network-first，保证更新后模块图一致；
//   CSS/图片/字体 cache-first（CSS URL 带 ?v=APP_VERSION，发版换缓存键），离线可用；
// - activate：清理旧版本缓存（cache name 带构建版本，VERSION 变更即失效）。
//
// 更新语义：index.html 里 SW 地址带版本查询串（?v=0.8.78），版本变更触发浏览器重新安装
// SW → activate 清旧缓存 → 壳与素材按需重取。e2e/探针（?e2e=1）由 main.js 侧不注册，互不影响。

const CACHE_VERSION = "oneknife999-v0.11.572";
const APP_VERSION = CACHE_VERSION.replace("oneknife999-v", "");
// 0.8.39：应用壳必须包含全部 ES 模块。此前只缓存 index.html/game.css/manifest，
// 而 SW 注册发生在整张模块图加载完之后——首次会话的 src/*.js 全绕过缓存，
// 离线再开时 main.js 取不到，启动画面（z-index 99）永久停留。
// 0.10.29：首屏是 main.js + vendor.js + chunks/start-map.js 三个包；完整地图是第 4 个懒包。
// maps.js 仍必须预缓存：否则首次会话刚选完职业就断网，离线重载会在 loadMaps() 拿到 504。
const SHELL = [
  "./",
  "./index.html",
  "./game-deferred.css",
  `./game-deferred.css?v=${APP_VERSION}`,
  "./manifest.webmanifest",
  "./main.js",
  "./vendor.js",
  "./chunks/start-map.js",
  "./chunks/maps.js",
  // 0.10.39：绘制层是懒 chunk；不预缓存时首次离线重载会拿 504，画面空白。
  "./chunks/render.js",
  // 0.10.67：多标签存档守卫在 boot 后按需加载；预缓存保证离线打开也有冲突保护。
  "./chunks/save-sync.js",
  // 0.11.572：虚拟摇杆懒包在 setupInput 后台加载；固定名进壳后离线也能拖动摇杆。
  "./chunks/joystick.js",
  // 0.11.32：职业包固定名并进壳。旧实现是内容 hash 命名，首次会话在 SW 接管前
  // 就加载了职业包，之后离线重载请求该 hash 直接 504，职业卡起不来。
  "./chunks/class-warrior.js",
  "./chunks/class-mage.js",
  "./chunks/class-taoist.js",
  // 0.10.36：章节包清单很小，进壳后离线也能知道下一章该预热哪些图。
  "./asset-packs.json",
  // 0.10.26：manifest 的图标也属于离线壳；不预缓存时离线重载会拿 504，
  // 浏览器把 manifest 图标报成 console error（实测第 2 轮 reconnect 出现一次）。
  "./assets/icon-192.png",
  "./assets/icon-512.png"
];

// 0.10.38：把 addAll 改成逐项预缓存 + 重试。
// 13 个壳文件并行拉取时，任一请求被本地静态服务/弱网抖动打断都会让整个 install 失败，
// 注册随后被浏览器回收，断网负例就会偶发“SW 未接管”。逐项重试把单点抖动隔离掉。
async function precacheShell(cache) {
  for (const url of SHELL) {
    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const response = await fetch(url, { cache: "reload" });
        if (!response.ok) throw new Error(`${response.status} ${url}`);
        await cache.put(url, response);
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
      }
    }
    if (lastError) throw lastError;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => precacheShell(cache))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // 只管同源（HF/instabox 都是同源静态托管）

  // 导航请求：网络优先（更新即时），离线回退缓存壳
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // 0.8.46：JS 代码必须 network-first。此前 cache-first 会在 SW 升级未完成时
  // 继续返回旧 render.js，而新 main.js 已经 import 新导出，整张模块图直接加载失败
  // （职业选择页只剩标题、三张职业卡为空）。网络失败才回退缓存，保证离线仍可玩。
  // 0.10.64：CSS 从 isCode 移出，归入下面的静态资源 cache-first；样式 URL 已带版本查询串。
  const isCode = /\.(js|webmanifest)$/.test(url.pathname);
  if (isCode) {
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || new Response("", { status: 504, statusText: "offline-miss" })))
    );
    return;
  }

  // 0.10.64：静态资源（CSS/图片/字体）缓存优先。CSS 用 URL 里的 ?v= 做缓存键：
  // 发版后 HTML 引用新版本号，旧 SW 不会拿旧 CSS；没有版本号的请求回退到 APP_VERSION。
  const isStatic = /\.(css|webp|png|jpe?g|gif|svg|ico|woff2?|ttf|otf)$/.test(url.pathname);
  if (isStatic) {
    const cacheKeyUrl = new URL(request.url);
    if (!cacheKeyUrl.searchParams.has("v")) cacheKeyUrl.searchParams.set("v", APP_VERSION);
    const cacheKey = cacheKeyUrl.toString();
    event.respondWith(
      caches.match(cacheKey).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(cacheKey, copy));
            }
            return response;
          })
          .catch(() => cached || new Response("", { status: 504, statusText: "offline-miss" }));
      })
    );
    return;
  }

  // 其他静态资源（asset-packs.json）：缓存优先 + 回填——首次访问过的资源离线可用
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return (
        fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          // 0.8.39：cached 在走到 catch 时必然是 undefined（有值时前面已 return），
          // 返回 undefined 会让 respondWith 直接抛错。给一个 504 空响应兜底。
          .catch(() => cached || new Response("", { status: 504, statusText: "offline-miss" }))
      );
    })
  );
});
