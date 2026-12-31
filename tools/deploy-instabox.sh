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
# 【主通道】2026-12-09 起恢复 Instabox 为主部署通道（用户确认：测试阶段以 Instabox 为主，
# 首屏 1.3s、免费箱冷却、无玩家存档都不是当前阶段的问题）。
# 腾讯云 tools/deploy-tencent.sh 降为备用/异地对照。
# 历史：0.10.89–0.11.7 期间曾退役、只在腾讯云部署，旧脚本默认 exit 3 需 ALLOW_INSTABOX_DEPLOY=1。
set -euo pipefail
cd "$(dirname "$0")/.."

# 0.11.215：磁盘打满时线上 smoke 会静默退出（chromium 起不来且不报错），部署前先拦一道。
AVAIL_KB="$(df -Pk /tmp | awk 'NR==2{print $4}')"
if [ "${AVAIL_KB:-0}" -lt 524288 ]; then
  echo "DEPLOY FAIL 磁盘余量不足：/tmp 可用 ${AVAIL_KB}KB < 512MB，先清理临时目录"
  exit 1
fi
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

# 主通道守卫：源分支/工作区检查之后即可部署，不再需要显式放行变量。
# 需要临时改用腾讯云时执行 bash tools/deploy-tencent.sh。

# 首屏请求集合的唯一来源是 tools/boot-request-set.mjs（0.11.131 修正）：
# 旧实现硬编码 find 'warrior-*.js' 等 glob，菜单先行改造后 warrior 已改名 class-warrior.js，
# 于是 find 返回空串、脚本在“构建产物缺失”处直接退出，66 个版本因此积压无法部署。
# 现在直接调用 boot-request-set 解析，缺文件/重复匹配/数量不对都会按同一口径报错。
mapfile -t SEVEN_REL < <(node --input-type=module -e "
import { resolveBootRequestFiles } from './tools/boot-request-set.mjs';
for (const f of resolveBootRequestFiles('game')) console.log(f.file.replace(/\.br$/, ''));
")
PANEL="$(find game/chunks -maxdepth 1 -name 'render-hud-panels*.js' -print -quit)"
SEVEN=()
for rel in "${SEVEN_REL[@]}"; do
  [[ -n "$rel" ]] || continue
  SEVEN+=("game/$rel")
done
COUNT="${#SEVEN[@]}"
if [[ "$COUNT" -lt 1 ]]; then
  echo "错误：boot-request-set 解析出 0 个首屏文件" >&2
  exit 1
fi
for f in "${SEVEN[@]}" "$PANEL"; do
  if [[ -z "$f" || ! -f "$f" || ! -f "$f.br" ]]; then
    echo "错误：构建产物缺失：${f:-<空>} 或 ${f:-<空>}.br；先跑 npm run build" >&2
    exit 1
  fi
done

# 0.11.501：发布门禁 —— 键盘可达性严格档 + 与上一版归档 diff（消失站/新增漏站即中止）。
# 与腾讯云通道同一道闸：两条通道发的是同一份产物，门禁不能只有一条通道有。
if [[ "${SKIP_FOCUS_GATE:-0}" != "1" ]]; then
  # 0.11.505：收据命中就复用（腾讯云通道通常已跑过一次同一份产物）
  if bash tools/focus-gate-check.sh; then
    echo "[gate] 复用门禁结果：产物与视口都与收据一致"
    GATE_MODE="reuse"
  elif bash tools/focus-dump-release.sh; then
    echo "[gate] 通过：没有消失站/新增漏站"
    GATE_MODE="run"
  else
    gate_rc=$?
    echo "错误：键盘可达性门禁未通过（退出码 ${gate_rc}）；确认是设计变化后用 SKIP_FOCUS_GATE=1 显式跳过" >&2
    exit 1
  fi
else
  echo "[gate] 已按 SKIP_FOCUS_GATE=1 跳过"
fi

# 0.11.511：门禁收据摘要写进 DEPLOY PASS 行（与腾讯云通道同一口径）：
# `gate=reuse|run sha=<12位> views=<档数> baselines=<旧→新>`；跳过时只有 `gate=skip`。
GATE_FIELDS="gate=skip"
if [[ "${GATE_MODE:-skip}" != "skip" ]]; then
  GATE_FIELDS="gate=$GATE_MODE $(bash tools/focus-gate-check.sh --summary)"
fi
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
echo "首屏 $COUNT 请求期望 br=$EXPECTED_BYTES"
for f in "${SEVEN[@]}"; do printf '  %-40s %8sB\n' "${f#game/}.br" "$(stat -c%s "$f.br")"; done
printf '  %-40s %8sB\n' "${PANEL#game/}.br" "$(stat -c%s "$PANEL.br")"

if [[ "$DRY_RUN" == "1" ]]; then
  echo "DRY-RUN：未连接 Instabox、未上传、未回读。"
  exit 0
fi

# 免费箱冷却/节流时的探活与重试（0.11.132）：
# Instabox 免费箱长时间无请求会冷却，首探常 HTTP 000，回暖后偶发 504。
# 旧实现只有一次 --max-time 20 读取，冷却当场就判失败，把「还没暖机」误报成「部署坏了」。
PUBLIC_RETRIES="${ONEKNIFE_PUBLIC_RETRIES:-6}"
PUBLIC_RETRY_DELAY="${ONEKNIFE_PUBLIC_RETRY_DELAY:-3}"

# 探活：最多 $PUBLIC_RETRIES 轮，拿到 200 即返回；用于部署前与每次回读前的暖机。
warm_public() {
  local i code
  for ((i = 1; i <= PUBLIC_RETRIES; i++)); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 25 "$HOST/VERSION" || true)"
    if [[ "$code" == "200" ]]; then
      # 注意：暖机消息必须走 stderr，否则被 fetch_public_text 的 $(...) 当成正文收走（0.11.133 修的坑）
      [[ $i -gt 1 ]] && echo "[warm] 第 $i 次探活拿到 200" >&2
      return 0
    fi
    echo "[warm] 第 $i/$PUBLIC_RETRIES 次探活 code=${code:-000}，${PUBLIC_RETRY_DELAY}s 后重试" >&2
    sleep "$PUBLIC_RETRY_DELAY"
  done
  return 1
}

