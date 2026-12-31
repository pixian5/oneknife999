#!/usr/bin/env bash
# 一刀999 · 腾讯云部署通道（0.10.89 起；2026-12-09 起降为备用/异地对照；0.11.349 起可独立跑通）
# 用法：
#   bash tools/deploy-tencent.sh                    # 构建 + 部署当前 VERSION（域名通道判定）
#   bash tools/deploy-tencent.sh --no-build         # 用现有 game/ 产物部署
#   bash tools/deploy-tencent.sh --ip-only          # 域名不在本机时：跳过域名/301/证书三段，按 IP + /healthz 判定
#   bash tools/deploy-tencent.sh --server-name x.y  # 指定 nginx server_name（默认：ip-only 用 IP，否则用域名）
#   bash tools/deploy-tencent.sh --version 0.10.89
#   YIDAO_URL=http://1.2.3.4/ bash tools/deploy-tencent.sh --ip-only   # 也可用环境变量覆盖对外地址
# 判定：
#   通用：远端 VERSION 一致 + /healthz ok + 首屏 gzip ≤ 20KB + 9 个关键资源 200
#   域名通道（默认）：公网 HTTPS 200 + 域名 HTTP 301 + 证书 ≥14 天
#   IP 通道（--ip-only）：公网 http://<host>/ 200 + /VERSION 一致（不查域名与证书）
# 说明：主通道自 2026-12-09 起为 tools/deploy-instabox.sh；本脚本保留作备用与异地对照。
#      2026-12-26（0.11.348）实发时 Instabox 免费箱 machine_cooldown，本脚本被临时手工步骤替代，
#      因此 0.11.349 补齐三处坑：远端首次建目录的权限、nginx 站点自动安装、域名不在本机时的判定开关。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${YIDAO_HOST:-43.142.248.245}"
USER_NAME="${YIDAO_USER:-ubuntu}"
SSH_KEY="${YIDAO_KEY:-$HOME/.ssh/id_ed25519}"
REMOTE_WWW="${YIDAO_WWW:-/var/www/yidao}"
TS="$(date +%Y%m%d-%H%M%S)"

log(){ printf '[deploy-tencent] %s\n' "$*"; }
die(){ log "FAIL: $*"; exit 1; }

TARGET_VERSION=""
DO_BUILD=1
IP_ONLY="${YIDAO_IP_ONLY:-0}"
SERVER_NAME="${YIDAO_SERVER_NAME:-}"
while [ $# -gt 0 ]; do
  case "$1" in
    --version) TARGET_VERSION="${2:-}"; shift 2 ;;
    --no-build) DO_BUILD=0; shift ;;
    --ip-only) IP_ONLY=1; shift ;;
    --server-name) SERVER_NAME="${2:-}"; shift 2 ;;
    *) die "未知参数 $1" ;;
  esac
done

# 对外地址：ip-only 默认走 http://<host>/，域名通道默认走 tx.xbz.app 的 HTTPS
if [ -n "${YIDAO_URL:-}" ]; then
  BASE_URL="$YIDAO_URL"
elif [ "$IP_ONLY" = 1 ]; then
  BASE_URL="http://$HOST/"
else
  BASE_URL="https://tx.xbz.app"
fi
# nginx server_name：ip-only 必须精确等于 IP，否则请求会落到 default_server 拿到别人的站点
if [ -z "$SERVER_NAME" ]; then
  if [ "$IP_ONLY" = 1 ]; then SERVER_NAME="$HOST"; else SERVER_NAME="${BASE_URL#*://}"; SERVER_NAME="${SERVER_NAME%%/*}"; fi
fi
SITE_SLUG="$(printf '%s' "$SERVER_NAME" | tr '.:' '--')"
SITE_CONF="yidao-$SITE_SLUG"

[ -f "$SSH_KEY" ] || die "私钥不存在：$SSH_KEY"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=10 -i "$SSH_KEY" "$USER_NAME@$HOST")
RSYNC=(rsync -az --delete --exclude='.git' -e "ssh -o BatchMode=yes -o ConnectTimeout=10 -i $SSH_KEY")

