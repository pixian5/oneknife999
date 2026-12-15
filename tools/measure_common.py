#!/usr/bin/env python3
"""测量报告统一归档：dist/measure/<版本>-<时间戳>/。

0.10.25 起所有性能测量必须走这里，禁止再写死 dist/<指标>-<版本>.json：
- 每次运行独立目录，附 git HEAD、分支、构建时间、运行参数；
- 自动保留最近 10 份运行目录（按修改时间），legacy-* 目录不参与清理；
- 报告 JSON 顶层带 meta，同时写一份 meta.json，便于外部脚本读取。
"""
from __future__ import annotations

import json
import os
import platform
import socket
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MEASURE_ROOT = ROOT / "dist" / "measure"
KEEP_RUNS = 10


def _git(args: list[str]) -> str:
    """执行 git 并返回单行结果；仓库异常时返回空串，不影响测量本身。"""
    try:
        return subprocess.check_output(["git", *args], cwd=ROOT, text=True, stderr=subprocess.DEVNULL).strip()
    except Exception:  # noqa: BLE001
        return ""


def project_version() -> str:
    return (ROOT / "VERSION").read_text(encoding="utf-8").strip()


def machine_snapshot() -> dict:
    """记录测量时的机器负载，避免把跨时点数字当成同机 A/B。"""
    try:
        load1, load5, load15 = os.getloadavg()
    except OSError:
        load1 = load5 = load15 = None
    return {
        "hostname": socket.gethostname(),
        "platform": platform.platform(),
        "cpu_count": os.cpu_count(),
        "load1": round(load1, 2) if load1 is not None else None,
        "load5": round(load5, 2) if load5 is not None else None,
        "load15": round(load15, 2) if load15 is not None else None,
    }


def ab_snapshot() -> dict:
    """同机 A/B 对照字段：明确 baseline/candidate 的版本与 HEAD。"""
    baseline_head = os.environ.get("ONEKNIFE_AB_BASELINE_HEAD", "").strip()
    baseline_version = os.environ.get("ONEKNIFE_AB_BASELINE_VERSION", "").strip()
    candidate_head = os.environ.get("ONEKNIFE_AB_CANDIDATE_HEAD", "").strip() or _git(["rev-parse", "HEAD"])
    candidate_version = os.environ.get("ONEKNIFE_AB_CANDIDATE_VERSION", "").strip() or project_version()
    return {
        "same_machine": bool(baseline_head),
        "baseline_version": baseline_version or None,
        "baseline_git_head": baseline_head or None,
        "candidate_version": candidate_version,
        "candidate_git_head": candidate_head or None,
    }


def build_time() -> tuple[str, int]:
    """构建时间取游戏运行文件的最大 mtime；APK/侧车重打后也会刷新。"""
    candidates = [ROOT / "game" / "index.html", ROOT / "game" / "game.css", ROOT / "game" / "sw.js", ROOT / "game" / "manifest.webmanifest"]
    candidates += list((ROOT / "game" / "src").glob("*.js"))
    existing = [p for p in candidates if p.is_file()]
    if not existing:
        return "", 0
    newest = max(existing, key=lambda p: p.stat().st_mtime)
    ts = newest.stat().st_mtime
    return datetime.fromtimestamp(ts).astimezone().isoformat(timespec="seconds"), int(ts * 1000)


def meta(kind: str, extra: dict | None = None) -> dict:
    built_at, built_epoch = build_time()
    data = {
        "kind": kind,
        "version": project_version(),
        "measured_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "git_head": _git(["rev-parse", "HEAD"]),
        "git_branch": _git(["rev-parse", "--abbrev-ref", "HEAD"]),
        "git_dirty": bool(_git(["status", "--porcelain"])),
        "build_time": built_at,
        "build_epoch_ms": built_epoch,
        "machine": machine_snapshot(),
        "concurrency": max(1, int(os.environ.get("ONEKNIFE_MEASURE_CONCURRENCY", "1") or 1)),
        "ab": ab_snapshot(),
    }
    if extra:
        data.update(extra)
    return data


def _new_run_dir(version: str) -> Path:
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    base = MEASURE_ROOT / f"{version}-{stamp}"
    candidate = base
    seq = 2
    while candidate.exists():
        candidate = Path(f"{base}-{seq}")
        seq += 1
    candidate.mkdir(parents=True)
    return candidate


def prune_runs(keep: int = KEEP_RUNS) -> list[str]:
    """只清理 <版本>-<时间戳> 运行目录，保留最近 keep 份；legacy 与手工目录不动。"""
    if not MEASURE_ROOT.is_dir():
        return []
    runs = []
    for p in MEASURE_ROOT.iterdir():
        if not p.is_dir() or p.name.startswith("legacy-"):
            continue
        parts = p.name.split("-", 1)
        if len(parts) != 2 or not parts[0].count("."):
            continue
        runs.append(p)
    runs.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    removed = []
    for old in runs[keep:]:
        for child in sorted(old.rglob("*"), reverse=True):
            if child.is_file() or child.is_symlink():
                child.unlink()
            elif child.is_dir():
                child.rmdir()
        old.rmdir()
        removed.append(old.name)
    return removed


def write_measurement(kind: str, payload: dict, out: str | None = None, extra_meta: dict | None = None) -> Path:
    """写一份测量报告，返回报告文件路径。out 仅用于兼容旧命令，仍会补 meta。"""
    version = project_version()
    if out:
        target = Path(out)
        if not target.is_absolute():
            target = ROOT / target
        run_dir = target.parent
        run_dir.mkdir(parents=True, exist_ok=True)
        report = target
    else:
        run_dir = _new_run_dir(version)
        report = run_dir / f"{kind}.json"
    data = {"meta": meta(kind, extra_meta), **payload}
    report.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    (run_dir / "meta.json").write_text(json.dumps(data["meta"], ensure_ascii=False, indent=2), encoding="utf-8")
    removed = prune_runs()
    print(f"[measure] 输出 {report}", flush=True)
    if removed:
        print(f"[measure] 清理旧报告 {len(removed)} 份：{', '.join(removed)}", flush=True)
    return report


if __name__ == "__main__":
    # 手动查看当前会写到哪个目录、meta 长什么样。
    print(json.dumps(meta(sys.argv[1] if len(sys.argv) > 1 else "manual"), ensure_ascii=False, indent=2))
