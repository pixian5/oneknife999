# 0.10.78 发版变更清单

- 基线：v0.10.77（69a045e） → HEAD c09ebff
- 提交：9 个；涉及文件：17 个
- 首屏字节变化：74004B → 74004B（+0B）
- bundle 大小变化：main 31598B → 31598B（+0B）；vendor 15916B → 15916B（+0B）；start-map 2041B → 2041B（+0B）
- 破坏性变更：无
- 代码影响面：仅回滚工具、CI 与文档；游戏运行时代码 0 变化，首屏 ±0B

## 变更分类
### feat（1）
- ceb6397 晚回滚自动收尾提交

### fix（1）
- 62a8af8 晚回滚前预检提交身份

### perf（0）
- 无

### chore（7）
- c09ebff 三端门禁接入首屏预算
- 7132029 三端门禁接入静态检查
- 1077ce4 保存 0.10.78 发版与预算计划
- 02cb911 记录镜像补推与门禁复验
- a7e6b36 补记 0.10.77 回滚指纹
- 58cde0f 记录 0.10.77 全链路发版
- 6e6f7df 记录发版 v0.10.77

## 破坏性变更
- 无

## 发版前检查
- `npm run check`：PASS（196 文件、workflow 2/16）
- `npm run test:unit`：307/307 PASS（含首屏预算超限/缺文件负例）
- 干净 clone：`npm ci` + `npm run build` + `check:boot-budget` PASS（74,004B / 74,584B）
- pre-push `release:e2e`：PASS（0.10.77 → 0.10.78，回滚/deploy-guard 正常）

## 发版影响面
- 三端当前版本：本地 0.10.77；HF 0.10.77；Instabox 0.10.77（15:44 冷却中，HTTP 409，版本取冷却前最近一次）
- 本次部署：需要（本地 bump 0.10.77 → 0.10.78；HF 0.10.77 / Instabox 0.10.77 → 0.10.78）
- 回滚命令：`npm run release:rollback -- --to 0.10.77 --yes`
- 备注：Instabox 预计 16:46 左右恢复，真发前先探活；HF 已用 `/VERSION` 独立确认 0.10.77。
