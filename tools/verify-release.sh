#!/usr/bin/env bash
# 0.10.33 发布验收入口：先跑全量静态/单测/素材，再校验固定口径 P95 报告。
# 说明：P95 报告必须由 tools/p95_release_gate.py 在空载窗口先测好；
# 这里只消费报告，不在验收时重新跑测量，避免构建/测试污染空载窗口。
set -euo pipefail
cd "$(dirname "$0")/.."

REPORT="${ONEKNIFE_P95_REPORT:-}"
if [[ -z "$REPORT" ]]; then
  REPORT="$(find dist/measure -name p95-release-gate.json -type f 2>/dev/null | sort | tail -1 || true)"
fi
if [[ -z "$REPORT" || ! -f "$REPORT" ]]; then
  echo "错误：找不到 P95 报告，先跑 python3 tools/p95_release_gate.py" >&2
  exit 1
fi

echo "== 全量验证 =="
npm run verify
echo "== 固定口径 P95 门禁（2500ms，2250ms 只记录） =="
python3 tools/verify_release.py --p95-report "$REPORT"
echo "VERIFY-RELEASE PASS"
