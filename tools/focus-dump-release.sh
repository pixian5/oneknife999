#!/usr/bin/env bash
# 0.11.500：把 `qa:order --dump` 归档 + 跨版本 diff 串成一条发布前检查。
# 由来：dump 归档与 diff 工具有了（0.11.500），但发布时还得手动起静态服务、手动跑两条命令。
# 这个脚本负责：起临时静态服务 → 严格档跑一次并归档 → 关服务 → 跟上一份同视口归档比 diff。
#
# 用法：
#   bash tools/focus-dump-release.sh              # 默认 1280x800
#   ORDER_VIEWPORT=390x844 bash tools/focus-dump-release.sh
# 退出码：0 = 没有消失站/新增漏站；1 = 有（要人看一眼是不是设计变化）；2 = 环境问题（服务起不来等）
set -u

PORT="${FOCUS_PORT:-4176}"
VIEWPORT="${ORDER_VIEWPORT:-1280x800}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG="$ROOT/.tmp-logs/focus-release-$PORT.log"
mkdir -p "$ROOT/.tmp-logs"

if curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then
  echo "[focus-release] ${PORT} 已有服务在跑，直接复用"
  STARTED=0
else
  echo "[focus-release] 启动静态服务 127.0.0.1:$PORT"
  (cd "$ROOT" && python3 tools/serve_static.py "$PORT" game >"$LOG" 2>&1) &
  STARTED=$!
  for _ in $(seq 1 40); do
    if curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then break; fi
    sleep 0.25
  done
  if ! curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then
    echo "[focus-release] 静态服务起不来，见 $LOG"
    [ "$STARTED" != "0" ] && kill "$STARTED" 2>/dev/null
    exit 2
  fi
fi

cd "$ROOT" || exit 2
ORDER_STRICT=1 ORDER_VIEWPORT="$VIEWPORT" ONEKNIFE_URL="http://127.0.0.1:$PORT/?e2e=1" \
  node tools/focus-audit.cjs --order --dump="$ROOT/.tmp-logs/focus-release.json"
STATUS=$?

if [ "$STARTED" != "0" ]; then
  # pkill 必须用方括号写法，否则会匹配到执行这条命令的 shell 自身
  pkill -f "serve_static[.]py $PORT" 2>/dev/null
fi

if [ "$STATUS" != "0" ]; then
  echo "[focus-release] 严格档本身没通过（站点/漏站/遮挡等），diff 不再比"
  exit 1
fi

COUNT=$(ls -1 dist/focus-dump/*.json 2>/dev/null | wc -l | tr -d ' ')
if [ "$COUNT" -lt 2 ]; then
  echo "[focus-release] PASS：归档只有 ${COUNT} 份（首次归档），没有可比对的上一版"
  exit 0
fi

echo "[focus-release] 跨版本 diff（同视口最新两份）"
node tools/focus-dump-diff.mjs
DIFF_STATUS=$?
if [ "$DIFF_STATUS" = "0" ]; then
  echo "[focus-release] PASS：与上一版相比没有消失站/新增漏站"
else
  echo "[focus-release] 注意：有消失站或新增漏站（退出码 $DIFF_STATUS），确认是不是设计变化"
fi
exit "$DIFF_STATUS"
