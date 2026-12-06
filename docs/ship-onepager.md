# 一刀999 发版单页（0.10.72 → 0.10.73）

> 结论：`release:all` 的真实链路是 **bump → build → preflight → commit → ship（tag 双推）→ verify → history → mirror**。它**不部署 HF/Instabox，也不跑 postship**；发完 tag 后还要手工部署、再自检。
>
> 本页验证于 2026-12-06，HEAD `06a178d`。所有命令已空跑或只读执行；**push-count 0**，`git status` 干净，`v0.10.73` 未创建。

## 一、真发一条命令

```bash
# 默认 dry：只打印六步，不执行任何命令
npm run release:ship:full -- 0.10.73 --dry

# 真发：显式 --go；自动串 all → mirror → 部署 Instabox → 部署 HF → postship
npm run release:ship:full -- 0.10.73 --go
```

`release:ship:full` 已把 mirror 后 `origin/main` 的临时指向、部署和 postship 焊死；下面的六道闸保留为拆解/排障。完整说明见 [SHIP GLUE](ship-glue.md)。

如果坚持手工发版，再用旧链路：

```bash
# Mac 默认 Chrome 可省略；本 VM 没有 Google Chrome，必须指定：
export ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium

npm run release:all -- 0.10.73
```

手工旧链路的成功末行：

```text
ALL OK | 0.10.72 -> 0.10.73 | total <秒>s
```

手工旧链整条约 **2–3 分钟**（本次 preflight 实测 49s；build/commit/tag/verify/mirror 另计），不含部署与 postship。`release:ship:full` 成功末行为 `[ship-full] ALL OK | 0.10.72 -> 0.10.73 | steps 6`。

任一步失败会打印 `ALL ABORTED at <step>` 和回滚命令；先照抄回滚，不要手工删 tag：

```bash
npm run release:rollback -- --to backup/pre-0.10.73
```

## 二、六道闸：命令、耗时、成功标志、失败退路

### 1) preflight（只读门禁，不改文件）

```bash
ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium npm run release:preflight
```

- 预计：**49s**（实测 syntax/lint 20.1s + three-end 10.8s + budget 0.4s + UI 17.9s）
- 成功：`RELEASE PREFLIGHT OK | syntax/lint 20.1s | three-end 10.8s | budget 0.4s | ui 17.9s`
- 失败：`RELEASE PREFLIGHT FAIL: <步骤>`；修好后重跑，无 rollback。
- 无 Chrome 的机器会卡在 `browserType.launch: Chromium distribution 'chrome' is not found`；必须设 `ONEKNIFE_CHROMIUM_PATH`。

### 2) bump（本地改 7 个文件；真发由 release:all 调用）

```bash
npm run release:bump -- 0.10.73 --dry-run
```

- 预计：0.2s；真实 bump 由 `release:all` 执行。
- 成功：`BUMP DRY-RUN OK | 0.10.72 -> 0.10.73`
- 失败：`BUMP FAIL: ...`；未改远端，修好重跑。
- 真发会改：`VERSION`、`package.json`、`package-lock.json`、`game/src/main.js`、`game/sw.js`、`game/asset-packs.json`、`CHANGELOG.md`。

### 3) tag（会改 tag；`--push` 才推远端）

```bash
# 只验证参数；当前 HEAD 的 v0.10.72 已存在，所以会显示 exists
npm run release:tag -- --dry-run
```

- 预计：0.1s（远端检查另计）。
- 成功：`[release-tag] DRY-RUN：不创建、不推送`；真实 `--push` 成功会打印 `[release-tag] tag created: refs/tags/v0.10.73 -> <sha> (<full>)` 与 `[release-tag] pushed: origin + gitcode`。
- 失败：`RELEASE TAG FAIL: ...`；只创建本地 tag 未推时，`git tag -d v0.10.73` 后重来；已推则走 `release:rollback`。
- 注意：真实发版先由 `release:all` bump 到 0.10.73，再打 `v0.10.73`；不要在 0.10.72 上直接跑 `release:tag --push`。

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

- 预计：0.3s（空跑）。
- 成功：`MIRROR DRY-RUN | github main <sha> | workflow files 0 | auto yes`；真实成功 `MIRROR SYNC | github main <sha> | workflow files 0 | auto yes`。
- 失败：`MIRROR FAIL: ...`；先重跑；若已推错树，走 `release:rollback`。
- 当前干跑显示 GitHub main `ca9e672`（只推了 GitCode，镜像落后）；真发会生成无父 orphan 提交并强推，这是预期的远端写入。

### 6) postship（无 dry；只读线上，不推送）

```bash
# 参数已用 --help 验证
npm run release:postship -- --help

# 部署完成后正式跑
npm run release:postship -- --expect 0.10.73
```

