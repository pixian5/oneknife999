#!/usr/bin/env python3
# 部署侧车统一入口：HF 与 Instabox 共用同一段 .js.gz 同步/校验逻辑。
#
# 设计边界：
# - 只管理「.js 的 .gz 侧车」，不碰 .br、.css.gz、.html.gz；孤儿清理也只删
#   「没有同名 .js 的 .js.gz」，避免误删其他文本资源的压缩侧车。
# - gzip 固定 level 9、mtime=0，保证同内容重复构建字节稳定。
# - sync 只读写本地/实例目录；http-check 只做公网 GET，不发任何写请求。
#
# 用法：
#   python3 scripts/deploy-sidecars.py sync --root game
#   python3 scripts/deploy-sidecars.py check --root game
#   python3 scripts/deploy-sidecars.py http-check --base-url https://... --root game --version 0.10.55 --require-gzip
#   注：--require-gzip 下 sw.js 允许 identity（宿主 location = 代理），但仍校验 200/哈希/版本。
#
# 退出码：0 全部通过；1 有缺失/哈希不符/孤儿/HTTP 断言失败。

import argparse
import concurrent.futures
import gzip
import hashlib
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def js_files(root: Path):
    return sorted(p for p in root.rglob("*.js") if p.is_file())


def js_gz_files(root: Path):
    return sorted(p for p in root.rglob("*.js.gz") if p.is_file())


def gz_for(src: Path) -> Path:
    return Path(str(src) + ".gz")


def base_for(gz: Path) -> Path:
    # 只用于 *.js.gz：去掉末尾 .gz，得到同名 .js
    return Path(str(gz)[:-3])


def orphan_gz(root: Path):
    return [gz for gz in js_gz_files(root) if not base_for(gz).is_file()]


def read_gzip(path: Path) -> bytes:
    return gzip.decompress(path.read_bytes())


def sync(root: Path) -> int:
    sources = js_files(root)
    if not sources:
        print(f"[sidecars:sync] FAIL root={root} 找不到任何 .js")
        return 1

    rebuilt = 0
    bad = []
    for src in sources:
        target = gz_for(src)
        raw = src.read_bytes()
        expected = sha256(raw)
        packed = gzip.compress(raw, compresslevel=9, mtime=0)
        # 先验证压缩包本身，再原子替换，避免写坏线上侧车。
        if sha256(gzip.decompress(packed)) != expected:
            bad.append(f"{target} 压缩后解压哈希不符")
            continue
        tmp = Path(str(target) + ".tmp")
        tmp.write_bytes(packed)
        os.replace(tmp, target)
        rebuilt += 1

    removed = 0
    for gz in orphan_gz(root):
        gz.unlink()
        removed += 1

    # 收尾全量复验：每个 .js 必须有 .gz，每个 .gz 必须能解压回源文件。
    missing = [src for src in js_files(root) if not gz_for(src).is_file()]
    for gz in js_gz_files(root):
        src = base_for(gz)
        if not src.is_file():
            continue
        try:
            if sha256(read_gzip(gz)) != sha256(src.read_bytes()):
                bad.append(f"{gz} 解压哈希不符")
        except Exception as error:
            bad.append(f"{gz} 解压失败: {error}")

    total = len(js_files(root))
    gz_total = len(js_gz_files(root))
    print(
        f"[sidecars:sync] root={root} js={total} gz={gz_total} "
        f"rebuilt={rebuilt} orphans_removed={removed} "
        f"missing={len(missing)} bad={len(bad)}"
    )
    for item in (missing + bad)[:10]:
        print(f"[sidecars:sync] FAIL {item}")
    if missing or bad:
        return 1
    return 0


def check(root: Path) -> int:
    sources = js_files(root)
    missing = [src for src in sources if not gz_for(src).is_file()]
    orphans = orphan_gz(root)
    bad = []
    for gz in js_gz_files(root):
        src = base_for(gz)
        if not src.is_file():
            continue
        try:
            if sha256(read_gzip(gz)) != sha256(src.read_bytes()):
                bad.append(f"{gz} 解压哈希不符")
        except Exception as error:
            bad.append(f"{gz} 解压失败: {error}")

    print(
        f"[sidecars:check] root={root} js={len(sources)} gz={len(js_gz_files(root))} "
        f"missing={len(missing)} orphan={len(orphans)} bad={len(bad)}"
    )
    for item in (missing + orphans + bad)[:10]:
        print(f"[sidecars:check] FAIL {item}")
    return 0 if not (missing or orphans or bad) else 1


