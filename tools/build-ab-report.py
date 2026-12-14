#!/usr/bin/env python3
"""把 0.10.26 基线与 0.10.28 候选的 cold/4G/3G 报告合成单份同机 A/B JSON。

字段统一在顶层 machine / concurrency / ab，网络段只放测量口径与样本，避免下游
再从不同报告里各取一套 machine，重演 2358 与 2383 混用的基线漂移。
"""
import json
import subprocess
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE_4G = ROOT / "dist/measure/0.10.28-20261202-224503/weak-network-0.10.26-4g-finalab.json"
CAND_4G = ROOT / "dist/measure/0.10.28-20261202-231733/weak-network-0.10.28-4g-timer1200-5.json"
BASE_3G = ROOT / "dist/measure/0.10.28-20261202-224527/weak-network-0.10.26-3g-finalab.json"
CAND_3G = ROOT / "dist/measure/0.10.28-20261202-231840/weak-network-0.10.28-3g-timer1200.json"
BASE_COLD = ROOT / "dist/measure/0.10.28-20261202-224542/cold-0.10.26-finalab.json"
CAND_COLD = ROOT / "dist/measure/0.10.28-20261202-231902/cold-0.10.28-timer1200.json"
OFFLINE = ROOT / "dist/offline-resume-0.10.28.json"


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def pct(new, old):
    return round((new - old) / old * 100, 2) if old else None


def weak_section(base, cand):
    bm, cm = base["median"], cand["median"]
    return {
        "rounds": {"baseline": base["meta"]["rounds"], "candidate": cand["meta"]["rounds"]},
        "network": base["meta"]["network"],
        "baseline": {
            "samples_ms": [r["controllable_ms"] for r in base["runs"]],
            "median_ms": bm["controllable_ms"],
            "fcp_median_ms": bm["fcp_ms"],
            "in_game_median_ms": bm["in_game_ms"],
            "menu_median_ms": bm["menu_ms"],
            "js_requests": base["runs"][0]["menu_js_count"],
            "total_requests": bm["menu_requests"],
            "first_screen_kb": bm["first_screen_kb"],
            "errors": sum(r.get("error_count", 0) for r in base["runs"]),
            "report": str(base["meta"]["kind"]),
        },
        "candidate": {
            "samples_ms": [r["controllable_ms"] for r in cand["runs"]],
            "median_ms": cm["controllable_ms"],
            "fcp_median_ms": cm["fcp_ms"],
            "in_game_median_ms": cm["in_game_ms"],
            "menu_median_ms": cm["menu_ms"],
            "js_requests": cand["runs"][0]["menu_js_count"],
            "total_requests": cm["menu_requests"],
            "first_screen_kb": cm["first_screen_kb"],
            "errors": sum(r.get("error_count", 0) for r in cand["runs"]),
            "report": str(cand["meta"]["kind"]),
        },
        "delta_ms": cm["controllable_ms"] - bm["controllable_ms"],
        "delta_pct": pct(cm["controllable_ms"], bm["controllable_ms"]),
    }


def cold_section(base, cand):
    return {
        "rounds": {"baseline": len(base["samples"]), "candidate": len(cand["samples"])},
        "baseline": {
            "samples_ms": base["samples"],
            "median_ms": base["median_ms"],
            "interactive_median_ms": base["interactive_median_ms"],
            "js_requests": base["first_screen"]["js"]["count"],
            "total_requests": base["first_screen"]["requests"],
            "report": str(base["meta"]["kind"]),
        },
        "candidate": {
            "samples_ms": cand["samples"],
            "median_ms": cand["median_ms"],
            "interactive_median_ms": cand["interactive_median_ms"],
            "js_requests": cand["first_screen"]["js"]["count"],
            "total_requests": cand["first_screen"]["requests"],
            "maps_chunk_requests_before_interactive": cand["first_screen"]["mapsChunk"],
            "maps_init_started_before_interactive": [
                r["lazy_maps"]["started_before_interactive"] for r in cand["runs"]
            ],
            "report": str(cand["meta"]["kind"]),
        },
        "delta_ms": cand["median_ms"] - base["median_ms"],
        "delta_pct": pct(cand["median_ms"], base["median_ms"]),
    }