# 读公网文本：自带暖机 + 重试，成功时把正文写到 stdout。
fetch_public_text() {
  local url="$1" max_time="${2:-45}" attempt body
  for ((attempt = 1; attempt <= PUBLIC_RETRIES; attempt++)); do
    if body="$(curl -fsS --max-time "$max_time" "$url" 2>/dev/null)"; then
      printf '%s' "$body"
      return 0
    fi
    echo "[retry] 读取 $url 失败（第 $attempt/$PUBLIC_RETRIES 次），暖机后重试" >&2
    warm_public || true
  done
  return 1
}

# 读公网字节数：同样带重试；失败时输出 -1。
fetch_public_size() {
  local url="$1" attempt size
  for ((attempt = 1; attempt <= PUBLIC_RETRIES; attempt++)); do
    if size="$(curl -fsS --max-time 60 -o /dev/null -w '%{size_download}' "$url" 2>/dev/null)"; then
      printf '%s' "$size"
      return 0
    fi
    echo "[retry] 读取 $url 字节失败（第 $attempt/$PUBLIC_RETRIES 次），暖机后重试" >&2
    warm_public || true
  done
  printf '%s' "-1"
  return 0
}

# 冷却是可恢复状态：先暖机重试，仍读不到才判失败并打印原始响应。
if ! PUBLIC_VERSION="$(fetch_public_text "$HOST/VERSION")"; then
  echo "错误：$HOST/VERSION 经 $PUBLIC_RETRIES 次重试仍不可读，Instabox 可能仍在冷却：" >&2
  curl -sS --max-time 10 "$HOST/VERSION" >&2 || true
  echo >&2
  exit 1
fi
echo "部署前公网 VERSION=$PUBLIC_VERSION"

# 0.11.272：远端 exec 加指数退避重试。
# 背景（真实现场）：0.11.266 / .267 各出过一次 `POST /v1/machines/.../exec failed: fetch failed`，
# 0.11.271 连续两次撞上，第 3 次才过——每次重跑都要重传 83 个文件。这类失败是沙箱 API 的网络抖动，
# 远端命令本身没执行，重试是安全的（本脚本所有远端命令都幂等：git reset / sync / check / printf>文件）。
# 只重试网络层错误；`EXIT:<非0>` 是远端命令真的失败，重试只会把错误拖长，直接失败。
REMOTE_RETRIES="${ONEKNIFE_REMOTE_RETRIES:-3}"
REMOTE_RETRY_DELAY="${ONEKNIFE_REMOTE_RETRY_DELAY:-3}"

is_transient_remote_error() {
  case "$1" in
    *"fetch failed"*|*ECONNRESET*|*ETIMEDOUT*|*"socket hang up"*|*EAI_AGAIN*|*EPIPE*|*"502 Bad Gateway"*|*"503 Service"*|*"504 Gateway"*) return 0 ;;
  esac
  return 1
}

# 统一跑一次远端命令；$2=tail 只回显末 4 行（上传用），$2=full 回显全量（自检用）。
remote_exec() {
  local cmd="$1" mode="$2" out attempt delay=1
  for ((attempt = 1; attempt <= REMOTE_RETRIES; attempt++)); do
    if out="$(node "$INSTABOX_RUN" "$cmd" 2>&1)" && [[ "$out" == *"EXIT:0"* ]]; then
      if [[ "$mode" == "full" ]]; then printf '%s\n' "$out"; else printf '%s\n' "$out" | tail -n 4; fi
      return 0
    fi
    if is_transient_remote_error "$out" && [[ "$attempt" -lt "$REMOTE_RETRIES" ]]; then
      echo "[remote] 第 $attempt/$REMOTE_RETRIES 次失败（网络层抖动），${delay}s 后重试" >&2
      sleep "$delay"
      delay=$((delay * 2))
      continue
    fi
    printf '%s\n' "$out" >&2
    echo "错误：远端命令失败：$cmd" >&2
    return 1
  done
}

