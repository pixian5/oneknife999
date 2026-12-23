# SHIP GLUE：一键发版胶水（release:ship:full）

> 目标：把 `release:all` 之后的 mirror、Instabox、HF、postship 焊成一条命令；默认只空跑，真跑必须 `--go`。
> 0.10.77 已按此流程真发；下一版示例用 `0.10.78`，实际执行时替换成目标版本。

## 用法

```bash
# 默认 dry：只打印六步，不执行任何发布/部署命令
npm run release:ship:full -- 0.10.78 --dry

# 真发：显式 --go
npm run release:ship:full -- 0.10.78 --go

# 只走 Instabox：不读取、不要求 HF_TOKEN，也不部署/检查 HF
npm run release:ship:full -- 0.10.78 --dry --channel instabox
npm run release:ship:full -- 0.10.78 --go --channel instabox
```

全链路真发前置：工作区干净、`VERSION` 与 `package.json` 一致、当前版本 tag 是 HEAD 祖先、目标 tag 本地与双远端都不存在、没有未完成 state、`HF_TOKEN` 已设置、Instabox 辅助脚本存在。Instabox 单通道不需要 `HF_TOKEN`，但仍需要 Instabox helper 与 GitHub/GitCode push 凭证。

## Instabox 单通道（6 步）

`--channel instabox` 把 `HF_TOKEN`、HF 静态仓库、`deploy-hf.py`、`check:deploy-version --strict` 全部移出链路；`release:postship` 只查 Instabox 的 `/VERSION` 与资源清单。

| #   | 步骤              | 真跑命令                                                                                                   |
| --- | ----------------- | ---------------------------------------------------------------------------------------------------------- |
| 1   | creds             | `npm run release:preflight:creds -- --channel instabox`（HF 两项显示“跳过”；只查 Instabox/PUSH）           |
| 2   | guard             | 工作区/tag/双远端探针；不检查 `HF_TOKEN`                                                                   |
| 3   | release:all       | `npm run release:all -- 0.10.78 --stop-after push`                                                         |
| 4   | mirror            | `npm run release:mirror`                                                                                   |
| 5   | deploy Instabox   | `bash tools/deploy-instabox.sh`（脚本内部 fetch `gitcode/main` 校验）                                      |
| 6   | postship Instabox | `npm run release:postship -- --expect 0.10.78 --channel instabox`；成功后 `npm run release:all -- --abort` |

真跑会动到：GitCode `main` 与 `v0.10.78` tag、GitHub orphan `main`（mirror 强推）与 `v0.10.78` tag、Instabox 远端 `/data/home/oneknife999/game` 与 `/VERSION`、`release/.all-state.json`。**不碰** HF 仓库、HF 静态站与 `scripts/deploy-hf.py`。

`release:ship:full` 在单通道下会向子进程注入 `ONEKNIFE_CHANNEL=instabox`；`release:all` 的 preflight 与 verify 调用的 `check:deploy-version` 因此只读 Instabox，不再读 HF 首页。直接手工跑 `release:all` 不会自动跳过 HF。

## 第 0 步 + 六步

| #   | 步骤            | 真跑命令                                                                                   | 关键点                                                                            |
| --- | --------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| 0   | creds           | `npm run release:preflight:creds`                                                          | 4 项外部凭证一次查全；缺项直接拒跑，不进入发版                                    |
| 1   | guard           | 读 git/文件                                                                                | 7 项闸；不合格直接 `GUARD FAIL`，不碰任何产物                                     |
| 2   | release:all     | `npm run release:all -- 0.10.78 --stop-after push`                                         | bump/build/preflight/commit/ship/verify/history/push；**停在 push 后、mirror 前** |
| 3   | mirror          | `npm run release:mirror`                                                                   | 生成 orphan 并强推 GitHub main；workflow 文件必须 0                               |
| 4   | deploy Instabox | `bash tools/deploy-instabox.sh`                                                            | 脚本先 `git fetch gitcode main`，确认 HEAD 已在源分支                             |
| 5   | deploy HF       | `python3 scripts/deploy-hf.py`                                                             | 需要 `HF_TOKEN`；删旧文件、上传、线上自查                                         |
| 6   | postship        | `npm run release:postship -- --expect 0.10.78`；`npm run check:deploy-version -- --strict` | 线上版本/清单/三端严格相等；成功后 `release:all -- --abort` 清 state              |

