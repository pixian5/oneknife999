#!/usr/bin/env bash
# 0.10.49 收口后的一键部署脚本：只部署已提交、已推送的构建，不重新构建。
# 流程：远端 git 对齐 -> 复制 VERSION -> 远端重建全部 .js.gz 并自检
#       -> 上传 7 个首图 .br + 面板 .br -> 公网 /VERSION 与 7 个 .br 回读
#       -> 公网 gzip/哈希/版本断言。
# 用法：
#   bash tools/deploy-instabox.sh                 # 部署当前 HEAD
#   bash tools/deploy-instabox.sh <commit>        # 部署指定已推送 commit
#   bash tools/deploy-instabox.sh --dry-run       # 只打印本地计划与期望字节，不连远端
# 依赖：node、curl、base64、git、python3；远端命令通过 INSTABOX_RUN 指定的辅助脚本执行。
# 注意：INSTABOX_RUN 内含 API key，本脚本不保存任何密钥。
#
# 【已退役】自 0.10.89 起，用户要求一刀999只在腾讯云部署测试（43.142.248.245）。
# 本脚本默认拒绝执行，避免误把版本发到 Instabox；确需临时回退旧通道时显式设置
# ALLOW_INSTABOX_DEPLOY=1。新通道：bash tools/deploy-tencent.sh
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${ONEKNIFE_PUBLIC_HOST:-https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech}"
REMOTE_DIR="${ONEKNIFE_REMOTE_DIR:-/data/home/oneknife999}"
INSTABOX_RUN="${INSTABOX_RUN:-/home/user/instabox-run.js}"
SIDECARS="scripts/deploy-sidecars.py"
DRY_RUN=0

if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
  shift
fi

COMMIT="${1:-$(git rev-parse HEAD)}"
COMMIT="$(git rev-parse --verify "${COMMIT}^{commit}")"
VERSION="$(tr -d '\r\n' < VERSION)"

if [[ ! -x "$INSTABOX_RUN" && ! -f "$INSTABOX_RUN" ]]; then
  echo "错误：找不到 Instabox 辅助脚本 $INSTABOX_RUN；用 INSTABOX_RUN=... 指定" >&2
  exit 1
fi

if [[ "$DRY_RUN" != "1" ]]; then
  # 部署机拉的是源仓库 main；必须先确认 commit 真的在源分支上。
  # 旧实现检查本地 origin/main，release:ship:full 临时改 ref 会制造假阳性，故改为 fetch 源远端。
  SOURCE_REMOTE="${ONEKNIFE_SOURCE_REMOTE:-gitcode}"
  if ! git fetch --no-tags "$SOURCE_REMOTE" main; then
    echo "错误：无法从源远端 $SOURCE_REMOTE 拉取 main；检查远端与网络" >&2
    exit 1
  fi
  if ! git merge-base --is-ancestor "$COMMIT" FETCH_HEAD; then
    echo "错误：$COMMIT 还没有推到 $SOURCE_REMOTE/main，先 push 再部署" >&2
    exit 1
  fi
  if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    echo "错误：工作区有未提交的已跟踪改动，先提交再部署" >&2
    git status --short --untracked-files=no >&2
    exit 1
  fi
fi

# 【已退役】自 0.10.89 起只在腾讯云部署测试；源分支/工作区检查之后才拦截，
# 保证发布流水线的「未推送/脏工作区」守卫仍能先给出正确报错。
if [[ "$DRY_RUN" != "1" && "${ALLOW_INSTABOX_DEPLOY:-0}" != "1" ]]; then
  cat >&2 <<'WARN'
[deploy-instabox] 已停用：自 0.10.89 起只在腾讯云部署测试。
  新命令：bash tools/deploy-tencent.sh [--no-build] [--version X]
  如确需临时回退旧通道：ALLOW_INSTABOX_DEPLOY=1 bash tools/deploy-instabox.sh
WARN
  exit 3
fi

# 固定 7 个首屏请求；render-hud 与 panels 的 hash 每次构建都会变，按模式解析。
RENDER_HUD="$(find game/chunks -maxdepth 1 -name 'render-hud-*.js' ! -name 'render-hud-panels-*' -print -quit)"
PANEL="$(find game/chunks -maxdepth 1 -name 'render-hud-panels*.js' -print -quit)"
WARRIOR="$(find game/chunks -maxdepth 1 -name 'warrior-*.js' -print -quit)"
MONSTER="$(find game/chunks -maxdepth 1 -name 'monster-data-*.js' -print -quit)"
SEVEN=(
  "game/main.js"
  "game/vendor.js"
  "game/chunks/start-map.js"
  "$WARRIOR"
  "game/chunks/render.js"
  "$MONSTER"
  "$RENDER_HUD"
)
for f in "${SEVEN[@]}" "$PANEL"; do
  if [[ -z "$f" || ! -f "$f" || ! -f "$f.br" ]]; then
    echo "错误：构建产物缺失：${f:-<空>} 或 ${f:-<空>}.br；先跑 npm run build" >&2
    exit 1
  fi