cd "$ROOT"
LOCAL_VERSION="$(tr -d '[:space:]' < VERSION)"
TARGET_VERSION="${TARGET_VERSION:-$LOCAL_VERSION}"
[ "$LOCAL_VERSION" = "$TARGET_VERSION" ] || die "本地 VERSION=$LOCAL_VERSION 与目标 $TARGET_VERSION 不一致"

log "通道=$([ "$IP_ONLY" = 1 ] && echo IP直连 || echo 域名) 对外=$BASE_URL server_name=$SERVER_NAME"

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

# 0.11.501：发布门禁 —— 键盘可达性（qa:order 严格档）与上一版归档比 diff，
# 有消失站/新增漏站就中止发布（这是 0.11.496「120 站 vs 121 站」那类回归唯一能自动拦住的地方）。
# SKIP_FOCUS_GATE=1 可临时跳过（例如只发一个与 UI 无关的热修），但默认必须过。
if [[ "${SKIP_FOCUS_GATE:-0}" != "1" ]]; then
  # 0.11.505：先问收据「是不是就是这份产物」——两条通道发同一份字节，同一道闸不该跑两遍。
  if bash tools/focus-gate-check.sh; then
    log "门禁复用：产物与视口都与收据一致，跳过重跑"
    GATE_MODE="reuse"
  elif bash tools/focus-dump-release.sh; then
    log "门禁通过：没有消失站/新增漏站"
    GATE_MODE="run"
  else
    gate_rc=$?
    die "键盘可达性门禁未通过（退出码 $gate_rc）：确认是设计变化后，用 SKIP_FOCUS_GATE=1 显式跳过"
  fi
else
  log "已按 SKIP_FOCUS_GATE=1 跳过键盘可达性门禁"
fi

# 0.11.511：把门禁收据摘要写进部署日志（DEPLOY OK 行）。
# 以前终端只有一行「复用门禁结果…」，最终 DEPLOY OK 行看不出发前跑没跑门禁、产物 sha 与基线版本是什么，
# 事后翻日志对不上账。现在统一成 `gate=reuse|run sha=<12位> views=<档数> baselines=<旧→新>`（跳过则只有 gate=skip）。
GATE_FIELDS="gate=skip"
if [ "${GATE_MODE:-skip}" != "skip" ]; then
  GATE_FIELDS="gate=$GATE_MODE $(bash tools/focus-gate-check.sh --summary)"
fi

# 0.11.349：远端站点目录可能还不存在（全新机器），裸 mkdir 会被拒（Permission denied），
# 这里用 install -d 一次把目录建好并交回部署用户，后续 rsync 才不需要 sudo。
"${SSH[@]}" "sudo -n install -d -m 755 -o $USER_NAME -g $USER_NAME $REMOTE_WWW" \
  || die "远端目录 $REMOTE_WWW 创建失败（检查 $USER_NAME 的 sudo 免密权限）"

REMOTE_VERSION="$("${SSH[@]}" "sudo -n cat $REMOTE_WWW/VERSION 2>/dev/null || echo none")"
log "远端 $REMOTE_VERSION → 目标 $TARGET_VERSION"

if [ "$REMOTE_VERSION" != "none" ]; then
  "${SSH[@]}" "sudo -n mkdir -p /var/backups && sudo -n tar czf /var/backups/yidao-$REMOTE_VERSION-$TS.tar.gz -C $(dirname $REMOTE_WWW) $(basename $REMOTE_WWW)" \
    && log "已备份 $REMOTE_VERSION" || log "警告：备份失败，回滚将不可用"
fi

