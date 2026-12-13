# SHIP CARD 0.10.73：只走 Instabox 的真发卡

> 目标：把 0.10.72 发到 0.10.73，只走 Instabox，不使用、不读取 `HF_TOKEN`。**执行状态：2026-12-07 01:15–01:28 已执行 `--go --channel instabox`，`v0.10.73` 已创建并部署，公网 `/VERSION=0.10.73`，`release:watch` 第 1 次 PASS。** 异常见 [0.10.73 真发与值守](20261207-0128-0.10.73真发与值守-豆包.md)。

## 一、一口气命令

```bash
cd /home/user/repo-local

# 前置自检（全部通过再发）
git status --porcelain                 # 必须为空
cat VERSION                            # 期望 0.10.72
git tag -l v0.10.73                    # 必须为空
git ls-remote --tags origin refs/tags/v0.10.73   # 必须为空
git ls-remote --tags gitcode refs/tags/v0.10.73  # 必须为空
test -f /home/user/instabox-run.js     # Instabox helper 存在
npm run release:preflight:creds -- --channel instabox
# 期望末行：SHIP CREDS | checks 4 | missing 0 | names -

npm run release:ship:full -- 0.10.73 --dry --channel instabox
# 期望末行：DRY PASS | steps 6 | channel instabox | needs-hf n | push-count 0

# 真发（唯一需要执行的一条）
ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium \
  npm run release:ship:full -- 0.10.73 --go --channel instabox
```

成功末行应类似：

```text
[ship-full] ALL OK | 0.10.72 -> 0.10.73 | steps 6 | channel instabox | guard 7/7 | needs-hf n | next npm run release:postship -- --expect 0.10.73 --channel instabox
```

`--channel instabox` 的六步是：creds → guard → release:all → mirror → deploy-instabox → postship-instabox。第 6 步包含 `release:all -- --abort` 清理 state。不要额外加 `--dry`，也不要把 `--channel instabox` 去掉。

## 二、真跑会动到什么

| 目标                                                  | 动作                                                                                           | 可核对                                                   |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| GitCode `main`                                        | `release:all` 的 commit 推送                                                                   | `git ls-remote gitcode refs/heads/main` 等于本地 HEAD    |
| GitCode `refs/tags/v0.10.73`                          | `release:all` 的 ship 推标签                                                                   | `git ls-remote --tags gitcode refs/tags/v0.10.73` 非空   |
| GitHub `refs/heads/main`                              | `release:mirror` 生成 orphan 并 **force push**                                                 | `git ls-remote origin refs/heads/main` 变为新 orphan sha |
| GitHub `refs/tags/v0.10.73`                           | `release:all` 的 ship 推标签                                                                   | `git ls-remote --tags origin refs/tags/v0.10.73` 非空    |
| Instabox 远端 `/data/home/oneknife999`                | `git fetch origin main`、`git reset --hard <0.10.73 commit>`、写 `game/VERSION`、重建 `.js.gz` | `DEPLOY PASS version=0.10.73 commit=<sha> sevenBr=<n>`   |
| Instabox 远端 `game/`                                 | 上传 8 个首屏 `.br`（7 个首屏 + panels）                                                       | 脚本逐个回读字节并校验                                   |
| Instabox 公网 `/VERSION`                              | 部署后回读                                                                                     | 必须等于 `0.10.73`                                       |
| 本地 `refs/remotes/origin/main`                       | 部署期间临时指向 HEAD，`finally`/信号恢复旧 sha                                                | 部署结束应恢复原值；不删除、不 push 该 ref               |
| 本地 `release/.all-state.json`                        | `release:all --stop-after history` 留下，成功后 `--abort` 删除                                 | 成功末行后文件应不存在                                   |
| 本地 7 个 bump 文件 / release commit / `v0.10.73` tag | `release:all` 写入                                                                             | `VERSION`、`package.json`、`game/src/main.js` 等一致     |
| HF                                                    | 不碰                                                                                           | 无 `deploy-hf.py`、无 `HF_TOKEN`、无 HF 三端检查         |

`release:all` 的 preflight/verify 会继承 `ONEKNIFE_CHANNEL=instabox`，所以 `check:deploy-version` 只读 Instabox；直接手工跑 `release:all` 不带这个环境变量时仍会读 HF 首页。

