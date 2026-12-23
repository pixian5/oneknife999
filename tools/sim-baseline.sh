#!/usr/bin/env bash
# 0.11.226：深层三档基线快照。
# 一次性跑「常规 / 烬火 / 灰烬」三档，把每个职业的「平均死 / 区间 / 零死比例 / 清怪·首领·总秒」
# 写成 Markdown 概要到 /home/user/sim-baseline-<VERSION>.md，便于每版发布前后对比。
# 用法：FROM=311 TO=330 CLASSES=warrior,mage,taoist SEEDS=5 npm run sim:baseline
set -uo pipefail
cd "$(dirname "$0")/.."
FROM=${FROM:-311}
TO=${TO:-330}
CLASSES=${CLASSES:-warrior,mage,taoist}
SEEDS=${SEEDS:-5}
VERSION=$(cat VERSION)
OUT=${OUT:-/home/user/sim-baseline-$VERSION.md}

: > "$OUT"
echo "# 深层基线 $VERSION · F$FROM–F$TO · $CLASSES · $SEEDS 种子" >> "$OUT"
echo "" >> "$OUT"

for tier in normal ember ashen; do
  echo "== $tier ==" >&2
  RAW=$(DIFFICULTY=$tier node tools/abyss-play-sim.mjs --from="$FROM" --to="$TO" --classes="$CLASSES" --seeds="$SEEDS" 2>&1)
  echo "## $tier" >> "$OUT"
  echo '```' >> "$OUT"
  echo "$RAW" | grep -E "^(warrior|mage|taoist)：" >> "$OUT"
  echo '```' >> "$OUT"
  echo "" >> "$OUT"
  echo "$RAW" > "/home/user/sim-baseline-raw-$VERSION-$tier.log"
done

echo "WROTE $OUT"