def all_js_rel(root: Path):
    return [p.relative_to(root).as_posix() for p in js_files(root)]


def default_http_files(root: Path):
    files = ["main.js", "vendor.js", "chunks/start-map.js", "chunks/render.js", "sw.js", "src/main.js"]
    chunks = root / "chunks"
    for pattern in ("warrior-*.js", "monster-data-*.js", "render-hud-*.js"):
        for path in sorted(chunks.glob(pattern)):
            if path.name.startswith("render-hud-panels"):
                continue
            rel = path.relative_to(root).as_posix()
            if rel not in files:
                files.append(rel)
    return files


def decode_http_body(body: bytes, encoding: str):
    encoding = (encoding or "").lower()
    if "gzip" in encoding:
        return gzip.decompress(body), True
    if encoding in ("", "identity"):
        return body, False
    raise ValueError(f"不支持的 Content-Encoding: {encoding}")


# `/sw.js` 由 nginx 的 location = 代理返回 text/javascript + identity，不走静态 .gz 侧车。
# 它允许免 gzip，但仍必须通过 200、正文 SHA-256 与版本标记三项断言；不能把例外扩大成不校验。
GZIP_EXEMPT_FILES = {"sw.js"}


def http_one(opener, base: str, root: Path, rel: str, version: str, require_gzip: bool):
    local = root / rel
    if not local.is_file():
        return {"rel": rel, "ok": False, "error": "本地文件不存在"}
    if not gz_for(local).is_file():
        return {"rel": rel, "ok": False, "error": "本地 .js.gz 不存在"}
    url = f"{base}/{urllib.parse.quote(rel, safe='/')}"
    request = urllib.request.Request(
        url,
        headers={
            "Accept-Encoding": "gzip",
            "Cache-Control": "no-cache",
            "User-Agent": "oneknife-deploy-sidecars/1.0",
        },
    )
    try:
        with opener.open(request, timeout=30) as response:
            status = response.status
            encoding = response.headers.get("Content-Encoding", "")
            body = response.read()
        decoded, is_gzip = decode_http_body(body, encoding)
    except Exception as error:
        return {"rel": rel, "ok": False, "error": str(error)}

    local_hash = sha256(local.read_bytes())
    remote_hash = sha256(decoded)
    version_ok = True
    marker = None
    if rel == "sw.js":
        marker = f"oneknife999-v{version}"
    elif rel == "src/main.js":
        marker = f'CURRENT_APP_VERSION = "{version}"'
    if marker is not None:
        try:
            text = decoded.decode("utf-8", "replace")
        except Exception:
            text = ""
        version_ok = marker in text

    # 只有明确列出的文件允许 identity；其他 JS 仍逐个强制 gzip。
    gzip_exempt = require_gzip and rel in GZIP_EXEMPT_FILES and not is_gzip
    gzip_required = require_gzip and not gzip_exempt
    ok = (
        status == 200
        and local_hash == remote_hash
        and version_ok
        and (is_gzip or not gzip_required)
    )
    return {
        "rel": rel,
        "ok": ok,
        "status": status,
        "encoding": encoding or "identity",
        "is_gzip": is_gzip,
        "gzip_exempt": gzip_exempt,
        "local_hash": local_hash[:12],
        "remote_hash": remote_hash[:12],
        "version_ok": version_ok,
        "marker": marker,
        "error": None if ok else "断言不符",
    }


