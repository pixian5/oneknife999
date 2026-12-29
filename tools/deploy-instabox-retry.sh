#!/usr/bin/env bash
# 0.11.447：Instabox 部署的「冷却自愈」包装器。
#
# 背景：免费沙箱闲置一段时间会被取消发布（根路径 200 但正文 `This URL is not published.`），
# `deploy-instabox.sh` 判到这种状态会退 3。此前只能人工再跑一遍；本脚本把它自动化：
#   - 退 0 → 成功，立刻返回；
#   - 退 3（冷却）→ 等几秒再重发，最多 $ATTEMPTS 次（箱体睡醒需要一次真实上传）；
#   - 其它退出码（构建/校验/网络真错）→ 直接失败，不掩盖真问题。
# 用法：
#   bash tools/deploy-instabox-retry.sh              # 部署当前 HEAD，冷却自动重发
#   bash tools/deploy-instabox-retry.sh <commit>
#   ONEKNIFE_COLD_ATTEMPTS=4 bash tools/deploy-instabox-retry.sh
set -uo pipefail
cd "$(dirname "$0")/.."

ATTEMPTS="${ONEKNIFE_COLD_ATTEMPTS:-3}"
DELAY="${ONEKNIFE_COLD_DELAY:-10}"

for ((attempt = 1; attempt <= ATTEMPTS; attempt++)); do
  echo "[retry] 第 $attempt/$ATTEMPTS 次部署"
  set +e
  bash tools/deploy-instabox.sh "$@"
  rc=$?
  set -e
  if [[ "$rc" == "0" ]]; then
    [[ "$attempt" -gt 1 ]] && echo "[retry] 第 $attempt 次成功（前几次是沙箱冷却，非构建问题）"
    exit 0
  fi
  if [[ "$rc" != "3" ]]; then
    echo "[retry] 部署失败（exit $rc），这是真错误，不再重试" >&2
    exit "$rc"
  fi
  echo "[retry] 命中冷却（exit 3），${DELAY}s 后重新发布唤醒箱体" >&2
  sleep "$DELAY"
done

echo "[retry] 连续 $ATTEMPTS 次都撞上冷却：箱体可能被平台回收，需要人工确认沙箱状态" >&2
exit 3
