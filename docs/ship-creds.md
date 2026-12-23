# SHIP CREDS：发版前外部凭证体检

> 目标：把“缺 HF_TOKEN/缺推送权限”从发版最后一步提前到开始前 30 秒。4 项一次查全，缺几项列几项；绝不打印密钥值（HF token 只显示长度/前 4 位）。

## 用法

```bash
npm run release:preflight:creds
```

- 全齐：exit 0。
- 任一缺失：exit 1，仍打印全部 4 行，不会只报第一个。
- 已挂进 `release:ship:full` 第 0 步：`--go` 时先跑；缺项直接拒跑，不进入 `release:all`。
- `release:ship:full --dry` 只打印 `0/6 creds | would run ...`，不执行本检查。

## 4 项检查

| #   | 检查                    | 做法                                                                       | 缺口名                            | 怎么配                                               |
| --- | ----------------------- | -------------------------------------------------------------------------- | --------------------------------- | ---------------------------------------------------- |
| 1   | HF_TOKEN                | 只读环境变量；显示长度/前 4 位                                             | `HF_TOKEN`                        | `export HF_TOKEN=hf_xxx`（Space 写权限）             |
| 2   | HF 仓库读               | GET `xbzsb-oneknife999.static.hf.space/VERSION`，要求 200 + 版本号         | `HF_REPO`                         | 确认 Space `xbzsb/oneknife999` 可访问或检查网络      |
| 3   | Instabox 凭证           | 通过 `INSTABOX_RUN` 执行无害 `printf CREDS_OK`，要求 `EXIT:0`              | `INSTABOX_CREDS` / `INSTABOX_RUN` | 设置 `INSTABOX_RUN`、恢复 helper API key、等冷却结束 |
| 4   | GitHub/GitCode 推送令牌 | 两远端各跑一次 `git push --dry-run --no-verify` 到临时 ref；**不创建 ref** | `GITHUB_PUSH` / `GITCODE_PUSH`    | 更新对应 remote 的 token，确保有 push 权限           |

## 当前环境实跑（2026-12-07）

```text
[creds] 1/4 HF_TOKEN: 有 | 缺口 - | 已设置（len 37 / 前4 hf_w） | 配：无需
[creds] 2/4 HF_REPO: 有 | 缺口 - | HTTP 200 / VERSION 0.10.76 | 配：无需
[creds] 3/4 INSTABOX: 有 | 缺口 - | helper + 远端 EXIT:0 | 配：无需
[creds] 4/4 PUSH: 有 | 缺口 - | origin OK / gitcode OK（dry-run，不建 ref） | 配：无需
SHIP CREDS | checks 4 | missing 0 | names -
```

结论：**4 项全通**；`release:ship:full --go` 通过第 0 步，可进入 guard 与 release:all。密钥只显示长度/前 4 位，不落盘。

## 安全边界

- 不打印 `HF_TOKEN`、GitHub PAT、GitCode token、Instabox API key；HF token 只显示 `len` 与前 4 位。
- Push 检查使用 `--dry-run`，验证认证与权限但不更新远端；临时 ref 不创建，已用 `git ls-remote` 复核为空。
- HF 检查只 GET 静态 `/VERSION`，不写仓库。
- Instabox 只执行 `printf CREDS_OK`，不改远端文件；若箱子冷却则判缺，不阻塞本地其他检查。
- 所有 4 项并发执行，最坏约 25s；缺项不早退，保证一次列全。

本次只做只读体检，未改版本号、未打 tag；当前 VERSION 为 0.10.76。
