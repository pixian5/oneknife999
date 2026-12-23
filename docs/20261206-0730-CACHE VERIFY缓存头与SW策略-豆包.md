# CACHE VERIFY：缓存头与 Service Worker 策略（0.10.64）

日期：2026-12-06 07:30（Asia/Shanghai）
模型：豆包

## 结论

`CACHE VERIFY | html no-store y | static 3600 y | sw-bypass n | 2nd-visit 3.4s | saved 0.0s`

这里的 `sw-bypass n` 指**静态资源**（CSS/图片/字体）第二次访问不再回源；JS 仍按设计走 network-first，10 个 JS 请求会到源站，用于保证模块图与 HTML 同版本。`saved 0.0s` 是本机代理环境下的可玩时间差，传输字节实际省了约 2.3MB，但首屏是 CPU/主线程瓶颈，省字节没有换到秒级收益。

## 改动

### 1. 源站缓存头

文件：`deploy/instabox-h2/nginx.conf.template`

- `/`、`/index.html`、`/sw.js`、`/VERSION`：`Cache-Control: no-store always`；
- `/game-deferred.css`、`/game.css`、`/assets/` 图片与字体：`public, max-age=3600`；
- `*.js`：`no-cache`（没有版本查询串，不能用 1h 新鲜度；发版后必须可重新校验）；
- `/manifest.webmanifest`、`/asset-packs.json`：`no-cache`；
- 兜底 `location /`：`no-store`；
- 补 `include /etc/nginx/mime.types;`。没有它 CSS/WebP 会以 `text/plain` 返回，在 `nosniff` 下被浏览器拒绝；`manifest.webmanifest` 单独设 `application/manifest+json`。

线上 `oneknife-nginx.conf` 已按模板渲染并 reload；备份在箱内 `/data/home/oneknife-nginx.conf.bak-cachelog` 与更早的 `bak-1796511551`。

### 2. Service Worker

文件：`game/sw.js`

- `isCode` 从 `js|css|webmanifest` 收窄为 `js|webmanifest`，JS 仍 network-first + `cache:"no-cache"`；
- 新增 `isStatic`（css/webp/png/jpg/gif/svg/ico/woff/woff2/ttf/otf）cache-first；
- CSS 缓存键带 `?v=`：请求本身有版本号就用请求的版本（实际是 `0.10.64`），没有就回退 `APP_VERSION`；发版后 HTML 引用新版本号，旧 SW 不会命中旧 CSS；
- 壳清单同时预缓存 `./game-deferred.css?v=${APP_VERSION}`，离线首次重载可用；
- `CACHE_VERSION` 升到 `oneknife999-v0.10.64`。

单测更新：`tests/unit/sw-freshness.test.mjs`，JS network-first 与 CSS 静态 cache-first 两条分别锁定。

## 实测证据

### 1. 公网响应头（部署后回读）

| 路径                        | Cache-Control          | Content-Type                                   |
| --------------------------- | ---------------------- | ---------------------------------------------- |
| `/` `/index.html`           | `no-store`             | `text/html`                                    |
| `/game-deferred.css`        | `public, max-age=3600` | `text/css`                                     |
| `/assets/hero-warrior.webp` | `public, max-age=3600` | `image/webp`                                   |
| `/main.js`                  | `no-cache`             | `application/javascript`                       |
| `/sw.js` `/VERSION`         | `no-store`             | `text/javascript` / `application/octet-stream` |

### 2. SW 接管后是否回源（nginx access log）

临时在生效配置上打开 `access_log`，清空日志后只做第二次 reload，统计源站实际收到的请求：

| 版本                      | 总请求 | 文档 |  JS |   CSS |                        图片 | 结论                                     |
| ------------------------- | -----: | ---: | --: | ----: | --------------------------: | ---------------------------------------- |
| 改前（CSS 仍在 `isCode`） |     14 |    1 |  10 |     1 | 1（新图未缓存）+ 1 个 sw.js | CSS/JS 都被 SW 的 network-first 带回源站 |
| 改后（0.10.64）           |     13 |    1 |  10 | **0** | 1（新图未缓存）+ 1 个 sw.js | CSS 不再回源；JS 10 个按设计回源         |

改后 `caches` 为 `oneknife999-v0.10.64`；第二次访问页面侧 `sw 84 / network 0`，但源站日志证明 JS 仍由 SW 内部 network-first 取回，所以不能只看页面侧 network=0 就判断“没有回源”。

### 3. 三场景首屏（每场景独立浏览器进程，冷启动后第二次访问）

测试入口：`https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech/?cacheverify=...`，桌面 1440×900，`waitEnter` 到可玩，首访后再等 8 秒让资源加载完。

| 场景                      | 第 1 次 | 第 2 次 | 第 2 次请求 | 第 2 次传输 | 第二次命中                              |
| ------------------------- | ------: | ------: | ----------: | ----------: | --------------------------------------- |
| 全 no-store（CDP 禁缓存） |  3.882s |  3.052s |          85 |  2,328,512B | 0                                       |
| HTTP 缓存（SW 关闭）      |  4.666s |  3.490s |          83 |     48,975B | disk 59 + 其余内存缓存；JS/CSS 重新校验 |
| HTTP 缓存 + SW            |  3.924s |  3.381s |          84 |          0B | SW 84；页面侧 network 0                 |

- 字节：2,328,512B → 48,975B（HTTP）→ 0B（SW）；
- 可玩时间：3.052s → 3.490s → 3.381s；差异在噪声范围，**没有稳定秒级收益**，`saved` 记 0.0s；
- 这是“本机到 Instabox 代理”的口径，不代表弱网/移动网络；弱网下 2.3MB 的字节收益应另测。

## 部署与遗留

- 版本 `0.10.64`，源码提交 `52732fa`，已推 GitCode `main`；GitHub 只读镜像已同步（orphan，不含 workflow）。
- Instabox 公网 `/VERSION=0.10.64`，页面可玩，SW 离线重载通过。
- `tools/deploy-instabox.sh` 的 `http-check --all --require-gzip` 对 `sw.js` 报 `enc=identity`：`/sw.js` 走 `location =` 代理而非静态侧车，`sw.js.gz` 未被使用；53 项中 52 项 gzip 通过。功能不受影响，但 `DEPLOY PASS` 没打印。后续可把 `/sw.js` 改成静态 `root` + `gzip_static on` + `no-store`，或让检查器把 `sw.js` 列为 no-store 例外。

## 复现

```bash
# 头
curl -sSI https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech/game-deferred.css

# 三场景（仓库外临时脚本；本轮用 /tmp/cache-verify2.cjs）
node /tmp/cache-verify2.cjs

# SW 回源（需临时打开 nginx access_log）
node /tmp/sw-bypass.cjs
```

本轮的临时 JSON：`/tmp/cache-verify2.json`（三场景）、`/tmp/sw-bypass.json`（改后 SW 回源）。
