#!/usr/bin/env python3
"""线上存活检查：/VERSION + 首屏 7 个 .br 的状态与字节。

断言：
1. HF / Instabox 的 /VERSION 均为 200，正文等于仓库 VERSION。
2. 首屏 7 个 .br 均为 200，且各自字节、合计字节等于 tools/boot-budget.json 基线。
3. 7 请求口径不含 render-hud-panels（面板懒 chunk）。

任一失败打印「哪一处、实测 vs 期望」，进程退出码 1。
"""
from __future__ import annotations

import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT / "game"
BUDGET_PATH = ROOT / "tools" / "boot-budget.json"
VERSION_PATH = ROOT / "VERSION"
HOSTS = [
    ("HF", "https://xbzsb-oneknife999.static.hf.space"),
    ("Instabox", "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech"),
]
USER_AGENT = "oneknife999-prod-health/1.0"


def load_expected_files() -> tuple[dict, list[dict], int]:
    config = json.loads(BUDGET_PATH.read_text(encoding="utf-8"))
    exact = [
        ("main", "main.js.br"),
        ("vendor", "vendor.js.br"),
        ("start-map", "chunks/start-map.js.br"),
        ("render", "chunks/render.js.br"),
    ]
    globs = [
        ("warrior", "warrior-*.js.br"),
        ("monster-data", "monster-data-*.js.br"),
        ("render-hud", "render-hud-*.js.br"),
    ]
    files: list[dict] = []
    for key, rel in exact:
        path = GAME / rel
        if not path.is_file():
            raise FileNotFoundError(f"本地缺少 {rel}")
        files.append({"key": key, "path": rel, "size": path.stat().st_size})
    for key, pattern in globs:
        matches = sorted((GAME / "chunks").glob(pattern))
        if key == "render-hud":
            matches = [path for path in matches if not path.name.startswith("render-hud-panels")]
        if len(matches) != 1:
            names = ", ".join(path.name for path in matches) or "无"
            raise RuntimeError(f"{key} 匹配到 {len(matches)} 个文件，期望 1 个：{names}")
        path = matches[0]
        files.append(
            {
                "key": key,
                "path": path.relative_to(GAME).as_posix(),
                "size": path.stat().st_size,
            }
        )
    total = sum(item["size"] for item in files)
    baseline = int(config["baselineBytes"])
    if total != baseline:
        raise RuntimeError(f"本地 7 请求合计 {total}B，不等于 boot-budget.json 基线 {baseline}B")
    return config, files, total


def fetch(url: str) -> tuple[int, bytes, str, str]:
    request = Request(url, headers={"User-Agent": USER_AGENT, "Cache-Control": "no-cache"})
    try:
        with urlopen(request, timeout=25) as response:
            return response.status, response.read(), response.geturl(), ""
    except HTTPError as error:
        return error.code, error.read(), url, f"HTTP {error.code}"
    except URLError as error:
        return 0, b"", url, f"URLError: {error.reason}"
    except Exception as error:  # noqa: BLE001 - 健康检查要报告任意网络异常
        return 0, b"", url, f"{type(error).__name__}: {error}"


def check_host(
    label: str,
    base: str,
    expected_version: str,
    files: list[dict],
    baseline: int,
) -> list[str]:
    base = base.rstrip("/")
    errors: list[str] = []
    print(f"\n== {label} {base} ==")

    status, body, _, error = fetch(f"{base}/VERSION")
    actual_version = body.decode("utf-8", "replace").strip()
    version_ok = status == 200 and actual_version == expected_version
    if version_ok:
        print(f"OK   /VERSION status={status} body={actual_version!r}（期望 200 + {expected_version}）")
    else:
        detail = f"error={error} " if error else ""
        print(
            f"FAIL /VERSION {detail}status={status} body={actual_version!r}"
            f"（期望 200 + {expected_version}）"
        )
        errors.append(f"{label} /VERSION")

    def check_file(item: dict) -> tuple[dict, int, int, str]:
        status_code, content, _, fetch_error = fetch(f"{base}/{item['path']}")
        return item, status_code, len(content), fetch_error

    with ThreadPoolExecutor(max_workers=7) as pool:
        results = list(pool.map(check_file, files))

    remote_total = 0
    for item, status_code, size, fetch_error in results:
        expected_size = int(item["size"])
        remote_total += size
        ok = status_code == 200 and size == expected_size
        if ok:
            print(f"OK   /{item['path']} status={status_code} bytes={size}（期望 200 + {expected_size}B）")
            continue
        detail = f"error={fetch_error} " if fetch_error else ""
        print(
            f"FAIL /{item['path']} {detail}status={status_code} bytes={size}"
            f"（期望 200 + {expected_size}B）"
        )
        errors.append(f"{label} /{item['path']}")

    if remote_total == baseline:
        print(f"OK   合计 bytes={remote_total}（期望 {baseline}B）")
    else:
        print(f"FAIL 合计 bytes={remote_total}（期望 {baseline}B）")
        errors.append(f"{label} 合计")

    print(f"{label} 结果：{'PASS' if not errors else 'FAIL'}（本入口 {len(errors)} 处失败）")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="检查 HF 与 Instabox 的线上版本和首屏字节")
    parser.add_argument(
        "--expected-version",
        help="覆盖期望版本（仅用于失败路径演练；默认读取仓库 VERSION）",
    )
    args = parser.parse_args()

    try:
        repo_version = VERSION_PATH.read_text(encoding="utf-8").strip()
        expected_version = args.expected_version or repo_version
        config, files, total = load_expected_files()
    except Exception as error:  # noqa: BLE001 - 本地事实源异常也直接失败
        print(f"[prod-health] 本地校验失败：{type(error).__name__}: {error}")
        return 2

    print(f"[prod-health] 仓库 VERSION={repo_version!r}；期望 VERSION={expected_version!r}；本地 7 请求合计={total}B")
    print(f"[prod-health] 期望门限基线={config['baselineBytes']}B；不含 {config['excluded']}")
    all_errors: list[str] = []
    for label, base in HOSTS:
        all_errors.extend(check_host(label, base, expected_version, files, int(config["baselineBytes"])))

    print(f"\n[prod-health] 结果：{'PASS' if not all_errors else 'FAIL'}；失败 {len(all_errors)} 处")
    if all_errors:
        print("[prod-health] 失败清单：" + "；".join(all_errors))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
