#!/usr/bin/env bash
# 发版链端到端自测：临时克隆 + 两个裸仓库模拟 origin/gitcode，真实执行 release:all 与 rollback。
# 用法：bash tools/release-e2e.sh [目标版本] [回滚版本]
# 环境：需要 git、node、npm、python3；不访问真实 HF/Instabox（三端检查指向本地假服务）。
set -u
set -o pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# 每次真跑前清掉旧缓存：成功后重写，失败则保持无缓存，避免旧结果掩盖本次失败。
node "$ROOT/tools/release-e2e-cache.mjs" clear >/dev/null 2>&1 || true
CURRENT_VERSION="$(tr -d '[:space:]' <"$ROOT/VERSION")"
FROM="${2:-$CURRENT_VERSION}"
IFS=. read -r MAJOR MINOR PATCH <<<"$CURRENT_VERSION"
TARGET="${1:-$MAJOR.$MINOR.$((PATCH + 1))}"
if [ "$TARGET" = "$FROM" ]; then
  echo "E2E FAIL at setup target equals from"
  exit 1
fi
# 0.11.215：/tmp 余量不足时不要开工——克隆要 155MB，磁盘打满后 chromium 会静默退出（无任何报错）。
AVAIL_KB="$(df -Pk /tmp | awk 'NR==2{print $4}')"
if [ "${AVAIL_KB:-0}" -lt 1048576 ]; then
  echo "E2E FAIL at setup /tmp 可用 ${AVAIL_KB}KB < 1GB，先清理临时克隆"
  exit 1
fi
TMP="$(mktemp -d /tmp/oneknife999-e2e.XXXXXX)" || {
  echo "E2E FAIL at setup mktemp"
  exit 1
}
WORK="$TMP/work"
SERVER_PID=""

# 0.11.215：临时克隆约 155MB/次，pre-push 每推一次就落一个，历史累积把 /tmp 所在分区打满
# （实测 17 个残留 = 9.6G/9.8G，chromium 起不来、线上 smoke 直接静默退出）。
# 现在默认在退出时清理；只有失败才保留现场（KEEP_TMP=1）。
cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  if [ "${KEEP_TMP:-0}" != "1" ] && [ -n "${TMP:-}" ] && [ -d "$TMP" ]; then
    rm -rf "$TMP" 2>/dev/null || true
  fi
}
trap cleanup EXIT

fail() {
  KEEP_TMP=1
  echo "E2E FAIL at $1 ${2:-}"
  echo "[e2e] 现场保留：$TMP"
  exit 1
}

step() {
  echo "[e2e] $1"
}

step "setup: clone $ROOT -> $WORK"
git clone --shared --no-checkout "$ROOT" "$WORK" >/dev/null 2>&1 || fail setup "clone"
git -C "$WORK" checkout -q HEAD || fail setup "checkout"

# 把当前未提交的改动带入临时副本，测的是本轮代码而不是旧 HEAD。
PATCH="$TMP/worktree.patch"
git -C "$ROOT" diff --binary HEAD >"$PATCH" || fail setup "diff"
if [ -s "$PATCH" ]; then
  git -C "$WORK" apply --whitespace=nowarn "$PATCH" || fail setup "apply worktree diff"
fi
# 目标 tag 可能已由真实发版创建；临时副本里删掉，确保 release:tag 能重新打。
if git -C "$WORK" rev-parse -q --verify "refs/tags/v$TARGET" >/dev/null; then
  git -C "$WORK" tag -d "v$TARGET" >/dev/null 2>&1 || fail setup "delete existing target tag"
fi
git -C "$WORK" config user.name "oneknife999-e2e"
git -C "$WORK" config user.email "e2e@example.invalid"
git -C "$WORK" add -A
if ! git -C "$WORK" diff --cached --quiet; then
  git -C "$WORK" commit -q -m "test: e2e 快照发版工具" || fail setup "snapshot commit"
fi
if [ -d "$ROOT/node_modules" ]; then
  ln -s "$ROOT/node_modules" "$WORK/node_modules" || fail setup "node_modules symlink"
  printf 'node_modules\n' >>"$WORK/.git/info/exclude"
fi

