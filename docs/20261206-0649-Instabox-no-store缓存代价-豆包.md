# Instabox `no-store` 缓存代价（0.10.63）

- 日期：2026-12-06 06:49（Asia/Shanghai）
- 模型：豆包
- 对象：`https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech`
- 性质：只读测量，未改线上缓存策略；未改游戏运行时，版本保持 0.10.63，不升版、不部署。

## 结论

```text
CACHE COST | reqs 77 | bytes 1696498 | cacheable 76 | save-req 76 | save-bytes 1649964 | configurable y
```

首屏（当前章，剔除下一章预取）77 个请求、1,696,498B；其中 76 个静态请求、1,649,964B 可缓存。唯一必须回源的是 46,534B 的 HTML。按 1 小时缓存估算，无 Service Worker 的二次访问可少 76 个请求、少传 1.65MB，首屏时间约省 2.3–3.0 秒。

含下一章预取时：84 个请求、2,294,391B，可缓存 83 个、2,247,848B；多出的 7 个请求是 `asset-packs.json`、`chapter-02.webp`、`map-c02-01..05.webp`，共 597,884B，不属于当前首屏。

## 测量口径

- Playwright 1.63，Chromium 146，桌面 1440×900，冷上下文。
- `serviceWorkers: "block"`：测的是纯 HTTP 网络首屏，避免 Service Worker 壳/图片缓存掩盖收益。
- 打开页面 → 等职业弹窗 → 点战士 → 等 `#classModal` 隐藏、`body` 去除 `class-pending/class-revealing`、canvas >100×100；再等 5 秒，覆盖 HUD/怪物/装备尾部图片。
- 首屏口径：排除下一章预取（`asset-packs.json`、`chapter-02*`、`map-c02-*`）。
- 字节口径：CDP `Network.loadingFinished.encodedDataLength`，即响应体传输字节，不含响应头。
- 可缓存判定：HTML 与 `sw.js`/`VERSION` 不可缓存；其余 `.js`、`.css`、图片、字体、JSON 计入。
- 本轮首屏可玩 4.45 秒；当前章最后资源约 9.03 秒。上一轮同口径为 4.29 秒 / 9.04 秒，差异来自公网 TTFB 与宿主负载波动。
- 条件图片（怪物/状态/HUD 按当前局生成）会让首屏在 **76–77 个请求**间波动；固定行取 77 的完整一轮，少 1 个图片时为 76 请求、1,687,228B。

## 请求构成

| 类型          | 请求数 |  传输字节 | 是否可缓存        |
| ------------- | -----: | --------: | ----------------- |
| 图片 webp/png |     65 | 1,498,943 | 是                |
| JS            |     10 |   113,165 | 是                |
| CSS           |      1 |    37,856 | 是                |
| HTML 文档     |      1 |    46,534 | 否，必须 no-store |
| 合计          |     77 | 1,696,498 | 可缓存 76         |

10 个 JS 为首屏 3 包（`main.js`/`vendor.js`/`chunks/start-map.js`）加职业、绘制、怪物数据、HUD、商店等按需 chunk；CSS 为 `game-deferred.css`；没有字体请求。

`logo-word.webp`（30,292B）被请求了两次，是同一 URL 的重复请求；缓存后第二次可命中，不再多传。

## 时间估算

本地回放（HTML 仍走网络，静态资源从内存按原响应回放）首屏可玩 0.78–0.94 秒；冷加载同一量级为 3.4–4.7 秒，静态资源全部命中时约省 2.5–3.0 秒。线上 HTML TTFB 实测 1.3–1.5 秒仍无法省掉，因此二次访问更现实的落点是 1.5–2.5 秒，省 2 秒左右。

## 为什么现在全是 no-store

`deploy/instabox-h2/nginx.conf.template` 只对 `.js` 显式设置：

```nginx
location ~ \.js$ {
  root __GAME_ROOT__;
  default_type application/javascript;
  gzip_static on;
  add_header Cache-Control "no-store" always;
  try_files $uri =404;
}
```

其余路径 `location /` 直接代理到 `python3 -m http.server 8082`，Python 默认不发送 `Cache-Control`。公网边缘对“源站没有缓存头”的响应统一补 `no-store`，所以 HTML、CSS、图片、`VERSION` 都显示 `no-store`；不是 Instabox 只能全站 no-store。

## 可配置性实测

在源站 nginx 临时加一条精确路径：

```nginx
location = /__cache_probe.txt {
  root /data/home/oneknife999/game;
  default_type text/plain;
  add_header Cache-Control "public, max-age=3600" always;
  try_files $uri =404;
}
```

源站返回 `Cache-Control: public, max-age=3600`；公网同一路径返回完全相同的头。探针已删除、配置已回滚，公网 `/game.css` 恢复 `no-store`。

结论：**可按路径配置**，方式是在盒内 nginx 给静态路径加 `add_header`；Instabox SDK/README 没有边缘缓存规则或端口 CDN 配置项，不需要依赖平台侧规则。`configurable y`。

## Service Worker 的反直觉点

`game/sw.js` 当前策略：

- install 预缓存应用壳（HTML、CSS、首屏 JS、地图/render chunk、manifest 图标等 13 项）；
- 代码（`.js/.css/.webmanifest`）`network-first`，且 `fetch(request, { cache: "no-cache" })`，会绕过浏览器 HTTP 缓存；
- 图片 `cache-first`。

因此“第二次进游戏仍拉整套资源”只对**无 Service Worker 的二次访问**成立。SW 接管后，图片多数已由 SW 本地返回，代码仍会回源；只加 HTTP `max-age` 对 SW 控制的代码请求基本无效，必须同时调整 SW 的 fetch 策略，或让版本化静态资源走 `stale-while-revalidate`，才能拿到完整收益。

## 建议（本轮不改线上）

1. 保留 `/`、`/index.html`、`/sw.js`、`/VERSION` 为 `no-store`。
2. 给 `/assets/`、`.css`、`.js` 增加按路径缓存头：图片/字体可 `public, max-age=31536000, immutable`；JS/CSS 先 `public, max-age=3600`，并给 `main.js`/`vendor.js`/`start-map.js` 补 `?v=VERSION`，避免发版后 1 小时内拿到旧模块图。
3. 去掉 `.js` location 的一刀切 `no-store`；`sw.js` 单独保留 no-store。
4. 若要覆盖 SW 用户，另开一轮改 `sw.js` 的代码请求策略；只改 nginx 头不足以让 SW 控制的二次访问省下代码请求。

## 证据

- 工具：`tools/cache-cost.mjs`（`npm run audit:cache-cost`）
- 首屏原始 JSON：`/tmp/cache-cost-final.json`
- 含下一章 JSON：`/tmp/cache-cost-all.json`
- 边缘头探针日志：`/tmp/instabox-cache-probe.log`
- 配置模板：`deploy/instabox-h2/nginx.conf.template`
- SW：`game/sw.js`
