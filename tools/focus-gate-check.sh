#!/usr/bin/env bash
# 0.11.505：门禁结果复用（gate receipt）。
# 由来：`qa:release-gate` 两档要 79s，而腾讯云与 Instabox 两条部署通道跑的是**同一份产物**，
# 于是同一道闸对同一份字节验两遍，单次发布白花约 160s。
# 做法：门禁跑通后落一张收据 `dist/focus-gate.json`（含产物内容 sha、视口集合、版本、时间），
# 部署前先问这张收据「是不是就是这份产物」。是就复用，不是就老老实实重跑。
#
# 用法（部署脚本里调用）：
#   bash tools/focus-gate-check.sh            # 退出 0 = 可复用；1 = 必须重跑
#   bash tools/focus-gate-check.sh --summary  # 0.11.511：只读收据并打印一行摘要（不判复用）：
#                                             #   sha=<12位> views=<档数> baselines=<旧→新|首档|逐视口>
#                                             #   部署脚本把这一行拼进 DEPLOY OK/PASS 日志；收据缺失/坏掉时给占位 sha=? views=? baselines=?
#   FOCUS_GATE_FORCE=1                        # 强制重跑（调试/怀疑收据时）
#
# 产物 sha 口径：`game/` 下所有文本资源（js/html/json/css）的文件名 + 内容哈希再哈希。
# 二进制（webp 等）不参与——门禁量的是 DOM 与键盘可达性，只关心代码与结构。
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RECEIPT="${FOCUS_GATE_RECEIPT:-$ROOT/dist/focus-gate.json}"

artifact_sha(){
  ( cd "$ROOT" && find game -type f \( -name '*.js' -o -name '*.html' -o -name '*.json' -o -name '*.css' \) -print0 \
      | sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1 )
}

# 调试/测试用：直接打印当前产物 sha，不判收据
if [ "${1:-}" = "--print-sha" ]; then
  artifact_sha
  exit 0
fi

# 0.11.511：收据摘要（部署日志用）。只读收据、不算产物哈希、不判复用；收据缺失/坏 JSON 给占位，退出码恒为 0。
# 箭头两侧去空格（`0.11.509 → 0.11.510` → `0.11.509→0.11.510`），方便整段当日志字段 grep；
# 各视口基线一致时折叠成一个（四档门禁是常态），不一致才逐视口列出 `1280x800:…,320x480:…`。
if [ "${1:-}" = "--summary" ]; then
  node -e '
    const fs = require("node:fs");
    try {
      const r = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      const norm = (v) => String(v || "").replace(/\s*→\s*/g, "→");
      const entries = Object.entries(r.baselines || {});
      const uniq = [...new Set(entries.map(([, v]) => norm(v)))];
      const bstr = uniq.length === 0 ? "unknown" : uniq.length === 1 ? uniq[0] : entries.map(([k, v]) => `${k}:${norm(v)}`).join(",");
      const views = String(r.viewports || "").split(",").filter(Boolean).length;
      process.stdout.write(`sha=${String(r.artifactSha || "").slice(0, 12)} views=${views} baselines=${bstr}`);
    } catch (error) {
      process.stdout.write("sha=? views=? baselines=?");
    }
  ' "$RECEIPT"
  exit 0
fi

CURRENT_SHA="$(artifact_sha)"
# 默认档位必须与 tools/focus-dump-release.sh 一致（同一份收据用同一个视口集合去校验）
VIEWPORTS="${FOCUS_VIEWPORTS:-1280x800,320x480,844x390,390x844}"
if [ "$VIEWPORTS" = "all" ]; then
  VIEWPORTS="1280x800,320x480,844x390,390x844"
fi

if [ "${FOCUS_GATE_FORCE:-0}" = "1" ]; then
  echo "[gate-reuse] FOCUS_GATE_FORCE=1，强制重跑门禁"
  exit 1
fi

if [ ! -f "$RECEIPT" ]; then
  echo "[gate-reuse] 没有收据（$RECEIPT），需要跑门禁"
  exit 1
fi

RECEIPT_SHA="$(node -e 'try{process.stdout.write(String(JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).artifactSha||""))}catch(e){process.stdout.write("")}' "$RECEIPT")"
RECEIPT_VIEWS="$(node -e 'try{process.stdout.write(String(JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).viewports||""))}catch(e){process.stdout.write("")}' "$RECEIPT")"

if [ -z "$RECEIPT_SHA" ]; then
  echo "[gate-reuse] 收据格式不认识，需要跑门禁"
  exit 1
fi

if [ "$RECEIPT_SHA" != "$CURRENT_SHA" ]; then
  echo "[gate-reuse] 产物变了（收据 ${RECEIPT_SHA:0:12} ≠ 当前 ${CURRENT_SHA:0:12}），需要跑门禁"
  exit 1
fi

if [ "$RECEIPT_VIEWS" != "$VIEWPORTS" ]; then
  echo "[gate-reuse] 视口集合不同（收据 $RECEIPT_VIEWS ≠ 当前 $VIEWPORTS），需要跑门禁"
  exit 1
fi

echo "[gate-reuse] 复用门禁结果：产物 sha ${CURRENT_SHA:0:12} 与视口 $VIEWPORTS 都与收据一致"
exit 0
