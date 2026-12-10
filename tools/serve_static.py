#!/usr/bin/env python3
"""《一刀999》静态站点服务（0.10.24 起带 br/gzip 预压缩协商）。

用法: python3 tools/serve_static.py [port] [root]
- 只监听 127.0.0.1，对外由 cloudflared / Instabox 隧道转发
- 关闭目录列表
- 支持 Range（206），大图片可分片取
- 0.10.24：JS/CSS/JSON/SVG 优先返回同名 .br（brotli），客户端不支持 br 时回退 .gz；
  侧车文件由 tools/precompress.mjs 生成，比源文件旧的一律忽略，避免发版后读到旧压缩包。
- 压缩只针对文本资源；图片保持原文件直出（WebP 已压缩，再压反而变大）。
"""
import os
import re
import sys
from email.utils import parsedate_to_datetime
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")

# 只压这四类文本资源：脚本、样式、数据、矢量图。
COMPRESSIBLE_EXTS = {".js", ".mjs", ".css", ".json", ".svg", ".webmanifest", ".html"}
# 0.10.24 调试开关：ONEKNIFE_COMPRESSION=off 可强制回退到未压缩直出，
# 用于复测「改前/改后」同一文件的传输字节（同一台服务、同一份文件）。
COMPRESSION_MODE = os.environ.get("ONEKNIFE_COMPRESSION", "on").lower()
COMPRESSION_ENABLED = COMPRESSION_MODE not in ("0", "off", "no")
# 复测用：gzip 模式只发 gzip 侧车，用来量「没有 br 时首页还要传多少字节」。
GZIP_ONLY = COMPRESSION_MODE in ("gzip", "gz")


def accepts(header, coding):
    """判断 Accept-Encoding 是否接受某个编码（处理 q=0）。"""
    if not header:
        return False
    for part in header.split(","):
        bits = part.strip().split(";")
        name = bits[0].strip().lower()
        q = 1.0
        for bit in bits[1:]:
            bit = bit.strip()
            if bit.startswith("q="):
                try:
                    q = float(bit[2:])
                except ValueError:
                    q = 1.0
        if name == coding and q > 0:
            return True
        # br 的旧写法有的客户端会发 br;q=1
        if name == "*" and q > 0:
            return True
    return False


def pick_encoding(header):
    """br 优先，其次 gzip；都不支持返回 None。"""
    if GZIP_ONLY:
        return "gzip" if accepts(header, "gzip") else None
    if accepts(header, "br"):
        return "br"
    if accepts(header, "gzip"):
        return "gzip"
    return None


class RangeFile:
    """把读出的字节数限制在 Range 长度内（shutil.copyfileobj 会一直读到 EOF）。"""

    def __init__(self, f, limit):
        self.f = f
        self.left = limit

    def read(self, n=-1):
        if self.left <= 0:
            return b""
        if n is None or n < 0 or n > self.left:
            n = self.left
        chunk = self.f.read(n)
        self.left -= len(chunk)
        return chunk

    def close(self):
        self.f.close()


