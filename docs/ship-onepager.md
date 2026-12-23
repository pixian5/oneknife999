# 一刀999 发版单页（0.10.77 → 0.10.78）

> 更新：2026-12-07 09:45（UTC+8）
> 0.10.77 已按本页链路真发通过；下一版示例用 `0.10.78`，实际执行时替换成目标版本。
> `release:all` 的真实链路是 **bump → build → preflight → commit → ship（tag 双推）→ verify → history → push（源分支）→ mirror**；部署 HF/Instabox 与 postship 由 `release:ship:full` 串联。

## 一、真发一条命令

```bash
# 默认 dry：只打印六步，不执行任何命令
npm run release:ship:full -- 0.10.78 --dry

# 真发：显式 --go；自动串 all → mirror → 部署 Instabox → 部署 HF → postship
npm run release:ship:full -- 0.10.78 --go
```

`release:ship:full` 已把源分支 push、mirror、部署和 postship 焊死；下面的六道闸保留为拆解/排障。完整说明见 [SHIP GLUE](ship-glue.md)。

如果坚持手工发版，再用旧链路：

```bash
# 本 VM 没有 Google Chrome，必须指定 Chromium：
export ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium

npm run release:all -- 0.10.78
```

手工旧链路成功末行：

```text
ALL OK | 0.10.77 -> 0.10.78 | total <秒>s
```

`release:ship:full` 成功末行：

```text
[ship-full] ALL OK | 0.10.77 -> 0.10.78 | steps 6 | channel all | guard 7/7 | needs-hf y
```

任一步失败会打印 `ALL ABORTED at <step>` 和回滚命令；先照抄回滚，不要手工删 tag：

```bash
# 先空跑，确认会恢复/删除哪些文件、tag 和镜像；--record 把计划指纹写入 release/rollback/
npm run release:rollback -- --to backup/pre-0.10.78 --dry-run --record

# 计划无误后再执行；--expect last 读取刚才的记录，状态漂移会在改动前失败
npm run release:rollback -- --to backup/pre-0.10.78 --expect last
```

真实回滚要求工作区干净（`--dry-run` 不受限）。若 HEAD 已是发版后的文档/工具提交，恢复 7 个 bump 文件与额外产物后会自动生成 `chore: 记录回滚 v<版本>` 提交，工作区收干净；标准发版提交仍 reset 到回滚点。`release:rollback` 只回 Git/tag/镜像，不重部署站点，线上完整回滚见 `docs/ship-card-0.10.73.md` 第四节。

## 二、六道闸：命令、耗时、成功标志、失败退路

### 1) preflight（只读门禁，不改文件）

```bash
ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium npm run release:preflight
```

- 0.10.77 实测：**32.9s**（syntax/lint 13.6s + three-end 5.6s + budget 0.2s + UI 11.4s）。
- 成功：`RELEASE PREFLIGHT OK | syntax/lint 13.6s | three-end 5.6s | budget 0.2s | ui 11.4s`
- 失败：`RELEASE PREFLIGHT FAIL: <步骤>`；修好后重跑，无 rollback。
- 无 Chrome 的机器会卡在 `browserType.launch: Chromium distribution 'chrome' is not found`；必须设 `ONEKNIFE_CHROMIUM_PATH`。

### 2) bump（本地改 7 个文件；真发由 release:all 调用）

```bash
npm run release:bump -- 0.10.78 --dry-run
```

- 预计：0.1–0.2s；真实 bump 由 `release:all` 执行。
- 成功：`BUMP DRY-RUN OK | 0.10.77 -> 0.10.78`
- 失败：`BUMP FAIL: ...`；未改远端，修好重跑。
- 真发会改：`VERSION`、`package.json`、`package-lock.json`、`game/src/main.js`、`game/sw.js`、`game/asset-packs.json`、`CHANGELOG.md`。

### 3) tag（会改 tag；`--push` 才推远端）

