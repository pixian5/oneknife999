# Changelog

## 0.10.64 — 待发布

## [0.10.63] - 2026-12-05

- **三端部署完成**：本地 main、Hugging Face Space（`bfa4af3`）、Instabox（`5152df0`）均为 **0.10.63**；`/VERSION` 一致，HF 与 Instabox 均已完成部署后核对。
- **首屏字节**：7 个 `.br` 合计 **73,059B / 74,000B**，余量 **941B**；7 个首屏请求与 53/53 侧车校验通过。
- **UI 固定等待审计**：**6/14 全部完成、14 个原始点全部落地、剩余 0**；`ui-abyss-hud-gate` 与 `ui-touch-target` 构建后各连跑 3 次 3/3 PASS。
- **abyss 移动端超时根因修复**：移动端改为 `context.addInitScript` 在页面脚本启动前写入测试存档，再一次性导航；不再先载入再 `location.reload()`，避免旧页面自动存档覆盖测试档导致 30s 超时。
- **验证**：`check` PASS（158 文件、0.10.63）、`test:unit` 281/281、`format:check` PASS、`check:boot-budget` PASS。

[0.10.63]: https://github.com/pixian5/oneknife999/releases/tag/v0.10.63
