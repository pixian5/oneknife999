#!/usr/bin/env python3
# 《一刀999》Hugging Face Space 静态部署脚本（0.8.25 起固化，替代手工 upload_folder）。
#
# 背景：手工 upload_folder 曾两次把无 YAML 头的 game/README.md 覆盖到 Space 根，
# 导致 sdk: static 元数据丢失 → CONFIG_ERROR → 全站 404。本脚本固化以下流程：
#   1. 上传 game/ 全部内容（排除 .DS_Store 等 macOS 元数据）
#   2. 上传根 VERSION（保证 /VERSION 可回读）
#   3. 无条件重传带 sdk: static 元数据的 README.md（根治被覆盖问题）
#   4. 清理 Space 上已不在本地的文件（含目录条目过滤，避免误删）
#   5. 输出线上可达性自查结果（首页 + /VERSION）
#
# 用法：
#   pip install huggingface_hub   # 需 huggingface_hub >= 0.23（list_repo_tree 递归）
#   export HF_TOKEN=hf_xxx        # 用户的 HF 访问令牌（write 权限）
#   python3 scripts/deploy-hf.py             # 正式部署
#   python3 scripts/deploy-hf.py --dry-run   # 只打印将删除清单，不上传/不删除
#
# 设计约定：令牌只从环境变量读取，脚本与仓库内均不落盘（见 docs/20261028-1906 进度文档的安全规则）。

import argparse
import os
import sys
import time
import urllib.request

from huggingface_hub import HfApi

REPO_ID = "xbzsb/oneknife999"
REPO_TYPE = "space"
GAME_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "game")
# 根目录必须保留的文件：VERSION 用于线上回读，README 维护 sdk 元数据，index.html 是入口。
# .gitattributes 是 HF 的 LFS 配置，也一并保留。
ROOT_KEEP = {"README.md", ".gitattributes", "VERSION", "index.html"}
# HF 的 YAML front matter：Space 配置的唯一事实源，丢了就 CONFIG_ERROR
SPACE_README = """---
title: 一刀999 · 百图征途
emoji: ⚔️
colorFrom: gray
colorTo: red
sdk: static
pinned: false
license: mit
---

# 一刀999 · 百图征途（浏览器原型）

传奇类 MMORPG 玩法验证原型：十章 100 关、三职业、106 种带独立行为 AI 的怪物、
装备强化/重铸/词缀/套装、难度阶梯与无尽深层。随仓库版本同步部署。

- 直接在浏览器中游玩，进度保存在本机 localStorage（本地存储）。
- 源码：https://gitcode.com/laotongtian/oneknife999
"""


