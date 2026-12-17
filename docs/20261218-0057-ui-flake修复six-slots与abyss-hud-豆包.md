# 0.11.107 — 修两处 UI flake：six-slots 固定「无目标」前提 + abyss-hud 里程碑改条件等待

## 问题

0.11.106 全量 UI 首跑 66/67，唯一红的是 `test:ui:six-slots`：断言「无目标按 6 应提示先锁定」时实际 toast 是「正在进入 雷狱 的施法距离」（单跑 PASS、复跑 67/67）。

根因不是 CSS，而是用例前提不确定：

- `findTarget()` 在 `state.player.targetId` 为空或失效时，会**自动索敌**：挑选 `alive && !npc && !friendly && 距离 < 310` 的最近实体。
- `ui-six-slots.cjs` 进入法师后先连续跑 1440/900/800/390/381/380/360/320/480×320 九档布局断言（约 7 秒），期间怪物可能游走到玩家 310 内（也可能首领召出小怪）。此时按 6，`雷狱` 的范围是 150、自动锁定目标距离 200 之类落在外侧，就走 `resolveSkillCast` 的「目标超距 → 自动接近」分支：弹「正在进入 雷狱 的施法距离」，不扣法力不进冷却（所以资源和冷却断言都过了，只红 toast 文案）。
- 用例原意是测「确实没有任何目标时按 6 的提示」，不应依赖刷怪随机时序。

## 做法（只改用例，运行时代码不变）

`tests/ui-six-slots.cjs` 在按 6 之前、切回 1440×900 之后显式固定前提：

1. `state.player.targetId = null`（清掉残留锁定）；
2. `state.entities.length = 0`（清空场上实体，`findTarget()` 只能返回 `null`）；
3. `testApi.renderAll()` 重绘，并 `assert.equal(clearedEntities, 0)` 自检前提确实成立。

不暂停游戏（暂停时按键会被 input 层拒绝，测不到「先锁定一个目标」路径）；清空后 100ms 内没有立即刷怪逻辑（普通怪 respawn 为 28–45s），前提稳定。

## 问题二（本轮首跑新抓到）：`test:ui:abyss-hud` 里程碑固定等待 180ms 读到旧 DOM

本轮全量 UI 首跑第 4 条 `test:ui:abyss-hud` 红在 `里程碑区域导航错误：走出口切换 ≠ 第 10 层 / 最深 10 层`。原因同属固定等待：`tests/ui-abyss-hud-gate.cjs` 在 `reseedAndReload(milestoneSave)` 并等到 `currentMapId === "abyss-F10"` 后只 `waitForTimeout(180)` 就读 `.region-tip`；宿主机稍忙时 HUD 懒包还没把里程碑文案写进 DOM，读到上一档残留的「走出口切换」。同文件前一段已用条件等待（`#bossAlert.hidden`），这段里程碑没改到。

**做法**：把 `waitForTimeout(180)` 换成 `waitForFunction(() => document.querySelector(".region-tip")?.textContent === "第 10 层 / 最深 10 层", { timeout: 8000 })`；证据：`npm run test:ui:abyss-hud` 单独连跑 **3 次 PASS**。只改用例，运行时代码零改动。

## 证据

- `npm run test:ui:six-slots` 单独连跑 **3 次 PASS**；`npm run test:ui:abyss-hud` 单独连跑 **3 次 PASS**。
- **对抗性复现**：临时在按 6 前往 `state.entities` 塞一只距玩家 200 的敌人（`targetId=null`），旧版用例（`git show HEAD:tests/ui-six-slots.cjs`）稳定报红：`无目标应提示先锁定，实际 "正在进入 雷狱 的施法距离"`，与 0.11.106 全量首跑失败一致；新版用例清空实体后 **PASS**。两个临时副本已删除。
- 全量 UI：首跑在第 4 条 `abyss-hud` 红后中止排查修复，修复后复跑 **67/67（619s，0 重试）**。

## 数字

- 仅改两个 UI 测试文件：`tests/ui-six-slots.cjs` +12 行、`tests/ui-abyss-hud-gate.cjs` 固定等待换条件等待（prettier 后）；运行时逻辑零改动，版本号顺延 rebuild 后首屏 **72,399B / 77,000B（余 4,601B）**（main 33,304B br，brotli 版本号流抖动），critical 8,966B（build 打印 8,967）、deferred 55,007B 均不变，菜单 HTML br 11,384B，开局三包 51,695B br。
- 单测 **466/0**；`npm run check` PASS（files=998 links=1981）；全量 UI **67/67（619s，0 重试）**。

## 遗留

① 裸样式窗口（~0.2s，4G）待拍板（搬外框回 critical 撞 11,000B 上限 / 早点击内联门禁余量 ~10ms）；② 390×844 / 412×915 / 360×780 目标卡 208×66 待拍板；③ 首领名字模板、六项线上玩法数值待拍板；④ 不同选择器间特指度覆盖未自动化；⑤ 0.11.65–107 共 43 版未部署（巡检轮禁部署）。