```bash
# 当前 HEAD 的 v0.10.77 已存在；目标 v0.10.78 不存在
npm run release:tag -- --dry-run
```

- 预计：0.1s（远端检查另计）。
- 成功：`[release-tag] DRY-RUN：不创建、不推送`；当前 VERSION 仍是 0.10.77，所以还会提示 `tag exists: yes -> 69a045e（真实执行会拒绝）`。真实 `--push` 成功会打印 `[release-tag] tag created: refs/tags/v0.10.78 -> <sha> (<full>)` 与 `[release-tag] pushed: origin + gitcode`。
- 失败：`RELEASE TAG FAIL: ...`；只创建本地 tag 未推时，`git tag -d v0.10.78` 后重来；已推则走 `release:rollback`。
- 注意：真实发版先由 `release:all` bump 到 0.10.78，再打 `v0.10.78`；不要在旧版本上直接跑 `release:tag --push`。

### 4) ship（真正推 tag 的步骤）

```bash
# 空跑：preflight 跳过，只预览 tag
npm run release:ship -- --dry-run --skip-preflight --no-history
```

- 预计：0.8s（空跑）；真实包含 `tag --push`，网络另计。
- 成功：`SHIP DRY-RUN OK | tag preview`；真实成功 `SHIP OK | tag pushed`。
- 失败：`SHIP ABORTED at <step>`；tag 已推则必须 `release:rollback`，不要重复 `--push`。
- `--skip-preflight` 只供 `release:all` 复用；单独发版不要跳过 preflight。

### 5) mirror（会 force-push GitHub main）

```bash
npm run release:mirror -- --dry-run
```

- 预计：0.3s（空跑）；0.10.77 真实 33.4s。
- 成功：`MIRROR DRY-RUN | github main <sha> | workflow files 0 | auto yes`；真实成功 `MIRROR SYNC | github main <sha> | workflow files 0 | auto yes`。
- 失败：`MIRROR FAIL: ...`；先重跑；若已推错树，走 `release:rollback`。
- GitHub main 是 orphan 只读镜像；真发会基于当前 HEAD 生成无父提交并强推，这是预期的远端写入。

### 6) postship（无 dry；只读线上，不推送）

```bash
npm run release:postship -- --help

# 部署完成后正式跑
npm run release:postship -- --expect 0.10.78
```

- 预计：6–60s（1001 个资源清单 + 两端 `/VERSION`；HF 慢时更久）。
- 成功：`[postship] POSTSHIP REAL | hf 0.10.78 | instabox 0.10.78 | match y | files <n> | bytes <n> | dead-channel removed y`
- 失败：`STALE/UNVERIFIED ...` 或 `manifest ... missing/size-mismatch`；没有 git rollback，先重新部署、等 TTL 或用 `--bust` 查回源。

## 三、发后必做：部署

`release:all` 的 `push` 步骤会先把 HEAD 推到 GitCode `main`，随后 `mirror` 只强推 GitHub orphan。`deploy-instabox.sh` 会自己 `git fetch gitcode main` 检查祖先，不再需要临时改写本地 `origin/main`：

```bash
# Instabox
bash tools/deploy-instabox.sh
# 成功：DEPLOY PASS version=0.10.78 commit=<sha> sevenBr=<n> host=<url>

# HF（令牌从环境变量读，不落盘）
HF_TOKEN=<token> python3 scripts/deploy-hf.py
# 成功：部署完成 + 线上自查通过

npm run check:deploy-version -- --strict
# 成功：[three-end] PASS：三端版本严格相等，均为 0.10.78
```

> 部署脚本只读 `gitcode/main`，不改本地 `origin/main`；若报“还没有推到 gitcode/main”，先跑 `git push gitcode main`。

## 四、哪些动作真的写远端/改 tag

