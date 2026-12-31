#!/usr/bin/env bash
# 0.11.500：把 `qa:order --dump` 归档 + 跨版本 diff 串成一条发布前检查。
# 由来：dump 归档与 diff 工具有了（0.11.500），但发布时还得手动起静态服务、手动跑两条命令。
# 这个脚本负责：起临时静态服务 → 严格档跑一次并归档 → 关服务 → 跟上一份同视口归档比 diff。
#
# 0.11.502：从「只比桌面一档」扩成多档。
# 由来：0.11.500 的真回归（技能栏第 6 键在 320×480 走不到）只在 320×480 复现，桌面档全绿 ——
# 只比 1280×800 的门禁，恰恰漏掉最容易坏的那一档。现在默认比 1280x800 + 320x480 两档，
# 每档用各自的历史场景集（小屏沿用 `qa:order:small` 的 6 场景），逐档 diff，任一档有消失站/新增漏站即失败。
#
# 用法：
#   bash tools/focus-dump-release.sh                       # 默认两档：1280x800,320x480
#   FOCUS_VIEWPORTS=all bash tools/focus-dump-release.sh   # 四档全跑（+ 844x390、390x844，发布前较慢）
#   FOCUS_VIEWPORTS=320x480 bash tools/focus-dump-release.sh
#   ORDER_VIEWPORT=390x844 bash tools/focus-dump-release.sh  # 兼容旧用法（单档）
# 退出码：0 = 所有档都没有消失站/新增漏站；1 = 有（要人看一眼是不是设计变化）；2 = 环境问题（服务起不来等）
set -u

PORT="${FOCUS_PORT:-4176}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG="$ROOT/.tmp-logs/focus-release-$PORT.log"
mkdir -p "$ROOT/.tmp-logs"

# 视口 → 场景集。空字符串表示走 focus-audit 的默认全量场景（14 个）。
# 小屏沿用 `qa:order:small` 的 6 场景：320×480 下弹层本来就被裁得只剩一两站，全量跑既慢又没额外信息量。
scenes_for(){
  case "$1" in
    320x480) printf '%s' "hud,pause,pause-skill,shop-skill,abyss-choice,shop" ;;
    *)       printf '%s' "" ;;
  esac
}

VIEWPORTS="${FOCUS_VIEWPORTS:-${ORDER_VIEWPORT:-1280x800,320x480}}"
if [ "$VIEWPORTS" = "all" ]; then
  VIEWPORTS="1280x800,320x480,844x390,390x844"
fi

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

stop_server(){
  if [ "$STARTED" != "0" ]; then
    # pkill 必须用方括号写法，否则会匹配到执行这条命令的 shell 自身
    pkill -f "serve_static[.]py $PORT" 2>/dev/null
  fi
}

cd "$ROOT" || { stop_server; exit 2; }

IFS=',' read -r -a VP_LIST <<< "$VIEWPORTS"
AUDIT_FAIL=()
for VP in "${VP_LIST[@]}"; do
  VP="$(printf '%s' "$VP" | tr -d ' ')"
  [ -z "$VP" ] && continue
  SCENES="$(scenes_for "$VP")"
  echo "[focus-release] 严格档 $VP${SCENES:+（场景 $SCENES）}"
  if [ -n "$SCENES" ]; then
    ORDER_STRICT=1 ORDER_VIEWPORT="$VP" ONEKNIFE_URL="http://127.0.0.1:$PORT/?e2e=1" \
      node tools/focus-audit.cjs --order --scene="$SCENES" --dump="$ROOT/.tmp-logs/focus-release-$VP.json"
  else
    ORDER_STRICT=1 ORDER_VIEWPORT="$VP" ONEKNIFE_URL="http://127.0.0.1:$PORT/?e2e=1" \
      node tools/focus-audit.cjs --order --dump="$ROOT/.tmp-logs/focus-release-$VP.json"
  fi
  RC=$?
  if [ "$RC" != "0" ]; then
    echo "[focus-release] $VP 严格档没通过（站点/漏站/遮挡等），退出码 $RC"
    AUDIT_FAIL+=("$VP")
  fi
done

stop_server

if [ "${#AUDIT_FAIL[@]}" -gt 0 ]; then
  echo "[focus-release] FAIL：这些视口严格档没通过：${AUDIT_FAIL[*]}；diff 不再比"
  exit 1
fi

SUMMARY=()
GATE_FAIL=0
for VP in "${VP_LIST[@]}"; do
  VP="$(printf '%s' "$VP" | tr -d ' ')"
  [ -z "$VP" ] && continue
  echo "[focus-release] 跨版本 diff（$VP 最新两份）"
  node tools/focus-dump-diff.mjs "--viewport=$VP"
  RC=$?
  case "$RC" in
    0) SUMMARY+=("$VP PASS") ;;
    *) SUMMARY+=("$VP 有消失站/新增漏站") ; GATE_FAIL=1 ;;
  esac
done

echo "[focus-release] 汇总：${SUMMARY[*]}"
if [ "$GATE_FAIL" = "0" ]; then
  echo "[focus-release] PASS：各视口与上一版相比都没有消失站/新增漏站"
  exit 0
fi
echo "[focus-release] 注意：有消失站或新增漏站，确认是不是设计变化"
exit 1
