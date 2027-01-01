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
# 0.11.510：汇总行带基线版本。diff 工具在归档自动选档时打一行 `BASELINE 旧 → 新`（首档打 `BASELINE 首档`），
# 这里把它解析出来写进汇总（`1280x800 PASS（0.11.508→0.11.509）`）和收据的 `baselines` 字段 ——
# 不再出现「只看到 PASS 却不知道比的是哪两份归档」（0.11.507 的旧档假绿教训）。
#
# 0.11.512：四档耗时监控。每档严格档前后取 `date +%s%N`，耗时打进日志（`严格档 1280x800 耗时 51234ms` + 合计行），
# 同时写进收据 `durationsMs` / `totalMs`，并把每次 PASS 的摘要追加到 `dist/focus-gate-history.jsonl`（本地趋势，进 .gitignore）。
# 由来：四档门禁约 180–210s，是发布链最重的一步；「再加档位/再加场景前先量清楚现在多慢」不能只靠记忆里的「大概 200 秒」。
#
# 0.11.516：四档严格档两路并行（FOCUS_GATE_JOBS，默认 2；=1 退回串行）。
# 由来：0.11.515 四档 224s、每档 ~55s，剖面里大头是逐场景进场启动与固定等待，2 核上 CPU 大半在等。
# 两路并行后收据/历史新增 `wallMs`（整段严格档墙钟），`totalMs` 仍是各档耗时之和（口径不变，跨版本可比）。
#
# 0.11.519：默认并行从 2 路提到 4 路（四档一次全发，仍可 FOCUS_GATE_JOBS=2/1 降档）。
# 由来：0.11.516–0.11.518 两路墙钟 153.8→156.0→164.3s，单档 75–84s；四路实测两次墙钟 59.95s/63.15s，
# 单档 57–63s（与单档独跑 ~55–80s 基本持平），diff 四档仍 0/0/0/0 —— 大头是定时等待，四条流水叠起来几乎不抢 CPU。
# 内存观测（0.11.519 轮采样）：4GB 机器四路全开期间 free 可用内存最低 2077MB（跑前 3351MB，整体多占约 1.3GB），
# 未见 OOM；如遇低内存环境可退 FOCUS_GATE_JOBS=2。
#
# 用法：
#   bash tools/focus-dump-release.sh                       # 默认四档：1280x800,320x480,844x390,390x844（四路并行）
#   FOCUS_GATE_JOBS=2 bash tools/focus-dump-release.sh     # 限两路并行（低内存机器备选）
#   FOCUS_VIEWPORTS=1280x800,320x480 bash tools/focus-dump-release.sh   # 只跑两档（快速自查）
#   FOCUS_VIEWPORTS=320x480 bash tools/focus-dump-release.sh
#   ORDER_VIEWPORT=390x844 bash tools/focus-dump-release.sh  # 兼容旧用法（单档）
# 0.11.505：跑通后落一张收据 dist/focus-gate.json（产物内容 sha + 视口集合），
# 让第二条部署通道直接复用结果（同一份产物不再被同一道闸验两遍，省约 80s/通道）。
#
# 退出码：0 = 所有档都没有消失站/新增漏站；1 = 有（要人看一眼是不是设计变化）；2 = 环境问题（服务起不来等）
set -u

PORT="${FOCUS_PORT:-4176}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG="$ROOT/.tmp-logs/focus-release-$PORT.log"
mkdir -p "$ROOT/.tmp-logs"

# 0.11.509：传 `--archive` —— 0.11.509 起 focus-audit 的 `--dump` 默认不写门禁归档（防手工探针顶掉基线），
# 只有显式 `--archive` 才更新 dist/focus-dump/<版本>-<视口>.json；发布门禁是唯一该带这个参数的调用点。
#
# 0.11.508：四档一律跑 focus-audit 的默认全量场景（14 个）。
# 0.11.502 起小屏 320×480 沿用了 `qa:order:small` 的 6 场景，当时的理由是「弹层被裁得只剩一两站，全量跑既慢又没额外信息量」；
# 0.11.508 实测推翻了这个假设：全量 14 场景 52s、121 站（6 场景 10s、54 站），
# 而且 title/settings/bestiary/difficulty/item-sheet 等 8 个场景在 320×480 此前完全没进过门禁。
# 四档合计约 225s（仍只在本地跑一次，两条部署通道靠收据复用）。
# 基线：0.11.505 的 320×480 归档已用同版量具在 v0.11.505 worktree 重跑为 14 场景（121 站），diff 0/0/0/0。