class Handler(SimpleHTTPRequestHandler):
    # 0.10.29：默认 HTTP/1.0 每个资源都要新建连接，4G 冷缓存下会把 3 个 JS 摊成 3 条 TCP，
    # 还会把图片并发压到 6 条连接上限；生产/Instabox 是 HTTP/1.1+，本地测量必须同口径。
    protocol_version = "HTTP/1.1"
    server_version = "oneknife999-static/1.2"

    def list_directory(self, path):
        # 目录列表会把 src/ 与素材文件名整份暴露出去，直接拒绝
        self.send_error(HTTPStatus.FORBIDDEN, "Directory listing disabled")
        return None

    def end_headers(self):
        path = urlsplit(self.path).path
        # 站点没有版本化文件名，js/css/html 一律 no-cache；图片等素材保留 1 小时缓存。
        if path.endswith(("/", ".html", ".js", ".css")):
            self.send_header("Cache-Control", "no-cache")
        else:
            self.send_header("Cache-Control", "public, max-age=3600")
        # 同一个 URL 会因 Accept-Encoding 返回不同字节，必须告诉缓存分开存。
        if os.path.splitext(path)[1].lower() in COMPRESSIBLE_EXTS:
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def _not_modified(self, mtime):
        since = self.headers.get("If-Modified-Since")
        if not since:
            return False
        try:
            return parsedate_to_datetime(since).timestamp() >= int(mtime)
        except (TypeError, ValueError):
            return False

    def _serve_compressed(self, path):
        """若存在新鲜侧车且客户端接受，直接返回压缩字节。返回文件对象或 None。"""
        if not COMPRESSION_ENABLED:
            return None
        if self.headers.get("Range"):
            # Range 只用于大图片；文本资源压缩后不再支持分片。
            return None
        ext = os.path.splitext(path)[1].lower()
        if ext not in COMPRESSIBLE_EXTS:
            return None
        coding = pick_encoding(self.headers.get("Accept-Encoding", ""))
        if not coding:
            return None
        side = path + (".br" if coding == "br" else ".gz")
        try:
            if not os.path.isfile(side):
                return None
            src_stat = os.stat(path)
            side_stat = os.stat(side)
            # 侧车必须不旧于源文件，否则视为过期，回退未压缩原文件。
            if side_stat.st_mtime < src_stat.st_mtime - 1:
                return None
            if self._not_modified(src_stat.st_mtime):
                # 0.10.29：304 也必须带 Content-Type / Vary。Chrome 在 Page.reload 后
                # 复用内存缓存时会发条件请求，若 304 缺 Content-Type，动态 import()
                # 会把 chunks/maps.js 判成“Failed to fetch dynamically imported module”。
                self.send_response(HTTPStatus.NOT_MODIFIED)
                self.send_header("Content-Type", self.guess_type(path))
                self.send_header("Content-Encoding", coding)
                self.send_header("Last-Modified", self.date_time_string(src_stat.st_mtime))
                self.send_header("Vary", "Accept-Encoding")
                self.end_headers()
                return None
            f = open(side, "rb")
        except OSError:
            return None
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Encoding", coding)
        self.send_header("Content-Length", str(side_stat.st_size))
        self.send_header("Last-Modified", self.date_time_string(src_stat.st_mtime))
        self.end_headers()
        return f

    def send_head(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            # 0.10.40：目录入口也要走预压缩协商，否则 `/` 会绕过 index.html.br，
            # 首屏要多传约 44KB 未压缩 HTML。
            index = os.path.join(path, "index.html")
            if os.path.isfile(index):
                compressed = self._serve_compressed(index)
                if compressed is not None:
                    return compressed
            return super().send_head()
        if not os.path.isfile(path):
            return super().send_head()
        compressed = self._serve_compressed(path)
        if compressed is not None:
            return compressed

        rng = (self.headers.get("Range") or "").strip()
        m = RANGE_RE.match(rng)
        if not m:
            return super().send_head()
        try:
            f = open(path, "rb")
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return None
        try:
            size = os.fstat(f.fileno()).st_size
            first, last = m.groups()
            if first == "":
                if last == "":
                    self.send_error(HTTPStatus.BAD_REQUEST, "Bad Range")
                    f.close()
                    return None
                start, end = max(0, size - int(last)), size - 1
            else:
                start = int(first)
                end = int(last) if last else size - 1
            if start >= size or start > end:
                self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                self.send_header("Content-Range", "bytes */%d" % size)
                self.send_header("Content-Length", "0")
                self.end_headers()
                f.close()
                return None
            end = min(end, size - 1)
            self.send_response(HTTPStatus.PARTIAL_CONTENT)
            self.send_header("Content-Type", self.guess_type(path))
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
            self.send_header("Content-Length", str(end - start + 1))
            self.send_header("Last-Modified", self.date_time_string(os.path.getmtime(path)))
            self.end_headers()
            f.seek(start)
            return RangeFile(f, end - start + 1)
        except Exception:
            f.close()
            raise


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    root = sys.argv[2] if len(sys.argv) > 2 else "."
    httpd = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=root))
    httpd.daemon_threads = True
    print(
        "serving %s on http://127.0.0.1:%d (compression=%s)"
        % (root, port, "on" if COMPRESSION_ENABLED else "off"),
        flush=True,
    )
    httpd.serve_forever()


if __name__ == "__main__":
    main()