# 0.11.349：nginx 站点自动安装（幂等）。此前这一步是手工写 /etc/nginx/sites-available/yidao-ip，
# 脚本不认这条通道，换台机器就得重新抄一遍配置。
SITE_TMP="$(mktemp -t yidao-site-XXXXXX.conf)"
cat > "$SITE_TMP" <<EOF
# 一刀999 · 腾讯云通道站点（由 tools/deploy-tencent.sh 自动生成，勿手改）
# server_name=$SERVER_NAME · root=$REMOTE_WWW
server {
    listen 80;
    server_name $SERVER_NAME;

    root $REMOTE_WWW;
    index index.html;

    # 与本机其它站点共用同一个 Host 时，必须把各自子路径显式让出去：
    # 下面的 location / { try_files ... /index.html; } 会把任何未命中的路径回退成本站首页，
    # 于是别人的子路径（例：分支校园 /forklove/）被吞成「一刀999」。
    # 2026-12-26 真事故：IP 直连通道上线后，分支校园网页版入口整块返回本站页面，
    # 其线上体检 5 项判据一起红（表现为「页面里没有当前版本串」，很容易被误判成没部署）。
    # 用通配 include：snippet 不存在时 nginx 静默跳过，不产生跨项目硬依赖。
    include /etc/nginx/snippets/forklove*.conf;

    # 构建产物自带 .br/.gz 预压缩，直接吐预压缩文件，省 CPU
    gzip_static on;
    gzip on;
    gzip_types text/html text/css application/javascript application/json image/svg+xml;

    add_header X-Content-Type-Options nosniff always;

    # 部署脚本的存活探针
    location = /healthz {
        default_type text/plain;
        return 200 "ok";
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }

    location ~* \.(js|css|json|webmanifest|webp|png|svg|br|gz)\$ {
        expires 7d;
        add_header Cache-Control "public, max-age=604800";
    }
}
EOF
scp -q -o BatchMode=yes -i "$SSH_KEY" "$SITE_TMP" "$USER_NAME@$HOST:/tmp/$SITE_CONF"
rm -f "$SITE_TMP"
"${SSH[@]}" "sudo -n install -m 644 /tmp/$SITE_CONF /etc/nginx/sites-available/$SITE_CONF \
  && sudo -n ln -sf /etc/nginx/sites-available/$SITE_CONF /etc/nginx/sites-enabled/$SITE_CONF \
  && sudo -n nginx -t >/tmp/nginx-t.log 2>&1 \
  && sudo -n systemctl reload nginx && sudo -n rm -f /tmp/$SITE_CONF" \
  || { "${SSH[@]}" "sudo -n cat /tmp/nginx-t.log 2>/dev/null | tail -5" || true; die "nginx 站点 $SITE_CONF 安装/重载失败"; }
log "nginx 站点 $SITE_CONF 已就位"

"${RSYNC[@]}" game/ "$USER_NAME@$HOST:$REMOTE_WWW/"
scp -q -o BatchMode=yes -i "$SSH_KEY" VERSION "$USER_NAME@$HOST:/tmp/yidao.VERSION"
"${SSH[@]}" "sudo -n install -m 644 -o $USER_NAME -g $USER_NAME /tmp/yidao.VERSION $REMOTE_WWW/VERSION && sudo -n rm -f /tmp/yidao.VERSION"

fail_and_rollback(){
  log "校验失败：$*"
  if [ "$REMOTE_VERSION" != "none" ] && "${SSH[@]}" "test -f /var/backups/yidao-$REMOTE_VERSION-$TS.tar.gz"; then
    log "回滚到 $REMOTE_VERSION ..."
    "${SSH[@]}" "sudo -n rm -rf ${REMOTE_WWW}.failed && sudo -n mv $REMOTE_WWW ${REMOTE_WWW}.failed && sudo -n tar xzf /var/backups/yidao-$REMOTE_VERSION-$TS.tar.gz -C $(dirname $REMOTE_WWW) && sudo -n chown -R $USER_NAME:$USER_NAME $REMOTE_WWW && sudo -n nginx -t && sudo -n systemctl reload nginx"
    log "已回滚：$("${SSH[@]}" "cat $REMOTE_WWW/VERSION")"
  fi
  die "$*"
}