def http_check(
    base_url: str,
    root: Path,
    version: str,
    require_gzip: bool,
    retries: int,
    retry_delay: int,
    files,
    jobs: int = 1,
):
    """公网断言。

    0.11.135：新增 jobs 并发。串行跑 66 个文件在限流箱上要 14 分钟以上，
    部署脚本常常「内容已上线、脚本还没退出」。默认仍 1（向后兼容），
    deploy-instabox.sh 传 --jobs 4；结果顺序按 files 保持，报告可读性不变。
    """
    base = base_url.rstrip("/")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    files = files or default_http_files(root)
    workers = max(1, min(int(jobs or 1), max(1, len(files))))

    def fetch(batch):
        if workers == 1 or len(batch) == 1:
            return [http_one(opener, base, root, rel, version, require_gzip) for rel in batch]
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(workers, len(batch))) as pool:
            # map 保序，报告顺序与 files 一致
            return list(pool.map(lambda rel: http_one(opener, base, root, rel, version, require_gzip), batch))

    # 0.11.136：重试只重跑失败项。旧实现只要有一个 504 就要把 66 个文件整体重扫一遍，
    # 限流箱上单次重试就是 4–5 分钟；现在成功的项一次成败即钉住，重试只打剩下的。
    by_rel = {}
    pending = list(files)
    for attempt in range(1, retries + 2):
        for item in fetch(pending):
            by_rel[item["rel"]] = item
        pending = [rel for rel in files if not by_rel.get(rel, {}).get("ok")]
        if not pending:
            break
        if attempt <= retries:
            print(f"[http] retry {attempt}/{retries}，只重跑 {len(pending)} 个失败项，{retry_delay}s 后重试")
            time.sleep(retry_delay)
    results = [by_rel[rel] for rel in files if rel in by_rel]

    passed = 0
    for item in results:
        if item["ok"]:
            passed += 1
            exempt = " gzip=exempt" if item.get("gzip_exempt") else ""
            print(
                f"[http] OK  {item['rel']} status={item['status']} enc={item['encoding']} "
                f"sha={item['remote_hash']} version={version if item['marker'] else '-'}{exempt}"
            )
        else:
            print(
                f"[http] FAIL {item['rel']} status={item.get('status', '-')} enc={item.get('encoding', '-')} "
                f"sha={item.get('remote_hash', '-')} local={item.get('local_hash', '-')} "
                f"version_ok={item.get('version_ok', '-')} error={item.get('error')}"
            )
    print(
        f"[http] summary base={base} files={len(results)} ok={passed} fail={len(results) - passed} "
        f"require_gzip={int(require_gzip)} version={version}"
    )
    return 0 if passed == len(results) else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="同步并断言 .js.gz 部署侧车")
    sub = parser.add_subparsers(dest="command", required=True)

    p_sync = sub.add_parser("sync", help="重建所有 .js.gz，并清理孤儿 .js.gz")
    p_sync.add_argument("--root", default="game")

    p_check = sub.add_parser("check", help="只读校验 .js.gz 与 .js 一致且无孤儿")
    p_check.add_argument("--root", default="game")

    p_http = sub.add_parser("http-check", help="公网断言 gzip 正文、版本串与本地哈希")
    p_http.add_argument("--base-url", required=True)
    p_http.add_argument("--root", default="game")
    p_http.add_argument("--version", required=True)
    p_http.add_argument("--require-gzip", action="store_true")
    p_http.add_argument("--retries", type=int, default=2)
    p_http.add_argument("--retry-delay", type=int, default=2)
    p_http.add_argument("--all", action="store_true", help="校验 root 下全部 .js；默认只校验 9 个关键入口")
    p_http.add_argument("--files", nargs="*", default=None)
    p_http.add_argument("--jobs", type=int, default=1, help="并发抓取数；默认 1（串行），部署脚本用 4")

    args = parser.parse_args()
    root = Path(args.root).resolve()
    if not root.is_dir():
        print(f"错误：目录不存在 {root}")
        return 1
    if args.command == "sync":
        return sync(root)
    if args.command == "check":
        return check(root)
    files = args.files
    if files is None:
        files = all_js_rel(root) if args.all else default_http_files(root)
    return http_check(
        base_url=args.base_url,
        root=root,
        version=args.version,
        require_gzip=args.require_gzip,
        retries=max(0, args.retries),
        retry_delay=max(0, args.retry_delay),
        files=files,
        jobs=max(0, args.jobs),
    )


if __name__ == "__main__":
    sys.exit(main())
