# HF_TOKEN Runbook：从创建到发版可用

> 只写本地，不进 git、不进聊天。目标：`npm run release:preflight:creds` 的 `HF_TOKEN` 从“缺”变“有”，再让 `release:ship:full --go` 通过第 0 步。

## 1. 在 Hugging Face 创建 write token

1. 浏览器打开 `https://huggingface.co/login`，登录账号 `xbzsb`（Space `xbzsb/oneknife999` 的 owner）。
2. 右上角头像 → **Settings** → 左侧 **Access Tokens**。
3. 点 **Create new token**（旧界面叫 **New token**）。
4. 名称填 `oneknife999-release-202612`；权限选 **Write**（不是 Read；需要能写 Space 文件）。
5. 点 **Create token**，立即复制 `hf_...`。页面只完整显示一次，关掉后只能重建。

## 2. 配到本项目实际读取的变量

代码只认环境变量 `HF_TOKEN`，没有自动读取 `.env`：

- `scripts/deploy-hf.py:74`：`token = os.environ.get("HF_TOKEN")`
- `tools/release-preflight-creds.mjs`：`process.env.HF_TOKEN`
- `tools/release-ship-full.mjs` 第 0 步：调用上面的体检脚本

**最优解：本地环境变量，私密文件放仓库外。** 这样不依赖 `.env`，也不会被 zip/复制仓库带走：

```bash
mkdir -p ~/.config/oneknife999
umask 077
read -rsp "HF_TOKEN: " HF_TOKEN; echo
printf 'HF_TOKEN=%s\n' "$HF_TOKEN" > ~/.config/oneknife999/hf.env
chmod 600 ~/.config/oneknife999/hf.env
unset HF_TOKEN

# 每次发版终端加载
set -a; . ~/.config/oneknife999/hf.env; set +a
```

- 不选 `.env`：虽然 `.gitignore` 已忽略，但文件在仓库内，打包/误拷风险更高。
- 不选 CI secret：本仓库没有 HF 部署 workflow；HF 部署是发版人本地执行，CI secret 传不到这台终端。
- 不要把 token 写进 `~/.bashrc`/`~/.zshrc` 明文；用上面的 600 权限文件按需 source。

## 3. 验证：跑通即为“有”

```bash
set -a; . ~/.config/oneknife999/hf.env; set +a
npm run release:preflight:creds
```

成功时应看到（`len`/前 4 位可不同）：

```text
[creds] 1/4 HF_TOKEN: 有 | 缺口 - | 已设置（len 37 / 前4 hf_x） | 配：无需
...
SHIP CREDS | checks 4 | missing 0 | names -
```

当前缺 token 的反例（原样）：

```text
[creds] 1/4 HF_TOKEN: 缺 | 缺口 HF_TOKEN | 未设置 | 配：export HF_TOKEN=hf_xxx（Hugging Face Space 写权限）
SHIP CREDS | checks 4 | missing 1 | names HF_TOKEN
```

真实部署脚本的报错原文：

```text
错误：未设置 HF_TOKEN 环境变量
```

只验证 token 存在还不够；完整发版前仍要 4 项全过（HF 仓库、Instabox、双远端 push）。

## 4. 安全：不进 git、不进聊天

- `.gitignore` 已覆盖 `.env`、`.env.*`、`*.secret`；`git check-ignore -v .env` 返回 `.gitignore:5:.env`，`git check-ignore -v .env.local` 返回 `.gitignore:6:.env.*`。
- 已扫描跟踪文件：`git grep -l -E 'hf_[A-Za-z0-9]{20,}'` 无命中；`.env` 未被跟踪（`git ls-files --error-unmatch .env` 报 pathspec 不存在）。
- token 只出现在 `~/.config/oneknife999/hf.env`（600）和当前 shell 环境；不要贴到对话、issue、commit、截图。
- 怀疑泄露：立即到 `https://huggingface.co/settings/tokens` 删除/轮换，再更新本地文件。
- 体检脚本只显示长度/前 4 位，不打印完整 token；push 检查只打印 `origin OK / gitcode OK`。

## 5. 和 `release:ship:full` 的关系

`release:ship:full --go` 的第 0 步先跑 `release:preflight:creds`；HF_TOKEN 缺失时会在第 0 步拒跑，并打印：

```text
[ship-full] 0/6 creds FAIL | 缺项见上；拒绝进入发版
[ship-full] HF_TOKEN 配置步骤：docs/hf-token-runbook.md
```

`--dry` 只打印 `0/6 creds | would run ...`，不会读取 token、不会联网检查；正式 `--go` 才执行 4 项体检。配好 token 后仍必须先过工作区/tag 闸，才会进入 `release:all`。