done
if [[ ! -f "$SIDECARS" ]]; then
  echo "错误：缺少共享侧车脚本 $SIDECARS" >&2
  exit 1
fi

EXPECTED_BYTES=0
for f in "${SEVEN[@]}"; do
  EXPECTED_BYTES=$((EXPECTED_BYTES + $(stat -c%s "$f.br")))
done

echo "== 部署计划 =="
echo "commit=$COMMIT version=$VERSION host=$HOST remote=$REMOTE_DIR"
echo "首屏 7 请求期望 br=$EXPECTED_BYTES"
for f in "${SEVEN[@]}"; do printf '  %-40s %8sB\n' "${f#game/}.br" "$(stat -c%s "$f.br")"; done
printf '  %-40s %8sB\n' "${PANEL#game/}.br" "$(stat -c%s "$PANEL.br")"

if [[ "$DRY_RUN" == "1" ]]; then
  echo "DRY-RUN：未连接 Instabox、未上传、未回读。"
  exit 0
fi

# 冷却中直接失败并打印 409 正文，避免把旧版本当成部署成功。
if ! PUBLIC_VERSION="$(curl -fsS --max-time 20 "$HOST/VERSION" 2>/dev/null)"; then
  echo "错误：$HOST/VERSION 不可读，Instabox 可能仍在冷却：" >&2
  curl -sS --max-time 10 "$HOST/VERSION" >&2 || true
  echo >&2
  exit 1
fi
echo "部署前公网 VERSION=$PUBLIC_VERSION"

remote() {
  local cmd="$1" out
  if ! out="$(node "$INSTABOX_RUN" "$cmd" 2>&1)"; then
    printf '%s\n' "$out" >&2
    return 1
  fi
  printf '%s\n' "$out" | tail -n 4
  if [[ "$out" != *"EXIT:0"* ]]; then
    echo "错误：远端命令失败：$cmd" >&2
    return 1
  fi
}

# 需要完整断言输出时用它；上传小文件仍用 remote() 的 tail -4。
remote_full() {
  local cmd="$1" out
  if ! out="$(node "$INSTABOX_RUN" "$cmd" 2>&1)"; then
    printf '%s\n' "$out" >&2
    return 1
  fi
  printf '%s\n' "$out"
  if [[ "$out" != *"EXIT:0"* ]]; then
    echo "错误：远端命令失败：$cmd" >&2
    return 1
  fi
}

echo "== 1/5 远端对齐 commit 与 VERSION =="
remote "cd '$REMOTE_DIR' && git fetch origin main && git reset --hard '$COMMIT' && cp VERSION game/VERSION && test \"\$(cat game/VERSION)\" = '$VERSION' && printf 'remote HEAD=%s VERSION=%s\\n' \"\$(git rev-parse --short HEAD)\" \"\$(cat game/VERSION)\""

echo "== 2/5 远端重建 .js.gz 并自检 =="
remote_full "cd '$REMOTE_DIR' && python3 '$SIDECARS' sync --root '$REMOTE_DIR/game' && python3 '$SIDECARS' check --root '$REMOTE_DIR/game'"

echo "== 3/5 上传 8 个 .br 侧车 =="
for f in "${SEVEN[@]}" "$PANEL"; do
  rel="${f#game/}"
  b64="$(base64 "$f.br" | tr -d '\n')"
  remote "mkdir -p '$REMOTE_DIR/game/$(dirname "$rel")' && printf '%s' '$b64' | base64 -d > '$REMOTE_DIR/game/$rel.br' && test \"\$(stat -c%s '$REMOTE_DIR/game/$rel.br')\" = '$(stat -c%s "$f.br")' && printf 'uploaded %s %sB\\n' '$rel.br' \"\$(stat -c%s '$REMOTE_DIR/game/$rel.br')\""
done
echo "== 4/5 公网回读 VERSION 与 7 请求字节 =="
PUBLIC_VERSION="$(curl -fsS --max-time 30 "$HOST/VERSION" | tr -d '\r\n')"
if [[ "$PUBLIC_VERSION" != "$VERSION" ]]; then
  echo "错误：公网 VERSION=$PUBLIC_VERSION，期望 $VERSION" >&2
  exit 1
fi

ACTUAL_BYTES=0
for f in "${SEVEN[@]}"; do
  rel="${f#game/}"
  size="$(curl -fsS --max-time 60 -o /dev/null -w '%{size_download}' "$HOST/$rel.br")"
  printf '  %-40s %8sB\n' "$rel.br" "$size"
  ACTUAL_BYTES=$((ACTUAL_BYTES + size))
done
if [[ "$ACTUAL_BYTES" != "$EXPECTED_BYTES" ]]; then
  echo "错误：公网 7 请求 br=$ACTUAL_BYTES，期望 $EXPECTED_BYTES" >&2
  exit 1
fi

echo "== 5/5 公网 gzip/哈希/版本断言 =="
python3 "$SIDECARS" http-check --base-url "$HOST" --root game --version "$VERSION" --all --require-gzip --retries 2 --retry-delay 2

echo "DEPLOY PASS version=$VERSION commit=$COMMIT sevenBr=$ACTUAL_BYTES host=$HOST"
