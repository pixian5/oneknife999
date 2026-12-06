# PUBLIC VERIFY：公网 A/B 首屏验证脚本（0.10.65）

## 一句话

一条命令在 Instabox 上先测 0.10.64、再部署 0.10.65 测 3 轮，输出：

```text
PUBLIC VERIFY | before <ms> | after <ms> | save <ms> | waves <n> | source <measured|estimated>
```

## 命令

```bash
npm run audit:public-verify
```

参数可覆盖：

```bash
node tools/public-verify.mjs \
  --host https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech \
  --before-version 0.10.64 \
  --after-version 0.10.65 \
  --rounds 3
```

未测到时的回退：`--before-fallback-ms 3936`、`--estimate-save-ms 988`、`--before-waves 3`、`--after-waves 1`。

本地机制测试（不部署、不校验版本）：

```bash
node tools/public-verify.mjs --host http://127.0.0.1:4174 \
  --before-version 0.10.65 --after-version 0.10.65 \
  --skip-deploy --skip-version-check --rounds 1
```

## 流程

1. **唤醒边缘**：轮询 `/VERSION`，直到返回 before 版本；再请求 `/index.html`。默认 40 次 × 15s，覆盖 10:13 冷却结束前后的冷启动。
2. **丢弃 warmup 浏览器**：用 `boot-breakdown` 完整跑一轮但不计时，把 HTML、7 个首屏包和图片在边缘/浏览器侧预热。
3. **测 before 3 轮**：每轮新开浏览器，`boot-breakdown` 用真实 `KeyD` + 存档坐标判定可玩；取 `playableMs` 中位数。
4. **部署 after**：调用 `tools/deploy-instabox.sh`；部署前把 `origin/main` 临时指向 HEAD（GitHub 是 orphan 镜像，部署脚本要求祖先关系）。
5. **唤醒并测 after 3 轮**：流程同 before；部署失败则改用估算，不伪装成实测。
6. **波次证据**：从 Resource Timing 取 `main/vendor/start-map + 三职业 + render + monster-data` 的 `startTime`；先按依赖阶段聚合（主包 / 职业 / `render→monster-data` 绘制链，组内取最早 start），再按 150ms 间隔聚类。默认 3 阶段 vs 1 阶段必须由时间戳证明，不靠代码推断。

## 输出字段

- `before` / `after`：键盘可玩中位数（ms）。
- `save`：before - after；若 after 未测到，用 `--estimate-save-ms`（默认 988）并标 estimated。
- `waves`：before→after 的**阶段波次**数（主包 / 职业 / 绘制链）；未测到的一侧用 `--before-waves`（默认 3）/`--after-waves`（默认 1）回退，仍标 estimated。
- `source`：只有 before 与 after 都实测才输出 `measured`；任一侧失败即 `estimated`。

报告默认写到 `dist/measure/public-verify.json`，包含每轮 `playableMs`、阶段 `phases/starts`、全量请求 `rawStarts`、`clusters`、`criticalStart/End`、`mainStart/End`、`sameWave`。

## 本地自测

2026-12-06 09:29 在本地 `127.0.0.1:4174` 跑通：

```text
PUBLIC VERIFY | before 1099 | after 1180 | save -81 | waves 1→1 | source measured
waves before: [341,343,464]
waves after: [323,326,440]
```

本地无边缘延迟，数值只证明脚本能唤醒、能测、能按阶段聚类、能区分 measured；**不能当公网结论**。本地前后差 -81ms 也说明脚本不会强行把噪声写成收益。

## 风险与边界

- **before 必须在 0.10.64 时运行**：如果公网已经是 0.10.65，脚本的 before 会等不到 0.10.64，最终走 estimated；此时应先回滚到 0.10.64，或用之前保存的 before JSON。
- **部署失败不会伪造 after**：`deploy.ok=false` 时直接输出估算，报告里保留 `deploy.error`。
- **冷启动重试可能很长**：默认最多 10 分钟；如果 10:13 前提前运行，会等到冷却结束或超时。
- **wave 阈值 150ms 是工程判据**：4G 假网验证旧阶段间隔 2263–2622/411–419ms、新阶段间隔 2–6ms，60/80/100/150ms 四档结果一致；阈值只用于分组，`phases` 与 `rawStarts` 全部保留，可人工复核。详见 [WAVE VALIDATION](20261206-0929-WAVE%20VALIDATION波次判据-豆包.md)。