# 0.11.506：四档常态化。结果复用（0.11.505）之后每次发布门禁只跑一次，
# 844x390（横屏动作条贴底）与 390x844（竖屏长面板）各约 50s，四档合计约 180s，可以接受。
# 默认值必须与 tools/focus-gate-check.sh 里的默认值一致，否则收据永远对不上（有契约测试盯着）。
VIEWPORTS="${FOCUS_VIEWPORTS:-${ORDER_VIEWPORT:-1280x800,320x480,844x390,390x844}}"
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
DUR_PAIRS=()
TOTAL_MS=0
# 0.11.516：四档严格档改成可并行（0.11.519 起默认 4 路；FOCUS_GATE_JOBS=1 退回旧的逐档串行）。
# 由来：剖面显示每档 ~55s 里大头是每个场景 ~2.2s 的进场启动 + 固定等待，2 核上单进程时 CPU 大半在等；
# 每档用不同视口、各自写自己的 dump/归档文件，互不共享状态，可以同时跑。
# 0.11.519 四路全开实测墙钟 ~60s（两路 ~156–164s），故默认值从 2 提到 4；JOBS>视口数时循环自然只发已有视口。
# 输出顺序仍按视口原顺序收拢（作业日志写文件、批次结束后按序打印），日志格式与串行时逐字一致。
JOBS="${FOCUS_GATE_JOBS:-4}"
case "$JOBS" in ''|*[!0-9]*|0) JOBS=1 ;; esac
WALL_T0="$(date +%s%N)"

run_strict_job() {
  local vp="$1"
  local log="$ROOT/.tmp-logs/focus-release-$vp.log"
  local res="$ROOT/.tmp-logs/focus-release-$vp.res"
  # 0.11.512：每档严格档耗时（毫秒），进日志 / 收据 / 历史
  T0="$(date +%s%N)"
  ORDER_STRICT=1 ORDER_VIEWPORT="$vp" ONEKNIFE_URL="http://127.0.0.1:$PORT/?e2e=1" \
    node tools/focus-audit.cjs --order --archive --dump="$ROOT/.tmp-logs/focus-release-$vp.json" >"$log" 2>&1
  local rc=$?
  T1="$(date +%s%N)"
  VP_MS=$(( (T1 - T0) / 1000000 ))
  printf '%s %s\n' "$rc" "$VP_MS" >"$res"
}

collect_strict_job() {
  local vp="$1"
  VP="$vp"
  local log="$ROOT/.tmp-logs/focus-release-$vp.log"
  local res="$ROOT/.tmp-logs/focus-release-$vp.res"
  local rc=1 ms=0
  if [ -f "$res" ]; then
    read -r rc ms <"$res"
  fi
  echo "[focus-release] 严格档 $VP（默认全量场景）"
  [ -f "$log" ] && cat "$log"
  VP_MS="$ms"
  TOTAL_MS=$(( TOTAL_MS + VP_MS ))
  DUR_PAIRS+=("$VP=${VP_MS}ms")
  echo "[focus-release] 严格档 $VP 耗时 ${VP_MS}ms"
  if [ "$rc" != "0" ]; then
    echo "[focus-release] $VP 严格档没通过（站点/漏站/遮挡等），退出码 $rc"
    AUDIT_FAIL+=("$VP")
  fi
}

STRICT_BATCH=()
STRICT_PIDS=()
flush_strict_batch() {
  local i
  for i in "${!STRICT_PIDS[@]}"; do
    wait "${STRICT_PIDS[$i]}" 2>/dev/null || true
  done
  for VP in "${STRICT_BATCH[@]}"; do
    # collect_strict_job 内部按原变量名 VP/VP_MS 记账，保持 0.11.512 契约里的字面量不变
    collect_strict_job "$VP"
  done
  STRICT_BATCH=()
  STRICT_PIDS=()
}

if [ "$JOBS" -gt 1 ]; then
  echo "[focus-release] 严格档并行 ${JOBS} 路（FOCUS_GATE_JOBS=1 可退回串行）"
fi
for VP in "${VP_LIST[@]}"; do
  VP="$(printf '%s' "$VP" | tr -d ' ')"
  [ -z "$VP" ] && continue
  rm -f "$ROOT/.tmp-logs/focus-release-$VP.res"
  STRICT_BATCH+=("$VP")
  run_strict_job "$VP" &
  STRICT_PIDS+=($!)
  if [ "${#STRICT_BATCH[@]}" -ge "$JOBS" ]; then
    flush_strict_batch
  fi
done
flush_strict_batch

WALL_T1="$(date +%s%N)"
WALL_MS=$(( (WALL_T1 - WALL_T0) / 1000000 ))

stop_server

if [ "${#DUR_PAIRS[@]}" -gt 0 ]; then
  echo "[focus-release] 严格档耗时合计 ${TOTAL_MS}ms（${DUR_PAIRS[*]}）"
fi
if [ "$JOBS" -gt 1 ]; then
  echo "[focus-release] 严格档墙钟 ${WALL_MS}ms（并行 ${JOBS} 路）"
fi