remote() {
  remote_exec "$1" tail
}

# 需要完整断言输出时用它；上传小文件仍用 remote() 的 tail -4。
remote_full() {
  remote_exec "$1" full
}

echo "== 1/5 远端对齐 commit 与 VERSION =="
remote "cd '$REMOTE_DIR' && git fetch origin main && git reset --hard '$COMMIT' && cp VERSION game/VERSION && test \"\$(cat game/VERSION)\" = '$VERSION' && printf 'remote HEAD=%s VERSION=%s\\n' \"\$(git rev-parse --short HEAD)\" \"\$(cat game/VERSION)\""

echo "== 2/5 远端重建 .js.gz 并自检 =="
remote_full "cd '$REMOTE_DIR' && python3 '$SIDECARS' sync --root '$REMOTE_DIR/game' && python3 '$SIDECARS' check --root '$REMOTE_DIR/game'"

echo "== 3/5 上传 $((COUNT + 1)) 个 .br 侧车 =="
for f in "${SEVEN[@]}" "$PANEL"; do
  rel="${f#game/}"
  b64="$(base64 "$f.br" | tr -d '\n')"
  remote "mkdir -p '$REMOTE_DIR/game/$(dirname "$rel")' && printf '%s' '$b64' | base64 -d > '$REMOTE_DIR/game/$rel.br' && test \"\$(stat -c%s '$REMOTE_DIR/game/$rel.br')\" = '$(stat -c%s "$f.br")' && printf 'uploaded %s %sB\\n' '$rel.br' \"\$(stat -c%s '$REMOTE_DIR/game/$rel.br')\""
done
echo "== 4/5 公网回读 VERSION 与 $COUNT 请求字节 =="
PUBLIC_VERSION="$(fetch_public_text "$HOST/VERSION" | tr -d '\r\n')"
if [[ "$PUBLIC_VERSION" != "$VERSION" ]]; then
  echo "错误：公网 VERSION=$PUBLIC_VERSION，期望 $VERSION" >&2
  exit 1
fi

ACTUAL_BYTES=0
for f in "${SEVEN[@]}"; do
  rel="${f#game/}"
  size="$(fetch_public_size "$HOST/$rel.br")"
  printf '  %-40s %8sB\n' "$rel.br" "$size"
  ACTUAL_BYTES=$((ACTUAL_BYTES + size))
done
if [[ "$ACTUAL_BYTES" != "$EXPECTED_BYTES" ]]; then
  echo "错误：公网 $COUNT 请求 br=$ACTUAL_BYTES，期望 $EXPECTED_BYTES" >&2
  exit 1
fi

echo "== 5/5 公网 gzip/哈希/版本断言 =="
python3 "$SIDECARS" http-check --base-url "$HOST" --root game --version "$VERSION" --all --require-gzip --retries 2 --retry-delay 2 --jobs "${ONEKNIFE_HTTP_JOBS:-4}"

# 0.11.447：PASS 之前再确认真的是「已发布」，而不是冷却态的 200 占位页。
# Instabox 免费箱闲置会取消发布：根路径仍 200，正文却只有 `This URL is not published.`，资源全 404。
# http-check 能抓到 404，但报出来的是「某资源断言失败」，看不出是箱体睡着了；
# 这里先判正文，命中就退 3（专门的「冷却」退出码，交给 deploy-instabox-retry.sh 自动重发）。
if [[ "$DRY_RUN" != "1" ]]; then
  set +e
  HOST="$HOST" node tools/instabox-keepalive.mjs --once >/dev/null 2>&1
  KEEPALIVE_RC=$?
  set -e
  if [[ "$KEEPALIVE_RC" == "2" ]]; then
    echo "DEPLOY COLD version=$VERSION host=$HOST —— 沙箱处于「未发布」状态（非构建问题）" >&2
    echo "  处理：重跑本脚本即可（或用 tools/deploy-instabox-retry.sh 自动重发）" >&2
    exit 3
  fi
fi

# 0.11.513：首屏预算余量进部署日志，并把线上实测 bootBr 记入 dist/boot-history.json 趋势档。
# stdout 只回一行字段片段（bootMargin=…B bootLimit=…B）拼进 DEPLOY PASS 行；stderr 是给人看的「较上版 ±ΔB」。
# 记录失败只降级成 bootMargin=unknown，不影响部署结论（趋势档坏了不能拦住发布）。
BOOT_FIELDS="$(node tools/boot-history.mjs record --version "$VERSION" --commit "$COMMIT" --boot-br "$ACTUAL_BYTES" --boot-reqs "$COUNT" --budget tools/boot-budget.json --history dist/boot-history.json || true)"
if [[ -z "$BOOT_FIELDS" ]]; then
  echo "[boot-history] 记录失败（不影响部署结论）：dist/boot-history.json 未更新" >&2
  BOOT_FIELDS="bootMargin=unknown"
fi
echo "DEPLOY PASS version=$VERSION commit=$COMMIT bootBr=$ACTUAL_BYTES bootReqs=$COUNT $BOOT_FIELDS host=$HOST $GATE_FIELDS"