# 两个裸仓库模拟远端，绝不触碰真实 origin/gitcode。
# 用 --shared 从真实仓库播种：假远端直接复用对象库，首次 push 只传增量；
# 若从空仓库开始，单次 push 要打包约 280MB，E2E 会白耗约 60 秒。
git clone -q --shared --bare "$ROOT" "$TMP/origin.git" || fail setup "seed origin"
git clone -q --shared --bare "$ROOT" "$TMP/gitcode.git" || fail setup "seed gitcode"
git -C "$WORK" remote set-url origin "$TMP/origin.git" || fail setup "set origin"
git -C "$WORK" remote add gitcode "$TMP/gitcode.git" || fail setup "add gitcode"

step "setup: seed $FROM history"
SEED_COMMIT="$(git -C "$WORK" rev-parse "v$FROM^{commit}")" || fail setup "missing tag v$FROM"
SEED_TAG_SHA="$(git -C "$WORK" rev-parse "refs/tags/v$FROM")" || fail setup "missing tag object v$FROM"
printf '2026-12-05T00:00:00+08:00\t%s\t%s\t%s\tOK\n' "$FROM" "$SEED_COMMIT" "$SEED_TAG_SHA" >"$WORK/release-history.tsv"
git -C "$WORK" add release-history.tsv
git -C "$WORK" commit -q -m "test: 播种 $FROM 发版历史" || fail setup "seed history commit"
for remote in origin gitcode; do
  git -C "$WORK" push -q "$remote" main || fail setup "push $remote main"
  git -C "$WORK" push -q "$remote" "refs/tags/v$FROM" || fail setup "push $remote tag"
done

# 假三端：同一个本地 HTTP 服务同时冒充 HF 与 Instabox，返回目标版本。
cat >"$TMP/three-end-server.py" <<'PY'
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

version = sys.argv[1]
port_file = sys.argv[2]


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html"):
            body = '<!doctype html><meta charset="utf-8"><script src="main.js"></script>'
            content_type = "text/html; charset=utf-8"
        elif path == "/main.js":
            body = f'const CURRENT_APP_VERSION = "{version}";'
            content_type = "application/javascript"
        else:
            self.send_error(404)
            return
        data = body.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
with open(port_file, "w", encoding="utf-8") as handle:
    handle.write(str(server.server_address[1]))
server.serve_forever()
PY
step "setup: fake three-end server"
python3 "$TMP/three-end-server.py" "$TARGET" "$TMP/three-end.port" >"$TMP/three-end.log" 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 50); do
  [ -s "$TMP/three-end.port" ] && break
  sleep 0.1
done
[ -s "$TMP/three-end.port" ] || fail setup "fake server port"
PORT="$(cat "$TMP/three-end.port")"
export ONEKNIFE_HF_URL="http://127.0.0.1:$PORT"
export ONEKNIFE_INSTABOX_URL="http://127.0.0.1:$PORT"

step "release:all $TARGET (non-dry-run)"
(
  cd "$WORK" || exit 1
  npm run release:all -- "$TARGET" --skip-ui
) >"$TMP/release.log" 2>&1
RC=$?
if [ "$RC" -ne 0 ]; then
  tail -40 "$TMP/release.log" || true
  fail release "exit $RC"
fi
grep -q "ALL OK | $FROM -> $TARGET" "$TMP/release.log" || fail release "missing ALL OK"
grep -q "state cleared" "$TMP/release.log" || fail state "missing state cleared"