| 动作                | 本地文件      | 本地 tag  | origin | gitcode                | GitHub main    | HF/Instabox |
| ------------------- | ------------- | --------- | ------ | ---------------------- | -------------- | ----------- |
| preflight           | 否            | 否        | 否     | 否                     | 否             | 否          |
| bump（真实）        | 7 文件        | 否        | 否     | 否                     | 否             | 否          |
| tag `--push`        | 否            | 创建      | 推 tag | 推 tag                 | 否             | 否          |
| ship（真实）        | 否            | 复用/创建 | 推 tag | 推 tag                 | 否             | 否          |
| mirror（真实）      | 否            | 否        | 否     | 否                     | **force push** | 否          |
| release:all（真实） | 7 文件 + 提交 | 创建      | 推 tag | 推 tag + **push main** | **force push** | 否          |
| 部署                | 否            | 否        | 否     | 否                     | 否             | **写文件**  |
| postship            | 否            | 否        | 否     | 否                     | 否             | 否（只读）  |

## 五、0.10.77 实发证据

| 项目        | 结果                                                      |
| ----------- | --------------------------------------------------------- |
| 一键命令    | `release:ship:full -- 0.10.77 --go`，末行 `ALL OK`        |
| creds       | 4/4：HF_TOKEN、HF 仓库、Instabox、双远端 push 全通        |
| release:all | 87.0s；preflight 32.9s；commit `69a045e`；tag `v0.10.77`  |
| mirror      | 33.4s；GitHub `0c2edaa -> 62e5861`，workflow 0            |
| Instabox    | 94.8s；`DEPLOY PASS version=0.10.77 sevenBr=74004`，55/55 |
| HF          | 106.7s；55/55，`VERSION 0.10.77`，一次 retry 后通过       |
| postship    | 6.0s；1001/1001 文件、21,699,697 字节、`match y`          |
| strict      | 5.1s；本地/HF/Instabox 均 `0.10.77`                       |
| 首屏        | `74,004B / 74,584B`，余 580B                              |
| CI          | `Release E2E` #82、`Three End Gate` #29 通过              |

## 附：0.10.76 实发证据（历史）

| 项目        | 结果                                                      |
| ----------- | --------------------------------------------------------- |
| 一键命令    | `release:ship:full -- 0.10.76 --go`，末行 `ALL OK`        |
| creds       | 4/4：HF_TOKEN、HF 仓库、Instabox、双远端 push 全通        |
| release:all | 86.8s；preflight 38.2s；commit `13b2d30`；tag `v0.10.76`  |
| mirror      | 32.0s；GitHub `6503abd -> 02b2068`，workflow 0            |
| Instabox    | 93.5s；`DEPLOY PASS version=0.10.76 sevenBr=74064`，55/55 |
| HF          | 68.4s；55/55，`VERSION 0.10.76`，一次通过                 |
| postship    | 6.4s；1001/1001 文件、21,699,697 字节、`match y`          |
| strict      | 4.8s；本地/HF/Instabox 均 `0.10.76`                       |
| 首屏        | `74,064B / 74,584B`，余 520B                              |
| CI          | `Release E2E` #72、`Three End Gate` #18 通过              |

首版文档提交 `bd46b29` 后，GitCode `main` 与 GitHub 镜像 `3361a3b` 同步；文档 CI `Release E2E` #73、`Three End Gate` #19 通过；后续补文档提交的 HEAD 以 `git log -1` 为准。

## 六、失败时的第一反应

1. **preflight / bump 失败**：没有远端改动，修完重跑；不要把失败版本硬推。
2. **tag / ship 失败**：本地或远端可能已有 `v0.10.78`；先跑 `release:rollback -- --to backup/pre-0.10.78 --dry-run --record` 看清会恢复/删除什么，确认后用 `--expect last` 执行，不要手工重复推 tag。
3. **mirror 失败**：先重跑 `release:mirror`；若 GitHub main 已被推错，走 rollback 恢复基线。
4. **postship 失败**：不是 git 回滚问题；先看 `/VERSION`、TTL、manifest missing，重新部署或等缓存，再复跑。
