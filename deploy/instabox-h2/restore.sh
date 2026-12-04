#!/usr/bin/env bash
# 0.10.31 Instabox H2 反代一键恢复。
# 设计边界：只管理「本脚本自己的 pidfile + 指定 8080 配置」的进程；
# 不碰平台 nginx、不按端口盲杀，容器重启后执行本脚本即可恢复。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GAME_ROOT="${ONEKNIFE_GAME_ROOT:-/data/home/oneknife999/game}"
PY_PORT="${ONEKNIFE_PY_PORT:-8082}"
PUBLIC_PORT="${ONEKNIFE_PUBLIC_PORT:-8080}"
RUN_USER="${ONEKNIFE_RUN_USER:-$(id -un)}"
CONF="${ONEKNIFE_NGINX_CONF:-/data/home/oneknife-nginx.conf}"
STATE_DIR="${ONEKNIFE_H2_STATE:-/data/home/oneknife-h2}"
PUBLIC_URL="${ONEKNIFE_PUBLIC_URL:-https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech}"
NGINX_BIN="${ONEKNIFE_NGINX_BIN:-/usr/sbin/nginx}"
PY_PIDFILE="$STATE_DIR/python-$PY_PORT.pid"
NGINX_PIDFILE="$STATE_DIR/nginx.pid"
CHECK_ONLY=0
[ "${1:-}" = "--check" ] && CHECK_ONLY=1

if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo -n"; fi
mkdir -p "$STATE_DIR"

checks=0
passes=0
failures=0
check() {
  checks=$((checks + 1))
  local name="$1" ok="$2" detail="${3:-}"
  if [ "$ok" = "1" ]; then
    passes=$((passes + 1)); echo "[check] PASS $name ${detail}"
  else
    failures=$((failures + 1)); echo "[check] FAIL $name ${detail}" >&2
  fi
}

# 只停止由本脚本 pidfile 记录、且命令行确实匹配的进程；兼容 0.10.30 遗留的手工进程。
stop_managed() {
  if [ -f "$NGINX_PIDFILE" ]; then
    local pid; pid="$(cat "$NGINX_PIDFILE" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      $SUDO kill "$pid" 2>/dev/null || true
      for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
    fi
    rm -f "$NGINX_PIDFILE"
  fi
  # 兼容 0.10.30 手工起的 nginx（配置路径是本脚本唯一识别符）。
  for pid in $(pgrep -f "nginx: master process .*${CONF}" 2>/dev/null || true); do
    $SUDO kill "$pid" 2>/dev/null || true
  done
  if [ -f "$PY_PIDFILE" ]; then
    local pid; pid="$(cat "$PY_PIDFILE" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then kill "$pid" 2>/dev/null || true; fi
    rm -f "$PY_PIDFILE"
  fi
  # 兼容 0.10.30 手工起的 Python 8082；只匹配这个端口与模块。
  for pid in $(pgrep -f "python3 -m http.server ${PY_PORT}" 2>/dev/null || true); do kill "$pid" 2>/dev/null || true; done
  sleep 0.4
}

start_python() {
  (cd "$GAME_ROOT" && setsid nohup python3 -m http.server "$PY_PORT" --bind 127.0.0.1 --directory "$GAME_ROOT" \
    >"$STATE_DIR/python-$PY_PORT.log" 2>&1 & echo $! >"$PY_PIDFILE")
  for _ in $(seq 1 50); do
    curl -fsS "http://127.0.0.1:$PY_PORT/" >/dev/null 2>&1 && return 0
    sleep 0.1
  done
  return 1
}

# 三包 .gz 侧车必须晚于当前 .js；缺失或过期就重建，避免 nginx 发旧内容。
ensure_gzip_sidecars() {
  local rel src gz
  for rel in main.js vendor.js chunks/start-map.js; do
    src="$GAME_ROOT/$rel"
    gz="$src.gz"
    [ -f "$src" ] || continue
    if [ ! -f "$gz" ] || [ "$src" -nt "$gz" ]; then
      gzip -9 -n -c "$src" >"$gz.tmp"
      if ! gzip -dc "$gz.tmp" | cmp -s - "$src"; then
        rm -f "$gz.tmp"
        echo "[restore] gzip 校验失败：$rel" >&2
        return 1
      fi
      mv "$gz.tmp" "$gz"
      echo "[restore] gzip $rel $(stat -c%s "$gz")B"
    fi
  done
}

start_nginx() {
  ensure_gzip_sidecars
  sed -e "s#__STATE_DIR__#$STATE_DIR#g" -e "s#__PY_PORT__#$PY_PORT#g" \
    -e "s#__PUBLIC_PORT__#$PUBLIC_PORT#g" -e "s#__RUN_USER__#$RUN_USER#g" \
    -e "s#__GAME_ROOT__#$GAME_ROOT#g" \
    "$SCRIPT_DIR/nginx.conf.template" >"$CONF"
  $SUDO "$NGINX_BIN" -t -c "$CONF" >/dev/null
  $SUDO "$NGINX_BIN" -c "$CONF"
  for _ in $(seq 1 50); do
    curl -fsS "http://127.0.0.1:$PUBLIC_PORT/" >/dev/null 2>&1 && return 0
    sleep 0.1
  done
  return 1
}

if [ "$CHECK_ONLY" = "0" ]; then
  stop_managed
  start_python || true
  start_nginx || true
fi

# 8 项恢复检查：每个都独立记录，失败也继续跑完，便于一次看全。
check "nginx 二进制" "$([ -x "$NGINX_BIN" ] && echo 1 || echo 0)" "$NGINX_BIN"
check "配置语法" "$($SUDO "$NGINX_BIN" -t -c "$CONF" >/dev/null 2>&1 && echo 1 || echo 0)" "$CONF"
check "Python 8082 监听" "$(curl -fsS -o /dev/null "http://127.0.0.1:$PY_PORT/" && echo 1 || echo 0)" "port=$PY_PORT"
check "nginx 8080 本地" "$([ "$(curl -sS -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PUBLIC_PORT/" 2>/dev/null)" = "200" ] && echo 1 || echo 0)" "port=$PUBLIC_PORT"
check "公网首页 200" "$([ "$(curl -sS -o /dev/null -w '%{http_code}' "$PUBLIC_URL/" 2>/dev/null)" = "200" ] && echo 1 || echo 0)" "$PUBLIC_URL"
check "公网 HTTP/2" "$([ "$(curl -sS --http2 -o /dev/null -w '%{http_version}' "$PUBLIC_URL/" 2>/dev/null)" = "2" ] && echo 1 || echo 0)" "http_version=2"
check "公网 index 与仓库逐字节" "$(cmp -s <(curl -sS "$PUBLIC_URL/index.html") "$GAME_ROOT/index.html" && echo 1 || echo 0)" "sha256=$(sha256sum "$GAME_ROOT/index.html" | cut -d' ' -f1 | cut -c1-16)"
check "8080/8082 无重复监听" "$([ "$(ss -ltn 2>/dev/null | awk '{print $4}' | grep -Ec ":(8080|8082)$")" -eq 2 ] && echo 1 || echo 0)" "listeners=$(ss -ltn 2>/dev/null | awk '{print $4}' | grep -Ec ':(8080|8082)$')"

echo "[restore] checks=$checks passed=$passes failed=$failures"
if [ "$failures" -ne 0 ]; then
  echo "[restore] FAIL" >&2
  exit 1
fi
echo "[restore] PASS checks=$checks"
