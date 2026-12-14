#!/usr/bin/env bash
# 一刀999 · 腾讯云部署通道（0.10.89 起；2026-12-09 起降为备用/异地对照）
# 用法：
#   bash tools/deploy-tencent.sh                 # 构建 + 部署当前 VERSION
#   bash tools/deploy-tencent.sh --no-build      # 用现有 game/ 产物部署
#   bash tools/deploy-tencent.sh --version 0.10.89
# 判定：远端 VERSION 一致 + /healthz ok + 首屏 gzip ≤ 20KB + 8 资源 200 + 公网 HTTPS 200 + 证书 ≥14 天
# 说明：主通道自 2026-12-09 起为 tools/deploy-instabox.sh；本脚本保留作备用与异地对照。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${YIDAO_HOST:-43.142.248.245}"
USER_NAME="${YIDAO_USER:-ubuntu}"
SSH_KEY="${YIDAO_KEY:-$HOME/.ssh/id_ed25519}"
REMOTE_WWW="${YIDAO_WWW:-/var/www/yidao}"
BASE_URL="${YIDAO_URL:-https://tx.xbz.app}"
TS="$(date +%Y%m%d-%H%M%S)"

log(){ printf '[deploy-tencent] %s\n' "$*"; }
die(){ log "FAIL: $*"; exit 1; }

TARGET_VERSION=""
DO_BUILD=1
while [ $# -gt 0 ]; do
  case "$1" in
    --version) TARGET_VERSION="${2:-}"; shift 2 ;;
    --no-build) DO_BUILD=0; shift ;;
    *) die "未知参数 $1" ;;
  esac
done

[ -f "$SSH_KEY" ] || die "私钥不存在：$SSH_KEY"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=10 -i "$SSH_KEY" "$USER_NAME@$HOST")
RSYNC=(rsync -az --delete --exclude='.git' -e "ssh -o BatchMode=yes -o ConnectTimeout=10 -i $SSH_KEY")

cd "$ROOT"
LOCAL_VERSION="$(tr -d '[:space:]' < VERSION)"
TARGET_VERSION="${TARGET_VERSION:-$LOCAL_VERSION}"
[ "$LOCAL_VERSION" = "$TARGET_VERSION" ] || die "本地 VERSION=$LOCAL_VERSION 与目标 $TARGET_VERSION 不一致"

if [ "$DO_BUILD" = 1 ]; then
  log "构建 $TARGET_VERSION ..."
  npm run build >/tmp/yidao-build.log 2>&1 || { tail -20 /tmp/yidao-build.log; die "构建失败"; }
  log "构建完成"
fi

for f in game/index.html.gz game/main.js.gz game/game.css.gz; do
  [ -s "$f" ] || die "缺少预压缩文件 $f"
  gzip -t "$f" 2>/dev/null || die "$f 不是有效 gzip（疑似 Git LFS 指针），禁止部署"
  [ "$(stat -c%s "$f")" -gt 1024 ] || die "$f 只有 $(stat -c%s "$f")B，判定为 LFS 指针，拒绝部署"
done
log "预压缩校验通过：index $(stat -c%s game/index.html.gz)B / main $(stat -c%s game/main.js.gz)B"

REMOTE_VERSION="$("${SSH[@]}" "cat $REMOTE_WWW/VERSION 2>/dev/null || echo none")"
log "远端 $REMOTE_VERSION → 目标 $TARGET_VERSION"

if [ "$REMOTE_VERSION" != "none" ]; then
  "${SSH[@]}" "sudo -n mkdir -p /var/backups && sudo -n tar czf /var/backups/yidao-$REMOTE_VERSION-$TS.tar.gz -C $(dirname $REMOTE_WWW) $(basename $REMOTE_WWW)" \
    && log "已备份 $REMOTE_VERSION" || log "警告：备份失败，回滚将不可用"
fi

"${RSYNC[@]}" game/ "$USER_NAME@$HOST:$REMOTE_WWW/"
scp -q -o BatchMode=yes -i "$SSH_KEY" VERSION "$USER_NAME@$HOST:/tmp/yidao.VERSION"
"${SSH[@]}" "sudo -n install -m 644 -o $USER_NAME -g $USER_NAME /tmp/yidao.VERSION $REMOTE_WWW/VERSION && sudo -n rm -f /tmp/yidao.VERSION"

fail_and_rollback(){
  log "校验失败：$*"
  if [ "$REMOTE_VERSION" != "none" ] && "${SSH[@]}" "test -f /var/backups/yidao-$REMOTE_VERSION-$TS.tar.gz"; then
    log "回滚到 $REMOTE_VERSION ..."
    "${SSH[@]}" "sudo -n rm -rf ${REMOTE_WWW}.failed && sudo -n mv $REMOTE_WWW ${REMOTE_WWW}.failed && sudo -n tar xzf /var/backups/yidao-$REMOTE_VERSION-$TS.tar.gz -C $(dirname $REMOTE_WWW) && sudo -n nginx -t && sudo -n systemctl reload nginx"
    log "已回滚：$("${SSH[@]}" "cat $REMOTE_WWW/VERSION")"
  fi
  die "$*"
}

GOT="$("${SSH[@]}" "cat $REMOTE_WWW/VERSION")"
[ "$GOT" = "$TARGET_VERSION" ] || fail_and_rollback "远端 VERSION=$GOT"

CODE="$("${SSH[@]}" "curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1/")"
[ "$CODE" = "200" ] || fail_and_rollback "首页 HTTP $CODE"
HZ="$("${SSH[@]}" "curl -s http://127.0.0.1/healthz")"
[ "$HZ" = "ok" ] || fail_and_rollback "/healthz '$HZ'"
GZ="$("${SSH[@]}" "curl -s -H 'Accept-Encoding: gzip' -o /dev/null -w '%{size_download}' http://127.0.0.1/")"
[ "$GZ" -le 20480 ] || fail_and_rollback "首屏 gzip ${GZ}B 超预算"
log "首屏 gzip ${GZ}B（预算 20480B）"

for u in /main.js /vendor.js /game.css /game-deferred.css /asset-packs.json /manifest.webmanifest /sw.js /chunks/start-map.js; do
  c="$("${SSH[@]}" "curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1$u")"
  [ "$c" = "200" ] || fail_and_rollback "$u 返回 $c"
done
log "8 个关键资源全 200"

PUB="$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$BASE_URL/")"
[ "$PUB" = "200" ] || fail_and_rollback "公网 $BASE_URL 返回 $PUB（查 ufw 80/443 与证书）"
# 域名 HTTP 必须 301 到 HTTPS，避免明文入口
DOMAIN="${BASE_URL#https://}"
RED="$(curl -s -m 15 -o /dev/null -w '%{http_code}' "http://${DOMAIN}/")"
[ "$RED" = "301" ] || fail_and_rollback "http://${DOMAIN} 返回 $RED，期望 301"
# 证书剩余天数（续期由 certbot.timer 负责，部署时兜底检查）
DAYS="$("${SSH[@]}" "sudo -n openssl x509 -in /etc/letsencrypt/live/tx.xbz.app/fullchain.pem -noout -checkend 1209600 >/dev/null 2>&1 && echo 14 || echo 0")"
[ "$DAYS" = "14" ] || fail_and_rollback "证书不足 14 天，先 sudo certbot renew"
log "HTTPS 证书剩余 ≥14 天 | HTTP 入口 ${RED}"

log "DEPLOY OK v$TARGET_VERSION | $BASE_URL | 备份 /var/backups/yidao-$REMOTE_VERSION-$TS.tar.gz"