def main() -> int:
    parser = argparse.ArgumentParser(description="部署《一刀999》到 Hugging Face Space")
    parser.add_argument("--dry-run", action="store_true", help="只打印部署计划与将删除清单，不执行上传/删除")
    args = parser.parse_args()

    token = os.environ.get("HF_TOKEN")
    if not token:
        print("错误：未设置 HF_TOKEN 环境变量")
        return 1
    if not os.path.isdir(GAME_DIR):
        print(f"错误：找不到游戏目录 {GAME_DIR}")
        return 1
    # 0.8.36 PWA 版本一致性校验：VERSION / sw.js 缓存键 / main.js 应用版本三处必须同步，
    # 否则 Service Worker 更新语义失效（旧缓存永不失效或每次全量重取）。
    version = open(os.path.join(GAME_DIR, "..", "VERSION")).read().strip()
    sw = open(os.path.join(GAME_DIR, "sw.js"), encoding="utf-8").read()
    main_js = open(os.path.join(GAME_DIR, "src", "main.js"), encoding="utf-8").read()
    if f"oneknife999-v{version}" not in sw:
        print(f"错误：sw.js 的 CACHE_VERSION 未同步到 {version}（发布前手动更新 sw.js 与 main.js）")
        return 1
    if f'CURRENT_APP_VERSION = "{version}"' not in main_js:
        print(f"错误：main.js 的 CURRENT_APP_VERSION 未同步到 {version}")
        return 1
    api = HfApi(token=token)

    # 本地全集与远端清单先算出来；--dry-run 只打印，不执行任何写操作。
    # 注意：根 VERSION 不在 game/ 内，必须列入 ROOT_KEEP，否则会被当成“本地已移除”删掉。
    local = set()
    for root, _dirs, files in os.walk(GAME_DIR):
        for name in files:
            rel = os.path.relpath(os.path.join(root, name), GAME_DIR).replace(os.sep, "/")
            local.add(rel)
    remote = [
        item.path
        for item in api.list_repo_tree(REPO_ID, repo_type=REPO_TYPE, recursive=True)
        if getattr(item, "blob_id", None) is not None  # 只保留文件，跳过目录条目
    ]
    stale = [p for p in remote if p not in local and p not in ROOT_KEEP]
    print("== 部署计划 ==")
    print(f"version={version} local_files={len(local)} remote_files={len(remote)}")
    print(f"根目录保留白名单：{', '.join(sorted(ROOT_KEEP))}")
    print(f"将删除 {len(stale)} 个文件：")
    for rel in stale:
        print(f"  - {rel}")
    if args.dry_run:
        print("DRY-RUN：未上传、未删除、未做线上自查。")
        return 0

    # 1. 上传游戏内容（排除 macOS 元数据；upload_folder 增量，只传有变化的文件）
    print("== 1/5 上传 game/ 内容（增量）==")
    api.upload_folder(
        folder_path=GAME_DIR,
        repo_id=REPO_ID,
        repo_type=REPO_TYPE,
        ignore_patterns=[".DS_Store", "**/.DS_Store"],
        commit_message="部署：同步 game/ 目录（脚本化部署）",
    )

    # 2. 上传根 VERSION：清理白名单只能防止被删，首次部署仍需主动创建。
    print("== 2/5 上传根 VERSION ==")
    api.upload_file(
        path_or_fileobj=(version + "\n").encode("utf-8"),
        path_in_repo="VERSION",
        repo_id=REPO_ID,
        repo_type=REPO_TYPE,
        commit_message=f"部署：同步根 VERSION={version}",
    )

    # 3. 无条件重传 Space 根 README（防 upload_folder 覆盖丢 sdk 元数据——两次踩坑的根治点）
    print("== 3/5 重传带 sdk 元数据的 README ==")
    api.upload_file(
        path_or_fileobj=SPACE_README.encode("utf-8"),
        path_in_repo="README.md",
        repo_id=REPO_ID,
        repo_type=REPO_TYPE,
        commit_message="部署：确保 Space 根 README 的 sdk static 元数据",
    )

    # 4. 清理 Space 上已不在本地的文件（stale 已在部署计划阶段算好）
    print("== 4/5 清理本地已不存在的文件 ==")
    if stale:
        api.delete_files(repo_id=REPO_ID, repo_type=REPO_TYPE, delete_patterns=stale,
                         commit_message=f"部署：清理 {len(stale)} 个已从本地移除的文件")
        print(f"已清理 {len(stale)} 个: {stale[:5]}{'...' if len(stale) > 5 else ''}")
    else:
        print("无多余文件")

    # 5. 自查：等 Space 状态回到 RUNNING 后探测首页与 /VERSION
    print("== 5/5 自查 ==")
    for _ in range(12):
        info = api.space_info(REPO_ID)
        stage = info.runtime.stage if info.runtime else "UNKNOWN"
        if stage == "RUNNING":
            break
        time.sleep(5)
    print(f"Space 状态: {stage} | sdk: {info.sdk}")
    base_url = "https://xbzsb-oneknife999.static.hf.space"
    url = f"{base_url}/index.html"
    version_url = f"{base_url}/VERSION"
    remote_version = ""
    version_status = 0
    try:
        resp = urllib.request.urlopen(url, timeout=30)
        print(f"线上首页: {resp.status}（{url}）")
        with urllib.request.urlopen(version_url, timeout=30) as version_resp:
            version_status = version_resp.status
            remote_version = version_resp.read().decode("utf-8", "replace").strip()
        print(f"线上 VERSION: {version_status} {remote_version}（{version_url}）")
        ok = (
            resp.status == 200
            and info.sdk == "static"
            and version_status == 200
            and remote_version == version
        )
    except Exception as error:
        print(f"线上探测失败: {error}")
        ok = False
    print("部署完成" if ok else "部署完成但自查未通过，请人工检查")
    return 0 if ok else 2


if __name__ == "__main__":
    sys.exit(main())
