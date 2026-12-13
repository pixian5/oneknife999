# 0.10.64 发版变更清单

- 基线：v0.10.63（507dda9） → HEAD 1eeabe5
- 提交：15 个；涉及文件：15 个
- 首屏字节变化：73059B → 73059B（+0B）
- bundle 大小变化：main 30623B → 30623B（+0B）；vendor 15934B → 15934B（+0B）；start-map 2041B → 2041B（+0B）
- 破坏性变更：无

## 变更分类
### feat（11）
- 1eeabe5 release:all 支持断点续跑并补齐 build 与素材包版本同步
- c20f930 新增 release:all 一键发版与独立 verify
- 2767ccb 新增 release:bump 发版前版本同步
- f022f61 新增 release:rollback 发版回滚入口
- a8b40b5 release:ship 追加发版 history 与查询
- 5e2f947 release:ship 增加 --verify 发版后校验
- b419a73 release:ship 支持复用指向 HEAD 的 tag
- d223f29 新增 release:ship 串行发版入口
- 5875010 新增 release:tag 发版打 tag 闭环
- 38c9c0d 新增 release:preflight 发版前一键验收
- f80dad2 新增三端版本一致性检查

### fix（1）
- 13f0cb4 三端版本改为方向性检查，修复 bump 后 preflight 必失败

### perf（0）
- 无

### chore（3）
- 2fbd2f6 UI 回归失败上传截图与日志 artifact
- 88fab24 首屏字节预算列出七项差额并独立成步
- 220cf54 接入三端版本一致性检查

## 破坏性变更
- 无

## 发版影响面
- 三端当前版本：本地 0.10.63；HF 0.10.63；Instabox 0.10.63
- 本次部署：需要（本地 bump 0.10.63 → 0.10.64；HF 0.10.63 / Instabox 0.10.63 → 0.10.64）
- 回滚命令：`npm run release:rollback -- --to 0.10.63 --yes`