- 预计：20–60s（999 个资源清单 + 两端 /VERSION；HF 慢时更久）。
- 成功：`POSTSHIP REAL | hf 0.10.73 | instabox 0.10.73 | match y | files <n> | bytes <n> | dead-channel removed y`
- 失败：`STALE/UNVERIFIED ...` 或 `manifest ... missing/size-mismatch`；没有 git rollback，先重新部署、等 TTL 或用 `--bust` 查回源。

## 三、发后必做：部署（不在 release:all 内）

`release:all` 最后一步 `mirror` 会把 GitHub main 换成无父 orphan，`deploy-instabox.sh` 的 `origin/main` 祖先检查会误报“还没推到 origin/main”。部署前先临时把本地 `origin/main` 指向 HEAD，结束后恢复：

```bash
OLD_ORIGIN_MAIN=$(git rev-parse origin/main)
trap 'git update-ref refs/remotes/origin/main "$OLD_ORIGIN_MAIN"' EXIT
git update-ref refs/remotes/origin/main HEAD

# Instabox
bash tools/deploy-instabox.sh
# 成功：DEPLOY PASS version=0.10.73 commit=<sha> sevenBr=<n> host=<url>

# HF（令牌从环境变量读，不落盘）
HF_TOKEN=<token> python3 scripts/deploy-hf.py
# 成功：部署完成 + 线上自查通过

npm run check:deploy-version -- --strict
# 成功：[three-end] PASS：三端版本一致，均为 0.10.73
```

> 只改本地 remote-tracking ref，不动远端分支；`trap` 退出时恢复旧值。不要用 `git push` 去“修”这个指针。

## 四、哪些动作真的写远端/改 tag

| 动作 | 本地文件 | 本地 tag | origin | gitcode | GitHub main | HF/Instabox |
|---|---|---|---|---|---|---|
| preflight | 否 | 否 | 否 | 否 | 否 | 否 |
| bump（真实） | 7 文件 | 否 | 否 | 否 | 否 | 否 |
| tag `--push` | 否 | 创建 | 推 tag | 推 tag | 否 | 否 |
| ship（真实） | 否 | 复用/创建 | 推 tag | 推 tag | 否 | 否 |
| mirror（真实） | 否 | 否 | 否 | 否 | **force push** | 否 |
| release:all（真实） | 7 文件 + 提交 | 创建 | 推 tag | 推 tag | **force push** | 否 |
| 部署 | 否 | 否 | 否 | 否 | 否 | **写文件** |
| postship | 否 | 否 | 否 | 否 | 否 | 否（只读） |

## 五、本次空跑证据

| 命令 | 结果 |
|---|---|
| `npm run release:all -- --dry-run 0.10.73` | `RELEASE DRYRUN \| steps 5/5 \| next 0.10.73 \| tag v0.10.73 \| actions 13 \| blocked 0`，exit 0 |
| `npm run release:preflight`（带 Chromium 路径） | `RELEASE PREFLIGHT OK`，exit 0 |
| `npm run release:bump -- 0.10.73 --dry-run` | `BUMP DRY-RUN OK`，exit 0 |
| `npm run release:tag -- --dry-run` | `DRY-RUN：不创建、不推送`，exit 0（当前 v0.10.72 已存在） |
| `npm run release:ship -- --dry-run --skip-preflight --no-history` | `SHIP DRY-RUN OK \| tag preview`，exit 0 |
| `npm run release:mirror -- --dry-run` | `MIRROR DRY-RUN`，exit 0（GitHub main `ca9e672` 未变） |
| `npm run release:postship -- --help` | 用法输出，exit 0 |
| `npm run release:verify -- --dry-run` | `SHIP VERIFY PREVIEW OK`，exit 0 |
| `bash tools/deploy-instabox.sh --dry-run` | 部署计划，首屏 7 请求 br=73932，exit 0（未连 Instabox） |
| `HF_TOKEN=... python3 scripts/deploy-hf.py --dry-run` | `local_files=1127 remote_files=1123`，将删 3 个旧文件，exit 0（未上传） |

## 六、失败时的第一反应

1. **preflight / bump 失败**：没有远端改动，修完重跑；不要把失败版本硬推。
2. **tag / ship 失败**：本地或远端可能已有 `v0.10.73`；执行 `release:all` 打印的 `release:rollback -- --to backup/pre-0.10.73`，不要手工重复推 tag。
3. **mirror 失败**：先重跑 `release:mirror`；若 GitHub main 已被推错，走 rollback 恢复基线。
4. **postship 失败**：不是 git 回滚问题；先看 `/VERSION`、TTL、manifest missing，重新部署或等缓存，再复跑。