## 三、发完 60 秒内验收

Instabox 返回 `no-store`，`DEPLOY PASS` 后不需要等 CDN TTL。**优先用一条命令值守：`npm run release:watch`（每 10s 一次、最多 30 次，命中 `0.10.73` 即 PASS 退出；连续 3 次失败只打印回滚命令与人工检查点，不自动回滚）。** 下面是等价的 6 次手工轮询，作为备用：

```bash
BASE='https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech'
V=''
for i in $(seq 1 6); do
  V="$(curl -fsS "$BASE/VERSION" || true)"
  [ "$V" = '0.10.73' ] && break
  sleep 10
done
printf 'Instabox /VERSION = %s\n' "$V"
# 期望：Instabox /VERSION = 0.10.73
```

然后再跑一次单通道 postship，确认版本和资源清单同时成立：

```bash
npm run release:postship -- --expect 0.10.73 --channel instabox
# 期望：POSTSHIP REAL | hf skipped | instabox 0.10.73 | match y | files <n> | bytes <n> | dead-channel removed y
```

只看 `/VERSION` 不够：`postship` 的 `match y` 才表示版本、清单、字节都对。若 `/VERSION` 已是 0.10.73 但 `match n`，看 `manifest ... missing/size-mismatch`，重新部署，不要改 tag。

## 四、回滚

先说边界：**`release:rollback` 只回 Git/tag/镜像，不会改 Instabox 已经上传的文件。** 只跑它然后看 `/VERSION` 仍是 0.10.73，是正常的，不是回滚成功。

下面是完整回滚（GitCode/GitHub main + tag + Instabox 站点），整块粘贴为一步。前提：本次真发创建的 `backup/pre-0.10.73` 回滚点还在；旧 commit 会随 main 强制推送一并带回远端。

```bash
cd /home/user/repo-local
set -euo pipefail

npm run release:rollback -- --to backup/pre-0.10.73 --keep-point
git checkout -q -B main backup/pre-0.10.73

# 源码 main 也回到 0.10.72；随后 Instabox 才能 fetch 到旧 commit
git push --no-verify --force origin main:refs/heads/main
git push --no-verify --force gitcode main:refs/heads/main

npm ci
npm run build
test -z "$(git status --porcelain --untracked-files=no)" || {
  echo 'build 后有已跟踪改动，停止回滚'; exit 1;
}

git update-ref refs/remotes/origin/main HEAD
INSTABOX_RUN=/home/user/instabox-run.js bash tools/deploy-instabox.sh HEAD
```

- **生效时间**：Git/tag/main 回滚约 5–15 秒；整块（含重新 build 与 Instabox 上传）约 2–4 分钟。`DEPLOY PASS version=0.10.72` 后公网立即生效，no-store，无 CDN 等待。
- **回滚后验收**：
  ```bash
  curl -fsS 'https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech/VERSION'
  # 期望：0.10.72
  npm run release:postship -- --expect 0.10.72 --channel instabox
  # 期望：POSTSHIP REAL | hf skipped | instabox 0.10.72 | match y | ...
  git ls-remote --tags origin refs/tags/v0.10.73   # 空
  git ls-remote --tags gitcode refs/tags/v0.10.73  # 空
  ```
- **不要**把“tag 已回滚”当成“站点已回滚”；两者分别验：tag 看 `ls-remote`，站点看 `/VERSION` + `postship`。

## 五、失败时先看哪一行

| 失败点            | 第一反应                                                                |
| ----------------- | ----------------------------------------------------------------------- |
| creds             | 只修 Instabox/PUSH；不要去找 HF_TOKEN                                   |
| guard             | 工作区、tag、双远端、state 四项按提示修；不产生发版动作                 |
| release:all       | 看它打印的 `release:rollback -- --to backup/pre-0.10.73`；state 保留    |
| mirror            | 可重跑 `release:mirror`；推错树才回滚 GitHub main                       |
| deploy-instabox   | `origin/main` 应已恢复；修环境后重跑部署，不要手删 ref                  |
| postship-instabox | 看 `/VERSION`、manifest missing、TTL；重新部署或 `--bust`，不要回滚 git |
