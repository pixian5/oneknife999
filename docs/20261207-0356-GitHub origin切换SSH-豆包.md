# GitHub origin 切换 SSH（2026-12-07 03:56）

## 一句话

把本地 `origin` 从 HTTPS + PAT 改为 SSH，绕开 PAT 缺少 `workflow` scope 导致的 tag 推送失败；GitCode 仍保持 HTTPS，不改远端内容。

## 背景

- 0.10.73 真发时，GitHub tag 推送报 `refusing to allow a Personal Access Token to create or update workflow .github/workflows/ci.yml`，根因是 HTTPS PAT 缺 `workflow` scope。
- 当时用已注册的 SSH key 手动补推 `v0.10.73`，但 `origin` 仍是 HTTPS，下一次真发还会卡在同一处。
- 本机 `~/.ssh/id_ed25519` 已被 GitHub 接受，`ssh -o BatchMode=yes git ls-remote git@github.com:pixian5/oneknife999.git refs/heads/main` 可直连。

## 改动

```bash
git remote set-url origin git@github.com:pixian5/oneknife999.git
```

- `origin`：`git@github.com:pixian5/oneknife999.git`（fetch/push 均 SSH）。
- `gitcode`：保持 `https://gitcode.com/laotongtian/oneknife999.git`，未动。
- 只改本地 `.git/config`，不涉及仓库文件、版本号或线上部署。

## 验证

- `git remote -v`：`origin` 的 fetch/push 均为 SSH。
- `GIT_SSH_COMMAND='ssh -o BatchMode=yes' git ls-remote origin refs/heads/main`：返回 `98f8725...`，exit 0。
- `node tools/release-mirror.mjs`：切换后仍能通过 SSH 强推 GitHub orphan 镜像，并回读校验，输出 `MIRROR SYNC`。
- 未创建测试 tag，避免在 GitHub 留下无用 ref；下一次真发的 tag 推送即为实链路验证。

## 边界

- `VERSION` 仍为 **0.10.73**；不改游戏源码、不重发、不部署。
- GitHub 仍是只读 orphan 镜像，继续剔除 `.github/workflows`；GitCode 仍是主仓。
- PAT 本身未改权限；只是本地不再用 PAT 推 GitHub。若未来换机器、SSH key 未注册，仍需重新配置。