TAG="v$TARGET"
TAG_SHA="$(git -C "$WORK" rev-parse "refs/tags/$TAG")" || fail tag "local tag missing"
TAG_COMMIT="$(git -C "$WORK" rev-parse "$TAG^{commit}")" || fail tag "tag commit"
TAG_VERSION="$(git -C "$WORK" show "$TAG:VERSION" | tr -d '\r\n')"
[ "$TAG_VERSION" = "$TARGET" ] || fail tag "tag VERSION=$TAG_VERSION"
for remote in origin.git gitcode.git; do
  R_SHA="$(git --git-dir="$TMP/$remote" rev-parse "refs/tags/$TAG" 2>/dev/null)" || fail tag "$remote missing"
  if [ "$remote" = "gitcode.git" ]; then
    [ "$R_SHA" = "$TAG_SHA" ] || fail tag "$remote sha $R_SHA != $TAG_SHA"
    continue
  fi
  # 0.11.15 起 origin(GitHub) 是 orphan 只读镜像，镜像会把 tag 强制指到自己的镜像 commit，
  # 所以 origin 的 tag sha 与本地必然不同（旧断言要求相等，导致 pre-push 门禁自 0.11.15 起永远红）。
  # 这里改为校验：tag 与镜像 main 同点、VERSION 正确、树内不含 workflow。
  R_COMMIT="$(git --git-dir="$TMP/$remote" rev-parse "refs/tags/$TAG^{commit}" 2>/dev/null)" || fail tag "$remote tag commit missing"
  R_MAIN="$(git --git-dir="$TMP/$remote" rev-parse refs/heads/main 2>/dev/null)" || fail tag "$remote main missing"
  [ "$R_COMMIT" = "$R_MAIN" ] || fail tag "$remote tag $R_COMMIT != mirror main $R_MAIN"
  R_VERSION="$(git --git-dir="$TMP/$remote" show "$R_COMMIT:VERSION" | tr -d '\r\n')"
  [ "$R_VERSION" = "$TARGET" ] || fail tag "$remote tag VERSION=$R_VERSION"
  if git --git-dir="$TMP/$remote" ls-tree -r --name-only "$R_COMMIT" | grep -q '^\.github/workflows/'; then
    fail tag "$remote tag 镜像含 workflow"
  fi
done

# 源分支必须追到发版 HEAD（含 history 提交），否则 Instabox 部署机会报 Could not parse object。
WORK_HEAD="$(git -C "$WORK" rev-parse HEAD)" || fail push "work HEAD missing"
GITCODE_MAIN="$(git --git-dir="$TMP/gitcode.git" rev-parse refs/heads/main 2>/dev/null)" || fail push "gitcode main missing"
[ "$GITCODE_MAIN" = "$WORK_HEAD" ] || fail push "gitcode main $GITCODE_MAIN != HEAD $WORK_HEAD"

# GitHub 是 orphan 只读镜像：main 不应等于源 HEAD，且树内不能含 workflow。
ORIGIN_MAIN="$(git --git-dir="$TMP/origin.git" rev-parse refs/heads/main 2>/dev/null)" || fail mirror "origin main missing"
[ "$ORIGIN_MAIN" != "$WORK_HEAD" ] || fail mirror "origin main 不应等于源 HEAD"
if git --git-dir="$TMP/origin.git" ls-tree -r --name-only "$ORIGIN_MAIN" | grep -q '^\.github/workflows/'; then
  fail mirror "origin 镜像仍含 .github/workflows"
fi

awk -F '\t' -v v="$TARGET" '$2 == v && $5 == "OK" { found = 1 } END { exit found ? 0 : 1 }' \
  "$WORK/release-history.tsv" || fail history "$TARGET OK row missing"

node - "$WORK" "$TARGET" <<'JS' || fail versions "version files mismatch"
const fs = require("node:fs");
const path = require("node:path");
const [root, target] = process.argv.slice(2);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const pkg = JSON.parse(read("package.json"));
const lock = JSON.parse(read("package-lock.json"));
const main = read("game/src/main.js");
const sw = read("game/sw.js");
const packs = JSON.parse(read("game/asset-packs.json"));
const errors = [];
if (read("VERSION").trim() !== target) errors.push("VERSION");
if (pkg.version !== target) errors.push("package.json");
if (lock.version !== target || lock.packages?.[""]?.version !== target) errors.push("package-lock.json");
if (!new RegExp(`CURRENT_APP_VERSION\\s*=\\s*"${target}"`).test(main)) errors.push("game/src/main.js");
if (!new RegExp(`CACHE_VERSION\\s*=\\s*"oneknife999-v${target}"`).test(sw)) errors.push("game/sw.js");
if (packs.version !== target) errors.push("game/asset-packs.json");
if (errors.length) {
  console.error(`版本不一致：${errors.join(", ")}`);
  process.exit(1);
}
JS

[ ! -e "$WORK/release/.all-state.json" ] || fail state "state file still exists"
DIRTY="$(git -C "$WORK" status --porcelain)"
[ -z "$DIRTY" ] || fail clean "工作区未清：$DIRTY"

# 人为把上一版 tag 指到新版本，验证 rollback 真能恢复到 history 记录的 tag sha。
step "rollback: drift $FROM then restore"
git -C "$WORK" tag -f "v$FROM" "$TAG_SHA" >/dev/null 2>&1 || fail rollback "drift tag"
for remote in origin gitcode; do
  git -C "$WORK" push -q --force "$remote" "refs/tags/v$FROM" || fail rollback "drift push $remote"