`--go` 会先跑第 0 步 `release:preflight:creds`，4 项缺项一次列全；通过后才进入 guard。`release:all` 用 `--stop-after push` 会在 `release/.all-state.json` 留下断点；整条链成功后由第 6 步清理，失败则保留，便于 `release:all --resume` 或人工诊断。

## `--dry` 行为

```text
[ship-full] MODE dry | channel all | current 0.10.77 | target 0.10.78 | guard 7 planned
[ship-full] 0/6 creds | would run npm run release:preflight:creds（仅 --go 执行）
[ship-full] 1/6 guard | 静态检查：VERSION/package、state、脚本与环境；工作区/tag/远端探针留到 --go
[ship-full] 2/6 release:all | would run npm run release:all -- 0.10.78 --stop-after push
[ship-full] 3/6 mirror | would run npm run release:mirror
[ship-full] 4/6 deploy-instabox | would run bash tools/deploy-instabox.sh（部署脚本内部 fetch gitcode/main 校验）
[ship-full] 5/6 deploy-hf | would run python3 scripts/deploy-hf.py（需要 HF_TOKEN）
[ship-full] 6/6 postship | would run npm run release:postship -- --expect 0.10.78；npm run check:deploy-version -- --strict；npm run release:all -- --abort
[ship-full] chromium=/usr/local/bin/chromium | instabox=/home/user/instabox-run.js
[ship-full] DRY PASS | steps 6 | guard 7 planned | push-count 0
```

dry 不 spawn 任何子进程；只读 VERSION/package、脚本存在性与 state 文件。工作区、tag、远端 tag、HF_TOKEN 等动态闸只在 `--go` 执行。

Instabox 单通道 dry 的末行是：

```text
[ship-full] DRY PASS | steps 6 | channel instabox | needs-hf n | push-count 0
```

## 0.10.77 实发耗时

| 步骤                   |               耗时 |
| ---------------------- | -----------------: |
| creds                  | 约 20s（4 项并发） |
| guard                  |               < 1s |
| release:all（到 push） |              87.0s |
| mirror                 |              33.4s |
| deploy Instabox        |              94.8s |
| deploy HF              |             106.7s |
| postship               |               6.0s |
| strict                 |               5.1s |

`release:all` 内部 preflight 32.9s，pre-push 命中工具链缓存，未重复跑 E2E。

## 安全闸

- 未提交的已跟踪改动、未跟踪文件、`VERSION` 与 `package.json` 不一致、当前 tag 缺失/不是 HEAD 祖先、目标 tag 已存在（本地或 origin/gitcode）、存在未完成 state，任一都拒跑。
- 目标版本必须大于当前 `VERSION`；不提供目标版本直接报用法。
- `release:all` 的 `push` 步骤会在 `history` 后把 HEAD 推到 `gitcode/main`，并用 `ls-remote` 回读校验；`deploy-instabox.sh` 再 `fetch gitcode main` 检查祖先，杜绝本地 ref 假阳性。
- E2E 缓存只减少本地重复等待；GitCode `Release E2E` 仍每次 push 全跑，不能用 `--no-verify` 绕过。

## 失败退路

| 失败点      | 处理                                                                                                                                                                                                                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| guard       | 按列出的原因修；不产生任何发版动作                                                                                                                                                                                                                                   |
| release:all | 先跑 `release:rollback -- --to backup/pre-0.10.78 --dry-run --record` 预览并记录计划指纹；确认后用 `--expect last` 执行；state 保留。真实回滚要求工作区干净；若 HEAD 已是文档/工具提交，会自动生成 `chore: 记录回滚 v<版本>` 收尾提交，标准发版提交仍 reset 到回滚点 |
| mirror      | 可重跑 `release:mirror`；若树推错，用 rollback 恢复 GitHub main                                                                                                                                                                                                      |
| Instabox    | 修环境后重跑部署；脚本会在联网前校验 `gitcode/main`，不再依赖本地 ref                                                                                                                                                                                                |
| HF          | 修 token/网络后重跑 `deploy-hf.py`；已上传文件按清单续传                                                                                                                                                                                                             |
| postship    | 看 `STALE/UNVERIFIED` 或 manifest missing；重新部署/等 TTL，不走 git rollback                                                                                                                                                                                        |