if [ "${#AUDIT_FAIL[@]}" -gt 0 ]; then
  echo "[focus-release] FAIL：这些视口严格档没通过：${AUDIT_FAIL[*]}；diff 不再比"
  exit 1
fi

SUMMARY=()
BASE_PAIRS=()
GATE_FAIL=0
for VP in "${VP_LIST[@]}"; do
  VP="$(printf '%s' "$VP" | tr -d ' ')"
  [ -z "$VP" ] && continue
  echo "[focus-release] 跨版本 diff（$VP 最新两份）"
  # 0.11.510：先收进变量再原样打印，从里面解析 diff 工具打的 `BASELINE 旧 → 新`（或 `BASELINE 首档`）
  DIFF_OUT="$(node tools/focus-dump-diff.mjs "--viewport=$VP")"
  RC=$?
  printf '%s\n' "$DIFF_OUT"
  BASE="$(printf '%s\n' "$DIFF_OUT" | sed -n 's/^BASELINE //p' | head -1)"
  case "$RC" in
    0)
      if [ -n "$BASE" ]; then
        SUMMARY+=("$VP PASS（$BASE）")
        BASE_PAIRS+=("$VP=$BASE")
      else
        SUMMARY+=("$VP PASS")
      fi
      ;;
    *) SUMMARY+=("$VP 有消失站/新增漏站") ; GATE_FAIL=1 ;;
  esac
done

echo "[focus-release] 汇总：${SUMMARY[*]}"
if [ "$GATE_FAIL" = "0" ]; then
  # 0.11.505：写收据，供另一条部署通道复用（sha 或视口集合一变，收据自动失效）
  RECEIPT="${FOCUS_GATE_RECEIPT:-$ROOT/dist/focus-gate.json}"
  ARTIFACT_SHA="$( cd "$ROOT" && find game -type f \( -name '*.js' -o -name '*.html' -o -name '*.json' -o -name '*.css' \) -print0 \
    | sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1 )"
  mkdir -p "$(dirname "$RECEIPT")"
  # 0.11.510：收据增记 `baselines`（视口 → 「旧 → 新」/「首档」），供部署日志/事后审计看比的是哪两份
  BASELINES=""
  if [ "${#BASE_PAIRS[@]}" -gt 0 ]; then
    BASELINES="$(IFS=';'; echo "${BASE_PAIRS[*]}")"
  fi
  # 0.11.512：每档耗时 `1280x800=51234ms;…` → 收据 `durationsMs` / `totalMs`，并追加一行历史 `focus-gate-history.jsonl`
  DURATIONS=""
  if [ "${#DUR_PAIRS[@]}" -gt 0 ]; then
    DURATIONS="$(IFS=';'; echo "${DUR_PAIRS[*]}")"
  fi
  node -e '
    const fs = require("node:fs");
    const path = require("node:path");
    const [file, version, sha, viewports, baselineRaw, durRaw, wallRaw] = process.argv.slice(1);
    const baselines = {};
    for (const part of String(baselineRaw || "").split(";")) {
      const idx = part.indexOf("=");
      if (idx > 0) baselines[part.slice(0, idx)] = part.slice(idx + 1);
    }
    const durationsMs = {};
    for (const part of String(durRaw || "").split(";")) {
      const idx = part.indexOf("=");
      if (idx > 0) durationsMs[part.slice(0, idx)] = parseInt(part.slice(idx + 1), 10) || 0;
    }
    const totalMs = Object.values(durationsMs).reduce((sum, ms) => sum + ms, 0);
    const wallMs = parseInt(wallRaw, 10) || 0;
    const at = new Date().toISOString();
    fs.writeFileSync(file, JSON.stringify({ version, artifactSha: sha, viewports, baselines, durationsMs, totalMs, wallMs, at }, null, 2) + "\n");
    try {
      const history = path.join(path.dirname(file), "focus-gate-history.jsonl");
      fs.appendFileSync(history, JSON.stringify({ version, sha: String(sha).slice(0, 12), viewports, totalMs, wallMs, durationsMs, at }) + "\n");
    } catch (error) {
      // 历史只是趋势记录，写失败不影响门禁结论
    }
  ' "$RECEIPT" "$(cat "$ROOT/VERSION")" "$ARTIFACT_SHA" "$VIEWPORTS" "$BASELINES" "$DURATIONS" "$WALL_MS"
  echo "[focus-release] 收据已写：$RECEIPT（产物 sha ${ARTIFACT_SHA:0:12} · 视口 $VIEWPORTS${BASELINES:+ · 基线 $BASELINES} · 耗时 ${TOTAL_MS}ms）"
  echo "[focus-release] PASS：各视口与上一版相比都没有消失站/新增漏站"
  exit 0
fi
echo "[focus-release] 注意：有消失站或新增漏站，确认是不是设计变化"
exit 1