GOT="$("${SSH[@]}" "cat $REMOTE_WWW/VERSION")"
[ "$GOT" = "$TARGET_VERSION" ] || fail_and_rollback "远端 VERSION=$GOT"

# 本机自检必须带 Host 头命中我们的 server 块：不带时请求会落到 default_server（拿到别人的默认页）
# 远端自检：curl 打 127.0.0.1（避免依赖出网），靠 Host 头命中我们的 server 块。
# 注意不能用 --resolve 钉 IP 字面量：curl 对数字 IP 不做解析，--resolve 会被忽略。
LOCAL_CURL="-H 'Host: $SERVER_NAME'"
CODE="$("${SSH[@]}" "curl -s -o /dev/null -w '%{http_code}' ${LOCAL_CURL} http://127.0.0.1/")"
[ "$CODE" = "200" ] || fail_and_rollback "首页 HTTP $CODE"
HZ="$("${SSH[@]}" "curl -s ${LOCAL_CURL} http://127.0.0.1/healthz")"
[ "$HZ" = "ok" ] || fail_and_rollback "/healthz '$HZ'"
GZ="$("${SSH[@]}" "curl -s ${LOCAL_CURL} -H 'Accept-Encoding: gzip' -o /dev/null -w '%{size_download}' http://127.0.0.1/")"
[ "$GZ" -le 20480 ] || fail_and_rollback "首屏 gzip ${GZ}B 超预算"
log "首屏 gzip ${GZ}B（预算 20480B）"

for u in /main.js /vendor.js /game.css /game-deferred.css /asset-packs.json /manifest.webmanifest /sw.js /chunks/start-map.js; do
  c="$("${SSH[@]}" "curl -s ${LOCAL_CURL} -o /dev/null -w '%{http_code}' http://127.0.0.1$u")"
  [ "$c" = "200" ] || fail_and_rollback "$u 返回 $c"
done
log "8 个关键资源全 200"

PUB="$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$BASE_URL/")"
[ "$PUB" = "200" ] || fail_and_rollback "公网 $BASE_URL 返回 $PUB（查防火墙/安全组 80/443）"
PUB_VER="$(curl -s -m 20 "$BASE_URL/VERSION" | tr -d '[:space:]')"
[ "$PUB_VER" = "$TARGET_VERSION" ] || fail_and_rollback "公网 $BASE_URL/VERSION='$PUB_VER'，期望 $TARGET_VERSION"

if [ "$IP_ONLY" = 1 ]; then
  # IP 通道没有域名与证书：只要求公网 200 + VERSION 一致（上面已判），这里显式说明跳过了什么
  log "公网 $BASE_URL 200 | VERSION 一致 | 已跳过域名 301 与证书检查（--ip-only）"
else
  # 域名 HTTP 必须 301 到 HTTPS，避免明文入口
  DOMAIN="$(printf '%s' "${BASE_URL#https://}" | cut -d/ -f1)"
  RED="$(curl -s -m 15 -o /dev/null -w '%{http_code}' "http://${DOMAIN}/")"
  [ "$RED" = "301" ] || fail_and_rollback "http://${DOMAIN} 返回 $RED，期望 301"
  # 证书剩余天数（续期由 certbot.timer 负责，部署时兜底检查）
  DAYS="$("${SSH[@]}" "sudo -n openssl x509 -in /etc/letsencrypt/live/$DOMAIN/fullchain.pem -noout -checkend 1209600 >/dev/null 2>&1 && echo 14 || echo 0")"
  [ "$DAYS" = "14" ] || fail_and_rollback "证书不足 14 天或不存在（/etc/letsencrypt/live/$DOMAIN），先 sudo certbot renew"
  log "HTTPS 证书剩余 ≥14 天 | HTTP 入口 ${RED}"
fi

log "DEPLOY OK v$TARGET_VERSION | $BASE_URL | server_name=$SERVER_NAME | $GATE_FIELDS | 备份 /var/backups/yidao-$REMOTE_VERSION-$TS.tar.gz"