done
(
  cd "$WORK" || exit 1
  npm run release:rollback -- --to "$FROM" --yes
) >"$TMP/rollback.log" 2>&1
RC=$?
if [ "$RC" -ne 0 ]; then
  tail -40 "$TMP/rollback.log" || true
  fail rollback "exit $RC"
fi
grep -q "ROLLBACK OK" "$TMP/rollback.log" || fail rollback "missing ROLLBACK OK"
[ "$(git -C "$WORK" rev-parse "refs/tags/v$FROM")" = "$SEED_TAG_SHA" ] || fail rollback "local tag not restored"
[ "$(git -C "$WORK" rev-parse "v$FROM^{commit}")" = "$SEED_COMMIT" ] || fail rollback "local commit not restored"
for remote in origin.git gitcode.git; do
  R_SHA="$(git --git-dir="$TMP/$remote" rev-parse "refs/tags/v$FROM" 2>/dev/null)" || fail rollback "$remote tag missing"
  [ "$R_SHA" = "$SEED_TAG_SHA" ] || fail rollback "$remote tag not restored"
done
awk -F '\t' -v v="$FROM" '$2 == v && $5 == "ROLLBACK" { found = 1 } END { exit found ? 0 : 1 }' \
  "$WORK/release-history.tsv" || fail rollback "ROLLBACK history missing"
DIRTY="$(git -C "$WORK" status --porcelain)"
[ -z "$DIRTY" ] || fail rollback "回滚后工作区未清：$DIRTY"

# 负例：HEAD 未推到 gitcode/main 时，部署脚本必须在联网前拒绝，不能靠本地 ref 假阳性。
step "deploy guard: unpushed HEAD must be rejected"
git -C "$WORK" commit -q --allow-empty -m "test: 未推送的部署 HEAD" || fail guard "create unpushed commit"
if (cd "$WORK" && ONEKNIFE_PUBLIC_HOST="http://127.0.0.1:9" INSTABOX_RUN=/bin/true bash tools/deploy-instabox.sh) \
  >"$TMP/deploy-guard.log" 2>&1; then
  fail guard "unpushed HEAD 未被拒绝"
fi
grep -q "还没有推到" "$TMP/deploy-guard.log" || fail guard "缺少源分支未推送报错"
git -C "$WORK" reset -q --hard HEAD^ || fail guard "reset unpushed commit"
DIRTY="$(git -C "$WORK" status --porcelain)"
[ -z "$DIRTY" ] || fail guard "负例后工作区未清：$DIRTY"

# 成功后才写缓存；pre-push 只会在指纹和 HEAD/发布态都匹配时复用。
SOURCE_HEAD="$(git -C "$ROOT" rev-parse HEAD)" || fail ci-attest "source head"
step "cache: write E2E result"
(cd "$ROOT" && node tools/release-e2e-cache.mjs write --tested-root "$WORK" --target "$TARGET" --source-head "$SOURCE_HEAD") || fail cache "write"

echo "E2E OK | $FROM -> $TARGET | tag $TAG_SHA -> $(git -C "$WORK" rev-parse "$TAG^{commit}" | cut -c1-7) | history OK+ROLLBACK | state cleared | deploy-guard OK"
# 给 release:preship 留本机 CI 凭据：记录真实仓库 HEAD，而不是临时快照 commit。
GIT_DIR="$(git -C "$ROOT" rev-parse --absolute-git-dir)" || fail ci-attest "git dir"
SOURCE_DIRTY="$(git -C "$ROOT" status --porcelain --untracked-files=no)"
if [ -n "$SOURCE_DIRTY" ]; then DIRTY_JSON=true; else DIRTY_JSON=false; fi
ATTEST="$GIT_DIR/release-preship-ci.json"
printf '{"sourceHead":"%s","result":"E2E OK","from":"%s","target":"%s","at":"%s","dirty":%s}\n' \
  "$SOURCE_HEAD" "$FROM" "$TARGET" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$DIRTY_JSON" >"$ATTEST" || fail ci-attest "write $ATTEST"
echo "[e2e] CI 凭据：$ATTEST"
echo "[e2e] 现场已清理（失败时才保留；需要保留请设 KEEP_TMP=1）"
