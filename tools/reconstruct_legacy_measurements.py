#!/usr/bin/env python3
"""重建 0.10.23 丢失的测量报告（只读副本，不是原始证据）。

背景：0.10.23 的 `dist/weak-network-0.10.23.json` 与 `dist/cold-start-0.10.23.json`
在 0.10.24 测量时被旧版硬编码输出路径覆盖。原始逐轮资源明细无法恢复，只能按
`docs/20261202-1613-0.10.23-手机减负与弱网首屏-豆包.md` 与 README 中已记录的数字重建摘要。

跑法：
    python3 tools/reconstruct_legacy_measurements.py [--force]
输出：dist/measure/legacy-0.10.23/{README.md,weak-network.json,cold-start.json}
文件写为只读（chmod 444），避免后续脚本再次覆盖。
"""
from __future__ import annotations

import argparse
import json
import os
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEGACY = ROOT / "dist" / "measure" / "legacy-0.10.23"
SOURCE_DOC = "docs/20261202-1613-0.10.23-手机减负与弱网首屏-豆包.md"
SOURCE_README = "README.md（0.10.23 段）"


def payloads() -> dict[str, dict]:
    common = {
        "version": "0.10.23",
        "reconstructed": True,
        "readonly": True,
        "source_documents": [SOURCE_DOC, SOURCE_README],
        "reconstructed_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "note": "原始 JSON 被 0.10.24 旧版测量脚本覆盖，本文件仅按文档已记录数字重建，不是原始逐轮证据。",
    }
    weak = {
        **common,
        "kind": "weak-network",
        "samples": {
            "fcp_ms": [1700, 1710, 1710],
            "controllable_ms": [7290, 7320, 7340],
        },
        "median": {
            "fcp_ms": 1710,
            "menu_ms": 6380,
            "in_game_ms": 6700,
            "controllable_ms": 7320,
            "first_screen_kb": 1254,
        },
        "all_moved": True,
        "viewport": "390x844",
        "network": "4G 150ms/1.6Mbps",
        "documented_range": "可交互三轮 7.29/7.32/7.34s；FCP 1.70/1.71/1.71s",
    }
    cold = {
        **common,
        "kind": "cold-start",
        "samples": [287, 286, 355],
        "median_ms": 287,
        "documented_range": "三轮 287/286/355 ms",
    }
    return {"weak-network": weak, "cold-start": cold}


def write_readonly(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.chmod(path, 0o444)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="覆盖已存在的 legacy 文件")
    args = ap.parse_args()
    LEGACY.mkdir(parents=True, exist_ok=True)
    existing = [p for p in LEGACY.glob("*.json") if p.exists()]
    if existing and not args.force:
        raise SystemExit(f"legacy 已存在，未覆盖：{[p.name for p in existing]}；确需重建加 --force")
    for name, data in payloads().items():
        write_readonly(LEGACY / f"{name}.json", data)
        print(f"[legacy] 写入 {LEGACY / (name + '.json')}")
    readme = """# 0.10.23 测量重建副本（只读）

这两个 JSON **不是原始证据**。0.10.24 的旧版 `measure_weak_network.py` /
`measure_cold_start.py` 把输出路径硬编码为 `dist/*-0.10.23.json`，导致 0.10.23 的
逐轮原始报告被覆盖；原始资源明细已不可恢复。

本目录按以下文档中已记录的数字重建摘要，并标记 `reconstructed: true`：

- `docs/20261202-1613-0.10.23-手机减负与弱网首屏-豆包.md`
- `README.md` 的 0.10.23 段

引用 0.10.23 性能数字时，请以文档表格为准；本目录只用于保留一条可追溯的只读快照。
"""
    (LEGACY / "README.md").write_text(readme, encoding="utf-8")
    print(f"[legacy] 说明 {LEGACY / 'README.md'}")


if __name__ == "__main__":
    main()
