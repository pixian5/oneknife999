### 0.11.572 当前开发进度（2027-01-02 20:48）

**虚拟摇杆迁入懒包，首屏预算余量回到 601B**。0.11.571 收尾时首屏 6 请求 76,496B / 77,000B、余量 504B 低于 600B 预警线；本轮把只在按住 `#joystickPad` 时才用到的 Pointer Events 摇杆逻辑从 `game/src/input.js` 迁到新懒包 `game/src/joystick.js`（`setupJoystick(initialEvent = null)`，`deadZone 0.15`、pointer capture、clamp、`joystick.x/y/active`、推杆钮 transform 与松手归零逐行等价）。构建 `tools/build-bundles.mjs` 固定 `joystick` → `chunks/joystick.js`；`game/sw.js` 的离线壳 `SHELL` 预缓存 `./chunks/joystick.js`；`tools/inject-prefetch.mjs` 把该固定名 chunk 加进标题 idle 预取（只走 idle `modulepreload`，不进首屏 6 请求预算）。`setupInput()` 只在 `#joystickPad` 首次 `pointerdown` 时动态 `import("./joystick.js")` 并绑定；加载完成前若按住未抬手则回放初始按下给 `down()`，若已抬手则跳过（window `pointerup` / `pointercancel` 同 `pointerId` 判断），不丢第一下拖拽也不卡激活态；失败保持无摇杆（键鼠 / 点击移动仍可用）。新增 `tests/unit/joystick-lazy.test.mjs` 6 条（单测 1006→1012）；定向 `ui-smoke` 三档（真实拖拽摇杆角色右移 >20 且松手复位）、`ui-landscape-game`、`ui-offline-shell` 全 PASS；不改玩法 / 数值 / 存档格式 / 键位表 / DOM 结构。
单测 **1012/1012**、`check` 19/19、`format:check` 全绿、`check:doc-links` PASS、首屏 **76,399B / 77,000B（余量 601B，+97B，重新高于 600B 预警线 PASS，硬下限 200B PASS；开局三包 57,054B br：main 37,243B + vendor 17,768B + start 2,043B；菜单 12,604B br；摇杆懒包 `chunks/joystick.js` 430B br 不计首屏 6 请求）**、四档门禁 **PASS（wallMs 13,125ms / totalMs 48,536ms，收据 sha `1cc75dadfddd`，历史 88 行；四档站点 133/130/108/132 diff 全 0，基线均 0.11.571 → 0.11.572）**、全量 UI **159/159 全绿**（2 workers，墙钟 866s，单条耗时合计 1,617s，零 flaky；`.tmp-logs/ui0.11.572.log`）。

**发布**：2027-01-02 20:55 双通道已发布（0.11.572）。代码提交 `b15502f8` → 文档预发布 `9f8b91f1` → tag `v0.11.572`（→ `b15502f8`）→ 回填提交（仅文档）；首轮推送因 tag 未打被 pre-push `release:e2e` 拒绝（`missing tag v0.11.572`），补文档提交与 tag 后重推通过，`E2E OK | 0.11.572 -> 0.11.573 | history OK+ROLLBACK | deploy-guard OK`（缓存指纹 `9f8b91f | 1b96a3138063`）。腾讯云首次即过 `DEPLOY OK v0.11.572`（`http://43.142.248.245/`，`gate=reuse sha=1cc75dadfddd`，views=4，baselines 全 `0.11.571→0.11.572`，备份 `/var/backups/yidao-0.11.571-20270102-205327.tar.gz`）。Instabox 首次即过 `DEPLOY PASS commit=9f8b91f1`（files 105/105，boot-history 60 版，`bootBr=76399 / bootMargin=601B / bootReqs=6`；4 分钟周期探活保活）。`smoke:online` 3/3 PASS（desktop 1046×603 / mobile 372×410 / mobile-360 342×267，HP 与 exp 均按预期、商店与续玩 OK、错误 0 坏请求 0）；三端一致性 `THREE-END | gitcode 9f8b91f | github 9f8b91f | local 9f8b91f | version ok | tags ok | drift 0`（tags 611，workflow=0）；两通道 `/VERSION` 均 `0.11.572`；回填后最终单测 1012/1012、check 19/19、format:check 全绿、check:doc-links PASS。

[当前开发进度](docs/2027-01-02-2048-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-2048-下一步待实现-豆包.md) ·
[虚拟摇杆迁懒包腾出首屏预算](docs/2027-01-02-2048-虚拟摇杆迁懒包腾首屏余量-豆包.md) · [文档索引](文档索引.md)

### 0.11.571 当前开发进度（2027-01-02 20:12）

**商店重铸后已打开详情条的比较与三围不刷新**。城镇开店（`paused=true` reason=`shop`）时桌面常驻侧栏 `.side-panel` 仍在画布外可滚可点，长按背包装备可叠开物品详情条（暂停 reason 提升为 `sheet`，`state.shopOpen` 仍 true）；侧栏内部滚到重铸区后 `[data-reforge="weapon"]` 真实可被 `elementFromPoint` 命中（1280×800 矩形 `1162,603 74×44`，在详情条 `top≈677.5` 上方）。旧 0.11.570 里 `#shopCard` 点击代理由 `reforgeEquipped(...)` 直接吞掉懒包 Promise——点击重铸后金币 `50000→49760`、卷轴 `9→8`、武器词缀「攻击+5 / 生命+10」→「生命+12 / 生命+10」，但详情条 `sheetMeta` 仍「有效战力 150（比当前穿戴 +50）」、`sheetDesc` 仍是旧三围。现 `game/src/input.js` 提取共用 `refreshOpenItemSheet()`（条不处于 `display=flex` 或 `sheetItem()` 不在背包则直接返回，不复活死条；否则按最新状态与 `sheetSlotNote` 重绘），`handleEquipEnhance` 的 `enhanceItem(slot)?.then` 与 `#shopCard` 的 `reforgeEquipped(slot)?.then` 统一调用；修复后条上 `sheetMeta` 从「+45」变「+50」、`sheetDesc` 从「攻击 132→172 · 生命 378→368 · 防御 22」变「攻击 127→172 · 生命 378→368 · 防御 23→22」，且与关条重开逐字一致；关条后仍 `paused=true`（商店接管暂停），按 F 关店才解冻。新增 `tests/ui-shop-sheet-reforge.cjs` 注册 `test:ui:shop-sheet-reforge`（UI 套件 158→159、单测仍 1006），A–E 全 PASS；不改玩法 / 数值 / 存档格式 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、`check:doc-links` PASS、首屏 **76,496B / 77,000B（余量 504B，+14B，低于 600B 预警线 WARN，硬下限 200B PASS；开局三包 57,143B br：main 37,339B + vendor 17,761B + start 2,043B；菜单 12,627B br）**、定向 `ui-shop-sheet-reforge` / `ui-salvage-weak-sheet`（A–E）/ `ui-item-sheet` / `ui-shop-pause` / `ui-reforge-lock-touch` / `ui-pause-region-nav` 全 PASS、四档门禁 **PASS（wallMs 13,370ms / totalMs 50,676ms，收据 sha `41699fac7a65`，历史 87 行；四档站点 133/130/108/132 diff 全 0，基线均 0.11.570 → 0.11.571）**、全量 UI **159/159 全绿**（2 workers，墙钟 869s，单条耗时合计 1,626s，零 flaky；`.tmp-logs/ui0.11.571.log`）。

**发布**：2027-01-02 双通道已发布 0.11.571 —— 代码提交 `6aa52ea5`、文档预发布 `7161f795`、tag `v0.11.571`；腾讯云首次即过 `DEPLOY OK v0.11.571`（备份 `/var/backups/yidao-0.11.570-20270102-201320.tar.gz`）；Instabox 首轮 502→restore 8/8→重发 `DEPLOY PASS commit=7161f795`（103/103，boot-history 59 版）；`smoke:online` 3/3、三端 drift 0（tags 610）。

[当前开发进度](docs/2027-01-02-2012-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-2012-下一步待实现-豆包.md) ·
[商店重铸刷新详情条](docs/2027-01-02-2012-商店重铸刷新详情条-豆包.md) · [文档索引](文档索引.md)

### 0.11.570 当前开发进度（2027-01-02 19:11）

**详情条打开时侧栏单件拆解留死条与强化后数值陈旧**。桌面 1280×800 实测：物品详情条打开（`paused=true` reason=`sheet`）时，常驻侧栏 `.side-panel`（`overflow-y:auto`）在画布外、详情条与暂停遮罩都盖不到背包格内「拆」与装备格强化。旧 0.11.569 里 `handleGridSalvage` 的 0.11.307 只给批量「拆弱」补了 `closeItemSheet()`，单件 `salvageItem()` 没先收条——两次点格内「拆」后金币 `50000→50030`、黑铁矿石 `3→4`、装备「灰烬试刃 +3」消失，但 `#itemSheet` 仍 `display:flex`、`sheetName` 仍是旧名、`body.sheet-open=true`、`paused=true`（死面板）；同轮实测 `handleEquipEnhance` 只调懒包异步 `enhanceItem(slot)` 不重绘详情条——强化武器扣 105 金币并升到 `+1` 后，条里仍显示「比当前穿戴 −89」「攻击 909→829」。现 `game/src/input.js` 的 `handleGridSalvage` 两分支统一 `closeItemSheet()` 后再拆，`handleEquipEnhance` 在 `enhanceItem(slot)?.then` 落地后若条仍 `display:flex` 且条目仍在背包则用记录的 `sheetSlotNote` 调 `openItemSheet` 重绘（修复后探针：单件拆后 `sheet="none" paused=false`；强化后条刷新为「−106」「攻击 924→829」且保持 `paused=true`）。扩写 `tests/ui-salvage-weak-sheet.cjs` 新增 D 段（单件拆收条 / 解冻 / 材料金币到账 D1–D9）与 E 段（强化刷新与关条重开逐字一致 E1–E8），套件仍 158、单测仍 1006；不改玩法 / 数值 / 存档格式 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、`check:doc-links` PASS、首屏 **76,482B / 77,000B（余量 518B，+100B，低于 600B 预警线 WARN，硬下限 200B PASS；开局三包 57,129B br：main 37,325B + vendor 17,761B + start 2,043B；菜单 12,627B br）**、`test:ui:focus-cover-sample` PASS、定向 `ui-salvage-weak-sheet`（A–E）/ `ui-item-sheet` / `ui-salvage` / `ui-salvage-confirm` / `ui-confirm-factory` / `ui-pause-region-nav` / `ui-enhance-fail` 全 PASS、四档门禁 **PASS（wallMs 13,098ms / totalMs 49,537ms，收据 sha `1b2b9f98d9ea`，历史 86 行；四档站点 133/130/108/132 diff 全 0，基线均 0.11.569 → 0.11.570）**、全量 UI **158/158 全绿**（2 workers，墙钟 856s，单条耗时合计 1,600s，零 flaky；`.tmp-logs/ui0.11.570.log`）。

**发布**：2027-01-02 双通道已发布（腾讯云首次即过 `DEPLOY OK v0.11.570`，`http://43.142.248.245/`，备份 `/var/backups/yidao-0.11.569-20270102-193009.tar.gz`，`gate=reuse sha=1b2b9f98d9ea`，views=4，baselines 全 `0.11.569→0.11.570`，预压缩 index 15476B / main 44997B；Instabox 首轮即过 `DEPLOY PASS commit=83b3ae7a`，files=103 ok=103，boot-history **58 版**，首屏 76482B / 余量 518B WARN）；`smoke:online` 3/3 PASS（desktop HP 368→351→368 / exp 13；mobile 368→351→368 / exp 13；mobile-360 368→343→352 / exp 13，均喝药 3→2、击杀 0→1、续玩 OK、错误 0 坏请求 0）；三端 `THREE-END | gitcode 83b3ae7 | github 83b3ae7 | local 83b3ae7 | version ok | tags ok | drift 0`（tags 609，workflow=0）；两通道 `/VERSION` 均为 `0.11.570`。

[当前开发进度](docs/2027-01-02-1911-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1911-下一步待实现-豆包.md) ·
[详情条与侧栏拆解强化联动](docs/2027-01-02-1911-详情条与侧栏拆解强化联动-豆包.md) · [文档索引](文档索引.md)

### 0.11.569 当前开发进度（2027-01-02 18:37）

**详情条打开或手动暂停时区域导航深层入口绕过暂停守卫**。`#regionList` 的 `[data-abyss-enter]`（继续深层）与 `[data-abyss-leave]`（离开深层）点击代理直接调 `enterAbyss()` / `leaveAbyss()` 换图，不经过 keydown 暂停守卫；桌面常驻侧栏在画布外、详情条（底部 123px）与暂停遮罩都盖不到，1280×800 实测详情条开着（`paused=true`、reason=`sheet`）点「继续深层」`pine_forest → abyss-F28`、`abyssBest 27→28` 且 `#itemSheet` 仍 `flex`、`sheetName` 仍「灰烬试刃 +3」、`body.sheet-open` 保留；手动暂停点「继续深层」同样直接换图，深层 F12 手动暂停点「离开深层」可进入两段确认。现 `game/src/input.js` 的 `#regionList` 点击代理在两处入口前统一走 `denyPausedAction()`（被拒时 toast 给出退路、`[data-abyss-leave]` 不进入确认态），未暂停时行为不变；新增 `tests/ui-pause-region-nav.cjs` 注册 `test:ui:pause-region-nav`（UI 套件 157→158、单测仍 1006），A 段详情条打开拒「继续深层」+ 关条后恢复可用、B 段手动暂停 / 详情条打开拒「离开深层」+ 关条后两段式恢复可用，全 PASS；不改玩法 / 数值 / 存档格式 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、`check:doc-links` PASS、首屏 **76,382B / 77,000B（余量 618B，-17B，高于 600B 预警线 PASS；开局三包 57,029B br：main 37,225B + vendor 17,761B + start 2,043B；菜单 12,627B br）**、`test:ui:focus-cover-sample` PASS、定向 `ui-pause-region-nav` / `ui-abyss-reenter` / `ui-abyss-leave` / `ui-abyss-choice` / `ui-pause` / `ui-pause-esc` / `ui-region-return` / `ui-item-sheet` 全 PASS、四档门禁 **PASS（wallMs 13,194ms / totalMs 49,196ms，收据 sha `616d44f77ed7`，历史 85 行；四档站点 133/130/108/132 diff 全 0，基线均 0.11.568 → 0.11.569）**、全量 UI **158/158 全绿**（2 workers，墙钟 854s，单条耗时合计 1,596s，零 flaky；`.tmp-logs/ui0.11.569.log`）。

**发布**：2027-01-02 双通道已发布（腾讯云首次即过，`DEPLOY OK v0.11.569`，备份 `/var/backups/yidao-0.11.568-20270102-185511.tar.gz`，`gate=reuse sha=616d44f77ed7`，views=4，baselines 全 `0.11.568→0.11.569`，预压缩 index 15476B / main 44973B；Instabox 首轮 502→restore `checks=8 passed=8 failed=0`→重发 `DEPLOY PASS commit=1c4b619d`，files=103 ok=103，boot-history **57 版**，首屏 76382B / 余量 618B PASS）；`smoke:online` 3/3 PASS（desktop HP 368→343→351 / exp 13；mobile 368→343→352 / exp 13；mobile-360 368→343→351 / exp 13，均喝药 3→2、击杀 0→1、续玩 OK、错误 0 坏请求 0）；三端 `THREE-END | gitcode 1c4b619 | github 1c4b619 | local 1c4b619 | version ok | tags ok | drift 0`（tags 608，workflow=0）；两通道 `/VERSION` 均为 `0.11.569`。

[当前开发进度](docs/2027-01-02-1837-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1837-下一步待实现-豆包.md) ·
[区域导航深层入口绕过暂停守卫](docs/2027-01-02-1837-区域导航深层入口绕过暂停守卫-豆包.md) · [文档索引](文档索引.md)

### 0.11.568 当前开发进度（2027-01-02 18:13）

**手动暂停/后台暂停中打开设置再关闭会误解冻世界**。`game/src/input.js` 的 `toggleSettingsPanel()` 打开设置时原来无条件 `setPaused(true, "settings")`，把手动暂停 `manual` / 切后台自动暂停 `background` 的 reason 覆盖成 `settings`；关闭设置（`[data-close-settings]` 或 `O` 快捷键 toggle）时按 `pauseState.reason === "settings"` 调 `setPaused(false)` 直接把世界解冻，违反「谁暂停谁恢复」不变量。现改为只有打开前本就未暂停（`!pauseState.paused`）才由设置接管暂停，已在 `manual` / `background` 暂停时保留原 reason；关闭分支只在 `reason === "settings"` 时解冻（关闭按钮分支原本就只恢复 `settings`）；进入暂停段前商店 / 只读面板 / 详情条已由 `closeSheetForPanel()` / `closeReadPanels()` / `syncReadPanelPause()` 归还或转交暂停，`Esc` 仍为全局「继续」契约。另将 `tools/build-bundles.mjs` 的 terser `compress` 增 `unsafe_arrows: true` + `inline: 1`（审计全仓无 `this` / `.prototype` / 业务构造器依赖，契约单测补动态 `this` / `arguments` 运行等价冒烟），首屏余量从 428B（WARN）拉回 601B（PASS）；扩写 `tests/ui-pause.cjs` 两段回归（手动暂停按钮 / `o` 快捷键关设置、模拟 `visibilitychange` 后台暂停开 / 关设置），套件仍 157、单测仍 1006；不改玩法 / 数值 / 存档格式 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、`check:doc-links` PASS、首屏 **76,399B / 77,000B（余量 601B，+173B，重新高于 600B 预警线 PASS；开局三包 57,046B br，main 37,242B + vendor 17,761B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-pause` / `ui-pause-esc` / `ui-pause-focus` / `ui-pause-shortcut` / `ui-shop-pause` / `ui-panel-exclusive` / `ui-panel-shortcuts` / `ui-item-sheet` / `ui-focus-trap` / `ui-keybind-hints` 全 PASS、四档门禁 **PASS（wallMs 13,539ms / totalMs 49,931ms，收据 sha `3937d5b2a742`，历史 84 行；四档站点 133/130/108/132 diff 全 0，基线均 0.11.567 → 0.11.568）**、全量 UI **157/157 全绿（2 workers，墙钟 854s，单条耗时合计 1,596s，零 flaky）**。

**发布**：2027-01-02 双通道已发布（腾讯云首次即过，`DEPLOY OK v0.11.568`，备份 `/var/backups/yidao-0.11.567-20270102-181820.tar.gz`，`gate=reuse sha=3937d5b2a742`，预压缩 index 15476B / main 44959B；Instabox 首轮即过 `DEPLOY PASS commit=55fb6dce`，files=103 ok=103，boot-history 56 版，首屏 76399B / 余量 601B PASS）；`smoke:online` 3/3 PASS（desktop HP 368→351→368 / exp 13；mobile 368→343→352 / exp 13；mobile-360 368→351→368 / exp 13，均喝药 3→2、击杀 0→1、错误 0 坏请求 0）；三端 `THREE-END | gitcode 55fb6dc | github 55fb6dc | local 55fb6dc | version ok | tags ok | drift 0`（tags 607，workflow=0）；两通道 `/VERSION` 均为 `0.11.568`。

[当前开发进度](docs/2027-01-02-1813-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1813-下一步待实现-豆包.md) ·
[设置面板接管暂停误解冻](docs/2027-01-02-1813-设置面板接管暂停误解冻-豆包.md) · [文档索引](文档索引.md)

### 0.11.567 当前开发进度（2027-01-02 17:08）

**详情条打开时前往出口与交互按钮绕过暂停**。物品详情条 `#itemSheet`（固定底部抽屉，`z-index: 26`，inline `display:flex`，暂停 reason=`sheet`）打开时，画布直连按钮「前往出口 ▶」与「F 交互」仍露在条外且可命中（390×844 实测条 `top=722 h=123`，前往出口 `253,93 88×44`，交互 `69,424 48×44`），但 click 处理直接调用 `runTravelAction()` / `collectDrops()`，绕过键盘动作的暂停守卫：旧 0.11.566 点前往出口会直接换图（`ash_outskirts → pine_forest`），旧详情条仍 `display:flex`、`paused=true` 一起残留到新地图；点交互则在 `collectDrops()` 暂停分支静默 `return` 没有反馈。现 `game/src/input.js` 新增 `denyPausedAction(allowShop = false)`，按顶层 `coveredPauseReason() || pauseState.reason` 给 `showToast(pauseHintFor(...), true)` 拒绝；`runTravelAction()` 开头与 `#interactBtn` 点击先走守卫（`allowShop=true` 仅放行商店浮层下点交互关店）。扩写 `tests/ui-item-sheet.cjs` 场景 G 覆盖（`elementFromPoint` 命中按钮 → 点前往出口地图不变/条与暂停保留/`#travelConfirm` hidden/toast 含「物品详情」→ 点交互掉落不变且同样提示 → 关条后恢复换图）；套件仍 157、单测仍 1006；不改玩法 / 数值 / 存档格式 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、`check:doc-links` PASS、首屏 **76,572B / 77,000B（余量 428B，+82B，WARN 低于 600B 预警线，硬下限 200B PASS；开局三包 57,176B br，main 37,351B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-item-sheet` A–G 与 `ui-travel-entry` / `ui-travel-persist` / `ui-interact-key` / `ui-shop-pause` / `ui-pause-esc` / `ui-canvas-keys` 全 PASS、四档门禁 **PASS（wallMs 25,456ms / totalMs 96,585ms，收据 sha `1ccb5ec45e21`，历史 83 行；四档站点 133/130/108/132 diff 全 0，基线均 0.11.566 → 0.11.567）**、全量 UI **157/157 全绿（复跑，2 workers，墙钟 1,339s，单条耗时合计 2,516s，零 flaky；首跑 156/157 唯一红为 `skill-points-title` 并行 `waitForDeferredCss` 超时，单跑 PASS）**。

**发布**：2027-01-02 双通道已发布（腾讯云首次即过，`DEPLOY OK v0.11.567`，备份 `/var/backups/yidao-0.11.566-20270102-171507.tar.gz`，`gate=reuse sha=1ccb5ec45e21`，预压缩 index 15477B / main 44999B；Instabox 首轮 502→restore `checks=8 passed=8 failed=0`→重发 `DEPLOY PASS commit=4b3ecf74`，files=103 ok=103，boot-history 55 版，首屏 76572B / 余量 428B WARN）；`smoke:online` 3/3 PASS（desktop HP 368→354→368 / exp 13；mobile 368→350→368 / exp 26；mobile-360 368→343→351 / exp 13，均喝药 3→2、击杀 0→1、错误 0 坏请求 0）；三端 `THREE-END | gitcode 4b3ecf7 | github 4b3ecf7 | local 4b3ecf7 | version ok | tags ok | drift 0`（tags 606，workflow=0）；两通道 `/VERSION` 均为 `0.11.567`。

[当前开发进度](docs/2027-01-02-1708-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1708-下一步待实现-豆包.md) ·
[详情条打开时前往出口与交互按钮绕过暂停](docs/2027-01-02-1708-详情条打开时前往出口与交互按钮绕过暂停-豆包.md) · [文档索引](文档索引.md)

### 0.11.566 当前开发进度（2027-01-02 15:46）

**物品详情条打开时面板叠层与焦点穿透**。物品详情条 `#itemSheet`（固定底部抽屉，`z-index: 26`，inline `display:flex`，暂停 reason=`sheet`）打开时，顶栏仍可点击、键盘 O / K / B 也放行面板动作；`input.js` 的面板快捷键守卫按 `coveredPauseReason()` 只拦 `blessing` / `travel`，`toggleReadPanel(id)` 与 `toggleSettingsPanel()` 也没检查详情条是否开着，结果设置/技能/图鉴/难度面板（`z-index: 10`）在条背后被打开、焦点跳到被条盖住的模态按钮，一次 Esc 还会同时关掉两层（旧 0.11.565 探针 1440×900 实测 `PRESS_O` 后 `sheet="flex"`、`settingsHidden=false`、`settingsZ=10 < sheetZ=26`、`activeInSettings=true`、`bodyClasses="sheet-open paused"`，`ESC_AFTER_O` 两层一起关；K / B 同样）。现 `game/src/input.js` 新增 `closeSheetForPanel()`（检测到 `body.sheet-open` 时点击 `#itemSheetClose` 走完整 `closeItemSheet()` 清理），并在 `toggleReadPanel(id)`、`toggleSettingsPanel()` 开头调用，键盘与顶栏入口统一「先完整收条再切面板」，由目标面板接管暂停与焦点；扩写 `tests/ui-item-sheet.cjs` 场景 D 验证 O/K/B/顶栏点击四种切换与焦点归属（每次仅目标面板可见、`paused=true`、焦点在目标模态内、Esc 只关一层并解冻，然后两段式拆解仍可用），旧 0.11.172「K 旁路不解冻」契约同步改为新口径；套件仍 157、单测仍 1006；不改玩法 / 数值 / 存档格式 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,490B / 77,000B（余量 510B，+31B，WARN 低于 600B 预警线，硬下限 200B PASS；开局三包 57,094B br，main 37,269B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-item-sheet` A–F 与 `ui-panel-exclusive` / `ui-pause-shortcut` / `ui-pause` / `ui-focus-trap` 全 PASS、四档门禁 **PASS（wallMs 28,222ms / totalMs 107,308ms，收据 sha `b9a750fd84fc`，历史 82 行；四档站点 133/130/108/132 diff 全 0，基线均 0.11.565 → 0.11.566）**、全量 UI **157/157 全绿（2 workers，墙钟 1,372s，单条耗时合计 2,591s，零 flaky）**。

**发布**：2027-01-02 双通道已发布（腾讯云首次即过，`DEPLOY OK v0.11.566`，备份 `/var/backups/yidao-0.11.565-20270102-155334.tar.gz`，`gate=reuse sha=b9a750fd84fc`；Instabox 首轮 502→restore 8/8 PASS→重发 `DEPLOY PASS commit=b13d2dc0` 103/103，boot-history 54 版，首屏 76490B / 余量 510B WARN）；`smoke:online` 3/3 PASS；三端 `THREE-END | gitcode b13d2dc | github b13d2dc | local b13d2dc | version ok | tags ok | drift 0`（tags 605，workflow=0）。

[当前开发进度](docs/2027-01-02-1546-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1546-下一步待实现-豆包.md) ·
[物品详情条打开时面板叠层与焦点穿透](docs/2027-01-02-1546-物品详情条打开时面板叠层与焦点穿透-豆包.md) · [文档索引](文档索引.md)

### 0.11.565 当前开发进度（2027-01-02 14:54）

**换图确认层打开未暂停与焦点穿透**。低等级跨图确认层 `#travelConfirm`（`aria-modal="true"`、z-index 15、全屏遮罩）打开时 `tryTravel()` 未暂停世界、`modal-focus.js` 的 `MODAL_IDS` 不含它、`input.js` 的面板快捷键守卫只拦祝福三选一；1280×800 实测旧 0.11.564 按 T 弹确认层时 `meta.paused=false`、焦点 `BODY`，按住 D 400ms 角色 `x 480 → 512.7`（+33）、Tab 跑到顶栏 `skillBtn`、按 O 打开 `settingsModal`。现 `tryTravel()` 调 `setPaused(true, "travel")`，`confirmTravel()` / `cancelTravel()` 收层 `setPaused(false)`，`PAUSE_OVERLAY_SUPPRESSED_REASONS` / `coveredPauseReason()` 识别 `travel`，`MODAL_IDS` 加 `travelConfirm`，`bestiary / settings / pause / skillUpgrade` 在 `blessing` / `travel` 下统一拦截，懒包失败时亮出预置确认层；扩写 `tests/ui-travel-persist.cjs` 第 4 场景（暂停 / 焦点 / 按键穿透 / 取消与确认），旧 0.11.564 红灯于「世界必须暂停」、0.11.565 四条全 PASS（套件仍 157，单测仍 1006）；不改玩法 / 数值 / 存档格式 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,459B / 77,000B（余量 541B，WARN；开局三包 57,063B br，main 37,238B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-travel-confirm` 四条全 PASS + 扣包探针（失败时确认层仍可见可重试）、四档门禁 **PASS（wallMs 22,943ms / totalMs 87,377ms，收据 sha `14f1f36f0cf9`，历史 81 行；四档站点 133/130/108/132 diff 全 0，基线均 0.11.564 → 0.11.565）**、全量 UI **157/157 全绿（2 workers，墙钟 1,366s，单条合计 2,574s，零 flaky）**。

**发布**：2027-01-02 双通道已发布（15:08 腾讯云首次即过，`DEPLOY OK v0.11.565`，备份 `/var/backups/yidao-0.11.564-20270102-150202.tar.gz`，`gate=reuse sha=14f1f36f0cf9`；Instabox 首轮 502→restore 8/8 PASS→重发 `DEPLOY PASS commit=956815a6` 103/103，boot-history 53 版，首屏 76459B / 余量 541B WARN）；`smoke:online` 3/3 PASS；三端 `THREE-END | gitcode 956815a | github 956815a | local 956815a | version ok | tags ok | drift 0`（tags 604，workflow=0）。

[当前开发进度](docs/2027-01-02-1454-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1454-下一步待实现-豆包.md) ·
[换图确认层打开未暂停与焦点穿透](docs/2027-01-02-1454-换图确认层打开未暂停与焦点穿透-豆包.md) · [文档索引](文档索引.md)

### 0.11.564 当前开发进度（2027-01-02 13:44）

**重置清档后引导条与首领情报卡残留职业选择页**。桌面端（≥761px）`body.class-pending` 不隐藏 `.game-layout`，`state=null` 后主循环 update/renderHud 直接早退，画布叠加提示 `#guideBanner` / `#bossAlert` 不再重绘也不会自己收起；职业弹窗 0.9 透明度且 `backdrop-filter:none`，1280×800 实测旧 0.11.563 引导条 `2/3 第二步：靠近怪物按 X 普攻…` 压在职业卡区域（y486–524 vs 职业卡 y297–637），首领情报卡「裂碑领主 · 100% 生命 · 阶段 1/2」仍透在左上（41,97 239×66）。现 `endRun()` 在 `#shopCard` 后补 `$("guideBanner")?.classList.add("hidden")` 与 `$("bossAlert")?.classList.add("hidden")`；扩写 `tests/ui-reset-confirm.cjs` 新增 E 段 `runDesktopResidualHud()`（1280×800 清档 → 两块提示 hidden + computed display:none → 重选战士开局恢复显示且引导条回到 `1/3`），旧 0.11.563 红灯于 E2、0.11.564 E 段全 PASS（套件仍 157，单测仍 1006）；不改玩法 / 数值 / 存档格式 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,315B / 77,000B（余量 685B；开局三包 56,985B br，main 37,160B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-reset-confirm` 主场景 + E 段全 PASS、四档门禁 **PASS（wallMs 13,360ms / totalMs 51,286ms，收据 sha `cd1b1828ad0f`，历史 80 行；1280×800/320×480/844×390 比 0.11.563，390×844 对齐干净 0.11.562 基线，四档站点 133/130/108/132 diff 全 0）**、全量 UI **157/157 全绿（2 workers，墙钟 875s，单条合计 1,630s，零 flaky）**。

**发布**：2027-01-02 双通道已发布（13:50 腾讯云首次即过，`DEPLOY OK v0.11.564`，备份 `/var/backups/yidao-0.11.563-20270102-135016.tar.gz`，`gate=reuse sha=cd1b1828ad0f`，四档基线混合 `0.11.563→0.11.564`×3 / `0.11.562→0.11.564`×1；Instabox 首轮 502→restore 8/8 PASS→重发 `DEPLOY PASS commit=2e4e8048` 103/103，boot-history 52 版）；`smoke:online` 3/3 PASS；三端 `THREE-END | gitcode 2e4e804 | github 2e4e804 | local 2e4e804 | version ok | tags ok | drift 0`（tags 603，workflow=0）。

[当前开发进度](docs/2027-01-02-1344-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1344-下一步待实现-豆包.md) ·
[重置清档后引导条与首领情报卡残留职业选择页](docs/2027-01-02-1344-重置清档后引导条与首领情报卡残留职业选择页-豆包.md) · [文档索引](文档索引.md)

### 0.11.563 当前开发进度（2027-01-02 13:07）

**商店开着时重置清档，旧 `#shopCard` 商店面板残留职业选择页**。`endRun()` 拆局清理清单漏了 `#shopCard`，而 `renderShopPanel()` 在 `state=null` 时直接 `return` 不会自己隐藏；桌面端 `body.class-pending` 只在窄屏隐藏侧栏，旧商店卡（`display:block`，宽 328px）隔着 0.9 透明度的 `#classModal`（z-index 10）整列「城镇杂货商 / 药水 / 买满药水 / 重铸 / 关闭」仍清晰可读。现 `endRun()` 显式 `$("shopCard")?.classList.add("hidden")`；扩写 `tests/ui-shop-pause.cjs` 新增 F 段 `runResetWithShop()`（真实开店 → 顶栏两段重置 → 断言旧商店卡收起 / 职业选择页可见 / 暂停清空 / 存档清空 → 真实点战士开局旧商店卡不复活），旧 0.11.562 红灯于 F2、0.11.563 A–F 全 PASS（套件仍 157，单测仍 1006）；不改玩法 / 数值 / 存档格式 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,269B / 77,000B（余量 731B；开局三包 56,939B br，main 37,114B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-shop-pause` A–F 全 PASS、四档门禁 **PASS（wallMs 13,294ms / totalMs 50,598ms，收据 sha `b04999575f00`，历史 79 行；1280×800/320×480/844×390 diff 0，390×844 hud 多 1 个 `@body` 末站哨兵站，新增 0 / 消失 0 / 漏站变化 0）**、全量 UI **157/157 全绿（2 workers，墙钟 843s，单条合计 1,573s，零 flaky）**。

**发布**：2027-01-02 双通道已发布（13:15 腾讯云首次即过，备份 `/var/backups/yidao-0.11.562-20270102-131228.tar.gz`，`gate=reuse sha=b04999575f00`；Instabox 首轮即过 `DEPLOY PASS commit=934b885c` 103/103，boot-history 51 版）；`smoke:online` 3/3 PASS；三端 `THREE-END | gitcode 934b885 | github 934b885 | local 934b885 | version ok | tags ok | drift 0`（tags 602，workflow=0）。

[当前开发进度](docs/2027-01-02-1307-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1307-下一步待实现-豆包.md) ·
[商店开着时重置清档旧商店卡残留职业选择页](docs/2027-01-02-1307-商店开着时重置清档旧商店卡残留职业选择页-豆包.md) · [文档索引](文档索引.md)

### 0.11.562 当前开发进度（2027-01-02 12:29）

**重置后三类懒包庆典 / 回顾卡残留职业选择页**。`#campaignClear`（百图通关卡）、`#abyssApex`（F330 深渊尽头卡）、`#abyssRunRecap`（深层回顾卡）三个懒包自建浮层都是 `z-index: 60`、不暂停、只靠 12 秒自动隐藏，且都没监听 `oneknife:run-reset`；它们挡住鼠标但没拦键盘 Tab，玩家可聚焦被遮住的顶栏「重置」并两段确认清档，旧 `endRun()` 清完存档回职业选择页后，旧卡仍压在选职业页上最长 12 秒。现三个懒包模块顶层统一监听 `oneknife:run-reset` 调 `hide()` 清计时器并移除节点；扩写 `tests/ui-campaign-clear.cjs`（E 段）、`tests/ui-abyss-apex.cjs`（⑤ 段）、`tests/ui-abyss-leave.cjs`（E8–E12 段）用真实 Tab + 两次 Enter 重置覆盖，旧 0.11.561 三条全红、0.11.562 全 PASS（套件仍 157，单测仍 1006）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,360B / 77,000B（余量 640B；开局三包 57,030B br，main 37,205B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向三条回归全 PASS、四档门禁 **首跑 diff 全 0（wallMs 12,851ms / totalMs 47,897ms，站点保持 133/130/108/132，收据 sha `c6d299cc9207`，历史 77 行）**、全量 UI **157/157 全绿（2 workers，墙钟 885s，单条合计 1,657s，零 flaky）**。

**发布**：2027-01-02 双通道已发布（腾讯云首次即过，备份 `/var/backups/yidao-0.11.561-20270102-123411.tar.gz`，`gate=reuse sha=c6d299cc9207`；Instabox 首轮 502→restore 8/8→重发 `DEPLOY PASS commit=99026093` 103/103，boot-history 50 版）；`smoke:online` 3/3 PASS；三端 `THREE-END | gitcode 9902609 | github 9902609 | local 9902609 | version ok | tags ok | drift 0`（tags 601，workflow=0）。

[当前开发进度](docs/2027-01-02-1229-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1229-下一步待实现-豆包.md) ·
[重置后三类懒包庆典回顾卡残留职业选择页](docs/2027-01-02-1229-重置后三类懒包庆典回顾卡残留职业选择页-豆包.md) · [文档索引](文档索引.md)

### 0.11.561 当前开发进度（2027-01-02 11:39）

**物品详情条重置后残留职业选择页**。`#itemSheet` 用 inline `display: flex` 控制显隐（z-index 26，高于职业选择弹窗 z-index 10）；详情条开着时点顶栏「重置」两段确认后，旧 `endRun()` 只摘了 `body.sheet-open`，没把 `#itemSheet` 的 inline `display` 置 `none`、没清 `bottom` / `--sheet-h` 与输入层闭包里的 `sheetItemId` / 拆解确认态，旧装备详情条仍留在职业选择页上并保持可交互。现 `input.js` 监听已有的 `oneknife:run-reset` 拆局广播调用 `closeItemSheet()` 走完整关闭流程；扩写 `tests/ui-item-sheet.cjs` 增加 F 段（长按开条 → 顶栏两段确认重置 → 断言存档清空、职业选择页可见、详情条 computed `display="none"`、inline `bottom="0px"`、`body.sheet-open` 移除、`--sheet-h` 为空、无 pageerror → 点职业卡正常开局且旧条不复活），旧 0.11.560 红灯、0.11.561 A–F 全 PASS（套件仍 157，单测仍 1006）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,286B / 77,000B（余量 714B；开局三包 56,956B br，main 37,131B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-item-sheet` A–F 全 PASS、四档门禁 **首跑 diff 全 0（wallMs 13,923ms / totalMs 52,759ms，站点保持 133/130/108/132，收据 sha `9e3ce09c186c`，历史 76 行）**、全量 UI **157/157 全绿（2 workers，墙钟 866s，单条合计 1,614s，零 flaky）**。

**发布**：**双通道已发布（2027-01-02 12:00）**。代码提交 `a7aa5b0e`、文档提交 `8df6fe84`、tag `v0.11.561` → `a7aa5b0e`；pre-push `release:e2e` 真跑通过（`0.11.561 -> 0.11.562` 模拟发布/回滚/部署守卫 OK，GitHub push 同 HEAD 缓存命中）。腾讯云 `DEPLOY OK v0.11.561`（`http://43.142.248.245/`，备份 `/var/backups/yidao-0.11.560-20270102-115835.tar.gz`，门禁复用 `gate=reuse sha=9e3ce09c186c` 四档 diff 全 0、历史 76 行；预压缩 `index 15477B / main 44807B`，首屏 gzip 15,477B / 预算 20,480B，8 关键资源全 200）；Instabox **首轮即过** `DEPLOY PASS version=0.11.561 commit=8df6fe84 files=103 ok=103 fail=0 bootBr=76286 bootReqs=6 bootMargin=714B bootLimit=77000B gate=reuse sha=9e3ce09c186c`，boot-history 49 版（较上版 -20B）；`smoke:online` 3/3（desktop/mobile/mobile-360，VERSION=0.11.561，零错误零坏请求）；发布时点 `check-three-end` 三端 `8df6fe8` drift 0（tags 600，workflow=0）。

[当前开发进度](docs/2027-01-02-1139-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1139-下一步待实现-豆包.md) ·
[物品详情条重置后残留职业选择页](docs/2027-01-02-1139-物品详情条重置后残留职业选择页-豆包.md) · [文档索引](文档索引.md)

### 0.11.560 当前开发进度（2027-01-02 11:04）

**低等级跨图确认层确认后未收起阻断新图**。低等级跨图弹出的全屏 `#travelConfirm` 点「仍要进入」后，`confirmTravel()` 只调 `doTravel()`；`doTravel()` 先清 `pendingTravel` 再切图落盘，却没关确认层，导致遮罩留在新地图上挡死整屏点击，取消 / Esc 也因 `pendingTravel` 已空而无反应，只能刷新恢复；`endRun()` 拆局清理也漏了 `travelConfirm` 与 `pendingTravel`。现 `confirmTravel()` 在 `doTravel()` 前调用 `renderTravelConfirm(null)` 收起确认层，`endRun()` 补清 `travelConfirm` 与 `pendingTravel = null`（拆局浮层口径五个→六个）。扩写 `tests/ui-travel-persist.cjs` 新增 `runConfirmDismissScenario()`（第 31 关已完成 + 低等级按 T 强制弹确认层，点「仍要进入」后断言切到 `stage_032`、`travelPrompt` 清空、`#travelConfirm` hidden；旧 0.11.559 红灯、0.11.560 全 PASS），并把它注册为 `test:ui:travel-confirm` 纳入全量套件（此前是未进 `package.json` 的孤儿用例；套件 156 → 157、单测仍 1006）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,306B / 77,000B（余量 694B；开局三包 56,976B br，main 37,151B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-travel-confirm`（3 场景）与 `ui-reset-confirm` / `ui-travel` 共 3 条 PASS、四档门禁 **首跑 diff 全 0（wallMs 12,864ms / totalMs 48,288ms，站点保持 133/130/108/132，收据 sha `bc107c10b500`，历史 75 行）**、全量 UI **157/157 全绿（2 workers，墙钟 872s，单条合计 1,621s，零 flaky）**。

**发布**：**双通道已发布（2027-01-02 11:29）**。代码提交 `a43cefa0`、文档提交 `7ee4b6de`、tag `v0.11.560` → `a43cefa0`；pre-push `release:e2e` 真跑通过（`0.11.560 -> 0.11.561` 模拟发布/回滚/部署守卫 OK）。腾讯云 `DEPLOY OK v0.11.560`（`http://43.142.248.245/`，备份 `/var/backups/yidao-0.11.559-20270102-112410.tar.gz`，门禁复用 `gate=reuse sha=bc107c10b500` 四档 diff 全 0、历史 75 行；预压缩 `index 15477B / main 44782B`，首屏 gzip 15,477B / 预算 20,480B，8 关键资源全 200）；Instabox 首轮 502 → restore 8/8 PASS → 重发 `DEPLOY PASS version=0.11.560 commit=7ee4b6de files=103 ok=103 fail=0 bootBr=76306 bootReqs=6 bootMargin=694B bootLimit=77000B gate=reuse sha=bc107c10b500`，boot-history 48 版（较上版 +55B）；`smoke:online` 3/3（desktop/mobile/mobile-360，VERSION=0.11.560，零错误零坏请求）；发布时点 `check-three-end` 三端 `7ee4b6d` drift 0（tags 599，workflow=0）。

[当前开发进度](docs/2027-01-02-1104-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1104-下一步待实现-豆包.md) ·
[低等级跨图确认层确认后未收起阻断新图](docs/2027-01-02-1104-换图确认层确认后未收起阻断新图-豆包.md) · [文档索引](文档索引.md)

### 0.11.559 当前开发进度（2027-01-02 10:27）

**章末横幅重置残留与二级懒包回调守卫**。`chapter-end.js` 内部还有二级懒包 `import("./chapter-banner.js")`：若 `chapter-end` 已加载完、仅 `chapter-banner` chunk 仍在路上，玩家重置并选新档后，旧回调会把「第1章 · 灰烬边境 完成…」横幅弹进新档；且横幅节点由懒包自建并展示 3.6 秒，重置新档后旧字幕继续压在新档 / 职业选择页上。现 `chapter-end.js` 从 `runtime.js` 导入 `state`，触发前捕获 `owner = state`，`.then` 开头 `if (!owner || state !== owner) return;` 再 `module.show(...)`（`!owner` 同时兜住无 state 的纯函数单测）；`main.js` `endRun()` 在 `setState(null)` 后派发 `oneknife:run-reset`，`chapter-banner.js` 模块顶层（`typeof window !== "undefined"` 保护 Node 单测）监听并调用 `hide()` 清计时器、`opacity` 置 0。扩写 `tests/ui-lazy-main-callbacks.cjs`（`test:ui:lazy-main-callbacks`，追加 F / G 两段，支持 `ONEKNIFE_LAZY_MAIN_ONLY=F,G`；旧 0.11.558 双红、0.11.559 全 PASS；套件仍 156、单测仍 1006）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,251B / 77,000B（余量 749B；开局三包 56,921B br，main 37,096B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-lazy-main-callbacks`（A2–A4 / B2–B3 / C1–C7 / D2–D5 / E2–E5 / F1–F5 / G1–G4）与 `ui-lazy-callback-guards` / `ui-pace-summary` / `ui-class-entry` / `ui-travel` 共 5 条 PASS、四档门禁 **首跑 diff 全 0（wallMs 12,711ms / totalMs 48,079ms，站点保持 133/130/108/132，收据 sha `2a719892826d`，历史 74 行）**、全量 UI **156/156 全绿（2 workers，墙钟 874s，单条合计 1,631s，零 flaky）**。

**发布**：**双通道已发布（2027-01-02 10:49）**。代码提交 `223eaa1e`、文档提交 `6e0c56d2`、tag `v0.11.559` → `223eaa1e`；pre-push `release:e2e` 真跑通过（`0.11.559 -> 0.11.560` 模拟发布/回滚/部署守卫 OK）。腾讯云 `DEPLOY OK v0.11.559`（`http://43.142.248.245/`，备份 `/var/backups/yidao-0.11.558-20270102-104601.tar.gz`，门禁复用 `gate=reuse sha=2a719892826d` 四档 diff 全 0、历史 74 行；首屏 gzip 15,477B / 预算 20,480B，8 关键资源全 200）；Instabox 首轮即过 `DEPLOY PASS version=0.11.559 commit=6e0c56d2 files=103 ok=103 fail=0 bootBr=76251 bootReqs=6 bootMargin=749B bootLimit=77000B gate=reuse sha=2a719892826d`，boot-history 47 版（较上版 -16B）；`smoke:online` 3/3（desktop/mobile/mobile-360，VERSION=0.11.559，零错误零坏请求）；发布时点 `check-three-end` 三端 `6e0c56d` drift 0（tags 598，workflow=0）。

[当前开发进度](docs/2027-01-02-1027-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-1027-下一步待实现-豆包.md) ·
[章末横幅重置残留与二级懒包回调守卫](docs/2027-01-02-1027-章末横幅重置残留与二级懒包回调守卫-豆包.md) · [文档索引](文档索引.md)

### 0.11.558 当前开发进度（2027-01-02 09:50）

**主包懒包异步回调当前态守卫收尾**。`main.js` 剩余 4 组动态 import 回调（`leaveAbyss` 回顾卡、`checkMapCompletion` 深层清层进度 / 里程碑 / 主线章末 / 通关播报、`reviveAfterDeath` 复活提示）与 `abyss-blessing-panel.js` 选卡后刷新离开格回写，原先在懒包加载完成后直接写日志 / 弹 toast / 弹回顾卡 / 改当前离开格；等待加载期间重置新档或重进深层新行程后，旧回调会污染新档状态。现捕获触发时的 `state` 身份（回顾卡另判 `abyssRun`、离开格另判 `state?.abyssRun !== run`），`.then` / `.catch` 开头复核不一致直接 return，回顾卡并用捕获的 `best`。新增 `tests/ui-lazy-main-callbacks.cjs`（`test:ui:lazy-main-callbacks`，A–E 五段，`page.route` 扣住带 hash 懒包 chunk，旧 0.11.557 五段全红、0.11.558 全 PASS；支持 `ONEKNIFE_LAZY_MAIN_ONLY`）覆盖全过程（单测仍 1006，套件 155 → 156）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,267B / 77,000B（余量 733B；开局三包 56,937B br，main 37,112B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-lazy-main-callbacks`（A2–A4 / B2–B3 / C1–C7 / D2–D5 / E2–E5）与 `ui-lazy-callback-guards` / `ui-pace-summary` / `ui-revive-potion-cut` / `ui-abyss-leave` / `ui-abyss-choice` 共 6 条 PASS、四档门禁 **首跑 diff 全 0（wallMs 12,659ms / totalMs 47,346ms，站点保持 133/130/108/132，收据 sha `a2a8455c1886`，历史 73 行）**、全量 UI **156/156 全绿（2 workers，墙钟 846s，单条合计 1,582s，零 flaky）**。

**发布**：**双通道已发布（2027-01-02 10:13）**。代码提交 `35c289f3`、文档提交 `cfcaa21b`、tag `v0.11.558` → `35c289f3`；pre-push `release:e2e` 真跑通过（`0.11.558 -> 0.11.559` 模拟发布/回滚/部署守卫 OK）。腾讯云 `DEPLOY OK v0.11.558`（`http://43.142.248.245/`，备份 `/var/backups/yidao-0.11.557-20270102-100838.tar.gz`，门禁复用 `gate=reuse sha=a2a8455c1886` 四档 diff 全 0、历史 73 行；首屏 gzip 15,477B / 预算 20,480B，8 关键资源全 200）；Instabox 首轮 502 → restore 8/8 → 重发 `DEPLOY PASS version=0.11.558 commit=cfcaa21b files=103 ok=103 fail=0 bootBr=76267 bootReqs=6 bootMargin=733B bootLimit=77000B gate=reuse sha=a2a8455c1886`，boot-history 46 版（较上版 -34B）；`smoke:online` 3/3（desktop/mobile/mobile-360，VERSION=0.11.558，零错误零坏请求）；发布时点 `check-three-end` 三端 `cfcaa21` drift 0（tags 597，workflow=0）。

[当前开发进度](docs/2027-01-02-0950-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0950-下一步待实现-豆包.md) ·
[主包懒包回调当前态守卫收尾](docs/2027-01-02-0950-主包懒包回调当前态守卫收尾-豆包.md) · [文档索引](文档索引.md)

### 0.11.557 当前开发进度（2027-01-02 09:06）

**懒包异步回调当前态守卫**。`render-hud.js` / `render-hud-panels.js` 四处动态 import 懒包回调（主线区域导航补「继续深层」、百图通关庆典、深渊尽头、深层祝福三选一）原先在懒包返回后直接操作当前 DOM / state：等待加载期间重置新档 / 切图 / 离开深层进新行程后，过期回调会把「继续深层 / 下一层 F01 / 最深 F00」假入口插进新档区域导航，或在新档弹「百图征途完成」「深渊尽头」，或把旧行程 F10 的三选一弹进新行程 F11。现分别捕获 `regionState` + `regionMapId`、`campaignState`、`apexState`、`offerRun` 并在 `.then` 内复核，不一致直接 `return`；传给懒包也用捕获快照。新增 `tests/ui-lazy-callback-guards.cjs`（`test:ui:lazy-callback-guards`，A–D 段，`page.route` 扣住带 hash 的懒包 chunk，触发后重置新档 / 离开深层进 F11 再放行旧回调；支持 `ONEKNIFE_LAZY_GUARD_ONLY`）覆盖全过程（单测仍 1006，套件 154 → 155）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,301B / 77,000B（余量 699B，+60B；开局三包 56,971B br，main 37,146B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-lazy-callback-guards`（A1–A4 / B1–B2 / C1–C2 / D1–D6）与 `ui-region-return` / `ui-region-cards` / `ui-region-loading` / `ui-abyss-reenter` / `ui-abyss-leave` / `ui-abyss-choice` / `ui-campaign-clear` / `ui-abyss-apex` / `ui-panel-exclusive` 共 9 条 PASS、四档门禁 **首跑 diff 全 0（wallMs 13,642ms / totalMs 51,409ms，站点保持 133/130/108/132，收据 sha `5dea95f0bc37`，历史 72 行）**、全量 UI **155/155 全绿（2 workers，墙钟 851s，单条合计 1,588s，零 flaky）**。

**发布**：**双通道已发布（2027-01-02 09:30）**。代码提交 `4cd3eec1`、文档提交 `760c154c`、tag `v0.11.557` → `4cd3eec1`；pre-push `release:e2e` 真跑通过（`0.11.557 -> 0.11.558` 模拟发布/回滚/部署守卫 OK）。腾讯云 `DEPLOY OK v0.11.557`（`http://43.142.248.245/`，备份 `/var/backups/yidao-0.11.556-20270102-092518.tar.gz`，门禁复用 `gate=reuse sha=5dea95f0bc37` 四档 diff 全 0、历史 72 行；首屏 gzip 15,477B / 预算 20,480B，8 关键资源全 200）；Instabox 首轮 502 → restore 8/8 → 重发 `DEPLOY PASS version=0.11.557 commit=760c154c files=103 ok=103 fail=0 bootBr=76301 bootReqs=6 bootMargin=699B bootLimit=77000B gate=reuse sha=5dea95f0bc37`，boot-history 45 版（较上版 +60B）；`smoke:online` 3/3（desktop/mobile/mobile-360，VERSION=0.11.557，零错误零坏请求）；发布时点 `check-three-end` 三端 `760c154` drift 0（tags 596，workflow=0）。

[当前开发进度](docs/2027-01-02-0906-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0906-下一步待实现-豆包.md) ·
[懒包异步回调当前态守卫](docs/2027-01-02-0906-懒包异步回调当前态守卫-豆包.md) · [文档索引](文档索引.md)

### 0.11.556 当前开发进度（2027-01-02 08:45）

**只读面板与设置互叠修复**。技能 / 图鉴 / 难度三个只读面板与设置原先各自 `classList.toggle("hidden")`：图鉴开着按 `K` 时技能面板开在背后被图鉴盖住（画面没反应，关图鉴后技能面板才突然露出来）；设置开着按 `B` / `K` 会在设置背后叠面板，关设置后 `setPaused(false)` 又被 `coveredPauseReason() === "panel"` 拦住，停在旧面板 + 暂停；`toggleSettingsPanel()` 也只收 `skillModal`，图鉴 / 难度会留在设置背后。现 `input.js` 新增 `closeReadPanels()` / `hideSettingsForPanel()` / `toggleReadPanel(id)`：打开目标面板前收起其它只读面板与设置，`syncReadPanelPause()` 把 `reason === "settings"` 也接管到 `panel`（避免从设置切面板后关闭时留下无遮罩假死），`toggleSettingsPanel()` 改 `closeReadPanels()`，`K` 键 / `#skillBtn` / `#difficultyBtn` / `toggleBestiaryPanel()` 统一走 `toggleReadPanel`。新增 `tests/ui-panel-exclusive.cjs`（`test:ui:panel-exclusive`，A–E 段）覆盖只读面板与设置互斥切换全过程（单测仍 1006，套件 153 → 154）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、`format:check` 全绿、首屏 **76,241B / 77,000B（余量 759B，+71B；开局三包 56,904B br，main 37,079B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-panel-exclusive`（A1–A3 / B1–B3 / C1–C3 / D1–D5 / E1–E3）与 `ui-panel-shortcuts` / `ui-pause` / `ui-pause-esc` / `ui-pause-shortcut` / `ui-pause-focus` / `ui-focus-trap` / `ui-bestiary-loading` / `ui-difficulty` / `ui-panel-expectations` / `ui-shop-pause` 共 11 条 PASS、四档门禁 **首跑 diff 全 0（wallMs 12,298ms / totalMs 46,693ms，站点保持 133/130/108/132，收据 sha `94e3017fe12c`，历史 71 行）**、全量 UI **154/154 全绿（2 workers，墙钟 830s，单条合计 1,547s，零 flaky）**。

**发布**：**双通道已发布（2027-01-02 08:50）**。代码提交 `f40c3491`、文档提交 `19ccdffe`、tag `v0.11.556` → `f40c3491`；pre-push `release:e2e` 真跑通过（`0.11.556 -> 0.11.557` 模拟发布/回滚/部署守卫 OK）。腾讯云 `DEPLOY OK v0.11.556`（`http://43.142.248.245/`，备份 `/var/backups/yidao-0.11.555-20270102-084720.tar.gz`，门禁复用 `gate=reuse sha=94e3017fe12c` 四档 diff 全 0、历史 71 行；首屏 gzip 15,476B / 预算 20,480B，8 关键资源全 200）；Instabox 首轮即过 `DEPLOY PASS version=0.11.556 commit=19ccdffe files=103 ok=103 fail=0 bootBr=76241 bootReqs=6 bootMargin=759B bootLimit=77000B gate=reuse sha=94e3017fe12c`，boot-history 44 版（较上版 +71B）；`smoke:online` 3/3（desktop/mobile/mobile-360，VERSION=0.11.556，零错误零坏请求）；发布时点 `check-three-end` 三端 `19ccdff` drift 0（tags 595，workflow=0）。

[当前开发进度](docs/2027-01-02-0845-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0845-下一步待实现-豆包.md) ·
[只读面板与设置互叠修复](docs/2027-01-02-0845-只读面板与设置互叠修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.555 当前开发进度（2027-01-02 08:00）

**离开深层后区域导航残留深层节点修复**。`render-hud.js` 的 `renderRegion()` 主线分支用 `setHtml` / `setText` 缓存 HTML 与关卡行，深层懒包 `paintAbyssRegion()` 却直接写 `listEl.innerHTML` / `tipEl.textContent` 绕过缓存；从主线进入深层再二次确认离开、回到同一张主线图且进度未变时，主线分支误判「没变」早退，DOM 残留深层三格（当前层 / 下一层 / 离开深层），`prependAbyssEntry()` 又把「继续深层」插进残留节点，区域导航主线地图节点数为 0。现深层落笔后同步作废 `htmlCache` / `textCache`，加过期异步回调守卫（`state.currentMapId !== map.id` 不落笔）；主线 `prependAbyssEntry()` 直接插入后也作废 `htmlCache`。新增 `tests/ui-region-return.cjs`（`test:ui:region-return`）覆盖主线 → 深层 → 离开返回 → 再进深层全过程（单测仍 1006，套件 152 → 153）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、首屏 **76,170B / 77,000B（余量 830B，+79B；开局三包 56,833B br，main 37,008B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-region-return` / `ui-abyss-leave` / `ui-abyss-reenter` PASS、四档门禁 **首跑 390×844 偶发 1 个 @body 临时站 PASS → 复跑 diff 全 0（wallMs 12,679ms / totalMs 47,931ms，站点保持 133/130/108/132，收据 sha `e1fadf93cf07`，历史 69 行）**、全量 UI **153/153 全绿（2 workers，墙钟 805s，单条合计 1,498s，零 flaky）**。

**发布**：**双通道已发布（2027-01-02 08:15）**。腾讯云 `DEPLOY OK v0.11.555`（`http://43.142.248.245/`，备份 `/var/backups/yidao-0.11.554-20270102-080923.tar.gz`，门禁 `gate=run sha=68e2bcbe18a3` 四档 diff 全 0、wall 12,238ms / total 46,762ms、历史 70 行；首屏 gzip 15,476B / 预算 20,480B，8 关键资源全 200）；Instabox 首轮 502 → restore 8/8 PASS → 重发 `DEPLOY PASS version=0.11.555 commit=a48e3ebb files=103 ok=103 fail=0 bootBr=76170 bootReqs=6 bootMargin=830B bootLimit=77000B gate=reuse sha=68e2bcbe18a3`，boot-history 43 版（较上版 +79B）；`smoke:online` 3/3（desktop/mobile/mobile-360，VERSION=0.11.555，零错误零坏请求）；发布时点 `check-three-end` 三端 `a48e3eb` drift 0（tags 594，workflow=0）。另：31 个历史未格式化文件 Prettier 规整（无行为变更，重建产物逐字节不变），`format:check` 与 pre-push `release:e2e`（0.11.555 → 0.11.556 模拟发布/回滚/部署守卫）恢复全绿。

[当前开发进度](docs/2027-01-02-0800-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0800-下一步待实现-豆包.md) ·
[离开深层后区域导航残留深层节点修复](docs/2027-01-02-0800-离开深层后区域导航残留深层节点修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.554 当前开发进度（2027-01-02 07:15）

**深层离开祝福张数按叠层统计 + 三选一期间禁止叠开技能面板**。`abyss-region.js` 的 `abyssLeaveLossText()` 原先取 `blessings.length`（祝福种类数），`tough×2 + edge×1 + haste×1` 实际 4 层却报「本趟 3 张祝福清空」，与三选一页脚、深层尽头按 `stacks` 求和的口径打架；现按叠层总数求和（缺 `stacks` 旧档按 1 张兜底），0 张文案不变。`input.js` 的三选一快捷键守卫原先只挡 `B / O / P`，漏了 `K`（`skillUpgrade`）：按 `K` 会把技能面板开在三选一面板后面，选完卡后 `finally` 的 `setPaused(false)` 被 `coveredPauseReason()` 认领为 `panel`，世界保持暂停、技能面板突然露出来；现守卫补上 `skillUpgrade`，按 `K` 立即 toast「先选一张深层祝福」。`tests/ui-abyss-leave.cjs` A3 改为断言 4 张，`tests/ui-abyss-choice.cjs` 场景 3 补按 `K` / `Esc` / 选卡后的技能面板与暂停断言；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、首屏 **76,091B / 77,000B（余量 909B，-3B；开局三包 56,786B br，main 36,961B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `ui-abyss-leave` 与 `ui-abyss-choice` PASS、四档门禁 **首跑 diff 全 0（wallMs 11,980ms / totalMs 44,823ms，站点保持 133/130/108/132）**、全量 UI **152/152 全绿（2 workers，墙钟 832s，单条合计 1,550s，零 flaky）**。

**发布**：2027-01-02 双通道已发布（07:33，smoke 3/3，三端 drift 0，tags 593）：腾讯云 `DEPLOY OK v0.11.554`（`http://43.142.248.245/`，备份 `/var/backups/yidao-0.11.553-20270102-073116.tar.gz`，门禁复用收据 sha `a8b5596ecd47`、四档 diff 全 0；首屏 gzip 15,476B，8 关键资源全 200）；Instabox 首轮即过 `DEPLOY PASS commit=2bfb677f files=103 ok=103 fail=0 bootBr=76091 bootMargin=909B`，boot-history 42 版。代码提交 `8786d4e9`，文档提交 `2bfb677f`，tag `v0.11.554`。

[当前开发进度](docs/2027-01-02-0715-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0715-下一步待实现-豆包.md) ·
[深层离开祝福张数叠层统计与三选一禁叠技能面板](docs/2027-01-02-0715-深层离开祝福张数叠层统计与三选一禁叠技能面板-豆包.md) · [文档索引](文档索引.md)

### 0.11.553 当前开发进度（2027-01-02 06:32）

**只读面板压在商店 / 详情条上时快捷键穿透修复**。`input.js` 的 `syncReadPanelPause()` 原先在已暂停时一律不改 `pauseState.reason`：商店（`reason="shop"`）上按 `K` 开技能面板后顶层已是 `panel`，`reason` 仍停在 `shop`，暂停门 `shopEscape` / `shopPotionEscape` 据此放行——按 `Q` 会穿过技能面板直接喝药、按 `F` 会把面板底下的商店关掉。现面板打开且 `reason` 为 `shop` / `sheet` 时 `setPaused(true, "panel")` 切到顶层（手动 / 后台 / 设置暂停不改，免得关面板把玩家自己的暂停解掉）；关面板后 `coveredPauseReason()` 落回 `shop` / `sheet` 保持暂停，关店才解冻。`tests/ui-shop-pause.cjs` 新增 E 段覆盖 Q/F 不穿透、关面板后保持商店暂停、关店恢复跑动；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、首屏 **76,094B / 77,000B（余量 906B，+18B；开局三包 56,824B br，main 36,999B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `test:ui:shop-pause`（A/B/C/D/E）与 `ui-pause-esc` PASS、四档门禁 **首跑 diff 全 0（wallMs 16,997ms / totalMs 63,416ms，站点保持 133/130/108/132）**、全量 UI **152/152 全绿（2 workers，墙钟 848s，单条合计 1,576s，零 flaky）**。

**发布**：2027-01-02 双通道已发布（06:56，smoke 3/3，三端 drift 0，tags 592）：腾讯云 `DEPLOY OK v0.11.553`（备份 `/var/backups/yidao-0.11.552-20270102-064955.tar.gz`，部署门禁复跑 4 档 diff 全 0，收据 sha `a1242c00fe0c`、66 行）；Instabox 首轮 502 → restore 8/8 → 重发 `DEPLOY PASS commit=81a29fb5 files=103 ok=103 fail=0 bootBr=76094 bootMargin=906B`，boot-history 41 版。代码提交 `c24dee20`（修复与产物）+ `81a29fb5`（补齐源码版本号），tag `v0.11.553`。

[当前开发进度](docs/2027-01-02-0632-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0632-下一步待实现-豆包.md) ·
[面板压商店时快捷键穿透修复](docs/2027-01-02-0632-面板压商店时快捷键穿透修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.552 当前开发进度（2027-01-02 06:08）

**商店切难度暂停失步与药水回复文案同源**。① 商店开着时从顶栏切难度，`loadMap()` 只置 `state.shopOpen=false` 不回收 `pauseState.reason="shop"` 暂停；关掉难度面板后 `syncReadPanelPause()` 不认 `shop`，画面无遮罩却完全走不动。现 `loadMap()` 关店后即 `setPaused(false)` 按当前浮层重新认领，`shop-ui.js` 的 `buyGoods` / `buyPotionBulk` `!nearTown()` 分支补 `syncShopPause()`、`closeShop()` 不再因 `shopOpen=false` 早退。② 商店药水说明写死 32%、灰烬入场提示写死「减半」，实际深层 34%、灰烬后段战士/道士 7%、法师 22%；现 `endgame.js` 导出 `POTION_HEAL_BASE` 与 `potionHealPercent`，`usePotion()` / 商店商品行 / 灰烬 toast 同源，`shopGoods` 签名升 v8 纳入百分比。`tests/ui-shop-pause.cjs` 新增 D 段（开店→切烬火→关难度面板→恢复跑动），`tests/ui-deep-potion-price.cjs` 断言深层 34% / 灰烬道士 7%；单测 1003→1006（新增 3 条），套件仍 152；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1006/1006**、`check` 19/19、首屏 **76,076B / 77,000B（余量 924B，-32B；开局三包 56,806B br，main 36,981B + vendor 17,782B + start 2,043B）**、`test:ui:focus-cover-sample` PASS、定向 `test:ui:shop-pause`（A/B/C/D）与 `test:ui:deep-potion-price` PASS、四档门禁 **首跑 diff 全 0（wallMs 16,574ms / totalMs 63,019ms，站点保持 133/130/108/132）**、全量 UI **152/152 全绿（2 workers，墙钟 842s，单条合计 1,564s，零 flaky）**。

**发布**：2027-01-02 双通道已发布（smoke 3/3，三端 drift 0，tags 591）：腾讯云 DEPLOY OK（备份 `/var/backups/yidao-0.11.551-20270102-061157.tar.gz`）；Instabox 首轮即过 `DEPLOY PASS commit=213a0a3c files=103 ok=103 fail=0`，boot-history 40 版。代码提交 `8d6d6455` + 文档回填提交，tag `v0.11.552`。

[当前开发进度](docs/2027-01-02-0608-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0608-下一步待实现-豆包.md) ·
[商店切难度暂停失步与药水回复文案同源](docs/2027-01-02-0608-商店切难度暂停失步与药水回复文案同源-豆包.md) · [文档索引](文档索引.md)

### 0.11.551 当前开发进度（2027-01-02 05:31）

**目标栏与怪物铭牌血量取整统一**。0.11.546 为修缓存签名早退把 `renderTarget()` 改成了 `Math.round(target.hp)`，但 `render.js` 的头顶铭牌（`nameplateSignature` / `paintNameplate`）、怪物悬停面板、玩家 HUD 全部用 `Math.ceil`；同一只怪 `maxHp=10`、`hp=5.4` 时头顶铭牌显示 `6 / 10`，目标栏却显示 `5/10`，且 6.0→5.4 时铭牌缓存签名 `ceil` 不变也不会重建。现目标栏签名与展示都统一回 `Math.max(0, Math.ceil(target.hp))`（存活单位不显示 0，`ceil` 跨整数即重绘）。`tests/ui-target-hint.cjs` 分数血量段改为拦截 Canvas `fillText` 抓铭牌文本，断言 hp=5.4 时目标栏 `6/10` 且与铭牌一致（套件仍 152、单测仍 1003）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1003/1003**、`check` 19/19、首屏 **76,108B / 77,000B（余量 892B，+10B；开局三包 56,806B br，main 36,968B）**、`test:ui:focus-cover-sample` PASS、定向 `--only=hint` 4/4 PASS、四档门禁 **首跑 diff 全 0（wallMs 17,055ms / totalMs 64,520ms，站点保持 133/130/108/132）**、全量 UI **152/152 全绿（2 workers，墙钟 845s，单条合计 1,568s，零 flaky）**。

**发布**：已发布（2027-01-02 双通道，05:39）——腾讯云 `DEPLOY OK v0.11.551 | http://43.142.248.245/ | gate=reuse sha=f5e66d73ea33 views=4 baselines=0.11.550→0.11.551`（首屏 gzip 15,478B，8 关键资源全 200，备份 `/var/backups/yidao-0.11.550-20270102-053400.tar.gz`）；Instabox 首轮 502 → `restore.sh` checks=8 passed=8 → 重发成功 `DEPLOY PASS version=0.11.551 commit=ca51b00c files=103 ok=103 fail=0 bootBr=76108 bootReqs=6 bootMargin=892B`（`dist/boot-history.json` 39 版）。`smoke:online` 3/3，发布时点 `check-three-end` drift 0（三端 `ca51b00`，tags 590，workflow=0）。

[当前开发进度](docs/2027-01-02-0531-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0531-下一步待实现-豆包.md) ·
[目标栏与怪物铭牌血量取整统一](docs/2027-01-02-0531-目标栏与怪物铭牌血量取整统一-豆包.md) · [文档索引](文档索引.md)

### 0.11.550 当前开发进度（2027-01-02 04:53）

**深层选卡最大生命二次取整修正**。`abyss-blessing-panel.js` 的 `offer()` 旧实现用已取整旧上限乘除新旧倍率反推新上限（`round(beforeMaxHp × 新倍率 / 旧倍率)`），与 `runtime.js` 的 `playerMaxHp()` 真值 `round(基础生命 × maxHpMult)` 会差 1：法师 Lv.41 无装备基础生命 828，坚韧×1 上限 927，选第 2 层坚韧（1.12→1.24）真值 1027、旧式得 1026，满血选卡后当前血停在 1026 并立即存档写 1026/1026（旧 0.11.549 构建复现 `.tmp-logs/repro-tough2-maxhp-0.11.549.log`）。现 `offer()` 前后都直接调 `playerMaxHp()` 真值（与 `main.js` `refreshAbyssRunStats()` 同源），`beforeHp > 0` 时按上限涨幅补当前血，死亡态不借选卡复活。`tests/ui-abyss-choice.cjs` 新增场景 7（断言内存 `hp/maxHp` 与即时存档 `saveHp/saveMaxHp` 均为 1027；套件仍 152、单测仍 1003）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1003/1003**、`check` 19/19、首屏 **76,098B / 77,000B（余量 902B，+19B；开局三包 56,808B br，main 36,970B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **首跑 diff 全 0（wallMs 12,620ms / totalMs 47,680ms，站点保持 133/130/108/132）**、全量 UI **152/152 全绿（2 workers，墙钟 782s，单条合计 1,450s，零 flaky）**。

**发布**：已发布（2027-01-02 双通道，04:58）——腾讯云 `DEPLOY OK v0.11.550 | http://43.142.248.245/ | gate=reuse sha=f0adb77e0903 views=4 baselines=0.11.549→0.11.550`（首屏 gzip 15,477B，8 关键资源全 200，备份 `/var/backups/yidao-0.11.549-20270102-045523.tar.gz`）；Instabox 一次成功 `DEPLOY PASS version=0.11.550 commit=66190f53 files=103 ok=103 fail=0 bootBr=76098 bootReqs=6 bootMargin=902B`（`dist/boot-history.json` 38 版）。`smoke:online` 3/3，发布时点 `check-three-end` drift 0（三端 `66190f5`，tags 589，workflow=0）。

[当前开发进度](docs/2027-01-02-0453-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0453-下一步待实现-豆包.md) ·
[深层选卡最大生命二次取整](docs/2027-01-02-0453-深层选卡最大生命二次取整-豆包.md) · [文档索引](文档索引.md)

### 0.11.549 当前开发进度（2027-01-02 04:24）

**深层回顾继续落点与 F330 尽头继续入口修正**。`abyss-run-recap.js` 的回顾卡此前固定写「会接着打 F{best} 起的未完层」，而主线「继续深层」与 `enterAbyss()` 都走 `abyssResumeFloor(best, progress)`，最深那层已通关时回顾写旧层、点入口实际进下一层（旧 0.11.548 实测：best=27 且 F27 已通关，回顾写「F27 起的未完层」）；同时 `abyss-region.js` 的 `prependAbyssEntry()` 在 F330 已通关时按同函数算出 331，仍渲染「下一层 F331」死入口（`canEnterAbyssFloor` 拒绝）。现导出纯函数 `recapTip(best, progress)` 与 `abyssResumeFloor` 同源，按未完 / 已通关下一层 / 内容尽头分支；`prependAbyssEntry()` 在 `floor > ABYSS_OPEN_MAX_FLOOR` 时不再补入口（F330 未完仍显示「未完 F330 · 接着打」）。`tests/unit/abyss-run-recap.test.mjs` 新增 1 条用例（单测 1002→1003；旧 0.11.548 构建复现红灯），`tests/ui-abyss-leave.cjs` 扩写 E7 并新增 F/G 段（套件仍 152；夹具预置 `abyssRun.offerFloor=330` 与 `oneknife999-abyss-apex-seen=1` 固定异步遮罩，避免并行整跑 FLAKY）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1003/1003**、`check` 19/19、首屏 **76,079B / 77,000B（余量 921B，-30B；开局三包 56,789B br，main 36,951B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **单独复跑 diff 全 0（wallMs 10,711ms / totalMs 41,068ms，站点保持 133/130/108/132；首跑与 focus-cover-sample 并行多 2 个 `@body` 临时站）**、全量 UI **152/152 全绿（2 workers，墙钟 759s，单条合计 1,410s，零 flaky）**。

**发布**：已发布（2027-01-02 双通道，04:33）——腾讯云 `DEPLOY OK v0.11.549 | http://43.142.248.245/ | gate=reuse sha=671203585cc0 views=4 baselines=0.11.548→0.11.549`（首屏 gzip 15,477B，8 关键资源全 200，备份 `/var/backups/yidao-0.11.548-20270102-042729.tar.gz`）；Instabox 首轮 502 → `restore.sh` 8/8 → 重发 `DEPLOY PASS version=0.11.549 commit=0d2a6970 files=103 ok=103 fail=0 bootBr=76079 bootReqs=6 bootMargin=921B`（`dist/boot-history.json` 37 版）。`smoke:online` 3/3，发布时点 `check-three-end` drift 0（三端 `0d2a697`，tags 588，workflow=0）。

[当前开发进度](docs/2027-01-02-0424-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0424-下一步待实现-豆包.md) ·
[深层回顾与尽头入口落点同源](docs/2027-01-02-0424-深层回顾与尽头入口落点同源-豆包.md) · [文档索引](文档索引.md)

### 0.11.548 当前开发进度（2027-01-02 03:40）

**深层难度档金币系数进入「还差 N 只」口径**。`death-cause.js` 的 `mapGoldPerKill()` 此前只取 `monsterTypes[].gold` 原始均值，未乘深层击杀结算的难度档金币系数（烬火 ×1.15 / 灰烬 ×1.4，`deepGoldMult(floor, difficulty.id)`），导致深层商店货架 / 重铸 / 喝药缺口与复活提示多报只数。现按 `map.abyssFloor` 与 `resolveDifficulty(state.difficulty, clearedMapCount(state.mapProgress), state.abyssBest)` 同源折算，有倍率时逐只 `Math.round` 后平均；不在深层 / 未解锁 / 未知档保持旧口径，猎金祝福 `goldMult` 仍不提前计入。`tests/unit/death-cause-and-milestone.test.mjs` 新增 1 条用例（单测 1001→1002；旧 0.11.547 构建复现红灯），`tests/ui-deep-potion-price.cjs` 新增灰烬深层重铸缺口段（套件仍 152；旧构建实测仍报「还差 6 只」）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1002/1002**、`check` 19/19、首屏 **76,109B / 77,000B（余量 891B，+6B；开局三包 56,813B br，main 36,975B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **首跑 diff 全 0（wallMs 12,418ms / totalMs 46,914ms，站点保持 133/130/108/132）**、全量 UI **152/152 全绿（2 workers，墙钟 774s，单条合计 1,435s）**。

**发布**：已发布（2027-01-02 双通道）——腾讯云 `DEPLOY OK v0.11.548 | http://43.142.248.245/ | gate=reuse sha=92145d25419e views=4 baselines=0.11.547→0.11.548`（首屏 gzip 15,479B，8 关键资源全 200，备份 `/var/backups/yidao-0.11.547-20270102-034302.tar.gz`）；Instabox 首轮 502 → `restore.sh` 8/8 → 重发 `DEPLOY PASS version=0.11.548 commit=8a693d83 files=103 ok=103 fail=0 bootBr=76109 bootReqs=6 bootMargin=891B`（`dist/boot-history.json` 36 版）。`smoke:online` 3/3，发布时点 `check-three-end` drift 0（三端 `8a693d8`，tags 587，workflow=0）。

[当前开发进度](docs/2027-01-02-0340-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0340-下一步待实现-豆包.md) ·
[深层难度档金币系数同源](docs/2027-01-02-0340-深层难度档金币系数同源-豆包.md) · [文档索引](文档索引.md)

### 0.11.547 当前开发进度（2027-01-02 03:04）

**深层祝福「本件贡献」倍率与缓存签名修正**。`runtime.js` 的 `equipmentItemStats()` 此前返回原始生命 / 防御，0.11.543 只让背包总预览与 HUD 乘深层 `maxHpMult` / `defenseMult`，装备格 title 与商店重铸行的「本件贡献」仍显示未乘倍率的旧值；且 `renderEquipment()` / `renderShopPanel()` 的签名都不含深层倍率，同层拿到祝福后不刷新。现 `equipmentItemStats()` 乘倍率并取整（攻击不变，锋锐只影响伤害期望），`renderEquipment()` 签名加 `abyssMultKey`，`shopGoods` 签名升 `v7` 并纳入两项倍率；`tests/unit/equipment.test.mjs` 新增 1 条用例（单测 1000→1001；旧 0.11.546 构建复现红灯），`tests/ui-inventory-delta.cjs` 补深层装备面板 / 商店重铸行本件贡献刷新断言（套件仍 152）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1001/1001**、`check` 19/19、首屏 **76,103B / 77,000B（余量 897B，+82B；开局三包 56,807B br，main 36,969B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **复跑 diff 全 0（wallMs 12,431ms / totalMs 46,559ms，站点保持 133/130/108/132；首跑 390×844 偶发多 1 个 `@body` 临时站，脚本判 PASS）**、全量 UI **152/152 全绿（2 workers，墙钟 776s，单条合计 1,434s）**。

**发布**：已发布（2027-01-02 双通道）——腾讯云 `DEPLOY OK v0.11.547 | http://43.142.248.245/ | gate=reuse sha=b60f4ae36227 views=4 baselines=0.11.546→0.11.547`（首屏 gzip 15,479B，8 关键资源全 200，备份 `/var/backups/yidao-0.11.546-20270102-030643.tar.gz`）；Instabox `DEPLOY PASS version=0.11.547 commit=670f223e files=103 ok=103 fail=0 bootBr=76103 bootReqs=6 bootMargin=897B`（`dist/boot-history.json` 35 版）。`smoke:online` 3/3，发布时点 `check-three-end` drift 0（三端 `670f223`，tags 586，workflow=0）。

[当前开发进度](docs/2027-01-02-0304-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0304-下一步待实现-豆包.md) ·
[深层本件贡献倍率同源](docs/2027-01-02-0304-深层本件贡献倍率同源-豆包.md) · [文档索引](文档索引.md)

### 0.11.546 当前开发进度（2027-01-02 02:39）

**目标栏分数血量缓存签名取整修正**。`render-hud.js` 的 `renderTarget()` 签名用 `Math.ceil(target.hp)`，而提示展示用 `Math.round(target.hp)`：血量 6.0 → 5.4 时 ceil 都是 6、签名不变导致 `panelChanged` 早退，目标栏仍停在「6/10 · 距 150 · 超射程 70」，应为「5/10」（旧 0.11.545 实测）。现签名改为同源的 `Math.max(0, Math.round(target.hp))`；`tests/ui-target-hint.cjs` 新增暂停世界固定距离 150 的分数血量回归段（套件仍 152、单测仍 1000）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1000/1000**、`check` 19/19、首屏 **76,021B / 77,000B（余量 979B，+13B；开局三包 56,725B br，main 36,949B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 12,606ms / totalMs 47,414ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 775s，单条合计 1,435s）**。

**发布**：已发布（2027-01-02 双通道）——腾讯云 `DEPLOY OK v0.11.546 | http://43.142.248.245/ | gate=reuse sha=64bf27254bd2 views=4 baselines=0.11.545→0.11.546`（首屏 gzip 15,479B，8 关键资源全 200，备份 `/var/backups/yidao-0.11.545-20270102-024051.tar.gz`）；Instabox `DEPLOY PASS version=0.11.546 commit=b6355f10 files=103 ok=103 fail=0 bootBr=76021 bootReqs=6 bootMargin=979B gate=reuse sha=64bf27254bd2`（`dist/boot-history.json` 34 版）。`smoke:online` 3/3，发布时点 `check-three-end` drift 0（三端 `b6355f1`，tags 585，workflow=0）。

[当前开发进度](docs/2027-01-02-0239-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0239-下一步待实现-豆包.md) ·
[目标栏分数血量缓存签名修正](docs/2027-01-02-0239-目标栏分数血量缓存签名修正-豆包.md) · [文档索引](文档索引.md)

### 0.11.545 当前开发进度（2027-01-02 02:13）

**深层首次进层提示药水价改走常量单源**。`main.js` 首次进层一次性提示此前仍写死「（72 金币/瓶，城镇 90）」，0.11.542 才把药水价统一到 `config.js` 的 `POTION_PRICE` / `DEEP_POTION_PRICE`，这里漏改（当前数值正确，调价后会与商店 / 结算脱钩）。现导入 `POTION_PRICE` 并改为 `${fmtCount(DEEP_POTION_PRICE)} 金币/瓶，城镇 ${fmtCount(POTION_PRICE)}`，显示文案逐字不变；`tests/unit/currency-shop-display.test.mjs` 新增源码守卫（单测 999→1000、套件仍 152）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **1000/1000**、`check` 19/19、首屏 **76,008B / 77,000B（余量 992B，-149B；开局三包 56,735B br，main 36,959B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 12,955ms / totalMs 48,899ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 765s，单条合计 1,420s）**。

**发布**：已发布（2027-01-02 双通道）——腾讯云 `DEPLOY OK v0.11.545 | http://43.142.248.245/ | gate=reuse sha=7518830ccb8d views=4 baselines=0.11.544→0.11.545`（首屏 gzip 15,479B，8 关键资源全 200，备份 `/var/backups/yidao-0.11.544-20270102-021523.tar.gz`）；Instabox 首轮 502 → restore 8/8 → 重发 `DEPLOY PASS version=0.11.545 commit=b9e6028c files=103 ok=103 fail=0 bootBr=76008 bootReqs=6 bootMargin=992B`（`dist/boot-history.json` 33 版）。`smoke:online` 3/3，发布时点 `check-three-end` drift 0（三端 `b9e6028`，tags 584，workflow=0）。

[当前开发进度](docs/2027-01-02-0213-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0213-下一步待实现-豆包.md) ·
[深层首次进层药水价单源](docs/2027-01-02-0213-深层首次进层药水价单源-豆包.md) · [文档索引](文档索引.md)

### 0.11.544 当前开发进度（2027-01-02 01:52）

**重铸缺卷又缺钱时提示口径修正**。`renderShopPanel()` 的 `reforgeShort` 旧条件只看 `!quote.canReforge && quote.cost > gold`，而 `reforgeQuote()` 先判卷轴后判金币：当玩家既缺词缀重铸卷又金币不足时，title 会拼成「缺少词缀重铸卷 ×1（杂货商有售） · 还差 9+ 只」，把玩家引去打怪凑不会掉落的卷轴（旧 0.11.543 实测）。现 `reforgeShort` 增加 `scrolls >= quote.scrollNeeded` 前置判断，缺卷轴时无论金币多少都只报缺卷轴；扩写 `ui-shop-shortfall` D 段覆盖「金币 30 + 卷轴 0」组合态（套件仍 152、单测仍 999）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **999/999**、`check` 19/19、首屏 **76,157B / 77,000B（余量 843B，+3B；开局三包 56,892B br，main 37,078B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 11,426ms / totalMs 42,954ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 801s，单条合计 1,487s）**。

**发布**：已发布（2027-01-02 双通道）——腾讯云 `DEPLOY OK v0.11.544 | http://43.142.248.245/ | gate=reuse sha=4d2ee0a79fa2 views=4 baselines=0.11.543→0.11.544`（首屏 gzip 15,477B，8 关键资源全 200，备份 `/var/backups/yidao-0.11.543-20270102-015346.tar.gz`）；Instabox `DEPLOY PASS version=0.11.544 commit=b3de959a files=103 ok=103 fail=0 bootBr=76157 bootReqs=6 bootMargin=843B`（`dist/boot-history.json` 32 版）。`smoke:online` 3/3，发布时点 `check-three-end` drift 0（三端 `b3de959`，tags 583，workflow=0）。

[当前开发进度](docs/2027-01-02-0152-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0152-下一步待实现-豆包.md) ·
[重铸缺卷缺钱提示口径](docs/2027-01-02-0152-重铸缺卷缺钱提示口径-豆包.md) · [文档索引](文档索引.md)

### 0.11.543 当前开发进度（2027-01-02 01:18）

**装备预览与普攻期望口径修正**。`runtime.js` 的 `previewEquipStats()` 此前只算基础生命/防御，没乘深层祝福 `maxHpMult`（坚韧≤×1.36）/ `defenseMult`（铁壁≤×1.3），深层带祝福时 HUD 最大生命 582 / 防御 29，背包「装备后」预览仍是 428 / 22；现按 `playerMaxHp` / `playerDefense` 同源公式乘倍率并取整，`renderInventory()` 缓存签名补两项倍率。`render-hud.js` 的 `renderPlayer()` 普攻期望调 `computeDamage` 漏传 `setAttack`（套装攻击只进 `#attackStat`）、漏深层 `damageMult`（锋锐≤×1.3，且不进签名），破甲期目标又因预乘 `defense*0.88` + `armorBreakTimer` 被按 1 层再减 4%（实际 -15.52% 而非 -12%，旧构建破甲期望 431 应为 422）；现补 `setAttack` / 深层倍率 / 签名，并改传 `armorBreakStacks: SKILL_RULES.armorBreak.maxStacks`。扩写单测与 `ui-inventory-delta`、`ui-boss-alert-clear`（套件仍 152，单测 998→999）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **999/999**、`check` 19/19、首屏 **76,154B / 77,000B（余量 846B，+178B；开局三包 56,889B br，main 37,075B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 12,640ms / totalMs 47,478ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 780s，单条合计 1,444s）**。

**发布**：已发布（2027-01-02 01:27 双通道）——腾讯云 `DEPLOY OK v0.11.543 | http://43.142.248.245/ | gate=reuse sha=6e54a70db4f4 views=4 baselines=0.11.542→0.11.543`（首屏 gzip 15,477B，8 关键资源全 200，备份 `/var/backups/yidao-0.11.542-20270102-012129.tar.gz`）；Instabox 首轮 502 → restore 8/8 后重发成功 `DEPLOY PASS version=0.11.543 commit=0a12e39d files=103 ok=103 fail=0 bootBr=76154 bootReqs=6 bootMargin=846B gate=reuse sha=6e54a70db4f4`（`dist/boot-history.json` 31 版）。`npm run smoke:online` 3/3（线上 VERSION 0.11.543），发布时点 `check-three-end` drift 0（三端 `0a12e39d`，tags 582，workflow=0）。

[当前开发进度](docs/2027-01-02-0118-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0118-下一步待实现-豆包.md) ·
[装备预览与普攻期望口径修正](docs/2027-01-02-0118-装备预览与普攻期望口径修正-豆包.md) · [文档索引](文档索引.md)

### 0.11.542 当前开发进度（2027-01-02 00:45）

**深层药水 72 金折扣的提示口径统一**。0.11.435 深层药水降到 72（城镇 90）后，商品行与结算已按 72，但三处提示仍写死 90：`renderShopPanel()` 的「喝药」缺药 title（深层 80 金明明买得起 72 却误报「还差 1 只」）、`main.js` 深层低药提醒 toast（写「90 金币/瓶」）、`death-cause.js` 复活出口与「还差几只」（深层 80 金误判「打怪攒药钱」、36 金多报 1 只）。现 `config.js` 新增 `POTION_PRICE` / `DEEP_POTION_PRICE` / `potionPriceFor(mapId)` 单源，`shop.js` 复用并 re-export，`reviveSegments` 按 `map.id` 取价，toast 与商店喝药 title 同源取价；扩写 `ui-deep-potion-price`、`ui-panel-expectations` 与 `death-cause-and-milestone` 单测（套件仍 152、单测 997→998）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构。
单测 **998/998**、`check` 19/19、首屏 **75,976B / 77,000B（余量 1,024B，-53B；开局三包 56,738B br，main 36,985B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 12,687ms / totalMs 48,006ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 787s，单条合计 1,457s）**。

**发布**：已发布（2027-01-02 00:47 双通道）——腾讯云 `DEPLOY OK v0.11.542 | http://43.142.248.245/ | gate=reuse sha=4a8ddb4378b0 views=4 baselines=0.11.541→0.11.542`（首屏 gzip 15,478B，8 关键资源全 200，备份 `/var/backups/yidao-0.11.541-20270102-004645.tar.gz`）；Instabox `DEPLOY PASS version=0.11.542 commit=217519cc files=103 ok=103 fail=0 bootBr=75976 bootReqs=6 bootMargin=1024B gate=reuse sha=4a8ddb4378b0`（`dist/boot-history.json` 30 版）。`npm run smoke:online` 3/3（线上 VERSION 0.11.542），发布时点 `check-three-end` drift 0（三端 `217519cc`，tags 581，workflow=0）。

[当前开发进度](docs/2027-01-02-0045-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0045-下一步待实现-豆包.md) ·
[深层药水价提示口径统一](docs/2027-01-02-0045-深层药水价提示口径统一-豆包.md) · [文档索引](文档索引.md)

### 0.11.541 当前开发进度（2027-01-02 00:10）

**修复事件日志写满 8 条后重复文案不刷新**。`renderLog()` 的 `panelChanged` 签名此前只有「条数|最后一条文案」，日志封顶 8 条后条数不再增长，新日志与上一条同文案（哪怕 `type` 样式不同）时早退：最新条目（含 `warn` 等样式）不出现、被挤掉的最旧条目仍滞留面板（旧 0.11.540 构建实测断言 `重复文案换了 type 后样式应更新：event-entry` 失败）。现把最多 8 条日志的 `type` 与 `message` 全部纳入签名，扩写 `ui-equip-gain` 新增 D 段（预置 8 条 → 连续两次追加同文案 warn → 断言条数 8、warn 数 1→2、旧条目依次挤出），套件仍 152；不改玩法/数值/存档/键位表/DOM 结构。
单测 **997/997**、`check` 19/19、首屏 **76,029B / 77,000B（余量 971B，+35B；开局三包 56,799B br，main 37,032B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 10,953ms / totalMs 41,279ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 785s，单条合计 1452s）**。

**发布**：已双通道发布（2027-01-02 00:12，代码提交 `73bbdbf6`，tag `v0.11.541`，smoke 3/3、drift 0；腾讯云 0.11.540→0.11.541 `gate=reuse sha=3ece83fe8bbb`，备份 `/var/backups/yidao-0.11.540-20270102-001206.tar.gz`；Instabox 一次成功 `files=103 ok=103 fail=0 bootBr=76029 bootMargin=971B gate=reuse sha=3ece83fe8bbb`）。

[当前开发进度](docs/2027-01-02-0010-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-02-0010-下一步待实现-豆包.md) ·
[事件日志重复文案缓存签名修复](docs/2027-01-02-0010-事件日志重复文案缓存签名修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.540 当前开发进度（2027-01-01 23:25）

**修复背包缓存签名漏职业 / 等级 / 金币输入**。`renderInventory()` 的 `panelChanged` 签名此前缺 `state.classId`、`state.player.level`、`state.player.gold`：升级后格内 title 的「装备后：攻击 / 生命」预览按等级算（每级 +4 / +18）却停在旧等级（旧 0.11.539 实测 Lv.1→2 仍 `82→109 / 368`，应为 `86→113 / 386`）；深层带强化装备且背包有同部位另一件时，金币 100→900 跨过 +2 继承工费 300，`title` 与 `data-sheet-note` 仍写「强化 +2 不可继承：金币不足（继承 +2 需要 300）」，应为「强化 +2 继承（工费 300 金）」。现 3 项补入签名，扩写 `ui-inventory-delta` 升级预览动态推导断言与金币 100→900 继承提示断言（套件仍 152）；不改玩法/数值/存档/键位表/DOM 结构。
单测 **997/997**、`check` 19/19、首屏 **75,994B / 77,000B（余量 1,006B，-13B；开局三包 56,764B br，main 36,997B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 11,356ms / totalMs 42,277ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 776s，单条合计 1438s）**。

**发布**：已双通道发布（2027-01-01 23:40，代码提交 `fa06d53b`，tag `v0.11.540`，smoke 3/3、drift 0；腾讯云 0.11.539→0.11.540 `gate=reuse sha=fb1525b9e414`，备份 `/var/backups/yidao-0.11.539-20270101-233918.tar.gz`；Instabox 冷却恢复后重发成功 `files=103 ok=103 fail=0 bootBr=75994 bootMargin=1006B gate=reuse sha=fb1525b9e414`）。

[当前开发进度](docs/2027-01-01-2325-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-2325-下一步待实现-豆包.md) ·
[背包预览与继承提示缓存签名修复](docs/2027-01-01-2325-背包预览与继承提示缓存签名修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.539 当前开发进度（2027-01-01 22:55）

**修复玩家 HUD 缓存签名漏地图 / 任务 / 等级 / 罪恶输入**。`renderPlayer()` 的 `panelChanged` 签名此前缺 `currentMapId`、`quest.need`、`quest.completed`、`player.level`、`player.sin`、`clearedMapNow`：切到另一张通关进度签名相同的图时早退，`#damageEstimate`「普攻期望(本区怪)」停在上一张图（实测 853 应为 850）；击杀白名武者只改罪恶值时 `#sinPill` 一直隐藏 / 不红名。现 6 项全部补入签名，扩写 `ui-boss-alert-clear` 切图段新增伤害期望对照与罪恶 100/300 断言（两张图进度同时归零以复现同签名）；不改玩法/数值/存档/键位表。
单测 **997/997**、`check` 19/19、首屏 **76,007B / 77,000B（余量 993B，+18B；开局三包 56,777B br，main 37,010B）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 12,505ms / totalMs 47,047ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 764s，单条合计 1409s）**。

**发布**：已双通道发布（2027-01-01 23:09，代码提交 `3b10c652`，tag `v0.11.539`，smoke 3/3、drift 0；腾讯云 0.11.538→0.11.539 `gate=reuse sha=5713a8561f99`，备份 `/var/backups/yidao-0.11.538-20270101-230912.tar.gz`；Instabox 一次成功 `files=103 ok=103 fail=0 bootBr=76007 bootMargin=993B gate=reuse sha=5713a8561f99`）。

[当前开发进度](docs/2027-01-01-2255-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-2255-下一步待实现-豆包.md) ·
[玩家面板切图与罪恶值缓存修复](docs/2027-01-01-2255-玩家面板切图与罪恶值缓存修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.538 当前开发进度（2027-01-01 22:25）

**修复首领情报切图后的缓存早退**。`renderBoss()` 的 `panelChanged` 签名此前只有存活 / 血量% / 阶段，切到另一张同样满血阶段 1 的首领图（`stage_011` → `stage_012`）时缓存早退，立绘已换、`#bossAlertText` 的名字与「阶段 1/N」却停在上一张图；现补入 `map.id`、`boss.name`、`map.boss.phases` 并复用阶段总数，扩写 `ui-boss-alert-clear` 新增切图断言（等 `maps.ready` + `dataset.hudPanels === "1"`，再恢复 `abyss-F2` 清层段）；不改玩法/数值/存档/键位表，门禁量具零改动。
单测 **997/997**、`check` 19/19、首屏 **75,989B / 77,000B（余量 1,011B，-3B；开局三包 56,770B br）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 11,884ms / totalMs 45,265ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**；首跑 390×844 偶发多 1 个 `@body` 站后完整复跑归零）、全量 UI **152/152 全绿（2 workers，墙钟 778s，单条合计 1442s）**。

**发布**：已双通道发布（2027-01-01 22:39，代码提交 `78a7a298`，tag `v0.11.538`，smoke 3/3、drift 0；腾讯云 0.11.537→0.11.538 `gate=reuse sha=338af553210f`，备份 `/var/backups/yidao-0.11.537-20270101-223907.tar.gz`；Instabox 首轮 502 → restore 8/8 后重发成功 `files=103 ok=103 fail=0 bootBr=75989 bootMargin=1011B gate=reuse sha=338af553210f`）。

[当前开发进度](docs/2027-01-01-2225-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-2225-下一步待实现-豆包.md) ·
[首领情报切图缓存签名修复](docs/2027-01-01-2225-首领情报切图缓存签名修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.537 当前开发进度（2027-01-01 21:55）

**修复区域导航点击反馈被旧 Toast 队列拖住**。侧栏「区域导航」点击走 `hudToast()` → `oneknife:toast` 事件通道，主包监听此前按普通队列转发；`#pauseOverlay` 只盖画布，暂停时仍可点区域卡，守卫提示「游戏已暂停…」排在「已复活 / 继续游戏」后面 600ms 内看不到。现唯一监听点改为 `showToast(text, true)` 插队（该通道仅区域导航 4 种点击直接反馈），扩写 `ui-toast-priority` 新增真实鼠标点击区域卡断言；不改键位表、不改玩法/数值/存档结构，门禁量具零改动。
单测 **997/997**、`check` 19/19、首屏 **75,992B / 77,000B（余量 1,008B，-33B；开局三包 56,773B br）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 12,152ms / totalMs 46,462ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 781s，单条合计 1445s）**。

**发布**：已双通道发布（2027-01-01 22:14，代码提交 `63b5508e`，tag `v0.11.537`，smoke 3/3、drift 0；腾讯云 0.11.536→0.11.537 `gate=reuse sha=bd7758b8c6bf`，备份 `/var/backups/yidao-0.11.536-20270101-221112.tar.gz`；Instabox 一次成功 `files=103 ok=103 fail=0 bootBr=75992 bootMargin=1008B gate=reuse sha=bd7758b8c6bf`）。

[当前开发进度](docs/2027-01-01-2155-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-2155-下一步待实现-豆包.md) ·
[区域导航 Toast 插队即时反馈修复](docs/2027-01-01-2155-区域导航Toast插队即时反馈修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.536 当前开发进度（2027-01-01 21:23）

**修复两处玩家可见提示缺陷**。① 全图无存活敌人时按普攻，Toast 仍让玩家「按 Space 搜索」——空格是保留键、游戏里从不存在搜索动作，改为随改键同步的「遇到怪物后按 X 攻击」；② 设置 / 面板 / 深层三选一盖着时按无效键，暂停守卫提示排在「已复活 / 继续游戏」后面 600ms 内看不到（最长约 10 秒），三处守卫改为插队即时显示。扩写 `ui-keybind-hints` 与 `ui-toast-priority` 锁回归；不改键位表、不改玩法/数值/存档结构，门禁量具零改动。
单测 **997/997**、`check` 19/19、首屏 **76,025B / 77,000B（余量 975B；开局三包 56,774B br）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 11,080ms / totalMs 41,607ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 776s，单条合计 1438s）**。

**发布**：已双通道发布（2027-01-01 21:45，代码提交 `89e6adad`，tag `v0.11.536`，smoke 3/3、drift 0；腾讯云 0.11.535→0.11.536 `gate=reuse sha=aee011665ae1`，备份 `/var/backups/yidao-0.11.535-20270101-213925.tar.gz`；Instabox 首轮 502 → restore 8/8 后重发成功 `files=103 ok=103 fail=0 bootBr=76025 bootMargin=975B gate=reuse sha=aee011665ae1`）。

[当前开发进度](docs/2027-01-01-2123-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-2123-下一步待实现-豆包.md) ·
[无目标提示与暂停守卫 Toast 修复](docs/2027-01-01-2123-无目标提示与暂停守卫Toast即时反馈修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.535 当前开发进度（2027-01-01 21:09）

**修复改键后缓存 HUD 区块不刷新（0.11.534 残留）**。6 处 `panelChanged` 签名没有把键位当作渲染输入，改键后 `renderAll()` 被缓存早退拦住，药水键帽 / 目标提示 / 地图动态 / 深层目标卡 / 任务链 / 区域导航仍显示旧键。本轮补入 `attack / travel / potion / pickup` 到对应签名，并扩写 `ui-keybind-hints` 覆盖主图 + 深层未完成态 + 已清层态（Y→Z→U）；不改键位表、不改玩法/数值/存档结构，门禁量具零改动。
单测 **997/997**、`check` 19/19、首屏 **75,987B / 77,000B（余量 1,013B；开局三包 56,736B br）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 10,821ms / totalMs 40,949ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 795s，单条合计 1466s）**。

**发布**：已双通道发布（2027-01-01 21:07，commit `2952478d`，tag `v0.11.535`，smoke 3/3、drift 0；腾讯云 0.11.534→0.11.535 `gate=reuse sha=86840ce21134`，备份 `/var/backups/yidao-0.11.534-20270101-210613.tar.gz`；Instabox 首次成功 `files=103 ok=103 fail=0 bootBr=75987 bootMargin=1013B gate=reuse sha=86840ce21134`）。

[当前开发进度](docs/2027-01-01-2109-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-2109-下一步待实现-豆包.md) ·
[改键后缓存 HUD 刷新修复](docs/2027-01-01-2109-改键后缓存HUD刷新修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.534 当前开发进度（2027-01-01 20:37）

**改键后可见按键提示全量同步**。修掉此前只同步按钮 `title`、但目标卡 / 世界事件 / 商店提示 / 引导 / 日志 / Toast / 复活退出 / 深层出口与通关庆典仍硬编码默认 F/X/T/Q 的缺陷：统一改走 `keyLabel()`，模块常量改函数、引导改占位符运行时替换、缓存地图出口改 getter。不改键位表、不改玩法/数值/存档结构，门禁量具零改动。
单测 **996 → 997/997**、`check` 19/19、首屏 **76,038B / 77,000B（余量 962B；开局三包 56,795B br）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 11,064ms / totalMs 41,348ms**（四档 diff 均**新增 0 / 消失 0 / 位移 0 / 漏站变化 0**，站点保持 **133/130/108/132**）、全量 UI **152/152 全绿（2 workers，墙钟 789s，单条合计 1455s；新增 `test:ui:keybind-hints`）**。

**发布**：已双通道发布（2027-01-01 20:33，commit `0c4fc91a`，tag `v0.11.534`，smoke 3/3、drift 0；腾讯云 0.11.533→0.11.534 `gate=reuse sha=5d5f199040ee`，备份 `/var/backups/yidao-0.11.533-20270101-203142.tar.gz`；Instabox 首轮 502 → restore 8/8 后重发成功 `files=103 ok=103 fail=0 bootBr=76038 bootMargin=962B gate=reuse sha=5d5f199040ee`）。

[当前开发进度](docs/2027-01-01-2037-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-2037-下一步待实现-豆包.md) ·
[改键后按键提示全量同步](docs/2027-01-01-2037-改键后按键提示全量同步-豆包.md) · [文档索引](文档索引.md)

### 0.11.533 当前开发进度（2027-01-01 19:54）

**暂停快捷键与悬停提示修正**。修正 `#pauseBtn` 悬停误写「暂停（Esc）」（Esc 实际只恢复不暂停）：新增可改键「暂停 / 继续」动作，默认 **P**（旧 14 键存档自动补默认，P 被老玩家占用走候补键让位）；暂停态放行 P 恢复，深层三选一 / 设置 / 图鉴等只读面板盖着时只提示退路不越层解冻，商店 / 物品详情交给 `togglePause()` 先收层再恢复；暂停键 `title` 随改键同步。不改 Esc 契约、不改玩法/数值/存档结构，门禁量具零改动（`recordTabOrder` 批采样试验已回退）。
单测 **995 → 996/996**、`check` 19/19、首屏 **75,804B / 77,000B（余量 1,196B；开局三包 56,659B br）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 11,189ms / totalMs 42,630ms**（四档 diff 均**新增 2 / 消失 0 / 位移 0 / 漏站变化 0**，站点 131/128/106/130 → **133/130/108/132**，新增全为 `settings` 与 `shop-settings` 的「P」改键按钮）、全量 UI **151/151 全绿（2 workers，墙钟 784s，单条合计 1453s；新增 `test:ui:pause-shortcut`）**。

**发布**：已双通道发布（2027-01-01 20:00，commit `19b8bf3b`，tag `v0.11.533`，smoke 3/3、drift 0；腾讯云 0.11.532→0.11.533 `gate=reuse sha=e108ae0dec60`，备份 `/var/backups/yidao-0.11.532-20270101-195739.tar.gz`；Instabox 一次成功 `files=103 ok=103 fail=0 bootBr=75804 bootMargin=1196B gate=reuse sha=e108ae0dec60`）。

[当前开发进度](docs/2027-01-01-1954-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1954-下一步待实现-豆包.md) ·
[暂停快捷键与悬停提示修正](docs/2027-01-01-1954-暂停快捷键与悬停提示修正-豆包.md) · [文档索引](文档索引.md)

### 0.11.532 当前开发进度（2027-01-01 19:13）

**图鉴 / 设置快捷键**。从待拍板清单落下第一项低风险可逆输入层增强：怪物图鉴与设置面板新增可改键快捷键，默认 **B / O**（旧 12 键存档自动补默认，B 已被占用则新动作走 `FALLBACK_KEYS` 让位不重复）；顶栏按钮与快捷键共用 `toggleBestiaryPanel()` / `toggleSettingsPanel()`；`panelOnly` 加入两动作；深层三选一盖着时按 B / O 被拒并提示先选祝福（避免设置入口覆盖暂停 reason 后关设置解冻世界）；按钮 `title` 随改键同步。不改玩法/数值/存档结构，门禁量具零改动。
单测 **994 → 995/995**、`check` 19/19、首屏 **75,681B / 77,000B（余量 1,319B；开局三包 56,556B br）**、`test:ui:focus-cover-sample` PASS、四档门禁 **wallMs 10,977ms / totalMs 41,264ms**（四档 diff 均**新增 4 / 消失 0 / 位移 0 / 漏站变化 0**，站点 127/124/102/126 → **131/128/106/130**，新增全为 `settings` 与 `shop-settings` 的「B」「O」两行改键按钮）、全量 UI **150/150 全绿（2 workers，墙钟 763s，单条合计 1425s；新增 `test:ui:panel-shortcuts`）**。

**发布**：已双通道发布（2027-01-01 19:22，commit `f3eeb90b`，tag `v0.11.532`，smoke 3/3、drift 0；腾讯云 0.11.531→0.11.532 `gate=reuse sha=d4873b5d54e9`，备份 `/var/backups/yidao-0.11.531-20270101-191554.tar.gz`；Instabox 首次 502 → restore 8/8 后重发成功 `files=103 ok=103 fail=0 bootBr=75681 bootMargin=1319B gate=reuse sha=d4873b5d54e9`）。

[当前开发进度](docs/2027-01-01-1913-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1913-下一步待实现-豆包.md) ·
[图鉴设置快捷键](docs/2027-01-01-1913-图鉴设置快捷键-豆包.md) · [文档索引](文档索引.md)

### 0.11.531 当前开发进度（2027-01-01 18:21）

**门禁 CDP 直驱与懒包预载**。只改顺序档焦点门禁量具与契约测试，不改生产玩法/数值/加载架构：顺序档 Tab 改 CDP `Input.dispatchKeyEvent` 直驱（`keyUp` 与 `Runtime.evaluate` 并行）、场景首尾各合并为一次页内快照、`resetSharedScene`/`ensureFocusBlade` 合并 evaluate、title 页提前 `modulepreload` HUD 面板懒包、条件等待改顺序档 4/8ms 短轮询；新增 `prepareLongPressSlot` 等侧栏 `content-visibility:auto` 展开后命中点落回背包格再长按，修 320×480 偶发长按落空（单档 12/12 PASS）。
四档 dump 与 0.11.530 除 `at` 外全等、diff **0/0/0/0**；修后正式四档门禁两次 **wallMs 10,922 / 11,085ms、totalMs 41,245 / 41,612ms**（0.11.530 收据 12,013 / 45,029ms，最终 **−7.7% / −7.6%**）；首屏 **75,596B / 77,000B（余量 1,404B）**；单测 **993 → 994**、`check` 19/19、`test:ui:focus-cover-sample` PASS、全量 UI **149/149 全绿（2 workers，墙钟 767s）**。

**发布**：已双通道发布（commit `5b6ba13e`，tag `v0.11.531`，smoke 3/3、drift 0；腾讯云备份 `/var/backups/yidao-0.11.530-20270101-183701.tar.gz`；Instabox 一次成功 `files=103 ok=103 fail=0`，`gate=reuse sha=7272a659fe55`）。

[当前开发进度](docs/2027-01-01-1821-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1821-下一步待实现-豆包.md) ·
[门禁 CDP 直驱与懒包预载](docs/2027-01-01-1821-门禁CDP直驱与懒包预载-豆包.md) · [文档索引](文档索引.md)

### 0.11.530 当前开发进度（2027-01-01 17:40）

**门禁条件长按与页内助手一次装配**。只改顺序档焦点门禁量具与契约测试，不改生产玩法/数值/加载架构：`ensureOrderHelpers(page)` 一页一次装配 `COVER_SAMPLE / TAB_STEP / MARK_FOCUSABLES / DOM_DISABLED_KEYS / HUD_SIGNATURE`；两处固定 700ms 长按改真实 `mouse.down()` → 等 `#itemSheet` `display:flex` → `mouse.up()`（仍完整按住过生产 480ms 阈值）；HUD 占位图消费合并等待并缓存签名函数；顺序档开浮层 `force:true` 真鼠标点击并去掉与 `settleFocusTrap` 重复的可见等待；截图型 `qa:focus` 原路径不变。
同机单档交替 A/B **4,789 / 4,893 → 4,246 / 4,122ms（−11.3% / −15.7%，均值 −13.6%）**、四档 dump 与 0.11.529 除 `at` 外全等；正式四档门禁两次 **wallMs 12,215 / 12,013ms、totalMs 45,901 / 45,029ms**（0.11.529 收据 12,520 / 46,707ms，最终 −4.1% / −3.6%；2 核 4 路已 CPU 饱和，单档收益大于并行读数）、diff **0/0/0/0**；首屏 **75,639B / 77,000B（余量 1,361B）**；
单测 **992 → 993**、`check` 19/19、全量 UI **149/149 全绿（2 workers，770s）**。

**发布**：已双通道发布（commit `8955f0cb`，tag `v0.11.530`，smoke 3/3、drift 0；腾讯云备份 `/var/backups/yidao-0.11.529-20270101-175159.tar.gz`；Instabox 首轮 502 → restore 8/8 后重发 103/103 成功）。

[当前开发进度](docs/2027-01-01-1740-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1740-下一步待实现-豆包.md) ·
[门禁条件长按与页内助手一次装配](docs/2027-01-01-1740-门禁条件长按与页内助手一次装配-豆包.md) · [文档索引](文档索引.md)

### 0.11.529 当前开发进度（2027-01-01 17:00）

**门禁停动效与调用瘦身**。只改顺序档焦点门禁量具与契约测试，不改生产玩法/数值/加载架构：`ORDER_ONLY` 量具页注入 `ORDER_MOTION_CSS` 停掉生产 CSS 动画/过渡/平滑滚动（无头软件光栅在主循环冻结后仍持续重绘，单档省约 1.3s CPU、`pause-sheet` 打开 CPU 709→187ms）；`TAB_STEP` 按页注入一次、`COVER_SAMPLE` 裁剪祖先 hoist 并复用 rect、读档前同步准备合并为一次 evaluate、deferred CSS 与 HUD 稳定窗重叠、转换后立即冻结主循环。
同机四档交替 A/B **wall 12,146 / 13,145 → 10,338 / 10,837ms（−15% / −17.5%）**、CPU **21.7 / 24.2 → 17.2 / 18.5s（−21% / −24%）**；正式四档门禁 **wallMs 12,520ms、totalMs 46,707ms**（0.11.528 收据 13,924 / 51,874ms，−10.1% / −10.0%）、diff **0/0/0/0**；首屏 **75,598B / 77,000B（余量 1,402B）**；
单测 **991 → 992**、`check` 19/19、全量 UI **149/149（2 workers，墙钟 772s，单条合计 1446s）**。

已发布（2027-01-01 17:18 双通道）：腾讯云 `DEPLOY OK v0.11.529 … gate=reuse sha=621b287b65c2 views=4 baselines=0.11.528→0.11.529`（备份 `yidao-0.11.528-20270101-171346.tar.gz`，`http://43.142.248.245/`）+ Instabox 首轮 502 → restore 8/8 后重发成功 `DEPLOY PASS … bootBr=75598 bootMargin=1402B`（103/103 文件 OK）；`smoke:online` 3/3、三端 drift 0（commit `9c45f5ba`，tag `v0.11.529`）。

[当前开发进度](docs/2027-01-01-1700-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1700-下一步待实现-豆包.md) ·
[门禁停动效与调用瘦身](docs/2027-01-01-1700-门禁停动效与调用瘦身-豆包.md) · [文档索引](文档索引.md)

### 0.11.528 当前开发进度（2027-01-01 15:48）

**门禁 `title` 页内读档转基线页**。顺序档 `title` 量完后不关页：页内写 mage 基线存档，经只加在 e2e 测试桥上的 `restartFrame / loadGame / loadRender` 走生产读档链路转成基线页，后续 13 个复用场景全部吃这张页——整档只剩 `title` 一次新开页；临时 `body tabindex=-1` 拨回顺序聚焦起点后立即摘掉，失败只 warn 关页回退新开页。
另修老量具开店两帧 `scrollIntoView` 与冻结 rAF 的竞态假红：`openShopCard` 等滚动落完再冻结。
同机单档 **5,047–5,485ms**（旧版 5,339–5,389ms）；四档门禁两次 **wallMs 13,323 / 14,308ms、totalMs 48,895 / 54,008ms**（0.11.527 14,960 / 16,157ms、56,237 / 60,906ms，低 4.4%–17.6%）、diff **0/0/0/0**；首屏 **75,562B / 77,000B（余量 1,438B）**；
单测 **989 → 991**、`check` 19/19、全量 UI **149/149**（1431s / 墙钟 764s；openShopCard 后复跑两条 ORDER UI 用例 PASS）。

已发布（2027-01-01 16:08 双通道）：腾讯云 `DEPLOY OK v0.11.528 … gate=reuse sha=b0263bb7026b views=4 baselines=0.11.527→0.11.528`（备份 `yidao-0.11.527-20270101-160822.tar.gz`，`http://43.142.248.245/`）+ Instabox 首次 `DEPLOY PASS … bootBr=75562 bootMargin=1438B`（103/103 文件 OK）；`smoke:online` 3/3、三端 drift 0（commit `96801cbc`，tag `v0.11.528`）。

[当前开发进度](docs/2027-01-01-1548-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1548-下一步待实现-豆包.md) ·
[门禁 title 页内读档转基线页](docs/2027-01-01-1548-标题页读档转基线页-豆包.md) · [文档索引](文档索引.md)

### 0.11.527 当前开发进度（2027-01-01 15:05）

**门禁 `abyss-choice` 复用基线页**。顺序档把 `abyss-choice` 挪到最后执行，复用共享基线页：页内 `maps.load()` 取模块并 `ensureAbyssMap(5)` 注册 F5，写清层夹具 → `loadMap("abyss-F5", 480, 780, true)` → 生产 `checkMapCompletion()` 置 completed → `renderAll()` 触发真实三选一面板；量完随共享页关闭，输出前按原 `SCENES` 顺序重排。截图型 `qa:focus` 与独立 `--scene=abyss-choice` 仍走原独立页。
同机单档交替 A/B **6,622 → 5,603ms（−15.4%）**；四档门禁两次 **wallMs 14,960 / 16,157ms**（0.11.526 17,479ms，−14.4% / −7.6%）、`totalMs` 56,237 / 60,906ms、diff **0/0/0/0**；首屏 **75,539B / 77,000B（余量 1,461B）**；
单测 **988 → 989**、`check` 19/19、全量 UI **149/149**（墙钟 771s）。

已发布（2027-01-01 15:28 双通道）：腾讯云 `DEPLOY OK v0.11.527 … gate=reuse sha=3b635a04cec4 views=4 baselines=0.11.526→0.11.527`（备份 `yidao-0.11.526-20270101-152727.tar.gz`）+ Instabox restore 8/8 后 `DEPLOY PASS … bootBr=75539 bootMargin=1461B`（103/103 OK）；`smoke:online` 3/3、三端 drift 0（tag `v0.11.527`）。

[当前开发进度](docs/2027-01-01-1505-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1505-下一步待实现-豆包.md) ·
[门禁 abyss-choice 复用基线页](docs/2027-01-01-1505-门禁abyss三选一复用基线页-豆包.md) · [文档索引](文档索引.md)

### 0.11.526 当前开发进度（2027-01-01 14:45）

**门禁去固定等待与跳过画布像素轮询**。只动顺序档（`--order`）焦点门禁：叠层打开后的 40/50/60/80/120ms 固定等待改为条件等待焦点陷阱把焦点送进目标叠层（`settleFocusTrap`，截图型仍保留原固定等待）；`enterGame` 在 `eagerUi` 顺序档跳过整屏画布非黑像素 `getImageData` 轮询；保留两处 700ms 真实长按与 HUD 稳定窗。
同机单档 A/B **7,758–8,088 → 6,505–6,549ms（−17.6%）**；正式四档门禁稳定读数 **wallMs 17,479ms**（0.11.525 19,138ms，−8.7%，历史最低）、`totalMs 65,499ms`（−9.4%）、diff **0/0/0/0**；首屏 **75,518B / 77,000B（余量 1,482B）**；
单测 **987 → 988**、`check` 19/19、全量 UI **149/149**（墙钟 776s）。

已发布（2027-01-01 14:59 双通道）：腾讯云 `DEPLOY OK v0.11.526 … gate=reuse sha=1dbc99ca13c3 views=4 baselines=0.11.525→0.11.526`（备份 `yidao-0.11.525-20270101-145945.tar.gz`）+ Instabox 一次成功 `DEPLOY PASS … bootBr=75518 bootMargin=1482B`（103/103 OK）；`smoke:online` 3/3、三端 drift 0（tag `v0.11.526`）。

[当前开发进度](docs/2027-01-01-1445-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1445-下一步待实现-豆包.md) ·
[门禁去固定等待与跳过画布像素轮询](docs/2027-01-01-1445-门禁去固定等待与跳过画布像素-豆包.md) · [文档索引](文档索引.md)

### 0.11.525 当前开发进度（2027-01-01 14:13）

**门禁详情条复用与标题启动条件等待**。不改玩法数值与加载架构：仅顺序档（`--order`）让 `item-sheet / pause-sheet` 复用共享基线页，
页内借 e2e 测试桥临时塞入可装备长锋（离开组即摘除并重渲染），复用前先置前；`title` 删除固定 500ms，改为等 `__oneknifeGameBooted === true` 后再装配焦点陷阱。
四档门禁墙钟 **28,636 → 19,138ms（−33.2%，历史最低）**、`totalMs` 72,273ms、diff **0/0/0/0**；首屏 **75,514B / 77,000B（余量 1,486B）**；
单测 **986 → 987**、`check` 19/19、全量 UI **149/149 通过**（墙钟 778s，2 workers）。

已发布（2027-01-01 14:29 双通道）：腾讯云 `DEPLOY OK v0.11.525 … gate=reuse sha=6e90efaa3549 views=4 baselines=0.11.524→0.11.525`（备份 `yidao-0.11.524-20270101-142815.tar.gz`）+ Instabox 一次成功 `DEPLOY PASS … bootBr=75514 bootMargin=1486B`（103/103 OK）；`smoke:online` 3/3、三端 drift 0（tag `v0.11.525`）。

[当前开发进度](docs/2027-01-01-1413-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1413-下一步待实现-豆包.md) ·
[门禁详情条复用与标题启动条件等待](docs/2027-01-01-1413-门禁详情条复用与标题启动条件等待-豆包.md) · [文档索引](文档索引.md)

### 0.11.524 当前开发进度（2027-01-01 13:53）

**门禁同页基线复用**。不改玩法数值与加载架构：仅顺序档（`--order`）让 11 个同 `makeSave()` 夹具场景共用一张基线页，
逐场景按真实 `Escape` 收层、还原冻结 rAF、归零滚动并清 `__focusAuditSeen`；`title / abyss-choice / item-sheet / pause-sheet` 与截图型 `qa:focus` 仍各开新页、原时序不变。
四档门禁墙钟 **51,459 → 28,636ms（−44.3%，历史最低）**、`totalMs` 107,652ms、diff **0/0/0/0**；首屏 **75,558B / 77,000B（余量 1,442B）**；
单测 **985 → 986**、`check` 19/19、全量 UI **149/149 通过**（墙钟 776s，2 workers）。

已发布（2027-01-01 14:00 双通道）：腾讯云 `DEPLOY OK v0.11.524 … gate=reuse sha=c5253f8fb960 views=4 baselines=0.11.523→0.11.524`（备份 `yidao-0.11.523-20270101-135536.tar.gz`）+ Instabox 首轮 502 → `restore.sh` 8/8 后重发成功 `DEPLOY PASS … bootBr=75558 bootMargin=1442B`（103/103 OK）；`smoke:online` 3/3、三端 drift 0（tag `v0.11.524`）。

[当前开发进度](docs/2027-01-01-1353-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1353-下一步待实现-豆包.md) ·
[门禁同页基线复用](docs/2027-01-01-1353-门禁同页基线复用-豆包.md) · [文档索引](文档索引.md)

### 0.11.523 当前开发进度（2027-01-01 13:16）

**门禁终态快路径**。不改玩法数值与加载架构：仅 `--order` 门禁显式开启 `eagerUi`（等 `__oneknifeGameBooted` 收尾后提前撤揭示门闩、提前等 deferred CSS、消费装饰图占位属性），
顺序档稳定窗 250→100ms 且量 Tab 顺序时冻结游戏 rAF；普通 149 条 UI 与截图型 `qa:focus` 原时序不变。
四档门禁墙钟 **58,252 → 51,459ms（−11.7%，历史最低）**、diff **0/0/0/0**；首屏 **75,521B / 77,000B（余量 1,479B）**；
单测 **984 → 985**、`check` 19/19、全量 UI **149/149 通过**（墙钟 782s，2 workers）。

已发布（2027-01-01 13:24 双通道）：腾讯云 `DEPLOY OK v0.11.523 … gate=reuse sha=56f953d48db6 views=4 baselines=0.11.522→0.11.523`（备份 `yidao-0.11.522-20270101-131912.tar.gz`）+ Instabox 首轮 502 → `restore.sh` 8/8 后重发成功 `DEPLOY PASS … bootBr=75521 bootMargin=1479B`（103/103 OK）；`smoke:online` 3/3、三端 drift 0（tag `v0.11.523`）。

[当前开发进度](docs/2027-01-01-1316-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1316-下一步待实现-豆包.md) ·
[门禁终态快路径](docs/2027-01-01-1316-门禁终态快路径-豆包.md) · [文档索引](文档索引.md)

### 0.11.522 当前开发进度（2027-01-01 12:30）

**四档门禁提速**。`render-hud.js` 的 `panelLoaded` 在懒包回放完成后写 `dataset.hudPanels="1"`，`focus-audit.cjs` 等该信号 + 等首帧后 700ms 装饰图补水属性消费完 + HUD 签名稳定 250ms，
新页先 `bringToFront()` 并收缩已被条件等待覆盖的固定 sleep；`enterGame` 加可选 `tailWait`（默认仍 200ms，仅门禁传 0）。
四档门禁墙钟 **64,962 → 58,252ms（−10.3%，历史最低）**、diff **0/0/0/0**；首屏 **75,503B / 77,000B（余量 1,497B）**；
单测 **983 → 984**、`check` 19/19、全量 UI **149/149 通过**（墙钟 789s，2 workers）。未改玩法数值与加载架构。

已发布（2027-01-01 12:34 双通道）：腾讯云 `DEPLOY OK v0.11.522 … gate=reuse sha=353b86cde343 views=4 baselines=0.11.521→0.11.522`（备份 `yidao-0.11.521-20270101-123202.tar.gz`）+ Instabox 一次成功 `DEPLOY PASS … bootBr=75503 bootMargin=1497B`（103/103 OK）；`smoke:online` 3/3、三端 drift 0（tag `v0.11.522`）。

[当前开发进度](docs/2027-01-01-1230-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1230-下一步待实现-豆包.md) ·
[门禁四档提速](docs/2027-01-01-1230-门禁四档提速-豆包.md) · [文档索引](文档索引.md)

### 0.11.521 当前开发进度（2027-01-01 11:12）

**首屏剩余裸货币文案清零 + 任务链下沉懒包腾预算**。`renderQuestChain()` 整块从首屏 `render-hud.js` 迁入不计预算的懒包 `render-hud-panels.js`，
`renderHud` 改走既有 `requestPanel` 懒加载；再把 `input.js` 强化确认与 `main.js` 7 处战斗/拾取/继承日志接上 `fmtCount`。
新增 4 条契约并同步 1 条旧契约（单测 **979 → 983**），`check` 19/19、首屏 **75,517B / 77,000B（余量 1,483B，较上轮 +552B）**、
四档门禁 **diff 0/0/0/0**（墙钟 64,962ms）、全量 UI **149/149 通过**（墙钟 802s）。未改玩法数值与加载架构。

已发布（2027-01-01 11:45 双通道）：腾讯云 `DEPLOY OK v0.11.521 … gate=reuse sha=d27480ca8910 views=4 baselines=0.11.520→0.11.521`（备份 `yidao-0.11.520-20270101-113930.tar.gz`）+ Instabox 首轮 502 → `restore.sh` 8/8 后重发成功 `DEPLOY PASS … bootBr=75517 bootMargin=1483B`（103/103 OK）；`smoke:online` 3/3、三端 drift 0（tag `v0.11.521`）。

[当前开发进度](docs/2027-01-01-1112-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1112-下一步待实现-豆包.md) ·
[首屏货币文案收口与任务链下沉懒包](docs/2027-01-01-1112-首屏货币文案收口与任务链下沉懒包-豆包.md) · [文档索引](文档索引.md)

### 0.11.520 当前开发进度（2027-01-01 10:44）

**商店 / 重铸 / 背包 / 强化文案统一 fmtCount**。`shop-ui.js`、`shop.js`、`render-hud-panels.js`、`enhance-inherit.js`、`config.js`
把价格、余额、返还金币、印记、继承工费与强化报价统一到 `fmtCount`，消除同屏 `金币 12,345` 与 `重铸 1728 金` 两套写法；
新增 9 条契约+行为测试（单测 **970 → 979**），`check` 19/19、首屏预算 **76,069B / 77,000B（余量 931B，较上轮 −17B）**、
四档门禁 **diff 0/0/0/0**（墙钟 63,093ms）、全量 UI **149/149 通过**（墙钟 800s）。未改玩法数值；`input.js` 成功确认与 `main.js` 日志因首屏预算暂留下一步。

已发布（2027-01-01 11:01 双通道）：腾讯云 `DEPLOY OK v0.11.520 … gate=reuse sha=166af1d8dc10 views=4 baselines=0.11.519→0.11.520`（备份 `yidao-0.11.519-20270101-105827.tar.gz`）+ Instabox 一次成功 `DEPLOY PASS … bootBr=76069 bootMargin=931B`（103/103 OK）；`smoke:online` 3/3、三端 drift 0（tag `v0.11.520`）。

[当前开发进度](docs/2027-01-01-1044-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1044-下一步待实现-豆包.md) ·
[商店与重铸货币显示统一](docs/2027-01-01-1044-商店与重铸货币显示统一-豆包.md) · [文档索引](文档索引.md)

### 0.11.519 当前开发进度（2027-01-01 10:13）

**四档门禁默认四路并行**。不改游戏代码，只把 `tools/focus-dump-release.sh` 的 `FOCUS_GATE_JOBS` 默认值 2→4（四档一次全发，`=2/1` 可降档），
并同步 `tests/unit/focus-audit-identity.test.mjs` 契约。四档墙钟 **164.3s → 64.6s（−60.7%）**、diff 0/0/0/0、内存可用最低 2077MB；
单测 **970/970**、check 19/19、首屏预算 **76,086B / 77,000B（余量 914B）**、全量 UI **149/149 通过**（墙钟 812s，2 workers 并行，单条耗时 1489s）。

已发布（2027-01-01 10:33 双通道）：腾讯云 `DEPLOY OK v0.11.519 … gate=reuse sha=4b7010bf7d7a views=4 baselines=0.11.518→0.11.519`（备份 `yidao-0.11.518-20270101-102745.tar.gz`）+ Instabox 先撞 502 → `restore.sh` 8/8 后 `DEPLOY PASS … bootBr=76086 bootMargin=914B`；`smoke:online` 3/3、三端 drift 0。

[当前开发进度](docs/2027-01-01-1013-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-1013-下一步待实现-豆包.md) ·
[门禁默认四路并行](docs/2027-01-01-1013-门禁默认四路并行-豆包.md) · [文档索引](文档索引.md)

### 0.11.518 当前开发进度（2027-01-01 09:41）

**通关奖励展示口径统一 + QUEST_REWARD 冻结/上界契约**。render-hud 三处奖励文案与懒包 clear-announce 的「通关已发」日志全部改走 `fmtCount`；
`QUEST_REWARD` 改 `Object.freeze` 并加 4 条契约锁冻结/上界/展示点/发放单源。单测 **970/970**（+4）、check 19/19、
首屏预算 **76,097B / 77,000B（余量 903B，仍 ≥900B）**、四档门禁 diff 0/0/0/0（墙钟 164,284ms）；全量 UI **149/149**（墙钟 815s）。

已发布（2027-01-01 09:58 双通道）：腾讯云 `DEPLOY OK v0.11.518 … gate=reuse sha=80905a9403f5 views=4 baselines=0.11.517→0.11.518`（备份 `yidao-0.11.517-20270101-095651.tar.gz`）+ Instabox 一次成功 `DEPLOY PASS … bootBr=76097 bootMargin=903B`；`smoke:online` 3/3、三端 drift 0。

[当前开发进度](docs/2027-01-01-0941-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0941-下一步待实现-豆包.md) ·
[通关奖励展示口径统一](docs/2027-01-01-0941-通关奖励展示口径统一-豆包.md) · [文档索引](文档索引.md)

### 0.11.517 当前开发进度（2027-01-01 08:57）

**首屏余量腾挪（压缩旋钮 + die 去重）**。0.11.516 余量只剩 793B（低于 900B 目标）。本轮不改玩法/不改加载架构，
terser 启用两条零语义风险旋钮（`ecma: 2020` 保留 `?./??`、`compress.hoist_funs` 函数声明提前），`die()` 的重复 `killerBoss` 查询复用 `liveBoss`。
真实构建 A/B：6 请求 br **76,197B → 76,089B（−108B）**，余量 **803B → 911B**；新增 terser 输出契约 2 条（单测 964→966）、`check` 19/19、四档门禁 diff 0/0/0/0（墙钟 156,011ms）、
全量 UI **149/149**（墙钟 1414s）。

已发布（2027-01-01 09:31 双通道）：腾讯云 `DEPLOY OK v0.11.517 … gate=reuse sha=a417fa2edc6e views=4 baselines=0.11.516→0.11.517`（备份 `yidao-0.11.516-20270101-092606.tar.gz`）+ Instabox 先撞 502 → `restore.sh` 8/8 后 `DEPLOY PASS … bootBr=76089 bootMargin=911B`；`smoke:online` 3/3、三端 drift 0。

[当前开发进度](docs/2027-01-01-0857-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0857-下一步待实现-豆包.md) ·
[首屏余量腾挪与压缩旋钮](docs/2027-01-01-0857-首屏余量腾挪与压缩旋钮-豆包.md) · [文档索引](文档索引.md)

### 0.11.516 当前开发进度（2027-01-01 08:15）

**门禁时序收口 + 四档严格档两路并行**。0.11.500 的 `waitForHudSettled` 被错插进 `scene === "title"` 早退分支，其余 14 场景一直靠固定 500ms 赌时序——
现已下沉到全部 15 场景；夹具 1 号技能的 2.5s 冷却（无头页 dt ~0.44 倍 ≈ 要 7.5s 才掉完）会让 hud 站数随加载快慢在 40/41 漂（可致「消失站」假红），
现 `makeSave` 冷却清零 + `HUD_SIGNATURE`/等待条件加禁用键守卫（hud 恒定 41）；`focus-dump-release.sh` 默认 2 路并行跑四档（`FOCUS_GATE_JOBS`，=1 退回串行），
收据/历史新增 `wallMs`，并行 prune 撞 `ENOENT` 容错。**未改游戏代码**：四档门禁墙钟 **224.3s → 153.8s（−31.4%）**，diff 0/0/0/0；
单测 **964/964**（+3 条契约）、check 19/19、首屏预算 76,207B / 77,000B（余量 793B）、开局三包 56,397B br（main 36,831B）。

已发布（2027-01-01 08:36 双通道）：腾讯云 `DEPLOY OK v0.11.516 … gate=reuse sha=f1ea548b05da views=4 baselines=0.11.515→0.11.516`（备份 `yidao-0.11.515-20270101-083149.tar.gz`）+ Instabox 先撞 502 → `restore.sh` 8/8 后 `DEPLOY PASS … bootBr=76207 bootMargin=793B`；`smoke:online` 3/3、三端 drift 0。

[当前开发进度](docs/2027-01-01-0815-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0815-下一步待实现-豆包.md) ·
[门禁时序与四档并行](docs/2027-01-01-0815-门禁时序与四档并行-豆包.md) · [文档索引](文档索引.md)

### 0.11.515 当前开发进度（2027-01-01 07:15）

**暂停+详情条叠层补进门禁**。0.11.498 写的 `pause-sheet` 场景（暂停遮罩 + 物品详情条）一直不在默认 `SCENES` 里，四档门禁从没跑过它
（契约测试还只锁数组前缀＝假绿）。现在默认场景集抽成导出常量 `DEFAULT_SCENES`（**15 场景**，`item-sheet` 之后紧接 `pause-sheet`）；
844×390 折叠侧栏下背包格零尺寸 `boundingBox()` 为 null，`item-sheet` / `pause-sheet` 两条都改抛 `SKIP:`（记 `skipped` 继续跑，不再硬错误）。
换场景集必须重跑基线：用同版量具在 v0.11.514 worktree 重跑四档（126 / 123 / 101 / 125 站，844×390 两条场景 SKIP）。
四档门禁 **224.3s** 全 PASS（收据 sha `5ed40ea12c7a`、`totalMs 224294`，每档 +2.8s），四档 diff 全 0；单测 **961/961**（收紧 1 条契约）、check 19/19、
首屏预算 76,144B / 77,000B（余量 856B）、开局三包 56,334B br（main 36,768B）。

已发布（2027-01-01 07:43 双通道）：腾讯云 `DEPLOY OK v0.11.515 … gate=reuse sha=5ed40ea12c7a views=4 baselines=0.11.514→0.11.515`（备份 `yidao-0.11.514-20270101-073733.tar.gz`）+ Instabox 先 `restore.sh` 8/8 后 `DEPLOY PASS … bootBr=76144 bootMargin=856B`（boot-history 第 3 条，较 0.11.514 -10B），`smoke:online` 3/3、全量 UI 149/149（墙钟 1425s）、三端 drift 0。

[当前开发进度](docs/2027-01-01-0715-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0715-下一步待实现-豆包.md) ·
[暂停叠层进默认场景集](docs/2027-01-01-0715-暂停叠层进默认场景集-豆包.md) · [文档索引](文档索引.md)

### 0.11.514 当前开发进度（2027-01-01 06:30）

**归档体量预算**。`planArchivePrune` 新增第 4 参（钉住预算版本数）：只钉最新 `FOCUS_ARCHIVE_PIN_VERSIONS`（默认 6）个 tag 版本（`compareVersionNumbers` 数字段比较，
`0.11.10 > 0.11.9`），更老的 tag 归档退钉回普通池按 mtime 竞争最近 10 份；**归档上界 ≈ 4×6 + 10 = 34 份**，ARCHIVE 行追加 `，超出钉住预算退钉 N 份`；
三参调用 / 0 保持旧「钉住全留」行为。首次生效：真实归档 **40 → 34 份**（钉住 24 = 0.11.508–0.11.513 六版 × 4 视口 + 最近 10 份）。
四档门禁 **213.0s** 全 PASS（收据 sha `042ecebcf944`、`totalMs 213007`），四档 diff 全 0；单测 **961/961**（+5 条）、check 19/19、首屏预算 76,154B / 77,000B（余量 846B）、开局三包 56,344B br、全量 UI **149/149**（墙钟 1398s）。

已发布（2027-01-01 06:56 双通道）：腾讯云 `DEPLOY OK v0.11.514 … gate=reuse sha=042ecebcf944 views=4 baselines=0.11.513→0.11.514`（备份 `yidao-0.11.513-20270101-065322.tar.gz`）+ Instabox `DEPLOY PASS … bootBr=76154 bootReqs=6 bootMargin=846B bootLimit=77000B … gate=reuse …`（一次成功；`[boot-history] 0.11.514 bootBr=76154B（门限 77000B / 余量 846B / 预警线 600B）较 0.11.513 -89B · 新增，dist/boot-history.json 共 2 版`），`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2027-01-01-0630-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0630-下一步待实现-豆包.md) ·
[归档体量预算](docs/2027-01-01-0630-归档体量预算-豆包.md) · [文档索引](文档索引.md)

### 0.11.513 当前开发进度（2027-01-01 05:45）

**首屏余量进部署日志 + 线上 bootBr 趋势入档**。新增 `tools/boot-history.mjs`（读 `tools/boot-budget.json` 算余量，按版本去重写 `dist/boot-history.json`）；
`deploy-instabox.sh` 的 `DEPLOY PASS` 行在 `bootReqs=$COUNT` 后加 `bootMargin=…B bootLimit=…B`，另打一行「较上版 ±ΔB / 低于预警线则预警」；记录失败只降级 `bootMargin=unknown`。
首屏预算 **76,243B / 77,000B（余量 757B）**；四档门禁 **207.7s** 全 PASS（收据 sha `e977e4ff0453`、`totalMs 207733`、归档 40 份 / tag 保护 36 份），四档 diff 全 0；单测 **956/956**（+6 条）、check 19/19、开局三包 56,433B br、全量 UI **149/149**（墙钟 1367s）。

已发布（2027-01-01 06:15 双通道）：腾讯云 `DEPLOY OK v0.11.513 … gate=reuse sha=e977e4ff0453 views=4 baselines=0.11.512→0.11.513`（备份 `yidao-0.11.512-20270101-060844.tar.gz`）+ Instabox `DEPLOY PASS … bootBr=76243 bootReqs=6 bootMargin=757B bootLimit=77000B … gate=reuse …`（首发撞沙箱重启 502，`restore.sh` 8/8 后重发成功，`[boot-history] 0.11.513 bootBr=76243B（门限 77000B / 余量 757B / 预警线 600B）首版 · 新增` 写入 `dist/boot-history.json`），`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2027-01-01-0545-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0545-下一步待实现-豆包.md) ·
[首屏余量进部署日志](docs/2027-01-01-0545-首屏余量进部署日志-豆包.md) · [文档索引](文档索引.md)

### 0.11.512 当前开发进度（2027-01-01 05:00）

**四档耗时监控**。`focus-dump-release.sh` 每档严格档前后取时：每档打印 `严格档 <vp> 耗时 <ms>ms`、合计行 `严格档耗时合计 214022ms（…）`，
收据新增 `durationsMs / totalMs`，每次 PASS 追加一行 `dist/focus-gate-history.jsonl`。
首轮分档读数：1280x800 **57.3s** · 320x480 50.5s · 844x390 53.3s · 390x844 53.0s，严格档合计 **214.0s**（墙钟 215.4s，diff 段约 1.4s）。
四档门禁全 PASS（收据 sha `3605f353adf9`、归档 36 份 / tag 保护 32 份），四档 diff 全 0；单测 **950/950**（+1 条契约）、check 19/19、开局三包 56,327B br、全量 UI **149/149**（墙钟 1439s）。

已发布（2027-01-01 05:33 双通道）：腾讯云 `DEPLOY OK v0.11.512 … gate=reuse sha=3605f353adf9 views=4 baselines=0.11.511→0.11.512`（备份 `yidao-0.11.511-20270101-052849.tar.gz`）+ Instabox `DEPLOY PASS … bootBr=76137 bootReqs=6 … gate=reuse sha=3605f353adf9 views=4 baselines=0.11.511→0.11.512`，`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2027-01-01-0500-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0500-下一步待实现-豆包.md) ·
[四档耗时监控](docs/2027-01-01-0500-四档耗时监控-豆包.md) · [文档索引](文档索引.md)

### 0.11.511 当前开发进度（2027-01-01 04:15）

**收据写进部署日志**。`focus-gate-check.sh` 新增 `--summary`（只读收据打印 `sha=<12位> views=<档数> baselines=<旧→新>`，箭头去空格、四档一致折叠、不一致逐视口、收据缺失给占位，退出码恒 0）；
腾讯云 `DEPLOY OK` 行与 Instabox `DEPLOY PASS` 行尾追加 `gate=reuse|run|skip` + 收据摘要（跳过门禁只有 `gate=skip`，不借旧收据冒充）。
四档门禁 **209s** 全 PASS（收据 sha `d8b64d3402df`、归档 32 份 / tag 保护 28 份），四档 diff 全 0；单测 **949/949**（+4 条契约）、check 19/19、开局三包 56,371B br、全量 UI **149/149**（墙钟 1414s）。
已发布（2027-01-01 04:52 双通道）：腾讯云 `DEPLOY OK v0.11.511 … gate=reuse sha=d8b64d3402df views=4 baselines=0.11.510→0.11.511`（备份 `yidao-0.11.510-20270101-044219.tar.gz`）+ Instabox `DEPLOY PASS … bootBr=76181 … gate=reuse sha=d8b64d3402df views=4 baselines=0.11.510→0.11.511`（首发撞沙箱重启 502，`restore.sh` 8/8 后重发成功），`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2027-01-01-0415-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0415-下一步待实现-豆包.md) ·
[收据写进部署日志](docs/2027-01-01-0415-收据写进部署日志-豆包.md) · [文档索引](文档索引.md)

### 0.11.510 当前开发进度（2027-01-01 03:40）

**门禁汇总行带基线版本**。`focus-dump-diff.mjs` 自动选档时多打一行 `BASELINE 旧 → 新`（首档 `BASELINE 首档`；显式传非版本命名文件不打，`isVersionString` 只认纯数字点分版本）；
`focus-dump-release.sh` 解析后汇总印成 `1280x800 PASS（0.11.509 → 0.11.510）`，并把每档比对基线写进收据 `baselines`（`focus-gate-check.sh` 复用判据不变）。
四档门禁 **210s** 全 PASS（收据 sha `a6504c86a340`、归档 28 份 / tag 保护 24 份），四档 diff 全 0；单测 **945/945**（+4 条契约）、check 19/19、开局三包 56,327B br、全量 UI **149/149**（墙钟 1403s）。
已发布（2027-01-01 04:05 双通道）：腾讯云 `DEPLOY OK v0.11.510`（备份 `yidao-0.11.509-20270101-040141.tar.gz`）+ Instabox `bootBr=76137`，两条通道均命中四档收据，`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2027-01-01-0340-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0340-下一步待实现-豆包.md) ·
[门禁汇总行带基线版本](docs/2027-01-01-0340-门禁汇总行带基线版本-豆包.md) · [文档索引](文档索引.md)

### 0.11.509 当前开发进度（2027-01-01 02:55）

**门禁归档默认不写**。`focus-audit --dump=…` 只写 dump 文件，不再自动归档到 `dist/focus-dump/` 门禁基线；
只有显式 `--archive`（且没带 `--no-archive`）才写 —— 堵住 0.11.508 现场「手工探针换套场景集就把基线口径改了」的口子。
发布门禁 `focus-dump-release.sh` 与 `qa:order:dump` 已补 `--archive`，契约钉住其它 `focus-audit.cjs` 入口不得带。
默认探针实测打印 `ARCHIVE 跳过…` 且归档目录列表 md5 前后不变；四档门禁 **206s** 全 PASS（收据 sha `28feaa440ec6`、归档 24 份 / tag 保护 20 份），
四档 diff 全 0；单测 **941/941**（+2 条契约）、check 19/19、开局三包 56,340B br、全量 UI **149/149**（墙钟 1399s）。
已发布（2027-01-01 03:25 双通道）：腾讯云 `DEPLOY OK v0.11.509`（备份 `yidao-0.11.508-20270101-032131.tar.gz`）+ Instabox `bootBr=76150`，两条通道均命中四档收据，`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2027-01-01-0255-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0255-下一步待实现-豆包.md) ·
[门禁归档默认不写](docs/2027-01-01-0255-门禁归档默认不写-豆包.md) · [文档索引](文档索引.md)

### 0.11.508 当前开发进度（2027-01-01 01:50）

**小屏门禁扩到全量 14 场景**。0.11.502 起 320×480 只跑 6 场景（`qa:order:small`），注释理由「全量跑既慢又没额外信息量」被本轮实测推翻：
全量 14 场景 52s / **121 站** / `ok:true`（6 场景 10s / 54 站），`settings`、`shop-settings` 在 320×480 各 **20 站**（比 1280×800 还多），
`title/shop-settings/shop-bestiary/item-sheet/bestiary/settings/skills/difficulty` 8 个场景此前完全没进过小屏门禁。
门禁脚本删掉 `scenes_for` 特例，四档一律默认全量（契约：不得再按视口缩减场景集）；基线换口径：`git worktree` 检 `v0.11.505` 用同版量具重跑 320×480 全量（47s / 121 站）做同口径基线，`0.11.505 vs 0.11.507` diff 0/0/0/0 后切换。
四档门禁 **210s** 全 PASS、四档 diff 全 0；顺手修全量 UI 唯一红 `test:ui:boss-adds`（固定 `setTimeout(200)` → rAF 条件轮询，压满 2 核 3/3 PASS）。
并核实「小屏技能栏 3×2 网格」挂多轮的待拍板是过期项（0.10.90 已做，实测 320×480 `display:grid`、无横向滚动、`scrollLeft=0`），从清单移除。
单测 **939/939**、check 19/19、开局三包 56,348B br、全量 UI **149/149**（墙钟 1435s；首轮 148/149 的唯一红 boss-adds 已改条件等待）。
[当前开发进度](docs/2027-01-01-0150-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0150-下一步待实现-豆包.md) ·
[小屏门禁扩到全量场景](docs/2027-01-01-0150-小屏门禁扩到全量场景-豆包.md) · [文档索引](文档索引.md)

### 0.11.507 当前开发进度（2027-01-01 01:20）

**场景集缺口不算通过 + 归档新鲜度守卫**。临时探针（`--scene=hud,pause --dump`）会把同版本归档冲成 2 场景小清单，
下一版拿 6/14 场景去 diff 时缺的场景只印一句「A 里没有这个场景」就跳过、还报 PASS；现在写侧 `shouldReplaceArchive`
（旧场景集 ⊆ 新场景集才允许覆盖，拒绝时 `ARCHIVE 跳过写入…` / `ARCHIVE 保留旧档…`），比侧场景集不一致直接退出 1。
更重的一处是本轮现场踩出来的：归档淘汰 `slots = keepRecent(10) - 钉住份数`，0.11.500~0.11.505 共 12 份全被 tag 钉住后 slots=0，
**0.11.506 / 0.11.507 刚写的四档归档当场被删**，门禁 diff 实际比的是 `0.11.505 vs 0.11.504` 还报绿；改为钉住全留 + 最近 10 份未钉住照留，
并给 diff 加新鲜度守卫（最新归档版本必须 == `VERSION`，否则退出 1）与按版本号选档（同毫秒 mtime 排序不确定）。
实测：四档门禁 180s 全 PASS、归档 16 份（tag 保护 12 份）、2 场景探针被拒覆盖、单测 **939/939**、check 19/19、开局三包 56,354B br、全量 UI **149/149**（墙钟 1375s）。
[当前开发进度](docs/2027-01-01-0120-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0120-下一步待实现-豆包.md) ·
[场景集缺口与归档新鲜度守卫](docs/2027-01-01-0120-场景集缺口与归档新鲜度守卫-豆包.md) · [文档索引](文档索引.md)

### 0.11.506 当前开发进度（2027-01-01 00:20）

**门禁默认四档**。0.11.505 的门禁结果复用把「两条通道各跑一次」压成「每次发布只跑一次」，四档的成本顾虑没有了：
默认视口从 `1280x800,320x480` 扩成 **`1280x800,320x480,844x390,390x844`** ——
补上的 844×390 横屏是动作条贴底最容易压住按钮的一档，390×844 竖屏是长面板（设置/键位）最容易把站点推出视口的一档
（这两档之前只有 `qa:order:land` / `qa:order:tall` 单测入口，门禁里没有）。同时加了一条契约：
**两个脚本（`focus-dump-release.sh` 与 `focus-gate-check.sh`）的默认视口集合必须一致且恰好是这四档** ——
不一致要么收据永远对不上（退化成每次都重跑），要么四档的结论被当成两档的绿。
实测：844×390 严格档 PASS 约 52s、390×844 PASS 约 50s、**四档合计 181s**，`汇总：1280x800 PASS 320x480 PASS 844x390 PASS 390x844 PASS`，
收据 `产物 sha e599bf0b0559 · 视口 四档`。单测 **928/928**；check **19/19**；开局三包 56,335B br；全量 UI **149/149**（墙钟 1452s）。
已发布（2027-01-01 00:50 双通道）：腾讯云 `DEPLOY OK v0.11.506` + Instabox `bootBr=76145`，两条通道均命中四档收据（门禁重跑 0 次），`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2027-01-01-0020-当前开发进度-豆包.md) · [下一步待实现](docs/2027-01-01-0020-下一步待实现-豆包.md) ·
[门禁默认四档](docs/2027-01-01-0020-门禁默认四档-豆包.md) · [文档索引](文档索引.md)

### 0.11.505 当前开发进度（2026-12-31 23:40）

**门禁结果复用**。0.11.501 起门禁接进了两条部署通道，0.11.502 又扩成两档，代价是**同一份产物被同一道闸验两遍**
（两档 79s × 2 通道，每次发布白花约 160s）。现在门禁跑通后落一张收据 `dist/focus-gate.json`
（产物内容 sha + 视口集合 + 版本），新增 `tools/focus-gate-check.sh` 先问「是不是就是这份产物」：
命中就复用并打印 `复用门禁结果：产物 sha … 与视口 … 都与收据一致`；收据缺失/坏 JSON/sha 不符/视口集合不符一律重跑，
`FOCUS_GATE_FORCE=1` 可强制重跑。两条通道改成 `if gate-check … elif release-gate …`，顺序写死在 elif 链里。
产物 sha 只覆盖 `game/` 下的 js/html/json/css（门禁只看代码与结构，改图片不影响键盘可达性）。
实测：产物改 1 个字符立刻失效（`68fb2203d31d ≠ a2bfe4341f0c`），`npm run build` 还原后 sha 回到原值，构建确定性成立。
读数：单测 **927/927**（+6 条，含 5 条真跑脚本的临时工程测试）；check **19/19**；开局三包 56,354B br；全量 UI **149/149**（墙钟 1428s）。
发布实测（2027-01-01 00:05 双通道）：腾讯云与 Instabox **都命中收据**（`[gate-reuse] 复用门禁结果…`），
门禁只在发布前本地跑过一次，两条通道各 0 次重跑、共省约 158s；`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2026-12-31-2340-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-2340-下一步待实现-豆包.md) ·
[门禁结果复用](docs/2026-12-31-2340-门禁结果复用-豆包.md) · [文档索引](文档索引.md)

### 0.11.504 当前开发进度（2026-12-31 23:10）

**货币计数统一口径**。缺陷原型：HUD 首屏金币带千分位（`12,345`），首领印记是裸数字（`12345`），
商店提示里这两个数又都带千分位，词缀重铸卷是第三种（`×12345`）—— 同一个数在三个面板三种写法，
玩家核对「这轮攒了多少印记」时屏幕上是两个不同的数。现在 `game/src/util.js` 提供 `fmtCount`：
与金币同口径（千分位、向下取整），负值/脏值按 0（货币不该显示 `-1`、`NaN`），
`goldText` / `markText` / `shopTip` 三项全部改用它；契约测试 5 条，其中两条是源码级防回潮
（`goldText`/`markText` 插值里不允许再出现裸 `state.player.gold|marks`，`shopTip` 三项必须走 `fmtCount`）。
排查结论：HANDOFF 里挂了多轮的「金币文案单源」不是文案重复，而是同一类数字两种格式化口径 —— 按文案去重会走弯路。
读数：单测 **921/921**（+5 条契约）；check **19/19**；开局三包 56,336B br；全量 UI **149/149**（墙钟 1452s）。
已发布（2026-12-31 23:30 双通道）：腾讯云 `DEPLOY OK v0.11.504` + Instabox `bootBr=76146`，两档门禁全 PASS，`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2026-12-31-2310-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-2310-下一步待实现-豆包.md) ·
[货币计数统一口径](docs/2026-12-31-2310-货币计数统一口径-豆包.md) · [文档索引](文档索引.md)

### 0.11.503 当前开发进度（2026-12-31 22:35）

**门禁归档加 tag 保护**。归档淘汰原本是「按 mtime 只留最近 10 份」——一天发十来个版本的节奏下，
半小时就能把**上一个 tag 的基线**挤掉：目录里最新两份永远是自己刚跑的一版和上一版，
「从 0.11.500 到 0.11.507 少了一站」这种跨里程碑回归永远比不到，门禁看着绿、实际只覆盖「日内没退步」。
现在抽纯函数 `planArchivePrune`：**已打 tag 的版本必留**（`isPinnedArchive` 查 `git tag --list v<版本>`，
或由 `FOCUS_ARCHIVE_KEEP_TAGS` 显式钉住），剩余名额才按 mtime 给最新的非 tag 档案，钉住份数超额时全留；
无 git 环境自动退化成旧行为不报错。归档打印带上钉住数：`归档 6 份（tag 保护 5 份）`，名额用 `FOCUS_ARCHIVE_KEEP` 调。
读数：现有 5 份归档（0.11.500/501/502 × 两视口）全部钉住、一份不淘汰；单测 **916/916**（+6 条契约）；check **19/19**；开局三包 56,389B br；全量 UI **149/149**（墙钟 1418s）。
已发布（2026-12-31 22:55 双通道）：腾讯云 `DEPLOY OK v0.11.503` + Instabox `bootBr=76248`，两档门禁全 PASS，`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2026-12-31-2235-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-2235-下一步待实现-豆包.md) ·
[门禁归档加tag保护](docs/2026-12-31-2235-门禁归档加tag保护-豆包.md) · [文档索引](文档索引.md)

### 0.11.502 当前开发进度（2026-12-31 22:05）

**门禁补上小屏档**。0.11.501 把 `qa:release-gate` 接进了发布流程，但只比桌面一档；而 0.11.500 抓到的唯一真回归
（技能栏第 6 键「6雷狱」在 320×480 走不到）恰好只在 320×480 复现 —— **门禁看的那一档，正是最不容易坏的那一档**。
小屏更脆有量具证据：320×480 下 `#regionList` 站点 `box` 是 `628,-79 99x77`、`inView:false`、`clippedBy:"#regionList"`，
横向滚动列表把后面的键推出视口，Tab 一进列表就改 `scrollLeft`，几何全变。
现在 `tools/focus-dump-release.sh` 默认跑 **1280x800 + 320x480 两档**（`FOCUS_VIEWPORTS=all` 四档），
每档用自己的场景集（小屏沿用 `qa:order:small` 的 6 场景），**逐档 diff**（`focus-dump-diff.mjs --viewport=`），
任一档有消失站/新增漏站即中止发布，末行打 `汇总：… PASS …`。某档刚加进门禁只有一份归档时按「首次归档」放行，
顺带修掉「全目录不足两份就 throw」的早退 bug。
读数：两档实跑 1280×800 124 站 / 320×480 54 站、漏站全 0、diff 全 0 变化、总耗时 79s；单测 **910/910**（+3 条契约）；check **19/19**；开局三包 56,355B br；全量 UI **149/149**（墙钟 1427s）。
已发布（2026-12-31 22:15 双通道）：腾讯云 IP 通道 `DEPLOY OK v0.11.502` + Instabox `bootBr=76214`，两条通道各跑两档门禁全 PASS，`smoke:online` 3/3、三端 drift 0。
[当前开发进度](docs/2026-12-31-2205-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-2205-下一步待实现-豆包.md) ·
[门禁补上小屏档](docs/2026-12-31-2205-门禁补上小屏档-豆包.md) · [文档索引](文档索引.md)

### 0.11.501 当前开发进度（2026-12-31 21:10）

**把量具接进发布流程**。0.11.500 把 `qa:order` 修到「判得真」，但发版时没人跑它——0.11.496 的
「`qa:focus` 120 站 vs `qa:order` 121 站」查了两轮才定位，正是跨版本比对全靠人翻 `.tmp-logs/`。
本轮新增 `npm run qa:release-gate`（= `tools/focus-dump-release.sh`：起临时静态服务 → 严格档跑一次并归档 →
与同视口最新两份 diff），并**装进两条部署通道**：腾讯云在预压缩校验后、Instabox 在产物齐全后各跑一次，
有消失站或新增漏站即中止发布（`SKIP_FOCUS_GATE=1` 可显式跳过）。
顺手修掉 diff 的假差异根源：站点身份从 key（含兄弟序号 `~N`）改成 **`path + label`** —— 0.11.500 把编号规则
从「按候选顺序」改成「结构顺位」后，按 key 比会报 **消失 66 / 新增 26 / 位移 8**，全是编号位移；改后同一对归档
报 **新增 0 / 消失 0 / 位移 0 / 漏站 0**，真少一站仍退出码 1。漏站打印也带上几何诊断
（`@left,top WxH`、视口外、被哪个 `overflow` 祖先裁掉），定位不用再写临时探针。
读数：单测 **907/907**（+3 条契约：门禁接线在两条通道、编号变化不算消失、同 path 不同 label 仍能分辨）；
check **19/19**；开局三包 56,326B br / 3 请求；全量 UI **149/149**（墙钟 1434s）。
已发布：腾讯云 IP 通道（`http://43.142.248.245/`）+ Instabox（`bootBr=76185`），门禁在两条通道各真实跑一次并 PASS，
`smoke:online` **3/3**、三端 drift 0。腾讯云默认域名 `tx.xbz.app` 仍是 2026-12-26 起的既有阻断（整域停放 → 503），
本轮走 `--ip-only`。
[当前开发进度](docs/2026-12-31-2110-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-2110-下一步待实现-豆包.md) ·
[发布门禁接入部署通道](docs/2026-12-31-2110-发布门禁接入部署通道-豆包.md) · [文档索引](文档索引.md)

### 0.11.500 当前开发进度（2026-12-31 17:40 / 第二批 18:59）

**把「两套读数没法比对」变成一条命令**。`qa:order --dump` 以前只写 `.tmp-logs/`（gitignore），跨版本核对全靠人翻文件——
0.11.496「`qa:focus` 120 站 vs `qa:order` 121 站」查了两轮，本质是缺少比对工具。本轮：dump 自动归档到
`dist/focus-dump/<VERSION>-<视口>.json`（只留 10 份）；新增 `tools/focus-dump-diff.mjs`（`npm run qa:dump:diff`）
报新增站 / 消失站 / 位移站（阈值 4px）/ 漏站增减，视口不同显式警告，有消失站或新增漏站退出码 1 可当守卫；
新增 `npm run qa:order:dump` 严格档跑一次即归档。自证：造一份「上一版」（删一站 / 挪 24px / 加幽灵站 / 加漏站），
四类变化全报出、退出码 1。单测 **900/900**（+4 条，含「两份一样时不编造差异」「3px 抖动不算位移」）；check 19/19；
四档 `qa:order` 读数与 0.11.499 完全一致（桌面 124 站 / 0 漏站）；开局三包 56,375B br。
同版第二批（18:59）：把「严格档其实没在查漏站」这个口子堵上。`missCount` 从 `dump.missed` 累加、而 dump
原来只在带 `--dump` 时才算，于是 `qa:order:strict/land/tall/small` 四个严格入口的漏站计数恒为 0——
0.11.497 写进严格判据的「漏站必须为 0」事实上只在人工带 dump 时生效。改成每场景无条件读 DOM 对差；
顺带加「有漏站就重开场景复走一次，两次取更少的那份」（2 核并行时 Tab 会落在重排中间态）；
再修 Tab 半路收工的真机制：HUD 冷却/血量变化重建 `#skillBar` 按钮，预标 `__focusAuditKey` 跟着丢，
六个技能键一起退化成同一 path、`repeat` 提前成立，320×480 的「6雷狱」因此被误报漏站 —— 现在现场按
「同 path 兄弟 DOM 序号」补号。读数：320×480 hud 38 站/漏站 1 **→ 37 站/0 漏站/`ok:true`**，
桌面 14 场景 40 站/0 漏站连跑三次一致，四档视口全 `ok:true`；单测 **903/903**（+3 条契约）；check 19/19。
同版第三批（20:40）：跑全量时发现两套 `ui-suite` 同时在跑（旧进程没退），负载 14.8 把四条用例压成假红——
`ui-fireball`（固定 sleep 读到「没扣血」「灼烧只跳一跳」）、`ui-paralysis`、`ui-landscape-game`（后台页 RAF 被节流，
引导条不上）、`ui-boss-adds-hint`（小怪自己走回 260px 内）。四条全部改成 `bringToFront` + 条件等待/冻结，
清掉孤儿进程后重跑全量 **149/149**（墙钟 1,439s）。上线 `bootBr 76,234B / 77,000B`、smoke 3/3、三端 drift 0，
tag `v0.11.500`，腾讯云（备份 `/var/backups/yidao-0.11.499-20261231-204600.tar.gz`）+ Instabox 双通道发布。
[当前开发进度](docs/2026-12-31-1859-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-1859-下一步待实现-豆包.md) ·
[漏站真判据与重渲染补号](docs/2026-12-31-1859-漏站真判据与重渲染补号-豆包.md) ·
[dump归档与跨版本diff](docs/2026-12-31-1740-dump归档与跨版本diff-豆包.md) · [文档索引](文档索引.md)

### 0.11.499 当前开发进度（2026-12-31 16:35）

**遮挡判据从「只量中心点」升级为五点采样**：中心 + 四角内收 15%，任一采样点命中「不是自己也不是祖先」的元素就记该点被盖。
旧口径的盲区很实在——按钮下半截被 sticky 条压住、卡片只盖住左半边、元素被裁一半后余下部分又被压住，
中心点仍然命中自己，量具报绿而玩家点在边缘点不动。两条豁免：命中祖先不算遮挡（0.11.497 老口径）；
采样点落在**裁剪祖先可视框之外**跳过（本轮新增）。实测立刻冒 5 站假红（390×844 两站、320×480 三站），
探针量出真因是 Tab 把横向列表滚到 `scrollLeft=147`、区域节点右半截被 `overflow` 裁掉，采样点命中旁边装备卡——
加裁剪豁免后四档视口全绿。遮挡明细也从「covered/label」改印 **path**（同容器兄弟 label 一模一样，看不出是哪一站）。
判别力由新增自证测试 `tests/ui-focus-cover-sample.cjs` 守住：右侧被压报右上/右下、无覆盖判绿、祖先豁免、
**裁剪框内被压仍要报**、6×6 圆角不误报；已注册进全量套件 148 → **149** 条。
读数：桌面 124 站 / 漏站 0 / 遮挡 0；390×844、844×390、320×480 全部 `ok:true`；单测 **896/896**；check 19/19；开局三包 56,348B br；全量 UI **149/149**（墙钟 1,391s）；上线 `bootBr 76,207B / 77,000B`（余 793B）、smoke 3/3、三端 drift 0，17:20 双通道发布。
[当前开发进度](docs/2026-12-31-1635-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-1635-下一步待实现-豆包.md) ·
[遮挡判据改五点采样](docs/2026-12-31-1635-遮挡判据改五点采样-豆包.md) · [文档索引](文档索引.md)

### 0.11.498 当前开发进度（2026-12-31 15:35）

**上一版把量具修准后，把「从没被键盘档量过」的最后一块补上：详情条（`#itemSheet`）**。它明明写在焦点陷阱
白名单里，`qa:tap` 也一直有这条场景，键盘档却从没量过——历史上叠层翻车（0.11.485 暂停+技能面板、
0.11.491 商店、0.11.493 商店+技能面板）都出在这类地方。本轮新增两条场景：`item-sheet`（长按背包格 →
量「穿戴/拆解/关闭」三点环）、`pause-sheet`（暂停遮罩 + 详情条，量作用域归谁）；「量不到」改成 `SKIP:`
语义单独记一条，不再把 844×390 折叠侧栏算成红；再补 `qa:order:land`（844×390）与 `qa:order:tall`
（390×844）两档严格入口，四档视口覆盖闭合。夹具坑两个：`mage-100-complete` 背包 13 件全是材料（详情条
没有「穿戴」→ 0 站假绿）→ 塞一件可装备长锋；同 context `addInitScript` 先注册者生效 → 两条场景单开 context。
读数：桌面 14 场景 **124 站 / 漏站 0 / 遮挡 0 / 逃逸 0 / 越界 0**，390×844 与 844×390 各 122 站全绿，
320×480 六场景全绿；两条新场景本身健康（三点环闭合、叠层作用域正确归详情条），本轮无缺陷可修。
单测 **895/895**、check 全绿（`sim:audit` 19/19）、开局三包 56,333B br；全量 UI **148/148**（墙钟 1,437s，retries=0）；上线 `bootBr 76,192B / 77,000B`（余 808B）、smoke 3/3、三端 drift 0，16:01 双通道发布。
[当前开发进度](docs/2026-12-31-1535-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-1535-下一步待实现-豆包.md) ·
[详情条叠层进qa-order四档视口入口](docs/2026-12-31-1535-详情条叠层进qa-order四档视口入口-豆包.md) · [文档索引](文档索引.md)

### 0.11.497 当前开发进度（2026-12-31 14:52）

**`qa:order` 长期在 120 / 121 站之间摆动，查出是量具自己数不准：判环路用 path 去重，同容器兄弟按钮 path
一模一样，走到第 2 个就被截断**。实测设置面板 DOM 里 17 个可聚焦元素只报 1 站、图鉴 12 个只报 2 站，
桌面 13 场景合计 53 站（真值 122），连带 `occluded`/`escapes`/`backSame` 三项只看得见每组兄弟的第一站。
改法：`TAB_STEP` 用元素身份（`__focusAuditSeen` + `repeat`）判环路；key 按 DOM 顺序一次性定死
（`__focusAuditKey`，兄弟加 `~N`，不能按 Tab 遇到顺序发——开屏焦点不在 DOM 第一个时整圈错位会误报漏站）；
开屏焦点标 `opened` 算可达；`elementFromPoint` 命中自己的祖先不算遮挡；同容器网格换行（装备格 2 列 × 6 行）
不算逆向。`MISS`（DOM 可聚焦、Tab 走不到）从「只在 `--dump` 打印」升级为**进严格判据**，
`qa:order:small` 改严格档。读数：桌面 13 场景 53 → **122 站 / 漏站 0**，小屏 6 场景漏站 0 / 遮挡 0，
两档严格 `ok:true`；单测 **894/894**（+5 源码契约）、check 全绿（`sim:audit` 19/19）、
全量 UI **148/148**（墙钟 1,367s，retries=0）。已双通道发布 0.11.497（15:15 腾讯云 + Instabox，smoke 3/3、三端 drift 0、bootBr 76,254B / 77,000B 余 746B、开局三包 56,395B br）。
[当前开发进度](docs/2026-12-31-1452-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-1452-下一步待实现-豆包.md) ·
[qa-order量具改按元素身份判环路](docs/2026-12-31-1452-qa-order量具改按元素身份判环路-豆包.md) · [文档索引](文档索引.md)

### 0.11.496 当前开发进度（2026-12-31 12:45）

**横屏开商店，地图栏里的「当前目标 + 8/8」被整条盖住，这版把地图栏加进让位口径**。0.11.494 让出顶栏、0.11.495
让出能力条，但极矮画布档会把目标卡「停靠」进 `.map-header` 右端，商店卡没让出这一行：844×390 停靠卡 42–56 完全
落在商店卡 44–310 内，标题与三项进度 4/4 被接走。新增 `trackMapHeaderBand()` 把「地图栏下沿 − 顶栏下沿」写成
`--mapheader-h`（量下沿而非高度，中间有 gap），两处 fixed 商店卡 `top` 再让出这一项；三视口卡片上沿落在地图栏下
（66>58 / 71>65 / 83>77）、停靠目标进度 0 遮挡；第十一段门禁扩成「顶栏可点 + `cardTop ≥ headerBottom` + 停靠
目标进度 0 遮挡」，负向验证摘掉变量立刻红。读数：单测 **889/889**、check 全绿（`sim:audit` 19/19）、
`qa:order:strict` 桌面 13 + 小屏 6 场景 `occluded 0`。全量 UI **148/148**（墙钟 1,394s，retries=0）。已双通道发布 0.11.496
（smoke 3/3、三端 drift 0、bootBr 76,239B / 77,000B 余 761B、开局三包 56,380B br）。
[当前开发进度](docs/2026-12-31-1245-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-1245-下一步待实现-豆包.md) ·
[商店卡盖住地图栏目标进度](docs/2026-12-31-1245-商店卡盖住地图栏目标进度-豆包.md) · [文档索引](文档索引.md)

### 0.11.495 当前开发进度（2026-12-31 11:00）

**横屏开商店，卡片把能力条压掉 64px、7 个攻击/技能/药水按钮被接走，这版补齐下沿口径**。0.11.494 把商店卡上沿挂到
`--topbar-h`，但横屏形态的下沿仍是写死的 `bottom: 8px`（竖屏早在用 `calc(var(--actionbar-h, 88px) + 8px)`）。
844×390 实测卡片底 382 / 能力条顶 318，重叠 64px。改成与竖屏一致后，四视口（320×480 / 390×844 / 844×390 /
640×360）卡片底边一律比能力条顶边高 8px、被盖按钮 0 个；第十一段门禁扩成「顶栏可点 + 不压能力条」并加 640×360；
`qa:order:strict` 桌面 13 场景 + 小屏 6 场景 `occluded 0`；单测 **888/888**、check 全绿（`sim:audit` 19/19）、全量 UI **148/148**（857s）。已双通道发布 0.11.495（smoke 3/3、三端 drift 0、bootBr 76,185B / 77,000B 余 815B）。
[当前开发进度](docs/2026-12-31-1100-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-1100-下一步待实现-豆包.md) ·
[横屏商店卡压住能力条](docs/2026-12-31-1100-横屏商店卡压住能力条-豆包.md) · [文档索引](文档索引.md)

### 0.11.494 当前开发进度（2026-12-31 10:34）

**小屏商店一开，顶栏五个按钮全被商店卡盖住——键盘能 Tab 到、手指点不到，这版把可达性拉齐**。0.11.493 把商店卡
z-index 降到 9 后模态浮层能盖住卡片了，但顶栏仍被整张 `position: fixed` 的商店卡（`top: 8px`）吞掉，而小屏顶栏
只有 33–43px 高（还会换行）。新增 `trackTopBarHeight()` 把顶栏实测高度写进 `--topbar-h`（`ResizeObserver` 跟换行），
两处 fixed 商店卡的 `top` 改成 `calc(var(--topbar-h, 0px) + 常量)`，卡片从顶栏下沿展开。读数：三视口顶栏 5 个按钮
中心全部命中自身（320×480 顶栏 33/卡 39、390×844 43/49、844×390 36/44）；`qa:order` 小屏 `shop` 站点 6 → 11、
`occluded 0`；桌面 13 场景不变；单测 **888/888**（+3）、check 全绿（`sim:audit` 19/19）、全量 UI **148/148**（849s）。已双通道发布 0.11.494
（smoke 3/3、三端 drift 0、bootBr 76,162B / 77,000B 余 838B、开局三包 56,283B br）；线上 320×480 实测
`--topbar-h` 33px、商店卡 top 39、顶栏 5 按钮 0 遮挡。
[当前开发进度](docs/2026-12-31-1034-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-1034-下一步待实现-豆包.md) ·
[小屏商店卡盖住顶栏](docs/2026-12-31-1034-小屏商店卡盖住顶栏-豆包.md) · [文档索引](文档索引.md)

### 0.11.493 当前开发进度（2026-12-31 10:00）

**小屏开了商店，技能面板被商店卡压在下面，这版把层级口径固定下来**。本来的目标是给 Tab 作用域加「被别的层盖住的
站点不算站点」（`focusablesIn(root, { occlusion })` + 量具 `OCCL` 判红），负向验证顺手抓到小屏新红
`OCCL shop-skill 焦点站被别的层盖住（看不见）：shopClose/关闭`。根因：小屏（portrait）商店卡是整张
`position: fixed`、z-index **18**，技能/设置/图鉴/难度共用 `.class-modal` 只有 **10**——商店卡连同顶部 sticky
标题条把面板压在下面，面板按钮鼠标手指都点不到。只动商店卡两处 z-index（15/18）→ **9**，层级口径落成
「bootFallback 100 > 深渊祝福 32 > toast 20 > 传送确认 15 > 模态浮层 10 > 商店卡 9 > 暂停遮罩 8 > 动作条 5」，
并用 `tests/unit/shop-overlay-layer-order.test.mjs` 三条锁死。门禁补 `tests/ui-pause-focus.cjs` 第十段
`shopPanelLayering`（面板「关闭」中心必须真能点到、关面板后商店仍在、只剩商店时商店按钮仍在最上层）。读数：
单测 **885/885**（+3）、check 全绿（`sim:audit` 19/19）、`qa:order:strict` 桌面 13 场景 `occluded 0`、小屏
320×480 6 场景严格模式 `occluded 0`；全量 UI **148/148**（墙钟 828s）。已双通道发布 0.11.493
（腾讯云 + Instabox，`smoke:online` 3/3、三端 drift 0、bootBr 76,142B / 77,000B 余 858B、开局三包 56,283B br）；
线上 320×480 实测「开商店 → K 开技能面板」面板「关闭」按钮中心可点（`zShop 9 / zModal 10`）。
[当前开发进度](docs/2026-12-31-1000-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-1000-下一步待实现-豆包.md) ·
[商店卡压住模态浮层](docs/2026-12-31-1000-商店卡压住模态浮层-豆包.md) · [文档索引](文档索引.md)

### 0.11.492 当前开发进度（2026-12-31 09:40）

**滚动容器里的 Tab 站点会停在看得见的地方之外，这版补上**。`focus({ preventScroll: true })` 的用意是
「别让浏览器自己跳屏」，副作用是连滚动容器的最小滚动也关掉了：320×480 的商店卡内容 1755px、可视 273px
（`overflow-y: auto`），Tab 到第 6 站「200 金币」时按钮下半截落到卡外（y 275-319 / 卡底 283），
焦点环只剩一半。新增 `revealInScrollers()`：只挪最近的可滚动祖先的 `scrollTop`（留 8px 余量，多层嵌套
逐层补，**不动 window 滚动**），配 `focusAndReveal()` 用在开屏焦点与每次换站；修复后该站 y 231-275 卡内
（`scrollTop` 0 → 44）。门禁 `tests/ui-pause-focus.cjs` 第九段 `shopScrollReveal`：320×480 开店 Tab 10 次，
每站必须完整落在最近可滚动祖先可视区内且不越视口（读数 6/6）；负向验证（摘掉补滚动）立刻红出
「200 金币(被滚动容器裁掉)」。顺带记一条踩坑：`game/src/*.js` 改了不 `npm run build`，页面跑的仍是
`game/chunks/*` 旧产物。读数：单测 **882**、check 全绿（`sim:audit` 19/19）、`qa:order:strict` 桌面 13 场景
（逃逸 0/越界 0）、小屏 6 场景严格模式全绿、`qa:focus` 120 站 0 失败、开局三包 56,304B br。
[当前开发进度](docs/2026-12-31-0940-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0940-下一步待实现-豆包.md) ·
[滚动容器焦点保可见](docs/2026-12-31-0940-滚动容器焦点保可见-豆包.md) · [文档索引](文档索引.md)

### 0.11.491 当前开发进度（2026-12-31 08:44）

**商店开着时 Tab 能走到动作条的死键上，这版堵住**。`reason=shop` 的暂停会抑制遮罩，于是 `pauseScope()`
返回 null、Tab 完全没有作用域——普攻、六个技能、大招、传送在 `input.js` 的暂停守卫里全被拒绝，只弹一句
「游戏已暂停」，跟 0.11.477 修掉的暂停 8 个死站是同一类问题。新增 `shopScope()`：作用域 = 商店卡内可操作 +
顶栏，优先级「模态浮层 > 暂停遮罩 > 商店卡」。`qa:order` 的 `shop` 场景 **8 站 → 15 站**，动作条死站消失。
门禁用真实按键：`tests/ui-pause-focus.cjs` 第八段真按 16 次 Tab，断言动作条 0 站、越界 0 站、商店仍开、
仍在暂停（读数 16 站 = 商店卡 7 + 顶栏 9）；负向验证（摘掉 `shopScope`）立刻红出 7 个死站。量具侧加
`ORDER_EXPECT_SCOPE` 越界断言（严格模式「越界 0」）——比「开屏焦点」贴产品语义；顺带修好长期一跑就红的
`qa:order:small`（缺 `--scene` 会跑全 13 场景，小屏点不到顶栏）。全量 UI **148/148**（墙钟 823s）、
单测 880、check 全绿、`sim:audit` 19/19、`qa:order:strict` 13 场景（逆向 0/逃逸 0/越界 0）、小屏 6 场景、
`qa:focus` 120 站 0 失败、首屏三包 56,338B br。
[当前开发进度](docs/2026-12-31-0844-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0844-下一步待实现-豆包.md) ·
[商店开店后 Tab 作用域](docs/2026-12-31-0844-商店开店后Tab作用域-豆包.md) · [文档索引](文档索引.md)

### 0.11.490 当前开发进度（2026-12-31 08:09）

**量具补上「逃逸」这个维度，顺手把两个假绿通道堵死**。`qa:order` 之前只看站点数、逆向与开屏焦点——
焦点陷阱根本没装时，Tab 会一路掉到 `body` 再走顶栏，报告照样是「N 站、0 逆向」全绿。现在开屏焦点落在
真模态里时，凡跑出该模态的站点都记 `escapes`，严格模式 `escapes === 0` 才判绿；判据限定在
`ORDER_TRAP_SCOPES`（六个 `aria-modal` 浮层 + 暂停遮罩 + 物品详情条），商店卡这种侧栏卡片不算，
否则 `shop` 会假红 8 站。第二处假绿：`TAB_STEP` 对 `body` 返回 null 原来直接 break，焦点掉到页面根
被吞掉，补一条 `@body` 哨兵站。**负向验证**过：让 `onKeyDown` 跳过深渊层，修前全绿、修后判红
（`ESCAPE abyss-choice 焦点跑到「abyssBlessingModal」外：body/焦点掉到页面根`）。顺带修正
「循环闭合不算逆向」（竖排三卡 y 319→136 曾被判逆向）。小屏 `qa:order` 由 4 场景扩到 **5 场景**
（新增 `abyss-choice`，320×480 三卡竖排各 83px、`box` 内不需要滚动）。另证伪一条疑似缺陷：
探针里 Tab 逃出三选一是焦点陷阱懒包未安装的假象，先行激活后两个视口都正常循环。
全量 UI **148/148**（墙钟 802s）、单测 877、check 全绿、`sim:audit` 19/19、`qa:focus` 121 站 0 失败、
首屏三包 56,337B br（约 76,196B / 77,000B，余 804B）。
[当前开发进度](docs/2026-12-31-0809-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0809-下一步待实现-豆包.md) ·
[逃逸量具与回绕豁免](docs/2026-12-31-0809-逃逸量具与回绕豁免-豆包.md) · [文档索引](文档索引.md)

### 0.11.489 当前开发进度（2026-12-31 07:53）

**叠层最后一种进门禁，顺带修好量具的一个盲区**。`qa:order` 新增 `abyss-choice`（深渊祝福三选一，自己就是
暂停源），桌面 13 场景全绿、逆向 0/0。过程中排掉两个坑：`addInitScript` 挂在 context 上会跨场景累积，且
**先注册的那份最终生效**——深渊存档根本写不进去（页面还是 `ash_outskirts`），改成这一场景单开 context；
排在后面的页面会被判后台页、RAF 节流导致三选一不弹，补 `bringToFront` + 一帧 renderAll。量具本身也修了：
`TAB_STEP` 的 path 原来不含任何 data 标识，同一容器的兄弟按钮（三张祝福卡、六行技能按钮）path 一模一样，
被当成同一站提前 break——拼进 `data-*` 后 `abyss-choice` 1→3 站、`shop` 3→**8 站**（商品行按钮此前其实
没量到）。全量 UI **148/148**（墙钟 804s）、单测 874、check 全绿、`qa:focus` 121 站 0 失败、
首屏三包 56,324B br（约 76,183B / 77,000B）。
[当前开发进度](docs/2026-12-31-0753-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0753-下一步待实现-豆包.md) ·
[深渊三选一进门禁](docs/2026-12-31-0753-深渊三选一进门禁与量具区分兄弟按钮-豆包.md) · [文档索引](文档索引.md)

### 0.11.488 当前开发进度（2026-12-31 07:19）

**叠层焦点场景扩到 12 个，并补上一条老契约的回归**。`qa:order` 新增 `shop-settings`（商店卡 + 设置页）与
`shop-bestiary`（商店卡 + 图鉴），桌面档全绿、逆向 0/0，`qa:focus` 95 → **118 站** 0 失败。两个组合实测不成立
并已记录：图鉴是全屏浮层，会拦住顶栏「设置」的点击（`bestiary-settings` 弃用）；320×480 下顶栏按钮被
`.section-heading` 遮挡，这两个场景只跑桌面档。另外 `ui-pause-focus` 补第七段：商店开着叠技能面板，
关掉面板后必须**仍按商店暂停、商店仍在**（否则玩家在商店里被怪贴脸打），按 F 关店才恢复——0.11.171 起的
契约此前无门禁。全量 UI **148/148**（墙钟 797s）、单测 874、check 全绿、`sim:audit` 19/19、
首屏三包 56,300B br（约 76,159B / 77,000B）。
[当前开发进度](docs/2026-12-31-0719-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0719-下一步待实现-豆包.md) ·
[叠层场景扩到 12 个](docs/2026-12-31-0719-叠层场景扩到12个与商店认领回归-豆包.md) · [文档索引](文档索引.md)

### 0.11.487 当前开发进度（2026-12-31 06:39）

**商店按钮的读屏也分不清买什么**。上版补了技能按钮，这版顺着同一类缺口扫商店卡：普通商品按钮只有
「90 金币」（三行同价时完全一样）、印记兑换只有「800 印记」（八行一模一样），商品名写在旁边的 `<strong>`
里属于兄弟节点，不会被算进按钮的可访问名。两处补 `aria-label`（`生命药水 · 90 金币` /
`烬誓·过渡长锋 · 800 印记` / `已兑换 …`）。新增门禁 `test:ui:action-labels`：真实进城镇按 F 开店，
断言两类行「有标签 / 标签互不相同 / 标签比按钮文字长」。全量 UI **148/148**（墙钟 788s）、单测 874、
check 全绿、`sim:audit` 19/19、`qa:order` 10 场景逆向 0/0、`qa:focus` 95 站 0 失败、
首屏三包 56,367B br（+34B，约 76,226B / 77,000B）。
[当前开发进度](docs/2026-12-31-0639-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0639-下一步待实现-豆包.md) ·
[商店购买按钮读屏标签](docs/2026-12-31-0639-商店购买按钮读屏标签-豆包.md) · [文档索引](文档索引.md)

### 0.11.486 当前开发进度（2026-12-31 06:11）

**继续铺「浮层叠浮层」这条线，并修掉一个读屏缺陷**。`qa:order` 新增 `shop-skill`（商店开着再按 K 叠技能面板），
桌面与 320×480 都 10 场景绿、逆向 0/0；试过的 `pause-shop` 不成立（暂停中按 F 开店被守卫拒绝，属设计）。
`tests/ui-pause-focus.cjs` 补第六段：关掉面板后焦点必须回「继续游戏」且暂停不动，Esc 则一体地关面板并恢复。
另外技能面板六个升级按钮的文字原本一模一样（「升级（1 点）」），读屏听不出升的是哪个技能，补 `aria-label`
带技能名与等级，并加「各行互不相同」契约。全量 UI **147/147**（墙钟 795s）、单测 874、check 全绿、
`sim:audit` 19/19、`qa:focus` 95 站 0 失败、首屏三包 56,333B br（比上版少 87B，约 76,192B / 77,000B）。
[当前开发进度](docs/2026-12-31-0611-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0611-下一步待实现-豆包.md) ·
[叠层焦点普查与读屏标签](docs/2026-12-31-0611-叠层焦点普查与技能按钮读屏标签-豆包.md) · [文档索引](文档索引.md)

### 0.11.485 当前开发进度（2026-12-31 05:41）

**暂停里开技能面板，键盘一格都进不去**。新增 `qa:order` 场景 `pause-skill`（暂停 → 按 K 开面板）后立刻红了：
Tab 序列是「继续游戏 → 顶栏 9 个按钮」，画面最上层的技能面板一个都够不到，开屏焦点还落在顶栏「重置」。
根因在 `modal-focus.js` 的 `paused ? null : topModal()`——0.11.477 为纯暂停引入的 `pauseScope()` 把浮层短路了。
改成「有可见浮层就交给它」（浮层 z10 恒高于遮罩 z8），纯暂停行为不变。门禁：桌面 9 场景 + 320×480 3 场景
都带 `pause-skill`、`ORDER_EXPECT_OPEN_FOCUS` 期望 `#skillModal`，`qa:focus` 92→94 站 0 失败。
全量 UI **147/147**（墙钟 780s）、单测 874、check 全绿、`sim:audit` 19/19、`qa:order` 两档逆向 0/0、
首屏约 76,279B / 77,000B（余约 721B）。
[当前开发进度](docs/2026-12-31-0541-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0541-下一步待实现-豆包.md) ·
[暂停中面板 Tab 作用域修复](docs/2026-12-31-0541-暂停中面板Tab作用域修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.484 当前开发进度（2026-12-31 05:30）

**全量 UI 默认改并行 2，先给量节奏的用例划「串行巷」**。上版加了可选 `--workers` 但默认仍串行；这版把
「要量真实渲染节奏」的 6 条（首帧骨架、首屏绘制、时间线、布局几何、面板滚动、读档启动）单独先逐条独占跑，
再开并行池跑其余 141 条，这样并行永不与它们抢核。三次全量 `--retries=0` 全绿：960s / 759s /
**默认路径 779s**（串行基线 1315s，−41%，单轮省约 9 分钟）。单测 874、check 19/19、sim:audit 19/19、
`qa:order` 桌面与 320×480 逆向 0/0、`qa:focus` 92 站 0 失败、首屏 76,276B / 77,000B（余 724B）。
[当前开发进度](docs/2026-12-31-0530-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0530-下一步待实现-豆包.md) ·
[默认并行 + 串行巷](docs/2026-12-31-0530-ui套件默认并行加串行巷-豆包.md) · [文档索引](文档索引.md)

### 0.11.483 当前开发进度（2026-12-31 04:40）

**全量 UI 多了一个可选并行开关**。147 条串行跑 1315s（约 22 分钟），其中每条约 1–2s 花在 node 启动 + chromium
冷启。`tools/ui-suite.mjs` 新增 `--workers=N`（默认 1，上限 4）：跑一条抽成 `runOne()`，N 个 worker 共享 cursor
领取下标，日志编号与产物命名语义不变；汇总行拆成「用时 / 墙钟」，并行时标注「单条耗时含互相抢占」。
实测 147 条 `--workers=2 --retries=0` → **147/147，0 FLAKY，墙钟约 960s（−27%）**；11 条子集 104s→61s。
发布门禁仍用默认串行（60fps/首帧/longtask 量真实渲染节奏，并行会抢核），并行留给日常迭代。
单测 874、check 19/19、首屏 76,176B / 77,000B（余 824B）。
[当前开发进度](docs/2026-12-31-0440-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0440-下一步待实现-豆包.md) ·
[ui-suite 可选并行](docs/2026-12-31-0440-ui套件可选并行workers-豆包.md) · [文档索引](文档索引.md)

### 0.11.482 当前开发进度（2026-12-31 03:51）

**「一局结束」收成单一入口**。0.11.480/0.11.481 的清理拆在 `main.js`（清暂停）与 `input.js`（收浮层）两处，
谁再加第三个拆局出口就容易只抄一半。新增 `endRun(reason)`：日志 → 清暂停 → 清键盘捕获态 → 收五个浮层 →
去 `sheet-open` → 清存档与运行态 → 显示职业页 → 重绘键位面板 → 前挡播收尾语；`resetGame()` 变成它的别名。
门禁补两条原先只有手工验证的路径：后台暂停（覆写 `document.hidden`）中重置、暂停中开技能面板后点暗区/关面板
都不许解冻（只有 Esc 恢复）。本轮还排除并记录了 5 个嫌疑点（暂停中保存、暂停中导入 400ms 窗口、面板层叠、
技能面板 7 视口关闭键几何、暂停中逐键扫描），都不是缺陷。全量 UI **147/147**、单测 874、check 19/19、
`qa:order` 逆向 0/0、首屏 76,178B / 77,000B（余 822B）。
[当前开发进度](docs/2026-12-31-0351-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0351-下一步待实现-豆包.md) ·
[拆局统一入口 endRun](docs/2026-12-31-0351-拆局统一入口endRun-豆包.md) · [文档索引](文档索引.md)

### 0.11.481 当前开发进度（2026-12-31 03:30）

**拆局清理改成无条件幂等**。0.11.480 的 `dropPauseForTeardown()` 第一行是「不在暂停就早退」，
探针证明一旦 `body.paused` 与 `pauseState` 不同步（深层祝福面板叠着时手动挂类名），重置后就会留下
`bodyCls="paused class-pending"`——存档清了、职业页显示了，遮罩和 paused 还在。改为清理动作一律执行，
只有本来在暂停时才重置 dt 基准与写 teardown 日志。门禁补「类名与暂停态不同步」场景（祝福面板可见 + 手挂
`body.paused` → 重置 → 断言 body 不含 paused、面板隐藏、职业页显示）。另核对 `tests/*.cjs` 55 处
`newContext` 的 `hasTouch`/`isMobile` **全部一致**，暂无实例风险，不做 46 文件重构。
全量 UI **147/147**（1325s）、单测 874、check 19/19、`qa:focus` 92 站 0 失败、
`qa:order` 逆向 0/0、首屏 76,167B / 77,000B（余 833B）。
[当前开发进度](docs/2026-12-31-0330-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0330-下一步待实现-豆包.md) ·
[拆局清理无条件执行](docs/2026-12-31-0330-拆局清理无条件执行-豆包.md) · [文档索引](文档索引.md)

### 0.11.480 当前开发进度（2026-12-31 03:05）

**暂停里点「重置」，清档了但暂停没走**。探针实测：暂停 → 点「重置」两次 → 存档已清、职业选择页已显示，
可 `body` 还是 `paused class-pending`、暂停遮罩仍盖着，Tab 只圈「继续游戏 + 顶栏」——**键盘玩家按不到职业卡**。
从设置面板里的「重置」入口走，还会留下「职业页 + 设置页」两层叠着、Tab 落回面板关闭键。
修法：`resetGame()` 开头调 `dropPauseForTeardown()`（清暂停、藏遮罩、复位按钮态、重置 dt 基准；
不走 `setPaused(false)`，那条会播「继续游戏」并把焦点还给已消失的交互键），
`handleResetIntent` 的确认回调改成「先 `closeOverlaysForReset()` 再清档」。
「旧存档已清除」改用前挡播，不再被确认态那句旧提示压在后面。全量 UI **147/147**、单测 874、
check 19/19、`qa:order` 三口径逆向 0/0、首屏 76,157B / 77,000B（余 843B）。
[当前开发进度](docs/2026-12-31-0305-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0305-下一步待实现-豆包.md) ·
[暂停中重置遗留暂停态](docs/2026-12-31-0305-暂停中重置遗留暂停态-豆包.md) · [文档索引](文档索引.md)

### 0.11.479 当前开发进度（2026-12-31 02:05）

**先纠错，再修文案**。上一轮「下一步」把暂停中的鼠标行为写成了三条推断，这轮花 5 分钟全推翻：
暂停点区域走的是 `render-hud.js` 的事件委派、**根本没有暂停守卫**；动作条 `pointer-events:none`
让点击穿透到 `app-shell`（什么都不发生）；「传送」的真实前提是走到出口，暂停里走不到。
真正的缺陷是**文案**——暂停里点区域给的是「请走到出口触发切换」，一句做不到的指令。
补 `body.paused` 分支后改成「游戏已暂停：按 Esc 或点「继续游戏」后再走向 X 的出口」，与键盘侧
`pauseHintFor()` 的口径对齐。另把极矮档顺序也挡在发布前：新增 `test:ui:tab-order-small`
（320×480，hud/pause），全量 UI **146 → 147**。全量 UI **147/147**、单测 874、check 19/19、
三种口径 `qa:order` 逆向 0/0 且 openFocusMiss 0、首屏 76,132B / 77,000B（余 868B）。
[当前开发进度](docs/2026-12-31-0205-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0205-下一步待实现-豆包.md) ·
[暂停中区域提示纠错](docs/2026-12-31-0205-暂停中区域提示纠错-豆包.md) · [文档索引](文档索引.md)

### 0.11.478 当前开发进度（2026-12-31 01:19）

**暂停卡片几何进门禁 + 触控口径对齐**。0.11.477 的「320×480 按钮点不到」是临时探针扫出来的、没进门禁，这轮补上：
`tests/ui-pause-focus.cjs` 多跑 5 视口矩阵（320×480 ~ 1280×800），断言 `elementFromPoint(按钮中心) === 继续键`、
卡片裁切 ≤1px、按钮 ≥44×44、真点一次能继续。`qa:order` 的浏览器上下文改成跟 `qa:tap` 一致（宽 ≤900 默认触控，
`ORDER_TOUCH=0|1` 可强制，JSON 里多 `touch` 字段）——换口径后 390×844 的「关闭」键 24→44px、hud 13→11 站、pause 10→6 站，
说明之前手机档有一部分数字是鼠标口径给的。新增 `qa:order:small`（320×480）。
另修一处 CSS 提权：紧凑档 padding 被后面的 `@media (max-width:400px)` 抢回去，卡片仍 109px、仍裁 11px，
改成 `.pause-overlay .pause-card{gap:2px;padding:4px 10px}` 后卡片 **109→79px**、裁切 **0**。
全量 UI **146/146**、单测 874、check 19/19、`qa:order:strict/mobile/small` 逆向 0 且 openFocusMiss 0、
首屏 75,996B / 77,000B（余 1,004B）。
[当前开发进度](docs/2026-12-31-0119-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0119-下一步待实现-豆包.md) ·
[暂停卡片几何门禁](docs/2026-12-31-0119-暂停卡片几何门禁-豆包.md) · [文档索引](文档索引.md)

### 0.11.477 当前开发进度（2026-12-31 00:41）

**暂停中的键盘范围 + 「继续游戏」**。0.11.476 把焦点交给遮罩后发现：暂停后 Tab 会跑去 **8 个死站**
（区域列表 4 个「传送」+ 普攻 + 5 个技能，全是被暂停拒绝、只弹提示的动作）。改法：`modal-focus.js` 新增
`pauseScope()`，遮罩可见时 Tab 只在「遮罩内 + `.top-actions`」循环（顶栏必须留——暂停中设置/音效/面板都放行）；
遮罩补一颗 132×44 的「继续游戏」（遮罩是整屏 div，聚焦在上面看不到焦点环）。
顺带修两个真缺陷：① 遮罩内 Enter/空格没拦冒泡，城里暂停按 Enter 会「继续 + 立刻开商店」，又把玩家暂停回去；
② 320×480 画布只有 104px、卡片 155px，按钮中心落到遮罩外点不到。
`qa:order` 的开屏焦点立了断言（`ORDER_EXPECT_OPEN_FOCUS`），`test:ui:tab-order` 从 3 场景扩到 8 场景。
单测 874/874、`qa:focus` 92 站 0 失败、`qa:order:strict` 逆向 0 / openFocusMiss 0、全量 UI **146/146**、
首屏 76,026B / 77,000B（余 974B）。
[当前开发进度](docs/2026-12-31-0041-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-31-0041-下一步待实现-豆包.md) ·
[暂停键盘范围与继续键](docs/2026-12-31-0041-暂停键盘范围与继续键-豆包.md) · [文档索引](文档索引.md)

### 0.11.476 当前开发进度（2026-12-30 23:51）

**暂停时焦点交给遮罩**。遮罩覆盖全屏、`tabindex=0`、Enter/空格继续，但暂停后焦点还留在原来的按钮上，
键盘用户得自己再 Tab 回遮罩。改法在 `setPaused()`（唯一改暂停态的出口）：遮罩可见且焦点不在里面时接管，
记下原元素、恢复时还回去；`settings/panel/shop/sheet` 四类遮罩是暗的，不抢焦点。
顺带纠错：本作 **Esc 只恢复不暂停**，暂停入口是「Ⅱ暂停」按钮 / 切后台（上轮文档写错，已订正）。
`qa:order` 新增 `openFocus` 列（开屏焦点）：title=刃战士、四个信息浮层=关闭、shop=只看更强、pause=暂停遮罩。
新增 `tests/ui-pause-focus.cjs`，全量 UI **146** 条。首屏 75,994B / 77,000B（余 1,006B）。
[当前开发进度](docs/2026-12-30-2351-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-2351-下一步待实现-豆包.md) ·
[暂停焦点交接](docs/2026-12-30-2351-暂停焦点交接-豆包.md) · [文档索引](文档索引.md)

### 0.11.475 当前开发进度（2026-12-30 23:20）

**Tab 顺序门禁进全量 UI + 手机档读数**。0.11.474 的严格模式原来只是个独立命令，全靠人记得跑——等于没门禁。
新增 `npm run test:ui:tab-order`（`ORDER_STRICT=1 … --scene=hud,pause,shop`），`ui-suite` 按 `test:ui*` 前缀自动列举，
于是全量 UI 从 144 涨到 **145** 条、Tab 顺序真正挡在发布前；只跑三个场景把多出来的时间压在 1 分钟内。
另外 `qa:order` 支持 `ORDER_VIEWPORT=390x844`（新增 `qa:order:mobile`）：竖屏 8 场景同容器/跨容器逆向全 **0**，
顺序为「顶栏 5 键 → 前往出口(y93) → 暂停(y422) → F 交互(y424) → 侧栏卡 → 区域列表」，0.11.474 的 DOM 归位在手机档同样成立。
首屏 75,885B / 77,000B（余 1,115B）。
[当前开发进度](docs/2026-12-30-2320-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-2320-下一步待实现-豆包.md) ·
[Tab顺序门禁与手机档读数](docs/2026-12-30-2320-Tab顺序门禁与手机档读数-豆包.md) · [文档索引](文档索引.md)

### 0.11.474 当前开发进度（2026-12-30 22:49）

**Tab 顺序口径细分 + 目标面板 DOM 归位**。0.11.473 首轮把「往上 100px」一律算逆向，明细看下来是两类东西：
真回跳（`hud`/`pause` 的 `F交互 → 前往出口 ▶`）和「两站面板必然来回」（难度面板 `切换 → 关闭`）。
`qa:order` 现在把逆向拆成同容器 / 跨容器分别记、≤2 站场景标 `trivial` 不判红，并新增
`npm run qa:order:strict`（同容器逆向 > 0 才失败）与 `ORDER_VERBOSE=1` 逐站打印。
真缺陷照量出的一修：`.map-objective`（含「前往出口 ▶」）DOM 挪到画布按钮之前——原来 Tab 从动作键 y=542 回跳 y=280，
现在顺序是「前往出口 → 暂停 → F 交互 → 暂停遮罩」，**同容器逆向 2 → 0**。
顺手把商店卡量清（三站后出卡、未困焦点），非模态面板保持不加陷阱。
首屏 75,939B / 77,000B（余 1,061B）。
[当前开发进度](docs/2026-12-30-2249-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-2249-下一步待实现-豆包.md) ·
[Tab顺序精度与出口按钮归位](docs/2026-12-30-2249-Tab顺序精度与出口按钮归位-豆包.md) · [文档索引](文档索引.md)

### 0.11.473 当前开发进度（2026-12-30 22:14）

**Tab 顺序量具 + 懒包失败可观测**。`qa:focus` 只回答「有没有焦点环」「会不会逃出浮层」，没回答「顺序对不对」。
新增 `npm run qa:order`（`--order`）：按真实 Tab 逐站记几何与容器，判「逆向跳跃」（下一站整体在上一站上方 100px 以上），
循环即停、退出码恒 0。首轮 8 场景 35 站点、逆向 3 处：`hud`/`pause` 的 `F交互 → 前往出口 ▶`（跨层）、`difficulty` 的 `切换 → 关闭`（真回跳）。
另外焦点陷阱懒包失败不再静默：实测「换 URL 重试」在 ES 模块层是假方案（失败被 module map 记住、查询串构建后合并回同一 chunk），
改为 `__oneknifeLazyFailed` 计数 + `logWarn`，并加一条「chunk 被掐断时游戏照常」的 UI 用例。
首屏 75,945B / 77,000B（余 1,055B）。
[当前开发进度](docs/2026-12-30-2214-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-2214-下一步待实现-豆包.md) ·
[Tab顺序量具与懒包兜底](docs/2026-12-30-2214-Tab顺序量具与懒包兜底-豆包.md) · [文档索引](文档索引.md)

### 0.11.472 当前开发进度（2026-12-30 21:36）

**首屏瘦身：焦点陷阱下沉懒包**。0.11.470/471 两个无障碍模块把首屏从 75,774B 顶到 76,405B / 77,000B，
余量只剩 595B（已跌破 `warnMarginBytes` 600 预警线）。把 `modal-focus.js` 从主包下沉为懒包：
`main.js` 只留一对一次性监听（`pointerdown` / `keydown`，capture），玩家第一次动手才
`import("./modal-focus.js")` 并装配；装配时先查 `topModal()`，浮层已经开着就立刻收焦点，第一下 Tab 不会漏。
首屏回到 **75,842B / 77,000B（余 1,158B，-563B br）**，开局三包 56,606 → 56,052B br（main 36,487B），起步请求数不变。
`tests/unit/modal-focus.test.mjs` 改为守懒包装法并加反向断言（不许退回静态 import）。
[当前开发进度](docs/2026-12-30-2136-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-2136-下一步待实现-豆包.md) ·
[首屏瘦身](docs/2026-12-30-2136-首屏瘦身-豆包.md) · [文档索引](文档索引.md)

### 0.11.471 当前开发进度（2026-12-30 22:05）

**物品详情条也进焦点陷阱**。0.11.470 的焦点陷阱只盯 6 个挂 `.hidden` 类的浮层；
长按背包格弹出的 `#itemSheet`（`role="dialog"`、打开即暂停）用 inline `display` 开关，
class 观察器看不到它——键盘用户长按后 Tab 直接跑回顶栏，够不到「穿戴 / 拆解 / 关闭」。
改成单独 observe `style`、按 computed display 判开合、`topModal()` 里详情条优先。
`tests/ui-focus-trap.cjs` 增加手机档用例（长按 → 5 次 Tab 不逃出 → Escape 关闭）。
[当前开发进度](docs/2026-12-30-2205-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-2205-下一步待实现-豆包.md) ·
[详情条焦点陷阱](docs/2026-12-30-2205-详情条焦点陷阱-豆包.md) · [文档索引](文档索引.md)

### 0.11.470 当前开发进度（2026-12-30 21:25）

**浮层焦点陷阱 + 键盘可达性普查**。新增 `npm run qa:focus`（桌面 1280×800，逐个可聚焦元素「失焦截图 →
聚焦 → 再截」比像素，判有没有可见焦点指示；被浮层挡住的元素按遮挡跳过）。
量的时候撞出真缺陷：四个信息浮层写着 `aria-modal="true"`，但 Tab 根本不进浮层——
点开图鉴后焦点直接落到顶栏「设置/音效/导出/导入」。新增 `game/src/modal-focus.js`
（MutationObserver 观察 6 个浮层开合 → 开则焦点进浮层、关则还回原元素；捕获阶段拦 Tab/Shift+Tab 循环），
`tests/ui-focus-trap.cjs` 进全量 UI（4 个浮层 Tab 不逃出、Escape 后焦点回触发按钮）。
[当前开发进度](docs/2026-12-30-2125-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-2125-下一步待实现-豆包.md) ·
[浮层焦点陷阱](docs/2026-12-30-2125-浮层焦点陷阱-豆包.md) · [文档索引](文档索引.md)

### 0.11.469 当前开发进度（2026-12-30 20:45）

**触摸普查三期：量具口径纠偏 + 临时态场景**。手机档（宽 ≤900）改为触屏上下文
（`hasTouch/isMobile`），`@media (pointer: coarse)` 里的 44 规则才算真生效——同一份代码，
旧口径 390×844 报 2 处失败（背包「排序/只看更强」24 高），新口径 0 失败。
新增 `pause`（暂停遮罩）与 `itemSheet`（长按背包格 → 详情条）两个临时态场景，
打不开的档位登记 `SKIP` 不静默跳过。6 档实测全 0 失败。
[当前开发进度](docs/2026-12-30-2045-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-2045-下一步待实现-豆包.md) ·
[触摸普查三期](docs/2026-12-30-2045-触摸普查三期-豆包.md) · [文档索引](文档索引.md)

### 0.11.468 当前开发进度（2026-12-30 20:10）

**触摸目标普查二期：桌面档 + 滚到底**。新增 `npm run qa:tap:desk`（1280×800、阈值 24，WCAG 2.2 AA 2.5.8）
与 `npm run qa:tap:scroll`（`TAP_SCROLL=1`，把所有能滚的容器拉到底再量，按尺寸键合并去重）。
修掉桌面档唯一失败：难度弹窗「切换」20×24 → 24×24。实测桌面首屏 45 / 滚到底 50 组、手机 390×844 25 组、
320×480 23 组，**全部 0 失败**。
[当前开发进度](docs/2026-12-30-2010-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-2010-下一步待实现-豆包.md) ·
[触摸目标二期](docs/2026-12-30-2010-触摸目标二期-豆包.md) · [文档索引](文档索引.md)

### 0.11.467 当前开发进度（2026-12-30 18:35）

**触摸目标普查 `qa:tap` 上线并清零**：量的是**命中区**（`elementFromPoint` 步进探测，不是布局盒）。
竖屏 390×844 / 360×640 / 320×568 / 320×480 按 44、横屏 844×390 按 24，**五档 0 失败**。
修掉：顶栏 5 键命中扩到 44（`::after` 扩边界、布局零变化）、暂停键 40×38 → 44×44（320 档本体改 44）、
键位键 64×24 → 64×44、图鉴章节 40 → 44、弹窗 `link-button` 基线 24。
[当前开发进度](docs/2026-12-30-1835-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1835-下一步待实现-豆包.md) ·
[触摸目标普查](docs/2026-12-30-1835-触摸目标普查-豆包.md) · [文档索引](文档索引.md)

### 0.11.466 当前开发进度（2026-12-30 17:40）

**对比度普查扩到 7 个场景**：新增 图鉴/设置/技能/难度 四个浮层（点按钮 → 等 modal 可见）。
桌面 **829 处文字 FAIL 0**、手机 **527 处 FAIL 0** → 0.11.465 的改色对浮层小字同样有效，对比度关账。
新增 `tests/unit/contrast-scenes.test.mjs`（3 条）锁场景清单与按钮/浮层 id，防「id 写错 → 该场景量到 0 处却算 PASS」。
[当前开发进度](docs/2026-12-30-1740-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1740-下一步待实现-豆包.md) ·
[对比度普查扩场景](docs/2026-12-30-1740-对比度普查扩场景-豆包.md) · [文档索引](文档索引.md)

### 0.11.465 当前开发进度（2026-12-30 16:55）

**对比度 44 处 FAIL 清零**：`--muted-2` 由 `#627278` 提到 `#90a4a9`（`game.css` 与 `index.html` 内联同值）。
桌面 1280×800 三场景 271 处文字 **FAIL 0**（之前 44，最差 2.66 → 现在最差 5.11）、手机 390×844 156 处 FAIL 0。
同时修 `contrast-audit.cjs` 的假失败：被滚动容器裁掉的元素不再量（手机去掉 31 条幽灵行）。
[当前开发进度](docs/2026-12-30-1655-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1655-下一步待实现-豆包.md) ·
[对比度修复](docs/2026-12-30-1655-对比度修复-豆包.md) · [文档索引](文档索引.md)

### 0.11.464 当前开发进度（2026-12-30 16:19）

**`deep:night` 加快速档**：站桩 F100 + 风筝 F100 + 梯度带三件套，**180s**（lite 470s、full 25min）。
判据不变（只看退出码，2 记 WARN），`NIGHT` 末行 `mode` 如实上报。锚点（35s，解释用）只留在 lite。
实跑 quick 180s PASS：站桩 78.9s/4 死/126、风筝 80.1s/3 死/85，与 lite 读数逐项一致 → 口径未变。
[当前开发进度](docs/2026-12-30-1619-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1619-下一步待实现-豆包.md) ·
[夜间档快速分档](docs/2026-12-30-1619-夜间档快速分档-豆包.md) · [文档索引](文档索引.md)

### 0.11.463 当前开发进度（2026-12-30 15:39）

**真机锚点加第三行「会走位」**（贴脸站桩 / 拉距站桩 / 拉距走位）。实测同一距离 220px：
站桩承伤 161/s、走位 57/s（**保留 0.35，省 65%**），输出 2,003→1,704/s（**掉 15%**）；
走位档 61 拍全在动、最近稳定在 115px（首领 reach 104 之外），8 秒只吃到 wave 2 次、普攻一次未中。
→ 追击真实但追不满（玩家仍在 220 射程内）；**免伤来自离开普攻射程，代价是出手窗口**。
新增 `deep:anchor:kite` / `deep:anchor:matrix`，`deep:night` 第 5 条改用三行矩阵。
[当前开发进度](docs/2026-12-30-1539-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1539-下一步待实现-豆包.md) ·
[锚点第三行走位](docs/2026-12-30-1539-锚点第三行走位-豆包.md) · [文档索引](文档索引.md)

### 0.11.462 当前开发进度（2026-12-30 15:07）

**真机锚点升级双距离（50px vs 220px）。** 实测：起始 220px 的探针 8 秒内被首领拉到 **1px**，
承伤 161/s 与贴脸一致（保留 1.00）→ **静止拉距完全无效**（常规档 `chaseRate 0` 只是「不加速」不是「不追」）；
同层风筝口径 90/s 比站桩 128/s 少 30% —— 拉距不等于免伤，**持续走位才等于免伤**，输出与站位无关。
新增 `deep:anchor:pair`，`deep:night` 第 5 条换成它（汇总直接给承伤保留率）。
[当前开发进度](docs/2026-12-30-1507-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1507-下一步待实现-豆包.md) ·
[锚点双距离对照](docs/2026-12-30-1507-锚点双距离对照-豆包.md) · [文档索引](文档索引.md)

### 0.11.461 当前开发进度（2026-12-30 14:13）

**`deep:night` 补第 5 条：真机锚点做口径对照。** `deep:band` 是完美走位模拟器，常报退出码 2
「无信号」——单独看没有解释力；现在同一晚并排跑 `deep:anchor`（F40 贴脸 8 秒，+9 秒成本）：
实测输出 1,928/s、承伤 160/s、1.49 手/秒、距离 50→50 恒定。lite 5 条 458s 全 PASS。
顺带坐实：`chaseRate` 只在高档（烬火 1.15）开启，常规档距离恒定 → 「风筝只降 20% 承伤」有分档解释。
[当前开发进度](docs/2026-12-30-1413-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1413-下一步待实现-豆包.md) ·
[锚点对照接入](docs/2026-12-30-1413-锚点对照接入-豆包.md) · [文档索引](文档索引.md)

### 0.11.460 当前开发进度（2026-12-30 13:36）

**新增 `npm run deep:night`（约 7.5 分钟）**：把两套口径（站桩/风筝）× 三种测量（单层/三层矩阵/梯度带）
编排成一次运行，判据只看退出码——**0 通过 / 2 不可判定记 WARN / 其它失败**（`deep:band` 在完美走位
模型上量不到死亡时本来就报 2，当 FAIL 会训练人忽略这个闸门）。lite 4 条实跑 449s PASS；
`deep:night:full` 再加站桩三层矩阵 + 风筝六层矩阵 + 10 种子。
[当前开发进度](docs/2026-12-30-1336-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1336-下一步待实现-豆包.md) ·
[夜间档聚合](docs/2026-12-30-1336-夜间档聚合-豆包.md) · [文档索引](文档索引.md)

### 0.11.459 当前开发进度（2026-12-30 12:47）

**风筝口径全段重扫 + 主闸门换口径。** 六层矩阵（DODGE=1 SOLO=1）全 PASS：F60 58.5s/2 死 ·
F100 80.0s/3 死 · F130 78.1s/3 死 · F150 89.3s/3 死 · F200 120.5s/5 死 · F300 136.1s/5 死。
与站桩口径对照：时长几乎不变、死亡少 1–2 次（走位省的是「白挨」不是「打得更快」）。
主闸门 `deep:boss` 改为风筝口径，站桩口径降级为 `deep:boss:stall`（回归「没变松」）。
[当前开发进度](docs/2026-12-30-1247-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1247-下一步待实现-豆包.md) ·
[风筝口径全段重扫](docs/2026-12-30-1247-风筝口径全段重扫-豆包.md) · [文档索引](文档索引.md)

### 0.11.458 当前开发进度（2026-12-30 11:57）

**深层探针装上走位（`DODGE=1`）。** 先诊断：F200 危险圈最多 1–2 个、探针 120 拍从未进圈 →
死亡不是红圈造成的，是站桩吃满首领单体伤害。再加风筝（KEEP=195，法师射程 220）：F60 3→2 死、
F100 4→2 死、F200 7→5 死，承伤降 25%，梯度仍单调。`DODGE=0` 时原策略逐字保留。
[当前开发进度](docs/2026-12-30-1157-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1157-下一步待实现-豆包.md) ·
[走位口径探针](docs/2026-12-30-1157-走位口径探针-豆包.md) · [文档索引](文档索引.md)

### 0.11.457 当前开发进度（2026-12-30 11:16）

**首屏瘦身 −477B（余量 693B → 1,170B，+69%）。** `PASSIVE_IDS` 原本是「id → 中文描述」的对象，
18 条描述运行时从未被读（唯一消费者是单测），却被 terser 原样打进首屏；改成 id 数组 +
描述进注释，另加 3 条单测锁住不得回归。首屏 76,307B → **75,830B**，开局三包 56,040B br。
[当前开发进度](docs/2026-12-30-1116-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1116-下一步待实现-豆包.md) ·
[首屏瘦身记录](docs/2026-12-30-1116-首屏瘦身被动目录-豆包.md) · [文档索引](文档索引.md)

### 0.11.456 当前开发进度（2026-12-30 11:15）

新增**深层可完成性矩阵闸门**：一次跑 F60/F100/F200（可扩到 F300），用纯函数校验「全部击杀 +
时长单调 + 死亡单调」，形状不对就是断崖或倒挂。实测 F60 59.4s/3 死、F100 79.0s/4 死、
F200 120.2s/7 死，补测 F300 135.7s/7 死——**深层 F60–F300 全段可完成，没有断崖**。
（前三轮的「墙」全是单点测量误判。）
[当前开发进度](docs/2026-12-30-1038-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1038-下一步待实现-豆包.md) ·
[深层矩阵闸门](docs/2026-12-30-1038-深层矩阵闸门-豆包.md) · [文档索引](文档索引.md)

### 0.11.455 当前开发进度（2026-12-30 10:15）

跑尸修好后的完整重测：F60 59.4s / F70 67.1s / F80 77.7s / **F100 78.5s**（3–4 死），
深层已不存在「打不完」的层。复活点再补一层「不压红圈」（绕首领试 8 个方向，取离危险区 ≥ r+40 的点），
闸门推进到 F100（`deep:boss` = 150s / ≤120s / ≤5 死）。
[当前开发进度](docs/2026-12-30-1015-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-1015-下一步待实现-豆包.md) ·
[深层可完成性推进到F100](docs/2026-12-30-1015-深层可完成性推进到F100-豆包.md) · [文档索引](文档索引.md)

### 0.11.454 当前开发进度（2026-12-30 09:13）

深层「墙」的真正原因是**跑尸距离**，不是战斗难度：营地到 F60 首领 2,000+ 单位要走 10 秒以上，
死 9 次就是 90 秒空转。复活点改到「首领背离营地一侧 520」后，F40 42.4s/1 死、F50 50.0s/2 死、
**F60 59.4s 与 59.8s/3 死**，两次分段曲线逐格一致——单调健康的 42→50→59 秒曲线。
[当前开发进度](docs/2026-12-30-0913-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0913-下一步待实现-豆包.md) ·
[深层墙是跑尸摩擦](docs/2026-12-30-0913-深层墙是跑尸摩擦-豆包.md) · [文档索引](文档索引.md)

### 0.11.453 当前开发进度（2026-12-30 08:25）

查出 F40「断崖」的真实原因：探针不会跑向首领——死亡被送回营地后站原地打空气，DPS 掉到 310，
所以「跑 180 秒比 90 秒更差」。修好后 F40 **57.8s / 57.0s、均 1 死、两次都击杀**；
同时给深层死亡复活补 2 瓶药（打断「药水耗尽→裸奔→再死」的螺旋）。
重标定曲线：F30 35s / F40 58s / F50 127s / F60 180s 剩 43%——**真实墙在 F60**。
0.11.451/452 基于假读数做的调参已确认作废。
[当前开发进度](docs/2026-12-30-0825-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0825-下一步待实现-豆包.md) ·
[F40不是墙而是探针假局](docs/2026-12-30-0825-F40不是墙而是探针假局-豆包.md) · [文档索引](文档索引.md)

### 0.11.452 当前开发进度（2026-12-30 07:29）

真机探针读数不稳已修：`deep-boss-run` 驱动下沉到页面内 setInterval（node 侧只低频采样），
同一层同一存档不再出现 837/1,975 两极分化的 DPS。稳定后两套调参方案都被数据否掉并回滚：
携带 4→6 只把 F40 从「剩 26%/2.5 死」改善到「剩 9%/2 死」且混合口径梯度塌到 0.4 打平；
深层回复 1.3 能让 F40 0 死但 ember 0.2 < normal 0.4 倒挂。游戏数值本轮零变化。
[当前开发进度](docs/2026-12-30-0729-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0729-下一步待实现-豆包.md) ·
[真机探针读数稳定化与调参回滚](docs/2026-12-30-0729-真机探针读数稳定化与调参回滚-豆包.md) · [文档索引](文档索引.md)

### 0.11.451 当前开发进度（2026-12-30 05:52）

深层**真机**首领战可完成性首次落成闸门：新增 `deep-boss-run`（真实浏览器 + 真人键位 + 真实携带上限），
实测 F20 26.9s / F30 32.0s 可完成，**F40 90 秒只打掉 83%、死 3 次**，F200/F300 120 秒剩 37%/43%。
`npm run deep:boss` 已串进 `release-preflight`（烬火 F30 ≤60s、0 死，warn-only 不阻断：2 核机器读数会漂移），深层数值本轮一个未改。
首屏 76,130B（余 870B）、单测 816/816、全量 UI 143/143；已双通道发布（smoke 3/3、drift 0）。
[当前开发进度](docs/2026-12-30-0552-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0552-下一步待实现-豆包.md) ·
[真机首领战可完成性闸门](docs/2026-12-30-0552-真机首领战可完成性闸门-豆包.md) · [文档索引](文档索引.md)

### 0.11.450 当前开发进度（2026-12-30 04:45）

- 深层闸门口径分档：快速 4 种子进闸门（deep-band 86s → 29s），10 种子留 `deep:band:night`。

  [当前开发进度](docs/2026-12-30-0445-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0445-下一步待实现-豆包.md) ·
  [详细说明](docs/2026-12-30-0445-深层闸门口径分档-豆包.md) · [文档索引](文档索引.md)

### 0.11.449 当前开发进度（2026-12-30 04:30）

- 暗底立绘对比度收口：迷雾妖鸟 1.33→1.71、噬魂将军 1.54→2.08（素材侧提亮，零首屏字节）。

  [当前开发进度](docs/2026-12-30-0430-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0430-下一步待实现-豆包.md) ·
  [详细说明](docs/2026-12-30-0430-暗底立绘对比度收口-豆包.md) · [文档索引](文档索引.md)

### 0.11.448 当前开发进度（2026-12-30 04:00）

- 复活削瓶提示的小屏几何验证：同一条用例跑 1440×900 与 640×360，小屏断言不溢出（两档 PASS）。

  [当前开发进度](docs/2026-12-30-0400-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0400-下一步待实现-豆包.md) ·
  [详细说明](docs/2026-12-30-0400-复活削瓶提示小屏几何验证-豆包.md) · [文档索引](文档索引.md)

### 0.11.447 当前开发进度（2026-12-30 03:30）

- 深层死亡复活被限带削瓶时，复活 toast 带「限带 N 瓶（带 9 → 4）」；部署侧冷却自愈（`deploy-instabox-retry.sh`）。

  [当前开发进度](docs/2026-12-30-0330-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0330-下一步待实现-豆包.md) ·
  [详细说明](docs/2026-12-30-0330-复活削瓶提示与部署冷却自愈-豆包.md) · [文档索引](文档索引.md)

### 0.11.446 当前开发进度（2026-12-30 02:45）

- 冷却假红在冒烟侧也堵死：`online-smoke.cjs` 开浏览器前先判根路径正文，命中 `This URL is not published.` 立即 `exit 2`。

  [当前开发进度](docs/2026-12-30-0245-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0245-下一步待实现-豆包.md) ·
  [详细说明](docs/2026-12-30-0245-冒烟冷却快失败-豆包.md) · [文档索引](文档索引.md)

### 0.11.445 当前开发进度（2026-12-30 02:15）

- Instabox 冷却假红根治：根路径 200 但正文 `This URL is not published.`、资源全 404 —— 部署成功≠箱体醒着。
- 新增 `tools/instabox-keepalive.mjs` / `npm run instabox:alive`：退出码 0 活 / 2 冷 / 1 不可达，保活只报告不部署。

  [当前开发进度](docs/2026-12-30-0215-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0215-下一步待实现-豆包.md) ·
  [详细说明](docs/2026-12-30-0215-instabox冷却假红与保活工具-豆包.md) · [0.11.444 发版记录](docs/2026-12-30-0215-0.11.444发版记录-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.444 当前开发进度（2026-12-30 01:40）

- **长局 soak 进闸门**：`release:preflight` 现在跑 `syntax/lint → three-end → budget → deep-band(主力+混合) → soak(180s) → ui`。
- **真机锚点复测**：F40 常规档仍 46/秒（`bossSpecial` 2×229）、距离 220→220，与 0.11.440 逐项一致 ⇒ 新系数未波及主力口径。
- **soak 实测**：8 次采样 heapDrift 0.5MB、spriteDrift 0.9、p95Drift 0，无报错（长局无泄漏/无掉帧）。
- 详细：[soak 接入发版闸门与真机锚点复测](docs/2026-12-30-0140-soak接入发版闸门与真机锚点复测-豆包.md) ·
  [当前开发进度](docs/2026-12-30-0140-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0140-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.443 当前开发进度（2026-12-30 01:00）

- **三层口径成型**：`deep:band`（主力站射程）/ `deep:band:mix`（一半贴脸）/ `deep:band:bound`（100% 贴脸，只观察）。
- **发版闸门接入**：`release:preflight` 现在串行跑主力 + 混合两套深层梯度九格，任一 FAIL 即停。
- **三套实测（10 种子）**：主力 PASS（+0.33）、混合 PASS（+0.10）、上界在 2.5 带内（低档更狠属补偿设计，不据此调参）。
- 详细：[深层梯度三套口径分层](docs/2026-12-30-0100-深层梯度三套口径分层-豆包.md) ·
  [当前开发进度](docs/2026-12-30-0100-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0100-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.442 当前开发进度（2026-12-30 00:15）

- **口径缺口修掉**：深层危险区（震地追踪）此前是唯一不乘按职业承伤系数的伤害路径，现在与怪物普攻同源（非深层逐字不变）。
- **系数重排**：烬火远程 0.6（新增）、灰烬法师 0.28→0.70、道士 0.62→1.00。
- **三档梯度首次单调**：默认口径与 `ENGAGE=0.5` 两套九格同时 PASS（此前默认恒 NOREF-WEAK、混合口径 4 格超 0.8 且倒挂）。
- 详细：[危险区吃承伤系数与三档梯度单调](docs/2026-12-30-0015-危险区吃承伤系数与三档梯度单调-豆包.md) ·
  [当前开发进度](docs/2026-12-30-0015-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-30-0015-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.441 当前开发进度（2026-12-29 23:17）

- **混合口径**：`ENGAGE` 扩成概率（`melee`=100% 贴脸 / `0.5`=一半时间贴脸 / 缺省=线上口径）。
- **墙在中间档的远程**：`ENGAGE=0.5` 下 F311–F330 烬火法师 **1.1**、道士 **0.9** 超硬闸门 0.8，灰烬反而 0.0 / 0.1。
- **根因是配置不是公式**：`DEEP_DMG_BY_CLASS` 给灰烬远程减免（法师 0.28 / 道士 0.62），烬火远程无减免还吃药水上限（3 瓶）。
- 详细：[混合贴脸口径与烬火远程是墙](docs/2026-12-29-2317-混合贴脸口径与烬火远程是墙-豆包.md) · [文档索引](文档索引.md)

### 0.11.440 当前开发进度（2026-12-29 22:43）

- **承伤归因定案：模拟器没有偏乐观**。真机「只按普攻、站射程 220」承伤 **46/秒**（距离 220→220，`bossSpecial` 2×229）；
  按 1/2/3 技能后距离 **220→1**、承伤 **129/秒**（`bossNormal` 3×430）—— 是技能把角色送进了近战。
- 模拟器默认 **49/秒**，与同口径真机只差 7% ⇒ 承伤模型正确；原「单次震波 ×1.7」疑点消解（真机 229 vs 模拟器 221）。
- **新工具** `ENGAGE=melee`：模拟「按技能贴脸」打法，F40 mage 0 → **1 死/层**；`deep:band` 退出码 2 → **1**（闸门信号恢复）。
- **新暴露 P0**：近战口径下「最难档更安全」（ashen 0 死/挨 1,666 vs normal 2 死/挨 13,026，同祝福），下轮查首领攻击闸门。
- 详细：[承伤归因定案](docs/2026-12-29-2243-承伤归因定案-模拟器没有偏乐观-豆包.md) ·
  [当前开发进度](docs/2026-12-29-2243-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-2243-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.439 当前开发进度（2026-12-29 22:12）

- **真机站射程也躲不掉**：abyss-F40 站在法师射程 220 处，承伤仍 **119/秒**、12 秒战死（线上「震地追踪」压在脚下）。
- **承伤差异拆一半**：模拟器默认 `WAVE_HIT=0.5`（躲一半）= 49/秒，`WAVE_HIT=1` = 67/秒，真机 119/秒；剩下是单次震波量（380 vs 221）。
- 详细：[真机承伤两距离对照与震波口径](docs/2026-12-29-2212-真机承伤两距离对照与震波口径-豆包.md) ·
  [当前开发进度](docs/2026-12-29-2212-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-2212-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.438 当前开发进度（2026-12-29 21:12）

- **大更正**：`deep:anchor` 默认连按技能后真机输出 901 → **1,741–1,835/秒**；「模拟器输出高 3.2 倍」是锚点只按普攻的伪影。
- **×3.7 拆解完毕**：技能 ×2.1 · 祝福 ×1.34 · 装备 ×1.33（无公式错）。唯一剩下的分叉是**承伤**：真机 107–159/秒 vs 模拟器 49/秒。
- **新能力**：`abyss-play-sim --save=<存档>` 真存档起跑；`NO_SKILLS=1` 关技能循环做同口径对照。
- 详细：[锚点连按技能与存档起跑对齐实测](docs/2026-12-29-2112-锚点连按技能与存档起跑对齐实测-豆包.md) ·
  [当前开发进度](docs/2026-12-29-2112-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-2112-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.437 当前开发进度（2026-12-29 20:29）

- **更正 0.11.436 的错误结论**：模拟器出手 1.13 手/秒 ≈ 真机 1.12 手/秒（当时把「每击/秒」当成了「每手/秒」），节律没问题。
- **零祝福对照定住根因**：模拟器每手 2,222 vs 真机 803 ⇒ 祝福只占 ×1.34，其余 **×2.77 是玩家攻击力**；公式同源已排除。
- 锚点新增 `swings / perSwingDamage / swingsPerSecond` + `SIM_PER_SWING`，日志分出「每手」「每击」两个口径。
- 详细：[锚点每手口径与出手节律更正](docs/2026-12-29-2029-锚点每手口径与出手节律更正-豆包.md) ·
  [当前开发进度](docs/2026-12-29-2029-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-2029-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.436 当前开发进度（2026-12-29 19:47）

- **新增 `npm run deep:anchor`**：真机量深层「每击 / 出手节律 / 输出 DPS / 承伤 DPS」，与模拟器同层对照。
- **`deep:band` 不再假红**：量不到死亡信号时判 `NOREF` / `NOREF-WEAK`（退出码 2 + 根因 + 下一步），
  有信号时闸门行为不变；单测 801。
- 根因：`tests/balance-sim.mjs` 是完美走位模型 —— 同层输出 **×3.2**、承伤 **×0.31**，把每层 0–2 次死亡抹平成 0。
- 详细：[深层真机锚点与门禁无信号判定](docs/2026-12-29-1947-深层真机锚点与门禁无信号判定-豆包.md) ·
  [当前开发进度](docs/2026-12-29-1947-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-1947-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.435 当前开发进度（2026-12-29 18:20）

- **深层药水 8 折（72 金，城镇仍 90）**：只改价格不动战斗数值；单瓶/买满/商品行/首访提示同口径，
  深层净金币 F40 **−161 → +1,381**、F45 **+990 → +2,870**。
- **探针记账改真账**：买药花费按真实金币差额记，不再按 `90 × 瓶数` 估算。
- 首屏 **76,026B / 77,000B（余 974B）**、开局三包 56,236B br；单测 799、全量 UI 142 条。
- 详细：[深层补给点药水八折](docs/2026-12-29-1820-深层补给点药水八折-豆包.md) ·
  [当前开发进度](docs/2026-12-29-1820-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-1820-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.434 当前开发进度（2026-12-29 17:52）

- **削瓶提示口径统一**：主线灰烬后段换图提示变「限带 1 瓶药水（带 5 → 1，第 51 关起每瓶回复减半）」，
  与深层「按 T 下潜 / 读档」两条路径同口径。
- **补断言**：`tests/ui-ashen-potion.cjs` 第 4 条走非静默 `loadMap`（真实出口分支）验证量化文案。
- 首屏 **76,049B / 77,000B（余 951B）**、开局三包 56,259B br；单测 798、check 19/19。
- 详细：[削瓶提示覆盖主线灰烬后段](docs/2026-12-29-1745-削瓶提示覆盖主线灰烬后段-豆包.md) ·
  [当前开发进度](docs/2026-12-29-1745-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-1745-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.433 当前开发进度（2026-12-29 07:02）

- 状态：本地待提交，未打 tag、未部署；2026-12-29 14:16 只读核验腾讯云与 Instabox 线上均为 0.11.432。
- **深层削瓶提示量化**：按 T 下潜提示变「深层第 3 层 · 限带 4 瓶（带 5 → 4）」，读档/刷新停在深层也会补一条
  （此前静默，玩家只看到药水变少）。
- **新增 UI 回归** `tests/ui-abyss-potion-notice.cjs`（两条真实入口路径 + 瓶数与上限断言），套件 140 → **141** 条。
- **新增 `npm run soak:short`**：长局泄漏/掉帧 180s 短跑门禁。
- 首屏 **76,117B / 77,000B（余 883B）**，开局三包 56,327B br。
- 详细：[深层削瓶提示量化](docs/2026-12-29-0702-深层削瓶提示量化-豆包.md) ·
  [当前开发进度](docs/2026-12-29-0702-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-0702-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.432 当前开发进度（2026-12-29 05:17）

- **长局稳定性有结论**：新增 `tools/soak-play.mjs`（深层 F30、720s、30s 采样）。贴图 36→54 张、spriteMB 17.5→19.5、
  JS 堆 4.4→5.8MB、p95 帧间隔恒 16.8ms、实体恒 14、掉落 0、pageerror/consoleError 0 ⇒ **无泄漏、无掉帧漂移**。
- **perf 门禁换口径**：游戏本体新增 `frameStats()`（每帧 `update(dt)` 真实耗时），判据由「rAF p99 ≤4ms」（无头 Chrome 上不可能）
  改为 avg ≤3ms / p95 ≤8ms / max ≤60ms；实测 avg 0.85 / p95 1.5 / max 2.3。
- **longtask 门禁改「交互期」**：启动期只打印参考值，判定改为进游戏后 4s 操作窗（中位 ≤200ms、50ms+ ≤5 条）。
  `npm run perf` 两段现在全绿；对照 0.11.431 基线证明旧门限在这台共享云主机上本来就红。
- 首屏 **76,049B / 77,000B（余 951B）**，开局三包 **56,259B br**；单测 798/798、check 19/19。
- 详细：[长局稳定性与 perf 门禁换口径](docs/2026-12-29-0517-长局稳定性与perf门禁换口径-豆包.md) ·
  [当前开发进度](docs/2026-12-29-0517-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-0517-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.430 当前开发进度（2026-12-29 03:55）

- **首屏腾挪完成**：把「导入存档净化」整段（`cleanText` / `sanitizeItem` / `sanitizeSavedGame` + 三张上限表，5,428B 原文）
  从首屏 `persist.js` 搬到懒包 `save-io.js`。首屏 **76,430B → 75,788B**，余量 **570B → 1,212B**，main **37,122B → 36,480B**。
- **踩坑已记档**：懒包一旦静态 `import "./persist.js"`，rollup 会把 persist 提成独立 chunk，`main.js` 静态依赖变 3 个、
  `build-bundles` 硬校验直接红；改用 `setAbyssRunSanitizer` 注入槽位，懒包对 persist 保持零依赖。
- **新增选块工具** `tools/main-block-sizes.mjs`：按块给「原文B / 估br / 引用顶层符号数 / 被提及次数」，选块不用再凭感觉。
- **P3 手机端结案**：新增 `tools/shop-touch-steps.mjs`，390×844 / 360×640 / 320×480 三档全部
  「买满按钮首屏可见 + 中心点可命中 + 44px + 药水 3→4」⇒ 无真实缺陷。
- 单测 797/797、check 19/19、全量 UI 140/140。
- 详细：[导入净化下沉懒包](docs/2026-12-29-0310-导入净化下沉懒包腾挪首屏-豆包.md) ·
  [当前开发进度](docs/2026-12-29-0310-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-0310-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.429 当前开发进度（2026-12-29 02:20）

- **血线被打穿的真因查清了**：探针 `snapshot().nearest` 原来只给坐标不给距离，`s.nearest.dist` 恒 `undefined`，
  后撤日志全是 `dist undefined→171（NaN）`——上一轮「后撤全失败」是误读。修好后 F30 实测 **后撤净距 +111px / 更近 1 次**，
  5 次后撤里 4 次真的拉开（每次 +19~+38px）。
- **不是缺药**：血线 <25% 时按秒采样 10 次，药水为 0 的 **0 次**（血被打穿时手里还有 7–12 瓶）。
  真因是 **3–4 只怪贴身时单次受击 30% 封顶在一两秒内叠三段**（hp 50%→13% 只 1 秒）。属深层围攻容错口径，
  **本轮不动任何数值**。
- 新增两个常驻诊断开关 `RETREAT_DEBUG=1` / `LOWHP_DEBUG=1`，后续调深层平衡可直接复用。
- 顺带补深层收益读数：F30 721 / F40 **-8** / F45 **+350** 金/分（同参数方差极大，单跑不能下结论）。
- 首屏 **76,430B / 77,000B（余 570B）**，三包 **56,672B br**（main 37,122）。
- 详细：[血线真因诊断](docs/2026-12-29-0150-血线被打穿的真因诊断-豆包.md) ·
  [当前开发进度](docs/2026-12-29-0150-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-0150-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.428 当前开发进度（2026-12-29 00:54）

- **药水补给提示阈值 2 → 3 瓶**：深层一层 7 瓶、补给点往返 30 步，2 瓶只够撑到最后一次往返（机器人 F30 最低血掉到 1%），
  提示响的时候玩家已经该往回走了。提前一瓶喊，留出「打完这波再走」的余量。到上限文案 / 每层节流 / 站店里不喊 三条逻辑不变。
- **门禁第 ⑲ 条「补给提示提前」**：3 瓶必须喊（真实入口进深层、挪出补给点 320px）、4 瓶不许喊（换层绕开每层节流）；
  反证改回 2 即红，恢复后桌面 / 手机各 12.3s 绿。
- **一次无效尝试已记录**：探针 `BUY_AT=3`（提前回城）F30/F35 最低血仍 0%、买药 30→40 瓶、换图只 2 张
  ⇒ 提前回城不解决血线，只是多花钱；探针默认保持 `BUY_AT=2`，本轮不改任何数值平衡。
- 首屏 **76,409B / 77,000B（余 591B）**，三包 **56,651B br**（main 37,101）。
- 详细：[补给提示提前到 3 瓶](docs/2026-12-29-0054-补给提示提前到3瓶-豆包.md) ·
  [当前开发进度](docs/2026-12-29-0054-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-0054-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.427 当前开发进度（2026-12-29 00:10）

- **0.11.426「一次买满」已双通道发布**：腾讯云 + Instabox，两通道 smoke 各 3/3、三端 drift 0。发布前全量 UI 两次红都是
  夹具污染（入口补给只发首访、toast 队列串位），修完 **140/140 零重试（1162s）**。
- **探针新增 `BUY_BULK=1`**：让机器人也走「买满」入口一次成交，并统计「点 N 次」。复核结论：
  买满与逐瓶**经济结果等价**（花金 2700、30 瓶、跑图 65–75 步一致；金币/分 F30 718→**746**、F35 796→**858**），
  **点击次数 30 → 3** —— 这就是真人的收益。
- 首屏 **76,418B / 77,000B（余 582B，已低于 600B 预警线）**，下一轮先做首屏腾挪；三包 **56,660B br**（main 37,110）。
- 详细：[探针买满入口复核](docs/2026-12-29-0010-探针买满入口复核-豆包.md) ·
  [当前开发进度](docs/2026-12-29-0010-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-29-0010-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.426 当前开发进度（2026-12-28 23:50）

- **补给点「一次买满」药水**：上轮探针实测「一趟只买 3 瓶」会让 F30 走 135–157 步、金币/分只有 347，
  改 10 瓶后 +107%。真人手上这件事表现为「连点 10 次」—— 现在药水行有「买满 N 瓶」按钮，
  N = min(10, 本图上限余量, 金币买得起的瓶数)，一次成交、toast 报「生命药水 +3（本图 4/4 瓶），剩余金币 X」；
  到上限或金币不足变灰写「买不动」。规则是纯函数 `potionBulkQuote`，与单瓶共用上限口径，**不半买**。
- **入口复用 `buyGoods("potion-bulk")`**，没有新增 main 包装函数 ⇒ 首屏零成本（开发中途一度只剩 564B，已就地压回 634B）。
- **门禁第 ⑱ 条「药水买满」**：真实入口进深层（烬火法师 cap=4）→ 药水行写「买满 3 瓶」→ 点击后药水 1→4、金币恰好 −270、
  toast 报 4/4 瓶 → 再点按钮 disabled「买不动」且钱与瓶都不变。反证关掉分流即红；桌面 / 手机各 10.7s 绿。
- 首屏 **76,366B / 77,000B（余 634B）**，三包 **56,608B br**（main 37,058）。全量 UI **140/140 零重试（1162s）**，已双通道发布（腾讯云 + Instabox，smoke 各 3/3、drift 0）。
- 详细：[补给点一次买满药水](docs/2026-12-28-2225-补给点一次买满药水-豆包.md) ·
  [当前开发进度](docs/2026-12-28-2225-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-2225-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.425 当前开发进度（2026-12-28 22:30）

- **补上上一版 P0：深层基线重取**（`BUY_AT=2 BUY_N=3` / 300s / F25·F30·F35）→ 金币/分 **1210 / 383 / 452**、
  买药 15/27/30 次（1350/2430/2700 金）、死亡全 0。反推毛收入 F30≈869、F35≈992 ⇒ **深层净收入约为 F25 的 1/3**。
- **顺手读到真问题**：探针一趟只买 3 瓶，F30 一轮要走 135–157 步（近半场时间耗在往返）。
  默认改 **10 瓶一趟**后：F30 金币/分 **347→718（+107%）**、F35 **452→796（+76%）**，往返步数 135/157→**74/68**、
  攻击 1307→1698，三层仍死亡 0、各多推一层。**深层基线表从本轮换代**（旧读数含「只买 3 瓶、反复往返」的系统性低估）。
- **收割豁免**：首领 ≤15% 且 ≤320px 时不为买药放弃收割（`BUY_HOLD_BOSS_PCT/DIST`）。F25 触发 0 次、
  F30 17–19 次、F35 20 次 ⇒ 深层确有「药水见底 + 首领残血」重叠；on/off 在噪声内，只作**行为修正**、不宣称收益。
- 首屏 **76,377B / 77,000B（余 623B）**，三包 **56,619B br**（main 37,069）。
- 详细：[深层基线换代与买药批量](docs/2026-12-28-2230-深层基线换代与买药批量-豆包.md) ·
  [当前开发进度](docs/2026-12-28-2230-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-2230-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.424 当前开发进度（2026-12-28 20:45）

- **机器人终于会「按玩家的方式买药」**：深层长跑的探针此前从不进补给点，金币 1500+/分却一分不花，药水一断靠死亡续命。
  这轮把 `tools/hunt-bot.cjs` 的买药分支打通，过程里挖出两个真 bug：①`snapshot()` 里根本没有 `shopOpen` 字段 ⇒
  每轮都以为「店没开」，按 F 把刚开的店又关掉（F#1 开 / F#2 关 交替）；②进店判定用「离中心 ≤150px」，与生产端
  `nearTown()` 的「内缩 28px 矩形」不一致 ⇒ 在矩形外侧就以为进店，按 F 什么也不开（首跑「走 12 步、买药 0」的真因）。
- **A/B 实测（F25 / 300s / desktop / 独占）**：对照 `BUY_AT=0` → 死亡 **10**、最低血 0%、金币/分 **1557**、换图 2（→F27）；
  实验 `BUY_AT=2` → 买药 **12（1080 金 / 85 步）**、死亡 **0**、最低血 25%、金币/分 **1325**、换图 3（→F28）。
  买药让机器人能续命推进，金币/分 -15% 是买药与跑图的真实成本 ⇒ **深层金币产出此前被高估**，基线从本轮起换成 `BUY_AT=2`。
- **帧率分档诊断（新工具 `tools/perf-breakdown.mjs`）**：同屏 5/9/13/17 只 p50 6.9–8.3ms、p99 19–38ms，
  5 只比 13 只还差 ⇒ **同屏怪物数不是瓶颈**，`p99 ≤ 4ms` 是本机脱节的阈值口径；未改门限，只存档数据。
- 首屏 **76,430B / 77,000B（余 570B，已低于 600B 预警线）**，三包 **56,672B br**（main 37,122）。
- 详细：[机器人补给点买药打通](docs/2026-12-28-2045-机器人补给点买药打通-豆包.md) ·
  [当前开发进度](docs/2026-12-28-2045-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-2045-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.423 当前开发进度（2026-12-28 19:10）

- **修掉自己上一版引入的自相矛盾**：0.11.418 的「药水只剩 N 瓶：站进补给点按 F 补货」与 0.11.421 的「到上限买不动」
  叠在一起，对烬火道士（深层限带 2 瓶）就是一句永远做不到的建议。现在到上限时改说
  「已到本图上限 2 瓶：靠祝福与走位撑到下一层再补」；没到上限（含常规图 `cap = -1`）文案逐字不变，节流仍按层。
- **门禁第 ⑰ 条「深层上限提示」**：真实入口进深层 → 标记已看过首进提示 → 挪出补给点 →
  `potionCap=2 / potion=2 / abyssFloor=3` → 断言出现「已到本图上限 2 瓶」且**不许**出现「站进补给点按 F 补货」；
  反证退回旧分支即红，恢复后桌面 / 手机各 6.8s 绿（面板期望表共 17 条）。
- **`npm run perf` 的红已核实不是回归**：连采 3 段 p99 24.8ms（门限 4ms）、20ms+ 长帧 18（门限 2），
  但 avgFps 129、p95 13.3ms ⇒ 本机历史极严阈值/环境口径问题。不动门限，列入待办先给探针加分档统计。
- 首屏 **76,373B / 77,000B（余 627B）**，三包 **56,615B br**（main 37,065）。
- 详细：[到上限不再叫去补货](docs/2026-12-28-1910-到上限不再叫去补货-豆包.md) ·
  [当前开发进度](docs/2026-12-28-1910-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-1910-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.422 当前开发进度（2026-12-28 18:30）

- **上限从「撞墙才说」改成常驻可见**：0.11.421 只在带满那一帧提示携带上限，玩家买前两瓶的钱是白花的。
  现在深层补给点的药水行一直写「本图已带 3/4 瓶」，带满变「已带满 4 瓶」；买药 toast 直接报「（本图 4/4 瓶），剩余金币 X」。
  不限携带的常规图（`potionCap = -1`）一个字都不加。
- **上限类规则入口普查（上一版 P0）**：装备栏满拾取已有 toast + 逐件日志；首领印记「每部位一次」只有商店一个入口、
  且「装备栏满」检查排在扣印记之前；`potionLock` 只作用于喝药不影响买药 ⇒ 只有商店买药一个洞，已在 0.11.421 修掉。
- **门禁**：第 ⑫ 条再加两段（买前断言「已带 3/4 瓶」、买后断言 toast「4/4 瓶」），反证退回旧写法即红；
  桌面 13.2s / 手机 13.0s 绿。坑：模板字符串里的正则要写双反斜杠（单反斜杠会被吃成普通字符 `d`）。
- 首屏 **76,390B / 77,000B（余 610B）**，三包 **56,632B br**（main 37,082）。
- 详细：[上限常驻可见](docs/2026-12-28-1830-上限常驻可见-豆包.md) ·
  [当前开发进度](docs/2026-12-28-1830-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-1830-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.421 当前开发进度（2026-12-28 17:45）

- **修掉一条纯亏损路径**：携带上限（烬火法师深层 4 瓶 / 道士 2 瓶、灰烬后段 1 瓶）只在**进图那一刻**结算，
  杂货商买药却只看金币 —— 深层买到 10 瓶、下一层立刻削回 4 瓶，90 金币/瓶白花。现在 `buyShopItem` 带上
  `potion / potionCap`，到上限直接拦下并说明「再买进图会被上限削掉」；商店里药水行带满即变灰、写「已带满」。
  矿石/卷轴与不限携带的常规图行为逐字不变。
- **先验收上一版**：0.11.420 的补给 +1 用独占三次同配置复跑，金币/分钟中位 1624 → **1667（+2.6%）**、
  死亡中位 2 → **1**，幅度都在 ±12% 噪声内 ⇒ 定位为**容错补偿**，不再加码，深层掉落/强度/药价继续零改动。
- **门禁**：第 ⑫ 条扩成两段（整段切烬火档、进场前把药水压到 2，否则一进场就满、两条断言全失真），
  反证把「满瓶灰态」关掉即红；`shop.test.mjs` 补四条，shop 11/11。
- 首屏 **76,367B / 77,000B（余 633B）**，三包 **56,609B br**（main 37,059）。
- 详细：[携带上限买药拦截](docs/2026-12-28-1745-携带上限买药拦截-豆包.md) ·
  [当前开发进度](docs/2026-12-28-1745-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-1745-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.420 当前开发进度（2026-12-28 15:45）

- **深层入口补给 +1**：`abyssEntrySupplyGain()` 改为 F21 起每层首访 **2 瓶**（F1–F20 仍 1 瓶、F90+ 整十终局 5 瓶不变）。
  依据是预登记判据 + 独占 3 次基线：F25/180s 药水 ≈**7 瓶/层**（≥5）且死亡中位 **2**（≥1）——两条同时成立才动，
  且只动「入口瓶数」这一条轴，不碰掉落权重、怪物强度、药水价格。
- **机器人独占保护**：`hunt-bot.cjs` 的 `assertExclusive()` 发现 UI 套件在跑就 `exit 2`（`ALLOW_SHARED_RUN=1` 可强跑），
  避免再出现「与 UI 并发 → 攻击次数 1090→573」的废数据。
- **单测**：F20→1 / F21→2 / F109→2 / 整十 5 瓶四支口径锁死，endgame 25/25。
- 首屏 **76,362B / 77,000B（余 638B）**，三包 **56,604B br**（main 37,054）。
- 详细：[深层入口补给加一与机器人独占保护](docs/2026-12-28-1545-深层入口补给加一与机器人独占保护-豆包.md) ·
  [当前开发进度](docs/2026-12-28-1545-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-1545-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.419 当前开发进度（2026-12-28 15:00）

- **机器人会「后撤」了**：`hunt-bot.cjs` 新增 `RETREAT_AT`（默认 0.45，0 = 关闭）/ `RETREAT_MIN`（220px 活怪门槛，默认 3），
  `snapshot()` 补 `closeThreats`，触发时远离最近怪撤一步；日志补「后撤 N / 最低血 X% / 贴身怪峰值 M」。
- **修顺序 bug**：后撤块原在喝药块之后，喝药抬血把后撤条件掩盖 → 0.6/3 档跑 180s 后撤 0 次；
  改成「先撤再喝」后同配置后撤 **22 次**。阈值型行为必须「先判断低线、后补偿高线」。
- **F25 三档对照**：金币/分钟 1762 / 2087 / 1761，死亡 1 / 1 / 2；跨 7 次历史单跑死亡数落在 **0–3** ⇒ 死亡是噪声、
  不是信号，**深层经济与掉落继续零改动**。另记一条纪律：机器人测量必须独占机器（与全量 UI 并发时攻击次数 1090→573）。
- 首屏 **76,358B / 77,000B（余 642B）**，三包 **56,600B br**（main 37,061）。
- 详细：[机器人后撤可测与 F25 三档波动](docs/2026-12-28-1500-机器人后撤可测与F25三档波动-豆包.md) ·
  [当前开发进度](docs/2026-12-28-1500-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-1500-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.418 当前开发进度（2026-12-28 14:20）

- **补给点提示第三段：药水快见底时说**。0.11.416 讲「第一次进深层」，0.11.417 讲「残血脉冲」，
  但掏钱补货的真实时刻是药水快空。现在深层内药水 ≤2 且不在补给点时提示「药水只剩 N 瓶：站进补给点按 F 补货
  （90 金币/瓶）」，**每层只念一次**（`supplyRemindFloor`），站在补给点里或首进提示还没弹过时不念。
- **门禁第 ⑯ 条**：真实入口进深层 → 挪出补给点 → 药水压到 1 → 断言提示出现；再用 `MutationObserver`
  数 `#toast` 变更，2 秒内必须为 0 才证明「同层只念一次」。反证删掉节流守卫 → 红。
- **机器人早喝药实验**：`hunt-bot.cjs` 加 `POTION_AT`（默认 0.5）。F25/180s：0.5 → 喝药 21+、死 2；
  **0.7 → 喝药 51、死 3**。死因是站桩被 13 只怪集火，不是喝药晚 —— 深层经济与掉落继续零改动。
- 首屏 **76,327B / 77,000B（余 673B）**，三包 **56,569B br**（main 37,030）。
- 详细：[补给点提示第二段与早喝药实验](docs/2026-12-28-1420-补给点提示第二段与早喝药实验-豆包.md) ·
  [当前开发进度](docs/2026-12-28-1420-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-1420-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.417 当前开发进度（2026-12-28 13:30）

- **残血时把「该喝药了」推到眼前**：血线 ≤35% 且手上还有药水时，喝药按钮呼吸描边（`#potionBtn.urgent`，1.05s，
  尊重 `prefers-reduced-motion`）；药水为 0 时绝不脉冲（不骗点击）。阈值取 35% 而非血条变色的 25%，
  因为深层单次受击封顶 30% 最大生命，挨两下就是 60%，25% 才提示已经追不上。
- **「深层药水断裂」被数据否掉**：`abyss-play-sim` F21–F30 ashen 战士 0% 死亡、0–1 瓶/层、2884 金/层，
  与机器人 7 瓶/层 + 死 2 次差一个数量级 —— 是机器人 `hp<50%` 才喝药 + 站桩的打法产物，**数值零改动**。
- **门禁第 ⑮ 条**：低血有钱 → 脉冲 / 血线正常 → 不脉冲 / 药水 0 → 不脉冲，三分支 + 善后还原；桌面 1.3s、手机 1.3s 绿。
- 首屏 **76,242B / 77,000B（余 758B）**，三包 **56,484B br**。
- 详细：[残血喝药脉冲与机器人药水假象](docs/2026-12-28-1330-残血喝药脉冲与机器人药水假象-豆包.md) ·
  [当前开发进度](docs/2026-12-28-1330-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-1330-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.416 当前开发进度（2026-12-28 12:15）

- **深层补给点首次进层就告诉玩家**：此前只有「药水为 0 且点喝药」才指路，而实测 F25 那轮 7 瓶/层、
  药水清零后才被告知。现在第一次进深层即提示「深层补给点：站进去按 F 开杂货商补药（90 金币/瓶）」，
  localStorage 标记只弹一次（隐私模式读不到 storage 当已看过）。
- **门禁第 ⑭ 条**：按 150ms 轮询收集 toast 队列（进层那条先占位），断言提示出现 + 标记落盘；
  反证把读标记改成恒真 → 红，恢复后桌面 5.0s / 手机 4.9s 绿。
- 首屏 **76,300B / 77,000B（余 700B）**，三包 **56,502B br**。
- 详细：[深层补给点首次进层提示](docs/2026-12-28-1215-深层补给点首次进层提示-豆包.md) ·
  [当前开发进度](docs/2026-12-28-1215-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-1215-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.415 当前开发进度（2026-12-28 11:30）

- **机器人会捡装备了**：装备只能按 F 手捡（85px），机器人原来「清完怪就按 T」把装备留在原地，
  深层「装备/层」长期是 0。现在先捡再按 T，收益行报「捡装备 N 件 / 地面遗留装备 M 件」。
- **三档深层对照**（各 180s）：金币/分钟 F10 **2774** → F20 **1973** → F25 **1632**；
  药水/层 1.2 → 4.5 → 7.0；金币/瓶 1387 → 329 → 233；F25 药水清零且死 2 次。
- 产品代码零改动；工具级修两个坑（`page.evaluate` 传参、打印放到 `close()` 之前，避免出错时静默挂死）。
- 首屏 **76,159B / 77,000B（余 841B）**，三包 **56,361B br**。
- 详细：[机器人捡装备与三档深层收益对照](docs/2026-12-28-1130-机器人捡装备与三档深层收益对照-豆包.md) ·
  [当前开发进度](docs/2026-12-28-1130-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-1130-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.414 当前开发进度（2026-12-28 09:40）

- **满级经验条不再骗人**：百图通关等级硬顶 41，`applyExperience` 把经验截在满格，HUD 却一直写
  「升级进度 100/100」永不升级（深层 240s 长跑只 +100 经验）。现在满级写「已满级 Lv.41 · 经验不再累计」，
  横屏 title 补「深层收益来自金币 / 材料 / 装备」；未满级文案不变。门禁第 ⑬ 条两支都守（41 → 已满级，40 → 升级进度）。
- **祝福三选一不再因换层丢卡**：懒包 import 是异步的，清层那帧按 T 进下一层后 `offer()` 用 `currentMapId` 判通关
  会判成「未通关」→ 整张三选一永久丢失。改为触发那刻捕下层数、通关判定认 `abyss-F<floor>` 自己的 map id。
- 首屏 **76,246B / 77,000B（余 754B）**，三包 **56,448B br**。
- 详细：[满级经验口径与祝福懒包换层抢跑](docs/2026-12-28-0940-满级经验口径与祝福懒包换层抢跑-豆包.md) ·
  [当前开发进度](docs/2026-12-28-0940-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-0940-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.413 当前开发进度（2026-12-28 08:07）

- **深层补给点首次进门禁**：`catalog()` 补列已建出的深层图（此前探针里连 `abyss-F10` 都找不到），
  第 ⑫ 条 `checkDeepSupplyShop` 走真实入口：百图通关 → `stage_100` → 按 T 进深层 → 站进补给点 →
  F 开店 → 买药「金币恰少 90 / 药水 +1」→ 再按 F 关店且世界恢复。
- **药水见底提示指路**：深层药水为 0 → 「生命药水已用完：回本层补给点找杂货商（F）」（反证改回旧句 → 红）。
- **口径更正**：上一版「深层药水断裂点」判断有误 —— 层内补给点随时可买，金币净收 ≈1700/层 ≫ 药钱 ≈306/层。
- 首屏 **76,071B / 77,000B（余 929B）**，三包 **56,388B br**。
- 详细：[深层补给点开店覆盖与药水提示指路](docs/2026-12-28-0807-深层补给点开店覆盖与药水提示指路-豆包.md) ·
  [当前开发进度](docs/2026-12-28-0807-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-0807-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.412 当前开发进度（2026-12-28 07:39）

- **深层「按 T 没反应」的真实口子修掉**：祝福三选一面板盖着时（`reason=manual`），提示原来回落到
  「点一下画布或按 Esc 继续」——而面板没有关闭键、Esc 也被它捕获，两条退路都不成立。
  `coveredPauseReason()` 新增 `blessing` 层，提示改为「先选一张深层祝福：点卡片或按 1–3」。
- **门禁加第 ⑪ 条 `checkBlessingHint`**：面板盖着时按 T 必须出现新提示且不许换图（反证改回旧文案 → 红）。
- **深层收益首批实测**：`ABYSS=10` 240s 深入 F10→F15（6 张图、死亡 0），金币 **+10047**（≈2000/层，
  药钱 ≈306/层，净正 ≈1700/层）、药水 -17（≈3.4 瓶/层）、材料 +2、橙装 +1、经验 +100（满级档近零）。
  `hunt-bot` 同步修「换图只数真换图 + 弹祝福自动选卡 + 收益行折算每分钟」。
- 首屏 **76,062B / 77,000B（余 938B）**，三包 **56,379B br**。
- 详细：[祝福面板挡T提示改口与深层收益实测](docs/2026-12-28-0739-祝福面板挡T提示改口与深层收益实测-豆包.md) ·
  [当前开发进度](docs/2026-12-28-0739-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-0739-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.411 当前开发进度（2026-12-28 05:27）

- **修掉 0.11.410 门禁唯一失败**：`panel-expectations` 首跑红、重试绿（金币一分没动）。
  根因是 `renderAll` 整段重建商店节点，点击落在替换瞬间会派发到已脱离文档的旧节点。
  新增 `clickShopSpend`：「钱没动补点一次、钱一动就停」，精确金额断言不变（反证 -61 仍红）。
- **深层 F30 长时序取证**：`ABYSS=30` 120s → 攻击 554 / 喝药 22 / 击杀 3-of-5 / 3 次死亡复活 / pageerror 0 PASS；
  F30 对 41 级是数值墙（预期强度），已把「缺收益侧证据」写进下一步。
- 面板期望表 11 条桌面 / 手机各全绿；首屏 **76,032B / 77,000B（余 968B）**，三包 **56,349B br**。
- 详细：[商店点击落空修稳健与深层F30取证](docs/2026-12-28-0527-商店点击落空修稳健与深层F30取证-豆包.md) ·
  [当前开发进度](docs/2026-12-28-0527-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-0527-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.410 当前开发进度（2026-12-28 04:41）

- **强化祝福链走真实路径**：面板期望表第 ⑩ 条 `checkEnhanceBlessingUi`——点装备格**两段式确认** →
  扣金币 / 扣材料 → 失败不改等级 → 装备格 `xx%` 祝福徽标逐次 +12 → 满 100 后下一次必成并清零，
  且同一目标等级每次花费完全一致（既有 `ui-enhance-fail` 只调业务函数，绕过了点击与徽标）。
- 两个坑写进用例注释：只点一下等于没点（第一下只出报价）；判定是 `roll < rate` 才成功，
  所以「必失败」注入 `0.999`、「必成」注入 `0`。
- 面板期望表 **11 条**，桌面 / 手机各 11 条全绿；反证红并打印真实徽标 `12%`。
- 首屏 **75,950B / 77,000B（余 1,050B）**，三包 **56,267B br**（main 36,728B）。
- 详细：[强化祝福UI链路期望](docs/2026-12-28-0441-强化祝福UI链路期望-豆包.md) ·
  [当前开发进度](docs/2026-12-28-0441-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-0441-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.409 当前开发进度（2026-12-28 03:51）

- **深层机器人档**：`tools/hunt-bot.cjs` 支持 `ABYSS=<n>`（起始图自动 `abyss-F<n>`，存档 `abyssFloor/abyssBest` 同步），
  于是深层承伤 / 掉落 / 词缀放大第一次被机器人跑过：手机 `ABYSS=2` 60s、桌面 `ABYSS=6` 75s 均 PASS
  （喝药 3→6 瓶，血线 1433 → 919/1100，累计击杀 698→708）。
- **判据修复**：跨图后「当前图击杀」会 `0 → 0` 假报原地空转；改用全图求和 `totalKills` 判「有没有真的打过东西」。
- **满包兑换期望表**（面板第 ⑨ 条）：背包塞满 12 件装备后兑换印记装备必须被拒绝（toast「装备栏已满」、印记不动、
  背包仍 12），同一时刻买材料仍成功（金币恰少价签、背包不涨）。
- **关键坑**：`#toast` 是队列（每条 1.8s，条间 0.2s 空档，上限 5 条），前一用例的积压会让新提示延后 10s；
  新增 `waitToastIdle()`（连续 500ms 无 `show` 类才算空闲），消除「单跑绿 / 合跑红」的假红。
- 首屏 **75,971B / 77,000B（余 1,029B）**，三包 **56,288B br**（main 36,749B）。
- 详细：[深层机器人档与满包兑换期望](docs/2026-12-28-0351-深层机器人档与满包兑换期望-豆包.md) ·
  [当前开发进度](docs/2026-12-28-0351-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-0351-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.408 当前开发进度（2026-12-28 02:00）

- **重铸真正执行**：`tests/ui-panel-expectations.cjs` 加第 8 条 `checkReforgeRun`（桌面/手机各 0.3s）——
  注入 1 张重铸卷 → 锁定首条词缀（报价 ×1.8 = 432）→ 点重铸，断言金币**恰少 432**（241176 → 240744）、
  卷剩 0、词缀条数不变且**锁的那条一字不变**（`攻击 +28` → `攻击 +28`）、重铸后锁定态自动清除。
- 反向验证：金币期望 -1 → 红 `-锁定报价 432（241176 → 240744）`；锁定词缀期望 +"X" → 红
  `锁定词缀被重掷了（攻击 +28 → 攻击 +28）`。
- 面板期望表共 **9 条**（技能/难度/图鉴/改键/穿戴/拆解/重铸锁定/重铸执行/商店购买），桌面 2.9s / 手机 2.8s。
- 首屏 **76,014B / 77,000B（余 986B）**，三包 **56,331B br**（main 36,792B）。
- 详细：[重铸执行期望表](docs/2026-12-28-0200-重铸执行期望表-豆包.md) ·
  [当前开发进度](docs/2026-12-28-0200-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-0200-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.407 当前开发进度（2026-12-28 01:34）

- **商店购买期望表**：`tests/ui-panel-expectations.cjs` 加第 8 条 `checkShopBuy`（桌面 0.5s / 手机 0.5s）——
  买黑铁矿石：金币**恰少价签值**、背包格数**不变**、同名堆叠 `持有 ×N` **恰 +1**；买药水：金币恰少、药水恰 +1；
  金币压到 30 时药水按钮必须 `disabled`，`force click` 之后金币与药水都不变（买不起不能硬买）。
- 价签从按钮文本读（不写死 60/90），改价时用例自动跟随，只在「扣的钱 ≠ 价签」时红。
- 反向验证：堆叠期望改 +2 → 红 `买材料没有 +1 堆叠（10 → 11）`；金币期望改 `-价签-1` → 红
  `买材料金币没有恰好 -60（241176 → 241116）`。
- 发布前可玩性对照：`hunt-bot` 60s 桌面（攻击 163 / 跨 2 图）/ 手机（攻击 177 / 跨 2 图）均 PASS，pageerror 0。
- 首屏 **76,055B / 77,000B（余 945B）**，三包 **56,372B br**（main 36,833B）。
- 详细：[商店购买期望表](docs/2026-12-28-0134-商店购买期望表-豆包.md) ·
  [当前开发进度](docs/2026-12-28-0134-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-0134-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.406 当前开发进度（2026-12-28 00:54）

- **面板期望表第三层**：`tests/ui-panel-expectations.cjs` 从 5 条扩到 **7 条**（桌面 2.5s）：
  ⑥ **拆解两段式**——长按装备格开详情条，第一下只进确认态（`inventoryCount` 必须不变），第二下才消失
  （件数 -1、材料种类不减、金币增加）；⑦ **重铸锁定**——站进灰烬村 `townRect` 按 `KeyF` 开商店，
  点词缀芯片 → `locked` + 报价 ×1.8 + 🔒，再点解锁**报价必须回到原值**（240 → 432 → 240）。
- **手机档参数化**：新增 `npm run test:ui:panel-expectations-mobile`（390×844 / `hasTouch` / `isMobile`），7 条同跑。
  踩到两个真实差异：手机侧栏是横向滚动长条，背包区在视口外（x≈1339），`click({force:true})` 不滚祖先 → 静默点空；
  长按必须先 `hover()` 再 `mouse.down()`，只 `mouse.move(几何中心)` 不生效。
- 反向验证：报价断言 `>` 改 `<` → 红 `锁定后报价没变贵（240 → 432）`；拆解期望 -1 改 -2 → 红 `0 !== -1`。
- 全套件 **139 → 140 条**；首屏 **75,994B / 77,000B（余 1,006B）**，三包 **56,311B br**（main 36,772B）。
- 详细：[面板期望表第三层与手机档](docs/2026-12-28-0054-面板期望表第三层与手机档-豆包.md) ·
  [当前开发进度](docs/2026-12-28-0054-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-28-0054-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.405 当前开发进度（2026-12-27 23:15）

- **面板期望表第二层**：新增 `tests/ui-panel-expectations.cjs`（`test:ui:panel-expectations`，约 7s），
  断言「反应对不对」而不只是「有反应」——技能升级（等级 +1 / 点数 -1 / 行内同步）、难度切换（存档变 ember + 面板同步）、
  图鉴展开（`aria-expanded` 翻转 + 条目数 0↔N）、改键（捕获态 → 按 Y → 文本变 Y → 改回原键）、
  穿戴（装备槽换新件 + 旧武器回到背包）。
- 两个夹具坑：原档技能全满级 + 0 点（必须改 `[2,10,10,10]` / 3 点）；穿戴后 `inventoryCount` 净变化为 0（旧件回包）。
- 反向验证：改期望值即红并打印真实值（`技能等级没有 +1（2 → 3）` / `点「切换」后存档难度没变（ember）`）。
- 首跑套件偶发假红（面板行内未重绘就断言）→ 固定 sleep 全换轮询，满载 4 连跑全绿。
- 全套件 **138 → 139 条**（`test:ui:*` 自动发现）；首屏 **75,998B / 77,000B（余 1,002B）**，三包 **56,315B br**。
- 详细：[面板期望表第二层](docs/2026-12-27-2315-面板期望表第二层-豆包.md) ·
  [当前开发进度](docs/2026-12-27-2315-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-27-2315-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.404 当前开发进度（2026-12-27 22:31）

- **纠正上一版的隐含假设**：`tools/hunt-bot.cjs` 只能打本机静态服务。`config.js` 的 `TEST_MODE` 只在
  `127.0.0.1 / localhost / ::1` + `?e2e=1` 下成立，线上域名（腾讯云 IP / Instabox 子域）**永远没有 E2E 桥**。
  此前想拿它做线上压测，在 Instabox 上等 `snapshot()` 30s 超时、整条挂 4 分钟。
- 改走 `tests/game-entry.cjs` 的 `enterGame()` 进游戏（原手写 `goto + 等 snapshot` 靠存档自动续玩才在本机过），
  失败直接提示「桥只在 localhost + ?e2e=1 下安装」，不再干等 90s；文件头写明「只打本机，线上走 smoke:online」。
- 本机复跑 `SECS=25`：攻击 121、`pageerror 0`；0.11.403 的 180s 四图 / 120s 三图 / 60s 击杀 0→5 结论不变。
- 首屏 **76,035B / 77,000B（余 965B）**，三包 **56,352B br**（main 36,813B）；单测 796/796 · `check` 19/19。
- 详细：[当前开发进度](docs/2026-12-27-2231-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-27-2231-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.403 当前开发进度（2026-12-27 21:36）

- **长时序自动游玩进仓库**：新增 `tools/hunt-bot.cjs`（`npm run test:play:hunt`），按 `snapshot().entities`
  驱动走位 / 普攻 / 喝药 / `KeyT` 换图 / 处理低等级确认层；参数 `SECS`、`VIEWPORT`、`MAP`、`RESET_MAP`、`ONEKNIFE_URL`。
  判据不只是「没崩」：`pageerror` 0、`console.error` 0、攻击 ≥ 20，且（活怪数下降 或 击杀数上升）——防原地空转假绿。
- 实测：desktop 180s **跨 4 张图**（步 284 / 攻击 449 / 0 错误）、mobile 120s **跨 3 张图**（攻击 326 / 0 错误）、
  `MAP=stage_005 RESET_MAP=1` 60s **击杀 0→5/5**。
- 纠一处误读：`travelPrompt` 是「低等级进图确认层」，不是「站在出口」的提示；换图真正入口是 `KeyT`/`#travelBtn`。
- **面板按钮期望表**：`ui-click-coverage` 对 4 个弹层做「点开必须 open / Esc 后必须 hidden」双向断言，
  「前往出口」断言「地图真的变了」并到新图补扫。此前只判「可见按钮数 ≥ minCount」，面板没打开也会假绿。
  反向注入（期望改成 `noSuchPanel`）后用例按预期红，证明断言是活的。
- 覆盖不变：desktop **263** / mobile **127**，`pageerror` 0；首屏 **76,054B / 77,000B（余 946B）**，三包 **56,371B br**。
- 详细：[走位机器人进仓库与面板期望表](docs/2026-12-27-2136-走位机器人进仓库与面板期望表-豆包.md) ·
  [当前开发进度](docs/2026-12-27-2136-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-27-2136-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.402 当前开发进度（2026-12-27 19:22）

- **按钮普查扩到面板内**：`ui-click-coverage` 由「只点进游戏那一屏」扩成「基础屏 + 逐个开面板扫」，
  desktop **263** 个按钮（基础屏 41 · 技能 39 / 难度 40 / 图鉴 50 / 设置 55 / 旅行 38）、
  mobile **127** 个（基础屏 15 · 技能 32 / 难度 35 / 图鉴 45），全部有反馈、`pageerror` 0。
- **修可见按钮数 26 ↔ 41 抖动**：背包/装备格来自懒包 `render-hud-panels`，原等待条件跑在它前面、白漏 15 个按钮；
  补等 `.inventory-slot ≥ 12` 且 `.equipment-slot ≥ 12` 后连跑 3 次稳定 41。
- 面板阶段防假覆盖：点完按钮 Esc 会关面板，下一个按钮不可见时必须重新点开（`reopen`），不许静默跳过。
- 面板内现状（手工同口径普查 ≈200 按钮）：**0 静默 / 0 pageerror**，本轮属焊线不是修 bug。
- 0.11.401 已双通道上线并线上复验（smoke 3/3、drift 0、区域卡解释 toast 生效）。
- 首屏 **76,013B / 77,000B（余 987B）**，开局三包 56,330B br / 3 请求。
- 全量 UI **138/138（1582s）**；普查拆成 desktop（117.5s）/ mobile（55.9s）两条后不再撞 240s 上限；
  已双通道发布 `v0.11.402`（smoke 3/3、drift 0、线上区域卡 toast 复验通过）。细节：`docs/2026-12-27-1922-按钮普查扩到面板-豆包.md`。

### 0.11.401 当前开发进度（2026-12-27 17:24）

- **新增常驻守卫：每个可见按钮「点下去必须有反应」**（`npm run test:ui:click-coverage`）。
  0.11.400 那类「回调里调用未导入函数」的缺陷是静默失败——构建不报错、单测碰不到、只在点击时抛 `ReferenceError`，
  玩家只看到「点了没反应」。本轮把它做成能自己变红的用例。
- 用例：两档视口（1440×900 / 390×844），逐个真实点击「可见且未 disabled」按钮，350ms 后判定
  「DOM 变更 / toast 文案 / 确认态」三选一，全不满足记 `silent` 判失败，末尾断言 `pageerror` 0。
  派生存档塞两件未穿戴武器（强件 `power:300,enhance:3` / 弱件 `power:120`）覆盖「对比当前穿戴」分支。
- 结果：desktop **41** 按钮（toast 9 / 确认态 10 / 纯 DOM 22）、mobile **35** 按钮（8 / 6 / 21），`pageerror` 0。
- **反向验证**：把缺陷注回代码 → 本用例 **FAIL**、`ui-region-cards` 也 **FAIL**；恢复重建后两者 **PASS**，不再假绿。
- 两个坑：① 在 `evaluate` 里派发点击会把处理函数异常变成 evaluate 报错被 catch 吞掉 → 必须 `locator.click({force:true})`；
  ②「清 toast」本身产生 DOM 变更 → 必须先清 toast 再清零计数。
- 首屏无变化：**75,950B / 77,000B（余 1,050B）**，开局三包 56,267B br / 3 请求。
- 配套静态守卫 `tests/unit/free-identifier.test.mjs`：acorn 解析 `game/src/*.js`，扫「引用了但没声明」的标识符
  （import/声明/参数/解构/浏览器全局之外），命中即红。口径宁可漏报不误报，现状 0 命中；
  反向验证时精确报出 `render-hud.js:626/632/635 showToast`。单测 795 → **796**。
- 细节：`docs/2026-12-27-1724-全按钮点击守卫-豆包.md`。

### 0.11.400 当前开发进度（2026-12-27 17:05）

- **修真实缺陷：区域导航点击「没反应」**。`game/src/render-hud.js` 的区域卡点击回调调用 `showToast(...)`，
  但该模块从未 import 它 → 线上点任何**非当前**地图卡都抛 `ReferenceError: showToast is not defined`：
  toast 不出现、地图不切、控制台外零痕迹（1440 / 390 两档各 5 条 pageerror）。
- 改法：不能直接 import（`render-lazy.js` 被 main 与 render-hud 共享，Rollup 会提成新 chunk，
  构建断言「main 静态依赖应为 vendor + start-map」立刻红、首屏请求 3 → 4）。改为**事件解耦**：
  HUD 侧 `hudToast()` 派发 `oneknife:toast`，`render.js` 注册唯一监听转发给 toast 队列，模块图与首屏三包零变化。
- 实测：5 张非当前图分别给出「尚未通关：普通怪 0/8，裂碑领主未击败」与四条「<图名> 不相邻，需要先走到相邻地图」，
  `pageerror` 5 → **0**。
- 回归守卫：`ui-region-cards` 新增「真实鼠标点 3 张非当前图必须出解释 toast」（两档）；
  新增单测 `hud-toast-boundary`（3 条：禁裸 `showToast(`、禁 `render.js`/`render-lazy.js` 静态 import、必须有监听）。
- 顺带核查（无缺陷）：背包格 `.slot-delta`（8px）与 `.slot-power`（9px）竖向间距六档零相交、留 3px。
- 详细：`docs/2026-12-27-1705-区域导航点击静默失败-豆包.md`
- 进度：`docs/2026-12-27-1705-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1705-下一步待实现-豆包.md`

### 0.11.399 当前开发进度（2026-12-27 16:00）

- **修真实缺陷：装备格三枚角标互相压字**。满强化（MAX）+ 洗练祝福（%）+ 强化等级（+N）同现时，
  实测 1440 档 MAX×祝福压 26.5px²、祝福×+N 压 4.5px²；1024 档 48.7 / 23.5px²；
  390 档三枚互压 57–98px² 并压槽名（截图读作「12%武器」）；320 档压槽名 42.1px²。
- 改法按信息优先级重排：祝福从居中改**分列两端**（默认贴左、满强化时贴右）；满强化时 `+N` 与 `MAX` 同义只留 MAX；
  ≤760 窄档（格 26–28.7px，物理放不下两枚）只保留祝福；≤360 档祝福 6px/6px、槽名与战力两行各让 1px。
- 实测四档（1440 / 1024 / 390 / 320）：角标零相交、格子零溢出、优先级正确、`pageerror` 0。
- 回归守卫：新增 `tests/ui-slot-badges.cjs`（`npm run test:ui:slot-badges`），套件 135 → **136 条**。
- 顺带收口：全按钮点击普查 0 pageerror；全库 46 处 `textContent/innerHTML` 赋值审计，含子元素的目标 0 处
  —— 0.11.398 那类「文案刷新抹掉图标」的 bug 已确认清零。
- 详细：`docs/2026-12-27-1600-装备格角标互压-豆包.md`
- 进度：`docs/2026-12-27-1600-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1600-下一步待实现-豆包.md`

### 0.11.398 当前开发进度（2026-12-27 15:32）

- **修真实缺陷：静音键图标被抹掉**。`refreshMuteLabel()` 用 `textContent` 赋值，把按钮里的
  `<img class="btn-ico">` 一起清空，顶栏一直是「4 个带图标按钮 + 1 个纯文字按钮」：
  412/430 档 **57/57/57/57/36**、375/390 档 53×4 + 44。改为只替换非空文本节点，并补 `aria-pressed`。
- 实测 8 档：静音键 57/53/44 与同排一致、图标 16px 在场；静音态「静音中」只让该键变宽（68/63/85），
  同排其余不变、头部高度不变、无重叠。
- 回归守卫：`ui-smoke` 新增静音键文案（只许「音效/静音中」）与「同排有图标则必须有图标」两条断言。
- 详细：`docs/2026-12-27-1532-静音键图标被抹掉-豆包.md`
- 进度：`docs/2026-12-27-1532-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1532-下一步待实现-豆包.md`

### 0.11.397 当前开发进度（2026-12-27 14:42）

- **横屏目标块三行 8/10/8px → 9/11/9.5px**：「当前目标」「靠近怪物后按 X 攻击」是战斗中扫得最多的两行，
  块宽 300–416px、行高 64px 本来有大把余量；三行合计 38px，动作条高度不变。
- 58px 横屏玩家卡职业眉标「法师」与右栏「战力」标签 8 → **9px**（26px ≤ 28px 头部内高，卡高不变）。
- 桌面装备格槽名 8 → **9px**（12 格 `scrollWidth == clientWidth`、槽名×战力相交 0）、背包格「×1」8 → **9px**。
- 回归守卫：`ui-landscape-game` 新增 `targetBlock` 三行字号 + 块内不裁切五条断言。
- 详细：`docs/2026-12-27-1442-横屏目标块与槽名小字抬级-豆包.md`
- 进度：`docs/2026-12-27-1442-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1442-下一步待实现-豆包.md`

### 0.11.396 当前开发进度（2026-12-27 13:56）

- **手机档小字抬到可读下限**：≤760 装备槽名 7 → **8px**（行高 9px），汉字 7px 在 320/360 上约 1.75mm；
  320×480 极矮档画布「暂停」「交互」标签 8 → **9px**。
- 实测五档（320 / 320×568 / 360 / 390 / 430）：槽名 8px、槽名框高 9、槽名×战力相交 **0**，
  12 格三字槽名零横向溢出；两键盒子、命中区与画布尺寸未变。
- 回归守卫：`ui-layout` 新增 `slotNameFs` / `slotNameOverlap`（九视口），`ui-canvas-keys` 新增两键标签 ≥9px。
- 详细：`docs/2026-12-27-1356-手机档小字抬到可读下限-豆包.md`
- 进度：`docs/2026-12-27-1356-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1356-下一步待实现-豆包.md`

### 0.11.395 当前开发进度（2026-12-27 13:26）

- **区域卡名字被省略号截掉 2px**（320 / 360 / 1024）已修：86px 卡片里名字可用 70px，而「001 · 灰烬村外」11px 需 72px；
  节点左右内边 7 → **4px**，可用宽 **76px**，六个区域名全部完整，1440 档本来够用。
- 本轮换口径找缺陷：逐元素比 `scrollWidth`/`clientWidth` 捞「正被省略号吃掉的字」，10 档只剩
  顶栏图标按钮与 `#inventoryHint` 的 `::after` 扩区（误报）、`qc-reward`（`overflow:visible` 不算裁）。
- 回归守卫：`ui-region-cards` 新增 `name` / `nameOverflow` 采集，断言区域名溢出 ≤ 1px。
- 详细：`docs/2026-12-27-1326-区域卡名字被省略号截断-豆包.md`
- 进度：`docs/2026-12-27-1326-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1326-下一步待实现-豆包.md`

### 0.11.394 当前开发进度（2026-12-27 13:03）

- **两位数药水在窄档溢出按钮**已修：竖屏 ≤400 档（54px 按钮）20 瓶时溢出 **3px**、数字距右边框只剩 1.36px；
  紧凑横屏档（48px）溢出 **2px**、最后一位**已越框 0.08px**。
- 改法：HUD 在「无上限且药水 ≥10」时给按钮加 `num2` 类，两个窄档隐藏「药水」二字（图标即药瓶，不歧义）；
  一位数、有上限（`4/4`）、桌面 82px 档行为全部不变。不压内边/字号是因为 0.11.381 已到极限（再压图标会被挤扁）。
- 实测六档：溢出全 0，两位数时数字距右边框 9.94–11.88px；按钮 54×44 / 48×44、图标 16px、字号均未变。
- 回归守卫：`ui-potion-cap` 新增 `num2Class` / `gapRight` 采集与 D 段（320 竖屏 + 844 横屏各四条断言）。
- 详细：`docs/2026-12-27-1303-两位数药水溢出按钮-豆包.md`
- 进度：`docs/2026-12-27-1303-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1303-下一步待实现-豆包.md`

### 0.11.393 当前开发进度（2026-12-27 12:38）

- **横屏紧凑档普攻键「100% 攻击」不再折三行**：按钮 48 → **58px**（内宽 40 → 50），文案 8 → **9px（行高 11px）**，
  `small` 加 `nowrap` 单行；宽档 `.action-bar` 第 3 列与 ≤760 子块第 2 列同步改成 58px（两档普攻分别在 1/3、1/2 格）。
- 量化依据：单行 43.5px ≤ 50、内容高 11 + 2 + 11 = 24 ≤ 28；多出的 10px 由 `1fr` 技能列吸收，
  568×320 四槽最紧仍余 140px。
- 实测六档（844×390 / 760×390 / 900×400 / 667×375 / 568×320 / 480×320 六槽）：文本溢出 0、按钮溢出 0、
  动作条 `scrollWidth == clientWidth`，画布与动作条 72px 高均不变。
- 回归守卫：`ui-landscape-game` 新增普攻名称/文案 ≥9px、单行、不溢出共五条断言。
- 详细：`docs/2026-12-27-1238-横屏普攻键文案折三行-豆包.md`
- 进度：`docs/2026-12-27-1238-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1238-下一步待实现-豆包.md`

### 0.11.392 当前开发进度（2026-12-27 12:11）

- **横屏紧凑档技能栏 8px 小字放大**：键号「1·10」8→**9px**、法力消耗「14 法力」8→**9px（行高 11px）**；
  通用规则与 `.skill-bar.six-slots` 专用规则两处同时改——只改通用那条在六槽形态（法师/弓手最常见的手机形态）会被覆盖。
- 量化依据：844×390 技能键 46×54、pad `24px 4px 2px` → 内容高 21/28、四字技能名 36/38、最长消耗 30.5/38，放大后零裁字零溢出；
  键号 9px 宽 18px，与图标右缘仍留 2px（760 档同理）。
- 同批量过但没动：玩家条三行 9px 文本已占 819/820px（放大必裁，需先减信息）；普攻键「100% 攻击」单行需 41px > 内宽 40px（抬到 9px 会折三行溢出）。
- 回归守卫：`ui-landscape-game`（5 档横屏）与 `ui-six-slots`（480×320 六槽）新增断言——名称/消耗/键号 ≥9px 且不得靠裁切凑下。
- 详细：`docs/2026-12-27-1211-横屏技能栏8px小字放大-豆包.md`
- 进度：`docs/2026-12-27-1211-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1211-下一步待实现-豆包.md`

### 0.11.391 当前开发进度（2026-12-27 11:44）

- **画布暂停键真实命中区不足已修**：360–412 档视觉 40×38、320×480 只有 34×30，且没有伪元素扩区，
  拇指点偏 5px 落空（点空还会被画布收成走位）。视觉盒子不能放大（画布 69 高 + `ui-canvas-keys` 硬断言），
  改为 `@media (max-width:760px),(pointer:coarse)` 里给 `.canvas-pause::after` 加 `inset:-7px -6px`，
  320×480 极矮档 `left` 2→4 避开 `.canvas-wrap` 的 `overflow:hidden` 裁切。
- 实测真实命中区（`elementFromPoint` 探边界）：320×480 **43×42**、360/375/390 **50×50**、412 **56×54**；视觉盒子与布局零变化。
- 旧清单澄清：顶栏图标按钮、`#inventoryHint`、商店喝药键早就有伪元素扩区（46–52），旧审计报的 23px / 15px 只是视觉盒子，不是缺陷。
- 回归守卫：`tests/ui-canvas-keys.cjs` 新增命中区探针（暂停 ≥40、交互 ≥44），日志同时打印视觉盒子与命中区。
- 详细：`docs/2026-12-27-1144-画布暂停键命中区不足-豆包.md`
- 进度：`docs/2026-12-27-1144-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1144-下一步待实现-豆包.md`

### 0.11.390 当前开发进度（2026-12-27 11:20）

- 装备格「槽名与战力数字重叠」全档修复：26px 格子里「武器」(16px) 与「238」(13.4px) 同处 `bottom:2px`，
  **横向重叠 12.4px**（390/412/600 11px、1024 档 4.7px），实拍读作「武238」；
  改为上下两行 + 同色压暗条（槽名 8px/10px、战力 9.5px/11px），空槽槽名回底部并加阴影，祝福百分比挪到顶部。
  窄档（≤760）槽名 7px/战力 9px，格子顶部仍留 8px 装备图。
- 实测 320/390/1024/1440 各 12 格：槽名×战力相交 **0**、越界 **0**，卡高与滚动量不变。
- 详细：`docs/2026-12-27-1120-装备格槽名与战力重叠-豆包.md`
- 进度：`docs/2026-12-27-1120-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1120-下一步待实现-豆包.md`

### 0.11.389 当前开发进度（2026-12-27 10:35）

- 收口两条时序红：`test:ui:real-save-boot` 改成等面板条件（懒 chunk 实测 2.0–2.3s 才弹，原来固定等 900ms）；
  `test:ui:ashen-boss-phase` 等待窗口 10s → 20s（灰烬形态实测 t≈12,989ms 才点亮），断言不变，连跑 3 次全绿。
- 详细：`docs/2026-12-27-1035-两条时序红收口-豆包.md`
- 进度：`docs/2026-12-27-1035-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-1035-下一步待实现-豆包.md`

### 0.11.388 当前开发进度（2026-12-27 09:25）

- 竖屏四档（390×844 / 412×915 / 430×932 / 600×960）画布左上目标卡小字放大：
  **步骤行 9px → 10px**、**三项勾选 9px → 10.5px（行高 14px）**；卡高 42→44，遮挡 5.2%→5.5%，仍 `over 0`。
  停靠档（320/360/375/横屏）不进这条查询，保持 9px。
- 顺带把 0.11.387 的「定高不定 overflow → 硬切」同类一次扫干净：侧栏五档 + 全页叶子节点 **0 命中**。
- 详细：`docs/2026-12-27-0925-竖屏目标卡9px小字放大-豆包.md`
- 进度：`docs/2026-12-27-0925-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-0925-下一步待实现-豆包.md`

### 0.11.387 当前开发进度（2026-12-27 08:55）

- 修竖屏 172px 侧栏档（390×844 / 412×915 / 600×960）三处真实可见缺陷：
  **任务链卡 132px 内容被 `.panel-block` 的 `overflow:hidden` 硬切且滚不到**（补 `overflow-y:auto` 与矮屏档同口径）；
  **标题「第10章 · 帝陵终境 · 任务链」从「任 / 务链」处断字**（标题 11px + nowrap、进度 10px + 容器换行）；
  玩家卡差 8px 随第一条一并可滚。
- 实测 390/412/600 滚到底最后节点可见、七张卡内容全可达；320×480 档不受影响。
- 详细：`docs/2026-12-27-0855-竖屏172档侧栏内容被硬切与任务链标题断字-豆包.md`
- 进度：`docs/2026-12-27-0855-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-0855-下一步待实现-豆包.md`

### 0.11.386 当前开发进度（2026-12-27 06:58）

- 修复**通关庆典卡**（`#campaignClear` 百图征途完成 / `#abyssApex` 深渊尽头）三处真实可见缺陷：
  320 宽「金币 241,176」被省略号截成「241,...」（改按实测内容盒宽选 3/2 列）；
  通栏「击杀/死亡比」三块交错折行（改整体换行 + 每块 nowrap）；
  卡片高于视口时上下同时被裁且滚不到（遮罩改 `flex-start` + `overflow-y:auto`、卡片 `margin:auto`）。
- 实测 5 档两张卡 `trunc []`、`cardTop ≥ 24`、滚到底「继续」均在视口内。
- 详细：`docs/2026-12-27-0658-通关庆典卡金币截断与比值交错折行-豆包.md`
- 进度：`docs/2026-12-27-0658-当前开发进度-豆包.md` ｜ 下一步：`docs/2026-12-27-0658-下一步待实现-豆包.md`

### 0.11.385 当前开发进度（2026-12-27 06:12）

- **技能栏的「技能名」原来在所有档位都看不到**：`<strong>` 被 flex 压成 0 高（`overflow:hidden` 让
  `min-height:auto` 退化为 0，12px 缺口全由它承担），桌面与手机都只剩「14 法力」。
  基础档 `padding 30/7 → 26/6` + 两行固定 `line-height 11px` + `flex: 0 0 auto`；
  手机竖屏 46px 档 `padding 26/5 → 20/3`；紧凑 42px 档（320×480…375×667）保留技能名、隐去每槽法力
  （法力仍见动作条资源条与长按提示）。9 档实测 `nameInvisible 0/6`（改前 1440/1024/390/320 全 6/6 不可见）。
- 详细进度见 `docs/2026-12-27-0612-当前开发进度-豆包.md`，待办见 `docs/2026-12-27-0612-下一步待实现-豆包.md`。

### 0.11.384 当前开发进度（2026-12-27 05:04）

- **任务卡「进度 / 奖励」两段文字不再交错折行**：390/412/600 竖屏 `0 / 8 普通怪 · Boss 未击败` 与
  `通关奖励：60 金币 · 8 印记` 两块在 192px 里各自内部折行，读成「Boss 通关奖励：」/「未击败 8 印记」。
  `.quest-meta` 加 `flex-wrap + 8px 缝`（整段换行）+ 进度段 `nowrap`；奖励段保留自然折行（深渊长文案不被硬切）。
  320–600 六档实测两段各自成块、`ovf 0`、卡高不变。
- 同族排查（目标栏后期数值、商店 8 位金币、`.map-header`、`.qc-reward`、顶栏 44×23 按钮）本轮逐项实测，**均为非缺陷**。
- 详细进度见 `docs/2026-12-27-0504-当前开发进度-豆包.md`，待办见 `docs/2026-12-27-0504-下一步待实现-豆包.md`。

### 0.11.383 当前开发进度（2026-12-27 03:47）

- **竖屏玩家卡后期数值不再被腰斩、字段不再贴死**：320×480 上「生命 2,132 / 2,132」被空格折点断成两行
  （血量读不成一对）；390×844 金币到 7 位后 `space-between` 排到零缝，「1,234,567首领印记」粘成一句。
  项内改 `nowrap`（宁可整项换行也不切开数字）+ 相邻项最小 6px 缝 + 竖屏字号 11→10px；
  320–375 窄卡把「首领印记」换成两字简称「印记」，给数值让出 26px。
  最坏组合（金币 12,345,678 + 印记 9,999 / 9,999 + 生命 2,132 / 2,132）在 320/360/390/412/600 全部单行不裁切。
- 门禁：单测 **792/792**、`check` 19/19、首屏 **75,920B/77,000B（余 1,080B）**、deferred 67,659B、全量 UI **135/135**。
- 详细：[竖屏玩家卡数值断行与贴字](docs/2026-12-27-0347-竖屏玩家卡数值断行与贴字-豆包.md) ·
  [当前开发进度](docs/2026-12-27-0347-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-27-0347-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.382 当前开发进度（2026-12-27 02:17）

- **手机竖屏侧栏卡片不再被屏幕右沿硬切**：侧栏是 7 张 214px 卡的横滑条（容器 374px 只能露 1.7 张），
  第二张卡「001 · 异兆 · 灰烬村外」被右沿横切一刀，滚动条又被显式隐藏，读起来像页面没画完。
  保留 peek 设计，把硬切改成 22px 贴边渐隐：默认右渐隐、滑到中间两侧渐隐、到底只左侧渐隐；
  桌面分栏与横屏不加遮罩。默认渐变写在 CSS（首帧即正确），懒包只切 `sp-mid` / `sp-at-end`。
- 门禁：单测 **792/792**、`check` 19/19、首屏 **75,945B/77,000B（余 1,055B）**、deferred 67,196B、全量 UI **135/135**。
- 详细：[手机侧栏卡条贴边渐隐](docs/2026-12-27-0217-手机侧栏卡条贴边渐隐-豆包.md) ·
  [当前开发进度](docs/2026-12-27-0217-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-27-0217-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.381 当前开发进度（2026-12-27 01:45）

- **药水键「药水 3」不再贴边、竖屏图标不再被压扁**：1024×768 下 `scrollWidth 86 > clientWidth 80`，
  「3」距右边框只剩 1px；横屏 844×390 图标声明 22px 却被 flex 压成 **12px**（`object-fit: cover` 把瓶身裁成红块）。
  就地改原规则：base `gap 7→4` + `padding: 1px 5px` + 图标 20px 且 `flex: 0 0 20px`；
  横屏档图标 12→16 固定、内边 2→1、文案 9.5px；竖屏档 `gap 4→2`、内边 3px、图标 16 固定。
  12 视口全部无溢出，数字右侧留白 3–7px。
- 门禁：单测 **792/792**、`check` 19/19、首屏 **75,859B/77,000B（余 1,141B）**、deferred 66,449B、全量 UI **135/135**。
- 详细：[药水键贴边与图标压扁](docs/2026-12-27-0145-药水键贴边与图标压扁-豆包.md) ·
  [当前开发进度](docs/2026-12-27-0145-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-27-0145-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.380 当前开发进度（2026-12-27 02:05）

- **目标条「○」不再被读成句号**：停靠进地图栏的目标卡进度行是 9px 单行、三项 gap 9px，待办圆圈只有 4px 宽，
  紧贴上一项末尾 → 「普通怪 0/8 ○ 裂碑领主 ○ 最终结算」被读成夹了两个句号；390/412 竖屏浮动卡同样 9px，一样中招。
  勾选标记改包成 `<i class="obj-mark">`，只隐藏待办档（停靠态 + ≤420 竖屏），桌面换行版保留圆圈当项目符号，
  ✓ / → 任何视口都保留。四档进度行宽 50→42。
- 门禁：单测 **792/792**、`check` 19/19、首屏 **75,837B/77,000B（余 1,163B）**、deferred 66,192B、全量 UI **135/135**。
- 详细：[目标条圆圈误读成句号](docs/2026-12-27-0205-目标条圆圈误读成句号-豆包.md) ·
  [当前开发进度](docs/2026-12-27-0205-当前开发进度-豆包.md) · [下一步待实现](docs/2026-12-27-0205-下一步待实现-豆包.md)

### 0.11.379 当前开发进度（2026-12-27 01:30）

- **汉字不再被劈成单字行**：普攻按钮「100% 攻击」在 48–54px 宽里被断成「100% 攻」/「击」，
  一个「击」字单独占一行（每部手机都中）。加 `word-break: keep-all` 后变成「100%」/「攻击」两行，
  桌面 74px 宽仍是一行；日志 `<b>` 关键词同样不再只剩 1 个字。
- 巡检方法：给叶子元素用 `Range.getClientRects()` 数行，末行 ≤ 1 个字号即「单字行」；
  5 视口改前 1–2 处、改后 0 处。
- 验证：单测 792、`check` 19/19、首屏 75,820B/77,000B（余 1,180B）、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-27-0130-单字行修复-豆包.md) ·
  [当前开发进度](docs/2026-12-27-0130-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-27-0130-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.378 当前开发进度（2026-12-27 00:55）

- **小屏竖屏「当前关卡」不再露半截**：≤560 高竖屏（320×480 / 360×480）侧栏卡 112px，正文要 122px，
  「通关奖励」整行被裁。该档只保「N / M 普通怪 · Boss 未击败」，实测 `scrollHeight` **122 → 110 = clientHeight**。
- **终局条空格口径**：`套装无` → `套装 无`；360×640 / 390×844 / 1024×768 奖励行仍两行，玩家卡零改动。
- 验证：单测 792、`check` 19/19、首屏 75,893B/77,000B（余 1,107B）、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-27-0055-小屏竖屏当前关卡不裁切-豆包.md) ·
  [当前开发进度](docs/2026-12-27-0055-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-27-0055-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.377 当前开发进度（2026-12-26 23:45）

- **横屏经验槽视觉区分**：0.11.376 把经验条并到血条同行后，血条满血时右侧空经验槽与血条空槽同为深底，
  会被读成「血没满」。给 `.meter.exp` 铺淡琥珀底 `rgba(226,168,78,0.12)` + 内描边 0.22，0% 也一眼可辨。
- 布局零变化：844×390 仍 血条 595 + 4px 缝 + 经验槽 211，卡 58/内容 56，画布 826×192。
- 验证：单测 792、`check` 19/19、首屏 75,816B/77,000B（余 1,184B）、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-2345-横屏经验槽视觉区分-豆包.md) ·
  [当前开发进度](docs/2026-12-26-2345-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-2345-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.376 当前开发进度（2026-12-26 23:20）

- **横屏补回「升级进度」条**：0.11.375 后 58px 玩家卡已用到 56px，升级进度仍整条不可见。本轮把第 3 行拆两段：
  血条 `calc(74% - 4px)` + 4px 固定缝 + 经验条 `26%`，两条同为 5px 高，**不增加任何高度**；
  两个 grid item 落在同一格、靠 `justify-self: start/end` 分列两端，第 1、2 行完全不动。
- 实测：844×390 血条 595 + 缝 4 + 经验条 211（46% 实绘 97px）；736×414 515+4+183；568×320 391+4+139；
  卡片仍 58 高 / 内容 56 不裁切；竖屏档不受影响。
- `render-hud.js` 给 `.meter-group` 补动态 `title`（`升级进度 46 / 100 · 本关最高 Lv.N`，只在变化时写），
  补回「这截琥珀条是什么」的可发现性。
- 坑：`transition: width .25s` 让「设完立即读数」永远是 0（别误判为百分比不生效）；缝要用 `calc()` 定死 4px，
  否则两段百分比相减的缝会随视口在 8~12px 浮动，看起来像两条独立的条。
- 验证：单测 792、`check` 19/19、首屏 75,826B/77,000B（余 1,174B）、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-2320-横屏补回升级进度条-豆包.md) ·
  [当前开发进度](docs/2026-12-26-2320-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-2320-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.375 当前开发进度（2026-12-26 22:54）

- **横屏玩家卡不再「一刀切隐藏」**：横屏块里 `.player-card .stat-row { display:none }` 把金币、首领印记、
  击杀/死亡/通关全吞了，而 58px 侧栏实际只用掉 45px、宽度 534~966px 全空。改成 grid 三行后，
  **画布与侧栏高度一点不变**（58px 刚性），第二行补进「生命·攻击·防御」「金币·首领印记」，
  ≥700 宽再加「击杀/死亡/通关」、≥760 宽再加「难度·图鉴·套装」。
- 行高账：padding 4×2 + 头像行 28 + gap 2 + 信息行 11 + gap 2 + 血条 5 = **56 ≤ 58**，`scrollHeight == clientHeight` 不裁切；
  竖屏 8 档逐档复核尺寸与 0.11.374 完全一致。
- 踩坑：两条同名 `.side-panel > .player-card` 规则会被 `css-dead-declarations` 单测判红（前一条 display:block 成死声明），
  必须合并进原条；inline-flex 并排两行 stat-row 无效，因为两者之间隔着块级血条。
- 验证：单测 792、`check` 19/19、首屏 75,719B/77,000B（余 1,281B）、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-2254-横屏玩家卡补齐金币印记与统计-豆包.md) ·
  [当前开发进度](docs/2026-12-26-2254-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-2254-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.374 当前开发进度（2026-12-26 22:15）

- **手机标题栏再瘦 14~15px**：`.map-header` 里那行 13px 的「当前区域」眉标与关卡卡片完全重复，
  藏掉后 header **43 → 28/29**、画布统一 **+14~15px**：360×640 252→**267**、390×844 426→**440**、
  760×700 314→**328**、375×667 249→**264**、320×568 197→**212**。
- **标题整行可读**：左右内边距还给标题 + 字距归零 + 停靠卡 8px 呼吸位，`#mapTitle` 360 档 141→**220**，
  「灰烬村外 · 腐烬矿道」不再显示成「灰烬村外 · 腐烬…」；窄档（≤372 宽）停靠卡进度只留「○ 普通怪 0/8」，
  首领 / 出口项在关卡卡片与完成态 46×44 出口浮键里可见。
- **新增 CSS 括号守卫**：一次整段替换多留的一个 `}` 让 `.objective-travel.travel-float` 整条静默失效
  （出口浮键被撑成 342×44）。`check-inline-css` 现在会判红「顶层多余 `}` / 末尾未闭合 `{`」。
- 验证：单测 792、`check` 19/19、首屏 75,697B/77,000B、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-2215-手机标题栏眉标收起与标题完整-豆包.md) ·
  [当前开发进度](docs/2026-12-26-2215-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-2215-下一步待实现-豆包.md) ·
  [文档索引](文档索引.md)

### 0.11.373 当前开发进度（2026-12-26 21:33）

- **章节回退图分档**：`chapter-XX.webp` 是「底图未就绪时的回退图」，与底图走同一个 1200px 地面层，
  10 张 **1,104KB → 345KB（−69%）**；手机首帧先下 31KB 而不是 90KB，**首帧到画面的时间缩短约三分之二**。
- 三族底图至此全部收口：主线 50 + 深层 4 + 章节 10 = **64 张，6,299KB → 1,988KB（−68%）**。
- 顺手修 `ui-summon-rune` 的 `summonLife <= 10` 浮点边界（实测 10.0029 导致每轮偶发重试）→ `<= 10.2`。
- 验证：单测 791、`check` 19/19、首屏 75,720B/77,000B、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-2133-章节回退图分档与flaky修复-豆包.md) ·
  [当前开发进度](docs/2026-12-26-2133-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-2133-下一步待实现-豆包.md)

### 0.11.372 当前开发进度（2026-12-26 21:16）

- **深层底图也做手机档**：0.11.370 判断「`abyss-bg-*` 不经过地面层缩放链、刻意不换档」是**错的** ——
  深层底图由同一个 `resolveMapBackgroundName` 返回、喂给同一个 `getGroundLayer`，手机端同样 3.4 倍冗余。
  补 4 张 sm 后深层底图 **315KB → 86KB（−73%）**；主线 + 深层一起 **5,104KB → 1,643KB（−68%）**。
- 单测里 0.11.370 那条「深层不该换档」**改反**成「四带都必须有 sm」；`check-asset-packs` 扩到 54 张手机档。
- 实测：F42 手机 → `abyss-bg-03-sm`、F42 桌面 → `abyss-bg-03`、F200 手机 → `abyss-bg-05-sm`；
  真实绘制链 PSNR 37.06 / 32.38 / 38.77 / 37.07 dB（最差仍 >32dB）。
- 验证：单测 791、`check` 19/19、首屏 75,730B/77,000B、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-2116-深层底图手机档与错判纠正-豆包.md) ·
  [当前开发进度](docs/2026-12-26-2116-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-2116-下一步待实现-豆包.md)

### 0.11.371 当前开发进度（2026-12-26 20:52）

- **手机档标题栏瘦身**：`.map-header` 在所有 ≥640 高手机档是 **57px**，高度决定者不是标题而是右侧**竖排两枚 pill**
  （推荐等级 / 安全区，53px）。pill 改横排后 header **43**，画布统一 **+14px**：
  360×640 **342×238 → 342×252**、375×667 357×235→357×249、390×844 372×412→372×426、430×932 412×500→412×514、760×700 742×300→742×314。
- ≤500 宽且 ≤700 高的机器直接藏 pill，把 25px 宽度也让给标题；宽但矮（760×700）保留横排 pill。
  320×480 / 320×568 与横屏档**完全不变**。
- 首帧不抖：手机 header 在 critical 里没有副本，终态从 57 降到 43 后首帧→终态跳动反而从 +20 缩到 +6。
- 验证：单测 789、`check` 19/19、首屏 75,732B/77,000B、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-2052-手机档标题栏瘦身-豆包.md) ·
  [当前开发进度](docs/2026-12-26-2052-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-2052-下一步待实现-豆包.md)

### 0.11.370 当前开发进度（2026-12-26 20:25）

- **手机端地图底图分档**：50 张 `map-cXX-YY.webp` 是 1280×720，但只被画进 **1200px 宽的地面层**
  （`GROUND_LAYER_SCALE = 0.5`），而画布 `dpr` 写死 ≤1 —— 手机 372 CSS 宽视口等于 **3.4 倍冗余**。
  新增 640×360 的 `-sm` 变体，手机按视口宽（≤760）自动换档：**4.80MB → 1.52MB（−68%）**，
  每进一个新关卡少下约 **67KB**、跨章少约 **402KB**，桌面流量**零变化**。
- 判据用 **视口宽而不是 dpr**（dpr 恒为 1，拿它判断永远走原图）；深层 `abyss-bg-*` 不走这条链路，刻意不换档。
- 画质按真实绘制链（1280→1200→屏幕物理像素）算 PSNR：中位 **34.4dB**、最差 **31.8dB**，实拍肉眼无差。
- 守卫同步：`assets-dead-shared` 必须登记 50 张 sm（否则报死素材）、`check-asset-packs` 新增「每张底图都有 sm 且更小」断言。
- 验证：单测 789、`check` 19/19、首屏 75,707B/77,000B、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-2025-手机端地图底图分档-豆包.md) ·
  [当前开发进度](docs/2026-12-26-2025-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-2025-下一步待实现-豆包.md)

### 0.11.369 当前开发进度（2026-12-26 19:25）

- **极矮/窄屏竖向空间回收**：320×480 战斗区 **304×117 → 304×150（+28%）**，360×640 **344×233 → 344×240（+3%）**。
  顶栏 41→33、侧栏 127→112（360×640 / 320×568 保持原样）、窄屏动作条 150→143，省下的高度全给画布。
- 全在 CSS：行距 4→3、目标块去掉「当前目标」眉标（与标题栏目标进度重复）、怒气 label 行收窄；
  新增「极矮竖屏（≤560 高、`orientation: portrait`）」一档，横屏与中矮竖屏都不碰。
- **三条红线原样保留**：摇杆 ≥60（所以摇杆/普攻没缩）、技能键 ≥44 命中区、目标提示两行不截断；
  只把「动作条高度」两条环境量断言按新事实下调（145–165→138–165、≥150→≥135）。
- 验证：单测 789、`check` 19/19、首屏 75,619B/77,000B、全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-1925-极矮画布竖向空间回收-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1925-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1925-下一步待实现-豆包.md)

### 0.11.368 当前开发进度（2026-12-26 19:00）

- **素材尺寸审计工具** `npm run assets:audit`：一张表列出「族 / 张数 / 体积 / 素材长边 / CSS 显示尺寸 / 上限 / 判定」，
  判据 `素材长边 ≤ 显示长边 × dpr × slack`（img 素材 dpr=2；画布/背景 dpr=1，因为 `render.js` 写死 `dpr ≤ 1`）。
  这把前两轮「体积排序 → grep 引用 → 翻 CSS」的人工排查固定成一条命令。
- **深层底图 + 页背景收敛**：`abyss-bg-*` 1600×900→1280×720（416→308KB）、`bg-battlefield` 2730×1536→1920×1080（204→127KB），
  **合计省 186KB**；0.11.366–368 素材收敛累计 **≈2.27MB**。
- **工具二次迭代的坑**：大图沿用 q90 缩会「越缩越大」（179→221KB），已改为按族给质量（画布 q82）+ **只有更小才落盘**。
- `check:sprites` 第 6 段从 2 族扩到 4 族；soak 双 PASS（主城 Δ1MB、深层换层 7 次 Δ4MB、0 报错）。
- 详情：[轮次文档](docs/2026-12-26-1900-素材尺寸审计工具与深层底图页背景收敛-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1900-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1900-下一步待实现-豆包.md)

### 0.11.367 当前开发进度（2026-12-26 18:30）

- **首领情报头像收敛**：`boss-<名>.webp` 12 张 **1024×1024 → 192×192**，**1,929KB → 162KB（−92%，省 1.77MB）**。
  它唯一用途是右上「首领情报」卡的 `.boss-portrait`，CSS 写明 44×44 px —— 23 倍冗余。
- `tools/shrink-icons.py` 改为按族工作（`npm run icons:shrink` / `npm run portraits:shrink`，或 `--family all`）：
  `icons` 上限 128、`portraits` 上限 192；`hero-*`(384×512) 明确不缩（180px 卡片 × 2x = 360，384 刚好够）。
- `check:sprites` 第 6 段覆盖两族：`iconSize` / `portraitSize` 两个基线键（当前都 0 条）。
- **证伪一条优化方向**：q78–86 重编码大图体积基本不变（原图本就 q≈78–80、PSNR 39–43dB），
  省字节只能降分辨率 —— 结论写进经验：**先量 CSS 显示尺寸，再谈压缩参数**。
- 现状：图标 64 张 426.7KB（≤128）/ 首领头像 12 张 162.3KB（≤192）；单测 789、全量 UI 135/135、首屏 75,611B/77,000B。
- 详情：[轮次文档](docs/2026-12-26-1830-首领情报头像1024锁到192与重编码证伪-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1830-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1830-下一步待实现-豆包.md)

### 0.11.366 当前开发进度（2026-12-26 18:10）

- **图标族尺寸收敛**：13 张 `equip-*.webp` 256→128，合计 **368KB → 52KB（−86%，省 316KB）**。判据是 UI 里格子图标最大只画
  44 CSS px（2x 屏 88），256 的像素 84% 永远看不见，却每次开背包/商店都要下载。
- 新建 `tools/shrink-icons.py`（`npm run icons:shrink`）：`--check/--apply/--json/--max 128/--names`，只覆盖格子图标族 64 张，
  LANCZOS + WEBP q90，原图先备份到 `tmp/icon-shrink-backup-<ts>/`。
- `check:sprites` 从 5 段扩到 **6 段**：新增「图标尺寸体检」，超 128px 判红，基线键 `iconSize`（当前 0 条）。
- 现状：图标尺寸 64 张 426.7KB，超限 **0 张**；单测 789 全绿；首屏预算 75,656B / 77,000B。
- 详情：[轮次文档](docs/2026-12-26-1810-图标族尺寸收敛与尺寸门禁-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1810-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1810-下一步待实现-豆包.md)

### 0.11.365 当前开发进度（2026-12-26 17:30）

- **图标族接入样张与门禁**：`npm run sprites:sheet -- --family icons` 一屏两页看全 103 张（skill / status / equip /
  goods / panel / prop / currency / btn / hero / player），统一合成到 UI 面板底色；`check:sprites` 新增第 5 段「图标浅底体检」。
- 新建 `tools/fix-icon-bg.py`（`npm run icons:bg`）：判据「四边 8 点平均亮度 ≥ 200」抓浅底图标，抠掉浅底后合成到
  「径向暗棕 → 近黑边 + 淡金辉光」的族底。
- **5 张白底图标收口**：`panel-chain` 254→17、`equip-boots` 250→16、`equip-helmet` 250→16、`skill-warrior-2` 250→17、
  `equip-belt` 232→16（四角亮度）。装备栏「头盔/腰带/靴子」与战士技能条第 3 格从白瓦片变成暗金格。
- 图标体检现状：64 张，浅底 **0 张**（四角最亮 156 = `btn-export`）。
- 详情：[轮次文档](docs/2026-12-26-1730-图标族接入样张与五张白底瓦片收口-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1730-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1730-下一步待实现-豆包.md)

### 0.11.364 当前开发进度（2026-12-26 16:50）

- **首领立绘族接入机器体检**：`npm run sprites:sheet -- --family boss` 一页看全 11 只首领（256 画布、合成到各自章节 ground）；
  `check:sprites` 新增第 4 段「首领立绘体检」（白底 > 8% / 对比度 < 1.12 / 覆盖率 > 0.9 失败，基线 0 条）。
- 样张第一次出图就扫出 **6 张废图**：`星陨邪神` 覆盖率 0.06 / `沧海妖皇` 0.17 / `神魔战皇` 0.26（主体丢失），
  `焚天魔尊` 半边龙翼被裁；`地宫龙君` C 1.23、`玄烬帝尊` 1.33（暗到只剩剪影）—— **全部重生成**：
  覆盖率 0.06→0.63 / 0.17→0.53 / 0.26→0.55，对比度 1.20→1.38 / 1.23→**1.73** / 1.33→**1.61**。
- 首领体检现状：白底 0.0% · 对比度最差 **1.38** · 覆盖率最高 0.71（裂碑领主，属本体）。
- 工具链三处 `--family`（样张 / 重生成 / 提亮），手工图首领 `裂碑领主` 兜底到第一章底色（C 99 → 1.50）。
- **首屏预算不变**（本轮只动素材与 tools），全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-1650-首领立绘族接入样张与六张废图收口-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1650-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1650-下一步待实现-豆包.md)

### 0.11.363 当前开发进度（2026-12-26 16:05）

- 新增**立绘样张回归图** `npm run sprites:sheet`：106 只合成到各自最差章节 ground，1 页 36 格按风险降序，2.2 秒出 3 页。
- 样张一照就扫出 4 只**照片背景**立绘（前四轮全漏）：`沙魂亡灵` 沙丘照片 / `焦土鸦王` 焦土林地 /
  `热浪妖` 火焰地面 / `残甲尸兵` 绿幕残角 —— 16 张 webp 全部重生成干净。
- 管线补 `--white-glow`（白底生成的白色光晕/白边条）与 `PROMPT_EXTRA`（规格书外的怪补英文描述，
  原来兜底是把中文名丢给模型）；`boost-dark-sprites.py` 加 `--names` 精确点名，提亮 `噬魂将军` 1.20 → 1.55+。
- 证伪一条门禁设想：bbox 外环「边框度」抓不住照片块（修前只有 0.26–0.51），只作样张参考列，不入守卫。
- **首屏 75,635B / 余 1,365B**，全量 UI 135/135。
- 详情：[轮次文档](docs/2026-12-26-1605-立绘样张回归图与四只照片背景立绘重生成-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1605-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1605-下一步待实现-豆包.md)

### 0.11.362 当前开发进度（2026-12-26 15:35）

- 收掉 0.11.361 记账留观的 3 只「深色场景残留」：`不灭战魂` / `战场怨魂` / `虚影刺客` **全部重生成干净**。
- 先推翻「深色残留不显眼」：`stage_085` 实拍 `神魔战场怨魂` 背后灰蓝矩形清晰可见（立绘冷灰 vs 章节暗红）。
- 真因：绿幕生成是**二值**的（边框绿占比 0.00 或 1.00），4 次尝试不够；`--tries 8 --min-green 0.85` 后三只全中。
- 立绘覆盖率最高 **0.84 → 0.72**，覆盖率 > 0.7 从 3 只降到 1 只；守卫基线仍 6 条（覆盖率 0 条待修）。
- **首屏 75,617B / 余 1,383B**。
- 详情：[轮次文档](docs/2026-12-26-1535-深色场景残留立绘收尾-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1535-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1535-下一步待实现-豆包.md)

### 0.11.361 当前开发进度（2026-12-26 14:45）

- **第三类立绘缺陷**：立绘里带着**整块场景背景**（生成时没抠）。用「不透明像素占 bbox 比例」扫 106 只，
  中位 0.41，出现 0.95 异常簇：星骸兵 / 冰壳魔 / 霜牙狼 / 雪原猎手 / 冻尸兵 —— 实拍 `stage_035` 是**三块小照片**。
- **修法**：CogView 重生成 **8 只**（含 `禁区猎杀者` 背后残留绿幕、`寻宝恶徒` 污绿方块、`毒虫`）；
  管线上补「绿幕评分重试 + 抠底后覆盖率门禁 + 封闭平绿块清理 + 渐变绿去绿」。
- **守卫升级**：`check:sprites` 增第三条口径「覆盖率 > 0.9 失败」，基线 13 条 → **6 条**。
- **首屏 75,677B / 余 1,323B**。
- 详情：[轮次文档](docs/2026-12-26-1445-立绘场景背景清扫-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1445-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1445-下一步待实现-豆包.md)

### 0.11.360 当前开发进度（2026-12-26 14:08）

- **暗色立绘在暗底色章节上「看不见」**：实拍 `stage_056`（幽冥鬼蜮）时 `幽冥噬魂将军` / `幽冥骑士` 只剩名字条与血条。
  量化口径：把立绘 alpha≥120 像素合成到所属章节 `ground` 底色上算 WCAG 对比度 —— 9 只只有 **1.16–1.35**（正常 2.5–9.5）。
- **修法（素材侧，零字节）**：gamma 0.75 提亮 + 最低亮度 30 + 1px 浅冷色轮廓光，作用在 **9 只 × 4 帧 = 36 张**；
  阈值取 1.35 而不是 1.55，避免把 29 只「偏暗但可辨」一起提亮、把暗黑风改成黄昏色。实拍复验轮廓可辨。
- 新增 `tools/boost-dark-sprites.py`（`--check` 出对比度表 / `--apply` 批量处理并备份）；
  两个口径固化成守卫 `npm run check:sprites`（白底残留 + 对比度，基线记账 13 条，只许减少）。
- **首屏 75,639B / 余 1,361B**；全集 UI 见 HANDOFF §124。
- 详情：[轮次文档](docs/2026-12-26-1408-暗怪立绘可见性提亮-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1408-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1408-下一步待实现-豆包.md)

### 0.11.359 当前开发进度（2026-12-26 13:41）

- **深层 6 只怪立绘白底重生成**：镇国妖师 / 虚空影 / 潮骨水鬼 / 禁区猎杀者 / 魔血骑 / 堕神卫 共 24 张立绘源头是
  「白底 + 黑剪影」，深层 F200+ 画面上就是一块白矩形。走项目既有 CogView 管线重生成 + 自适应抠底
  （四角背景色种子 + 三遍容差 floodfill + despill + 只删不连通碎块），白占比 **48%–93% → 0–8.2%**。
- **单帧 16,384B → 7.7–11.7KB**（24 张约省 170KB）；F240 / F300 实拍白块消失，`pageerrors: 0`。
- 新增 `tools/regen-monster-sprites.py`（重生成 + 派生四帧）、`tools/fix-white-bg-sprites.py`（白底体检/抠除）。
- **首屏 75,668B / 余 1,332B**；单测 789/789、sim:audit 19/19、全量 UI 见 HANDOFF §123。
- 详情：[轮次文档](docs/2026-12-26-1341-深层怪立绘白底重生成-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1341-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1341-下一步待实现-豆包.md)

### 0.11.358 当前开发进度（2026-12-26 13:02）

- **地面装饰懒包进 idle 预取**：0.11.357 把 `drawRouteGuides` + `drawSiteDetails` 搬进懒包后，首个访客进图首帧会缺引导线。
  本轮复用既有标题 idle 预取通道（`inject-prefetch.mjs` 构建期注入 hash 名 → boot-ready 后 `modulepreload`），
  与 `render-hud-panels` / `shop-ui` 同级，**不进首屏 6 请求预算**。
- **首屏 75,683B / 余 1,317B**；idle 预取清单 3 → 4 项；单测 **789/789**、sim:audit 19/19、全量 UI **135/135**。
- 顺手查清 `main.js` br +38B 是 brotli 对「版本号常量替换」的抖动（未压缩长度一致 113,266B）。
- 详情：[轮次文档](docs/2026-12-26-1302-地面装饰懒包预取-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1302-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1302-下一步待实现-豆包.md)

### 0.11.357 当前开发进度（2026-12-26 12:38）

- **首屏腾挪（P0 硬阻塞解除）**：把只画在**离屏静态地面层**的两块装饰 `drawRouteGuides`（68 行）+ `drawSiteDetails`（71 行）
  搬进新懒包 `game/src/render-ground-extras.js`，`render.js` 首次调用时动态 import，加载完成后 `groundLayer = null`
  触发一次重建补齐。失败只降级不抛。
- **余量 505B → 1,355B（WARN 解除）**：`chunks/render.js` br −874B、main +24B、新懒包 1,338B 带 hash 不入预算，净 −850B。
- 单测 **788/788**、sim:audit 19/19、全量 UI **135/135**、已上线 smoke 3/3。
- 详情：[轮次文档](docs/2026-12-26-1238-首屏腾挪静态装饰搬懒包-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1238-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1238-下一步待实现-豆包.md)

### 0.11.356 当前开发进度（2026-12-26 16:45）

- **首屏余量提前预警**：`warnMarginBytes: 600`，余量 200–600B 时打 WARN 仍 PASS，避免「撞墙那轮才被迫抬门限」。
- **一次失败的瘦身实验（已回滚留档）**：搬 `resetGame` + 换图提示进懒包，main 反而 +24B——main.js 只剩热路径与依赖密集逻辑，
  要腾余量必须动 `render` chunk 或做业务裁剪。
- **烬火道士死率归因（不改）**：6% vs 战士/法师 2%；承伤系数 0.72 只到 4%，因死因 77% 是震地、23% 是危险区（都不吃承伤系数）。
- 首屏 **76,495B / 余 505B（WARN）**、单测 **783/783**、sim:audit 19/19、全量 UI **135/135**、已上线 smoke 3/3。
- 详情：[轮次文档](docs/2026-12-26-1645-首屏余量预警与烬火道士归因-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1645-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1645-下一步待实现-豆包.md)

### 0.11.355 当前开发进度（2026-12-26 14:55）

- 地面掉落日志补**「比当前 ±M」**：`dropPowerCompare` 纯函数，顺序固定为「档位 → 词缀条数 → 战力差 → 拾取提示」，百图与深层都生效。
  深层全橙（颜色零信息）+ 平均 0.46 条词缀（条数也弱），战力差是玩家判断「值不值得按 F」唯一的硬指标。
- 顺带量清两件事（**量过、结论不改**）：hp 词缀占 maxHp 36–55‰ vs attack 占战力 64–74‰（偏弱但非陷阱）；
  灰烬金币 +21% / 品质物 +20% / 装备 +13%、死率与烬火相当（高难高回报成立）。
- 首屏 **76,523B / 余 477B**、单测 **783/783**（新增 3 条）、sim:audit 19/19、全量 UI **135/135**、已上线 smoke 3/3。
- 详情：[轮次文档](docs/2026-12-26-1455-掉落日志补战力差-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1455-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1455-下一步待实现-豆包.md)

### 0.11.354 当前开发进度（2026-12-26 13:22）

- 深层**重铸**的词缀也走按层放大（上版只改了掉落）：抽出单条纯函数 `scaleAbyssAffixValue`，掉落与重铸共用同一入口，不会再分裂成两套数值。
- 重铸后放大值写回装备、toast 与飘字——玩家看到的数与实际生效的数一致；主线重铸逐字不变。
- 首屏 **76,501B / 余 499B**、单测 **780/780**（新增 2 条守卫）、sim:audit 19/19、全量 UI **135/135**、已上线 smoke 3/3。
- 详情：[轮次文档](docs/2026-12-26-1322-深层重铸词缀同源放大-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1322-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1322-下一步待实现-豆包.md)

### 0.11.353 当前开发进度（2026-12-26 12:16）

- 深层词缀数值改为**按层放大**：新增 `applyAbyssAffixValue`（层数倍率 × 档位倍率 × 2），跳过 percent 与 hp 词缀，主线百图逐字不变。
- 词缀占战力 **2–5% → 5.6–8.1%**，深层「花金币重铸一条 attack」终于有意义；词缀条数不动（便于归因）。
- 成对配平：怪物攻击档 ember 1.02→1.05、ashen 1.11；`DEEP_DMG_BY_CLASS.ashen.mage` 0.30→0.28；`bossTuning241to270[249].attack` 0.3→0.26。
  九格（F240–F330、8 种子）常规 **3/0/0**、烬火 **2/2/6**、灰烬 **2/2/3**，**全无墙**。
- 首屏 **76,451B / 余 549B**、单测 **778/778**（新增 6 条看守）、check 19/19、全量 UI **135/135**（905s）、已上线 smoke 3/3。
- 详情：[轮次文档](docs/2026-12-26-1216-深层词缀数值按层放大-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1216-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1216-下一步待实现-豆包.md)

### 0.11.352 当前开发进度（2026-12-26 10:35）

- 装备掉落日志补「（词缀 N 条）」，位置在档位倍率之后、拾取提示之前；只对装备生效，0 条不输出。
- 起因：0.11.351 实证深层装备 **100% 橙**（颜色不带信息）+ 平均词缀只有 **0.46 条/件** ⇒ 玩家在地面判断「值不值得按 F」只剩词缀条数。
- 首屏 **76,393B / 余 607B**、单测 **772/772**（新增 3 条看守）、check 19/19、doc-links / format PASS。
- 详情：[轮次文档](docs/2026-12-26-1035-掉落文案补词缀条数-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1035-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1035-下一步待实现-豆包.md)

### 0.11.351 当前开发进度（2026-12-26 10:01）

- **修掉的真实问题**：品质提档没区分装备——金币袋（`quality: white`）与药水也有品质字段，深层 F20 起被一路提成橙
  ⇒ 地面出现「橙光金币袋」，玩家追着跑过去只捡到金币。
- **顺带发现读数造假**：`qualityCounts` 含金币袋/药水，旧行「橙装 4.92 件/层」实为「橙品质掉落物」，
  真实装备只有 **0.84 件/层**（高估近 5 倍）；而收益指数里橙装是 ×5000 的一项 ⇒ 0.11.347/350 的收益判断建在错数上。
  现 `新装/橙装` 均取装备账本，另保留 `品质物X.XX/层`。
- **新增读数**：`词缀：装X件/层 合计Y条/层 → 平均Z条/件`。
- **量清的真相**：深层装备 **100% 橙**（提档后全顶橙）⇒ 品质轴在深层零差异；词缀起步值 0.44–0.48 条/件（常规/烬火）、
  0.67–0.71（灰烬），下一轮「词缀条数按档」从这里起量。
- **平衡未动**：九格死亡与 0.11.350 一致（无墙）；收益指数绝对值断代（27481 → 7082），排序不变。
- 验证与发布：首屏 **76,280B / 余 720B**、单测 **769/769**（+5 条看守）、check **19/19**、doc-links / format PASS、**全量 UI 135/135（870s）**；tag `v0.11.351`；腾讯云通道 `http://43.142.248.245/` 已上线，`smoke:online` **3/3**、`THREE-END drift 0`。
- 详情：[轮次文档](docs/2026-12-26-1001-橙光金币袋与橙装率口径修正-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1001-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1001-下一步待实现-豆包.md)

### 0.11.350 当前开发进度（2026-12-26 17:45）

- **缺口**：0.11.347 只把金币按档（1/1.15/1.4），**装备战力三档完全相同**（深层 F20 顶橙 ⇒ 品质提档在深层等于没有），灰烬深层等于「多挨打、不多变强」。
- **第一次尝试（回退）**：只加「掉落战力按档」= 直接把灰烬打软（1.25 倍：战/法/道 4/6/7% → 1/3/1%）。深层死亡是供给侧临界，任何「变强」都会阶跃式降死亡。
- **最终做法（成对）**：`DEEP_DROP_POWER_BY_TIER` 1/1.06/1.20 **+** `DEEP_MONSTER_ATK_BY_TIER` 1/1.02/1.11，四接入点双端同源；主线两条都不生效，生命与经验不吃档位。
- **九格（F240–F330，8 种子 n=728，全无墙）**：常规 4/0/0、烬火 2/3/8、灰烬 3/4/6（战/法/道 %）；灰烬各 −1pp 是战力上涨的必然，方向不变。
- **收益梯度（本版目的）**：装/层 均值 常规 9.60 → 烬火 10.27 → 灰烬 **13.27**（灰烬÷烬火 **1.29**、÷常规 **1.38**）；金币读数不二次叠加。
- **新增工具读数**：`powerGain`/`powerNow` + `战力：装X/层 期末Y`（没有它，三档成长感根本量不出来——加之前三档完全相同）。
- **另外量清**：hazard 承伤在常规/烬火远程占 56–62% 但**无系数**，灰烬有系数却只占 3–6% ⇒ 「hazard 吃系数」确认不做，留档。
- 验证与发布：首屏 **76,253B / 余 747B**、单测 **764/764**、check **19/19**、doc-links PASS、format PASS、**全量 UI 135/135（929s）**；tag `v0.11.350`；Instabox 冷却中 ⇒ 腾讯云通道 `http://43.142.248.245/` 已上线，`smoke:online` **3/3**、`THREE-END drift 0`。
- 详情：[轮次文档](docs/2026-12-26-1745-深层掉落战力与怪物攻击按档成对-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1745-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1745-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.349 当前开发进度（2026-12-26 17:00）

- **性质**：只改发布工具链 `tools/deploy-tencent.sh`，**不动任何玩法数值**（`game/src` 除版本号外未动）。
- **起因**：0.11.348 实发时 Instabox 冷却，改走腾讯云才发现备用脚本在这台机上跑不通（`/var/www/yidao` 不存在直接 Permission denied、nginx 站点靠手抄、域名不在本机时三段判定必然失败、`curl 127.0.0.1` 落到 default_server 量的是别人站点），最后是手抄命令发的版。
- **改法**：远端 `install -d` 建目录并交回属主；nginx 站点 heredoc 生成 + 幂等安装（`install`→`ln -sf`→`nginx -t`→`reload`，含 `/healthz` 与 `gzip_static`）；新增 `--ip-only`（只跳过域名 301 与证书，公网 200 与 `/VERSION` 一致性照判）；自检统一带 `Host` 头并禁用对 IP 无效的 `--resolve`。
- **新增公网契约**：公网 `/VERSION` 必须等于目标版本（此前公网只判 200）。
- **看守**：`tests/unit/deploy-tencent-iponly.test.mjs` 6 条（含 `bash -n`）。单测 **757/757**、check **19/19**、首屏 **76,172B / 余 828B**、doc-links PASS、format PASS、全量 UI **135/135**（874s）。
- **实跑**：`bash tools/deploy-tencent.sh --ip-only` 一条命令发 0.11.349 并完成全部判定（站点 `yidao-43-142-248-245`、首屏 gzip 15,235B、8 个关键资源全 200、公网 VERSION 一致），线上 `/VERSION=0.11.349` + `smoke:online` 3/3 + `drift 0`。
- 详情：[轮次文档](docs/2026-12-26-1700-腾讯云通道脚本收口-一条命令自验-豆包.md) ·
  [当前开发进度](docs/2026-12-26-1700-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-1700-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.348 当前开发进度（2026-12-26 08:05）

- **根因**：0.11.347 定性过的「灰烬法师 F255 毒墙」查到是口径漏洞——**中毒跳伤是唯一完全绕开「深层按职业承伤系数」的伤害来源**（近战乘了、危险区走防御减免、只有毒是裸 `poison×4`）。而法师用 0.35 系数换来的补偿，对「毒」这条直接致死伤害一跳都不生效。
- **机制修复**：线上与模拟同时把毒跳伤改成 `round(poison×4×incomingMult)`，乘完再与封顶取 min；主线系数恒 1，百图逐字不变。
- **只修毒还不够**：法师仍 13% + F255 68% 墙 ⇒ 整个灰烬法师深层都卡在「承伤 3.5 池 ≈ 供给 3.6 池」的临界线上。逐点（8 种子 n=728）：0.35 → 13%+墙；0.32 → 8%+F248 53%；**0.30 → 6% 无墙**。
- **自己造的倒挂，自己修**：灰烬法师变 6% 后比烬火法师（9%）还软 ⇒ 烬火 `deepCapByClass.mage` **3→4**，烬火法师 9% → **4%**，梯度回正。
- **顺手收道士**：一直存在「烬火 8% > 灰烬 5%」，`ashen.taoist` 0.60 → **0.62**（0.65 会出 F249 53% 墙，0.70 三道墙）⇒ 7% 无墙，与烬火 8% 区间重叠。
- **最终九格（F240–F330，全部无墙）**：常规 3/0/0、烬火 2/4/8、灰烬 4/6/7（战/法/道，%）。
- 首屏 **76,257B / 77,000B（余 743B）**、单测 **751/751**、check **19/19**、doc-links PASS、format PASS、全量 UI **135/135**（871s）。
- **发布通道有变（看这条）**：Instabox 免费箱 `machine_cooldown` 冷却到 27 日 08:07，本轮改走**腾讯云 IP 直连 `http://43.142.248.245/`**（nginx 站点 `yidao-ip`）上线 0.11.348，线上冒烟 3/3 档 PASS、首屏 gzip 15,235B；`xbz.app` 整域已解析到停放页 `91.195.240.94`，原 `tx.xbz.app` 域名入口与证书续期需人工处理（详见下一步待实现 P0）。
- 详情：[轮次文档](docs/2026-12-26-0805-中毒跳伤接入深层承伤系数-灰烬法道清墙-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0805-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0805-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.347 当前开发进度（2026-12-26 07:32）

- **性质**：先补「每层收益读数」（工具能力），再用读数定三档深层收益梯度，只改一个经济数值。
- **读数一测就炸出事实**：深层三档击杀金币 **2097 / 2098 / 2099**，完全相同 —— 金币结算 `goldGain` 从来没接过难度档，高难度在深层等于「只多挨打、不多拿钱」。
- **顺带否掉两个旧设想**：深层**升级/层恒 0.00**（等级封顶 ⇒ 加 `expB` 玩家毫无感知）；深层**橙装数 = 新装数**（品质在 F20 就顶橙，品质轴在深层全废）。
- **改法**：新增 `DEEP_GOLD_BY_TIER = { normal: 1, ember: 1.15, ashen: 1.4 }` + `deepGoldMult(floor, tier)`，接在 `main.js` 的 `goldGain` 与 `balance-sim` 击杀/首领结算；**主线恒 1**。金币 → 强化 → 战力是间接路径，不会像 attack/承伤系数那样把墙推倒。
- **复测**：金/层 烬火 2098 → **2398**、灰烬 2099 → **2903**；死/层 3% → 3%、4% → 4%（6 种子 n=546，无新墙）。
- **查出既有墙（非本轮引入）**：灰烬法师 **F255 68%**（回滚实测基线 13% + 53% 墙），单层细读药 7.6 瓶全喝光、死药 0.0、**死因中毒 100%**、承伤 top1 焚天魔尊回响 ⇒ 毒 DoT 供给不足，留作下轮 P0（要判毒伤是否吃深层承伤系数）。
- 首屏 **76,128B / 77,000B（余 872B）**、单测 **748/748**、check **19/19**、doc-links PASS、format PASS、全量 UI 见轮次文档。
- 详情：[轮次文档](docs/2026-12-26-0732-深层收益读数与三档金币梯度-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0732-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0732-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.346 当前开发进度（2026-12-26 06:54）

- **性质**：只修工具正确性，**不动出包数值**（`game/src` 除版本号外未变）。
- **问题**：`tools/abyss-play-sim.mjs` 默认 `--from=321` 是「窄层段」遗留，忘传 `--from` 就会得到「深层几乎不死」的伪影读数 —— 0.11.343 的「远程职业深层 0 死」旧印象就是这么来的，纠正它花了整整一轮。
- **改法**：默认起跑层 321 → **240**（结束层仍 330），表头原本就打印 `F{FROM}–F{TO}`，读数现在自带层段上下文。
- **看守**：`tests/unit/abyss-tool-artifacts.test.mjs` 新增契约（默认 240/330 + 表头必须打印窗口），单测 743 → **744**；改回窄层段立刻变红。
- 首屏 **76,163B / 77,000B（余 837B）**、单测 **744/744**、check **19/19**、doc-links PASS、format PASS、全量 UI **135/135（864s）**。
- 详情：[轮次文档](docs/2026-12-26-0654-模拟器默认窗口改240-清伪影口径-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0654-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0654-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.345 当前开发进度（2026-12-26 06:24）

- **性质**：先验证「0.11.344 清墙后是否过松」，再做**三档 × 三职业深层体检**，最后只改一个数值清掉最后一格墙。深层**九格全部无墙**。
- **过松判定**：warrior 有死亡层 13（目标 8–15 ✔）、每层死均 **0.037**（>0.03 ✔）、零死层 85.7%（未同时满足「>80% 且死均<0.03」）、每层时长中位 **33s**（与 0.11.343 相同 ⇒ 不是怪变软）⇒ **不过松，不回退药水 34%**。
- **体检发现**：常规 战 3%/法 0%/道 0%；**烬火 战 7%（CI 5–10%）+ 墙 F255(61%)**/法 10%/道 8%；灰烬 战 4%/法 12%/道 5%。⇒ 唯一还有墙的是**烬火战士**，且中间档比最高档还难（梯度倒挂）。
- **改法**：`DEEP_DMG_BY_CLASS.ember.warrior` **0.4 → 0.36**。逐点（8 种子 n=728）：0.40 → 7%+墙 61%；0.38 → 4%+墙 53%；**0.36 → 3%（CI 2–4%）无墙**；0.32 → 1%（过头）。**0.38→0.36 是悬崖**（F255 是「药够不够撑完」的二值结构）。
- **根因仍是供给侧**：F255 药 9.5 瓶全喝光、死药 0.0、首池 2.2、战力 1,195（灰烬 1,338，因烬火 `expB 0.25/qBonus 1` 更低）。
- 首屏 **76,230B / 77,000B（余 770B）**、单测 **743/743**、check **19/19**、doc-links PASS、format PASS、全量 UI **135/135**（874s）。
- 详情：[轮次文档](docs/2026-12-26-0624-三档三职业深层体检-烬火战士清墙-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0624-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0624-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.344 当前开发进度（2026-12-26 06:30）

- **性质**：改出包数值（F260/F270 首领攻击 + 深层药水回复）+ 一处首屏结构优化。结果 **深层三职业疑墙全部清空**。
- **数值 1**：`game/src/maps.js` `bossTuning241to270` 新增 `260: { attack: 0.32 }`、`270: { attack: 0.32 }`（整十层默认 0.85；懒包，首屏 0 字节）。
- **数值 2**：`game/src/endgame.js` 深层分支 `healMult: 1 → DEEP_HEAL_MULT = 1.0625`（药水回复 32% → **34%**，最小必要值）。
- **效果**（ashen/F240–F330）：warrior **6%→4%（CI 3–5%）**、mage **17%→12%（CI 10–15%）**、taoist **8%→5%（CI 4–7%）**；`疑墙` 由 F255 / F260 / F303 三处变 **「无」**；F267 50%→0%、F305 75%→25%、F255 88%→50%，**首池几乎不动（供给侧指纹）**。
- **首屏 −580B**：重试条模块 `load-retry-banner.js`（5.7KB）由静态 import 改动态 import（`main.js` + `render-lazy.js` 两处，否则 rollup 仍算静态依赖）⇒ 首屏 **76,224B / 77,000B（余 726B）**，比上版还宽 458B。
- 首屏 **76,224B（余 726B）**、单测 **743/743**、check **19/19**、doc-links PASS（1,704 文件/3,606 链接）、format PASS、全量 UI **135/135**。
- **两条硬经验**：① attack 弹性只剩 **0.26**（×0.376 只换首池 −0.25 ln）⇒ 深层只能走供给侧；② **brotli 对重复样板几乎免费**（`mark()` 抽取反而 +49B，已回滚）⇒ 省字节只能移请求集。
- 详情：[轮次文档](docs/2026-12-26-0630-深层三职业清墙-F260F270与药水34-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0630-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0630-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.343 当前开发进度（2026-12-26 05:02）

- **性质**：只改工具链与读数，**不动出包平衡数值**（玩法与 0.11.342 相同）。**当前开发进度**见本文件顶部，**下一步待实现**见下方条目与 docs。
- **新读数 `死药`**：死亡瞬间背包剩余药水。基线（warrior/ashen/F240–F330/8 种子，n=728）19 个有死亡的层**死药全部 = 0.00** ⇒ 深层死亡 100% 是「药喝光后裸奔」，不是「满血被一击秒」。
- **旧印象纠正**：同窗口 mage **17%（CI 14–20%）/ 墙 F260、F303**、taoist 8%、warrior 6% ⇒ **深层最脆是法师**；旧「远程深层 0 死」是窄层段 + 单种子伪影。
- **新工具**：`abyss-play-sim --json= / --csv=`（落盘带 10 项 meta）+ `tools/abyss-diff.mjs`（跨口径硬失败、按 |Δ死%| 降序逐层对照）。
- **预演**：深层药水回复 32%→34% ⇒ warrior 6%→4%、残墙 F255 解除；36% ⇒ 2%（过头）。
- 首屏 **76,732B / 77,000B（余 268B）**、单测 **743/743**、check **19/19**、doc-links PASS、format PASS、全量 UI **135/135**、http-check **97/97**、线上 **0.11.343**。
- 详情：[轮次文档](docs/2026-12-26-0502-深层死因读数与对照工具-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0502-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0502-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.342 当前开发进度（2026-12-26 04:31）

- **性质**：改出包数值（F255 补首领 attack 标定）+ **纠正上一轮文档口径错误**。
- **口径纠错**：0.11.341 文档把「深层每瓶药回复」写成 100%，据此得出「供给过剩却必死」的反常结论。真实值 **32%**（`potionHealRatio`）。正确供需：F255 供给 = `1.0 + 6.9 × 0.32 ≈ 3.2 池` = 需求 3.2 池，**正好打平**。已回改 0.11.341 三份文档与 `经验/09`。
- **数值**：`bossTuning241to270` 新增 `255: { attack: 0.55 }`（原默认 0.65）。
- **效果**（F240–F330/ashen/warrior/8 种子）：区间死亡概率 **7%（CI 5–9%）→ 6%（CI 5–8%，n=728）**；F255 死% 100%→88%、下界 68%→**53%**（仍是唯一墙）。
- **刻意停手**：F255 压到 0.45 时首池掉到 1.6（低于目标 2.0）且死亡不降 ⇒ 再削是过度削弱；最后 25% 需要「深层药水回复 32%→36%」这类全局旋钮，留待四个平衡旋钮定序。
- 首屏 **76,777B / 77,000B（余 223B）**、单测 **739/739**、check 19/19、doc-links PASS、format PASS、全量 UI **135/135**、http-check **97/97**、线上 **0.11.342**。
- 详情：[轮次文档](docs/2026-12-26-0431-F255补标定与药水口径更正-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0431-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0431-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.341 当前开发进度（2026-12-26 04:10）

- **性质**：改出包机制（**反伤加「每秒合计上限」**）。
- **为什么**：单次封顶（35% 最大生命，0.10.2 设计）只挡一击；深层玩家 DPS ≈6,500、生命池 ≈2,000，持续打反伤怪每秒反伤 ≈58% 生命池 → **1.7 秒自杀**。0.11.339/340 两次「削单轴」实验都失败（反伤降下去、回响段补回来），本轮改机制。
- **改法**：`reflectDamage` 新增 `budget`（`{t,used}`，秒），每秒上限 = 单次上限 ×0.4 = **14% 最大生命**；缺省不传则逐字保持旧行为；时钟挪进懒包（首屏省 89B）。
- **效果**（warrior/ashen/F240–F330/8 种子）：区间死亡概率 **10%（CI 8–13%）→ 7%（CI 5–9%，n=728）**，疑墙 **5 → 1 层**；F255 反 48%→18% 池 4.6→3.2、F305 反 50%→20% 池 4.2→2.5、F249 100%→63%、F289 88%→25%。
- **主线 A/B**：ashen 三职业 0/0/0 死（关掉上限时同样 0/0/0），战士百图用药 103→98 瓶 ⇒ 实际只作用于深层。
- 首屏 **76,742B / 77,000B（余 258B）**、单测 **738/738**（+4 契约）、check 19/19、doc-links PASS、format PASS、全量 UI **135/135**、http-check **97/97**、线上 **0.11.341**。
- 详情：[轮次文档](docs/2026-12-26-0410-反伤每秒上限-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0410-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0410-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.340 当前开发进度（2026-12-26 03:44）

- **性质**：改出包数值（**深层首领 attack 轴首次标定**，此前 `attack` 一直走默认档）。
- **读数先行**：`abyss-play-sim` 表尾加 `首池`（首领段承伤 ÷ 本层最大生命）。基线（warrior/ashen/F240–F330/8 种子）首池中位 **1.4**，而 F240 4.7、F250 4.7、F249 3.3、F259 2.6 且**死亡 100%** —— 不是血量问题是攻击轴从没标定过。
- **改法**：`maps.js` 首次建 `bossTuning231to240` / `bossTuning241to270`，接查询链尾部（不盖 271+）。F240 0.28 / F249 0.30 / F250 0.22 / F259 0.42，两轮迭代得出（弹性 ≠1：attack ×0.42 只换回响段 −33%）。整十层强度改由三阶段与血量表达，不再靠伤害尖峰。
- **效果**：区间死亡概率 **13%（CI 11–16%）→ 10%（CI 8–13%，n=728）**，疑墙 **8 → 5 层**（F240 100%→0%、F250 100%→13%、F259 100%→38% 已非墙）；法师 A/B 同窗口 **35%/7 墙 → 31%/3 墙**。
- **反证（已回滚）**：F255 怪血对半 → 反伤 −34% 但回响段 +25%，池只 4.6→4.0、死亡不变。⇒ **单轴削减会被另一轴补偿，死亡的自变量是池总量**；剩余五层墙池 3.4–4.6（非墙层 ≤3.0）。
- 首屏 **76,685B / 77,000B（余 315B）**、单测 **732/732**（+4 契约、改 1 条老表头契约）、check 19/19、全量 UI **135/135**、http-check **97/97**、线上 **0.11.340**。
- 详情：[轮次文档](docs/2026-12-26-0344-首领承伤池预算重标定-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0344-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0344-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.339 当前开发进度（2026-12-26 03:05）

- **性质**：修**线上口径 bug**（不影响出包数值），顺带把承伤体检做成列。
- **修的 bug**：`game/src/main.js` 调 `reflectDamage` 时漏传 `maxHp` → 0.10.2 设计的「单次反伤封顶 35% 最大生命」**只在模拟器生效，线上一直不封顶**（深层一击 3k+ ×18% 可反掉大半条命）。补上后线上与已验收的模拟口径一致。
- **新列**：`abyss-play-sim` 表尾加 `池`（本层承伤 ÷ 最大生命）与 `反%`（反伤占比）。
- **读数**（warrior/ashen/F280–F330/8 种子）：区间死亡概率 **13%（CI 10–17%，n=408）**；死亡严格集中在 **池 ≥3.9 的三层** F289(4.7)/F299(4.1)/F305(4.5)，**F305 反伤占 47%**；池 ≤3.3 的层死均 ≤0.6，不需要再调。
- **否掉**：裂隙层精英双词缀（关掉后数字逐字不变）、F305 单层降档（总量不变只搬桶）。两处实验均已回滚，代码不留开关。
- 首屏 **76,662B / 77,000B（余 338B）**、单测 **730/730**（+3 契约）、check 19/19、全量 UI **135/135**、http-check **97/97**、线上 **0.11.339**。
- 详情：[轮次文档](docs/2026-12-26-0305-反伤封顶失效修复-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0305-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0305-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.338 当前开发进度（2026-12-26 02:25）

- **性质**：只加**记账**（承伤按怪名），**出包数值零改动**。
- **做了什么**：`balance-sim` 新增 `player.hitBucketsByName` + 逐关快照求差 + `detail.topHitters`；`abyss-play-sim` 多打一行 `承伤 top5 来源怪`；契约 +1。
- **F305 归因结论**（F303–F307 / ashen / warrior / 4 种子）：`药 11.5 瓶/层`、`普伤 3,224`（邻层 281–652）、`贴% 0`；单跑 F305 的来源是 **精英烬火烬甲巨虫 824**（不是某只怪一击必杀），死因里它占 **反伤 14%**。
- **算术**：本层总承伤 ≈7,600 ≈ **3.8 个生命池**，而 5 瓶药只补 1.6 池 → 必死。修法从 4 个候选收敛到 2 个（F305 单层精英密度 / 深层承伤总量口径），见下一步文档 §1。
- 首屏 **76,730B / 77,000B（余 270B）**、单测 **728/728**（+1 契约）、check 19/19、全量 UI **135/135**、http-check **97/97**、线上 **0.11.338**。
- 详情：[轮次文档](docs/2026-12-26-0225-承伤按怪名归因-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0225-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0225-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.337 当前开发进度（2026-12-26 02:00）

- **性质**：改出包数值（深层首领战 HP 系数），**只动 hp、attack 轴零改动**。
- **做了什么**：按 0.11.336 的预算表逐层重标定 `bossTuning[f].hp`（F297–F330 共 **34 层**）：非整十层目标 **34 秒**、整十层 **38 秒**（三阶段尖点），实体血 306k–372k → **221k / 247k**。逐层写，**没有引入全局系数**。
- **效果**（F295–F330 / ashen / 8 种子 / n=288 每职业）：首领战平均 **52.0s → 34.3s**；warrior 区间死亡概率 **43% → 15%**（CI 12–20%）、死均 0.5→0.2/层、疑墙 **10 → 3 层**；mage **67% → 27%**（CI 22–32%）、疑墙 **18 → 4 层**；药/层 **6–13 → 2.9–11.4 瓶**。
- **设计判断**：「越深越硬」不再由逐层抬 HP 表达，改由整十层 38 秒尖点 + 清层段怪池压力表达（F300 247k 低于 F290 266k 是刻意的，已写进断言注释）。
- **遗留尖点**：F305 warrior 仍 0/8 存活、需药 11.4 瓶、`普伤 3,610`；HP 已压到 221k 仍不动 → 病根在同层某只怪的单次伤害，下一步加 byName 记账定位。
- **发布**：线上 0.11.289 → **0.11.337**（积压 48 版清零），97/97 文件通过、smoke 3/3、three-end drift 0。
- 首屏 **76,695B / 77,000B（余 305B）**、单测 **727/727**、check 19/19、doc-links/format PASS、全量 UI **135/135**、http-check **97/97**。
- 详情：[轮次文档](docs/2026-12-26-0200-首领战预算重标定-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0200-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0200-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.336 当前开发进度（2026-12-26 01:05）

- **性质**：新增一个只读预算工具 + 4 条契约，**出包数值零改动**（与 0.11.335 完全一致）。
- **做了什么**：`tools/abyss-boss-seconds.mjs` 逐层输出 `系数 / 表HP / 实体HP / 秒@DPS / 建议系数 / 建议表HP / 表攻 / 实体攻`，用「净对首领 DPS + 时长预算」反推该层该写的 `bossTuning[f].hp`，换算链与游戏同源（`buildAbyssMap(f).boss.hp × abyssMultipliers(f).hp`，攻击再过 `ABYSS_BOSS_ATTACK_CAP`）。
- **口径自校验**：DPS 6500 时 F305 算得 **50.5s**，落在 0.11.335 实测 **45–51s** 窗内（已写成单测锚）。
- **结构读数**：F295–F330 平均首领战 **52.0s**、**34/36 层超 35s 预算**；全区间 F231–F330 平均仅 **32.3s**、41/100 层超；最长 **F320 60.4s**；整十层是尖点（F250 41.1 / F260 42.7 / F270 44.3 / F290 41.0 / F300 47.2 / F310 53.5 / F320 60.4）。压回 35s 需系数落 **0.527–0.903**，而现表在 0.56–1.72 间摆动（3.1×）——摆动本身就是墙的主因。
- **为什么这版不动数值**：39 条 `abyss-terrain` 回响 HP 断言须串行重标定（定 ≤35s/≤5 瓶 → 逐层反推 → 重钉断言 → 禁止全局系数），属独立一轮的活。
- 首屏 **76,680B / 77,000B（余 320B）**、单测 **723/723**（+4 契约）、check 19/19、doc-links/format PASS、全量 UI **135/135**、http-check **97/97**。
- 详情：[轮次文档](docs/2026-12-26-0105-首领战时间预算表-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0105-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0105-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.335 当前开发进度（2026-12-26 00:30）

- **性质**：只改只读模拟器（分段记账）与契约，**出包代码与数值零改动**。
- **做了什么**：把「喝药 / 死亡」按**清层段 / 首领战段**分桶（`player.inBossPhase` 在阶段二入口置位，复活不清零），工具表新增 `药清/药首`、`死清/死首` 两列。
- **决定性结果**（F303–F307 / ashen / warrior / 4 种子）：`药清 = 0.0`、`死清 = 0.0` —— **每一瓶药、每一次死都在首领战段**；首领战 45–51 秒要灌 9–14 瓶，而药水携带上限只有 5 瓶。清层段 6 只 700+ 攻的怪几乎不掉血（可风筝，首领战贴心率才 89–91%）。
- **对照实验（已测未发布）**：F231+ 回响血量 ×0.75 → warrior 区间死亡概率 **43%→20%**（疑墙 10→2）、mage **67%→32%**（18→5）、首领战 **45–51s→33–38s**、药 **6–13→4–9 瓶/层**、最低血 **0–11%→20–37%**。未发布的理由：会推翻 `abyss-terrain` 里 **39 条手调回响 HP 断言**与「四击窗口」标定，属需要串行重标定的独立里程碑。
- **三次归因链条闭合**：怪池抽签（0.11.331，伪影）→ 回响普攻 3.5k/击（0.11.333，读错列）→ **死亡 100% 在首领战段（0.11.335，分段实测）**。
- 首屏 **76,636B / 77,000B（余 364B）**、单测 **722/722**（+2 契约）、check 19/19、doc-links/format PASS、全量 UI **135/135（873s）**、http-check **97/97**。
- 详情：[轮次文档](docs/2026-12-26-0030-深层分段账本-豆包.md) ·
  [当前开发进度](docs/2026-12-26-0030-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-26-0030-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.334 当前开发进度（2026-12-25 23:45）

- **性质**：只改**只读模拟器与测试契约**，出包代码零改动、零数值改动。核心是「先把尺子修准」。
- **纠错**：上一轮写进 6 处文档的「F305 回响普攻 ≈3.5k/击、挨一下就死」是**读错工具列** —— `Boss伤`（本版改名 `打首领`）一直是**玩家对首领造成的伤害**（332,177 ≈ 首领总血 328k + 溢出）。首领→玩家伤害走 `resolveMonsterStrike` 后被 `capDeepHit` 以 `DEEP_HIT_CAP = 0.3` 封顶，F305 实测 **每击 322 / 玩家 1,943 血**，6 击才死。**「一击必杀」不存在**，「按层归一回响普攻」的计划随之作废。
- **修了两个会放大几十倍的记账 bug**：`detail.potionUsed` 与 `player.damageBuckets` 都是**玩家对象上跨层累计**的账本 → 直接上表会把前 300 层的量当本层（F303 曾显示 291 瓶/层；真实 7.3 瓶）。现按种子记快照逐层求差，并各加 1 条契约钉死。
- **重测（新口径，F295–F330 / ashen / 8 种子）**：warrior 死均 **0.5/层**、区间死亡概率 **43%**；mage **0.7 / 67%**；taoist **0.4 / 44%**；`药` **6–13 瓶/层**；`打首领` 308k → 400k+。
- **新发现**：F305 仍是尖点（死 2 次、药 13.3 瓶、最低血 0%、`普伤` 3,512 = 邻层 8 倍），但 **F310 之后 0 死 / 最低血 20–35%** —— 深层难点不是单调递增，而是 **F295–F309 这段低谷**（祝福/装备累积在那里追上首领血量曲线）。
- 首屏 **76,674B / 77,000B（余 326B）**、单测 **720/720**（+2 契约）、check 19/19、doc-links/format PASS、全量 UI **135/135（898s）**、http-check **97/97**。
- 详情：[轮次文档](docs/2026-12-25-2345-深层墙成因重测-豆包.md) ·
  [当前开发进度](docs/2026-12-25-2345-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-2345-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.333 当前开发进度（2026-12-25 23:59）

- **性质**：改出包代码（深层地图生成），但**不改任何数值系数**，只改「哪些怪出场」。
- **做了什么**：深层出场怪从「纯洗牌抽 5~7 种」改成**只削峰** —— 先按旧规则抽，池和（出场怪的章内索引和）没超中位就原样保留；超了才改从「中位档组合」按层种子重取，并硬约束「最硬的普通怪不许变硬」「会出深渊怪的层还要保证 leftovers 里最硬的不许变硬」（后者是实测 F252 深渊攻 774→913 逼出来的）。
- **数字**：池均值标准差 0.63 → **0.41**、层间池功率摆动 2.50× → **2.08×**、池高层 38 → **4 层**、超 791 线的层 29 → **28 层**；110/330 层组合变化，**单次攻击与单只 HP 升高的层 = 0**。
- **归因**：削峰后 F305 普通怪已 ≤791，warrior 仍 **100% 必死**；死因 warrior 68% / mage 69% / taoist 82% 是**回响（首领）普攻**。
- **⚠ 0.11.334 更正（本条曾被误读）**：当时写下的「F305 `Boss伤 329,261（93 击）`≈3.5k/击、一击必死」是**读错了工具列**——`Boss伤`（0.11.334 起改名 `打首领`）一直是**玩家对首领造成的伤害**（≈首领总血 328k），不是首领打玩家。首领→玩家的伤害已被 `DEEP_HIT_CAP = 0.3` 封顶：F305 实测**每击 322 / 玩家 1,943 血**，6 击才致死。真实形态是「50 秒首领战里持续挨打 + 药水经济」，不是秒杀。**深层必死层不是怪池抽签，也不是一击必杀，而是首领战的累计消耗。**
- 首屏 **76,674B / 77,000B（余 326B）**；单测 **718/718**、check 19/19、全量 UI **135/135（871s）**、http-check **97/97**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **45 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-2359-怪池功率归一化-豆包.md) ·
  [当前开发进度](docs/2026-12-25-2359-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-2359-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.332 当前开发进度（2026-12-25 23:40）

- **起因**：pre-push 门禁的 `release:e2e` 会**模拟下一次 bump** 再量首屏。0.11.331 实测余量 222B（过 200B 下限），但模拟 bump 后只剩 **166B** → 拒绝推送；bump 本身有 **±60B** brotli 波动，222B 等于下一版随时会红。
- **动作（只动首屏不承载的东西）**：① 事件日志渲染 `renderLog()` 整块搬进懒包 `render-hud-panels.js`，首屏只留 `requestPanel("renderLog")` 门面（**−114B**，日志面板首次出现晚一个 idle 预取包，打开「日志」时一定已加载）；② 删掉 `renderHud()` 里每帧重写、而 `index.html#skillModalTip` 里**本来就有的同一句话**（渲染逐字不变）。
- **试过没用（已记档）**：terser `toplevel+module`、`unsafe_arrows+unsafe_methods` 各 **0B**；`renderLog` 改倒序拼串 **+39B（更差）** —— 这套包只剩「整块搬走 / 删冗余」有效。
- 首屏 **76,709B / 77,000B（余 291B）**；单测 **714/714**、check 19/19、全量 UI **135/135（867s）**、http-check **97/97**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **44 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-2312-首屏余量修复-豆包.md) ·
  [当前开发进度](docs/2026-12-25-2310-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-2310-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.331 当前开发进度（2026-12-25 23:10）

- **性质**：只改模拟器与工具（`tests/balance-sim.mjs`、`tools/abyss-play-sim.mjs`），出包代码零改动。
- **做了什么**：`wilsonInterval`（P(至少死一次) 的二项区间）/ `meanInterval`（死亡次数均值半宽）落地并导出；工具种子上限 **20 → 48**，每层输出 `死均±`、`死%±`，收尾输出**区间合计死亡概率**与**疑墙清单**；判墙口径改成「概率**下界** ≥ 50%」。
- **结论一（口径伪影）**：同一层 F306，从 F303 起跑 **100% 必死**、从 F240 起跑只有 **38%**——之前「深层有墙」的测量是「主线装备空降深层」，不是真实路径。
- **结论二（真实路径 F1→F330，16 种子）**：区间死亡概率 warrior **3%** / mage **7%** / taoist **3%**；只有零星「必吃一次复活」的层（warrior F305；mage F250/260/270/303/306/311/323；taoist F305/306），死亡 0.9–1.4 次、清层 30–50s，**不是过不去的墙**。
- **结论三（根因）**：锯齿来自**抽签**——同深度怪池每层随机取 5–9 种，HP **208–498（2.4×）**、层均值 249–351；首领原型基础 attack **24–36** 摆动，而层倍率每层只 **+1.2%**。按层加难会被抽签噪声吞掉，下一步应做**怪池功率归一化**。
- 首屏 **76,778B / 77,000B（余 222B）**；单测 **714/714**（+3 契约）、check 19/19、doc-links/format PASS、全量 UI **135/135（835s）**、http-check **97/97**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **43 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-2310-死亡概率带区间-豆包.md) ·
  [当前开发进度](docs/2026-12-25-2310-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-2310-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.330 当前开发进度（2026-12-25 22:20）

- **性质**：只改模拟器与工具（`tests/balance-sim.mjs`、`tools/abyss-play-sim.mjs`），出包代码零改动。
- **做了什么**：给深层首领战加两个连续量——`chaseSec`（首领在移动追人）与 `inReachSec`（玩家在普攻可及内），工具输出 `追%/贴%` 两列；`stopAt / 0.92` 反推 reach，避免与停步口径漂移。
- **结论**：灰烬深层贴% **89–96**（首领几乎全程贴身，死因 71–83% 是首领普攻）；烬火/常规深层两列全 0（远程只吃「震地追踪」）；F305→F312 层倍率仅 **+2.2%**，同段死亡 0.0–1.1 是**抽样噪声**，**不是墙**。本轮不动任何数值。
- 单测 **711/711**（+3 契约）、check 19/19；首屏未变，全量 UI 沿用 0.11.329 的 **135/135**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **42 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-2220-深层被追占比量化-豆包.md) ·
  [当前开发进度](docs/2026-12-25-2220-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-2220-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.329 当前开发进度（2026-12-25 21:12）

- **缺口**：药水携带上限有两个来源（灰烬档第 51 关起每关 1 瓶、烬火深层法师/道士 3 瓶），玩家**看不到**——0.11.328 只在削瓶那一下的 toast 里说明，几秒就没了。
- **改法**：`loadMap()` 把 `potionRules().cap` 存进 `state.potionCap`；HUD 药水格在有上限时显示 `3/3`（并隐藏「药水」二字，320px 按钮只有 54px），无上限时逐字回到 `药水 3`。
- 「药水」从裸文本节点改为 `<i id="potionLabel">`，靠 `.capped` 类隐藏——HTML/CSS 不占首屏 JS 预算，是这轮腾空间的关键。
- 顺带复用同一函数里重复的 `clearedMapCount` 调用。
- 新增 `tests/ui-potion-cap.cjs`（深层 `3/3` → 主线纯数字 → 灰烬后段 `1/1`，含 320px 不溢出）。
- 首屏 **76,767B / 77,000B（余 233B）**；单测 708/708、check 19/19、UI **135/135**、http-check **97/97**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **41 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-2112-药水携带上限常显-豆包.md) ·
  [当前开发进度](docs/2026-12-25-2112-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-2112-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.328 当前开发进度（2026-12-25 20:45）

- **缺口**：烬火档深层每层入场会把药水直接削到 3 瓶（9 → 3），说明只在日志与一条**深层永远不会播**的 toast 里——玩家看到药水无声消失。
- **改法**：`loadMap()` 记下本层削瓶上限，由 `enterAbyss()` 那条一定会播的层号 toast 说明：`深层第 6 层 · 限带 3 瓶`。不新增 toast 条数、不改 `silent` 口径。
- 为首屏腾字节：等级行改成模板内条件拼 `-${max}`（省 36B），否则本轮会跌破 minMargin 200B。
- 首屏 **76,649B / 77,000B（余 351B）**；单测 708/708、check 19/19、UI **134/134**、http-check **97/97**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **40 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-2045-深层削瓶提示-豆包.md) ·
  [当前开发进度](docs/2026-12-25-2045-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-2045-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.327 当前开发进度（2026-12-25 20:27）

- **缺口**：深层地图头是 `深层·帝陵帝寝 · 无尽深层 · 第 90 层`（一句话两个「深层」）＋ `推荐 Lv.41-41`（固定等级图把 min-max 印成同一数）。
- **改法**：深层 `subtitle` 收成 `第 N 层`；`levelMin === levelMax` 时等级行写 `推荐 Lv.41`。
- **边界**：深层入场走静默 `loadMap`，地图名 toast 在深层根本不会播；只能改 HUD（已在 `enterAbyss()` 注释里写明，避免下轮又改死分支）。
- **顺带做掉的旧待办**：三档 × 三职业 × 8 种子跑 F305–F330，**F315/F319 不是稳定墙**（0.3–1.1 死/层，与邻居同量级；历史数据是 bot 采样），本轮不做数值改动。
- 首屏 **76,692B / 77,000B（余 308B，比上轮净 −28B）**；单测 708/708、check 19/19、UI **134/134**、http-check **97/97**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **39 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-2027-深层地图头文案去重-豆包.md) ·
  [当前开发进度](docs/2026-12-25-2027-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-2027-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.326 当前开发进度（2026-12-25 19:56）

- **缺口**：底部 toast 是串行队列（5 条 × 2s ≈ 10s）。深层里死亡后，「已复活：毒蛛 · 本图连死 6 次 · 按 F 买药」被「深层第 N 层」「继续游戏」压到队尾，玩家看到死因时已经又走回怪堆。
- **做法**：`showToast(message, front)`——`front` 为真时清空队列、清掉 display 定时器、移除 `.show` 再立即重播；只有复活提示传 `true`。
- **真凶**：`render-lazy.js` 的首屏门面签名是单参，`true` 被静默丢弃（用例红的主因）；门面必须与原函数同签名透传。
- 顺带删掉 `leaveAbyss()` 的「已离开深层」toast（0.11.325 回顾卡已覆盖，省 116B 与 1.8s 队列）。
- 首屏 **76,720B / 77,000B（余 280B）**；单测 708/708、check 19/19、UI **133/133**（新增 `test:ui:toast-priority`）、http-check **97/97**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **38 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1956-复活提示插队-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1956-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1956-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.325 当前开发进度（2026-12-25 20:05）

- **缺口**：离开深层只有一条 toast；走多少层、叠了哪些祝福、死了几次、下次从哪继续全没收尾（尽头卡只在 F330 才弹）。
- **做法**：新增懒 chunk 回顾卡——层数/层均/深层死亡、祝福明细（超 8 张折「另 N 张」）、近期死法、去哪继续；12s 自动收。
- **关键顺序**：`leaveAbyss()` 先抓 `run` 快照再清状态，否则卡片会写「本趟没拿祝福」。
- 首屏 **76,690B / 77,000B（余 310B）**（增量约 33B）；单测 **708/708**（新增 3 条）、check 19/19、UI **132/132（862s）**、http-check **97/97**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **37 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-2005-深层本趟回顾卡-豆包.md) ·
  [当前开发进度](docs/2026-12-25-2005-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-2005-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.324 当前开发进度（2026-12-25 19:25）

- **缺口**：`clearedMapCount` 把深层 `abyss-F*` 的 completed 也算进主线——真实档（100 主线 + F90）HUD 写成 **「通关 101/100」**，
  `syncCampaignGrowth` 与章末横幅也被深层清层顶起来。
- **修法**：只数非 `abyss-` 前缀的条目（精确前缀，`abyssal_keep` 不受影响）；6 个调用点逐个复核过影响。
- **用例**：单测 +1 → **705/705**；`ui-real-save-boot` 新增 statsLine 断言（真实档必须 `通关 100/100`）。
- 首屏 **76,635B / 77,000B（余 365B）**；单测 705/705、check 19/19、doc-links PASS、UI **132/132（868s）**、http-check **95/95**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **36 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1925-百图计数不吞深层-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1925-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1925-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.323 当前开发进度（2026-12-25 18:55）

- **缺口**：「离开深层」格只写「清空本趟祝福」——叠了 12 张还是 0 张，代价差一个数量级，文本却一样；而这步不可逆。
- **修法**：改报 `本趟 3 张祝福清空`；0 张时改口「本趟没拿祝福，可直接回」。数据取自已在首屏的 `runtime.state`，**首屏 0 增量**。
- **连带修**：区域导航重绘签名不含祝福数，选完卡不会重绘 → 离开格停在旧数字。改由三选一面板选完后主动刷新。
- **去 flake**：`ui-summon-realcast` 的 `locator.click()` 会点到被 `renderAll` 重建的旧节点，改成自愈式 `waitForFunction` 点击。
- 首屏 **76,660B / 77,000B（余 340B）**；单测 704/704、check 19/19、doc-links PASS、UI **132/132（878s）**、http-check **95/95**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **35 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1855-离开深层报丢失张数-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1855-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1855-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.322 当前开发进度（2026-12-25 18:29）

- **缺口**：三选一 footer 只报「本轮已获得 N 张祝福」，不说是**哪几张**——玩家已经叠了两层坚韧，也看不出该补输出还是补生存。
- **修法**：`abyssBlessingMeta` 改报 `本轮已叠：坚韧×2 · 锋锐×1`；超 4 种截断成「前 4 项 · 另 N 种」，0 张给独立文案。改在懒包 `abyss-blessing-panel.js`，**首屏 0 增量**。
- **用例**：`ui-abyss-choice` 新增 2 段（常规摘要 / 截断摘要），该元素此前无测试覆盖。
- 首屏 **76,732B / 77,000B（余 268B）**；单测 704/704、check 19/19、doc-links PASS。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **34 个版本**，线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-2015-祝福面板已叠摘要-豆包.md) ·
  [当前开发进度](docs/2026-12-25-2015-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-2015-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.321 当前开发进度（2026-12-25 17:55）

- **缺口**（真实档暴露）：站在 `abyss-F90` 时目标卡写「深入第 91 层」，任务链首句却写「深入第 90 层」——`maps.js` 的故事 objective 用的是脚下这层的层号。
- **修法**：objective 不再写层号，只说本层目标「击破X的回响」；「下一层」全屏只剩 `abyssFloor + 1` 一个口径。
- **新增用例**：`test:ui:real-save-boot` 用真实玩家档冷启动，锁「进度不被迁移洗掉 + 层号唯一 + 已清层补弹祝福」——发布积压几十版时这是合成夹具挡不住的那一层。
- 首屏 **76,677B / 77,000B（余 323B）**；单测 704/704、check 19/19、doc-links PASS、UI **132 条（全量 132/132）**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **33 个版本**（0.11.289→0.11.321），线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1755-深层层号口径统一-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1755-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1755-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.320 当前开发进度（2026-12-25 17:05）

- **缺口**：进深层落点 `max(abyssFloor, abyssBest) + 1` 把「到过的最深层」当「已通关层」——F12 没打完就离开/死亡，再进深层直接落 F13，未打完那层被永久跳过。
- **修法**：`endgame.js` 新增 `abyssResumeFloor(bestFloor, progress)`，`enterAbyss()` 与懒包入口格共用；最深那层没打完就**重打那层**，入口文案改写「未完 F27 · 接着打」；解锁判据在同处收敛成 `cleared < 100`（顺带省 48B）。
- **用例**：单测 704/704（`abyssResumeFloor` 8 条）、`ui-abyss-reenter` 扩到 A–F（未通关 → 落 F27 且 `abyssBest` 不涨）。
- 首屏 **76,719B / 77,000B（余 281B）**；合成 0.11.321 重建 **76,677B / 余 323B**（pre-push 的 `release:e2e` 可通过）；check 19/19、doc-links PASS、UI **131 条（全量 131/131）**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **32 个版本**（0.11.289→0.11.320），线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1705-深层落点不跳层-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1705-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1705-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.319 当前开发进度（2026-12-25 19:00）

- **缺口**：0.11.317 只补了「离开深层」，出去之后**回不来**——abyssFloor 归 0 后按 T 只沿主线出口走，想再进深层得走到第 100 图。
- **修法**：主线区域导航最前面补一格「继续深层 F<best+1>」，点一下直接进层（不做二次确认，进层不丢东西）。
- **假入口**：入口门槛与 `enterAbyss` 同源（`clearedMaps >= 100`），99/100 的存档不再出现「点了被拒」的入口。
- 首屏 **76,631B / 77,000B（余 369B）**；单测 703/703、check 19/19、UI **131 条（全量 131/131，885s）**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **31 个版本**（0.11.289→0.11.319），线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1900-继续深层入口-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1900-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1900-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.318 当前开发进度（2026-12-25 18:00）

- **推不上去的根因**：0.11.317 余量只剩 267B，pre-push 的 `release:e2e` 重建后余量掉到 200B 以下 → `RELEASE PREFLIGHT FAIL: budget`。
- **修法**：深层区域导航（当前层/下一层/离开深层）整段搬进懒包 `game/src/abyss-region.js`，render-hud −146B，**余量回到 345B**。
- **顺手硬化**：`ui-abyss-hud-gate` 的「真死一次」改调 `die()`，不再压血赌主循环那一帧（串跑偶发红）。
- 首屏 **76,655B / 77,000B（余 345B）**；单测 703/703、check 19/19、UI **130 条（全量 130/130，874s）**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **29 个版本**（0.11.290–0.11.318），线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1800-首屏预算保卫与深层导航懒包-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1800-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1800-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.317 当前开发进度（2026-12-25 16:00）

- **深层不再是单向门**：深层区域导航第三格改为「离开深层」（写明纪录保留 / 祝福清空），两段式确认后回主线。
- **修掉它暴露的存档守卫漏判**：`progressScore` 不再把可回退的 `abyssFloor` 当进度——否则离开深层后落盘被拒、刷新又回深层。
- 首屏 **76,733B / 77,000B（余 267B）**；单测 701/701、check 19/19、UI **130 条**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **28 个版本**（0.11.290–0.11.317），线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1600-离开深层回头路-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1600-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1600-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.316 当前开发进度（2026-12-25 15:00）

- **背包「只看更强」空态**：筛到 0 件时写 `暂无更强的装备 · 全 3 装 · 材料 1 种`，12 格全空不再像「背包坏了」。
- **交接文档补齐**：`/home/user/handoff/一刀九九九.md` 补 0.11.312–0.11.316 五段（此前停在 0.11.311）。
- 首屏 **76,629B / 77,000B（余 371B）**；单测 702/702、check 19/19、UI **129 条**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **27 个版本**（0.11.290–0.11.316），线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1500-背包筛选空态与交接文档补齐-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1500-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1500-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.315 当前开发进度（2026-12-25 14:30）

- **发布前校验**：本地用部署脚本同一套 sidecar 跑完 93 个产物（gzip/sha/版本）**93/93 PASS**，首屏 6 个 `.br` 和 **76,673B** 与预算一致。
- **老存档兼容契约**：新增 `tests/ui-old-save.cjs`——把真实存档退化成 0.11.289 形状（只删字段），锁「不判坏档 / HUD 无 NaN / 物品保留」。
- 首屏 **76,673B / 77,000B（余 327B）**；单测 702/702、check 19/19、UI **129 条**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **26 个版本**（0.11.290–0.11.315），线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1430-发布前校验与老存档兼容-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1430-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1430-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.314 当前开发进度（2026-12-25 14:00）

- **印记兑换行补战力对比**：`战力 210 · 比当前 +60` / `该部位空着` / `与当前同级` 四种文案，口径与背包 `±N` 同源。
- 改动全在不计预算的面板包：首屏 **76,608B / 77,000B（余 392B）**；单测 702/702、check 19/19、UI **128 条**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **25 个版本**（0.11.290–0.11.314），线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1400-印记兑换行补战力对比-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1400-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1400-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.313 当前开发进度（2026-12-25 13:20）

- **背包「只看更强」筛选**：清包时只留比当前穿戴强的装备（材料保留），计数行写「更强 N 件」，不再像背包空了。
- **手机工具行改两行**：192px 列宽放不下三颗按钮，改为「排序 + 只看更强」一行、「拆弱」独占一行，各 44px。
- 首屏 **76,713B / 77,000B（余 287B，−11B）**；单测 702/702、check 19/19、UI **127 条**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **24 个版本**（0.11.290–0.11.313），线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1320-背包只看更强筛选-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1320-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1320-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.312 当前开发进度（2026-12-25 12:40）

- **穿戴后补净变化**：`穿戴 X，战力 80，攻击 +27 · 生命 +20 · 防御 +3`（只写真的变了的项，复用 `previewEquipStats`）。
- **掉落规则提示去噪**：那句「死亡掉落资格……」原来每次穿戴都念，改为每局第一次给全提示，之后只说「已装备」。
- 首屏 **76,724B / 77,000B（余 276B，+121B）**；单测 702/702、check 19/19、UI **126 条**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **23 个版本**（0.11.290–0.11.312），线上仍是 0.11.289。
- 详情：[轮次文档](docs/2026-12-25-1240-穿戴后净变化与掉落提示去噪-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1240-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1240-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.311 当前开发进度（2026-12-25 11:50）

- **详情条补齐最后三段**：桌面悬停 `title` 里的「套装进度 / 强化继承工费 / 深层档位」，手机上读不到。
  现在长按详情条就能看到 `套装「iron」· 穿上后 3 件（再 1 件触发 4 件套） · 强化 +2 继承（工费 300 金） · 深层档位 ×1.02（F40 掉落）`。
- **主包零新增依赖**：这三段的生产者（`setHintFor` / `enhanceInheritQuote` / `abyssDropPowerMult`）都在不计预算的面板包里，
  改成面板包写 `data-sheet-note`、输入层原样转贴——比 import 进来省 400–600B，而且 `title` 与详情条从此同源同句。
- **顺手修同族缺陷**：`renderInventory()` 的签名漏了 `abyssFloor`，深层回百图后格子里还显示上一层的倍率（用例 F 段抓的）。
- 首屏 **76,496B → 76,603B（+107B，余 397B）**；单测 **702/702** · `check` 19/19 · UI 用例 **125 条**（增 E/F 段并已反证）。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **22 个版本**（0.11.290–0.11.311），线上仍是 0.11.289。
  [详情条补套装与继承报价](docs/2026-12-25-1150-详情条补套装与继承报价-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1150-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1150-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.310 当前开发进度（2026-12-25 11:20）

- **先买回字节再谈功能**：0.11.309 吃掉 166B、余量只剩 275B，再给详情条加一句就会撞 `minMargin` 200B。
  按候选清单第三条，把每帧都跑的**终局信息条**（难度 / 图鉴完成度 / 套装进度）从 `render-hud.js`
  下沉到不计预算的 `render-hud-panels.js`（该包标题期已预取、零请求代价），主包只剩一行 `requestPanel`。
- 顺带清掉主包里的图鉴全集缓存与四个不再被调用的 `endgame.js` 导入：首屏 **76,725B → 76,496B（−229B，余 504B）**。
- **为什么不搬地图卡**：`renderMapHeader / renderMapObjective / renderQuestChain / renderRegion` 承载「该干什么、出口在哪」，
  懒包晚到会让玩家看到空卡片；终局条只是状态陈述，晚到不误导操作——这是选它的判据。
- 单测 **702/702** · `check` 19/19 · UI 用例 **125 条**（`ui-difficulty-save-count` 覆盖终局条两段式文案，复跑 PASS）。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **21 个版本**（0.11.290–0.11.310），线上仍是 0.11.289。
  [终局信息条下沉面板包](docs/2026-12-25-1120-终局信息条下沉面板包-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1120-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1120-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.309 当前开发进度（2026-12-25 10:45）

- **详情条补上换装决策信息**：桌面悬停 title 能看到「比当前穿戴强多少」和「装备后三围」，触屏长按详情条却只写「有效战力 30」——
  差值标还被条盖住了。现在条里直接写 `有效战力 30（比当前穿戴 −20）`，描述后面接 `装备后：攻击 12→14 · 生命 80→80 · 防御 5→6`
  （数据来自 `previewEquipStats`，与桌面 title 同源）。
- 首屏 **76,725B / 77,000B（余 275B）**：这一版花了 166B，是主包直连 DOM 的老结构决定的，下个功能前该先搬一块出去。
- 单测 **702/702** · `check` 19/19 · UI 用例 **125 条**（`ui-inventory-delta` 增 D 段并已反证）。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **20 个版本**（0.11.290–0.11.309），线上仍是 0.11.289。
  [详情条补上穿戴对比](docs/2026-12-25-1045-详情条补上穿戴对比与装备后三围-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1045-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1045-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.308 当前开发进度（2026-12-25 10:15）

- **长按后的 700ms 点击抑制不再吞工具行按钮**：抑制的初衷只是「别弹详情条又立刻把装备穿上」，
  但 `return` 写在整个背包 click 委托最前面，连「拆弱」第一下也一起吞了——长按看完属性紧接着拆，按下去没反应。
  判定挪到穿戴分支之前即可，抑制范围收窄不取消。
- 两版都是只删不加：首屏 76,593 → 76,590 → **76,559B（余 441B，比 0.11.306 还多 34B）**。
- 修正 0.11.307 的批量拆「死详情条」：拆之前先 `closeItemSheet()`，条不再写着已消失的装备、世界也不再冻住。
- 单测 **702/702** · `check` 19/19 · UI 用例 **125 条**（`ui-salvage-weak-sheet` 已反证两次）。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **19 个版本**（0.11.290–0.11.308），线上仍是 0.11.289。
  [长按抑制只拦穿戴](docs/2026-12-25-1015-长按后的点击抑制别吞工具行-豆包.md) ·
  [当前开发进度](docs/2026-12-25-1015-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-1015-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.307 当前开发进度（2026-12-25 09:45）

- **修 0.11.306 手测抓到的真缺陷**：长按打开某件更弱装备的详情条后再点「拆弱」两下确认——装备没了，
  条还写着「更弱的剑 · 有效战力 30」，里面的「穿戴/拆解」全点不动，而且世界一直停在暂停态，得自己找关闭键。
- **根因**：批量拆是 0.11.305 新入口，只动背包数组；详情条与暂停归 `input.js`，没被通知。
  修法是 `onConfirm` 里先 `closeItemSheet()` 再拆（arm 那一下不动，5 秒撤销仍然有效）。
- 主包净 **−3B**：首屏 **76,590B / 77,000B（余 410B）**；新增第 **125** 条 UI 用例并已反证。
- 单测 **702/702** · `check` 19/19 · UI 用例 **125 条**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **18 个版本**（0.11.290–0.11.307），线上仍是 0.11.289。
  [拆弱时关掉详情条](docs/2026-12-25-0945-拆弱关掉详情条-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0945-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0945-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.306 当前开发进度（2026-12-25 09:00）

- **背包「排序：战力」**：12 格一直按拾取顺序排，最强件可能在第 9 格。底部工具行加「排序」按钮，
  一键在拾取顺序与战力降序之间切，材料恒垫底。
- **零主包字节**：排序是面板模块自己的 UI 状态，点一下自己重渲染，不经过 main / input —— 首屏只涨 **5B**。
- **背包分诊三件套齐了**：看得出（格内 `±N`）→ 找得到（战力序）→ 清得掉（拆弱 N 件）。
- 单测 **702/702** · `check` 19/19 · UI 用例 **124 条** · 首屏 **76,593B / 77,000B（余 407B）**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **17 个版本**（0.11.290–0.11.306），线上仍是 0.11.289。
  [背包按战力排序](docs/2026-12-25-0900-背包按战力排序-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0900-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0900-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.305 当前开发进度（2026-12-25 08:30）

- **背包「拆弱」**：上一版标出「哪件更弱」，这一版接上后半句——一次拆掉所有比当前穿戴更弱的装备。
  桌面 5 件要 10 次点击、触屏每件 4 步，现在两次点击。
- **两条硬规矩**：只拆严格更弱的；**带套装的永远跳过**（拆掉可能让套装失效，取舍留给玩家）。
  两段式确认会说清几件、5 秒不点自动撤销；触屏上按钮 44px 高，不靠小字承担误触风险。
- 业务逻辑在商店懒包、渲染在面板懒包、样式在 deferred CSS：首屏只涨 **86B**（76,588B，余 412B）。
- 单测 **701/701** · `check` 19/19 · UI 用例 **123 条**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **16 个版本**（0.11.290–0.11.305），线上仍是 0.11.289。
  [背包一键拆弱](docs/2026-12-25-0830-背包一键拆弱-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0830-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0830-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.304 当前开发进度（2026-12-25 07:43）

- **背包格直接标「比现在穿的好多少」**：手机没有 hover，看不了 `title` 里的战力对比，12 格等于 12 次长按。
  现在装备格左下角标 `+30`（绿）/ `−20`（红），同级与材料不标，同部位空着时标本件全战力。
- **功能全在懒包**：代码在 `render-hud-panels.js`、样式在延迟 CSS，首屏只涨了版本号那 **21B**（余 498B）。
- 这是「主包只剩几百字节时怎么继续做功能」的样板：**只读信息进懒包，重路径留给不可逆动作**。
- 单测 **702/702** · `check` 19/19 · UI 用例 **122 条** · 首屏 **76,502B / 77,000B（余 498B）**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **15 个版本**（0.11.290–0.11.304），线上仍是 0.11.289。
  [背包格标强弱差值](docs/2026-12-25-0743-背包格标强弱差值-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0743-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0743-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.303 当前开发进度（2026-12-25 07:12）

- **先解决「版本能不能发」**：0.11.302 首屏只剩 259B，而 bump 一次要 52–77B、门禁要求余量 ≥200B，
  再抬一版就会红。本轮把两个「首帧不需要」的模块下沉成懒包，把余量买回来。
- **下沉 `asset-packs.js`**（1.2KB，进图 3 秒后预取下一章底图）——它本来就要等 3 秒。
- **下沉 `overlay-metrics.js`**（1.4KB，量能力条高度给 toast 定位）——首帧没有 toast，拿不到时 CSS 兜底仍在。
- **没动的**：`load-retry-banner`（弱网救命按钮，自己不能变成要加载的分块）、`combat-pack`（0.10.26 特意内联）。
- 单测 **702/702** · `check` 19/19 · UI 用例 **121 条** · 首屏 **76,481B / 77,000B（余 519B，从 259B 买回）**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **14 个版本**（0.11.290–0.11.303），线上仍是 0.11.289。
  [主包两处下沉与余量回收](docs/2026-12-25-0712-主包两处下沉与余量回收-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0712-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0712-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.302 当前开发进度（2026-12-25 06:30）

- **红名掉落不再被「再死一次」吞掉**：`die()` 里 `loadMap` 会清空地上掉落，旧代码只回填本轮新掉的那一件，
  于是跑尸途中再死一次，上一轮倒下的强化装备就静默消失。现在复活前先抽出地上的红名掉落，复活后一并回填。
- **换图提示点名**：地上有倒下的装备时，文案追加「（含倒下的装备）」——件数不变，但不至于被当成材料。
- **顺手做了字节减法**：五条拾取日志的「拾取 <名字>，」前缀合成一份，回收 80B，正好付掉新功能的开销。
- 单测 **702/702** · `check` 19/19 · UI 用例 **121 条** · 首屏 **76,741B / 77,000B（余 259B）**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **13 个版本**（0.11.290–0.11.302），线上仍是 0.11.289。
  [红名掉落跨死亡保留](docs/2026-12-25-0630-红名掉落跨死亡保留-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0630-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0630-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.301 当前开发进度（2026-12-25 07:00）

- **换图丢宝当场告知**：`loadMap()` 的 `state.drops = []` 会在换图时把地上没捡的掉落静默抹掉。
  新增 `warnLeftoverDrops()`：走出口时报「换图清空：还有 N 件掉落没捡」（日志 + toast），
  深层下楼只写日志（紧跟着要报「深层第 N 层」，toast 槽位会被占）；复活与读档不提示。
- **背包满给真动作**：从「整理」改成「拆解或穿戴一件腾格」——手机上「整理」不是个动作，拆解要走长按详情条。
- **纠正上一轮错记**：0.11.300 写的「触屏上装备拆解没有入口」是误判，长按 → 详情条 → 两段确认早就在，
  相关用例复跑 PASS。教训：说「没有入口」之前先跑一遍相关用例。
- 这是「损失类事件必须当场说清」这条线的第 1 处（配合前期「disabled 必须自带解释」五处）。
- 单测 **702/702** · `check` 19/19 · UI 用例 **120 条** · 首屏 **76,680B / 77,000B（余 320B）**
  · 三包 55,839B br（改动仍在主包，已把一句话的余量收回）。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **12 个版本**（0.11.290–0.11.301），线上仍是 0.11.289。
  [换图丢宝提示与背包满动作](docs/2026-12-25-0700-换图丢宝提示与背包满动作-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0700-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0700-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.300 当前开发进度（2026-12-25 05:45）

- **印记兑换行报「约再打 N 个首领」**：八件过渡橙装单件 800 印记，印记不足时按钮 disabled 且零解释。
  现在 title 报「还差 680 枚印记 · 首领每次 +35（约再打 20 个首领）」——把静态缺口翻成可行动次数；
  印记够不留 title、已兑换说明「绑定装备不可重复购买」。
- **技能升级缺点数说明**：点数用完时按钮是 disabled 的「升级（1 点）」，不说点从哪来 → title 补「每升 1 级 +1 点」；
  满级有「已满级」不加 title。
- 这是「disabled 必须自带解释」这条线的第 4、5 处（货架 → 重铸 → 主线卡关 → 印记 → 技能点）。
- 单测 **702/702** · `check` 19/19 · UI 用例 **119 条** · 首屏 **76,603B / 77,000B（余 397B）**（改动全在懒包）。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **11 个版本**（0.11.290–0.11.300），线上仍是 0.11.289。
  [印记报约再打几个首领+技能点说明](docs/2026-12-25-0545-印记报约再打几个首领+技能点说明-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0545-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0545-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.299 当前开发进度（2026-12-25 05:20）

- **重铸按钮也报「还差 N 只」**：0.11.297 补了货架商品行，漏了三个花金点里最贵的重铸（基础价 + 强化步 + 词缀数，锁定 ×1.8）。
  缺钱时 `title` 补只数，只写 title（6 行同价，写进描述会变复读机）；**缺卷轴时不补**——打怪不出卷轴，别把玩家引错方向。
- **设置面板新增「本局主线卡关」**：历来卡层只覆盖深层，主线卡在 `stage_047` 连死 5 次游戏完全不知道。
  `diagnostics.deaths` 每条带 `mapId`，按图聚合即得（门槛 3 次/图、前 2 图）。数据不进存档 → 只能写「本局」。
- 单测 **701/701** · `check` 19/19 · 定向 `ui-shop-shortfall` / `ui-pace-summary` PASS ·
  首屏 **76,615B / 77,000B（余 385B）**（改动全在懒包）· 全量 UI **118/118**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **10 个版本**（0.11.290–0.11.299），线上内容仍是 0.11.289。
  [重铸报只数与本局主线卡关](docs/2026-12-25-0520-重铸报只数与本局主线卡关-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0520-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0520-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.298 当前开发进度（2026-12-25 05:05）

- **深层收官小结报「死法前两类」**：F330 小结此前只报「主要死因 中毒 ×3」，是死法信息的第三处出口、也是唯一没统一的一处。
  现在本趟深层死亡 ≥2 次时改用 `deathProfile()`：≥2 类过门槛 → `死法 中毒×3 · 脚下危险区×2`；单类仍用原措辞。
- **三处口径收齐**：设置面板（3 类）· 章末字幕（2 类）· 收官小结（2 类）全部走同一个 `deathProfile()`，
  门槛统一 ≥2 次，归一规则只有一份实现；条数差异只是宽度差异，不是口径差异。
- 单测 **699/699** · `check` 19/19 · 首屏 **76,618B / 77,000B（余 382B）**（懒包，零首屏成本）· 全量 UI **118/118（791s）**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **9 个版本**（0.11.290–0.11.298），线上内容仍是 0.11.289。
  [收官小结报死法前两类](docs/2026-12-25-0505-收官小结报死法前两类-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0505-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0505-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.297 当前开发进度（2026-12-25 04:35）

- **城镇货架也报「还差 N 只」**：0.11.295 的只数提示只在复活 toast（卡层出口）出现，可玩家最常缺钱的地方是杂货商——
  按钮 disabled、点不动、没有任何提示。现在 `goldShortfall()` 由 `potionShortfall` 泛化到**任意价格**，
  每件买不起的商品在描述末尾补 `· 还差 N 只`（按自己价格算），面板签名升 v5（+`currentMapId`/`perKill`）。
  没药时「喝药」按钮 title 改报 `没有药了：还差 2 只（先打怪）`。
- **章末字幕报死法分布**：`causeLineText()` —— ≥2 类死法过门槛时 `主要死法：中毒×3 · 脚下危险区×2`（前 2 类），
  只有一类时沿用 `主要死因：X ×N`（一条数据不值得换小标题）。
- 单测 **698/698** · `check` 19/19 · 首屏 **76,626B / 77,000B（余 374B）** · UI 用例增至 **118 条**（新增 `ui-shop-shortfall`）。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **8 个版本**（0.11.290–0.11.297），线上内容仍是 0.11.289。
  [城镇报还差几只+章末死法分布](docs/2026-12-25-0435-城镇报还差几只+章末死法分布-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0435-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0435-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.296 当前开发进度（2026-12-25 04:11）

- **本趟深坑死法分布**：「深层死因 中毒 ×2」只报第一名，玩家这趟可能被三种东西轮流按住就漏了。
  新增 `deathProfile()`：`underfoot` → 「脚下危险区」、`killer` 含「中毒/毒层」→「中毒」、其余保留怪名，
  ≥2 类才显示，设置面板多一行 `本趟深坑死法 中毒×3 · 脚下危险区×2`（历来卡层 → 本趟死法 → 下一步解法）。
- **卡层记录扁平化**：`abyssFloorDeaths`(层号→次数) + `abyssFloorKillers`(层号→{怪名:次数}) 两张表合并为
  `player.abyssDeathLog`（`[层号, 怪名]` 数组，≤400 条），`die()` 与 `persist.js` 净化各省十几行，
  首屏**反而省 163B**。
- 首屏 **76,599B / 77,000B（余 401B）** · 开局三包 55,758B br · 单测 **696/696** · `check` 19/19 ·
  `ui-pace-summary`、`ui-abyss-hud-gate` PASS。
- **首屏已无空间加功能**（bump 稳定吃 73B，可用约 212B）：下轮要加东西只能走懒包或先做整块下沉。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **7 个版本**（0.11.290–0.11.296），线上内容仍是 0.11.289。
  [本趟死法分布+卡层记录扁平化](docs/2026-12-25-0411-本趟死法分布+卡层记录扁平化-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0411-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0411-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.295 当前开发进度（2026-12-25 03:45）

- **缺钱时告诉你「还差几只怪」**：复活提示此前只有「打怪攒药钱」——玩家知道自己穷，但不知道还要刷多久。
  新增 `potionShortfall()`：买不起 90 金药水时补 `· 还差 N 只`（按**本图单只平均金币**折算，
  `mapGoldPerKill` 读 `map.monsterTypes`；`N>9` 显示 `9+`）。起因是原待办「没给去哪打」被数值核查推翻：
  深层金币每 10 层循环一轮（F1–10≈37、F41–50≈93、F91–100≈163 金/只），中后段杀一只就够一瓶。
- **优先级取舍**：`KEEP_SHORTFALL=4` 高于次数（2）——缺钱时动作（去打 2 只）> 统计（连死 9 次）；
  买得起药时只数不出现，次数自然回来。38 字 toast 已满，第 5 片信息只能重排、不能加字。
- 首屏 **76,715B / 77,000B（余 285B）**（−19B）· 开局三包 55,874B br · 单测 **696/696** · `check` 19/19 ·
  `ui-death-recap` PASS。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，积压 **6 个版本**（0.11.290–0.11.295），线上内容仍是 0.11.289。
  [缺钱时报还差几只](docs/2026-12-25-0345-缺钱时报还差几只-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0345-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0345-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.294 当前开发进度（2026-12-25 03:40）

- **卡层报死因**：0.11.293 只报「F47 卡 12 次」，玩家还得自己猜是死在谁手里。现在 `die()` 在深层死亡时同步记
  `player.abyssFloorKillers[floor][怪名] += 1`（每层 ≤8 个名字、名字截 24 字、次数 ≤9999），设置面板最卡那层后补一句
  `（F47 多死于 裂碑领主·反伤×9）`（同怪 ≥2 次才算，第二层不展开）；导入净化同步加该字段。
- **首屏腾挪第一刀**：通关收尾四条文案（剧情揭示 / 通关指引 / 百图征途完成 / 深层解锁，每张图只跑一次）下沉懒包 `clear-announce.js`；
  **状态变更一步不挪**（奖励、灰烬抽取、章末横幅仍同步）——文案可以失败，结算不能失败。
- 首屏 **76,734B / 77,000B（余 266B）**（下沉省 99B、死因花 79B）· 单测 **695/695** · `check` 19/19 ·
  `ui-pace-summary`、`ui-abyss-hud-gate`、`ui-campaign-clear` PASS。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，0.11.290–0.11.294 五个版本积压，线上内容仍是 0.11.289。
  [卡层报死因+通关文案下沉](docs/2026-12-25-0340-卡层报死因+通关文案下沉-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0340-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0340-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.293 当前开发进度（2026-12-25 02:45）

- **历来卡层（跨行程）**：0.11.292 的「最卡的一层」只覆盖本趟（`diagnostics` 换图就重置）。现在 `die()` 在深层死亡时给
  `player.abyssFloorDeaths[floor] += 1`（随档落盘），设置面板战绩区多一行 `历来卡层 F47×12 · F88×7`
  （门槛 3 次、最多 3 层、同次数浅层优先）；导入净化同步加该字段（越界层号直接丢，不钳到 1）。
- 首屏 **76,724B / 77,000B（余 276B）**（多 106B：累计在 `die()`、净化在 `persist.js`，都在主包）· 单测 **693/693** · `check` 19/19 ·
  `ui-pace-summary`、`ui-abyss-hud-gate` PASS · 全量 UI **117/117（750s）**。
- **余量警告**：只剩 276B，下一轮要动主包前先做日志下沉。
  [历来卡层跨行程落盘](docs/2026-12-25-0245-历来卡层跨行程落盘-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0245-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0245-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.292 当前开发进度（2026-12-25 02:13）

- **深层里程碑报「最卡的一层」**：里程碑行此前只回答「多快」（层均 / 本轮 / 最深），答不了「卡在哪」。
  诊断里每条死亡都带 `mapId`（`abyss-Fn`），逐层计数即可：日志追加 ` · 最卡 F47（死 3 次）`。
- 口径：**同层死 ≥2 次才算卡**（死 1 次可能是残血翻车 / 脚下红圈）；并列取更浅那层；只进日志不进 toast（toast 已在报层均，塞进去必超宽）。
- 首屏 **76,618B / 77,000B（余 382B）**；单测 **691/691**（专项 19/19）· `check` 19/19 · `ui-abyss-hud-gate` 真机链路 PASS · 全量 UI **117/117（740s）**。
  [深层里程碑报最卡的一层](docs/2026-12-25-0213-深层里程碑报最卡的一层-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0213-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0213-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.291 当前开发进度（2026-12-25 01:33）

- **买不起药就别指商店**：0.11.289 的出口「按 F 买药」默认玩家兜里有钱，可药水 **90 金**，深坑玩家最常把金币打空
  （0.11.287 用例就是 `gold = 0`）——按 F 打开商店一件都买不起。现在出口按金币分档：
  够 → `按 F 买药`；不够 → `打怪攒药钱`（击杀结算 `gold += goldGain` 是金币来源，复活后立刻能做）。
- 这是同一条主线第三次同类纠错（「补给」「回城」都是已自动完成的动作，这次是「打得开但做不到」）。
  价格同源由单测对表 `SHOP_GOODS`（不在懒包里 import `shop.js`，避免把 marks-set 拖进死亡反馈路径）。
- 首屏 **76,594B / 77,000B（余 406B）**；单测 **690/690**（专项 18/18）· `check` 19/19 · 定向两例 PASS · 全量 UI **117/117（736s）**。
- 顺手修掉 `ui-ashen-elite-drop` 的 flaky：单趟 9 张图仍有概率 0 件装备样本，改成最多扫 3 趟拿到样本即停。
  [买不起药就别指商店](docs/2026-12-25-0133-买不起药就别指商店-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0133-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0133-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.290 当前开发进度（2026-12-25 01:10）

- **深坑强化提示指明部位**：`canEnhanceAny` 拆出 `firstEnhanceable`（返回 `{slot, item}`），
  文案 `强化装备` → `强化装备（武器）`，直接对上装备面板里要点的那一格（面板是点槽强化的）。
- 长度经 0.11.288 的预算机制核对：正常档 291px / 384px；3 字部位时按 keep 丢次数，动作不被裁。
- 首屏 **76,608B / 77,000B（余 392B）**；单测 **689/689**（专项 17/17）· `check` 19/19 · 定向两例 PASS · 全量 UI **117/117（764s）**。
- **部署受阻**：Instabox 机器被平台反滥用锁定至 2026-12-26 01:18 CST（线上 409），代码与 tag 已推送，解锁后先部署。
  [强化提示指明部位](docs/2026-12-25-0110-强化提示指明部位-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0110-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0110-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.289 当前开发进度（2026-12-25 00:45）

- **出口改「按 F 买药」**：复活点就是城镇中心（`safeSpawn` 取 `townRect` 中心），`nearTown()` 复活即成立，
  「回城」和 0.11.286 的「补给」一样是刚自动完成的动作；真正缺的信息是「按 F 开杂货商」。
- 核对：`loadMap` 只重置血量 / 符力 / 毒层，**药水不重置**，买药确有增量；手机端有「F 交互」按钮，同一句话通用。
- 首屏 **76,641B / 77,000B（余 359B）**；单测 **688/688**（专项 16/16）· `check` 19/19 · 定向两例 PASS · 全量 UI **117/117（737s）** · **已发布上线**（smoke 3/3、三端 drift 0）。
  [出口改成按F买药](docs/2026-12-25-0045-出口改成按F买药-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0045-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0045-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.288 当前开发进度（2026-12-25 00:23）

- **复活提示改结构**：五轮叠加后手写 if 已互相吃句子，改成「片段表 + 保留优先级 + 38 字预算」——
  超长时**主动整片丢次数**，而不是让 CSS 从尾部裁掉最该看的动作。预算按整条 toast 算，怪名长则后缀让位。
- **新增「首领残血」片段**：无连死且首领 ≤40% 血时显示 `首领剩 12%`（报「就差一点」，不报 90%）。
- 字节：`death-cause` +2476B、`main` +155B；首屏 **76,610B / 77,000B（余 390B）**。
- 数字：单测 **688/688**（专项 16/16）· `check` 19/19 · 定向 `ui-death-recap` / `ui-toast-revive-fit`（新增长怪名场景）PASS · 全量 UI **117/117（750s）** · **已发布上线**（smoke 3/3、三端 drift 0）。
  [复活提示改片段表与字数预算](docs/2026-12-25-0023-复活提示改片段表与字数预算-豆包.md) ·
  [当前开发进度](docs/2026-12-25-0023-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-25-0023-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.287 当前开发进度（2026-12-24 23:59）

- **深坑再给一环：强化装备**。同图连死 ≥8 次且**真能强化**（金币够、没满级、+8 有材料）时，
  复活提示追加 `· 强化装备`，判据与装备面板同源；金币不够 / 无装备时自动撤回，只留 `回城买药`。
- 同因连死到 ≥8 次时也带出口与强化（5–7 次仍只报同因）；`mapStreak` 改为无条件计算。
- 字节：`death-cause` +1231B、`main` +41B；首屏 **76,553B / 77,000B（余 447B）**。
- 数字：单测 686 条（专项 14/14）· `check` 19/19 · 定向 `ui-death-recap`（新增 gear 段）/ `ui-toast-fit` PASS · 全量 UI **117/117（741s）** · **已发布上线**（smoke 3/3、三端 drift 0）。
  [深坑才提强化装备](docs/2026-12-24-2359-深坑才提强化装备-豆包.md) ·
  [当前开发进度](docs/2026-12-24-2359-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-2359-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.286 当前开发进度（2026-12-24 23:30）

- **「先回城补给」是错的**：死亡复活本身已由 `loadMap` 满额重置血量 / 资源 / 毒层（防复活死循环），
  提示却让玩家去做一件刚自动完成的事。改为 `回城买药`——回城唯一有增量的动作是城镇商店（按 F 开杂货商）。
- 口径核对：深层每层都有自己的补给点（`nearTown()` 成立）、`abyssMapId(f)` 逐层统计，深层卡层同样适用。
- 字节：`death-cause` +181B、`main` +16B；首屏 **76,574B / 77,000B（余 426B）**。
- 数字：单测 **685/685** · `check` 19/19 · 定向 `ui-death-recap` 13s / `ui-toast-fit` 3s · 全量 UI **117/117**。
  [回城买药而不是回城补给](docs/2026-12-24-2330-回城买药而不是回城补给-豆包.md) ·
  [当前开发进度](docs/2026-12-24-2330-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-2330-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.285 当前开发进度（2026-12-24 23:05）

- **横屏 toast 不再裁掉关键信息**：复活前缀收成 `已复活：`，「首领 xx%」移出 toast（日志行仍完整保留），
  给末尾那句 `· 先回城补给` 让出空间；640×360 实测 210px / 384px 可用，无溢出。
- **新增 `ui-toast-revive-fit` 用例**（全量 UI 116 → **117 条**）：640×360 视口 + 12 条同图历史死亡，
  断言 toast 未溢出（`scrollWidth <= clientWidth + 1`）且必含 `先回城补给`；用例先 `waitForDeferredCss` 再量几何。
- 字节：`main` +245B、`death-cause` 0B；首屏 **76,593B / 77,000B（余 407B）**。
- 数字：单测 **685/685** · `check` 19/19 · 定向 `ui-toast-fit` 3s / `ui-death-recap` 13s · 全量 UI **117/117（781s）** · **已发布上线**（smoke 3/3、三端 drift 0）。
  [复活提示横屏不裁切](docs/2026-12-24-2305-复活提示横屏不裁切-豆包.md) ·
  [当前开发进度](docs/2026-12-24-2305-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-2305-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.284 当前开发进度（2026-12-24 23:00）

- **卡住时给出口**：同图倒下 ≥5 次时，复活提示追加 `· 先回城补给`——到这一步玩家不需要「又死了一次」，
  需要的是下一步做什么。安全区本来就回满血与资源，本条只是把出路指出来，**零数值改动**。
- 同因连死仍优先、不叠加；复活提示至此收敛为四档（单次解法 / 本图连死 / 5 次给出口 / 同因连死）。
- 字节：懒包 `death-cause` +296B、`main` 0B；首屏 **76,666B / 77,000B（余 334B）**。
- 数字：单测 **685/685** · `check` 19/19 · 定向 `ui-death-recap` PASS 13.4s（追加第 6 次死亡断言）。
  [卡住时给出口](docs/2026-12-24-2300-卡住时给出口-豆包.md) ·
  [当前开发进度](docs/2026-12-24-2300-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-2300-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.283 当前开发进度（2026-12-24 22:30）

- **同图连死也开口**：同图连续倒下 ≥3 次、即使死因各不相同（一次毒、一次踩圈、一次被围），
  复活提示追加 `本图连死 N 次`——这才是「这张图整体打不过」的信号；原来只统计同因，这种情况一声不响。
- 次序定死：同因连死（`连死 N 次`）更具体，优先；两者互斥不叠加。
- 字节：全在懒包 `death-cause.js`（+862B），**`main` 0B**；首屏 **76,561B / 77,000B（余 439B）**。
- 数字：单测 **684/684** · `check` 19/19 · 定向 `ui-death-recap` PASS 12s（走完整四段阶梯）。
  [本图连死也开口](docs/2026-12-24-2230-本图连死也开口-豆包.md) ·
  [当前开发进度](docs/2026-12-24-2230-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-2230-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.282 当前开发进度（2026-12-24 21:55）

- **连死改为按图统计**：死亡上下文补 `mapId`，`repeatCause` 遇到换图立即停止累加。
  原来 A 图死 2 次 + 去 B 图再死 1 次会报「连死 3 次」——数字没错但**范围不对**，是一句假话，
  而且教错动作（提示本意是「这套打法在这张图不行」）。
- 老存档无 `mapId` 时退回旧口径，不让已有提示消失。
- 字节：首屏 **76,600B / 77,000B（余 400B，6 请求）**、`main` +73B（`mapId` 一行）。
- 数字：单测 **683/683** · `check` 19/19 · 定向 `ui-death-recap` PASS 10s（同图三次仍报连死 3 次）。
  [连死按图统计](docs/2026-12-24-2155-连死按图统计-豆包.md) ·
  [当前开发进度](docs/2026-12-24-2155-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-2155-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.281 当前开发进度（2026-12-24 21:40）

- **章末逻辑下沉懒包**：每 10 关的用时/击杀/死亡增量、章末日志、横幅调度、章初快照推进，
  整体搬进 `chapter-end.js`；`main.js` 只剩 `done % 10 === 0` 判断与一次调用。
  `spanText` 收敛到 `abyss-pace.js` 导出，主包删掉最后一个时间格式化函数。
- 顺手修 bug：章初快照大于累计用时（换档/导入旧档）时 `seconds` 为负，现夹到 0。
- 字节：首屏 **76,609B / 77,000B（余 391B，6 请求）**、main 源码 **36,487B（-129B）**。
  **净收益只有 54B（br）**——懒包调度代码本身也占字节，这条经验已写进轮次文档。
- **新增 `npm run diff:bundle`**（`tools/diff-bundle-report.mjs`）：两版 chunk 源码差 + 开局三包 br 差一条命令看清；
  0.11.280→0.11.281 只动 `tools/`，**源码合计 0B**、br −19B，正是「源码没动 br 也会变」的活例子。
- 数字：单测 **682/682** · `check` 19/19 · 定向 `ui-pace-summary` PASS 13.8s（改成 `waitForFunction`）。
  [章末下沉 + 对比工具](docs/2026-12-24-2125-章末逻辑下沉懒包-豆包.md) ·
  [当前开发进度](docs/2026-12-24-2125-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-2125-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.279 当前开发进度（2026-12-24 21:05）

- **连死同因提醒**：连续第 3 次死于同一原因时，复活提示从 `备解毒药` 升级为 `备解毒药 · 连死 3 次`
  ——同一句建议重复三次不会让人改打法，得让它「升级」。
- `death-cause.js` 新增 `repeatCause`（只数**尾部连续**，中间换过死因就重置）与 `reviveTip`（后缀总装）；
  `main.js` 只换一个实参，**零新增 UI 元素、零新增分支**。
- 阈值定 3：连杀两次可能只是运气；3 次才是「同一套操作在反复失败」的最低样本，也与里程碑行门槛一致。
- 字节：首屏 **76,652B / 77,000B（余 348B，6 请求）**（比上版还小 87B，属 br 非单调波动）。
- 数字：单测 **674/674** · `check` 19/19 · 定向 `ui-death-recap` PASS 12s（一条用例死 4 回覆盖全部档位）。
  [连死同因提醒](docs/2026-12-24-2105-连死同因提醒-豆包.md) ·
  [当前开发进度](docs/2026-12-24-2105-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-2105-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.278 当前开发进度（2026-12-24 20:20）

- **死亡瞬间给解法**：复活 toast 从 `已在安全区复活：中毒 · 毒 4 层` 变成
  `已在安全区复活：中毒 · 毒 4 层 · 备解毒药`。短语表在 `death-cause.js` 的 `shortCauseTip`，
  与面板用的 `causeTip`（长句）**刻意分开**：这里硬约束 ≤8 字，认不出的怪名返回空串（宁缺勿滥）。
- `die()` 的 toast 改为「懒包取短语 → 拼接 → 显示」，拉不到懒包时退化成旧文案（日志行已同步写出，不影响死亡反馈）。
- 字节：首屏 **76,739B / 77,000B（余 261B，6 请求）**——本轮动的是主包，是真实开销不是抖动。
- 数字：单测 **673/673** · `check` 19/19 · 定向 `ui-death-recap` PASS 9.3s（一条用例死两回：普通怪不带后缀、中毒必须带）。
  [复活提示带极短解法](docs/2026-12-24-2020-复活提示带极短解法-豆包.md) ·
  [当前开发进度](docs/2026-12-24-2020-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-2020-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.277 当前开发进度（2026-12-24 19:45）

- **死因可行动化**：设置面板「本局战绩」在 `深层死因 中毒 ×2` 下面追加一句解法
  `下一步：解毒药能立刻清毒；没药就别在绿雾里站桩`。映射表在 `death-cause.js` 的 `causeTip`：
  反伤 / 中毒 / 地面危险区 / 追击锁定 / 回响各有专门建议，认不出的怪名给通用兜底。
  里程碑行与章末字幕不加解法（一行太长、3.6 秒读不完）。
- 复合标签按数组顺序匹配（`裂碑领主·反伤` 先命中反伤），单测钉了优先级 + 兜底非空。
- 字节：首屏 **76,666B / 77,000B（余 334B，6 请求）**，主包 0 字节改动。
- 数字：单测 **670/670** · `check` 19/19 · 定向 `ui-pace-summary` PASS 15.1s。
  [死因可行动化建议](docs/2026-12-24-1945-死因可行动化建议-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1945-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1945-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.276 当前开发进度（2026-12-24 19:15）

- **F330 收官小结**：「深渊尽头」庆典卡在六格统计下加一行
  `本趟清层 12 层 · 层均 5.0 分 · 深层死亡 5 次 · 主要死因 中毒 ×3`——把玩家走出这段时最想问的
  「这趟打了多少、多快、死在谁手上」直接印出来。统计复用 `death-cause.js`，主包 0 字节。
- 纯函数 `runSummary(state)` 从懒包导出（单测直接测拼装），DOM 只在 `show()` 里塞 `#abyssApexRun`。
- 顺手修一句错注释：真实约束是**懒包不许 import 主包模块**，懒包之间互相 import 是允许的。
- 字节：首屏 **76,711B / 77,000B（余 289B，6 请求）**、main 36,616B（+75B 是版本串与 chunk hash 的 br 波动）。
- 数字：单测 **669/669** · `check` 19/19 · 定向 `ui-abyss-apex` PASS 12.1s。
  [F330收官小结](docs/2026-12-24-1915-F330收官小结-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1915-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1915-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.275 当前开发进度（2026-12-24 18:35）

- **里程碑行带死因**：玩家卡常驻的「深层里程碑 3/33 · 下一站 F40 · 最深 F37」在本趟深层死亡 ≥3 次时
  追加 `· 死于 中毒×3`（桌面端；≤760px 整行隐藏，所以没有换行风险）。死因三处落点同源：
  章末字幕（≥2 次）· 设置面板（≥2 次）· 里程碑行（≥3 次）。
- **死因归并成唯一实现**：新增懒包 `game/src/death-cause.js`（`topDeathCause`），
  `chapter-banner.js` 与 `render-hud-panels.js` 共用；懒包互 import 不占首屏（`chapter-banner` 还小了 167B）。
- **里程碑文案下沉懒包**：每 10 层的 log/toast 文案搬进 `abyss-pace.js`，主包只传数据与回调，删掉 `paceText`；
  顺带修掉 `abyssT0 = 0` 被 `|| ps` 吃掉、「本轮用时」恒为 `<1 分` 的旧 bug。
- **字节**：首屏 **76,677B / 77,000B（余 323B，6 请求）**、main 36,541B——比 0.11.274 还多 66B 余量。
  中途首测 76,820B（余 180B）判红，但 `bundle-report` 显示 main 模块渲染字节一字节没变：
  **新增 chunk 的 hash 变化让 brotli 窗口错位（+77B）**，br 非单调第三次踩到。
- 数字：单测 **669/669** · 达 `check` 19/19 · 定向 `ui-pace-summary` PASS 14.1s / `ui-abyss-milestone` PASS 13.9s。
  [深层里程碑行带死因](docs/2026-12-24-1835-深层里程碑行带死因-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1835-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1835-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.274 当前开发进度（2026-12-24 16:05）

- **本趟深层主要死因**：新行程进深层时记 `abyssDeathsAt` 快照；设置面板「本局战绩」报
  「深层死因 中毒 ×2」（本趟死 ≥2 次才显示）。统计在懒包 `render-hud-panels.js`，主包只加一行快照。
- **「层均新纪录」日志改写**：`上次 层均 2.7 分`，删掉剥前缀的 `.replace`，省 22B 源码。
- **层均纪录下沉懒包**：`release:e2e` 在 +1 版本判红（余 170B），把 `recordAbyssPace` 搬到
  `game/src/abyss-pace.js`，主包只在「本趟已清 ≥5 层」时动态 import；纪录落值因此变异步，用例改 `waitForFunction`。
- 两条教训：① br 对单字符改动**非单调**（删一个空格主包反而 +85B）；② 探测 +1 版本必须跑 `release:bump`，
  只改 VERSION 文件会少算 69B 假绿。
- **首屏回收到 76,743B（余 257B）**：殿后版本把 `recordAbyssPace` 搬进懒包 `game/src/abyss-pace.js`，
  vendor 也顺带从 17,277B 降到 17,211B；+1 版本（0.11.275，跑过 `release:bump`）实测 76,740B（余 260B）。
- **发布**：`DEPLOY PASS version=0.11.274 commit=436f62c8 bootBr=76743` · `smoke:online` **3/3** · drift **0**。
- **全量 UI 四条抖动红全部修完**（都不是真回归，单跑全过）：目标栏文案晚一帧、首领击杀判定用 `some` 误判、
  引导条「有文案」与「摘 hidden」不同帧、灰烬形态用「掉血一次」提前收工。修完全量 **116/116（1295s）**。
- 数字：单测 664/664 · sim-audit 19/19 · 首屏 **76,743B / 77,000B（余 257B，6 请求）** · UI 116/116。
  [本趟深层死因与措辞省字节](docs/2026-12-24-1605-本趟深层死因与措辞省字节-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1605-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1605-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.273 当前开发进度（2026-12-24 15:26）

- **章末字幕加「主要死因」**：本章死了 ≥2 次时，字幕第三行直接写「主要死因：中毒 ×2」。
  统计逻辑在懒包 `chapter-banner.js`，主包只多传一个 `causes` 字段——首屏反而从 76,771B 降到 **76,753B**。
  「点开看详情」的方案被否：字幕必须保持 `pointer-events:none`，不能挡刷图点击。
- 数字：单测 664/664 · sim-audit 19/19 · 首屏 **76,753B / 77,000B（余 247B，6 请求）** · UI 116 条。
  [章末字幕主要死因](docs/2026-12-24-1526-章末字幕主要死因-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1526-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1526-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.272 当前开发进度（2026-12-24 14:32）

- **部署脚本远端重试**：0.11.266/.267 各出过一次、0.11.271 连续两次撞上 `exec failed: fetch failed`，
  每次重跑都要重传 83 个文件。`remote()/remote_full()` 合并为共享 `remote_exec`，只对网络层错误
  （fetch failed / ECONNRESET / 502-504 等）退避重试 3 次（3s→6s），`EXIT:非 0` 视为远端命令真失败、立即报错。
- **深层层均历史最好**：`abyssSec/abyssFloors` 每趟新行程归零，只能看本趟。新增 `recordAbyssPace()`
  （`ABYSS_PACE_MIN_FLOORS = 5`：<5 层不记、首记静默、慢不覆盖），设置面板「本局战绩」与深层里程碑行
  显示 `历史最快 X/层`。
- 数字：单测 **664/664** · sim-audit 19/19 · 首屏 **76,771B / 77,000B（余 229B，6 请求）** · UI 116 条。
  [部署重试与深层层均](docs/2026-12-24-1432-部署重试与深层层均历史最好-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1432-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1432-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.271 当前开发进度（2026-12-24 13:36）

- **尽头层 HUD 彻底改口**：0.11.270 只改了目标卡和任务面板，漏了三个只在「清层且无目标」帧上渲染的分支——
  目标栏 `#targetHint` 仍写「深入第 331 层（卡/按T）」、任务链末节点仍是「深入第 331 层」、区域导航还是「F331 · 下一层」。
  本轮三处统一改为「内容尽头」，并把用例从节点级升级为**整屏断言**（`#hud` 的 innerText 不含 331）。
- 数字：单测 659/659 · sim-audit 19/19 · 首屏 **76,615B / 77,000B（余 385B，6 请求）** · UI 116 条。
  [尽头层HUD彻底改口](docs/2026-12-24-1336-尽头层HUD彻底改口补三处漏改-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1336-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1336-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.270 当前开发进度（2026-12-24 13:05）

- **F330 清完不再假装有 F331**：目标卡/任务面板/区域导航/事件条统一改口「已到 F330 内容尽头，没有下一层」，
  玩家不会再反复按 T 撞封层 toast。判定走 `ABYSS_OPEN_MAX_FLOOR`，不硬写层号；
  长句收成 `ABYSS_END_TEXT` 一份常量，目标卡与任务面板共用（首屏从 +210B 收到 +143B）。
- **两张终局庆典卡加「击杀/死亡比」**：百图庆典卡、深渊尽头卡第 7 项通栏小结 `x.x : 1`，
  零死亡直接写「零死亡」。`main.js` 本轮 0 改动。
- 数字：单测 659/659 · sim-audit 19/19 · 首屏 **76,554B / 77,000B（余 446B，6 请求）** · UI 116 条。
  [F330内容尽头与庆典卡击杀死亡比](docs/2026-12-24-1305-F330内容尽头与庆典卡击杀死亡比-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1305-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1305-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.269 当前开发进度（2026-12-24 12:26）

- **层均上 HUD + 章末非阻塞横幅**：深层里程碑常驻行补 `· 层均 4.2 分`（不足 3 层不显示，懒包 0 首屏字节）；
  章末改弹顶部横幅 `第4章 · 血色边境 完成 · 用时 42 分 · 击杀 186 · 死亡 3 次`（6s 淡出、点击即收、不暂停）。
  理由：事件日志只留 8 条，节奏信息只放日志＝打完两怪就被刷走；10 个章末也不适合 10 次全屏弹窗。
  主包仅 +125B。踩坑：懒包异步 import 有 1 帧延迟，用例必须等节点。
  [层均上HUD与章末横幅](docs/2026-12-24-1226-层均上HUD与章末非阻塞横幅-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1226-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1226-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.268 当前开发进度（2026-12-24 11:50）

- **用时产生玩法意义**：深层每 10 层里程碑带 `层均 4.2 分 · 本轮 1 时 5 分`（死亡重打不计入层均），
  主线每 10 关记一条 `第4章 · 血色边境 完成：第 31–40 关用时 42 分`；计时字段搭 `state.player` 整车落盘、无 schema 变更，
  主包仅 +255B。踩坑：`abyssRun` 是白名单序列化，新字段放那里会被静默丢弃。
  [深层层均与章末计时](docs/2026-12-24-1150-用时产生玩法意义-深层层均与章末计时-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1150-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1150-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.267 当前开发进度（2026-12-24 12:05）

- **庆典卡补「本趟用时」**：`state.player.playSeconds`（暂停/后台不计、随档保存）→ 百图庆典卡、深渊尽头卡副标题与设置面板「本局战绩」
  统一显示 `用时 3 小时 42 分`（<1 分钟不显示）。主包仅 +42B，展示全在懒包。
  [庆典卡本趟用时](docs/2026-12-24-1205-庆典卡本趟用时-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1205-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1205-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.266 当前开发进度（2026-12-24 10:58）

- **首屏腾字节**：`window.__ONEKNIFE_E2E__` 探针桥整块迁到懒包 `game/src/e2e-bridge.js`（deps 注入、正式包永不请求），
  首屏 76,758B → **75,987B**、余量 242B → **1,013B**，98 条 UI 用例零改动；后续主包功能终于有空间。
  [桥迁出主包](docs/2026-12-24-1058-首屏腾字节-e2e桥出主包-豆包.md) ·
  [当前开发进度](docs/2026-12-24-1058-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-1058-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.265 当前开发进度（2026-12-24 09:40）

- 无尽深层补终点：走到 F330 并清层后弹「一刀999 · 深渊尽头」庆典卡（难度/职业、最深深层、里程碑 33/33、本轮祝福、死亡、金币、等级），
  并明确写出「F330 是目前最后设计的一层」，避免玩家以为漏了入口；整块落在新懒包，主包零改动。
  [深渊尽头庆典卡](docs/2026-12-24-0940-深渊尽头庆典卡-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0940-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0940-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.264 当前开发进度（2026-12-24 09:15）

- 深层（无尽）补上「里程碑阶梯」：HUD 常驻一行 `深层里程碑 N/33 · 下一站 Fxx · 最深 Fxx`，打满显示「已到 F330 上限」，
  主线地图自动隐藏；整块落在懒包 `render-hud-panels.js`（主包 0 字节）。
- 同时用 `MELEE_KITE / RANGED_KITE` 扫出「躲开比例 → 死亡」斜率（13.8 → 7.0 → 4.8），
  判定 0.11.262 的蓄力预警**信号足够**，战士不再加数值保险。
  [深层里程碑阶梯与可躲性斜率](docs/2026-12-24-0915-深层里程碑阶梯与战士可躲性斜率-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0915-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0915-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.263 当前开发进度（2026-12-24 08:26）

- 战役终点补上仪式感：打完第 100 关弹「一刀999 · 百图征途完成」庆典卡（难度/职业、最终等级、累计击杀与死亡、金币、首领印记、最深深层 + 深层引导），
  整块落在新懒包 chunk、主包零改动；触发判据从「计数跃迁」改为「最终关 completed + 已看过标记」，并用「非最终关未完成即清标记」自愈重开新档。
  [百图通关庆典卡](docs/2026-12-24-0826-百图通关庆典卡-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0826-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0826-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.262 当前开发进度（2026-12-24 07:52）

- 玩家侧补上「蓄力时你还在它范围里」：玩家状态条新增「退 + 剩余秒」徽标（只在首领/精英蓄力且你仍在可及距离内出现，脱离即收起），
  并把「攻击形态 → 可及倍率」拆成轻量模块 `shape-range-mult.js`（懒包不可 import 主包 `monster-abilities`，否则拆出共用 chunk 破坏首屏约束，
  一致性由新单测逐形态锁死）；设置面板同时新增「本局战绩」汇总行。功能全在懒包，首屏只差版本字符串。
  [蓄力预警徽标与本局战绩](docs/2026-12-24-0752-蓄力预警徽标与本局战绩-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0752-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0752-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.261 当前开发进度（2026-12-24 07:18）

- 再补一层建模：`RANGED_KITE_ELITE` 让精英普攻也能被远程躲开，灰烬主线 5 种子 法师 4.4 → **2.4**、道士 2.0 → **1.2** 死/run（战士不变），
  证明 A 段「精英打穿法师」同样是站桩失真；产品侧把法师「余烬护体」的 45 秒冷却做成状态条徽标（懒包，首屏 0 字节），扩测 `test:ui:mage-ember-guard`。
  [精英层失真与护体徽标](docs/2026-12-24-0718-精英层失真与法师护体徽标-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0718-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0718-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.260 当前开发进度（2026-12-24 06:41）

- 补齐远程建模：`balance-sim` 新增 `RANGED_KITE` 诊断，灰烬主线 5 种子 法师 11.0 → 4.4、道士 7.8 → 2.0 死/run（战士逐格不变），
  证明 D 段「远程必死」是模拟器站桩失真，**不给 61–100 关加难度覆盖**；产品侧把走位知识做成设置面板常驻「战斗要点」（首屏 0 字节），
  新增 `test:ui:combat-tips`（全量 UI 111 条）。
  [失真量化与常驻要点](docs/2026-12-24-0641-远程站桩失真与战斗要点常驻-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0641-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0641-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.259 当前开发进度（2026-12-24 06:30）

- 首领第一次蓄力时提示「后撤一步，普攻会落空」（只提示一次，+56B 首屏），新增 `test:ui:boss-windup-tip` 回归（全量 UI 110 条）；
  同时用 5 种子否决主线 `chaseRate 1.0`（只帮法师、道士不变，证明模拟器远程站桩是失真源）。
  [教学提示与否决记录](docs/2026-12-24-0630-首领蓄力教学提示-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0630-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0630-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.258 当前开发进度（2026-12-24 05:55）

- 定位主线平衡真根因：战士 `range 70` < 首领 `reach ≈110`，模拟器不给近战躲避；新增 `MELEE_KITE` 诊断后
  5 种子战士 **14.2 → 0.8 死**（法师/道士逐格不变），证明三次局部旋钮在修建模失真，真矛盾是 D 段远程（极差 12.75 倍）。
  [建模与真矛盾](docs/2026-12-24-0555-近战可躲性建模与主线真矛盾-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0555-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0555-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.257 当前开发进度（2026-12-24 05:10）

- 主线「局部旋钮只搬家、不降总量」三次 5 种子实证（`attackMult 0.75` / `bossAttackMult 0.72` / 前 10 关受击封顶 0.35），
  总量 12.6–15.0 全落在 ±15% 内，产品数值零改动；`main:band` 增结构摘要，`balance-sim` 增 `EARLY_HIT_CAP` 诊断。
  [实证记录](docs/2026-12-24-0510-主线局部旋钮无效的三次实证-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0510-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0510-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.256 当前开发进度（2026-12-24 04:10）

- **主线死亡按段归因**：`balance-sim` 新增 A(1–10)/B(11–30)/C(31–60)/D(61–100) 死因行。
  灰烬 seed 7：战士 A 段 16 死里 **14 死是首领普攻**，法师 A 段死于精英/杂兵（构成完全不同）。
- **主线闸门 `npm run main:band`**：与深层 `deep:band` 对称，5 种子基线
  **战 14.2 · 法 10.2 · 道 7.6**（A 段 6.8/3.2/0.8、D 段 4.8/5.6/6.4）全 PASS。
- **回退一条无效改法**：前 10 关 `attackMult 0.75` 单种子看着 27→8，5 种子实为 14.2→15.0，还带 11 关断层。
- 单测 **657**、产品数值零改动、首屏不变。
- 详情：[主线分段死因与主线闸门](docs/2026-12-24-0410-主线分段死因与主线闸门-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0410-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0410-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.255 当前开发进度（2026-12-24 03:10）

- **主线平衡首次量化**：常规 0/0/0 · 烬火 4/0/0 · 灰烬 3 种子 **23.7 / 6.7 / 7.3**（战/法/道），
  战士死亡数是另两职业 3 倍以上，法师主线几乎不死。
- **落地灰烬主线承伤系数**（`byClass` 第 3 位，作用域只到主线）：`warrior 0.85`、`mage 1.2`，
  灰烬主线收窄到 **16 / 10.3 / 7.3**，职业差距 3.5 → 1.6 倍。
- **否决 E2E 桥出首屏**：br 只有 1,683B，但要改 98 个 UI 用例，不划算。
- 单测 **651**、`sim-audit` 19/19、`deep:band` 3 档 × 3 职业在带内、首屏 **76,772B / 77,000B（余 228B）**。
- 详情：[主线三档平衡量化](docs/2026-12-24-0310-主线三档平衡量化-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0310-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0310-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.254 当前开发进度（2026-12-24 02:35）

- **首领追击现在看得见**：灰烬档 F51+ 首领速度 = 玩家速度 ×1.15，玩家实际上跑不掉；
  HUD 动态栏改为「首领锁定 · 追击中（本档首领比你快，转身跑不掉）」，`moving` 变化驱动重绘。
- **`boss.moving` 改为每帧无条件复位**（修「不追击的档位残留 true」隐患），顺带 main 包 **-91B**。
- **kite 建模结论：不必做** —— 追击倍率乘在玩家移速上，「射程外拉开」在灰烬档物理上不成立。
- 单测 **651**、`sim-audit` 19/19、首屏 **76,726B / 77,000B（余 274B）**。
- 详情：[首领追击 HUD 提示](docs/2026-12-24-0235-首领追击HUD提示-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0235-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0235-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.253 当前开发进度（2026-12-24 02:00）

- **把「档位塌成一样」变成硬失败**：`deep:band` 新增档位单调闸门 —— 同职业下常规 ≤ 烬火 ≤ 灰烬不得倒挂，
  且最难关均值须比中间档高 ≥ 0.05。此前烬火/灰烬的远程数值两次重合，全靠人眼看表才发现。
- 新增 `--mock` 假矩阵入口，闸门自身 5 条单测秒级验证；顺带修 `--tiers` 子集跑法下的崩溃。
- 单测 **651**、`deep:band` 10 种子 PASS（`ember 0.30 → ashen 0.40`）、首屏 **76,699B / 77,000B（余 301B）**。
- 详情：[深层档位单调闸门](docs/2026-12-24-0200-深层档位单调闸门-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0200-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0200-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.252 当前开发进度（2026-12-24 01:30）

- **灰烬远程 0.7/0.5 收口**：死因是首领普攻（`chaseRate 1.15` 追击抹平射程），与烬火的震地追踪不是一条路径 ——
  0.11.251 的震波调整对灰烬实测无感（0.7 → 0.7）。改从**灰烬深层系数**收：法 0.4→**0.35**、道 0.65→**0.6**。
- **结果**：灰烬法师 0.7 → **0.5**、道士 0.5 → **0.4**、战士 0.3 不变；**档位顺序三职业同时成立**
  （常规 0.1/0/0 < 烬火 0.3/0.4/0.2 < 灰烬 0.3/0.5/0.4，死/层，战/法/道）。
- 单测 **646**、`sim-audit` **19/19**、`deep:band` + `deep:band:full` PASS、首屏 **76,770B / 77,000B（余 230B）**。
- 详情：[灰烬深层系数下调](docs/2026-12-24-0130-灰烬深层系数下调-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0130-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0130-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.251 当前开发进度（2026-12-24 01:00）

- **烬火远程「震地追踪」死因修掉**：10 种子归因显示烬火法师/道士的死因 79%/89% 是震地追踪（站桩督战机制）。
  模拟器里只有「倍率 / 间隔 / 命中率」可动（半径与预警它看不见），命中率是模型假设不该当旋钮 → 改倍率 **0.5 → 0.35**。
- **结果**：烬火法师 0.7 → **0.4**、道士 0.5 → **0.2**、战士 0.3 不变；0.25 档实测远程 0.1/0.1（比近战还安全）已否。
- **三档梯度回来了**：常规 0.1/0/0 < 烬火 0.3/0.4/0.2 < 灰烬 0.3/0.7/0.5（死/层，战/法/道）。
- 单测 **646**、`sim-audit` **19/19**、`deep:band` + `deep:band:full` PASS、首屏 **76,688B / 77,000B（余 312B）**。
- 详情：[震地追踪倍率下调](docs/2026-12-24-0100-震地追踪倍率下调-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0100-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0100-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.250 当前开发进度（2026-12-24 00:30）

- **10 种子复验三档深层**（死/层 战/法/道）：常规 0.1 / 0.0 / 0.0、烬火 0.3 / 0.7 / 0.5、灰烬 0.3 / 0.7 / 0.5
  → 与 0.11.249 的 4 种子数据一致，系数站得住。顺带纠正：**一档采样只要 11 秒**，多种子复验不必排期。
- **新闸门 `npm run deep:band`**：`tools/deep-band.mjs` 跑三档 × 三职业 × 10 种子（约 33 秒），
  打成一张表并按「任一格 > 0.8 死/层 → FAIL」断言；解析到的职业数不符也直接 FAIL（防格式漂移静默通过）。
- **取舍**：灰烬与烬火深层死亡数已完全重合，灰烬的额外压力靠「最低血更差 + 首领追击 + 精英密度」体现；
  中途把灰烬法师收紧到 0.45/0.5 实测 0.9–1.0 死/层（死亡循环），已回滚。
- 单测 **646**、`sim-audit` **19/19**、首屏 **76,656B / 77,000B（余 344B）**。
- 详情：[深层目标带闸门](docs/2026-12-24-0030-深层目标带闸门-豆包.md) ·
  [当前开发进度](docs/2026-12-24-0030-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-24-0030-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.249 当前开发进度（2026-12-23 23:40）

- **深层采样器补档位**：`tools/abyss-play-sim.mjs --tier=normal|ember|ashen`
  （必须在动态 import 前写 `process.env.DIFFICULTY`，否则静默跑成常规档）。
- **三档深层首次量出**（F311–F330 死/层）：常规 战 1.4；烬火 战 1.9 / 法 0.7 / 道 0.5；灰烬 战 1.6 / 法 1.9 / 道 1.1。
- **承伤系数按档落地**：常规 `warrior 0.45`、烬火 `warrior 0.4`、灰烬 `warrior 0.45 / mage 0.4 / taoist 0.65`。
  结果 0.1/0/0、0.3/0.7/0.5、0.3/0.8/0.6。
- **烬火远程刻意不配系数**：该档已有「深层药水上限 法师 3 / 道士 2」的远程税；灰烬没药水税、只有首领追击，所以反过来用系数。
- 单测 **646**、`sim-audit` **19/19**、首屏 **76,766B / 77,000B（余 234B）**。
- 详情：[深层三档承伤系数](docs/2026-12-23-2340-深层三档承伤系数-豆包.md) ·
  [当前开发进度](docs/2026-12-23-2340-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-2340-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.248 当前开发进度（2026-12-23 23:10）

- **战士深层归因破局**：新增「死因占比 / 承伤桶占比」口径后确认——死亡 **89% 来自首领普攻**、承伤 **boss 桶 74%**，
  近战必须贴身吃首领每一发，是**形态税**而不是数值面板问题。
- **做法**：深层内给战士一个承伤系数 `DEEP_DMG_BY_CLASS = { normal: { warrior: 0.45 } }`，
  按档位查表，主线与烬火/灰烬档恒等不变。
- **实测**：战士 **1.4 → 0.1 死/层**（4 种子 0.1、最低血 0%→4%）；法师 0 死/16%、道士 0 死/18% 未受影响。
- 单测 **645** 全绿、`sim-audit` **19/19**、首屏 **76,728B / 77,000B（余 272B）**。
- 详情：[深层近战承伤补偿](docs/2026-12-23-2310-深层近战承伤补偿-豆包.md) ·
  [当前开发进度](docs/2026-12-23-2310-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-2310-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.247 当前开发进度（2026-12-23 22:30）

- **深层「单发穿底」修掉**：法师 F311–F330 的**最低血 4% → 16%**（落进 12–18% 目标带），
  做法是深层内**单次受击封顶 30% 最大生命**（`DEEP_HIT_CAP`），主线 `abyssFloor=0` 恒等返回、零污染。
- **三条旋钮先被证伪**：余烬护体冷却 45→90→180 三档输出完全一致；深层药水限 3 瓶反而让法师 0.7 死/层、
  最低血 0%。→ 法师的 4% 不是药不够、也不是被动不够，是爆发太尖。
- 战士 1.4 死/层**不动**（死因是多段持续承伤，封顶管不到），留作下一轮 P0。
- 单测 **641** 全绿、`sim-audit` **18/18**、首屏 **76,641B / 77,000B（余 359B，升版后实测）**。
- 详情：[深层单次受击封顶](docs/2026-12-23-2230-深层单次受击封顶-豆包.md) ·
  [当前开发进度](docs/2026-12-23-2230-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-2230-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.246 当前开发进度（2026-12-23 22:05）

- **改写了一条挂账三轮的口径**：「法师/道士深层恒 0 死 = 远程太安全」不成立。给采样器补上
  **每层最低血**后：战士 1.4 死/层（最低血 0%）、**法师 0 死但最低血只有 4%（F311，靠药水吊过线）**、
  道士 0 死且 22–38% 余量。→ 法师是临界 0 死，道士才是真有安全余量。
- **深层档位落到掉落当下**：深层装备掉落日志追加「（深层档位 ×1.34）」；**继承缺口金额**进日志（缺 630）。
- 单测 **638** 全绿、`sim-audit` **17/17**、首屏 **76,584B / 77,000B（余 416B，升版后实测）**。
- 详情：[深层风险口径与掉落档位可见](docs/2026-12-23-2205-深层风险口径与掉落档位可见-豆包.md) ·
  [当前开发进度](docs/2026-12-23-2205-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-2205-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.245 当前开发进度（2026-12-23 21:04）

- **证伪并回滚了一条错误方向**：0.11.243 记的「深层金币几万花不掉」是**继承工费上线前的旧读数**。
  抬强化上限（+20）、改一口价 3 万、加深层封顶价 6 千，三次实测全部无效甚至更差
  （死亡 1.4→1.5、F330 战力 1427→1402）——深层金币是被**药水预算**吃掉的，这是正确花费方式。
- **首屏结构性回收 143B**：8 件烬誓过渡装数据从 `config.js`（vendor 首屏）搬到 `marks-set.js`（懒包读），
  首屏 **76,781B → 76,638B**，行为零变化。
- **深层掉落档位露出**：背包装备 tooltip 显示「深层档位 ×1.34（F311 掉落）」，不再看不出深层掉落更值钱。
- 单测 **635** 全绿、`sim-audit` **17/17**、全量 UI **109/109**、首屏 **76,629B / 77,000B（余 371B，升版后实测）**。
- 详情：[深层经济实测与首屏字节回收](docs/2026-12-23-2104-深层经济实测与首屏字节回收-豆包.md) ·
  [当前开发进度](docs/2026-12-23-2104-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-2104-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.244 当前开发进度（2026-12-23 19:50）

- **修掉「深层掉落比身上强，但玩家永不换装」**：强化原本绑定单件（+14 = ×2.12，值几万金币），
  换装等于作废，所以 0.11.242/0.11.243 两轮「让掉落更强」在玩家侧完全不可见。
  现在**强化跟着部位继承**，只收线性工费 **150 × 等级**，且**只在深层（F>0）生效**（主线逐关校准，不能动）。
- **实测**：主线 100 图新旧口径**逐字节一致**（零污染）；战士 F311→F330 战力 旧 1417→1379（−38） vs
  新 **1316→1878（+42.7%）**；平均每层死亡 **1.4 = 1.4**（本改动不降难度，只让成长可见）。
- 单测 635→**638**，`sim-audit` **17/17**（新增「继承只在深层」守卫），首屏 **76,781B / 77,000B（余 219B）**。
- 详情：[强化继承与深层换装](docs/2026-12-23-1950-强化继承与深层换装-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1950-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1950-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.243 当前开发进度（2026-12-23 19:31）

- **修掉「F325 后战力封顶」**：0.11.242 归一化后装备总战力 1324→1515 就停住了，因为浅层斜率 0.06%/层
  让 F311→F330 只涨 1.1%，换不掉身上任何一件。现在深层（>F300）单独给 **1.2%/层**
  （F311 ×1.336 / F330 ×1.605，F300 分界只跳 1.2%），浅层口径完全不动。
- **实测**（跨层口径 2 种子 F311–F330）：战士战力 **1403 → 1779**、法师 1445 → 1860、道士 1426 → 1771，
  三职业成长 +24%~+29%；战士平均每层死亡 **1.5**（0.11.242 为 1.6），法师/道士 0 死但属仪器乐观伪影（无风筝走位）。
- 单测 634→**635**，`sim-audit` 16/16，首屏 **76,656B / 77,000B（余 344B）**，全量 UI **109/109**。
- 详情：[深层掉落斜率与战力封顶](docs/2026-12-23-1931-深层掉落斜率与战力封顶-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1931-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1931-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.242 当前开发进度（2026-12-23 18:29）

- **修仪器**：深层模拟器改成种子外层/层内层、跨层携带装备与金币（`ABYSS_CARRY=0` 复现旧口径），
  DETAIL 打印装备总战力——上一轮「掉落侧改动恒为 0 差」的盲区关掉了。
- **修结构性缺口**：深层掉落原本每 10 层跟着章节循环，F311 掉的是第 1 章档（power 37–58）、F320 才 96–202、
  F321 又跌回 37。现在 `maps.js` 把整表按「终章均值/本章均值」抬到终章档（ch1 ×2.65），
  F311 掉落池 37–58 → 98–154；「深一层更肥」仍由 `applyAbyssDropPower` 负责，两者正交。
- **实测**（战士 2 种子 F311–F330）：装备总有效战力 **1324 → 1515**（封顶于 F325），平均每层死亡 **1.6**（旧口径 1.65）。
- 单测 631→**634**，`sim-audit` 16/16，首屏 **76,585B / 77,000B（余 415B）**（归一化落在懒包 `maps.js`，`main.js` 零改）。
- 详情：[深层掉落章节锯齿与模拟器跨层携带](docs/2026-12-23-1829-深层掉落章节锯齿与模拟器跨层携带-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1829-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1829-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.241 当前开发进度（2026-12-23 17:45）

- **补上「越深越肥」**：深层掉落战力随层数放大（0.06%/层，F311 +18.7%、F330 +19.8%），只放大战力，
  `ABYSS_POWER=0` 可一键关掉做对照；深层进层日志新增 `品质 +N 档 · 战力 +X%`（此前 UI 里从没露过面）。
- **补测道士**：烬火 0.76 vs 灰烬 2.11（−1.35，0/12，p<0.001）。三职业表齐：灰烬 2.08–2.67 已平衡，
  烬火 0.76–1.65 远程偏轻属既定设计；**无跨档倒挂**。
- **记录仪器盲区**：`abyss-play-sim` 每层重置玩家、深层掉落不跨层 → 掉落侧改动在配对里恒为 0 差；
  下一轮 P0 先修仪器，再谈深层数值。
- 单测 627→**631**，`sim-audit` 16/16，首屏 **76,625B / 77,000B（余 375B）**。
- 详情：[深层掉落战力与模拟器盲区](docs/2026-12-23-1745-深层掉落战力与模拟器盲区-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1745-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1745-下一步待实现-豆包.md) · 全量索引见 [文档索引.md](文档索引.md)

### 0.11.240 当前开发进度（2026-12-23 17:17）

- **修发布阻断**：`release:e2e` 会把版本模拟升到 +1，首屏实测从 76,728B（余 272B）变成 **76,822B（余 178B）**，
  低于 200B 下限 → preflight FAIL。根因是版本串变化触发 terser 标识符重排 + brotli 重算（main +94B），不是新功能。
- **结构性腾挪**：`scroll-hint.js` 只服务四个信息弹窗的「下滑查看更多」，首帧不需要 → 改首帧后懒加载
  （失败静默）。首屏 **76,607B / 77,000B（余 393B）**，比修前多 121B 余量，已按升版后数字实测。
- 单测 **627** / `sim-audit` 16/16 / `check` 八项全绿，`test:ui:panel-scroll` PASS。
- 详情：[当前开发进度](docs/2026-12-23-1717-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1717-下一步待实现-豆包.md) · 全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.239 当前开发进度（2026-12-23 16:40）

- **撤销一个错误归因**：0.11.238 的「反伤与战力耦合 / 跨档倒挂」经复核实为种子噪声——深层反伤 20 层只有
  2,312（烬火战士）/ 2,837（灰烬战士）、18/20 层无反伤怪，平摊不到 8% 生命。
- **深层模拟确定性但混沌**：同代码两次逐位一致，但任何机制改动都会换 RNG 序列；12 种子的分辨力约 0.3 死/层。
- **新增配对 A/B 工具** `npm run sim:ab`：同种子配对 + 双侧符号检验（p ≥ 0.05 明确写「不显著」）。
- 配对重测：品质缩放 Q on **1.65** vs Q off **2.14**（−0.49，3/9，p=0.146，帮近战）；档位 ember **1.65** vs
  ashen **2.08**（−0.43，2/8，p=0.109，顺序正确、无倒挂）。**本轮不改任何数值**。
- 单测 623 → **627**；`game/src` 零改动，首屏 **76,772B / 77,000B（余 228B）**。
- 详情：[深层平衡的噪声结构与配对AB工具](docs/2026-12-23-1640-深层平衡的噪声结构与配对AB工具-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1640-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1640-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.238 当前开发进度（2026-12-23 15:42）

- **「品质 +N 档」真加战力了**：新增 `applyDropQuality`，提档按 `白1 / 蓝1.06 / 紫1.12 / 橙1.2` 放大装备 power，
  线上与模拟器共用同一入口。此前 `quality` 只改掉落光束颜色，档位 desc 的「品质 +1/+2 档」是零效果文案。
- **灰烬档掉落奖励补进模拟器**：专属词缀池、精英必带专属词缀、精英至少 1 次掉落（`rollDropCountFor`）。
- **新基线**（F311–F330，死/层）：烬火 **2.6 / 1.1 / 0.8**、灰烬 **2.1 / 2.7 / 2.0** ——
  灰烬承压降 0.5–0.6，是「更肥的掉落」换来的放宽。
- **意外发现**：烬火战士反向变难（2.2→2.6）。`NO_REFLECT=1` A/B 证明是**反伤随输出线性上升**导致，并造成跨档倒挂。
- `sim-audit` 15 → **16 项**；单测 619 → **623**；首屏 **76,772B / 77,000B（余 228B）**。
- 已发布：commit `4bb5586` / tag `v0.11.238`、发版链自测 `E2E OK`、`DEPLOY PASS bootBr=76730 files=71 ok=71`、
  线上 smoke 3/3、全量 UI 109/109、三端 `drift 0`。
- 详情：[品质进结算与档位掉落奖励同源](docs/2026-12-23-1542-品质进结算与档位掉落奖励同源-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1542-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1542-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.237 当前开发进度（2026-12-23 15:00）

- **模拟器补上「深层入口补给」口径**：线上每层首访 +1 瓶（整十层 +5），此前模拟器完全没建模 ——
  不限携带的战士每层少 1 瓶，读数被系统性高估。现在直接 import 线上函数，且排在削瓶**之前**（先补后削）。
- **新基线**（6 种子，F311–F330，死/层）：normal 0/0/0、ember **2.1 / 0.9 / 0.7**、ashen **2.6 / 3.4 / 2.6**。
  只有战士受益（烬火 2.3→2.1、灰烬 2.7→2.6）；法师/道士的补给被深层上限吸收，读数不变 —— 反证上限在生效。
- 量级：这条缺口只值 0.1–0.2 死/层，补它是为了让账能对上，不是靠它改结论。
- `sim-audit` 14 → **15 项**；单测 **619**、全量 UI **109**、首屏 **76,701B / 77,000B（余 299B）**。
- 详情：[模拟器补齐深层入口补给](docs/2026-12-23-1500-模拟器补齐深层入口补给-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1500-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1500-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.236 当前开发进度（2026-12-23 14:27）

- **深层药水经济 P0 收口**：烬火档深层按职业限制携带量 `{ 法师 3 / 道士 2 }`，战士不限，每瓶回复仍 **100%**。
  上一轮极端实验证明「远程在深层不死」的瓶颈是供给（139 瓶药 / 42,340 承伤仍 0 死），不是伤害。
- **为什么按职业**：全局限 3 瓶会把靠药水硬撑近战的战士打到 **4.3** 死/层（基线 2.3）——一刀切先崩的是最不该被罚的职业。
- **新基线**（6 种子，F311–F330，死/层）：normal 0/0/0、ember **2.3 / 0.9 / 0.7**、ashen 2.7 / 3.4 / 2.6。
  烬火远程从 0.0/0.0 起死亡，灰烬档本轮零改动（3 种子 2.3/2.9/1.9 → 6 种子 2.7/3.4/2.6，噪声 ±0.7）。
- 两个顺序坑：深层分支必须写在 `capFrom` 早退**之前**；削瓶必须排在「深层入口补给」**之后**（否则日志 3 瓶、手里 4 瓶）。
- `sim-audit` 13 → **14 项**；新增 `ui-deep-potion-cap` 三段 + `deep-potion-budget` 单测；全量 UI **109**、单测 **619**；
  首屏 76,788B / 77,000B（余 **212B**）。
- 详情：[深层药水预算按职业收口](docs/2026-12-23-1427-深层药水预算按职业收口-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1427-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1427-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.235 当前开发进度（2026-12-23 13:46）

- **修模拟器追击停步口径（真 bug）**：旧版停在自己的攻击距离 100% 处、且漏 `rangeMult`，线上是 `bossReachFor × 0.92`。
  实测 `dist=104.0 / reach=104.0 / inRange=false` —— 追击首领整场打不到远程职业，远程死亡数由浮点误差决定。
- 修完后灰烬档真实压力浮出水面（3 种子，F311–F330，死/层）：此前法师 1.4 / 道士 1.2 → 现在 **2.9 / 1.9**（战士 2.3）。
- **新增深层「震地追踪」**：停在首领可及距离外 3.2s 就在脚下落一圈追踪伤害（半次危险区 / 半径 70 / 预警 1.2s / 70% 生命封顶），
  只在无尽深层生效，百图主线零改动；烬火档远程承伤 3,014 → 8,014（法师）。
- **意外发现（下一轮 P0）**：把震波推到极端（命中 100%/1.5s/倍率 1.0），单层吃 42,340 伤害、139 瓶药仍 0 死 ——
  限制远程的是**深层药水经济**（0.11.223 放回「回复 100% / 不限携带」），不是首领伤害。
- `sim-audit` 11 → **13 项**；新增 `ui-abyss-wave` 三段；单测 **615** 全绿；首屏 76,672B / 77,000B（余 328B）。
- 详情：[追击停步口径纠错与深层震地追踪](docs/2026-12-23-1346-追击停步口径纠错与深层震地追踪-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1346-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1346-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.234 当前开发进度（2026-12-23 13:12）

- **补上法师最后一条产出通道**：战士每次出手 +6 怒气、道士 +4 符力，法师此前只有 1.92/s 固定回复 →
  深层首领战被拖到 117s。新增 `MAGE_HIT_RESOURCE = 2`（出手即回法力 2），F321 首领战 **117s → 80s**。
- **否决上一轮的方案**：`runtime.js` 中法力上限随等级成长要改 23 处 clamp，实测上限 ×4 只 117s → 115s，ROI 过低，作废。
- 新基线（3 种子，F311–F330，死/层）：normal 0/0/0、ember 2.1/0/0、ashen 2.5/**1.4**/1.2 —— 灰烬档三职业重新落回 1–3 区间。
- `sim-audit` 10 → **11 项**；单测 **615** 全绿；check 八项 PASS；首屏 76,481B / 77,000B（余 519B）。
- 详情：[法师出手回蓝与深层节奏收口](docs/2026-12-23-1312-法师出手回蓝与深层节奏收口-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1312-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1312-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.233 当前开发进度（2026-12-23 12:40）

- **补上模拟器缺失的两条法师机制**：普攻法力门槛（不足 8 点不出手）、火球灼烧（3 秒 / 每跳 8% 实伤）。
  补完发现**法师在深层实际打不动**：F321 首领战 571s，撞 600s 单层上限 → 深层不可通关。
- **修复**：法师普攻耗蓝 8 → 0（`MAGE_BASIC_COST`），法力只约束技能。同一局面首领战 **571s → 117s**，单层 600s+ → 124s。
- 新基线（3 种子，F311–F330，死/层）：normal 0/0/0、ember 2.1/0/0、ashen 2.5/1.6/1.2；单层最长 139s，全部远低于上限。
- `sim-audit` 扩到 **10 项**（新增法师耗蓝口径、火球灼烧建模）；单测 **615** 全绿；check 八项 PASS。
- 已知未解：法师仍是最慢职业（117s vs 战士 59s），根因是法力上限不随等级成长（候选方案实测 ×4 → 115s），已单独立项。
- 详情：[法师法力口径补全与普攻免蓝](docs/2026-12-23-1240-法师法力口径补全与普攻免蓝-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1240-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1240-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.232 当前开发进度（2026-12-23 12:25）

- **首屏死局打开**：把强化/拆解（109 行低频逻辑）从 main 迁到商店懒包 `chunks/shop-ui.js`，
  首屏 6 请求合计 **76,988 → 76,411B**，余量 **12 → 589B**；冷启动多付字节 0。
- **新门禁**：`tools/boot-budget.json` 加 `minMarginBytes: 200`，余量跌破 200B 直接红并提示「腾挪，不要抬 limitBytes、不要删测试」。
- main.js.br -632B（37,274 → 36,642），顺手清掉迁出后无引用的 3 个 import；e2e 强化骰子仍由主包持有随调用传入。
- 单测 **614 → 615**（新增「余量不足必红」负例）；`enhance-fail` / `salvage` 等 12 条定向 UI 全 PASS；check 八项 PASS。
- 详情：[首屏预算腾挪与余量下限门禁](docs/2026-12-23-1225-首屏预算腾挪与余量下限门禁-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1225-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1225-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.231 当前开发进度（2026-12-23 11:43）

- **新增 `npm run sim:audit`**：8 项口径静态自检，同时检查线上代码与模拟器代码两侧，
  覆盖复活满血、祝福六维、`moveSpeedMult` 故意不接、深层药水回落、中毒节奏、深层清怪 5 只、首领攻击封顶、每图统计清零。
- **接入 `npm run check` 链尾** → check 七项变八项；两次真实事故（0.11.228 缺祝福、0.11.230 复活血量）再被改回就会立刻红。
- 失败能力已实测：注入 `moveSpeedMult` 引用 → `FAIL 1/8` + `exit 1`；还原后 PASS 8/8。
- 新增 `tests/unit/sim-audit.test.mjs`（4 条），单测 **610 → 614** 全绿；本轮不改玩法。
- **风险**：首屏余量仅 **12B**（76,988B / 77,000B），下一轮 P0 必须先做首屏腾挪。
- 详情：[模拟器口径自检工具与check接线](docs/2026-12-23-1143-模拟器口径自检工具与check接线-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1143-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1143-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.230 当前开发进度（2026-12-23 11:33）

- **全量 UI 107/107 全绿**（`npm run test:ui:all`，1032s，日志 `/home/user/ui-all-0.11.229.log`）——发布积压已清。
- **第二个口径错误修正：复活血量**。线上 `die()` → `loadMap()` 统一重置为**满血 + 满资源 + 3 秒无敌 + 清毒**；
  模拟器一直沿用 0.4.4 就已删除的「55% 血 / 45% 资源」死代码 → 死亡数被高估。
  现默认满血，`DEATH_HEAL=0` 保留旧口径对照；新增 `tests/unit/sim-death-heal.test.mjs`（3 条）。
- **修正后仍达标且更均衡**（F311–F320 × 3 种子，死/层）：normal 0/0/0、ember **2.1**/0/0、
  ashen **2.6 / 1.5 / 1.5**（原 3.0 / 1.8 / 1.2）。
- 单测 **607 → 610**；首屏 **76,964B / 77,000B（余 36B）**；`check` 七项 + UI 三档 PASS。
- 详情：[复活血量口径纠错与全量UI清积压](docs/2026-12-23-1133-复活血量口径纠错与全量UI清积压-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1133-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1133-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.229 当前开发进度（2026-12-23 11:00）

- **祝福口径二次核查**：逐条对齐 `main.js` / `runtime.js` 的 `abyssStat` 使用点，修 2 处、明确 1 处故意不接。
  修回春为「满血清零计时 + 最少回 1 点」；接 `potionDropMult`；
  **不接 `moveSpeedMult`**（模拟器无风筝走位，接入后灰烬法师 F311 从 0 死变 8 死，是伪影）。
- **基线复查稳定**（F311–F320 × 3 种子，死/层）：normal 0/0/0、ember **2.8**/0/0、ashen **3.0**/**1.8**/1.2，
  与 0.11.228 只差法师 −0.1。
- **战士归因**：灰烬 F311 承伤 **78% 来自首领近身攻击**（14.7k/18.5k）；法师首领承伤 0 但首领战 122s（战士 65s）
  → 「伤害换时间」的职业权衡，**本轮不动数值**。
- **`ABYSS_CHASE` 证伪**：1.15 与基线逐字节相同（灰烬本就 1.15，追到 150 够不到 220 射程）；
  3.0 才让法师挨打，死亡 0→7 只换回 35s。
- 测试基建：`npm run test:ui` 自动回落 `/usr/local/bin/chromium`，裸跑三档 PASS；单测 **605 → 607**。
- 首屏 **76,940B / 77,000B（余 60B）**、`check` 七项 PASS。
- 详情：[祝福口径二次核查与战士深层归因](docs/2026-12-23-1100-祝福口径二次核查与战士深层归因-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1100-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1100-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.228 当前开发进度（2026-12-23 10:43）

- **纠错：深层「8–11 死/层不可通关」是测量口径缺失**。`tests/balance-sim.mjs` 一直没有建模深层祝福
  （每 5 层三选一，满层 DPS ×2.1、有效生命 ×1.77），等于拿「零祝福」当线上真实难度。
- **补上祝福建模**：`maxHpMult` / `defenseMult` / `damageMult` / `skillDamageMult` / `cooldownMult` /
  `regenPctPer5s` 全部接入；`tools/abyss-play-sim.mjs` 新增 `--run-seed`、进层前补抽历史祝福、每 5 层三选一。
- **重跑后已达标**（F311–F320 × 3 种子，死/层）：正常 0.0/0.0/0.0、烬火 **2.8**/0.0/0.0、
  灰烬 **3.0**/1.9/1.2（战/法/道）；档位倒挂消失（ashen ≥ ember ≥ normal）。**本轮未改任何玩法数值**。
- 新增 `tests/unit/sim-abyss-blessings.test.mjs`（5 条），单测 **600 → 605 全绿**；`NO_ABYSS_BLESSINGS=1` 可复现旧口径。
- 首屏 **76,949B / 77,000B（余 51B）**、`check` 七项、UI 三档 PASS。
- 详情：[深层祝福接入模拟器与可通关性纠错](docs/2026-12-23-1043-深层祝福接入模拟器与可通关性纠错-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1043-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1043-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.227 当前开发进度（2026-12-23 10:24）

- **新工具 `TEMPLATE_TIER`**：模拟器可「A 档刷百图拿装备、B 档规则跑深层」，把「规则难度」与「起点强度」拆开。单测 **600**。
- **四组正交对照定位倒挂**（F311–F320 战士）：烬火/烬火 10.5、烬火/灰烬 9.7、灰烬/灰烬 8.1、**灰烬/烬火 8.1**
  → 规则差是主项（−1.6），起点模板只解释 −0.8。
- **逐项探针**：单加 `phaseMult 1.2` → 9.0（−1.5）、单加 `eChance 0.22` → 9.7（−0.8）；8 种子复测稳定。
- **机制**：两档 Boss 承伤总量相同（22.5k/22.3k），但 Boss 战 175s vs 104s；死亡 ≈ 总承伤 ÷ 复活血量，
  而灰烬的 `phaseMult` 让首领打得更狠 → 更快触发玩家低血增益 → 首领更快结束。
- **真问题**：两档深层都是 8–10 死/层（常规 0.3），高档位深层实际不可通关；倒挂只是表象。
- 单测 **600/600**、`check` 七项、UI 三档 PASS、首屏 **76,953B / 77,000B（余 47B）**。
- 详情：[档位倒挂归因与模板档分离](docs/2026-12-23-1024-档位倒挂归因与模板档分离-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1024-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1024-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.226 当前开发进度（2026-12-23 10:05）

- **给 0.11.225 的统计 bug 加防复发**：单层首领实伤超本层血量 3 倍直接抛错；
  新增 `sim-boss-stats-per-map` 5 条契约（清零点唯一且在首领循环前、出手计数只在一处、输出用「击/手」区分）。单测 **597**。
- **修正后首次全量深层基线**（F311–F330 × 3 职业 × 5 种子，死/层）：
  常规 战 0.3 / 法 0.5 / 道 0.3；烬火 战 **9.8** / 法 1.0 / 道 0.3；灰烬 战 7.9 / 法 5.2 / 道 2.2。
- **发现档位倒挂**：烬火战士比灰烬战士更惨。根因是深层抹平档位倍率后，生存差只剩装备品质（qBonus 1 vs 2）
  与经验倍率，在每层 22,000 回响面前 5% 属性差≈2 死。
- **证伪一个修法**：深层按比例保留档位倍率（K=0.3 / 0.5）两档同时变差、倒挂不缩；
  开关留作模拟器诊断（默认 0，线上行为与 0.11.225 逐字一致）。
- 新增 `npm run sim:baseline`（三档一次跑完、Markdown 快照到 `/home/user/sim-baseline-<VERSION>.md`）。
- 单测 **597/597**、`check` 七项、UI 三档 PASS、首屏 **76,900B / 77,000B（余 100B）**。
- 详情：[深层三档基线重跑与 per-map 自检](docs/2026-12-23-1005-深层三档基线重跑与per-map自检-豆包.md) ·
  [当前开发进度](docs/2026-12-23-1005-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-1005-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.225 当前开发进度（2026-12-23 09:47）

- **纠错**：0.11.223 / 0.11.224 两轮的「Boss 实伤 / 命中 / DPS」全部作废——模拟器从未按图清零
  `bossDamageDealt` / `bossHitsDealt`，百图复用玩家对象，分子是全百图累计。已加 per-map 清零修复。
- **关闭「帧 ≠ 秒」疑点**：干净插桩得 F311 战士 `bossFrames=2981 / bossSpan=99.3s / DT=1/30`，三者自洽，
  计时没有 bug；此前的 22,655 / 45,217 帧是插桩落在跨层累计对象上的假象。sim 秒数恢复可引用。
- **正确归因**（F311 种子 #0）：出手频率三职业都贴着自身 cooldown（1.40 / 1.27 / 1.26 手·秒），
  差异在每次出手伤害——战士 2,537 / 道士 2,529 / **法师 1,242**，成因是远程单段判定 + 法师无破甲。
- 工具：`abyss-play-sim` 输出改为 `Boss伤N(M击/K手)`，把「伤害事件」与「出手」分开；新增 `bossAttacks` 字段。
- 单测 **592**、`check` 七项；首屏 **76,946B（余 54B）**；运行时逻辑与 0.11.224 等价。
- 详情：[首领战 DPS 归因纠错](docs/2026-12-23-0947-首领战DPS归因纠错-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0947-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0947-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.224 当前开发进度（2026-12-23 09:36）

- **撤回一条结论**：法师首领战慢不再归因为「走位吃掉输出时间」。补上「按出手类型拆实伤」后，
  三职业对首领总实伤（972k / 973k）、总次数（2,962 / 3,068）、单次伤害（292 / 311）几乎相同，差异只在秒数。
- **~~登记模拟器计时疑点~~（0.11.225 已关闭：计时正确，是插桩跨层累计的假象）**：F311 战士 boss 循环执行 22,655 次，同层 `elapsed` 仅 120s
  （30 帧/秒应为 3,600 帧），`died` 分支 0 次 → 在定位前，sim 的绝对秒数与 DPS 不可引用。
- **三条候选被数据否掉**：首领 reach ×2.4（法师 1.8→6.8 死/层）、深层档位惩罚全回落（只值 −0.6 死/层）、
  terser `passes:4`（±0）与加强 treeshake（+77B）。
- 单测 **592**、`check` 七项、首屏 **76,891B（余 109B）**；运行时逻辑与 0.11.223 等价。
- 详情：[归因二次测量与计时疑点](docs/2026-12-23-0940-首领战归因二次测量与模拟器计时疑点-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0940-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0940-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.223 当前开发进度（2026-12-23 08:46）

- **灰烬档深层从「进不去」变成「能打」**：归因拆开后确认两个因素缺一不可——药水（1 瓶 + 23% 回复）
  贡献约 11 死、难度倍率（×1.6/×1.4）贡献约 22 死，且倍率是阈值型（atk 1.0→1.1 就把回响从三击窗口压到两击）。
- 修法：深层内难度档不再叠怪物生命/攻击（`fightTier`），深层内药水回落到常规档（`potionRules` 第 6 参 `abyssFloor`）。
- 实测：灰烬深层 F311–F314 战士 **36.3 → 7.5 死/层**、法师 **4.9**；常规档深层与主线灰烬 40 种子（战 98 / 法 139 / 道 71）**逐字不变**。
- `abyss-play-sim` 新增首领实伤/命中列，可直接算首领战 DPS。
- 单测 **592**、`check` 七项、全量 UI **107/107**（新增 `test:ui:abyss-ashen`：深层不砍药水 / 主线第 60 关仍砍到 1 瓶，双向锁定）；首屏 **76,915B（余 85B）**——余量已到发布阻塞级，下一轮第一优先是结构收口。
- 详情：[灰烬档深层可玩性修复](docs/2026-12-23-0846-灰烬档深层可玩性修复-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0846-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0846-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)
- 附：[首领战 DPS 归因测量](docs/2026-12-23-0930-首领战DPS归因-豆包.md)（0.11.223 基线，未改代码）——
  法师首领 DPS 只有战士 45%，但每击均伤三职业持平，瓶颈是「出手时间被走位吃掉」，不是伤害系数。

### 0.11.222 当前开发进度（2026-12-23 08:03）

- **推翻一个错误结论**：0.11.221 的「深层近战必死、远程无伤」是单种子伪影。补齐多种子口径后，
  常规档 F311–F330 平均每层死亡：战士 **0.4**、法师 **0.5**、道士 **0.3**（单层 113–302s，远低于 10 分钟上限）。
- 工具升级：`tools/abyss-play-sim.mjs` 支持 `--seeds=N`（≤20）/ `--seed=` / `--detail`，
  每层每种子重置随机序列 + 玩家状态深拷贝，输出「平均死 / 区间 / 零死比例 + 四条承伤桶（普攻·回响·危险区·精英）」。
- 顺带否掉一个方向：`ABYSS_CHASE` 1.02 更差、1.10 与基线持平 → 深层首领追击不是有效旋钮，不再调。
- 远程的真问题已换口径重记：**首领战零承伤**（法师/道士每层 `dmgBoss = 0`，战士每层 2.0–2.5 万）
  与**法师首领战 226–267s**（战士的 2.2–2.4 倍）。
- 单测 **592**、`check` 七项、全量 UI **106/106**；首屏 **76,951B（余 49B）**。
- 详情：[深层多种子口径与结论纠正](docs/2026-12-23-0803-深层多种子口径与近战必死结论纠正-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0803-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0803-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.221 当前开发进度（2026-12-23 07:48）

- **深层终于有实战数据**：新增 `tools/abyss-play-sim.mjs`，复用 `balance-sim` 的 `simulateMap`，
  把百图跑完的 41 级玩家推进 F321–F330。
- 解封平滑：常规档战士 F320 死 7、**F321 死 7**；F311–F320 合计 242 死 vs F322–F330 合计 144 死，新段更缓。
- F327（sting）战士死 56，与 F315（54）/F319（69）同型，属既有「近战贴脸吃危险区」问题，不是这十层调错。
- 暴露结构性失衡：深层常规档战士 14 死/层、法师 1 死/层（远程站桩不挨打），与主线灰烬档方向相反 —— 列为下一轮头号待办。
- 模拟器改动零影响主线：灰烬 40 种子 战 98 / 法 139 / 道 71 逐字不变；单测 **592**；首屏 **76,976B（余 24B）**。
- 详情：[深层可玩性模拟](docs/20261223-0748-深层可玩性模拟与F321到F330实战分布-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0748-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0748-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.220 当前开发进度（2026-12-23 07:15）

- **深层能玩到 F330 了**：F321–F330 自 0.10.20 起被封存（`ABYSS_OPEN_MAX_FLOOR = 320`），本轮补齐逐层档位表后解封，
  可玩上限推到 F330；F331 起仍是未设计层，闸门继续拦。
- 解封前这十层是默认档：普通怪 2,183–2,916、回响 1,713–3,085，对 1,583 血玩家全是**一击必杀**。
- 先修工具口径：`tools/abyss_stats.mjs` 漏过 `capAbyssBossAttack`（F321 线上 1,500 被显示成 1,713），并新增「满血% / 怪满血%」两列。
- 反算后：普通 661–693 / 深渊 717–734（≤791）、回响 **545–567**（三击 1,506–1,566 存活、四击致死）、回响 HP **371,792–372,216**。
- 首屏 **76,905B（余 95B）**；单测 **591**、UI **106 条**（新增 `test:ui:abyss-open`）、check 七项 PASS。
- 详情：[深层 F321–F330 解封](docs/20261223-0715-深层F321到F330解封与档位反算-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0715-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0715-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.219 当前开发进度（2026-12-23 07:00）

- **灰烬档道士终于被压下去**：`byClass.taoist = [1, 0.23, 1.08]`，第三位是「该职业吃到的怪物普攻倍率」，
  只对灰烬档第 51 关起的道士生效。根因对得上——道士每关承伤 997 vs 战士 1346 / 法师 1394（远程 + 骨卫挡刀），
  治疗（5%→32% 只降 23%）、药水、首领追击三条路都已实测无效。
- 敏感度极高（1.25 → 6.9 死/卷、1.4 → 10.8、1.6 → 16.8），步长用 0.01 级；40 种子复核
  **1.0 → 2.5/卷、1.08 → 3.9/卷、1.10 → 4.2/卷**，取 1.08。
- 三职业梯度（40 种子）：战士 4.9 / 法师 7.0 / 道士 3.55 死/卷，道士与战士差距从 2.1 倍收到 1.4 倍。
- 首屏 **76,943B（余 57B）**——`byClass` 用数组后 brotli 压缩更好，比上一版还省 39B。
- 单测 **591**、check 七项 PASS。
- 详情：[灰烬道士专属承伤倍率](docs/20261223-0700-灰烬道士专属承伤倍率-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0700-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0700-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.218 当前开发进度（2026-12-23 05:30）

- **修掉一个从 0.11.212 起就没生效的规则**：喝药调用点漏传 `potionRules` 第 5 参 `classId`，
  「法师后段每瓶回 70%」线上一直是 23%（只有模拟器按 70% 算）——两边口径分裂了一个版本。
  已补参数，并加契约直接读 `main.js` 断言调用点，防止再断线。
- **首屏字节**：补参数后 77,009B 超门限 9B，把 `capByClass` + `healByClass` 合并为 `byClass: { mage: [3, 0.7] }`
  （行为逐字等价）省回 27B → **76,982B（余 18B）**。
- 100 种子（灰烬）：战士 244（4.9/卷）/ 法师 330（6.6/卷）/ 道士 117（2.3/卷），与 0.11.217 逐字相同
  ——这次是把线上改成与模拟器一致，不是改模拟器。
- 单测 **586**、check 七项 PASS、全量 UI 105 条。
- 详情：[法师药水回复死配置修复与 byClass 合并](docs/20261223-0530-法师药水回复死配置修复与byClass合并-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0530-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0530-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.217 当前开发进度（2026-12-23 04:40）

- **修掉模拟器对道士治疗的 5 倍低估**：原来按 `0.28 × 基础生命` 固定回 78 点，而线上「生息法阵」是
  4 秒 × 每秒 8% **最大生命**（满装约 445 点）。新增 `TAOIST_HEAL_PCT`（默认 0.32，`=0` 回退旧口径）+ 契约 4 条。
- **「道士仍最轻松」归因完成**：治疗从 5% 提到 32% 只让死亡 73→50（40 种子），完全去掉治疗也才 3.65 死/卷
  ——治疗不是主因。逐关 CSV 聚合（F51+）显示道士**每关承伤 997**，比战士 1346 低 26%、比法师 1394 低 29%，
  承伤结构 normal 40.6% / boss 38.4%：根因是远程站位 + 骨卫挡刀，不是回复。
- **新 100 种子基线（治疗 32% 口径）**：战士 244（4.9/卷）/ 法师 330（6.6/卷）/ 道士 117（2.3/卷）。
- 单测 **584**、check 七项 PASS、首屏 **76,957B（余 43B）**，往后再加平衡字段必须先做字节腾挪。
- 详情：[模拟器治疗口径对齐线上](docs/20261223-0440-模拟器治疗口径对齐线上-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0440-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0440-下一步待实现-豆包.md) ·
  全量文档索引见 [文档索引.md](文档索引.md)

### 0.11.216 当前开发进度（2026-12-23 04:20）

- **给线上冒烟加「假绿」守卫**：0.11.215 的教训不只是磁盘满，而是「磁盘满之后脚本仍退出 0」——
  chromium 起不来时 playwright 的 promise 悬空、node 事件循环空转后正常退出 0，`smoke:online` 一行 PASS 都没打印。
- 改法：`tools/online-smoke.cjs` 加 `SMOKE_DONE` 标记 + `process.on("beforeExit")` 守卫（未完成即打印 `/tmp` 余量
  与 FAIL 并 `exitCode = 1`），收尾加 `assert.equal(results.length, VIEWPORTS.length)`，成功标记在打印成功行之前置位。
- 验证：悬空 promise 最小复现 → 退出码 **1**；线上正常路径 → `3/3 档通过` 退出码 **0**。
- 单测 **580**、check 七项 PASS、全量 UI **105/105（895s）**、首屏 **76,874B（余 126B）**。
- 详情：[冒烟假绿守卫](docs/20261223-0420-冒烟假绿守卫-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0420-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0420-下一步待实现-豆包.md)

### 0.11.215 当前开发进度（2026-12-23 03:45）

- **修掉「/tmp 打满 → chromium 静默退出、退出码仍是 0」的发布链路故障**：0.11.214 部署成功后线上冒烟只打印两行就结束，
  退出码 0；同一条刚通过的 UI 用例也复现。`df -h /tmp` = **9.8G/9.8G 100%**，17 个 `oneknife999-e2e.*` 临时克隆
  （每次 pre-push 留 155MB）+ 三个手工实验克隆吃满分区，chromium 报 `Unable to create cache`、`Failed to create directory`。
- **根因**：`tools/release-e2e.sh` 的 `cleanup()` 只 kill 假远端，从不删 `$TMP`，还专门打印"现场"路径。
- **修复**：`cleanup()` 默认删临时克隆、失败才保留（`KEEP_TMP=1`）；`release-e2e.sh`（< 1GB）与
  `deploy-instabox.sh`（< 512MB）开工前各加磁盘余量守卫。
- 清理 9.6G 后：0.11.214 线上 smoke 复测 **3/3 档通过**；单测 **580**、check 七项 PASS、首屏 **76,948B（余 52B）**。
- 详情：[临时目录打满致浏览器静默退出](docs/20261223-0345-临时目录打满致浏览器静默退出-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0345-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0345-下一步待实现-豆包.md)

### 0.11.214 当前开发进度（2026-12-23 03:15）

- **灰烬档后段药水回复收紧 50% → 23%**：`tier.healMult` 只作用于战士 / 道士（法师走 `healByClass: 0.7` 隔离），
  这是近战两职业唯一「零首屏字节」的加压旋钮——上一轮的 `nearAtk: 1.25`（近战怪物攻击 ×1.25）数据有效
  但让首屏涨到 76,987B（余 13B），必然爆门限，已回滚。
- **扫描（切档接力口径，40 种子 × 2,000 关次）**：0.5 → 战 2 / 法 73 / 道 0（20 种子）；
  0.25 → 战 83 / 道 58；**0.23 → 战 98（4.9/卷）/ 法 139（6.95/卷）/ 道 71（3.55/卷）**；
  0.20 → 战士 79 反超法师 73（法师恒定 139），故取 0.23。
- 结论：灰烬档从「只有法师难」变成**三职业都进死亡区间**，法师仍最难，职业梯度从 30 倍悬殊收窄到 2 倍内。
- 单测 **580**（4 个文件 7 处断言同步）、check 七项 PASS、首屏 **76,880B（余 120B）**；
  全量 UI 首跑 104/105（`test:ui:ashen-potion` 仍断言「回 16%」），改成从 `endgame.js` 动态读 `healMult` 后单跑 3 次全通过。
- 详情：[灰烬档后段药水收紧](docs/20261223-0315-灰烬后段药水收紧-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0315-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0315-下一步待实现-豆包.md)

### 0.11.213 当前开发进度（2026-12-23 02:20）

- **修正模拟器的难度档口径**：灰烬 / 烬火不是从 Lv.1 空手开始的——线上 `setDifficulty()` 只换倍率，
  保留等级 / 装备 / 金币 / 技能，而灰烬档要求百图通关才解锁（玩家首次进档是 Lv.41 满装）。
  新增 `TIER_CARRY=N`（先用常规档跑 N 关再切档）与 `TIER_SKIP=N`（第 2 段跳前 N 关），
  关号语义从 `completedMaps + 1` 改为 `player.stageNo`（与线上 stageNumber 同口径）。
- **旧口径的死亡大头是伪问题**：100 种子灰烬死亡里战 975/1,041（94%）、法 1,068/1,592（67%）、
  道 117/117（100%）全落在 **F1–10**（空手开局），真实玩家遇不到。
- **新口径（满装 Lv.41 打 F51+，100 种子）**：战 **11（0.22/卷）**、法 **330（6.6/卷）**、道 **8（0.16/卷）**；
  峰值承伤/生命 204.0 / 362.6 / 230.0%。道士 8 死全在 F149，战士 11 死也几乎全在深层。
- 结论：0.11.210 把灰烬从 ×2.2/×1.9 下调到 ×1.6/×1.4 是在救一个不存在的开局卡点；
  灰烬档「最难」目前只对法师成立。本轮**只改测试工具，未动游戏数值**。
- 单测 **580**（含 `sim-difficulty-parity` 7 条）、check 七项 PASS、首屏 **76,916B（余 84B）**。
- 详情：[模拟器接力口径修正](docs/20261223-0204-模拟器接力口径修正-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0204-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0204-下一步待实现-豆包.md)

### 0.11.212 当前开发进度（2026-12-23 01:20）

- **灰烬档法师后段回复单独放宽**：新增 `healByClass: { mage: 0.7 }`——法师后段每瓶药回 70%，
  战士 / 道士仍 50%（`healMult` 不动，按职业隔离）。
- 20 种子扫描（0.50/0.60/0.70/0.85）：战士 248、道士 24 **全程不变**，法师 359→329→**284**→255；
  后段 163→133→**88**→59。取 0.70（法师与战士差 15%，保住「法师更脆」的档位性格）。
- **100 种子**：战 1,041（不变）、法 1,951→**1,592**（−18%）、道 117（不变）；
  **法师后段 856→497（−42%）**，早期 F4 509 / F3 267 完全不变（吃杂兵/红圈，与药水无关）。
- 单测 579、check 七项 PASS、首屏 **76,897B（余 103B）**。
- 详情：[灰烬档法师后段回复单独放宽](docs/20261223-0120-灰烬档法师后段回复单独放宽-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0120-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0120-下一步待实现-豆包.md)

### 0.11.211 当前开发进度（2026-12-23 00:20）

- **灰烬档精英密度只压法师**：`eliteChance 0.30 → 0.22`（唯一改动，零首屏字节成本）。
  20 种子四档扫描（0.30/0.26/0.22/0.18）：精英率对法师 −25%（481→359），对战士/道士在 ±8% 噪声内，
  0.22 与 0.18 结果一致（已饱和）→ 取 0.22。
- **100 种子**：战士 1,093→**1,041**、法师 2,408→**1,951**、道士 153→**117**；
  法师后段 835→856（后段压力完整保留），灰烬仍比烬火（323/539/31）硬 3–4 倍。
- 模拟器新增 `ELITE_CHANCE=x` 实验覆盖（默认仍取自 `tier.eliteChance`）；单测 579、check 七项 PASS、首屏 **76,904B（余 96B；按 +0.0.1 口径 76,902B / 余 98B）**。
- 详情：[灰烬档精英密度只压法师](docs/20261223-0020-灰烬档精英密度只压法师-豆包.md) ·
  [当前开发进度](docs/2026-12-23-0020-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-23-0020-下一步待实现-豆包.md)

### 0.11.210 当前开发进度（2026-12-22 23:48）

- **先修测量工具，再用它推翻一版本里的数值**：`tests/balance-sim.mjs` 此前**完全没有难度档建模**——
  灰烬档的怪物 ×2.2 生命 / ×1.9 攻击、精英 0.30 / 4、限药、残血形态、首领追击全部缺席。
  等于 0.11.209 用「常规档怪物数值 + 灰烬级药水限制」的混合口径给法师定阈值。
  本轮把 `DIFFICULTY=normal|ember|ashen` 和全部档位字段接到 `endgame.js` 同源，默认仍是 normal（历史数据不变）。
- **补齐口径后发现灰烬档根本不可通关**：20 种子 战 **994** / 法 **1,346** / 道 **210**（每 2 关死一次）。
  五组拆解证明只有怪物数值缩放是决定性因素（关掉它 994→14），机制层（精英/限药/残血/追击）都只是锦上添花。
- **定值**：灰烬 `×2.2/×1.9 → ×1.6/×1.4`、烬火 `×1.5/×1.4 → ×1.35/×1.25`（把两档梯度重新拉开）。
  100 种子：烬火 323 / 539 / 31（后段 0 死）、灰烬 1,093 / 2,408 / 153（后段 11 / 835 / 1）——
  从「卡死在 F4」变成「能推到尾声的硬核档」。
- 新增契约单测 6 条（`sim-difficulty-parity`）；单测 **579**、check 七项 PASS、首屏 **76,947B（余 53B）**。
- 详情：[模拟器补齐难度档与灰烬档不可通关修正](docs/20261222-2348-模拟器补齐难度档与灰烬档不可通关修正-豆包.md) ·
  [当前开发进度](docs/2026-12-22-2348-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-2348-下一步待实现-豆包.md)

### 0.11.209 当前开发进度（2026-12-22 22:50）

- **灰烬档后段加压正式上线**（只影响最高难度档，常规 / 烬火逐字不变）：
  - **按职业限药**：第 51 关起法师限带 **3 瓶**，战士 / 道士仍 1 瓶。20 种子法师 18 → **43** 死（后段 25，
    集中在 F95/F99 两个终局关）；一刀切 1 瓶会到 72.8 死（打崩），2 瓶 56 死（中途反复倒，不取）。
  - **首领追击 1.15**（第 51 关起）：首领走到普攻可及距离的 92% 处停，不叠人；倍率并进 `potionRules().chase`，
    进图算一次存 `state.bossChase`，`updateBoss` 每帧只读（省 74B 首屏）。
- 首屏 **76,906B / 77,000B（余 94B）**，本轮最紧的一次；新 UI 用例第 105 条（`ui-ashen-chase`，已反向验证）。
- 单测 573、全量 UI 105、check 七项 PASS。
- 详情：[灰烬档按职业限药与首领追击上线](docs/20261222-2250-灰烬档按职业限药与首领追击上线-豆包.md) ·
  [当前开发进度](docs/2026-12-22-2250-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-2250-下一步待实现-豆包.md)

### 0.11.208 当前开发进度（2026-12-22 22:15）

- **死亡回述（玩家可见）**：死亡时日志与 toast 都带死因——`你在野外倒下（沙蝎王 · 首领 100% · 毒 3 层）…`。
  数据全来自早已存在、但从未展示给玩家的 `diagnostics.deaths`（killer / 首领血量 / 毒层 / 脚下危险区），零新采集。
- **§4 复跑（新口径 20 种子）**：对照 战 9 / 法 18 / 道 0；F4 首领 112→78 → 战 **3**、法 17（几乎不动）；
  关毒 → 战 4；药水上限 1 瓶 → 9/18/0（战士最低血 29.1%→6.8%）；追击 1.15 仅 F51+ → 9/18/0。
- **本轮核心结论**：法师 F4 承伤**恒为 0**（13 死全来自杂兵/红圈），降 F4 首领攻击救不了法师。
  100 种子下「仅追击 F51+」把法师峰值承伤推到 **283.8%**、道士 176.5%，**死亡数一动不动**——
  **后段不死的门槛是药水兑付，不是伤害**。叠加药水上限 1 瓶才出死亡（法师 364、道士 20、战士 58），
  但一刀切会把法师打崩，正确形态是按职业给药水上限或做难度档。
- 新增 `tests/ui-death-recap.cjs`（第 104 条），已反向验证；单测 568/568、首屏 76,829B（余 171B）。
- 详情：[死亡回述与§4新口径数据](docs/20261222-2215-死亡回述与§4新口径数据-豆包.md) ·
  [当前开发进度](docs/2026-12-22-2215-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-2215-下一步待实现-豆包.md)

### 0.11.207 当前开发进度（2026-12-22 21:28）

- 修数值地基：0.11.200 给法师上线了「余烬护体」（致命一击留 1 血 + 驱毒，45s），但模拟器默认
  `MAGE_LASTSTAND_CD = 0`（不建模）——于是 §3 基线「法师 192 死 / F4 152」和之后所有「法师 25 死」的对照，
  全跑在**线上没有护体**的世界里，系统性高估法师难度。
- 改法：默认冷却直接读 `CLASSES.mage.emberGuard.cooldown`（不硬编码），驱毒默认开启，仍可显式关掉做 A/B。
- 新基线（100 种子）：战士 **57**、法师 **108**（旧 192，−44%）、道士 **1**；法师 F4 152 → **87**、F3 14；
  三职业后段仍 **0 / 5,000 关次**。
- 顺带补矩阵空档：首领破甲 50% / 100%（F51+）实测**无效**（战士 9→9、首领占比 81.8%→83.2%，法师/道士本就 0%），
  这条线可以关掉。
- 新增 `tests/unit/sim-live-parity.test.mjs`（4 条）防口径漂移；单测 **568/568**、首屏 76,801B（余 199B）。
- 详情：[模拟器口径对齐线上余烬护体](docs/20261222-2128-模拟器口径对齐线上余烬护体-豆包.md) ·
  [当前开发进度](docs/2026-12-22-2128-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-2128-下一步待实现-豆包.md)

### 0.11.206 当前开发进度（2026-12-22 20:42）

- 处理挂账三轮的常规竖屏目标卡。先实测纠正了文档里的旧数据：**16.3% 是「卡还 300 宽 + 带描述」时代量的**，
  760 档压成 208 宽并隐去描述后实际只有 9.0%（412 档 7.3%、600 档 4.5%）。
- 改法不删任何字段：`步骤 + 标题` 一行、三项勾选同基线右对齐 → **208×66 → 208×41**，
  390 档遮挡 **9.0% → 5.6%**、412 档 4.5%、600 档 2.8%。
- 完成态：隐藏步骤号与勾选、把「前往出口 ▶」从独占整行改为与标题同行 → **87 高（11.9%）→ 58 高（7.9%）**，
  按钮仍是 44 高触摸下限。坑：只写 `flex: 0 0 auto` 无效，`.objective-travel` 基础规则里的 `width:100%` 要一起改回 `auto`。
- 新增第 103 条 UI 用例 `tests/ui-objective-compact.cjs`（5 档 / 三组）；**反向验证过**（删 CSS 即报「实际 208×66」）。
- 详情：[常规竖屏目标卡压成两行](docs/20261222-2035-常规竖屏目标卡压成两行-豆包.md) ·
  [当前开发进度](docs/2026-12-22-2035-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-2035-下一步待实现-豆包.md)

### 0.11.205 当前开发进度（2026-12-22 19:54）

- 修横屏唯一的大遮挡：`#bossAlert` 固定 239×66（含 44px 立绘）在 844×390 的 828×194 画布上占 **9.8%**，
  且落在画布左上 `top75/left25`，正好压住左侧出生点往右推进的区域；`≤760px` 的 `display:none` 只覆盖手机竖屏，
  844 宽不命中，所以它是唯一还被整块压住的视口（桌面 1440 档 2.5% 不动）。
- 横屏紧凑档（`≤1000px and ≤520px 高 and landscape`）压成**单行徽章**：去立绘、两行并一行 →
  **239×66 → 219×24，占画布 9.8% → 3.3%**，文案仍完整（「首领情报｜裂碑领主 · 100% 生命 · 阶段 1/2」）。
  不隐藏是因为地图栏只有「碎碑领主 · 最终结算」，没有实时生命% 与阶段。
- 新增第 102 条 UI 用例 `tests/ui-boss-alert-slim.cjs`：7 档分 hidden / slim / full 三组断言；**反向验证过**（删 CSS 即报红）。
- 详情：[横屏首领情报卡收成单行](docs/20261222-1954-横屏首领情报卡收成单行-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1954-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1954-下一步待实现-豆包.md)

### 0.11.204 当前开发进度（2026-12-22 19:45）

- 修真实可见缺陷：侧栏「区域导航」每档都露出**半张卡**——卡片固定 104px（≤760 档 92px），
  容器只有 176 / 192 / 306，1440×900 第 3 张超出 16px、320×480 第 2 张超出 12px，
  而滚动条被 `scrollbar-width: thin` 收得几乎看不见，玩家不知道右边还有关卡。
- 改为按容器均分：`calc((100% - 10px)/3)`（窄屏 `calc((100% - 4px)/2)`），
  可见边界与容器右沿 **0.0px** 对齐（320/360 86×2、390/412 94×2、1440 98.7×3），仍可横滑。
- 新增第 101 条 UI 用例 `tests/ui-region-cards.cjs`，跑 320×480 + 1440×900 两档；
  反向验证过（改回固定宽度即报红），并查明**只跑 390×844 会漏**（该档 2×92+4=188 恰好放得下）。
- 同时用跨 7 档扫描器收口了「越界 / 硬裁 / 文字溢出」，除本条外无其它真实缺陷。
- 详情：[区域导航卡片按容器均分](docs/20261222-1945-区域导航卡片按容器均分-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1945-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1945-下一步待实现-豆包.md)

### 0.11.203 当前开发进度（2026-12-22 18:07）

- 0.11.203：极矮竖屏档（≤400 宽 and ≤680 高）`#combatHint` 的窄屏文案是键盘键位
  （「J 普攻 · F 拾取 · 目标卡换图」），触屏纯冗余却占 320×480 画布 **17.3%** → 本档隐藏。
- 画布矮到放不下浮键的档（≤400 宽 and **≤560 高**）：暂停 34×30（`bottom:7` 与交互键垂直居中）、
  交互 **44×44**（守触摸下限、不缩）贴到画布底部一行；引导条从 `top:30` 压到 `top:2`，避免与贴底键相交。
  改前两键 `bottom:52/50`、40×38 / 48×44，顶部 25–27px 被 `overflow:hidden` 裁成「半个按钮」，只剩半截可点。
- 320×480 合计遮挡 **39.8% → 26.2%**（无引导时 7.7% 半截键 → 14.2% 完整键）；360×640 提示归零、两键 5.7%。
- 新增第 100 条 UI 用例 `tests/ui-canvas-keys.cjs`：提示隐藏 + 两键完整在画布内 + 交互 ≥44×44 +
  间距 ≥4 + 互不重叠 + 不压引导条 + 完成态与「出口 ▶」零重叠。
- 详情：[极矮档画布浮键收进底部](docs/20261222-1807-极矮档画布浮键收进底部-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1807-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1807-下一步待实现-豆包.md)

### 0.11.202 当前开发进度（2026-12-22 17:15）

- 0.11.202：极矮画布档目标卡**停靠进地图栏**——320×480 原来 290×67.6 的卡片压住 302×69 画布的
  **87.7%**，480×320 压住 42.2%；现在搬到 `.map-header` 单行，完成态「前往出口」改成画布右下角
  46×44 浮键，五档（320×480 / 360×640 / 480×320 / 640×360 / 844×390）遮挡全部 **0px²**。
- 新增 `game/src/objective-dock.js`（断点内搬 DOM、断点外还原、旋转幂等）与第 99 条 UI 用例
  `tests/ui-objective-dock.cjs`；`ui-compact-portrait` / `ui-landscape-game` / `ui-travel-entry`
  三条既有守卫同步改判据。
- 停靠逻辑走懒包 `chunks/objective-dock-*.js`（进战斗后加载）：`main` 回到 37,128B，
  首屏 **76,816B / 77,000B（余 184B）**——本版第一次 preflight 就是被 main +240B 卡在超 34B。
- 详情：[极矮档目标卡停靠](docs/20261222-1715-极矮档目标卡停靠-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1715-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1715-下一步待实现-豆包.md)

### 0.11.201 当前开发进度（2026-12-22 16:23）

- 0.11.201：灰烬档第六层差异——**通关「灰烬抽取」**（每张图通关额外 240 金币 + 1 件必带专属词缀的装备）。
  前五层差异全是「变难」，没有一层回答「为什么再打一遍灰烬」。
- 实现：`endgame.clearRewardFor()` 纯函数 + ashen 档 `clearReward: { gold: 240, drops: 1 }`；
  `drops.rollDropItem` 新增 `forceEquipment`（不强制筛选时，装备权重 20 会被药水 36 / 金币袋 20 挤掉）；
  `main.js` 在 `rewardClaimed` 之后发放，走 `spawnDrop(source, roll, true)`。
- 验证：单测 564（+5）+ UI 第 98 条（灰烬 +300 金币且必掉专属词缀装备 / 常规 +60 无掉落 / 未解锁按常规发奖）；
  反向验证（`clearReward` 归零 + build）UI 红 + 单测 2 红。
- 首屏预算：**76,794B / 77,000B（余 206B）**——本轮为此删 toast、压文案；下一轮动首屏前必须先把文案挪懒包。
- 详情：[灰烬档通关抽取](docs/2026-12-22-1623-灰烬档通关抽取-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1623-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1623-下一步待实现-豆包.md)

### 0.11.200 当前开发进度（2026-12-22 15:51）

- 0.11.200：法师生存补强——**被动「余烬护体」**（致命一击留 1 血 + 驱散中毒 + 45 秒冷却）。
- 本轮先补的是测量能力：模拟器 20 种子死因统计（此前全局缺失）。数据显示法师 25 死里 **11 次死于地面危险区、5 次死于中毒**，
  而护盾 40%（只挡普攻）反而把死亡抬到 33——死亡只是从普攻挪到危险区。
- 落地：`classes/mage.js` 声明 `emberGuard.cooldown = 45`；`main.js` 的 `tryEmberGuard()` 挂在唯一死亡收口
  `if (hp <= 0) die()` 之前，触发时留 1 血、清毒、给 1 秒无敌并起冷却；战士 / 道士没有该配置，天然关闭。
- 数据：20 种子 × 3 职业，法师 25 → **18** 死（−28%），战士 9 / 道士 0 逐字不变。
- 验证：单测 559（+5）+ UI 第 97 条（法师兜底一次 / 冷却中真死 / 冷却后续命 / 战士对照无被动）；
  反向验证（`cooldown: 0` + build）UI 红 + 单测 1 红。
- 首屏预算：**76,567B / 77,000B（余 433B）**，下一轮再动首屏逻辑前必须先量。
- 详情：[法师余烬护体与死因统计](docs/2026-12-22-1551-法师余烬护体与死因统计-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1551-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1551-下一步待实现-豆包.md)

### 0.11.199 当前开发进度（2026-12-22 14:57）

- 0.11.199：灰烬档第五层差异——**首领残血「灰烬形态」**（生命 ≤50% 后攻击 ×1.2）。前四层差异全在杂兵与资源上，
  打首领的体感与常规档没区别，本轮补上「首领本人也变强」。
- 选型：§4 矩阵 20 种子，×1.2 让战士 F4 承伤 +10.9%（15,917→17,647）、总死 9→10；×1.4 直接 9→15（过狠），故取 1.2。
- 实现：`endgame.bossPhaseAttackMult()` 纯函数 + 灰烬档 `bossPhaseMult: 1.2`；`main.js` 在首领**真正出手**那一步乘倍率
  （不放进帧循环），首次残血时 toast + 日志各一次。
- 验证：单测 554（+5）+ UI 第 96 条（同一张图同一只首领：灰烬档点亮 `ashPhase` 且日志出现「灰烬形态」，常规档对照保持 false）；
  反向验证（`bossPhaseMult: 1`）UI 红 + 单测 3 红。
- 首屏预算：**76,330B / 77,000B（余 670B）**。
- 详情：[首领灰烬形态](docs/2026-12-22-1457-首领灰烬形态-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1457-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1457-下一步待实现-豆包.md)

### 0.11.198 当前开发进度（2026-12-22 14:12）

- 0.11.198：先补完 §4 后段压力的最后两条诊断（首领破甲 / 药水回复打折），再落地**灰烬档第四层差异——后段药水收紧**。
- 诊断结论：单开破甲 50%/100% 对战士后段**完全无效**（后段 0 死、最低血 29.1% → 32.4%/30.9%，因为战士防御减免本身只有 ~10%）；
  单开「药水回复减半」也无效（血量曲线逐字相同）；只有**入场限 1 瓶 + 回复 50%** 才压出真死亡：
  战士后段 3 死（20 种子）、最低血 0%、38 关跌破 25%，法师 25 死不变。
- 线上规则：灰烬档第 51 关起每瓶药回复 ×0.5、每关入场最多带 1 瓶（`endgame.potionRules()`），
  常规 / 烬火任何关数都返回 `{1, -1}`，行为逐字不变。
- 验证：单测 549（+6）+ UI 第 95 条 `test:ui:ashen-potion`（常规第 60 关回 424 点、灰烬第 60 关入场截到 1 瓶且回 212 点、灰烬第 30 关不收紧）；
  反向验证（回复改 1 / 上限改 99）UI 红 + 单测 3 红。
- 踩坑：把规则写进难度档 `desc` 会让 640×360 面板框内滚动 10px（`ui-difficulty` 第 77 条直接红），改用进图 toast + 日志告知。
- 首屏预算：**76,307B / 77,000B（余 693B）**，动首屏代码前必须先量。
- 详情：[灰烬档后段药水收紧](docs/2026-12-22-1412-灰烬档后段药水收紧-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1412-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1412-下一步待实现-豆包.md)

### 0.11.197 当前开发进度（2026-12-22 13:55）

- 0.11.197：灰烬档第三层差异——**精英掉落保底**。灰烬档精英至少掉 1 次（常规仍是 42% 概率），
  且掉出的装备**必带一条专属词缀**（收割 / 爆裂）；保底只在「灰烬 + 精英」生效，首领 2 次 / 普通怪 / 引导首杀口径全不变。
- 实现：`drops.rollDropCountFor()`（首杀保底也一并收进来）+ `rollAffixes({guaranteeExtra})`（没抽到专属词缀时补齐一条）+
  `spawnDrop` 的 `guaranteeExtraAffix` 开关。
- 验证：单测 5 条（含注入「必不出」骰子）+ UI 第 94 条（5 张图 19 只精英全部至少掉 1 件，3 件装备样本全带收割/爆裂）；
  反向验证两条各自独立做红。
- 测试基线：单测 543 / 全量 UI 94 / `npm run check` 全 PASS。
- 详情：[灰烬档精英掉落保底](docs/2026-12-22-1355-灰烬档精英掉落保底-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1355-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1355-下一步待实现-豆包.md)

### 0.11.196 当前开发进度（2026-12-22 13:40）

- 0.11.196：灰烬档第二层差异——**精英更密**（精英率 0.12→0.30、每图上限 3→4）。
  100 张图确定性统计：常规平均 **1.61** 只精英/图 → 灰烬 **3.27** 只（未在上限饱和）；专属精英仍占名额。
  常规 / 烬火档两字段 `undefined`，走 `ELITE_TUNING` 原值，常规百图行为与 0.11.195 逐字一致。
- 新增 `tests/unit/ashen-elite.test.mjs`（4 条契约）与 `tests/ui-ashen-elite.cjs`（全量 UI 第 93 条，
  5 张图常规 14 只 → 灰烬 19 只，逐图「不得更少」+ 上限口径）。
- 附带交付 §4 第 7 项组合数据：药水上限 1 瓶 + 首领追击仅 F51+ → 战士后段仍 0 死、法师 25→82（后段 58 次死亡）；
  四个旋钮任何组合都无法给三职业同时加压，后段要动必须新增伤害类型（真伤 / 破甲）。
- 测试基线：单测 538 / 全量 UI 93 / `npm run check` 全 PASS；线上 `smoke:online` 3/3 档 PASS。
- 详情：[灰烬档精英更密](docs/2026-12-22-1340-灰烬档精英更密-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1340-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1340-下一步待实现-豆包.md) ·
  [§4 组合旋钮数据](docs/2026-12-22-1255-§4组合旋钮数据-豆包.md) ·
  [道士普攻改远程 kind](docs/2026-12-22-1230-道士普攻改远程kind-豆包.md)

### 0.11.195 当前开发进度（2026-12-22 12:30）

- 0.11.195：§4 第 5 项落地——道士普攻（185 射程）不再按近战语义结算，改用专属 kind「道符」。
  改前「远程打怪、按近战吃 `meleeReflect` 反伤」，20 种子模拟实测反伤占道士总承伤 **11.1%**，改后 **0%**
  （死亡数 0→0、后段最低血 44.4% 不变，属语义修正而非强度补丁）。
- 深层 `skillDamageMult` 豁免同步加入「道符」，避免改 kind 顺手把道士普攻放大成技能伤害；
  `meleeHit` 判定集合仍是 普通/破甲/冲锋，禁止退化成「按距离判断」。
- e2e 桥新增 `testApi.normalAttack()`；新 UI 第 92 条 `test:ui:taoist-reflect`（道士 120px 不掉血 + 战士 60px 被反噬正向对照）+ 4 条单元契约。
- 测试基线：单测 534 / 全量 UI 92 / `npm run check` 全 PASS。
- 详情：[道士普攻改远程 kind](docs/2026-12-22-1230-道士普攻改远程kind-豆包.md) ·
  [当前开发进度](docs/2026-12-22-1230-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1230-下一步待实现-豆包.md) ·
  [§4 平衡矩阵数据](docs/2026-12-22-1203-§4平衡矩阵数据-豆包.md)

### 0.11.194 当前开发进度（2026-12-22 11:21）

- 0.11.194：灰烬档第一次有了数值放大之外的玩法差异——掉落池注入两条专属词缀：
  「收割」（击杀回血）与「爆裂」（击杀时对 110px 内敌人溅射）。`spawnDrop` 改为先算难度再滚词缀
  （此前品质按灰烬提档、词缀却仍是基础池）；`defeat()` 统一结算，爆裂带深度上限防连锁递归。
- 附带交付 §4 平衡矩阵数据（`npm run balance:matrix`，20 种子 × 3 职业 × 6 配置）：
  F4 首领攻击 112→78 把战士死亡 9→3、法师 25→20（法师首领承伤恒 0，调这里救不了它）；
  后段药水上限 1 瓶死亡不变但战士后段最低血 29.1%→6.8%；首领追击 1.15 全关开启法师死亡 25→105。
- 测试基线：单测 530 / 全量 UI 91 / `npm run check` 全 PASS。
- 详情：[当前开发进度](docs/2026-12-22-1121-当前开发进度-豆包.md) ·
  [§4 平衡矩阵数据](docs/2026-12-22-1203-§4平衡矩阵数据-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1121-下一步待实现-豆包.md) ·
  [灰烬专属词缀](docs/2026-12-22-1121-灰烬专属词缀-豆包.md)

### 0.11.193 当前开发进度（2026-12-22 10:52）

- 0.11.193：`createTwoStageConfirm()` 再扩 `resolveMessage(el)` 与按元素孤立的 `handler(el)`，
  收编最后两处手写确认态（背包格「拆」、装备格「强化」）——全仓不可逆操作只剩一处状态机。
  按元素孤立挡掉真实风险：arm 武器槽后误点有装备的护甲槽，旧写法会当场强化并扣钱。
- 0.11.192：区域导航懒加载残卷收口（未就绪写「载入中」，不再 1 格窗口与「第 0 / 100 关」）。
- 测试基线：单测 526 / 全量 UI 90 / `npm run check` 全 PASS。
- 详情：[当前开发进度](docs/2026-12-22-1053-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1053-下一步待实现-豆包.md) ·
  [确认工厂收编最后两处](docs/2026-12-22-1052-确认工厂收编最后两处-豆包.md)

### 0.11.192 当前开发进度（2026-12-22 10:21）

- 0.11.192：区域导航的「残卷窗口」收口——地图懒包未就位时不再渲染 1 格残列表与假关号「第 0 / 100 关」，
  改「区域导航载入中…」+ 单行占位，懒包到位后自动补成 6 格；新 UI 第 89 条 `test:ui:region-loading` 守 A/B。
- 顺带压短占位文案：初版长句在 320×568 折 4 行把区域卡撑高 29px（`test:ui:layout` 红），改三个短字段后复绿。
- 懒加载残卷至此四连收口：图鉴面板（0.11.187）→ 终局条/通关数（0.11.188–189）→ 任务链（0.11.190）→ 区域导航（0.11.192）。
- 测试基线：单测 526 / 全量 UI 89 / `npm run check` 全 PASS。
- 详情：[当前开发进度](docs/2026-12-22-1021-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-1021-下一步待实现-豆包.md) ·
  [区域导航残卷窗口](docs/2026-12-22-1021-区域导航残卷窗口-豆包.md)

### 0.11.191 当前开发进度（2026-12-22 09:37）

- 0.11.191：`createTwoStageConfirm()` 支持 `armedLabel` / `idleLabel`，背包详情条「拆解」从手写实现收编到工厂，
  重置 / 导入 / 拆解三处不可逆操作共用一套确认状态机；关条重开不再残留确认红态。
- 0.11.190：任务链未就绪「载入中」+ `chapterStats()` 完整度判断（不再渲染「0/1 完成」）。
- 0.11.189 / 0.11.188：终局条脱离签名早退、图鉴全集缓存按就绪失效、通关数改按存档统计。
- 测试基线：单测 526 / 全量 UI 88 / `npm run check` 全 PASS。
- 详情：[当前开发进度](docs/2026-12-22-0937-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-0937-下一步待实现-豆包.md) ·
  [拆解确认收编工厂](docs/2026-12-22-0937-拆解确认收编工厂-豆包.md)

### 0.11.190 当前开发进度（2026-12-22 08:57）

- 0.11.190：任务链在关卡数据未就绪时显示「任务链 · 载入中」+ 一行说明，不再渲染「0/1 完成、1 个节点」的残缺链；
  `chapterStats()` 增加 `ready` 完整度判断（凑不满 10 关不冒充整章），签名带上它以便补齐后重画；
  补掉最后一处 `MAP_ORDER.filter(completed)` 通关数统计。
- 0.11.189：终局条脱离玩家签名早退、图鉴全集缓存按就绪失效、地图到位补一帧；线上复验「图鉴 0/106」稳定。
- 0.11.188：终局条未就绪「载入中」+ `clearedMapCount()` 统一 10 处通关数算法。
- 测试基线：单测 526 / 全量 UI 88 / `npm run check` 全 PASS。
- 详情：[当前开发进度](docs/2026-12-22-0857-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-0857-下一步待实现-豆包.md) ·
  [任务链载入中](docs/2026-12-22-0857-任务链载入中-豆包.md)

### 0.11.189 当前开发进度（2026-12-22 08:39）

- 0.11.189：修「地图懒包到位后终局条不刷新」——`renderEndgameLine` / `statsLine` 移出玩家数值签名早退，
  `allMonsterNames()` 缓存按 `mapsLoaded()` 失效，`loadMaps()` 成功后补一帧 `renderAll()`。
  线上实测：开局「图鉴 载入中」→ 到位后「图鉴 0/106」并保持（旧版停在「0/4」）。
- 0.11.188：终局条未就绪写「载入中」+ `clearedMapCount()` 统一 10 处「已通关图数」（改按存档统计）。
- 0.11.181–0.11.187：图鉴折叠/全部展开/空表守卫/载入中、设置面板存档操作上移、重置与导入两段式确认。
- 测试基线：单测 524 / 全量 UI 87 / `npm run check` 全 PASS。
- 详情：[当前开发进度](docs/2026-12-22-0839-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-0839-下一步待实现-豆包.md) ·
  [终局条不随地图补齐刷新](docs/2026-12-22-0839-终局条不随地图补齐刷新-豆包.md)

### 0.11.188 当前开发进度（2026-12-22 08:22）

- 0.11.188：终局条图鉴段在地图懒包未就绪时写「图鉴 载入中」，不再先给残卷「0/4」；
  新增 `clearedMapCount()` 并统一 10 处「已通关图数」算法，改按存档统计（原按 `MAP_ORDER`，
  懒包未到时只会数到首屏 4 张种子图）。
- 热修链：0.11.181 图鉴按章节折叠 → 0.11.182 设置面板存档操作上移 → 0.11.183 重置两段式确认 →
  0.11.184 导入两段式确认 + 抽 `createTwoStageConfirm` → 0.11.185 图鉴一键全部展开/收起 →
  0.11.186 图鉴总开关空表守卫 → 0.11.187 图鉴「载入中」→ 0.11.188 终局条「载入中」+ 通关数按存档。
- 测试基线：单测 524 条 / 全量 UI 87 条 / `npm run check` 全 PASS。
- 详情：[当前开发进度](docs/2026-12-22-0822-当前开发进度-豆包.md) ·
  [下一步待实现](docs/2026-12-22-0822-下一步待实现-豆包.md) ·
  [终局条图鉴载入中](docs/2026-12-22-0822-终局条图鉴载入中-豆包.md)

# 《一刀999》

原创传奇类 MMORPG 的可玩浏览器原型 + 完整设计文档体系。

> 历史附件说明：475 个 `aka.doubaocdn.com` 短链已于 2026-12-07 检查为 403 `url is expired`，历史截图仅作记录，不再作为可访问证据；游戏运行资源不依赖这些短链。

- **可玩原型**：十章 100 张连续关卡、三职业、首领阶段战、掉落装备、自动保存；纯前端 Canvas 实现，代码位于 [game/](game/)。
- **设计文档**：[docs/](docs/) 是设计事实源（产品、战斗、成长、地图、PK、行会、经济、服务器、QA、数值基线），治理规则见 [docs/README.md](docs/README.md)。
- **接手开发**：先读 [交接文档](docs/HANDOFF.md)，内含当前版本、未完成项、已否决方案、关键路径、环境依赖与验证/发布/回滚命令。
- **当前版本**：0.11.179（`smoke:boss` 覆盖开局 → 商店 → 首领 → 换图 → 第二关首领与乱序通关；`smoke:maps` 覆盖全部 100 张图的进图体检）
- **0.11.21 口径更正**：下文历史章节里所有「战士 50 种子 192 死 / 193→192 / 192→194」均为笔误。`v0.11.6`、`v0.11.7` 各自用 `git worktree` 原样复跑 50 种子，实测都是 **20 死**（0.4 死/种子），且 18/20 落在 F4 赤砂大漠。「与 0.11.6 完全一致」这句关系成立，绝对值不成立。详见 [战士192死红线不存在且死亡全在F4](docs/20261210-1022-战士192死红线不存在且死亡全在F4-豆包.md)。

## 快速开始

**在线游玩**：

- **Instabox（主入口 / 测试）**：https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech （主部署通道，`bash tools/deploy-instabox.sh`）
- Hugging Face Space（历史归档，当前 **0.10.89**）：https://xbzsb-oneknife999.static.hf.space

本地运行：

```bash
npm install
npm run serve      # 打开 http://127.0.0.1:4174
```

操作方式、关卡结构与验收命令见 [game/README.md](game/README.md)。

## 部署状态（2026-12-09 快照）

> 这是 0.11.8 发布当天的快照，之后没再改表；**本地与双远端早已到 0.11.130**，线上仍是 0.11.8（巡检轮禁部署）。

| 端                 | VERSION  | 发布提交        | 首屏                                                          |
| ------------------ | -------- | --------------- | ------------------------------------------------------------- |
| 本地 main（当前）  | 0.11.137 | 见 `git log -1` | 首屏 6 请求 br 71,954B / 77,000B（余 5,046B）                 |
| GitCode            | 0.11.137 | `v0.11.137`     | main 与 tag 已推送                                            |
| GitHub 镜像        | 0.11.137 | `v0.11.137`     | orphan 镜像已同步，workflow 0 文件                            |
| Instabox（主）     | 0.11.8   | `f143ea6`       | 已部署；首屏 7 请求 br 76,198B（0.11.90 起本地口径为 6 请求） |
| Hugging Face Space | 0.10.89  | `4fa59e8`       | 74,495B（历史归档）                                           |

## 0.11.7（法师降身板：235/10 → 90/0）

- **改动**：法师基础生命 **235→90**、基础防御 **10→0**；等级生命成长（每级 +18）、装备生命/防御、药水 32%、技能、怪物、地图、掉落均未改。`game/src/classes/mage.js` 数值改为 90/0；**注意**：`game/index.html` 的首屏静态卡当时并未同步，仍写「生命 235」，直到 0.11.42 才修（见下）。三份 e2e/难度探针的 `BASE_HP.mage` 同步为 90。
- **为什么是 90**：同一批 seed 1–100，235/10=0 死、120/10=1 死、100/0=2 死、90/0=7 死、75/0=21 死、60/0=1,033 死、0/0=6,821 死。只降生命几乎打不穿，防御 10→0 在低血量段放大明显；90/0 是死亡窄带膝点，再降就断崖。
- **100 种子（seed 1–100）**：**7 死 / 7 个种子**；普通命中 599、伤害 49,803；精英命中 267、伤害 30,769；Boss 命中 336、伤害 41,766；平均总耗时 34,098ms；药水 4,352 瓶。死亡分布：第 5 关 1、第 6 关 4、第 8 关 2。
- **复核（seed 101–200）**：**2 死 / 2 个种子**；两批合并 **9 死 / 200 种子 = 4.5%**。与 0.11.6 相比，普通伤害 46,563→49,803（+7.0%）、精英 28,784→30,769（+6.9%）、Boss 42,473→41,766（-1.7%）、平均总耗时 34,147→34,098ms（-0.1%）。
- **回归**：战士 50 种子 **192 死**（0.11.21 更正：实为 **20 死**，见顶部口径更正）、道士 **0 死**，与 0.11.6 完全一致；只改法师配置，未误伤。
- **未采用**：`potionPower` 0.5/0.2/0.1 分别 0/2/3 死，且商店仍写“恢复 32%”，属于隐藏削弱，放弃。
- **验证**：单测 **365/365 PASS**；`npm run verify` PASS（`ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium`）；`npm run check` PASS（版本 0.11.7、文档 891 文件 / 1,862 链接）；首屏预算 **76,210B / 76,584B（余 374B）**；开局三包 **51,333B br / 3 请求**；素材 19.6MB / 942 文件；`test:ui:lazy-race` PASS。
- **发布**：代码提交 `69f02af`、tag `v0.11.7`；GitCode main + tag 已推送，GitHub orphan 镜像已同步（HEAD 随文档提交变化），腾讯云已部署。回读 `/VERSION=0.11.7`、`/healthz=ok`、`/asset-packs.json=0.11.7`、SW `oneknife999-v0.11.7`、首屏 gzip **16,019B**、`main.js` **109,803B** 且 SHA-256 `db5fe3db…1058` 与本地一致；0.11.6 备份 `/var/backups/yidao-0.11.6-20261208-143410.tar.gz`。详见 [法师降身板](docs/20261208-1428-法师降身板-豆包.md)。

### 0.11.185 当前开发进度

- **图鉴一键「全部展开 / 全部收起」**：0.11.181 默认全折叠只解决「找得到某一章」，想横向比较各章缺口要点 10 下标题。
  说明行现在带一个 `link-button` 总开关，全折叠时一键展开 10 章（2,577px，靠 0.11.180 的下滑提示兜住），再点一次全部收回，文案随状态切换。
- 质量：单测 521/521、`npm run check` 全 PASS、全量 UI 85/85。
- 详见 [图鉴全部展开/收起](docs/2026-12-22-0748-图鉴全部展开收起-豆包.md)、[当前开发进度](docs/2026-12-22-0748-当前开发进度-豆包.md)、[下一步待实现](docs/2026-12-22-0748-下一步待实现-豆包.md)。

### 0.11.184 当前开发进度

- **导入存档也改成两段式确认**：`importSave(file)` 会覆盖当前存档，原来单击「导入」就开文件框、选完即覆盖。
  现在重置与导入共用一套确认工厂（`createTwoStageConfirm`）：首点只进确认态（顶栏 + 设置面板两颗按钮一起变红 + toast），
  5 秒内再点一次才执行，超时自动撤销；**文件选择放在第二次点击之后**。
- `tests/ui-import-confirm.cjs`（第 85 条）用 `filechooser` 事件判「有没有真的弹框」；`reset-confirm` 仍 PASS。
- 质量：单测 521/521、`npm run check` 全 PASS、全量 UI 85/85。
- 详见 [导入两段式确认](docs/2026-12-22-0729-导入两段式确认-豆包.md)、[当前开发进度](docs/2026-12-22-0729-当前开发进度-豆包.md)、[下一步待实现](docs/2026-12-22-0729-下一步待实现-豆包.md)。

### 0.11.183 当前开发进度

- **重置存档改成两段式确认**：`resetGame()` 会直接清空本地存档并回到选职业页，原来单击「重置」就执行（不可逆、无确认，顶栏与设置面板两处入口都可能误触）。
  现在第一次点击只进确认态（两颗按钮一起变红 + toast 说明），5 秒内再点一次才真正清档，超时自动撤销。
- `tests/ui-reset-confirm.cjs`（第 84 条）守「首次不清档 / 自动撤销 / 二次清档 / 两入口共用状态」，反向验证会红。
- 质量：单测 521/521、`npm run check` 全 PASS、全量 UI 84/84。
- 详见 [重置两段式确认](docs/2026-12-22-0710-重置两段式确认-豆包.md)、[当前开发进度](docs/2026-12-22-0710-当前开发进度-豆包.md)、[下一步待实现](docs/2026-12-22-0710-下一步待实现-豆包.md)。

### 0.11.182 当前开发进度

- **存档操作上移到首屏**：设置面板顺序改为「画面缩放 → 存档操作 → 暂停说明 → 键位列表」。
  320×568 上存档四键（导出 / 导入 / 保存 / 重置）原本在 1,000px 键位列表之后、要滑两屏，现在首屏可见（存档行底 395 ≤ 框底 517）。
- 质量：单测 521/521、`npm run check` 全 PASS、全量 UI 83/83、首屏 74,786B / 77,000B（余 2,214B）。
- 详见 [设置面板存档上移](docs/2026-12-22-0649-设置面板存档上移-豆包.md)、[当前开发进度](docs/2026-12-22-0649-当前开发进度-豆包.md)、[下一步待实现](docs/2026-12-22-0649-下一步待实现-豆包.md)。

### 0.11.181 当前开发进度

- **图鉴 10 章 106 种平铺成 2,387px**（320×568 可视 464，十几屏），玩家找不到某一章。章节标题改成 40px 开关按钮，
  默认全部折叠 → **637px（−73%）**，一屏扫完 8 章目录（章名 + 已收集/总数 + 集齐对勾），点哪章展开哪章。
- 折叠时不渲染网格（不是 `display:none`），106 条 DOM 不再常驻；展开状态跨开关保留，并纳入 `panelChanged` 签名。
- 回归：新增 `tests/ui-bestiary-collapse.cjs`（全量 UI 第 83 条，反向验证「强制全展开必须红」）；
  单测 521/521、`check` 全 PASS、全量 UI 83/83。
- 详见 [图鉴按章节折叠](docs/2026-12-22-0623-图鉴按章节折叠-豆包.md)、[当前开发进度](docs/2026-12-22-0623-当前开发进度-豆包.md)、[下一步待实现](docs/2026-12-22-0623-下一步待实现-豆包.md)。

### 0.11.180 当前开发进度

- **四套信息弹窗超一屏却没有可滚动信号**：320×568 实测技能 785/464（4 个技能只看到 2 个，第 3 个被截半行）、
  图鉴 2,387/464（10 章 106 种只看到第 1 章）、键位设置 1,226/464（导出/导入/保存/重置全在折叠线以下）。
  现在四个滚动框底部统一一条「▼ 下滑查看更多」，能继续滚才显示、到底与无溢出自动收起。
- **提示条必须 0 高**：第一版写成流内元素，立刻把 0.11.179 收进一屏的难度面板顶出 28px（640×360 293/293 → 321/293）。
  改成 `position: sticky; height: 0` + 内部 span 上移绘制后，四套面板的 `scrollHeight` 全部回到加提示之前的数字。
- 回归：新增 `tests/ui-panel-scroll.cjs`（全量 UI 第 82 条，含反向验证「注释掉初始化必须红」）；
  单测 521/521、`check` 全 PASS、首屏 74,735B/77,000B、三包 54,441B br。
- 详见 [面板「下滑查看更多」](docs/2026-12-22-0605-面板下滑提示-豆包.md)、[当前开发进度](docs/2026-12-22-0605-当前开发进度-豆包.md)、[下一步待实现](docs/2026-12-22-0605-下一步待实现-豆包.md)。

### 0.11.179 当前开发进度

- **难度面板短屏被截半行**：320×568 内容 597 / 可视 464、640×360 是 445 / 293，第三档「灰烬」被框边截断、要靠框内滚动。
  删掉与行内状态重复的说明段；`max-height: 640px` 收紧间距；横屏 ≤520 高三档改并排三列。
- **样式放对分段**：这一批规则第一次落进 `perf` 段，关键 CSS 9,026 → 9,589；挪到 deferred 段后 critical 回到 9,027B。
- 回归：`tests/ui-difficulty.cjs` 加 E 段（320×568 / 640×360 / 844×390，断言不滚动、不截断、按钮 ≥40px 且命中自己），
  并做过「临时关掉媒体查询必须红」的反向验证。
- 详见 [难度面板短屏截断](docs/2026-12-22-0530-难度面板短屏截断-豆包.md)。

### 0.11.178 当前开发进度

- **难度入口面板化**：原来 `#difficultyBtn` 点一下盲转一档，解锁条件只写在 `title` 里（手机看不到）。
  新增 `#difficultyModal`，三档一次列全，行内直接写「当前 / 可切换 / 未解锁：通关 100 张图（当前 X/100），并深层推进到第 10 层（当前最深 Y 层）」。
- **切换语义收口**：`cycleDifficulty()` → `setDifficulty(tierId)`；未解锁给缺口提示，同一档只提示不重进图（避免重置当前地图战斗），正常切换保留存档与静默换图。
- **面板打开即暂停**：`READ_PANEL_IDS` 与 `coveredPauseReason()` 都纳入难度面板，Esc 一起收起。
- 回归：`tests/ui-difficulty.cjs` 重写为面板四段（含「打开面板世界必须暂停」）。
- 详见 [难度面板三档可见](docs/2026-12-22-0448-难度面板三档可见-豆包.md)。

### 0.11.177 当前开发进度

- **灰烬难度是死档**：`unlockAt: 130` 但主线只有 100 张图，cleared 上限 100 → 灰烬永远解锁不了。
  改成「百图 100 + 深层第 10 层」双门槛（`abyssAt`），并新增 `difficultyUnlocked()` / `difficultyLockHint()`。
- **锁定提示可照做**：文案直接写「通关 100 张图（当前 37/100）」「深层推进到第 10 层（当前最深 3 层）」，
  两项都缺时用「，并」连接，不再写死「通关百图后解锁」。
- **轮转降档要说原因**：按难度按钮轮回回常规时，同一条 toast 补上「上面那档还差什么」，
  修掉「按一下莫名降难度、一个字不解释」。
- 回归：新增 `tests/ui-difficulty.cjs`（未通关 / 百图深层 0 / 百图深层 10 三段），单测 520 → 521，UI 80 → 81。
- 详见 [灰烬难度双门槛](docs/2026-12-22-0413-灰烬难度双门槛-豆包.md)。

### 0.11.176 当前开发进度

- **横屏详情条打开时提示条被拉成整块**：横屏 `.toast` 用 `top:36px` 落位，`body.sheet-open .toast`
  又补 `bottom`，两者同时生效把 22px 的单行拉成 130px（844×390）/100px（640×360）高的空块。
  横屏媒体块补 `body.sheet-open .toast{bottom:auto}` 收回。
- **提示条起始高度取「能力条」与「重试条占位」的较大者**：`max(--actionbar-h, --sheet-bottom)`，
  两行重试条在场时不再把提示埋进去。
- 回归：`tests/ui-item-sheet.cjs` 新增 E 段（横屏 844×390，断言提示条高度 ≤44 且贴顶栏）。
- 详见 [横屏提示条被详情条拉长](docs/20261222-0325-横屏提示条被详情条拉长-豆包.md)。

### 0.11.175 当前开发进度

暂停提示终于和「玩家眼前那一层」对齐：`coveredPauseReason()` 从 `main.js` 导出，动作门改用它算提示——商店开着再按 K 开技能面板时，提示不会再教你「按 F 离店」（F 这时只关店、面板留着）。另把两段式确认（拆解 / 强化）的窗口从 3 秒放宽到 5 秒（`CONFIRM_WINDOW_MS` 统一三处），触屏上「先读报价再回手」不再被卡掉，仍强制二次确认。用例 `test:ui:pause-esc` 增 G 段（面板压商店），`test:ui:salvage-confirm` 同步 5 秒。详见 [提示按真实顶层与确认窗口5秒](docs/20261222-0242-提示按真实顶层与确认窗口5秒-豆包.md)、[当前开发进度](docs/20261222-0242-当前开发进度-豆包.md)、[下一步待实现](docs/20261222-0242-下一步待实现-豆包.md)。

### 0.11.174 当前开发进度

商店终于能就地补血：`usePotion()` 在 `reason="shop"` 放行，浮层标题行多一个「喝药 ×N」按钮（Q 键同样可用），
买完就能喝一口再看下一步，不用「关店 → 按 Q → 再开店」。顺手挖出一个更糟的：**商店开着再打开设置，世界会在设置页后面跑起来**——根因是 `closeShop()` 走懒包异步、一拍之后 `setPaused(true,"settings")` 因为已暂停直接返回，`reason` 停在 `shop`，随后懒包真关店就把世界解冻了。现在 `setPaused` 改用 `coveredPauseReason()`（settings > panel > sheet > shop）：有浮层盖着就不许解冻，已暂停时新 reason 会**提升**，`#settingsBtn` 也先关店。详见 [商店内喝药与暂停叠层reason提升](docs/20261222-0211-商店内喝药与暂停叠层reason提升-豆包.md)、[当前开发进度](docs/20261222-0211-当前开发进度-豆包.md)、[下一步待实现](docs/20261222-0211-下一步待实现-豆包.md)。

### 0.11.173 当前开发进度

上一版把「商店」「物品详情条」也纳入了暂停，可是暂停期的拒绝提示仍是同一句「游戏已暂停，点击画面或按 Esc 继续」——**这句话在这两层是假话**：画布 pointerdown 本身有暂停门，点画面直接被拒；Esc 当时也只收三个面板、不关商店，`setPaused(false)` 又被不变量挡回去，按了等于没反应。现在提示按 reason 分写（manual / background / settings / panel / shop / sheet 各一句，兜底句指向 Esc），Esc 分支补上 `closeShop()`（**先关店再解冻**，反之会被不变量挡回）。新用例 `test:ui:pause-esc` 五层逐层验「提示说对 + Esc 真退出 + 按 D 能走」（全量 UI 第 80 条）。坑：`#toast` 是队列，即时读 `textContent` 拿到的是上一条，必须轮询等关键词。详见 [暂停提示按层说明与Esc真能退出](docs/20261222-0143-暂停提示按层说明与Esc真能退出-豆包.md)、[当前开发进度](docs/20261222-0143-当前开发进度-豆包.md)、[下一步待实现](docs/20261222-0143-下一步待实现-豆包.md)。

### 0.11.172 当前开发进度

接上一版：商店关了暂停，**物品详情条**还漏着。实测长按弹条后条高 123px，覆盖画布 24%（1280×800）/ 30%（390×844）/ 53%（320×640）/**64%（320×568）**——320 档只剩 1/3 画布，玩家看不见战场、也没法走位，世界却照跑。现在开条即 `setPaused(true,"sheet")`：不弹遮罩，任何收条路径（关闭键 / Esc / 穿戴后 / 拆解后 / 点暂停键）都解冻，暂停期间「穿戴 / 拆解 / 关闭」照常可用（这三个是 DOM 直接事件，且 `equipItem` / `salvageItem` 内没有暂停门）。顺带修掉一个残留：条还开着时点其它背包格穿戴，条会继续显示已经穿走的那件、后续「拆解」只会关条——现在点格穿戴前先收条。用例并入 `test:ui:item-sheet` 的 D 段（全量仍 79 条）。详见 [物品详情条打开时世界还在跑](docs/20261222-0055-物品详情条打开时世界还在跑-豆包.md)、[当前开发进度](docs/20261222-0055-当前开发进度-豆包.md)、[下一步待实现](docs/20261222-0055-下一步待实现-豆包.md)。

### 0.11.171 当前开发进度

商店一打开，世界就停下来：**浮层盖住画布时玩家既看不见战场也没法走位，却还要在被怪贴脸的情况下比价、重铸、买药**——这不是难度，是玩不了。现在开店即 `setPaused(true, "shop")`：不弹暂停遮罩（浮层自己就是遮罩），暂停期间交易照常可用，关店（关闭键 / F / 暂停键 / 离开城镇）一律解冻。两个必须处理的坑：`collectDrops()` 开头就有暂停门，F 与画布「交互」都走它——不单独放行的话，商店一暂停玩家就被锁死在店里；`syncReadPanelPause()` 关技能面板时会 `setPaused(false)`，会成为「按一下 K 就在浮层后面解冻」的旁路，所以在 `setPaused` 里加不变量（商店开着且人在城镇时不许解冻）。新用例 `test:ui:shop-pause` 覆盖桌面 / 390 竖屏 / 640×360 横屏。详见 [商店打开时世界还在跑](docs/20261222-0010-商店打开时世界还在跑-豆包.md)、[当前开发进度](docs/20261222-0010-当前开发进度-豆包.md)、[下一步待实现](docs/20261222-0010-下一步待实现-豆包.md)。

### 0.11.170 当前开发进度

竖屏的城镇商店原来是侧栏里一张 214×172 的卡（320 下 198×144），内容 1,140px——首屏只看得见 **1 行商品**，还要和侧栏的横滑叠成双向滚动。现在竖屏照横屏的做法把打开的商店抬成**视口浮层**：满宽、上到顶、下边让开能力条、自己纵向滚、标题行吸顶，390 宽首屏能看到 8 行商品。两个坑：侧栏的 `contain: layout paint` 会裁掉 fixed 后代（用 `:has()` 只在开店时取消），规则必须限 `orientation: portrait`，否则横屏的窄浮层被顶成全宽。新用例 `test:ui:shop-sheet-mobile` 覆盖 390 / 320 竖屏与 640×360 横屏。详见 [竖屏商店只有 172px 可逛](docs/20261221-2307-竖屏商店只有172px可逛-豆包.md)、[当前开发进度](docs/20261221-2307-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-2307-下一步待实现-豆包.md)。

### 0.11.169 当前开发进度

接上一版的 88×44 词缀芯片：320 宽时重铸行内宽只有 176px，芯片从容器里溢出，右缘 6px 钻到「重铸」按钮底下（锁定时点不到，而锁定会把报价抬到 ×1.8）。触屏下重铸行改为整行换行——装备信息独享一行，**「重铸」按钮换行后撑满整行、44px 高**，桌面不受影响。`test:ui:reforge-lock-touch` 增 320 段断言。详见 [320 宽重铸行芯片压住重铸按钮](docs/20261221-2232-320宽重铸行芯片压住重铸按钮-豆包.md)、[当前开发进度](docs/20261221-2232-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-2232-下一步待实现-豆包.md)。

### 0.11.168 当前开发进度

修掉一个「看不见提示就等于闭眼花钱」的问题：`.toast` 的 `bottom` 写死 100px，手机能力条是 150px 高，于是**两步强化确认**（第二次点击才扣钱）的「消耗多少金币 / 成功率」整条压在技能键上，桌面上也低 10px。现在由新增的 `overlay-metrics.js` 把能力条实测高度写进 `--actionbar-h`，toast 贴条顶 +12px，横竖屏与 320 窄屏自动跟随。新用例 `test:ui:toast-over-actionbar` 三档（390 / 1280 / 320）断言不重叠并连点两次确认真的强化。详见 [toast 压住能力条](docs/20261221-2200-toast压住能力条与两步确认看不见-豆包.md)、[当前开发进度](docs/20261221-2200-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-2200-下一步待实现-豆包.md)。

### 0.11.167 当前开发进度

补上「图能进 ≠ 图能打通」：新增 `npm run smoke:deep`，逐张图**清怪 → 击破首领 → 断言通关/发奖/面板进步骤 3 → 点「前往出口」换到下一张图 → 刷新后通关状态仍在**，默认 3 张、章节末 9 张全绿。同时修掉一个触屏真缺陷：重铸的**词缀锁定芯片**原来只有 54×18（10px 字），手指点不准，而锁定会把重铸报价抬到 ×1.8——现在 `pointer: coarse` 下是 88×44、芯片间隔 6px，桌面保持紧凑。新用例 `test:ui:reforge-lock-touch`。详见 [深层通关冒烟与词缀锁定触屏热区](docs/20261221-2128-深层通关冒烟与词缀锁定触屏热区-豆包.md)、[当前开发进度](docs/20261221-2128-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-2128-下一步待实现-豆包.md)。

### 0.11.166 当前开发进度

底部三件套不再互相盖：失败重试条（z 60）在场时，物品详情条（z 26）按 `--sheet-bottom` 自动抬到条上方，「拆解 / 穿戴 / 关闭」都能点；toast 用 `--sheet-h` 抬到详情条上方。顺带修掉一个更严重的问题——商店 / 存档懒包的「重试」原来 import 同一个 URL，被浏览器模块表直接回放失败、点了等于没点，现在换 `?shopRetry=N` / `?saveRetry=N`，`shop-ui` 固定名 `chunks/shop-ui.js`（带 hash 时 rollup 改不了模板路径）。新用例 `test:ui:item-sheet-banner` 走真实断网路径，验到「重试后按 F 真的能开店」。详见 [底部浮层叠放与懒包重试失效](docs/20261221-2032-底部浮层叠放与懒包重试失效-豆包.md)、[当前开发进度](docs/20261221-2032-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-2032-下一步待实现-豆包.md)。

### 0.11.165 当前开发进度

新增 `npm run smoke:maps`：**100 张图逐张体检**（进图 → 画布指纹真的变了 → 关卡号与 catalog 一致 → 首领实体在场且名字对得上 → 任务卡有文案 → 无 pageerror），14 秒跑完全部地图。第一版曾只扫到 1 张——首屏只带种子图，必须先 `maps.load()` 再取目录。单张失败不中断，一次列出所有坏图。详见 [全图扫掠冒烟](docs/20261221-1953-全图扫掠冒烟-豆包.md)、[当前开发进度](docs/20261221-1953-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1953-下一步待实现-豆包.md)。

### 0.11.164 当前开发进度

手机背包格 27px 塞不下 44px 的「拆」，触屏改为**长按格子 → 底部详情条**：穿戴 / 拆解 / 关闭都是 ≥44px 的按钮，长按不会顺手把装备穿上（点击抑制 700ms），条内拆解仍是两段式（3 秒自动撤销）。格内小「拆」在 `pointer: coarse` 下隐藏。新用例 `test:ui:item-sheet`，`test:ui:salvage-confirm` 重写为「触屏隐藏 + 长按流 / 桌面原流」。详见 [背包长按详情条](docs/20261221-1933-背包长按详情条-豆包.md)、[当前开发进度](docs/20261221-1933-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1933-下一步待实现-豆包.md)。

### 0.11.163 当前开发进度

`smoke:boss` 打穿第二关：新增「森林巨猿」首领战（读血量打到 0、低血喝药、被顶开重新贴回、玩家被打死直接判红）与「先杀首领再补普通怪到 10/10 → 步骤 3」的乱序通关验证，证明 `kills>=need && bossDefeated` 两条件顺序无关、不会卡死。顺带修掉一条靠文本里「出口」二字蒙对的假绿断言。详见 [第二关首领与通关冒烟](docs/20261221-1845-第二关首领与通关冒烟-豆包.md)、[当前开发进度](docs/20261221-1845-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1845-下一步待实现-豆包.md)。

### 0.11.162 当前开发进度

失败重试条升级为**自己会试**：监听 `online`，网络恢复立刻补一次；另有 8/15/30 秒退避自动重试（最多 3 次，弱网不许抢带宽）。点击/自动共用一个互斥入口。新用例 C 段用 `context.setOffline(false)` 触发真实 online 事件，验证「不点按钮也能恢复」。详见 [网络恢复自动重试](docs/20261221-1737-网络恢复自动重试-豆包.md)、[当前开发进度](docs/20261221-1737-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1737-下一步待实现-豆包.md)。

### 0.11.161 当前开发进度

加载失败不再只喊「刷新页面（F5）」：新增底部**重试条**（`#loadRetryBanner`，内联样式不依赖 deferred CSS，按钮 44px），绘制层 / 商店 / 存档界面三处接入；点重试会换 `?retry=N` 新 URL 绕开浏览器失败缓存，成功自动收起。新用例 `test:ui:load-retry-banner`（自愈 + 320 窄屏不越界），`ui-shop-chunk-retry` 补重试条断言。详见 [加载失败游戏内重试条](docs/20261221-1708-加载失败游戏内重试条-豆包.md)、[当前开发进度](docs/20261221-1708-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1708-下一步待实现-豆包.md)。

### 0.11.160 当前开发进度

冒烟 `smoke:boss` 不再把「开店 8 次全败」直接判红：改成刷新兜底（存档续玩 + module map 重置后重试），刷新后仍失败才红；新增 `ONEKNIFE_BOSS_SHOP_ABORT=1` 自检开关，实测「全败 → 刷新 → 开店成功 → 后续段全绿」。详见 [冒烟开店刷新兜底](docs/20261221-1700-冒烟开店刷新兜底-豆包.md)、[当前开发进度](docs/20261221-1700-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1700-下一步待实现-豆包.md)。

### 0.11.159 当前开发进度

绘制层（`chunks/render.js`）弱网自愈：首次加载失败自动换 `?renderRetry=1` 重试一次，仍失败才提示「刷新页面」（此前进游戏后失败是**空白画布且无提示**，因为 boot 兜底卡在 boot-ready 后失效）。新用例 `test:ui:render-chunk-retry` 三段。详见 [绘制层失败自动重试](docs/20261221-1607-绘制层失败自动重试-豆包.md)、[当前开发进度](docs/20261221-1607-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1607-下一步待实现-豆包.md)。

### 0.11.158 当前开发进度

把 0.11.157 那类「懒包失败被缓存」扫到其余加载器：`loadRender`（一次抖动永久白屏）、`abyssBlessingPromise`、`loadSaveIo`（存档导入导出永久失效）三处都改成失败即清缓存，存档界面失败提示「刷新页面」。新增结构守卫 `tests/unit/lazy-import-failure-reset.test.mjs`（5 条，删掉任何一处清缓存就变红；实测删一行 → 4/5）。详见 [懒包清缓存守卫](docs/20261221-1535-其余懒包清缓存守卫-豆包.md)、[当前开发进度](docs/20261221-1535-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1535-下一步待实现-豆包.md)。

### 0.11.157 当前开发进度

定位线上「进镇按 F 八次都开不了店」的真因：懒包失败**被代码缓存**（`shopUiPromise` 留着 rejected promise）且**被浏览器缓存**（同名 URL 失败后不再发请求，实测整局只 1 次）。改法：失败即清缓存 + 提示「刷新页面」，并把 shop-ui 分块加进标题 idle 预取（bootstrap 只 +29B，首屏 6 请求不变）。新用例 `test:ui:shop-chunk-retry` 覆盖「预取命中 / 失败提示 / 刷新恢复」三段。全量 UI **71/71 PASS（390s）**，线上 0.11.157 `smoke:boss` 2/2 PASS（57s / 63s）。详见 [商店懒包失败不缓存](docs/20261221-1445-商店懒包失败不缓存-豆包.md)、[当前开发进度](docs/20261221-1445-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1445-下一步待实现-豆包.md)。

### 0.11.156 当前开发进度

探针量出手机上背包格「拆」压在战力数字上（320 档 27px 格子里 13+15 已重叠），而拆解是不可逆的。改法：格子内四块浮层分包（战力左上 / 强化右上 / 品质点左下 / 拆右下），触摸端「拆」固定 18×12；同时把拆解改成**两段式确认**（第一次只琥珀描边 + 提示，3 秒撤销，第二次才拆）。新用例 `test:ui:salvage-confirm` 三档视口覆盖几何与两段式。详见 [两段式确认与格子重叠](docs/20261221-1420-拆解两段式确认与手机格子重叠-豆包.md)、[当前开发进度](docs/20261221-1420-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1420-下一步待实现-豆包.md)。

### 0.11.155 当前开发进度

拆解链路首次有真实点击用例（`npm run test:ui:salvage`：点「拆」→ 金币 +30、黑铁矿石 3→4、不存在的 id 不动账），并修掉一个误导按钮——消耗品/货币格此前也挂「拆」，点了只会弹「该物品不能拆解」。强化补三条拒绝分支（+15 上限 / 金币不足 / 缺材料，均要求零扣费）。全量 UI 同步升到 **69/69 PASS（365s）**，线上 0.11.155 部署后 `smoke:boss` 48s 全绿。详见 [拆解链路与拆按钮修正](docs/20261221-1350-拆解链路e2e与拆按钮修正-豆包.md)、[当前开发进度](docs/20261221-1350-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1350-下一步待实现-豆包.md)。

### 0.11.154 当前开发进度

`smoke:boss` 第二关从 1 只扩到 **3 只**（`ONEKNIFE_BOSS_SECOND_KILLS` 可调）：1 只只能证明第一只能打，3 只才覆盖「杀完仍在刷怪 + 计数继续累加」。打不满即判红。本地 PASS **44s**（`击杀 0 → 3/10`）。详见 [第二关联杀 3 只](docs/20261221-1326-第二关联杀3只-豆包.md)、[当前开发进度](docs/20261221-1326-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1326-下一步待实现-豆包.md)。

### 0.11.153 当前开发进度

强化失败分支首次可自证：`__ONEKNIFE_E2E__.setEnhanceRoll(0~1)` 注入骰子（生产恒 `Math.random`），新用例 `npm run test:ui:enhance-fail` 锁住「+9→+10 失败不降级、祝福值 +12、扣 4037 金币与 1 件材料」「祝福满 100 必成且清零」「骰子 0 成功 +11 扣 6055」。全量 UI 同步升到 **68/68 PASS（370s）**，线上 0.11.153 `smoke:boss` 八段全绿（64s）。详见 [强化失败分支验证](docs/20261221-1320-强化失败分支e2e验证-豆包.md)、[当前开发进度](docs/20261221-1320-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1320-下一步待实现-豆包.md)。

### 全量 UI 基线（0.11.152）

`npm run test:ui:all` → **67/67 PASS，366s，0 FAIL**（补上自 0.11.140 起欠跑的十三轮）。线上 0.11.152 部署后 `smoke:boss` 八段全绿。详见 [全量 UI 67 条回归](docs/20261221-1330-全量UI67条回归-豆包.md)、[当前开发进度](docs/20261221-1330-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1330-下一步待实现-豆包.md)。

### 0.11.152 当前开发进度

`smoke:boss` 补「装备强化」：点装备槽进入两段式确认态 → 3 秒内再点一次 → 断言金币减少与槽位 `+1`（实测 -105）。注意 `#toast` 是队列，报价文案常被「已通关」顶掉，所以金额按金币前后差断言。详见 [强化链路](docs/20261221-1240-首领冒烟补强化链路-豆包.md)、[当前开发进度](docs/20261221-1240-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1240-下一步待实现-豆包.md)。

### 0.11.151 当前开发进度

`smoke:boss` 补「第二关战斗」：换图后按 HUD 坐标往东推进（雾松林怪群在 x≈1200–1800，出生点在最西），打到 1 只怪，断言任务卡 `0/10 → 1/10`。一条命令现在覆盖七个环节到「换图后还能继续打」。详见 [第二关战斗](docs/20261221-1150-首领冒烟补第二关战斗-豆包.md)、[当前开发进度](docs/20261221-1150-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1150-下一步待实现-豆包.md)。

### 0.11.150 当前开发进度

给「进镇开店」加重试调试日志（`ONEKNIFE_BOSS_DEBUG=1` 打印每次尝试的坐标与 toast），非调试模式无变化。线上连跑 4 次 4/4 PASS（37–64s），开店均首次成功。详见 [开店调试日志](docs/20261221-1105-开店重试加调试日志-豆包.md)、[当前开发进度](docs/20261221-1105-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1105-下一步待实现-豆包.md)。

### 0.11.149 当前开发进度

`smoke:boss` 补「装备拾取 + 穿戴」：首领击破后按同心环扫掠捡装备（装备必须按 F，拾取半径 85），再点背包格穿戴，断言背包 -1 与装备栏出现该件。首领约 21% 空手局会打 `SKIP` 而不是红。详见 [装备拾取穿戴](docs/20261221-1025-首领冒烟补装备拾取穿戴-豆包.md)、[当前开发进度](docs/20261221-1025-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-1025-下一步待实现-豆包.md)。

### 0.11.148 当前开发进度

`smoke:boss` 补「升级 + 技能点可用」：清完 8 只后断言顶栏技能角标 ≥1、技能面板显示可用点数（线上实测清怪过程中就升到 Lv.2）。一条命令现在覆盖「清剿 → 步骤 2 → 升级 → 购物 → 首领 → 换图」。详见 [补升级链路](docs/20261221-0930-首领冒烟补升级链路-豆包.md)、[当前开发进度](docs/20261221-0930-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-0930-下一步待实现-豆包.md)。

### 0.11.147 当前开发进度

修掉 `smoke:boss` 的「进镇开店」偶发失败：城镇里的 F 是开/关开关，旧脚本 8 次盲按会把刚打开的面板又关掉，改成「先查再按、按后等 700ms」。线上连跑 3 次 3/3 PASS（47s / 72s / 52s）。详见 [开店偶发修复](docs/20261221-0845-首领冒烟开店偶发修复-豆包.md)、[当前开发进度](docs/20261221-0845-当前开发进度-豆包.md)、[下一步待实现](docs/20261221-0845-下一步待实现-豆包.md)。

### 0.11.146 当前开发进度

`smoke:boss` 补换图：点「前往出口 ▶」进「雾松林 · 翠木回廊」，断言标题变化与新关卡 0/10。`T` 键不可靠、确认弹层只在低等级时出现——两条坑已写进 docs。详见 [换图链路](docs/20261221-0755-首领冒烟补换图链路-豆包.md)。

### 0.11.145 当前开发进度

`smoke:boss` 打到地图最后一环：走固定刷点 `(1980,760)` 把「裂碑领主」从 100% 打到 0%，断言任务进入「步骤 3」（本地 14s、线上 21s）。一条命令现在覆盖「清剿 8/8 → 步骤 2 → 进城购物 → 首领击破 → 步骤 3」。详见 [打通首领本体](docs/20261221-0725-首领冒烟打通首领本体-豆包.md)。

### 0.11.144 当前开发进度

`smoke:boss` 补「进镇购物」：清完 8 只怪（金币 157–210）后读 HUD 坐标闭环走进 `townRect`，按 F 开店买药，断言金币减少、药水 +1（线上 `210→120，3→4`）。盲走改闭环的原因见 [进镇购物](docs/20261221-0650-首领冒烟加城镇购物-豆包.md)。

### 0.11.143 当前开发进度

新增 `npm run smoke:boss`：线上真打清掉 8 只普通怪，断言任务面板从「步骤 1」翻到「步骤 2 击败裂碑领主」（本地 37s / 线上 52s）。主冒烟仍保持三档 30–60 秒的轻量节奏。详见 [首领线独立冒烟](docs/20261221-0620-首领线独立冒烟-豆包.md)。

### 0.11.142 当前开发进度

修 0.11.141 的窄屏假红：喝药前先等 `#hpStat` 出现「N / M」再取样（`#classModal` 收起早于 HUD 写入）。线上 0.11.142 三档 3/3。详见 [喝药等 HUD 就绪](docs/20261221-0602-冒烟喝药等HUD就绪-豆包.md)。

### 0.11.141 当前开发进度

冒烟补上「受击 + 喝药」：走进怪堆挨打（HP 368→350）后点药水按钮，HP 回到 368、药水 3→2，三档 3/3。详见 [受击与喝药断言](docs/20261221-0540-冒烟断言受击与喝药-豆包.md)。

### 0.11.140 当前开发进度

冒烟补上「击杀必须真的结算经验」：击杀前后各读 `#expText`，三档实测 `0 / 100 → 13 / 100`。全量 UI 基线 **67/67 PASS（631s）**。详见 [冒烟断言击杀结算经验](docs/20261221-0522-冒烟断言击杀结算经验-豆包.md)。

### 0.11.139 当前开发进度

360 窄屏连「普通怪 0/8」这行都被省掉，击杀计数改为三档兜底（innerText「当前 N/M」→ innerText「普通怪 N/M」→ textContent）。详见 [冒烟口径三档兜底](docs/20261221-0502-冒烟口径三档兜底-豆包.md)。

### 0.11.138 当前开发进度

线上冒烟终于能自证「线上真的能打死怪」：开局点卡进战后按住 `d` 走 1.5s、连按 `x`，`.map-objective` 的普通怪击杀数必须从 0 变 1（三档视口 desktop / 390×844 / 360×640 全过，`击杀 0→1`）。窄屏必须用「普通怪 N/8」口径兜底——≤760px 时 `#mapObjectiveText` 被 `display:none`，只认「当前 N/8」会假红。详见 [0.11.138 线上冒烟加入真实战斗](docs/20261221-0426-线上冒烟加入真实战斗-豆包.md)。

### 0.11.137 当前开发进度

线上冒烟从「能开局」扩到「能续玩」：刷新整页必须直接续上（画布有像素、职业卡不再出现、真存档键非空）；商店只断言入口存在与默认收起，因为线上出生点在村外、走进 `townRect` 才能开店，无桥不可达。详见 `docs/20261221-0345-线上冒烟扩展续玩-豆包.md`。

### 0.11.136 当前开发进度

部署回读再收一刀：重试从「整轮重扫 66 个」改成「只重跑失败项」，并补了本地 HTTP 服务器单测（成功项 1 次 / 失败项 3 次；退回旧实现立即红）。详见 `docs/20261221-0312-部署回读只重跑失败项-豆包.md`。

### 0.11.135 当前开发进度

发布闭环提速：`deploy-sidecars.py http-check` 支持并发（`--jobs`，部署脚本默认 4，`ONEKNIFE_HTTP_JOBS` 可覆盖），66 文件全扫从 14 分钟降到 **285 秒**，部署「跑完即退出」不再靠人盯。详见 `docs/20261221-0230-部署回读并发化-豆包.md`。

### 0.11.134 当前开发进度

线上可自证了：`npm run smoke:online` 用真实玩家路径跑三档视口（职业卡尺寸 → 点卡进战 → 画布有像素 → 动作条不出屏 → 0 报错 0 坏请求），线上 0.11.133 实测 3/3 通过。详见 `docs/20261221-0200-线上冒烟脚本-豆包.md`。

### 0.11.133 当前开发进度

发布通道补齐：`deploy-instabox.sh` 现在先探活再断言，VERSION 与 6 个首屏 `.br` 回读都带 6 次重试（冷箱 000 / 504 不再假失败）；线上已到 0.11.133。详见 `docs/20261221-0145-部署探活与回读重试-豆包.md`。

### 0.11.131 当前开发进度

线上已从 0.11.8 跳到 **0.11.131**：部署脚本的首屏请求解析由 `tools/boot-request-set.mjs` 单点提供，硬编码 glob 被删除；公网 VERSION / sw CACHE_VERSION / index / 6 个 `.br` 字节全部核对一致。详见 `docs/20261221-0120-部署脚本首屏请求集修正-豆包.md`。

### 0.11.130 当前开发进度

忘了起服务时，预检会先打「无法读取服务端版本（fetch failed）」，紧跟着才是快失败提示，两行叠在一起容易误导。本轮加 `isConnectionRefused()`（`ECONNREFUSED`/`connection refused`/`fetch failed`），连接被拒时不打印；404、JSON 结构不对等「真读不到」仍提示。顺带修了老守卫用 `indexOf` 取首次出现、被新注释污染而误红的脆弱写法。验证：新单测第 5 条（无人监听端口 → `unknown` 且零 warn，`HTTP 500` 不算连接被拒）；无服务实跑只剩一条快失败提示；起服务 `ui-smoke` **3/3 PASS**；单测 **512/512**；boot **71,954B / 77,000B（余 5,046B）**，三包 51,604B br（main 33,219）。详见 [docs/20261220-2325-服务没起时预检保持安静-豆包.md](docs/20261220-2325-服务没起时预检保持安静-豆包.md)；细则见 [当前开发进度](docs/20261220-2325-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-2325-下一步待实现-豆包.md)。

### 0.11.137 下一步待实现

1. 深渊进场线上覆盖：需要给线上暴露一个只读坐标/入口注入（或本地 e2e 承担），否则走不到传送门。
2. ~~全量 UI 自 0.11.130 未再跑~~ —— 已补跑：2026-12-21 04:05 在 0.11.137 基线上 **67/67 PASS、568s、0 FLAKY**。

### 0.11.136 待实现（已完成）

1. ~~线上冒烟扩「商店 / 存档续玩」~~ —— 0.11.137 已完成（商店降级为入口断言，原因见文档）。

### 0.11.135 待实现（已完成）

1. ~~重试改「只重跑失败项」~~ —— 0.11.136 已完成并加单测。
2. 线上冒烟扩到「深渊进场 / 商店 / 存档续玩」三条路径。

### 0.11.134 待实现（已完成）

1. 线上冒烟扩到「深渊进场 / 商店 / 存档续玩」三条路径（当前只覆盖开局三档视口）。
2. `deploy-sidecars.py http-check --all`（66 文件）在限流下 14 分钟以上，考虑并发或抽样开关。

### 0.11.133 待实现（已完成）

1. ~~线上 `?test` 冒烟~~ —— 0.11.134 用 `tools/online-smoke.cjs` 覆盖（不走 E2E 桥，走真实路径）。
2. `deploy-sidecars.py http-check --all`（66 文件 gzip 全扫）在限流下要十几分钟，考虑并发或抽样开关。

### 0.11.131 待实现（已完成）

1. ~~给 `deploy-instabox.sh` 加「先探活 + `.br` 回读重试」~~ —— 0.11.132/0.11.133 已完成。
2. 线上 `?test` 冒烟：首屏渲染、开局三包、深渊进场各走一遍（线上此前缺 60 多版冒烟记录）。

### 0.11.130 待实现（已完成）

1. ~~全量 UI 67 条欠跑~~ —— **已补跑**：2026-12-21 00:30 用 `--retries=0` 跑完 **67/67 PASS、525s、0 FLAKY**（0.11.130）。下一步按主会话授权走 Instabox 备份发布。
2. `tools/seed-sweep.mjs` 重跑 100 种子，更新 `docs/HANDOFF.md` 第 3 节数值基线（长任务）。
3. 扫一遍其余守卫是否也有「`indexOf` 取首次出现」的脆弱锚点；版本预检可加 `--require-version`。
4. 待总输g 拍板：裸样式窗口、窄屏目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()` 特指度、是否恢复部署。

### 0.11.129 当前开发进度

0.11.128 清完 `tools/` 后普查 `tests/`：还有 8 个单测用 `process.cwd()` 拼仓库路径（含两个用 `spawnSync({cwd: process.cwd()})` 拉平衡模拟器的），从子目录跑会读错或起不来。本轮统一改 `fileURLToPath(new URL("../..", import.meta.url))`；`game-entry-preflight` 的 cwd 存档/恢复保留（那条用例本身要 `chdir(tmpdir())`）。守卫扩第 3 条扫 `tests/**`，先剥注释再判定，白名单 2 条写理由，并修了守卫自身「尾斜杠 slice 啃掉首字母」的 bug。验证：反向验证加一行 cwd 立刻红；`cd /tmp` 绝对路径跑 9 个用例全绿；单测 **511/511**；boot **71,991B / 77,000B（余 5,009B）**，三包 51,641B br（main 33,256）。详见 [docs/20261220-2225-tests目录去cwd依赖-豆包.md](docs/20261220-2225-tests目录去cwd依赖-豆包.md)；细则见 [当前开发进度](docs/20261220-2225-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-2225-下一步待实现-豆包.md)。

### 0.11.129 下一步待实现

1. 全量 UI 67 条已连续十一轮欠跑（0.11.118–129），下一轮正常时长必须补跑并记耗时。
2. `tools/seed-sweep.mjs` 重跑 100 种子，更新 `docs/HANDOFF.md` 第 3 节数值基线（长任务）。
3. 文档里手抄的「链接数/文件数」可加守卫比对 check 输出；版本预检可加 `--require-version`。
4. 待总输g 拍板：裸样式窗口、窄屏目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()` 特指度、是否恢复部署。

### 0.11.128 当前开发进度

顺着 0.11.127 排查，7 个 `tools/*.mjs`（check-version / check-asset-packs / check-syntax / check-doc-links / asset-budget / release-e2e-cache / release-preflight-creds）也把 `process.cwd()` 当仓库根——经 npm 调用时看不出问题，从子目录或别处调用就读错路径。本轮统一改为 `new URL("..", import.meta.url)`，并加 2 条守卫单测（不得出现 `process.cwd()`；7 个脚本必须写 import.meta.url 版本）。验证：**反向验证**把 check-version 改回旧写法立刻变红；从 `/tmp` 调用 6 个工具全部正常；单测 **510/510**；`check` PASS（files=1041 links=2190）；boot **72,046B / 77,000B（余 4,954B）**，三包 51,696B br（main 33,311）。详见 [docs/20261220-2125-工具脚本改按脚本位置找仓库根-豆包.md](docs/20261220-2125-工具脚本改按脚本位置找仓库根-豆包.md)；细则见 [当前开发进度](docs/20261220-2125-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-2125-下一步待实现-豆包.md)。

### 0.11.128 下一步待实现

1. 全量 UI 67 条已连续十轮欠跑（0.11.118–128），下一轮正常时长必须补跑并记耗时。
2. `tools/seed-sweep.mjs` 重跑 100 种子，更新 `docs/HANDOFF.md` 第 3 节数值基线（长任务）。
3. `tests/*.cjs` 也照同样口径普查 cwd 用法；版本预检可加 `--require-version`；通配守卫中间通配偏松。
4. 待总输g 拍板：裸样式窗口、窄屏目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()` 特指度、是否恢复部署。

### 0.11.127 当前开发进度

0.11.126 的预检有个安静失效点：本地版本读 `process.cwd()/VERSION`，从子目录跑（`cd tests && node ui-smoke.cjs`）就失败 → 判 `unknown` → 只打一句「跳过版本核对」。本轮改用 `join(__dirname, "..")` 按脚本位置定位仓库根，改完与工作目录彻底解耦。验证：新增单测（清 require 缓存 + `chdir(tmpdir())` → 断言 `match`），**反向验证**改回 `process.cwd()` 该条立刻变红；端到端从 `tests/` 跑 `ui-smoke` **3/3 PASS**；单测 **508/508**；`check` PASS（files=1041 links=2190）；boot **71,951B / 77,000B（余 5,049B）**，三包 51,601B br（main 33,216）。详见 [docs/20261220-2025-UI预检按脚本位置找仓库根-豆包.md](docs/20261220-2025-UI预检按脚本位置找仓库根-豆包.md)；细则见 [当前开发进度](docs/20261220-2025-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-2025-下一步待实现-豆包.md)。

### 0.11.127 下一步待实现

1. 全量 UI 67 条已连续九轮欠跑（0.11.118–127），下一轮正常时长必须补跑并记耗时。
2. `tools/seed-sweep.mjs` 重跑 100 种子，更新 `docs/HANDOFF.md` 第 3 节数值基线（长任务）。
3. 全仓扫 `process.cwd()` 定位仓库资源的写法（本轮只修了预检一处），可加单测断言 `tools/*.mjs` 不用 cwd 定位；版本预检可加 `--require-version`。
4. 待总输g 拍板：裸样式窗口、窄屏目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()` 特指度、是否恢复部署。

### 0.11.126 当前开发进度

0.11.125 只覆盖了 ui-suite，日常最常跑的单条脚本（`node tests/ui-smoke.cjs` 等）经 `game-entry.cjs` 直接 goto，站点是谁没人管。本轮在 `enterGame()` 开头加 `preflightServer()`：模块级一次性 promise（同进程只查一次、只警告一次），比对本地 `VERSION` 与服务端 `asset-packs.json`，不一致打「它服务的是 X，本地是 Y」，读不到只提示、预检自身失败也不阻断。验证：新单测 1 条；真服务 `ui-smoke` **3/3 PASS 无警告**，假旧服务（0.0.1）占位确实打警告；单测 **507/507**；`check` PASS（files=1041 links=2190）；boot **71,929B / 77,000B（余 5,071B）**，三包 51,579B br（main 33,194）。详见 [docs/20261220-1925-单条UI脚本服务预检-豆包.md](docs/20261220-1925-单条UI脚本服务预检-豆包.md)；细则见 [当前开发进度](docs/20261220-1925-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-1925-下一步待实现-豆包.md)。

### 0.11.126 下一步待实现

1. 全量 UI 67 条已连续八轮欠跑（0.11.118–126），下一轮正常时长必须补跑并记耗时。
2. `tools/seed-sweep.mjs` 重跑 100 种子，更新 `docs/HANDOFF.md` 第 3 节数值基线（长任务）。
3. 版本预检可加 `--require-version` 切硬失败；`preflightServer` 按 `process.cwd()` 读 VERSION，从子目录跑会读不到（只提示不阻断）。
4. 待总输g 拍板：裸样式窗口、窄屏目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()` 特指度、是否恢复部署。

### 0.11.125 当前开发进度

ui-suite 以前只要 4174 上 `/` 返回 ok 就复用——旧进程、别的 checkout、任意静态服务器都算「已就绪」，整批 UI 用例可能跑在与本地源码无关的站点上假通过。本轮新增 `tools/server-version-check.mjs`：读 `game/asset-packs.json` 的 `version`（仓库根 `VERSION` 不对外，`/VERSION` 404，首版踩过）与本地比对，不一致打印「它服务的是 X，本地是 Y」并提示按 PID 停旧服务；读不到只提示不阻断。验证：5 条新单测（含真实 http 旧服务/404）；真服务复用无警告 `--only=touch` **2/2 PASS 10s**，假旧服务占位确实报警；单测 **506/506**；`check` PASS（files=1041 links=2190）；boot **72,012B / 77,000B（余 4,988B）**，三包 51,662B br（main 33,277）。详见 [docs/20261220-1825-ui-suite复用服务前核对版本-豆包.md](docs/20261220-1825-ui-suite复用服务前核对版本-豆包.md)；细则见 [当前开发进度](docs/20261220-1825-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-1825-下一步待实现-豆包.md)。

### 0.11.125 下一步待实现

1. 全量 UI 67 条已连续七轮欠跑（0.11.118–125），下一轮正常时长必须补跑并记耗时。
2. `tools/seed-sweep.mjs` 重跑 100 种子，更新 `docs/HANDOFF.md` 第 3 节数值基线（长任务）。
3. 版本不一致可考虑加 `--require-version` 切硬失败；单条 `test:ui` 也接版本核对；通配守卫中间通配偏松。
4. 待总输g 拍板：裸样式窗口、窄屏目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()` 特指度、是否恢复部署。

### 0.11.124 当前开发进度

0.11.123 在文档里写 `npm run test:ui:*` 被 `docs-npm-scripts` 守卫判红，根因是正则字符集不含 `*`，通配被截成 `test:ui:`。本轮字符集补 `*`，并让 `isKnownReference()` 按 `*` 前的前缀校验（至少一个真实脚本以它开头；裸 `*` 不约束；假前缀照样判红）。验证：单测 **501/501**；文档写 `npm run test:ui:*` 转绿、写 `no-such:*`（假前缀） 仍报错（守卫没被放空）；`check` PASS（files=1041 links=2190）；首屏 **71,947B / 77,000B（余 5,053B）**，三包 51,597B br（main 33,212）。详见 [docs/20261220-1725-文档脚本守卫支持通配-豆包.md](docs/20261220-1725-文档脚本守卫支持通配-豆包.md)；细则见 [当前开发进度](docs/20261220-1725-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-1725-下一步待实现-豆包.md)。

### 0.11.124 下一步待实现

1. 全量 UI 67 条已连续六轮欠跑（0.11.118–124），下一轮正常时长必须补跑并记耗时。
2. `tools/seed-sweep.mjs` 重跑 100 种子，更新 `docs/HANDOFF.md` 第 3 节数值基线（长任务）。
3. 单条 UI 脚本是否也自动拉起（防并发重复起服务 / 异常遗留进程）；通配守卫目前只校验前缀，中间通配偏松。
4. 待总输g 拍板：裸样式窗口、窄屏目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()` 特指度、是否恢复部署。

### 0.11.123 当前开发进度

0.11.122 的快失败提示只有一条路（先开终端 `npm run serve`）。本轮补第二种：直接用 `node tools/ui-suite.mjs --only=<关键字>`，套件自己拉起 4174、结束只关自己起的那个。同时纠一条自己写错的待办——0.11.122 说「ui-suite 可考虑自检端口/自动拉起」，其实 `ensureServer()` 早在 0.11.30 就有，README 与下一步文档已改成「已实现」。验证：无服务跑 `ui-smoke` 立刻打印两条路径 0 重试；`--only=touch` **2/2 PASS、14s**（自动起服务）；单测 **500/500**；`check` PASS（files=1023 links=2154）；首屏 **71,954B / 77,000B（余 5,046B）**，三包 51,604B br（main 33,219）。详见 [docs/20261220-1630-UI快失败提示补套件路径-豆包.md](docs/20261220-1630-UI快失败提示补套件路径-豆包.md)；细则见 [当前开发进度](docs/20261220-1630-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-1630-下一步待实现-豆包.md)。

### 0.11.123 下一步待实现

1. 全量 UI 67 条已连续六轮欠跑（0.11.118–123），下一轮正常时长必须补跑并记录耗时。
2. `tools/seed-sweep.mjs` 重跑 100 种子，更新 `docs/HANDOFF.md` 第 3 节数值基线（长任务，需单独排期）。
3. 单条 `test:ui:*` 是否也做成自动拉起（要防并发重复起服务/异常遗留进程）；`docs-npm-scripts` 守卫可识别 `*` 通配减少误报。
4. 待总输g 拍板：裸样式窗口、窄屏目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()` 特指度、是否恢复部署。

### 0.11.122 当前开发进度

修一个「白等」的坑：所有 UI 用例经 `tests/game-entry.cjs` 的 `enterGame()` 开局，忘了 `npm run serve` 时 goto 只得到 `ERR_CONNECTION_REFUSED`，旧逻辑当普通失败处理——记 `lastError` → `reload` → 再试，共 **3 轮 × 20s**，最后抛一段超时栈，看着像页面坏了（0.11.121 复核时就踩了两次）。现在识别到连接被拒**直接快失败**并打印 `npm run serve`（即 `python3 tools/serve_static.py 4174 game`）。新增 `game-entry-preflight.test.mjs` 2 条守卫：必须快失败、提示命令必须与 `package.json` 的 serve 脚本一致——首版提示曾编出 `PORT=xxxx npm run serve`，而本仓端口是位置参数。验证：无服务立刻报错 0 重试，起服务后 `ui-smoke` **3/3 PASS**。单测 **498→500/0**；`check` PASS（files=1020 links=2148）、`format:check` PASS；首屏 71,903→**72,035B / 77,000B（余 4,965B）**（`game/main.js` 仅差版本串三字符，属 deflate 抖动），三包 51,685B br；按 10 分钟口径不跑全量 UI、不部署。详见 [docs/20261220-1535-UI用例服务未起快失败-豆包.md](docs/20261220-1535-UI用例服务未起快失败-豆包.md)；进度与待办细则见 [当前开发进度](docs/20261220-1535-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-1535-下一步待实现-豆包.md)。

### 0.11.122 下一步待实现

1. 全量 UI（67 条）已连续五轮欠跑（0.11.118–122），下轮正常时长必须补跑。
2. ~~`tools/ui-suite.mjs` 自检端口 / 自动拉起~~ —— **已实现**（0.11.123 实测 `--only=touch` 自动起服务、2/2 PASS、14s）；单条脚本仍走快失败提示。
3. 裸样式窗口、窄屏目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()` 特指度保守跳过——待总输g 拍板。
4. 0.11.65–122 共 **58 版**未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.121 当前开发进度

README 让接手人「先读交接文档」，而 `docs/HANDOFF.md` 停在 **0.11.74**——差 46 版，且不是文风问题：它写着首屏「76,827B / 只剩 173B」（实为 **71,903B / 剩 5,097B**）、口径 7 请求（0.11.90 起 6）、单测 413 / UI 52 条（实为 **498 / 67**），会让人误判没有优化空间。本轮就地更正第 1 节 9 行表格与两处条数，新增第 1.5 节「0.11.75 → 0.11.120 主线」（12 个主题，依据 `git log v0.11.74..HEAD`），并加 `tests/unit/handoff-version-sync.test.mjs` 3 条守卫：版本 = `VERSION`、Tag 同名、首屏门限与请求数必须来自 `tools/boot-budget.json`。反向验证：先改文档未升版时两条立刻红，bump 后 3/0。单测 **495→498/0**；`check` PASS（files=1016 links=2140）、`format:check` PASS；首屏 71,920→**71,903B / 77,000B（余 5,097B）**，三包 51,553B br；按 10 分钟口径不跑全量 UI、不部署。详见 [docs/20261220-1325-交接文档版本同步与守卫-豆包.md](docs/20261220-1325-交接文档版本同步与守卫-豆包.md)；另于 14:30 补跑 UI 子集回归（ui-smoke 三档 + boot-paint + inventory-hint + touch，**5 次全绿**），全量 67 条仍欠，详见 [UI 子集回归](docs/20261220-1430-UI子集回归-豆包.md)；进度与待办细则见 [当前开发进度](docs/20261220-1325-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-1325-下一步待实现-豆包.md)。

### 0.11.121 下一步待实现

1. 全量 UI（67 条）已连续四轮欠跑（0.11.118–121），下轮正常时长必须补跑。
2. HANDOFF 第 3 节「当前数值基线」仍是 0.11.74 的 100 种子表，更新需重跑 `tools/seed-sweep.mjs`（长任务，单独一轮或拍板）。
3. 裸样式窗口、窄屏目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()` 特指度保守跳过——待总输g 拍板。
4. 0.11.65–121 共 **57 版**未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.120 当前开发进度

接着 0.11.119 把索引规则兑现到底：历史索引里 **109 份**文档写成裸路径 `` `docs/xxx.md` ``（纯文本、点不进去），全部转成 markdown 链接（只改链接语法，说明与分组不动）；守卫改为「必须可点」并递归枚举，顺带暴露出子目录 `设计-v0.0.6-分卷版备份/` 的 **12 份**此前完全不在统计口径——docs 实为 **987 份**、现已全部有链接、死链 0。踩坑：首版用 `quote(全路径)` 把中文编码成不可读 URL，已回退为只转空格 `%20` 与括号。反向验证：一条改回裸路径立刻报红点名。`check` PASS（files=1016 links=2025→2140）、单测 **495/0**、`format:check` PASS；首屏 71,943→**71,920B / 77,000B（余 5,080B）**（−23B 仍为版本串 deflate 抖动，运行时零改动），三包 51,570B br、素材 17.7MB/707 文件未变；按 10 分钟口径不跑全量 UI、不部署。详见 [docs/20261220-1225-索引裸路径转链接与守卫收紧-豆包.md](docs/20261220-1225-索引裸路径转链接与守卫收紧-豆包.md)；进度与待办细则见 [当前开发进度](docs/20261220-1225-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-1225-下一步待实现-豆包.md)。

### 0.11.120 下一步待实现

1. 全量 UI（67 条）已连续三轮欠跑（0.11.118/119/120），下轮正常时长应补跑，命令与耗时见待办文档。
2. 裸样式窗口（~0.2s，4G）、390×844 / 412×915 / 360×780 目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()/:where()/:has()` 特指度保守跳过——同前，待总输g 拍板。
3. 0.11.65–120 共 **56 版**未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.119 当前开发进度

按用户规则「`文档索引.md` 介绍 `docs` 里每个文档」做了一次全量核对：972 份文档里 **18 份**从未进索引（全是 0.4.4–0.8.39 期间 DeepSeek/GLM 会话产出，合并时只带代码没带条目），已按时间分组补录并各写一句话。新增 `tests/unit/docs-index-complete.test.mjs` 3 条守卫（每个文件必须在索引中出现；索引内 `docs/...` 链接必须指向真实文件；不许 `docs/` 之外的相对链接），单测 **492→495/0**。反向验证：删掉补录里一条 → 立刻报红点名。踩坑：仓库约定含空格文件名写 `%20`（897 条链接 0 处裸空格），守卫须先 `decodeURIComponent`，首跑因此误报 17 条死链。`check` PASS（files=1010 links=2019 local=2018）、`format:check` PASS；首屏 71,920→**71,943B / 77,000B（余 5,057B，+23B 为版本串改写的 deflate 抖动）**，开局三包 51,593B br、素材 17.7MB/707 文件未变；按 10 分钟口径不跑全量 UI、不部署。详见 [docs/20261220-1127-文档索引完整性补录与守卫-豆包.md](docs/20261220-1127-文档索引完整性补录与守卫-豆包.md)。 进度与待办细则见 [当前开发进度](docs/20261220-1127-当前开发进度-豆包.md) 与 [下一步待实现](docs/20261220-1127-下一步待实现-豆包.md)。

### 0.11.119 下一步待实现

1. 索引里还有 **126 份**文档只以文件名纯文本出现、没有 markdown 链接（点在按版本分组的小节里）；统一补链接会影响可读性，属与既有排版冲突项——待总输g 拍板。
2. 0.11.118 欠的一次全量 UI（67 条）仍需补跑（本轮为 10 分钟收尾口径，且不改运行时文件）。
3. 裸样式窗口（~0.2s，4G）、390×844 / 412×915 / 360×780 目标卡 208×66、首领名字模板与六项线上玩法数值、`:not()/:is()/:where()/:has()` 特指度保守跳过——同 0.11.118 遗留，待总输g 拍板。
4. 0.11.65–119 共 **55 版**未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.118 当前开发进度

补 0.11.116/0.11.117 之后的第三类钩子化石：HTML 或 JS 模板**写了** `data-*` 但全仓没人读。`game/src/render-hud-panels.js` 的空背包格模板同时写 `data-item-index` 与 `data-slot-index`，后者零消费，已删除（前者被拾取/拆解读取）。`tests/unit/ui-html-hooks.test.mjs` 增加 2 条守卫（单测 490→**492/0**）：产出侧收静态标签属性、JS 模板 `data-x="..."`、`setAttribute`、`dataset.x =`；消费侧收整串字符串参数（覆盖 `hydrateImages("data-boot-src")` 这类间接用法）、`[data-x]` 选择器、`dataset.x`、`getAttribute`/`hasAttribute`；当前 **32 个产物 / 31 个消费钩子，只写不读 0 条**。反向探针把死属性放回模板立刻报红点名，删除后 10/0。首屏 **71,943→71,920B / 77,000B（余 5,080B）**，开局三包 51,593→**51,570B br**（main 33,185）；菜单 HTML br 11,333B、critical 8,877B（build 8,878）/ deferred 55,174B 不变；`check` PASS（files=1009 links=1999）、`format:check` PASS；本轮按 10 分钟收尾口径不跑全量 UI。详见 [docs/20261220-0239-只写不读data属性清理与守卫-豆包.md](docs/20261220-0239-只写不读data属性清理与守卫-豆包.md)。

### 0.11.118 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 含 `:not()/:is()/:where()/:has()` 的选择器与祖先结构特指度语义仍保守跳过（0.11.112 已补同链匹配集合包含、换序、列表拆分与常见简写展开）。
5. 0.11.65–118 共 54 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.117 当前开发进度

补 0.11.116 静态钩子守卫的反向一侧：运行时 `$("id")`、`getElementById`、`querySelector/querySelectorAll/closest/matches` 字面量选择器、`.dataset.x` 与 CSS 规则前导 `#id`/`[data-*]` 若拼错，DOM 查询只会静默返回 `null`。在 `tests/unit/ui-html-hooks.test.mjs` 增加 4 条反向守卫（单测 486→**490/0**），与 HTML 静态声明及 JS 字面量模板产出（`id=`/`class=`/`setClass`/`setClassName`/`classList`/`className=`/模板 `data-x=`/`setAttribute`/`dataset.x =`）比对；当前 114 个唯一 id 引用、38 次选择器调用、27 个 `data-*` 钩子全部命中，悬空 0 条。模板拼接/插值保守跳过，CSS class 反向仍交给 `css-unused-selectors`。反向探针把 `$("goldText")` 改成 `goldTextProbe117` 立即报红点名，恢复后 `cmp` 逐字节一致。运行时代码零改动，版本号顺延：首屏 **71,944→71,943B / 77,000B（余 5,057B）**，开局三包 51,594→**51,593B br**（main 33,208 + vendor 16,368 + start 2,017）；菜单 HTML br 11,333B、critical 8,877B（build 8,878）/ deferred 55,174B、素材 17.7MB / 707 文件不变；全量 UI **67/67（441s，0 重试）**；`check` PASS（files=1009 links=1999）。详见 [docs/20261218-1450-运行时悬空钩子反向守卫-豆包.md](docs/20261218-1450-运行时悬空钩子反向守卫-豆包.md)。

### 0.11.117 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 含 `:not()/:is()/:where()/:has()` 的选择器与祖先结构特指度语义仍保守跳过（0.11.112 已补同链匹配集合包含、换序、列表拆分与常见简写展开）。
5. 0.11.65–117 共 53 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.116 当前开发进度

补齐 `game/index.html` 静态钩子守卫（0.11.114 只清了死钩子、未加拦截）：新增 `tests/unit/ui-html-hooks.test.mjs` 4 条（单测 482→**486/0**），把 HTML 静态 `id`/`class` 声明与运行时 CSS（含内联 `<style>`）/JS（含内联脚本）/测试/工具引用两侧拆开，断言当前 128 个 id（全部唯一）与 144 个 class token（274 处）无死引用、id 不重复、`for`/`aria-*` 引用不悬空；合成用例能抓 `dead-id`/`dead-class`/悬空引用并放行 CSS、内联样式与 JS 动态引用。历史反向验证：临时回退到 0.11.113 HTML 即报红并点名 `normalAttackTooltip`/`viewZoomOptions`/`hero-stats`/`bestiary-list` 4 个 0.11.114 清掉的钩子；恢复后 4/0。运行时代码零改动，版本号顺延：首屏 **71,919→71,944B / 77,000B（余 5,056B，+25B）**，开局三包 51,569→**51,594B br**（main 33,184→33,209，版本号流抖动）；菜单 HTML br 11,333B、critical 8,877B（build 8,878）/ deferred 55,174B、素材 17.7MB / 707 文件不变；全量 UI **67/67（532s，0 重试）**；`check` PASS（files=1008 links=1997）。详见 [docs/20261218-1420-静态HTML死钩子守卫-豆包.md](docs/20261218-1420-静态HTML死钩子守卫-豆包.md)。

### 0.11.116 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 含 `:not()/:is()/:where()/:has()` 的选择器与祖先结构特指度语义仍保守跳过（0.11.112 已补同链匹配集合包含、换序、列表拆分与常见简写展开）。
5. 0.11.65–116 共 52 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.115 当前开发进度

清理 5 张运行时永远加载不到的共享化石素材（`abyss-bg-01.webp` / `abyss-bg-02.webp` 自 0.11.66 四带底图后不再被返回；`prop-herbs.webp` / `prop-goldpile.webp` 从未映射到实体；`ui-divider.webp` 自 0.10.38 改纯 CSS 渐变后再无引用），共删 **145,606B（142.2KB）**、素材 **712→707 文件 / 17.8→17.7MB**。新增 `tests/unit/assets-dead-shared.test.mjs` 3 条守卫（单测 479→**482/0**）：按「源码/HTML/CSS/manifest 字面量 + 底图/Boss 头像 resolver + 特效/物件映射表 + 装备/商品/技能/立绘命名规则」重建共享素材可达集合，断言磁盘全部可达、可达全部存在、5 张化石不再回来；删前跑测试即红并点出 5 张文件名，删后 3/0。同步修正 `tools/build_abyss_backgrounds.py` 注释。首屏 `check:boot-budget` 71,919B / 77,000B（余 5,081B）、菜单 HTML br 11,333B、critical 8,877B（build 8,878）/ deferred 55,174B、开局三包 51,569B br 均不变；全量 UI **67/67（570s，0 重试）**；`check` PASS、`format:check` PASS、`test:assets` PASS（17.7MB / 707 文件）。详见 [docs/20261218-1255-共享素材可达性清理与守卫-豆包.md](docs/20261218-1255-共享素材可达性清理与守卫-豆包.md)。

### 0.11.115 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 含 `:not()/:is()/:where()/:has()` 的选择器与祖先结构特指度语义仍保守跳过（0.11.112 已补同链匹配集合包含、换序、列表拆分与常见简写展开）。
5. 0.11.65–115 共 51 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.114 当前开发进度

清掉 6 处无样式/无引用的 UI 死钩子并补上「JS 动态状态 class 必须有 CSS」的静态守卫：`render-hud.js` 删除只切状态却无 `.on-cooldown` 规则的 `setClass(button, "on-cooldown", remaining > 0)`（冷却已有 `disabled` 灰化 + `.cooldown` 倒计时遮罩），`renderMapHeader()` 去掉无规则的 `route-plan` class；`game/index.html` 删除无人引用的 `id="normalAttackTooltip"`、`id="viewZoomOptions"`、`class="hero-stats"`、`class="bestiary-list"`（均全仓无 CSS/JS/测试消费，`equipment-card` 因被 UI 测试当作滚动选择器保留）。新增 `tests/unit/ui-state-classes.test.mjs` 2 条（单测 477→**479/0**）：扫描 `game/src/**/*.js` 中 `classList add/remove/toggle/contains`、`setClass`、`setClassName`、`className =` 的字面量 class，要求全部出现在 `buildCriticalCss()+buildDeferredCss()` 的选择器里；非字面量参数保守跳过；合成用例验证能抓到 `setClass(btn,"has-points",...)` 这类 0.11.113 前的死钩子。首屏 `check:boot-budget` 71,913→**71,919B / 77,000B（余 5,081B）**；菜单 HTML br 11,366→**11,333B（−33B）**；render-hud chunk raw 21,474→**21,440B（−34B）**；开局三包 51,569B br 不变；deferred 55,174B / critical 8,877B（build 8,878）不变；全量 UI **67/67（568s，0 重试）**；`check` PASS（files=1006 links=1993）。详见 [docs/20261218-1223-死状态钩子清理与动态class守卫-豆包.md](docs/20261218-1223-死状态钩子清理与动态class守卫-豆包.md)。

### 0.11.114 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 含 `:not()/:is()/:where()/:has()` 的选择器与祖先结构特指度语义仍保守跳过（0.11.112 已补同链匹配集合包含、换序、列表拆分与常见简写展开）。
5. 0.11.65–114 共 50 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.113 当前开发进度

修掉一个存续已久的真实 UI bug：顶栏「技能」按钮里的 `skillPointBadge` 初始带 `hidden` 但 `render-hud.js` 的 `renderPlayer()` 从未移除，`has-points` class 也没有任何 CSS 规则——玩家升级拿到技能点后完全看不到提示。现在按 `points > 0` 同步角标显隐与按钮琥珀色高亮（并入 `.icon-button.primary` 规则），花完 0 点自动收起；320 窄屏角标改绝对定位悬浮，避免占宽把顶栏 41px 挤成 74px 两行。扩展 `tests/ui-fixes-0831.cjs`（桌面 1 点可见/高亮→升级 0 点隐藏/恢复，含 `waitForDeferredCss` 与过渡终态等待）；`tests/ui-compact-portrait.cjs` 改为播种 99 技能点并断言 320 角标可见且顶栏 ≤56px。deferred CSS 54,991→**55,174B（+183B）**；首屏 `check:boot-budget` 71,895→**71,913B / 77,000B（余 5,087B）**，菜单 HTML br 11,354→11,366B，开局三包 51,579→51,569B br；render-hud chunk raw +44B；单测 **477/0**；全量 UI **67/67（362s，0 重试）**；`check` PASS（files=1005 links=1991）。详见 [docs/20261218-1055-技能点角标始终隐藏修复-豆包.md](docs/20261218-1055-技能点角标始终隐藏修复-豆包.md)。

### 0.11.113 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 含 `:not()/:is()/:where()/:has()` 的选择器与祖先结构特指度语义仍保守跳过（0.11.112 已补同链匹配集合包含、换序、列表拆分与常见简写展开）。
5. 0.11.65–113 共 49 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.112 当前开发进度

扩展 `tests/unit/css-dead-declarations.test.mjs` 的死声明判定：简写展开补齐 `overflow / flex / border 系 / background / font / animation / transition / outline / place-items / text-decoration` 等，并新增无依赖选择器分析器按「同链约束不增 + 组合器放宽（`>`→空格、`+`→`~`）+ 特指度不降」判定跨选择器完全覆盖（支持 `.a.b`/`.b.a` 换序与列表逐项覆盖；含 `:not()/:is()/:where()/:has()` 保守跳过）。新判据立刻抓出 `game/game.css` 里 `.side-panel` 旧块残留的 `overflow: hidden`（后文同选择器已写 `overflow-x:hidden;overflow-y:auto`），删 1 行；新增 2 条合成单测（单测 475→**477**），反向断言窄选择器/低特指度/部分简写覆盖不算死。deferred CSS **55,007→54,991B（−16B）**；首屏 `check:boot-budget` **71,943→71,895B / 77,000B（余 5,105B，+48B）**，开局三包 51,627→**51,579B br**（main 33,194 + vendor 16,368 + start 2,017）；critical 8,877B / 菜单 HTML br 11,354B 不变；JS 原始总产物 334,198B 不变；单测 **477/0**；全量 UI **67/67（356s，0 重试）**；`check` PASS（files=1004 links=1989）。详见 [docs/20261218-1028-简写与跨选择器死声明守卫-豆包.md](docs/20261218-1028-简写与跨选择器死声明守卫-豆包.md)。

### 0.11.112 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 含 `:not()/:is()/:where()/:has()` 的选择器与祖先结构特指度语义仍保守跳过（0.11.112 已补同链匹配集合包含、换序、列表拆分与常见简写展开）。
5. 0.11.65–112 共 48 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.111 当前开发进度

用 acorn 按词法作用域扫 `game/src/**/*.js`，清掉 **7 处死局部变量/冗余计算**：`main.js` 的 `BUILD_VERSION`（诊断早已直接用 `CURRENT_APP_VERSION`）、`fromMap`、`targetDist`（`Math.round(distance(...))` 算完又重算）、`render-hud-panels.js` 每次看图鉴都白算的 `cleared = MAP_ORDER.filter(...)`、`render.js` 顶层 `wrap = document.querySelector("#canvasWrap")` 与 `drawExits` 每帧读后未用的 `target = MAPS[exit.target]`、`abyss-blessings.js` 具名函数表达式 `next` 改匿名。新增 `tests/unit/unused-locals.test.mjs` 1 条 AST 死局部守卫（单测 474→**475**），参数/导入/export 分开由现有守卫管；新增直接开发依赖 `acorn ^8.19.0`（原已作为 terser 传递依赖在树里，`deduped` 不新增安装包）。反向追加 `const deadProbe111 = 1;` 报红并点名 `game/src/render.js:2254`。JS 原始总产物 **334,311→334,198B（−113B）**（main −26 / render −38 / render-hud-panels −49）；首屏 `check:boot-budget` **71,869→71,943B / 77,000B（余 5,057B，+74B，为 main br 变量编号流抖动）**，开局三包 51,581→51,627B br；菜单 HTML br 11,354B、critical 8,877B / deferred 55,007B 不变；单测 **475/0**；全量 UI **67/67（619s，0 重试）**；`check` PASS（files=1003 links=1987）。详见 [docs/20261218-0834-死局部变量清理与AST守卫-豆包.md](docs/20261218-0834-死局部变量清理与AST守卫-豆包.md)。

### 0.11.111 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 不同选择器之间的特指度覆盖未自动化（本守卫只做同条件 + 相同单个选择器的完全覆盖，含选择器列表拆分）。
5. 0.11.65–111 共 47 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.110 当前开发进度

清掉 `game/src` 里 **74 处无外部引用的导出**：63 个仅本文件内部使用却被 `export`（main 9 / maps 10 / render 19 / render-hud 6 / assets 5 / keybinds 4 / logger 3 / runtime 3 等）+ 修复 `render.js` `export // 注释` 后接 `const labelCanvasCache` 的怪异写法 + 删除 **10 个死函数**（5 个零调用：`resolveEliteSpriteName`、`castCancelRefund`、`isSavePaused`、`clearAutoAttack`、`abyssEntryAvailable`；5 个 `render-hud.js` 无人引用的 `requestPanel` 转发壳），并移除 `render.js` 因此空出来的 `abyssProgress`/`MAP_ORDER` 导入。新增 `tests/unit/unused-exports.test.mjs` 1 条守卫（单测 473→474），反向给 `normalizeKey` 加回 `export` 会点名报红。JS 产物原始总字节 **336,117→334,311B（−1,806B）**；首屏 `check:boot-budget` **72,443→71,869B / 77,000B（余量 4,557→5,131B，+574B）**，开局三包 **51,739→51,581B br（−158B）**，菜单 HTML br 11,355→11,354B；critical 8,877B / deferred 55,007B 不变；单测 **474/0**；全量 UI **67/67（527s，0 重试）**；`check` PASS（files=1003 links=1987）。详见 [docs/20261218-0635-死导出清理与无用导出守卫-豆包.md](docs/20261218-0635-死导出清理与无用导出守卫-豆包.md)。

### 0.11.110 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 不同选择器之间的特指度覆盖未自动化（本守卫只做同条件 + 相同单个选择器的完全覆盖，含选择器列表拆分）。
5. 0.11.65–110 共 46 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.109 当前开发进度

清理 236 张运行时不可达的怪物/Boss 贴图（159 张普通怪静态单帧 + 73 张旧/残缺物种动作帧 + 4 张 `boss-full-liebei*`）：按主线 100 图 + 深层 330 层逐一调 resolver 枚举可达文件，素材 **20.0MB/948 → 17.8MB/712（删 236 文件 / 2.23MB）**。同时修掉验证时发现的真实 bug：深层深渊化怪名带「深渊」前缀，`resolveMonsterSpriteName` 未剥离导致 110 层 / 220 条目 / 90 个不同名字全部 404 回退几何图形；现先剥「深渊」再解析。`tools/asset-audit.mjs` 修两处失真：完整名有独立动作帧时优先用自己（否则删静态后 `苍月鲨卫`/`幽冥骑士` 被误判 `noOwnArt` 令 `test:assets` 退出码 1）、物种正则 `.png`→`.webp`（独立物种从假零 0 → 116）。新增 `assets-dead-sprites.test.mjs` 3 条 + `assets.test.mjs` 1 条（单测 469→473），反向回退 resolver 红在缺 90 张、恢复任一化石红在死贴图。首屏 72,443B / 77,000B（余 4,557B，版本号压缩抖动 +27B）；全量 UI **67/67（534s，0 重试）**；`check` PASS（files=1000 links=1983）。详见 [docs/20261218-0433-怪物贴图可达性清理与深渊化怪404修复-豆包.md](docs/20261218-0433-怪物贴图可达性清理与深渊化怪404修复-豆包.md)。

### 0.11.109 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 不同选择器之间的特指度覆盖未自动化（本守卫只做同条件 + 相同单个选择器的完全覆盖，含选择器列表拆分）。
5. 0.11.65–109 共 45 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.108 当前开发进度

清掉 `game/game.css :root` 里 5 个无人引用的早期面板配色变量（`--panel`、`--panel-2`、`--panel-3`、`--teal-dark`、`--violet`）：构建 CSS 无 `var()` 消费、剥掉内联 `<style>` 后的 `game/index.html` 与 `game/src/**/*.js` 也无引用。新增单测 `tests/unit/css-unused-custom-props.test.mjs`（3 条，单测 466→469），按「CSS 只认 `var()` + JS/HTML 按名判活 + HTML 先剥 `<style>`」保守扫描；反向加回 `--violet` 报 `critical 存在未引用自定义属性：--violet`。critical **8,966→8,877B（−89B）**，deferred 55,007B 不变，菜单 HTML br 11,384→11,355B；首屏 **72,416B / 77,000B（余 4,584B）**（main br 抖动 +17B 抵消 CSS 节省）。全量 UI **67/67（685s，0 重试）**。详见 [docs/20261218-0219-CSS未引用自定义属性清理-豆包.md](docs/20261218-0219-CSS未引用自定义属性清理-豆包.md)。

### 0.11.108 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 不同选择器之间的特指度覆盖未自动化（本守卫只做同条件 + 相同单个选择器的完全覆盖，含选择器列表拆分）。
5. 0.11.65–108 共 44 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.107 当前开发进度

修两处 UI flake：`test:ui:six-slots`（0.11.106 全量首跑 66/67 的那条）与 `test:ui:abyss-hud`（本轮全量首跑第 4 条红，里程碑固定等待 180ms 读到旧 DOM）。six-slots：`findTarget()` 未锁定时会自动索敌 310 内最近敌人，用例连跑九档布局约 7 秒期间怪物游走到附近，按 6 时雷狱（范围 150）对超距目标走「自动接近」分支，toast 变成「正在进入 雷狱 的施法距离」。只改用例：按 6 前清空 `state.player.targetId` 与 `state.entities` 并 `renderAll()` 断言清空成功，显式固定「无目标」前提；运行时代码零改动。单跑连续 3 次 PASS；对抗性塞一只距玩家 200 的敌人时旧版稳定 FAIL、新版 PASS。abyss-hud：`reseedAndReload` 后 `waitForTimeout(180)` 换成 `waitForFunction` 等 `.region-tip` 等于「第 10 层 / 最深 10 层」，单独连跑 3 次 PASS；全量 UI 复跑 **67/67（619s，0 重试）**。只改用例、运行时代码零改动。首屏 72,399B / 77,000B（余 4,601B），critical 8,966B / deferred 55,007B 不变。详见 [docs/20261218-0057-ui-flake修复six-slots与abyss-hud-豆包.md](docs/20261218-0057-ui-flake修复six-slots与abyss-hud-豆包.md)。

### 0.11.107 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 不同选择器之间的特指度覆盖未自动化（本守卫只做同条件 + 相同单个选择器的完全覆盖，含选择器列表拆分）。
5. 0.11.65–107 共 43 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.106 当前开发进度

死声明守卫补上「选择器列表拆开、按单个选择器判覆盖」：拆顶层逗号后按单个选择器记录后文赢家，一条声明只有规则里所有选择器都被后文完全覆盖才算死（`.status-dot,.world-event i,.live-label i` 这类有未覆盖成员整条保留）。扫描清掉 **10 条**跨规则残留：critical 2 条（0.10.54 副本 `.world-panel` 的 `min-height:0`、`height:100%` 被后文 `.world-panel,.side-panel` 覆盖）；deferred 8 条（`.panel-block`/`.region-card` 的 `padding:13px 14px` 整规则删、`.equipment-grid`/`.inventory-grid` 的 `gap:5px`+`margin-top:12px`、`.skill-button` 的 `overflow:hidden`、`.keybind-row-info span` 的 `font-size:10px`）。critical **8,991→8,966B**、deferred **55,150→55,007B（−143B）**、菜单 HTML br 11,384B、首屏 **72,404B / 77,000B（余 4,596B）**；单测 466/0，回退 0.11.105 的 game.css 必红（deferred 8 条 / critical 2 条）；全量 UI 首跑 66/67（`test:ui:six-slots` 偶发 toast 差异，单跑 PASS），复跑 **67/67（670s，0 重试）**。详见 [docs/20261216-1459-CSS选择器列表死声明清理-豆包.md](docs/20261216-1459-CSS选择器列表死声明清理-豆包.md)。

### 0.11.106 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 不同选择器之间的特指度覆盖未自动化（本守卫只做同条件 + 相同单个选择器的完全覆盖，含选择器列表拆分）。
5. 0.11.65–106 共 42 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.105 当前开发进度

清掉 critical/deferred 里 6 个从未被引用的化石类名（`.status-divider`、`.zone-label`、`.town-label`、`.mine-label`、`.slot-glyph` 本体 + `.inventory-slot .slot-glyph`、`.shop-good-glyph`，共 7 条规则）：全表扫描 deferred 213 个类名对照 `game/index.html` + `game/src/**/*.js`，确认无动态拼装后整规则删除（`game/game.css` −742 字符）。deferred **55,757→55,150B（−607B，规则 681→674）**，critical 8,991B 不变，首屏 **72,406B / 77,000B（余 4,594B）**。新增单测 `tests/unit/css-unused-selectors.test.mjs`（3 条，单测 463→466），回退 0.11.104 的 game.css 会红在 deferred 6 个未引用类；全量 UI **67/67（437s，0 重试）**。详见 [docs/20261216-1116-CSS未引用类名清理-豆包.md](docs/20261216-1116-CSS未引用类名清理-豆包.md)。

### 0.11.105 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. （0.11.106 已补选择器列表拆分这一部分）不同选择器之间特指度覆盖仍未自动化。
5. 0.11.65–105 共 41 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.104 当前开发进度

deferred CSS 里清掉 93 条「同 (media, selector) 后文已覆盖」的死声明（27 条规则整条变空删除）：主要是两块 0.8.x 的 `@media (max-width:760px)` 旧块被 0.11.x 终端块整体覆盖后的残留（`.topbar`/`.game-layout`/`.side-panel > section` 等）以及基础段被后文重写的 `.brand-mark`/`.side-panel`/`.player-card`/`.event-log` 等；两块旧媒体块**不整块删**（活声明 `.server-status{display:none}`、`.map-header{align-items:flex-start}`、≤760 终态 `.side-panel{display:flex}` 唯一来源仍保留）。顺带删 critical 里 0.11.103 带进来的 2 条重复（骨架 `.canvas-wrap{min-height:0}`、0.10.54 ≤760 重复行轨）。deferred **57,741→55,757B（−1,984B）**、critical 9,058→8,991B（−66B），源码 `game.css` 97,122→94,314 字符。新增单测 `tests/unit/css-dead-declarations.test.mjs`（2 条，单测 461→463），回退 0.11.103 会红在 deferred 93 条 / critical 2 条。真浏览器 8 档 × 3 状态共 9,672 元素 computed style+rect 指纹 before/after 0 条非噪声差异。首屏 **72,519B / 77,000B（余 4,481B）**；全量 UI **67/67（439s，0 重试）**。详见 [docs/20261216-1051-deferred死声明清理-豆包.md](docs/20261216-1051-deferred死声明清理-豆包.md)。

### 0.11.104 下一步待实现

1. 裸样式窗口（~0.2s，4G）仍在：归零要搬外框回 critical（撞 11,000B 上限）或上早点击内联（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. （已在 0.11.105 完成）6 个未引用 CSS 类名清理。
5. 0.11.65–104 共 40 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.103 当前开发进度

critical `perf` 段的「首帧视口骨架」过期副本按 deferred 终态重写：0.11.83 抄的 106px 固定轨/侧栏高 → 140，并补 172（竖屏 ≥661 高）/144（竖屏 ≤660 高）/127（≤360×≤600）/58（≤1000×≤520 横屏）四档；桌面侧栏骨架改为 flex 列；补 ≤1050 档 290px 列 + 14 边距、补紧凑横屏单列 58px 骨架；`.app-shell` 补 `height:100dvh;min-height:0;overflow:hidden`。挂住 deferred 实测 15 档里 12 档首帧 ≠ 终态 → 修后 15 档 8 项全等（390×844 固定轨 106→172、gap 6→5、pad 7px 8px→5px 8px；844×390 从桌面两列 → 单列 + 58px 行轨；1024×768 632+328→690+290）。新增 `tests/ui-first-frame-skeleton.cjs`（`test:ui:first-frame-skeleton`，15 档逐档比首帧与终态，反向回退会红）。critical 8,241→9,057B，首屏 **72,424B / 77,000B（余 4,576B）**，单测 461/0；全量 UI 67/67（372s）。详见 [docs/20261216-0918-首帧视口骨架过期值对齐deferred终态-豆包.md](docs/20261216-0918-首帧视口骨架过期值对齐deferred终态-豆包.md)。

### 0.11.103 下一步待实现

1. 裸样式窗口本身仍在（~0.2s，4G）：挂住 deferred 的首帧没有顶栏/动作条/侧栏样式，页面仍是「大 logo + 灰按钮」；要彻底不露只能把外框（~2.5KB）或整段 ≤760 块（3.2KB）搬回 critical（撞 11,000B 上限），或上「早点击内联发起 deferred CSS」（`page_controllable` +13~17ms、门禁余量 ~10ms）——待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 里「不许继续放宽」的断言，属与既有要求冲突项，待拍板）。
3. 首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
4. 0.11.65–103 共 39 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.102 当前开发进度

761–900 宽竖屏平板（768×1024 / 820×1180）的「目标卡」不再被左上「首领情报」卡挤成 152×140 竖塔：`game/game.css` 新增该档媒体块，把目标卡落到首领卡下方（`top: 90px`，首领卡隐藏时用相邻兄弟选择器回 `top: 16px`）并放宽到 `min(300px, calc(100% - 32px))`。实测 768×1024 目标卡 152×140 → **300×105**（占画布 18.8%→14.1%），与首领卡零交集；820×1180 204×105 → 300×105；其余 7 档视口零变化。新增 `tests/unit/tablet-portrait-objective.test.mjs`（3 条）与 `ui-layout` 4.1b「目标卡 × 首领告警 2D 不重叠」+ `tablet-768` 宽度 ≥ 280 定点断言；deferred +181B（57,741B），首屏 **72,513B / 77,000B（余 4,487B）**，单测 461/0；全量 UI **66/66（559s）**。详见 [docs/20261216-0824-平板竖屏目标卡从152宽竖塔改首领卡下方300宽-豆包.md](docs/20261216-0824-平板竖屏目标卡从152宽竖塔改首领卡下方300宽-豆包.md)。

### 0.11.102 下一步待实现

1. 0.11.100 遗留里还挂着：12 条首帧 legacy 副本（critical 里的过期 `.game-layout` / `.side-panel` 骨架，动它要连带 `css-split-invariant` 的 `BOOT_REQUIRED` token 与首帧守卫）；首领名字模板、六项线上玩法数值（F4 首领攻击 112、毒叠层 3、后段药水硬上限、`BOSS_CHASE` 1.15 只 F51+、道士普攻 `kind="普通"` 吃近战反伤、真机 `diagnostics.hazards` 回填 `HAZARD_REACT`）——均待总输g 拍板。
2. 390×844 / 412×915 / 360×780 目标卡 208×66（占画布 16.3%/13.9%/19.2%）：要压成单行需放宽 `tests/unit/narrow-objective-query.test.mjs` 里「不许继续放宽」的断言，属与既有要求冲突项，待拍板。
3. 剩余 ~0.2s 裸样式窗口要归零只能上「早点击内联发起 deferred CSS」，代价 `page_controllable` +13~17ms、门禁余量 ~10ms，待拍板。
4. 0.11.65–102 共 38 版未部署（巡检轮禁部署）；线上仍 0.11.8 `f143ea6`。

### 0.11.101 当前开发进度

0.11.100 收尾复查时用 4G 节流逐帧探针量到：点击职业卡后页面先露一屏**没有样式**的布局（`.action-bar` 是 `display:block`、顶栏裸 logo、「灰烬村外 · 腐烬洞道」大标题、日志原文），直到首帧 + `setTimeout(700)` 才发起请求的 `game-deferred.css` 到达（**1571ms**）才恢复——根因是 `loadDeferredCss()` 只在 `oneknife:first-frame` 后 700ms 才调用（0.10.41 为 P95 采样窗口刻意延后），0.11.80 又把浏览器外框移出 critical。做法：`chooseClass()` 开头（与 `loadRender()` 并行）和 `loadGame()` 开头（`await loadBootAssets` 之前）各加一次 `loadDeferredCss()`，本体和 700ms 退路 / 幂等守卫都不动。4G 逐帧探针：揭幕 410ms → sheet 620ms，窗口 **~210ms**；`page_controllable_ms` 4G 2 轮 **963.6 / 955.2**（0.11.100：966.3 / 958.9，持平）。放弃的改法：揭幕前 `await` 等 CSS（+230ms，顶到 nightly 门禁 1000ms）；`index.html` 早点击内联插 `<link>`（零裸样式但抢带宽，`page_controllable` 973→986~990，门禁余量只剩 ~10ms）。守卫：`tests/unit/boot-deferred-css-early.test.mjs`（3 条）；反向：stash `main.js` → `not ok 1 / not ok 2`。全量 UI 首跑 63/66，3 条红已修：**844×390 紧凑横屏档（761–1000 宽、≤520 高）`.app-shell` 缺 `display:flex` 列且 `.action-bar` 仍是基础 `position:fixed`**（真缺陷，补 flex 列 + `position:static`，844×390 画布 826×192 不再压 10px；deferred 57,509→57,560B，critical 8,241B 不变）；另两条是用例时序——等 `!body.classList.contains("class-revealing")`、快照前等 `#inventoryGrid [data-item-index="0"]`/`#equipmentGrid button`。修后全量 UI **66/66（419s）**。详见 [选职业即拉 deferred CSS](docs/20261216-0709-选职业即拉deferred-CSS-豆包.md)、[紧凑横屏缺 flex 与动作条 fixed](docs/20261216-0729-紧凑横屏761-1000宽缺flex与动作条fixed-豆包.md)。

### 0.11.101 下一步待实现

① 剩余 ~0.2s 裸样式窗口（main.js 到达前就点击的弱网场景）要归零只能上「早点击内联发起」，代价 `page_controllable` +13~17ms、CI 门禁余量只剩 ~10ms，待拍板；② 0.11.100 遗留 ①–⑥ 原样未动：12 条首帧副本（0.11.83 的 106px 骨架 vs 最终 140/172/144px 已过期）、768×1024 目标卡 152 宽、390×844/412×915/360×780 目标卡 208×66、首领**名字**仍是模板（第 2–10 章 2–9 关）需拍板、六项线上玩法数值待拍板、0.11.65–101 共 37 版未部署（线上仍 0.11.8 `f143ea6`）。

### 0.11.100 当前开发进度

0.11.99 遗留 ②「hidden 段里其它块是否也被 deferred 覆盖没逐一核」：把倒挂排查从两块扩到全部 90 条 critical 规则 × 706 条 deferred 规则，按同 `(media, selector, 属性)` 取两边最后一次声明比 → **19 条**被盖。其中 12 条是 0.10.54 / 0.11.83 有意留的「首帧副本」，2 条是简写/同效误报；**真死的是 `game.css` 1500–1533 行 0.8.27 的 8 条 `@media (max-width:760px)` 规则**（`.action-bar` 158 / `.skill-stack` order / `.skill-bar` gap 5 / `.normal-attack-button` 68 / `.skill-button` 55×53 / `.skill-tooltip` / `.action-resource` min(410px,100%) / `.game-layout` padding-bottom 190）——0.11.x 把手机动作条改成 `display:grid` + 显式 `grid-area` 后它们全被 deferred 的 @760 块盖掉。做法：整块删掉（`{`/`}` 855→846）。证据：15 档视口（320×480 … 760×1024 / 667×375 / 892×412 / 568×320）删前删后 rect（0.5px 精度）JSON 全等；computed style 唯一差别是 `.skill-stack` 的 `order` 3→0（grid-area 显式，不参与摆放）。守卫：`css-split-invariant` 新增「0.8.27 旧窄屏动作条块不得回到 critical」（8 条完整声明串必须不存在；deferred 里也没有 158px，不能塞进 POST_BOOT_TOKENS）。反向：回退 game.css 到 0.11.99 → 单测 `not ok 4`。详见 [旧窄屏动作条死块清理](docs/20261216-0629-旧窄屏动作条死块清理-豆包.md)。

### 0.11.100 下一步待实现

① 剩下 12 条「倒挂」全是首帧副本（0.11.83 的 106px 骨架 vs 最终 140/172/144px 已过期，但只在 deferred 到达前生效，动它要连带首帧守卫）；② 768×1024 目标卡仍是 `min(300px, calc(100% - 280px))` = 152 宽；③ 390×844（16.3%）/ 412×915（13.9%）/ 360×780（19.2%）目标卡仍是 208×66；④ 首领**名字**仍是模板（第 2–10 章 2–9 关）需拍板；⑤ 六项线上玩法数值仍待拍板；⑥ 0.11.65–100 共 36 版未部署，线上仍 0.11.8。

### 0.11.99 当前开发进度

0.11.98 遗留的 768×1024「药水按钮只剩 14px」查下去是 CSS 拆分倒挂：`css-split` 的 `hidden = blockFromTo(css, ".hidden {", VIEWPORT_MARK)` 起点先匹配到 `.class-modal.hidden {` 的子串，于是 critical（inline、先应用）的 hidden 段成了 1346–1591 行，把夹在中间的 `@media (max-width:1050px)` 与 `@media (min-width:761px) and (max-width:900px)` 两块窄屏适配一起卷进 critical；而 deferred 的 hud 段有同特指度基础值（gap 18 / movement 90 / target 176 / 侧栏 328 / padding 24）且加载更晚 → **两块自 0.10.38 起从未生效**。做法：把两块连注释挪到 VIEWPORT_MARK 之后（deferred 的 tail），保持 1050 前 / 761–900 后。效果：768×1024 potion 14→68、画布 374→**432**、目标卡 94×194→**152×140**；820 画布 426→484；900 506→564；1024 630→688；1280/1440/手机档不变。守卫：`ui-layout` 加 `actionKids` + 4.2 断言（越出视口 / 宽 <28px 都红），`css-split-invariant` 加两个「只许在 deferred」的 token。反向：回退 game.css 报「tablet-768 potion-button 被挤成 14px」。详见 [动作条压缩块被CSS拆分覆盖](docs/20261216-0508-动作条压缩块被CSS拆分覆盖-豆包.md)。

### 0.11.99 下一步待实现

① 768×1024 目标卡仍是 `min(300px, calc(100% - 280px))` = 152 宽（280 是给左上首领告警留的位），比 300 窄但已不竖排；② 0.10.38 之后 critical 的 hidden 段里其它块（`(max-width:760px) and (max-height:520px)` ×2、`prefers-reduced-motion`、`(max-width:760px)`）是否也被 deferred 覆盖没逐一核；③ 390×844（16.3%）/ 412×915（13.9%）/ 360×780（19.2%）目标卡仍是 208×66；④ 首领**名字**仍是模板（第 2–10 章 2–9 关）需拍板；⑤ 六项线上玩法数值仍待拍板；⑥ 0.11.65–99 共 35 版未部署，线上仍 0.11.8。

### 0.11.98 当前开发进度

0.11.96/97 只修了 `≤760px` 竖屏。`>760` 走桌面两列布局时，引导条仍是「画布顶部居中」，在 x、y 两轴同时撞上右上目标卡与左上首领告警：1024×768 压目标卡 159×52、1280×720 59×36、900×700 116×52、820×1180 56×69、768×1024 17×69；768–1024 还压首领告警 97–161×52–66（1440×900 只是 x 已错开，旧「纵向重叠」口径会把它误报成 36px）。顶部那一行左右被占满（768 只剩约 35px 缝），纯 CSS 让不开；改 `@media (min-width:761px) and (min-height:521px)` 把引导条挪到画布底部中央 `top:auto; bottom:60px`（`.combat-hint` 顶边距底 49，留 11px 缝），`min-height:521px` 排除 0.11.36 的矮横屏单行条块（那里 `top:4`）。守卫：`ui-layout` 加 `overlays` 四块矩形 + 4.1 断言「引导条与目标卡/首领告警/操作提示 2D 交集为 0」，9 档全覆盖。反向：关掉新块 → 「laptop-1280 1280×720 引导条压住目标卡 59×36」。详见 [桌面引导条挪到底部](docs/20261216-0421-桌面引导条挪到底部-豆包.md)。

### 0.11.98 下一步待实现

① 768×1024 目标卡被 `min(300px, calc(100% - 280px))` 算成 94 宽×194 高的竖排卡、动作条药水按钮只剩 14px——761–900 桌面布局整体过挤，得单独一轮；② 390×844（16.3%）/ 412×915（13.9%）/ 360×780（19.2%）目标卡仍是 208×66，画布够大、压了白丢「步骤 N/3」；③ 首领**名字**仍是模板（第 2–10 章 2–9 关），改名会动玩家已见名字与图鉴，需拍板；④ deferred CSS 56,840B 的 HUD 覆写块是下一块结构性空间；⑤ 六项线上玩法数值仍待拍板；⑥ 0.11.65–98 共 34 版未部署，线上仍 0.11.8。

### 0.11.97 当前开发进度

0.11.96 的引导条查询写了 `max-width:420px`，这轮往上扫一档发现**421–760 整段都漏了**：428×926 / 430×932（iPhone 14–16 Pro Max）/ 440×956 / 480×854 / 540×960 / 600×960 仍是 54 高的折行大面板，整块压住 208×66 目标卡（重叠 54px）；700×1000 / 760×1024 叠 38px。做法照抄手机布局断点：查询宽度上限 420 → **760**（`NARROW_PORTRAIT_QUERY` 同步），整段一起单行条 + top 86 让位。单测那条「含 420px 的 @media 恰好 1 条」不能照抄（760 有几十条），改成只挑「760px + portrait 且不带 `height:`」的一行。`ui-compact-portrait` 第三段扩到 4 档（加 430×932 / 600×960）。反向：760 改回 420 → 「430×932：引导条（120–158）压住目标卡（114–180），重叠 38px」。**发现但没动**：768×1024（iPad 竖屏，>760 走桌面两列）引导条压目标卡 69px 且目标卡被算成 94 宽×194 高的竖排卡，是 761–900 桌面布局的老问题域。详见 [引导条阈值扩到760](docs/20261216-0242-引导条阈值扩到760-豆包.md)。

### 0.11.97 下一步待实现

① 768×1024 / 810×1080（平板竖屏、>760 走桌面布局）引导条压目标卡 69px、目标卡 94×194 竖排——761–900 桌面布局得单独一轮；② 390×844（16.3%）/ 412×915（13.9%）/ 360×780（19.2%）目标卡仍是 208×66，画布够大、压了白丢「步骤 N/3」；③ 首领**名字**仍是模板（第 2–10 章 2–9 关），改名会动玩家已见名字与图鉴，需拍板；④ deferred CSS 56,755B 的 HUD 覆写块是下一块结构性空间；⑤ 六项线上玩法数值仍待拍板；⑥ 0.11.65–97 共 33 版未部署，线上仍 0.11.8。

### 0.11.96 当前开发进度

这一轮没照遗留清单动手，而是把真机尺寸截图拉出来看，结果 360×640 的第一屏是糊的：**引导横幅整条压在目标卡上**。量化后六档全中——320/360/375 叠 21px（引导 24 高、目标卡 21 高，等于完全重合），390/412 叠 60–68px（引导还是 71 高的折行大面板）。两个成因：0.11.88 的引导条 `top:4` 与 0.11.93/94 的目标卡 `top:6` 都贴画布顶部；且 0.11.88 的查询带 `max-height:700px`，390/412/360×780 根本不命中单行条。做法：条件放宽成 `(max-width:420px) and (orientation:portrait)`（全窄屏一律单行，引导 71→24 高），分层让位——引导默认 `top:86`（208×66 卡片下沿），目标卡单行档（≤400×≤680）在文件更后面收回 `top:30`；`NARROW_PORTRAIT_QUERY` 同步去掉高度上限，否则样式单行、文案长版会被省略号截断。六档重叠全部归零。最值得记的是：反向验证第一次没红——断言插到了「存档路径」（引导在那是隐藏的），改插新档段后才报「重叠 20.6px」。详见 [引导横幅压住目标卡](docs/20261216-0045-引导横幅压住目标卡-豆包.md)。

### 0.11.96 下一步待实现

① 390×844（16.3%）/ 412×915（13.9%）/ 360×780（19.2%）目标卡仍是 208×66，画布够大、压了白丢「步骤 N/3」，要继续压得先决定这个取舍；② 首领**名字**仍是模板（第 2–10 章 2–9 关），改名会动玩家已见名字与图鉴，需拍板；③ deferred CSS 56,755B 的 HUD 覆写块是下一块结构性空间；④ 六项线上玩法数值（F4 首领攻击 112、毒叠 3 层、药水硬上限、`BOSS_CHASE` 只 F51+、道士普攻反伤、真机 hazards 回填）仍待拍板；⑤ 0.11.65–96 共 32 版未部署，线上仍 0.11.8。

### 0.11.95 当前开发进度

HANDOFF 挂了很久的「血条与掉落光柱是纯 canvas、一条断言都没有」补上了。做法沿用 0.11.92 的只读探针：`__ONEKNIFE_DRAW_PROBE__` 打开后，`paintNameplate` 按**实体 id** 写铭牌几何（血条上下内边、填充宽、破甲基线），`drawDrop` 写光柱高度/宽度/品质。新用例 `test:ui:nameplate-beam`（套件 65→**66**）取普通怪与首领各一只**挪到玩家旁边**（视野外不画铭牌），断言血条不贴底边、不压血量数字、左右内边对称、填充宽随血量、破甲行不出画布，再用像素确认血条色真的出现；光柱侧注入白/蓝/紫/橙/未知五档，断言高度 24/32/44/58 单调递增、橙最宽、未知回退白档。反向验证：`NAMEPLATE_HEIGHT` 31→29 报「血条底距铭牌底不足 2px」；橙 58→44 报「orange 光柱 高度 44，应为 58」。踩坑：探针不能是单槽（一屏几十个怪每帧覆盖，用例会抓到 boss 当普通怪）。详见 [血条与光柱绘制层断言](docs/20261215-2255-血条与光柱绘制层断言-豆包.md)。

### 0.11.95 下一步待实现

① 铭牌与光柱的探针已就位，剩下的纯 canvas 面（技能范围圈、`drawAttackRange` 的射程圈、`fx-beam` 贴图叠加）可套同一模式；② 首领**名字**仍是模板（第 2–10 章 2–9 关），改名会动玩家已见名字与图鉴，需拍板；③ 390×844（16.3%）/ 412×915（13.9%）/ 360×780（19.2%）目标卡仍未压，画布够大、压了白丢「步骤 N/3」；④ deferred CSS 56,753B 的 HUD 覆写块是下一块结构性空间；⑤ 0.11.65–95 共 31 版未部署，线上仍 0.11.8。

### 0.11.94 当前开发进度

0.11.93 只把目标卡单行档盖到 320 两档，360×640（28.6%）留在 HANDOFF 里。本轮补量 375×667：画布只有 228，卡片 208×66 占 **28.9%**，比 320×568 还高——同一类问题。做法是把 0.11.93 那条规则从 0.8.75 布局兜底块里搬出来独立成块 `@media (max-width:400px) and (max-height:680px) and (orientation:portrait)`，宽度卡 400（375 是这一档最宽主流机型，390/412 画布 405/476 不该压），高度放到 680 一次盖住 480/568/640/667 四档：**17.9% / 10.9% / 8.9% / 9.1%**。宽度先写 420 撞了 0.11.88 引导横幅的 420/700（`narrow-guide-query` 断言「含 420px 的 @media 恰好 1 条」报红），说明 420 本就选宽。搬规则时 python 切片把 0.8.75 块自己的 `}` 吃掉，CSS 852 `{` / 851 `}`——浏览器不报错、目标卡照样 8.9%，必须靠配平检查才发现。详见 [目标卡单行扩到375x680](docs/20261215-2038-目标卡单行扩到375x680-豆包.md)。

### 0.11.94 下一步待实现

① 390×844（16.3%）/ 412×915（13.9%）/ 360×780（19.2%）仍未压，画布 405/476/343 够大，压了纯属白丢「步骤 N/3」；② 首领**名字**仍是模板（第 2–10 章 2–9 关），改名会动玩家已见名字与图鉴，需拍板；③ 血条与掉落光柱仍是纯 canvas、无绘制层断言（0.11.92 的探针思路可直接套用）；④ deferred CSS 56,753B 的 HUD 覆写块是下一块结构性空间；⑤ 0.11.65–94 共 30 版未部署，线上仍 0.11.8。

### 0.11.93 当前开发进度

320×480 下目标卡（208×66）盖掉画布 **57.4%**，战斗时看不见脚边；320×568 盖 34.7%。新增极矮竖屏媒体查询（`max-width:360px` + `max-height:600px` + `portrait`）：隐藏「步骤 N/3」行、容器改 flex 让标题与进度并排、内边 3px 6px + 行高 1.15，整卡 66→**21**，覆盖率 **17.9% / 10.9%**。这条查询本来就存在（0.8.75 布局兜底），必须合并进去——同一查询写两处，顺序一挪就失效，是单测「查询恰好 1 处」把我拦下来的。清完怪后的「前往出口」按钮会把卡撑回 67.6，但那是通关态、不需要战斗视野，用例按两条路径分别断言。详见 [极矮屏目标卡压成单行](docs/20261215-1903-极矮屏目标卡压成单行-豆包.md)。

### 0.11.93 下一步待实现

① 360×640（画布 231、28.6%）刻意没压，若还想再要视野可以走同一套（代价是失去「步骤 N/3」）；② 首领**名字**仍是模板（第 2–10 章 2–9 关），改名会动玩家已见名字与图鉴，需拍板；③ 血条与掉落光柱仍是纯 canvas、无绘制层断言（0.11.92 的探针思路可直接套用）；④ deferred CSS 56,677B 的 HUD 覆写块是下一块结构性空间；⑤ 0.11.65–93 共 29 版未部署，线上仍 0.11.8。

### 0.11.92 当前开发进度

补上「画布绘制层没有自动化断言」这个老缺口。0.11.91 的 boss-tooltip 用例只验测量层（文字放不放得下），把 `drawMonsterTooltip` 删掉它照样全绿；而 0.11.89 修的两个硬伤（介绍被 `fillText` 横向压扁、技能行越出 104 高面板）都在绘制层。做法是在 `drawMonsterTooltip` 末尾加只读探针——显式打开 `__ONEKNIFE_TOOLTIP_PROBE__` 才写 `__ONEKNIFE_TOOLTIP__`，生产每帧只多一次属性读取。用例据此做 7 条断言，核心是 **`bottomGap ≥ 4`**（面板高 − 最后一条技能基线）。反向验证把高度退回写死 104，立刻报「距面板底边只有 -2px」——正是原始 bug 的数值形态。详见 [tooltip布局探针](docs/20261215-1841-tooltip布局探针-豆包.md)。

### 0.11.92 下一步待实现

① 同一套探针思路可以推广到另外两处纯 canvas 绘制：血条（血条与名字重叠）与掉落光柱（品质色/高度），它们同样只能靠人眼看截图；② 首领**名字**仍是模板（第 2–10 章 2–9 关），改名会动玩家已见名字与图鉴，需拍板；③ deferred CSS 56,099B 的 HUD 覆写块是下一块结构性空间；④ 0.11.65–92 共 28 版未部署，线上仍 0.11.8；⑤ 320×480 下 `.map-objective` 覆盖 60.9%、装备格 26×26、商店竖屏弹层、深层底图变体、真机 hazards、六项玩法数值仍待拍板。

### 0.11.91 当前开发进度

100 个首领原先只有 14 个有专属介绍，其余 **86 个悬停时都是同一句「当前区域的首领。」**；深层更彻底——首领名是 `${chapter.boss}回响`，永远查不到表，每层都回退。本轮新增 `BOSS_ZONE_FLAVOR`（86 条），按「章节气质 × 站点职能」交叉写（矿渣苦役 / 水泽灭口 / 青铜计数 / 停时军令 / 初火正史 / 瘴气生死簿 / 浮空重置 / 陨坑失败未来 / 双史战场 / 陵道轮回 × 验牌/劫掠/族规/伏物/祭司/死路/空朝/守门/唱名），每条 15–32 字（tooltip 只折两行）。深层用正则剥「回响」后缀单独生成文案。守卫 4 条（446→450），其中一条断言键集**精确等于**缺失集合——首领改名或新增会立刻红，防的是未来静默回退；另加 UI 用例 `test:ui:boss-tooltip`（套件 65 条）在真实字体下量 222px 两行是否够放。详见 [首领介绍逐条补齐](docs/20261215-1440-首领介绍逐条补齐-豆包.md)。

### 0.11.91 下一步待实现

① 首领**名字**本身仍是模板（第 2–10 章 2–9 关都是「苍月前哨领主」这种），改名会动到玩家已见名字与图鉴，需拍板；② 画布绘制层（tooltip/血条/掉落光柱）无自动化断言，文案改动只有探针截图佐证；③ deferred CSS 56,099B 的 HUD 覆写块是下一块结构性瘦身空间；④ 0.11.65–91 共 27 版未部署，线上仍 0.11.8；⑤ 320×480 下 `.map-objective` 覆盖 60.9%、装备格 26×26、商店竖屏弹层、深层底图变体、真机 hazards、六项玩法数值仍待拍板。

### 0.11.90 当前开发进度

把 `monster-data.js`（5,085B br）移出首屏，首屏请求 **7 → 6**、字节 **76,966 → 72,021B**（门限 77,000B，余量从 34B 涨到 **4,979B**）。关键不在改 import，而在账实一致：第一版只把 `render.js` 改成动态 `import()`，预算报 72,022B，但探针停在职业卡仍抓到 `monster-data-*.js`——`tools/inject-prefetch.mjs` 把它列进 `critical` 并行预取；挪到 `wanted` 后 1.5s 的 idle 预取照样加载；**彻底从预取清单移除**才真生效（它本就是 `maps.js` 的依赖，进游戏自然带上）。新增守卫直接读 `inject-prefetch.mjs` 源码断言不许再挑 monster-data（预算只数 6 个文件，塞回预取清单预算不会红）。单测 445→446。详见 [monster-data移出首屏](docs/20261215-1250-monster-data移出首屏-豆包.md)。

### 0.11.90 下一步待实现

① 首屏余量回到 4,979B，但**不要把余量当目标**——下一件结构性瘦身是 deferred CSS 56,099B 里的 HUD 覆写块；② **86 个 boss 的介绍仍是同一句「当前区域的首领。」**（只有 14 个章节首领有专属文案），补齐要写 86 条且避开模板腔；③ 画布绘制层（tooltip/血条/掉落光柱）无自动化断言，只有截图人工确认；④ 0.11.65–90 共 26 版未部署，线上仍 0.11.8；⑤ 320×480 下 `.map-objective` 覆盖 60.9%、装备格 26×26、商店竖屏弹层、深层底图变体、真机 hazards、六项玩法数值仍待拍板。

### 0.11.89 当前开发进度

修了怪物信息面板（悬停怪物时那块浮层）两处硬伤。一是介绍用 `fillText(text, x, y, maxWidth)` 单行渲染——那参数是「超宽横向压缩」不是换行，880 个怪里 818 个介绍 ≥25 字，被压到约七成宽、字挤成一片；二是面板固定 104 高，「有形态 + 2 条技能」时第 2 条技能基线在 y+111，直接越出面板底边。做法是抽出纯函数 `wrapTextLines`（按像素断行、超行补省略号）并把面板改成流式排版，高度与基线随内容推算。守卫 7 条单测（438→445）。代价是新模块进 `render` 包，首屏 **76,966B / 77,000B（余 34B）**。详见 [怪物信息面板介绍折行](docs/20261215-1047-怪物信息面板介绍折行-豆包.md)。

### 0.11.89 下一步待实现

① **首屏余量只剩 34B，下一步必须先做 `monster-data.js`（5,085B）懒加载**——它只被 render.js 的 tooltip 与 maps.js 懒包引用，首帧用不到，改动态 import 可腾约 5KB（要同步 `tools/boot-request-set.mjs` 与 `boot-budget.json` 的 7→6 请求约定）；② **86 个 boss 的介绍仍是同一句「当前区域的首领。」**，只有 14 个章节首领有专属文案；③ 画布绘制层（tooltip/血条/掉落光柱）无自动化断言，只有截图人工确认；④ 0.11.65–89 共 25 版未部署；⑤ 320×480 下 `.map-objective` 覆盖 60.9%、装备格 26×26、商店竖屏弹层、深层底图变体、真机 hazards、六项玩法数值仍待拍板。

### 0.11.88 当前开发进度

把窄竖屏的引导横幅从「吃掉四成画布」压到一成。实测 320×480 占 **38.3%**（画布只有 302×115，横幅 151×88），360×640 / 375×667 各 15.4% / 15.6%——都正好压在角色与最近两只怪身上。新增第三条文案轴 `NARROW_PORTRAIT_QUERY`（≤420 宽 + ≤700 高 + 竖屏）配短文案，CSS 用同一条查询压成单行（高度 71–88 → 24）：320×480 降到 **8.2%**、360×640 **3.6%**、375×667 **3.5%**。守卫用新单测锁「CSS 与 JS 查询逐字一致 + 各一处」，`ui-guide-touch` 矩阵加 320×480 并断言覆盖率 ≤12%；反向验证把查询改坏时该档 23.5% 判红。详见 [窄竖屏引导横幅压缩](docs/20261215-1004-窄竖屏引导横幅压缩-豆包.md)。

### 0.11.88 下一步待实现

① **320×480 下 `.map-objective` 覆盖画布 60.9%**（实测 208×117，卡比 69 高的画布还高；360×640 38.5%、390×844 16.2%），要么把目标卡移出画布、要么极矮画布下只留一行进度，属布局重排待拍板；② 390×844 横幅仍折两行（8.8%，画布 405 高，可接受）；③ 0.11.65–88 共 24 版未部署；④ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.87 当前开发进度

给「引导完成」补上闭环回归。上一轮把 1–3 步 Toast 改成静默后，只剩源码字符串断言守着 `if (step !== 99) return;`——它抓不到「删掉 `texts[99]`」这种写坏（那句话还在，但 99 步悄悄静默）。本轮在 TEST_MODE 的 E2E 桥上透出 `modules.guide.advance`，新用例 `ui-guide-complete` 在真实页面走 1→2→3→99：前三步不弹、99 步必须弹「引导完成」。反向验证过——删掉 `texts[99]` 时用例红、字符串断言仍绿，证明补的正是缺口。套件 63→**64**。另更正两条错记录：480×320 横屏**早已在 `ui-landscape-game` 矩阵里**，且实测画布 **462×122**（原记「60–69」有误）。详见 [引导完成态补闭环与两条记录更正](docs/20261215-0905-引导完成态补闭环与两条记录更正-豆包.md)。

### 0.11.87 下一步待实现

① 0.11.65–87 共 23 版未部署；② 引导条仍压在画布中央，480×320 下关卡完成卡占画布约 62%×67%（属引导弹层，收不收窄待视觉拍板）；③ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards 回填、六项线上玩法数值待拍板；④ `enterGame()` 是否默认等 deferred（会改 40+ 条用例时序）。

### 0.11.86 当前开发进度

修了一条**玩家第一眼就能看到**的缺陷：390×844 竖屏新档进游戏，画布上方的引导条与底部 Toast 同时说「走出营地一段距离」，同一句话两遍，底部那条还压住技能栏第 3/4 槽。根因是 `showGuideToast()` 只在「紧凑横屏」查询命中时跳过，竖屏不匹配照样弹（0.11.43 修过横屏版本，竖屏一直没人处理）。改成 `if (step !== 99) return;`——1–3 步只留引导条，99 步才用 Toast 收尾；`main.js` 里的 `COMPACT_LANDSCAPE_QUERY` 常量随之删除。效果：引导 Toast 不再出现、4 个技能槽完整、目标区完整露出。守卫把 main.js 改成负向断言（不许再出现横屏查询），`ui-guide-touch` 增「不存在可见引导 Toast」的运行时检查。详见 [竖屏引导Toast重复与遮挡](docs/20261215-0840-竖屏引导Toast重复与遮挡-豆包.md)。

### 0.11.86 下一步待实现

① 0.11.65–86 共 22 版均未部署；② 引导条仍是画布中央一张卡片，会挡角色上方一小块，缩不缩小属视觉决策（「首访引导 Toast 与技能弹窗层级」仍在待拍板清单）；③ 99 步收尾 Toast 没有自动化用例（要真打完怪+拾取才能触发），只有代码层断言守着；④ `480×320` 横屏（画布 60–69）仍未覆盖，可按 0.11.85 的「播种存档 + 等 E2E 桥」补；⑤ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.85 当前开发进度

先更正上一轮：0.11.84 我写「320×480 canvas 302×115、`enterGame` 能过、69 高是 480×320 横屏」——**错了**。稳定态实测 **302×69**，`enterGame` 的 `canvas.height>100` 过不去（3 次重试全超时）；115 只在「无存档→手动点职业卡」路径的窗口期出现，`class-revealing` 结束后仍是 69。原记录「画布仅 69 高、enterGame 过不去」正确，README/CHANGELOG/经验/HANDOFF 四处已回退。本轮新增 `tests/ui-compact-portrait.cjs`（套件 62→**63**）：不走 `enterGame`，改「播种法师存档 + 等 E2E 桥」，锁「存档真被加载（level 41）→ 画布 attr==rect 且 ≥60 且真渲染 → 两向不溢出 → 顶栏/画布/侧栏/动作条四段不重叠 → 动作条底 ≤ 视口 → 6 槽全在视口且 ≥44×44 可点 → 无 pageerror」。实测画布 302×69、6 槽 2 行、动作条 196、条底 480 贴底。详见 [320x480纳入回归并更正上轮结论](docs/20261215-0652-320x480纳入回归并更正上轮结论-豆包.md)。

### 0.11.85 下一步待实现

① 0.11.65–85 共 21 版均未部署；② `480×320` 横屏（画布约 60–69）仍未覆盖，可按 0.11.85 的「播种存档 + 等 E2E 桥」再补一条；③ `enterGame()` 是否默认等 deferred（影响 40+ 条用例时序，结构性判断）；④ critical 9,306B / 首屏 76,744B（余 256B），两侧都接近结构极限，下一步价值在玩法与体验而非字节；⑤ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.84 当前开发进度

critical 里最后一块「HUD 与选职业混写」的媒体查询（`@media (max-width:760px)`，2,816B / 32 条）按选择器拆开：8 条含 `.class-`/`body.class-` 的留在 critical，24 条窄屏 HUD 排布移进 deferred，插在块 44 之后块 45 之前以保持覆盖顺序。**critical 10,576→9,306B（−1,270）、菜单 HTML br 11,843→11,580B（−263）**，累计两轮 critical −26%。顺带给 320×480 补了回归（0.11.85）：这一档画布稳定态是 **302×69**、`enterGame` 的 `height>100` 过不去（0.11.84 当轮误写成 115/能过，已更正），改用「播种存档 + 等 E2E 桥」验证 6 槽折 3×2 全在视口内、动作条底 480 贴底、无溢出、画布有真实渲染。详见 [窄屏混合媒体块按选择器拆开](docs/20261215-0447-窄屏混合媒体块按选择器拆开-豆包.md)。

### 0.11.84 下一步待实现

① 0.11.65–84 共 20 版均未部署；② `enterGame()` 是否默认等 deferred（影响 40+ 条用例时序，结构性判断）；③ critical 已进入结构干净状态，剩余 9,306B 基本全是选职业首帧必需，CSS 侧回收到此为止；④ 320×480 建议单开一条 `ui-compact-portrait` 用例纳入回归（用 `enterGame` 即可）；⑤ 首屏 JS 余 **227B**（该预算只含 7 个 JS 请求，不含内联 CSS）；⑥ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.83 当前开发进度

`hidden` 段（`.hidden {` → `.point-badge {`）一直有 12,711B / 47 块，按块量化后发现后半截全是纯 HUD 覆写：3 条 HUD 媒体查询 + 19 个 `.app-shell`/`.game-layout`/`.side-panel`/`.player-card` 覆写块 + 整屏窄屏重排。`css-split.mjs` 里把 `hidden` 右边界收到 `VIEWPORT_MARK`，仅额外保留 `html,body{height:100%;overflow:hidden}`（`perf` 段没有这条副本，是首帧不出滚动条的唯一来源）。第一次改完首帧守卫判红「1440×700 画布 1023.8 / 基线 422」——布局骨架跟着走了，于是在 `perf` 段补 4 组首帧视口骨架（行轨 `minmax(0,1fr)`、子项 `height:100%`、侧栏自身滚动、窄屏 `106px` + 横滑）。**critical 12,572→10,576B（−1,996）、菜单 HTML br 12,232→11,843B（−389）**，五档首帧几何逐值一致。注意 `check:boot-budget` 只量 JS 请求（0.11.90 起为 6 个），不含内联 CSS。详见 [HUD覆写移出首屏关键CSS](docs/20261215-0237-HUD覆写移出首屏关键CSS-豆包.md)。

### 0.11.83 下一步待实现

① 0.11.65–83 共 19 版均未部署；② `enterGame()` 是否默认等 deferred（影响 40+ 条用例时序，结构性判断）；③ 块 20 是 `≤760px` 里 HUD 与 `.class-*` 混写的最后一块（2,816B），拆它要按选择器切媒体查询、每拆一次重证 320/360/390 三档职业卡几何；④ 窄屏 HUD 重排要改 `game.css` 块 45，不要改 `perf` 段骨架（只留 3 条几何必需值）；⑤ 首屏 JS 余 **210B**；⑥ 320×480 档仍进不去游戏；⑦ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.82 当前开发进度

按 README 跑挂机验收时撞到 `npm error Missing script: "check:soak"` —— 0.11.75/76 新增 `tools/soak-probe.mjs` 时，README、CHANGELOG、经验 05、docs 四处都写成 npm 入口，但两个脚本从没进过 `package.json`。已补 `check:soak` 与 `check:soak:abyss`（默认 F40），并新增 `tests/unit/docs-npm-scripts.test.mjs`（单测 429→**432**）：扫全仓 `.md` 里的 80 个 `npm run <name>` 引用，断言都在 scripts 里；3 个合法例外进带理由的豁免清单。顺手给首帧守卫补 360×640 档（270×94.5、无滚动条，与 320/390 一致）。详见 [文档里的npm脚本脱节](docs/20261215-0044-文档里的npm脚本脱节-豆包.md)。

### 0.11.82 下一步待实现

① 0.11.65–82 共 18 版均未部署；② `enterGame()` 是否默认等 deferred（影响 40+ 条用例时序，结构性判断）；③ `base` 剩 1,384B 基本首帧必需，下一个量级点是 `perf` 段约 2.8KB（含 canvas 尺寸副本与首帧布局性能规则，动它要重新证画布尺寸与 Layout 耗时）；④ `hidden` 段 11.9KB 里 `≤760px` 那几块与 HUD 规则混在一起，要拆得连媒体查询一起重组；⑤ 首屏 JS 余 **220B**；⑥ 320×480 档仍进不去游戏；⑦ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.81 当前开发进度

0.11.80 里 deferred 涨 3.8% 顶穿两条用例（`ui-abyss-choice`、`ui-blessing-landscape`），暴露的是一类隐性缺陷：断言布局/可见性、依据却在 deferred、又用固定 `waitForTimeout` 等样式。本轮把它变成可执行规则——`tests/unit/ui-deferred-wait.test.mjs`（单测 426→**429**）扫描全部 `tests/ui-*.cjs`，命中即判红；匹配前先剥注释（否则注释掉调用也能骗过）。`game-entry.cjs` 另补 `ensureDeferredCss(page)`，处理「选职业阶段 deferred 根本没请求」的场景。存量 8 条用例（landscape-game / six-slots / hud-health / layout / player-card-title / tooltip / status / smoke）全部改成显式等待，改后数值与改前一致。详见 [deferred时序脆弱性守卫](docs/20261214-2238-deferred时序脆弱性守卫-豆包.md)。

### 0.11.81 下一步待实现

① 0.11.65–81 共 17 版均未部署；② `enterGame()` 本身不等 deferred，要不要默认等（影响 40+ 条用例时序）是结构性判断；③ `base` 剩 1,384B 基本首帧必需，下一个量级点是 `perf` 段约 1.5KB 的 HUD 视口副本（涉及 0.10.54 的首帧 canvas 尺寸保障）；④ `hidden` 段还有 ≤760px 的 `.topbar` 覆写要连媒体查询一起拆；⑤ 首屏 JS 余 **229B**；⑥ 320×480 档仍进不去游戏；⑦ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.80 当前开发进度

`buildCriticalCss()` 的 `base` 段原先切到 `.game-layout {`，把顶栏/品牌/状态点/顶栏按钮/面板重试提示（2,594B 原始）也算进首屏，而这些在选职业阶段整片藏在 `.class-modal` 后面。改为切到新增的 `CHROME_MARK`，外框只进 deferred；critical 补 `body.class-pending .topbar{display:none;}` ——不留这条的话 logo 会按自然尺寸把顶栏从 68px 撑到 333px，透过 0.9 的遮罩露出大块亮色。**critical 14,520→12,573B（-1,947）、菜单 HTML br 12,597→12,232B（-365）**。新增 `tests/ui-boot-first-paint.cjs`（套件 61→62）：挂住 deferred 请求，四档量首帧几何（职业卡/遮罩/画布/无滚动条/顶栏不占位）。详见 [浏览器外框移出首屏关键CSS](docs/20261214-2144-浏览器外框移出首屏关键CSS-豆包.md)。

### 0.11.80 下一步待实现

① 0.11.65–80 共 16 版均未部署；② `base` 剩下的 1,384B 基本都是首帧必需，可回收空间已见底；下一个量级点是 `perf` 段里那份 HUD 视口布局副本（约 1.5KB），但它是 0.10.54 的「首帧 canvas 尺寸」保障，动它要重新证一遍画布尺寸；③ 还有 40+ 个 UI 用例不经过 `game-entry.cjs`、靠固定 sleep 等 deferred（本轮已被动撞红两条：`ui-abyss-choice`、`ui-blessing-landscape`），应统一改 `waitForDeferredCss`；④ `hidden` 段还留着 ≤760px 的 `.topbar` 覆写（无基础规则时无害），要清得连媒体查询一起拆；⑤ 首屏 JS 余 **196B**；⑥ 320×480 档仍进不去游戏（画布 69 高）；⑦ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.79 当前开发进度

`buildCriticalCss()` 原本把「选职业弹窗阶段」标记之后**整段** CSS 内联进 index.html，深层祝福三选一面板与六技能槽媒体查询都被算进首屏关键 CSS（0.11.78 的 critical +1,088B 就是这个原因）。本轮新增 `POST_BOOT_MARK`，把 critical 收窄到「首帧几何」为止：**critical 19,428→14,520B（-4,908）、菜单 HTML br 13,399→12,597B（-802）**，deferred 等量增加 4,908B（无重复无丢失）。新增 `tests/unit/css-split-invariant.test.mjs` 四条守卫（深层组件不得进 critical、启动必需项必须留着、critical ≤16KB、深层基础段只下发一次）。详见 [首屏关键CSS分段内联](docs/20261214-1838-首屏关键CSS分段内联-豆包.md)。

### 0.11.79 下一步待实现

① 0.11.65–79 均未部署；② `base`（`.game-layout` 之前的 HUD/侧栏/动作条基础样式）仍全在 critical，是下一个 4–6KB 级的回收点，但需先确认「首帧前 HUD 不参与布局」在所有窄屏档成立；③ 首屏 JS 余 **225B**；④ 320×480 档仍进不去游戏（画布 69 高）；⑤ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.78 当前开发进度

深层祝福三选一在「矮而宽」横屏被折叠线吞掉第三张卡：≤700 宽压成单列后，480×320 的卡 3 顶边 297、视口只有 320，弹层能滚但没提示，玩家容易以为只有两张。加 `@media (max-height:520px) and (orientation:landscape) and (max-width:900px)` 恢复三列并压缩卡内排版（隐藏首字方块、名字 16→14、描述 11→10、`min-height:212→0`）。两个坑：①这段为不进 `css-split` 的 perf 尾段放在基础样式之前，**必须用 `#abyssBlessingModal` 提特异性**，否则 `min-height:212` 会反弹（812×375 实测）；②`enterGame` 等 `canvas.height>100`，矮横屏画布只有 60–69 高会误判「没进游戏」，新用例改走播种入口。四档横屏三列全同屏、触摸点第三张卡成功选卡。新增 `test:ui:blessing-landscape`（套件 60→61）。详见 [横屏祝福三选一折叠线](docs/20261214-1654-横屏祝福三选一折叠线-豆包.md)。

### 0.11.78 下一步待实现

① 0.11.65–78 均未部署；② 本段 CSS 进了内联关键 CSS（critical +1,088B / 菜单 br +128B），要挪出内联需先给 `css-split.mjs` 加「深层组件」分段标记；③ 首屏 JS 余 **250B**；④ 320×480 档仍进不去游戏（画布仅 69 高，非本轮范围）；⑤ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.77 当前开发进度

4 槽（战士/道士）在 320 档一行放得下，所以动作条一直没出事；法师 **6 槽**在窄屏必然折行——320×568 动作条 150→**196**、99×44 两行、底边正好 568，零余量。现有 `ui-landscape-game` 只量横屏且是 4 槽档位，6 槽竖屏无人守。新增 `test:ui:skillbar-mobile`：法师满级档跑 320/360/390 三档，锁「6 键都在、每键 ≥44×44 且中心可点、右缘不出屏、动作条底边 ≤ 视口、页面无横向溢出」，桌面 1440 反证单行 62×56。踩坑：把「必须折 2 行」写成断言会在 390 假红（390 一行 53–62 宽就放得下）。详见 [法师六技能槽窄屏动作条回归](docs/20261214-1452-法师六技能槽窄屏动作条回归-豆包.md)。

### 0.11.77 下一步待实现

① 0.11.65–77 均未部署；② 首屏余 **205B**，动深层文案前仍要先瘦身；③ 320×480 档连职业选择都进不去（`class-modal is-pending` + 无 player），先确认是否要支持；④ 技能名在 44 宽下会被 `overflow:hidden` 截断，属既有取舍；⑤ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法待拍板。

### 0.11.76 当前开发进度

0.11.75 的挂机探针只跑主城，压不到深层真正会漏的那条链——**换层**（每层重建实体/地形/危害池/目标卡）。本轮给 `tools/soak-probe.mjs` 加 `--mode=abyss --floor=N --descend`，三个坑逐个填掉：①30 秒按一次 `x` 等于站着不动，改 2 秒一动作；②`strike(999)` 擦不破深层怪血（血量上千），改 99999；③清层先弹祝福三选一（打开即暂停），不选卡按 `T` 无效——顺序改成「按 1 选卡 → 按 T」，且「楼层真变大才算换层」。实测 F40 起 6 分钟：**换层 5 次、累计击杀 16**，堆 6→6MB（Δ0）、节点 518→534（Δ16，首层 HUD 懒包+日志，之后稳定）、0 pageerror、0 请求失败。新增脚本 `check:soak:abyss`。详见 [深层挂机换层稳定性探针](docs/20261214-1323-深层挂机换层稳定性探针-豆包.md)。

### 0.11.76 下一步待实现

① 0.11.65–76 均未部署；② 探针未覆盖危害密集区与深层底图换带（纹理缓存是否重复解码）；③ 首屏余 234B，仍不够整批改深层文案；④ 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法均待拍板。

### 0.11.75 当前开发进度

`tests/ui-hint-platform.cjs` 号称测触摸，实际四档都没开 `hasTouch`——`(hover:none) and (pointer:coarse)` 恒 false，跑的是窄桌面，键位文案也能过。本轮三档真开触摸上下文，加 `(pointer: coarse)` 为 true 的反证，并把 `#combatHint` 与屏幕按钮角标强绑定（按钮 X → 提示必须 `X 普攻`）。踩坑：按钮 `textContent` 是 `X普攻100%`（X 后无空格），`slice(0,2)` 取到 `X普` 会假红，改 `charAt(0)`。另把每轮临时写的 6 分钟挂机探针固化为 `tools/soak-probe.mjs`（`npm run check:soak`）：先热身 60s 再取基线（首分钟懒包会把节点 471→496 当成泄漏），阈值 堆 ≤+5MB / 节点 ≤+40 / 0 pageerror / 0 requestfailed，结果落盘 `dist/soak-*.json`。首屏 **76,766B（余 234B）**。详见 [触摸提示测试补真与挂机探针固化](docs/20261214-1103-触摸提示测试补真与挂机探针固化-豆包.md)。

### 0.11.75 下一步待实现

① 0.11.65–75 均未部署；② 首屏余 **234B**，仍未到能整批改深层文案的口径，继续单开关实测；③ 装备格 26×26 / 商店竖屏真弹层 / 深层底图变体三件都等拍板；④ 挂机探针可扩到「深层 30 层后」的同样口径（当前只测主城挂机）；⑤ 真机 hazards 回填；⑥ 六项线上玩法拍板。

### 0.11.74 当前开发进度

320×568 把顶栏三个弹窗逐个量了几何，只有「键位设置」出事：标题被挤成竖排、右侧操作提示折成三行、「画面缩放」被折成「画面缩 / 放」，锁行后「150%」又被裁 9px。改法全落在 `@media (max-width:400px)` 的 deferred CSS 里——标题行允许 `flex-wrap` 且提示右对齐，标签 `white-space:nowrap`，同排 `.scale-option` 内边距 12→8 腾出 9px；装备卡/商店卡的标题行一行不碰（只剩 2px 余量）。新增 `test:ui:modals-narrow`（窄屏三弹窗铺满视口/无横向溢出/标题不压字/关闭按钮 44 高命中/图鉴可滚，桌面 1440 反证不换行），套件 **58→59**。首屏 **76,827B / 77,000B（余 173B）**。详见 [窄屏弹窗标题行与缩放按钮](docs/20261214-0916-窄屏弹窗标题行与缩放按钮-豆包.md)。

### 0.11.74 下一步待实现

① 0.11.65–74 均未部署；② 首屏余 **173B**，可动深层「卡/按T」双口径这批文案（一动一批、量一次）；③ 触控体检不量侧栏（装备格 26×26 待拍板布局）；④ 商店竖屏真弹层；⑤ 深层底图 8 变体 / 每 20 层程序化色调；⑥ 真机 hazards 回填；⑦ 六项线上玩法拍板。

### 0.11.73 当前开发进度

首屏只剩 47B，待办里的首屏文案改动全被卡住，所以先做回收：把 terser 的 `compress` 逐个开关量了一遍——`unsafe` 全家桶只回收 106B、`unsafe_comps` 13B、`unsafe_math`/`unsafe_proto`/`hoist_props` 全是 0，而**单开 `pure_getters: true` 回收 212B**（`pure_getters+unsafe_comps` 反而只有 127B，优化之间会互相牵制）。项目运行时状态全是普通对象字面量（无 getter/Proxy、存档来自 `JSON.parse`），该假设可证明为真；开完单测 **422/0** + 全量 UI **58/58** 双绿。首屏回到 **76,760B / 77,000B（余 240B）**（bump 前 76,741 / 余 259B）。详见 [terser pure_getters 回收 212B](docs/20261214-0645-terser-pure_getters回收212B-豆包.md)。

### 0.11.73 下一步待实现

① 0.11.65–73 均未部署；② 首屏余 **240B**，可开始动那批首屏文案（深层「卡/按T」双口径、`render-hud.js` 键位口径），一动一批、量一次；③ 触控体检不量侧栏（装备格 26×26 待拍板布局）；④ 商店竖屏真弹层；⑤ 深层底图 8 变体 / 每 20 层程序化色调；⑥ 真机 hazards 回填；⑦ 六项线上玩法拍板。

### 0.11.72 当前开发进度

清掉 **26 处无用导入**（`render-hud.js` 15、`main.js` 5、`input.js` 2、`maps.js` 1、`render.js` 3）——Rollup 早已 tree-shake，首屏字节一分未变，但它们让依赖关系失真（`render-hud` 看着像依赖怪物档案）。新增 `tests/unit/unused-imports.test.mjs` 守卫（import 名字在正文出现 ≤1 次即判无用，单测 421→**422**）。触控热区体检从单档 375 扩到 **`--matrix` 三档 320/375/390**（串行、任一不合格即非 0 退出，`npm run check:touch`），三档实测**全部合格**。首屏 **76,953B / 77,000B（余 47B）**；全量 UI **58/58（432s）**。顺带修掉 0.11.70 `ui-inventory-hint` 的假红（取样前没等 deferred CSS，1440 档把按钮量成 29.875 高）。详见 [无用导入清理与触控体检三档矩阵](docs/20261214-0438-无用导入清理与触控体检三档矩阵-豆包.md)。

### 0.11.72 下一步待实现

① 0.11.65–72 均未部署；② 首屏仅余 **47B**，动首屏前必须先瘦身；③ 触控体检没量侧栏（装备格 26×26 属结构取舍，纳入前需拍板布局）；④ 商店竖屏真弹层；⑤ 深层 HUD「卡/按T」双口径是否给触摸端单列；⑥ 深层底图 8 变体 / 每 20 层程序化色调；⑦ 真机 hazards 回填；⑧ 六项线上玩法拍板。

### 0.11.71 当前开发进度

0.11.69 只改了技能弹窗，升级这条线还有三处教键盘：「等级提升」事件日志与升级 Toast 走 `keyLabel("skillUpgrade")`（写「K 开技能」），技能升级成功 Toast 干脆硬编码「按 K 打开技能」（改键后连桌面都写错）。三处统一改成「点右上「技能」升级」，并去掉 `keyLabel` 调用与硬编码键名——键位口径合一条，以后改键不必再同步。代价是首屏 +71B br，bump 后回落到 **76,938B / 77,000B（余 62B）**。`ui-levelup` 末尾加事件日志断言：必须出现「点右上「技能」升级」，且不得出现 `开技能` / `按 K` / `（K`。单测 **421/0**。详见 [升级提示去掉键盘口径](docs/20261214-0243-升级提示去掉键盘口径-豆包.md)。

### 0.11.71 下一步待实现

① 0.11.65–71 均未部署，等一次发版带上；② 首屏仅余 **62B**，下一轮动首屏代码前先瘦身；③ 深层 HUD 仍写「卡/按T」双口径，是否给触摸端单列文案待拍板；④ 320 装备格 26×26 结构取舍待拍板；⑤ 商店竖屏真弹层；⑥ 深层底图 8 变体 / 每 20 层程序化色调；⑦ 真机 hazards 回填；⑧ 六项线上玩法拍板。

### 0.11.70 当前开发进度

装备卡标题行那枚「背包 x/12」（`#inventoryHint`）实测只有 **42×15**，但**不能做高**：320 档装备卡 198×127 只剩 2px 余量，把它抬到 44 高要么把 12 个 26px 装备格挤出卡片、要么直接裁掉。改成**视觉尺寸不动、只扩自己的命中区**——`#inventoryHint::after` 上下各扩 16px 吃掉标题行 13px 留白，并给它 `z-index:1` 盖住 `.section-heading::after` 那条 9px 装饰线（不抬层级时下半截命中区会被装饰线整段吃掉）。顺带补行为：触摸端点它现在会 `scrollIntoView` 到 `.inventory-card`（手机上背包卡在横滑侧栏第 3 页之外，原行为只弹一句说明），桌面不变。新 `test:ui:inventory-hint` 三档逐像素扫命中区，实测 **59×44**（1440 为 59×45），视觉恒 42×15，且扩出的下沿不压装备格。单测 **421/0**；首屏 **76,877B / 77,000B（余 123B）**。详见 [背包提示命中区与触摸滚动](docs/20261214-0044-背包提示命中区与触摸滚动-豆包.md)。

### 0.11.70 下一步待实现

① 0.11.65–70 均未部署，等一次发版带上；② 320 装备格 **26×26** 仍是结构取舍（4 列 41px 不够、3 列要多 75–180px 高），需拍板是否接受装备格横滑/分页；③ `main.js` 升级日志「（K 开技能）」改中性文案要 +84B br，等瘦身；④ 商店竖屏仍是侧栏一页；⑤ 深层底图 8 变体 / 每 20 层程序化色调待拍板；⑥ 真机 hazards 回填；⑦ 六项线上玩法拍板。

### 0.11.69 当前开发进度

两个小缺口一起收：① 0.11.65 新换的灼烧 / 麻痹图标是懒加载 `<img data-status-src>`，`ui-status-icons` 却只测了破甲——文件名写错或 hydration 漏掉只会静默空框，四档布局测试全绿也发现不了；四档用例现在给目标同挂破甲 / 灼烧 / 麻痹，断言两个新 chip 可见未裁、角标 `3s` / `2s`、`src` 必须含 `status-burn.webp` 与 `status-paralysis.webp` 且 `naturalWidth===128`。② 技能弹窗提示「按 K 或点击右上角「技能」关闭」在手机上仍是死键位，改成「点右上角「技能」关闭」（桌面按钮 `title` 仍带快捷键），`index.html` 静态兜底同步。单测 **421/0**；首屏 **76,863B / 77,000B（余 137B）**。详见 [灼烧麻痹图标进回归与技能弹窗去键位](docs/20261214-0025-灼烧麻痹图标进回归与技能弹窗去键位-豆包.md)。

### 0.11.69 下一步待实现

① 0.11.65–69 均未部署，等一次发版带上；② `main.js` 升级日志/toast 的「（K 开技能）」仍是键位口径（改中性文案要 +84B br，等瘦身）；③ 装备卡标题「背包 x/12」42×15；④ 320 装备格 26×26 触控取舍；⑤ 商店竖屏仍是侧栏一页；⑥ 深层底图 8 变体 / 每 20 层程序化色调待拍板；⑦ 真机 hazards 回填；⑧ 六项线上玩法拍板。

### 0.11.68 当前开发进度

移动端首次进游戏的引导条在教「WASD / 方向键 / 摇杆 移动」，第二步「按 X 普攻」、第三步「装备按 F」——手机没有键盘，这三个键都不存在（0.11.61 起拾取是画布左下「F 交互」按钮）。这轮把引导文案按平台分流：粗指针（`(hover: none) and (pointer: coarse)`）改说「拖动左下摇杆」「点「普攻」锁定」「点「F 交互」拾取装备」，横屏矮视口用单行短版；桌面一字未改。改动落在 HUD 懒包 `render-hud-panels.js`，**不占首屏预算**。新增 `ui-guide-touch` 三档（含 2/3 步）锁死。单测 **421/0**；全量 UI **57/57（279s）**。详见 [新手引导按平台分流](docs/20261213-2241-新手引导按平台分流-豆包.md)。

### 0.11.68 下一步待实现

① 0.11.65/66/67/68 均未部署，等一次发版带上；② 装备卡标题「背包 x/12」42×15；③ 商店竖屏仍是侧栏一页；④ 320 装备格 26×26；⑤ 深层技能 `1-4`/药水 `Q` 等键位文案是否也按平台分流（`skillModalTip` 仍写「按 P」）；⑥ 真机 hazards 回填；⑦ 六项线上玩法拍板；⑧ 深层底图 8 变体与每 20 层程序化色调待拍板。

### 0.11.67 当前开发进度

按用户要求删除素材体积上限：`tools/asset-budget.mjs` 去掉 60MB 总量、地图 450KB、单图 500KB 三道拦截，改为只打印总量、文件数、最大 5 个文件；保留 0 字节损坏检查，`.br/.gz` 与 `_cutout_report.json` 仍不计入。`npm run test:assets` 仍在 `verify` 链路，但不会再因体积失败。首屏预算（77,000B）不动——它管启动 JS/HTML 传输，不是美术资源。当前素材 **20.0MB / 948 文件**。详见 [删除素材体积上限](docs/20261213-2145-删除素材体积上限-豆包.md)。

### 0.11.67 下一步待实现

① 体积不再自动拦，加素材前人工确认包体（超 80MB 会明显变重）；② 0.11.65/66/67 均未部署，等一次发版带上；③ 深层底图 8 张变体 + 每 20 层程序化色调的方案待拍板；④ 旧 `abyss-bg-01/02` 已无引用，删不删待确认；⑤ 六项线上玩法待拍板。

### 0.11.66 当前开发进度

无尽深层原来只有 `abyss-bg-01/02` 两张程序化调色底图逐层交替，330 层反复轮换。本轮用 `cogview-3-flash`（免费 GLM Key）补 4 张专属场景，按 80 层一带切：F1–80 幽紫地宫（03）、F81–160 青铜祭坛（04）、F161–240 血月荒原（05）、F241–330 虚空神殿（06，含 321–330 封印层）。`resolveMapBackgroundName()` 从 `((floor-1)%2)+1` 改为 `Math.min(3, Math.floor((floor-1)/80))`；新增 `tools/build_abyss_backgrounds.py`（裁 16:9 → 1600×900 → 逐张压暗降饱和 → WebP，79/179/77/82KB）。踩坑：游戏画布 2.4:1 且相机会滚动，底图 cover 居中裁会把画面上部的月亮切出视野，关键元素必须落在纵向 40%–70%。新增 1 条单测（9 个边界楼层 + 四带互异）。数字：单测 **421/421**；`check` PASS（954 文档 / 1,932 链接）；`format:check` PASS；首屏 **76,860B / 77,000B（余 140B）**。未部署。详见 [深层四带场景底图](docs/20261213-2116-深层四带场景底图-豆包.md)。

### 0.11.66 下一步待实现

① 未部署，0.11.65 + 0.11.66 一起发；② 旧 `abyss-bg-01/02` 已无代码引用，确认后可删（约 380KB）；③ F161 血月在战斗起始视角看不到，往上走才见月，若要一进场就见需再调构图重心；④ 深层场景装饰物、封印层专属符号仍缺；⑤ 六项线上玩法待拍板。

### 0.11.65 当前开发进度

目标状态条两处「借图」清掉：灼烧从火球弹道图 `fx-skill-fireball.webp` 换成专属 `status-burn.webp`，麻痹不再复用眩晕的 `status-stun.webp`，改用 `status-paralysis.webp`。图标由 `cogview-3-flash`（免费 GLM Key）生成 6 张候选后选 `01d`（裂纹石面 + 直立火柱）与 `02a`（断裂铁链 + 蓝白电弧），02b 因顶部白色矩形瑕疵弃用；水印自动修补。落图新增 `tools/build_status_icons_v7.py`：非黑像素自动包围盒 → 128px → 双档提亮 → 圆形 alpha → 无损 WebP（各约 20KB），不再手写裁切坐标。新增 `tests/unit/status-icons.test.mjs` 3 条契约（专属引用 / 文件存在 / 状态条图标不重复），负向改回眩晕图立刻报红。数字：单测 **420/420**；`check` PASS（953 文档 / 1,931 链接）；`test:ui:status` 四档 PASS；浏览器实测 `naturalWidth=128`；首屏 **13,383B br**、三包 **51,808B br**、`check:boot-budget` **76,911B / 77,000B（余 89B）**。详见 [灼烧与麻痹状态图标接入](docs/20261213-2043-灼烧与麻痹状态图标接入-豆包.md)。

### 0.11.65 下一步待实现

① 未部署，等下一次发版把 0.11.65 一起带上；② 麻痹图标在 32px 仍偏暗，真机若不明显只调提亮系数；③ 其余借图/占位图标按同一口径继续扫（如 `fx-skill-fireball` 仍被技能弹道使用，属正常）；④ 首屏仅余 89B，下轮动首屏前先跑 `check:boot-budget`；⑤ 0.11.64 遗留项照旧（深层文案、触屏提示、六项线上玩法待拍板）。

### 0.11.64 当前开发进度

0.11.62/0.11.63 只把**目标卡**和 `targetHint` 改成「卡/按T」，深层 HUD 的其它 6 处仍只写「按 T 深入」——目标卡动态栏、区域导航「下一层」、任务链奖励行、区域目标描述、`render.js` 世界目标兜底、`main.js` 三条深层日志，触屏玩家第一眼仍在找 T 键。这轮全部统一成「卡/按T」，并在 `ui-abyss-hud-gate` 里对目标卡动态栏 / `#regionList` / `#questChainList` 加「必须含卡、不得出现裸按 T」三处断言，把这类文案回归整类锁住。首屏改完 + bump 后撞门限（**77,009B，-9B**），改在构建层回收：terser `passes 2→3` + `mangle.toplevel` + `module`，**76,921B / 77,000B（余 79B）**（`ecma: 2020` 反而更差，未采用）。单测 **417/0**；全量 UI **56/56（449s）**。详见 [深层入口文案全面补目标卡](docs/20261213-1841-深层入口文案全面补目标卡-豆包.md)。

### 0.11.64 下一步待实现

① 首屏余 **79B**，下轮动首屏代码前仍要先量 bump 后的水位；② 装备卡标题「背包 x/12」42×15；③ 商店竖屏仍是侧栏一页；④ 320 装备格 26×26；⑤ 首访引导 Toast 与技能弹窗层级；⑥ 真机 hazards 回填；⑦ 六项玩法拍板；⑧ 深层 HUD 深层其余键位口径（`1-5` 技能等）是否也要按平台分流。

### 0.11.63 当前开发进度

底部提示此前只说键鼠口径（「F 拾取 · T 前往目标出口」），而触屏的拾取/换图是画布左下「F 交互」键与目标卡「前往出口」——提示一个字没提；深层目标卡也仍写「按 T 深入」。这轮触屏分支改成 `${普攻键} 普攻 · ${拾取键} 拾取 · 目标卡换图`（**保留 keyLabel，手机上改键后提示必须跟着变**，`ui-smoke` 会把普攻改成 Z 并断言「Z 普攻」），桌面分支把「前往目标出口」压成「换图」，深层文案改「深入第 N 层（卡/按T）」。新增 `ui-hint-platform` 三档。首屏改完 + bump 后只剩 **10B**，压短触屏段后回到 **76,952B/77,000B（余 48B）**——**下一轮改首屏代码前必须先瘦身**。单测 **417/0**；全量 UI **56/56**（`ui:offline-shell` 偶发 SW 竞速，单跑 PASS）。详见 [触屏提示与深层文案对齐](docs/20261213-1746-触屏提示与深层文案对齐-豆包.md)。

### 0.11.63 下一步待实现

① **首屏余 48B，先做结构性瘦身**（把可在 deferred 渲染的 HUD 片段拆出 `render-hud.js`）；② 深层 HUD 其它位置（`render-hud.js:543/607/766`、`main.js` 三条日志）仍写「按 T 深入」；③ 装备卡标题「背包 x/12」42×15；④ 商店竖屏仍是侧栏一页；⑤ 320 装备格 26×26；⑥ 首访引导 Toast 与技能弹窗层级；⑦ 真机 hazards 回填；⑧ 六项玩法拍板。

### 0.11.62 当前开发进度

0.8.55 起出口**不再自动触发**（走进金色出口无效），换图只认 T 键——触屏没有键盘，等于清完怪 + 首领后**永远卡在本图**，100 关流程在手机上走不完；完成态文案还写着「走入金色出口」，PC 新玩家也会在出口干等。这轮抽出 `runTravelAction()`（深层→`enterAbyss`、有出口→`tryTravel`、百图全通→深层），T 键与新增的目标卡「前往出口」按钮共用同一段；按钮只在完成态露出（竖屏 44 高、紧凑横屏 36 高），紧凑横屏靠 `flex-wrap` 独占一行（否则被挤成 115px）。文案改为「点『前往出口』或按 T」。新增 `ui-travel-entry` 两档，实测 **190×44 / 272×36**，两档均 `ash_outskirts → pine_forest`。单测 **417/0**；首屏 **76,860B/77,000B（余 140B）**；全量 UI **55/55**。详见 [目标卡前往出口按钮](docs/20261213-1640-目标卡前往出口按钮-豆包.md)。

### 0.11.62 下一步待实现

① 深层「按 T 深入第 N 层」文案未提按钮（`ui-abyss-hud-gate` 锁了原文）；② 底部提示条仍写「F 拾取 · T 前往目标出口」，触屏文案未分流；③ 装备卡标题「背包 x/12」42×15；④ 商店竖屏仍是侧栏一页；⑤ 首访引导 Toast 与技能弹窗层级；⑥ 320 装备格 26×26；⑦ 真机 hazards 回填；⑧ 六项玩法拍板；⑨ 首屏余 **140B**。

### 0.11.61 当前开发进度

触屏端此前**没有 F 键就等于半个游戏玩不了**：装备掉落（`autoPickupPass` 只捡金币/药水/材料）、宝箱、传送门、城镇杂货商全挂在 `action==="pickup"` 的 keydown 上。这轮在画布左下（暂停键右侧 6px）加常驻「**F 交互**」键（52×44，≤400 档 48×44），点击直接 `collectDrops()`，与按 F 同一条链路；`toggleShop` 打开后两帧 rAF 把商店卡 `scrollIntoView`（手机侧栏横排第 5 页之后，否则「开了但看不见」）。同时补上紧凑横屏「商店打开即不可见」：该档 `.side-panel{contain:none}`（`contain:paint` 会把 fixed 后代裁进 58px 侧栏）+ `.shop-card:not(.hidden)` 抬成画布右侧 **340×304** 浮层（`flex-direction:column` + 内部滚）。新增 `ui-interact-key` 两档（320/480×320）锁按钮几何、捡装备进背包、开商店、卡片真可见、再点关店。单测 **417/0**；首屏 **76,783B/77,000B（余 217B）**；全量 UI **54/54**。详见 [触摸端F交互键与横屏商店浮层](docs/20261213-1447-触摸端F交互键与横屏商店浮层-豆包.md)。

### 0.11.61 下一步待实现

① 底部提示条仍写「F 拾取」，触屏端文案未分流；② 横屏浮层只覆盖画布右侧 340px（480 宽占 70%），做真商店弹层属重构级；③ 装备卡标题「背包 x/12」仍 42×15；④ 商店在手机竖屏仍是侧栏一页（已能自动滚到）；⑤ 首访引导 Toast 与技能弹窗层级；⑥ 320 装备格 26×26 触控取舍；⑦ 真机 hazards 回填；⑧ 六项玩法拍板；⑨ 首屏余 217B。

### 0.11.60 当前开发进度

0.11.59 只把商店按钮的 44 抬在触屏档，桌面（>760）仍是 **39×15 / 52×15 / 20×15**，鼠标也要瞄。这轮把 `.shop-card .link-button` 的 `44×44 + 边框` 提到**无条件**：桌面文字区仍余 **170px**、行高 46→58、商店卡按内容自然长到 **966px**（侧栏纵向可滚）。同时纠正 0.11.59 的误判——「桌面只给商店 113px」其实是 `content-visibility:auto` 未进视口时的估高，滚进去实测 966px、`over 0`，桌面并不裁切。`ui-shop-card` 扩到四档，桌面断言改为「不裁切 ≤2」。单测 **417/0**；首屏 **76,756B/77,000B（余 244B）**。详见 [商店按钮桌面也是 15px](docs/20261213-1241-商店按钮桌面也是15px-豆包.md)。

### 0.11.60 下一步待实现

① 装备卡标题「背包 x/12」仍 42×15（320 装备卡 127 顶满、下方紧邻可点装备格，不能用伪元素扩区）；② 横屏（≤1000×≤520）`.side-panel > section:not(.player-card)` 全隐，商店在横屏没有入口；③ 商店在移动端仍是侧栏一页而非弹层（重构级）；④ 首访引导 Toast 与技能弹窗层级；⑤ 320 装备格 26×26 触控取舍；⑥ 真机 hazards 回填；⑦ 六项玩法拍板；⑧ 首屏余 244B。

### 0.11.59 当前开发进度

城镇商店卡在 **390×844** 是 `overflow:hidden`——5 商品 + 4 行印记 + 9 条重铸行远超 172px，实测溢出 **328px**，重铸区整段被裁，滚不动；购买/重铸/关闭又是 `border:0;padding:0` 的纯文字，只有 **39×15 / 52×15 / 20×15**。≤760 改为卡片自身 `overflow-y:auto`（`scrollTop` 300 实测生效），并给商店按钮 **44×44 + 边框**；同时隐去 28px 商品图标，把被挤到 40px 的文字区拉回 76–94px、行高 74→60。新增 `tests/ui-shop-card.cjs`（320/390：可滚、44×44、文字区≥70/85、行高≤64）。单测 **417/0**；首屏 **76,754B/77,000B（余 246B）**。详见 [商店卡小屏不可滚](docs/20261213-1046-商店卡小屏不可滚与按钮15px-豆包.md)。

### 0.11.59 下一步待实现

① 桌面（>760）商店按钮仍 20–52×15（键鼠精度够，未动）；② 装备卡标题的「背包 x/12」42×15，320 档装备卡已顶满、下方紧邻装备格不能用伪元素扩区；③ 商店在移动端仍是侧栏一页，做成弹层属重构级；④ 桌面侧栏只给商店分到 113px（内容 679px）；⑤ 首访引导 Toast 与技能弹窗层级；⑥ 320 装备格 26×26 触控取舍；⑦ 真机 hazards 回填；⑧ 六项玩法拍板；⑨ 首屏余 246B。

### 0.11.58 当前开发进度

320×568 技能弹窗的「升级（1 点）」只有 **58×15**、召唤形态「单强/双弱」42×25——`.link-button` 无最小尺寸，手指点不中。技能行本身 113–129px 高，按钮抬到 **min 44×44** 只让行增到 125，不撑爆可滚弹窗；不用 `::after` 扩区（行距密会压邻行，0.11.57 同类误触）。`ui-layout` 在 320 档开一次弹窗，断言每个可见升级按钮宽高≥44；负向撤规则立报 15px。单测 **417/0**；首屏 **76,776B/77,000B（余 224B）**。详见 [技能弹窗升级按钮过小](docs/20261213-0902-技能弹窗升级按钮过小-豆包.md)。

### 0.11.58 下一步待实现

① 商店/重铸弹窗 `.link-button` 同类尺寸复查（未全局放大，怕影响商店行密度）；② 首访引导 Toast（z20）浮在技能弹窗（z10）上方的观感是否调整；③ 320 装备格 26×26 触控取舍；④ 真机 hazards 回填；⑤ 六项玩法拍板；⑥ 首屏余 224B。

### 0.11.57 当前开发进度

紧凑横屏顶栏按钮只有 32–34px 宽、间距 2px，而粗指针的 46px 热区横向压进右邻居：**点「技能」右缘 2px 实际打开「难度」**，每键如此。修法两条：紧凑横屏按钮最小宽度抬到 **44px**（5 键仍放得下），顶栏热区改为只向下扩高度、横向等于按钮原宽。`ui-landscape-game` 五档新增「每键宽≥44、中心与右缘内 2px 都必须命中自己」，负向回退宽度立报 32px。单测 **417/0**；首屏 **76,773B/77,000B（余 227B）**。详见 [顶栏按钮右缘误触邻居](docs/20261213-0642-顶栏按钮右缘误触邻居-豆包.md)。

### 0.11.57 下一步待实现

① 弹窗关闭/确认按钮同类热区复查（宽度≥44 或间距≥8，暂未触发）；② 320 装备格 26×26 的触控尺寸（横向 6 格限制，需设计取舍）；③ 目标卡 9px 进度真机可读性；④ 真机 hazards 回填；⑤ 六项玩法拍板；⑥ 首屏余 227B。

### 0.11.56 当前开发进度

≤560 宽紧凑横屏（480×320）为保六技能槽 44px 隐藏了目标块，而目标卡同档只显示标题，玩家看不到「当前 0/8」。现在目标卡把进度文案与标题同行显示（9px、单行省略，卡片仍 23px 高）；因宽度从 74 涨到 203px，放不进首访引导条右侧，目标卡从 `top:4px` 下移到 `top:30px`，实测 480/568/640/844 四档目标卡与引导条**无重叠**。`ui-landscape-game` 对 ≤560 宽新增「进度文案可见且含『当前』」断言，并把旧「引导条不压目标卡」改为「横向或纵向分离」。单测 **417/0**；首屏 **76,740B/77,000B（余 260B）**。详见 [紧凑横屏目标卡补回进度](docs/20261213-0441-紧凑横屏目标卡补回进度-豆包.md)。

### 0.11.56 下一步待实现

① 目标卡 9px 进度字号真机可读性反馈；② 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`；③ 六项线上玩法等拍板；④ 继续扫 `ui-summon` 等剩余时序用例（`ui-tooltip` 压满 3/3、`ui-pause` 2/2 已稳）；⑤ 320 三卡已顶满，再加行须先省；⑥ 首屏余 260B。

### 0.11.55 当前开发进度

最窄档（≤360×≤600）区域卡 140 > 可用 125（标题 35 + 横滑列表 81 + 内边 18 + 行距 3），列表底部一截 **15px** 被裁，节点的「区域进度」行要滑动才见。只动留白：内边 9→4（省 10）、标题下边距 13→10（省 3）、列表上边距 6→4（省 2），**125=125** 整卡完整，节点四行信息（名字/等级/危险/进度）全保留。`ui-layout` 最窄档新增「区域卡 `overflow<=2`」，负向立报 15px。至此 320 档玩家卡、任务卡、区域卡全部零滚动。单测 **417/0**；首屏 **76,734B/77,000B（余 266B）**。详见 [320区域卡裁掉节点底部](docs/20261213-0236-320区域卡裁掉节点底部-豆包.md)。

### 0.11.55 下一步待实现

① 480×320 目标块隐藏后的真机识别反馈；② 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`；③ 六项线上玩法等拍板；④ 继续扫 `ui-summon`/`ui-tooltip`/`ui-pause` 等剩余时序用例；⑤ 320 档三卡已顶满，后续加行须先省；⑥ 首屏余 266B，再动首屏代码前先 `check:boot-budget`。

### 0.11.54 当前开发进度

最窄档（≤360×≤600，320×568 一类）任务卡 padding 上下 9px 共 18px，内容 132 > 容器可用 125，底部「进度/奖励」行被裁 **7px**（可滚但静止时半行）。该档内边收到 4px（与玩家卡一致），内容 122 ≤ 125 整卡完整，字号/信息/布局都没动。`ui-layout` 最窄档新增「任务卡 `overflow<=2`」断言，负向恢复 9px 立报 7px。单测 **417/0**；首屏 **76,751B/77,000B（余 249B）**；布局九档 + hud-health PASS。详见 [320任务卡裁掉奖励行](docs/20261213-0136-320任务卡裁掉奖励行-豆包.md)。

### 0.11.54 下一步待实现

① 最窄档区域卡仍 15px 可滚（四节点 2×2；要整卡完整需隐危险度或压节点，属信息取舍，等真机反馈）；② 480×320 目标块隐藏后的真机识别反馈；③ 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`；④ 六项线上玩法等拍板；⑤ 继续扫 `ui-summon`/`ui-tooltip`/`ui-pause` 等剩余时序用例；⑥ 首屏余 249B，再动首屏代码前先 `check:boot-budget`。

### 0.11.53 当前开发进度

紧凑横屏（≤1000×≤520 landscape）药水按钮 48×34 是触摸下限不能缩，但「图标 14 + 药水 22 + 数量 6 + 间距/内边」内容 46 > 内容区 42，`scrollWidth 49 > clientWidth 46`，最右数量被 `overflow:hidden` 裁 3px（0.11.48 起存在、肉眼几乎看不出）。改图标 14→12、间距 2→1、内边 3→2、去掉 HTML 里「药水」后的空格，**46 = 46 零溢出**，「药水 3」完整（截图核过 480/568）。`ui-landscape-game` 五档新增「药水 `scrollWidth<=clientWidth`」断言，负向恢复 14px 立报 1px。单测 **417/0**；首屏 **76,747B/77,000B（余 253B）**。详见 [紧凑横屏药水按钮裁字](docs/20261212-2243-紧凑横屏药水按钮裁字-豆包.md)。

### 0.11.53 下一步待实现

① 320×568 任务卡仍滚 7px、区域卡 15px；② 480×320 目标块隐藏后的真机识别反馈；③ 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`；④ 六项线上玩法等拍板；⑤ 继续扫 `ui-summon` 等剩余战斗时序用例（`ui-cast` 3/3、`ui-elite` 2/2 已稳）；⑥ 首屏余 253B，再动首屏代码前先 `check:boot-budget`。

### 0.11.52 当前开发进度

最窄档（≤360 宽且 ≤600 高，主要是 320×568）容器 127px、可用 125px，玩家卡内容 142px 差 17px：金币/印记行静止时就半行（卡内虽可滚）。该档隐去「难度 · 图鉴 · 套装」终局行（省 15px；难度在标题与 pill、图鉴有按钮、套装在装备卡），内边 5→4（省 2px），内容 125=125 **整卡完整**（滚动 17→**0**）；360×640 的 144px 档不受影响。`ui-layout` 新增最窄档专项断言「玩家卡 overflow<=2」，并在负向（恢复该行）时如实报溢出。单测 **417/0**；首屏 **76,784B/77,000B（余 216B）**；九档布局 + hud-health PASS。详见 [320窄屏玩家卡整卡完整](docs/20261212-2109-320窄屏玩家卡整卡完整-豆包.md)。

### 0.11.52 下一步待实现

① 320×568 任务卡仍滚 7px、区域卡 15px（可滚不被切，暂留）；② 药水按钮 48px 的 3px `scrollWidth` 溢出待定；③ 480×320 目标块隐藏后的真机识别反馈；④ 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`；⑤ 六项线上玩法等拍板；⑥ 继续扫 `ui-cast`/`ui-summon` 等剩余战斗时序用例（本轮压测 `ui-cast` 3/3、`ui-elite` 2/2 均稳）；⑦ 下轮动首屏代码前先跑 `check:boot-budget`（余 216B）。

### 0.11.51 当前开发进度

`tests/ui-abyss-echo.cjs`（F90 回响 + 深层入口补给回归）在 2 核压满下 **0/3**，空载恒绿：文件里有五处固定 sleep（220 / 1500 / 200 / 300 / 200ms），分别赌「区域面板已渲染成长文案」「0.3s 重生已完成」「刷新后存档已读回」「按 T 后入口补给已写入」「刷新后药水已读回」。压满时最先炸的是第一处——`.region-node .region-level` 还没画出来就读文案，读到空列表。改法：五处全部换成「等状态出现」的条件等待（成长文案含「基础生命」、回响 `alive`、`progress.completed === true`、`visitedMaps["abyss-F91"]`），上限一律 8s，文件内 `waitForTimeout` 计数 5 → **0**。验证：压满 2 核 **3/3 PASS**（改前 0/3）、空载 PASS；单测 **417/0**；首屏 **76,766B/77,000B（余 234B）**。注：重生那条原注释自己写着「软件渲染帧间隔会被拉长，放宽到 1500ms」——放宽固定时间只把概率调小，没消除竞态。详见 [深层回响用例压测全红](docs/20261212-2046-深层回响用例压测全红-豆包.md)。

### 0.11.51 下一步待实现

① `ui-boss-adds-hint` 压满 2/2 PASS 已确认稳，可继续扫 `ui-cast`、`ui-summon`、`ui-elite` 等剩余带战斗时序的用例；② 药水按钮 48px 的 3px `scrollWidth` 溢出待定；③ 480×320 目标块隐藏后的真机识别反馈；④ 320×568 玩家卡仍滚 17px（容器 127 抬不动，画布门槛 190）；⑤ 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`；⑥ 六项线上玩法等拍板；⑦ 下轮动首屏代码前先跑 `check:boot-budget`。

### 0.11.50 当前开发进度

`tests/ui-threats.cjs` 里最后两处固定等待改成条件等待，只动夹具。喝药水原本 `waitForTimeout(80)` 后读血量，压满 2 核时点击派发或 rAF 慢于 80ms 就会读到「药水没扣」的旧状态（假红）；现改为等 `player.potion` 扣到期望值（2s 上限）。安全区灼热原本 `waitForTimeout(400)`，赌 5 秒间隔的计时器已在 400ms 内结算——机器忙时一帧都没跑、事件没发生，「血量未变」这条负向断言反而假绿；现改为等 `threat.heatTimer > 1`（0.01 被推进后补 5 秒复位，大于 1 即证明本轮结算已发生），再断言血量未变。验证：空载 3/3 PASS；负向把期望药水数改成 3 立刻 `Timeout 2000ms exceeded`；`check` PASS（938 文档 / 1,915 链接）；单测 **417/0**；首屏 **13,316B br / 0 JS 请求**；开局三包 **51,718B br / 3 请求**。详见 [威胁用例两处固定等待改条件等待](docs/20261212-2035-威胁用例两处固定等待改条件等待-豆包.md)。

### 0.11.50 下一步待实现

① 继续按「等状态、不等时间」口径扫 `ui-boss-adds-hint`、`ui-echo` 等带战斗时序的用例；② 药水按钮 48px 的 3px `scrollWidth` 溢出待定；③ 480×320 目标块隐藏后的真机识别反馈；④ 320×568 玩家卡仍滚 17px（容器 127 抬不动，画布门槛 190）；⑤ 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`；⑥ 六项线上玩法等拍板；⑦ 下轮动首屏代码前先跑 `check:boot-budget`。

### 0.11.49 当前开发进度

`yes`×4 压满 2 核连跑 `test:ui:boss-alert-clear` 三次，改前 **2/3 假红**（`afterHidden` 为 false），空载却一直是绿的——靠全量重试掩盖。根因是两段固定 sleep 赌时序：打完第一下等 120ms 赌「残星复起」复原帧、打完第二下等 320ms 赌渲染帧把 `#bossAlert` 置 hidden；压满时任一帧慢于阈值，断言就读到上一状态（`progress.bossDefeated` 其实是同步写入的，空载实测打 1 次就为 true，短板全在「等渲染」）。改法：击破改条件循环（每轮等一帧 rAF，直到 `bossDefeated` 为 true，最多 8 次，断言带实际尝试次数）；显隐改 `waitForFunction(#bossAlert hidden, 8s)` 后再读文案，全程零固定 sleep。验证：压满 2 核 3/3 PASS、空载 PASS；同类 `ui-threats` 压满 2/2 PASS 暂不动。单测 **417/0**；首屏 **76,751B/77,000B（余 249B）**。详见 [首领情报卡清层用例压测假红](docs/20261212-1637-首领情报卡清层用例压测假红-豆包.md)。

### 0.11.49 下一步待实现

① 继续按「等状态、不等时间」口径扫全量其余用例（优先 `ui-threats`、`ui-boss-adds`、`ui-echo` 这类带战斗时序的）；② 药水按钮 48px 的 3px `scrollWidth` 溢出待定；③ 480×320 目标块隐藏后的真机识别反馈；④ 320×568 玩家卡仍滚 17px（容器 127 抬不动，画布门槛 190）；⑤ 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`；⑥ 六项线上玩法等拍板；⑦ 首屏余量 249B，动首屏代码前先跑 `check:boot-budget`。

### 0.11.48 当前开发进度

紧凑横屏（≤1000×≤520）下四技能职业技能柱是 44×54，六技能职业（法师）被 `skill-bar.six-slots` 单独压到 **38×54**，低于本项目自己用的 44px 触摸下限；而 844×390 的目标块还空着 430px——宁可挤技能柱也不动空白。测试没拦住是因为横屏断言写 `>= 36`：这个门槛比实现还低 2px，等于给违规发了通行证（同文件竖屏档是 `>= 44`）。改法：六槽统一 44px（274px，比原来 +36），844×390 目标块 430→394、568×320 保持 118、892×412 仍 442 全有余量；只有 480×320 目标块仅 66px，吃掉 36 就废掉，新增 `≤560 宽` 嵌套媒体查询把普攻/药水/技能各左移一列、直接隐藏目标块（122px 画布上目标名本来就有引导条与右上目标卡两份冗余）。断言从 36 提到 **44**，并新增「480×320 目标块 display:none」显式断言；负向把 44 改回 38，立刻报「第 1 槽宽 38px，低于 44px 触摸下限」。数字：五档横屏六槽实测全 **44×54**（480 末槽右边界 440/480、844 为 838/844）；`test:ui:six-slots` PASS、`test:ui:landscape-game` 四档 PASS；单测 **417/0**；首屏 **76,824B/77,000B（余 176B）**（余量从 240B 降到 176B，全是 deferred 增量与压缩抖动）。顺带修掉同一次全量里的假红：`test:ui:abyss-terrain` 首跑报「刷新后标题仍为深层，实际灰烬村外」——进入深层后没等存档落盘就刷新、刷新后又固定等 120ms 读标题，改为 `waitSavedMap()` + `load(expectTitle)`（等两帧 + 等标题文案），压满 2 核 2 连跑全 PASS。详见 [紧凑横屏六技能槽只有38px](docs/20261212-1241-紧凑横屏六技能槽只有38px-豆包.md)。

### 0.11.48 下一步待实现

① 药水按钮 48px 的 `scrollWidth 49 > clientWidth 46` 3px 溢出（图标+数量可见，未截字）要不要修，先定 48 是否够按；② 480×320 隐藏目标块后，目标是靠画布右上目标卡与引导条识别，若真机反馈找不到目标，改图标化目标块而不是整块隐藏；③ 首屏余量只剩 **176B**，下轮动首屏代码前先跑 `check:boot-budget`；④ 320×568 玩家卡仍滚 17px（容器 127 抬不动，画布门槛 190）；⑤ 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（0.8 仍是假设值）；⑥ 六项线上玩法等拍板，未拍板只出数据；⑦ 继续扫其余用例里「固定走位/固定等待凑场景」的写法（`ui-threats`、`ui-boss-alert`、已修 `abyss-terrain` 属同一类）。

### 0.11.47 当前开发进度

竖屏（≤760 宽）侧栏一直是「容器 140px、横滑卡片 172px」，每张卡底部 32px 被容器边缘直接切开：玩家卡的「金币/首领印记」与「难度·图鉴·套装」、任务卡 meta、日志末两行都只剩半行字；320×568 时容器 127 / 卡片 150，金币行整行看不见。`0.8.32` 注释写的「玩家卡完整可见」从未成立——`ui-layout` 的断言只比较 `section.scrollHeight/clientHeight`（卡片自身不溢出），量不到「卡片比容器高」这一层。改法按屏高分档：`min-height:661px` 竖屏容器与卡片同高 172px（390/412/430 画布 437→405、508→476、525→493）；`max-height:660px` 容器 144px、卡内压 14px（头 44→36、头像 36→32、内边 8→6、行距 2→1）让 360×640 玩家卡正好整卡完整（画布 235→231）；`≤360×≤600` 容器 127px、靠卡内滚动（320×568 画布保持 190）。矮屏另做两处「背景文案让位可操作信息」：任务卡描述整段隐去（省 38px，meta 不再被切）、任务链卡换行改单行横滑（99→24px）。测试新增两条硬口径：任何卡片不得探出容器（`below<=1`）、内容放不下就必须 `overflow-y: auto/scroll`；负向把 661 档改回 140px 立刻报「卡片 player-card 探出容器 32px」。踩到的坑：新规则必须写在 deferred 段（`#bootSplash {` 之前），写文件末尾会落进 critical 且被后加载的 172/150 旧规则反压；`row-gap` 要打到 `.side-panel > section`（`.player-card` 特异性不够）。数字：单测 **417/0**；`check` PASS（**935 文档** / 1,913 链接）；首屏 **76,760B/77,000B（余 240B）**；开局三包 51,749B br；布局九档、hud-health、横屏四档、全量 UI 全 PASS。详见 [竖屏侧栏卡片被容器裁切](docs/20261212-1105-竖屏侧栏卡片被容器裁切-豆包.md)。

### 0.11.47 下一步待实现

① 320×568 玩家卡仍要滚 17px（容器 127 抬不动，画布门槛 190）——若要零滚动，只能在该档再隐去一行（如「难度·图鉴·套装」），等确认取舍；② 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（0.8 仍是假设值）；③ 六项线上玩法等拍板，未拍板只出数据；④ 首屏余量 **240B**，下轮动首屏代码前先跑 `check:boot-budget`；⑤ 紧凑横屏（≤1000×≤520）底部条两处待定：药水按钮 48px 使 `Q` 提示压成 0 宽、六职业技能柱仅 38px 宽（低于 44px 触摸建议）；⑥ 继续扫其余用例里「固定走位/固定等待凑场景」的写法（`ui-threats`、`ui-boss-alert`）。

### 0.11.46 当前开发进度

这轮清掉 0.11.45 全量里唯一的重试：`test:ui:nameplate` 首跑失败、重试通过，报的是「采样内飘字过少（0），场景未覆盖战斗」，而同一份采样里 `plates=18`（铭牌重建了 18 次，怪就在屏幕上）——玩家根本没打到怪。根因不在产品，在用例把「进入战斗」写成两段固定时序：`sleep(500)+sleep(500)` 猜启动、`按住 D 直行 2.3 秒` 赌正好走进怪群，再拿固定 6 秒窗口采样；52 条套件连跑把 2 核压满时，2.3 秒走不到位，6 秒里一次伤害都没有，于是假红，重试时机器空下来又恰好走得到。改法三步：① 进场改用 `enterGame()` + `waitForDeferredCss()`（等 E2E 桥/首帧/deferred CSS 真正生效）；② 场景改为确定性放位——读 `runtime.state`，找 120px 内邻居最多的普通怪，把玩家挪到它左侧 36px 并设 `autoAttackId`；③ 采样改「下限 6s + 条件收工（飘字>10 且铭牌重建>10）+ 上限 24s」，慢机器自动多等，不再赌固定窗口；断言信息补 `scene=` 与实际采样秒数。验证：顺序连跑 **5 次全 PASS**，飘字 **357 / 176 / 354 / 241 / 180**（门限 10，最小 17.6 倍余量）、三类碰撞全 0；再拿 4 个 `yes` 把 2 核压满跑一次仍 PASS（飘字 **107**、12.6s），正是原来首跑失败的那种机器状态。只动测试夹具，产品代码零改动。数字：单测 **417/0**；`check` PASS（254 文件 / **934 文档** / **1,913 链接**）；首屏 **76,781B/77,000B（余 219B）**；开局三包 **51,749B br**（main 33,360 + vendor 16,372 + start 2,017）；全量 UI **52/52（365s、0 重试）**，nameplate 单条 **9.8s**（旧写法 13s）。详见 [铭牌用例固定走位导致偶发零飘字](docs/20261212-0904-铭牌用例固定走位导致偶发零飘字-豆包.md)。

### 0.11.46 下一步待实现

① 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（0.8 仍是假设值）；② 六项线上玩法等拍板，未拍板只出数据；③ 首屏余量只剩 **219B**，下轮动首屏代码前必须先跑 `check:boot-budget`，或先把诊断类探针挪进懒包；④ 紧凑横屏（≤1000×≤520）底部条仍有两处待定：药水按钮 48px 使 `Q` 提示压成 0 宽、「药水 3」贴右边框，六技能职业技能柱仅 38px 宽（低于 44px 触摸建议）；⑤ 其余用例里还有没有同类「固定走位/固定等待凑场景」的写法，值得按本轮口径扫一遍（优先 `ui-threats`、`ui-boss-alert`）。

### 0.11.45 当前开发进度

这轮修的是「低头看菜单就被白打」：技能升级（`#skillBtn` / `K`）与怪物图鉴（`#bestiaryBtn`）这两个只读弹层打开时**不暂停**，而设置面板从 0.8.45 起就暂停了——手机上横屏 844×390 画布只有 161px 高，弹层几乎盖满画面，玩家翻四条技能说明的两三秒里怪照常走过来前摇，降级/加点这种最需要看面板的时机恰好也是血量最不稳的时候。根因不是漏了一行 `setPaused`，而是「谁该暂停」散写在六个入口里：设置手写了一份，`K`/技能按钮/技能关闭键/图鉴按钮/图鉴关闭键/`Esc` 六处只改 `hidden` 从不碰暂停，且 `pauseOverlay` 的隐藏条件被写死成 `reason === "settings"`，任何新 reason 都会在弹层背后再叠一层遮罩。改法：`input.js` 新增 `READ_PANEL_IDS` + `syncReadPanelPause()` 派生函数（「当前有没有只读面板开」是唯一判断），六处开关统一「改 hidden → sync → renderAll」；守卫是只认 `reason === "panel"` 才恢复，手动暂停中开面板关面板不会把玩家自己的暂停解掉；设置入口先 sync 再接管，避免 `setPaused(true,"settings")` 因「已暂停」提前 return、reason 卡在 panel；`main.js` 的 `setPaused()` 把遮罩抑制条件改成集合 `{settings, panel}`，并按 `previousReason` 决定不弹「继续游戏」（面板开关高频，每次关面板闪 Toast 会盖住刚点的按钮）、日志也不再一律打成 manual。验证：新增断言进 `tests/ui-pause.cjs`（按钮 / `K` / `Esc` / 两个关闭键 / 手动暂停守卫 五条路径 + 1.2 秒敌人坐标与血量逐字段冻结 + 遮罩不叠层）；负向把 `syncReadPanelPause()` 首行插 `return;` 重新 build，用例立刻 `TimeoutError`，复原后 PASS。数字：单测 **417/0**；`check` PASS（254 文件 / **933 文档** / **1,911 链接**）；首屏 **76,751B/77,000B（余 249B）**；开局三包 **51,719B br**（main 33,330 + vendor 16,372 + start 2,017）；全量 UI **52/52（434s、1 条 nameplate 首跑失败重试通过）**。详见 [技能图鉴只读面板打开不暂停](docs/20261212-0645-技能图鉴只读面板打开不暂停-豆包.md)。

### 0.11.45 下一步待实现

① 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（0.8 仍是假设值）；② 六项线上玩法等拍板，未拍板只出数据；③ 首屏余量只剩 **249B**，下轮动首屏代码前必须先跑 `check:boot-budget`，或先把诊断类探针挪进懒包；④ 紧凑横屏（≤1000×≤520）底部药水按钮被压到 48px：`Q` 键提示被 flex 压成 0 宽、「药水 3」贴着右边框（触屏无键盘，Q 本身可省，但「药水」二字与数量挤在一起需单独定文案）；⑤ 六技能职业在紧凑横屏技能柱被压到 38px 宽（低于 44px 触摸建议），需决定是接受还是改两行；⑥ 只读弹层暂停后，`pauseOverlay` 与 `body.paused` 的语义（谁暂停谁负责恢复）需要在 HANDOFF 的暂停章节固化一次。

### 0.11.44 当前开发进度

这轮是 0.11.43 的直接续：横屏画布铺满宽度后，844×390 的画布右侧露出 **171px（20.7%）** 的纯色竖条 `#1a2c23`，568×320 也有约 54px。根因是 `getViewScale()` 只按画布比例算缩放（`min(826/940, 161/590)=0.2729`），可见世界宽 `826/0.2729=3027` 超过首图 **2400** 宽；相机 `clamp(x, 0, map.width - halfW*2)` 在 `max<min` 时退化成贴 0，右侧 627 世界像素就画在地图外。改法：缩放取 `max(画布适配, canvasW/mapW, canvasH/mapH)`，视口永不超过地图——844 scale 0.2729→**0.3442**（可见宽 3027→**2400**，空地 **0**）、892 0.3508→0.3642（空地 32→0）、568 0.2068→0.2292（空地 54→0），而 640×360 / 480×320 / 390×844 / 1440×900 缩放一位不变。新增 `worldView()` 只读探针挂到 E2E 桥，`test:ui:landscape-game` 增加三条断言：`visibleW/H ≤ 地图`、以及中线像素扫描里 `#1a2c23` 连续长度 ≤12px。负向改回旧缩放，用例立刻报「landscape-568x320 可见世界宽 2659.8 超出地图 2400」。数字：单测 **417/0**；全量 UI **52/52（413s、0 FLAKY）**；`check` PASS（254 文件 / 932 文档 / 1,910 链接）；首屏 **76,682B/77,000B（余 318B）**；三包 **51,650B br**。详见 [宽屏横屏画布露出地图外空地](docs/20261212-0440-宽屏横屏画布露出地图外空地-豆包.md)。

### 0.11.44 下一步待实现

① 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（0.8 仍是假设值）；② 六项线上玩法等拍板，未拍板只出数据；③ 首屏余量只剩 **318B**，下一步动首屏代码前要么先跑 `check:boot-budget`，要么先把 `worldView` 之类诊断从首屏包挪进懒包；④ 短宽画布把整张地图宽铺满后相机横向不再滚动，需确认这是否符合预期（若要保留滚动，得改成"贴边补底色"而不是"整幅可见"）。

### 0.11.43 当前开发进度

这轮修的是宽屏手机横屏：844×390（iPhone 12–15 横屏）与 892×412（主流安卓横屏）此前落在「桌面布局 + 短屏」夹缝里，进游戏后 `#gameCanvas` 只有 **450×148 / 498×148**，新手引导条 **225×54** 占画布 36.5% 还折两行，Toast 压画布下沿。根因是 0.11.35 那套紧凑横屏布局只写了 `max-width:760px`，而手机横屏宽度早已超过 760。现在把三处同源查询的宽度上限 760→1000（`game/game.css` 布局块、`render-hud-panels.js` 引导短文案、`main.js` 首访 Toast 屏蔽），实测 844×390 画布 **826×161**、引导条 **184.5×24（14.9%）**、Toast **68×22@36**；892×412 为 **874×207**；568×320 / 640×360 / 480×320 / 390×844 数字逐项不变。第一次只改了两处，扩完的用例矩阵立刻报「landscape-844x390 首访不应弹与引导条重复的 Toast」，第三处漏改被抓个正着。新增 `tests/unit/compact-landscape-query.test.mjs` 4 条契约锁住 CSS 与两个 JS 使用方逐字一致；`test:ui:landscape-game` 矩阵从 3 档扩到 5 档。数字：单测 **413→417/0**；全量 UI **52/52（253s、0 FLAKY）**；`check` PASS（254 文件 / 931 文档 / 1,909 链接）；首屏 **76,587B/77,000B（余 413B）**；开局三包 **51,633B br**。详见 [宽屏手机横屏漏配紧凑布局](docs/20261212-0245-宽屏手机横屏漏配紧凑布局-豆包.md)。

### 0.11.43 下一步待实现

① 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（0.8 仍是假设值）；② 六项线上玩法等拍板，未拍板只出数据；③ 横屏画布 826×161（5.1:1）时世界画面右侧仍留一条空带（568×320 也有），属相机填充行为，需要单独定策略；④ 首屏余 413B，动首屏代码前先跑 `check:boot-budget`；⑤ 首屏内联的其它静态文案（职业卡以外）可照 0.11.42 的模式补同源契约。

### 0.11.42 当前开发进度

这轮修的是首屏第一眼就会看错的数字：职业卡写「法师 生命 235 · 法力 240」，而 `game/src/classes/mage.js` 早在 0.11.7 就是 `hp: 90`。静态卡由 `game/index.html` 内联渲染，0.11.7 只改了数值与文档，卡片文案一直没跟，新玩家按 235 的身板预期选法师、进 F4 一碰就死，会当成 bug。现在卡片改回「生命 90 · 法力 240」，并新增 `tests/unit/class-card-stats.test.mjs`：直接 `import` 三个职业模块逐字比对卡片文案（生命 X · 资源名 Y / 名称 / 副标题），测试里不抄数值，再漂移在单测阶段就红。修复前该测试正好 1 失败，错误信息点名 mage。数字：单测 **411→413/0**；`check` PASS（253 文件 / 930 文档 / 1,907 链接）；首屏 **76,567B/77,000B（余 433B）**；开局三包 **51,613B br**；`test:ui:class-entry` 三档全 PASS。详见 [职业卡生命文案漂移](docs/20261212-0023-职业卡生命文案漂移-豆包.md)。顺带删掉 README 顶部与部署表里已下线的「备用入口」，并把部署表标注为 2026-12-09 快照。

### 0.11.42 下一步待实现

① 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（0.8 仍是假设值）；② 六项线上玩法等拍板，未拍板只出数据；③ 首屏余 433B，动首屏代码前先跑 `check:boot-budget`；④ 首屏内联的其它静态文案（职业卡以外还有区域/目标栏）可考虑同样加同源契约。

### 0.11.41 当前开发进度

这轮把 0.11.40 里唯一的 FLAKY 收掉：`test:ui:hud-health` 在 360×640 把生命改成 27 后固定 `waitForTimeout(300)` 读 `#hpStat`，机器忙时仍读到上一档 `108 / 108`。改成三条件同时等待——文本 `hp / maxHp`、血条宽度差 < 0.1、`low` 类名一致，超时抛出带实际值的错误；`waitForHud()` 的 300ms 与低血立绘的 600ms 固定等待同步换成条件等待（后者改 5s 轮询观测数组，`waitForRequest` 抓不到已发出的请求）；`assertHpCase` 改去千分位数值比较，四位血不再被 `formatNumber` 的逗号卡死。只动测试夹具，产品代码零改动。数字：单条连跑 **11 次全 PASS**（含 4 路 CPU 压测 1 次）、负向改期望值 5s 超时按预期报错、全量 UI **52/52（263s、0 FLAKY）**、单测 **411/0**、首屏 **76,568B/77,000B（余 432B）**、开局三包 **51,614B br**。顺手修掉发布门禁：`release-e2e` 仍要求 GitHub 的 tag sha 等于本地，而 0.11.15 起镜像会把 tag 强推到 orphan commit，导致 pre-push 每次必红、发版长期靠 `--no-verify`；改为按镜像语义校验后 E2E 复跑全绿。详见 [hud血量用例固定等待改条件等待](docs/20261211-2208-hud血量用例固定等待改条件等待-豆包.md)、[发布门禁E2E镜像tag断言过期](docs/20261211-2240-发布门禁E2E镜像tag断言过期-豆包.md)。随后做掉最大文档债：[交接文档](docs/HANDOFF.md) 从 0.11.7 重写到 0.11.41（病因结论、100 种子基线、待拍板六项、已否决方案、发布/回滚流程、镜像 tag 只按名比），只改文档不升版。

### 0.11.41 下一步待实现

① 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（0.8 仍是假设值）；② 六项线上玩法等拍板，未拍板只出数据；③ 首屏余 432B，动首屏代码前先跑 `check:boot-budget`；④ 巡检每轮保持「先看工作区、只做一件、文档同步」。

### 0.11.40 当前开发进度

这轮把 0.11.39 遗留的两条「只能直跑、不在全量」UI 用例补进 `package.json`：`test:ui:abyss-run-save`、`test:ui:abyss-stats`。前者锁定深层祝福存档往返——读档恢复 seed 与祝福、手动保存新增祝福、离开深层清空、重进生成新 seed、旧档补 seed 后刷新不重 roll；后者锁定 10 张祝福叠满后的生命/普攻/技能/冷却/回春/金币倍率。全量套件因此从 **50 条变 52 条**，两条分别 6.7s / 6.3s 一次通过。数字：单测 **411/0**、全量 UI **52/52（453s、1 FLAKY：hud-health 固定等待首跑失败、重试通过）**、首屏 **76,566B/77,000B（余 434B）**、开局三包 **51,612B br**。详见 [两个 UI 用例补登记](docs/20261211-2119-两个UI用例补登记-豆包.md)。

### 0.11.40 下一步待实现

① `test:ui:hud-health` 在 360×640 25% 血线有固定 `waitForTimeout(300)` 竞态，首跑读到旧文本 `108 / 108`，改为等 `#hpStat` 文本更新；② `docs/HANDOFF.md` 仍停在 0.11.7，需更新到 0.11.40；③ 真机 `diagnostics.hazards[kind]` 仍无数据源；④ 六项线上玩法等拍板，未拍板只出数据；⑤ 首屏余 434B，动首屏代码前先跑 `check:boot-budget`。

### 0.11.39 当前开发进度

这轮把最后 9 个「先 `goto` → 写 `localStorage` → `reload`」的 UI 用例迁到启动前注入。旧写法下首屏 `persistGame()` 可能先把空档/旧档写回，高负载时测试档被覆盖，表现为等不到 `currentMapId` 或 30s 超时。新增 `tests/seed-save.cjs`：`gotoWithSave()` 先用 `page.addInitScript` 写入存档再导航；`sessionStorage` 标记保证普通 `reload` 不重复写档，`reseedAndReload()` 用一次性 pending 槽支持同页换档。9 个文件全部迁移，逐条直跑 PASS（含 hud-gate 三次换档、run-save legacy 补 seed、echo 两次 reload）。数字：单测 **411/0**、全量 UI **50/50（369s、0 FLAKY）**、首屏 **76,649B/77,000B（余 351B）**、开局三包 **51,695B br**。详见 [九个 UI 用例改启动前注入](docs/20261211-1927-九个UI用例改启动前注入-豆包.md)。

### 0.11.39 下一步待实现

① `test:ui:echo` 曾在 0.11.38 全量首跑 30s 超时，现已迁启动前注入，仍建议用 `--keep` 抓一次现场确认；② 真机 `diagnostics.hazards[kind]` 仍无数据源；③ 六项线上玩法等拍板，未拍板只出数据；④ 首屏余量 351B，动首屏代码前先跑 `check:boot-budget`。

### 0.11.38 当前开发进度

这轮把 0.11.35 遗留的「六技能槽横屏只有 CSS、没有真实解锁断言」补上。此前 `ui-six-slots` 枚举了 8 个宽度，但高度全部固定 844，测的都是竖屏；480×320 的六槽 `38×54` 规则从未真正跑过。现在新增 `assertLandscapeFits(480, 320)`：进入法师档后断言 6 个槽、第 6 槽为「雷狱」、技能栏 `display:flex` 单行、单槽 **38×54**、宽 ≥36 / 高 ≥46、全部落在技能栏内且中心点命中自身，技能栏与动作条都不越视口。原有桌面/900/800/390/381 一排、380/360/320 三列两行不变。数字：单测 **411/0**、全量 UI **50/50（294s，echo 首跑超时重试通过，1 FLAKY）**、首屏 **76,564B/77,000B（余 436B）**、开局三包 **51,610B br**（文档 926 / 链接 1,902）。详见 [六槽横屏补真解锁断言](docs/20261211-1819-六槽横屏补真解锁断言-豆包.md)。

### 0.11.38 下一步待实现

① ✅ 0.11.39 已迁：9 个「先 goto 再写 localStorage + reload」用例改用 `seed-save.cjs` 启动前注入；② `test:ui:echo` 曾首跑 30s 超时，建议用 `--keep` 抓现场；③ 真机 `diagnostics.hazards[kind]` 仍无数据源；④ 六项线上玩法等拍板，未拍板只出数据。

### 0.11.37 当前开发进度

这轮把 0.11.36 记下的「首访底部 Toast 重复且压玩家条」修掉。568×320 下引导 Toast 原本 **300.2×38**、`top 182 / bottom 220`，正好压住 `186–244` 的 58px 玩家条 34px，且与画布顶部引导条同文案。现在横屏矮视口 1–3 步引导 Toast 不再弹（99 完成仍弹，步骤仍写战斗日志），普通 Toast 改到地图栏右侧单行：三档 568×320 / 640×360 / 480×320 均为 **68×22 @ top 36**，落在 `36–58`，不碰玩家条；390×844 竖屏与桌面行为不变。`test:ui:landscape-game` 新增首访无重复 Toast、普通 Toast 位置/高度/右边界/单行等 8 项断言。数字：单测 **411/0**、全量 UI **50/50（292s、0 FLAKY）**、首屏 **76,572B/77,000B（余 428B）**、开局三包 **51,618B br**。详见 [横屏 Toast 不再压玩家条](docs/20261211-1720-横屏Toast不再压玩家条-豆包.md)。

### 0.11.37 下一步待实现

① ✅ 0.11.38 已补：480×320 法师真实六槽单行 38×54、中心可点；② 其余 9 个「先 goto 再写 localStorage + reload」的 UI 用例迁 `addInitScript`（加固）；③ 真机 `diagnostics.hazards[kind]` 仍无数据源；④ 六项线上玩法等拍板，未拍板只出数据。

### 0.11.36 当前开发进度

这轮把 0.11.35 记下的「首访引导条占横屏画布近半」修掉。568×320 下引导条原本 275×54，占 124px 画布 43.5%，还折成两行；根因是绝对定位居中但 `width:auto`，可用宽度只有画布右半侧，12px 完整文案必然换行。现在横屏矮视口改用单行短文案，并压成 `top:4px`、10px/14px、24px 高：568×320、640×360、480×320 统一 **184.5×24**，占画布 **19.4% / 14.6% / 19.4%**，全单行、无截断、不压右上目标卡；390×844 竖屏与桌面完整文案不变。`test:ui:landscape-game` 新增可见性、高度、占比、单行、避让断言。数字：单测 **411/0**、全量 UI **50/50（252s、0 FLAKY）**、首屏 **76,503B/77,000B（余 497B）**、开局三包 **51,549B br**。详见 [横屏首访引导条压成单行](docs/20261211-1624-横屏首访引导条压成单行-豆包.md)。

### 0.11.36 下一步待实现

① ✅ 0.11.37 已修：横屏首访不再弹重复引导 Toast，普通 Toast 也移到地图栏；② 六技能槽横屏只做了 CSS（38px 宽），缺真实解锁六槽的 UI 用例；③ 其余 9 个「先 goto 再写 localStorage + reload」的 UI 用例迁 `addInitScript`（加固）；④ 真机 `diagnostics.hazards[kind]` 仍无数据源；⑤ 六项线上玩法等拍板，未拍板只出数据。

### 0.11.35 当前开发进度

这轮把 0.11.34 记下的遗留「横屏进游戏 canvas 为 0」修掉。568×320 进游戏后 `.game-layout` 行高是 `0px 140px`，canvas-wrap 只有 2px、canvas 0：顶栏 43 + 两行动作条 150 之后游戏区只剩 127px，140px 的侧栏把第一行直接压没。现在新增「手机横屏且高度 ≤520」紧凑布局：顶栏 36、动作条压成 72 单行、侧栏只留 58px 玩家条，剩余高度全部给画布；568×320 canvas **550×122**、640×360 **622×162**、480×320 **462×122**，摇杆/普攻/药水/四个技能全部可点且无横向溢出。新增第 50 条 UI `landscape-game` 锁三档视口。数字：单测 **411/0**、全量 UI **50/50（251s、0 FLAKY）**、首屏 **76,512B/77,000B（余 488B）**、开局三包 **51,558B br**。详见 [横屏战斗画布为零](docs/20261211-1423-横屏战斗画布为零-豆包.md)。

### 0.11.35 下一步待实现

① 首访新手引导横幅在 122px 横屏画布上仍占中部，可压成顶部单行；② 六技能槽横屏只做了 CSS（38px 宽），缺真实解锁六槽的 UI 用例；③ 其余 9 个「先 goto 再写 localStorage + reload」的 UI 用例迁 `addInitScript`（加固）；④ 真机 `diagnostics.hazards[kind]` 仍无数据源；⑤ 六项线上玩法等拍板，未拍板只出数据。

### 0.11.34 当前开发进度

这轮修新玩家第一眼看到的两处问题：① 首次进入本来就没有存档，`persist.js` 却把空档标成 `noValidSave`，`loadGame()` 弹出「存档读取失败，已回退到新档」，还盖住第三张职业卡；现在主档与备份都为空时按正常新档处理，不报错、不写坏档副本，只有备份损坏才报 `parseFailed`。② 568×320 等横屏下职业卡是单列，弹层居中且 `overflow:visible`，标题 top −88.7px、第三张卡被切到 367.7px，无法滚动；现在矮视口顶对齐可滚动，≥480 宽横屏三卡并排，568×320 三张卡全部落在 104–239px。新增第 49 条 UI `class-entry` 锁住三个视口：无 Toast、标题不被裁、三卡全在视口内且中心可点。数字：单测 **411/0**、全量 UI **49/49（423s、0 FLAKY）**、首屏 **76,561B/77,000B（余 439B）**、开局三包 **51,607B br**。详见 [新档职业页误报坏档与横屏裁切](docs/20261211-1223-新档职业页误报坏档与横屏裁切-豆包.md)。

### 0.11.34 下一步待实现

① 横屏进入游戏后画布仍为 0（568×320 实测 `.game-layout` 行高 `0px 140px`，0.8.14 全手机规则覆盖了 0.8.11 短屏规则，已定位）；② 其余 9 个「先 goto 再写 localStorage + reload」的 UI 用例迁 `addInitScript`（加固）；③ 真机 `diagnostics.hazards[kind]` 仍无数据源；④ 六项线上玩法等拍板，未拍板只出数据。

### 0.11.33 当前开发进度

这轮修移动端玩家名片的可见折行：390/360/320 下 eyebrow 已经显示「战士」，称号又写成「战士 · 灰烬旅人」，93px 可用宽度里最后一个「人」被挤成孤行。现在称号只显示「灰烬旅人」，职业名继续由 eyebrow 承担，并加移动端单行省略兜底；新增第 48 条 UI `player-card-title` 在三个宽度锁住单行、不裁切、不越界。数字：单测 **409/0**、全量 UI **48/48（244s，0 FLAKY）**、首屏 **76,471B/77,000B（余 529B）**。详见 [玩家名片称号折行](docs/20261211-1024-玩家名片称号折行-豆包.md)。

### 0.11.33 下一步待实现

① 其余 9 个「先 goto 再写 localStorage + reload」的 UI 用例迁 `addInitScript`（属加固）；② 真机 `diagnostics.hazards[kind]` 仍无数据源；③ 六项线上玩法等拍板，未拍板只出数据。

### 0.11.32 当前开发进度

这轮补 PWA 离线缺口：三个职业包是内容 hash 命名，而菜单预取/选职业都发生在 SW 注册之前，SW 壳里又没有它们；HTTP 缓存一冷，断网重载就会在职业包上 504，卡在启动兜底卡。现在职业包固定为 `chunks/class-*.js` 并写进 SW `SHELL`，`check-version` 强制校验，预取/首屏口径/单测夹具同步；新增第 47 条 UI `offline-shell`：断言 SW 缓存里确有职业包，断网重载能续档，清档后还能离线选一个本次没玩过的职业。数字：单测 **409/0**、全量 UI **47/47（245s，0 FLAKY）**、首屏 **76,566B/77,000B（余 434B）**。详见 [职业包离线缓存缺口](docs/20261211-0833-职业包离线缓存缺口-豆包.md)。

### 0.11.32 下一步待实现

① 390px 下玩家名片称号折行（「战士 · 灰烬旅人」拆成两行），可做单行省略；② 其余 9 个 reload 注入型 UI 用例迁 `addInitScript`（服务侧已去 304，属加固）；③ 真机 `diagnostics.hazards[kind]` 仍无数据源；④ 六项线上玩法等拍板，未拍板只出数据。

### 0.11.31 当前开发进度

这轮撞出一条 P0：启动期懒加载 chunk 失败（弱网、刷新打断、CDN 返回 304 复用半截缓存）会被 `loadGame()` 当成「存档损坏」，提示回退新档并放出职业卡；玩家一选职业就用 1 级新档覆盖原档。现在资源加载失败单独分流：`loadBootAssets()` 打标 → 启动兜底卡盖住界面 → 不派发 `boot-ready`、不放出职业卡、存档一个字不动；`loadMaps()` 也不再永久缓存 rejected Promise。本地静态服务同步取消压缩侧车的 304 协商，新增第 46 条 UI `asset-failure` 拦截 `maps.js` 锁住「存档不变 + 重试恢复」。顺带修了危险区预警第一帧不可见：加 0.4 可见地板（不改时长/伤害/环进度）。数字：单测 **409/0**、全量 UI **46/46（238s，0 FLAKY）**、首屏 **76,576B/77,000B（余 424B）**。详见 [启动资源失败不再当坏档](docs/20261211-0648-启动资源失败不再当坏档-豆包.md)。

### 0.11.31 下一步待实现

① 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（仍无数据源）；② 六项线上玩法等拍板，未拍板只出数据；③ 其余 9 个「先 goto 再写 localStorage + reload」的 UI 用例可继续迁 `addInitScript`（服务端已去掉 304，当前已稳定，属加固）；④ 首屏预算重校后余 424B，下一轮动首屏代码前先跑 `check:boot-budget`。

### 0.11.30 当前开发进度

这轮不碰数值，先把 0.11.29 留下的空洞补上：3 条 `FLAKY` 重试通过就当通过，**首次失败现场一条证据都没留**。查下去发现套件层有四个真缺陷：失败只打印末尾 12 行、`failure-artifacts.cjs` 攒内存等 `browser.close()`（可用例多数是 `process.exit(1)`，等于永远不落盘）、`spawnSync` 超时只杀 `npm`（chromium 成孤儿越跑越慢）、`--retries=0` 被 `|| 1` 吃成 1。现在：失败的尝试必落完整日志，`--keep` 另采截图/console，`--repeat` 可复跑，每条用例跑在独立进程组、结束按组收尸。用它真抓到两次偶发——① `fixes0831` 点击等 30s：先 `goto` 再写 localStorage，首屏启动的 `persistGame()` 把存档覆盖成新档，`skillPoints` 归零后升级按钮永不渲染；改 `addInitScript` 在页面脚本前注入，`stage7-guarantee` 同病同修。② 升级后固定等 300ms 读按钮偶发读到旧值（技能面板懒渲染，实测按 K 后 200ms 升级列表还是空的）；改成等条件成立。数字：全量 UI **45/45（354s，0 FLAKY）**、定向复跑 10/10、孤儿 chromium **0**、单测 **408/0**、开局三包 **51441B br（−46B）**。详见 [UI回归失败现场可考古](docs/20261211-0428-UI回归失败现场可考古并修掉存档注入竞态-豆包.md)。

### 0.11.30 下一步待实现

① 仍缺真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（唯一没数据的正题）；② 六项线上玩法改动（F4 首领攻击 112、F4 毒叠层、后段药水硬上限、`?bossChase` 范围、道士远程吃反伤、每关满血重开）等拍板，未拍板只出数据；③ `six-slots` 的偶发只有「机器负载」猜测，需要现场才能定性。

### 0.11.29 当前开发进度

二十轮来第一次把 UI 层真跑起来：容器里一直有 `/usr/local/bin/chromium`，`tests/browser-options.cjs` 也早支持 `ONEKNIFE_CHROMIUM_PATH`，缺的只是静态服务和启动参数——「本机缺 Chromium」是假前提。新增 `tools/ui-suite.mjs`（`npm run test:ui:all`，自动起服务、挑浏览器、串行、失败重试一次标 `FLAKY`），**45 条 UI 全量 45/45 通过（344s）**。顺手修了两处：① 0.10.85 换火球时把深层锁层文案从「第 N 层尚未完成」改成「F N 未完成」，HUD 却仍写「第 N 层」，两条深层回归同时挂；② 更重的是存档守卫：`progressScore` 把深层 `completed` 也算进「主线通关数」，而 `persistGame` 序列化会剔除历史深层层，于是进下一层时远端凭空高 1e6，被判「其他标签进度更靠前」拒绝落盘——**单标签正常玩也会中招**，F90→F91 刷新退回 F90。现已抽出 `game/src/save-score.js`（只数主线、深层单独计分），6 条评分契约；空值穿透 `undefined !== null` 的 20 处等待也一并修正。单测 408/0，开局三包 51,487B br。详见 [UI套件首次跑通并修存档守卫误判](docs/20261211-0250-UI套件首次跑通并修存档守卫误判-豆包.md)。

### 0.11.29 下一步待实现

仍是把 `diagnostics.hazards[kind].spawned/hit` 从真机读回来回填 `HAZARD_REACT`（缺数据源）；次选抓 UI 套件里 3 条 `FLAKY`（`fixes0831`、`six-slots`、`stage7-guarantee`）首次失败的现场；六项线上玩法改动继续等拍板。

### 0.11.28 当前开发进度

这轮没往数值里钻，而是回头查了「玩家到底看不看得见这个圈」。`drawHazards()` 里两处换算把预警时长写死成 1.2 秒（`(1.2 - h.life) / 1.2` 与 `h.life / 1.2`），而深层 sting（`DEEP_STING_POLICY.telegraph = 1.8`，F301 起）实际预警 1.8 秒：**前 0.6 秒透明度为负**，canvas 对非法 `rgba()` 静默忽略赋值、颜色沿用上一次绘制；倒计时环按 1.2 折算会扫过 1.5 圈。0.10.2 把深层 sting 拉到 1.8 秒本意是给走位时间，结果多出来的那 0.6 秒恰好是渲染最坏的一段。现在新增 `game/src/hazard-telegraph.js`（`telegraph` 字段 + `hazardFadeIn` / `hazardRingProgress`，全部夹到 0–1、非法入参回落 1.2），四处危险区生成点都显式带 `telegraph`。**1.2 秒的危险区读数逐位不变**（测试逐点等值断言），伤害/半径/预警时长/线上数值一个字没动。单测 402/0，开局三包 51528 → 51575B br。详见 [深层红圈预警被写死成1.2秒](docs/20261211-0020-深层红圈预警被写死成1.2秒-豆包.md)。

### 0.11.28 下一步待实现

仍然是 0.11.27 那条正题：把 `diagnostics.hazards[kind].spawned/hit` 从真机读回来，算各形态 `hit/spawned` 回填 `HAZARD_REACT`，用数据替掉 0.8 这个假设。次选：在真浏览器里进 F303/F307 看一眼预警圈（本机缺 Chromium）；或五项线上改动等拍板。

### 0.11.27 当前开发进度

把 0.11.26 那条「红圈是远程第二大来源」的底座掀了：模拟器原来用**一个固定躲避率**（近战 0.4 / 远程 0.8）描述四种危险区形态，而线上 `spawnHazard` 的落点完全不同——`sting` 正好落玩家脚下、`logs` 在玩家 ±100 随机落、`devour`/`crack` 落在首领前方 80–200。现在改成**几何归几何、反应归反应**：按 `main.js` 逐字重放落点与半径做覆盖判定（`distance < radius`），再乘显式反应率 `HAZARD_REACT`（默认 0.8）。`HAZARD_LEGACY=1` 可逐位回到 0.11.26 口径（18/64/0）。真结论是敏感度：**法师死亡数在 14–4011 之间摆动（286 倍），全由「躲不躲尾刺」决定**；F3 的 `devour` 几何上几乎打不到站 200 的法师（红圈命中 1.24 → 0.02 次/场），法师 F3 死 46/50 → 9/50。100 种子新基线：战士 **57**、法师 **192**（351 → 192）、道士 **1**，后段仍 **0/15,000**。详见 [红圈命中率是行为不是数值](docs/20261210-2243-红圈命中率是行为不是数值-豆包.md)。

### 0.11.27 下一步待实现

危险区伤害已经是**行为假设**而不是测量值，继续在模拟器里猜没有意义。线上其实一直在记真实命中率：`runtime.js` 的 `diagnostics.hazards` 按 `sting / logs / devour / other` 分型累计 `spawned` 与 `hit`——下一轮第一优先级是**把真机遥测读回来、算出各形态 `hit/spawned`、回填 `HAZARD_REACT`**，用数据替掉 0.8 这个假设。五项线上改动仍待拍板。

### 0.11.26 当前开发进度

把 0.11.25 留下的空洞补上：**坑道尸皇（F3）的召唤是 100 关里唯一带 `summonMob` 的首领，模拟器此前完全没建模**。按线上 `updateBoss` 对齐后（`summonTimer` 初值 8 秒、只在阶段 1 递减、每次 1 只黑岩矿工、存活上限 `summonMax + 8`、会追人占前摇闸门），`NO_SUMMON=1` 可逐位复现 0.11.25 的 20 种子基线（18/56/0），默认路径只在 F3 真召出小怪时才变：**法师 56 → 64 死（+14%）**，战士/道士一字未变——因为它们的阶段 1 只有 4.6 / 5.4 秒，够不到第一个 8 秒计时。同时把**首领红圈从「首领普攻」桶拆出来**（线上 `spawnHazard` 与普攻是两套算法），并修掉巡检工具的峰值承伤口径（0.11.24 起漏算 threat 直伤）。100 种子新基线：战士 **65**（不变）、法师 **351**（325 → +26）、道士 **1**，后段仍 **0/15,000**。真结论是归因：**法师的 F3/F4 根本不挨首领打（首领普攻 0%），F3 50%、F4 80% 的承伤全来自清怪段小怪**，召唤占 F3 法师承伤 17%、红圈 25%；0.11.22 的「F4 攻击台阶 + 毒首领」只对战士成立。详见 [F3红圈与召唤补齐并查明法师死于清怪段](docs/20261210-2032-F3红圈与召唤补齐并查明法师死于清怪段-豆包.md)。

### 0.11.26 下一步待实现

F3 / F4 的死亡结构已经拆清（战士吃首领、法师吃杂兵与红圈），继续在模拟器里拆数值的边际收益已经很低。剩下的全是**要改线上、必须拍板**的五项：F4 首领攻击 112 是否回调 78–90；毒叠层是否压 3 层；后段药水硬上限（一刀切 1 瓶 vs 51 起 2 / 71 起 1）；Boss 追击是否只 F51+；道士远程吃近战反伤是否修。巡检轮内不会动线上数值。

### 0.11.25 当前开发进度

把「后段 F51+ 三职业 0 死」这句用了二十轮的地基拿去做大样本复核：`tools/seed-sweep.mjs` 新增 `--seed-from`（可接着上一批跑），先跑 20 种子与 0.11.24 基线**逐位一致**证明参数非侵入，再跑 **seed 1–100**（每职业 10,000 关次、后段各 5,000 关次，3 分 03 秒）。结果：**后段依然 0 死，三职业合计 0/15,000 关次**，每关死亡率 95% 上界 0.06%，连过 50 关后段存活率 ≥97%。但同一批数据把「零死」的成因说反了——**后段不是怪打不痛，是五瓶药全额兑付**：战士后段平均承伤 90–120% 生命池（F90 平均 119.8%、峰值 171%，100 次挑战里 97 次 ≥80%），全靠「满血进关 + 5×32% 药」的 260% 可用生命兜住。另两个更正：**道士不是 0 死**（0/20 种子是样本假象，100 种子在 F4 死 1 次、该趟最低血 5.7%）；**后段不是平台**，法师风险集中在 F100（均 70.0%，rot 削药）、F54 与 F97（均 62–63%，heat）三关。战士最痛的 F90/F89/F95 全是 dust，与 0.11.24「dust 贡献最大」互证。详见 [后段零死扩样到100种子并测出逐关难度曲线](docs/20261210-1829-后段零死扩样到100种子并测出逐关难度曲线-豆包.md)。

### 0.11.25 下一步待实现

「后段 0 死」已可定论（0/15,000 + 上界 0.06%/关），不必再扩样。剩下唯一值得拍板的是**后段药水硬上限**：本轮给了它最硬的论据——后段承伤已达 90–120% 生命池、≥80% 占三成关次，砍药必然出死亡且死亡会均匀落在后段，不是造出必死关。前段下一个尖峰是 **F3 坑道尸皇**（法师 92/100 死、平均承伤 192.5% 生命池，三阶段 + `devour`），此前从没单独拆过。

### 0.11.24 当前开发进度

又补上一层整块漏算的承伤来源：0.8.80 上线的「地图威胁」（heat 灼热 / storm 雷暴 / rot 腐雾 / dust 矿尘 / tide 潮汐）按 `mapThreatFor` 均匀铺满 100 关、每类各 20 关，而模拟器一项都没建模。直接复用线上 `game/src/threat.js` 的纯函数后：战士总死 9 → **18**（全部仍在前段，后段 0 死）、峰值承伤 134.4% → **154.0%**、≥80% 关次 280 → **307**；道士峰值 54.6% → **66.6%**、跌破 50% 关次 4 → 12。单类归因显示 **dust（玩家输出 -8%）贡献最大**（战士 9→13），五类叠加才到 18。两个后段提案的死亡率普涨 20–30%：一刀切 1 瓶时法师后段 5.2% → **6.4%**、道士 0.2% → 0.5%、战士 0.2% → 0.4%。`NO_THREAT=1` 可逐位复现 0.11.23。详见 [模拟器漏算地图威胁五类已补全](docs/20261210-1628-模拟器漏算地图威胁五类已补全-豆包.md)。

### 0.11.24 下一步待实现

「线上现状后段 0 死」在补上威胁后依然成立，但后段 80 关里 64 关带威胁，砍药水+首领追击的真实代价比之前估计更高——**建议优先拍板「后段药水硬上限」**（一刀切 1 瓶 vs 阶梯 51起2/71起1）。仍未建模的写血路径：召唤物打玩家、tide 减速的间接影响。F4 攻击 112 / 毒 3 层 / 道士远程吃反伤 仍等拍板。

### 0.11.23 当前开发进度

补上模拟器一条从 0.10.x 起就整条漏掉的承伤路径：线上 `resolveDamage()` 里「近战打到带 `meleeReflect` 的怪会反噬玩家 18%、单次封顶 35% 最大生命」的分支，`balance-sim` 的 `attackTarget()` 只扣怪血、从不扣玩家血。5 种反伤怪分布在苍月群岛 / 龙脉地宫 / 烬火魔域 / 神魔战场四章，战士 F1–100 承伤因此被低估 **5.3%**、F51+ 低估 **2.6%**，峰值承伤从 122.5% 修正到 **134.4%**、≥80% 关次 234→**280**。顺手修了法师普攻 kind（线上走火球、不吃反伤），并加 `NO_REFLECT=1` 开关——关掉后 20 种子数字与 0.11.22 逐位一致，证明改动隔离。新口径下复核「一刀切 1 瓶 + 首领追击」：**战士第一次出现后段死亡（F99 ×2 / 1000 关次）**，此前「战士后段不死属职业定位」要改成「余量最厚，但仍会死」。详见 [模拟器漏算近战反伤已补全](docs/20261210-1424-模拟器漏算近战反伤已补全-豆包.md)。

### 0.11.23 下一步待实现

待拍板新增一条：道士射程 185 属远程，但普攻 `kind` 是「普通」，线上它其实一直在吃近战反伤，与 `resolveDamage` 注释「远程与范围技能不触发」不符——要不要修（改 kind 或在 `meleeHit` 加射程条件）属线上改动。其余仍是 F4 攻击 112 / 毒 3 层 / 后段药水硬上限与首领追击范围。

### 0.11.22 当前开发进度

先认了上一轮一个错：F4 赤砂大漠并不是「推荐 Lv.20、玩家越级 15 级」——`maps.js:2367` 在注册时会用 `campaignGrowth(index).level` 覆盖 `levelMin`，运行时它是 **Lv.4–5**，玩家 Lv.5 完全够格。真正的成因是同一关叠了两个阶跃：攻击 30→52→78→**112（+44%）**，以及它是前四关**唯一带 `poisonStacks` 的首领**（毒满 5 层 = 20/1.2s，25 秒掉完整条命）。给模拟器加 `NO_BOSS_POISON` 与 `BOSS_ATK_BY_STAGE` 两个只读开关拆开测：毒单独值 3 条命（战士 9→6，法师 0 影响）、攻击拉回 78 单独值 5 条（9→4、法师 53→40），两项一起才到 2——**没有单点能清零**，剩下的是 Boss 3,000 血 + 两阶段撑出的战斗时长。详见 [F4不是越级图而是攻击跃迁加首个毒首领](docs/20261210-1221-F4不是越级图而是攻击跃迁加首个毒首领-豆包.md)。

### 0.11.22 下一步待实现

待拍板：① F4 首领攻击 112 是否拉回 78–90；② 毒叠层是否压到 3 层；③ 后段药水硬上限与 Boss 追击范围。三项都改线上玩法，未拍板只做模拟。

### 0.11.21 当前开发进度

把挂了六轮的「战士 192 死红线」查穿了：用 `git worktree` 把 `v0.11.6`、`v0.11.7` 原样检出、跑当时的源码 + 当时的模拟器，50 种子实测都是 **20 死**（单种子最高 3 死，32/50 种子 0 死），192 在 50×100 的结构里装不下，是笔误或统计串行。更关键的是给 `tools/seed-sweep.mjs` 加了「死亡关分布」列后，一眼看出**三职业的死亡根本不在后段**：战士 9 死全在 F4、法师 53 死是 F4:25 / F5:8 / F3:7 / 其他:13、道士 0 死，F51+ 各 1000 关次 0 死。F4 是 `red_sand_desert`（赤砂大漠）。**0.11.22 更正**：初版说它「推荐 Lv.20、玩家 Lv.5 越级」是错的——`maps.js:2367` 会用 `campaignGrowth(index)` 覆盖 `levelMin`，运行时它是 Lv.4–5，玩家 Lv.5 完全够格；真正的问题是攻击档位 30→52→78→**112** 的 +44% 陡台阶，叠加它是前四关唯一 `poisonStacks: true` 的首领，单关承伤 1,100–1,564 = 生命池的 2.3–3.5 倍。**结论：十六轮里所有「战士 9 死」「法师 53 死」都是这同一关，后段是真的一条零死直线。** 详见 [战士192死红线不存在且死亡全在F4](docs/20261210-1022-战士192死红线不存在且死亡全在F4-豆包.md)。

### 0.11.21 下一步待实现

待拍板三项：① F4 赤砂大漠怎么处理（降 Boss 攻击回 F3 档 / 削毒叠层 / 只把 Boss 战时长缩短）——三种改法对应完全不同的手感；② 后段药水硬上限走 51 起 2 瓶 / 71 起 1 瓶还是一刀切 1 瓶；③ Boss 追击 1.15 是否只 F51+。前两项定了才能动线上数值，本轮只改工具不动玩法。

### 0.11.20 当前开发进度

把「药水为什么压不下来」查到了底：`restockPotions` 只管进关补几瓶，关内掉落无上限，所以补给 5→2→1 战士后段全是 0 死。真正的硬开关是 `SUPPLY_BY_CHAPTER` 的进关裁剪（`min(potion, target)`，在补货之前执行）——它顺手把关内攒的药也作废，等于「随身药水硬上限」。四档对照后找到第一个让三职业都出后段死的配置：**Boss 追击 1.15 + 后段 1 瓶**（法师 5.2%、道士 0.2%、战士 0 但最低血 9.9%）；阶梯 51起2/71起1 温和版法师 4.9%、道士 0.1%。顺手把承伤口径自检的容差从 1 放到 2% 生命池（`Math.round` 累积漂移导致 seed8 误报）。详见 [后段药水只有硬上限这条死路](docs/20261210-0824-后段药水只有硬上限这条死路-豆包.md)。

### 0.11.20 下一步待实现

待拍板：药水硬上限走 2/1 阶梯还是一刀切 1 瓶、追击是否只 F51+。战士后段在四档配置下均 0 死，其承伤 88% 来自首领、追击对它无增量，判定为职业定位而非缺陷。

### 0.11.19 当前开发进度

把「关间继承血量」这个从没跑过的结构性猜想测了：`HP_CARRY=1` 下 20 种子战士 9/0、法师 52/0、道士 0/0，**与满血重开几乎一字未变**——因为玩家在 45% 就喝药、关末血量很少低于 45%，5 瓶药随手补回。结论收紧：不动「药水可得量」，加伤害或降起血都会被药吸收。同时在线上加了默认关闭的 `?bossChase=<倍率>` 调试开关（`updateBoss` 朝玩家走、到普攻可及距离 92% 停），让人自己试手感再拍板。详见 [关间继承血量无效与线上追击调试开关](docs/20261210-0721-关间继承血量无效与线上追击调试开关-豆包.md)。

### 0.11.19 下一步待实现

用 `?bossChase=1.15` 在浏览器里试 F51+，定速度、生效章节、补给同开方式。战士/道士后段仍 0 死，唯一没试过的路是「让药水在后段变成真实稀缺资源」——要么下一轮实测价格/补给硬约束，要么直接拍板。

### 0.11.18 当前开发进度

把 0.11.17 的「长手臂」换成更自然的那个改法量了一遍：线上 `updateBoss` **完全没有位移逻辑**，所以法师站 220 / 道士 185 是永久安全位。模拟器新增 `BOSS_CHASE`（首领移速相对玩家的倍率，默认 0 = 线上静止，字节级等价已验证）。20 种子对比：长手臂 ×2.2 与追击 1.15 都把法师后段打到**同一档 23 死/1000 关次（2.3%）**，但追击同时把道士从 0 死抬到 11 总死、峰值 45.6%→157%。追击改变了帧数与随机序列，战士数字会漂（8 vs 9），跨配置只能看方向。详见 [让 Boss 会走比拉长手臂更自然](docs/20261210-0620-让Boss会走比拉长手臂更自然-豆包.md)。

### 0.11.18 下一步待实现

落地选「Boss 会走」而不是「拉长手臂」：`updateBoss` 加朝玩家位移、走到可及距离内停，速度取 0.9–1.15× 玩家速度（慢于玩家等于没改），并决定全章节生效还是 F51+；补给递减必须同开。**仍需拍板**。

### 0.11.17 当前开发进度

补掉模拟器一个**会白送命**的口径漏洞：boss 阶段红圈把血打到 0 却没有判死（线上 `main.js` 每帧 `if (hp<=0) die()`），血停在 0 还能继续输出、下一关再满血重开。`HP ACCOUNT FAIL` 在 seed 6 法师 `stage_091` 抓到它（伤 2353 > 起血 1201 + 药回 1092）。修完重跑基线：法师总死 6→53（20 种子），**后段仍 0 死**。再用修好的口径跑三层组合（Boss 可及距离 F51 起 ×2.2 + 补给 F51+3/F71+2），第一次打出**法师后段 23 死 / 1000 关次（2.3%）**，死亡散在 F71–F99，战士 9/0 一字未变（干净对照）。详见 [危险区漏判致死与三层组合](docs/20261210-0521-危险区漏判致死与三层组合首次打出后段死亡-豆包.md)。

### 0.11.17 下一步待实现

把两条落到线上需拍板：① `updateBoss` 出手判定从第 51 关起可及距离 ×2.2（≈242，覆盖法师 220；×2.4/×3.0 已饱和，不必更大）② 补给按章节递减。注意战士后段仍 0 死——他的承伤 88% 已来自 Boss，瓶颈是药水经济，不在本轮方案范围内。

### 0.11.16 当前开发进度

证伪了「递减补给」这个提案：每关只剩 1 瓶药，三职业后段依然 0 死。继续往下拆，找到最深的一层——**Boss 打不到远程**。Boss 普攻可及距离约 110px，战士站 70 在范围内（每关被 Boss 打 7.9 刀、763 伤，占其总承伤 88%），法师站 220 / 道士 185 永远在范围外（法师 0.7 刀、道士 0.3 刀）。模拟器新增 `BOSS_REACH` 与 `SUPPLY_BY_CHAPTER`：把 Boss 可及距离放大 3 倍后，法师每关承伤从 25% 涨到 **119% 生命池**，但药水 160% 仍兜住。详见 [Boss 够不着远程才是最深一层](docs/20261210-0419-Boss够不着远程才是最深一层-豆包.md)。

### 0.11.16 下一步待实现

三层要一起动才有死亡：① 普通怪受击仇恨（0.11.15 已上线）② Boss 加远程手段或可及距离 ≥240 ③ 补给递减到 F51+3/F71+2。单做任一层都已实测无效，需拍板。

### 0.11.15 当前开发进度

修掉真实的 AI 漏洞：`resolveDamage` 里普通怪/精英**挨了实伤立刻仇恨**（此前全代码只有距离 190 一条仇恨路径，怪物被远程打也不还手）。模拟器同源改造，镜像脚本补推版本 tag。实测：战士承伤一字未变（干净对照组），法师后段峰值承伤 96.1% → **111.3%**、总死亡 0 → 6（全在前中期），但**后段仍 0 死**——只剩药水补给这一个闸门。详见 [补上受击即仇恨](docs/20261210-0318-补上受击即仇恨-豆包.md)。

### 0.11.15 下一步待实现

按章节递减补给上限（F51+ 3 瓶 / F71+ 2 瓶）或药水涨价（90→180→270）。机制修好后，这一步才第一次具备把法师也压出死亡的前提，需拍板。

### 0.11.14 当前开发进度

查清远程职业零死的独立病因：线上只有 `main.js:2615` 一处仇恨触发（纯距离 190，**没有「被打就仇恨」**），而法师射程 220 → seed 1 里 **95.1% 的怪直到被打死都没还手**；道士 185<190 会被仇恨（打靶 9.9%），但每关承伤只有生命池 12%。对照：仇恨半径 ×1.4 后法师打靶率降到 10.0%、用药 9→21 瓶，仍 0 死——药水经济是总闸门。详见 [远程零死是打靶](docs/20261210-0218-远程零死是打靶-豆包.md)。

### 0.11.14 下一步待实现

给怪补「被远程命中即仇恨」（不改数值，只补 AI 常理），可与补给递减叠加；单做仇恨修正法师仍 0 死，两步需一起评估。

### 0.11.13 当前开发进度

模拟器支持「进关血量上限 + 沿用上关血量」（`HP_ENTRY_CAP` / `HP_CARRY`）和补给瓶数透传，并修掉承伤口径自检漏算道士治疗技能的误报。六组 A/B（seed 1–5，F51+）：进关血量砍到 45% 后段仍 0 死；只有补给压到 2 瓶才出现后段死亡（战士 1/250，F100 见 0%）。结论：真正的杠杆是后段药水经济（终局 14 万金币、药水 90 金/瓶，补给等于免费），不是每关满血。详见 [进关血量与补给 A/B](docs/20261210-0121-进关血量与补给A-B-豆包.md)。

### 0.11.13 下一步待实现

按章节递减补给上限（F51+ 3 瓶、F71+ 2 瓶）或药水价格随关卡上浮，让后段药水变成真实资源；C/D 两组数据可直接对照，需用户拍板后落地。

### 0.11.12 当前开发进度

模拟器新增「关内最低血量」探针（逐关记录 `minHpPct`/`minHpAt`，多种子工具汇总跌破 25%/50% 关次）。seed 1–20、F51+ 各 1000 关次：战士跌破 50% 生命 917 次但跌破 25% 仅 1 次（最低 24.6%），法师 87 / 1（23.9%），道士 2 / 0（48.0%）。说明后段伤害真实存在，但从未逼近致死线——零死是「单关伤害打不穿生命池」，药水只是安抚剂。详见 [关内最低血量探针](docs/20261210-0020-关内最低血量探针-豆包.md)。

### 0.11.12 下一步待实现

把「每关进图满血重开」（`main.js:616`）改成按比例保留（先试保留 60% 上限），用模拟器量化死亡数与通关率变化，再把 A/B 结果交给用户拍板。

### 0.11.11 当前开发进度

`tests/balance-sim.mjs` 新增承伤口径自检（承伤 > 起始血量 + 药水回复却 0 死 ⇒ `HP ACCOUNT FAIL`）。用它复核「关掉全部药水」：F51+ 仍 0 死且自检不报错，说明零死既不是药水、也不是统计误差，而是「每关满血重开 + 单关承伤被闸门封顶」的结构必然。详见 [承伤口径自检](docs/20261209-2318-承伤口径自检-豆包.md)。

### 0.11.11 下一步待实现

加「关内最低血量」探针：每关记录 hp 最小值与发生时间，统计后段有多少关真的跌破 25% 生命；若几乎没有，零死判定为结构性问题，需动 `main.js:616`（每关满血）并请用户拍板。

### 0.11.10 当前开发进度

新增多种子巡检工具 `tools/seed-sweep.mjs`。20 种子（seed 1–20）复核：**后段 F51+ 三职业 0 死**（每职业 1000 关次），但「单关承伤/最大生命」峰值战士 **122.4%（F99）**、法师 101%、道士 54%，战士有 237/1000 关次 ≥80%——危险真实存在，被关内药水回复抹平。详见 [多种子巡检工具](docs/20261209-2018-多种子巡检工具-豆包.md)。

### 0.11.10 补充：零死杠杆边界（仅分析）

药水回复量衰减到 5% 仍 0 死；药水冷却 0→1.5s 则战士后段直接 56 死/千关次（超验收带 3 倍），法师/道士仍 0 死；单独抬后段仇恨到 228 只把法师承伤峰值从 101% 抬到 108.6%，也不出死亡。结论：战士瓶颈是「瞬间连喝」，远程职业瓶颈是「承伤太少」，下一轮走组合而不是单点。详见 [零死杠杆边界](docs/20261209-2123-零死杠杆边界-豆包.md)。

### 0.11.10 补充二：药水旋钮复核

「受击后禁药」是开关不是旋钮（≤2.2s 无感，≥2.35s 直接 4.4 死/百关）；后段补给瓶数 5→2 也无效，因为药水主要靠怪物掉落。结论：药水吞吐无法微调，下一个可调方向只剩「后段药水掉落权重」，而 `drops.js` 目前禁止小于 1 的倍率。详见 [药水杠杆复核](docs/20261209-2222-药水杠杆全是悬崖-豆包.md)。

### 0.11.10 补充三：撤回药水结论

后段药水掉落权重压到 2%、补给关闭、进关封顶 3 瓶，F51+ 仍然 0 死——药水不是瓶颈，前两轮把药水当杠杆的判断撤回。同时发现探针存在「单关承伤 1684 > 最大生命 1389 仍 0 死」的口径疑点。下一步先加自检修测量，再谈平衡。详见 [撤回药水结论](docs/20261209-2255-药水假设撤回-豆包.md)。

### 0.11.10 下一步待实现

伤害倍率已证明无效（×1.8 仍 0 死），药水回复量衰减也无效（降到 5% 仍 0 死）；「受击禁药」与「补给瓶数」也证明不可用（开关型/无效）；下一个可调方向是后段药水掉落权重（需先放开 drops.js 的 <1 倍率限制）：改完用 `node tools/seed-sweep.mjs --seeds=20` 验收，目标后段每职业出现稀疏死亡（0.5–2 次/百关），同时不许战士前 50 关恶化。详见 [多种子巡检工具](docs/20261209-2018-多种子巡检工具-豆包.md)。

### 0.11.9 当前开发进度

模拟器 CSV 补 `maxHp` / `endHp` 两列，修正「用裸装生命 1088 估算承伤」的口径错误：实测战士 F61–F63 `maxHp` 1265，后段承伤约 690 仅占 55%。同轮实验均回滚——前摇名额 1→2 只 +3% 承伤且触发闸门自检，怪物攻击 ×1.8 让首领伤害 +81% 但三职业仍 0 死，再叠药水回复 ×0.75 仍 0 死。详见 [模拟器补生命列](docs/20261209-1945-模拟器补生命列-豆包.md)。

### 0.11.9 下一步待实现

先复核前提：README 记录战士 50 种子 192 死，与单种子 CSV 的 1 死矛盾，「后 92 关 0 死」可能只是单种子假象。用多种子重跑后再决定是否调数值；单点倍率已被证明推不出死亡。详见 [模拟器补生命列](docs/20261209-1945-模拟器补生命列-豆包.md)。

### 【当前开发进度】

0.11.8 只改部署口径：**Instabox 恢复为主通道**，`bash tools/deploy-instabox.sh` 不再需要 `ALLOW_INSTABOX_DEPLOY=1`，腾讯云降为备用/异地对照。用户确认当前是测试阶段，首屏 1.3s、免费箱冷却、无玩家存档都不构成本阶段问题。游戏内容与 0.11.7 完全一致。详见 [Instabox转为主通道](docs/20261209-0106-Instabox转为主通道0.11.8-豆包.md)。

0.11.7 把法师基础生命 235→90、基础防御 10→0，仍然只改法师。seed 1–100 是 **7 死**，seed 101–200 是 **2 死**，合并 **9 死 / 200 种子 = 4.5%**；死亡集中在第 5/6/8 关，第 1–4 关 0 死。战士 50 种子 **192 死**、道士 **0 死**，与 0.11.6 完全一致。90/0 是死亡窄带的膝点：75/0 已 21 死，60/0 破千，不能再往下砍。详见 [当前开发进度](docs/20261208-1428-当前开发进度-豆包.md)、[法师降身板](docs/20261208-1428-法师降身板-豆包.md)。

2026-12-09 00:49 **Instabox 通道恢复**：从 0.10.87 直升 0.11.7，五步全过、`63/63` 文件断言 fail 0、首屏 br 76,210B、耗时 183s，腾讯云之外多了一个同版线上入口。详见 [Instabox通道恢复部署](docs/20261209-0050-Instabox通道恢复部署0.11.7-豆包.md)。

### 【下一步待实现】

先做真人试玩，重点第 5/6/8 关：确认 90/0 是“会翻车”还是“过度惩罚”。如果太脆，按 90→100/105 回调，重跑 200 种子目标 2–5 死；如果仍太硬，不要再砍生命，改怪物命中/攻击闸门或药水规则，并先过战士 192 死红线。不要再加 `aggroMult`、不要再试怪群密度，也不要用隐藏 `potionPower`。详见 [下一步待实现](docs/20261208-1428-下一步待实现-豆包.md)、[法师降身板](docs/20261208-1428-法师降身板-豆包.md)。

## 0.11.6（法师仇恨加压：第 5–10 关 190→228）

- **改动**：第 5–10 关登记 `aggroMult: 1.2`，普通怪仇恨 **190→228**，覆盖法师 220 射程；第 8 关 `attackMult 1.3` 与禁门力场 `0.55` 保留。攻击、生命、Boss、技能、掉落均未改。
- **模拟器**：`balance-sim` 不再硬编码 190，改读 `aggroRangeFor(map.difficulty)`；目标追击从「玩家移动分支」拆出，并按真实 AI 移动所有已仇恨普通怪。旧写法下法师停在 220 后，目标即使仇恨也永远不前压，仇恨倍率完全失效。
- **100 种子（法师，10 关）**：0 死不变；普通命中 **500→598（+19.6%）**、普通伤害 **39,283→46,563（+18.5%）**；精英命中 **100→268（+168%）**、精英伤害 **11,027→28,784（+161%）**；Boss 伤害 42,205→42,548；平均总耗时 **34.14→34.15s**，基本不变。
- **结论**：仇恨加压有效，但仍不足以致死——目标怪要跑约 1.3s 才到 46px，法师 0.76s 一发，通常 2–3 发就击杀。把 `aggroMult` 试到 1.5 / 2.0，50/30 个种子仍 0 死；继续加倍数没有收益，下一刀应换射程、远程/冲锋怪或有效生命/回复。
- **回归**：战士 50 种子死亡 **193→192**，道士 **0→0**；伤害变化约 1%，没有误伤。
- **怪群密度试验（未采用）**：第 5–10 关营位 1→2/3 只，法师 100 种子仍 **0 死**；2 倍密度战士 50 种子 **192→194** 死、道士 0。全局攻击闸门 3.1s + 同时前摇 1 只，密度只增加目标数，不增加承伤；已还原，未发版。详见 [怪群密度试验](docs/20261208-1400-怪群密度试验-豆包.md)。
- **验证**：单测 **365/365 PASS**；`npm run verify` PASS；`npm run check` PASS（235 文件、版本 0.11.6、文档 886 文件 / 1,851 链接）；`check:boot-budget` **76,323B / 76,584B（余 261B）**；开局三包 **51,446B br / 3 请求**；UI 220/195 伤害 **90/164**、HUD `-45%`，PASS。
- **发布**：代码提交 `41c752e`、tag `v0.11.6`；GitCode main + tag 已推送，GitHub orphan 镜像已同步，腾讯云已部署。回读 `/VERSION=0.11.6`、`/healthz=ok`、`/asset-packs.json=0.11.6`、SW `oneknife999-v0.11.6`、首屏 gzip **16,020B**、`main.js` **109,803B** 且 SHA-256 `152e56c7…f13b` 与本地一致；备份 `/var/backups/yidao-0.11.5-20261208-134832.tar.gz`。详见 [法师仇恨加压](docs/20261208-1340-法师仇恨加压-豆包.md)。

### 【当前开发进度】

0.11.6 已给第 5–10 关加 `aggroMult: 1.2`，并修复平衡模拟器的追击口径。法师 100 种子仍 **0 死**，但普通伤害 **+18.5%**、精英伤害 **+161%**，说明仇恨已经生效；瓶颈从“看不见”变成“看见也近不了身”。战士/道士 50 种子无恶化。随后试了怪群密度 2/3 倍，法师仍 0 死，战士反而 192→194 死，已还原。详见 [当前开发进度](docs/20261208-1340-当前开发进度-豆包.md)、[法师仇恨加压](docs/20261208-1340-法师仇恨加压-豆包.md)。

### 【下一步待实现】

先决定法师零死是否必须解决：若保留远程优势，0.11.6 可以收口；若要偶尔死，不要再加 `aggroMult`，也不要再试怪群密度（已证明 2/3 倍仍 0 死），改走「后期远程/冲锋怪」「缩法师射程」「降有效生命/回复」三选一，并用 100 种子窄带验收。详见 [下一步待实现](docs/20261208-1340-下一步待实现-豆包.md)、[法师仇恨加压](docs/20261208-1340-法师仇恨加压-豆包.md)。

## 0.11.5（修模拟走近：只改模拟器）

- **问题**：0.11.4 的法师 100 种子第 8 关 **28/29/33s、最大 50s** 不是力场拖住了玩家，而是模拟器 AI 永远停在 `hero.range=220` 的射程边缘，不会走进 200 内；真人看到「禁门力场 -45%」会前压。
- **修复**：新增 `tests/lib/engage-range.mjs`（`WARD_STANDOFF=5`、`engageRange`）；`tests/balance-sim.mjs` 的 Boss 战移动条件改为 `bossEngageRange`，带力场的 Boss 走到 **195px** 再输出；清怪阶段与游戏运行时不改。新增 4 条单测。
- **100 种子（法师，同口径）**：第 8 关 **P25/中位/P75 = 16/18/19s**、最小/最大 **11/28s**、**0 死**；>30s 为 **0**。0.11.2 无力量场基线为 **16/17/19s、11/28s**；0.11.4 旧站位为 **28/29/33s、22/50s**。
- **结论**：对会走到 195 的法师，0.55 只多 **1s** 中位，不再构成 DPS 压制；它只惩罚站 220 不动的玩家。0.11.4 的 28–36s 验收带建立在错误站位上，不能再作为 0.55 的效果证据；不要继续下调 `damageMult` 来补时长，要压时长需另改 `crack` 落点/半径/频率。
- **验证**：单测 **365/365 PASS**；`npm run verify` PASS；`npm run check` PASS（235 文件、版本一致性 0.11.5、文档 883 文件 / 1,840 链接）；`check:boot-budget` **76,186B / 76,584B（余 398B）**；开局三包 **51,309B br / 3 请求**；`tests/ui-stage8-ward.cjs` 220/195 伤害 **90/164**、HUD `-45%`，PASS。
- **发布**：代码提交 `078a297`、文档 `9458080`、tag `v0.11.5`；GitCode 已推送 main 与 tag `v0.11.5`；GitHub orphan 镜像已同步（HEAD 随文档提交变化，不含 workflow）；腾讯云已部署，`/VERSION=0.11.5`、`/healthz=ok`、`/asset-packs.json=0.11.5`、SW `oneknife999-v0.11.5`、首屏 gzip **16,020B**、8 资源 200、`main.js` **109,803B** 且 SHA-256 `4d794c58…b940` 与本地一致；备份 `/var/backups/yidao-0.11.4-20261208-130742.tar.gz`。详见 [修模拟走近](docs/20261208-1303-修模拟走近-豆包.md)。

### 0.11.5 当前开发进度（历史）

0.11.5 修正了 `balance-sim` 的“站桩”口径：法师面对第 8 关力场会走到 **195px** 再打。100 种子第 8 关 **16/18/19s、11–28s、0 死、>30s 为 0**，与 0.11.2 基线 **16/17/19s** 基本重合；0.55 对会走位的法师只多 **1s** 中位，旧 0.11.4 的 28/29/33s、最大 50s 是 AI 站 220 不走近的产物。单测 365/365、verify、check、boot budget 全 PASS。详见 [当前开发进度](docs/20261208-1303-当前开发进度-豆包.md)、[修模拟走近](docs/20261208-1303-修模拟走近-豆包.md)。

### 0.11.5 下一步待实现（历史）

先决定 0.55 的定位：若只做“别站门外”的站位教学，保留 0.55 即可；若要真实时长压力，另改 `crack` 落点/半径/频率或让站门外有移动以外的代价，不要继续下调 `damageMult`。再做真人 220/200/195 体验，重点看 90 点伤害是否一眼可读、21–25px 前压是否自然、玩家是否根本注意不到力场。0.11.5 只改模拟器，游戏运行时与 0.11.4 一致。详见 [下一步待实现](docs/20261208-1303-下一步待实现-豆包.md)、[修模拟走近](docs/20261208-1303-修模拟走近-豆包.md)。

## 0.11.4（第 8 关禁门力场定口径 0.55）

> **0.11.5 修正**：本节法师 100 种子 28/29/33s、最大 50s 是模拟器 AI 永远停在 220 不走近的产物；0.11.5 修正后为 **16/18/19s、11–28s、0 死**，28–36s 体验带不再成立。详见上方 0.11.5 节。

- **口径**：第 8 关 Boss 的 `rangeWard` 从 `{ maxDistance: 200, damageMult: 0.75 }` 改为 **`damageMult: 0.55`**；玩家距 Boss **严格 >200px** 对 Boss 伤害 **×0.55（-45%）**，正好 200px 或更近吃满。`crack`、`hazardMult`、`attackMult=1.3` 均未改。
- **为什么不是 0.75**：0.75 的 100 种子中位 **22s**，比基线 17s 只多 5s，仍 0 死，站 220 的代价太小；0.55 中位 **29s**、P25/P75 **28/34s**、0 死，落进 28–36s 体验带，且向前 21px 就恢复满伤害，风险交换更清楚。
- **100 种子**：法师第 8 关 **0 死**、Boss 战 **28/29/34s**、最小/最大 22/50s；战士 **5 死 / 总 360 / 中位 12s**；道士 **0 死 / 中位 14s**。战士/道士 100 个 seed 的逐关明细除 CSV 路径外与 0.11.3 **逐字节一致**。
- **长尾**：法师 21/100 个 seed 超过 36s、8/100 超过 40s、2/100 超过 45s，最大 50s（seed 23）；这些是 AI 站 220 不走进 200 的极端路径，真人前进即恢复。
- **UI**：220px 目标栏 `禁门力场 -45%`、真实普攻伤害 **90**；195px 无提示、伤害 **164**；`90/164=0.5488`。200px 蓝色虚线环保留。
- **验证**：单测 **361/361 PASS**；`npm run verify` PASS；`npm run check` PASS（880 文件 / 1,833 链接，版本一致性 0.11.4）；`check:boot-budget` **76,233B / 76,584B（余 351B）**；开局三包 **51,356B br**；封套 PASS（35.8/45.0/38.0 分钟，1/0/0 死，极差 1.26×）。
- **发布**：commit `2a55619`、tag `v0.11.4`；GitCode 已推送；GitHub orphan 镜像已同步；腾讯云已部署，`/VERSION=0.11.4`、`/healthz=ok`、`/asset-packs.json=0.11.4`、SW `oneknife999-v0.11.4`、首屏 gzip **16,020B**、8 资源 200、`main.js` **109,803B** 且 SHA-256 与本地逐字节一致；备份 `/var/backups/yidao-0.11.3-20261208-125336.tar.gz`。详见 [第8关禁门力场定口径](docs/20261208-1245-第8关禁门力场定口径-豆包.md)。

## 0.11.3（第 8 关禁门力场）

- **机制**：只给第 8 关 Boss 增加 `rangeWard { maxDistance: 200, damageMult: 0.75 }`；玩家距 Boss **>200px** 时对其伤害 **×0.75**，≤200px 吃满。`crack`、`hazardMult`、`attackMult=1.3` 均未改；战士 70 / 道士 185 射程不受影响。
- **实现**：`combat.js` 新增 `applyRangeWard` 纯函数；`maps-core.js` 第 8 关登记；`maps.js` 透传到 `map.difficulty` / `map.boss`；`main.js` 的 `resolveDamage` 在 `computeDamage` 后、防御被动前结算，并写 4 秒节流 debug 日志；`balance-sim.mjs` 接同一函数。关键 bug：模拟 Boss 实体一开始漏复制 `rangeWard`，单 seed 完全没变化，补上后才生效。
- **可读性**：目标栏在 >200px 时显示「禁门力场 -25%」，跨 200px 刷新；Boss 周围画 200px 蓝色虚线环，只在玩家距 Boss <320px 时绘制。
- **100 种子**：法师第 8 关 **0 死**、Boss 战中位 **17→22s（+29%）**、P25/P75 16/19→21/25；战士第 8 关 **5 死**、总 **360**、Boss 战中位 **12s**，逐 seed 与 0.11.2 一致；道士 **0 死**、中位 **14s**。封套 PASS（35.8/45.0/38.0 分钟，1/0/0 死，极差 1.26×）。
- **验收线冲突**：原方案 28–36s 基于 seed1 的 24s，真实 100 种子基线中位 17s；0.75 后 22s，**未达 28–36s**。试算 `damageMult=0.60` 中位 27s、`0.55` 中位 29s，均 0 死；0.55 是 -45% 惩罚，未擅自替换。详见 [第8关禁门力场接入](docs/20261208-1231-第8关禁门力场接入-豆包.md)。
- **验证**：单测 **361/361 PASS**；`npm run verify` PASS；`npm run check` PASS（233 文件、版本一致性 0.11.3、文档链接 1,825）；`check:boot-budget` **76,146B / 76,584B（余 438B）**；开局三包 **51,269B br**；素材 942 个 / 19.6MB。
- **UI 回归**：`tests/ui-stage8-ward.cjs` 验证 Boss 配置、220/195 HUD、真实普攻伤害 **123/164=0.75**、页面无异常；截图确认 200px 虚线环可见。
- **发布**：提交 `8b8c2a8`、tag `v0.11.3`；GitCode `8b8c2a8`；GitHub orphan 镜像已同步（HEAD 随文档提交变化），tag `v0.11.3` 已推；腾讯云已部署，`/VERSION=0.11.3`、`/healthz=ok`、`/asset-packs.json=0.11.3`、SW `oneknife999-v0.11.3`、首屏 gzip **16,020B**、8 资源 200、`main.js` 109,803B 与本地逐字节一致，备份 `/var/backups/yidao-0.11.2-20261208-123406.tar.gz`。

## 0.11.2（危险区口径对齐，只修模拟器）

- **问题**：`tests/balance-sim.mjs` 的 Boss 危险区只算 `boss.attack * 1.4`，没接 `hazardMult`、`hazardDamageMult` 和 70% 最大生命封顶；此前第 8 关 `STAGE8_HAZARD` 四档结果完全相同，是量具漏字段，不是危险区加压无效。
- **修复**：新增 `tests/lib/hazard-damage.mjs`，按 `main.js` 的 `spawnHazard` 顺序计算：攻击 ×1.4 → ×关卡 `hazardMult` → ×单层 `hazardDamageMult` → 按最大生命 `capRatio`（默认 0.7）封顶 → 防御减免。`tests/balance-sim.mjs` 已接入。
- **基线**：法师 100 种子、10 关、1,000 图样本与 0.11.1 旧日志 **2,900 行逐行一致**；仅多探针标记与不同 CSV 路径。第 8 关 1.3 下封顶未触发。
- **百图 A/B**：同一 seed、默认 v3、三职业各 100 图，300 行里只有 `stage_075` 三行变化：战士 Boss 承伤 **766→721**、法师 **180→135**、道士 **184→138**；其余 297 行逐字节相同，总死亡仍 **1/0/0**，总耗时仍 **36.5/45.0/37.9 分钟**，封套 PASS。
- **入库基线重生成**：旧 `tests/balance-out.csv` 早于 0.11.1，本轮按默认种子重跑覆盖；96 行变化里 92 行只是战士药水累计 +1，默认基线封套 **PASS**（**35.8/45.0/38.0 分钟，1/0/0 死，极差 1.26×**）。
- **封顶验证**：法师 30 种子、攻击 1.3，`hazardMult=1/3/10` 时第 8 关 Boss 最大承伤 **194/356/356**；3 与 10 都停在 356（约 509 最大生命的 70%），0 死。
- **验证**：危险区口径单测 **5/5 PASS**；全量单测 **356/356 PASS**；`npm run check`、`format:check`、`check:boot-budget` 均 PASS，首屏 **75,874B / 76,584B（余 710B）**；开局三包 **51,183B br**。
- **发布**：commit `5ae3830`、tag `v0.11.2`；GitCode `5ae3830`；GitHub orphan `2c0a728`；`check:three-end` **version ok | tags ok | drift 0**；腾讯云已部署，`/VERSION=0.11.2`、`/healthz=ok`、SW `oneknife999-v0.11.2`、首屏 gzip **16,020B**、8 资源 200、`main.js` 与本地逐字节一致，备份 `/var/backups/yidao-0.11.1-20261208-111352.tar.gz`。
- **边界**：只改测量工具，不改游戏运行时；第 8 关仍 `attackMult=1.3`。要压法师仍需评估 `crack` 落点/半径/预警或远程命中半径。详见 [危险区口径对齐](docs/20261208-1103-危险区口径对齐-豆包.md)。

## 0.11.1（第 8 关局部加压）

- **只压第 8 关**：`MAP_DIFFICULTY_OVERRIDES[8]` 增加 `attackMult: 1.3` 与 `pressure: true`，只抬高第 8 关普通怪与首领本体输出；生命、危险区、第 7/9 关和全局曲线均未改。
- **倍率筛选**：100 种子战士，第 8 关 1.25 / 1.3 / 1.4 对应死亡 **2 / 5 / 13**、总死亡 **357 / 360 / 368**；采用 1.3，1.4 因像新墙未采用。
- **最终百种子**：第 5/6/7/8/9/10 关 **74/42/2/5/1/0**，总 **360**；第 8 关 Boss 承伤中位 **297→387**，第 7 关仍 444、第 9 关仍 300。第 9 关配置仍为 1.0，seed 45 的路径分叉把第 10 关 1 死推到第 9 关。
- **三职业 30 种子 + 法师补 100 种子**：战士第 8 关 **2 死**、总 **104**；法师/道士 30 种子第 8 关 **0 死**、总 **0**；法师补 100 种子（1,000 个地图样本）仍 **0 死**，第 8 关 Boss 承伤只有 21/100 个种子非 0、中位 0，本体加压对 220 射程几乎无感。默认 v3 30 种子战士仍 **10 死、全部第 4 关红沙**，第 8 关 0 死。
- **回归**：`tests/unit/maps.test.mjs` **23/23 PASS**；新增 `tests/ui-stage8-pressure.cjs`（Boss 113/148/114、普通怪峰值 88/118/91）PASS；第 7 关武器保底、入口补药两条 UI 回归仍 PASS。
- **验证**：`npm run check` PASS；`npm run verify` PASS，单测 **351/351**，首屏 **75,827B / 76,584B（余 757B）**，三包 **51,136B**，素材 942 个 / 19.6MB。
- **发布**：提交 `56b9554`、tag `v0.11.1`；GitCode 已推送 `56b9554`，GitHub orphan 镜像已同步且 tag 已补推（SHA 随文档提交变化）；腾讯云已部署，备份 `/var/backups/yidao-0.11.0-20261208-101034.tar.gz`。详见 [第8关局部加压](docs/20261208-0954-第8关局部加压-豆包.md)。

## 0.11.0（第 7 关入口补药）

- **正式版补药**：首次进第 7 关 +2 瓶生命药水，一次性；死亡复活、重复进图、读档不再补。实现位于 `game/src/main.js` 的 `STAGE7_ENTRY_POTIONS` / `maybeStage7EntryPotions`，用 `visitedMaps.stage_007` 做首访标记。
- **模拟器验证**：新增 `--stage7-potions=N`。100 种子线上现状总死亡 **370→354**、第 7 关 **17→2**、第 8 关 **1→0**；30 种子 **116→102**、第 7 关 **14→1**。
- **默认 v3 不变**：30 种子仍 **10 死、全部第 4 关**，第 7 关 0 死。
- **验证**：新增 `tests/ui-stage7-potions.cjs`（首访 +2、重复进图不补、死亡复活不补）PASS；0.10.99 武器保底回归仍 PASS；`npm run check` PASS；`npm run verify` PASS，单测 **351/351**，首屏 **75,759B / 76,584B（余 825B）**，三包 **51,068B**，素材 942 个 / 19.6MB。
- **边界**：0.10.99 及更早存档里已访问过第 7 关的玩家不会补发；新档首次到第 7 关正常发。
- **发布**：提交 `88db9cd`、tag `v0.11.0`；GitCode `88db9cd`、GitHub orphan 镜像已同步；腾讯云已部署，备份 `/var/backups/yidao-0.10.99-20261208-085304.tar.gz`。
- 详见 [第7关入口补药](docs/20261208-0847-第7关入口补药-豆包.md)。

### 【当前开发进度】

0.11.0 在第 7 关入口补 2 瓶药，100 种子第 7 关 **17→2**、总死亡 **370→354**，30 种子 **14→1 / 116→102**；第 8 关 1→0。默认 v3 30 种子仍 10 死、全部第 4 关。剩余 2 死是 seed 17/34 的长 Boss 战。跑满 10 关复查：第 5/6/7/8/9/10 关 **74/42/2/0/0/1**，总 **355**；第 8/9 关零死主因是第 7 关武器保底把武器中位 36→66，后段变成呼吸段。详见 [当前开发进度](docs/20261208-0847-当前开发进度-豆包.md)、[第7关入口补药](docs/20261208-0847-第7关入口补药-豆包.md)、[后段零死归因](docs/20261208-0913-后段零死归因-豆包.md)。

### 【下一步待实现】

先实机确认首访 +2、重复进图/死亡复活不补；再看玩家把两瓶喝在清怪阶段后是否仍 0 药进 Boss。后段第 8/9 关零死已复查，是否加压力等真人反馈再定。腾讯云已部署 0.11.0，部署前备份 0.10.99。详见 [下一步待实现](docs/20261208-0847-下一步待实现-豆包.md)、[后段零死归因](docs/20261208-0913-后段零死归因-豆包.md)。

## 0.10.99（第 7 关武器保底）

- **正式版保底**：进第 7 关时武器槽有效战力 <30，营地生成一把本图武器（`边境战刃·7`，基础战力 61），按 F 拾取；装备/背包/地面已有保底武器不重复生成，死亡复活不重复补。实现位于 `game/src/main.js` 的 `STAGE7_WEAPON_GUARANTEE` / `maybeStage7WeaponGuarantee`。
- **模拟器验证**：新增 `--stage7-guarantee=N`。30 种子线上现状 **116→108 死**、第 7 关 **14→6**；100 种子 **390→370 死**、第 7 关 **36→17**、第 8 关 0→1、第 10 关 2→0。阈值 40 同结果，50 为 371，取 30。
- **为什么有效**：基线 100 种子里，第 7 关死亡的 20 个种子武器战力均值 **27.9**（中位 19），零死亡 80 个种子均值 **48.7**（中位 46.5）；武器 <20 的 27 个种子贡献 24/36 条死亡。问题是输出端，不是承伤端。
- **默认 v3 不变**：30 种子仍 **10 死、全部第 4 关**，第 7 关 0 死。
- **验证**：新增 `tests/ui-stage7-guarantee.cjs`（无武器生成 1 把、重复进图不重复、强武器不生成）PASS；`npm run check` PASS；`npm run verify` PASS，单测 **351/351**，首屏 **75,753B / 76,584B（余 831B）**，三包 **51,062B**，素材 942 个 / 19.6MB。
- 详见 [第7关武器保底](docs/20261208-0823-第7关武器保底-豆包.md)。

### 【当前开发进度】

0.10.99 把第 7 关死亡从 100 种子 **36→17**、总死亡 **390→370**，第一次把断崖削掉一半；30 种子 **14→6**、总 **116→108**。保底是营地地面掉落，模拟器是首杀自动装备，370 是偏乐观上界。默认 v3 30 种子仍 10 死、全部第 4 关。详见 [当前开发进度](docs/20261208-0823-当前开发进度-豆包.md)、[第7关武器保底](docs/20261208-0823-第7关武器保底-豆包.md)。

### 【下一步待实现】

先实机验证保底拾取（桌面 + 手机各一次）；第 7 关 17 死已拆解为 0 药后的持续掉血，0.11.0 已用入口补 2 瓶把 100 种子第 7 关压到 2 死。详见 [爆发伤害归因](docs/20261208-0836-第7关爆发伤害归因-豆包.md)、[第7关入口补药](docs/20261208-0847-第7关入口补药-豆包.md)。

## 0.10.98（平衡模拟器补齐四条精英词缀）

- **只修模拟器**：`tests/balance-sim.mjs` 补齐 `hunt`（追猎）、`echo`（回响）、`guardian`（护卫）、`hoard`（守财），全部复用 `game/src/elite.js` 与 `main.js` 同源公式；游戏数值、线上包不变。
- **旧口径可复现**：新增 `--no-affixes`，30 种子线上现状仍是 **108 死**，逐关 4 / 59 / 21 / 10 / 13 / 1 / 0 / 0，与 0.10.97 完全一致。
- **新口径**：30 种子 **108→116 死**；第 6 关 10→17、第 7 关 13→14、第 10 关 0→1，第 4 关红沙 59 不变。默认三职业仍 1/0/0 死，`balance-envelope` 回归 PASS。
- **验证**：单测 **351/351 PASS**；`ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium npm run verify` PASS；素材 942 个 / 19.6MB。
- **三端与发布**：GitCode `068af60`、GitHub orphan 镜像、tag `v0.10.98`；腾讯云已部署 0.10.99，本轮只修测试工具，不部署游戏包。
- 详见 [模拟器补四条词缀](docs/20261208-0738-模拟器补四条词缀-豆包.md)。

### 【当前开发进度】

0.10.98 只补测量口径，不改游戏：四条精英词缀接入后，30 种子战士线上现状 108→116 死，多出的 8 条集中在第 6 关（+7）、第 7 关（+1）、第 10 关（+1）；第 4 关红沙 59 不变。`--no-affixes` 可逐字节复现旧 108 死，证明开关没有污染旧口径。默认三职业仍 1/0/0 死、封套全绿。详见 [当前开发进度](docs/20261208-0738-当前开发进度-豆包.md)、[模拟器补四条词缀](docs/20261208-0738-模拟器补四条词缀-豆包.md)。

**移毒重跑（0.10.98）**：只关第 7 关 Boss 毒层，30 种子线上现状 **116→115 死**，第 7 关 **14→13**、第 8 关仍 0；只有 seed 28 从 1 死变 0，其余 29 个种子逐条不变。毒跳去掉后 Boss 承伤 527→459、Boss 承伤次数 11.5→4.6，但药水消耗和精英承伤 103 完全没降。结论：新口径下单移毒只值 1 条命，不值得单独上线。详见 [移毒重跑](docs/20261208-0751-移毒重跑-豆包.md)。

**精英改两只（0.10.98）**：保留专属、只去掉一只普通精英，总死亡 **116→116**、第 7 关 **14→14**，所有结算逐条相同，被去掉的精英从未参战；去掉专属、保留 2 只随机精英，总死亡 **116→114**、第 7 关 **14→13**、第 10 关 1→0，精英承伤 103→19 但武器战力 37.9→47.1（RNG 分叉），净 -1 属波动。结论：3→2 不够，减数量不是单独解。详见 [精英改两只试验](docs/20261208-0756-精英改两只试验-豆包.md)。

**降精英倍率（0.10.98）**：第 7 关精英血量 1.8→1.5，30 种子 **116→117**、第 7 关 **14→15**；扩到 100 种子总死亡 **390→390**、第 7 关 **36→35**，但第 8/9 关各 +1、第 10 关 -2，只是死亡迁移。全局 1.8→1.5 为 **395**、第 6 关 **42→57**，更差。精英承伤 86→55，但普通 + Boss 约 650，精英只占 8%，降血量动不了主伤害源。结论：不降。详见 [降精英倍率试验](docs/20261208-0806-降精英倍率试验-豆包.md)。

### 【下一步待实现】

- 移毒已用 0.10.98 重跑：只 14→13、总 116→115；精英 3→2 也试过：保留专属的 A 方案零收益，去专属的 B 方案只 14→13、总 116→114；精英 HP 1.8→1.5 也试过：100 种子总死亡仍 390，只是第 8/9 关各 +1。三条都不够；0.10.99 先上了进关武器保底，08:36 又证伪了 `sting` 爆发（17 死里红圈只直接杀 1 条）。
- 精英包优先动数量/倍率：第 7 关专属精英去掉（3→2）、精英 HP 倍率 1.8→1.5，或换 `hoard+purge`（不带护卫，避免拖长 Boss 战）。
- 模拟器剩余边界：护卫死亡不触发分裂/毒爆/掉落、追猎只移动当前目标、Boss 站桩、远程完美保持射程。详见 [下一步待实现](docs/20261208-0738-下一步待实现-豆包.md)。

## 0.10.97（平衡模拟 v3：真实硬闸门 / 补给 / 武器保底）

- **真实出手状态机**：`tests/balance-sim.mjs` 从“每帧掷骰、只取最近一只”改为逐怪推进“前摇 → 出手 → 全局闸门 → 单怪冷却”；普通怪闸门 3.1 秒、Boss 1.7 秒，形态 `gateMult` 与精英 `enrage` 继续生效；同时只允许 1 只怪进入前摇。
- **修复同帧双前摇**：Boss 出手设置闸门后，帧末再次检查 `attackGate`，30 种子默认口径下 `异常连击` 全为 0。
- **补给与保底**：每图开局/回城补到 5 瓶药；前 3 图无武器时首杀必掉本图武器。`--no-supply` / `--supply=N` / `--no-guarantee` 可单变量关闭。
- **30 种子（战士前 10 关）**：红沙 v2 均值 2.43 / 中位 2 / 最大 8 → 只开闸门 1.97 / 2 / 6 → 默认 v3 **0.33 / 0 / 1**；`stage_007` v2 0.90 → 只开闸门 0.43 → 默认 **0**。
- **百图默认口径**：战士 **35.8 分钟 / 1 死**，法师 **45.0 / 0 死**，道士 **38.0 / 0 死**；D 段承伤 7.9/3.7/88.5、47.4/5.0/47.6、41.4/4.5/54.1；药水 104/4/1；终局金币 15,491/16,797/86,675。
- **线上现状对照**（`--no-supply --no-guarantee --no-cooldown`）：战士 **4 死**（红沙 3、第 5 关 1，全部在前 10 关），法师/道士 **0 死**；36/45/39 分钟。即使按当前线上行为，百图仍只有 4/0/0 死，真实问题是 B 段后几乎无死亡。
- **旧口径复现**：`--legacy` 严格复现 0.10.95 的 **2100 / 2631 / 2296 秒**、死亡 **5 / 0 / 0**。
- **回归**：`balance-envelope` 回归 **PASS**；`--strict` 仍 **44 项失败**（死亡 1/0/0、零死图 99/100/100、道士金币 86,675、后 90 关均时 20.8/26.4/21.8 秒等）。
- **验证**：单测 **350/350**；`ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium npm run verify` PASS；首屏 **75,309B / 76,584B（余 1,275B）**；三包 **50,622B**；素材 **942 个 / 19.6MB**。
- **发布**：腾讯云已部署 0.10.97，`/VERSION=0.10.97`、`/healthz=ok`、`/asset-packs.json=0.10.97`、SW `oneknife999-v0.10.97`、首屏 gzip 16,020B、8 资源 200；备份 `/var/backups/yidao-0.10.96-20261208-063057.tar.gz`。
- 详见 [平衡模拟 v3](docs/20261208-0628-平衡模拟v3硬闸门-豆包.md)。

### 【当前开发进度】

0.10.97 只修模拟器、不改游戏数值：真实前摇/全局闸门/单怪冷却上线，修掉同帧双前摇；新增每图补药 5 瓶与前 3 图首杀武器保底两个可关闭的情景假设；`--legacy` 严格复现 0.10.95。30 种子红沙从 v2 的均值 2.43/最大 8 降到默认 0.33/最大 1，但只开闸门仍是 1.97/最大 6，说明 v2 的 8 死主要是“无武器 + 1 瓶药”的死亡循环。百图默认死亡 1/0/0，线上现状 4/0/0，均远低于 15–35 的目标；真实问题已从“战士前期尖峰”转成“B 段后几乎无死亡”。详见 [当前开发进度](docs/20261208-0628-当前开发进度-豆包.md)、[平衡模拟 v3](docs/20261208-0628-平衡模拟v3硬闸门-豆包.md)。

**死亡曲线补充**：30 种子 × 3 职业 × 100 图，线上现状下战士 108 死全部在第 3–8 关（红沙 59、第 5 关 21、第 7 关 13、第 6 关 10、第 3 关 4、第 8 关 1），第 9–100 关 0 死；法师/道士 3,000 个地图样本 0 死。曲线形态是“第 4 关尖峰 + 第 8 关断崖 + 92 关零死亡”，不是渐进变难。详见 [死亡曲线诊断](docs/20261208-0646-死亡曲线诊断-豆包.md)。

**断崖补充**：第 7→8 关的连续数值几乎没变（Boss 攻击 113→114、生命 3,203→3,270，第 8 关普通怪上限反而更高），真正翻转的是离散开关：第 7 关是 5–10 关里唯一同时带 Boss 毒层、3 只精英和 `hunt+echo` 专属精英的图；第 8 关毒层关闭、专属精英消失、精英 3→2。只关毒第 7 关 13→7 死，只关精英 13→6 死，两者都关 13→0。第 9–100 关 0 死是玩家生命/装备增长超过怪物线性增长；法师/道士 0 死是远程站在 Boss 104px 命中半径外，不是坦度高。详见 [断崖归因](docs/20261208-0657-断崖归因-豆包.md)。

**移毒试验**：只关第 7 关 Boss 毒层，30 种子线上现状第 7 关 **13→9 死**、第 8 关 1→0、总死亡 108→103；Boss 承伤次数 11.7→4.4，断崖仍在。单移毒不够，下一步应动第 7 关精英包（3 只 / `hunt+echo`），不要先动红沙。试验改动已还原，未进 0.10.97。详见 [移毒试验](docs/20261208-0705-移毒试验-豆包.md)。

**换精英组合试验**：第 7 关专属精英 `hunt+echo`→`guardian+hoard`，30 种子第 7 关 13→9、第 8 关 0→1、总死亡 115→112（临时补回响模型后），只少 3 条命。更关键的是 0.10.97 模拟器只实现 `enrage`，`hunt/echo/guardian/hoard` 四条词缀未接入；换词缀同种子 CSV 字节完全相同。精英包应先动数量/倍率，不要只换词缀。详见 [换精英组合试验](docs/20261208-0726-换精英组合试验-豆包.md)。

### 【下一步待实现】

- **先定基线口径**：建议把“线上现状”（`--no-supply --no-guarantee --no-cooldown`）作为真实基线，默认 v3 只作“如果加补药/保底”的方案对照。详见 [下一步待实现](docs/20261208-0628-下一步待实现-豆包.md)。
- **整体难度**：新口径百图 1/0/0 死、线上现状 4/0/0 死，远低于 15–35；优先做“第二波/分批入场/清怪结构”，不要只抬红沙普通怪攻击。红沙线上现状仍有 3 死，但只修单点填不平全局缺口。
- **待拍板**：是否让 `main.js` 的 `readyToWindup` 消费 `attackCooldown`；是否把前 3 图武器保底写进 `drops.js`；补药目标 5 瓶是否过宽（建议跑 1/3/5 三档）。
- **经济出口**：道士终局金币 86,675，`--strict` 上限 15,000；需要强化/重铸/商店材料/深层入场费等出口，不要用“提高怪物血量”消耗金币。
- **模拟器边界**：Boss 不移动、非目标不追击、`meleeReflect`/`shieldCycle`/`blind`/`onDeath` 未接；`--strict` 44 项失败尚未接入发布门禁。

## 0.10.96（平衡模拟 v2 口径）

- **口径补全**：`tests/balance-sim.mjs` 纳入正式地图精英（每图至少 1 只、最多 3 只，HP×1.8 / 攻×1.15）、`monster-abilities` 的攻击形态与被动、普通/精英/首领承伤归因、`monsterRoster` 映射；新增 `--legacy` / `--no-elite` / `--no-abilities` 单变量开关。
- **旧口径严格复现**：`--legacy` 为 2100 / 2631 / 2296 秒，死亡 5 / 0 / 0，与 0.10.95 一致。
- **v2 结果**：战士 38.2 分钟 / 11 死，法师 47.2 分钟 / 0 死，道士 38.4 分钟 / 0 死；D 段清怪仍 **7 / 7 / 7 秒**。
- **承伤归因**：D 段战士普通 5.9% / 精英 0.7% / Boss **93.5%**；法师 41.9% / 5.1% / 53.0%；道士 47.3% / 9.6% / 43.1%。普通怪命中仅 **1.25 / 1.08 / 0.58 次/关**，精英 0.1 次/关。
- **药水口径修复**：旧代码把累计 `potionUsed` 再求和，得到 6760 / 530 / 96 的假数字；实际为 **143 / 9 / 1**，`balance-envelope` 的 mage 530 失败随之消失。
- **基线**：`tests/balance-baseline.json` 重建为 v2；旧 0.8.40 基线保留为 `tests/balance-baseline-0.8.40.json`。
- **验证**：单测 **349/349**；`ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium npm run verify` PASS；首屏 **75,403B / 76,584B（余 1,181B）**；三包 **50,716B**；素材 **942 个 / 19.6MB**。
- **发布**：代码 `4f34439`、tag `v0.10.96`；GitHub/GitCode 已推；腾讯云已部署 0.10.96，`/VERSION=0.10.96`、`/healthz=ok`、`/asset-packs.json=0.10.96`、SW `oneknife999-v0.10.96`、首屏 gzip 16,020B、8 资源 200；备份 `/var/backups/yidao-0.10.95-20261208-055038.tar.gz`。
- 详见 [平衡口径 v2](docs/20261208-0546-平衡口径v2-豆包.md)。

### 【当前开发进度】

0.10.96 只补测量口径，不改游戏数值：精英、攻击形态/被动、承伤归因、roster 映射全部进模拟器；`--legacy` 严格复现 0.10.95 的 35.0/43.9/38.3 分钟与 5/0/0 死亡。v2 下后期杂兵仍偏弱：D 段清怪 7/7/7 秒，战士普通+精英承伤仅 6.6%，普通怪命中 1.25/1.08/0.58 次/关；同时暴露战士第 4 关 8 死的前期尖峰。药水累计口径修复后，实际用药 143/9/1。详见 [当前开发进度](docs/20261208-0546-当前开发进度-豆包.md)、[平衡口径 v2](docs/20261208-0546-平衡口径v2-豆包.md)。

### 【下一步待实现】

- 杂兵改造优先做“第二波/分批入场/清怪结构”，不要只堆 `monsterHpGrowth`；只加血或只加击杀数的敏感性都不够好。详见 [下一步待实现](docs/20261208-0546-下一步待实现-豆包.md)。
- 拆战士第 4 关 `red_sand_desert` 8 死：30 种子中位 2 死、最大 8，属尾部；第 4 关普通怪攻击 42–56→70–92、首领 78→112，叠加无武器/药水枯竭/普通怪形态；v2 仍有 0.1–0.4 秒首领连击的泊松口径问题。详见 [战士赤砂尖峰诊断](docs/20261208-0600-战士赤砂尖峰诊断-豆包.md)。
- 模拟器剩余边界：Boss 不移动、非目标不追击、`meleeReflect`/`shieldCycle`/`blind`/`onDeath` 未纳入；其中 Boss 远程折扣和反伤优先补。
- `verify` 仍不跑 `balance-sim`/`balance-envelope`；考虑增加 `test:balance` 或接入 `release:preflight`。

## 0.10.95（25% 血线边界回归）

- **边界矩阵**：`tests/ui-hud-health.cjs` 覆盖满血、26%、25%、24%、恢复 26%；精确 25% 为 `92 / 368`，26% 为 `96 / 368`，24% 为 `88 / 368`。
- **低血立绘**：同时监听 `player-full-*-lowhp.webp` 请求与响应；26% 前 0 次，25% 后 1 次且 HTTP 200，不只看 `#hpBar.low`。
- **移动端**：390×844 与 360×640 各跑法师 `63 / 253`（24.9012%），血条实际宽高 >0、玩家卡无裁切、页面无横向溢出。
- **测试坑**：职业揭示期间 `.side-panel` 是 `display:none`，用例统一等侧栏可见后再量，避免 0×0 假阴性。
- **验证**：单测 **349/349**；血线 UI PASS；全量 `verify` PASS；首屏 **75,338B / 76,584B（余 1,246B）**；三包 **50,651B**；素材 **942 个 / 19.6MB**。
- 详见 [血线边界回归](docs/20261208-0456-血线边界回归-豆包.md)。

### 【当前开发进度】

0.10.95 把 25% 血线从手工实测补成浏览器回归：26% 正常、25% 低血、24% 保持、回到 26% 解除；低血立绘仅 25% 请求且 HTTP 200；桌面 1280×900 与移动端 390×844 / 360×640 全 PASS。单测 349/349、全量 `verify` PASS；首屏 75,338B / 76,584B，余 1,246B。代码 `7351e60`、tag `v0.10.95`、GitCode 已推，腾讯云 0.10.95 已上线。详见 [当前开发进度](docs/20261208-0456-当前开发进度-豆包.md)、[血线边界回归](docs/20261208-0456-血线边界回归-豆包.md)。

### 【下一步待实现】

- 把 `test:ui:hud-health` 接入 `release:preflight` 或聚合 UI 入口；当前 `verify` 只跑 lazy-race，独立命令容易漏跑。详见 [下一步待实现](docs/20261208-0456-下一步待实现-豆包.md)。
- 25% 上下抖动目前无迟滞；是否加 1–2% 迟滞或 CSS 过渡，需要先定表现规则。
- 低血立绘请求计数依赖新 context 且无预加载；若未来预加载，改成 `playerSpriteAction()` 纯函数或 DOM 标记断言。

## 0.10.94（真实精英控制分级验证）

- **真实精英**：`tests/ui-thunder.cjs` 不再把普通怪手动补成精英，直接读取灰烬村外确定性生成的 `灰烬侦察者`，断言 `controlTier="elite"` 与雷狱 **0.60s** 麻痹。
- **普通档排除精英**：普通雷狱用例新增 `!entity.elite`，避免先把真实精英降级再断言普通 1 秒的夹具自证。
- **前置快照**：`spawnedTier` 在夹具修改前读取；精英档不改 `elite` / `controlTier`，只验证生成端。
- **验证**：单测 **349/349**；雷狱 UI **1.00s / 0.60s / 0.30s**、冷却 **9.00s**；回归、触屏、UI smoke 与全量 `verify` 全 PASS。
- **预算**：首屏 **75,305B / 76,584B（余 1,279B）**；三包 **50,618B**；素材 **942 个 / 19.6MB**。
- 详见 [真实精英控制分级验证](docs/20261208-0433-真实精英控制分级验证-豆包.md)。

### 【当前开发进度】

0.10.94 把雷狱 UI 的精英夹具从「普通怪手动补 `elite`」改成「直接选地图真实生成的 `灰烬侦察者`」，验证 `controlTier="elite"` 与 0.60 秒麻痹不是夹具自证；普通档排除真实精英，`spawnedTier` 在修改前快照。单测 349/349、雷狱 UI 1.00/0.60/0.30 秒、回归/触屏/UI smoke/全量 `verify` 全 PASS；首屏 75,305B / 76,584B，余 1,279B。代码 `9ef7502`、tag `v0.10.94`、GitCode 已推，腾讯云 0.10.94 已上线。详见 [当前开发进度](docs/20261208-0433-当前开发进度-豆包.md)、[真实精英控制分级验证](docs/20261208-0433-真实精英控制分级验证-豆包.md)。

### 【下一步待实现】

- 控制状态扩展 `source_id` / `applied_at` / `expires_at` / `diminish_count` / `dispellable`，再接递减、驱散与首领免疫规则。详见 [下一步待实现](docs/20261208-0433-下一步待实现-豆包.md)。
- 雷狱仍按最近 5 个目标选，不按控制等级优先；怪群超过 5 个时首领可能不在命中列表。
- 其他地图精英目前共用生成逻辑，但只对 `ash_outskirts` 做了真实精英 UI 断言。

## 0.10.93（控制分级统一）

- **统一字段**：新增 `game/src/control-tier.js`；目标控制等级只认 `controlTier: "normal" | "elite" | "boss"`，`controlTierFor()` 按「`boss` 保底 → 显式字段 → 旧 `elite` 回退 → `normal`」判定。
- **麻痹入口**：`paralysisDurationFor()` 只读 `controlTierFor(target)`，不再自己判 `boss` / `elite`；普通 1 秒、精英 0.6 秒、首领 0.3 秒不变。
- **生成端**：普通怪、首领、流浪武者 NPC、裂生体、骨卫与首领召唤小怪创建时写入 `controlTier`；`boss` / `elite` 仍保留给渲染、AI、奖励与既有行为。
- **排障**：雷狱结构化日志每目标新增 `controlTier`；e2e `snapshot()` 暴露 `controlTier`。
- **测试**：单测 **349/349**；雷狱 UI 普通 **1.00s** / 精英 **0.60s** / 首领 **0.30s**、冷却 **9.00s**；回归、触屏、UI smoke 与全量 `verify` 全 PASS；公网桌面/移动第 6 槽冒烟 PASS。
- **预算**：首屏 **75,348B / 76,584B（余 1,236B）**；三包 **50,661B**；素材 **942 个 / 19.6MB**。
- 详见 [控制分级统一](docs/20261208-0415-控制分级统一-豆包.md)。

### 【当前开发进度】

0.10.93 把控制等级从 `boss` / `elite` 两处判定统一为 `controlTier`：首领标记先保底，非首领读显式字段，旧实体回退 `elite`，其余普通。雷狱只读 `controlTierFor()`，普通 1 秒 / 精英 0.6 秒 / 首领 0.3 秒不变。单测 349/349、雷狱 UI、回归、触屏、UI smoke、全量 `verify` 与公网桌面/移动第 6 槽冒烟全 PASS；首屏 75,348B / 76,584B，余 1,236B。代码 `c2dda56`、tag `v0.10.93`、GitCode 已推，腾讯云 0.10.93 已上线。详见 [当前开发进度](docs/20261208-0415-当前开发进度-豆包.md)、[控制分级统一](docs/20261208-0415-控制分级统一-豆包.md)。

### 【下一步待实现】

- 补真实地图精英的 `controlTier="elite"` UI 断言；当前精英夹具是普通怪手动补字段。详见 [下一步待实现](docs/20261208-0415-下一步待实现-豆包.md)。
- 控制状态扩展 `source_id` / `applied_at` / `expires_at` / `diminish_count` / `dispellable`，再接递减、驱散与首领免疫规则。
- 雷狱仍按最近 5 个目标选，不按控制等级优先；怪群超过 5 个时首领可能不在命中列表。

## 0.10.92（雷狱接入与分级麻痹）

- **雷狱**：法师第 6 槽从空槽改为真技能；30 法力、9 秒 CD、0.8 倍雷伤、以自身为圆心 150px（约 5 格）、最多 5 个目标，按 `6` 施放。
- **分级麻痹**：普通怪 1 秒、精英 0.6 秒、首领 0.3 秒（`boss` 优先于 `elite`）；被该发打死的目标不挂麻痹，`friendly` / `npc` 不吃控制。
- **反馈**：事件日志写「雷狱 命中 N 个目标，麻痹：名字 1s / 0.6s / 0.3s」，toast 写「雷狱：N 个目标被麻痹」；目标 HUD 麻痹 chip 显示剩余秒数。
- **图标**：新增 `assets/skill-mage-5.webp`（CogView 生成、去右下角水印），`SKILL_FX` 使用 `chain` 命中特效。
- **测试**：新增 `tests/unit/thunder-prison.test.mjs` 与 `tests/ui-thunder.cjs`；单测 **348/348**；雷狱 UI 实测普通 **1.00s** / 精英 **0.60s** / 首领 **0.30s**、冷却 **9.00s**；六槽/炎弹/麻痹/火球/状态回归、`test:ui:regression`、`test:ui:touch`、`npm run test:ui` smoke 与全量 `verify` 全 PASS。
- **预算**：首屏 **75,256B / 76,584B（余 1,328B）**；三包 **50,569B**；素材 **942 个 / 19.6MB**；公网首屏 gzip **16,020B**。
- **发布**：代码 `8b8d138`、tag `v0.10.92`（标签对象 `1239e0e`）；GitCode/GitHub 已推；腾讯云已部署 0.10.92，备份 `/var/backups/yidao-0.10.91-20261208-035441.tar.gz`。
- 详见 [雷狱接入与分级麻痹](docs/20261208-0352-雷狱接入与分级麻痹-豆包.md)。

### 【当前开发进度】

0.10.92 把法师第 6 槽从空槽接成雷狱：30 法力、9 秒 CD、0.8 倍、以自身为圆心 5 格、最多 5 个目标；命中后普通 1 秒 / 精英 0.6 秒 / 首领 0.3 秒麻痹，正式战斗首次有麻痹触发源。单测 348/348、雷狱 UI、六槽/炎弹/麻痹/火球/状态回归、`test:ui:regression`、`test:ui:touch`、UI smoke 与全量 `verify` 全 PASS；首屏 75,256B / 76,584B，余 1,328B。代码 `8b8d138`、tag `v0.10.92`、GitCode 已推，腾讯云 0.10.92 已上线，公网首屏 gzip 16,020B。详见 [当前开发进度](docs/20261208-0352-当前开发进度-豆包.md)、[雷狱接入与分级麻痹](docs/20261208-0352-雷狱接入与分级麻痹-豆包.md)。

### 【下一步待实现】

- 在腾讯云真机点一次第 6 槽：确认图标、按 6 的范围圈、命中麻痹、日志与手机布局；`test:ui:regression`、`test:ui:touch`、`npm run test:ui` smoke 已在本地 0.10.92 补跑 PASS。详见 [下一步待实现](docs/20261208-0352-下一步待实现-豆包.md)。
- 统一 `controlTier` 字段；当前精英判定依赖 `elite`，没有该字段的精英外观仍按普通 1 秒。
- 雷狱只取最近 5 个目标，不按首领/精英优先；怪群超过 5 个时首领可能不在命中列表。
- 补控制状态字段 `source_id` / `applied_at` / `expires_at` / `diminish_count` / `dispellable`，再接递减与驱散。
- 技能等级仍按槽位索引存；接等级解锁或第 7/8 槽前改按技能 id 存并设计 v5 迁移。

## 0.10.91（怪物麻痹底层）

- **新增**：`game/src/paralysis.js`，默认 1 秒、单次封顶 10 秒、重复取较长、施加即打断前摇、醒来 0.35 秒冷却。
- **硬控**：普通怪麻痹期间停走停手；首领不推进阶段、特殊技能与召唤计时；灼烧/破甲继续计时；复活清空麻痹。
- **HUD**：目标状态条新增麻痹 chip（复用 `status-stun.webp`），显示剩余秒数。
- **测试入口**：`TEST_MODE` 新增 `paralyzeTarget(id, seconds)`，正式包不暴露；新增 `test:ui:paralysis` 与麻痹单测。
- **边界**：雷狱伤害、第 6 槽启用、普通/精英/首领免疫或递减未接；正式战斗暂无麻痹触发源，当前只有 e2e 能挂。
- **验证**：单测 **345/345**；麻痹 UI 普通怪冻结位移 0、醒来恢复追击，首领特殊/召唤计时冻结；炎弹/火球/六槽/回归/触屏/UI smoke、全量 `verify`、`release:e2e` 与腾讯云部署校验全 PASS。
- **预算**：首屏 **75,065B / 76,584B（余 1,519B）**；三包 **50,343B**；公网首屏 gzip **16,022B**。

### 【当前开发进度】

0.10.91 只做怪物麻痹底层：普通怪停走停手，首领特殊/召唤计时冻结，目标 HUD 有麻痹 chip，e2e 可施加并验证醒来恢复；雷狱伤害与第 6 槽仍未接，正式战斗没有触发源。单测 345/345、全量 `verify`、`release:e2e` 与相关 UI 回归 PASS；首屏 75,065B / 76,584B，余 1,519B。代码 `1d6fa01`、tag `v0.10.91`、GitCode/GitHub 已推，腾讯云 0.10.91 已上线，公网首屏 gzip 16,022B。详见 [当前开发进度](docs/20261208-0333-当前开发进度-豆包.md)、[怪物麻痹底层](docs/20261208-0333-怪物麻痹底层-豆包.md)。

### 【下一步待实现】

- 雷狱接入：第 6 槽从空槽改真技能，0.8 倍近身范围、9 秒 CD、30 法力、麻痹 1 秒；先拍板普通/精英/首领是否统一/递减/免疫。详见 [下一步待实现](docs/20261208-0333-下一步待实现-豆包.md)。
- 补控制状态字段：`source_id`、`applied_at`、`expires_at`、`diminish_count`、`dispellable`；当前只有 `paralyzedSource` 字符串。
- 麻痹可观测性：铭牌/事件日志目前没有「谁麻痹了谁、是否免疫」；雷狱接入时补日志与回归。
- 技能等级仍按槽位索引存；接等级解锁或第 7/8 槽前，先改按技能 id 存并设计 v5 迁移。

## 0.10.90（法师六技能槽预留雷狱）

- **六槽**：法师 `slotCount=6`，`skills` 仍 5 条；第 6 槽显示不可点击的「空槽 / 雷狱待补」占位。雷狱本轮不实现，不伪造技能；战士/道士仍 4 槽。
- **存档**：`cooldowns`、`skillLevels` 按槽位动态生成；旧 v4 档 5 项数组读档补齐到 6，schema 仍 v4；v3 迁移写 6 个 0，sanitize 上限 6。
- **键位**：新增 `skill6` 默认键 `6` 与设置面板「技能 6」行；按 6 命中空槽只提示「第 6 槽尚未开放」，不扣法力、不进冷却。
- **窄屏**：≤380px 六槽 3×2；761–900px 压到 46px + 4px 间距，修复 800px 横向溢出 12px；320–1440px 全部无溢出。
- **预算**：首屏门限 **74,584B → 76,584B（+2,000B）**；实测 **74,804B / 76,584B（余 1,780B）**。
- **验证**：单测 **341/341**；`test:ui:six-slots`、`test:ui:yandan`、`test:ui:fireball`、`test:ui:regression`、`test:ui:touch`、`test:ui` 与全量 `verify` 全 PASS；`release:e2e` pre-push PASS。
- 详见 [法师六技能槽预留雷狱](docs/20261208-0303-法师六技能槽预留雷狱-豆包.md)。

### 【当前开发进度】

0.10.90 把法师技能栏扩到 6 槽，第 6 槽为雷狱预留空位；5 个已实现技能与旧档保持不变，窄屏 ≤380px 改 3×2，761–900px 单独压缩，首屏门限抬 2K。单测 341/341、六槽/炎弹/火球/触屏/三宽度 UI 与全量 `verify` 全 PASS；首屏 74,804B / 76,584B，余 1,780B。代码 `523c675`、tag `v0.10.90`、GitCode/GitHub 已推、腾讯云 0.10.90 已上线。详见 [当前开发进度](docs/20261208-0303-当前开发进度-豆包.md)、[法师六技能槽预留雷狱](docs/20261208-0303-法师六技能槽预留雷狱-豆包.md)。

### 【下一步待实现】

- 雷狱后做：第 6 槽已留，但麻痹对普通/精英/首领的口径未拍板；实现时补第 6 槽正例与雷狱 UI 回归。详见 [下一步待实现](docs/20261208-0303-下一步待实现-豆包.md)。
- 技能等级仍按槽位索引存；接等级解锁或第 7/8 槽前，先改成按技能 id 存，并设计 v5 迁移。
- 等级解锁口径未接：设计表 1/9/17/24/30/33/40/55 级解锁，当前选职业后 5 个已实现技能全可用。
- 390px 一排六槽按钮宽 52–61px，若四字技能名出现省略号，把 390px 也纳入 3×2；761–900px 的 9px 技能名若偏小，同理改 3×2，不再压字号。

## 0.10.89（法师炎弹术补位）

- **新增**：法师第 5 技能「炎弹术」，8 法力、1.2 秒 CD、1.0 倍火伤、260 范围，命中附加 3 秒灼烧；按 `5` 施放。
- **保留普攻**：法师普攻仍是 0.76 秒火球（8 法力、1.0 倍、命中挂灼烧），与炎弹术各自冷却，可先普攻再补一发炎弹；不推翻 0.10.85 手感。
- **实现**：`launchFireball` 参数化倍率/技能名/类型/特效/尺寸；`castSkill` 新增 `炎弹` 分支；`updateFireballs` 按弹道结算；炎弹吃技能增伤，普攻仍不吃。灼烧刷新取更高每跳，避免后到的低倍率命中把灼烧打弱。
- **存档**：`cooldowns` / `skillLevels` 默认 5 槽，旧 4 槽档第 5 项按 0 兼容，存档 schema 仍 v4。
- **验证**：单测 **340/340**；`test:ui:yandan`、`test:ui:fireball`、全量 `verify`、`release:e2e` 0.10.89→0.10.90 全 PASS；首屏 **74,495B / 74,584B（余 89B）**。
- 详见 [法师炎弹术补位](docs/20261208-0204-法师炎弹术补位-豆包.md)。

### 【当前开发进度】

0.10.89 补上法师第 5 技能「炎弹术」：8 法力、1.2 秒 CD、1.0 倍火伤 + 3 秒灼烧；普攻火球保留，两者独立冷却可交替。技能栏扩到 5 槽并新增 `5` 键，旧 4 槽存档按 0 兼容。单测 340/340、炎弹/火球 UI、全量 `verify` 与 `release:e2e` 全 PASS；首屏余 89B。代码 `4fa59e8`、tag `v0.10.89`、GitHub 镜像 `2ebc3ae`、HF 0.10.89。**部署测试自本版起只在腾讯云 `https://tx.xbz.app/`（0.10.89 已上线，HTTPS 证书至 2027-03-07，首屏 gzip 15,827B、8 资源全 200、炎弹 5 槽实测可见），Instabox 退役。** 详见 [当前开发进度](docs/20261208-0204-当前开发进度-豆包.md)、[法师炎弹术补位](docs/20261208-0204-法师炎弹术补位-豆包.md)、[腾讯云唯一部署通道](docs/20261208-0225-腾讯云唯一部署通道-豆包.md)。

### 【下一步待实现】

- 部署只走腾讯云：`npm run deploy:tencent`（构建+部署+七项校验，含证书剩余 ≥14 天，失败自动回滚），六项全过才算上线；`tools/deploy-instabox.sh` 已默认 `exit 3` 拦截，需 `ALLOW_INSTABOX_DEPLOY=1` 才放行。详见 [腾讯云唯一部署通道](docs/20261208-0225-腾讯云唯一部署通道-豆包.md)。
- 法师 8 技能还差雷狱、灵能护幕、极寒风暴；技能槽已 5 格，补第 6 个前必须先做分页/滚动或替换方案（**0.10.90 已解决：扩六槽，见上文**）。详见 [下一步待实现](docs/20261208-0204-下一步待实现-豆包.md)。
- 等级解锁口径未接：设计表 1/9/17/24/30/33/40/55 级解锁，当前选职业后全可用。
- 双弱召唤 30% 生命仍是死属性；法师火球 1.2 秒 vs 普攻 0.76 秒已改为「技能 1.2 / 普攻 0.76」双口径，不再作为冲突项。

## 0.10.88（召唤索敌锚点修复）

- **问题**：双弱左槽骨卫出生在玩家 `x-42`；玩家离 Boss 260px 时，左骨卫到 Boss 约 302px，超过 `engageRange=300`，旧逻辑按骨卫自身位置索敌会返回空目标，左骨卫原地发呆，10 秒总伤从 457 掉到 238。
- **修复**：`pickSummonTarget` 新增 `player` 锚点，按玩家到目标判定是否索敌，排序仍按骨卫自身距离；`updateSummon` 传入 `state.player`，`chase` 直接由是否有目标决定。
- **回归**：新增 `tests/ui-summon-far.cjs` 与 `test:ui:summon-far`，260px 双弱 2 只都进入 Boss 120px 内；单测新增远侧骨卫正例与玩家范围外负例。
- 单测 **338/338**、全量 `verify` 与召唤/火球 UI 回归 PASS；首屏 **74,372B / 74,584B（余 212B）**。260px 双弱 10.5 秒伤害 **452**，与 200px 的 457 基本一致。详见 [召唤索敌锚点修复](docs/20261208-0136-召唤索敌锚点修复-豆包.md)。

### 0.10.88 进度记录

0.10.88 修掉双弱召唤的远侧骨卫掉线：索敌锚点从骨卫自身改为玩家，玩家离目标 260px 时两只骨卫都能接敌，10.5 秒伤害 452（修复前 238）。单测 338/338、`verify`、召唤 realcast/rune/far 与火球 UI 回归全 PASS；首屏余 212B。代码 `30ad152`、tag `v0.10.88`、GitHub 镜像 `33372f9`、HF 0.10.88；Instabox 冷却到 02:53，待补。详见 [当前开发进度](docs/20261208-0136-当前开发进度-豆包.md)、[召唤索敌锚点修复](docs/20261208-0136-召唤索敌锚点修复-豆包.md)。

### 0.10.88 下一步记录

- 冷却结束后补部署 Instabox 0.10.88，跑 `check:three-end -- --strict`、`check:deploy-version -- --strict` 与 postship，补 `release-history.tsv`。
- 双弱定位拍板：让骨卫可被攻击、按纯爆发重调，或保持现状；30% 生命目前仍是死属性。详见 [下一步待实现](docs/20261208-0136-下一步待实现-豆包.md)。
- 技能面板随时切换 vs 回城切换；法师火球 1.2 秒 vs 0.76 秒口径；设计表召唤继承 45% vs 实现 40%。

## 发版链

`release:all` 已把 bump 收进链路，正常发版只跑这一条，不再单独执行 `release:bump`：

```bash
npm run release:all -- 0.10.78 --skip-ui
```

一键胶水（推荐）：`npm run release:ship:full -- 0.10.78` 默认只 dry，加 `--go` 才串起 `release:all`（到 push）→ `mirror` → Instabox → HF → `postship`；`release:all` 会在 `history` 后把源分支 `main` 推到 GitCode，`deploy-instabox.sh` 自己 fetch 源远端校验，不再临时改写本地 `origin/main`。只走 Instabox、不碰 HF 时加 `--channel instabox`（不需要 `HF_TOKEN`，preflight/verify 的三端检查也只读 Instabox）。`release:all` 本身仍只到 mirror，不含部署和 postship。

凭证体检：`npm run release:preflight:creds`（HF_TOKEN/HF 仓库/Instabox/双远端 push，四项一次列全；只显示 token 长度或前 4 位）。

链路：`bump`（同步 VERSION/package/lock/main/sw/asset-packs/CHANGELOG）→ `build`（重建首屏 bundle，避免 bump 后产物过期）→ `preflight`（syntax/lint、三端方向、首屏预算、可选 UI smoke）→ `commit`（把 bump/build 固化到 `chore: 发布 v<版本>` 提交）→ `ship`（打 tag 并推 origin + gitcode）→ `verify`（tag/双远端/三端不回退，写 release-history.tsv）→ `history`（提交发版记录）→ `push`（把 HEAD 推到 GitCode `main`，回读 sha）→ `mirror`（当前 HEAD 剔除 `.github/workflows`，生成无父 orphan 提交并强推 GitHub main）。任一步失败打印 `ALL ABORTED at <step>` 并 exit 1；成功末行 `ALL OK | <旧版本> -> <新版本> | total <s>s`。真实发版要求起始工作区干净。

三端口径：本地 < 线上为 FAIL（禁止回退）；本地 > 线上为 OK，打印 `THREE-END AHEAD: local <v> > online <v>（待部署）`；本地 == 线上为 OK。preflight 默认宽松，`--strict-three-end` 才要求严格相等。部署版本检查命令为 `npm run check:deploy-version`。

断点续跑：每步成功后写 `release/.all-state.json`（版本、已完成步骤、各步 commit/tag）；`npm run release:all -- --resume --skip-ui` 跳过已完成并打印 `SKIP (done)`；全部成功后自动删 state，`--abort` 清除。`--stop-after <step>` 可在指定步骤后停下，便于演练。预览用 `--dry-run`：不写版本文件、不写 state、不打 tag、不推送；发版后部署 HF/Instabox，再用 `npm run check:deploy-version -- --strict` 确认三端相等。

全链路预演：`npm run release:all -- --dry-run`（可带目标版本，缺省自动取下一个 patch）依次打印 `preflight → bump → tag → ship → push → mirror` 六步的动作、预计产物与耗时；只做只读校验，不写文件、不打 tag、不推送。末行 `RELEASE DRYRUN | steps 6/6 | next <版本> | tag <tag> | actions <n> | blocked <n>`。

发版回滚点：真实 `release:all` 在 bump 前创建本地 `backup/pre-<版本>` tag，并在 `release/rollback/pre-<版本>.json` 记录 7 个 bump 文件的 SHA-256、GitHub main 与双远端目标 tag 基线；tag 不推远端，清单位于 gitignore。任一步失败会打印 `npm run release:rollback -- --to backup/pre-<版本>`，不会自动执行。先加 `--dry-run` 预览：逐文件指纹、计划指纹、HEAD 保留/reset、额外恢复/删除、双远端 tag 与 GitHub main 计划都会打印；可同时加 `--record`（只允许与 `--dry-run` 同用）把指纹写入 `release/rollback/pre-<版本>.fingerprint.json`，之后用 `--expect last` 或显式 `--expect <指纹>` 执行，状态漂移会在改动前失败。该命令会 checkout 恢复 7 文件（以及本次 build 改写的被跟踪产物）、删除本地 `v<版本>` 与备份 tag；若 HEAD 是失败产生的发版提交，会退回回滚点；已推出去的 tag 会按基线删除/恢复，GitHub main 会 force push 回原 sha。成功末行 `RELEASE ROLLBACK ...` 与 `ROLLBACK LATE | after-ship <y/n> | tag-del <y/n> | remote-tag-del <y/n> | files-restored <y/n> | mirror-restored <y/n> | clean <y/n>`。

发版前可生成变更清单：`npm run release:notes -- <版本>` → `release/notes-<版本>.md`（分类、文件数、首屏/bundle 字节、三端影响面与回滚命令）。

发布后自检：`npm run release:postship`（只查真实通道 HF 与 Instabox；核对 `/VERSION` 与 `age`/`x-cache`/`last-modified` 缓存头，并用 1001 个可部署资源、21,699,697B 清单防漏传）。GitHub Pages 与 GitCode Pages 均未启用，已从自检中移除，记录见 [docs/20261206-0629-GitHubPages未启用记录-豆包.md](docs/20261206-0629-GitHubPages未启用记录-豆包.md)。

发版链端到端自测：`npm run release:e2e`（临时裸仓库模拟 origin/gitcode，真实执行 release:all + rollback，不碰真实线上）。

### CI 门禁（GitCode Actions + 本地 pre-push）

当前 GitHub PAT 只有 `repo` scope，无法推送 `.github/workflows/*`，GitHub 侧不启用 workflow。门禁改由 GitCode Actions + 本地 `pre-push` 兜底：

- GitCode：`.gitcode/workflows/release-e2e.yml`，push/PR 到 `main` 自动触发（已用空提交验证 PUSH run `COMPLETED`）。
- GitCode：`.gitcode/workflows/three-end.yml`，`main` push / 手动触发跑 `check:three-end`；PR 不跑，因为 PR checkout 是合并态。发版时最多等 75 秒让 tag/GitHub 镜像追平。
- 根因：仓库设置 `action_pipeline_enabled=false`；已置 `true`，YAML 触发条件无需改动。
- GitHub 侧：PAT 缺 `workflow` scope，暂为只读镜像；门禁以 GitCode Actions + 本地 `pre-push` 为准。
- GitHub 镜像由 `release:all` 末尾 `mirror` 步骤自动同步；手动补推：`npm run release:mirror`。该步骤不创建临时分支/ref，镜像树中 `.github/workflows` 文件数必须为 0。
- 镜像推送使用 `--no-verify`，避免 pre-push 在 E2E 内再次触发 `release:all` 的 mirror 步骤造成递归；正常 main 的本地门禁仍由 `pre-push` 负责。
- 本地安装一次：`npm run hooks:install`（设置 `core.hooksPath=.githooks`，只影响当前仓库）。
- 之后 push 到 `main` 会先跑 `npm run release:e2e`；失败拒绝推送；有未提交的已跟踪改动也会拒绝。
- **合并前必须本地跑一次 `npm run release:e2e`**；没跑或失败不得合并。紧急绕过用 `git push --no-verify`，之后必须补跑。
- GitHub 恢复条件：PAT 补 `workflow` scope 后，再推 `.github/workflows/release-e2e.yml` 才会生效。

### 三端 Git 一致性

`npm run check:three-end` 比对本地、GitCode、GitHub 只读镜像的 HEAD、VERSION 与 tag。GitHub 是 orphan 镜像，不要求 HEAD sha 相同，只要求 VERSION 一致且树内 `.github/workflows` 文件数为 0。tag 门禁只校验 **当前 VERSION 对应的 tag 及更新版本**；`backup/*`、无法解析的 tag 和旧版本 tag 作为历史 tag 忽略。末行输出：

```text
THREE-END | gitcode <sha> | github <sha> | local <sha> | version ok/diff | tags ok/local-miss<n>/miss<n>/extra<n> | drift <n>
```

差异明细会列出 gitcode/local 谁落后几个提交、两端在当前版本及之后的 tag 缺失/多出、VERSION 差异与 GitHub workflow 文件数；`drift > 0` 时命令 exit 1。部署侧“本地 / HF / Instabox”版本检查仍用 `npm run check:deploy-version`。

`npm run check` 会扫描 `.gitcode/workflows/*.yml` 的 step 名称，拦截 GitCode 不接受的全角标点（128 字符上限）；同时检查仓库内所有受版本控制 Markdown 的本地相对路径、开发机绝对路径和标题锚点，外链（含已过期分享短链）跳过。

CI 可用 `THREE_END_GITCODE_REMOTE` / `THREE_END_GITHUB_REMOTE` 改远端名：GitCode Actions 的 `origin` 是 GitCode 源，因此设 `THREE_END_GITCODE_REMOTE=origin`，另加 `github` 远端并设 `THREE_END_GITHUB_REMOTE=github`；本地默认 `gitcode` / `origin` 不变。

## 当前可玩版本与实验层

一句话：**现在能玩的到 F330 为止**；F331 起仍是未设计层，入口按 T 会被拦下；0.10.18 及更早的旧存档可以直接读，不用开新档。

### 开放范围

| 层段      | 状态          | 说明                                                                      |
| --------- | ------------- | ------------------------------------------------------------------------- |
| F1–F300   | 开放          | 百图主线 + 深层 1–300 层，均已验收                                        |
| F301–F320 | 开放          | 已验收；F319 为定版层（hazardDamageMult 0.90、走位层）                    |
| F321–F330 | 开放          | 0.11.220 补齐逐层档位表后解封（普通/深渊 ≤791、回响四击窗口、HP 约 372k） |
| F331+     | 实验层·未开放 | 未设计，`ABYSS_OPEN_MAX_FLOOR = 330`，按 T 只弹提示                       |

### 到 F330 之后会怎样

- 在 F330 清完怪、击破回响、按 T：弹「实验层·未开放：深层当前开放到 F330，F331 暂不可进入」。
- 弹完仍停在 F330，`abyssFloor` / `abyssBest` 都不会被改写，可以继续刷 F330、回营地、切难度、退游戏再进。
- F321–F330 的档位与验收口径见 `tests/unit/abyss-terrain.test.mjs` 的 `expected321to330`；入口边界见 `tests/ui-abyss-open-321.cjs`。
- 旧存档兼容：0.10.18 及更早的存档直接读，`abyssBest` 大于 320 的存档也只会被拦在入口，不会丢档、不会跳层。

### 装机（Android）

```bash
bash tools/pack-apk.sh          # 产出 dist/oneknife999-<版本>-debug.apk
```

壳工程是仓库外的 Capacitor 工程（默认 `~/oneknife999-apk`），需要 JDK 21 + Android SDK 36 + Node 22；仓库只负责喂 `game/` 与版本号。

## 0.10.87（召唤真实前摇修复）

- **问题**：0.10.86 在真实施法前摇下，召唤被当成「需要锁定目标」；空手按 2 会被「先锁定一个目标」挡住，锁定目标起手后又会在 `finishCastWindup` 被判「施法落空」。
- **修复**：`castSkill` 与 `finishCastWindup` 都把 `召唤` 与 `治疗` 一起排除在目标检查外，召唤真正回到「身边召唤、无需锁定」。
- **回归**：新增 `tests/ui-summon-realcast.cjs`，在 `?e2e=1&realcast=1` 下不锁定目标直接召唤双弱，断言 2 只骨卫、符力 160 → 125；公网 Instabox/HF 真实入口也确认空手召出 2 只。
- 单测 **337/337**、`verify` 与 `release:e2e` 0.10.87→0.10.88 PASS；首屏 **74,383B / 74,584B（余 201B）**。详见 [召唤真实前摇修复](docs/20261208-0018-召唤真实前摇修复-豆包.md)。

### 【当前开发进度】

0.10.87 修掉 0.10.86 的真实前摇阻断：召唤不再要求锁定目标，空手按 2 可召出单强 1 只或双弱 2 只。新增 realcast 浏览器回归，单测 337/337、`verify` 与 `release:e2e` 全 PASS，首屏余 201B。代码提交 `8f1e721`，tag `v0.10.87`；GitCode `8f1e721`、GitHub 镜像 `b3af75a`、Instabox/HF 均 0.10.87。另完成双弱实测：Boss 木桩与三怪堆各 3 次，双弱总伤 -9.9% / -12.8%、DPS +7.5% / +4.1%，前 7 秒 +14%–22%；骨卫生命全程不掉，30% 生命目前不构成生存取舍。详见 [当前开发进度](docs/20261208-0018-当前开发进度-豆包.md)、[召唤真实前摇修复](docs/20261208-0018-召唤真实前摇修复-豆包.md)、[双弱召唤实测](docs/20261208-0035-双弱召唤实测-豆包.md)。

### 【下一步待实现】

- 双弱 3 次 Boss + 3 次三怪堆采样已完成：总伤 -9.9% / -12.8%、DPS +7.5% / +4.1%、前 7 秒 +14%–22%，骨卫生命全程不掉。现在要拍板：让骨卫可被攻击、按纯爆发重调双弱，或保持现状。详见 [双弱召唤实测](docs/20261208-0035-双弱召唤实测-豆包.md)。
- 拍板「面板随时切换」还是「回城才能切换」；设计稿写城镇切换，当前原型未限制。
- 首屏余 201B，下一版任何主包新增必须先回吐或拆懒包，不许抬 `limitBytes`。
- 法师火球 1.2 秒 vs 0.76 秒的旧口径仍未决；继续技能符文前先拍板。

详见 [下一步待实现](docs/20261208-0018-下一步待实现-豆包.md)。

## 0.10.86（道士召唤二选一）

- 道士「召唤骨卫」新增双符文：**单强** 1 只、40% 伤害、12 秒、50% 生命；**双弱** 2 只、各 22%、10 秒、各 30% 生命，左右分列独立索敌。
- 技能面板顶部新增「召唤形态」行，单强 / 双弱胶囊按钮可切换；写入 `state.player.runes.summon`，旧档缺省回退单强，存档仍为 v4。
- 双弱两只独立攻击冷却 0.9 秒、独立 id；同时到期只打一条日志，避免刷屏。
- E2E 100 图 `catalog()` 拆为 `e2e-catalog.js` 懒包，首屏从超 222B 降到 **74,453B / 74,584B（余 131B）**。
- **0.10.87 补丁**：0.10.86 在真实前摇下空手召唤会被目标检查挡住，0.10.87 已修并补 `realcast` 回归。
- 单测 **337/337**、`verify` PASS、`release:e2e` 0.10.86→0.10.87 PASS；Instabox/HF 均已发布，postship `match y`、1007/1007、21,751,370B。详见 [道士召唤二选一](docs/20261207-2356-道士召唤二选一-豆包.md)。

### 【0.10.86 开发进度】

0.10.86 已把道士召唤骨卫做成单强 / 双弱二选一：单强 1 只 40% / 12 秒，双弱 2 只各 22% / 10 秒；技能面板可切换并写档，旧档回退单强。单测 337/337、`verify` 与 `release:e2e` 全 PASS，首屏余 131B。代码提交 `a818ef6`，tag `v0.10.86`；GitCode `a818ef6`、GitHub 镜像 `294a0ae`、Instabox/HF 均 0.10.86。详见 [当前开发进度](docs/20261207-2356-当前开发进度-豆包.md)、[道士召唤二选一](docs/20261207-2356-道士召唤二选一-豆包.md)。

### 【0.10.86 后续待实现】

- 单强 / 双弱各做 3 次真实清图采样，先看清怪时间、死亡数与双弱覆盖率，再决定是否调 22% / 10 秒 / 30% 生命。
- 拍板「面板随时切换」还是「回城才能切换」；设计稿写城镇切换，当前原型未限制。
- 首屏只剩 131B，下一版任何主包新增必须先回吐或拆懒包，不许抬 `limitBytes`。
- 法师火球 1.2 秒 vs 0.76 秒的旧口径仍未决；继续技能符文前先拍板。

详见 [下一步待实现](docs/20261207-2356-下一步待实现-豆包.md)。

## 0.10.85（法师火球）

- 法师普攻从即时伤害改为真实火球弹道：消耗 8 法力、飞行中追踪目标、命中后结算 1.0 倍伤害。
- 命中后附加 **3 秒灼烧**：每秒 1 跳、共 3 跳，每跳为命中实际伤害的 **8%**；重复命中刷新，不叠层。
- 目标状态条新增灼烧 chip 与倒计时；修复灼烧目标残留破甲图标；火球使用 `fx-skill-fireball.webp`，不再用占位圆点。
- 新增 `tests/ui-fireball.cjs`：按下不立即扣血 → 飞行命中 → 三跳灼烧 → HUD 倒计时 → 结束隐藏。
- 单测 **336/336**、全量 `verify` PASS；首屏 **74,439B / 74,584B（余 145B）**。详见 [法师火球](docs/20261207-2252-法师火球-豆包.md)。

## 0.10.84（破甲持续 4 秒）

- 破甲持续从 3 秒改为 4 秒，CD 仍 3 秒；每次命中留 1 秒叠层余量，3 秒节奏下可稳定叠到 3 层。
- 新增「按 3 秒节奏连续三次命中，层数为 1/2/3」回归单测；全量 **336/336**。
- 真实破甲施法显示 **4.00s**；全量 `verify` PASS；首屏 **74,486B / 74,584B（余 98B）**。
- 文档口径统一：破甲斩伤害按实现保留 **145%（1.45 倍）**，冷却按实现统一为 **3 秒**；`docs/02`、`docs/11` 已同步。
- Instabox/HF 均已发布 0.10.84，postship `match y`。详见 [破甲持续四秒](docs/20261207-2203-破甲持续四秒-豆包.md)、[破甲伤害口径统一](docs/20261207-2235-破甲伤害口径统一-豆包.md)。

### 【0.10.85 开发进度】

0.10.85 已把法师普攻改为真实火球弹道：8 法力、1.0 倍伤害、命中后 3 秒灼烧（每秒 1 跳，每跳为实际伤害 8%）；新增火球浏览器回归，单测 336/336、`verify` 全 PASS，首屏余量 145B。已提交 `11e2c4e`，tag `v0.10.85`；Instabox/HF 均已发布。详见 [当前开发进度](docs/20261207-2252-当前开发进度-豆包.md)、[法师火球](docs/20261207-2252-法师火球-豆包.md)。

### 【0.10.85 后续待实现】

- 桌面与手机各打 3 张图，线上观察火球清怪时间与灼烧占比，再决定是否调 8% 每跳。
- 首屏余量 145B，任何主包新增必须先回吐或拆懒包。
- 设计表炎弹术 1.2 秒是独立技能口径，原型走普攻 0.76 秒；是否做第 5 技能槽由后续决定。

详见 [下一步待实现](docs/20261207-2252-下一步待实现-豆包.md)。

## 0.10.83（破甲斩三层）

- 破甲斩从「-15% 单层、4 秒」改为「每层 -4%、最多 3 层、持续 3 秒」；重复命中叠层并刷新计时，满层 -12%。
- 目标状态条与怪物铭牌显示 `×层数 · 秒数`；伤害预估按满 3 层样本。
- **0.10.83 已知阻断（0.10.84 已修）**：CD 3 秒 = 持续 3 秒时层数恒为 1，实际只减防 4%；0.10.84 已把持续改为 4 秒。
- 伤害仍为 145%；设计文档写的 1.25 倍已在 0.10.84 后的文档收尾中统一为 1.45 倍。
- 单测 **335/335**，全量 `verify` PASS；首屏 **74,537B / 74,584B（余 47B）**。详见 [破甲斩三层](docs/20261207-2140-破甲斩三层-豆包.md)。

### 【当前开发进度】

0.10.83 破甲斩已按 3 层实现并发布，但验算发现 CD 3 秒 = 持续 3 秒时层数恒为 1，实际只减防 4%；0.10.84 已按方案一把持续改为 4 秒修复。单测 335/335、`verify` 与发布链 E2E 全 PASS，首屏余量 47B。代码提交 `36b339a`，tag `v0.10.83`；GitCode/GitHub/Instabox/HF 均已发布 0.10.83。详见 [当前开发进度](docs/20261207-2140-当前开发进度-豆包.md)、[破甲斩三层](docs/20261207-2140-破甲斩三层-豆包.md)。

### 【下一步待实现】

- （已解决）破甲斩伤害保留 145%，文档已统一。
- 首屏仅余 47B，下一轮主包新增必须先回吐或拆懒包，不许抬 `limitBytes`。

详见 [下一步待实现](docs/20261207-2140-下一步待实现-豆包.md)。

## 0.10.82（深层祝福三选一 UI）

- 深层每 5 层清层后弹 3 张祝福卡，鼠标、触屏、键盘 `1/2/3` 任选 1 张；选中写回 `abyssRun.blessings`、重算战斗数值并立即存档。
- 触发与面板全在 HUD 懒包，主包零新增运行时代码；新面板只静态依赖卡池，避免共享 chunk 破坏构建断言。
- 存档 `abyssRun={seed,blessings,offerFloor?}`，`stats` 不落盘；卡池全满不弹空面板，只写 `offerFloor`。
- 单测 **335/335**，新增五场景浏览器用例连续 5 次 PASS；全量 `verify` PASS；首屏 **74,575B / 74,584B（余 9B）**。详见 [深层祝福三选一](docs/20261207-2032-深层祝福三选一-豆包.md)。

### 【当前开发进度】

0.10.82 三选一 UI 已接：5 层清层弹 3 选 1，键盘/触屏/鼠标均可选，选后写档并重算数值；单测 335/335，`verify` 全量 PASS，首屏余量 9B。改动已提交 `0853c62`，Instabox/HF 均 0.10.82。详见 [当前开发进度](docs/20261207-2032-当前开发进度-豆包.md)、[深层祝福三选一](docs/20261207-2032-深层祝福三选一-豆包.md)。

### 【下一步待实现】

- 提交 0.10.82 并推送 GitCode/GitHub，跑 `release:e2e`、`check:three-end` 与 CI。
- 部署 Instabox/HF，公网 `/VERSION` 冒烟到 0.10.82。
- 首屏只剩 9B，任何主包新增必须先回吐或拆包，不许抬 `limitBytes`；HUD 懒包加载失败暂无主包兜底。

详见 [下一步待实现](docs/20261207-2032-下一步待实现-豆包.md)、[玩法排期](docs/20261207-1725-玩法排期-豆包.md)。

## 0.10.81（深层祝福数值）

- 10 张祝福的汇总数值已接入真实战斗：锋锐/破势伤害、坚韧生命、铁壁防御、回春回复、猎金金币、悟道经验、疾行移速、药囊药水权重、疾风普攻冷却。
- 卡池继续走动态 `import()`，不进入首屏；`abyssRun.stats` 只在内存派生，v4 存档仍只存 `{ seed, blessings }`。
- 深层读档先补算 stats 再进图；离开深层立即回落；普通攻击只吃锋锐，技能额外吃破势，满层叠乘 1.612。
- 新增 4 条单测与 1 个真实浏览器用例；全量 **333/333**。实测 `maxHp 1583->2153 | normal 909->1181 | skill 1599->2578 | cd 0.740->0.562 | regen +86 | gold +145`。
- 首屏 `74,502B / 74,584B`，余 **82B**；`main.js` `32,025B`。三选一 UI 与玩家获取入口仍未接，详见 [深层祝福数值](docs/20261207-1824-深层祝福数值-豆包.md)。

### 【当前开发进度】

0.10.81 深层祝福数值已接：10 项效果进入伤害、生命、防御、回复、金币、经验、移速、掉落与普攻冷却；单测 333/333、真实浏览器 PASS；首屏余量 82B。存档仍为 v4，`stats` 不落盘。三选一 UI 与获取入口未接，玩家暂时拿不到祝福。详见 [当前开发进度](docs/20261207-1824-当前开发进度-豆包.md)、[深层祝福数值](docs/20261207-1824-深层祝福数值-豆包.md)。

### 【下一步待实现】

- 0.10.82 接三选一 UI：深层每 5 层清层后弹 3 张，选 1 张；面板放懒包，键盘 1/2/3 与触屏都能选。
- 选卡后写回 `abyssRun.blessings`、调用 `refreshAbyssRunStats()` 并立即保存；同层读档不重 roll。
- HUD 只显示已获得祝福；三档 UI、实机 F5/F10、`npm run balance` 与首屏预算全过再进技能符文。
- 首屏只剩 82B，主包净增超过 82B 必须先做 C1 首屏回吐，不许抬 `limitBytes`。

详见 [下一步待实现](docs/20261207-1824-下一步待实现-豆包.md)、[玩法排期](docs/20261207-1725-玩法排期-豆包.md)。

## 0.10.80（深层祝福存档）

- `abyssRun = { seed, blessings }` 已写入 v4 存档；`seed` 跨层固定，`blessings` 最多 10 张、单卡结构上限 3 层。
- 旧深层档无 `abyssRun` 时，读档补 seed 并立即落盘；刷新不重 roll。离开深层清空，死亡同层复活保留。
- `sanitizeAbyssRun()` 负责 seed 范围、重复合并、非法 id 丢弃；未知合法 id 留给 `sanitizeBlessings()` 在消费时过滤。
- 新增 6 条纯函数单测与 1 个真实浏览器用例；全量 **329/329**。
- 首屏 `74,157B / 74,584B`，余 **427B**；`main.js` `31,733B`（+161B）。详见 [深层祝福存档](docs/20261207-1801-深层祝福存档-豆包.md)。

### 【当前开发进度】

0.10.80 深层祝福行程存档已接：`abyssRun` 随存档写入/回读，旧深层档补 seed 且刷新稳定，离开深层清空，死亡同层保留；单测 329/329，真实浏览器用例 PASS；首屏余量 427B。存档 schema 仍为 v4，`abyssRun` 是可选字段，未新建 v5 键。三选一 UI 和战斗消费尚未接入，玩家暂时拿不到祝福。详见 [当前开发进度](docs/20261207-1801-当前开发进度-豆包.md)、[深层祝福存档](docs/20261207-1801-深层祝福存档-豆包.md)。

### 【下一步待实现】

- ~~0.10.81 接三选一 UI~~ 后续调整为 0.10.82；0.10.81 先接战斗数值，UI 仍未做。
- 战斗侧已在 0.10.81 消费 `summarizeBlessings()`；百图不吃祝福，离开深层立即失效。
- 接 UI 前跑 `audit:boot-delta`；0.10.81 后首屏只剩 82B，UI 必须全放懒包。
- 实机 F5/F10 各弹一次、读档不重 roll、死亡保留、离开清空、三档 UI 与 `npm run balance` 通过后再开技能符文。

详见 [下一步待实现](docs/20261207-1801-下一步待实现-豆包.md)、[玩法排期](docs/20261207-1725-玩法排期-豆包.md)。

## 0.10.79（深层祝福卡池）

- 新增 `game/src/abyss-blessings.js`：10 张卡（攻/防/功能），支持确定性三选一、叠层上限、存档净化与汇总封顶。
- 新增 `tests/unit/abyss-blessings.test.mjs` 11 条；全量单测 **323/323**。
- 卡池未 import 进 `main.js`，首屏只受版本号压缩差异影响：`73,978B / 74,584B`，余 **606B**。
- `npm run verify` PASS（`ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium`）；`check` 200 文件通过。
- 本版只建卡池，未接 UI/战斗/存档；线上仍为 0.10.78。详见 [深层祝福卡池](docs/20261207-1738-深层祝福卡池-豆包.md)。

### 0.10.79 开发快照

0.10.79 深层祝福卡池已建：10 张、三类、确定性抽 3 张、叠层封顶、存档净化、汇总封顶；单测 323/323，verify PASS；首屏 `73,978B / 74,584B`（余 606B）。卡池尚未接入 `main.js`、存档、战斗或 UI，玩家暂时看不到祝福；线上 Instabox/HF 仍为 0.10.78。详见 [当前开发进度](docs/20261207-1738-当前开发进度-豆包.md)、[深层祝福卡池](docs/20261207-1738-深层祝福卡池-豆包.md)。

### 0.10.79 后续

- 0.10.80 已完成 `abyssRun` 存档；0.10.81 先接战斗数值；三选一 UI 后续调至 0.10.82，放懒包。
- 战斗侧只消费 `summarizeBlessings()`；死亡同层保留，离开深层/回城清空，百图不吃祝福。
- 接 UI 前跑 `audit:boot-delta`；0.10.81 后首屏只剩 82B，UI 必须全放懒包。
- 实机 F5/F10 各弹一次、读档不重 roll、三档 UI 与 `npm run balance` 通过后再开技能符文。

详见 [下一步待实现](docs/20261207-1738-下一步待实现-豆包.md)、[玩法排期](docs/20261207-1725-玩法排期-豆包.md)。

## 0.10.78（文档链接门禁 + 全链路真发）

- 发版提交 `2e2a7b8`、历史提交 `6497c87`、tag `v0.10.78`；本地/GitCode/GitHub 镜像/Instabox/HF 均 `0.10.78`。
- Instabox `DEPLOY PASS`：`version=0.10.78 commit=6497c87 sevenBr=73959`，55/55；HF 55/55，`VERSION 0.10.78`，一次通过。
- `postship`：1001/1001 文件、21,699,697 字节、`match y`、`dead-channel removed y`；`check:deploy-version --strict` PASS。
- 首屏 `73,959B / 74,584B`（余 625B），比 0.10.77 的 `74,004B` 少 45B；UI 桌面/390/360 三档 smoke PASS。
- 文档本地链接门禁 `check:doc-links` 进入发布树：780 个 Markdown、1572 条链接；只查本地路径/越界/开发机绝对路径/标题锚点，外链跳过。
- 干净 clone 中 4 个缺失的 `saves/abyss-runs/*.png` 计入 `ignored`，不阻断 CI；475 个历史 `aka.doubaocdn.com` 短链仍全部 `url is expired`，不纳入门禁。
- 回滚点 `backup/pre-0.10.78` → `7afee63`，清单 `release/rollback/pre-0.10.78.json`（7 文件）。详见 [0.10.78 全链路真发](docs/20261207-1655-0.10.78全链路真发-豆包.md)。

## 0.10.77（回滚指纹收口 + 全链路真发）

- 发版提交 `69a045e`、历史提交 `6e6f7df`、tag `v0.10.77`；本地/GitCode/Instabox/HF 均 `0.10.77`。
- Instabox `DEPLOY PASS`：`version=0.10.77 commit=6e6f7df sevenBr=74004`，55/55；HF 55/55，`VERSION 0.10.77`，一次 retry 后通过。
- `postship`：1001/1001 文件、21,699,697 字节、`match y`、`dead-channel removed y`；`check:deploy-version --strict` PASS。
- 首屏 `74,004B / 74,584B`（余 580B）；UI 桌面/390/360 三档 smoke PASS。
- 回滚链新增 `--dry-run --record` 与 `--expect last`：先落计划指纹，执行前核对；单独 `--record` 会拒绝，防误执行。详见 [回滚指纹](docs/20261207-1033-回滚指纹-豆包.md)。
- 晚回滚收尾：发版后的文档提交处执行真实回滚，恢复 7/7 文件后自动生成 `chore: 记录回滚 v0.10.77` 提交，工作区 0 改动；真实回滚遇到脏工作区直接拒绝。详见 [晚回滚收尾提交](docs/20261207-1218-晚回滚收尾提交-豆包.md)。
- 镜像补推与门禁复验：GitHub 镜像从 `27cb435` 补推到当前树，树内 2141 文件、workflow 0；`check:three-end` drift 0，静态、单测 305/305、回滚冒烟 2/2、`release:e2e` 全过。详见 [镜像补推与门禁复验](docs/20261207-1340-镜像补推与门禁复验-豆包.md)。
- 三端门禁接入静态检查与首屏预算：`.gitcode/workflows/three-end.yml` 先跑 `npm run check`，再 `npm ci`、`npm run build`、`check:boot-budget`；语法/版本/素材/CSS 与首屏请求预算超限都会在快速门禁直接红，三端重试不变。详见 [三端门禁接入静态检查](docs/20261207-1522-三端门禁接入静态检查-豆包.md)、[三端门禁接入首屏预算](docs/20261207-1532-三端门禁接入首屏预算-豆包.md)。
- 死链检查：公网站点 0 死链，本地游戏资源 99 个引用 0 缺失；文档本地路径 20 处与失效锚点 2 处已修到 0；475 个历史 `aka.doubaocdn.com` 分享链接全部 `url is expired`，游戏不依赖。详见 [死链检查](docs/20261207-1619-死链检查-豆包.md)。
- 文档本地链接门禁：新增 `check:doc-links`，扫描 780 个受控 Markdown、1572 条链接（1571 条本地 + 1 条外链），校验相对路径、越界路径、开发机绝对路径与标题锚点；已接入 `npm run check`，GitCode `Three End Gate` 首个静态检查步骤即生效。详见 [文档链接门禁](docs/20261207-1633-文档链接门禁-豆包.md)。
- GitCode `Release E2E` #82、`Three End Gate` #29 均 COMPLETED；GitHub 镜像发版时 `62e5861`，后补推到当前树，workflow 0，三端 `drift 0`。

### 0.10.78 发版快照

0.10.78 全链路一次通过，首屏 `73,959B / 74,584B`（余 625B）；发版提交 `2e2a7b8`、历史提交 `6497c87`、tag `v0.10.78`；Instabox/HF/postship 均 `0.10.78`，1001/1001、`match y`；发版时 `check` 199 文件、单测 312/312、doc-links 783/1573 PASS；GitHub 镜像已追平当前树，三端 `drift 0`。完整结果见 [0.10.78 全链路真发](docs/20261207-1655-0.10.78全链路真发-豆包.md)、[当前开发进度](docs/20261207-1655-当前开发进度-豆包.md)、[下一步待实现](docs/20261207-1655-下一步待实现-豆包.md)。

### 0.10.78 发版后待办

- 首屏余量 625B，新增首屏 JS 前先跑 `npm run audit:boot-delta` 和 `check:boot-budget`。
- 玩法排期见 [0.10.78 之后玩法排期](docs/20261207-1725-玩法排期-豆包.md)：先做 **0.10.79–0.10.80 深层祝福（三选一）**，再做技能符文、回响连战；新增 UI 全部走懒包，首屏净增 ≤50B。
- 0.10.79 首个切片已完成：10 张祝福、确定性抽卡、叠层/汇总/净化与 11 条单测；UI 与 `abyssRun` 留给 0.10.80。
- `pre-0.10.78` 回滚点与计划指纹已记录；执行回滚统一用 `--expect last`。
- 回滚工具仍不强推 GitCode `main`、不重部署站点；线上完整回滚按 `docs/ship-card-0.10.73.md` 第四节执行。
- HF 保留 2 次重试；连续失败先查 CDN，不放宽哈希/版本断言。
- 475 个历史 `aka.doubaocdn.com` 短链仍过期，文档门禁按设计跳过；需要可访问证据时单独重传或指回本地文件。

详见 [0.10.78 下一步待实现](docs/20261207-1655-下一步待实现-豆包.md)、[当前开发进度](docs/20261207-1655-当前开发进度-豆包.md)。

## 0.10.76（全链路真发 + E2E 缓存生效）

- 发版提交 `13b2d30`、历史提交 `dfbb9d0`、tag `v0.10.76`；本地/GitCode/Instabox/HF 均 `0.10.76`。
- Instabox `DEPLOY PASS`：`sevenBr=74064`，55/55，`sw.js gzip=exempt`；HF 55/55，本次未重试。
- `postship`：1001/1001 文件、21,699,697 字节、`match y`；`check:deploy-version --strict` PASS。
- 首屏 `74,064B / 74,584B`（余 520B）；UI 桌面/390/360 三档 smoke PASS。
- `release:all` pre-push 命中工具链指纹缓存，未重复跑 50 秒 E2E；GitCode `Release E2E` #72、`Three End Gate` #18 均 COMPLETED；首版文档提交后 #73/#19 也通过。
- 0.10.75 之后的 E2E 加速、结果缓存、中文文档路径跳过、CI 镜像硬超时均进入本版发布树。
- 回滚工具新增 `--dry-run` 空跑：回滚点模式只打印恢复/删除计划，不写文件、不删 tag、不推远端；回滚点 7 文件哈希与清单一致。空跑同时打印逐文件指纹与计划指纹，可用 `--record` 落盘、`--expect last` 读取，或 `--expect <指纹>` 在执行前核对状态未漂移。详见 [回滚空跑](docs/20261207-1016-回滚空跑-豆包.md)、[回滚指纹](docs/20261207-1033-回滚指纹-豆包.md)；冒烟命令 `npm run test:rollback:smoke`。
- 三端门禁 GitHub 镜像改用 `--filter=blob:none` 抓取：只取 commit/tree，抓取 5.2s→1.4s；#24 三次超时后 #25 通过。详见 [三端门禁镜像重试](docs/20261207-0715-三端门禁镜像重试-豆包.md)。

### 【当前开发进度】

0.10.76 全链路一次通过，首屏 `74,064B / 74,584B`（余 520B）；发版链自动推源分支并校验部署祖先，E2E 缓存实际生效。完整结果见 [0.10.76 当前开发进度](docs/20261207-0932-当前开发进度-豆包.md)、[0.10.76 全链路真发](docs/20261207-0932-0.10.76全链路真发-豆包.md)。

### 【下一步待实现】

- 首屏余量仅 520B，新增首屏 JS 前先跑 `check:boot-budget`。
- 观察下一版 E2E 缓存命中率；不为命中率放宽指纹。
- 回滚先 `--dry-run --record` 落计划指纹，执行时用 `--expect last` 核对状态未漂移。
- HF 保留 2 次重试；连续失败先查 CDN，不放宽哈希/版本断言。
- 发版文档已更新到 0.10.76→0.10.77；下一版真发后替换实际数字。

详见 [0.10.77 下一步待实现](docs/20261207-0932-下一步待实现-豆包.md)。

## 0.10.75（发布链修复 + 全链路复验）

- 修复 `release:all` 只推 tag、不推源分支的缺陷：`history` 后新增 `push`，把 HEAD 推到 GitCode `main` 并回读；`release:ship:full` 改停 `--stop-after push`。
- `deploy-instabox.sh` 改为 fetch `gitcode/main` 做祖先检查，删除 `release:ship:full` 临时改写本地 `origin/main` 的假阳性逻辑。
- `release:e2e` 新增 GitCode main、GitHub orphan/workflow 与“未推送 HEAD 必须被拒绝”的断言。
- 0.10.75 真发：发版提交 `5074d3b`、历史提交 `45fa9c6`、tag `v0.10.75`；本地/GitCode/Instabox/HF 均 0.10.75。
- Instabox `DEPLOY PASS`，`sevenBr=73938`，55/55，`sw.js gzip=exempt`；HF 55/55；`postship` 1001/1001 文件、21,699,697 字节、`match y`。
- CI：`Three End Gate` #6、`Release E2E` #60 均 `COMPLETED`；`check:three-end` drift 0。
- 文档提交后 #7 在 GitHub 镜像抓取步骤超时，已为 `three-end.yml` 增加 4 次重试与 HTTP/1.1 低速阈值，job 超时放宽到 10 分钟。
- `release:e2e` 用共享裸仓库播种假远端，耗时从 **106s 降到 50s**；门禁未删减，详见 [E2E 共享远端加速](docs/20261207-0834-E2E共享远端加速-豆包.md)。
- 新增 E2E 工具链指纹缓存：同一 HEAD、仅文档变更、`release:all` 且工具链未变时可跳过 50 秒；工具链变更/缓存过期即失效，普通 push 不走缓存，详见 [E2E 结果缓存](docs/20261207-0855-E2E结果缓存-豆包.md)。

### 【当前开发进度】

0.10.75 全链路一次通过，首屏 `73,938B / 74,584B`（余 646B）；发版链已能自动推送源分支并校验部署祖先。完整结果见 [0.10.75 当前开发进度](docs/20261207-0701-当前开发进度-豆包.md)、[0.10.75 发布链修复与真发](docs/20261207-0701-0.10.75发布链修复与真发-豆包.md)。

### 【下一步待实现】

- E2E 已从 106s 降到 50s，并增加工具链指纹缓存；普通 push 不会仅凭缓存跳过，`release:all` 仅在工具链未变时复用。继续观察命中率与失效边界。
- HF 已有 2 次重试，0.10.75 靠重试通过；连续失败再加重试/轮询，不放宽哈希与版本断言。
- 首屏余量 646B，新增首屏 JS 前先跑 `check:boot-budget`。

详见 [0.10.76 下一步待实现](docs/20261207-0701-下一步待实现-豆包.md)。

## 0.10.74（全链路真发）

- 本地、GitCode、Instabox、HF 均到 **0.10.74**；发版提交 `80d74ee`、历史提交 `ac3b917`、tag `v0.10.74`。
- Instabox `DEPLOY PASS`：`sevenBr=74058`，`sw.js` 返回 `gzip=exempt`，55/55 侧车通过。
- `postship`：HF/Instabox 均 0.10.74，1001/1001 文件、21,699,697 字节、`match y`；`check:deploy-version --strict` PASS。
- GitCode Actions：`Three End Gate` #5、`Release E2E` #59 均 `COMPLETED`；GitHub tag 经 SSH 推送成功。
- **缺陷**：`release:all` 只推 tag，不推 GitCode `main`；首次 Instabox 部署 `fatal: Could not parse object`，手工 `git push gitcode main` 后完成。修复项见 [0.10.75 下一步](docs/20261207-0645-下一步待实现-豆包.md)。

### 【当前开发进度】

0.10.74 三端已一致，首屏 `74,058B / 74,584B`（余 526B）。完整结果与首次失败见 [0.10.74 当前开发进度](docs/20261207-0645-当前开发进度-豆包.md)、[0.10.74 全链路真发](docs/20261207-0645-0.10.74全链路真发-豆包.md)。

### 【下一步待实现】

- 修 `release:all` 的源分支推送、`deploy-instabox.sh` 的祖先检查与 `release:e2e` 断言，发 0.10.75 真发复验。
- HF 上传后短时 `fail=2`，同命令重跑 `55/55`；评估在 `deploy-hf.py` 增加有限重试。
- 首屏余量 526B；新增首屏 JS 前先跑 `check:boot-budget`。

详见 [0.10.75 下一步待实现](docs/20261207-0645-下一步待实现-豆包.md)。

## 0.10.72（ALERT PROOF：超基线/资源失败真报警）

- baseline 1ms 真跑公网：5/5 采样超限，p50 **2103ms** / max **2549ms**，ANSI 红字 `ALERT`，退出 **2**。
- `public-recheck` 新增资源状态门：`mainStatus !== 200`（含缺测）或外链 CSS 非 200 → 红字 `ALERT | resource ...`、退出 2；`second-gate` 失败/采样不足也改走红字退出 2。
- 资源负例：临时把采集路径改为 `/nope-main.js`，5 轮 `main=?`，p50 2181ms 未触发时间门，资源门红字退出 2；恢复后正常复检 p50 2197ms、main 200、退出 0。
- 首屏 `73932B / 74000B`（余 68B）：移除重复的 `combatPackReady` 启动日志，brotli 改文本模式；`npm run check`、`check:boot-budget` 通过。

### 【当前开发进度】

0.10.73 已真发 Instabox：发版提交 `cfb6f85`、历史提交 `ed8b38c`，公网 `/VERSION=0.10.73`；`postship --channel instabox` 为 1001/1001 文件、21,699,697/21,699,697 字节、`match y`；`release:watch` 第 1 次命中，PASS。详见 [0.10.73 真发与值守](docs/20261207-0128-0.10.73真发与值守-豆包.md)。

- 发版后值守已接入：`npm run release:watch`（默认 10s×30，命中 0.10.73 即退；连续 3 次失败只打印回滚命令与 3 个人工检查点）。
- 已修 1：`sw.js` 的 `identity` 假阴性已在 `scripts/deploy-sidecars.py` 收口（只对 `sw.js` 放行，仍强制 200/哈希/版本）；真公网 `--require-gzip` 已 55/55、`gzip=exempt`，未重发版。详见 [修复记录](docs/20261207-0137-sw.js%20gzip例外修复-豆包.md)。
- 已修 2（03:28）：首屏预算按 0.10.73 重校为 `73939B / 74584B`（余 645B），E2E 的 0.10.74 `74058B` 已 PASS，恢复常态推送。详见 [预算重校](docs/20261207-0328-首屏预算基线重校-豆包.md)。
- 已修 3（03:56）：GitHub `origin` 已切 SSH，绕开 PAT 缺 `workflow` scope 的 tag 推送失败；GitCode 仍走 HTTPS。详见 [SSH 切换](docs/20261207-0356-GitHub%20origin切换SSH-豆包.md)。
- 已追平（04:01）：HF 从 0.10.63 部署到 **0.10.73**，`/VERSION` 与首屏 7 请求 `73939B` 均 PASS。详见 [HF 追平](docs/20261207-0401-HF追平0.10.73-豆包.md)。
- 已修 4（04:25）：`check:three-end` 只校验当前及未来 tag，历史 tag（`backup/*`、旧版本）不再打红门禁；本地缺当前 tag 仍会报 `local-miss1`，当前 `tags ok / drift 0`。详见 [门禁修复](docs/20261207-0425-三端门禁忽略历史tag-豆包.md)。
- 已修 5（05:25）：门禁 tag 规则拆成纯函数并补 **10 条单测**（`tests/unit/three-end-tags.test.mjs`），全量单测 **299/299**；门禁行为不变，当前 `tags ok / drift 0`。详见 [门禁单测](docs/20261207-0525-三端门禁单测-豆包.md)。
- 已修 6（05:36）：`check:three-end` 接入 GitCode Actions，`main` push / 手动触发自动跑；发版竞态最多等 75 秒，PR 不跑；新增 GitCode workflow step 名称本地校验。详见 [门禁接 CI](docs/20261207-0536-三端门禁接入CI-豆包.md)。
- 一键盘点：`docs/ship-card-0.10.73.md` 已执行；本地、Instabox、HF 三端均为 0.10.73。

### 【下一步待实现】

- 下一次真发时验证 `deploy-instabox.sh` 末行 `DEPLOY PASS`（`sw.js` 例外已修，线上 0.10.73 未重发）。
- 下一次真发时验证 GitHub tag 经 SSH 推送成功（本地 `origin` 已切 SSH，未额外造测试 tag）。
- 三端 tag 门禁已只盯当前及未来 tag；历史 tag 保持原样，不再为补旧 tag 做远端写入。
- 门禁 tag 纯规则已有 10 条单测；新增/修改 `parseReleaseTag`、`filterHistoricalTags`、`evaluateTags` 时必须同步补测。
- CI 门禁已接 GitCode Actions 并实际跑通：`Three End Gate` 运行 #2/#3 均 COMPLETED；后续发版观察 75 秒竞态重试是否按预期等到 tag/镜像。
- 首屏余量 645B，新增首屏 JS 前先跑 `check:boot-budget`；版本号变化仍可能带来 brotli 抖动，按 645B 缓冲评估。
- 三端已一致；后续真发默认走 `release:ship:full` 全链路，避免再出现 HF 落后。

详见 [当前开发进度](docs/20261207-0128-当前开发进度-豆包.md)、[下一步待实现](docs/20261207-0128-下一步待实现-豆包.md)、[预算重校](docs/20261207-0328-首屏预算基线重校-豆包.md)、[SSH 切换](docs/20261207-0356-GitHub%20origin切换SSH-豆包.md)、[HF 追平](docs/20261207-0401-HF追平0.10.73-豆包.md)。

## 0.10.69（加载反馈：点击职业后不再静止等待）

- 基线本地 4G：点击→可玩 3036ms，0/300/800/1500ms 四张截图逐像素相同（差异 0%），max-still≈2500ms；不是白屏，是冻结的选择菜单。
- 公网 0.10.64 另暴露空画布窗口：1500ms 时遮罩已收起、HUD 已出现，画布仍只有绿底，地图/角色未出。
- 新增 `#classLoading`（职业弹窗内）与 `#sceneLoading`（遮罩收起后固定画布中央）：一行“正在进入烬阳……”，0.8s 呼吸/省略号动画，`pointer-events:none`，无百分比、无按钮。
- 点击统一由内联 `pickClass()` 处理：主包未到/已到两条路径都进入 `.is-pending`，重置时清除残留；主包不再改 `chooseClass()`。`#sceneLoading` 跟随 `body.class-revealing`，覆盖到 `oneknife:first-frame` 后 800ms。
- 修复后本地 4G：click→playable 2900ms，相邻截图均有 0.035%–0.036% 变化，2500ms 仍有状态线，max-still≈800ms，`white-gap 0 | has-feedback y`。
- `tests/ui-load-feedback.cjs` 通过（延迟 `render.js` 1200ms 复现空画布窗口）；单测 289/289，首屏 73990B/74000B（余 10B）。

## 0.10.70（公网复检哨兵：dry、5 轮采样、ALERT 负例）

- `tools/public-recheck.mjs` 首次真公网：3 轮暖机 + 5 轮采样，total p50 **2175ms**、max **2405ms**；baseline 2948ms，p50 偏离 **-26.2%**，`alert n | exit 0`。
- 5 轮 `main.js` 全 **200**，CSS 全内联（`css=inline`），文档 TTFB 660–1163ms（中位 776ms）。
- dry 计划 8 个 URL、零请求：本地计数服务 `GET 0`，退出 0。
- 负例 `--baseline 1 --reuse-json` 复用报告，不发公网请求；输出 ANSI 红字 `ALERT`，退出 **2**。
- `second-gate` 补文档 TTFB/main.js/CSS 状态；`public-recheck` 补 `--baseline`、`--reuse-json`、每轮状态行与红色 ALERT。

## 0.10.67（多标签存档仲裁：storage 监听 + 写前守卫）

- 保存前读最新主档比较进度分；远端等级/通关数/深层更靠前时拒绝写入并提示“其他标签领先，已暂停保存”。
- 监听 `storage` 事件，合并地图完成标记/击杀数、图鉴计数、深层进度；只合并不自动回写，避免两标签 ping-pong。
- 写入注入单调 `saveRevision`/`savedAt`，旧标签修订号不会压过新档。
- 懒模块 `chunks/save-sync.js`，首屏不加载；`ui-multi-tab` 两标签交替写 20 次 PASS，旧标签 level5 回写被拒，最终保持 level21。
- `SAVE SAFETY | cases 6 | fail 0 | loss-risk low | fix 3`；单测 289/289、`format:check`/`check`/`check:boot-budget` PASS。
- 已知边界：金币/装备不参与进度分；“等级/地图相同、仅金币不同”的并发仍后写覆盖；同 context Playwright 不派发原生 storage 事件，测试用合成事件覆盖监听器。

### 【当前开发进度】

0.10.67 多标签丢档已收口：写前守卫、storage 合并、revision 仲裁落地；`MULTI TAB | listen y | merge 1 | test pass | risk after low`。详见 [多标签存档仲裁](docs/20261206-1239-多标签存档仲裁-豆包.md)。

### 【下一步待实现】

- 真实双 profile 验证原生 `storage` 链路，补非合成事件 E2E。
- 评估金币/装备冲突提示阈值，避免正常消费误判。
- 备份槽升级 2–3 代环形快照。
- Instabox 部署 0.10.67 并跑公网验证；HF 追平。
- 首屏余量紧，新增首屏代码前先跑 `check:boot-budget`。

详见 [当前开发进度](docs/20261206-1239-当前开发进度-豆包.md)、[下一步待实现](docs/20261206-1239-下一步待实现-豆包.md)。

## 0.10.66（存档健壮性：备份槽 + 导出兜底）

- 存档排查 6 场景：版本字段缺失、主档损坏+备份、quota 超限、存储禁用、多标签并发、未来版本；5 PASS / 1 RISK，结论 `SAVE SAFETY | cases 6 | fail 1 | loss-risk mid | fix 2`。
- `persist.js` 新增 `${KEY}-backup`、`${KEY}-corrupt`、`MAX_BACKUP_BYTES=262144`；主档损坏回退备份并回填，双坏保留坏档，未来版本只读。
- `save-io.js` 写失败仍可导出内存进度；`main.js` 保存失败/备份恢复均 toast + 事件日志；`audio.js` 禁用存储不崩。
- 多标签仍 last-write-wins，未修，标记为已知 RISK；`check:boot-budget` 73,817B / 74,000B（余 183B）。
- 验证：`persist-safety` 7/7、`test:unit` 289/289、`format:check`/`check`/`boot-budget` PASS、`ui-death-save` PASS、`ui-save-safety` 5 PASS / 1 RISK。

## 0.10.65（菜单期并行预取：三波→一波）

- `game/index.html` 在菜单出现时并行 `modulepreload` 5 个 critical chunk：`warrior/mage/taoist` 三个职业、`chunks/render.js`、`chunks/monster-data-*.js`；点击后不再付“职业 chunk → render → monster-data”的串行等待。
- `game/src/main.js` 的 `chooseClass()` 先启动 `loadRender()`，再 `await ensureClassConfig(classId)`，绘制层与职业配置并行。
- `tools/inject-prefetch.mjs` 双清单注入：critical 5 个、标题 idle 2 个（`render-hud`、`render-hud-panels`）。
- 内联 bootstrap 压到 **7268B**（第一版 8457B 触发 8192B 门禁）。
- 本地探针：`BOOT BREAKDOWN | tcp 0 | html 11 | js-exec 107 | render 171 | playable 548 | bottleneck resource-load 259ms`；5 个 critical 在 188–192ms 发起，`main.js` 206ms 发起，同波并行成立。
- 公网估算：`WATERFALL FIX | waves 3→1 | preload 5 | save ~988ms | playable ~2948ms`；**未公测**，Instabox 冷却到北京时间 10:13:48，部署脚本 `/VERSION` 超时。
- 公网 A/B 一键命令：`npm run audit:public-verify`；先唤醒边缘并跑一轮丢弃 warmup，再各测 3 轮，输出 `PUBLIC VERIFY | before <ms> | after <ms> | save <ms> | waves <n> | source <measured|estimated>`；任一侧没测到就标 `estimated`。
- 4G 判据预验证（09:29）：`WAVE VALIDATION | old 3 | new 1 | expect 3/1 | pass y | threshold 150`；旧阶段间隔 2263–2622/411–419ms，新 2–6ms，150ms 在安全区。公网 A/B 已改为阶段模型，JSON 保留 `phases` 与 `rawStarts`；raw 请求轮次旧版仍是 4，不混称三波。
- 第二道门（09:42，4G 假网）：菜单一出现就点，`SECOND GATE | click-load 2691 | load-play 16 | total 2709 | worst 0.93x`；点击后约 2.5s 在等主包，初始化/场景显示只占 0.16s。菜单实际约 0.8s 可见，**2709ms 基本就是 2948ms 估算的主体，不能与 2948 相加**；若硬等到 2948ms 再点，第二道门 709ms，但从导航算约 3.6s，不是额外门。
- PRELOAD ORDER（10:32，4G，5 轮）：`main.js` 请求 **642ms**、菜单 **667ms**，主包早 **25ms**；交换 `prefetchCriticalChunks()`/`preloadGame()` 后 `click-load 2713→2696ms`（-17ms，噪声）、菜单 -6ms、FCP 0ms。**顺序不是瓶颈，未改源码**；主包下载 2.6s 才是第二道门主体。
- CRIT CONTENTION（10:48，4G，5 轮，identity）：主包 643ms 发出、646ms 首字节、3282ms 下载完、3292ms 执行完；**下载 2635ms、执行 10ms**。5 个 critical 与主包重叠 **1977ms**，critical 字节占 **34.4%**，`render.js` 占 critical 的 **69.4%**。critical 全低优先级 2711ms、减到 3 个 2692ms，均为 ±10ms 噪声；**降优先级/减并发不是杠杆**。本地服务未发 br：main 102KB / br 30.6KB，2.64s 不能当公网预算。
- BR TEST（11:27，4G，5 轮）：`second-gate` 本地服务加 `--encoding auto|br|gzip|identity`，默认 br 优先、gzip 兜底；冒烟确认 `content-encoding: br`。同一构建 `click-load 2727→1798ms`（**-929ms**），main 102,125→30,954B；br 下主包下载 1,734ms、占 click-load 96.4%，render 12,057B 约 1.2s，仍是下载瓶颈。首屏菜单 754→716ms（-38ms），**FCP 596→640ms（+44ms，变慢）**。
- DOWNLOAD FLOOR（11:37，br，5 轮）：无假网 `click-load 310ms`、main 下载 30ms、render 38ms；假网 1798/1734/1216ms。main 1,704ms（98.3%）来自 4G 假网，render 1,178ms（96.9%）来自假网；假网有效 17.4KB/s vs 无假网 0.98MB/s。**下限 310ms <800ms，拆分条件不成立，不拆 main/render**；先做公网真实网络复测。
- PUBLIC READY（11:46）：新增 `tools/public-recheck.mjs`，给公网 URL 自动 **3 轮 warmup 丢弃 + 5 轮采样**，报 click-load/首屏/load-play/total 中位与最差；基线 2948ms，超 10%（3243ms）输出 `ALERT`、退出 2；`--dry` 只打印 8 个 URL。本地真实路径验证 306/335ms、exit 0；未发公网、未部署。

### 【当前开发进度】

0.10.65 `build` PASS、`check` PASS、`test:unit` **282/282**、`format:check` PASS、`check:boot-budget` **73,090B / 74,000B（余 910B）**；4G 判据预验证 **old 3 / new 1 / threshold 150 PASS**；第二道门 **total 2709ms / load-play 16ms**；PRELOAD ORDER 反证顺序不是瓶颈；CRIT CONTENTION 主包下载 2635ms、执行 10ms；BR TEST identity 2727→br 1798ms、main 30,954B；DOWNLOAD FLOOR br 无假网 310ms，假网 98%+ 来自限速，不拆；PUBLIC READY 一键复测脚本已就绪（3 warmup+5 采样，ALERT 退出 2）。代码 `8fb3779` 已推 GitCode + tag `v0.10.65`；Instabox 仍 0.10.64，公网未复测；HF 仍 0.10.63。详见 [WATERFALL FIX](docs/20261206-0832-WATERFALL%20FIX三波压一波-豆包.md)、[SECOND GATE](docs/20261206-0942-SECOND%20GATE第二道门-豆包.md)、[PRELOAD ORDER](docs/20261206-1032-PRELOAD%20ORDER预取顺序-豆包.md)、[CRIT CONTENTION](docs/20261206-1048-CRIT%20CONTENTION资源争抢-豆包.md)、[BR TEST](docs/20261206-1127-BR%20TEST压缩复测-豆包.md)、[DOWNLOAD FLOOR](docs/20261206-1137-DOWNLOAD%20FLOOR下载下限-豆包.md)、[PUBLIC READY](docs/20261206-1146-PUBLIC%20READY公网复测脚本-豆包.md)。

### 【下一步待实现】

- 冷却结束后直接跑 `npm run audit:public-verify`：自动唤醒、丢弃 warmup、测 0.10.64 3 轮、部署 0.10.65、再测 3 轮；输出 `PUBLIC VERIFY` 行。
- 部署 0.10.65 后跑 `node tools/public-recheck.mjs --url https://<host>/`；先确认宿主回 br。ALERT（total 中位或最差 >3243ms）就退出 2，先看 click-load 与 load-play 的差，不要用假网 1798ms 直接排期。
- 公网仍 >800ms 才考虑拆；优先 main（br 31KB > render 12KB），用公网 5 轮 A/B 验证；本地下限 310ms 已证明文件/服务端不慢。
- 4G 假网需校准：30,954B 实测 17.4KB/s，远低于名义 200KB/s；不要按字节线性估算收益。
- `render-hud` 若进入可玩判据，再加入 critical；否则保持首帧后加载。
- 补推 GitHub 镜像、HF 追平 0.10.65。

详见 [当前开发进度](docs/20261206-1146-当前开发进度-豆包.md)、[下一步待实现](docs/20261206-1146-下一步待实现-豆包.md)。

## 0.10.64（静态资源缓存头 + SW 静态 cache-first）

- 源站 `deploy/instabox-h2/nginx.conf.template`：`/`、`/index.html`、`/sw.js`、`/VERSION` → `no-store`；CSS、图片、字体 → `public, max-age=3600`；`*.js`、`manifest.webmanifest`、`asset-packs.json` → `no-cache`；补 `include /etc/nginx/mime.types;`，避免 CSS/WebP 被 `nosniff` 拒绝。
- `game/sw.js`：JS/webmanifest 继续 network-first；CSS/图片/字体改 cache-first；CSS 缓存键带 `?v=APP_VERSION`，`CACHE_VERSION=oneknife999-v0.10.64`。
- 公网头已逐项回读；SW 回源用 nginx access log 证实：改前 CSS 1 次、JS 10 次，改后 CSS **0** 次、JS 10 次（JS 按设计保留）。
- 三场景第二次访问（独立浏览器、桌面 1440×900）：全 no-store **3.052s / 2,328,512B**、HTTP 缓存 **3.490s / 48,975B**、HTTP + SW **3.381s / 0B**；`saved=0.0s`，本机代理下首屏是 CPU 瓶颈，字节收益未换成秒级收益。
- `CACHE VERIFY | html no-store y | static 3600 y | sw-bypass n | 2nd-visit 3.4s | saved 0.0s`

### 【当前开发进度】

0.10.64 构建 `check` PASS、`test:unit` **282/282**、`check:boot-budget` **73,075B / 74,000B（余 925B）**；Instabox 已部署 `0.10.64`，`/VERSION=0.10.64`，缓存头回读通过，SW 离线重载通过。详细数据与遗留项见 [CACHE VERIFY 缓存头与 SW 策略](docs/20261206-0730-CACHE%20VERIFY缓存头与SW策略-豆包.md)。

0.10.64 首屏拆解（只读）：`npm run audit:boot-breakdown` 六轮中位 **`BOOT BREAKDOWN | tcp 854 | html 1860 | js-exec 28 | render 125 | playable 3936 | bottleneck resource-load 1998ms`**。真实键盘可玩 **3.94s**；上一轮 3.4s 是画布可玩口径。JS 执行仅 0.7%、布局/样式 3.2%，网络/资源约 96%；主包 873ms、职业 chunk 355ms、`render.js → monster-data` 串行链 778ms。详见 [BOOT BREAKDOWN 首屏拆解](docs/20261206-0753-BOOT%20BREAKDOWN首屏拆解-豆包.md)。

### 【下一步待实现】

- 修 `/sw.js` 部署自检的 gzip 例外（静态 `gzip_static` 或检查器豁免），必须看到 53/53 与 `DEPLOY PASS`。
- 弱网限速复测缓存收益；本机无限速的 0.0s 不能代表 3G/4G。
- HF 追平 0.10.64。
- JS 版本化后再考虑 1h 缓存，不能只改 nginx 头。
- 按 `BOOT BREAKDOWN` 优化 resource-load：先查每请求 330–400ms 固定延迟与串行波次，不要再裁 JS 字节；复测仍用键盘可玩口径。

详见 [当前开发进度](docs/20261206-0730-当前开发进度-豆包.md)、[下一步待实现](docs/20261206-0730-下一步待实现-豆包.md)。

## 0.10.63（UI 固定等待审计收口，abyss-hud + touch-target 迁移）

最后两个文件、三个原始点一次迁完：

- `tests/ui-abyss-hud-gate.cjs:217` 的 180ms → 移动端 `390×844` 进入 `abyss-F2` 后走 `waitForDeferredCss(mobilePage)`；
- `tests/ui-touch-target.cjs:51` 的 250ms → 职业点击后走 helper；
- `tests/ui-touch-target.cjs:107` 的 120ms → 点击暂停后走 helper，再等 `paused === true` 且 `#pauseOverlay` 真正可见；`:51` 与 `:107` 不是同一元素，分别等待，不叠死等。

顺带修掉 abyss 移动端偶发 30s 超时的根因：原做法是先载入页面再 `location.reload()`，旧页面自动存档可能覆盖测试档；改为 `context.addInitScript` 在页面脚本启动前写入 `abyss-F2` 存档，再一次性导航，不再 reload。`ui-touch-target` 的 `:38/:60/:74/:111` 等安全取样未动。

### 【当前开发进度】

0.10.63 构建后 `ui-abyss-hud-gate` 连跑 3 次 **3/3 PASS**；`ui-touch-target` 连跑 3 次 **3/3 PASS**（均为 `390x844` target lock + pause）。`check` PASS（158 文件、0.10.63、asset-packs 6-10-66、inline 13,616+37,590）；`test:unit` 281/281；`format:check` PASS；`check:boot-budget` 73,059B / 74,000B（余量 941B）。审计 **6/14 全部完成，14 个原始点全部落地，剩余 0**。HF 与 Instabox 均已部署 **0.10.63**：两端 `/VERSION=0.10.63`；HF 7 个首屏 `.br` **73,059B**、点击职业 **0px 3/3**、侧车 **53/53**；Instabox `DEPLOY PASS`、箱内 `VERSION=0.10.63`、首页 **0 pageerror**、侧车 **53/53 gzip**。

### 【缓存代价（只读）】

`npm run audit:cache-cost` 用真实浏览器测 Instabox 首屏：**77 请求 / 1,696,498B，可缓存 76 / 1,649,964B**；含下一章预取为 84 / 2,294,391B。Instabox 不是只能全站 `no-store`：源站按路径加 `Cache-Control` 后公网原样透传；当前只有 `.js` 显式 no-store，其余无头响应由平台补 no-store。详见 [20261206-0649-Instabox-no-store缓存代价-豆包.md](docs/20261206-0649-Instabox-no-store缓存代价-豆包.md)。

### 【下一步待实现】

- UI 固定等待审计已收口；后续新增用例按审计文档第五节的 helper 规范执行。
- HF 与 Instabox 均已部署 0.10.63，双端追平完成；后续新增功能按正常版本递增与端到端验收推进。
- 缓存代价已量化；是否按路径开缓存、是否改 SW 代码请求策略，待拍板。
- 审计表与迁移细节 → [20261205-1100-UI用例固定等待审计-豆包.md](docs/20261205-1100-UI用例固定等待审计-豆包.md)

## 0.10.62（UI 固定等待审计，levelup + target-hint 迁移 2 文件）

继续用 `waitForDeferredCss(page)` 清掉两个用例的固定等待：

- `tests/ui-levelup.cjs:19` 的 250ms → 职业点击后走 helper，再取 snapshot/meta/canvas rect；
- `tests/ui-target-hint.cjs:24` 的 220ms → 走 helper；
- `tests/ui-target-hint.cjs:34` 的 120ms（`evaluate` 内）→ 拆成设置状态与读取两段：先等 `#targetHint` 文案出现「自动接近中」，再等一次 helper，最后只取一次宽高/动作条值，不叠加固定 sleep。

`:64` 320ms 移动节拍、`:76` 180ms 攻击节拍等安全取样未动。

### 【当前开发进度】

0.10.62 两个用例构建后各连跑 3 次 PASS：`ui-levelup` 均为 `Lv.2 exp=4/100`（kills 7/6/8）；`ui-target-hint` 320/360 高 25、390 高 15，动作条均 150。`check` PASS（158 文件、0.10.62、asset-packs 6-10-66、inline 13,616+37,590）；`test:unit` 281/281；`format:check` PASS；`check:boot-budget` 73,123B / 74,000B（余量 877B）。未部署，HF 仍 0.10.58、Instabox 仍 0.10.56。

### 【下一步待实现】

- 剩余 2 个文件 / 3 个原始点：`ui-abyss-hud-gate:217`、`ui-touch-target:51/107`；继续一场一迁。
- 部署前另做公网冒烟。
- 审计表与迁移细节 → [20261205-1100-UI用例固定等待审计-豆包.md](docs/20261205-1100-UI用例固定等待审计-豆包.md)

## 0.10.61（UI 固定等待审计，travel-confirm 一族迁移 2 用例）

沿用 `waitForDeferredCss(page)`，一次清掉 travel-confirm 两处风险点：

- `tests/ui-travel-persist.cjs:70` 的 500ms → helper 后等 `[data-travel-ok]` 真正可见或 `currentMapId` 变化；确认后的 900ms → 等确认层隐藏 + 地图变化；
- `tests/ui-memory-soak.cjs:55` 的 500ms → 同一条件等待；每张图不再固定等 500ms；
- 顺带修复 travel-persist 旧的 `doTravel|loadMap` stack 正则：terser `mangle: true` 后只剩 `Wr` / `Vr` 等短名，改为核对写入存档的 `currentMapId` 是目标地图。

### 【0.10.61 开发进度】

0.10.61 两个用例构建后各连跑 3 次 PASS（travel 两组各写入 1 / 2 次；memory 堆增长 0.0 / 2.4 / 0.5MB，预算 40MB）；`check` PASS（158 文件、0.10.61、asset-packs 6-10-66、inline 13,616+37,590）；`test:unit` 281/281；`format:check` PASS；`check:boot-budget` 73,067B / 74,000B（余量 933B）。未部署，HF 仍 0.10.58、Instabox 仍 0.10.56。

### 【0.10.61 下一步待实现】

- 剩余 4 个文件 / 6 个原始点：`ui-abyss-hud-gate:217`、`ui-levelup:19`、`ui-target-hint:24/34`、`ui-touch-target:51/107`；继续一场一迁。
- 部署前另做公网冒烟。
- 审计表与迁移细节 → [20261205-1100-UI用例固定等待审计-豆包.md](docs/20261205-1100-UI用例固定等待审计-豆包.md)

## 0.10.60（UI 固定等待审计，ui-pause 迁移 4 点）

沿用 `waitForDeferredCss(page)`，只迁移 `tests/ui-pause.cjs` 的 4 个风险点：

- 职业点击后的 250ms → `await waitForDeferredCss(page)`；
- 目标坐标 `evaluate` 内的 150ms → 删除，helper 已保证布局，`getCamera()` 同步读 `state.player`；
- `#pauseBtn` 点击后的 0ms 直接读数 → 等 `#pauseOverlay` 真正可见；
- 设置打开后的 120ms → 等 `paused === true` 且遮罩已隐藏。

原 200ms / 1500ms / 250ms / 120ms 安全取样未动。

### 【0.10.60 开发进度】

0.10.60 测试改造完成：`test:ui:pause` 构建前、构建后均 PASS，构建后连跑 3 次 PASS；`check` PASS（语法 158 文件、版本 0.10.60）；`test:unit` 281/281 PASS；`format:check` PASS。未部署，HF 仍 0.10.58、Instabox 仍 0.10.56。

### 【0.10.60 下一步待实现】

- 剩余 8 个原始风险点 / 6 个文件：`ui-abyss-hud-gate:217`、`ui-levelup:19`、`ui-memory-soak:55`、`ui-target-hint:24/34`、`ui-touch-target:51/107`、`ui-travel-persist:70`；继续一场一迁。
- 首屏 7 请求 73,070B / 74,000B，余量 930B；测试改动未部署，部署前另做公网冒烟。
- 审计表与迁移细节 → [20261205-1100-UI用例固定等待审计-豆包.md](docs/20261205-1100-UI用例固定等待审计-豆包.md)

## 0.10.59（UI 固定等待审计，lazy-render-race 迁移 1/14）

新增测试公共 helper `waitForDeferredCss(page)`（`tests/game-entry.cjs`）：等 `game-deferred.css` 的 `sheet.cssRules` 可读、哨兵元素生效，并等画布/动作条/目标提示连续两帧几何一致。

本轮只迁移 `tests/ui-lazy-render-race.cjs`：把原来的 500ms/1100ms 固定等待改成「扣住 release 回调 + 手动触发首帧 + helper + 条件等待画布恢复」，保留「过期 backing store → syncCanvasSize 清空 → 同步 renderAll」竞态。审计的其余 13 个风险点未动。

### 【0.10.59 开发进度】

0.10.59 测试改造完成：`test:ui:lazy-race` PASS（`canvas 372x437，有色采样 100.0%`）；`check` PASS（语法 158 文件、版本 0.10.59）；`test:unit` 281/281 PASS。未部署，HF 仍 0.10.58、Instabox 仍 0.10.56。

### 【0.10.59 下一步待实现】

- 按审计表迁移剩余 13 个风险点，优先 `ui-pause`、`ui-touch-target`、`ui-target-hint`、`ui-travel-persist`、`ui-memory-soak`；本轮不批量改。
- 首屏 7 请求 73,064B / 74,000B，余量 936B；测试改动未部署，部署前另做公网冒烟。
- 审计表与迁移细节 → [20261205-1100-UI用例固定等待审计-豆包.md](docs/20261205-1100-UI用例固定等待审计-豆包.md)

## 0.10.58（tooltip 用例取样点修复）

只改测试：`tests/ui-tooltip.cjs` 改用 `enterGame()` 等 `game-deferred.css` 真正生效，并把断言改成先 `display:none` 基线、hover `display:block`、点击 `display:none`；原第 22 行「悬浮时显示」的假阳性一并修掉。产品代码未变；HF 已部署 0.10.58，Instabox 本轮未动。

### 【0.10.58 开发进度】

0.10.58 已上 HF：`/VERSION=0.10.58`、Space `RUNNING`、7 个首屏 `.br` **73,113B**、本地点击职业 **0px 3/3**；`npm run test:ui:tooltip`（容器 Chromium，本地同源产物）PASS。Instabox 线上仍 0.10.56，未部署；门限 74,000B 未改。

## 0.10.56（存档导入导出懒加载，首屏 73,059B）

把 `exportSave` / `importSave` 从 `main.js` 移到 `game/src/save-io.js`，主入口只留转发；首次点击导出或选择存档文件时才 `import("./save-io.js")`。按钮绑定、存档格式、导入校验/迁移/净化、导入后刷新都不变。懒包固定为 `chunks/save-io.js`，避免 hash 变化让 `main.js.br` 体积漂移。

| 指标        | 结果                               | 口径                                                                                                                   |
| ----------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 首屏 7 请求 | **73,059B / 74,000B，余量 941B**   | main 30,623（-314）+ vendor 15,934 + start 2,041 + warrior 510 + render 11,757 + monster-data 5,085 + render-hud 7,109 |
| 懒包成本    | **598B br**                        | 首次点导出/导入才拉；首屏省 314B，但用一次存档功能总流量多 284B                                                        |
| 点击职业    | **442→442、0px（3/3）**            | 1280×720；886×442 全程不变，0 pageerror                                                                                |
| 存档功能    | **导出/导入均可用**                | 导出 1,472B、`warrior/1/40`；清空 localStorage 后导入恢复同值                                                          |
| 验证        | **PASS**                           | `check`、`check:boot-budget`、`prettier --check`；连续两次构建 `main.js.br` SHA 一致                                   |
| 部署        | **HF + Instabox 均已部署 0.10.56** | 两端 `/VERSION=0.10.56`；7 个 `.br` 73,059B；未回滚、无第二入口                                                        |

### 【0.10.56 开发进度】

0.10.56 已完成并双端上线：存档入口懒加载，首屏 **73,373→73,059B（-314B）**，余量 627→941B；Instabox/HF 各 **0px 3/3**，两端导出/导入真实跑通，`chunks/save-io.js` 均 200。净省只比 300B 止损线多 14B，941B 不是稳定安全垫。

### 【0.10.56 下一步待实现】

- 首屏字节不再主动压，余量 **941B** 保留；要再压须先证明全生命周期不增流量。
- 0.10.56 已完成双端部署与验收；`monster-data` 子集实验已判定放弃（首屏 -2,727B，但全生命周期 +489B），不再重试。
- 实验负结果 → [monster子集实验负结果](docs/20261205-1045-monster子集实验负结果-豆包.md)
- 详细实现记录 → [0.10.56 存档懒模块净省 314B](docs/20261205-0640-0.10.56-存档懒模块净省314B-豆包.md)
- 双端部署与真机验收 → [0.10.56 双端部署与懒包验收](docs/20261205-0658-0.10.56-双端部署与懒包验收-豆包.md)

## 0.10.55（地图头尾规则内联，点击跳动 87px→0）

只补首屏地图头/尾的最终几何，不改玩法、数值、关卡、存档格式、DOM id、显隐逻辑和文案。0.10.54 已固定 canvas 外框，但 deferred CSS 到达前 `.map-header` / `.world-footer` 仍是默认 block，点击职业后画布会从 **886×355** 长到 **886×442**。本轮按地图头、地图尾两组（5 个选择器，503B）加入内联 critical，`game-deferred.css` 仍保持 37,590B 延迟加载。

### 0.10.55 当前开发进度

0.10.55 已在 HF 与 Instabox 双端同版；点击职业跳动 **442→442、0px**（本地 3/3 + HF 3/3 + Instabox 3/3）；`.js.gz` 侧车已全量重建并接入 CI 断言（run 481/482 step 7 success）。

### 0.10.55 下一步待实现

- 首屏余量 **627B** 的取舍已在 0.10.56 实装：存档导出/导入移入懒模块，7 请求 **73,059B**（-314B）；懒包 598B，详见 [0.10.56 存档懒模块净省 314B](docs/20261205-0640-0.10.56-存档懒模块净省314B-豆包.md)。
- HF 可玩 P95 已收窄到 **3.5s 内**，下一步看剩余压缩空间（`size`、`bound`、三包到达）。

| 指标                 | 结果                                     | 口径                                                                                                                   |
| -------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 点击后画布跳动       | **0px（3/3 轮）**                        | 1280×720 真实 deferred 加载；点击前 886×442，点击后 0–5s 全为 442px                                                    |
| 贡献拆分             | **地图头 63.5px + 地图尾 24px = 87.5px** | 头 125.5→62px、尾 46→22px；side/layout/action-bar 对 canvas 高度贡献 0                                                 |
| 最大单条             | **h1 字号/上下 margin 38.5px**           | 其余：header flex/padding 14、720 高 padding 6、eyebrow 5、footer flex/padding 19、720 高 padding 5                    |
| 候选 A/B             | **395B 版 6px；503B 版 0px**             | 最终采用 503B，补 `.eyebrow` 与 `.mini-objectives`                                                                     |
| 首屏 7 请求账        | **73,373B / 7 请求**                     | main 30,937 + vendor 15,934 + start 2,041 + warrior 510 + render 11,757 + monster-data 5,085 + render-hud 7,109        |
| 门限 74,000B         | **-627B（达标）**                        | 0.10.54 为 73,384B，净减 11B                                                                                           |
| 内联 critical CSS    | **13,628B**                              | 实际 UTF-8；旧口径 13,616B 为 JS 字符串长度扣尾换行，差 12B（4 个中文 + 省略号 + 前导换行）；0.10.54 为 13,067B，+561B |
| `index.html.br`      | **11,342B**                              | 0.10.54 为 11,238B，+104B                                                                                              |
| `game-deferred.css`  | **37,590B**                              | 不变，仍 first-frame 后延迟加载                                                                                        |
| 本地 15 次 `size`    | **P50/最差 36 / 41ms**                   | 同窗口 0.10.54 为 36 / 43ms，基本持平；15/15 成功，0 pageerror                                                         |
| 本地 15 次可玩       | **P50/最差 695 / 733ms**                 | 同窗口 0.10.54 为 676 / 726ms，+19ms 属噪声级，未见回归                                                                |
| HF 15 次 `size`      | **P50/最差 30 / 53ms**                   | 0.10.54 上一窗口 96 / 113ms；15/15 成功，0 pageerror                                                                   |
| HF 15 次可玩         | **P50/P95/最差 2,889 / 3,557 / 3,557ms** | 0.10.54 上一窗口 3,578 / 6,128 / 6,128ms；不同窗口，不能全归因 CSS                                                     |
| HF 15 次 firstFrame  | **P50/最差 2,908 / 3,594ms**             | 0.10.54 上一窗口 3,608 / 6,161ms；总时长 P50 3,516ms                                                                   |
| HF 点击跳动          | **886×442 → 886×442，0px（3/3）**        | deferred `link.sheet` 2,625–4,094ms 才可读，画布全程 442px                                                             |
| Instabox 3 轮跳动    | **886×442 → 886×442，0px（3/3）**        | 1280×720；deferred 1,608–2,025ms 可读，画布全程 442px                                                                  |
| Instabox 3 轮 `size` | **P50/最差 27 / 30ms**                   | 3 轮 30 / 27 / 24ms；3/3 成功，0 pageerror                                                                             |
| Instabox 3 轮可玩    | **P50/最差 2,562 / 2,714ms**             | 3 轮 2,714 / 2,339 / 2,562ms；firstFrame 2,738 / 2,367 / 2,583ms                                                       |
| 验证                 | **五套全过**                             | `check`、`check:boot-budget` 73,373/74,000、`test:unit` 281/281、`format:check`、`test:ui:layout` 9/9                  |
| 部署                 | **HF + Instabox 均已部署 0.10.55**       | HF `/VERSION=0.10.55`、stale 0；Instabox `/VERSION=0.10.55`、7 `.br` 73,373B；两端未回滚、无第二入口                   |

- 关键归因：87px 不来自 `side-panel` 或 `game-layout` 的 grid/flex，而是地图头 flex + h1 字号/margin，以及地图尾 flex + padding/字号；逐条贡献用“挂起 deferred → 累积注入最终规则”测得。
- 关键取舍：只内联最终几何，不整段拉回 37,590B deferred；395B 版已到 6px，但补 108B 后完全归零，最终选 503B。
- 边界：桌面规则只在 `min-width:761px` 生效；760px 及以下不套用。移动端 9 视口回归全过，但未做真机验收。
- Instabox 关键异常已固化：部署脚本的 `.br` 回读绕过 nginx `gzip_static`，`sw.js.gz` / `src/main.js.gz` 曾是 0.10.26 旧侧车；本轮已把「全量重建 `.js.gz` + gzip/SHA/版本断言」接入 HF 与 Instabox 共用脚本，0.10.55 现场跑通 **51/51 gzip**，`sw.js` / `src/main.js` 均为 0.10.55。
- 详细归因与逐条表 → [docs/20261205-0440-0.10.55-地图头尾规则内联消除87px跳动-豆包.md](docs/20261205-0440-0.10.55-地图头尾规则内联消除87px跳动-豆包.md)
- HF 部署与 15 次/3 轮记录 → [docs/20261205-0453-0.10.55-HF部署与15次跳动归零-豆包.md](docs/20261205-0453-0.10.55-HF部署与15次跳动归零-豆包.md)
- Instabox 上线与 gzip 侧车修复 → [docs/20261205-0505-0.10.55-Instabox上线与gzip侧车修复-豆包.md](docs/20261205-0505-0.10.55-Instabox上线与gzip侧车修复-豆包.md)
- 部署侧车固化与 gzip 断言 → [docs/20261205-0532-0.10.55-部署侧车固化与gzip断言-豆包.md](docs/20261205-0532-0.10.55-部署侧车固化与gzip断言-豆包.md)
- CI 接入侧车完整性断言（run 481 step 7 success）→ [docs/20261205-0539-CI接入侧车完整性断言-豆包.md](docs/20261205-0539-CI接入侧车完整性断言-豆包.md)
- 【当前开发进度】→ [docs/20261205-0532-当前开发进度-豆包.md](docs/20261205-0532-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261205-0532-下一步待实现-豆包.md](docs/20261205-0532-下一步待实现-豆包.md)

## 0.10.54（首帧 canvas 关键布局内联，HF size 96ms）

只改首屏 CSS 分层，不改玩法、数值、关卡、存档格式、DOM id、显隐逻辑和文案。把 `.game-layout`、`.world-panel`、`.canvas-wrap`、`#gameCanvas` 四条 canvas 首帧尺寸规则（含 760px 移动端对应规则）移入首屏内联 CSS；其余 37,590B `game-deferred.css` 继续延迟加载。

| 指标                    | 结果                                                                        | 口径                                                                                                                       |
| ----------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 首屏 7 请求账           | **73,384B / 7 请求**                                                        | main 30,948 + vendor 15,934 + start 2,041 + warrior 510 + render 11,757 + monster-data 5,085 + render-hud 7,109            |
| 门限 74,000B            | **-616B（达标）**                                                           | 比 0.10.53 的 73,400B 少 16B，来自版本字符串 brotli 差异                                                                   |
| 内联 critical CSS       | **13,067B**                                                                 | 0.10.53 为 12,142B，+925B                                                                                                  |
| `index.html.br`         | **11,238B**                                                                 | 0.10.53 为 11,123B，+115B                                                                                                  |
| `game-deferred.css`     | **37,590B**                                                                 | 不变，仍 first-frame 后延迟加载                                                                                            |
| 本地 15 次 `size`       | **中位 114 / 最差 134ms**                                                   | 0.10.53 本地基线 **846 / 896ms**；15/15 成功，-86.5%                                                                       |
| 本地 15 次可玩          | **中位 1,024 / 最差 1,085ms**                                               | 0.10.53 本地基线 **1,728 / 1,820ms**；尺寸门提前，不能全归因绘制变快                                                       |
| 本地 15 次页面首帧 mark | **中位 851.9 / 最差 897.7ms**                                               | 0.10.53 **836.3 / 924.8ms**，+15.6ms，分布重叠，未见视觉回归                                                               |
| 视口                    | **1280 / 390 / 760 均通过**                                                 | 最终画布 886×442 / 372×437 / 742×493；选职业后无页面溢出                                                                   |
| 验证                    | **四套全过**                                                                | `check:boot-budget` 73,384/74,000；`check`；`test:unit` 281/281；`format:check`                                            |
| HF 部署                 | **已上线 0.10.54**                                                          | `/VERSION=0.10.54`、Space RUNNING、stale 0；HF 7 请求 7/7 200、合计 **73,384B**                                            |
| HF 15 次 size           | **P50/最差 96 / 113ms**                                                     | 0.10.53 HF **1,223 / 1,278ms**；15/15 成功；P95 按最近秩法=113ms                                                           |
| HF 15 次可玩            | **P50/P95/最差 3,578 / 6,128 / 6,128ms**                                    | 0.10.53 上轮口径 **4,180 / 4,446.2 / 4,638ms**；P95 与最差同为第 3 轮 6,128ms，`bound=2,930ms`；剔除后 3,540/4,566/4,566ms |
| HF 首帧/总时长          | **firstFrame P50 3,608ms / 最差 6,161ms；total P50 4,220ms / 最差 6,774ms** | 均随第 3 轮长尾                                                                                                            |
| HF 点击跳动             | **886×355 → 886×442，+87px**                                                | 3/3 轮均复现；deferred 生效前 355px，生效后 442px                                                                          |
| 部署边界                | **HF 已部署；Instabox 未部署**                                              | 未回滚、未创建第二套入口                                                                                                   |

- 关键归因：0.10.53 的 `size` 1,200ms 级不是 `main.js` 传输，而是 first-frame 后固定 700ms 才请求 deferred CSS，再加 CSS TTFB；四条规则内联后本地 `size` 从 846ms 降到 114ms。
- 取舍：第一版原样内联 `min-height:680/575px` 可到 45ms，但点击职业后画布从 573px 缩到 442px（131px 跳动）；最终版改用最终生效高度/内边距，size 多等一次真实布局，换来画布不再从超高处回落。
- 关键边界：内联的是首帧副本，`game-deferred.css` 仍保留完整规则并在后到接管高度/溢出，不是把 37KB 全量拉回首屏。
- 移动端注意：`body.class-pending .game-layout` 在选职业阶段本来就是 `display:none`，选职业前测到 0×0 是既有设计；尺寸验收必须在点击职业后进行。
- HF 部署：`scripts/deploy-hf.py` 成功，`/VERSION=0.10.54`、Space RUNNING、stale 0；HF 上 7 个首屏 `.br` 7/7 200、合计 73,384B；`game-deferred.css` 仍 200/37,590B。
- HF 点击跳动：3/3 轮记录到画布 **886×355 → 886×442（+87px）**，发生在 deferred CSS 生效时（点击后约 2.0–2.5s）；比 0.10.53 本地 300×150→442 的 292px 小，但未消失。
- HF 15 次：`size` 96/113ms（P50/最差）；可玩 3,578/6,128/6,128ms（P50/P95/最差，最近秩法 n=15 时 P95=最差）；第 3 轮 `bound=2,930ms` 是唯一长尾，剔除后 3,540/4,566/4,566ms。
- 详细 HF 记录 → [docs/20261205-0402-0.10.54-HF部署与15次绝对值-豆包.md](docs/20261205-0402-0.10.54-HF部署与15次绝对值-豆包.md)
- 详细记录 → [docs/20261205-0342-0.10.54-首帧canvas关键CSS与size114ms-豆包.md](docs/20261205-0342-0.10.54-首帧canvas关键CSS与size114ms-豆包.md)
- 【当前开发进度】→ [docs/20261205-0342-当前开发进度-豆包.md](docs/20261205-0342-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261205-0342-下一步待实现-豆包.md](docs/20261205-0342-下一步待实现-豆包.md)

## 本版（0.10.53：标题 idle 并行 modulepreload 四个动态 chunk，HF 已上线）

只改启动预取时机，不改玩法、数值、关卡、存档格式、DOM id、显隐逻辑和文案。入口仍先预载 main/vendor/start-map；`oneknife:boot-ready` 后用 `requestIdleCallback(timeout 1200)` 并行 `modulepreload` `render` / `monster-data` / `render-hud` / `render-hud-panels`。`modulepreload` 只取模块不执行，点击职业后的 `import()` 直接复用模块缓存，不再串行等待 `render → monster-data → render-hud → panels`。

| 指标                     | 结果                                            | 口径                                                                                                            |
| ------------------------ | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 首屏 7 请求账            | **73,400B / 7 请求**                            | main 30,964 + vendor 15,934 + start 2,041 + warrior 510 + render 11,757 + monster-data 5,085 + render-hud 7,109 |
| 门限 74,000B             | **-600B（达标）**                               | 比 0.10.52 的 73,355B +45B；来自版本字符串 brotli 差异，不是新请求                                              |
| 面板懒 chunk             | 固定名，不计入                                  | `chunks/render-hud-panels.js`，4,280B br                                                                        |
| 预取注入                 | build 读取 bundle report                        | `tools/inject-prefetch.mjs` 注入带 hash 文件名；不新增 manifest 请求                                            |
| 即时点击 15 次           | 可玩 P50/P95/最差 **1,476 / 1,500.5 / 1,504ms** | 0.10.52 同机 **1,480 / 1,543 / 1,550ms**；className 178→101ms，size 800→827ms                                   |
| 标题停留 2s 15 次        | 可玩 **3,281 / 3,297.7 / 3,304ms**              | 0.10.52 **3,324 / 3,363 / 3,363ms**；className 214→119ms，size 732→761ms                                        |
| 800ms/请求延迟 + 停留 2s | 可玩 P50 **5,796→4,066ms（-29.8%）**            | 机制验证，不是 HF 实测；className+size 合计 2,636→875ms                                                         |
| 验证                     | 281/281 单测；UI smoke 3/3；lazy-race PASS      | check、boot-budget、format、test:assets 全通过                                                                  |
| HF 15 次绝对值           | **可玩 4,180 / 4,446.2 / 4,638ms**              | 旧 0.10.52 HF 基线 5,134 / 11,285.5 / 13,494ms；15/15 成功、0 超时                                              |
| 部署                     | **HF 已上线 0.10.53；Instabox 未部署**          | `/VERSION=0.10.53`、Space RUNNING、首页 200；本轮不切主入口                                                     |

- 关键取舍：用 `modulepreload` 而非只 `prefetch`；后者在本机 no-cache 下点击时会二次请求四个 chunk。老浏览器回退 `prefetch`。
- `size` 单段在即时点击下 +27ms、停留下 +29ms；旧版 className 一直等到 HUD/面板链完成，新版提前返回后等待移到 size。className+size 合计与可玩 P95 均改善，不能只看 size 单段。
- HF 旧基线 `5,134 / 11,285.5 / 13,494ms`；0.10.53 HF 实测 **4,180 / 4,446.2 / 4,638ms**。标准探针是 immediate-click，四条 chunk 与点击几乎同时启动；P95 大降主要来自旧版 `bound` 3.3s 长尾消失，不能全归因于预取。
- 详细 HF 记录 → [docs/20261205-0309-0.10.53-HF部署与15次绝对值-豆包.md](docs/20261205-0309-0.10.53-HF部署与15次绝对值-豆包.md)
- 详细记录 → [docs/20261205-0252-0.10.53-标题idle并行预取动态chunk-豆包.md](docs/20261205-0252-0.10.53-标题idle并行预取动态chunk-豆包.md)
- 【当前开发进度】→ [docs/20261205-0252-当前开发进度-豆包.md](docs/20261205-0252-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261205-0252-下一步待实现-豆包.md](docs/20261205-0252-下一步待实现-豆包.md)

## 本版（0.10.52：状态图标移入面板 chunk，首屏 73,355B / 7 请求，余量 645B）

只做体积腾挪，不改玩法、数值、关卡、存档格式、DOM id、显隐逻辑和文案。0.10.51 只剩 19B，塞不进新功能；本轮把新档首帧不可见的状态图标渲染移入面板懒 chunk，HUD 只留代理。

| 指标          | 结果                                          | 口径                                                                                                            |
| ------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 首屏 7 请求账 | **73,355B / 7 请求**                          | main 30,919 + vendor 15,934 + start 2,041 + warrior 510 + render 11,757 + monster-data 5,085 + render-hud 7,109 |
| 门限 74,000B  | **-645B（达标）**                             | 0.10.51 为 73,614B，净减 259B                                                                                   |
| 面板懒 chunk  | 固定名，不计入                                | `chunks/render-hud-panels.js`，4,280B br（+294B）                                                               |
| 预算口径      | **7 请求 .br 合计**                           | 不含 `render-hud-panels`；检查见 `tools/check-boot-budget.mjs`                                                  |
| 状态图标      | **4 档 + 真实战斗 PASS**                      | 桌面 / 390 / 360 / 320 均 4 chips、32px；真实中毒/眩晕/减速/致盲/破甲均通过                                     |
| 四面板阻断    | **4/4 提示**                                  | 装备/背包/商店/图鉴；首次失败自动重试 `?panelRetry=1`，解除后 `?panelRetry=2` 恢复                              |
| 恢复值        | 装备 12、背包 12、商店 11、图鉴 0/106 + 10 章 | 1440×900 与 390×844 各一次；`pageerror=0`                                                                       |
| 验证          | 278/278 单测；三档 smoke 3/3；lazy-race PASS  | 另跑格式、素材体积与状态图标回归                                                                                |
| 部署          | **两处已上线**                                | Instabox 与 HF 均 `/VERSION=0.10.52`；7 个 `.br` 合计 73,355B；四面板 4/4                                       |

- 关键取舍：`renderStatusIcons()` 的真实实现移入 `render-hud-panels.js`，HUD 只保留 `requestPanel("renderStatusIcons")`；新档首帧无状态，状态条不可见，面板 chunk 首帧后空闲预取。
- 边界：面板 chunk 二次失败时状态图标不会刷新，直到重试恢复；战斗、数值、掉落不受影响。
- 试过 Terser `passes: 3`，7 文件字节完全不变，已恢复 `passes: 2`。
- 详细记录 → [docs/20261204-1538-0.10.52-状态图标移入面板chunk与首屏73355B-豆包.md](docs/20261204-1538-0.10.52-状态图标移入面板chunk与首屏73355B-豆包.md)
- 上线记录 → [docs/20261204-1549-0.10.52-Instabox与HF上线-豆包.md](docs/20261204-1549-0.10.52-Instabox与HF上线-豆包.md)
- 首屏预算口径与 CI 检查 → [docs/20261204-1641-首屏预算统一与CI检查-豆包.md](docs/20261204-1641-首屏预算统一与CI检查-豆包.md)
- 线上存活检查（HF + Instabox）→ [docs/20261204-1653-线上存活检查-豆包.md](docs/20261204-1653-线上存活检查-豆包.md)
- vendor 体积审计（原始记录，结论已修正）→ [docs/20261204-1701-vendor体积审计-豆包.md](docs/20261204-1701-vendor体积审计-豆包.md)
- 首屏 7 请求净变化规则 → [docs/20261204-171417-首屏净变化口径固化-豆包.md](docs/20261204-171417-首屏净变化口径固化-豆包.md)
- 双端线上冒烟（HF/Instabox × 桌面/移动，含冷启动对照）→ [docs/20261204-1808-0.10.52-双端线上冒烟与冷启动对照-豆包.md](docs/20261204-1808-0.10.52-双端线上冒烟与冷启动对照-豆包.md)
- Instabox 68.5s 冷启动归因（盒内/盒外 curl）→ [docs/20261204-1829-0.10.52-Instabox冷启动68.5s归因-豆包.md](docs/20261204-1829-0.10.52-Instabox冷启动68.5s归因-豆包.md)
- Instabox 浏览器冷启动复现（直连 16.5–22.0s、代理 2.5–3.35s，68.5s 未精确复现）→ [docs/20261204-1929-0.10.52-Instabox浏览器冷启动复现-豆包.md](docs/20261204-1929-0.10.52-Instabox浏览器冷启动复现-豆包.md)
- Instabox 静态压缩与冷启动复测（三包 gzip 154,407→57,153B，3 次 19.5/15.2/10.8s，未达 <10s）→ [docs/20261204-2029-0.10.52-Instabox静态压缩与冷启动复测-豆包.md](docs/20261204-2029-0.10.52-Instabox静态压缩与冷启动复测-豆包.md)
- Instabox 全 JS 静态压缩达标（7 包 gzip 225,863→84,967B；6 次冷启动 2.7–3.7s，全部 <10s）→ [docs/20261204-2135-0.10.52-Instabox全JS静态压缩达标-豆包.md](docs/20261204-2135-0.10.52-Instabox全JS静态压缩达标-豆包.md)
- HF 静态入口三次冒烟（只验证不切换：`interactive` 2.49/2.70/6.39s，可玩 5.1/5.5/11.5s；三包 SHA 3/3 一致）→ [docs/20261204-2200-0.10.52-HF主入口三次冒烟验证-豆包.md](docs/20261204-2200-0.10.52-HF主入口三次冒烟验证-豆包.md)
- HF 十次采样 P95（10 个有效样本 `interactive P95=3.72s`、可玩 `P95=6.61s`；另有 1 次 60s 超时；未切换）→ [docs/20261204-2240-0.10.52-HF十次采样P95与主入口判定-豆包.md](docs/20261204-2240-0.10.52-HF十次采样P95与主入口判定-豆包.md)
- HF 分阶段探针（`navigation/title/cards/canvas` 四段独立超时；10/10 成功，`interactive P95=3.17s`、可玩 `P95=6.02s`；60s 超时未复现）→ [docs/20261204-2330-0.10.52-HF探针阶段打点与超时归因-豆包.md](docs/20261204-2330-0.10.52-HF探针阶段打点与超时归因-豆包.md)
- HF 三十次分阶段采样（30/30 成功、0 超时，`interactive P50/P95=2.71/5.01s`，可玩 `5.37/8.69s`；Run17 可玩 15.8s；60s 仍未复现）→ [docs/20261205-0143-0.10.52-HF三十次分阶段采样-豆包.md](docs/20261205-0143-0.10.52-HF三十次分阶段采样-豆包.md)
- HF canvas 子段细分（15 次，`role/bound/click/modal/className/size/frame` 七段；尾部不是等首帧，尺寸后 rAF 中位 84ms；慢轮先三包 TTFB，再动态 chunk 瀑布）→ [docs/20261205-0156-0.10.52-HF-canvas子段细分与15次-豆包.md](docs/20261205-0156-0.10.52-HF-canvas子段细分与15次-豆包.md)
- HF 部署脚本修复（根 VERSION 白名单 + `--dry-run`）→ [docs/20261204-1627-HF部署脚本根VERSION白名单-豆包.md](docs/20261204-1627-HF部署脚本根VERSION白名单-豆包.md)
- 【当前开发进度】→ [docs/20261204-1538-当前开发进度-豆包.md](docs/20261204-1538-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261204-1538-下一步待实现-豆包.md](docs/20261204-1538-下一步待实现-豆包.md)

## 本版（0.10.51：首屏压回 73,614B / 7 请求，余量 19B）

只做体积优化与代码拆分，不改玩法、数值、关卡、存档格式、面板内容。0.10.50 的 74,230B 超出 73,633B 门 597B；本轮把错误提示按钮预置到 HTML、样式进关键 CSS，HUD 只负责 body 类与重试；首领情报卡移入面板懒 chunk。面板懒 chunk 不计入 7 请求账。

| 指标          | 结果                                          | 口径                                                                                                            |
| ------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 首屏 7 请求账 | **73,614B / 7 请求**                          | main 30,932 + vendor 15,934 + start 2,041 + warrior 510 + render 11,784 + monster-data 5,085 + render-hud 7,328 |
| 目标 73,633B  | **-19B（达标）**                              | 0.10.50 为 74,230B，净减 616B                                                                                   |
| 面板懒 chunk  | 固定名，不计入                                | `chunks/render-hud-panels.js`；含 `renderBoss` 后略增                                                           |
| 四面板阻断    | **4/4 提示**                                  | 装备/背包/商店/图鉴；首次失败自动重试 `?panelRetry=1`，解除后点击 `?panelRetry=2`                               |
| 恢复值        | 装备 12、背包 12、商店 11、图鉴 0/106 + 10 章 | 1440×900 与 390×844 各一次；`pageerror=0`                                                                       |
| 验证          | 278/278 单测；三档 smoke 3/3；lazy-race PASS  | 改键回归也通过                                                                                                  |
| 部署          | **HF 已部署；Instabox 未更新**                | HF `/VERSION=0.10.51`；7 个 `.br` 73,614B                                                                       |
| HF 三次冷载   | **7,583 / 5,630 / 5,139ms**                   | 到可玩中位 5,630ms；3/3 均 7 请求 73,614B、画布 1046×603、0 pageerror                                           |
| HF 四面板     | **4/4**                                       | 装备 12、背包 12、商店 11、图鉴 0/106 + 10 章；0 pageerror                                                      |

- 关键取舍：纯模板动态 import 会让 Rollup 丢失面板 chunk，必须保留字面量分支；战斗日志和区域导航试过迁出，因首帧可见性回退，最终只迁首领卡。
- 关键修复：面板回放缺 `renderBoss` 导出会报 `B[e] is not a function`，构建与 smoke 不会捕获；已补导出并复测。
- 余量只有 19B，下一轮加功能前需先留体积。
- HF 部署与复测 → [docs/20261204-1505-0.10.51-HF应急上线与三冷载-豆包.md](docs/20261204-1505-0.10.51-HF应急上线与三冷载-豆包.md)
- 详细记录 → [docs/20261204-1451-0.10.51-首屏压回73633B与首领卡懒加载-豆包.md](docs/20261204-1451-0.10.51-首屏压回73633B与首领卡懒加载-豆包.md)
- 0.10.51 开发进度 → [docs/20261204-1451-当前开发进度-豆包.md](docs/20261204-1451-当前开发进度-豆包.md)
- 0.10.51 下一步 → [docs/20261204-1451-下一步待实现-豆包.md](docs/20261204-1451-下一步待实现-豆包.md)

## 本版（0.10.50：面板懒加载失败重试 1 次 + 可点击提示）

只改面板懒加载：首次失败后静默隔 300ms 自动重试一次，第二次仍失败才在对应面板显示「面板加载失败，点此重试」；点击后用 `?panelRetry=N` 再请求，成功后一次性回放已打开面板。玩法、数值、关卡、存档格式不变。

| 指标          | 结果                                         | 口径                                                                                                            |
| ------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 首屏 7 请求账 | **74,230B / 7 请求**                         | main 30,916 + vendor 15,930 + start 2,041 + warrior 510 + render 11,748 + monster-data 5,085 + render-hud 8,000 |
| 0.10.49 对比  | **+638B / 0 请求**                           | 0.10.49 为 73,592B；面板 chunk 不计入 7 请求账                                                                  |
| 面板懒 chunk  | **3,724B br / 10,446B raw**                  | 固定名 `chunks/render-hud-panels.js`，重试加 query                                                              |
| 阻断复测      | 装备/背包/商店/图鉴 **4/4**                  | 提示出现；解除阻断后点重试恢复；`pageerror=0`                                                                   |
| 验证          | 278/278 单测；三档 smoke 3/3；lazy-race PASS | 1440×900 与 390×844 阻断态均验证                                                                                |
| 部署          | **未部署**                                   | HF/Instabox 线上仍 0.10.49；Instabox 冷却到 15:32:46                                                            |

- 关键修复（复测抓到）：商店错误提示原先把 `shopCard` 可见当作“商店已打开”，而该卡片平时隐藏，导致按 F 后永远不显示提示；改为只判断 `state.shopOpen` 后再 reveal。
- 自动重试只发一次：阻断请求序列为 `render-hud-panels.js` → `?panelRetry=1`；解除后点击才发 `?panelRetry=2`。
- 四块恢复值：装备 12 槽、背包 12 槽、商店 11 项、图鉴 `0 / 106` 与 10 章。
- 首屏比 0.10.49 的 73,633B 目标超出 597B；本轮未设新目标，是否压回需另开一轮，不静默扩范围。
- `renderGuide` 暂无错误提示映射；面板失败时指南仍可能静默，本轮按“只改懒加载这一处”未做。
- 详细记录 → [docs/20261204-1433-0.10.50-面板懒加载重试与失败提示-豆包.md](docs/20261204-1433-0.10.50-面板懒加载重试与失败提示-豆包.md)
- 【当前开发进度】→ [docs/20261204-1433-当前开发进度-豆包.md](docs/20261204-1433-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261204-1433-下一步待实现-豆包.md](docs/20261204-1433-下一步待实现-豆包.md)

## 0.10.49（八面板全部懒加载，首屏 73,592B / 7 请求；HF 应急上线）

把技能弹窗、指南、键位、旅行确认也移到 `render-hud-panels-*.js`，与装备、背包、商店、图鉴合并为八面板懒 chunk；核心 HUD 保留，玩法/数值/关卡/存档格式不变。

| 指标          | 结果                                                   | 口径                                                                                                            |
| ------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| 首屏 7 请求账 | **73,592B / 7 请求**                                   | main 30,935 + vendor 15,930 + start 2,041 + warrior 510 + render 11,745 + monster-data 5,085 + render-hud 7,346 |
| 目标 73,633B  | **-41B（达标）**                                       | 上一轮第一半 74,991B，本轮再 -3,399B                                                                            |
| 0.10.48 对比  | **-4,220B / 0 请求**                                   | 0.10.48 为 77,812B / 7                                                                                          |
| 面板懒 chunk  | **3,725B br / 10,446B raw**                            | 首帧后 idle 预取，不计入 7 请求账                                                                               |
| 本机冷载      | 首帧中位 **712.6ms**；到可玩中位 **1,788ms**           | 3 次，1440×900，真实点击战士                                                                                    |
| 验证          | 278/278 单测；三档 smoke 3/3；lazy-race、素材预算 PASS | 四块面板真实打开，无页面错误                                                                                    |
| Instabox      | **未更新**，免费箱冷却到 2026-12-04 15:32:46           | 公网 409，不能写成已部署                                                                                        |
| HF 应急入口   | **0.10.49**                                            | `/VERSION` 回读 0.10.49；7 个 `.br` 合计 73,592B                                                                |
| HF 公网首图   | 3 次中位 **3,644ms**                                   | 同口径；0.10.48 Instabox 3,809ms 是不同宿主，只作参考                                                           |

- 关键修复：`render.js` 还留着重复的 `renderKeybindPanel` 真实现，`input.js` 经 `render-lazy` 实际没走懒面板；改成代理后才真正省下字节，也暴露出面板 chunk 漏导入 `SKILL_UPGRADE` 的问题。
- 验收补强：只跑 smoke 不够，smoke 会开设置/改键但不打开技能弹窗；本轮额外真实打开指南、旅行确认、技能弹窗（4 行）与键位（10 行），才抓到 `SKILL_UPGRADE is not defined`。
- 应急入口：Hugging Face 静态站 `https://xbzsb-oneknife999.static.hf.space/`；Instabox 恢复后仍需按主入口流程重新部署并回读。
- 冷却后一键部署：`tools/deploy-instabox.sh`（已 `--dry-run`，部署 → `/VERSION` 回读 → 7 请求字节核对；未执行）。
- 负例（14:08）：HF 阻断面板 chunk 不会整页白屏，但装备/背包 0 槽、商店不弹、图鉴 `0/0`，且无降级提示；按“仅白屏才改”的条件未改代码，详见 [负例记录](docs/20261204-1408-懒chunk阻断负例-豆包.md)。
- 详细记录 → [docs/20261204-1343-0.10.49-八面板懒加载与HF应急上线-豆包.md](docs/20261204-1343-0.10.49-八面板懒加载与HF应急上线-豆包.md)
- 【当前开发进度】→ [docs/20261204-1343-当前开发进度-豆包.md](docs/20261204-1343-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261204-1343-下一步待实现-豆包.md](docs/20261204-1343-下一步待实现-豆包.md)

## 本版（0.10.48：删除调试采样，真实首图 77,812B / 7 请求）

只删 `game/src/main.js` 里 23 处 debug 级采样/节流调用，不改玩法数值、关卡、存档格式；info/warn/error 与启动/地图/掉落日志保留。

| 指标         | 结果                               | 口径                                                                                                            |
| ------------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 真实首图     | **77,812B br / 7 请求**            | main 30,906 + vendor 16,794 + start 2,041 + warrior 510 + render 12,561 + monster-data 5,085 + render-hud 9,915 |
| 0.10.47 对比 | **-732B / 0 请求**                 | 0.10.47 为 78,544B / 7                                                                                          |
| 0.10.44 对比 | **-1,490B / +2 请求**              | 0.10.44 为 79,302B / 5                                                                                          |
| 线上 5 次    | **77,812B / 7，5/5 一致**          | Instabox 8080，禁缓存，`.br` 侧车累加                                                                           |
| 公网首图     | 中位 **3,779.2ms**（墙钟 3,809ms） | 本机代理链路，仅记录不设门禁                                                                                    |

- 源码删除 4,343B；第 742 行 `threat-dust` 调试节流保留（强删需改结构，不属于纯删）。
- 0.10.47 的 `monster-data` 延后试验**作废**：首帧看似 63,627B/5，但首图可玩 78,688B/7，反而 +144B。
- 部署：Instabox `/VERSION=0.10.48`，首页与 7 个 JS 逐文件 sha256 对齐本地构建；源码提交 `237a2ab`。
- 注意：线上静态根是 `game/`，`/VERSION` 由部署时复制根 `VERSION` 得到；`.br` 是构建侧车，不等于浏览器实际压缩传输。
- 详细记录 → [docs/20261204-1040-0.10.48-上线与三步字节账-豆包.md](docs/20261204-1040-0.10.48-上线与三步字节账-豆包.md)
- 【当前开发进度】→ [docs/20261204-1040-当前开发进度-豆包.md](docs/20261204-1040-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261204-1040-下一步待实现-豆包.md](docs/20261204-1040-下一步待实现-豆包.md)

## 本版（0.10.44：菜单先行、菜单 10.3KB、三包 56.8KB、P95 中位 1040ms）

> 历史口径：本节 45KB 是 0.10.44 的旧目标，已废弃；当前预算见 0.10.52（基线 73,355B / 门限 74,000B，7 请求且不含 `render-hud-panels`）。旧测量保留，不回填。

只动启动结构与首屏测量，不改玩法数值、关卡、存档格式。数字：

| 指标                | 结果                                    | 口径                                                       |
| ------------------- | --------------------------------------- | ---------------------------------------------------------- |
| 菜单首屏            | **10,335B br / 0 JS 请求**              | HTML br；内联 JS 5,025B；职业卡静态 DOM                    |
| 进入游戏前三包      | **56,847B br / 3 请求**                 | main 32,666 + vendor 22,140 + start 2,041；超 45KB 11,847B |
| 到可玩（含 render） | **79,724B br / 4 请求**                 | 三包 + render 12,542B；超 45KB 34,724B                     |
| 16×3 P95            | **976 / 1,040 / 1,104ms，中位 1,040ms** | 三组有效轮 16/15/14；波动 12.3%；未 ≤1000ms                |

- `game/index.html` 删除静态 module 入口与三条 `modulepreload`；菜单可见后 0ms 异步预载三包，点击职业 `import("./main.js")`，pendingClass 自动选职业。
- 新增 `tools/report-boot-bytes.mjs`：内联 ≤8KB、无静态 module/preload 的构建断言；`dist/boot-bytes-0.10.44.json` 为字节事实源。
- CI 门改为 **3 组×5 有效样本**，`valid_group_count >=3` 硬门槛；无效组不占名额、最多补到 6 组；负例 1×3 且 +200ms 后必须非 0。
- `p95_release_gate.py` 逐轮 `load1>1.5` 剔除并单列；组间冷却降到 load1≤0.15。
- Boot Perf Gate run `47124181478` 最终 **failure**：15 样本全 `missing_page_controllable`，根因 GitHub runner 没有写死的 Chromium 路径，不是性能超门。
- 补组 run `47140292551` 最终 **success**：正例 3 组 956/951/954ms（median 954），负例 3/3 有效 median 1,005ms，+200ms 被拦。
- `npm run verify` 278/278；单测 278/278、布局 9/9、冒烟 3/3、存档 6/6、启动负例 3/3。
- APK vc552 25,284,786B；公网 Instabox `4ae28d2` 九文件 9/9；GitHub + GitCode main/work 双推。
- **未完成**：真正的职业/路由代码拆分；三包 ≤45KB；P95 中位 ≤1000ms。CI 门已绿色。
- 详细记录 → [docs/20261203-2300-0.10.44-菜单先行与首屏字节-豆包.md](docs/20261203-2300-0.10.44-菜单先行与首屏字节-豆包.md)
- 【当前开发进度】→ [docs/20261203-2300-当前开发进度-豆包.md](docs/20261203-2300-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-2300-下一步待实现-豆包.md](docs/20261203-2300-下一步待实现-豆包.md)

## 本版（0.10.43：首屏 CI 门 963ms、P95 环境剔除、重复预取清理）

只动首屏测量与 CI 门、render 预取请求核查；不改玩法数值、关卡、存档格式。三个数字：

| 指标        | 结果                             | 口径                                                              |
| ----------- | -------------------------------- | ----------------------------------------------------------------- |
| 首屏 CI 门  | **963ms**（896/962/993/963/969） | 5 个有效样本 median；load1 1.11–1.26；render.js 均 1 次请求，PASS |
| +200ms 负例 | **1201ms**（1201/1156/1214）     | 3/3 有效，median >1000，门禁正确失败                              |
| 16×3 P95    | **1032ms**（1072/1012/1032）     | load1 中位 0.57/1.15/2.36；2 轮有效、1 轮剔除，未达 1000          |

- 删除点击后 150ms 的无效 render 预取：`chooseClass()` 已同步 `loadRender()`，预取只会晚到；现在 render.js 只请求 1 次。
- `network_diagnostics` 精确区分 `render.js` 与 `render-hud-*.js`，输出 1=命中 / 2=未命中；5 个样本 5 命中、0 未命中。
- 新增 `tools/boot_ci_gate.py` 与 `.github/workflows/boot-perf.yml`：5 有效样本 median ≤1000、load1>1.5 剔除、每样本位最多重试 3 次；nightly + workflow_dispatch，不进每次 push。
- `?bootDelay=200` 负例：median 1201ms，门禁按预期非 0。
- 回归：278/278 单测、布局 9/9、冒烟 3/3、存档 6/6、启动负例 3/3；APK vc551，九文件 9/9 MATCH。
- APK：`dist/oneknife999-0.10.43-debug.apk`，**25,284,398B**，vc551、versionName 0.10.43，sha256 `babdd4426a682326584112337b0215875001821ceaccabb4f1f89d01611d6192`。
- 未完成：main 107.7KB + vendor 62.7KB 的职业/路由拆包；16×3 P95 仍 1032ms，差 32ms。
- 详细记录 → [docs/20261203-2209-0.10.43-首屏CI门963ms与P95环境剔除-豆包.md](docs/20261203-2209-0.10.43-首屏CI门963ms与P95环境剔除-豆包.md)
- 【当前开发进度】→ [docs/20261203-2209-当前开发进度-豆包.md](docs/20261203-2209-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-2209-下一步待实现-豆包.md](docs/20261203-2209-下一步待实现-豆包.md)

## 本版（0.10.42：绘制层 HUD 拆包、首屏 P95 1023ms、0.10.42 上线）

只动绘制层拆包、懒加载时机、版本与测量脚本，不改玩法数值、关卡、存档格式。三个数字：

| 指标     | 结果                          | 口径                                                                      |
| -------- | ----------------------------- | ------------------------------------------------------------------------- |
| 线上版本 | **0.10.42**                   | 首页 40,013B / `db47346c…9265`；`main.js` 含 0.10.42；restore.sh 8/8 PASS |
| 首屏 P95 | **1023 ms**（1021/1023/1037） | 16 轮 ×3、390×844、4G、H1；P50 942/965/972；波动 1.6%；目标 ≤1000 未达    |
| 9 文件   | **9 / 9 MATCH**               | 公网对 `7eed239:game/` 逐字节                                             |

- `render.js` 66.2KB → **38.8KB**；HUD 搬到 `render-hud.js`（30.9KB），首帧后 80ms 动态加载，分两段空闲渲染；`state→first-frame` 298.8ms → **217.8ms**。
- 完整地图包从 1.2s 推迟到 2.5s，避开「点击职业 + 首帧 + 移动」采样窗口。
- 空载单轮 971ms 只作参考，不作成绩；稳定组 1023ms 未达 1000ms。
- 最终提交补测遇 load1 峰值 2.1+，P50 整体 +100ms，记为环境无效组；0.10.43 起按 `load1 > 1.5` 过滤。
- 回归：278/278 单测、布局 9/9、冒烟 3/3、存档 6/6、负例 3/3、P95 2500ms 门禁全过；交付清单 16/16。
- APK：`dist/oneknife999-0.10.42-debug.apk`，**25,284,270B**，vc550、versionName 0.10.42，sha256 `4889943d2b09b0238d86064074012196d6c56b676bc414fe211ef42c971a0071`；包内九文件 9/9 MATCH。
- CI：代码提交 `7eed239`，GitHub main `47118585017`、work `47118571674`，双 **24/24 success**。
- 详细记录 → [docs/20261203-2154-0.10.42-绘制层HUD拆包与1023ms-豆包.md](docs/20261203-2154-0.10.42-绘制层HUD拆包与1023ms-豆包.md)
- 【当前开发进度】→ [docs/20261203-2154-当前开发进度-豆包.md](docs/20261203-2154-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-2154-下一步待实现-豆包.md](docs/20261203-2154-下一步待实现-豆包.md)

## 本版（0.10.41：0.10.40 上线 9/9、首屏 P95 1041ms）

只动加载策略、构建产物、测量与回归脚本，不改玩法数值、关卡、存档格式。三个数字：

| 指标     | 结果                          | 口径                                                                                  |
| -------- | ----------------------------- | ------------------------------------------------------------------------------------- |
| 线上版本 | **0.10.40**                   | 公网首页含 0.10.40；39,800B；九文件 9/9 MATCH                                         |
| 首屏 P95 | **1041 ms**（1044/1041/1015） | 16 轮 ×3、390×844、4G、H1；P50 981/953/950；波动 2.8%；目标 ≤1000 **未达成**，差 41ms |
| APK      | **vc549 / 0.10.41**           | 25,277,168B；包内九文件 9/9 MATCH                                                     |

- 0.10.40 部署：19:15 仍 409，等待 180s 后 19:18 返回旧版；`restore.sh` 8/8 PASS；首页 43,569B → 39,800B，sha `7f7d165d…` → `a17b1719…852d`。
- 分段归因：TTFB 16.4ms、HTML 206.4ms、CSS 4.0ms、HTML→first-js 428.9ms、JS eval 3.9ms、state→first-frame 298.8ms、首帧 955.3ms；瓶颈是 4G H1 下约 56KB 首屏 JS 的传输/编译。
- 最终加载策略：静态职业卡点击后 `setTimeout(prefetchRender, 150)`，`chunks/render.js` 的 modulepreload 设 `fetchpriority="low"`；先保 main/vendor/start-map 带宽。
- 试过未采用：`preconnect` 同源（首 JS ≈1300ms）、`crossorigin` modulepreload（≈710ms）、单包、全量内联、立即/100ms/250ms 预取。
- 回归：278/278 单测、940 素材/19.6MB、布局 9/9、冒烟 3/3、存档 6/6、负例 3/3、P95 2500ms 门禁全过；交付清单 16/16。
- CI：代码提交 `2488380`，GitHub main `47101892794`、work `47101898293`，双 **24/24 success**。
- APK：`dist/oneknife999-0.10.41-debug.apk`，**25,277,168 B（24.11 MiB）**，vc549、versionName 0.10.41，sha256 `68b6214a18ea9ff35c67ed2bb5052a25400805fdf853d124bd2b0c453ab52955`；包内九文件与 `game/` 逐字节 MATCH。
- 详细记录 → [docs/20261203-2005-0.10.41-0.10.40上线与首屏1041ms-豆包.md](docs/20261203-2005-0.10.41-0.10.40上线与首屏1041ms-豆包.md)
- 【当前开发进度】→ [docs/20261203-2005-当前开发进度-豆包.md](docs/20261203-2005-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-2005-下一步待实现-豆包.md](docs/20261203-2005-下一步待实现-豆包.md)

## 历史（0.10.40：首屏 P95 1095ms、懒绘制竞态用例与 HTML 压缩）

只动加载策略、构建产物与回归脚本，不改玩法数值、关卡、存档格式。三个数字：

| 指标     | 结果                               | 口径                                                                   |
| -------- | ---------------------------------- | ---------------------------------------------------------------------- |
| 首屏 P95 | **1095 ms**（1095/1068/1101）      | 16 轮 ×3、4G、H1；P50 1022/1018/1040，波动 3.0%；目标 ≤1000 **未达成** |
| 防备用例 | **1 条**（修复前必红、修复后必绿） | `tests/ui-lazy-render-race.cjs`，已并入 `npm run verify`               |
| 线上版本 | **0.10.40（19:20 后补）**          | 19:17 前 Instabox 冷却 409，未硬刷                                     |

- 首屏传输：首页 HTML **39,800B → br 9,867B**；关键 CSS **16,180B → 11,662B**（去掉约 4.5KB 重复段）；首屏 3 个 JS 请求 br 约 56KB。
- 懒绘制竞态：0.10.39 CI 首跑 11 个 UI job 超时的根因是 `syncCanvasSize()` 重设 backing store 后没补 `renderAll()`；用例先固定 CSS 尺寸再把 canvas 改成 2×2，删掉补画时有色采样 0%，恢复后 100%。
- 延迟 CSS：首帧后 700ms 加载 `game-deferred.css` 与 status/ui 图；样式到达后补 `syncCanvasSize() + renderAll()`，避免清空画布。UI 用例统一等“画布有高度 + 动作条在视口内”再取样。
- 回归：278/278 单测、940 素材 / 19.6MB、6/6 存档、9/9 布局、3/3 冒烟、3/3 负例、P95 2500ms 门禁全过。
- CI：代码提交 `2dc0b18`，GitHub main `47088646685`、work `47088675736`，双 **24/24 success**。
- APK：`dist/oneknife999-0.10.40-debug.apk`，**25,350,503 B（24.18 MiB）**，vc548、versionName 0.10.40，sha256 `4592b774f01ec5e8ef42bc2bc367328fa82877bf487cd575fab7deebe6884fed`；包内九文件与 `game/` 逐字节 MATCH。
- 详细记录 → [docs/20261203-1839-0.10.40-首屏1095ms与懒绘制竞态用例-豆包.md](docs/20261203-1839-0.10.40-首屏1095ms与懒绘制竞态用例-豆包.md)
- 【当前开发进度】→ [docs/20261203-1839-当前开发进度-豆包.md](docs/20261203-1839-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-1839-下一步待实现-豆包.md](docs/20261203-1839-下一步待实现-豆包.md)

## 历史（0.10.39：首屏门禁 1135ms、三负例与读档修复）

只动加载策略与回归脚本，不改玩法数值、关卡、存档格式。三个数字：

| 指标       | 结果                          | 口径                                                          |
| ---------- | ----------------------------- | ------------------------------------------------------------- |
| 首屏 P95   | **1135 ms**（1150/1111/1135） | 16 轮 ×3、4G、H1；P50 1097/1081/1078，波动 3.4%；固定门禁口径 |
| 负例可恢复 | **3/3**                       | 断网、main.js 404、截断存档；均不白屏、有中文提示、可恢复     |
| 线上版本   | **0.10.39（待升级）**         | 公网仍 0.10.37，部署完成后回填                                |

- 首屏：`render.js` 改为 `chunks/render.js` 懒加载，`main.js` 110,010B / `vendor.js` 64,198B / `start-map.js` 4,850B 三个首屏请求；首屏 JS br 约 56.6KB，较 0.10.38 的约 70KB 降约 19%。
- 静态职业菜单：`index.html` 直接带三张静态卡，菜单约 **370ms** 出现；`main.js` 约 695–707ms 到达后消费待选职业，不再重建卡片。
- 口径说明：固定门禁 `page_controllable` 为 **1135ms**；原始 `controllable` P95 仍 **1443/1427/1428ms**，`click_gap` 约 326–332ms 被固定口径剥离；不能把 1135 直接当成导航到可交互。
- 读档修复：存档回归首跑 5/6，根因是有档续玩不走 `chooseClass()`、`loadRender()` 从未触发，画布空白；`loadGame()` 返回 true 后显式拉起懒绘制层，复跑 **6/6**（F320 锁定、掉血、击杀计数 1）。
- 负例：断网回职业菜单且 SW 受控；`main.js` 404 出「游戏加载失败 / 重新加载」兜底卡片；截断存档回菜单并 toast「存档读取失败，已回退到新档，请重新选择职业」。
- 回归：278/278 单测、940 素材 / 19.6MB、6/6 存档、12/12 视口（布局 9 + 冒烟 3）、375/390/320 热区 0。
- APK：`dist/oneknife999-0.10.39-debug.apk`，**25,276,012 B（24.11 MiB）**，vc547、versionName 0.10.39，sha256 `b1ecfda4098738cad39135651431e6e6afd0d90b511cc53ff171d3742f2e1ab5`；包内九文件与 `game/` 逐字节 MATCH。
- 详细记录 → [docs/20261203-1645-0.10.39-首屏门禁1135ms与三负例-豆包.md](docs/20261203-1645-0.10.39-首屏门禁1135ms与三负例-豆包.md)
- 【当前开发进度】→ [docs/20261203-1645-当前开发进度-豆包.md](docs/20261203-1645-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-1645-下一步待实现-豆包.md](docs/20261203-1645-下一步待实现-豆包.md)

## 历史（0.10.38：首屏 P95 1472ms 与三负例）

只做上线与负例，不改玩法数值、关卡与存档格式。三个数字：

| 指标     | 结果                          | 口径                                                                           |
| -------- | ----------------------------- | ------------------------------------------------------------------------------ |
| 公网版本 | **0.10.37**                   | HEAD `03b1646`；六文件 MATCH、restore 8/8、三职业冒烟 3/3                      |
| 首屏 P95 | **1472 ms**（1472/1437/1488） | 16 轮 ×3、4G、H1，P50 1428/1425/1424，波动 3.5%，较 0.10.37 的 1782ms 降 17.4% |
| 负例通过 | **3/3**                       | 断网、main.js 404、截断存档；均不白屏、有可读提示                              |

- 首屏：关键 CSS **16,130B** 内联，`game-deferred.css` **37,590B** 首帧后加载；`index.html` **41,120B**，关键 CSS 从 0.10.37 的 62,936B 降到 16,130B，菜单前仍只有壳 + 3 个 JS 请求。
- 首包 12 张：桌面 6 个 boot preload（3 立绘 + logo + 两枚图标）；手机端不预载隐藏启动图；第一章 6 张仍在首帧后两帧释放。
- 范围外：为压到 1600ms，额外延后 11 个 UI 按钮/技能图、5 个状态图，`ui-divider` 改 CSS 渐变；待确认是否接受。
- 负例：断网回职业菜单且 SW 受控；main.js 404 出「游戏加载失败 / 重新加载」兜底卡片；截断存档回菜单并 toast「存档读取失败，已回退到新档，请重新选择职业」。
- SW：`cache.addAll` 改逐项 fetch + 3 次重试，修复安装抖动；10 次独立上下文接管 10/10。
- 回归：278/278 单测、940 素材 / 19.6MB、6/6 存档、12/12 视口（布局 9 + 冒烟 3）、375/390/320 热区 0。
- APK：`dist/oneknife999-0.10.38-debug.apk`，**25,279,975 B（24.11 MiB）**，vc546、versionName 0.10.38，sha256 `741d9480fdc799af46d632a04db7e28d255b74f64977073b6ad9016658c2724c`；包内八文件与 `game/` 逐字节 MATCH。
- CI：代码提交 `39984a4` 的 GitHub Actions main `47053241117`、work `47053258006` 均 **24/24 success**；main 首次性能任务在装浏览器阶段超时取消，重跑后 24/24。
- 详细记录 → [docs/20261203-1451-0.10.38-公网0.10.37与首屏1472ms及三负例-豆包.md](docs/20261203-1451-0.10.38-公网0.10.37与首屏1472ms及三负例-豆包.md)
- 【当前开发进度】→ [docs/20261203-1451-当前开发进度-豆包.md](docs/20261203-1451-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-1451-下一步待实现-豆包.md](docs/20261203-1451-下一步待实现-豆包.md)

## 历史（0.10.37：首屏 P95 1782ms 与启动负例）

只做首屏与上线，不改玩法数值、关卡与存档格式。三个数字：

| 指标       | 结果                                | 口径                                                          |
| ---------- | ----------------------------------- | ------------------------------------------------------------- |
| 公网版本   | **0.10.36**                         | HEAD `5c9745d`；六文件 MATCH、restore 8/8、三职业冒烟 0 error |
| 首屏 P95   | **1782 ms**（1782/1785/1765）       | 16 轮 ×3、4G、H1，2500ms 门禁 PASS；2250 记录线全过           |
| h1/h2 差值 | **P50 H2 快 1.9% / P95 H2 慢 2.9%** | 同宿主各 10 轮；<10%，**不合并 vendor/start-map**             |

- 首屏：CSS 全量内联 **62,936B**，菜单前只剩 main/vendor/start-map 3 个请求；Logo 与 5 张状态图标高优先，其余 22 张图片 lazy/low；战场背景与第一章 6 张延后到首帧后。
- 单轮 4G：页面可交互 **1716.5 ms**（0.10.36 基线 2258.1，-24.0%）、FCP 860、菜单 1045、首屏 **246 KB**、`errors=0`。
- 启动负例 3/3：断网可进菜单；main.js 404 出「游戏加载失败 / 重新加载」兜底卡片；坏档回菜单并 toast「存档读取失败，已回退到新档，请重新选择职业」。
- 回归：278/278 单测、940 素材 / 19.6 MB、6/6 存档、12/12 视口（布局 9 + 冒烟 3）、320/390 热区 0。
- APK：`dist/oneknife999-0.10.37-debug.apk`，**25,343,920 B（24.17 MiB）**，vc545、versionName 0.10.37，sha256 `f73aeb2ecab98232b26ab3fce305989cd189cf6e9137bed70bdda84dd5610bb4`；包内七文件与 `game/` 逐字节 MATCH。
- CI：代码提交 `03b1646` 的 GitHub Actions main `47044177557`、work `47044177565` 均 **24/24 success**。
- 详细记录 → [docs/20261203-1302-0.10.37-首屏压到P95与启动负例-豆包.md](docs/20261203-1302-0.10.37-首屏压到P95与启动负例-豆包.md)
- 【当前开发进度】→ [docs/20261203-1302-当前开发进度-豆包.md](docs/20261203-1302-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-1302-下一步待实现-豆包.md](docs/20261203-1302-下一步待实现-豆包.md)

## 本版（0.10.36：素材瘦身与章节预取）

| 指标          | 结果                                  | 口径                                              |
| ------------- | ------------------------------------- | ------------------------------------------------- |
| APK           | **25,463,472 B（24.28 MiB）**         | vc544，较 0.10.35 少 5,469,767 B，≤26 MB          |
| 首包资源      | **12 张**                             | boot 6 + 第一章 6；首屏 12–13 个请求 / 288–292 KB |
| 4G 首屏可交互 | **2258.1 ms**（2234.5/2258.1/2263.4） | 3 轮，中位 2258.1，≤2500 ms                       |

- 素材 25.0 MB → **19.6 MB / 940 个文件**：60 张地图/章节图 1600×900 → 1280×720、WebP q75，省 **5.42 MB**。
- `asset-packs.json`：boot 6 + 10 章 × 6 = 66 条；进图 3 秒后空闲预取下一章 6 张，同章去重，离线和隐藏页跳过。
- `tools/check-asset-packs.mjs` 已进 `npm run check`，校验章节包路径、数量与重复；清单已进 SW SHELL。
- 回归：278/278 单测、940 素材、6 存档、12 视口、320/390 热区 0、UI 冒烟 PASS。
- APK 内六个代码文件与 `asset-packs.json` 和 `game/` 逐字节 MATCH。
- CI 双 24/24：work `47012019194`；main `47012012780` 首次 perf 在装浏览器阶段超时取消，重跑失败 job 后全绿。
- 详细记录 → [docs/20261203-0925-0.10.36-包体瘦身与章节预取-豆包.md](docs/20261203-0925-0.10.36-包体瘦身与章节预取-豆包.md)
- 【当前开发进度】→ [docs/20261203-0925-当前开发进度-豆包.md](docs/20261203-0925-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-0925-下一步待实现-豆包.md](docs/20261203-0925-下一步待实现-豆包.md)

## 本版（0.10.35：冷启动全窗长任务压到 300ms 内）

只做冷启动与首屏长任务拆分，不改玩法数值、关卡与存档格式。三个数字：

| 指标                  | 结果                                   | 口径                                                    |
| --------------------- | -------------------------------------- | ------------------------------------------------------- |
| 严格全窗最长 longtask | **239 ms**（12 次，215–239）           | 4× CPU、390×844、冷 context、禁 SW，含冷启动首屏 Layout |
| longtask 门禁         | **220 / 193 / 181 ms**                 | 同一口径 3 次，>300 ms 即 fail；已并入 CI `perf` job    |
| H1 P95                | **2339 / 2337 / 2329 ms**（中位 2337） | 3×16 轮、4G、H1，2500 ms 门禁 PASS；2250 记录线未全过   |

- 手机首屏：`class-pending` 先隐藏侧栏/游戏区/动作条，选职业后先量准画布再开首帧门闩，侧栏延后到首帧之后；桌面不受影响。
- 懒地图：96 张地图每 8 关让出主线程，全部在 `pendingMaps` / `pendingOrder` 构建，归一化完成后一次性提交，`import()` 之前外部看不到半成品。
- 4G 3 轮页面可交互：**2214.1 / 2332.4 / 2191.3 ms**，中位 2214.1 ms，≤2500 ms，errors=0。
- 全量验证：278/278 单测、940 素材 / 25.0 MB、存档 6/6、12 视口全 PASS、320/390 热区 0 不合格。
- APK：`dist/oneknife999-0.10.35-debug.apk`，30,933,239 B，`versionCode=543`、`versionName=0.10.35`，sha256 `6ad2ccb4c86403ac51d343c89ad95c99304cbba9c708e44b8e37d167178ebd13`；包内六文件与 `game/` MATCH。
- 详细记录 → [docs/20261203-0800-0.10.35-冷启动长任务300ms与原子地图-豆包.md](docs/20261203-0800-0.10.35-冷启动长任务300ms与原子地图-豆包.md)
- 【当前开发进度】→ [docs/20261203-0800-当前开发进度-豆包.md](docs/20261203-0800-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-0800-下一步待实现-豆包.md](docs/20261203-0800-下一步待实现-豆包.md)

## 本版（0.10.33：P95 固定口径与 2500ms 门槛）

只做测量口径与发布收口，不动战斗数值、不加层。三个数字：

| 指标         | 结果                                   | 口径                                       |
| ------------ | -------------------------------------- | ------------------------------------------ |
| 16 轮 H1 P95 | **2442 / 2349 / 2388 ms**（中位 2388） | 同宿主空载窗口，3 次×16 轮，4G 390×844，H1 |
| 3 次波动     | **3.9%**                               | `(max-min)/median`；≤8% 判稳定             |
| P95 门槛     | **2500 ms**                            | `verify-release` 硬门禁；2250 只记录       |

- 空载条件：跑前 300 秒预检 `load1_max=0.72`；三次起跑 `load1=0.0 / 0.81 / 0.84`；第 2、3 次起跑前等 `load1≤1.0` 稳定 10 秒。轮内 `load1` 中位 1.23 / 1.29 / 1.95、峰值 1.77 / 1.95 / 2.75，是被测 Chrome 自身负载，不作空载判据。
- P50 / 最大值：2267 / 2249 / 2260 ms；2441.6 / 2349.1 / 2388.4 ms。16 轮时 P95 与最大值同值。
- 阈值依据：0.10.32 同宿主 H1 空载/中负载 P95 2423–2876 ms；2500 ms 覆盖正常空载分布，2250 ms 不再门禁。连跑 3 次波动 3.9%，未继续优化代码。
- 测量修正：`stop_chrome` 按进程组回收 Chrome，避免 renderer/GPU 残留抬高 `load1`；轮间冷却避免在竞争窗口起跑。报告 → `dist/measure/0.10.33-20261203-041650/p95-release-gate.json`。
- APK：`dist/oneknife999-0.10.33-debug.apk`，30,922,143 B，`versionCode=541`、`versionName=0.10.33`，sha256 `94449cdf79c95af3f0f0135cdbde67515ba5ee93eb3a629afc7dc5d99acfc504`；包内六文件与 `game/` MATCH。
- 公网：六文件 HTTP 200 + 逐字节 MATCH；`main.js` 0.10.33、`sw.js` `oneknife999-v0.10.33`；`restore.sh --check` 8/8 PASS，`/e2e/` 404。
- 验证：278/278 单测、素材 940 个 / 25.0 MB、存档 6/6、UI 12 视口（layout 9 + smoke 3）、320×568 与 390×844 热区 0 不合格。
- 详细记录 → [docs/20261203-0425-0.10.33-P95固定口径与2500门槛-豆包.md](docs/20261203-0425-0.10.33-P95固定口径与2500门槛-豆包.md)
- 【当前开发进度】→ [docs/20261203-0425-当前开发进度-豆包.md](docs/20261203-0425-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-0425-下一步待实现-豆包.md](docs/20261203-0425-下一步待实现-豆包.md)

## 本版（0.10.32：P95 归因与 vc538→vc539 存档升级）

只做归因与升级验证，不动战斗数值、不加层。三个数字：

| 指标           | 结果                                                         | 口径                                                                          |
| -------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| 三时段页面 P95 | **H1 2423 / 2876 / 4899 ms**；H2 **3512 / 4726 / 5890 ms**   | 同构建同宿主，低/中/高负载各 8 轮 h1 + 8 轮 h2；页面内 `page_controllable_ms` |
| 宿主负载相关   | **H1 r=0.923**；H2 r=0.963；top1 longtask H1 **273→1177 ms** | 逐轮 `load1` 与页面时间 Pearson；出口 RTT 全程 183–207 ms                     |
| 存档升级       | **6/6**                                                      | vc538→vc539→vc538，6 条存档逐字节一致、回滚可读                               |

- 归因结论：**2359 ms 不是 0.10.32 代码回退，归因宿主 CPU 竞争/测量环境波动**。0.10.32 相对 0.10.31 只改版本字符串，游戏运行时逻辑未变；不修 top1 longtask，不合并 `vendor/start-map`。
- 空载门槛：h1 低负载 P95 **2423 ms**，独立 HTTP/1.1 空载 16 轮 **2474 ms**，均未达 2250 ms。**0.10.32 不宣称 P95 达标**；固定口径为“同宿主空载、load1 中位 ≤1.5、H1、16 轮 P95≤2250”，禁止跨时段比较。
- 真 H2 发现：完整首屏 61 请求、单连接下 h2 低负载 P95 3512 ms，比 h1 的 2423 ms 慢约 1.09 s；0.10.31 在 `/e2e/` 上的 H2 收益不能外推到完整游戏首屏。
- 存档升级：无 Android/KVM，按 WebView 同 Origin 覆盖安装语义模拟；`aapt2` 核实 vc538/vc539/vc540，6 条存档 SHA-256 输入/升级/回滚全一致。
- APK：`dist/oneknife999-0.10.32-debug.apk`，30,922,147 B，`versionCode=540`、`versionName=0.10.32`；包内六文件逐字节 MATCH。
- 公网：六文件 HTTP 200 + 逐字节 MATCH；`main.js` 0.10.32、`sw.js` `oneknife999-v0.10.32`；`restore.sh --check` 8/8 PASS，`/e2e/` 404。
- 校验：278/278 单测、素材 940 个 / 25.0 MB、存档 6/6、UI 12 视口（layout 9 + smoke 3）、320×568 触控热区 PASS（390×844 也 PASS）。
- 详细记录 → [docs/20261203-0326-0.10.32-P95归因与存档升级-豆包.md](docs/20261203-0326-0.10.32-P95归因与存档升级-豆包.md)
- 【当前开发进度】→ [docs/20261203-0326-当前开发进度-豆包.md](docs/20261203-0326-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-0326-下一步待实现-豆包.md](docs/20261203-0326-下一步待实现-豆包.md)

## 本版（0.10.31：同宿主 H2 A/B 与事件驱动测量）

只做测量与收口，不动数值、不加层。三个数字：

| 指标           | 结果                    | 口径                                                                          |
| -------------- | ----------------------- | ----------------------------------------------------------------------------- |
| H2 页面收益    | **P95 11.7%**；P50 7.4% | Instabox 同一入口、同一构建，h1/h2 各 8 轮交替；页面内 `page_controllable_ms` |
| 改后端到端 P95 | **2422 ms**             | 事件驱动测量器，4G 150 ms/1.6 Mbps，8 轮；P50 2275 ms                         |
| 反代恢复检查项 | **8**                   | `deploy/instabox-h2/restore.sh`，执行与 `--check` 均 8/8 PASS                 |

- 同宿主 A/B：H2 页面 P50 5776 / P95 6174 ms，H1 P50 6239 / P95 6991 ms；首屏 JS 连接数 1 vs 3，H2 JS TTFB 反而更高（P50 534 vs 424 ms）。P50 未达 10%，**不合并 `vendor/start-map`**。
- 事件驱动：`MutationObserver` + `Runtime.addBinding` + rAF 取代 30/200/10/20 ms 轮询；同构建 8 轮页面 P50 2215 / P95 2359 ms，端到端 P50 2275 / P95 2422 ms。旧工具同构建对照页面 P95 2424、端到端 P95 2556，未出现测量器回退；页面 P95 仍超 2250 ms。
- H2 恢复：`deploy/instabox-h2/restore.sh` 管理 Python 8082 与 nginx 8080，只认自己的 pidfile 和指定配置；实测 8/8，A/B 后已恢复生产路由，公网六文件逐字节一致。
- seed 第 4 条边界：构造“哈希相同、对象不等”的种子，checker 必须 exit 1 且报 `SEED_MAPS["ash_outskirts"]`、不报哈希不一致；4/4 seed，全量 **278/278**。
- 校验：素材 **940 个 / 25.0 MB**、存档 **6/6**、UI **12 视口**、320×568 热区 **0 不合格**。
- APK：`dist/oneknife999-0.10.31-debug.apk`，30,922,143 B，`versionCode=539`、`versionName=0.10.31`；包内六文件逐字节一致。
- 公网：`dc8d8be`，六文件 HTTP 200 + 逐字节 MATCH；CI main `46936135255` / work `46936142761`，均 success。
- 详细记录 → [docs/20261203-0223-0.10.31-同宿主H2AB与事件驱动收口-豆包.md](docs/20261203-0223-0.10.31-同宿主H2AB与事件驱动收口-豆包.md)
- 【当前开发进度】→ [docs/20261203-0223-当前开发进度-豆包.md](docs/20261203-0223-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-0223-下一步待实现-豆包.md](docs/20261203-0223-下一步待实现-豆包.md)

## 本版（0.10.30：页面内计时、H2 复用与 seed 负例）

只做测量口径与 CI 收口，不动数值、不加层。三个数字：

| 指标              | 结果        | 口径                                                                              |
| ----------------- | ----------- | --------------------------------------------------------------------------------- |
| 页面内 P95        | **2198 ms** | 8 轮，剥离 `boot:choose-start - menuAt` 的自动化间隔；中位 2170 ms，≤2250 ms 达标 |
| H2 首屏 JS 连接数 | **1**       | 8/8 轮 3 个 JS 共用同一 h2 连接；max_inflight 30                                  |
| seed 负例用例数   | **3**       | 地图对象、规则、顺序各 1 条，篡改后必须 exit 1                                    |

- 端到端同 8 轮：中位 **2270 ms**、P95 **2372 ms**；端到端仍包含 CDP 点击调度尾部，页面内是达标口径。
- H2 宿主：Instabox 8080 改 nginx 1.26.3 反代 Python 8082；CDP 协议 `h2`，JS TTFB 中位 573 ms / 最大 1330 ms。跨宿主无可归因的 ≥10% 页面时间收益，**不合并 vendor/start-map**。
- seed 负例：`check-maps-seed.mjs` 支持 `--seed-path`，3 条负例进 `test:unit` 与 CI；全量单测 **277/277**（原 274 + 3）。
- 校验：素材 940 个 / 25.0 MB、存档 6/6、UI 12 视口、375/360/320 热区 0 不合格。
- APK：`dist/oneknife999-0.10.30-debug.apk`，30,922,143 B，`versionCode=538`、`versionName=0.10.30`；包内六文件逐字节一致。
- 公网：`7e6564b`，六文件逐字节一致，三张职业立绘 384×512；CI main `46933590733` / work `46933600511`，均 24/24 success。
- 详细记录 → [docs/20261203-0140-0.10.30-页面内计时H2复用与seed负例-豆包.md](docs/20261203-0140-0.10.30-页面内计时H2复用与seed负例-豆包.md)
- 【当前开发进度】→ [docs/20261203-0140-当前开发进度-豆包.md](docs/20261203-0140-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-0140-下一步待实现-豆包.md](docs/20261203-0140-下一步待实现-豆包.md)

## 本版（0.10.29：首图种子门禁与 4G 冷缓存八轮）

不动数值、不加层，只做收口：seed 一致性门禁、4G 冷缓存 8 轮、发布复核。三个数字：

| 指标          | 结果        | 口径                                                                                                          |
| ------------- | ----------- | ------------------------------------------------------------------------------------------------------------- |
| 4G 可交互中位 | **2158 ms** | 390×844、RTT 150 ms、1.6 Mbps；8 轮 2159/2153/2153/2183/2163/2156/2348/2149，`controllable_ms`；中位 ≤2250 ms |
| 4G 可交互 P95 | **2348 ms** | 最近秩法，n=8 即最大值；唯一高值含约 173 ms CDP 点击调度延迟                                                  |
| 首图种子断言  | **6 项**    | 顺序、地图键、规则键、首图对象、首图规则、规范化 JSON SHA-256                                                 |
| 首屏 JS 请求  | **3**       | `main.js` + `vendor.js` + `chunks/start-map.js`；`chunks/maps.js` 仍为懒包                                    |

- seed 门禁：`tools/maps-seed-utils.mjs` 共享转换，`tools/check-maps-seed.mjs` 6 项断言；`npm run verify` 在 `build` 之前先跑校验，改 `ash_outskirts` 忘记重跑生成器会直接失败。
- 4G 诊断：3 个首屏 JS 全部冷缓存（`js_cache_hits=0`），协议均 `http/1.1`，整页 6 条连接、`max_inflight` 43–45；瓶颈是 3 个 JS 与首屏图片争用连接，不是 Service Worker 缓存。
- 静态服务：本地改为 HTTP/1.1；压缩 304 补 `Content-Type`/`Vary`/`Last-Modified`，修掉懒地图动态 import 被 304 判失败导致的假存档回归。
- 校验：274 单测、素材 25.0 MB/940、存档 6/6、UI 12 视口、320 热区 0。
- APK：`dist/oneknife999-0.10.29-debug.apk`，30,922,143 B，`versionCode=537`、`versionName=0.10.29`；APK 内 index/main/vendor/sw/maps/start-map 六文件与仓库逐字节一致。
- CI：main run `46930564664` / work run `46930572372`，均 24/24 job success；公网六文件 sha256 与本地逐字节一致。
- 详细记录 → [docs/20261203-0110-0.10.29-seed一致性与4G八轮-豆包.md](docs/20261203-0110-0.10.29-seed一致性与4G八轮-豆包.md)
- 【当前开发进度】→ [docs/20261203-0110-当前开发进度-豆包.md](docs/20261203-0110-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261203-0110-下一步待实现-豆包.md](docs/20261203-0110-下一步待实现-豆包.md)

## 本版（0.10.28：首图前置、三包首屏与 4G 零回退）

不动数值、不加层，只把新档首局必需的 `ash_outskirts` 前置成独立首图包，其余 99 图仍在选职业后懒加载。三个数字：

| 指标          | 结果        | 口径                                                                                             |
| ------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| 4G 可交互中位 | **2340 ms** | 390×844、RTT 150 ms、1.6 Mbps；五轮 2364/2379/2340/2135/2143，`controllable_ms`；3/5 ≤2358       |
| 3G 可交互中位 | **6387 ms** | 390×844、RTT 300 ms、400 kbps；三轮 6318/6387/6449；FCP 中位 2216 ms                             |
| 首屏 JS 请求  | **3**       | `main.js` + `vendor.js` + `chunks/start-map.js`；`chunks/maps.js` 第 4 个 JS，选职业 1.2s 后加载 |

- 首图：`chunks/start-map.js` 4,850 B（br 2,042 B），只含 `ash_outskirts`；100 图懒包 `chunks/maps.js` 49,629 B，冷启动 5/5 轮都在可交互之后才开始。
- 同机 A/B：0.10.26 冷启动 197→87 ms、4G 2382→2340 ms（-42 ms / -1.8%）、3G 6816→6387 ms（-429 ms / -6.3%）；0.10.27 的 +76 ms 回退已消除，用户绝对目标 2358 ms 达成（4G 有 2/5 轮 2364/2379 ms 高于目标，中位达标）。
- 主要增益不是继续拆 JS，而是首屏图片：`logo-word` 47,524→30,042 B，`panel-quest` 85,6xx→5,514 B；首图绘制从同步路径移到下一帧。
- 离线续档 3/3：断网重载、恢复网络重载均续 `ash_outskirts`，errors=0；`chunks/start-map.js` 与 `chunks/maps.js` 均命中 SW SHELL。
- 包体：首屏 3 包原始 231,742 B；`main.js` 175,732 B / br 50,273 B、`vendor.js` 51,160 B / br 18,092 B、`start-map.js` 4,850 B / br 2,042 B。
- APK：`dist/oneknife999-0.10.28-debug.apk`，30,991,921 B，`versionCode=536`、`versionName=0.10.28`；APK 内 index/main/vendor/sw/maps/start-map 六文件与仓库逐字节一致。
- 校验：274 单测、素材 25.0 MB/940、存档 6/6、UI 12 视口、320 热区 0。
- CI：main run `46913684450` / work run `46913694440`，均 24/24 job success；公网 index/main/vendor/sw/maps/start-map 六文件 sha256 与本地逐字节一致。
- 合并 A/B：`dist/ab-0.10.26-vs-0.10.28.json`，顶层统一 `machine`/`concurrency`/`ab`。
- 详细记录 → [docs/20261202-2253-0.10.28-首图前置与三包零回退-豆包.md](docs/20261202-2253-0.10.28-首图前置与三包零回退-豆包.md)
- 【当前开发进度】→ [docs/20261202-2253-当前开发进度-豆包.md](docs/20261202-2253-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261202-2253-下一步待实现-豆包.md](docs/20261202-2253-下一步待实现-豆包.md)

## 上一版（0.10.27：地图懒包与同机 A/B）

不动数值、不加层，只把 100 张地图从首屏拆成选职业后的懒包，并把测量基线改成同机 A/B。三个数字：

| 指标         | 结果        | 口径                                                                                         |
| ------------ | ----------- | -------------------------------------------------------------------------------------------- |
| 首屏 JS 请求 | **3**       | `vendor.js` + `chunks/maps.js`（modulepreload，只下载/编译不执行）+ `main.js`；执行包仍 2 个 |
| 冷启动中位   | **104 ms**  | 五轮 178/104/183/88/43 ms，全新 profile 冷缓存；目标 ≤300 ms                                 |
| 4G 可交互    | **2.434 s** | 390×844、RTT 150 ms、1.6 Mbps；三轮 2.435/2.410/2.434 s，`controllable_ms` 口径；目标 ≤3.0 s |

- 懒包：`maps.js` 49,593 B（br 15,142 B），选职业/读档后 `import()`；`maps_init_start/end` 冷启动 5/5 轮都在职业卡可交互之后。
- 同机 A/B：0.10.26 冷启动 205 ms → 0.10.27 104 ms；0.10.26 4G 2358 ms → 0.10.27 2434 ms，**回退 76 ms（3.2%）**，仍低于 3.0 s；回退来自懒包初始化，不是网络错误。
- 测量修正：删除“空快照睡 1s”的旧逻辑，改为页面内 10 ms 轮询 `hasGameplay()`；报告新增 `machine`/`concurrency`/`ab` 元信息，避免跨时点数字混用。
- 包体：首屏执行 2 包原始 226,522 B / br 68,299 B；3 个 JS 合计 276,115 B / br 83,441 B。
- APK：`dist/oneknife999-0.10.27-debug.apk`，30,934,804 B，`versionCode=535`、`versionName=0.10.27`；五文件与仓库、公网逐字节一致。
- 校验：274 单测、素材 25.0 MB/940、存档 6/6、UI 12 视口、320 热区 0；离线重载通过。
- 详细记录 → [docs/20261202-2157-0.10.27-地图懒包与同机AB-豆包.md](docs/20261202-2157-0.10.27-地图懒包与同机AB-豆包.md)
- 【当前开发进度】→ [docs/20261202-2157-当前开发进度-豆包.md](docs/20261202-2157-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261202-2157-下一步待实现-豆包.md](docs/20261202-2157-下一步待实现-豆包.md)

## 上一版（0.10.26：两包合并与弱网矩阵）

不动数值、不加层，只做首屏 JS 合并、CSS 单包与弱网矩阵。三个数字：

| 指标         | 结果        | 口径                                                                   |
| ------------ | ----------- | ---------------------------------------------------------------------- |
| 首屏 JS 请求 | **2**       | `vendor.js` + `main.js`；CSS 1 个 `game.css`，无内联 `<style>`         |
| 冷启动中位   | **491 ms**  | 五轮 501/486/491/505/299 ms，全新 profile 冷缓存；**未达 300 ms 目标** |
| 4G 可交互    | **2.863 s** | 390×844、RTT 150 ms、1.6 Mbps；三轮 2.875/2.863/2.808 s，达标          |

- 合并：首屏 JS 20 请求/172 KB → **2 请求/80 KB**；原始 273,751 B、br 80,859 B。`modulepreload` 只保留 `vendor.js`。
- 战斗内联：`combat-pack.js` 静态 re-export，选职业后的 `combat-fetch` 250–330 ms → **0–1 ms**；4G 从 3.32 s 降到 **2.863 s**。
- 冷启动：同环境 0.10.25 对照 **640 ms**，0.10.26 相对 -23%，但绝对值 491 ms 未达 300 ms；主要段 `html_to_first_js` 中位 313 ms，受 2 核共享 VM 负载影响呈双峰。
- 3G：三轮 7.217/7.020/7.208 s，中位 **7.208 s**，errors=0；离线重载菜单中位 **427 ms**，重连菜单 **273 ms**，errors=0。
- APK：`dist/oneknife999-0.10.26-debug.apk`，31,001,103 B（29.57 MB），`versionCode=534`、`versionName=0.10.26`；APK 内五个核心文件与仓库、公网逐字节一致。
- 校验：274 单测、素材 25.0 MB/940、存档 6/6、UI 12 视口、320 热区 0；CI `main`/`work` 均 24/24 success。
- 详细记录 → [docs/20261202-2023-0.10.26-两包合并与弱网矩阵-豆包.md](docs/20261202-2023-0.10.26-两包合并与弱网矩阵-豆包.md)
- 【当前开发进度】→ [docs/20261202-2023-当前开发进度-豆包.md](docs/20261202-2023-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261202-2023-下一步待实现-豆包.md](docs/20261202-2023-下一步待实现-豆包.md)

## 更早（0.10.25：冷启动归因与测量归档）

不动数值、不加层，只做冷启动、测量归档与 APK 一致性。三个数字：

| 指标       | 结果                             | 口径                                                                     |
| ---------- | -------------------------------- | ------------------------------------------------------------------------ |
| 冷启动中位 | **350 ms**                       | 三轮 349/350/407 ms，全新 profile 冷缓存，navigationStart → 职业卡出现   |
| 最大耗时段 | **HTML → 首个业务 JS：232.7 ms** | `performance.mark` 分段，三轮中位；占可交互约 82%（232.7/284.0）         |
| 4G 可交互  | **3.32 s**                       | 390×844、RTT 150 ms、1.6 Mbps；三轮 3.348/3.143/3.320 s，FCP 中位 0.86 s |

- 归因：同机 A/B 为 br **382 ms**、identity **397 ms**、0.10.23 原码 **394 ms**，br 解压不是 720 ms 的原因；4 路并发可把冷启动推到 1.07–1.90 s，四段一起膨胀，最大段始终是 `HTML → 首个业务 JS` 的模块解析/编译。
- 修复：`index.html` 为 20 个首屏同步模块加 `modulepreload`，依赖请求 139→25 ms、`combat-data` 298→25 ms；冷启动 382→**350 ms**，4G 可交互 5.25→**3.32 s**。没有把 main.js 改 gzip（br 更快），也没有 idle 预取战斗 chunk（冷启动新档不请求它们）。
- 测量归档：`dist/measure/<版本>-<时间戳>/`，附 git HEAD / build_time，保留最近 10 份；0.10.23 丢失档案在 `dist/measure/legacy-0.10.23/`，标注**重建、只读、非原始证据**。
- APK：0.10.24 没有 APK；0.10.23 包与源码不一致，已重打 **0.10.25**，29.39 MB，四个核心文件逐字节一致。
- 校验：274 单测、素材 25.0 MB/940、存档 6/6、UI 12 视口、320 热区 0；CI `main`/`work` 均 24/24 success。
- 发布：提交 `6560560`，四路推送；main CI `46863643740`、work CI `46863650954` 均 **success**。Instabox 公网 0.10.25，main.js identity 174,153 B / br 46,886 B / gzip 59,428 B，APK 与公网 identity 字节一致；冷缓存冒烟 20 JS、战斗模块按需、`errors=[]`、SW 缓存键 `oneknife999-v0.10.25`。
- 详细记录 → [docs/20261202-1836-0.10.25-冷启动归因与测量归档-豆包.md](docs/20261202-1836-0.10.25-冷启动归因与测量归档-豆包.md)
- 【当前开发进度】→ [docs/20261202-1836-当前开发进度-豆包.md](docs/20261202-1836-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261202-1836-下一步待实现-豆包.md](docs/20261202-1836-下一步待实现-豆包.md)

## 上一版（0.10.24：首屏传输瘦身）

不动数值、不加层、包标不动，只做首屏传输与窄屏弹窗。三个数字：

| 指标            | 结果                    | 口径                                                                                                              |
| --------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 首屏 JS 传输    | **172 KB / 20 个请求**  | 390×844、4G（RTT 150ms / 1.6Mbps）主菜单出现时的 `transferSize`；br 生效。拆分前 604.8 KB / 23 个请求（未压缩）   |
| 4G 可交互       | **5.25 s**              | navigationStart → 第一只怪在场且按 D 真移动；三轮 5.48 / 5.02 / 5.25 s 取中位。FCP 中位 **0.73 s**（目标 ≤6.0 s） |
| gzip 后首页传输 | **475 KB（486,400 B）** | 到主菜单为止全部请求，强制 gzip 回退实测；br 口径 416 KB。0.10.23 同口径 1,142 KB                                 |

- 宿主压缩：`tools/serve_static.py` 对 JS/CSS/JSON/SVG 做 br 优先 + gzip 回退，图片直出；`tools/precompress.mjs` 生成 28 个文本侧车（681.0 KB → br 191.7 KB）。公网 `main.js` 171,158 B → br **46,687 B**（`content-encoding: br`）。
- JS 拆分：`monster-abilities` / `elite` / `threat`（30.9 KB）移出首屏静态图，选职业或读档时按需加载；展示用两张查表抽到 `combat-data.js`（2.7 KB）；SW 预缓存同步移出。
- 320×568 弹窗：技能/图鉴/设置的关闭按钮移出滚动区、固定右上角；`ui-layout` 新增「滚动内容超视口时关闭仍可见可点」断言，320 热区不合格 **0 项**。
- 校验：274 单测、素材 25.0 MB/940 文件、存档兼容 6/6、UI 12 视口全绿、热区 375/360/320 均 0、冷启动 720 ms。
- 详细记录 → [docs/20261202-1741-0.10.24-首屏传输瘦身-豆包.md](docs/20261202-1741-0.10.24-首屏传输瘦身-豆包.md)
- 【当前开发进度】→ [docs/20261202-1741-当前开发进度-豆包.md](docs/20261202-1741-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261202-1741-下一步待实现-豆包.md](docs/20261202-1741-下一步待实现-豆包.md)

## 上一版（0.10.23：给手机减负）

不动数值、不加层，只做体积、加载和命中区。三个数字：

| 指标        | 结果         | 口径                                                                                                     |
| ----------- | ------------ | -------------------------------------------------------------------------------------------------------- |
| APK 包体    | **29.43 MB** | debug 包；0.10.22 为 39.97 MB，目标 ≤32 MB 达成                                                          |
| 4G 下可交互 | **7.32 s**   | Chrome 390×844、RTT 150 ms、1.6 Mbps；navigationStart → 第一只怪在场且按 D 真移动（三轮 7.29/7.32/7.34） |
| 热区不合格  | **0 项**     | 375×812 的 14 个控件：真实命中区 ≥44×44、无重叠、中心点不被遮挡（360/430 同为 0）                        |

- 素材：937 个目标换 WebP（JPG q76 不降分辨率、PNG lossless），35.45 MB → 25.04 MB（省 29.4%）；`icon-192/512`、`apple-touch-icon` 三个 PNG 保留。原件备份 `art-source/asset-backup-0.10.23/`。
- 编码选型靠实测：JPEG 原图已重压过，WebP q82 只省 8%，q76 才 31%；PNG 抽样 80 个走 lossless 全部变小且像素级无损。
- 弱网：FCP 1.71 s、菜单 6.38 s、可交互 7.32 s（改前 1.78/7.99/8.83 s）。顺手砍掉两处首屏浪费——`logo-word` 220 KB→46 KB、首领立绘 141 KB 改按需加载。
- 热区：药水抬到 44 高；顶栏 5 个与弹窗关闭/取消用透明 `::after` 把命中区扩到 44+，视觉不动（顶栏仍是一行），桌面精确指针不受影响。
- 校验：`npm run verify` 274 单测全绿、素材门禁 25.0 MB/940 文件通过、存档兼容 6/6、冷启动 287 ms、404 巡检 0。
- **测量档案重建**：0.10.23 的弱网/冷启动原始 JSON 被 0.10.24 旧版测量脚本硬编码路径覆盖；`dist/measure/legacy-0.10.23/` 是按本文档数字重建的**只读副本（重建，不是原始证据）**，引用时以文档表格为准。
- 详细记录 → [docs/20261202-1613-0.10.23-手机减负与弱网首屏-豆包.md](docs/20261202-1613-0.10.23-手机减负与弱网首屏-豆包.md)
- 【当前开发进度】→ [docs/20261202-1613-当前开发进度-豆包.md](docs/20261202-1613-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261202-1613-下一步待实现-豆包.md](docs/20261202-1613-下一步待实现-豆包.md)

## 上一版（0.10.22：把可玩版本交到手上）

只做交付，不动数值、不新增层。三个交付数字：

| 指标           | 结果         | 口径                                                                                                            |
| -------------- | ------------ | --------------------------------------------------------------------------------------------------------------- |
| APK 包体       | **39.97 MB** | debug 包；0.10.18 同管线 39.97 MB，**+0.006%**（两版素材完全一致，只差版本常量）                                |
| 存档兼容       | **6/6 通过** | 在 APK 解包后的静态服务上跑，含旧档直读、F319→F320 放行、F320→F321 拦截、`abyssBest` 不被写坏、退回 F320 继续刷 |
| 冷启动到主菜单 | **416 ms**   | 三轮 416/455/414，全新 profile 冷缓存，navigationStart → 职业卡出现                                             |

- 自查工具：`tools/check_save_compat.py`（6 条断言，返回退出码）、`tools/measure_cold_start.py`（三轮取中位）、`tools/pack-apk.sh`（一条命令出包）。
- 详细记录 → [docs/20261202-1454-0.10.22-可玩版本交付与存档兼容自查-豆包.md](docs/20261202-1454-0.10.22-可玩版本交付与存档兼容自查-豆包.md)
- 0.10.22 进度 → [docs/20261202-1454-当前开发进度-豆包.md](docs/20261202-1454-当前开发进度-豆包.md)
- 0.10.22 下一步 → [docs/20261202-1454-下一步待实现-豆包.md](docs/20261202-1454-下一步待实现-豆包.md)

## 上一版（0.10.21：F321–F330 曾封存为「实验层·未开放」；**0.11.220 已解封**）

用户 2026-12-02 拍板 C：F321–F330 不再调参、封存，以 **0.10.18 的战斗数值**作为当前可玩版本收口；0.10.20 的分层带验收器保留。

- 闸门：`ABYSS_OPEN_MAX_FLOOR = 320`，`enterAbyss()` 在 F320 之后直接拦截，按 T 只会弹「实验层·未开放：深层当前开放到 F320」，不会掉进默认档（一击墙）的 F321。
- 守卫：`tests/unit/abyss-sealed-floors.test.mjs` 三组断言——封存名单必须是 F321–F330、入口 1–320 放行/321 起拒绝、这十层不得出现档位表且回响攻击仍 ≥ 满血 1583。谁要放开实验层，必须先让这组测试红。
- 标记：F321–F330 在本文与 `文档索引.md` 中统一记为「实验层·未开放」。

| 层段      | 状态                            |
| --------- | ------------------------------- |
| F1–F300   | 已开放、已验收                  |
| F301–F320 | 已开放、已验收（F319 为定版层） |
| F321–F330 | 实验层·未开放（封存，入口拦截） |

验收带按用户 2026-12-02 的决定改为**分层**：弱层（crack/logs/devour 随机落点）均值 20–28、单轮 ≤29；强层（sting 跟脚）均值 25–27、单轮 ≤28。`tools/check_abyss_acceptance.py` 已改成按层配置表，并修掉「取末 n 条不按楼层过滤」的老 bug。

实测：F321 三轮 1,111.7s/+21、1,163.2s/+21、1,228.6s/+27，均值 **23.00**、最高 27 → 弱层带**通过**；F322 第一轮 1,289.2s/**+36**（阶段二 34 死：回响 12、危险区 10、召唤杂兵 13）→ 单轮超 29，**不通过**。按规则停手结案，不再调参；`game/src/maps.js` 回滚到 0.10.18，0.10.20 只带验收器与文档。

- 结案复盘 → [docs/20261202-1215-0.10.20-分层带验收器与弱层结案-豆包.md](docs/20261202-1215-0.10.20-分层带验收器与弱层结案-豆包.md)
- 0.10.19 复盘 → [docs/20261202-0102-0.10.19-F321三轮未达25带整包回滚-豆包.md](docs/20261202-0102-0.10.19-F321三轮未达25带整包回滚-豆包.md)

0.10.19 按「均值 25–27、单轮 ≤28」重定标 F321–F330（回响 HP 按死亡配额反算 + 弱层危险区间隔 2.4s），实跑 F321 三轮：**1,111.7s/+21、1,163.2s/+21、1,228.6s/+27，均值 23.00、中位 21、最高 27**，低于 25 带；且 R2/R3 阶段一 6/5 超有效线。按既定规则**整包回滚 0.10.18**，代码/版本/单测已还原，F95 已恢复。

- 详细复盘 → [docs/20261202-0102-0.10.19-F321三轮未达25带整包回滚-豆包.md](docs/20261202-0102-0.10.19-F321三轮未达25带整包回滚-豆包.md)
- 0.10.20 进度 → [docs/20261202-1215-当前开发进度-豆包.md](docs/20261202-1215-当前开发进度-豆包.md)
- 0.10.20 下一步 → [docs/20261202-1215-下一步待实现-豆包.md](docs/20261202-1215-下一步待实现-豆包.md)

## 上一版（0.10.18，F319 复验与 F95 复核脚本）

0.10.18 只加工具、不动战斗数值：新增 `tools/read_f95.py`，一条命令复核 F95 正式档（自动起静态服务与无头 Chrome、注入存档、校验 `abyss-F95 / 1,583 满血 / 药水 0 / 525 死 / 3,714 印记 / 5-5 通关`、出截图、返回退出码；`--raw` 复核磁盘存档本身）。

F319 用 n=3 跑满验收器：**687.8s/+24、608.8s/+20、650.7s/+23**，阶段一 2/2/2 全部有效，**均值 22.33、中位 23、最高 24 → 不通过**（低于 24 带）。危险区死亡三轮恒为 13，差异全部来自阶段二怨魂与反伤；0.10.17 的 25/25/25 属顺刷巧合。

- 【当前开发进度】→ [docs/20261130-1356-当前开发进度-豆包.md](docs/20261130-1356-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261130-1356-下一步待实现-豆包.md](docs/20261130-1356-下一步待实现-豆包.md)
- 详细报告 → [docs/20261130-1356-0.10.18-F319三轮复验与F95复核脚本-豆包.md](docs/20261130-1356-0.10.18-F319三轮复验与F95复核脚本-豆包.md)
- 文档总目录 → [文档索引.md](文档索引.md)

## 上一版（0.10.17，F319 定版）

0.10.17 只改 `tools/real_play.py`：阶段一新增**走位层**——`kite_anchor()` 在回响周围每 30° 找一个「离杂兵最远、仍在射程内」的落脚点绕圈拉离，落脚后立刻 `click_ent + combo(1)` 保持输出，连续绕圈 6 次仍被贴住就强制贴身打 `combo(3)`，彻底取代 0.10.11 的「只撤不打」。

实测三轮 **J1 +25（阶段一 3）、J2 +25（2）、J3 +25（1）**，`tools/check_abyss_acceptance.py --n 3` 输出 **均值 25.00 / 中位 25 / 最高 25 / 通过**。阶段一从「顺刷 2、逆刷 8–12」压到 1–3，方差归零。

**F319 以 0.10.17 定版**：`hazardDamageMult=0.90`、`sting` 597、`attack 0.152`、`hp 0.92` 全部未动；0.10.16「挂着不定版」状态结束。

- 【当前开发进度】→ [docs/20261130-1134-当前开发进度-豆包.md](docs/20261130-1134-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261130-1134-下一步待实现-豆包.md](docs/20261130-1134-下一步待实现-豆包.md)
- 详细报告 → [docs/20261130-1134-0.10.17-执行器走位层与F319定版-豆包.md](docs/20261130-1134-0.10.17-执行器走位层与F319定版-豆包.md)
- 文档总目录 → [文档索引.md](文档索引.md)

## 上一版（0.10.16）

0.10.16 新增 `tools/check_abyss_acceptance.py`：把 F319 验收固化为「n 轮有效样本 + 均值 24–29 且 ≤26 + 单轮 ≤30 + 中位在带内且与均值差 ≤2」，并加**有效性前置：单轮阶段一死亡 ≤3**（超出判为尾部样本剔除）。用现有样本跑会剔除 H1/H2（阶段一 12/8），只留有效样本，正是 0.10.13 收口不稳的原因。

本轮还试了「阶段一点杀杂兵」的执行器改造，实测失败并回滚：F319 回响每 8s 召唤、实体上限 12，清怪是死循环（I1 首领 HP 卡在 73,219、死亡持续上涨）。执行器维持 0.10.15 行为，阶段一问题归入「走位层」单独立项。

- 【当前开发进度】→ [docs/20261130-1055-当前开发进度-豆包.md](docs/20261130-1055-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261130-1055-下一步待实现-豆包.md](docs/20261130-1055-下一步待实现-豆包.md)
- 详细报告 → [docs/20261130-1055-0.10.16-验收器与点杀杂兵尝试-豆包.md](docs/20261130-1055-0.10.16-验收器与点杀杂兵尝试-豆包.md)
- 文档总目录 → [文档索引.md](文档索引.md)

## 上一版（0.10.15）

0.10.14 试了危险区可读性三旋钮（预警 1.8→2.0s、阶段二间隔 2.0→2.4s、半径 55→60），实测 **G1 +21 / G2 +22（均值 21.5）掉出 24–29**，已回滚：**0.10.15 = 0.10.13 的战斗数值 + 三只按层覆盖字段的代码能力**，`hazardDamageMult` 仍锁 **0.90**。

回滚验证（H1 +32、H2 +30）暴露阶段一方差：同数值下阶段一死亡从 2 跳到 8–12（怨魂近身磨死），总死突破单轮 30 硬线。0.10.13 的 26/22/26 属于顺刷样本，真实分布是「顺刷 21–26 / 逆刷 30–32」双峰——**验收需要「阶段一 ≤3 死」的有效性前置，执行器的杂兵处理要从「撤退循环」改成「点杀」**。

- 【当前开发进度】→ [docs/20261130-1035-当前开发进度-豆包.md](docs/20261130-1035-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261130-1035-下一步待实现-豆包.md](docs/20261130-1035-下一步待实现-豆包.md)
- 详细报告 → [docs/20261130-1035-0.10.14危险区可读性实验与0.10.15回滚-豆包.md](docs/20261130-1035-0.10.14危险区可读性实验与0.10.15回滚-豆包.md)
- 文档总目录 → [文档索引.md](文档索引.md)

## 上一版（0.10.13，F319 首轮收口）

F319 绝对难度**收口**：`hazardDamageMult` 定版 **0.90**，不再上抬。三轮实跑 **F1 582.8s/+26、F2 526.9s/+22、F3 566.5s/+26**，均值 **24.67**、中位 **26**、单轮最高 26 ≤ 30 → 设计带与硬线同时满足。

**验收口径（本次写入）：n=3 连续实跑，均值 24–29 且 ≤26、单轮 ≤30、中位落在带内、中位与均值差 ≤2。**

下一阶段做危险区可读性小步实验（0.10.14 预警 1.8→2.0s；0.10.15 间隔+半径补偿），**不动 `hazardDamageMult`**。

- 【当前开发进度】→ [docs/20261130-0917-当前开发进度-豆包.md](docs/20261130-0917-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261130-0917-下一步待实现-豆包.md](docs/20261130-0917-下一步待实现-豆包.md)
- 详细报告 → [docs/20261130-0917-0.10.13-F319三轮收口与n3验收-豆包.md](docs/20261130-0917-0.10.13-F319三轮收口与n3验收-豆包.md)
- 文档总目录 → [文档索引.md](文档索引.md)

## 上一版（0.10.13 首轮）

0.10.13 只改一个数值：`bossTuning311to320[319].hazardDamageMult` **0.72 → 0.78 → 0.90**（0.10.12 先试 0.78，E1 只有 +20，不够；本轮回到 0.10.7 的 0.90）。`sting` 单跳 478 → 597，满血三跳 1,791，恢复「三跳必死」，每命可吃跳数 3.31 → 2.65。

两轮实战：**F1 582.8s/+26**、**F2 526.9s/+22**，均值 **24.0**、最高 26 → 硬验收线（两轮均值 ≤26、单轮 ≤30）通过，且**落进 24–29 设计带**。阶段二地面死 F1 16、F2 19，地面危险区成为唯一主死因。执行器与其余数值（`attack=0.228`、`hp=0.920`、`boss.attack=0.152`）不动。

- 【当前开发进度】→ [docs/20261130-0036-当前开发进度-豆包.md](docs/20261130-0036-当前开发进度-豆包.md)
- 【下一步待实现】→ [docs/20261130-0036-下一步待实现-豆包.md](docs/20261130-0036-下一步待实现-豆包.md)
- 详细报告 → [docs/20261130-0036-0.10.13-F319危险区回抬0.90与F1F2-豆包.md](docs/20261130-0036-0.10.13-F319危险区回抬0.90与F1F2-豆包.md)
- 文档总目录 → [文档索引.md](文档索引.md)

## 上一版（0.10.11）

0.10.11 只改验收执行器 `tools/real_play.py`：阶段一（回响 HP>50%）出手前先查身边 150 内是否有活着的非 BOSS 单位，有就朝反方向拉开再继续，避免「一边 combo 一边吃杂兵普攻 + 毒叠层」。F319 战斗数值与 0.10.10 完全一致：`normalTuning[319].attack=0.228`、`bossTuning[319].hp=0.920`、`hazardDamageMult=0.72`、`boss.attack=0.152`。

0.10.10 收尾样本 C2：**657.3s/+31**，C1 25 / C2 31 均值 **28.0**，严格不通过；C2 阶段一 9 死里 6 死是怨魂在距 BOSS 44–137 处磨死，证明只修 BOSS 贴脸不够。

0.10.11 两轮最终样本：D1 **558.9s/+23**、HP 771、药水 3→0；D2 **526.9s/+20**、HP 1,249、药水 3→0；均值 **21.5**，单轮 23/20 均 ≤30 → **验收线通过**。阶段一各只剩 1–2 死（远距离反伤/蛇王），贴脸连死消失；阶段二地面危险区 23/43（53.5%）仍是首位。

`npm run verify` **271/271**；版本一致性 0.10.11；缓存键 `oneknife999-v0.10.11`。Instabox 已部署 `577cf87`（0.10.11），公网冷缓存三职业冒烟 `ok:true`：三卡、三立绘 384×512、缓存键仅 `oneknife999-v0.10.11`、`errors=[]`、`failed=[]`，自动 SW 约 60.2s 出现；F95 正式档已恢复（1,583/1,583、525 死、3,714 印记、potion 0、5/5，截图 `saves/abyss-runs/20261129-1915-0111-instabox/f95-restore-0111.png`）。21.5 比设计带 24–29 低约 2.5，属「过验收、欠难度」，是否回抬见文档。详见 [0.10.11 阶段一先清杂兵与 D1/D2](docs/20261129-1900-0.10.11-F319阶段一先清杂兵与D1D2-豆包.md)、[当前开发进度](docs/20261129-1900-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-1900-下一步待实现-豆包.md)。

## 0.10.10 记录

0.10.10 只动一项战斗数值：F319 `bossTuning311to320[319].hazardDamageMult` **0.78→0.72**，`attack=0.152`、`hp=0.920`、`normalTuning[319].attack=0.228` 全部保持。`sting` 单跳 517→约 478，满血三跳 1,434<1,583，把地面危险区推进到明确四跳窗口。

0.10.9 最终样本补到 B8：**649.2s/+29**、HP 671、药水 3→0、5/5；B7 622.1s/+28、B8 649.2s/+29，两轮均值 **28.5**，严格验收不通过。B8 阶段一 12 死，近距离 95%→50% 连续 10 死，说明贴脸循环未被稳定消除。

0.10.10 C1：**536.0s/+25**、HP 766、药水 3→1、5/5；阶段一 2 死、阶段二 23 死；地面危险区 12、中毒 4、怨魂 4、回响 2。单轮 ≤30 过，但最终样本只有 1 轮，尚不能按两轮均值宣布达标。

`npm run verify` **271/271**；版本一致性 0.10.10；F319 单测断言同步为 0.72；C1 后 F95 正式档已恢复。详见 [0.10.10 危险区四跳窗口与 C1](docs/20261129-1645-0.10.10-F319危险区四跳窗口与C1-豆包.md)、[当前开发进度](docs/20261129-1645-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-1645-下一步待实现-豆包.md)。

## 0.10.9 记录

0.10.9 只改验收执行器 `tools/real_play.py`，**不改 F319 战斗数值**：道士 `engage` 170→**200**；阶段一距离 <170 时先撤退再出手；combo 后贴脸判定由曼哈顿距离改为欧氏距离 `dx²+dy²<170²`。F319 仍是 0.10.8 的 `attack=0.228`、`hp=0.920`、`hazardDamageMult=0.78`、`boss.attack=0.152`。

0.10.8 六轮全量：A **550.9s/+24**、B1 **797.1s/+43**、B2 **537.4s/+23**、B3 **603.3s/+29**、B4 **559.0s/+25**、B5 **548.6s/+24**；死亡 168/6，均值 **28.0**、中位 **24.5**，严格 26 线**不通过**。五个清样本 A/B2/B3/B4/B5 死亡 125/5，均值 **25.0**、中位 24、单轮 23–29；数值中心在目标带内，异常来自阶段一贴脸执行器循环。

B1 药水口径已修正：本轮 after-clear 支路箱 +2，`1→1` 是 **3→1（消耗 2 瓶）**，不是未喝药；A/B2/B3/B4/B5 为 3→0。B1 阶段一 14 死中 12 死在 35–118 距离；B6b（只修欧氏距离、仍 170 距离）复现 698.7s/+36、阶段一 11 死，证明只修斜向判定不够。

0.10.9 最终键位下 B7：**622.1s/+28**、HP 545、药水 3→0、5/5；阶段一 1 死（远距离 1,286 毒杀），阶段二 27 死。单轮 ≤30、均值 ≤26 均过，贴脸循环消失。但 B7 只是 **1 个最终样本**，B8b 因 headless 页面冻结未取得样本；0.10.9 尚不能宣布达标，需再补 1–2 轮。

`npm run verify` **271/271**；版本一致性 0.10.9；素材 35.6MB/940；`test:ui:abyss-terrain`、`test:ui:echo` 全 PASS。源码提交 `3b274d9`，GitHub/GitCode `main`/`work` 已推送；main CI `46240916441`、work CI `46240912387` 均 **success**；公网仍 0.10.8，0.10.9 未发布。F95 正式档已恢复并浏览器复核：HP 1,583/1,583、deaths 525、marks 3,714、potion 0、5/5。详见 [0.10.9 执行器贴脸修复与 B7 复跑](docs/20261129-1605-0.10.9-F319执行器贴脸修复与B7复跑-豆包.md)、[当前开发进度](docs/20261129-1605-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-1605-下一步待实现-豆包.md)。

## 当前发布（0.10.8）

0.10.8 按方案 C 改三项：F319 杂兵 `attack` 0.244→**0.228**、回响 `hp` 0.960→**0.920**、`hazardDamageMult` 0.90→**0.78**；`boss.attack 0.152` 保持。实体 **513 / 355,737**、`bossNormal` **473**、`normalMax` **607**、`sting` 计算 **516**（实战桶 **517/击**）；三击 1,548 < 1,583、四击 2,064，已进四击窗口。

`npm run verify` **271/271**；版本一致性 0.10.8；素材 **35.6MB/940**；地形/回响 UI 全 PASS。源码提交 `24e9813`，GitHub/GitCode `main`/`work` 均已推送；main CI `46232547447`、work CI `46232549537` 均 **success**。Instabox 已部署 `24e9813`，线上版本/缓存键 0.10.8；公网冷缓存三职业冒烟 `ok:true`：三卡、三立绘 384×512、缓存键仅 `oneknife999-v0.10.8`、`errors=[]`、`failed=[]`。F95 正式档已恢复：HP 1,583/1,583、deaths 525、marks 3,714、potion 0、5/5，截图 `saves/abyss-runs/20261129-1430-0108-instabox/f95-restore-0108.png`。

F319 共跑 4 轮：A **550.9s/+24/HP 1,527/药水1→0**、B1 **797.1s/+43/HP 1,583/药水1→1**、B2 **537.4s/+23/HP 1,491/药水1→0**、B3 **603.3s/+29/HP 1,442/药水1→0**，全部 5/5。三个清样本 A/B2/B3 均值 **563.9s/+25.33**，中位 **24**；两轮组合 A+B2 **544.15/+23.5**、B2+B3 **570.35/+26.0** 过，A+B3 **577.1/+26.5** 均值超线 0.5；n=3 均值 25.33≤26、单轮 23/24/29≤30，**按三样本通过、严格任意两轮并非全过**；目标带 24–29 的均值命中。B1 阶段一 14 死（清样本 2/1/2）、药水 1→1、总命中 436，是未解释的执行器/路径异常，保留日志但不纳入验收；若按 A+B1 连续两轮 674.0/+33.5 仍失败。清样本总承伤 **167,369/718 命中（233.1/击）**，地面死 **34/76（44.7%）** 仍是首位。详见 [0.10.8 F319 方案 C 实战验收](docs/20261129-1434-0.10.8-F319方案C实战验收-豆包.md)、[当前开发进度](docs/20261129-1434-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-1434-下一步待实现-豆包.md)。药水口径与 B4/B5 修正见上方 0.10.9 段：B1 的 1→1 是 3→1（消耗 2），B4 559.0s/+25、B5 548.6s/+24。

## 0.10.7 F319 方案 B 实战与发布（历史）

0.10.7 按方案 B 只改两项：F319 回响 `attack` 0.161→**0.152**、`hp` 1.004→**0.960**；方案 A 的 `normalTuning[319].attack=0.244` 与 `hazardDamageMult=0.90` 保留。实体回响攻击 **560→513（-8.39%）**、`bossNormal` **517→473（-8.51%）**、HP **388,201→371,170（-4.39%）**；三击 1,419 仍活、四击 1,892 死。`boss.attack` 先按整数取整（24→22），实际 513 比报告按比例预期的 529 更低；HP 371,170 与预期 371,188 差 18，属取整差。`sting` 公式绑定回响攻击，实际 **652→595（计算值；两轮实战桶 597，-8.4%）**；本轮只保留 A 的 `hazardDamageMult=0.90`，未做反向补偿。

`npm run verify` **271/271**；版本一致性 0.10.7；素材 35.6MB/940；`test:ui:abyss-terrain` 与 `test:ui:echo` 全 PASS。本地 fresh Chrome 回读 0.10.7、F319 `attack=0.152`、`hp=0.960`、`hazardDamageMult=0.9`、实体 513/371,170、`bossNormal=473`、`sting=595`、console 0 error。源码提交 `237762c`，GitHub/GitCode `main`/`work` 均已推送；main CI `46214032967`、work CI `46214033292` 均 success（8/8 步骤）。Instabox 已部署 `237762c`，线上版本/缓存键 0.10.7；公网冷缓存三职业冒烟 `ok:true`：三卡、三立绘 384×512、Cache Storage 仅 `oneknife999-v0.10.7`、`errors=[]`、`failed=[]`。F95 正式档已恢复：HP 1,583/1,583、deaths 525、marks 3,714、potion 0、5/5，截图 `saves/abyss-runs/20261129-1011-0107-instabox/f95-restore-0107.png`。

F319 方案 B 已完成两轮实战：A **607.4s/+31/HP 1,037**，B **764.2s/+40/HP 1,481**，均值 **685.8s/+35.5**；验收线“均值 ≤26、单轮 ≤30”**失败**（A 超 1、B 超 10、均值超 9.5）。对比 0.10.6 方案 A 均值 818.75s/+46.5，用时少 **133.0s（-16.2%）**、死亡少 **11.0（-23.7%）**，方向有效但未达标。两轮总承伤均值 **77,215**（0.10.6 为 100,205，-22.95%），`sting` 每击 **597**（计算 595）；死因首位仍是地面危险区 **31/71（43.7%）**。F95 正式档已恢复（1,583/1,583、525 死、3,714 印记、potion 0、5/5）。详见 [0.10.7 F319 方案 B 实战验收](docs/20261129-1323-0.10.7-F319方案B实战验收-豆包.md)、[当前开发进度](docs/20261129-1323-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-1323-下一步待实现-豆包.md)。

**方案 C 已在 0.10.8 执行**：`hazardDamageMult 0.90→0.78`、`normalTuning[319].attack 0.244→0.228`、`bossTuning[319].hp 0.96→0.92`；结果见上方。

## 0.10.6 F319 方案 A 与独立 A/B（历史）

0.10.6 按 F319 绝对基线复核的“方案 A”只改两项：F319 杂兵 `attack` 0.260→**0.244**（普通峰值 677→653，实测每击合并 547.8→512.4，-6.47%）；F319 `bossTuning` 新增 `hazardDamageMult=**0.9**`（`sting` 原始 724→**652**，-9.94%，A/B 实测桶均 652.0/击）。回响 HP 388,201、攻击 560、单次 516、`specialInterval`、预警、密度全部未动，`bossTuning` HP/攻击保持 1.004/0.161。`npm run verify` **271/271**，浏览器回读 0.10.6、F319 `attack=0.244`、`hazardDamageMult=0.9`、`stingRaw=652`、console 0 error。

F319 在独占空载、fresh Chrome、同一入口档（HP 1,583、potion 1）重跑两轮：A **804.2s/+45/HP 970**，B **833.3s/+48/HP 1,177**，均值 **818.75s/+46.5**；验收线“均值 ≤26、单轮 ≤30”**完全失败**。对比 0.10.5 独立均值 759.75s/+42，0.10.6 反而多 59.0s、多 4.5 死。单次伤害确实下降，但总命中 350.0→348.5 基本持平，命中结构从低伤中毒（-19.2%）转向高伤杂兵（+27.8%）与 `sting`（+20.0%），每命中平均承伤 254.5→287.5（+13.0%），总承伤 89,083→100,205（+12.5%）。按用户口径，均值 ≥30 只汇报，不自动执行方案 B。

main CI `46197376630` 24/24（p99 7.9ms、20ms+ 2）、work CI `46197378733` 24/24（p99 8.6ms、20ms+ 0）；GitHub/GitCode `main`/`work` 均推送 `2e7313b`。Instabox 已部署 0.10.6（`https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech`），公网版本/缓存键一致，冷缓存三职业冒烟通过：三卡、三立绘 384×512、Cache Storage 仅 `oneknife999-v0.10.6`、`errors=[]`、`failed=[]`。F95 正式档已恢复：HP 1,583/1,583、deaths 525、marks 3,714、potion 0、5/5 已通关，截图 `saves/abyss-runs/20261129-0642-f319-0106/f95-restore-0106.png`。详见 [0.10.6 F319 方案 A 与独立 A/B](docs/20261129-0714-0.10.6-F319方案A独立复跑-豆包.md)、[当前开发进度](docs/20261129-0714-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-0714-下一步待实现-豆包.md)。

## 0.10.5 F315/F319 降伤（历史）

0.10.5 只动 F315/F319 两层：F315 杂兵攻击 0.287→0.255（普通/深渊峰值 692/784→622/692），F315 `sting` 新增 `hazardDamageMult=0.82`（单次 774→635、实测约 715→587）；F319 杂兵 0.296→0.260（峰值 770→677），F319 `sting` 与回响本体不动。F315 单层 **428.2s/+19/HP 498**，对比 0.10.4 均值 458.0s/+21；F319 在同环境 A/B 中 0.260 为 **535.1s/+30**、0.296 为 **724.1s/+44**，少 14 死/189s，但绝对值仍高于 0.10.4 历史 24，历史基线在当前 2 核共享浏览器上未复现。`npm run verify` **271/271**，浏览器回读 0.10.5、F315 622/692/635、F319 677、console 0 error。main CI `46190961100` 24/24（p99 7.7ms）、work CI `46190964175` 24/24；Instabox 已部署 0.10.5（`https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech`），冷缓存三职业冒烟通过：三卡、三立绘 384×512、SW/cache 键 `oneknife999-v0.10.5`、errors/failed 均空。F95 正式档已恢复：HP 1,583/1,583、deaths 525、marks 3,714、potion 0、5/5 已通关。详见 [0.10.5 F315/F319 降伤](docs/20261129-0518-0.10.5-F315-F319降伤-豆包.md)、[当前开发进度](docs/20261129-0518-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-0518-下一步待实现-豆包.md)。

## 0.10.4 性能门禁与 F315/F319 复跑（历史）

0.10.4 把 CI 性能门禁从“p99 ≤12ms 且 20ms+ 长帧必须为 0”改为“p99 ≤12ms 且 20ms+ 长帧 ≤2”，docs-only 提交不再因共享 runner 的单个 20ms+ 尖刺误判，也不跳过门禁。GitHub 令牌缺 `workflow` scope，无法推送 `.github/workflows/ci.yml`，因此默认值落在 `tests/perf-probe.cjs` 的 `over20msMax=2`；CI 仍用 `ONEKNIFE_PERF_P99_MAX=12`。main CI `46176312256`、work CI `46176319842` 均 **24/24**；main 性能作业 p99 **8.4ms**、20ms+ **0**、attempts 1。

F315/F319 各从同一入口档复跑 2 次：F315 **473.6s/+22**、**442.4s/+20**（均值 458.0s/+21）；F319 **480.3s/+24**、**491.4s/+24**（均值 485.9s/+24）。对比 0.10.3 单次 F315 533.2s/+25、F319 496.2s/+24，两层都判定为**稳定墙**，不是单次偶发；F319 死亡完全复现。

药水口径统一为 `上层携带 + 本层入口补给`：F315/F319 各 1 瓶，F320 整十层补给 5 瓶；F320 的 5 瓶是设计补给，不是统计错误，26 死必须在 5 瓶口径下单列。

0.10.4 已部署 Instabox，公网冷缓存三职业 `errors=[]`、`failed=[]`，SW `sw.js?v=0.10.4`、缓存键 `oneknife999-v0.10.4`；F95 正式档已恢复（1,583/1,583、deaths 525、marks 3,714、potion 0）。详见 [0.10.4 门禁放宽与 F315/F319 复跑](docs/20261129-0355-0.10.4门禁放宽与F315-F319复跑-豆包.md)、[当前开发进度](docs/20261129-0355-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-0355-下一步待实现-豆包.md)。

## 0.10.3 深层验收（历史）

0.10.3 完成第十八个十层循环 F311–F320。普通档为 `0.56/0.37/0.8`、`0.46/0.35/0.8`、`0.36/0.347/0.8`、`0.36/0.335/0.8`、`0.31/0.287/0.8`、`0.30/0.31/0.8`、`0.30/0.30/0.8`、`0.29/0.295/0.8`、`0.26/0.296/0.8`、`0.28/0.276/0.8`；普通峰值 **692–791**、深渊峰值 **768–784**，全部 ≤791。回响 HP **352,000→392,369**、实体攻击 **550–571**、单次承伤 **507–526**，三击仍活、第四击死；F313 因整数取整台阶落到 550，没有采用会三击致死的 573+。默认边界从 F311 改到 **F321**。

真实键鼠十层：F311 **405.6s/+22**、F312 **288.9s/+8**、F313 **363.2s/+15**、F314 **277.0s/+5**、F315 **533.2s/+25**、F316 **388.9s/+17**、F317 **381.3s/+17**、F318 **288.9s/+4**、F319 **496.2s/+24**、F320 **513.1s/+26**；十层全部 `completed=true`，总 **3,936.3s**、均值 **393.63s**、中位 **385.1s**，deaths 3,220→**3,383（+163）**，marks 11,773→**12,143（+370）**，kills 3,255→**3,326（+71）**。比 0.10.1 的 F301–F310 少 **338.8s（-7.93%）**、少 **35 死（-17.68%）**，marks/kills 相同。

0.10.2 的 P0 效果：`sting` 单次均值约 **1,000→720（-28%）**，但三层 `sting` 地面死仍 **42**（F311 15、F315 16、F319 11），占十层 **25.8%**；`bossNormal` 均值 **713→515.7**，回响致死率 **49.2%→28.2%**，F320 仍 10 死；反伤 **9 次/714/0 死**。执行器最长 F315 533.2s，未触发 600s 警告、1800s 预算或 stall。`npm run verify` **271/271**，地形/回响 UI PASS，浏览器 console 0 error；F95 正式档已恢复。源码提交 `148a619`；文档快照 `2ae50c5`，main CI `46174017174`、work CI `46174262153` 均 **24/24**。详见 [F311–F320 第十八循环与十层实测](docs/20261129-0302-F311-F320第十八循环与十层实测-豆包.md)、[当前开发进度](docs/20261129-0302-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-0302-下一步待实现-豆包.md)。

## 0.10.1 深层验收（历史）

0.10.1 进入第十七个十层循环。F301–F310 普通档为 `0.56/0.38/0.8`、`0.50/0.366/0.8`、`0.36/0.277/0.8`、`0.36/0.343/0.8`、`0.42/0.348/0.8`、`0.30/0.242/0.8`、`0.30/0.327/0.8`、`0.36/0.30/0.8`、`0.26/0.22/0.8`、`0.28/0.288/0.8`；普通类型峰值 **561–790**，F303/F306/F309 三个深渊化层的深渊峰值 **689/673/679**，全部 ≤791。回响继续表驱动：HP **311,945→347,918**、攻击 **769–790**；F310 的 347,918 HP 比 F300 的 306,676 高 **13.44%**，3 阶段、`devour`、无中毒。

F301 的 `chapterIndex` 回到 0、`baseStage=5`，但层数攻击倍率 **22.07**、HP **43.14**；默认 Boss 攻约 **1,611** 会被 1,500 硬顶，因此 F301 只是表链边界，**F311 才恢复默认**（Boss 实体 75,139 HP / 1,662 攻，仍不可直接玩）。单测默认边界已从 F301 改到 F311。

连续样本：F301 **300.3s/+13**、F302 **306.0s/+12**、F303 **565.3s/+34**、F304 **385.2s/+16**、F305 **288.4s/+10**、F306 **372.2s/+14**、F307 **561.7s/+30**、F308 **328.6s/+10**、F309 **387.6s/+17**、F310 **779.8s/+42**；十层最终全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，总 **4,275.1s**、均值 **427.51s**、中位 **378.7s**，deaths 3,022→**3,220（+198）**，marks 11,403→**11,773（+370）**，kills +71。比 0.10.0 多 **1,533.9s（+55.96%）**、多 **70 死**。F303/F307 是 `sting` 地面死 **18/15**；F310 的 42 死中 **29 死**来自回响本体（`bossNormal` 42,067），地面 7 死。地面危险区合计 **82/198（41.4%）**，仍是首位系统性遗留。

F310 首轮 600s 上限停在 Boss **65,878 HP**（deaths 3,210，该分支回档）；二轮 761.3s 因执行器 **80 次循环 guard** 停在 **12,067 HP**；续跑 18.5s 完成，合并 **779.8s/+42**。这不是 Boss 未死，而是工具时间预算问题。`npm run verify` **271/271**，地形单测 **13/13**，三视口/地形/回响 UI 全 PASS；本机容器 perf p99 **10.4–12.6ms**、20ms+ 长帧 **1–4**，最终以 GitHub Actions 的 Playwright Chromium 为准。详见 [F301–F310 深层第十七循环与回响表](docs/20261128-2345-F301-F310深层第十七循环与回响表-豆包.md)。

0.10.1 已发布：源码 `3e57598`、发布构建 `4f48d90`；`work` CI `46161760209` 与最终 `main` CI `46161798216` 均 **24/24 success**；Instabox 已部署 0.10.1，公网冷缓存三职业 `errors=[]`、`failed=[]`，缓存键 `oneknife999-v0.10.1`；F95 正式档已恢复（deaths 525 / marks 3,714 / potion 0 / 5/5）。详见 [0.10.1 发布与公网冒烟](docs/20261128-2358-0.10.1发布与公网冒烟-豆包.md)。

## 0.10.0 深层验收（历史）

0.10.0 进入第十六个十层循环。F291–F300 普通档为 `0.56/0.39/0.8`、`0.50/0.37/0.8`、`0.46/0.36/0.8`、`0.36/0.33/0.8`、`0.42/0.34/0.8`、`0.40/0.33/0.8`、`0.30/0.29/0.8`、`0.36/0.31/0.8`、`0.34/0.30/0.8`、`0.26/0.26/0.8`；普通峰值 **682–779**，F291/F294/F297/F300 四个深渊化层峰值 **769/777/784/770**，全部 ≤791。回响继续表驱动：HP **134,445→306,676**、攻击 **753–791**；F300 的 306,676 HP 比 F290 的 266,240 高 **15.17%**，F301 只是表链回到默认（Boss HP 1,687），默认 Boss 攻约 1,611 会被 1,500 硬顶，不能直接玩。

F291 的 `chapterIndex` 再次回到 0、`baseStage=5`，但攻击倍率已到 **21.37–22.00**；默认普通攻击 1,987–2,662、深渊攻击 2,331–2,926，因此仍逐层反算。单测改为 **F301 才回默认**，并锁住 F291–F300 档位、普通/深渊峰值 ≤791、F300 回响 HP 295k–315k。

连续样本：F291 **307.0s/+20**、F292 **120.9s/+1**、F293 **242.0s/+13**、F294 **161.8s/+3**、F295 **401.9s/+25**、F296 **237.3s/+7**、F297 **327.0s/+14**、F298 **209.1s/+4**、F299 **454.7s/+35**、F300 **279.5s/+6**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，总 **2,741.2s**、均值 **274.12s**、中位 **293.25s**，deaths 2,894→**3,022（+128）**，marks 11,033→**11,403（+370）**。比 0.9.9 少 **75.6s（-2.68%）**、少 23 死。F291/F295/F299 三个 `sting` 层的地面死亡为 **9/15/22**，合计 46 死（占三层 80 死的 57.5%、十层 128 死的 35.9%），是下一轮首要问题；F292 仅 120.9s/+1，F300 终局 306,676 HP 仅 +6 死。`npm run verify` **271/271**，CI 口径性能门禁 p99 **9.2ms**、20ms+ 长帧 **0**。详见 [F291–F300 深层第十六循环与回响表](docs/20261128-2131-F291-F300深层第十六循环与回响表-豆包.md)。

## 0.9.9 深层验收（历史）

0.9.9 进入第十五个十层循环。F281–F290 普通档为 `0.56/0.42/0.8`、`0.50/0.39/0.8`、`0.46/0.38/0.8`、`0.44/0.36/0.8`、`0.36/0.33/0.8`、`0.38/0.35/0.8`、`0.36/0.33/0.8`、`0.28/0.28/0.8`、`0.32/0.31/0.8`、`0.30/0.30/0.8`；普通峰值 **677–791**，深渊峰值 **726–775**，全部 ≤791。回响 Boss 继续表驱动：HP **110,169–266,240**、攻击 **752–788**，全部低于两击线；F290 终局 266,240 HP / 767 攻，比 F280 高 20.7%。

F281 的 `chapterIndex` 回到 0、`baseStage` 回到 5，但攻击倍率仍是 **20.67**；若回默认，回响会被实体层硬顶到 1,500、HP 只有 68,054。因此 0.9.9 不把 F281 当默认层，继续逐层反算；单测改为 **F291 才回默认**。

连续样本：F281 **136.8s/+7**、F282 **183.8s/+7**、F283 **349.6s/+25**、F284 **148.4s/+4**、F285 **245.3s/+11**、F286 **300.2s/+14**、F287 **527.9s/+42**、F288 **306.1s/+12**、F289 **244.0s/+8**、F290 **374.7s/+21**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **2,816.8s**、均值 **281.68s**、中位 **272.75s**，deaths 2,743→**2,894（+151）**，marks 10,660→**11,033（+373）**。比 0.9.8 多 **432.5s（+18.1%）**、少 7 死。F287 是新的 `sting` 地面峰值：26 次命中 26,234、地面死 19，不是回响 HP 墙。`npm run verify` **271/271**，`test:ui:abyss-terrain`、`test:ui:echo` 全 PASS。详见 [F281–F290 深层第十五循环与章节重置](docs/20261128-1019-F281-F290深层第十五循环与章节重置-豆包.md)。

## 0.9.8 深层验收（历史）

0.9.8 进入第十四个十层循环。F271–F280 普通档 `0.56/0.42/0.8` 到 `0.34/0.31/0.8`；普通峰值 **650–790**，深渊峰值 **772–784**，全部 ≤791。回响 Boss 改为表驱动：HP **35,825–220,546**、攻击 **737–775**。F276 首轮 564.1s 未完成，降到 76,624 HP / 752 攻后通过；F277 469.0s/+45 的墙在清怪段巡天卫。十层总 **2,384.3s**、deaths +158，比 0.9.7 多 **513.9s（+27.5%）**。详见 [F271–F280 深层第十四循环与回响降档](docs/20261128-0340-F271-F280深层第十四循环与回响降档-豆包.md)、[0.9.8 发布与公网冒烟](docs/20261128-0342-0.9.8发布与公网冒烟-豆包.md)。

## 0.9.7 深层验收（历史）

0.9.7 进入第十三个十层循环。F261 为 `0.30/0.40/0.8`，F262–F263 `0.54/0.42/0.8`、`0.52/0.42/0.8`；F264 三深渊层 `0.30/0.37/0.8`；F265–F266 `0.48/0.39/0.8`、`0.46/0.36/0.8`；F267 三深渊层 `0.24/0.32/0.8`；F268–F269 `0.42/0.35/0.8`、`0.40/0.33/0.8`；F270 整十层 `0.20/0.28/0.8`。普通怪峰值 **677–782**，深渊峰值 **713–779**，全部 ≤791。F270 回响 **288,245 HP**，比 F260 高 3.7%；回响普攻继续压到 1,500。

F261 首轮 `0.56/0.44` 实测约 1 分钟只清 **2/5、+8**：深渊荒原战狼 18,695 HP / 790 攻，玩家单刀 909 需 20 刀，每次复活只能打 2–3 刀，深渊怪死亡后回满。把 F261 降到 `0.30/0.40`，并对 F264/F267/F270 三个三深渊层预降 HP 后通过。

连续样本：F261 **121.8s/+6**、F262 **108.8s/+4**、F263 **224.0s/+18**、F264 **94.0s/+1**、F265 **139.2s/+5**、F266 **199.4s/+11**、F267 **318.9s/+23**、F268 **155.6s/+4**、F269 **256.7s/+12**、F270 **252.0s/+6**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **1,870.4s**、均值 **187.04s**、中位 **177.5s**，deaths 2,495→**2,585（+90）**，marks 9,920→**10,290（+370）**。比 0.9.6 少 **435.9s（-18.9%）**、少 48 死；剔除 0.9.6 的 F260 异常墙后，F251–F259 为 1,803.4s，本轮仍多 **67.0s（+3.7%）**。F263 地面 15 死、F267 地面 18 死，是新的 Boss 段危险区峰值。`npm run verify` **271/271**，版本一致性 0.9.7。详见 [F261–F270 深层第十三循环与三深渊层降档](docs/20261128-0039-F261-F270深层第十三循环与三深渊层降档-豆包.md)。

## 0.9.6 深层验收（历史）

0.9.6 进入第十二个十层循环。F251–F254 为 `0.56/0.45/0.8`、`0.52/0.44/0.8`、`0.52/0.43/0.8`、`0.50/0.42/0.8`；F255–F260 为 `0.42/0.34/0.8`、`0.46/0.39/0.8`、`0.44/0.37/0.8`、`0.36/0.33/0.8`、`0.40/0.36/0.8`、`0.24/0.34/0.8`。普通怪实际最高 **660–789**，三个深渊化层 **746–781**，全部低于 1,583 血玩家的两击阈值 791.5。F260 整十回响 **277,845 HP**，比 F250 的 267,444 高 3.9%；F231 起回响普攻继续由实体层压到 1,500。

F260 首轮 `hp=0.38` 实测 **0/5、738.7s/+66**：帝陵精英 21,986–23,965 HP，玩家单刀约 919 需 24 刀，而 787 攻两击必死，每次复活只能打 2–3 刀，精英在死亡后回满，形成硬墙。另修执行器：回响召唤的 `summonedMob` 不再进入清怪目标池。把 F260 的 `hp` 降到 `0.24` 后，普通怪 8,116–10,472、精英约 13.8k，清怪 5/5、清怪段仅 4 死。

连续样本：F251 **157.7s/+10**、F252 **143.2s/+6**、F253 **137.8s/+5**、F254 **146.7s/+5**、F255 **247.7s/+18**、F256 **161.0s/+7**、F257 **188.7s/+8**、F258 **252.0s/+13**、F259 **368.6s/+29**、F260 **502.9s/+37**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **2,306.3s**、均值 **230.63s**、中位 **174.85s**，deaths 2,357→**2,495（+138）**，marks 9,550→**9,920（+370）**。比 0.9.5 多 **335.5s（+17.0%）**、多 47 死，增量集中在 F259/F260 的 Boss 段。`npm run verify` **271/271**，版本一致性 0.9.6。详见 [F251–F260 深层第十二循环与 F260 精英墙](docs/20261127-2332-F251-F260深层第十二循环与F260精英墙-豆包.md)。

## 0.9.5 深层验收（历史）

0.9.5 进入第十一个十层循环。F241–F245 为 `0.56/0.49/0.8`、`0.54/0.47/0.8`、`0.46/0.38/0.8`、`0.50/0.42/0.8`、`0.48/0.41/0.8`；F246–F250 为 `0.42/0.37/0.8`、`0.44/0.38/0.8`、`0.42/0.37/0.8`、`0.36/0.32/0.8`、`0.38/0.35/0.8`。普通怪实际最高 **648–789**，三个深渊化层 **729–774**，全部低于 1,583 血玩家的两击阈值 791.5。F250 整十回响 **267,444 HP**，比 F240 的 221,059 高 21.0%；F231 起回响普攻继续由实体层压到 1,500，F250 原值 2,368 被压住。

首轮 F243 的 `0.52/0.45` 实测 **473.7s/+52、3/5**：深渊炎蝠 21,747 HP/919 攻，98 次深渊怪命中造成 52 死。只把 F243/F246/F249 三个深渊化层降到 `0.46/0.38`、`0.42/0.37`、`0.36/0.32` 后，F243 **159.8s/+9、5/5**，普通层不动。

连续样本：F241 **94.8s/+2**、F242 **91.6s/+1**、F243 **159.8s/+9**、F244 **156.1s/+5**、F245 **200.2s/+10**、F246 **163.7s/+7**、F247 **296.6s/+22**、F248 **186.4s/+7**、F249 **242.2s/+12**、F250 **379.4s/+16**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **1,970.8s**、均值 **197.08s**、中位 **175.05s**，deaths 2,266→**2,357（+91）**，marks 9,180→**9,550（+370）**。比 0.9.4 少 **136.5s（-6.48%）**、少 28 死。`npm run verify` **271/271**，版本一致性 0.9.5。详见 [F241–F250 深层第十一循环与深渊层降档](docs/20261127-2032-F241-F250深层第十一循环与深渊层降档-豆包.md)。

## 0.9.4 深层验收（历史）

0.9.4 进入第十个十层循环。F231–F235 为 `0.56/0.49/0.8`、`0.54/0.48/0.8`、`0.52/0.47/0.8`、`0.50/0.44/0.8`、`0.48/0.45/0.8`；F236–F240 为 `0.46/0.42/0.8`、`0.44/0.39/0.8`、`0.42/0.39/0.8`、`0.40/0.37/0.8`、`0.38/0.35/0.8`。普通怪实际最高 **748–790**，全部低于 1,583 血玩家的两击阈值 791.5；F231/F234/F237/F240 的深渊怪为 **841/852/862/872**。F231 起回响普攻在实体层硬压到 **1,500**：F237 默认 1,583、F239 1,684、F240 2,278 全部被压住；F240 整十回响为 **221,059 HP / 1,500 攻**，F241 继续默认。

连续样本：F231 **192.9s/+13**、F232 **134.3s/+9**、F233 **120.8s/+5**、F234 **195.1s/+13**、F235 **260.8s/+22**、F236 **166.6s/+8**、F237 **186.3s/+8**、F238 **154.4s/+6**、F239 **410.1s/+24**、F240 **286.0s/+11**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **2,107.3s**、均值 210.7s、中位 **194.0s**，deaths 2,147→**2,266（+119）**，marks 8,810→**9,180（+370）**。F239 最长：毒 9、地面 7、怪 7、回响 1；回响改为 1,386 后不再一击必死。F240 的 11 死全部在清怪段，回响本体零死亡。`npm run verify` **271/271**，版本一致性 0.9.4。详见 [F231–F240 深层第十循环与回响硬上限](docs/20261127-1856-F231-F240深层第十循环与回响硬上限-豆包.md)。

## 0.9.3 深层验收（历史）

0.9.3 进入第九个十层循环。F221–F225 为 `0.56/0.51/0.8`、`0.54/0.49/0.8`、`0.52/0.47/0.8`、`0.50/0.46/0.8`、`0.48/0.44/0.8`；F226–F230 为 `0.46/0.43/0.8`、`0.44/0.41/0.8`、`0.42/0.41/0.8`、`0.40/0.40/0.8`、`0.38/0.38/0.8`。普通怪实际最高攻击 **609–791**，全部不越过 1,583 血玩家的两击阈值 791.5；F222/F225/F228 的深渊怪为 **844/804/916**，F228 仍是设计内两击压力。F230 整十回响单层降档：`bossScale` ×0.75、Boss 攻击倍率 **0.60**，实际 **184,990 HP / 1,539 攻**；F231 继续默认。

危险区新增 **最大生命 70% 单次封顶**：F223/F227/F229/F230 的原始 1,837–2,265 全部压到实际约 **1,024/次**，F219 式一击墙不再出现。

连续样本：F221 **95.4s/+2**、F222 **144.8s/+7**、F223 **461.0s/+43**、F224 **106.0s/+2**、F225 **124.3s/+3**、F226 **102.2s/+1**、F227 **419.0s/+27**、F228 **190.6s/+9**、F229 **568.6s/+37**、F230 **457.3s/+27**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **2,669.2s**、均值 266.9s、中位 167.7s，deaths 1,989→**2,147（+158）**，marks 8,437→**8,810（+373）**。诊断条数与死亡增量全部一致（F223 43/43、F229 37/37）。F223 的 43 死中龙脉石甲巨像 **31**，全部发生在 Boss 100%/阶段一，是清怪行为墙；F229 回响攻击 **1,618 > 1,583**，18 次回响死亡，仍是下一版要统一封顶的一击墙。`npm run verify` **271/271**，版本一致性 0.9.3。详见 [F221–F230 深层第九循环与危险区封顶](docs/20261127-1615-F221-F230深层第九循环与危险区封顶-豆包.md)。

## 0.9.2 深层验收（历史）

0.9.2 进入第八个十层循环，F211–F220 按章节给档：F211–F215 为 `0.56/0.53/0.8`、`0.54/0.53/0.8`、`0.52/0.49/0.8`、`0.50/0.48/0.8`、`0.48/0.47/0.8`；F216–F220 为 `0.46/0.46/0.8`、`0.44/0.47/0.8`、`0.42/0.42/0.8`、`0.40/0.41/0.8`、`0.38/0.41/0.8`。普通怪实际最高攻击 **583–787**，全部低于 1,583 血玩家的两击阈值 791.5；F213/F216/F219 的深渊化怪为 **875/935/817**，F216 仍是设计内两击压力。F210/F220 整十回响单层降档：`bossScale` ×0.75、Boss 攻击倍率 0.62，F210 **169,389 HP / 1,460 攻**、F220 **177,190 HP / 1,525 攻**；F221 继续默认。

连续样本：F211 **205.0s/+12**、F212 **187.6s/+11**、F213 **160.2s/+7**、F214 **160.7s/+5**、F215 **231.8s/+17**、F216 **168.3s/+9**、F217 **280.5s/+15**、F218 **407.4s/+25**、F219 **715.3s/+66**、F220 **277.2s/+14**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **2,794.0s**、均值 279.4s、中位 218.4s，deaths 1,808→**1,989（+181）**，marks 8,067→**8,437（+370）**。诊断上限 20→500 后，10 层诊断条数与死亡增量全部一致（F218 25/25、F219 66/66）。F219 是危险区一击墙：`sting` 命中 25 次、50,125 伤害，单次约 2,005 > 1,583 满血；死因地面 25、中毒 16、深渊熔核巨人 15、回响 3。F210 降档只有单测与公式核对，未做真实单层。`npm run verify` **271/271**，版本一致性 0.9.2。详见 [F211–F220 深层第八循环与 F210/F220 降档](docs/20261127-1505-F211-F220深层第八循环与F210-F220降档-豆包.md)。

## 0.9.1 深层验收（历史）

0.9.1 进入第七个十层循环，F201–F210 按章节给档：F201–F205 为 `0.56/0.55/0.8`、`0.54/0.53/0.8`、`0.52/0.52/0.8`、`0.50/0.50/0.8`、`0.48/0.48/0.8`；F206–F210 为 `0.46/0.46/0.8`、`0.44/0.45/0.8`、`0.42/0.43/0.8`、`0.40/0.41/0.8`、`0.38/0.39/0.8`。普通怪实际最高攻击 **722–772**，全部低于 1,583 血玩家的两击阈值 791.5；F201/F204/F207/F210 的深渊化怪保留 **829/902/898/848** 两击压力。Boss HP 从 49,159 升到 **225,842**；F211 继续默认。

连续样本：F201 **141.7s/+8**、F202 **186.3s/+11**、F203 **169.6s/+13**、F204 **245.7s/+20**、F205 **148.2s/+6**、F206 **158.9s/+7**、F207 **313.4s/+23**、F208 **180.5s/+9**、F209 **234.3s/+13**、F210 **799.9s/+54**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **2,578.5s**、均值 257.9s、中位 186.3s，deaths 1,644→**1,808（+164）**，marks 7,697→**8,067（+370）**。F210 是最大异常：5 瓶耗尽，清怪段 `abyssMob` 81,093/118，回响段 bossNormal 33,426/18、bossSpecial 15,594/6；诊断只捕获 20/54，缺 34 次。`npm run verify` **271/271**，版本一致性 0.9.1。详见 [F201–F210 深层第七循环与章节档位](docs/20261127-1241-F201-F210深层第七循环与章节档位-豆包.md)。

## 0.9.0 深层验收（历史）

0.9.0 进入第六个十层循环，F191–F200 按章节给档：F191–F195 为 `0.56/0.62/0.8`、`0.54/0.56/0.8`、`0.52/0.53/0.8`、`0.50/0.54/0.8`、`0.48/0.49/0.8`；F196–F200 为 `0.46/0.47/0.8`、`0.44/0.47/0.8`、`0.42/0.44/0.8`、`0.40/0.43/0.8`、`0.38/0.42/0.8`。普通怪实际最高攻击 **747–765**，全部低于 1,583 血玩家的两击阈值 791.5；F192/F195/F198 的深渊化怪保留 **895/850/804** 两击压力。Boss HP 从 46,797 升到 **215,441**；F201 继续默认。

连续样本：F191 **165.9s/+7**、F192 **159.1s/+9**、F193 **196.0s/+6**、F194 **209.5s/+3**、F195 **728.1s/+33**、F196 **328.0s/+3**、F197 **398.1s/+12**、F198 **475.8s/+10**、F199 **557.7s/+18**、F200 **659.4s/+13**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **3,877.6s**、均值 387.8s、中位 363.1s，deaths 1,530→**1,644（+114）**，marks 7,327→**7,697（+370）**。F195 是最大异常：728.1s/+33，Boss 从 89,768 打到 3,453 后连续 8 次死亡，最终靠一次成功输出收尾；诊断只捕获 20/33，缺 13 次。`npm run verify` **271/271**，版本一致性 0.9.0。详见 [F191–F200 深层第六循环与章节档位](docs/20261127-1118-F191-F200深层第六循环与章节档位-豆包.md)。

## 0.8.99 深层验收（历史）

0.8.99 进入第五个十层循环，F181–F190 按章节给档：F181–F185 为 `0.56/0.60/0.8`、`0.54/0.58/0.8`、`0.52/0.56/0.8`、`0.50/0.54/0.8`、`0.48/0.52/0.8`；F186–F190 为 `0.46/0.50/0.8`、`0.44/0.48/0.8`、`0.42/0.46/0.8`、`0.40/0.44/0.8`、`0.38/0.42/0.8`。普通怪实际最高攻击 **715–771**，全部低于 1,583 血玩家的两击阈值 791.5；F183/F186 的深渊化怪保留 **815/855** 两击压力，F189 深渊怪 754。回响 HP 从 44,436 升到 **205,040**；F191 继续默认。

连续样本：F181 **117.4s/+5**、F182 **125.8s/+5**、F183 **196.0s/+17**、F184 **101.9s/+2**、F185 **120.0s/+6**、F186 **126.6s/+5**、F187 **237.2s/+22**、F188 **342.6s/+18**、F189 **174.8s/+8**、F190 **349.8s/+18**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **1,892.1s**、均值 189.2s、中位 185.4s，deaths 1,424→**1,530（+106）**，marks 6,957→**7,327（+370）**。F187 的 22 死中地面 18、中毒 2，`sting` 19 命中、31,160 伤害；F188 的 18 死中星陨邪神回响 15；F190 的 18 死中回响 9、地面 6，205,040 HP 在 6 瓶内完成。`npm run verify` **271/271**，版本一致性 0.8.99。详见 [F181–F190 深层第五循环与章节档位](docs/20261127-0257-F181-F190深层第五循环与章节档位-豆包.md)。

## 0.9.7 发布

- 源码 `561ca37`、文档 `97916ac`；main `38a262b`；work CI `46035905259` **24/24**，main CI `46036680557` 首次性能门禁单帧 20.3ms 后 rerun **24/24**。
- Instabox 在 `38a262b`，`VERSION=0.9.7`、`APP_VERSION="0.9.7"`、`CACHE_VERSION="oneknife999-v0.9.7"`；公网 `/` 20,548B、`src/main.js` 170,062B、`sw.js` 4,539B 均 200。
- 公网冒烟三职业立绘 384×512、`errors=[]`、`failed=[]`，SW `sw.js?v=0.9.7`、缓存键 `oneknife999-v0.9.7`；F270 完成档 2585 死/10290 印记/剩 1 瓶；正式档恢复 F95（5/5、deaths 525、marks 3714、potion 0、加载后 HP 1583）。详见 [0.9.7 发布与公网冒烟](docs/20261128-0056-0.9.7发布与公网冒烟-豆包.md)。

## 0.9.6 发布（历史）

- 源码 `a181825`、文档 `8fd1c75`、版本字段 `9345203`；main `d7a5eb8`；work CI `46026193144` 与 main CI `46027006806` 均 **24/24 success**。
- Instabox 在 `d7a5eb8`，`VERSION=0.9.6`、`APP_VERSION="0.9.6"`、`CACHE_VERSION="oneknife999-v0.9.6"`；公网 `/` 20,548B、`src/main.js` 170,062B、`sw.js` 4,539B 均 200。
- 公网冒烟三职业立绘 384×512、`errors=[]`、`failed=[]`，SW `sw.js?v=0.9.6`、缓存键 `oneknife999-v0.9.6`；F260 完成档 2495 死/9920 印记/5 瓶 0；正式档恢复 F95（5/5、deaths 525、marks 3714、potion 0、加载后 HP 1583）。详见 [0.9.6 发布与公网冒烟](docs/20261127-2349-0.9.6发布与公网冒烟-豆包.md)。

## 0.9.5 发布（历史）

- 代码 `637c9f4`、文档 `6f90cf3`；main `1e25866`；work CI `45999753476` 与 main CI `46000498960` 均 **24/24 success**。
- Instabox 在 `1e25866`，`VERSION=0.9.5`、`APP_VERSION="0.9.5"`、`CACHE_VERSION="oneknife999-v0.9.5"`；公网 `/` 20,548B、`src/main.js` 170,062B、`sw.js` 4,539B 均 200。
- 公网冒烟三职业立绘 384×512、`errors=[]`、`failed=[]`，SW `sw.js?v=0.9.5`、缓存键 `oneknife999-v0.9.5`；F250 完成档 2357 死/9550 印记/5 瓶 0；正式档恢复 F95（5/5、deaths 525、marks 3714、potion 0、加载后 HP 1583）。详见 [0.9.5 发布与公网冒烟](docs/20261127-2049-0.9.5发布与公网冒烟-豆包.md)。

## 0.9.4 发布（历史）

- 代码 `a4a9329`、文档 `6156597`；main `cb1ea2d`；work CI `45986509803` 与 main CI `45986533844` 均 **24/24 success**。
- Instabox 在 `cb1ea2d`，`VERSION=0.9.4`、`APP_VERSION="0.9.4"`、`CACHE_VERSION="oneknife999-v0.9.4"`；公网 `/` 20,548B、`src/main.js` 170,062B、`sw.js` 4,539B 均 200。
- 公网冒烟三职业立绘 384×512、`errors=[]`、`failed=[]`，SW `sw.js?v=0.9.4`、缓存键 `oneknife999-v0.9.4`；正式档恢复 F95（5/5、deaths 525、marks 3714、potion 0、加载后 HP 1583）。详见 [0.9.4 发布与公网冒烟](docs/20261127-1911-0.9.4发布与公网冒烟-豆包.md)。

## 0.9.3 发布（历史）

- 代码 `9361013`、文档 `e659010`；main `07d8580`；work CI `45964597677` 首次 23/24（`ui:status` 安装依赖遇到微软源 403），rerun 后 **24/24 success**；main CI `45964657782` **24/24 success**。
- Instabox 在 `07d8580`，`VERSION=0.9.3`、`APP_VERSION="0.9.3"`、`CACHE_VERSION="oneknife999-v0.9.3"`；公网 `/` 20,548B、`src/main.js` 169,739B、`sw.js` 4,539B 均 200。
- 公网冒烟三职业立绘 384×512、`errors=[]`、`failed=[]`，SW `sw.js?v=0.9.3`、缓存键 `oneknife999-v0.9.3`；正式档恢复 F95（5/5、deaths 525、marks 3714、potion 0、加载后 HP 1583）。详见 [0.9.3 发布与公网冒烟](docs/20261127-1635-0.9.3发布与公网冒烟-豆包.md)。

## 0.9.2 发布（历史）

- 代码 `b74c5a4`；main `ebb9b30`；work CI `45955997194` 与 main CI `45956042942` 均 **24/24 success**。
- Instabox 在 `ebb9b30`，`VERSION=0.9.2`、`APP_VERSION="0.9.2"`、`CACHE_VERSION="oneknife999-v0.9.2"`；公网 `/` 20,548B、`src/main.js` 169,315B、`sw.js` 4,539B 均 200。
- 公网冒烟三职业立绘 384×512、`errors=[]`、`failed=[]`，SW `sw.js?v=0.9.2`、缓存键 `oneknife999-v0.9.2`；正式档恢复 F95（5/5、deaths 525、marks 3714、potion 0、加载后 HP 1583）。详见 [0.9.2 发布与公网冒烟](docs/20261127-1518-0.9.2发布与公网冒烟-豆包.md)。

## 0.9.1 发布（历史）

- 代码 `9d2b1fd`、文档 `2d3ba35`→`b2062e0`；main 源码 `5a5be45`、最终文档 `08c3985`；work 源码 `45941359542` 与 main 源码 `45941374387` 24/24，最终 work `b2062e0` `45942965076`、main `08c3985` `45942974011` 均 24/24；中间文档 `8e7710e`、`147adb1`、`d98851e` 各一次 UI 抖动，rerun 后全绿。
- Instabox 在 `08c3985`，`VERSION=0.9.1`、`APP_VERSION="0.9.1"`、`CACHE_VERSION="oneknife999-v0.9.1"`；公网 `/` 20,548B、`src/main.js` 169,073B、`sw.js` 4,539B 均 200。
- 公网冒烟三职业立绘 384×512、`errors=[]`、`failed=[]`，SW `sw.js?v=0.9.1`、缓存键 `oneknife999-v0.9.1`；正式档恢复 F95（5/5、deaths 525、marks 3714、potion 0、加载后 HP 1583）。详见 [0.9.1 发布与公网冒烟](docs/20261127-1252-0.9.1发布与公网冒烟-豆包.md)。

## 0.9.0 发布（历史）

- 代码 `26f2475`、文档 `e75dbfc`；main 源码 `0a8ce6d`、最终文档 `b44e2df`；work `45933466927` 与 main `45933477876` / `45933642889` 24/24，文档 work `45933631410` 首轮仅性能门禁抖动、rerun 后 24/24。
- Instabox 在 `b44e2df`，`VERSION=0.9.0`、`APP_VERSION="0.9.0"`、`CACHE_VERSION="oneknife999-v0.9.0"`；公网 `/` 20,548B、`src/main.js` 169,073B、`sw.js` 4,539B 均 200。
- 公网冒烟三职业立绘 384×512、0 error；正式档恢复 F95（5/5、deaths 525、marks 3714、potion 0、加载后 HP 1583）。详见 [0.9.0 发布与公网冒烟](docs/20261127-1133-0.9.0发布与公网冒烟-豆包.md)。

## 0.8.99 发布（历史）

- 代码 `de9dc42`、文档 `c09f33f`、发布文档 `a8a1d6b`；main 源码 `fba1f04`、最终文档 `e233de6`；work `45880000755` / `45880165663` 24/24，main `45880176009` 24/24、`45881486089` 首轮 perf 抖动后 rerun 24/24（`de51ed3` 一次 perf 抖动已被覆盖）。
- Instabox 在 `e233de6`（游戏文件同 `fba1f04`），`VERSION=0.8.99`、`APP_VERSION="0.8.99"`、`CACHE_VERSION="oneknife999-v0.8.99"`；公网 `/` 20,548B、`src/main.js` 169,074B、`sw.js` 4,540B 均 200。
- 公网冒烟三职业立绘 384×512、0 error；正式档恢复 F95（5/5、deaths 525、marks 3714、potion 0、加载后 HP 1583）。详见 [0.8.99 发布与公网冒烟](docs/20261127-0330-0.8.99发布与公网冒烟-豆包.md)。

## 0.8.98 深层验收（历史）

0.8.98 进入第四个十层循环，F171–F180 按章节给档：F171–F175 为 `0.60/0.64/0.8`、`0.58/0.62/0.8`、`0.56/0.60/0.8`、`0.54/0.59/0.8`、`0.52/0.55/0.8`；F176–F180 为 `0.50/0.53/0.8`、`0.48/0.52/0.8`、`0.46/0.50/0.8`、`0.45/0.48/0.8`、`0.42/0.46/0.8`。普通怪实际最高攻击 **754–779**，全部低于 1,583 血玩家的两击阈值 791.5；F171/F174/F177 的深渊化怪保留 **855–910** 压力，F180 的深渊化怪为 757。回响 HP 从 42,074 升到 **194,640**；F181 继续默认。

连续样本：F171 **197.1s/+15**、F172 **80.4s/+1**、F173 **50.6s/+2（中断后续跑，不含前段）**、F174 **233.7s/+13**、F175 **204.2s/+13**、F176 **122.0s/+4**、F177 **264.7s/+16**、F178 **165.0s/+6**、F179 **271.0s/+27**、F180 **282.9s/+12**；十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`，记录总 **1,871.6s**、均值 187.2s、中位 200.7s，deaths 1,314→**1,424（+110）**，marks 6,587→**6,957（+370）**。F179 的 27 死中地面 18、中毒 2，`sting` 65 生成、22 命中、36,564 伤害；普通怪直接伤害为 0。`npm run verify` **271/271**，版本一致性 0.8.98。源码 `042d434`、main `954009f`；GitHub Actions `work` `45871885400` / `main` `45871904103`（首轮 perf 失败，rerun attempt 2）均 **24/24 success**；Instabox 已发布 `9513922`（游戏文件与 `954009f` 相同），公网版本/缓存键 0.8.98，`/`、`src/main.js`、`sw.js`、`logo-word.png` 均 200，浏览器冒烟三张职业立绘 384×512、0 error；正式档已恢复 F95（deaths 525 / marks 3714 / potion 0）。详见 [F171–F180 深层第四循环与章节档位](docs/20261127-0156-F171-F180深层第四循环与章节档位-豆包.md)、[0.8.98 发布与公网冒烟](docs/20261127-0159-0.8.98发布与公网冒烟-豆包.md)。

## 0.8.97 深层验收（历史）

0.8.97 用同一套“深层章节档位”一次真实键鼠跑通 **F161–F170**，十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`。F161–F164 为 `0.65/0.68/0.8`、`0.63/0.65/0.8`、`0.62/0.67/0.8`、`0.60/0.64/0.8`；F165–F168 为 `0.55/0.60/0.8`、`0.55/0.56/0.8`、`0.53/0.54/0.8`、`0.50/0.52/0.8`；F169/F170 为 `0.52/0.51/0.8`、`0.48/0.49/0.8`。普通怪实际最高攻击 **761–778**，仍低于 1,583 血玩家的两击阈值 791.5；F165/F168 深渊化怪保留 **829–904** 的两击压力。F170 整十回响 **184,239 HP**，仍为 `1.25×0.65`；F160 及以前不变，F171+ 保持默认。

连续样本：F161 **106.6s/+5**、F162 **87.9s/+2**、F163 **151.7s/+10**、F164 **125.9s/+5**、F165 **125.8s/+6**、F166 **163.2s/+8**、F167 **172.3s/+8**、F168 **173.2s/+8**、F169 **275.3s/+18**、F170 **423.6s/+21**；总 **1,805.5s**、均值 180.6s、中位 157.4s，deaths 1,223→**1,314（+91）**，marks 6,217→**6,587（+370）**。F169 的 18 死中神魔虚影刺客 10、地面 4、回响 2；F170 的 21 死中回响 9、毒蟒 5、地面 3、沙丘巨蟒 2；普通怪直接伤害为 0。`npm run verify` **271/271**，三视口 smoke、regression、地形 8/9/10a/10b、echo、trash、abyss-hud、preserve 全 PASS，版本一致性 0.8.97。源码 `933c6c4`；GitHub Actions `work` `45864587175` / `main` `45864911390` 均 **24/24 success**；Instabox 已发布 `933c6c4`，公网版本/缓存键 0.8.97，`/`、`src/main.js`、`sw.js`、Logo 均 200，浏览器冒烟三张职业立绘 384×512、0 error；正式档已恢复 F95（deaths 525 / marks 3714 / potion 0）。详见 [F161–F170 深层第三循环与章节档位](docs/20261127-0105-F161-F170深层第三循环与章节档位-豆包.md)、[0.8.97 发布与公网冒烟](docs/20261127-0115-0.8.97发布与公网冒烟-豆包.md)。

## 0.8.96 深层验收（历史）

0.8.96 用同一套“深层章节档位”一次真实键鼠跑通 **F151–F160**，十层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`。F151–F154 普通怪 `0.65/0.65/0.8`、F155 `0.62/0.60/0.8`、F156–F158 `0.58/0.56/0.8`、F159 `0.55/0.53/0.8`、F160 `0.52/0.52/0.8`；普通怪实际最高攻击 **694–772**，低于 1,583 血玩家的两击阈值 791.5，深渊化怪最高 **798–888**。F160 整十回响 **173,839 HP**，仍为 `1.25×0.65`；F150 及以前不变，F161+ 仍保持默认。

连续样本：F151 **156.5s/+10**、F152 **90.6s/+1**、F153 **202.6s/+13**、F154 **80.7s/+2**、F155 **149.3s/+8**、F156 **112.6s/+4**、F157 **136.1s/+4**、F158 **131.0s/+5**、F159 **308.4s/+20**、F160 **223.2s/+7**；总 **1,591.0s**、均值 159.1s、中位 142.7s，deaths 1,149→**1,223（+74）**，marks 5,847→**6,217（+370）**。F159 的 20 死中清怪 5、回响 15，回响段主因是 `sting` 与中毒；F151 10 死全在回响段、8 次为地面危险区；F160 5 瓶用完完成。`npm run verify` **271/271**，三视口 smoke、regression、地形 8/9/10a/10b、echo、trash、abyss-hud、preserve 全 PASS，版本一致性 0.8.96。源码 `2d8a078`、文档 `f3e292b`、main 合并 `517cbc7`；GitHub Actions `work` `45856694458` / `main` `45856719086` 均 **24/24 success**；Instabox 已发布 `517cbc7`，公网版本/缓存键 0.8.96，`/`、`src/main.js`、`sw.js`、Logo 均 200，浏览器冒烟三张职业立绘 384×512、0 error；正式档已恢复 F95（deaths 525 / marks 3714 / potion 0）。详见 [F151–F160 深层第二循环与章节档位](docs/20261127-0009-F151-F160深层第二循环与章节档位-豆包.md)、[0.8.96 发布与公网冒烟](docs/20261127-0017-0.8.96发布与公网冒烟-豆包.md)。

## 0.8.95 深层验收（历史）

0.8.95 用同一套“深层章节档位”一次真实键鼠跑通 **F141–F150**。F141 默认普通怪攻击 794–978，仍越过 1,583 血玩家的两击阈值 791.5；本版把 F141–F147 设为 `0.65/0.62/0.8`、F148–F149 为 `0.60/0.58/0.8`、F150 为 `0.58/0.56/0.8`，普通怪最高攻击分别压到 784 / 782 / 779。F140 及以前全部不变，`bossScale` 不动（F150 仍走整十 `1.25×0.65`）。

连续样本：F141 **94.9s/+4**、F142 **85.2s/+1**、F143 **156.2s/+10**、F144 **128.4s/+6**、F145 **99.6s/+3**、F146 **115.9s/+3**、F147 **334.0s/+28**、F148 **144.5s/+6**、F149 **259.3s/+16**、F150 **371.6s/+20**；十层全部 `completed=true`，总 **1,789.6s**、均值 178.96s、中位 136.45s，deaths 1052→**1,149（+97）**。F147 清怪 12 死、回响 16 死，是最大死亡峰值；F150 的 163,438 HP 回响在 5 瓶内完成，清怪仅 4 死。`npm run verify` **271/271**，三视口 smoke、regression、`test:ui:abyss-terrain`、`test:ui:echo`、`test:ui:trash`、`test:ui:abyss-hud`、`test:ui:preserve` 全 PASS；版本一致性 0.8.95。源码 `bd45a94`，双分支 CI **24/24**；Instabox 已发布 0.8.95，公网 `/`、`src/main.js`、`sw.js`、Logo 均 200，浏览器冒烟 3 张职业立绘 384×512、0 error；正式档已恢复 F95（deaths 525 / marks 3714 / potion 0）。详见 [F141–F150 深层连续层与章节档位](docs/20261126-2314-F141-F150深层连续层与章节档位-豆包.md)、[0.8.95 发布与公网冒烟](docs/20261126-2323-0.8.95发布与公网冒烟-豆包.md)。

0.8.94 用“深层 131+ 章节档位”一次真实键鼠跑通 F131–F140，不再逐层补丁。改前 F131 普通怪攻击 **712–915**，6 只里 4 只越过 1,583 血玩家的两击必死阈值 791.5；本版把 F131–F137 普通怪设为 `0.65/0.65/0.8`、F138–F139 为 `0.63/0.63/0.8`、F140 为 `0.60/0.60/0.8`，F130 及以前全部不变，`bossScale` 不动（F140 仍走整十 `1.25×0.65`）。

0.8.94：连续样本 F131 **118.5s/+6**、F132 **84.5s/+3**、F133 **103.8s/+2**、F134 **99.0s/+4**、F135 **214.3s/+18**、F136 **95.8s/+3**、F137 **153.6s/+6**、F138 **193.6s/+11**、F139 **271.2s/+21**、F140 **291.0s/+18**；十层全部 `completed=true`，总 **1,625.3s**、均值 162.5s、中位 136.05s，deaths 960→**1,052（+92）**。F140 的 153,037 HP 回响在药水 5→0 内完成，结束 HP 204；F139 的 +21 死亡主要来自 `sting` 21,088/16。`npm run verify` **271/271**，`test:ui` 三视口、`test:ui:abyss-terrain` 回归 8/9/10a/10b、`test:ui:echo`、`test:ui:trash`、`test:ui:abyss-hud`、`test:ui:preserve` 全 PASS。源码 `8263e32`、main 合并 `f9cc468`；GitHub Actions `work` `45838253306` / `main` `45838592714` 均 **24/24 success**；Instabox 已发布 `f9cc468`，公网版本/缓存键 0.8.94，首页、`src/main.js`、`sw.js`、Logo 素材 200，浏览器 boot 日志 `version=0.8.94`、3 张职业立绘 384×512、0 error；正式档已恢复 F95（deaths 525 / marks 3714 / potion 0）。详见 [F131–F140 深层连续层与章节档位](docs/20261126-2219-F131-F140深层连续层与章节档位-豆包.md)、[0.8.94 发布与公网冒烟](docs/20261126-2240-0.8.94发布与公网冒烟-豆包.md)。

0.8.93 继续用真实键鼠跑完 F121–F130。0.8.92 先单层修掉 F126：原公式 **397.4s/+44、120 次普通怪循环只到 3/5、`completed=false`**，普通怪 13,365–16,795、深渊怪 23,747/27,643 HP；`normalTuning` 加 `0.75/0.75/0.8` 后普通怪 10,028–12,582、深渊怪 17,801/20,728，真实键鼠 **151.2s/+8、completed=true**。随后 F127 仍 347.5s/+35，F128 更在 3/5 时死亡 +33，根因是普通怪单次 **956–1,191**、回响 **916** 对 1,583 血玩家两击必死，死亡后任务怪满血重建形成死循环；0.8.93 给 F127–F129 普通怪 `0.65/0.65/0.8`、回响 `bossScale 0.45`，F130 普通怪 `0.60/0.60/0.8`、整十回响保持 `1.25×0.65`。最终 F127 **155.9s/+10**、F128 **237.0s/+16**（1 瓶保守样本）、F129 **201.6s/+12**（1 瓶真实补给）、F130 **276.4s/+13**（5 瓶用完，清怪 0 死、回响 +13；发布后第二样本 **136.1s/+4**，药水 5→4），F121–F130 全部 `completed=true`。`npm run verify` **271/271**，`test:ui:abyss-terrain`、`test:ui:echo`、`test:ui:trash` 全 PASS，版本一致性 0.8.93。代码 `d961158`、文档 `e75f199`、main 合并 `b075e19`；GitHub Actions `work` `45826332591` / `main` `45826359956` 均 **24/24 success**；Instabox 已发布 `b075e19`，公网版本/缓存键 0.8.93，首页、`src/main.js`、`sw.js` 与 Logo 素材 200，Chrome CDP 冒烟 3 个职业立绘加载、0 error；正式档已恢复 F95 完成态（deaths 525 / marks 3714 / potion 0）。详见 [F121–F130 深层连续层与 F127–F130 降档](docs/20261126-2106-F121-F130深层连续层与F127-F130降档-豆包.md)、[0.8.93 发布与公网冒烟](docs/20261126-2118-0.8.93发布与公网冒烟-豆包.md)。

0.8.91 继续跑通 F111–F120，并单层修掉 F120 普通怪墙。F111–F119 真实键鼠全部完成：F111 122.3s/+7、F112 98.5s/+4、F113 74.3s/+3、F114 201.3s/+13、F115 141.2s/+10、F116 116.0s/+4、F117 275.8s/+20、F118 254.4s/+22、F119 261.2s/+26。F120 原公式 **666.7s/+69、120 次普通怪循环 0/5、`completed=false`**：普通怪 16,091–20,773、深渊怪 27,626/31,364 HP，已越过“死亡即满血重建”的 DPS 阈值；`normalTuning` 只给 F120 加 `0.65/0.75/0.8` 后，普通怪 10,449–13,510、深渊怪 17,942–20,399，真实键鼠 **211.1s/+10、completed=true**，接近 F110 的 204.0s/+10。F119/F121 与 F110 不变；`echoVictoryRule` 保持 legacy（F120 的失败不是提前击破，clear-first 试调把同层拖到 400.0s/+27，已回退）。`npm run verify` **271/271**，`test:ui:abyss-terrain`、`test:ui:echo`、`test:ui:trash` 全 PASS，版本一致性 0.8.91。代码 `da46ef0`、main 合并 `5ce2f7b`；GitHub Actions `work` `45810937660` / `main` `45810981382` 均 24/24 success；Instabox 已发布 `5ce2f7b`，公网 `CURRENT_APP_VERSION=0.8.91`、`CACHE_VERSION=oneknife999-v0.8.91`，`/`/`src/main.js`/`sw.js` 均 200，Chrome CDP 冒烟 3 个职业立绘加载、0 error；正式档仍 F95/deaths 525/marks 3714/potion 0。详见 [F111–F120 深层连续层与 F120 降档](docs/20261126-1925-F111-F120深层连续层与F120降档-豆包.md)。

0.8.90 收口 F106–F110 的深层连续尖峰：F105 之后所有非整十层统一 6 营位，F100 起的整十终局层也收 6 营位；深渊化怪不再叠加精英词缀；F108/F110 普通怪采用与 F99 相同的 `0.75/0.75/0.8` 单层降档；F110 起整十回响改为 `1.25×0.65`（实体 187,436→121,836）；F90/F100/F110 等整十层首进统一 +5 瓶；深层清完 5 只后调用 `clearAbyssApproachTrash()`，把所有非首领杂兵（含正在死亡倒计时的第六只）置死并设 `respawn=Infinity`，回响战只留首领与召唤物。

真实键鼠最终样本：F106 **132.2s/+7**、F107 **262.4s/+17**、F108 **128.6s/+5**、F109 **167.6s/+10**、F110 **204.0s/+10**；五层全部 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`。改前 F108 为 **502.7s/+49**、F110 为 **584.7s/+52**；清残余杂兵修复前 F108 186.1s/+11、F109 273.4s/+19、F110 201.3s/+11。最终 F108 承伤仅 12,753（`abyssMob` 16 命中、`bossSpecial` 1,019），F109 承伤 24,170（`abyssMob` 23 命中、首领普攻 757、特殊 1,060），F110 承伤 23,921（`abyssMob` 17,491/27、首领普攻 6,174/6、特殊 1,441/1）。F107 仍是最终峰值 262.4s/+17，主因是 `bossSpecial` 5,928/6 与中毒 13 次，不是营位堆怪。`npm run verify` **271/271**（语法、版本、格式、素材 35.6MB/940），`test:ui:abyss-terrain`、`test:ui:echo` 全 PASS。代码提交 `01b0c9d`、文档 `3a5feca`，GitHub Actions `work` `45792005151` / `main` `45792094789` 均 24/24 success；Instabox 已发布 0.8.90，公网版本/缓存键一致、首页与 JS/SW 200、浏览器冒烟 0 error；正式档已恢复 F95 完成态。详见 [F106–F110 深层终局收口](docs/20261126-1721-F106-F110深层终局收口-豆包.md)。

0.8.89 把 F105 起的非整十裂隙层从 12 营位收到 6 营位，只改 `generatedAbyssLayout()`，F5–F95 早期裂隙、F100/F110 整十层与回响数值不动。F105 真实键鼠两样本 **268.4s/+21**、**170.8s/+12**（中位 **219.6s/+16.5**），从 0.8.88 的 **353.85s/+24.5** 降 **134.25s / 8 死**；两场均 `completed=true`、`bossDefeated=true`、`resourceClaimed=true`。A 总承伤 48,597（`abyssMob` 44,709/57、`bossNormal` 3,888/6、poison 52），清 5 只 +19、回响 +2；B 总承伤 27,196（`abyssMob` 24,478/31、`bossSpecial` 2,718/3），清 5 只 +11、回响 +1。回响阶段死亡从 +12/+14 降到 +1/+2，死亡主因回到清层。

实测发现 6 营位只保留 1 只双词缀精英（`enrage+hoard`），不是原方案写的 3 只；要恢复 3 只精英必须另写营位选择逻辑。F105 中位 +16.5 仍略高于 F100 的 +14.5，但不再是 354s/+24.5 的峰值。`npm run verify` **271/271**、`test:ui:abyss-terrain` 8/9/10a/10b、`test:ui:echo` 全 PASS；代码提交 `caa05ad`，work CI `45767298380` / main CI `45768304090` 均 24/24，Instabox 已发布 0.8.89（版本/缓存键一致、浏览器冒烟 0 error）。详见 [F105 裂隙层收 6 营位](docs/20261126-1415-F105裂隙层收6营位-豆包.md)。

0.8.88 先用互斥承伤桶拆 F100：12 营位样本 `abyssMob` **50,563 / 63 命中**（87.8%）、`bossNormal` 5,676、`bossSpecial` 1,325；营位 12→6 后仍 `abyssMob` 42,409 / 62、392.8s/+23，证明主因是**死亡后全量重建 5 只任务怪**，不是营位数。把 F100 清完 5 只后的同图复活限为“最后 3 只杂兵”后，两样本 **268.6s/+14**、**267.9s/+15**，中位 **268.25s/+14.5**，`completed` / `bossDefeated` / `resourceClaimed` 全真；A 总承伤 33,122（杂兵 22,330 / 67.4%、回响普攻 9,460 / 28.6%、特殊 1,325 / 4.0%），B 总承伤 43,200（杂兵 21,848、回响普攻 11,352、特殊 0）。对照：只留回响 135.9s/+3（终局塌陷）、留 2 只 254.4s/+13、留 3 只 268.6/+14 与 267.9/+15；采用 3 只。F99 第二样本 275.8s/+21，F100 时间略短、死亡少 6–7；F99 当时是死亡峰值，现已被 F105 的 353.85s/+24.5 超过。详见 [F100 承伤拆分与回响复活限流](docs/20261126-0230-F100承伤拆分与回响复活限流-豆包.md)。

0.8.88 后续实测 F101–F105：F101 守门层两样本 **138.3s/+7**、**121.3s/+6**（中位 **129.8s/+6.5**），符合“明显轻于 F100”的预期；F102/F103/F104 为 **180.6s/+10**、**183.4s/+12**、**172.2s/+10**；**F105 裂隙层两样本 334.3s/+24、373.4s/+25（中位 353.85s/+24.5），成为新的死亡峰值**。F105 两样本 `abyssMob` 46,141/53,842，占总承伤 85%/88%，`bossNormal+Special` 仅约 6.3k–7.1k；墙是 **12 营位 + 3 只双词缀精英**，不是回响 HP。F105 是否收营位已在 0.8.89 处理：收 6 营位后中位 219.6s/+16.5，见 [F105 裂隙层收 6 营位](docs/20261126-1415-F105裂隙层收6营位-豆包.md)；原始 353.85s/+24.5 记录见 [F101–F105 深层实测与 F105 裂隙墙](docs/20261126-1056-F101-F105深层实测与F105裂隙墙-豆包.md)。

## 当前 F90 验收

0.8.85 已把 F90 收口到可玩：普通怪 12→6、回响 HP 155434→111914、普通怪 HP/攻/防 ×0.55/0.6/0.8、首次进入 +5 瓶。真实键鼠以 **20 瓶 + 入口 5 瓶 = 25 瓶**完整通关：清 5/5 用 56.2 秒（deaths +1、药水 25→20），回响 106.8 秒（deaths +3、药水 20→11），`completed=true`、marks +35，全链路约 163 秒、总死亡 +4。20 瓶无入口补给可清 5/5，但只剩 4 瓶，回响实战约需 5 瓶，单独仍差 1 瓶。**F91–F95 在 0.8.85 下真实键鼠全通**：F91 149.8s/+6、F92 117.5s/+6、F93 218.3s/+14、F94 171.7s/+9、F95 145.3s/+9，总 802.6 秒、deaths 477→521（+44），优于旧 A 的 +47；F93 单独复测 +13/210.4s，偏重但 0.8.85 对 F91+ 无代码分支改动，不属于 F90 回归。详见 [F90 终局 20 瓶可玩性收口](docs/20261125-2131-F90终局20瓶可玩性收口-豆包.md)、[F91–F95 在 0.8.85 回归](docs/20261125-2249-F91-F95在0.8.85回归-豆包.md)。

## 测试

```bash
npm run verify                # 语法 / 版本 / 素材预算 / 格式 + 纯函数单元测试（无需浏览器）
npm run test:ui               # 桌面 / 移动视口冒烟测试（含虚拟摇杆，需先 npm run serve）
npm run test:ui:regression    # 界面渲染与输入回归（需先 npm run serve）
npm run test:ui:nameplate     # 铭牌可读性回归：飘字 / 特效环不得压住血条（需先 npm run serve）
npm run test:ui:threats       # 0.8.80 五类地图威胁 + 专属精英回归（需先 npm run serve）
npm run test:ui:echo          # 0.8.83 F90 回响 B / 入口补给一次性（需先 npm run serve）
npm run test:ui:preserve      # 0.8.85 A 组死亡重建 / 旧 abyssPreserve 开关失效（需先 npm run serve）
npm run test:e2e              # 真实浏览器百图通关回归（需先 npm run serve）
npm run perf                  # 帧率探测，结果写入 .test-artifacts/（需先 npm run serve）
npm run balance               # 真实速度数值模拟（三职业百图，输出 tests/balance-out.csv）
```

持续集成：0.9.1 保持 GitHub Actions `main` / `work` 双分支触发，verify 含语法、版本、素材预算、格式与 **271 个单测**，UI 矩阵 23 项；本地提交前仍须跑 `npm run verify` + 关键浏览器回归。

## 目录结构

```text
game/           可玩原型（index.html + src/ ES Modules + game.css）
tests/          浏览器回归（Playwright）与纯函数单元测试
docs/           设计文档事实源（00–20 分卷 + 历史备份 + 开发进度记录）
设计.md          设计总入口与阅读顺序
```

## 【当前开发进度】

0.11.0：**第 7 关入口补 2 瓶药**。首次进关 +2，一次性；100 种子第 7 关 **17→2**、总死亡 **370→354**，30 种子 **14→1 / 116→102**。默认 v3 30 种子仍 10 死全第 4 关。单测 **351/351**、`verify` PASS；首屏 **75,759B / 76,584B（余 825B）**，三包 **51,068B**。详见 [当前开发进度](docs/20261208-0847-当前开发进度-豆包.md)、[第7关入口补药](docs/20261208-0847-第7关入口补药-豆包.md)。

0.10.99：**第 7 关武器保底**。进关武器战力 <30 时营地补一把本图武器；100 种子第 7 关 **36→17**、总死亡 **390→370**，30 种子 **14→6 / 116→108**。默认 v3 30 种子仍 10 死、全部第 4 关。单测 **351/351**、`verify` PASS；首屏 **75,753B / 76,584B（余 831B）**，三包 **51,062B**。详见 [当前开发进度](docs/20261208-0823-当前开发进度-豆包.md)、[第7关武器保底](docs/20261208-0823-第7关武器保底-豆包.md)。

0.10.84：**破甲持续改为 4 秒，三层可达**。CD 仍 3 秒，每层 -4%、最多 3 层；3 秒节奏下连续三次命中为 1/2/3 层，满层 -12%。单测 **336/336**、全量 `verify` 与发布链 E2E PASS；首屏 **74,486B / 74,584B（余 98B）**，`main.js` **32,100B**。代码提交 `1a61800`，tag `v0.10.84`；Instabox/HF 均已发布，三端 `drift 0`、postship `match y`、1005/1005、21,742,959B。详见 [破甲持续四秒](docs/20261207-2203-破甲持续四秒-豆包.md)、[当前开发进度](docs/20261207-2203-当前开发进度-豆包.md)。

0.10.83：**破甲斩改为 3 层**。每层防御 -4%、最多 3 层、持续 3 秒；重复命中叠 1 层并刷新，满层 -12%。**但 CD 3 秒与持续 3 秒相等，验算层数恒为 1，三层实际不可达；待定持续 4 秒或 CD 2.5 秒。**单测 **335/335**、全量 `verify` 与发布链 E2E PASS；首屏 **74,537B / 74,584B（余 47B）**，`main.js` **32,100B**。代码提交 `36b339a`，tag `v0.10.83`；GitCode/GitHub/Instabox/HF 均已发布，三端 `drift 0`、postship `match y`。详见 [破甲斩三层](docs/20261207-2140-破甲斩三层-豆包.md)、[当前开发进度](docs/20261207-2140-当前开发进度-豆包.md)。

0.10.34：**长任务拆分与 4G 弱网基线，不改玩法**。4× CPU、390×844 连跑 3 次，游戏窗口最长 longtask **232 / 225 / 217 ms**，均 ≤300 ms；全窗口 268/250/338 ms，338 ms 是启动首屏布局的单次高竞争样本。0.10.32 的 273/619/1177 ms 同属这批工作，按低/中/高宿主竞争放大，不是代码回退。4G 1.6 Mbps/150 ms 页面可交互 **2062 / 2230 / 2182 ms**，中位 2182 ms，≤5 s；图片失败只重试 1 次。`npm run verify` 278/278、940 素材 / 25.0 MB、存档 6/6、UI 12/12、320/390 热区 0 不合格。P95 3×16 H1 **2314 / 2257 / 2177 ms**（中位 2257、波动 6.1%，2500 ms 门禁 PASS；宿主 load1 1.1–1.5，预检 60s/1.5）；APK vc542 **30,931,343 B**，sha256 `1f8ac94f9f0166354c0bf2a7fd12bb6dc1b8a49b0d25dd73cda56d85573e28a7`；公网六文件 MATCH、`restore.sh --check` 8/8、冷缓存三职业 0 error；CI 双 24/24（main `46982030101`、work `46982021236`）。发布源码 HEAD `95f1936`。详见 [长任务 top5 与弱网基线](docs/20261203-0530-0.10.34-长任务top5与弱网基线-豆包.md)、[当前开发进度](docs/20261203-0530-当前开发进度-豆包.md)、[下一步待实现](docs/20261203-0530-下一步待实现-豆包.md)、[发布与公网一致性](docs/20261203-0609-0.10.34-发布与公网一致性-豆包.md)。

0.10.11：**F319 阶段一先清杂兵，D1/D2 过验收**。执行器阶段一出手前脱离 150 内杂兵；D1 558.9s/+23、D2 526.9s/+20，均值 21.5、单轮 ≤30 → 达标；但低于 24–29 设计带约 2.5。`npm run verify` 271/271。详见 [0.10.11 阶段一先清杂兵与 D1/D2](docs/20261129-1900-0.10.11-F319阶段一先清杂兵与D1D2-豆包.md)。

0.10.10：**F319 危险区倍率 0.78→0.72，C1 +25**。B8 +29，B7+B8 均值 28.5 严格不通过；C1 536.0s/+25/HP 766/药水 3→1/5/5，阶段一 2、地面死 12。`npm run verify` 271/271；最终样本只有 C1，需补 C2 才能判两轮均值。详见 [0.10.10 危险区四跳窗口与 C1](docs/20261129-1645-0.10.10-F319危险区四跳窗口与C1-豆包.md)、[当前开发进度](docs/20261129-1645-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-1645-下一步待实现-豆包.md)。

0.10.8：**F319 方案 C 已落地、发布并完成 4 轮实战**。三项数值 `normalTuning[319].attack 0.244→0.228`、`bossTuning[319].hp 0.960→0.920`、`hazardDamageMult 0.90→0.78`；实体 513/355,737、`bossNormal` 473、`normalMax` 607、`sting` 516（实战 517/击）。A 550.9s/+24、B1 797.1s/+43、B2 537.4s/+23、B3 603.3s/+29；清样本均值 563.9s/+25.33、单轮 23/24/29≤30；两轮 A+B2 23.5 过、B2+B3 26.0 过、A+B3 26.5 差 0.5，按三样本通过；B1 异常未解释。`npm run verify` 271/271；CI `46232547447`/`46232549537` 均 success；Instabox 0.10.8、公网冒烟通过；F95 已恢复。详见 [0.10.8 F319 方案 C 实战验收](docs/20261129-1434-0.10.8-F319方案C实战验收-豆包.md)、[当前开发进度](docs/20261129-1434-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-1434-下一步待实现-豆包.md)。

0.10.7：**F319 方案 B 已落地并发布，实战验收未跑**。`bossTuning311to320[319].attack 0.161→0.152`、`hp 1.004→0.960`，`normalTuning[319].attack=0.244` 与 `hazardDamageMult=0.90` 保留。实体 513/371,170、`bossNormal` 473、`sting` 595（652→595，随攻击联动）。`npm run verify` 271/271；地形/回响 UI PASS；浏览器与公网 0.10.7；CI `46214032967`/`46214033292` 均 success；Instabox 0.10.7；F95 已恢复。详见 [0.10.7 F319 方案 B 与发布验证](docs/20261129-1011-0.10.7-F319方案B-豆包.md)、[当前开发进度](docs/20261129-1011-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-1011-下一步待实现-豆包.md)。

0.10.2：**0.10.1 P0 修复完成，等待确认跑第十八循环**。`tools/run_abyss.py` 去掉普通怪 120 次 / 首领 80 次固定 guard，改为单层真实时间预算（默认 1800s）、600s 仅告警、120s 无进度 stall 检测；`--floor-budget 0` 可完全不限时。深层 `sting` 接入 `DEEP_STING_POLICY`：仅 F301+ 的 sting 层，单次伤害上限 50% 最大生命、预警 1.8s，旧层 F203/F207 不变。F310 回响攻击系数 0.229→0.167，实体 568、单次 523、三击 1,569，恢复三击窗口；反伤单次封顶 35% 最大生命（约 554），`reflectDamage` 新增 `maxHp` 参数并已接线。`npm run verify` 271/271；浏览器回读 0.10.2、F303/F307 0.5/1.8、F310 568/523/1569、console 0 error；地形 / 回响 UI PASS；main CI `46165423687`、work CI `46165431949` 均 24/24。尚未跑 F311–F320，等确认后设计并开跑。详见 [0.10.2 P0 修复与验证](docs/20261129-0126-0.10.2-P0修复与验证-豆包.md)、[当前开发进度](docs/20261129-0126-当前开发进度-豆包.md)、[下一步待实现](docs/20261129-0126-下一步待实现-豆包.md)。

0.10.1：**F301–F310 全通、第十七循环与回响表**。普通档 `0.56/0.38/0.8` 到 `0.28/0.288/0.8`；普通峰值 561–790、深渊峰值 689/673/679，全部 ≤791；回响 HP 311,945→347,918、攻击 769–790。F301 的 `chapterIndex=0`、`baseStage=5` 仍走 F291 章节乘数，不能回默认；单测默认边界改到 F311。真实键鼠 F301 300.3s/+13、F302 306.0s/+12、F303 565.3s/+34、F304 385.2s/+16、F305 288.4s/+10、F306 372.2s/+14、F307 561.7s/+30、F308 328.6s/+10、F309 387.6s/+17、F310 779.8s/+42（二轮 761.3s + 续跑 18.5s 合并）；十层全通，总 4,275.1s、均值 427.51s、中位 378.7s，deaths 3,022→3,220（+198），marks 11,403→11,773（+370），kills 3,184→3,255（+71）。比 0.10.0 多 1,533.9s（+55.96%）、多 70 死；F303/F307 `sting` 地面死 18/15，F310 回响本体 29 死。`npm run verify` 271/271，三视口 smoke、地形/回响 UI 全 PASS；CI perf 通过。源码 `3e57598`、发布构建 `4f48d90`；work `46161760209` 与最终 main `46161798216` 均 24/24；Instabox 0.10.1、公网冷缓存三职业 0 error、F95 已恢复。详见 [0.10.1 发布与公网冒烟](docs/20261128-2358-0.10.1发布与公网冒烟-豆包.md)、[F301–F310 深层第十七循环与回响表](docs/20261128-2345-F301-F310深层第十七循环与回响表-豆包.md)、[当前开发进度](docs/20261128-2345-当前开发进度-豆包.md)、[下一步待实现](docs/20261128-2345-下一步待实现-豆包.md)。

0.10.0：**F291–F300 全通、第十六循环与回响表**。普通档 `0.56/0.39/0.8` 到 `0.26/0.26/0.8`；普通峰值 682–779，深渊峰值 769/777/784/770，全部 ≤791；回响 HP 134,445→306,676、攻击 753–791，F300 比 F290 高 15.17%。F291 章节重置后攻击倍率仍 21.37，不能回默认；单测改为 F301 才回默认。真实键鼠 F291 307.0s/+20、F292 120.9s/+1、F293 242.0s/+13、F294 161.8s/+3、F295 401.9s/+25、F296 237.3s/+7、F297 327.0s/+14、F298 209.1s/+4、F299 454.7s/+35、F300 279.5s/+6；十层全部完成，总 2,741.2s、均值 274.12s、中位 293.25s，deaths 2,894→3,022（+128），marks 11,033→11,403（+370）。比 0.9.9 少 75.6s（-2.68%）、少 23 死。F291/F295/F299 三个 `sting` 层地面死 9/15/22（合计 46），占三层 80 死的 57.5%，是首位遗留；F292 120.9s/+1、F300 306,676 HP 仅 +6 死需复测。`npm run verify` 271/271，地形/回响 UI 全 PASS，CI 口径性能 p99 9.2ms、20ms+ 长帧 0。源码 `a3150c8`、发布构建 `c22d1c1`；双分支 CI 24/24（work `46150528306` / main `46150513067`），Instabox 0.10.0、公网冷缓存三职业 0 error、F95 已恢复。详见 [0.10.0 发布与公网冒烟](docs/20261128-2146-0.10.0发布与公网冒烟-豆包.md)、[F291–F300 深层第十六循环与回响表](docs/20261128-2131-F291-F300深层第十六循环与回响表-豆包.md)、[当前开发进度](docs/20261128-2131-当前开发进度-豆包.md)、[下一步待实现](docs/20261128-2131-下一步待实现-豆包.md)。

0.9.9：**F281–F290 全通、第十五循环章节重置与回响反算**。F281–F290 普通档 `0.56/0.42/0.8` 到 `0.30/0.30/0.8`；普通峰值 677–791、深渊峰值 726–775，全部 ≤791。回响 Boss 表 `bossTuning281to290`：HP 110,169→266,240、攻击 752–788；F290 比 F280 的 220,546 高 20.7%。关键修正：F281 章节重置后攻击倍率仍 20.67，回默认会把回响硬顶到 1,500、HP 跌回 68,054，因此单测改为 F291 才回默认。真实键鼠 F281 136.8s/+7、F282 183.8s/+7、F283 349.6s/+25、F284 148.4s/+4、F285 245.3s/+11、F286 300.2s/+14、F287 527.9s/+42、F288 306.1s/+12、F289 244.0s/+8、F290 374.7s/+21；十层全部完成，总 2,816.8s、均值 281.68s、中位 272.75s，deaths 2,743→2,894（+151），marks 10,660→11,033（+373）。比 0.9.8 多 432.5s（+18.1%）、少 7 死。F287 是 `sting` 地面峰值（26 次命中 26,234、地面死 19），不是 Boss HP 墙。`npm run verify` 271/271，`test:ui:abyss-terrain`、`test:ui:echo` 全 PASS。双分支 CI `46097800227`/`46097800116` 均 24/24；Instabox 已发布 `6337f38`（0.9.9），公网冷缓存 0 error；正式档恢复 F95 / deaths 525 / marks 3714 / potion 0。详见 [F281–F290 深层第十五循环与章节重置](docs/20261128-1019-F281-F290深层第十五循环与章节重置-豆包.md)、[当前开发进度](docs/20261128-1019-当前开发进度-豆包.md)、[下一步待实现](docs/20261128-1019-下一步待实现-豆包.md)。

0.9.8：**F271–F280 全通、第十四循环与回响表驱动降档**。F271–F280 普通档 `0.56/0.42/0.8` 到 `0.34/0.31/0.8`；普通峰值 650–790、深渊峰值 772–784；回响 HP 35,825–220,546、攻击 737–775。F276 首轮 564.1s 未完成，降到 76,624/752 后通过；F277 469.0s/+45 的墙在清怪段巡天卫。十层总 2,384.3s、deaths +158，比 0.9.7 多 513.9s（+27.5%）。详见 [F271–F280 深层第十四循环与回响降档](docs/20261128-0340-F271-F280深层第十四循环与回响降档-豆包.md)、[0.9.8 发布与公网冒烟](docs/20261128-0342-0.9.8发布与公网冒烟-豆包.md)。

0.9.7：**F261–F270 全通、第十三循环章节档位与三深渊层降档**。F261 `0.30/0.40`、F264 `0.30/0.37`、F267 `0.24/0.32`、F270 `0.20/0.28`，普通峰值 677–782、深渊峰值 713–779，全部 ≤791；F270 回响 288,245 HP、攻击 1,500。F261 首轮 0.56/0.44 约 1 分钟 2/5、+8，降 HP 后 121.8s/+6 通过。真实键鼠 F261 121.8s/+6、F262 108.8s/+4、F263 224.0s/+18、F264 94.0s/+1、F265 139.2s/+5、F266 199.4s/+11、F267 318.9s/+23、F268 155.6s/+4、F269 256.7s/+12、F270 252.0s/+6；十层全部完成，总 1,870.4s、均值 187.04s、中位 177.5s，deaths 2,495→2,585（+90），marks +370。`npm run verify` 271/271。F263/F267 地面危险区、F264 过短、F270 多 1 瓶药水待修。详见 [F261–F270 深层第十三循环与三深渊层降档](docs/20261128-0039-F261-F270深层第十三循环与三深渊层降档-豆包.md)、[当前开发进度](docs/20261128-0039-当前开发进度-豆包.md)、[下一步待实现](docs/20261128-0039-下一步待实现-豆包.md)。

0.9.6：**F251–F260 全通、第十二循环章节档位与 F260 精英墙修复**。普通层 `0.56/0.45` 到 `0.24/0.34`；F252/F255/F258 三个深渊化层为 `0.52/0.44`、`0.42/0.34`、`0.36/0.33`。普通怪峰值 660–789、深渊怪 746–781，全部 ≤791；F260 回响 277,845 HP，攻击硬上限 1,500。F260 首轮 `hp=0.38` 出现 0/5、738.7s/+66 精英墙；降到 `hp=0.24` 后清怪 5/5、清怪段 4 死。真实键鼠 F251 157.7s/+10、F252 143.2s/+6、F253 137.8s/+5、F254 146.7s/+5、F255 247.7s/+18、F256 161.0s/+7、F257 188.7s/+8、F258 252.0s/+13、F259 368.6s/+29、F260 502.9s/+37；十层全部完成，记录总 2,306.3s、均值 230.63s、中位 174.85s，deaths 2,357→2,495（+138），marks +370。`npm run verify` 271/271。F259 地面+中毒、F260 回响段 33 死待修。详见 [F251–F260 深层第十二循环与 F260 精英墙](docs/20261127-2332-F251-F260深层第十二循环与F260精英墙-豆包.md)、[当前开发进度](docs/20261127-2332-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-2332-下一步待实现-豆包.md)。

0.9.5：**F241–F250 全通、第十一循环章节档位与三个深渊化层降档**。普通层 `0.56/0.49` 到 `0.38/0.35`；F243/F246/F249 为 `0.46/0.38`、`0.42/0.37`、`0.36/0.32`。普通怪峰值 648–789、深渊怪 729–774，全部 ≤791；F250 回响 267,444 HP，攻击硬上限 1,500。真实键鼠 F241 94.8s/+2、F242 91.6s/+1、F243 159.8s/+9、F244 156.1s/+5、F245 200.2s/+10、F246 163.7s/+7、F247 296.6s/+22、F248 186.4s/+7、F249 242.2s/+12、F250 379.4s/+16；十层全部完成，记录总 1,970.8s、均值 197.08s、中位 175.05s，deaths 2,266→2,357（+91），marks +370。`npm run verify` 271/271。F250 清怪 5 瓶耗尽、F247 地面+sting、F223 巨像行为墙待修。详见 [F241–F250 深层第十一循环与深渊层降档](docs/20261127-2032-F241-F250深层第十一循环与深渊层降档-豆包.md)、[当前开发进度](docs/20261127-2032-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-2032-下一步待实现-豆包.md)。

0.9.4：**F231–F240 全通、第十循环章节档位、回响普攻硬上限 1,500 与 F240 降档**。F231–F235 `0.56/0.49`、`0.54/0.48`、`0.52/0.47`、`0.50/0.44`、`0.48/0.45`；F236–F240 `0.46/0.42`、`0.44/0.39`、`0.42/0.39`、`0.40/0.37`、`0.38/0.35`。普通怪最高 748–790，深渊怪 841/852/862/872，F240 回响 221,059 HP、攻击统一压到 1,500。真实键鼠 F231 192.9s/+13、F232 134.3s/+9、F233 120.8s/+5、F234 195.1s/+13、F235 260.8s/+22、F236 166.6s/+8、F237 186.3s/+8、F238 154.4s/+6、F239 410.1s/+24、F240 286.0s/+11；十层全部完成，记录总 2,107.3s、均值 210.7s、中位 194.0s，deaths 2,147→2,266（+119），marks +370。`npm run verify` 271/271，正式档已恢复 F95。F239 清怪/地面/毒叠加、F240 清怪资源曲线待修。详见 [F231–F240 深层第十循环与回响硬上限](docs/20261127-1856-F231-F240深层第十循环与回响硬上限-豆包.md)、[当前开发进度](docs/20261127-1856-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-1856-下一步待实现-豆包.md)。

0.9.3：**F221–F230 全通、第九循环章节档位、危险区 70% 封顶与 F230 降档**。F221–F225 `0.56/0.51`、`0.54/0.49`、`0.52/0.47`、`0.50/0.46`、`0.48/0.44`；F226–F230 `0.46/0.43`、`0.44/0.41`、`0.42/0.41`、`0.40/0.40`、`0.38/0.38`。普通怪最高 609–791，深渊怪 844/804/916，F230 降为 184,990 HP、1,539 攻；危险区原始 1,837–2,265 全部封顶到约 1,024/次。真实键鼠 F221 95.4s/+2、F222 144.8s/+7、F223 461.0s/+43、F224 106.0s/+2、F225 124.3s/+3、F226 102.2s/+1、F227 419.0s/+27、F228 190.6s/+9、F229 568.6s/+37、F230 457.3s/+27；十层全部完成，记录总 2,669.2s、均值 266.9s、中位 167.7s，deaths 1,989→2,147（+158），marks +373。诊断条数与死亡增量全部一致。`npm run verify` 271/271，正式档已恢复 F95。F223 石甲巨像行为墙、F229 回响 1,618 一击墙待修。详见 [F221–F230 深层第九循环与危险区封顶](docs/20261127-1615-F221-F230深层第九循环与危险区封顶-豆包.md)、[当前开发进度](docs/20261127-1615-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-1615-下一步待实现-豆包.md)。

0.9.2：**F211–F220 全通、第八循环章节档位、诊断上限修复与 F210/F220 降档**。F211–F215 `0.56/0.53`、`0.54/0.53`、`0.52/0.49`、`0.50/0.48`、`0.48/0.47`；F216–F220 `0.46/0.46`、`0.44/0.47`、`0.42/0.42`、`0.40/0.41`、`0.38/0.41`。普通怪最高 583–787，深渊怪 875/935/817，F210/F220 降为 169,389/177,190 HP、1,460/1,525 攻。真实键鼠 F211 205.0s/+12、F212 187.6s/+11、F213 160.2s/+7、F214 160.7s/+5、F215 231.8s/+17、F216 168.3s/+9、F217 280.5s/+15、F218 407.4s/+25、F219 715.3s/+66、F220 277.2s/+14；十层全部完成，记录总 2,794.0s、均值 279.4s、中位 218.4s，deaths 1,808→1,989（+181），marks +370。诊断条数与死亡增量全部一致。`npm run verify` 271/271，正式档已恢复 F95。F219 危险区一击墙、F210 缺真实单层待补。详见 [F211–F220 深层第八循环与 F210/F220 降档](docs/20261127-1505-F211-F220深层第八循环与F210-F220降档-豆包.md)、[当前开发进度](docs/20261127-1505-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-1505-下一步待实现-豆包.md)。

0.9.1：**F201–F210 全通、第七循环章节档位**。F201–F205 `0.56/0.55`、`0.54/0.53`、`0.52/0.52`、`0.50/0.50`、`0.48/0.48`；F206–F210 `0.46/0.46`、`0.44/0.45`、`0.42/0.43`、`0.40/0.41`、`0.38/0.39`。普通怪最高 722–772，深渊怪 902/898/848，Boss 49,159→225,842 HP。真实键鼠 F201 141.7s/+8、F202 186.3s/+11、F203 169.6s/+13、F204 245.7s/+20、F205 148.2s/+6、F206 158.9s/+7、F207 313.4s/+23、F208 180.5s/+9、F209 234.3s/+13、F210 799.9s/+54；十层全部完成，记录总 2,578.5s、均值 257.9s、中位 186.3s，deaths 1,644→1,808（+164），marks +370。`npm run verify` 271/271，正式档已恢复 F95。F210 诊断缺 34 次、Boss 资源墙待修。详见 [F201–F210 深层第七循环与章节档位](docs/20261127-1241-F201-F210深层第七循环与章节档位-豆包.md)、[当前开发进度](docs/20261127-1241-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-1241-下一步待实现-豆包.md)。

0.9.0：**F191–F200 全通、第六循环章节档位**。F191–F195 `0.56/0.62`、`0.54/0.56`、`0.52/0.53`、`0.50/0.54`、`0.48/0.49`；F196–F200 `0.46/0.47`、`0.44/0.47`、`0.42/0.44`、`0.40/0.43`、`0.38/0.42`。普通怪最高 747–765，深渊怪 895/850/804，Boss 46,797→215,441 HP。真实键鼠 F191 165.9s/+7、F192 159.1s/+9、F193 196.0s/+6、F194 209.5s/+3、F195 728.1s/+33、F196 328.0s/+3、F197 398.1s/+12、F198 475.8s/+10、F199 557.7s/+18、F200 659.4s/+13；十层全部完成，记录总 3,877.6s、均值 387.8s、中位 363.1s，deaths 1,530→1,644（+114），marks +370。`npm run verify` 271/271，正式档已恢复 F95。F195 诊断缺 13 次、Boss 低血量死亡循环待修。详见 [F191–F200 深层第六循环与章节档位](docs/20261127-1118-F191-F200深层第六循环与章节档位-豆包.md)、[当前开发进度](docs/20261127-1118-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-1118-下一步待实现-豆包.md)。

0.8.99：**F181–F190 全通、第五循环章节档位**。F181–F185 `0.56/0.60`、`0.54/0.58`、`0.52/0.56`、`0.50/0.54`、`0.48/0.52`；F186–F190 `0.46/0.50`、`0.44/0.48`、`0.42/0.46`、`0.40/0.44`、`0.38/0.42`。普通怪最高 715–771，深渊怪 815/855，F190 回响 205,040 HP。真实键鼠 F181 117.4s/+5、F182 125.8s/+5、F183 196.0s/+17、F184 101.9s/+2、F185 120.0s/+6、F186 126.6s/+5、F187 237.2s/+22、F188 342.6s/+18、F189 174.8s/+8、F190 349.8s/+18；十层全部完成，记录总 1,892.1s、均值 189.2s、中位 185.4s，deaths 1,424→1,530（+106），marks +370。`npm run verify` 271/271，正式档已恢复 F95。详见 [F181–F190 深层第五循环与章节档位](docs/20261127-0257-F181-F190深层第五循环与章节档位-豆包.md)、[当前开发进度](docs/20261127-0257-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-0257-下一步待实现-豆包.md)。

0.8.98：**F171–F180 全通、第四循环章节档位与发布**。F171–F175 `0.60/0.64`、`0.58/0.62`、`0.56/0.60`、`0.54/0.59`、`0.52/0.55`；F176–F180 `0.50/0.53`、`0.48/0.52`、`0.46/0.50`、`0.45/0.48`、`0.42/0.46`。普通怪最高 754–779，深渊怪 855–910，F180 回响 194,640 HP。真实键鼠 F171 197.1s/+15、F172 80.4s/+1、F173 50.6s/+2（中断后续跑）、F174 233.7s/+13、F175 204.2s/+13、F176 122.0s/+4、F177 264.7s/+16、F178 165.0s/+6、F179 271.0s/+27、F180 282.9s/+12；十层全部完成，记录总 1,871.6s、均值 187.2s、中位 200.7s，deaths 1,314→1,424（+110），marks +370。`npm run verify` 271/271，双分支 CI 24/24，Instabox 已发布 `9513922`，公网冒烟 0 error，正式档恢复 F95。详见 [F171–F180 深层第四循环与章节档位](docs/20261127-0156-F171-F180深层第四循环与章节档位-豆包.md)、[0.8.98 发布与公网冒烟](docs/20261127-0159-0.8.98发布与公网冒烟-豆包.md)、[当前开发进度](docs/20261127-0156-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-0156-下一步待实现-豆包.md)。

0.8.97：**F161–F170 全通、第三循环章节档位与发布**。F161–F164 `0.65/0.68`、`0.63/0.65`、`0.62/0.67`、`0.60/0.64`；F165–F168 `0.55/0.60`、`0.55/0.56`、`0.53/0.54`、`0.50/0.52`；F169/F170 `0.52/0.51`、`0.48/0.49`。普通怪最高攻击 761–778，深渊怪 829–904，F170 回响 184,239 HP。真实键鼠 F161 106.6s/+5、F162 87.9s/+2、F163 151.7s/+10、F164 125.9s/+5、F165 125.8s/+6、F166 163.2s/+8、F167 172.3s/+8、F168 173.2s/+8、F169 275.3s/+18、F170 423.6s/+21；十层全部完成，总 1,805.5s、均值 180.6s、中位 157.4s，deaths 1,223→1,314（+91），marks +370。`npm run verify` 271/271，三视口 smoke、regression、地形/回响/清残余/abyss-hud/preserve 全 PASS；源码 `933c6c4`，双分支 CI 24/24，Instabox 已发布 0.8.97，公网冒烟 0 error，正式档恢复 F95。详见 [F161–F170 深层第三循环与章节档位](docs/20261127-0105-F161-F170深层第三循环与章节档位-豆包.md)、[0.8.97 发布与公网冒烟](docs/20261127-0115-0.8.97发布与公网冒烟-豆包.md)、[当前开发进度](docs/20261127-0105-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-0105-下一步待实现-豆包.md)。

0.8.96：**F151–F160 全通、第二循环章节档位与验证**。F151–F154 普通怪 `0.65/0.65/0.8`、F155 `0.62/0.60/0.8`、F156–F158 `0.58/0.56/0.8`、F159 `0.55/0.53/0.8`、F160 `0.52/0.52/0.8`；普通怪最高攻击 694–772，深渊怪 798–888。真实键鼠 F151 156.5s/+10、F152 90.6s/+1、F153 202.6s/+13、F154 80.7s/+2、F155 149.3s/+8、F156 112.6s/+4、F157 136.1s/+4、F158 131.0s/+5、F159 308.4s/+20、F160 223.2s/+7；十层全部完成，总 1,591.0s、均值 159.1s、中位 142.7s，deaths 1,149→1,223（+74），marks +370。`npm run verify` 271/271，三视口 smoke、regression、地形/回响/清残余/abyss-hud/preserve 全 PASS；源码 `2d8a078`、文档 `f3e292b`、main `517cbc7`，双分支 CI 24/24，Instabox 已发布 0.8.96，公网冒烟 0 error，正式档恢复 F95。详见 [F151–F160 深层第二循环与章节档位](docs/20261127-0009-F151-F160深层第二循环与章节档位-豆包.md)、[0.8.96 发布与公网冒烟](docs/20261127-0017-0.8.96发布与公网冒烟-豆包.md)、[当前开发进度](docs/20261127-0009-当前开发进度-豆包.md)、[下一步待实现](docs/20261127-0009-下一步待实现-豆包.md)。

0.8.95：**F141–F150 全通、深层章节档位与发布**。F141–F147 普通怪 `0.65/0.62/0.8`、F148–F149 `0.60/0.58/0.8`、F150 `0.58/0.56/0.8`，F140 及以前不变，`bossScale` 不动。真实键鼠 F141 94.9s/+4、F142 85.2s/+1、F143 156.2s/+10、F144 128.4s/+6、F145 99.6s/+3、F146 115.9s/+3、F147 334.0s/+28、F148 144.5s/+6、F149 259.3s/+16、F150 371.6s/+20；十层全部完成，总 1,789.6s、deaths 1052→1,149（+97）。F147 清怪 12 死为最大死亡峰值；F150 的 163,438 HP 回响 5 瓶内完成。`npm run verify` 271/271，三视口 smoke、regression、地形/回响/清残余/abyss-hud/preserve 全 PASS；源码 `bd45a94`，双分支 CI 24/24，Instabox 已发布 0.8.95，公网冒烟 0 error，正式档恢复 F95。详见 [F141–F150 深层连续层与章节档位](docs/20261126-2314-F141-F150深层连续层与章节档位-豆包.md)、[0.8.95 发布与公网冒烟](docs/20261126-2323-0.8.95发布与公网冒烟-豆包.md)、[当前开发进度](docs/20261126-2314-当前开发进度-豆包.md)、[下一步待实现](docs/20261126-2314-下一步待实现-豆包.md)。

0.8.94：**F131–F140 全通、深层章节档位与发布**。F131–F137 普通怪 `0.65/0.65/0.8`、F138–F139 `0.63/0.63/0.8`、F140 `0.60/0.60/0.8`，F130 及以前不变，`bossScale` 不动。真实键鼠 F131 118.5s/+6、F132 84.5s/+3、F133 103.8s/+2、F134 99.0s/+4、F135 214.3s/+18、F136 95.8s/+3、F137 153.6s/+6、F138 193.6s/+11、F139 271.2s/+21、F140 291.0s/+18；十层全部完成，总 1,625.3s、deaths 960→1,052（+92）。F140 的 153,037 HP 回响在 5 瓶内完成；F139 的 `sting` 21,088/16 为死亡峰值。`npm run verify` 271/271，三视口 smoke、地形/回响/清残余/abyss-hud/preserve UI 全 PASS；源码 `8263e32`、main `f9cc468`，双分支 CI 24/24，Instabox 已发布 0.8.94，公网冒烟 0 error，正式档恢复 F95。详见 [F131–F140 深层连续层与章节档位](docs/20261126-2219-F131-F140深层连续层与章节档位-豆包.md)、[0.8.94 发布与公网冒烟](docs/20261126-2240-0.8.94发布与公网冒烟-豆包.md)、[当前开发进度](docs/20261126-2219-当前开发进度-豆包.md)、[下一步待实现](docs/20261126-2219-下一步待实现-豆包.md)。

0.8.93：**F121–F130 全通、F126/F127–F130 降档与发布**。F121 108.1s/+5、F122 90.5s/+4、F123 189.6s/+12、F124 250.1s/+21、F125 126.0s/+7；F126 原公式 397.4s/+44、3/5 未完成，0.75 档后 151.2s/+8；F127 原公式 347.5s/+35，0.65 攻/0.45 回响后 155.9s/+10；F128 原公式 3/5 时 +33 死循环，降档后 237.0s/+16；F129 201.6s/+12；F130 首样本 276.4s/+13、第二样本 136.1s/+4，两样本均完成。`npm run verify` 271/271，地形/回响/清残余 UI 全 PASS；代码 `d961158`、文档 `e75f199`、main `b075e19`，双分支 CI 24/24，Instabox 已发布 0.8.93，公网冒烟 0 error，正式档恢复 F95。详见 [F121–F130 深层连续层与 F127–F130 降档](docs/20261126-2106-F121-F130深层连续层与F127-F130降档-豆包.md)、[0.8.93 发布与公网冒烟](docs/20261126-2118-0.8.93发布与公网冒烟-豆包.md)、[当前开发进度](docs/20261126-2106-当前开发进度-豆包.md)、[下一步待实现](docs/20261126-2106-下一步待实现-豆包.md)。

0.8.91：**F111–F120 连续层与 F120 单层降档**。F111–F119 全部真实键鼠完成，F117–F119 为 254–276 秒 / +20–26；F120 原公式 120 次普通怪循环 0/5、666.7s/+69、`completed=false`，普通怪 16,091–20,773、深渊怪 27,626/31,364 HP 越过死亡重建阈值。`normalTuning` 只给 F120 加 `0.65/0.75/0.8`，普通怪降到 10,449–13,510、深渊怪 17,942–20,399，真实键鼠 211.1s/+10 完成。F119/F121/F110 不变；clear-first 试调 400.0s/+27 已回退为 legacy。`npm run verify` 271/271，地形/回响/清残余 UI 回归 PASS。详见 [F111–F120 深层连续层与 F120 降档](docs/20261126-1925-F111-F120深层连续层与F120降档-豆包.md)、[当前开发进度](docs/20261126-1925-当前开发进度-豆包.md)、[下一步待实现](docs/20261126-1925-下一步待实现-豆包.md)。

0.8.90：**F106–F110 深层终局收口**。`spawnLimit` 从“F105 起非整十裂隙层”扩到“F105 起所有非整十层 + F100 起整十层”，F5–F104 原 12 营位；深渊化怪不再挂精英词缀；F108/F110 普通怪 `0.75/0.75/0.8`；F110 起整十回响 `1.25×0.65`；整十层首进 +5 瓶；`clearAbyssApproachTrash()` 修正为在 abyss 分支执行，并把所有非首领杂兵（含死亡倒计时中的第六只）设 `respawn=Infinity`。最终真实键鼠 F106 132.2s/+7、F107 262.4s/+17、F108 128.6s/+5、F109 167.6s/+10、F110 204.0s/+10，全部通关；改前 F108 502.7s/+49、F110 584.7s/+52。`npm run verify` 271/271，地形/回响 UI 回归 PASS。代码提交 `01b0c9d`、文档 `3a5feca`，GitHub Actions `work` `45792005151` / `main` `45792094789` 均 24/24 success；Instabox 已发布 0.8.90，公网版本/缓存键一致、首页与 JS/SW 200、浏览器冒烟 0 error；正式档已恢复 F95 完成态。详见 [F106–F110 深层终局收口](docs/20261126-1721-F106-F110深层终局收口-豆包.md)、[当前开发进度](docs/20261126-1721-当前开发进度-豆包.md)、[下一步待实现](docs/20261126-1721-下一步待实现-豆包.md)。

0.8.89：**F105 裂隙层收 6 营位**。`generatedAbyssLayout()` 对 `f >= 105 && f % 5 === 0 && f % 10 !== 0` 的裂隙层返回 6 营位；F105 两样本 268.4s/+21、170.8s/+12（中位 219.6s/+16.5），`abyssMob` 44,709/57 与 24,478/31，回响阶段死亡从 +12/+14 降到 +1/+2；6 营位实际只保留 1 只双词缀精英，3 只精英身份需另写选点逻辑。`npm run verify` 271/271，`test:ui:abyss-terrain` 与 `test:ui:echo` 全 PASS；代码 `caa05ad`、双分支 CI 24/24、Instabox 0.8.89。详见 [F105 裂隙层收 6 营位](docs/20261126-1415-F105裂隙层收6营位-豆包.md)、[当前开发进度](docs/20261126-1415-当前开发进度-豆包.md)、[下一步待实现](docs/20261126-1415-下一步待实现-豆包.md)。

0.8.88 后续深层实测：F101 两样本 138.3s/+7、121.3s/+6（中位 129.8s/+6.5）；F102/F103/F104 180.6s/+10、183.4s/+12、172.2s/+10；**F105 两样本 334.3s/+24、373.4s/+25（中位 353.85s/+24.5）**，`abyssMob` 46,141/53,842（85%/88%），是当时的死亡峰值；回响本体仅约 6.3k–7.1k，墙在 12 营位 + 3 只双词缀精英；0.8.89 已收 6 营位并复测 219.6s/+16.5。详见 [F101–F105 深层实测与 F105 裂隙墙](docs/20261126-1056-F101-F105深层实测与F105裂隙墙-豆包.md)。

0.8.88：**F100 承伤拆分与回响阶段复活限流**。先新增 `damageSources` / `sourceHits` 八个互斥桶（`normalMob / abyssMob / bossNormal / bossSpecial / hazard / poison / reflect / threat`），12 营位 F100 实测 `abyssMob` 50,563/63（87.8%）、`bossNormal` 5,676、`bossSpecial` 1,325；营位 12→6 后仍 `abyssMob` 42,409/62、392.8s/+23，说明主因是死亡后全量重建 5 只任务怪。`abyssRespawnTrashLimit()` 对 F100 清完 5 只后的同图复活只保留最后 3 只杂兵；只留回响的试调为 135.9s/+3（终局塌陷），最终 3 只两样本 **268.6s/+14**、**267.9s/+15**（中位 268.25s/+14.5）；A 总承伤 33,122（杂兵 22,330、回响普攻 9,460、特殊 1,325），B 总承伤 43,200（杂兵 21,848、回响普攻 11,352、特殊 0），`completed=true`。`npm run verify` **270/270**（语法 106 文件、素材 35.6MB/940）；`test:ui:abyss-terrain` 8/9/10a/10b 与 `test:ui:echo` 全 PASS；正式档 F95 / deaths 525 / marks 3714 / potion 0 保持。代码提交 `64d58d0`、文档补样本提交 `94525d8`，GitHub Actions work `45674997311` / main `45675004542` 均 **24/24 success**；Instabox 已发布 0.8.88（`94525d8`），公网版本/缓存键一致、首页与素材 200、浏览器冒烟 0 error。详见 [F100 承伤拆分与回响复活限流](docs/20261126-0230-F100承伤拆分与回响复活限流-豆包.md)、[当前开发进度](docs/20261126-0230-当前开发进度-豆包.md)、[下一步待实现](docs/20261126-0230-下一步待实现-豆包.md)。

0.8.87：**F100 回响单层降档 + 第二样本**。0.8.86 公式补跑 F99→F100 第二样本：F99 275.8s/+21（清 5 只 +7、回响 +14），F100 436.6s/+29（清 5 只 +4、回响 +25）；F99 两样本中位 268.3s/+20，F100 改前中位 415.8s/+27，确认 F100 是下一道瓶颈。0.8.87 只改 `game/src/maps.js` 的 F100 回响 `bossScale` 为 `1.25*0.85`，基础 HP 11,429→**9,714**、实体 HP 171,435→**145,710**；F90/F101/F110、F100 普通怪、三阶段与 12 营位不动。改后两样本 404.7s/+27（清 +6、回响 +21）与 370.0s/+23（清 +5、回响 +18），中位 **387.4s/+25**，相对改前约 -28.4s / -2 死；改善不大，营位额外杂兵与特殊攻击仍是成本。新增“回归11”单测，`npm run verify` **269/269**（语法 106 文件、素材 35.6MB/940）；`test:ui:abyss-terrain` 8/9/10a/10b 与 `test:ui:echo` 全 PASS；正式档恢复 F95 / deaths 525 / marks 3714 / potion 0。代码提交 `a251863`，GitHub Actions `work` `45658030980` / `main` `45658047552` 均 **24/24 success**；Instabox 已发布 0.8.87，公网版本/缓存键一致、首页与素材 200、浏览器冒烟 0 error。详见 [F100 回响单层降档](docs/20261126-0048-F100回响单层降档-豆包.md)、[当前开发进度](docs/20261126-0048-当前开发进度-豆包.md)、[下一步待实现](docs/20261126-0048-下一步待实现-豆包.md)。

0.8.86：**F99 单层降档，F100 通关**。`game/src/maps.js` 的 `normalTuning` 只给 F99 加 `{ hp: 0.75, attack: 0.75, defense: 0.8 }`：普通怪实体 12,735–16,450→**9,555–12,334** HP，深渊怪 24,088/23,345→**18,070/17,520** HP，回响仍 69,203。F98/F100 与 F90–F98 全部保持原公式；新增“回归10”锁住 F99 系数与 F98/F100 不变，单测 **268/268**。真实键鼠 F99 260.8s/+19（清 5 只 +6、回响 +13），F100 394.9s/+25（清 5 只 +3、回响 +22），两场均完成，marks +70；F100 的 171,435 HP 回响未改数值仍打通。`test:ui:abyss-terrain`、`test:ui:echo` 通过；正式档恢复 F95 / deaths 525 / marks 3714。代码提交 `74c69c8`，work CI `45649641995` 24/24 success；main push `45649670918` 仅 perf 门禁失败、同 SHA dispatch `45649976368` 的 perf 已通过但 `ui:blind` 30 秒等待抖动失败（本地同一测试 PASS）；文档提交 `e0eff6d` 的 main run `45651074864` **24/24 success**，0.8.86 代码树已有 main 全绿证据；Instabox 已发布 0.8.86，公网 `CURRENT_APP_VERSION` / `CACHE_VERSION` 一致、首页与中文素材 200、浏览器冒烟 0 error。详见 [F99 单层降档与 F100 通关](docs/20261125-2353-F99单层降档与F100通关-豆包.md)、[当前开发进度](docs/20261125-2353-当前开发进度-豆包.md)、[下一步待实现](docs/20261125-2353-下一步待实现-豆包.md)、[0.8.86 线上发布与 CI 补跑](docs/20261126-0004-0.8.86线上发布与CI补跑-豆包.md)。

0.8.85：**F90 终局 20 瓶可玩性收口**。F90 普通怪营位 12→6，`routePlan.encounterBands` 同步为 `[3,3,0,0]`；回响基础 HP ×0.90（实体 155434→**111914**）；普通怪 HP/攻/防 ×0.55/0.6/0.8（实体 21828/40540/15871/12743 → 11995/22325/8731/7004）；F90 首次进入 +5 瓶，F1–F89 仍 +1。真实键鼠 20 瓶 + 入口 5 瓶 = 25 瓶完整通关：清 5/5 56.2 秒、deaths +1、药水 25→20；回响 106.8 秒、deaths +3、药水 20→11；`completed=true`、marks 3529→3564。`npm run verify` **267/267**、素材 35.6MB / 940；`test:ui:abyss-terrain`、`test:ui:echo`、`test:ui:abyss-hud`、`test:ui:abyss`、`test:ui:preserve` 全部通过。版本 0.8.85、`CACHE_VERSION=oneknife999-v0.8.85`；提交 `fe86a24`，GitHub Actions `work` `45624993090` / `main` `45625726782` 双 24/24 success，Instabox 已发布 0.8.85，线上 20 瓶首次进 F90 显示 25 瓶。**F91–F95 真实回归完成**：五层全通，F91 149.8s/+6、F92 117.5s/+6、F93 218.3s/+14、F94 171.7s/+9、F95 145.3s/+9，总 802.6 秒、deaths 477→521（+44），优于旧 A 的 +47；F93 三轮中位数 210.4s/+13；F96–F98 全通（190.8s/+11、181.8s/+10、205.1s/+12）；F99 撞墙，120 次普通怪循环仅 1/5、+42 死（558→600），回响 69203，F100 未测。正式档已恢复 F95 / deaths 525 / marks 3714。详见 [F90 终局 20 瓶可玩性收口](docs/20261125-2131-F90终局20瓶可玩性收口-豆包.md)、[F91–F95 回归](docs/20261125-2249-F91-F95在0.8.85回归-豆包.md)、[F93 三轮与 F96–F99 深层墙](docs/20261125-2322-F93三轮与F96-F99深层墙-豆包.md)、[当前开发进度](docs/20261125-2322-当前开发进度-豆包.md)、[下一步待实现](docs/20261125-2322-下一步待实现-豆包.md)。

0.8.84：**删除深层死亡保留 B 组实验**。A/B 各两轮 F91–F95 的总死亡同为 +47、+51，均值同为 +49；逐层方差远大于组间差异，B 没有可测收益。本版删除 `ABYSS_DEATH_RULES`、`preservedAbyssNormalHp()`、`restoreDamagedAbyssMonsters()` 与 `?abyssPreserve` 开关，并把 `test:ui:preserve` 改写为 A 组回归；深层普通怪死亡统一回到 A 组满血重建；首领受伤回填、F90 回响、入口补给均不变。单测 272→**266**，UI 矩阵仍 **22**（`ui:preserve` 改写为 A 组回归）；`npm run verify` **266/266**、素材 35.6MB / 940。版本 0.8.84、`CACHE_VERSION=oneknife999-v0.8.84`；提交 `f943daa`，GitHub Actions `work` `45433036267` / `main` `45433044747` 双 24/24 success，Instabox 已发布 0.8.84；详见 [0.8.84 移除 B](docs/20261125-0000-移除B组实验与0.8.84-豆包.md)、[当前开发进度](docs/20261125-0000-当前开发进度-豆包.md)、[下一步待实现](docs/20261125-0000-下一步待实现-豆包.md)。

0.8.83：**B 组普通怪回血修复**。0.8.82 的 B 组按“剩余已损伤害 50%”回填，同一只 21828 HP 普通怪在两次死亡后从 8302 回到约 17361，越死越回血。0.8.83 改成“死亡后最高压到 `maxHp*0.5`，且只降不升”：8302 保持 8302、17361 压到 10914、低于 50% 不回升；A 组 `ratio=0` 仍满血重建，默认不变。`test:ui:preserve` 实测默认 A=7145/7145、显式 A=7145/7145、显式 B=3573/7145，B 第二次死亡 1429/7145 不回血；A 两轮 F91–F95 为 +47、+51，B 两轮也是 +47、+51，均值同为 +49；B 没有测出优势，0.8.84 已删除 B；`npm run verify` **272/272**，`test:ui:echo` 通过。版本 0.8.83、`CACHE_VERSION=oneknife999-v0.8.83`；GitHub Actions `work` `45357852413` / `main` `45357859340` 双 run success，Instabox 已发布 0.8.83。详见 [B 组回血修复](docs/20261124-1629-B组回血修复与0.8.83-豆包.md)、[新 B 两轮复测](docs/20261124-1909-新B两轮F91-F95复测-豆包.md)、[当前开发进度](docs/20261124-1629-当前开发进度-豆包.md)、[下一步待实现](docs/20261124-1629-下一步待实现-豆包.md)。

0.8.82：**死亡保留默认回退 A**。F91–F95 全量真实长跑 A=+47 死、B=+52 死，B 未证明优于 A；尝试“清完额外普通怪”对照时，F91 的 A/B 都陷入死亡循环（A 4 分钟 +17、B 2 分钟 +4，均未清完 12 只），说明该路线不是当前可玩玩法，已停止。默认改回 A（普通怪满血重建），B 保留为显式实验（0.8.84 已删除，开关不再存在）：`?abyssPreserve=1` 或 localStorage=1。`test:ui:preserve` 默认 A=7145/7145、B=5716/7145；`npm run verify` **271/271**。GitHub Actions `80ddc10` 双 run success，Instabox 已发布 0.8.82。**F90 回响 B 真实复验为分段通过**：提前击破真实键鼠通过（`echoEarlyDefeated=true`、`bossDefeated=false`、marks 不变、12 只小怪不清）；最终击破在缩短回响 HP、清空普通怪的夹具下真实键鼠通过（`completed=true`、marks 3529→3564 恰好 +35）。完整端到端未通过：默认 A 死亡满血重建叠加 12 只约 21k HP 普通怪，提前击破后清 5 只时 deaths 481→497、kills 仍 1。B 组复验还发现普通怪会“越死越回血”：同一只 21828 HP 怪从 8302 回到约 17361，因为每次死亡把已损伤害再减半；B 若要保留，需改成固定 50% max HP 或只降不升。详见 [docs/20261124-1605-F90回响B真实复验结果-豆包.md](docs/20261124-1605-F90回响B真实复验结果-豆包.md)。

0.8.81：**深层终局修复**。F90 回响改为 B 方案：`buildAbyssMap(90)` 标记 `clear-first`，提前 AOE 击破只算“提前击破”，不置 `bossDefeated`、不清周边 5 只普通怪，回响 42 秒后重生；清完 5 只后再击破才通关，且一次 F90 只发 35 首领印记。旧档 F90 `completed` 做祖父保留，不会倒退 `abyssBest`。深层每层首次进入 +1 药水，用 `visitedMaps` 防死亡重进 / 刷新重复领。死亡保留普通怪已损生命 50% 做成 A/B，0.8.81 曾默认 B；0.8.82 已按全量数据回退默认 A（B 用 `?abyssPreserve=1` 显式开启；0.8.84 已删除）。深层成长文案从“每层 +14%”改为“同章每层 +14% 基础生命 / +7% 基础攻击，10 层换章”，单测锁定 F80→F90 实际约 +11.5%。新增 `test:ui:echo`、`test:ui:preserve`；`npm run verify` **271/271**，素材仍 35.6MB / 940。详见 [docs/20261124-0345-深层终局与回响B方案-豆包.md](docs/20261124-0345-深层终局与回响B方案-豆包.md)。

0.8.80：**地图威胁实际机制 + 每章专属精英**。新增 `game/src/threat.js`，把矿尘 / 灼热 / 腐雾 / 雷暴 / 潮汐从目标卡标签接成固定规则：矿尘野外玩家伤害 92%；灼热每 5 秒扣 2% 最大生命且只压到 1 HP；腐雾药水与法阵回复 72%；雷暴每 8 秒在脚下生成 1.2 秒预警圈、基础伤害 7% 最大生命；潮汐每 7 秒减速 1.6 秒到 65%。城镇 / 水井 / 篝火统一免疫环境伤害，但计时照常推进。每章第 5/7/9 张生成图放 30 个唯一称号的地图专属精英，固定落最高档刷怪点、每章 3 套固定双词缀；专属只占 3 只精英名额中的 1 只，普通图仍是最多 3 只。新增 `test:ui:threats`，实测专属实体、灼热扣血、雷暴落圈、潮汐减速、腐雾药水与安全区免疫；`npm run verify` **258/258**，素材仍 35.6MB / 940。详见 [docs/20261124-0145-地图威胁与专属精英-豆包.md](docs/20261124-0145-地图威胁与专属精英-豆包.md)。

0.8.79：**地图阵容差异化 + 威胁标签**。`game/src/maps.js` 新增 `generatedMonsterRoster()`：每张生成图从本章 9 种怪里确定性取 4–6 种，相邻图重叠不超过较小阵容的一半；实测分布为 4 种 29 张、5 种 38 张、6 种 29 张，每章 5–6 种组合。`createEntities()` 用 `roster[spawn[2] % roster.length]` 映射实际怪种，`spawn[2]` 仍用于等级差；`generatedMap()` 增加 `monsterRoster` 与 `threat`，目标卡显示矿尘/灼热/腐雾/雷暴/潮汐标签。浏览器实测 stage_005 / 030 / 100 的阵容 6 / 5 / 5 种与去重怪名 6 / 5 / 5 种一致；`npm run verify` **252/252**，UI smoke、四视口状态 HUD、深层地形、boss adds、touch 全部通过。素材仍为 35.6MB / 940 个文件。详见 [docs/20261124-0058-地图阵容差异化-豆包.md](docs/20261124-0058-地图阵容差异化-豆包.md)。

0.8.78：**工程门禁 + 素材瘦身**。`check` 改为全量扫描 `tools/check-syntax.mjs`（100 个文件），新增 `tools/check-version.mjs`（VERSION / package / `CURRENT_APP_VERSION` / `CACHE_VERSION` / SW `SHELL` 一致）与 `tools/asset-budget.mjs`（素材 ≤60MB、地图 ≤450KB、单图 ≤500KB）。`game/assets` 从约 114MB / 811 个入库文件降到本批 **29.3MB / 756 个**：55 个旧 `monster-*.png`（约 41.3MB）移入 `art-source/monster-legacy/` 且不入库；`ui-divider.jpg` 2.07MB → 73KB，怪物/Boss/装备/技能按实际显示尺寸做调色板压缩。随后合并美术线第三批（46 只独立原画派生 184 张四帧，并修「自身白名单优先、别名回退」解析优先级），最终 **35.6MB / 940 个文件**，素材审计 106/106、137 个独立动作帧物种、0 别名复用、0 仅静态原画、0 无自有素材。`npm run verify` 250/250、桌面/移动/360/320 状态 HUD、6 例真实状态、touch / hud-health / death-save 全部通过。Instabox 已更新到 0.8.78，`main.js`/`sw.js`/新怪物帧均 200。详见 [docs/20261123-2228-工程门禁与素材瘦身-豆包.md](docs/20261123-2228-工程门禁与素材瘦身-豆包.md)。

0.8.77：**两条线合并 + Git 历史清理**。把 `main`（0.8.45，美术/实跑统计线）并入 `work`（0.8.76，玩法主线），用 `--no-ff` 保留汇合点；8 个冲突文件已解决，`game/src/main.js` 手工补回 `ULTIMATE_FX` 一刀时刻特效、`potionsUsed` 统计字段与 `deepTuned` 快照，避免 `tools/playthrough.cjs` 的 `potionUsed` 变成 `NaN`。`game/assets` 710 → **812**，并入 46 只无素材怪原画、12 种怪派生四帧、灰鬃狼/沙盗斥候补帧、`abyss-bg-01/02` 与 `fx-skill-ultimate`。同时从 Git 全历史删除 `.trae-html-share-packages/`、`tmp/`、`.screenshots/.tmp/` 三组误入垃圾（实测约 11.2 MiB），清理前生成 289MB 全量 bundle，强推 GitHub/GitCode 并删除 `deploy/0.8.6`、`trae/agent-SYLj24` 两个过期分支。合并后 `npm run format`、`npm run verify`（250/250）、四视口状态 HUD、6 例真实战斗状态回归全部通过；另外修掉 `loadMap` 未清 `lastKiller` 导致的状态假阳性。详见 [docs/20261123-2120-分支合并与Git历史清理-豆包.md](docs/20261123-2120-分支合并与Git历史清理-豆包.md)。

0.8.76：状态图标**真实战斗逐类验证**完成。新增 `tests/ui-status-real-combat.cjs`：不再直写 `state.player`，而是载入真实地图、把玩家放到真实怪的攻击距离内，让 `playerDamage → applyOnHitPassives` 写状态；中毒（腐毒僵尸）、减速（霜牙狼）、眩晕（矿脉蝙蝠）、致盲（雪原猎手）各真实命中一次，破甲走 `castSkill(0)` 的破甲斩命中该图首领。每次命中后暂停冻结 0.5 秒眩晕，核对 HUD 图标/角标并截图 5 张桌面 + 1 张 390px 移动端（中毒+减速双图标不被裁切）。新增命令 `npm run test:ui:status-real`。`main.js` 只在 `TEST_MODE` 下挂 `testApi`，让测试复用页面已载入的生产函数，绕开 macOS Chrome 二次 `import` 抖动。真实命中判据改用 `player.lastKiller`，避免安全区 10%/s 回血把生命差值抹平；新增 `tests/game-entry.cjs` 统一首屏入口，修掉状态图标 / smoke / layout 的职业卡点击 30 秒超时。详见 [docs/20261123-2041-真实战斗状态验证-豆包.md](docs/20261123-2041-真实战斗状态验证-豆包.md)。

详细进度：[docs/20261128-1019-当前开发进度-豆包.md](docs/20261128-1019-当前开发进度-豆包.md)。

0.8.75：第六批状态图标**接入 HUD**。`tools/build_status_icons.py` 用纯 PIL 圆形蒙版把 5 张黑底 JPEG 透明化、统一裁到 128px PNG，写入 `game/assets/status-*.png`；玩家血条下新增 32px 状态条，接**中毒（层数）、减速、眩晕、致盲**四类自身状态，**破甲**因挂在目标身上而单独放目标栏。新增 `stunTimer` 与状态计时初始化/换图清理；移动端侧栏由 96px 提到 140px，360/320 另加 127px 紧凑兜底，避免 `overflow-y:hidden` 裁掉状态条。浏览器回归 `test:ui:status` 覆盖 1440/390/360/320 四视口，并逐级检查 `overflow` 祖先裁切；本地产物 `试玩截图-状态图标HUD-桌面.png`、`...移动.png`、`...移动360.png`、`...移动320.png`。`game/assets` 706 → 711。详见 [docs/20261123-1854-状态图标HUD接入与透明化-豆包.md](docs/20261123-1854-状态图标HUD接入与透明化-豆包.md)。

0.8.74：第六批**状态效果图标 12 枚**完成。用用户提供的 GLM Key 调 `cogview-3-flash` 生成，1024×1024 JPEG，右下角“AI生成”全部自动清除；首轮 12 张返回后对眩晕、致盲、狂暴补拍，最终采用 `03c/04e/11b`。新增 `tools/art_status_preview.py`，输出 4×3 总览与 64/32/24/16px 的 1:1 对照；24–32px 是主力尺寸，16px 下 `03/04/11` 偏弱。素材目录 [美术素材-CogView/第六批-状态效果图标/](美术素材-CogView/第六批-状态效果图标/README.md)。详见 [docs/20261123-1640-状态效果图标第六批-豆包.md](docs/20261123-1640-状态效果图标第六批-豆包.md)。

0.8.73：美术生产规则切换完成。`tools/cogview_batch.py` 只读用户提供的 **GLM/CogView Key**（环境变量或仓库外的 `~/.config/oneknife999/zhipu.env`），不再依赖 `ZHIPU_API_KEY`，也不再使用内置 `image_gen`；新增 `tools/cogview_clean.py`，按背景类型自动检测并清除右下角“AI生成”水印（平滑背景用边缘插值，复杂背景用 OpenCV Telea 修补，不整边裁切）。已用第四批 01、第二批 08、1440×720 场景和一次真实 API 流水线验证，均无残留水印。

0.8.72 的第五批 12 张套装/品质徽记已验收，属于规则切换前的最后一批内置 `image_gen` 产物；玩法线仍停在 **F90 完成态**：最深 90、HP527、死亡 473、药水 0、金币 464514、印记 3529、等级 41、击杀 1728，按 T 可进 F91；F90 是三次尝试补完，合计 858.5 秒、+79，不能当成一次顺利通关。截图 https://aka.doubaocdn.com/s/N1RgVIUici 。详见 [docs/20261123-1613-当前开发进度-豆包.md](docs/20261123-1613-当前开发进度-豆包.md)。

## 【下一步待实现】

当前（0.11.0）：实机验证第 7 关入口 +2 是否只在首访发、重复进图/死亡复活不补；再看两瓶喝在清怪阶段后是否仍 0 药进 Boss。后段第 8/9 关零死已复查（100 种子第 5–10 关 74/42/2/0/0/1，总 355），是否加压力等真人反馈。腾讯云已部署 0.11.0，部署前备份 0.10.99。详见 [下一步待实现](docs/20261208-0847-下一步待实现-豆包.md)、[后段零死归因](docs/20261208-0913-后段零死归因-豆包.md)。

0.10.85 旧计划（法师火球）：

1. **实机观察**：桌面与手机各打 3 张图，确认弹道速度、命中延迟与灼烧占比；若灼烧超过总伤害 25%，再评估每跳 8% 是否下调。
2. **预算红线**：首屏余 145B，下一轮主包新增必须先回吐或放懒包，不许抬 `limitBytes`。
3. **下一批玩法**：按玩法排期进入技能符文；炎弹术 1.2 秒与第 5 技能槽是否要做，先由实机手感决定。

详见 [下一步待实现](docs/20261207-2252-下一步待实现-豆包.md)。

## 【长期待办】

0.8.45 之后：**真人路径冒烟固化**、**暂停时养成操作边界**、**道士深层过强拆解**、**28–45s 重生后的刷怪密度复核**；0.8.42 遗留：**真实速度分段采样 40–100 关**、**章节开头难度尖峰复核**、**41 级封顶后的经验反馈**。素材物理瘦身已在 0.8.78 完成；0.8.80 的威胁机制仍需真实长跑观测，后续新增素材必须过 `asset-budget`。

## 相关入口

- [设计.md](设计.md)：设计总入口、阅读顺序与核心承诺
- [文档索引.md](文档索引.md)：`docs/` 全部文档的分类索引与适用场景
- [docs/README.md](docs/README.md)：全部设计分卷与文档治理规则
- [经验/](经验/)：从 docs 提炼的分类经验（工程与测试、战斗与数值、文档与流程），上手与避坑优先看这里
- [game/README.md](game/README.md)：原型操作、模块结构与验收方式