def main():
    base4, cand4 = load(BASE_4G), load(CAND_4G)
    base3, cand3 = load(BASE_3G), load(CAND_3G)
    basec, candc = load(BASE_COLD), load(CAND_COLD)
    offline = load(OFFLINE)

    assert base4["meta"]["machine"]["hostname"] == cand4["meta"]["machine"]["hostname"]
    assert base3["meta"]["machine"]["hostname"] == cand3["meta"]["machine"]["hostname"]
    assert basec["meta"]["machine"]["hostname"] == candc["meta"]["machine"]["hostname"]
    assert base4["meta"]["concurrency"] == cand4["meta"]["concurrency"] == 1

    baseline_head = subprocess.check_output(
        ["git", "-C", "/tmp/oneknife-0.10.26", "rev-parse", "HEAD"], text=True
    ).strip()
    candidate_head = subprocess.check_output(["git", "-C", str(ROOT), "rev-parse", "HEAD"], text=True).strip()

    out = {
        "schema": "oneknife-ab-v1",
        "generated_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "machine": cand4["meta"]["machine"],
        "concurrency": 1,
        "ab": {
            "same_machine": True,
            "baseline": {
                "version": "0.10.26",
                "git_head": baseline_head,
                "worktree": "/tmp/oneknife-0.10.26",
                "url": base4["meta"]["url"],
            },
            "candidate": {
                "version": "0.10.28",
                "git_head": candidate_head,
                "worktree": str(ROOT),
                "url": cand4["meta"]["url"],
            },
        },
        "viewport": "390x844",
        "networks": {
            "cold": cold_section(basec, candc),
            "4g": weak_section(base4, cand4),
            "3g": weak_section(base3, cand3),
        },
        "offline_resume": offline,
        "first_screen": {
            "js_requests": candc["first_screen"]["js"]["count"],
            "js_names": candc["first_screen"]["js"]["names"],
            "js_kb": candc["first_screen"]["js"]["kb"],
            "maps_chunk_in_first_screen": bool(candc["first_screen"]["mapsChunk"]),
            "maps_chunk_lazy_after_interactive": all(
                not r["lazy_maps"]["started_before_interactive"] for r in candc["runs"]
            ),
            "full_maps": 100,
            "maps_chunk_transfer_bytes": candc["runs"][0]["lazy_maps"]["chunk"]["transferSize"],
        },
        "verdict": {
            "4g_zero_regression": cand4["median"]["controllable_ms"] <= base4["median"]["controllable_ms"],
            "4g_under_2358": cand4["median"]["controllable_ms"] <= 2358,
            "3g_improved": cand3["median"]["controllable_ms"] < base3["median"]["controllable_ms"],
            "cold_under_350": candc["median_ms"] <= 350,
            "first_screen_3_js": candc["first_screen"]["js"]["count"] == 3,
            "maps_not_in_first_screen": candc["first_screen"]["mapsChunk"] == 0,
            "offline_resume_3_of_3": offline["all_offline_resumed_same_map"] and offline["all_reconnect_resumed_same_map"],
        },
    }
    path = ROOT / "dist/ab-0.10.26-vs-0.10.28.json"
    path.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("[ab] " + str(path))
    print(json.dumps(out["verdict"], ensure_ascii=False))
    for name in ("cold", "4g", "3g"):
        sec = out["networks"][name]
        print(f"[ab] {name}: baseline={sec['baseline']['median_ms']}ms candidate={sec['candidate']['median_ms']}ms delta={sec['delta_ms']}ms ({sec['delta_pct']}%)")


if __name__ == "__main__":
    main()
