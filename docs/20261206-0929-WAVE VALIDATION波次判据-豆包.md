# WAVE VALIDATION：用可控 4G 假网验证波次判据

## 结论

```text
WAVE VALIDATION | old 3 | new 1 | expect 3/1 | pass y | threshold 150
```

判据成立：旧版在 4G 条件下聚成 **3 个依赖阶段**，新版聚成 **1 个阶段**；150ms 阈值没有把旧版吞成 1 波，10:13 可以按同一模型跑公网 A/B。

## 方法

- 本地起两个 HTTP/2 TLS 服务，分别指向旧构建 `/tmp/oneknife-064/game`（0.10.64，detached `52732fa`）与当前 `game`（0.10.65）。
- Playwright 开 `ignoreHTTPSErrors`、`serviceWorkers:"block"`；CDP 调 `Network.emulateNetworkConditions`：RTT **400ms**、下行 **1.6Mbps**、上行 **0.75Mbps**、`cellular4g`，对应公网单请求 330–400ms 的量级。
- 打开页面、点战士、等 canvas；从 Resource Timing 取 `main/vendor/start-map + 三职业 + render + monster-data` 的 `startTime`。
- 每一侧跑 2 轮，每轮新开浏览器。

## 波次模型

原始请求级与阶段级必须分开说：

- **raw 请求轮次**：主包三文件一波、职业 chunk 一波、`render.js` 一波、`monster-data` 一波；旧版 raw 是 **4 波**，因为绘制链被拆成两次串行请求。
- **依赖阶段**：主包 / 职业 / `render → monster-data` 绘制链各算一个阶段，组内取最早 `startTime`；旧版按这个口径是 **3 阶段**，与新版的“三波压一波”口径一致。
- 聚类阈值 **150ms**；脚本同时打印 60/80/100/150ms 四档，四档结果一致。

## 实测（4G 假网，2 轮）

旧 0.10.64：

```text
round 1 phases=[1031,3294,3705] gaps=[2263,411] raw=[1031,1031,1031,3294,3705,4469] -> 3
round 2 phases=[821,3118,3536]  gaps=[2297,418] raw=[821,821,821,3118,3536,4270]   -> 3
```

新 0.10.65：

```text
round 1 phases=[719,721,725] gaps=[2,4] raw=[719,720,720,721,721,725,726,726] -> 1
round 2 phases=[788,790,796] gaps=[2,6] raw=[788,789,790,790,790,796,796,798] -> 1
```

## 阈值判定

- 旧阶段间最小间隔 **411–419ms**，新阶段内最大间隔 **2–6ms**；150ms 距旧最小间隔还有约 2.7 倍余量，距新最大间隔约 25 倍。
- 60/80/100/150ms 四档结果都是 old 3 / new 1，说明 150ms 不是“刚好卡线”。
- 若看“相邻 startTime 最大跳变”：旧 **2263–2622ms**、新 **4–6ms**，可作波界强度诊断；但单看最大跳变只能切出 2 簇，不能直接判三阶段。当前保留 150ms 简单聚类。
- 结论：**阈值保持 150ms**，不需要改 80ms。

## 改动

- 新增 `tools/wave-validation.mjs`：本地 H2 + CDP 4G + 阶段聚类；默认两侧各 2 轮，报告写 `dist/measure/wave-validation.json`。
- `tools/public-verify.mjs` 的 `analyzeWaves()` 同步改为阶段模型：`main` / `class` / `renderChain` 三组取最早 start 后按 150ms 聚类；`rawStarts` 仍保留全部请求，JSON 里同时有 `phases`，避免把 raw 4 波藏掉。
- 公网脚本输出仍是 `waves 3→1`，但含义明确为“阶段波次”，不是“raw 请求轮次”。

## 复现

```bash
# 旧构建 worktree（若 /tmp/oneknife-064 不存在）
git worktree add --detach /tmp/oneknife-064 52732fa
ln -s /home/user/repo-local/node_modules /tmp/oneknife-064/node_modules
cd /tmp/oneknife-064 && npm run build

# 4G 判据验证
cd /home/user/repo-local
node tools/wave-validation.mjs \
  --old-root /tmp/oneknife-064/game \
  --new-root game \
  --rounds 2 \
  --json dist/measure/wave-validation.json
```

## 边界

- 这是**假网**，只验证聚类判据和阈值，不替代 Instabox 公网；公网仍有边缘排队、TLS、缓存冷启动等变量。
- 10:13 的公网 `PUBLIC VERIFY` 仍需真实跑；若公网阶段间隔落在 150ms 附近，再按 JSON 的 `phases/rawStarts` 人工复核，不能只看最终 `waves`。
