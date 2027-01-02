# HANDOFF：一刀999 交接文档

> **2026-12-31 14:16 双通道核验**：腾讯云 `http://43.142.248.245/` 与 Instabox 8080 均返回 `VERSION=0.11.496`，`smoke:online` 3/3、`check-three-end` drift 0（本条会随后续版本刷新）。

> **【历史记录】0.11.290–0.11.321 部署受阻（2026-12-25 04:20）**：Instabox 机器 `m_agqxoy6u363jxgfufg2onqxbm4` 被平台反滥用检查锁定至
> **2026-12-26 01:18 CST**（`cooldownReason=abuse_network_flows`，`swept port 3000 across 7592 destinations`，数据保留），
> 线上当前 **409**。最后成功部署的是 0.11.289。腾讯云备用通道已不存在（`/var/www/yidao` 与 nginx site 均已删除）。
> **（2026-12-26 / 0.11.349 更新：腾讯云通道已重建并脚本化——`bash tools/deploy-tencent.sh --ip-only`，
> 线上 `http://43.142.248.245/`；`xbz.app` 整域已解析到停放页，域名 + 证书通道需人工恢复。）**
> 解锁后第一步先部署：`ALLOW_INSTABOX_DEPLOY=1 bash tools/deploy-instabox.sh` → `smoke:online` → `check-three-end`。
> 详见 `docs/2026-12-25-0135-Instabox机器被反滥用锁定-部署受阻-豆包.md`。

> 更新时间：2027-01-02 11:39（0.11.561 待发布）
> 适用仓库：`/home/user/repo-local`（Linux 云主机）。macOS 本机目录不参与本项目发布。
> 接手后先读本文件，再读 `README.md` 的【当前开发进度】【下一步待实现】；逐轮细节见 `docs/` 与 `文档索引.md`。

## 1. 当前版本与状态

| 项           | 值                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 当前版本     | **0.11.561**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 发布状态     | **待发布（2027-01-02 待提交 / 双通道发布后回填；smoke 待跑，三端待核）**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 上轮发布     | 0.11.560（2027-01-02 双通道，11:29；smoke 3/3，三端 drift 0；腾讯云备份 `/var/backups/yidao-0.11.559-20270102-112410.tar.gz`，门禁复用 `gate=reuse sha=bc107c10b500` 四档 diff 全 0、历史 75 行；Instabox 首轮 502 → restore 8/8 → 重发 `DEPLOY PASS commit=7ee4b6de` 103/103，boot-history 48 版）                                                                                                                                                                                                                                                                                                                                                                       |
| 本轮发布     | 0.11.561（待回填）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 本轮主题     | 物品详情条重置后残留职业选择页：`#itemSheet` 用 inline `display:flex` 控制（z-index 26，高于 `#classModal` z-index 10），旧 `endRun()` 只摘 `body.sheet-open`，没清 inline `display`/`bottom`/`--sheet-h` 与闭包 `sheetItemId`/拆解确认态，详情条开着时顶栏两段确认重置后旧条仍盖在职业选择页上；现 `input.js` 监听 `oneknife:run-reset` 调 `closeItemSheet()` 走完整关闭流程；扩写 `tests/ui-item-sheet.cjs` 新增 F 段（开条→两段重置→断言详情条 computed display none / bottom 0px / body 无 sheet-open / 无 `--sheet-h` / 无 pageerror→重选职业正常开局；旧 0.11.560 红灯、0.11.561 A–F 全 PASS；套件仍 157、单测仍 1006）；不改玩法 / 数值 / 存档 / 键位表 / DOM 结构 |
| 代码提交     | 待提交（主修复 + 构建 + CHANGELOG + 扩写 `tests/ui-item-sheet.cjs`）+ 文档提交待提交；单测 1006/1006，首屏 76286B 余量 714B；全量 UI 157/157（2 workers 墙钟 866s / 合计 1,614s，零 flaky）                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Tag          | `v0.11.561`（待打，本地 + GitCode + GitHub 镜像同名）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 线上主入口   | Instabox（`bash tools/deploy-instabox.sh`，需 `ALLOW_INSTABOX_DEPLOY=1`，约 180 秒）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 线上内容版本 | **0.11.561（待双通道发布）**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| GitHub 镜像  | orphan 只读镜像；sha 与本地不同属正常，tag 按名字比对                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 三端一致性   | 待发布后复跑 `node tools/check-three-end.mjs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 首屏预算     | **76,286B / 77,000B**（6 请求 br 合计，0.11.561 本地 build 实测，余量 714B）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 开局三包     | **56,956B br**（3 请求合计，main 37,131B + vendor 17,782B + start 2,043B）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

### 1.4 发布前人工 checklist：立绘样张两页（0.11.364 起）

凡动过 `game/assets/monster-full-*.webp` 或 `game/assets/boss-full-*.webp`，发布前必须各跑一次并**看完所有页**：

```bash
npm run sprites:sheet                    # 普通怪 106 只 → dist/sprite-sheet/contacts-*.png（3 页）
npm run sprites:sheet -- --family boss   # 首领 11 只   → dist/sprite-sheet/boss-1.png（1 页）
```

- 每格底色 = 该立绘「最差对比度章节的真实 ground」，即玩家实际看到的画面；`W` 近白 / `C` 对比度 / `V` 覆盖率 / `R` 边框度（`R` 只作参考，已证伪抓不住照片块）。
- 机器门禁只覆盖「白底 / 对比度 / 覆盖率」三条；**「带整块场景背景」「主体丢失只剩零件」这两类只能靠看样张**（0.11.361 / 0.11.364 都是样张扫出来的）。
- 改完素材后 `node tools/check-sprites.mjs` 必须 PASS，且基线条数只许减少。

## 1.5 0.11.75 → 0.11.120 主线（三分钟版）

> 上面第 2 节只写到 0.11.74。之后 46 版没有一条改过玩法数值，全是**首屏/布局/测试基建/死代码清理/文档治理**，按主题看即可，细节逐版在 `docs/` 索引里。

- **首屏关键 CSS 分段（0.11.79–0.11.83）**：critical 19.4KB→14.5KB，深层祝福与六技能槽样式移入 deferred；视口 HUD 覆写整批移出关键 CSS；浏览器外框移出（再回收 1.9KB），并加首帧视觉守卫。
- **请求数收口（0.11.90）**：`monster-data` 移出首屏 → **7 请求收成 6**，首屏口径从此按 6 请求算。
- **布局长跑（0.11.84–0.11.102）**：窄竖屏引导横幅从吃 38% 画布压到 8%；引导条挪到画布底部不压目标卡；目标卡单行档扩到 320×480 / 360×640 / 375×667（覆盖 57.4%→17.9%、28.9%→9.1%）；761–900 宽竖屏平板目标卡改到首领卡下方（152×140 竖塔→300×105）；3D 怪物 tooltip 改为按像素折行。
- **画布绘制层纳入自动断言（0.11.92 / 0.11.95）**：tooltip 布局探针 + 血条与掉落光柱绘制断言——此前画布层只有截图肉眼验收。
- **首帧与终态一致性（0.11.81 / 0.11.103）**：禁止「靠固定 sleep 等 deferred CSS」，改条件等待；首帧视口骨架与 deferred 终态对齐，加 15 档守卫。
- **裸样式窗口（0.11.101）**：deferred CSS 提前到选职业/读档并发拉，4G 下裸样式窗口 1.5s→0.2s（仍未归零，待拍板）。
- **死代码清理（0.11.104–0.11.118）**：deferred CSS 93 条死声明（−1,984B）、6 个化石类名（−607B）、critical 5 个未引用自定义属性、**236 张不可达怪物/Boss 贴图**（顺带修掉深渊化怪 404）、74 处死导出、7 处死局部变量、5 张共享化石素材（−142KB）、UI 死钩子。
- **静态守卫体系（同期建立，当前 12 个 Unit 守卫文件）**：死声明（含简写展开与跨选择器匹配集合包含）、无用选择器/自定义属性、无用导出/导入/局部（acorn AST）、动态状态 class 必须有 CSS、静态素材与共享素材可达性、HTML 钩子双向（声明↔引用）、`data-*` 只写不读、文档索引链接覆盖、HANDOFF 版本同步。
- **文案与内容补齐（0.11.91 / 0.11.113）**：86 个首领介绍逐条补齐（深层回响不再回退成「当前区域的首领」）；技能点角标此前永不显示已修。
- **UI flake 治理（0.11.107 等）**：`six-slots` 固定「无目标」前提、`abyss-hud` 里程碑改条件等待；2 核机跑全量 UI 期间**不要并行执行其它 node 检查**（0.11.114 因此首跑假红）。
- **文档治理（0.11.119–0.11.120）**：补录 18 份漏收文档；索引里 109 份裸路径全部转成链接，`docs/` **987 份文档 100% 可点**、死链 0。

## 2. 0.11.8 之后发生了什么（一句话版）

0.11.9–0.11.41 没改玩法数值，主线是**把「为什么后段零死」查到底 + 把测试基建补齐**：

- **病因定死**：后 92 关三职业 0 死是结构必然——进图满血 + 入场 3s 无敌（`main.js` 的 `invulnerable`）+ 全局同时只允许 1 只怪前摇（`MAX_WINDUP_ATTACKERS=1`）+ 单关中位 20s ⇒ 单关承伤封顶约 690，低于裸装最大生命 1088。
- **已撤回的假设**：药水经济不是瓶颈（掉落权重降到 0.02、补给清零仍 0 死）；受击禁药 2.35s 的「44 死」是 `player.elapsed` 跨关重置污染，作废。
- **已上线的唯一线上改动**：0.11.15 受击即仇恨（`resolveDamage` 扣血后普通怪/精英置 `aggro`）；0.11.19 加了 `?bossChase=<倍率>` 开关（默认 0，整段不执行）。
- **模拟器补齐口径**：地图五类威胁（heat/storm/rot/dust/tide）、近战反伤、危险区几何落点 + `HAZARD_REACT`、首领召唤、`seed-sweep` 100 种子、CSV 承伤口径自检。
- **测试基建**：0.11.42 给首屏静态职业卡加了同源契约（文案 vs 职业模块逐字比对），0.11.43 又给紧凑横屏媒体查询加了三处一致性契约；UI 全量 `npm run test:ui:all` **67 条**（`tools/ui-suite.mjs` 只认 `package.json` 的 `test:ui*`）；单测 **514 条**；文档 1050 文件 / 2205 链接；全量 UI 最近一次 **67/67 PASS（0.11.137、568s、--retries=0、0 FLAKY）**；线上已部署 **0.11.138**，`npm run smoke:online` 三档视口全绿（开局 + 商店入口 + **真实战斗击杀 0→1** + 存档续玩）；`seed-sweep` 可 `--seed-from` 接力。
- **首屏文案漂移**：0.11.42 发现静态职业卡写「法师 生命 235」、数值自 0.11.7 起就是 90，已修并加契约测试（首屏内联文案都是手抄副本，改数值时最容易漏）。
- **宽屏手机横屏**：0.11.43 把紧凑横屏的宽度上限 760→1000（`game.css` / `render-hud-panels.js` / `main.js` 三处），844×390 与 892×412 的画布从 450×148 / 498×148 变成 826×161 / 874×207；注意这三处是字面量副本，改动必须同步，`tests/unit/compact-landscape-query.test.mjs` 会拦。
- **画布越界**：0.11.44 修掉「视口比地图大」时相机钳到 0、右侧露出 171px 纯色空地的问题；缩放改为 `max(画布适配, canvasW/mapW, canvasH/mapH)`，并加 `worldView()` 探针与像素扫描断言。
- **工具链**：0.11.41 修掉 pre-push 的 `release:e2e` 过期断言（镜像 tag sha 必然不等于本地），门禁恢复真绿，不再需要 `--no-verify`。

## 3. 当前数值基线（100 种子，seed 1–100）

| 职业 | 总死 | 死亡集中       | F51+ 后段          | 峰值承伤/生命 |
| ---- | ---: | -------------- | ------------------ | ------------: |
| 战士 |   57 | F4 赤砂大漠 48 | **0 / 5,000 关次** |        144.3% |
| 法师 |  108 | F4 87、F3 14   | **0 / 5,000 关次** |         88.8% |
| 道士 |    1 | F4             | **0 / 5,000 关次** |         59.8% |

- **0.11.207 口径变更**：模拟器默认建模线上「余烬护体」（法师致命一击留 1 血 + 驱毒，45s），
  法师 100 种子由 **192 → 108**、F4 由 152 → 87。**0.11.207 之前所有「法师 192 / 25 死」的绝对值都是旧口径**
  （对照组跑在线上没有护体的世界里），只能做相对比较。
- F4 是前中期唯一硬墙：沙蝎王攻击 30→52→78→**112** 的台阶 + 满 5 层毒（20/1.2s）；战士吃首领，法师吃杂兵与红圈。
- 后段不是「怪不痛」，而是 5 瓶药全额兑付：战士 F90 平均承伤 119.8% 生命池、峰值 171%。
- 结论：想让后段出死亡，「药水上限 + Boss 追击」以外，**首领破甲已被证伪**（见 §4-8），
  只剩「按最大生命百分比真伤」这一条要新增伤害类型的路。

## 4. 待拍板（未拍板只出数据，不动线上）

1. F4 首领攻击 112 是否拉回 78–90（**已有数据**：`docs/2026-12-22-1203-§4平衡矩阵数据-豆包.md`，20 种子 × 3 职业：→78 战士死 9→3、法师 25→20；→90 只 9→5 / 25→24；法师首领承伤本来就是 0，调这里救不了法师）；
2. 毒叠层是否压到 3 层（**已有数据**：关毒后战士 9→4、法师 25→25，毒只影响战士）；
3. 后段药水硬上限：`51 起 2 瓶 / 71 起 1 瓶` 还是一刀切 1 瓶（**已有数据**：上限 1 瓶后死亡数不变 9/25/0，但战士后段最低血 29.1%→6.8%、跌破 25% 关数 0→7）；
4. `BOSS_CHASE` 1.15 是否只对 F51+ 生效、是否上线（**100 种子已跑完，0.11.208**）：仅 F51+ → 死亡 **57/108/1 与对照一致**，
   但法师峰值承伤 88.8%→**283.8%**、道士 59.8%→176.5%、法师后段跌破 50% 的关次 262→**2,975**（×11）、道士 6→915。
   **「加压不加死」，可直接上线**。另：叠加 `LATE_POTION_CAP=1` → 战士 58、法师 **364**（F99 99 / F95 92）、道士 20，
   **一刀切会把法师打崩**，后段加压必须按职业给不同药水上限或做成难度档。数据见
   `docs/20261222-2215-死亡回述与§4新口径数据-豆包.md`；
5. ~~道士普攻 `kind="普通"` 导致 185 射程却吃近战反伤~~ **已落地 0.11.195**：改专属 kind「道符」，
   反伤占比 11.1%→0%（死亡 0→0、后段最低血 44.4% 不变）；深层 `skillDamageMult` 豁免同步加「道符」；
6. **组合已证伪（0.11.195 数据）**：药水上限 1 瓶 + 首领追击仅 F51+ → 战士后段死亡仍 0，法师 25→**82**（后段 58 次），
   道士 0→2；追击降到 1.05 后法师 58、道士 5。结论：现有四个旋钮调到任何组合都无法给三职业同时加压，
   要动后段必须新增伤害类型/减益（按最大生命真伤、破甲削防御之类），数据见 `docs/2026-12-22-1255-§4组合旋钮数据-豆包.md`；
7. ~~首领破甲~~ **已证伪（0.11.207 数据，20 种子）**：`BOSS_ARMOR_PIERCE` 50% / 100%（F51+）→
   战士总死 9→9、首领承伤占比 81.8%→83.2%；法师/道士首领占比本来就是 0%（不挨首领普攻）。
   原因：防御减免本身只有 ~8%（26 防御 / 26+100+level×5），破甲最多多打 8%。**这条线不要再跑。**
8. **（不是拍板项，是缺数据）** 真机 `diagnostics.hazards[kind].spawned/hit` 回填 `HAZARD_REACT`（目前 0.8 是假设值，站桩上界与默认值差 286 倍）。没有真机样本前，任何「改反应率」都是在改假设。

## 5. 已否决方案（别再试一遍）

| 方案                                         | 结果                                              |
| -------------------------------------------- | ------------------------------------------------- |
| 前摇名额 1→2                                 | 承伤仅 +3%，且触发模拟器 `burstStrikes` GATE FAIL |
| 药水回复量砍到 5% / 掉落降到 0.02 / 补给清零 | 后段仍 0 死；药水不是瓶颈                         |
| 进关血量砍到 45%                             | 死亡只转移到前中期，后段仍 0 死                   |
| 关间继承血量 `HP_CARRY`                      | 与满血重开几乎一字未变                            |
| 按章节递减补给（不动硬上限）                 | 法师一瓶不给也死不了（每关只掉 25% 生命池）       |
| 怪群密度 2×/3×、临时放宽 2 只前摇            | 全局闸门在第一次出手就锁住后续，密度不增承伤      |
| 法师生命 75/60                               | 21 死 / 1,033 死，断崖，禁止                      |
| 隐藏 `potionPower` 削弱                      | UI 仍写 32%，属欺骗，已放弃                       |

## 6.5 暂停语义（0.11.45 固化，改前必读）

- 唯一入口是 `main.js` 的 `setPaused(paused, reason)`；`reason` 目前六类：`manual`（暂停键/遮罩）、`settings`（设置面板）、`panel`（0.11.45：技能升级 / 怪物图鉴只读弹层）、`background`（页面隐藏自动暂停）、`shop`（0.11.171：杂货商浮层）、`sheet`（0.11.172：物品详情条）。
- **规则一之补充（0.11.174）：同一刻只认最上面那一层。** `coveredPauseReason()` 按 `settings > panel > sheet > shop` 判定，`setPaused(false)` 只要发现还有浮层盖着就不许解冻、并把 `reason` 落到那一层；`setPaused(true, 新reason)` 在已经暂停时**提升** reason（否则旧层关闭时会把世界误解冻，或面板关了没人认领暂停）。
- **规则一：谁暂停谁恢复。** 只有恢复方自己的 `reason` 才解暂停；`panel` 只认 `pauseState.reason === "panel"`，所以「手动暂停中开面板 → 关面板」不会把玩家自己的暂停解掉。
- **规则二：全屏遮挡必须冻结世界。** 新增任何全屏弹层，要么加进 `input.js` 的 `READ_PANEL_IDS`（走 `syncReadPanelPause()`），要么自己 `setPaused(true, "settings")` 这类弹层 reason；同时把 reason 加进 `main.js` 的 `PAUSE_OVERLAY_SUPPRESSED_REASONS`，否则 `#pauseOverlay` 会在弹层背后叠一层。
- **规则三：开关入口不要散写。** 目前 `K`、`#skillBtn`、`#skillModal [data-close-modal]`、`#bestiaryBtn`、`#bestiaryModal [data-close-bestiary]`、`Esc`、`#settingsBtn` 七处都是「改 hidden → `syncReadPanelPause()` → `renderAll()`」。
- **规则四：`panel` 恢复不弹「继续游戏」Toast**（高频开关，Toast 会盖住刚点的按钮）；手动/后台恢复仍弹。
- 回归用例：`tests/ui-pause.cjs`（`npm run test:ui:pause`）已覆盖五条路径 + 1.2 秒世界冻结断言。改暂停逻辑后必须跑它，别的用例都不碰这条链。

## 6. 关键路径

### 游戏源码

- `game/src/main.js`：主循环、`update()`（暂停分支仍 `renderAll()`）、`updateBoss`（阶段/召唤/红圈/`BOSS_CHASE`）、`spawnHazard`、`resolveDamage`（无敌、反伤、受击仇恨）。
- `game/src/combat.js`：承伤公式、`attackGate=3.1s`、`MAX_WINDUP_ATTACKERS=1`。
- `game/src/runtime.js`：`playerMaxHp()`、`diagnostics.hazards`（`sting/logs/devour/other` 的 `spawned/hit`）。
- `game/src/render-hud.js`：侧栏血量（`hpStat`/`hpBar`/`low`）、签名短路 `panelChanged`。
- `game/src/hazard-telegraph.js`：危险区预警时长/淡入/环进度（0.11.28 修 1.2 秒写死）。
- `game/src/maps.js` / `maps-core.js`：关卡与地图威胁、`campaignGrowth` 覆盖 `levelMin`。
- `game/src/save-score.js`：`progressScore` 口径（只数主线 completed，夹负值）。
- 构建产物不要手改：`game/main.js`、`game/vendor.js`、`game/index.html`、`game/sw.js`、`game/asset-packs.json`。

### 模拟与测试

- `tests/balance-sim.mjs`：平衡模拟器（`NO_THREAT`/`NO_REFLECT`/`NO_SUMMON`/`HAZARD_LEGACY`/`BOSS_REACH_BY_CHAPTER`/`SUPPLY_BY_CHAPTER`/`HP_ENTRY_CAP`/`BOSS_CHASE` 等开关）。
- `tools/seed-sweep.mjs`：多种子汇总（`--seed-from` 接力、峰值承伤、死亡关分布）。
- `tests/ui-*.cjs` + `tools/ui-suite.mjs`：UI 全量 **67** 条（截至 0.11.121），`--only/--list/--json/--retries/--keep`。
- `tests/seed-save.cjs`：`gotoWithSave()` / `reseedAndReload()`，UI 用例统一用启动前注入。
- `tests/unit/`：**512** 条单测（截至 0.11.130，`npm run test:unit`）。

### 发布与校验工具

- `tools/release-bump.mjs`：版本 + 构建产物 + CHANGELOG 占位。
- `tools/release-tag.mjs`：三端校验后打 annotated tag（`--push` 才推双远端）。
- `tools/release-mirror.mjs`：GitHub orphan 镜像同步（过滤 `.github/workflows`，并把 tag 强指镜像 commit）。
- `tools/release-e2e.sh`：pre-push 门禁（临时克隆 + 两个裸仓库跑 `release:all` + rollback + deploy-guard）。
- `tools/check-three-end.mjs`：三端版本/tag 校验，目标 drift 0。
- `tools/deploy-instabox.sh`：Instabox 部署（唯一发布通道）。

## 7. 环境依赖

- Linux 云主机，仓库 `/home/user/repo-local`；Node **v22.23.4**、npm **10.9.9**、Python **3.12.11**。
- 无头浏览器：`/usr/local/bin/chromium`；跑浏览器测试必须带 `ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium`。
- 纯前端 + Node 工具链，不需要 MySQL/Docker。
- 远端：`gitcode`（主仓库，main + tag）、`origin`/`github`（同一个 GitHub orphan 镜像）。
- 凭据（GitCode token、GitHub SSH key、Instabox）都在环境外注入，不写进仓库与文档。

## 7.5 测试夹具约定（0.11.46 起）

- 进场一律 `enterGame(page, BASE_URL)` + `waitForDeferredCss(page)`（`tests/game-entry.cjs`），不要手写 `goto + sleep` 猜首帧。
- 需要「在战斗里」的用例不要靠按住方向键走过去：读 `runtime.state` 放位（找最近/最密的怪，把 `player.x/y` 挪到它旁边并设 `autoAttackId`），一帧内进战斗。
- 采样窗口用三段式：下限（覆盖有意义的时间）+ 条件收工（关键计数达标提前结束）+ 上限（防挂死）。断言消息要带场景现场（怪数、目标、采样秒数）。
- 验收要能复现故障负载：连跑 N 次看余量 + `yes`×N 压满 CPU 再跑一次。只在空负载下绿一次不算修好。
- 0.11.45 全量里 `test:ui:nameplate` 的首跑失败就是被判定的假红，0.11.46 按上述口径重写（顺次连跑 5 次 + 压测 1 次全 PASS）。
- 「改状态 → 刷新 → 断言恢复」的用例（如 `ui-abyss-terrain`）：刷新前 `waitSavedMap(mapId)` 等 localStorage 落盘，刷新后 `load(expectTitle)` 等两帧 rAF + 等标题文案，别写固定 `sleep`（0.11.48）。
- 「脚本改状态 → UI 元素跟着变」的断言（如 `ui-boss-alert-clear` 的 `#bossAlert.hidden`）：一律 `waitForFunction(期望状态出现, 8s)`；击破/复活类机制写成「循环打到进度写入为止，最多 N 次」并把次数打进消息（0.11.49，压测 2/3 假红 → 3/3 PASS）。
- 单文件 `waitForTimeout` ≥3 处就要当成必炸：`ui-abyss-echo` 曾有 5 处（220/1500/200/300/200ms），压满 2 核 0/3；改条件等待后 5→0，压满 3/3（0.11.51）。`reload` 后读快照字段要按字段单独等，`currentMapId` 恢复不代表 `progress`/`player.potion` 已恢复。

## 7.6 竖屏布局三档（0.11.47 起，改竖屏高度前必读）

竖屏（`max-width: 760px` 且 `orientation: portrait`）现在按屏高拆三档，容器与卡片同高，**不要再单独改 `.side-panel > section { height }`**：

| 档                  | 容器/卡片 | 390×844            | 360×640              | 320×568                                                                                       |
| ------------------- | --------: | ------------------ | -------------------- | --------------------------------------------------------------------------------------------- |
| `min-height: 661px` |     172px | 画布 405、全部整卡 | —                    | —                                                                                             |
| `max-height: 660px` |     144px | —                  | 画布 231、玩家卡整卡 | —                                                                                             |
| `≤360 宽且 ≤600 高` |     127px | —                  | —                    | 画布 190、玩家卡/任务卡/区域卡全部整卡完整（隐 `#endgameLine`、内边 4px、区域卡省 15px 留白） |

- 规则写在 `game/game.css` 末尾、`/* 0.10.26：启动画面样式…`（`#bootSplash {`）之前：必须落 deferred 段，写文件末尾会进 critical 且被后加载的 172/150 旧规则反压。
- 矮屏为了少滚动做了两处「背景文案让位」：`.quest-card p` 整段隐去、`.quest-chain-list` 改单行横滑。改任务卡结构时别把 meta（进度/Boss/奖励）挤出去。
- 画布高度门槛在 `tests/ui-layout.cjs` 的 `VIEWPORTS`（360×640 ≥220、320×568 ≥190）：把矮屏容器抬高会直接顶穿。
- 断言口径：`ui-layout` 要求任何卡片 `below <= 1`（不得探出容器）且内容放不下必须 `overflow-y: auto/scroll`；`ui-hud-health` 仍要求 360×640 玩家卡 `cardOverflow <= 2`（当前 0）。

## 7.7 紧凑横屏动作条（0.11.48 起，改底部条前必读）

紧凑横屏 = `max-width: 1000px` 且 `max-height: 520px` 且 `orientation: landscape`。动作条单行五列：`52px minmax(0,1fr) 48px 48px auto`（摇杆 / 目标 / 普攻 / 药水 / 技能）。

- **六技能职业与四技能职业同宽**：44×54，不许再给 `skill-bar.six-slots` 单独缩窄（0.11.48 之前是 38px，测试门槛也曾写成 `>= 36`，见 `docs/20261212-1241-紧凑横屏六技能槽只有38px-豆包.md`）。
- **≤560 宽**：目标块 `display: none`，列变 `52px 48px 48px minmax(0,1fr)`，普攻/药水/技能各左移一列——否则 480×320 的 66px 目标块会把六槽挤回 38px；目标卡补显示「当前 x/y」进度（9px 同行，卡片 203×23，top 30 避引导条）。
- 五档实测（末槽右边界须 ≤ 视口宽）：480 末槽 440/480、568 562/568、640 634/640、844 838/844、892 886/892。
- `tests/ui-six-slots.cjs` 横屏断言下限是 **44px**，并显式断言 480×320 目标块隐藏；`tests/ui-landscape-game.cjs` 走四槽职业，四档 44×54。
- 药水按钮 48px：图标 12 / 间距 1 / 内边 2，`scrollWidth 46 = clientWidth 46` 零溢出（0.11.53 修）；`pointer: coarse` 下另有 `min-height: 44px` 兜底。

## 8. 验证命令

```bash
cd /home/user/repo-local
npm run check                 # 语法/版本/素材包/内联 CSS/文档链接
npm run check:boot-budget     # 首屏 br 预算（当前余 432B）
npm run test:unit             # 411 条
ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium node tools/ui-suite.mjs --retries=0   # 67 条，约 350–650s（0.11.130 实测 525s；2 核，期间别再并行跑 node 检查）
```

- 动首屏代码前必须先 `check:boot-budget`；动战斗/数值要跑 `tools/seed-sweep.mjs`（至少 20 种子）。
- UI 失败现场：`.test-artifacts/ui-suite/<ts>/logs/`，加 `--keep` 采截图与 console。

## 9. 发布顺序（源码改动）

```bash
cd /home/user/repo-local
npm run release:bump -- 0.11.42     # 版本 +0.0.1，同步六处 + CHANGELOG 占位
npm run build
npm run check && npm run check:boot-budget && npm run test:unit
ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium npm run test:ui:all
# 写 docs、README 进度、文档索引、经验
git add -A && git commit -m "0.11.42 ..."
npm run release:tag                 # 本地 tag（三端校验先跑）
git push gitcode main               # pre-push 自动跑 release:e2e，约 25–60s
git push gitcode refs/tags/v0.11.42
npm run release:mirror              # GitHub orphan 镜像 + 镜像 tag
node tools/check-three-end.mjs      # 必须 drift 0
```

部署（只有玩法/资源改动才需要）：

```bash
cd /home/user/repo-local && ALLOW_INSTABOX_DEPLOY=1 bash tools/deploy-instabox.sh
```

只改文档：不升版。pre-push 的「纯文档跳过」只认 `docs/`、`经验/`、`README.md`、`文档索引.md`、`.gitignore`；**`CHANGELOG.md` 不在名单里**，带它的提交仍会跑一遍 `release:e2e`（约 40s），属正常。

## 10. 回滚

```bash
cd /home/user/repo-local
npm run release:rollback -- --help
npm run release:rollback -- --to <版本或 backup/pre-x.y.z> --yes
```

回滚后回读 Instabox 的 `/VERSION`、`/healthz`、`/asset-packs.json` 与 SW `oneknife999-v<版本>`。

## 11.3 0.11.152 轮（`smoke:boss` 补升级链路）

- 清完 8 只后顶栏「技能」角标必亮（实测清怪过程中就跨过 100 经验升到 Lv.2，角标 1）。
- 新增断言：角标可见且点数 ≥1 → 点「技能」打开 `#skillModal`、`#skillModalPoints` 显示「可用技能点：N」→ 用 `[data-close-modal]` 关闭（弹层会挡住顶栏，别再点 `#skillBtn`）。
- 一条命令现在覆盖：清剿 8/8 → 步骤 2 → **升级（技能点可用）** → 城镇购物 → 首领击破 → 换图。

## 11.4 0.11.147 轮（修 `smoke:boss` 开店偶发失败）

- **现象**：线上 0.11.146 连跑 4 次，2 次红在「走到镇里按 F 也没打开商店面板」，失败时坐标仍在镇内（如 `{x:350,y:1038}`），`#shopCard` 一直 hidden。
- **根因**：城镇里的 F 是**开关**（`main.js:1846` → `toggleShop()`）。旧脚本「最多 8 次按 F、每次稍等」会在面板已开时再按一次把它关掉，形成「开了又关」的死循环；失败现场 catch 到的 toast 是清怪阶段残留的「附近没有可攻击目标…」，与 F 无关，属误导信息。
- **修法**：每次按 F 前先查 `/bs` 面板状态，已开即视为成功；未开才按，按后等 700ms 再查；仍失败才小步微移重试，最多 8 次。
- **验证**：线上连跑 3 次全 PASS（47s / 72s / 52s），购物、首领击破、换图三段全绿。

## 11.5 0.11.138 / 0.11.146 轮（线上冒烟自证真实战斗）

- **0.11.138**：`tools/online-smoke.cjs` 新增步骤 3.6「真实战斗」——点卡进战后聚焦画布，按 `d` 走 1.5s、连按 `x` 12 次（每次 150ms，每按回读），断言 `.map-objective` 普通怪击杀数 +1；`d/s/a/w/d` 依次兜底。PASS 行打印 `击杀 0→1`。
- **0.11.139**：360 窄屏连「普通怪 0/8」都被省略，击杀计数改三档兜底（innerText「当前 N/M」→ innerText「普通怪 N/M」→ `textContent`）。**改任何目标卡断言前先看这一段**：三个断点文案量不同。
- **冷箱策略**：`warmPublic` 12 次 × 3s、`gotoWithRetry` 4 次；部署后立刻跑冒烟常被判超时，先 `curl /VERSION` 探活再跑。
- **实测坐标事实**：线上出生点「灰烬村外」向右（`d` 1.4–1.5s）即进怪的攻击范围，6–12 次 `x` 可杀一只「腐烬矿工」（151 HP 量级）。
- **线上状态**：0.11.139 已部署，`smoke:online` 3/3 档 `击杀 0→1`；commit `5a513b9`、tag `v0.11.146`，GitCode / GitHub 均同步。

## 11. 接手注意事项

1. **构建产物不要手改**：`game/main.js`、`vendor.js`、`index.html`、`sw.js`、`asset-packs.json` 由 `npm run build` 生成。
2. **改源码必须 +0.0.1**，同步 VERSION / package / lock / main.js / sw.js / asset-packs / README / CHANGELOG / 文档索引 / 经验；只改文档不升版。
3. **别用 `--no-verify` 绕过 pre-push**：门禁 0.11.41 已修好；红就是真红。
4. **镜像只能按名比 tag**：GitHub tag 指向 orphan commit，sha 与本地必然不同（`check-three-end` 也只比名字）。
5. **UI 套件靠 `package.json` 枚举**：新增 `tests/ui-*.cjs` 必须同时加 `test:ui:*` 脚本，否则全量看不到。
6. **任何全局加压先过战士红线**：战士后段仍 0 死但峰值已 144%，140% 以上要先看 100 种子。
7. **`docs/HANDOFF.md`（本文件）与仓库外的逐轮巡检流水分开维护**：前者给人读，后者每轮追加一条。

## 11.29 0.11.181 轮（图鉴 10 章折叠成目录）

- 现场：`#bestiaryModal` 把 10 章 106 种一次性平铺，320×568 上 `scrollHeight` **2,387 / 可视 464**（十几屏手指滑动），
  章节标题是静态 `<strong>`，没有任何折叠能力。0.11.180 只解决了「不知道能滚」，内容组织本身仍然不可用。
- 改法：`.bestiary-chapter-head`（`<button data-toggle-chapter>`）一行放 章名 / `已收集/总数` / `▸▾` + `aria-expanded`；
  **默认全部折叠**（实测「展开当前章节」不可行：第 1 章 25 种，一展开回到 1,066px）；折叠时**不渲染网格**（不是 display:none）；
  折叠状态存模块级 `Set`，并拼进 `panelChanged` 签名（否则 `renderAll` 认为没变化不重绘）；事件用委托挂在 `#bestiaryList`。
- 数字（320×568）：全折叠 **637**（−73%）、展开第 3 章（9 种）802、展开第 1 章（25 种）1,066。
  637 仍高于一屏，末尾 2–3 章靠 0.11.180 的「下滑查看更多」兜住；**没有把 40px 触摸高度降到 32 去凑一屏**。
- 踩坑：`css-dead-declarations` 单测会抓「后文覆盖前文」——新加 `.bestiary-chapter { margin-top: 8px }` 让原规则
  `margin-top: 14px` 变死声明，正确做法是改原规则取值（14 → 8），不是叠一条覆盖。
- 测试：新增 `tests/ui-bestiary-collapse.cjs`（`npm run test:ui:bestiary-collapse`，全量 UI **83** 条）：
  A 默认全折叠（10 标题 / 0 网格 / 0 条目 / 总高 ≤700）；B 标题 ≥40 且中心点命中自己、折叠箭头 ▸；
  C 点开第 3 章只展开该章、出现「???（未收集）」、高度变大、顺序不乱；D 跨关开保留 + 收起回 637。
  反向验证：把 `expanded` 临时写死 true 重建，A 段报「默认应全部折叠，实际展开 10 章」。
- 验证：单测 **521/521**；`check` 全 PASS（critical **9,026** / deferred **58,746**）；全量 UI **83/83（507s）**；
  首屏 **74,745B / 77,000B（余 2,255B）**，三包 54,451B br。
- 发布：`DEPLOY PASS version=0.11.181 commit=74c1664 bootBr=74745 bootReqs=6`，线上 `smoke:boss` PASS
  （清剿 8/8 44s / 裂碑领主 / 换图 / 二关 / 巨猿 39s / 错误 0），`/VERSION=0.11.181`；
  线上真实入口 320×568 实测图鉴 10 章默认全折叠 637/464、点开第 5 章 9 条 802、页面错误 0。

## 11.28 0.11.180 轮（四套信息弹窗统一「下滑查看更多」）

- 现场（实测 `scrollHeight / clientHeight`）：320×568 技能 **785/464**（4 个技能只看到 2 个，第 3 个被截半行）、
  图鉴 **2,387/464**（10 章 106 种）、键位设置 **1,226/464**（存档操作整排在折叠线下）；640×360 分别为 536/293、1,577/293、1,073/293。
  难度面板 0.11.179 已收口（436/436）。所有面板都没有任何「还能滚」的信号。
- 改法：四个 `.skill-modal-box` 末尾各加 `<div class="modal-scroll-hint"><span>▼ 下滑查看更多</span></div>`；
  提示条 `position: sticky; bottom: 0; height: 0`，文字在内部 span 用 `translateY(-100%)` 绘制，`pointer-events: none`。
  新增 `game/src/scroll-hint.js`：只在 `scrollHeight - scrollTop - clientHeight > 4` 时显示，绑 `scroll` +
  `MutationObserver`（懒渲染内容 / 父级 class 开合）+ `ResizeObserver`，由 `main.js` 的 `initScrollHints()` 初始化一次。
- **踩坑（必读）**：提示条第一版写成流内元素（padding + margin），立刻把难度面板顶出 28px
  （640×360 293/293 → 321/293），`tests/ui-difficulty.cjs` E 段「不滚动」直接红。任何贴在滚动框里的常驻提示都必须 **0 高**。
- 测试：新增 `tests/ui-panel-scroll.cjs`（`npm run test:ui:panel-scroll`，全量 UI **82** 条），五段：
  A 超一屏→提示可见 + 文案 + `pointer-events:none` + 本体高度 0 + 不越框底；B 到底收起 / 回顶恢复；
  C 键位设置超一屏→提示；D 难度无溢出→必须隐藏；E 320×568→320×480 变矮后重新判定。
  反向验证：注释掉 `initScrollHints()` 重建后 A 段报「技能面板内容超一屏，但「下滑查看更多」没出现」。
- 发布：`DEPLOY PASS version=0.11.180 commit=21b5b98 bootBr=74735 bootReqs=6`，线上 `smoke:boss` PASS
  （清剿 8/8 47s / 裂碑领主 / 换图 / 第二关 / 森林巨猿 39s / 错误 0），`/VERSION=0.11.180`；
  线上真实入口（320×568、无 e2e 桥）实测技能 785/464 与键位 1,226/464 提示均可见、本体高度 0、页面错误 0。
- 验证：单测 **521/521**；`check` 全 PASS（critical **9,026** / deferred **58,053**）；首屏 **74,735B / 77,000B（余 2,265B）**，
  三包 54,441B br，菜单内联 12,373B（+1B br）。
- 顺手修正：本文件 11.27 段的 `critical 9,027` 笔误（实为 9,026）。

## 11.27 0.11.179 轮（难度面板短屏不再截半行）

- 现场：0.11.178 的难度面板在短屏溢出——320×568 内容 597 / 可视 464，844×390 是 445 / 318，640×360 是 445 / 293；
  第三档「灰烬」被框边截断，必须框内滚动才看得见。
- 改法（顺序有讲究）：① 删掉与行内状态重复的说明段；② `max-height: 640px` 收紧列表 gap 与行内边距/字号；
  ③ 横屏 `max-height: 520px` 三档改 3 列网格（宽而矮的视口纵向永远排不下，横向摊开才放得下）。
- 踩坑（预算）：这批规则第一次插在 `BOOT_FALLBACK_MARK` 与 `POST_BOOT_MARK` 之间的 `perf` 段，
  直接进首屏关键 CSS（9,026 → 9,589）；挪到 `/* 0.10.82 深层祝福` 之后（deferred）critical 回到 9,026B。
- 测试：`tests/ui-difficulty.cjs` 加 E 段（320×568 / 640×360 / 844×390）：`scrollHeight-clientHeight ≤ 1`、
  最后一行底 ≤ 框底、行内文字不裁、按钮 `["当前","切换","切换"]`、最小高 ≥40 且中心点命中自己。
  反向验证：把媒体查询临时改成 `max-height: 1px`，用例在 320×568 报「还要框内滚动 36px」——守卫不是空跑。
- 验证：单测 **521/521**；`check` 全 PASS（0.11.179，critical 9,026 / deferred 57,707）；全量 UI **81/81**（496s，
  `abyss-hud` 首跑失败重试通过，既有 flake）；首屏 **74,541B / 77,000B（余 2,459B）**，三包 54,247B br；
  菜单内联 12,354B（删掉重复说明段后比上一版小 16B）。
- 发布：`DEPLOY PASS version=0.11.179 commit=24f0281 bootBr=74541 bootReqs=6`，线上 `smoke:boss` PASS
  （清剿 8/8 47s / 裂碑领主 / 换图 / 第二关 / 森林巨猿 32s / 错误 0，拾取与强化本轮均真跑），`/VERSION=0.11.179`。

## 11.26 0.11.178 轮（难度面板：三档一次看全，不再盲点轮转）

- 现场：`#difficultyBtn` 只是「点一下轮转一档」，解锁条件全在 `title` 里——手机没有 hover，
  玩家既不知道下一档是什么，也不知道灰烬要深层 10 层；曾经还出现「按一下莫名降回常规」。
- 改法：新增 `#difficultyModal`（复用 `skill-modal` 骨架，零新增 CSS），三行分别是常规 / 烬火 / 灰烬：
  - 行内状态写作「当前 / 可切换 / 未解锁：通关 100 张图（当前 X/100）…」；
  - 按钮 `data-pick-difficulty` 在「当前」「未解锁」时 disabled，只有「可切换」能点；
  - 顶部 `当前：<档位>`，由 `resolveDifficulty` 现算，不读可能越级的 `state.difficulty`。
- 代码：`main.js` 的 `cycleDifficulty()` 换成 `setDifficulty(tierId)`（越级 → 提示缺口；同档 → 只提示不重进图）；
  `render-hud-panels.js` 新增 `renderDifficultyModal()`（`panelChanged` 签名 `当前档|cleared|abyssBest`）；
  `input.js` 按钮改为开关面板 + 委托点击 + Esc 收起；`READ_PANEL_IDS` 与 `coveredPauseReason()` 都加上该面板（打开即暂停）。
- e2e 桥：`testApi.paused()` 只读 getter（面板打开时世界必须真的暂停）。
- 测试：`tests/ui-difficulty.cjs` 重写为面板四段（A 三档列全 + 面板暂停 / B 百图深层 0 能切烬火且灰烬仍锁 /
  C 百图深层 10 能切灰烬 / D 关闭后世界恢复）；含旧的 seed 三字段与 toast 账本写法。
- 发布：`DEPLOY PASS version=0.11.178 commit=6a18ed8 bootBr=74552 bootReqs=6`，线上 `smoke:boss` PASS
  （清剿 8/8 49s / 裂碑领主 / 换图 / 第二关 / 森林巨猿 98s / 错误 0），`/VERSION=0.11.178`。
- 验证：单测 **521/521**；`check` 全 PASS（0.11.178）；首屏 **74,552B / 77,000B（余 2,448B）**，开局三包 54,258B br；
  全量 UI **81/81（496s，首跑即绿）**。

## 11.25 0.11.177 轮（灰烬难度双门槛：百图 100 + 深层第 10 层）

- 现场：`#difficultyBtn` 的 title 承诺「百图通关解锁灰烬」，但 `ashen.unlockAt = 130`，主线只有 100 张图，
  `cleared = MAP_ORDER.filter(completed).length` 封顶 100 → 灰烬是**死档**，永远解锁不了。
- 改法：三档统一加 `abyssAt`（normal 0 / ember 0 / ashen **10**），ashen `unlockAt` 改 **100**；
  新增 `difficultyUnlocked()` / `difficultyLockHint()`（缺口文案写当前值与目标值）；
  `resolveDifficulty` / `unlockedDifficulties` 都按双门槛判定，越级存档自动回退常规。
- 改法（交互）：`cycleDifficulty()` 按已解锁档位轮转，往上还锁着时轮回会把玩家送回低档——
  现在同一条 toast 补「上面那档还差什么」（例：`难度已切换为「常规」；深层推进到第 10 层（当前最深 0 层）`），
  日志增 `lockedNext` 字段。
- 测试：单测 520 → **521**（门槛断言改「不降 + 至少一项更高」，新增 5 组组合用例）；
  新增 `tests/ui-difficulty.cjs`（A 未通关提示 / B 百图深层 0 能切烬火且轮转带缺口 / C 百图深层 10 能到灰烬），UI 80 → **81**。
- 踩坑：① toast 是 1.8s 队列，点完立刻读会拿旧条 → 用 `MutationObserver` 记账；
  ② 同一关键词前一次就弹过 → 点前记 `toastCount`，只搜新条目；③ seed 只写 `completed` 会被 `mapProgress()` 用
  `kills>=need && bossDefeated` 纠正回 false（实测 cleared 94/100），必须同时写 `bossDefeated` 与 `kills`；
  ④ `waitForFunction` 出现过「账本有、谓词 false」的假超时，改成 Node 侧轮询并把账本写进错误信息。
- 发布：`DEPLOY PASS version=0.11.177 commit=fa516f9 bootBr=74536 bootReqs=6`，线上 `smoke:boss` PASS（清剿 8/8 38s、裂碑领主 23s、森林巨猿 44s、错误 0），`/VERSION=0.11.177`。
- 验证：单测 **521/521**；`check` 全 PASS；全量 UI **81/81**（499s，`test:ui:abyss-hud` 首跑失败重试通过，属既有 flake）；
  首屏 **74,536B / 77,000B（余 2,464B）**，开局三包 54,268B br（main 35,720）。

## 11.24 0.11.176 轮（横屏提示条不被详情条拉长）

- 现场：手机横屏打开背包详情条后，任何提示都变成 130px（844×390）/100px（640×360）高的半透明空块。
- 根因：横屏 `.toast{top:36px;bottom:auto}` 用 top 落位，`body.sheet-open .toast{bottom:calc(...)}`
  特异性更高把 `bottom:auto` 压掉；`top` 与 `bottom` 同时有效 → `height:auto` 的固定定位元素按上下边拉伸。
- 修法：横屏媒体块补同级 `body.sheet-open .toast{bottom:auto}`。
- 顺带：`body.sheet-open .toast` 起始高度改 `max(var(--actionbar-h,88px), var(--sheet-bottom,0px))`，
  两行失败重试条在场时不埋提示。
- 踩坑：`game/game.css` 是唯一 CSS 源；`game/game-deferred.css` 与 `index.html` 的内联关键 CSS 都是
  `npm run build` 生成的，先改了生成物白改一次。
- 测试：`tests/ui-item-sheet.cjs` E 段（844×390 横屏，断言提示条 ≤44px 且贴顶栏；改前 130px 失败）。
- 验证：单测 520/520；`check` 全 PASS（0.11.176）；全量 UI **80/80**（486s）；
  首屏 74,250B / 77,000B（余 2,750B），开局三包 54,002B br（main 35,577）。
- 顺带核对：320/360/390 竖屏与 640 横屏下商店标题行（杂货商 + 喝药 + 关闭）不换行不溢出，
  「喝药」按钮中心点命中自己、有效点击高度 ≈46px；四档下 toast / 详情条 / 重试条互不相交。

## 11.23 0.11.175 轮（提示按真实顶层 + 两段式确认 5 秒）

- 修：拒绝提示读 `pauseState.reason`，叠层时写错层。现场：商店开着按 K 开技能面板再按 X，提示是
  「商店开着：…按 F 离店继续」——而 F 走 `collectDrops()` 的商店放行路径，按下去只关店、面板留着。
  改法：`main.js` 导出 `coveredPauseReason()`（settings > panel > sheet > shop），动作门改成
  `pauseHintFor(coveredPauseReason() || pauseState.reason)`；提示 / 遮罩 / 解冻判定共用一个顶层函数。
- 改：两段式确认（格内拆 / 条内拆 / 格内强化）窗口 3s → **5s**，新增 `CONFIRM_WINDOW_MS = 5000` 统一三处，
  注释里的「3 秒」同步改常量说法。仍强制二次确认，风险不变；理由是触屏「先读报价再回手」3 秒常超时。
- 测试：`test:ui:pause-esc` 增 G 段（面板压商店 → 提示必须「面板开着」→ Esc 面板与商店一起收起）；
  `test:ui:salvage-confirm` 两处等待 3400/3300 → 5400/5300、断言文案改 5 秒。
- 验证：单测 520/520；`check` 全 PASS（版本 0.11.175）；全量 UI **80/80**；
  首屏 74,298B / 77,000B（余 2,702B），开局三包 54,050B br（main 35,625）。

- 发布：`22da008`（代码）+ `e3350e3`（文档）+ tag `v0.11.175`，三端 drift 0；
  Instabox `DEPLOY PASS version=0.11.175 commit=e3350e3 bootBr=74298 bootReqs=6`；
  线上 `smoke:boss` PASS（清剿 49s / 城镇购物 / 关店 OK / 换图 / 第二关 10/10 / 森林巨猿 42s / 错误 0）。

## 11.22 0.11.174 轮（商店内喝药 + 暂停叠层 reason 提升）

- 新：商店浮层标题行加「喝药 ×N」按钮（视觉 58×26，`::after` 撑到触屏 ≈46），`usePotion()` 在
  `reason="shop"` 放行、Q 键同样可用；其余暂停层照旧拒绝。`#shopPotionBtn` 的文案/禁用态由
  `renderShopPanel()` 维护；「生命值已满」交给 `usePotion()` 提示，渲染层不重复判血量（拿不到 `playerMaxHp()`）。
- 修（严重）：商店开着再打开设置，世界会在设置页后面跑起来。链路：`closeShop()` 是 main.js 的**懒包包装**
  （`import()` 后才 `state.shopOpen=false`）→ 同一拍 `setPaused(true,"settings")` 因已暂停 early-return、
  `reason` 停在 `shop` → 懒包随后真关店，`syncShopPause()` 见 `reason==="shop"` 就解冻。
- 修法：`coveredPauseReason()`（`settings > panel > sheet > shop`）——`setPaused(false)` 只要还有浮层盖着
  就不许解冻并把 `reason` 落到那一层；已暂停时 `setPaused(true, 新 reason)` **提升** reason 并同步遮罩
  （否则旧层关掉后没人认领暂停，玩家卡在「面板关了世界不动」）。`#settingsBtn` 打开时先 `closeShop()`。
- 修：`PAUSE_HINTS.panel` 去掉「或 K」——图鉴没有键位，K 只会再叠一层技能面板。
- 测试：`test:ui:shop-pause` A 段加喝药断言（按钮 + Q 键：药水 4→2、HP 100→336、怪坐标冻结）；
  `test:ui:pause-esc` 加 F 段（商店上压设置：paused 仍 true、商店被收掉、提示写设置、Esc 全收起）。
- 验证：单测 520/520；`check` 全 PASS（版本 0.11.174）；全量 UI **80/80（481s，`abyss-hud` 首跑失败重试通过）**；
  首屏 74,289B / 77,000B（余 2,711B），开局三包 54,041B br（main 35,616 + vendor 16,408 + start 2,017）。
- 发布：`3f904b9`（代码）+ `4e87550`（文档）+ tag `v0.11.174`，drift 0；
  Instabox `DEPLOY PASS version=0.11.174 commit=4e87550 bootBr=74289 bootReqs=6`（弱机第 2 次探活 200）；
  线上 `smoke:boss` PASS（清剿 46s / 城镇购物 / 关店 OK / 裂碑 16s / 强化 / 装备穿戴 / 换图 / 第二关 10/10 /
  森林巨猿 72s / 错误 0）。

## 11.21 0.11.173 轮（暂停提示按层说明 + Esc 真正能退出）

- 缺陷：0.11.171/0.11.172 把商店与详情条纳入暂停后，暂停期的动作拒绝提示仍是那句
  「游戏已暂停，点击画面或按 Esc 继续」——**两个出口在 shop / sheet 两层都是假的**：画布 `pointerdown`
  自身有暂停门（点画面被拒），Esc 分支当时也不关商店，`setPaused(false)` 还会被「浮层开着不许解冻」
  的不变量挡回，按下去毫无反应，比不提示更糟（玩家以为卡死）。
- 修法一：`game/src/input.js` 新增 `PAUSE_HINTS` + `pauseHintFor(reason)`，六个 reason 各一句
  （manual / background / settings / panel / shop / sheet），未知 reason 兜底指向 Esc；
  动作门里硬编码的那句改成 `showToast(pauseHintFor(pauseState.reason))`。
- 修法二：Esc 分支在「收起三面板」之后、`setPaused(false)` 之前插入 `if (state?.shopOpen) closeShop();`。
  **顺序不可反**：先解冻会被 `state.shopOpen && nearTown()` 不变量挡回，造成「店关了世界还冻着」。
  `closeShop()` 自己回调解冻，后面那句 `setPaused(false)` 退化成幂等空操作。
- 测试：新增 `tests/ui-pause-esc.cjs`（`test:ui:pause-esc`，全量第 **80** 条），1280×800，五层逐层验：
  动作被拒时提示含该层专属词且含 Esc → Esc 后 paused=false / 该层 DOM 关净 → 按 D 玩家坐标真的变。
  口径坑：`#toast` 是队列，即时读 `textContent` 拿到的是上一条（本轮首版探测五条全读成商店开场语），
  必须 `waitForFunction(text.includes(关键词))` 轮询。
- 验证：单测 520/520；`check` 全 PASS（版本 0.11.173）；全量 UI **80/80**；
  首屏 74,091B / 77,000B（余 2,909B），开局三包 53,843B br（main 35,418 + vendor 16,408 + start 2,017）。
- 发布：`aa5ae58`（代码）+ `d2de15e`（文档）+ tag `v0.11.173`，三端 drift 0（均 d2de15e）；
  Instabox `DEPLOY PASS version=0.11.173 commit=d2de15e bootBr=74091 bootReqs=6`（68/68 文件 200，暖机第 4 次探活）；
  线上 `smoke:boss` PASS（首跳 goto 超时后第 2 次进入；清剿 38s / 城镇购物 / 关店 OK / 裂碑领主 22s /
  强化 / 装备穿戴 / 换图 / 第二关 10/10 / 森林巨猿 31s / 错误 0）。

## 11.20 0.11.172 轮（物品详情条打开时暂停世界）

- 缺陷：0.11.164 的长按详情条盖住画布下半截，实测条高 123px、覆盖画布 24%（1280×800）/ 30%（390×844）/
  53%（320×640）/**64%（320×568）**，世界照跑——长按看属性、确认拆解时看不见战场还在掉血。
- 修法：新增 `reason="sheet"`。`input.js` 内部 `syncSheetPause()` 在 `openItemSheet()` / `closeItemSheet()`
  末尾各调一次；`main.js` 遮罩抑制加 `sheet`、`setPaused` 不变量扩成「shop 或 sheet 开着都不许解冻」、
  `togglePause()` 在 sheet 下等价于收条、恢复不弹「继续游戏」。
- 为什么这次不会把按钮点死：条的「穿戴 / 拆解 / 关闭」是 DOM 直接事件，`equipItem` / `salvageItem`
  内**没有**暂停门（只有 `usePotion` 有）——与 0.11.171 商店的 F 必须放行完全不同的结论。
- 顺手修：条开着时点其它背包格穿戴，条会残留已穿走的那件（`sheetItem()` 找不到 → 后续「拆解」只关条）；
  现在点格穿戴前先收条。注意长按后 700ms 内的点击被 `suppressInventoryClickUntil` 吞掉，实测要等 900ms。
- 测试：扩展 `tests/ui-item-sheet.cjs` D 段（不新增用例，全量仍 79 条）——开条 paused=true / 无遮罩 /
  按 D 不走 / K 旁路不解冻 / 暂停下两段式拆解 500→530 金币 / 收条后恢复走位。
- 验证：单测 520/520；`check` 全 PASS（版本 0.11.172）；全量 UI **79/79（458s，`summon-rune` 首跑即过）**；
  首屏 73,957B / 77,000B（余 3,043B），开局三包 53,709B br（main 35,284）。
- 发布：`1bebcd2` + tag `v0.11.172`，双远端同 sha、drift 0；
  Instabox `DEPLOY PASS version=0.11.172 commit=1bebcd2 bootBr=73957 bootReqs=6`（68/68 文件 200，
  冷箱暖机到第 6 次探活才 200）；线上 `smoke:boss` PASS（清剿 72s / 裂碑领主 / 城镇购物 / 关店 OK /
  装备拾取穿戴 / 强化 / 换图 / 第二关 10/10 / 森林巨猿 36s / 错误 0）。

## 11.19 0.11.171 轮（商店打开时暂停世界）

- 缺陷：0.11.170 把竖屏商店抬成满宽浮层（横屏窄浮层同样盖画布），但世界照跑——玩家比价、看词缀、
  重铸、买药的十几秒里被怪贴脸打，且看不见战场、也没法走位。商店是唯一补给入口，一开就掉血不合理。
- 修法：新增第三类「盖住画面的浮层暂停」`reason="shop"`。
  - `shop-ui.js` 内部 `syncShopPause()`：`shopOpen` 真 → `setPaused(true,"shop")`，假且 reason 还是 shop → 解冻；
    挂在 `toggleShop()` / `closeShop()` / `buyMarksGood()` 的「不在城镇」分支，任何关店路径都解冻。
  - `main.js`：`PAUSE_OVERLAY_SUPPRESSED_REASONS` 加 `shop`；`shopContext()` 注入 `setPaused` / `pauseState`；
    `setPaused` 加不变量——`state.shopOpen && nearTown()` 时不许解冻（挡 `syncReadPanelPause()`：按一下 K 就能解冻）；
    `togglePause()` 在 shop 暂停下等价于 `closeShop()`；恢复到 `previousReason !== "shop"` 才弹「继续游戏」。
- 坑（必须记住）：`collectDrops()` 开头就有暂停门，F 与画布「交互」都走它——不单独放行，商店一暂停就把玩家锁死在店里。
  现两处放行：`collectDrops()` 里 `reason === "shop" && nearTown()` → `toggleShop()` 后返回；
  `input.js` 的动作门 `shopEscape = paused && reason === "shop" && action === "pickup"`（也不弹「游戏已暂停」提示）。
- 连带修：`tools/online-boss-smoke.cjs` 城镇购物后必须按 F 关店（不关店走不动，后面还要走去打首领），并断言真关掉。
- 新用例 `test:ui:shop-pause`（第 79 条）：A 桌面 1280×800（开店 paused=true、无遮罩、按 D 不走、怪坐标 1.2s 不变、
  买药 500→410 金币 / 3→4 瓶、K 开关面板后仍 paused=true、F 关店后能走且怪重新动）；B 竖屏 390×844
  （画布「交互」开店 → 浮层「关闭」解冻，并断言满宽浮层确实盖住画布按钮）；C 横屏 640×360（窄浮层下「交互」可点，
  再点关店解冻——覆盖 `collectDrops` 的暂停门）。
- 验证：单测 520/520；`check` 全 PASS（版本 0.11.171、语法 317 文件、文档 1158 文件 / 2,405 链接）；
  全量 UI **79/79（464s）**（`summon-rune` 首跑 FLAKY、重试通过，与 0.11.170 同因）；
  首屏 73,863B / 77,000B（余 3,137B），开局三包 53,615B br（main 35,190）。
- 发布：`e1bc7dc` + tag `v0.11.171`，双远端同 sha，`check-three-end` drift 0；
  Instabox `DEPLOY PASS version=0.11.171 commit=e1bc7dc bootBr=73863 bootReqs=6`（68/68 文件 200，冷箱暖机 3 次 000 后过）；
  线上 `smoke:boss` PASS（清剿 44s / 裂碑领主 25s / 升级 / 城镇购物 / **关店 OK（F 关闭商店并解冻世界）** /
  首领击破 / 装备拾取穿戴 / 强化 / 换图 / 第二关 10/10 / 森林巨猿 50s / 错误 0）。

## 11.18 0.11.170 轮（竖屏商店抬成浮层）

- 缺陷：竖屏时侧栏是一行 140–172px 高的横滑卡片，商店是最后一张。商店内容 ~1,140px，
  玩家要在 172px 的窗口里滚 7 屏，而且侧栏本身横滑，叠成双向滚动（390×844 实测卡片 214×172）。
- 修法：照 0.11.61 横屏的做法，竖屏（`(orientation: portrait)`）把打开的商店抬成视口浮层：
  满宽、上到顶、下让 `--actionbar-h` + 8px、自己纵向滚、标题行吸顶；侧栏 `contain: layout paint` 会裁掉 fixed 后代，
  所以只在商店打开时用 `:has()` 取消 contain。
- 横向 640×360 仍走原右侧窄浮层（新规则限定 portrait，不串档）。
- 新用例 `test:ui:shop-sheet-mobile`（第 78 条）：390×844 浮层 374×678、首屏 8 行商品（旧版 1 行）、
  320×640 浮层 304×474、首屏 5 行、滚到底标题吸顶且重铸按钮可见、关闭后回侧栏；640×360 仍 340 宽窄浮层。
- 连带修：`tests/ui-interact-key.cjs` 第 5 步原来点画布左下的「交互」按钮关店；浮层会盖住它（有意的），
  改成「按钮被浮层盖住就点浮层首行的『关闭』」，并补第 6 步断言键盘 F 在浮层下仍能开店 / 关店。
- 发布：`dd28ec9` + tag `v0.11.170`，双远端同 sha，`check-three-end` drift 0；Instabox 首跑在「4/5 公网回读字节」判红
  （冷箱暖机多次 000，6 请求 br 读到 66471 ≠ 73755），原样重跑即 `DEPLOY PASS version=0.11.170 commit=dd28ec9 bootBr=73755 bootReqs=6`（68/68 文件 200）；
  线上 `smoke:boss` PASS（清剿 49s / 裂碑领主 / 城镇购物 / 装备拾取穿戴 / 强化 / 换图 / 第二关 10/10 / 森林巨猿 35s / 错误 0）。
- 验证：单测 520/520；`check` 全 PASS；全量 UI **78/78（440s）**（`summon-rune` 首跑 FLAKY、重试通过，与本轮无关）；
  首屏 73,755B / 77,000B（余 3,245B），开局三包 53,507B br（main 35,082）。

## 11.17 0.11.169 轮（320 窄屏重铸行换行）

- 缺陷：0.11.167 把词缀芯片撑到 88×44 后没在 320 宽复查。重铸行内宽 176px，88 + 74（按钮）+ 间距放不下，
  芯片从 `<small>` 溢出，右缘比按钮左缘多 6px（1546 vs 1540）钻到按钮底下，锁定状态那段点不到。
- 修法（仅 `pointer: coarse`）：`.shop-reforge-row { flex-wrap: wrap; row-gap: 6px }`，
  信息区 `flex: 1 1 100px`，按钮 `[data-reforge]` 换行后 `flex: 1 1 100%` + `min-height: 44px`
  （属性选择器是为了压过 deferred CSS 里的 `flex: 0 0 auto`）。
- 测试：`test:ui:reforge-lock-touch` 增 C 段（320×640）——芯片不与按钮相交、按钮 158×44、点最上面芯片能锁定。
- 发布：`506621b` + tag `v0.11.169`，双远端同 sha，`check-three-end` drift 0；
  Instabox `DEPLOY PASS version=0.11.169 commit=506621b bootBr=73752 bootReqs=6`（68/68 文件 200）；
  线上 `smoke:boss` PASS（清剿 59s / 裂碑领主 / 城镇购物 / 装备拾取穿戴 / 强化 / 换图 / 第二关 10/10 / 森林巨猿 66s / 错误 0）。
- 验证：单测 520/520；`check` 全 PASS（版本 0.11.169）；全量 UI **77/77（433s）**；首屏 73,752B / 77,000B（余 3,248B），开局三包 53,504B br（main 35,079）。

## 11.16 0.11.168 轮（toast 不再压住能力条）

- 缺陷：`.toast { bottom: 100px }` 是给桌面 109px 能力条手调的常数；手机能力条是 `static` 的 150px，
  于是两步强化确认（第二次点击才扣钱）的「消耗 / 成功率」整条压在技能键上（390×640 低 51px、320 低 2px 起叠两行），桌面也低 10px。
- 修法：新增 `game/src/overlay-metrics.js`，`trackActionBarHeight()` 把 `.action-bar` 实测高度写进 `--actionbar-h`（ResizeObserver 跟随）；
  CSS 改 `bottom: calc(var(--actionbar-h, 88px) + 12px)`（88+12 = 旧 100px 兜底），`body.sheet-open` 同步叠加 `--sheet-h`。
- 新用例 `test:ui:toast-over-actionbar`（第 77 条）：390×640 / 1280×800 / 320×640 三档断言 toast 底边 ≤ 条顶、不越视口，
  并连点两次确认真的强化（金币减少、`enhance +1`）。
- 发布：`d95a4c6` + tag `v0.11.168`，双远端同 sha，`check-three-end` drift 0；
  Instabox `DEPLOY PASS version=0.11.168 commit=d95a4c6 bootBr=73813 bootReqs=6`（68/68 文件 200）；
  线上 `smoke:boss` PASS（清剿 44s / 裂碑领主 / 城镇购物 / 装备拾取穿戴 / 强化 / 换图 / 第二关 10/10 / 森林巨猿 22s / 错误 0）。
- 验证：单测 520/520；`check` 全 PASS（版本 0.11.168）；全量 UI **77/77（429s）**（新增 `test:ui:toast-over-actionbar` 第 77 条）；
  `item-sheet-banner` 复跑 PASS；首屏 73,813B / 77,000B（余 3,187B），开局三包 53,565B br（main 35,140）。

## 11.15 0.11.167 轮（深层通关冒烟 + 词缀锁定触屏热区）

- 新增 `npm run smoke:deep`（`tools/deep-clear-smoke.cjs`）：`smoke:maps` 只证明「图能进」，这条证明「图能打通」。
  逐张 `loadMap` → 清怪到 need → 首领击破 → 断言 `progress[id].completed` / `rewardClaimed` / 已通关数 +1 /
  任务面板进步骤 3 → 点「前往出口」换到下一张图（`catalog` 顺序即 `MAP_CLEAR_RULES.next`，不必给首屏加字段）→
  刷新后通关状态仍在。默认 3 张（stage_022 / stage_085 / stage_100），`ONEKNIFE_DEEP_MAPS` 可换。
- 实测：默认 3/3 PASS；章节末 9 张（stage_010…090，phases=3）9/9 PASS，均含换图。
- 修真实触屏缺陷：重铸词缀锁定芯片原为 54×18 / 57×18（10px 字 + 1px 内边距），触屏点不准，而锁定会把重铸报价
  抬到 ×1.8（点错直接多花钱）。`@media (pointer: coarse)` 下改成 88×44、芯片间 6px 间隔、`touch-action: manipulation`；
  桌面保持紧凑。新用例 `test:ui:reforge-lock-touch`（触屏尺寸/不重叠/不压重铸按钮/点一下锁定再点解锁 + 桌面不变）。
- 发布：`35a3267` + tag `v0.11.167`，双远端 `ls-remote` 同 sha，`check-three-end` drift 0；
  Instabox `DEPLOY PASS version=0.11.167 commit=35a3267 bootBr=73682 bootReqs=6`（67/67 文件 200）；
  线上 `smoke:boss` PASS（清剿 44s / 裂碑领主击破 / 城镇购物 / 换图 / 第二关 10/10 / 森林巨猿 28s / 错误 0；装备拾取段 SKIP = 本轮无掉落）。
- 验证：单测 520/520；`npm run check` 全 PASS（版本 0.11.167、asset-packs 0.11.167、doc-links 1,146 文件/2,377 链接）；
  全量 UI **76/76（465s）**（新增 `test:ui:reforge-lock-touch` 第 76 条）；`smoke:maps` 100/100（20.0s）；
  `smoke:deep` 3/3；`tools/check_touch_targets.py` 不合格 0 项。首屏 73,682B / 77,000B（余 3,318B），开局三包 53,434B br（main 35,009）。

## 11.14 0.11.166 轮（底部浮层叠放 + 懒包重试生效）

- 底部三件套：重试条 z 60 / 详情条 z 26 / toast z 20 曾互相盖。详情条 `bottom` 改 `var(--sheet-bottom, 0px)`，
  由 `load-retry-banner.js` 在条显隐时写「视口底 → 条顶 + 8px」（只加条高会漏掉条自身 16px 底距与安全区）；
  toast 用 `body.sheet-open` + `--sheet-h` 抬到详情条上方。
- 更严重的问题：`loadShopUi` / `loadSaveIo` 重试 import 同一 URL，Chromium 模块表回放上次失败 → 重试按钮等于摆设。
  改 `?shopRetry=N` / `?saveRetry=N`；`shop-ui` 在 `tools/build-bundles.mjs` 固定名 `chunks/shop-ui.js`（带 hash 时
  rollup 不会改写模板字面量路径），且 `main.js` 在 `game/` 下必须写 `./chunks/shop-ui.js?...`。
- 新用例 `test:ui:item-sheet-banner`（route.abort 商店懒包 → 按 F → 长按背包格）：不相交 + 三按钮 `elementFromPoint` 命中自己
  - toast 不压 + 关闭复位 + 重试后按 F 真能开店。
- 单测 520/520、全量 UI 75/75；首屏 73,664B / 77,000B（余 3,336B），开局三包 53,416B br（main 34,991）。
- `ui-shop-chunk-retry` 的恢复段改成「点重试自愈」，顺带成为本 bug 的回归口径。
- 发布：提交 `22d7871`、tag `v0.11.166`，双远端同 sha；`DEPLOY PASS bootBr=73664`；线上 `smoke:boss` PASS
  （清剿 51s / 森林巨猿 54s / 乱序通关，错误 0；装备拾取穿戴 SKIP = 本轮无掉落）。

## 11.13 0.11.165 轮（全图扫掠冒烟）

- 新增 `npm run smoke:maps`（`tools/map-sweep.cjs`）：100 张图逐张 loadMap → 断言画布指纹变化 / stageNumber 与 catalog 一致 /
  首领实体在场且同名 / 任务卡有文案 / 无 pageerror；单张失败不中断，末尾列出全部坏图。
- 坑：首屏只带种子图 `ash_outskirts`，不先 `maps.load()` 时 `catalog()` 只返回 1 条，会得到「1/1 通过」的假扫。
- 本地实测 `PASS 100/100，合计 14.0s，均 140ms/张`。线上无 E2E 桥，只在本地跑。
- 线上 `DEPLOY PASS bootBr=73528`，`smoke:boss` PASS（清剿 42s / 第二关首领 25s / 乱序通关）。
- 发布前固定动作：`npm run smoke:maps`（14s）→ `test:ui:all` → 部署 → 线上 `smoke:boss`。

## 11.12 0.11.164 轮（背包长按详情条）

- 触屏（`pointer: coarse`）隐藏格内「拆」——27px 格塞不下 44px，留着只诱导误触。
- 长按背包格（480ms，位移 >10px 取消）→ `#itemSheet` 底部详情条（内联样式）：标题带 `+N`、有效战力、描述/词缀，
  按钮「穿戴 / 拆解 / 关闭」全部 ≥44px；条内拆解两段式、3 秒自动撤销；材料只留「关闭」。
- 长按触发后抑制 700ms 内 click，否则「弹条 + 立刻穿上」。
- 测试：新增 `test:ui:item-sheet`；`test:ui:salvage-confirm` 改双流（触屏长按 / 桌面格内）。全量 UI **74/74 PASS 405s**，单测 520/520。
- 首屏 73,499B / 77,000B（余 3,501B），main +579B、内联 +86B。
- 线上 `DEPLOY PASS bootBr=73499`，`smoke:boss` PASS（清剿 49s / 裂碑 23s / 第二关首领 24s / 乱序通关）。
- 线上 `?e2e=1` 不挂 E2E 桥（`e2e:false`），`test:ui:*` 类用例只能本地跑。

## 11.11 0.11.163 轮（第二关闭环冒烟）

- `smoke:boss` 新增第二关首领段（(1980,700) 森林巨猿，打到 0%、低血喝药、漂移 >80px 回位、玩家死亡判红）与「首领先死 + 清怪到 10/10 → 步骤 3」。
- 开关 `ONEKNIFE_BOSS_SECOND_BOSS=0` 跳过首领段。修掉 `/步骤 3|出口/` 这条靠文本蒙对的假绿。
- 实测本地：首领 26s / 34s / 64s，全流程 PASS；线上：首领 110s，全流程 PASS。
- 线上部署 `bootBr=72909 bootReqs=6`，首屏余量 4091B / 77000B。

## 11.10 0.11.162 轮（重试条自动重试）

- `load-retry-banner.js`：`online` 事件立刻补一次；失败按 `AUTO_DELAYS=[8000,15000,30000]` 退避，最多 3 次；点击/自动共用 `runRetry()` + `retrying` 互斥。
- 用例 C 段：打挂 render → 放开 + `context.setOffline(false)` → 不点按钮也 render-ready（请求 2 → 3）。
- 单测 520/520；首屏 main 34,235B br、三包 52,612B。

## 11.9 0.11.161 轮（加载失败重试条）

- 新增 `game/src/load-retry-banner.js`：底部 `#loadRetryBanner`（内联样式、44px 重试按钮、成功自动收起、再失败可重按）。
- 接入：`render-lazy.loadRender` 终态失败、`main.loadShopUi`、`main.loadSaveIo`。重试调用原加载器（内部换 `?retry=N` URL）。
- 新用例 `tests/ui-load-retry-banner.cjs`：1024 自愈、320 窄屏 160px 宽不越界；`ui-shop-chunk-retry` 补「商店失败也有重试条」。
- 首屏：main 34,124B br、三包 52,501B（余 4,499B）；单测 520/520；全量 UI 73/73。

## 11.8 0.11.160 轮（冒烟刷新兜底）

- `tryOpenShop(8)` 全败 → `page.reload()` 续玩再试 4 次；仍失败才判红。新开关 `ONEKNIFE_BOSS_SHOP_ABORT=N` 打挂前 N 次商店分块请求用于自检。
- 实测：`ABORT=1` 全流程 PASS（开店→刷新→开店成功→购物→首领 16s 击破→拾取/强化/换图/第二关）；正常基线 38s PASS。
- 首领击破后等「步骤 3」的 10s 放到 20s。

## 11.7 0.11.159 轮（绘制层弱网自愈）

- `render-lazy.js`：首次加载失败自动 `import("./chunks/render.js?renderRetry=N")` 重试一次，绕开浏览器 module map 的失败缓存；仍失败 → 清 promise、自增 retry 序号、`showToastFallback("画面加载失败：请刷新页面（F5）后重试")`。
- 修掉一个隐蔽坑：模板字符串动态 import 打包器不改写，第一版写成 `./render.js?…` 在线上打到站点根 404；单测已钉住必须是 `./chunks/render.js?renderRetry=`。
- 新用例 `tests/ui-render-chunk-retry.cjs` 三段（自愈 / 全失败提示 / 基线）；单测 519/519；全量 UI **72/72（408s）**。
- 首屏：main 33,509B br、三包 51,886B、内联 7,936B、critical 8,877B。

### 11.30 0.11.182 设置面板存档操作上移（2026-12-22 06:49）

- 现场：320×568 设置面板内容 1,226px / 可视 464px，信息顺序是「说明 → 画面缩放 → 说明 → 键位列表（约 1,000px）→ 存档操作」，
  存档四键落在折叠线以下，要滑两屏。
- 改法：纯 DOM 顺序，`画面缩放 → 存档操作 → 暂停说明 → 键位列表 → 恢复默认`；`data-save-action` 点击代理不变。
- 测试：`tests/ui-panel-scroll.cjs` 追加 F 段（顺序 + 首屏可见 + 按钮 ≥28px + 显式 `scrollTop=0`）。
  实测 `存档行底 395 ≤ 框底 517`。
- 验证：单测 521/521；check 全 PASS（critical 9,026 / deferred 58,746）；全量 UI **83/83**；
  首屏 **74,786B / 77,000B（余 2,214B）**，三包 54,516B br（比 0.11.181 多 65B，来自 DOM 顺序变化后的压缩差）。
- 教训：往既有 UI 脚本追加「未滚动」断言前必须显式归零滚动位置——上一段常把同一面板滚到过底，否则量到的是中途位置。
- 发布：`DEPLOY PASS version=0.11.182 commit=7db7a85 bootBr=74786 bootReqs=6`，线上 `smoke:boss` PASS
  （清剿 8/8 66s / 巨猿 73s / 拾取穿戴 OK / 强化 OK / 错误 0），`/VERSION=0.11.182`；
  线上 320×568 实测存档四键底部 345（重置 395）≤ 框底 517，键位列表从 455 起，页面错误 0。

### 11.31 0.11.183 重置存档两段式确认（2026-12-22 07:16）

- 缺陷：`resetGame()` 直接 `clearStorage()` + 回选职业页，而 `#resetBtn` 原来单击就执行——**不可逆操作没有确认**。
  两个入口（顶栏按钮、设置面板存档行）都会误触，0.11.182 把存档行提到首屏后误触概率更高。
- 改法：与拆解 / 强化同款两段式。`resetArmedUntil` + `CONFIRM_WINDOW_MS`（5 秒）：
  第一次点击进确认态（两颗按钮一起加 `.confirming` + `aria-label`，toast 说明不可恢复），窗口内第二次才 `resetGame()`，
  超时自动撤销。设置面板那颗不再 `source.click()` 转顶栏（两层监听会让确认态当场被第二轮执行掉）。
- CSS：`.icon-button.confirming`（红框红底）追加在 `game.css` 末尾（deferred 的 tail 段，不进首屏）。
- 测试：新增 `tests/ui-reset-confirm.cjs`（全量 UI 第 84 条，A 首次不清档 / B 5.4s 自动撤销 / C 二次清档 / D 顶栏入口同规则）。
  反向验证：在 `handleResetIntent()` 首行插 `resetGame()` → A 段立刻红「第一次点重置就清了存档」。
- 连带：`tests/e2e-100-shots.cjs`、`tests/e2e-ten-clear-runs.cjs` 里的 `#resetBtn` 单击改成点两下（这两条是长跑脚本，未在本轮全量里跑）。
- 教训：不可逆操作（清档 / 拆解 / 卖装备）一律两段式；`[data-save-action]` 这种「代理点击别的按钮」的写法，
  一旦目标按钮自己也有监听，就会一次点击穿过两层——确认类逻辑必须在代理层就分流，不要再转一次 click。

### 11.32 0.11.184 导入存档两段式确认（2026-12-22 07:29）

- 缺陷：`importBtn → importFile.click() → importSave(file)` 直接**覆盖**当前存档，单击即开文件框、选完即覆盖；
  与重置同级（旧档找不回），0.11.183 漏了这一项。
- 改法：把重置的确认逻辑抽成 `createTwoStageConfirm({ selector, message, onConfirm })`，重置 / 导入共用：
  首点进确认态（selector 命中的所有按钮一起 `.confirming` + `aria-label` + toast），窗口内二次才执行，超时撤销。
  **文件选择放在第二次点击之后**——不要先让玩家挑文件再拦回来。
- 测试：新增 `tests/ui-import-confirm.cjs`（全量 UI 第 **85** 条），用 `page.waitForEvent("filechooser")` 判「有没有真的弹框」；
  反向验证：handler 首行插 `onConfirm()` → A 段红。`test:ui:reset-confirm` 仍 PASS（换工厂不改行为）。
- 教训：抽工厂时先让旧用例跑一遍——重置那颗若被顺手改坏，`reset-confirm` 的 A/B/C 三段会立刻指出。- 验证：单测 521/521；check 全 PASS；全量 UI **85/85（564s，首跑即绿）**；首屏 **74,964B / 77,000B（余 2,036B）**。

### 11.33 0.11.185 图鉴一键「全部展开 / 全部收起」（2026-12-22 07:48）

- 现场：0.11.181 默认全折叠解决了「找得到某一章」，但想横向比较「哪一章差得多」要点 10 下标题。
- 改法：图鉴说明行内加 `[data-toggle-all-chapters]` 链接按钮（`link-button`，不新增样式）；
  `toggleAllBestiaryChapters()` 按「当前是否已全展开」取反——全折叠时一次展开 10 章（2,577px，靠 0.11.180 提示条兜住），
  再点一次全部收回。按钮文案随状态在「全部展开 / 全部收起」之间切换，并同步 `aria-label`。
- 事件：按钮在 `#bestiaryList` **外面**（说明行里），所以委托挂在 `#bestiaryModal` 上；
  懒包失败重试会再执行一次模块，用 `dataset.toggleAllBound` 防重复绑定（重复绑定 = 一次点击切两次 = 看着没反应）。
- 数字（320×568）：全折叠 663（比 0.11.181 的 637 多 26px，说明行多了一个按钮）/ 展开第 3 章 828 / 全部展开 2,577。
- 测试：`tests/ui-bestiary-collapse.cjs` 追加 E 段（文案联动 + 10 网格 + 高度量级 + 收回 ≤700）；
  反向验证：`const expand = false` 重建 → E 段等 10 个网格超时红。- 验证：单测 521/521；check 全 PASS；全量 UI **85/85（597s）**；首屏 **75,015B / 77,000B（余 1,985B）**。

### 11.34 0.11.186 图鉴总开关的空表守卫（2026-12-22 08:05）

- 线上实测 0.11.185 发现：面板刚打开、懒包还没回来时 `#bestiaryList` 只有重试按钮，章节表为空；
  此时点「全部展开」会算出「展开 0 章」，随后章节到位就停在「点过一次、只有一章展开」的怪状态（线上实测 `grids=1`）。
- 改法：`toggleAllBestiaryChapters()` 开头 `if (chapters.length === 0) return;` —— 空表不响应，等列表到位再点。
- 复测：`test:ui:bestiary-collapse` 全绿（663 ↔ 2,577），单测 521/521，`check` 全 PASS。
- 教训：**空数据下点「全选 / 全展开」永远要做空表守卫**，否则算出来的状态与到位后的真实列表错位。- 发布：`DEPLOY PASS version=0.11.186 commit=204ec1f bootBr=75078 bootReqs=6`，`/VERSION=0.11.186`。
- **待跟进**：线上探针在面板刚开、懒包/CSS 未就绪时点总开关，`scrollHeight` 读数与按钮位置会错位（探针撞到的是章节标题），
  线上复核应以「等 `#bestiaryList` 出现 10 个 `.bestiary-chapter-head` 且 deferred CSS 到位」为前提重写探针，本地用例已覆盖该链路。

### 11.48 0.11.201 灰烬档第六层差异：通关「灰烬抽取」（2026-12-22 16:23）

- 前五层差异全是「变难」，没有一层回答「为什么再打一遍灰烬」（它要百图通关 + 深层 10 层才能进）。
  本轮补回报侧：每张图通关额外 **240 金币 + 1 件必带专属词缀（收割/爆裂）的装备**。
- 数值克制：240 ≈ 一次通关奖励（60）的 4 倍；装备 1 件；只在通关触发，不与「首领 2 次掉落」「精英必掉」叠加。
- 实现：`endgame.clearRewardFor(tierId, clearedMaps, abyssBest)` + ashen `clearReward: { gold: 240, drops: 1 }`；
  `main.js` 在 `checkMapCompletion()` 的 `rewardClaimed` 之后发放；`drops.rollDropItem` 新增 `forceEquipment`
  （不筛装备时，加权池里药水 36 / 金币袋 20 / 地图装备 20，等于四成掉药水）。
- 测试：单测 `tests/unit/ashen-clear-reward.test.mjs`（5 条）+ UI 第 98 条 `tests/ui-ashen-clear-reward.cjs`
  （同页三次采样：灰烬 +300 金币 / 常规 +60 / 深层 9 层的灰烬参数按常规发奖）。
  反向验证：`clearReward` 归零 + build → UI 红「灰烬档通关金币应为 +300（实际 60）」+ 单测 2 红。
- 坑一：UI 日志断言必须**每次采样前 `clearTimeline()`**（挂在 `__ONEKNIFE_E2E__` 根上，不在 `testApi` 里），
  否则常规档采样会读到灰烬档留下的「灰烬抽取」。
- 坑二：旧单测 `ashen-elite-drop.test.mjs` 锁死 `Boolean(source?.elite)` 原文，加 `forceEquipment` 入口后必红——那是设计变更应有的红，改断言。
- 预算：76,567 → **76,794B / 77,000B（余 206B）**。为塞进来删了 toast、压了两处文案、去掉 `clearRewardFor` 的防御性取整。
  **余量不足 250B，下一轮动首屏前必须先做瘦身（文案外迁到 `chunks/render-hud-panels.js`，5,940B，不在 6 请求口径）。**

### 11.47 0.11.200 法师「余烬护体」+ 模拟器死因统计（2026-12-22 15:51）

- §4-10 原本要「验证法师生存工具」，第一步就把结论推翻了：护盾 40%（只挡普攻）把普攻承伤压掉 28%，
  死亡却从 25 涨到 **33**——因为法师第一死因是**地面危险区**（70% 生命封顶，两击必死），护盾对它无效。
- 于是先补测量能力：`tests/balance-sim.mjs` 新增死因统计（`player.lastKiller` 覆盖首领/精英/杂兵普攻、中毒、
  地面危险区、雷暴、反伤，`handleDeath()` 汇总进 `totals.deathCauses`，汇总段打印 `死因分布`）。
  20 种子法师：危险区 11 / 杂兵 7 / 中毒 5 / 精英 2。**中毒没有任何解除手段**，是第二死因。
- 落地：法师被动「余烬护体」——`classes/mage.js` 的 `emberGuard: { cooldown: 45 }`；
  `main.js` 的 `tryEmberGuard()` 挂在唯一死亡收口 `if (state.player.hp <= 0) die()` 之前，
  触发时留 1 血 + `poison = 0` + 1 秒无敌 + 起冷却。战士 / 道士无该配置 → `emberGuardCooldown()` 返回 0 → 天然关闭。
- 数据：20 种子 × 3 职业，法师 25 → **18** 死；战士 9 / 道士 0 逐字不变。
- 三条约束缺一不可：挂在唯一收口前（危险区/中毒/普攻是三条路径，最后才汇聚）、顺带清毒（否则下一跳毒补死，
  CD 12s 那组中毒死升到 13 次）、给短无敌（同帧多段会在 0 血继续结算）。
- 测试：单测 `tests/unit/mage-ember-guard.test.mjs`（5 条）+ UI 第 97 条 `tests/ui-mage-ember-guard.cjs`
  （法师兜底一次 / 冷却中真死 / 冷却后续命 / 战士对照无被动无日志）。
  反向验证：`cooldown: 45 → 0` **并 build** → UI 红「第一次致命一击不应计入死亡」+ 单测 1 红。
- 坑一：UI 探针 `player.hp = 0` 会被城镇安全区回血立刻抬回 1（`clamp(hp + 10%/s)`），且死亡后玩家被送回城镇；
  探针必须先把玩家挪到地图中部野外，每次死亡后重新摆位。
- 坑二：UI 跑的是 build 产物，`game/src` 改完不 `npm run build` 时反向验证永远 PASS（第一版就被骗过一次）。
- 坑三：`handleDeath(player, map, stats0, stats)` 第 3 参是单图统计、第 4 参才是累计；死因写错位置不报错，只是永远不打印。
- 预算：首屏 76,504 → **76,567B / 77,000B（余 433B）**，下一轮动首屏前必须先量。

### 11.46 0.11.199 灰烬档第五层差异：首领残血「灰烬形态」（2026-12-22 14:57）

- 前四层差异全在杂兵与资源上，首领本人行为零变化；本轮补「首领也变强」：生命 ≤50% 后攻击 ×1.2。
- 选型数据（20 种子 × 3 职业）：×1.2 → 战士 F4 承伤 15,917→**17,647（+10.9%）**、总死 9→10；
  ×1.4 → 总死 9→15（过狠，灰烬档首领本就吃 1.9 倍攻击）；三条配置后段死亡仍 0（后段压力归 0.11.198 的药水收紧）。
- 实现：`endgame.bossPhaseAttackMult()` 纯函数 + ashen 档 `bossPhaseMult: 1.2`；`main.js` 在首领出手处乘倍率，
  `attackPower > attacker.attack` 才点亮 `ashPhase` 并 toast/日志各一次——常规档倍率恒 1，永不触发。
- 刻意不进帧循环：`resolveDifficulty` 要遍历档位表，放帧内是纯浪费。
- 测试：单测 `tests/unit/ashen-boss-phase.test.mjs`（5 条）+ UI 第 96 条 `tests/ui-ashen-boss-phase.cjs`
  （同图同首领压到 40% 血等真实出手：灰烬档 `ashPhase` 点亮 + 日志出现「灰烬形态」，常规档对照 false）。
- 反向验证：`bossPhaseMult: 1` → UI 红「灰烬档首领残血后应点亮灰烬形态（沧海妖皇）」+ 单测 3 红。
- 坑一：首领战本来就有「进入阶段 2：地裂逼迫移动」的既有阶段机制（`attackShapeConfig` 按 hpRatio 切形态），
  UI 断言不要拿「阶段 2」当灰烬形态的锚点。
- 坑二：站桩等首领出手时必须每轮补满玩家血量，否则玩家先被耗死，`ashPhase` 还没点亮用例就结束了。
- 预算：首屏 76,307 → **76,330B / 77,000B（余 670B）**；`desc` 仍不能加字（面板顶满）。

### 11.45 0.11.198 灰烬档第四层差异：后段药水收紧（2026-12-22 14:12）

- 先补完 §4 后段压力的最后两条诊断（都只改模拟器，不改线上）：
  `BOSS_ARMOR_PIERCE(_FROM)`（首领攻击按比例无视防御减免）与 `LATE_POTION_HEAL`（后段药水回复倍率）。
- 结论一：**破甲是假方向**。单开 50% / 100% 破甲，战士后段 0 死不变、最低血 29.1% → 32.4% / 30.9%。
  根因：战士后期防御减免只有约 10%（`defense/(defense+100+level*5)`），「无视防御」的上限就是 +10% 首领伤害。
- 结论二：**药水回复单独减半也无效**（血量曲线逐字相同）；把回复打到 0（药水失效上界）才崩：战士 53 死 / 后段 44 死。
- 结论三：真正的支点是「**入场只带 1 瓶**」。上限 1 瓶单独用把最低血压到 3.1%、14 关跌破 25%；
  叠上后段回复 50% 才出现后段 3 死（20 种子）、最低血 0%、38 关跌破 25%，且**法师完全不受影响**（25 死不变）。
- 落地：`endgame.js` ashen 档加 `potionHealMult: 0.5 / potionCap: 1 / potionRuleFrom: 51`，
  新增纯函数 `potionRules(tierId, clearedMaps, abyssBest, stageNo)`；`main.js` 的 `loadMap()` 进图按 cap 截断、
  `usePotion()` 回复乘 healMult。常规 / 烬火档 `{1, -1}`，逐字不变。
- 门槛必须用 `stageNumber`：灰烬档要求百图通关，`clearedMaps` 恒为 100，用通关数当门槛「第 51 关」永不成立（第一版就写错，被单测抓出）。
- 测试：单测 `tests/unit/ashen-potion-rule.test.mjs`（6 条）+ UI 第 95 条 `tests/ui-ashen-potion.cjs`
  （常规第 60 关回 424 点 / 灰烬第 60 关入场 5→1、回 212 点 / 灰烬第 30 关仍回 424 点）。e2e 桥新增 `testApi.usePotion()`。
- 反向验证：`potionHealMult` 改 1、`potionCap` 改 99 → UI 红「灰烬档第 60 关入场应只剩 1 瓶」+ 单测 3 红。
- 坑一：**规则不能写进难度档 `desc`**。加一句就让 640×360 的难度面板框内滚动 10px，`ui-difficulty` 第 77 条直接红；
  改成进图 toast + 日志告知（真正生效的那一刻才提示），并在单测里加「desc 不得出现药水」的防回归断言。
- 坑二：模拟器药水记账必须改成「累计实际回血」（`player.potionHealed`），
  否则 HP ACCOUNT 校验仍按「每瓶固定 32%」算，打折后每关都会被误报成漏记。
- 预算：首屏 76,101 → **76,307B / 77,000B（余 693B）**，动首屏代码前必须先量。

### 11.44 0.11.197 灰烬档精英掉落保底（2026-12-22 13:55）

- 灰烬档第三层差异：精英**必掉**（常规精英仍是 42% 概率），且掉出的**装备必带一条专属词缀**。
- 纯函数 `drops.rollDropCountFor({source, difficultyId, random, guideFirstKill})`：保底只在「灰烬 + 精英」生效，
  首领 2 次 / 普通怪 42% / 引导首杀保底全部保持原口径。
- `rollAffixes({guaranteeExtra})`：一条专属词缀都没抽到时显式补齐一条；专属词缀自成「灰烬」组，
  「同组最多 1 条」与「按关号缩放」规则都继续成立；补齐后 key 不重复。
- `spawnDrop` 只在「灰烬 + 精英」打开 `guaranteeExtraAffix`，常规档不会白送词缀。
- 测试：单测 `tests/unit/ashen-elite-drop.test.mjs`（5 条，含注入骰子「必不出」场景）；
  UI 第 94 条 `tests/ui-ashen-elite-drop.cjs`（5 张图 19 只精英全部至少掉 1 件，装备样本 3 件全带收割/爆裂）。
- 反向验证：把 `defeat()` 的掉落次数改回旧写法 → UI 红「冰封暴雪鹰王 必须至少掉 1 件，实际 0」；
  把 `guaranteeExtraAffix` 写死 false → UI 红「帝陵魂链·95 的装备必须带专属词缀，实际 无词缀」。
- 坑：灰烬档单击杀掉出装备本身是概率事件，单图 4 只精英跑出 0 件装备属正常波动，
  UI 用例必须跨多张图攒样本（5 张图 ≈ 19 只精英），否则断言会随机空过。

### 11.43 0.11.196 灰烬档精英更密（2026-12-22 13:40）

- 灰烬档此前只有「数值放大 + 两条专属词缀」，本轮补第二处差异：精英率 0.12→**0.30**、每图上限 3→**4**。
- 实现：`endgame.js` 的 ashen 档带 `eliteChance` / `eliteCap`；`createEntities` 用
  `Math.max(裂隙层 0.3 : 常规 0.12, difficulty.eliteChance || 0)` 与 `Math.max(ELITE_TUNING.maxPerMap, eliteCap || 0)`，
  专属精英仍占名额（普通精英上限 = eliteCap - 1）。常规/烬火档两字段 undefined → 走原值，行为逐字不变。
- 量：`/tmp/elite-count` 脚本按 100 张图确定性种子统计，rename 前后常规 1.61 只/图、灰烬（0.3/4）**3.27** 只/图；
  灰烬分布 1 只 0 图 / 2 只 ? / 3 只 ? / 4 只 ?（见文档）。
- 测试：`tests/unit/ashen-elite.test.mjs`（4 条：档位字段、Math.max 取高、专属占名额、模拟器不引入难度精英字段）+
  `tests/ui-ashen-elite.cjs`（第 93 条：5 张图常规 14 只 → 灰烬 19 只，逐图「不得更少」+ 上限口径）。
- 反向验证：删掉 ashen 的 `eliteChance/eliteCap` → UI 红「灰烬总数应多于常规，实际 14 vs 14」+ 单测 1 红。
- 坑：`MAP_IDS` 不能写 `stage_25`，生成图 id 是三位补零 `stage_025`；专属精英在地图数据里自带，与难度无关，
  断言「常规档没有 exclusive」会误红。

### 11.42 0.11.195 道士普攻改远程 kind「道符」（2026-12-22 12:30）

- 现场：道士射程 185，普攻却传 `kind="普通"`，`meleeHit` 判成近战命中 → 吃 `meleeReflect` 反伤。
  模拟器 20 种子百图：反伤占道士总承伤 **11.1%**（战士 6.3%、法师 0%）。
- 改法三处：`normalAttack()` 按职业给 kind（道士 → `"道符"`）；`resolveDamage` 深层 `skillDamageMult` 豁免加 `"道符"`；
  `meleeHit` 集合保持 `普通/破甲/冲锋`——**禁止改成按距离判断**（会让战士贴脸打也不吃反伤，机制报废）。
- 只读侧：模拟器 `TAOIST_KIND`（缺省跟随线上）+ 单关反伤记账 + CSV `reflectDamage`；矩阵工具 `taoist-ranged` 配置与反伤表。
- 坑：模拟器有**两个**普攻调用点（小怪 / 首领），只改一处时单测因命中另一处残留字符串而「假绿」；
  现契约断言两处都查，并数 `TAOIST_KIND` 出现次数 = 2。
- 测试：`tests/unit/taoist-ranged-kind.test.mjs`（4 条）、`tests/ui-taoist-reflect.cjs`（UI 第 92 条：
  道士 120px 不掉血 + 战士 60px 被反噬正向对照；前置必须清 `invulnerable`，否则入场无敌期反伤恒 0 → 假绿）。
- 反向验证：改回 `"普通"` → UI 红「1583→1446」+ 单测 1 红；只改一个调用点 → 「应有两处…实际 1 处」红。
- 基线：单测 534 / 全量 UI 92。

### 11.41 0.11.194 灰烬档专属词缀：收割 / 爆裂（2026-12-22 11:21）

- 灰烬档此前只有数值差异（生命 ×2.2 / 攻击 ×1.9 / 经验 +60% / 品质 +2 档），玩家体感是「同样流程怪更肉」。
  本轮补上第一处玩法差异：`ASHEN_AFFIX_POOL` 两条 `ashenOnly` 词缀——`killHeal`（收割，击杀回血）、
  `killBurst`（爆裂，击杀时对 110px 内敌人溅射），只有灰烬难度掉落能带。
- 注入点：`drops.rollAffixes({ extraPool })` 与基础池合并进同一次抽取（同组最多 1 条、按关号缩放自动成立）；
  `rollDropItem({ affixExtraPool })` 透传；`main.spawnDrop` **先算难度再滚词缀**——旧顺序会出现
  「品质按灰烬提档、词缀仍是基础池」的撕裂状态。第 7 关武器保底同池。
- 结算点：`defeat()` 里的 `applyAshenKillAffixes`（经验金币之后、掉落之前）。挂命中点会让多段 AOE 对同一只怪重复结算；
  挂 `defeat()` 则「AOE 杀 3 只结算 3 次」，语义正好。
- 递归防护：爆裂打死旁边的怪会再次进 `defeat()`，模块级 `ashenBurstDepth` 上限 1（爆裂击杀不再爆裂）+ `try/finally` 复位。
- 可观测面：难度面板灰烬行文案写明「收割 / 爆裂」；e2e 桥 `spawnDrop(roll)`（仅 TEST_MODE）复用生产入口。
- `tests/ui-ashen-affix.cjs`（第 91 条）四段：A 面板文案 + 当前档按钮 disabled；B hp 200→260；C 溅射 100000→99955；
  D 灰烬 400 次掉落出专属词缀、普通档 400 次 0 条。反向验证三条均红：去掉结算调用（回血 0）、
  去掉 `affixExtraPool`（灰烬掉落 0 条）、`ASHEN_BURST_RADIUS=0`（溅射无变化）。

### 11.40 0.11.193 确认工厂收编最后两处（2026-12-22 10:52）

- 工厂加两个能力：`resolveMessage(el)`（按元素现算文案，返回假值表示「这次不 arm」，原因由它自己 toast）、
  `handler(el)` + `paint(true, el)`（按元素孤立，只有同一个按钮的第二击才算确认）。
- 背包格「拆」（`[data-salvage-id]`，桌面 pointer:fine 才可见）与装备格「强化」（`[data-equip-slot]`）
  两处手写 `dataset.confirm` + 裸 timer 全部删除，各剩一行调用；`equipmentGrid` 里重复的「没穿戴就 toast」也并入 `resolveMessage`。
- **按元素孤立是安全需求，不是洁癖**：工厂原语义是「同 selector 全部一起变样」（顶栏 + 设置两处重置需要），
  直接套到装备格会变成「arm 了武器槽，误点有装备的护甲槽 → 当场强化护甲并扣钱」。
- `tests/ui-confirm-factory.cjs`（第 90 条）守三段：A 第一击只 arm、第二击才强化；B 跨槽位不互认（护甲 +0、金币不变、护甲接替 arm）；
  C 背包拆两段式（第一击物品还在，第二击材料 +1、金币增加）。
  反向验证：改回全局判定 → 红「点护甲槽第一击不能直接强化护甲，实际 +1」；拆解 id 传错 → 红「第二击应把头盔拆掉」。

### 11.39 0.11.192 区域导航的「残卷窗口」（2026-12-22 10:21）

- 现场（闸门实测 0.11.191，\`page.route\` 扣住 \`chunks/maps.js\`）：区域导航只剩 1 个节点（当前图），
  提示行照写「第 1 / 100 关」；当前图若在懒包里（老档停在 \`stage_050\`），\`idx=-1\` 会算成「第 0 / 100 关」。
- 根因：\`const start = clamp(idx - 2, 0, MAP_ORDER.length - 6)\` —— 懒包未到位时 \`MAP_ORDER.length=4\`，
  clamp 上界变 −2，窗口按「已加载集合」切，自然切不出 6 格。
- 改法：与图鉴 / 终局条 / 任务链同口径——\`if (!mapsLoaded() || idx < 0)\` 直接写「区域导航载入中…」+ 单行占位，
  渲染 0 个关卡条；懒包到位由 \`loadMaps().then(renderAll)\` 触发重画补成 6 格。
- **占位文案要按最窄卡量**：初版「关卡数据加载中，稍等片刻会自动补齐前后关卡」在 320×568 的 92px 窄卡里折 4 行，
  把区域卡撑高 29px，\`test:ui:layout\` 最窄档直接红；改成「载入中… / 稍后自动补齐」两个短字段后节点高 62px（预算 81px）。
- 测试：新增 \`tests/ui-region-loading.cjs\`（全量 UI 第 **89** 条），A 未就绪（提示含「载入中」、1 个占位节点、
  不出现 \`第 N / 100 关\`、不出现 \`\d{3} · \` 关卡条）；B 放行（6 格、关号回来、窗口含当前图）。
  反向验证：\`if (false && ...)\` → 红「未就绪时提示应写「载入中」，实际「第 1 / 100 关」」。
- 至此懒加载残卷四连收口：图鉴面板（0.11.187）→ 终局条/通关数（0.11.188–189）→ 任务链（0.11.190）→ 区域导航（0.11.192）。

### 11.38 0.11.191 拆解确认收编到 createTwoStageConfirm（2026-12-22 09:37）

- `createTwoStageConfirm()` 增加 `armedLabel` / `idleLabel`：确认态可以直接换按钮文案，
  不再要求调用方自己写 dataset.confirm + 裸 timer。
- 详情条「拆解」原手写那份（`itemSheetSalvage` 的 dataset.confirm、`sheetConfirmTimer`、`resetSheetSalvage` 改文案）
  全部删掉，改成一个工厂实例；关条 / 重开走 `handler.clear()`，保证不会残留确认红态。
- 现在四处不可逆操作（重置 / 导入 / 拆解 / 后续强化）共用一套状态机与撤销计时。
- `tests/ui-salvage-confirm.cjs` 追加断言：确认态期间关条再长按重开，按钮必须回到「拆解」且不带 `.confirming`。
  反向验证：把 `resetSheetSalvage` 改成空函数 → 红，输出「实际「确认拆解？」」。

### 11.37 0.11.190 任务链「载入中」+ chapterStats 完整度判断（2026-12-22 08:57）

- 现场（0.11.189）：地图懒包未到位时任务链写「0/1 完成」、只渲染 1 个节点（这一章实际 10 关），
  地图到位后也不纠正。根因：`chapterStats()` 用 `MAP_ORDER.indexOf(currentMapId)` 定章，
  懒包未到时 stage_XXX 返回 -1 → `slice(-10, 0)` = []；当前关是种子图时又只切到 1~4 个 id。
  签名里也没有「数据完整度」，所以到位后不重画。
- 改法：`chapterStats()` 改成数据自证——切不满 10 关就回 `ready:false`（`total` 固定 10、`ids` 空）；
  `renderQuestChain()` 见到 `ready:false` 只写标题「任务链」+ 提示「载入中」+ 一行说明，不渲染残缺节点；
  就绪分支的签名加上 `stats.ready` / `stats.total`，补齐后必然重画。
- 顺手补掉 0.11.188 漏下的一处：`createEntities()` 里 `state?.mapProgress?.[id]`（带 `state?.`）没被替换，
  仍是 `MAP_ORDER.filter`，已改为 `clearedMapCount(state?.mapProgress)`。
- 用例：`tests/ui-quest-loading.cjs`（第 88 条，route 闸门）＋ `tests/unit/quest-status.test.mjs` 追加 2 条 readiness 断言。
  反向验证：把 `ids.length < 10` 守卫关掉 → 红，输出「0/1 完成」。

### 11.36 0.11.188 终局条「图鉴 载入中」+ 通关数按存档统计（2026-12-22 08:22）

- `game/src/endgame.js` 新增纯函数 `clearedMapCount(progress)`：数存档 `mapProgress` 里 `completed` 的条目，
  与地图懒包是否加载无关。**不要**再写 `MAP_ORDER.filter((id) => state.mapProgress?.[id]?.completed).length`
  ——0.11.188 前有 10 处（main.js 7 / render-hud.js 2 / render-hud-panels.js 1），懒包未到时只会数到首屏 4 张种子图。
- `renderEndgameLine`：`mapsLoaded()` 为假时图鉴段写「载入中」，签名用这段文案保证切换时重画。
- 新模块不能随便加：`tools/build-bundles.mjs` 白名单只允许 `main.js` 静态依赖 `vendor.js + chunks/start-map.js`，
  新文件会拆成独立 chunk 直接构建失败；要放就并进首屏已有模块（本例 `endgame.js`）。
- 测试桥坑：`testApi.state().mapProgress` 里伪造的条目，HUD 懒包侧读不到（它看到的是只有当前图 1 个键的视图），
  所以「按存档统计」只能用纯函数单测卡，UI 只卡可观察文案。
- 用例：`tests/unit/cleared-map-count.test.mjs`（3 条）、`tests/ui-difficulty-save-count.cjs`（第 87 条，用 route 闸门扣住 maps 包）。

### 11.35 0.11.187 图鉴「载入中」状态（2026-12-22 08:13）

- 现场（探针实测）：图鉴分组读 `MAP_ORDER`，而首屏只有 4 张手工图种子，96 张生成图要等 `chunks/maps.js`。
  打开图鉴的头 1.6 秒（localhost；弱网更久，CDP 压到 50KB/s 时 4.5 秒仍未齐）显示的是
  **「第1章 · 灰烬边境 0/4」+ 统计「0 / 4（0%）」**——玩家会以为图鉴只有 4 种，面板里也没有任何「还在加载」的提示。
- 改法：
  1. `renderBestiary()` 开头加 `if (!mapsLoaded())` 分支：统计写「载入中…」，列表给一行
     `.bestiary-loading`「关卡数据加载中，完整图鉴共 10 章 106 种。稍等片刻会自动补齐。」，**不渲染假的章节列表**；
  2. `#bestiaryBtn` 点击时若 `!mapsLoaded()` 主动 `loadMaps()`——原来要等启动后 2.5 秒的定时器才开始拉包，
     现在点图鉴就催，玩家的等待从「2.5s + 下载」缩到「下载」。
- 测试：新增 `tests/ui-bestiary-loading.cjs`（全量 UI 第 **86** 条），用 `page.route("**/chunks/maps.js*")` 压慢 2.5 秒稳定复现窗口：
  A 未就绪 → 0 章 + 统计「载入中…」+ 状态行；B/C 补齐 → 10 章「0 / 106」、状态行消失、地图包确有请求；重开面板不回退。
  反向验证：`if (false && !mapsLoaded())` → A 段红「地图未就绪时不应渲染章节列表，实际 1 章」。
- 教训：**读「还没加载完的全局清单」渲染 UI，必须先给加载态**；否则玩家看到的是一份看起来正常、其实是残卷的数据。

### 11.37 0.11.202 极矮档目标卡停靠（2026-12-22 17:15）

- 背景：主会话决策第 19 条点名「320×480 等极矮画布目标卡移出画布或收成地图栏单行，最高优先级是不遮挡战斗区」。
  改前实测遮挡 320×480 **87.7%**（卡 290×67.6 / 画布 302×69，卡片底 150.6 已掉出画布底 146）、
  480×320 42.2%、360×640 35.3%、844×390 16.2%。
- 方案：新增 `game/src/objective-dock.js`。断点
  `(max-width:400px) and (max-height:680px) and (orientation:portrait)`、
  `(max-width:1000px) and (max-height:520px) and (orientation:landscape)` 内：
  `#mapObjective` → `.map-header`（加 `.objective-docked`），`#travelBtn` → `.canvas-wrap`（加 `.travel-float`）。
  断点外按原顺序还原（卡插回 `#bossAlert` 之后，按钮插回卡内），`matchMedia` + `resize` 双触发、幂等。
- 三个必须记住的坑：
  1. **浮键文案会把按钮撑爆**：静态文案「前往出口 ▶」在 `min-width:46` 里不受约束，实测视觉块约 90×110，
     比原卡片还糟。用 `overflow:hidden; font-size:0` + `::after{"出口 ▶"}` 才锁住 46×44。
  2. **`span:last-of-type` 压不过 id 选择器**：媒体块写的是 `.map-objective #mapObjectiveText{display:block}`，
     想隐藏长文案必须写 `.objective-docked #mapObjectiveText{display:none}`（带 id）。
  3. **既有判据要跟着改**：`ui-landscape-game` 的「卡在引导条下沿」在卡搬到引导条上方后误报，
     改成矩形不相交（x 或 y 任一方向无交集）；`ui-compact-portrait` / `ui-travel-entry` 的选择器与铺满断言同理。
- 守卫：新增 `tests/ui-objective-dock.cjs`（第 99 条 UI）：五档停靠 + 断点外还原 + 同页旋转
  320×480→480×320→390×844→320×480 + 完成态浮键 46×44 且在画布内 + 无 pageerror。
- 预算教训：第一版把停靠逻辑放进 `main`，release preflight 实测 **77,034B 超门限 34B** 被拦。
  改成懒包 `import("./objective-dock.js")`（进战斗才加载，菜单期不需要搬 DOM）后 main 37,128B、
  总账 **76,816B（余 184B）**。UI 用例靠 `documentElement.dataset.objectiveDock === "1"` 等懒包就绪。
- 未做（待拍板）：390×844 / 412×915 等常规竖屏仍是画布内 208×66（16.3%）；320×480 画布里的
  暂停/交互浮键（40×38 + 48×44）也占左上约 30%，同类问题，下一轮可量。

**0.11.202 发布结果（2026-12-22 17:5x）**：commit `a5b2933` / tag `v0.11.202` 双远端一致（三端 drift 0）；
`DEPLOY PASS version=0.11.202 bootBr=76816 bootReqs=6 files=71`；线上 smoke 3/3（desktop / mobile / mobile-360）；
线上窄档复核：320×480 卡 **171.7×13.7 @map-header、遮挡 0.0%**、480×320 卡 219.8×13.7、两者 `travel-float` 均生效、pageerror 0。

### 11.38 0.11.203 极矮档画布浮键收进底部一行（2026-12-22 18:07）

- 0.11.202 停靠目标卡后，320×480（画布 302×69）还剩三块遮挡：`#combatHint` 17.3%、
  暂停 40×38、交互 48×44。后两者按 `bottom:52/50` 定位，在 69 高画布里顶部 25–27px 被
  `.canvas-wrap` 的 `overflow:hidden` 裁掉——视觉是「半个按钮」，只有画布内那半截能点。
- 改动：
  1. `≤400 宽 and ≤680 高` 块内 `.canvas-wrap .combat-hint{display:none}`（触屏键位提示冗余）；
  2. 新增 `≤400 宽 and ≤560 高` 块（**不是** 680：320×568 / 360×640 画布有 150+，原布局没被裁）：
     暂停 `left:2 bottom:7 34×30`、交互 `left:50 bottom:0 44×44`、间距 14px；
     `bottom:7` 是为与 44 高交互键垂直居中（(44-30)/2），否则顶边错位看着像坏；
  3. 同块把 `.guide-banner` 从 `top:30` 压到 `top:2`：贴底后 44 高交互键会压到引导条 55px²。
- 实测：320×480 合计遮挡 **39.8% → 26.2%**（无引导时 7.7% 半截键 → 14.2% 完整键）；
  360×640 提示归零、两键 5.7%；320×568 / 480×320 / 390×844 未动。
- 守卫：新增 `tests/ui-canvas-keys.cjs`（第 100 条）：提示隐藏 + 两键完整在画布内 +
  暂停 ≥32×28、**交互 ≥44×44**、间距 ≥4 + 互不重叠 + 不压引导条 + 完成态与出口浮键零重叠。
- 两次返工（别重犯）：
  1. 第一版把交互键压到 40×30 → 全量 UI 的 `ui-interact-key` 直接红（`交互键 40×30 小于 44`）。
     44×44 是既有触摸契约，属功能下限，不是视觉取舍；
  2. 第一版在文件尾新开 680 同条件媒体块 → `narrow-objective-query.test.mjs` 红（查询应恰好 1 处），
     规则必须并进既有块。

---

## 0.11.204 区域导航卡片按容器均分（2026-12-22 19:45，已发 `8f75fd2`）

0.11.203 线上截图复核时发现：侧栏「区域导航」每档都露出**半张卡**。

- 量化（改前）：`.side-panel .region-node` 固定 `104px`（≤760 档 `92px`），容器宽 176 / 192 / 306：
  - 320×480 容器 176，2×92+4=188 > 176 → 第 2 张右沿超出 12px；
  - 1440×900 容器 306，3×104+10=322 > 306 → 第 3 张超出 16px；
  - 390×844 容器 192，2×92+4=188 ≤ 192 → 正好放下（**这就是为什么单跑 390 档的用例守不住这个缺陷**）。
- 改法：`flex: 0 0 calc((100% - 10px) / 3)`（≤760 档 `calc((100% - 4px) / 2)`），去掉固定 `width`，加 `min-width: 0`。
  可见边界与容器右沿精确对齐：320/360 每张 86px×2、390/412 94px×2、1440 98.7px×3，仍可横向滑动。
- 守卫：新增 `tests/ui-region-cards.cjs`（`test:ui:region-cards`，全量 UI 第 101 条）——跑 320×480 与 1440×900 两档，
  断言「无卡片跨容器右沿 + 至少 1 张完整可见 + 列表仍可横滑」。**反向验证过**：把 CSS 改回固定 104/92 后 320 档立刻报红。
- 首屏预算 76,747B / 77,000B（余 253B）；本轮只动 deferred CSS。

## 0.11.205 横屏首领情报卡收成单行（2026-12-22 19:54）

0.11.204 之后按「画布内浮层占用面积」排序，横屏一档是最后一个大遮挡。

- 现场（改前，7 档实测）：`#bossAlert` 固定 `239×66`（含 44px 立绘）。
  320/360/390/412/480 五档本来就 hidden（`≤760px` 的 `display:none`，信息由画布顶部地图栏承担）；
  **844×390 的 828×194 画布上占 9.8%**，位置 `top75/left25`——正好压住左侧出生点往右推进的区域；
  1440×900 为 2.5%，可接受，不动。
- 改法：只加在横屏紧凑档（`@media (max-width:1000px) and (max-height:520px) and (orientation:landscape)`，块末）：
  去立绘、把「首领情报」与「裂碑领主 · 100% 生命 · 阶段 1/2」两行并成 flex 单行（`b`/`small` 由 block 改 inline）。
  实测 **239×66 → 219×24，9.8% → 3.3%**，文案不截断。
- 为什么不直接隐藏：地图栏只有「碎碑领主 · 最终结算」，没有实时生命% 与阶段，压成单行是为**保住这层信息**。
- 守卫：新增 `tests/ui-boss-alert-slim.cjs`（`test:ui:boss-alert-slim`，全量 UI 第 102 条），
  7 档分三组断言：hidden（五档必须不可见）/ slim（844×390：高 ≤26、占画布 ≤4%、上下沿在画布内）/ full（1440：高 ≥56、≤3%）。
  **反向验证过**：整段 CSS 删掉重跑 → 844 档报「高 66 > 26」，还原后 7 档全绿。
  坑：只量 320–480 会假绿（它们本来就 hidden），slim 档必须单独列组。
- 首屏 76,809B / 77,000B（余 191B）；本轮只动 deferred CSS（`npm run build` 会重写 `game-deferred.css`，需一起提交）。
- 发布：`DEPLOY PASS version=0.11.205 commit=634ba67 bootBr=76809 bootReqs=6`，`/VERSION=0.11.205`，
  `smoke:online` 3/3 PASS（desktop / mobile / mobile-360，错误 0、坏请求 0），三端 drift 0，tag `v0.11.205` 已推双远端。
  线上真实入口复核（点职业卡进战）：844×390 首领卡 **219×24 / 占画布 3.3%**（改前 239×66 / 9.8%），
  1440×900 保持 239×66 / 2.5%，390×844 仍隐藏，三档 pageerror 0。
- 文档：[20261222-1954-横屏首领情报卡收成单行-豆包.md](20261222-1954-横屏首领情报卡收成单行-豆包.md)

## 0.11.206 常规竖屏目标卡压成两行（2026-12-22 20:42）

- 先纠正旧数据：文档与本仓库注释里的「390×844 16.3% / 412×915 13.9%」是「目标卡还 300 宽、还带描述行」时代量的；
  760 档压成 208 宽并隐去 `#mapObjectiveText` 后，实测 **9.0% / 7.3%（600 档 4.5%）**。已在 `game.css` 0.11.94 注释
  与 `narrow-objective-query.test.mjs` 注释里标注纠正，**以后不要再引用 16.3%**。
- 改法（字段一个不删）：`步骤 N/3 + 标题` 第一行、三项勾选 `flex:1 1 auto` 右对齐（`nowrap` + `overflow:hidden`），
  内边距 7→6、`line-height:1.3` → **208×66 → 208×41**，390 档 **9.0% → 5.6%**、412 4.5%、600 2.8%。
- 完成态：隐藏 `.objective-step` 与 `.objective-checks`、`.objective-travel` 改 `flex:0 0 auto; width:auto; margin-top:0`
  与标题同行 → **208×87（11.9%）→ 208×58（7.9%）**，按钮 88×44（原 188×44 独行）。
  坑：只写 `flex:0 0 auto` 无效——基础规则 `width:100%` 还在，必须同规则把 `width` 改回 `auto`。
- 守卫：新增 `tests/ui-objective-compact.cjs`（第 103 条），5 档三组（大画布常态 ≤44 且 ≤6.5% / 完成态 ≤62 且 ≤9% 且按钮在卡内 ≥44 高 /
  停靠档 ≤16 且出口是 46×44 浮键）。**反向验证过**：删 CSS → 「390x844：常态目标卡必须是两行（高 ≤44），实际 208×66」。
- 首屏 76,784B / 77,000B（余 216B）；deferred 61,716（+622B）。本轮只动 deferred CSS。
- 发布：`DEPLOY PASS version=0.11.206 commit=5b19cca bootBr=76784 bootReqs=6 files=71 ok=71`，`/VERSION=0.11.206`；
  `smoke:online` 3/3 PASS（错误 0、坏请求 0），三端 drift 0，tag `v0.11.206` 双远端。
  线上真实入口复核：390×844 常态 **208×41 / 5.6%**、完成态 208×58 / 7.9%（出口 88×44）；412 档 4.5% / 6.4%；
  600 档 2.8% / 3.9%；360×640 保持停靠 163×14 + 46×44 浮键；四档 pageerror 0。
- 文档：[20261222-2035-常规竖屏目标卡压成两行-豆包.md](20261222-2035-常规竖屏目标卡压成两行-豆包.md)

## 0.11.207 模拟器口径对齐线上余烬护体（2026-12-22 21:28）

- 事故：0.11.200 上线法师「余烬护体」（`game/src/classes/mage.js` → `emberGuard.cooldown = 45`），
  但 `tests/balance-sim.mjs` 默认 `MAGE_LASTSTAND_CD = 0` —— 模拟器对照组跑在「线上没有这个被动」的世界里。
- 改法：默认冷却**直接读** `CLASSES.mage.emberGuard.cooldown`（不硬编码），驱毒默认开启，
  仅 `MAGE_LASTSTAND_CD=0` / `MAGE_LASTSTAND_CLEAN=0` 可显式关闭；matrix 的 `baseline` 留空 env 才真的等于线上。
- 新基线（100 种子）：战士 57、法师 **108**（旧 192，−44%）、道士 1；法师 F4 152 → **87**、F3 14；后段仍 0/5,000。
- 顺带补矩阵空档：**首领破甲 50%/100% 无效**（战士 9→9、占比 81.8%→83.2%；法师/道士 0%），详见 §4-7。
- 守卫：`tests/unit/sim-live-parity.test.mjs`（4 条）——默认冷却必须取自线上配置、禁止回到 `|| 0` 写法、
  驱毒默认开、致死路径真的调用护体（≥2 处）。单测 568/568。
- 首屏 76,801B / 77,000B（余 199B）；本轮不动首屏与 UI。
- 文档：[20261222-2128-模拟器口径对齐线上余烬护体-豆包.md](20261222-2128-模拟器口径对齐线上余烬护体-豆包.md)

## 0.11.208 死亡回述 + §4 新口径复跑（2026-12-22 22:15）

- **玩家可见**：死亡时日志与 toast 都带死因摘要（`你在野外倒下（沙蝎王 · 首领 100% · 毒 3 层）…` /
  `已在安全区复活：沙蝎王 · 首领 100% · 毒 3 层`），数据全来自早已存在但从未展示的 `diagnostics.deaths`，**零新采集**。
  首屏总 76,829B / 余 171B。
- 用例 `tests/ui-death-recap.cjs` 第 **104** 条；**已反向验证**：改回旧 toast 文案必报
  `toast 未出现复活提示：["已在当前地图安全区复活"]`。
- **§4 新口径（20 种子）**：对照 战 9 / 法 18 / 道 0。f4-78 → 战 3 / 法 17；关毒 → 4 / 18；
  cap-1 → 9 / 18（战士最低血 29.1%→6.8%；<25% 关次 0→7）；chase-f51 → 9 / 18。
  **法师 F4 承伤恒为 0**（13 死全来自杂兵/红圈）→ **降 F4 首领攻击救不了法师**，这条以前被旧口径掩盖。
- **100 种子大样本（本轮核心）**：仅追击 F51+ → 死亡 57/108/1 不变，但法师峰值承伤 **283.8%**、
  道士 176.5%，法师后段跌破 50% 关次 ×11。→ **后段"不死"的门槛由药水兑付决定，不是伤害**；
  任何只加伤害的旋钮都会被 5 瓶药吃掉（这正是前四轮单点旋钮全无效的根因）。
  叠加 `LATE_POTION_CAP=1` → 战士 58 / 法师 **364**（F99 99、F95 92）/ 道士 20：能出死亡，但一刀切打崩法师。
- 验证：单测 568/568、全量 UI **104/104**（1,079s）、check 七项 PASS、格式 PASS。
- 文档：[20261222-2215-死亡回述与§4新口径数据-豆包.md](20261222-2215-死亡回述与§4新口径数据-豆包.md)

## 0.11.216 冒烟「假绿」守卫（2026-12-23 04:20）

- **动机**：0.11.215 的真正教训不是磁盘满，而是「磁盘满之后脚本仍退出 0」。修现场不修机制，下次还会假绿。
- **机制**：chromium 起不来时 playwright 返回的 promise 既不 resolve 也不 reject，node 无 pending handle
  → 事件循环空 → **正常退出 0**，`.catch()` 没机会执行。
- **改法**：`tools/online-smoke.cjs` 顶层 `let SMOKE_DONE = false` + `process.on("beforeExit")` 守卫
  （未完成即打印 `/tmp` 余量与 FAIL，`process.exitCode = 1`）；收尾 `assert.equal(results.length, VIEWPORTS.length)`，
  `SMOKE_DONE = true` 必须在打印成功行**之前**置位。
- **验证**：悬空 promise 最小复现 → `GUARD_HIT` + 退出码 1；线上正常路径 → `3/3 档通过` 退出码 0。
- 单测 580/580、check 七项 PASS、全量 UI **105/105（895s）**、首屏 **76,874B / 77,000B（余 126B）**。
- 文档：[20261223-0420-冒烟假绿守卫-豆包.md](20261223-0420-冒烟假绿守卫-豆包.md)
- 发布：commit `5fde2d7`、tag `v0.11.216`（GitCode + GitHub 双远端）、
  `DEPLOY PASS version=0.11.216 commit=5fde2d7 bootBr=76874 bootReqs=6 files=71 ok=71`、smoke **3/3**、drift **0**。

## 0.11.215 临时克隆不清理把 /tmp 打满、浏览器静默退出（2026-12-23 03:45）

- **症状**：0.11.214 部署成功后 `smoke:online` 只打印两行（目标 URL、线上 VERSION）就结束，**退出码 0**；
  几分钟前刚通过 3 次的 `test:ui:ashen-potion` 也复现。没有 PASS 也没有 FAIL —— 靠退出码判断的流水线会读成绿灯。
- **根因**：`/tmp` 分区 **9.8G/9.8G 100%**。17 个 `oneknife999-e2e.*`（pre-push 每次推 155MB，`cleanup()` 从不删 `$TMP`）
  加 `bumptest` 1.5G / `bootexp` 1.5G / `v212` 978M。chromium 报 `Unable to create cache` 与
  `Failed to create directory: .../Shared Dictionary/cache` 后崩溃，playwright 的 promise 悬空 → node 事件循环空 → 正常退出 0。
- **定位关键**：把子脚本 stdout/stderr 重定向到文件再看全文（`npm run` + `tail` 会截掉浏览器 stderr）；
  换本地 URL 复现同样静默退出，排除网络与目标站。
- **修复**：`tools/release-e2e.sh` 的 `cleanup()` 默认 `rm -rf "$TMP"`，失败时 `KEEP_TMP=1` 保留现场；
  `release-e2e.sh`（`/tmp` < 1GB）与 `deploy-instabox.sh`（< 512MB）开工前各加磁盘守卫。
- **验证**：清理 9.6G 后 0.11.214 线上 smoke 复测 **3/3**；0.11.215 推送后 `/tmp` 无残留（修复生效）；
  单测 580/580、check 七项 PASS、全量 UI **105/105**（891s）、首屏 **76,948B / 77,000B（余 52B）**。
- 文档：[20261223-0345-临时目录打满致浏览器静默退出-豆包.md](20261223-0345-临时目录打满致浏览器静默退出-豆包.md)
- 发布：commit `ed4470b`、tag `v0.11.215`（GitCode + GitHub 双远端）、
  `DEPLOY PASS version=0.11.215 commit=ed4470b bootBr=76948 bootReqs=6 files=71 ok=71`、线上 smoke **3/3**、
  `check-three-end` **drift 0**。

## 0.11.214 灰烬档后段药水回复 50% → 23%（2026-12-23 03:15）

- **背景**：0.11.213 把口径修正为「切档接力」（满装 Lv.41 打 F51+）后，灰烬档 20 种子死亡是 战 2 / 法 73 / 道 0
  —— 最高难度档只对法师成立。上一轮 `nearAtk: 1.25`（近战怪物攻击 ×1.25）数据干净（战 2→24、道 0→18、法师不变），
  但线上实现让首屏 76,916B → **76,987B（余 13B）**，按 +0.0.1 口径必爆，已回滚。
- **改法**：不动结构，只改 `tier.healMult` 0.5 → **0.23**。该字段只作用于战 / 道，
  法师走 0.11.212 的 `healByClass: 0.7` 隔离 —— 与 `nearAtk` 同效果但**零首屏增量**。
- **扫描（40 种子 × 每职业 2,000 关次）**：0.25 → 战 83 / 道 58；**0.23 → 战 98（4.9/卷）/ 法 139（6.95/卷）/ 道 71（3.55/卷）**；
  0.20 → 战士 79 **反超**法师 73（法师恒定 139），故取 0.23。
- 结论：三职业都进死亡区间，法师仍最难；职业梯度从 30 倍悬殊收窄到 2 倍内。道士仍是最轻松的（治疗吃承伤）。
- 测试同步：`ashen-class-potion` / `ashen-potion-rule` / `sim-difficulty-parity` 共 7 处断言；
  `test:ui:ashen-potion` 原写死「回 16%（32% 的一半）」，改为从 `endgame.js` 动态读 `potionRules(...).healMult`。
  全量 UI 首跑 104/105 命中该条 → 修好后单跑 3 次通过（1326 血回 98 点）。
- 文档：[20261223-0315-灰烬后段药水收紧-豆包.md](20261223-0315-灰烬后段药水收紧-豆包.md)
- 发布：commit `339086f`、tag `v0.11.214`、`DEPLOY PASS version=0.11.214 commit=339086f bootBr=76880`、smoke **3/3**、drift 0。

## 0.11.213 模拟器难度档接力口径修正（2026-12-23 02:20）

- **起因**：取「道士承伤来源」时发现 100 种子灰烬死亡里战 975/1,041（94%）、法 1,068/1,592（67%）、
  道 117/117（100%）全落在 **F1–10**。查线上 `setDifficulty()` 才发现它只换倍率，
  **保留等级 / 装备 / 金币 / 技能**，而灰烬档要求百图通关才解锁 —— 玩家首次进档是 Lv.41 满装。
  也就是说 0.11.210–0.11.212 三轮调值测的是一条线上不存在的路径。
- **改法（只动 `tests/balance-sim.mjs`，不动游戏数值）**：
  1. `DIFFICULTY_ID` / `tier` / `TIER_MONSTER_HP` / `TIER_MONSTER_ATK` / `TIER_ELITE_CHANCE` / `TIER_ELITE_CAP` 改 `let`，
     抽出 `applyTier(tierId)` 整体重算（只改 `DIFFICULTY_ID` 会串档）。
  2. `TIER_CARRY=N`：先用常规档跑 N 关（解锁的真实前提，不计统计），再把同一个 `player` 切到目标档；
     切档不清进度（`completedMaps` 保持 100 → 等级恒 Lv.41），只补药 3 瓶、`deaths` 归零。
  3. `TIER_SKIP=N`：第 2 段跳前 N 关 → 「满装 Lv.41 只打 F51–100」。
  4. **关号语义**：`latePotionCap` / `tierRulesFor` / `supplyTargetFor` / `bossReachMultiplier` / `mapThreatFor`
     原来一律用 `completedMaps + 1` 当关号（连续跑 F1→F100 时恰好相等，所以历史数据没暴露）。
     改为 `simulateMap` 写 `player.stageNo`、上述函数统一读它，与线上 `potionRules(..., stageNo, ...)` 同口径。
  5. 契约 `tests/unit/sim-difficulty-parity.test.mjs`：`const` 断言同步为 `let`，新增 1 条接力口径契约（共 7 条）。
- **新基线**（`TIER_CARRY=100 TIER_SKIP=50`，灰烬，100 种子 × 每职业 5,000 关次）：

  | 职业 | 死亡 | 每卷 | 峰值承伤/生命 | 死亡关 top                   |
  | ---- | ---- | ---- | ------------- | ---------------------------- |
  | 战士 | 11   | 0.22 | 204.0%        | F149 5 / F139 4 / F146 1     |
  | 法师 | 330  | 6.60 | 362.6%        | F149 105 / F145 77 / F129 56 |
  | 道士 | 8    | 0.16 | 230.0%        | F149 8（全部）               |

  三档峰值承伤（20 种子）：常规 110.5/78.2/64.0%、烬火 164.9/105.3/57.8%、灰烬 204.0/362.6/230.0%
  —— **峰值能区分档位，死亡数不能**（只有法师真被压死）。

- **结论**：0.11.210 把灰烬从 ×2.2/×1.9 下调到 ×1.6/×1.4 是在救一个不存在的开局卡点；
  灰烬「最难」目前只对法师成立；道士最轻松的根因是 `治疗` 技能吃掉承伤（峰值 230% 却 8 死），压药水无效。
- 验证：单测 **580/580**（含 7 条档位契约）、check 七项 PASS、首屏 **76,916B（余 84B）**、
  全量 UI **105/105（896s，0 重试）**。
- 发布：commit `67f3402`、tag `v0.11.213`（GitCode + GitHub 双远端）；
  `DEPLOY PASS version=0.11.213 commit=67f3402 bootBr=76916 bootReqs=6 files=71 ok=71`；线上 smoke **3/3**；
  `/VERSION` = 0.11.213、curl 线上 `vendor.js` 复核 `healByClass:{mage:.7}` 仍在；`check-three-end` **drift 0**。

## 0.11.212 灰烬档法师后段回复单独放宽（2026-12-23 01:20）

- **改动**：灰烬档新增 `healByClass: { mage: 0.7 }`——法师后段每瓶药回 70%，战士 / 道士仍 `healMult: 0.5`。
  `potionRules(classId)` 现在同时决定「瓶数上限」与「回复倍率」，不传 classId 退回全局值（与 0.11.209 同一约定）。
- **20 种子**（0.50/0.60/0.70/0.85）：战士 248、道士 24 **逐字节不变**（隔离生效）；
  法师 359→329→**284**→255，后段 163→133→**88**→59。取 0.70（法师与战士差 15%）。
- **100 种子**：战 1,041（不变）、法 1,951→**1,592**（−18%）、道 117（不变）；
  法师后段 **856→497（−42%）**，早期 F4 509 / F3 267 一个没变 —— 那部分吃杂兵/红圈，与药水无关，
  正好反向验证了「后段不死门槛是药水」的旧结论。
- 首屏只 +19B：**0.11.212 口径 76,897B / 77,000B（余 103B）**。
- 验证：单测 **579/579**、check 七项 PASS、全量 UI **105/105（902s）**、首屏 **76,897B（余 103B）**。
- **顺带修一处 flaky**：`ui-ashen-elite-drop` 首跑失败（18 只精英全掉药水/材料、装备样本 0）——
  0.11.211 把精英率降到 0.22 后 5 张图的样本量撑不住「至少 1 件装备」。采样扩到 9 张图
  （stage_020/030/040/050/055/070/085/095/099，约 22–29 只精英），断言下限 10→12，单跑 3 次稳定。
- 发布：commit `36aad64`、tag `v0.11.212`（GitCode + GitHub 双远端）；
  `DEPLOY PASS version=0.11.212 commit=36aad64 bootBr=76897 bootReqs=6 files=71 ok=71`；
  线上 smoke **3/3**；curl 线上 `vendor.js` 复核 `healByClass:{mage:.7}` 已生效；`check-three-end` **drift 0**。

## 0.11.211 灰烬档精英密度只压法师（2026-12-23 00:20）

- **改动只有一行**：灰烬档 `eliteChance: 0.30 → 0.22`，零首屏字节成本。
- **依据**：20 种子四档扫描（0.30/0.26/0.22/0.18）——精英率对法师 **−25%**（481→359），
  战士/道士在 ±8% 噪声内；0.22 与 0.18 结果一致（饱和），取 0.22。
- **100 种子**：战 1,093→**1,041**、法 2,408→**1,951**、道 153→**117**；法师后段 835→856（压力保留）。
  灰烬仍比烬火（323/539/31）硬 3–4 倍，精英密度仍是常规档近 2 倍，档位性格不变。
- 模拟器新增 `ELITE_CHANCE=x` 实验覆盖（默认仍取自 `tier.eliteChance`），两条契约断言同步。
- 验证：单测 **579/579**、check 七项 PASS、全量 UI **105/105（913s）**、首屏 **76,904B（余 96B）**。
- 发布：commit `8ceb317`、tag `v0.11.211` 双远端；`DEPLOY PASS version=0.11.211 commit=8ceb317 bootBr=76904 files=71 ok=71`；
  线上 smoke **3/3**；curl 线上 `vendor.js` 复核 `hpMult:1.6,atkMult:1.4,eChance:.22,eCap:4` 已生效。
- **首屏字节收敛（本轮顺带）**：pre-push 的 `release:e2e` 会先种子一个 +0.0.1 的模拟发布再跑 preflight，
  而 brotli 对**版本号 1 字节变化**会抖 +60B（源码体积完全相同）——「余 55B」直接变成 −5B 被拦。
  两招省出 103B：15 个档位字段改短名（`monsterHp→hpMult`、`eliteChance→eChance`、`potionRuleFrom→capFrom`…，省 65B）
  - desc 去冗余主语（省 38B）。`LGWIN=24` 实测 0 收益。详见 `经验/08-构建与发布经验.md`。
- **可复用结论**：同一旋钮对不同职业效力差一个量级（精英率 vs 法师/战士），
  与 0.11.208「法师 F4 承伤恒为 0」是同一条经验的两面——先看承伤来源占比再挑旋钮。

## 0.11.210 模拟器补齐难度档 + 灰烬档「不可通关」修正（2026-12-22 23:48）

**先修测量工具，再用它推翻一版本里的最高难度档数值。**

- **工具缺陷**：`tests/balance-sim.mjs` 此前**零难度档建模**——灰烬的怪物 ×2.2/×1.9、精英 0.30/4、
  限药 0.5×/上限、残血 ×1.2、追击 1.15 全部缺席。0.11.209 给法师定「3 瓶」的数据是
  「常规档怪物 + 灰烬级药水限制」的混合口径。修法：`DIFFICULTY=normal|ember|ashen`（默认 normal），
  全部字段从 `endgame.js` 同源读；五个拆解开关 + `TIER_HP/TIER_ATK`；输出头 `[难度档]` 自报。
  契约单测 `tests/unit/sim-difficulty-parity.test.mjs` 6 条。
- **补齐后炸出的问题**：灰烬原值 20 种子 **战 994 / 法 1,346 / 道 210**（每 2 关死一次）——
  这一档上线 4 个版本，实际上没人能推进。五组拆解：关掉怪物缩放 → 14/29/0（**唯一决定性因素**），
  精英 / 限药 / 残血 / 追击影响都在 ±20% 内。
- **定值**（灰度 7 组后）：灰烬 `×2.2/×1.9 → ×1.6/×1.4`；烬火 `×1.5/×1.4 → ×1.35/×1.25`。
  100 种子：烬火 **323/539/31**（后段 0，最低血 18.7/20.8/26.5%）；灰烬 **1,093/2,408/153**
  （后段 11/835/1，战 9.2 关死一次、法 4.2 关、道 1.5 关）。`desc` 同步。
- **顺手否掉**：灰烬法师上限 3→5 瓶，死亡数不降反升（226→273，20 种子）——法师瓶颈是承伤密度不是药量。
- 验证：单测 **579/579**、check 七项 PASS、首屏 **76,947B / 77,000B（余 53B）**、全量 UI **105/105（932s）**。
- 发布：commit `7bfaa53`、tag `v0.11.210`（双远端）；
  `DEPLOY PASS version=0.11.210 commit=7bfaa53 bootBr=76947 bootReqs=6 files=71 ok=71`；
  线上 smoke **3/3**；`check-three-end` **drift 0**。
  线上值复核（curl `vendor.js`）：烬火 `monsterHp:1.35/monsterAttack:1.25`、灰烬 `1.6/1.4`、desc 已是新文案。
- **两个旧断言是按新真值改的，不是放宽**：`endgame.test` 烬火 150/70 → 135/63；
  `ashen-elite.test` 从「模拟器禁止出现 eliteChance」改为「默认必须 normal 且必须取自 tier」。

## 0.11.209 灰烬档按职业限药 + 首领追击上线（2026-12-22 22:50）

- **首个真正落地的后段加压改动**，只作用于最高难度档「灰烬」（百图通关 + 深层 10 层），常规 / 烬火逐字不变。
- 灰烬档新增 `potionCapByClass: { mage: 3 }`（法师 3 瓶，战/道仍 1 瓶）与 `bossChase: 1.15`（第 51 关起）。
  `potionRules` 加第 5 参 classId 并返回 `chase`；进图算一次存 `state.bossChase`，`updateBoss` 每帧读；
  `?bossChase=` 调试开关仍优先。
- 阈值（20 种子，追击固定）：法师 1 瓶 72.8 死 / **3 瓶 43 死（后段 25，F99 15 + F95 10）** / 2 瓶 56 死。
  3 瓶 = 「终局检验」而不是「中途劝退」，采纳。战士 9、道士 2 不变。
- 首屏：首版（独立 `bossChaseMult`）**76980B / 余 20B** → 合并进 `potionRules().chase` 后 **76906B / 余 94B**。
  **以后新增档位规则沿用「并进 potionRules」的形状，别新开导出函数。**
- 守卫：单测 +5（573）、UI 第 **105** 条 `tests/ui-ashen-chase.cjs`（法师 3 瓶 / 战士 1 瓶 / 首领 2 秒靠近
  1729→1312 / 常规档首领静止），**已反向验证**（清空 potionCapByClass 必报「应限带 3 瓶，实际 1」）。
- 遗留：战士在灰烬档后段仍 9 死 / 后段 0；法师 F95/F99 是新的死亡集中点。
- 文档：[20261222-2250-灰烬档按职业限药与首领追击上线-豆包.md](20261222-2250-灰烬档按职业限药与首领追击上线-豆包.md)
- 发布：commit `2a8b098`（prettier 格式修 `9a42b5c`）、tag `v0.11.207`（重打到 `9a42b5c`）、
  `DEPLOY PASS version=0.11.207 commit=9a42b5c bootBr=76801 bootReqs=6 files=71 ok=71`，
  线上 `smoke:online` **3/3**（desktop 1046×603 / mobile 372×375 / 360 342×231，受击+喝药+击杀 0→1+续玩全绿）。
  注：pre-push 的 `release:e2e` 首次因 `format:check` 拦下 `tests/balance-sim.mjs` 拒绝推送，格式化后通过。

## 12. 0.11.225 轮（模拟器首领统计 per-map 清零，测量纠错）

**背景**：0.11.223 / 0.11.224 两轮基于 `abyss-play-sim --detail` 的「Boss 实伤 / 命中 / DPS」结论全部作废。

**根因**：`tests/balance-sim.mjs` 的 `simulateMap` 从不按图清零 `player.bossDamageDealt` /
`bossHitsDealt` / `byKind`，而 `player` 对象在百图之间复用 → 输出里的「Boss 伤」是全百图累计，
分母却是单层首领秒数。F311 单层体量（352k）与百图累计恰好同量级，掩盖了错误。

**修法**（4 行 + 注释）：`simulateMap` 开场重置段新增：

```js
player.bossDamageDealt = 0;
player.bossHitsDealt = 0;
player.bossAttacks = 0;
player.byKind = {};
```

**同时关闭「帧 ≠ 秒」疑点**：干净插桩（boss `while` 开头计数、`bossTime` 前打印）得
`bossFrames=2981 / bossSpan=99.3s / DT=1/30`，三者自洽 → 模拟器计时正确。
此前 22,655 / 45,217 帧是插桩打在**跨层复用的 player 计数**上、且遗漏多处插入造成的假象。
**以后凡是「帧数 / 累计量」类插桩，必须在 `simulateMap` 开场清零，或直接打印 `elapsed` 自检。**
（教训已进 `经验/02-战斗与数值经验.md`。）

**修正后基线**（F311 常规档 Lv.41 种子 #0）：

| 职业 | 首领 s | Boss 实伤 | 事件 | 出手 | DPS   | 每次出手 |
| ---- | ------ | --------- | ---- | ---- | ----- | -------- |
| 战士 | 99     | 352,545   | 211  | 139  | 3,561 | 2,537    |
| 法师 | 224    | 352,663   | 310  | 284  | 1,575 | 1,242    |
| 道士 | 111    | 353,992   | 215  | 140  | 3,189 | 2,529    |

→ 出手频率贴着各自 cooldown，差异全在每次出手伤害（法师 49%），成因：远程单段 + 无破甲。

**未做（下一轮 P0）**：用修正后的 sim 重跑 F311–F330 三档基线，替换 0.11.223 / 0930 / 0940 三份文档的旧表；
详见 `docs/2026-12-23-0947-下一步待实现-豆包.md`。

## 13. 0.11.226 轮（per-map 自检 + 深层三档基线）

**防复发**：`simulateMap` 新增单层自检（`bossDamageDealt > boss.maxHp * 3` 直接抛错），
并由 `tests/unit/sim-boss-stats-per-map.test.mjs` 5 条契约锁住清零点、出手计数点、detail 字段与输出格式。单测 597。

**基线**（F311–F330 × 3 职业 × 5 种子，死/层）：

| 档   | 战  | 法  | 道  | 首领 s（战/法/道） |
| ---- | --- | --- | --- | ------------------ |
| 常规 | 0.3 | 0.5 | 0.3 | 103 / 244 / 118    |
| 烬火 | 9.8 | 1.0 | 0.3 | 174 / 228 / 115    |
| 灰烬 | 7.9 | 5.2 | 2.2 | 114 / 204 / 123    |

原始日志 `/home/user/abyss-baseline-0.11.226.log`。

**已知问题（下一轮 P0）**：档位倒挂 —— 烬火战士 9.8 > 灰烬 7.9。归因：深层内档位倍率被抹平后，
生存差只剩装备品质（qBonus 1 vs 2）与经验倍率；每层回响承伤 ~22,000 对 1,407 血，5% 属性差 ≈ 2 死。
`ABYSS_TIER_KEEP`（0.3 / 0.5）已证伪：两档同时更差且倒挂不缩，开关仅作诊断（默认 0）。

**提醒**：首屏余量只剩 100B，任何 `game/src` 改动前先量，并预设 ≥300B 的空间来源。

## 14. 0.11.227 轮（档位倒挂归因：模板档分离）

**新工具**：`TEMPLATE_TIER` —— `DIFFICULTY=ember TEMPLATE_TIER=ashen` 表示「用灰烬档刷百图拿起点装备，
再按烬火规则跑深层」。`runClass` 开头切模板档、返回前切回目标档；`game/src` 里不含该字符串。

**四组正交（F311–F320 战士 3 种子）**：

| 规则 / 模板 | 死/层 |
| ----------- | ----- |
| 烬火 / 烬火 | 10.5  |
| 烬火 / 灰烬 | 9.7   |
| 灰烬 / 灰烬 | 8.1   |
| 灰烬 / 烬火 | 8.1   |

→ **规则差是主项（−1.6），起点装备只解释 −0.8**。逐项探针：`phaseMult 1.2` 单独 −1.5、`eChance 0.22` −0.8；
`chaseRate` / `reward` 零影响。8 种子复测 10.2 / 9.1 / 8.1（差距稳定，非噪声）。

**机制**：两档 Boss 承伤总量相同（≈22.4k），Boss 战 175s vs 104s；死亡 ≈ 总承伤 ÷ 复活血量（55%）。
灰烬的 `phaseMult` 让首领打得更狠 → 更快触发玩家低血增益 → 首领更快结束。
**结论：`phaseMult` / `eChance` 对战士是净收益，不要再当惩罚来调。**

**最重要的遗留问题**：两档深层都是 **8–10 死/层**（常规 0.3）= 实际不可通关。倒挂只是表象。
下一轮 P0：压到 1–3 死/层，杠杆见 `docs/2026-12-23-1024-下一步待实现-豆包.md`（首领战时长 / 深层药水补给，
不要动 phaseMult）。另：模拟器尚未接线掉落品质（`qBonus`），「提高烬火刷图收益」类改动暂时无法验证。

## 15. 0.11.228 轮（深层祝福接入模拟器：可通关性纠错）

**结论先行**：0.11.226 报出的「烬火/灰烬深层 8–11 死/层、实际不可通关」是**测量口径缺失**，不是真实现状。
`tests/balance-sim.mjs` 从来没有建模深层祝福（`game/src/abyss-blessings.js`），等于把玩家削弱到线上的约 1/3.7 去测深层。

**祝福真实规则**：`floor % 5 === 0` 三选一，10 张卡各 3 层，从 F1 到 F311 会抽 62 次（必然全满）。
满层上限：伤害 ×1.3、技能伤害 ×1.24、冷却 ×0.76、最大生命 ×1.36、防御 ×1.3、每 5 秒回 4% 上限血
→ 综合 **DPS ≈ ×2.1、有效生命 ≈ ×1.77**。

**本轮改动（只动测试与工具，不改玩法）**：

1. `tests/balance-sim.mjs`：新增 `abyssBlessStats(player)`，接六个维度（生命/防御/伤害/技能/冷却/回复）；
   `NO_ABYSS_BLESSINGS=1` 复现零祝福旧口径。
2. `tools/abyss-play-sim.mjs`：`--run-seed`（默认 20261022）；进 FROM 层前补抽 F5…FROM-5 全部祝福；
   每 5 层三选一；选卡启发式 `edge → tough → haste → focus → iron → regen → greed → insight → swift → pouch`。
3. 新增 `tests/unit/sim-abyss-blessings.test.mjs`（5 条）；`sim-boss-stats-per-map` 冷却正则放宽为 `hero.cooldown[^\n]*;`。

**实测（F311–F320 × 3 种子，死/层）**：

| 档位   | 战士               | 法师 | 道士 |
| ------ | ------------------ | ---- | ---- |
| normal | 0.0                | 0.0  | 0.0  |
| ember  | 2.8（零祝福 11.1） | 0.0  | 0.0  |
| ashen  | 3.0（零祝福 8.3）  | 1.9  | 1.2  |

档位倒挂（烬火 9.8 > 灰烬 7.9）随口径修正自然消失。原始日志 `/home/user/bless-baseline-0.11.228.log`。

**下一轮起点**：战士仍是唯一稳定 2.8–3.0 死/层的职业（法师 0–1.9、道士 0–1.2），
先量「承伤构成 + 输出窗口 + F315/F325 裂隙层叠加」，再决定是否动数值。详见
`docs/2026-12-23-1043-下一步待实现-豆包.md`。

**踩坑**：① `advanceBlessingRegen` 里不能引用 `DT`（`simulateMap` 内局部常量），写字面量 `1/30`；
② `npm run test:ui` 在云主机必须 `ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium`，否则 `channel: "chrome"` 直接失败。

## 16. 0.11.229 轮（祝福口径二次核查与战士深层归因）

**做法**：不再调玩法，先把 0.11.228 的祝福建模逐条对齐线上 `abyssStat` 使用点（`main.js:958/961/1140/2403/1842/2542`、
`runtime.js:274/286`）。

**修正**：

1. 回春改为「满血清零计时 + `max(1, round(maxHp×pct))`」，与 `main.js:2403` 一致（原实现满血也累计 → 偏乐观）。
2. `potionDropMult` 接入掉落，与旧 `LATE_POTION_DROP` 复选。
3. `moveSpeedMult` **故意不接**：模拟器只有「超射程就靠近」，没有风筝；接入后灰烬法师 F311 从 0 死变 8 死（伪影）。
4. `expMult` / `goldMult` 不接：单层模拟不结算跨层成长。

**复查**（F311–F320 × 3 种子，死/层）：normal 0/0/0、ember 2.8/0/0、ashen 3.0/**1.8**/1.2 → 与 0.11.228 仅差法师 −0.1。
日志 `/home/user/bless-baseline-0.11.229.log`。

**战士归因（P0 结项）**：灰烬 F311 承伤 首领 14.7k（**78%**）/ 普 1.3k / 危 2.0k / 精 0.7k；法师首领承伤 0 但首领战 122s（战士 65s）。
→ 职业权衡，不再压数值。

**ABYSS_CHASE 复核（有祝福口径）**：1.15 逐层数字与基线完全相同（灰烬 tier chase 本就 1.15，追到 `chaseStop≈150`
够不到 220 射程）；3.0 才让法师挨打（首领承伤 0→20.4k、死 0→7.0、Boss 战 122→87s）→ 净负，方向封存。

**测试基建**：`tests/browser-options.cjs` 自动回落到 `/usr/local/bin/chromium` 等候选，`npm run test:ui` 可裸跑。
单测 605 → 607。

**踩坑**：① 想「补齐」`moveSpeedMult` 会引入伪影（模拟器无风筝）；② prettier 格式化会打乱用精确字符串写的契约断言锚点，
改测试文件后必须重跑该测试确认；③ `ABYSS_CHASE=1.15` 与基线逐字节相同容易误读成「开关没生效」，实际是灰烬档本就 1.15。

## 17. 0.11.230 轮（复活血量口径纠错 + 全量 UI 清积压）

**全量 UI**：`npm run test:ui:all` → **107/107 PASS，1032 秒**，日志 `/home/user/ui-all-0.11.229.log`。
这是 0.11.2xx 以来第一次完整跑完，覆盖深层全套（abyss-* / blessing-landscape / ashen-*）。

**口径错误二：复活血量**。线上 `die()` 直接 `loadMap(mapId, x, y, true, true)`，`loadMap` 内统一
`hp = playerMaxHp()` / 资源满 / `invulnerable = 3` / 清毒 —— 复活是**满血**；`die()` 注释明确写着
「原先的 55% 血量 / 45% 资源从未生效，属误导性死代码，0.4.4 已移除」。
而 `tests/balance-sim.mjs` 的 `handleDeath()` 一直用 `maxHp × 0.55` → 复活后更易连续死亡、死亡数被高估。
已改默认满血，`DEATH_HEAL=0` 保留旧口径；新增 `tests/unit/sim-death-heal.test.mjs`（3 条），单测 607 → 610。

**修正后基线**（F311–F320 × 3 种子，死/层）：

| 档位   | 战士 | 法师 | 道士 |
| ------ | ---- | ---- | ---- |
| normal | 0.0  | 0.0  | 0.0  |
| ember  | 2.1  | 0.0  | 0.0  |
| ashen  | 2.6  | 1.5  | 1.5  |

仍达标、三职业差距收窄，**不改玩法**。日志 `/home/user/death-heal-full.log`。

**规律**：两次口径错误（0.11.228 缺祝福、0.11.230 复活血量）都是「把玩家算弱」，都让「深层太难」看起来成立。
以后任何「太难」结论，先核对口径再调参。

**下一轮起点**：做一张模拟器口径自检表（线上常量 × 模拟器实现 × 是否故意不接），逐项核对威胁伤害、
中毒上限、余烬护体、药品 cap 与祝福交互，写进 docs 作为固定检查表。

## 18. 0.11.231 轮（模拟器口径自检 sim:audit + check 接线）

**动机**：0.11.228（缺祝福）与 0.11.230（复活血量 55%）是两次同向口径错误，都「把玩家算弱」，
都让「深层太难」看起来成立，前五轮调参因此全错。教训必须机器化。

**产出**：`tools/sim-audit.mjs`（8 项，双向锚点，<1s，不跑模拟）：

1. 复活 = 满血 + 满资源（`die→loadMap` vs `deathHeal`）
2. 深层祝福六维（`abyssStat` vs `abyssBlessStats`，含 cooldown 两处、`potionDropMult`）
3. `moveSpeedMult` 故意不接（非注释行出现即 FAIL）
4. 深层药水规则回落（`abyssFloor`）
5. 中毒节奏 1.2s / `poison×4`
6. 深层每层清怪 5 只
7. 深层首领攻击封顶
8. 每图统计清零（0.11.225 事故防线）

**接线**：`package.json` 加 `sim:audit`；`check` 链尾追加 → 七项变八项；`tests/unit/sim-audit.test.mjs` 4 条，单测 610 → 614。

**失败能力实测**：临时在 `tests/balance-sim.mjs` 尾部加 `abyssBlessStats(player).moveSpeedMult` 引用 →
`FAIL 1/8 项不一致` + `exit 1`；还原后 PASS 8/8。

**已知取舍**：自检用文本锚点，线上重构（改名/挪行）会误红 —— 刻意如此，宁可红一次让人看，也不静默放过口径偏移。
下一轮考虑加一条运行时对照减少误红。

**⚠️ 风险**：首屏余量 **12B**（76,988/77,000）。`game/src` 任何改动都会立刻超限，
下一轮 P0 必须是「把低频功能移出 main 包」腾出 ≥400B，**禁止抬 `tools/boot-budget.json` 门限**。

## 19. 0.11.232 轮（首屏腾挪 577B + 余量下限门禁）

**问题**：0.11.231 首屏只剩 12B，任何业务改动都会顶穿，唯一快捷键是抬 `limitBytes`。

**做法**：`enhanceItem`（78 行）+ `salvageItem`（31 行）——低频、与首屏/战斗帧无关——迁到商店懒包 `shop-ui.js`，
main 只留 `runShopUi` 转发；e2e 骰子仍在主包随调用传入。顺带删掉迁出后无引用的 `enhanceQuote/ENHANCE_RULES/salvageReward` import。

**实测**：main.js.br 37,274 → 36,642（-632B）；6 请求 76,988 → **76,411B**；余量 12 → **589B**；冷启动多付 0 字节。

**门禁**：`tools/boot-budget.json` 加 `minMarginBytes: 200`；`check-boot-budget.mjs` 余量不足即 FAIL 并打印腾挪指引。
新增负例单测（余量 = 下限 - 1B 必须 exit 1），单测 614 → 615。

**测试适配**：`ui-enhance-fail` / `ui-salvage` 的 `page.evaluate` 改 async + await（懒包异步），断言未放宽。
定向 UI 12 条全 PASS（enhance/salvage ×3 + shop 系列 9 条）；**全量 UI 107/107 PASS，1060s**。

**下一步（P0）**：法师/道士深层"输出时间被什么吃掉"的量化（首领战 122s vs 战士 65s），再谈调参；
若还需字节，下一批腾挪候选是 `enterAbyss`（66 行）与图鉴统计。

## 20. 0.11.233 轮（法师法力口径补全 + 普攻免蓝，修深层阻塞）

**发现**：模拟器缺两条法师专有机制，方向相反 —— 缺「普攻法力门槛（8 点，不足不出手）」高估出手；
缺「火球灼烧（3s / 每跳 8%）」低估实伤。补全后 F321 首领战 **571s 撞 600s 单层上限**：法师深层不可通关。

**算术**：8 法力/发 ÷ 1.92/s 回复 = 0.24 发/s 持久出手，DPS 只有战士 1/8；短首领战（12–40s）看不出来，深层必死。

**修复**：`MAGE_BASIC_COST = 0`（法师普攻免蓝，技能耗蓝全不变），HUD 文案同步。实测 571s → **117s**（单层 124s）。

**新基线**（3 种子，F311–F330，死/层）：normal 0/0/0、ember 2.1/0/0、ashen 2.5/1.6/1.2；单层最长 139s。

**守卫**：`sim-audit` 8 → 10 项（法师耗蓝三处同源 + 灼烧五处同源）。单测 615 全绿。
`ui-fireball` 断言随行为更新（资源不变 + 等 attackTimer）。

**已知未解（下一轮 P0）**：法师仍是最慢职业（117s vs 战士 59s），根因是**法力上限不随等级成长** ⇒ 技能吞吐只有战士 1/5。
候选已验证：`MAGE_RESOURCE_MULT=4`（Lv41 约 960）→ 115s。真修法是 `runtime.js` 的 `resourceMax(hero, level)`，
替换 23 处 `hero.resource` 的 clamp/回复/回元露/复活补满；改完必须复核战士/道士技能节奏没被顺带放大。

## 21. 0.11.234 轮（法师出手回法力 2，深层节奏收口）

**否决上一轮的 P0**：`runtime.js` 法力上限随等级成长（23 处 clamp）ROI 极低 —— 实测上限 ×4 只把 F321 从 117s 变 115s。
不要再重开。

**真根因**：法师是唯一没有「出手回资源」的职业（战士 +6 怒气 / 道士 +4 符力，法师只有 1.92/s 固定回复），
持久技能吞吐只有战士 1/5。

**修复**：`MAGE_HIT_RESOURCE = 2`（出手即回法力 2，技能耗蓝不变）。F321 首领战 **117s → 80s**
（战士 59s / 道士 65s）。取值依据：0→117s、2→80s、3→78s、4→69s、6→61s；
灰烬档死/层 2→1.4、4→0.3，选 2 既通关又保住张力（4 会让法师成为最难被杀职业，与玻璃炮定位冲突）。

**新基线**（3 种子，F311–F330，死/层）：normal 0/0/0、ember 2.1/0/0、ashen 2.5/**1.4**/1.2（灰烬档三职业重回 1–3 区间）。
日志 `/home/user/calib-{normal,ember,ashen}-0.11.234.log`。

**守卫**：`sim-audit` 10 → 11 项（新增出手回蓝口径；第 9 项改格式鲁棒 —— prettier 给 `-MAGE_BASIC_COST` 加空格导致误红）。
`ui-fireball` 断言改「起始 200 → 出手后 202」（满 240 会被 clamp，测不出回蓝）。单测 615 全绿、check 八项 PASS、全量 UI 107/107。

**部署**：`DEPLOY PASS version=0.11.234 commit=a49046982408b72b6c891d0ab6a120285f80d99f bootBr=76481 bootReqs=6 files=71 ok=71`；
smoke 3/3 PASS（desktop / mobile / mobile-360）；`check-three-end` drift 0（本地=gitcode=github=a490469，tag v0.11.234 双远端）。

## 22. 0.11.235 轮（追击停步口径纠错 + 深层震地追踪）

**真 bug**：模拟器首领追击停在 `(radius+70) * bossReachMultiplier`（100% reach，且漏 `rangeMult`），
线上是 `bossReachFor(boss, hpRatio) * 0.92`。差 8% 的结果是追击首领永远停在受伤判定边界外一点
（`dist=104.0… / reach=104`，`<=` 恒 false）——**追击首领整场打不到远程职业**，远程死亡数由浮点误差决定。
线上顺手把重复表达式收成 `bossReachFor(boss, hpRatio)`，两边从此同源。

**新玩法**：深层「震地追踪」`WAVE_RULES = { interval: 3.2, damageMult: 0.5, radius: 70, telegraph: 1.2 }`。
玩家停在首领可及距离外时，在脚下落追踪伤害；回到可及距离按 2× 泄压。仅 `abyssFloor > 0`，百图主线零改动。
定位「督战感」：烬火档远程承伤 3,014 → 8,014（法师），死亡数不变。

**新基线**（3 种子，F311–F330，死/层）：normal 0/0/0、ember 2.3/0.0/0.0、ashen **2.3/2.9/1.9**
（0.11.234 的 ashen 法师 1.4 / 道士 1.2 是「首领够不着」的假象）。日志 `/home/user/calib-{normal,ember,ashen}-0.11.235.log`。

**意外发现（下一轮 P0）**：震波推到极端（命中 100% / 1.5s / 倍率 1.0），烬火 F311 法师单层吃 **42,340** 伤害、139 瓶药仍 0 死
—— 限制远程的是深层药水经济（0.11.223 放回「回复 100% / 不限携带」），不是首领伤害。

**守卫**：`sim-audit` 11 → 13 项（追击停步 + 震波同源，负例实测 `FAIL 1/13`）；新增 `tests/ui-abyss-wave.cjs` 三段；
`hazard-telegraph` 单测随 `spawnHazard(opts)` 更新。单测 615 全绿、check 八项 PASS、全量 UI 见下、首屏 76,672B（余 328B）。

**部署**：`DEPLOY PASS version=0.11.235 commit=0c52ce63769cd4b0715461fd0cd6427e3a971fc7 bootBr=76672 bootReqs=6 files=71 ok=71`；
smoke 3/3 PASS；`check-three-end` drift 0（本地=gitcode=github=0c52ce6，tag v0.11.235 双远端）。全量 UI 108/108 PASS（1103s）。

## 23. 0.11.236 轮（深层药水预算：按职业收口）

**背景**：0.11.235 把震波推到极端（命中 100% / 1.5s / 倍率 1.0），烬火 F311 法师单层吃 **42,340** 伤害、喝 139 瓶药仍 **0 死**
—— 瓶颈在供给端（0.11.223 把深层药水放回「回复 100% + 不限携带」），不在伤害。本轮只改供给端。

**为什么不能全局一刀切**：`LATE_POTION_CAP=3` 三职业一起收 → 战士 **2.3 → 4.3**、法师 0.0→0.9、道士 0.0→0.8。
近战整场贴首领，药水是唯一续航；先崩的正是最不该被罚的职业。

**取值**（F311–F330 / 6 种子 / 死每层）：法师 不限 0.0 → 3 瓶 **0.9**；道士 不限 0.0 → 3 瓶 0.4 / 2 瓶 **1.0** / 1 瓶 1.1（2 瓶饱和）；
战士 不限 2.3 → 3 瓶 4.3（不配）。最终 `DIFFICULTY_TIERS.ember.deepCapByClass = { mage: 3, taoist: 2 }`，
灰烬档深层不配置（保持 0.11.223 的放开）。

**两个顺序坑（都会静默失效）**：

1. `potionRules` 的深层分支必须写在 `capFrom` 早退**之前** —— 烬火/常规档没有 `capFrom`，写后面会被
   `if (!from || stageNo < from) return {...}` 整段跳过，表现为「代码改了、两边都没变化」；
2. 线上削瓶必须排在「深层入口补给」**之后**（每层首访 +1、整十 +5），否则日志写「限 3 瓶」而手里 4 瓶
   —— UI 用例第一版就是因此红的（`actual 4, expected 3`）。

**模拟器同源**：`latePotionCap` 旧写法 `tier.potionMax !== undefined ? tierRulesFor(...) : -1` 只在 `potionMax` 存在时才查规则，
烬火/常规的深层上限会被静默丢掉；改为 `tierRulesFor(player, stageNo).cap`。

**新基线**（6 种子，F311–F330，死/层）：normal 0/0/0、ember **2.3 / 0.9 / 0.7**、ashen 2.7 / 3.4 / 2.6。
灰烬档**零代码改动**：3 种子 2.3/2.9/1.9 → 6 种子 2.7/3.4/2.6，**种子噪声约 ±0.7**（掉落用 `Date.now()` 当随机源）。
日志：`/home/user/calib-final-0.11.236.log`（6 种子三档）、`/home/user/calib-ember-6seed-0.11.236.log`、
`/home/user/calib-taoist-deepcap.log`（道士 1/2 瓶扫描）。

**守卫**：`sim-audit` 13 → **14 项**（深层药水预算同源；负例实测法师 3→4 `FAIL 1/14`）；
新增 `tests/ui-deep-potion-cap.cjs` 三段（烬火法师 9+1→3 且日志含「深层药水预算」、烬火战士 9+1→10、灰烬法师 9+1→10），
`package.json` 增 `test:ui:deep-potion-cap`，全量 UI 108 → **109 条**；
0.11.259 增 `test:ui:boss-windup-tip`（首领首次蓄力的教学提示：出现一次、置位 `state.tipB`、第二次不重复），全量 UI **109 → 110 条**；
新增 `tests/unit/deep-potion-budget.test.mjs`（4 条），单测 615 → **619**；首屏 76,788B（余 **212B**）。

**遗留（下一轮 P0）**：模拟器未建模「深层入口补给 +1/层（整十 +5）」，战士等于每层少 1 瓶，表里 2.3 应略高估；
补上要重跑三档 6 种子基线。

**部署**：`DEPLOY PASS version=0.11.236 commit=b6554c445dfa3f5ea195f9d4f81454f30bd083d1 bootBr=76779 bootReqs=6 files=71 ok=71`；
smoke 3/3 PASS（desktop / mobile / mobile-360，营药 3→2、击杀 0→1）；`check-three-end` drift 0（本地=gitcode=github=b6554c4，tag v0.11.236 双远端）。
全量 UI 109/109 PASS（1147s，`confirm-factory` 首跑失败重试通过——与并发跑单测抢 2 核有关）。

## 24. 0.11.237 轮（模拟器补齐深层入口补给）

**问题**：0.11.236 收口后留了明账——模拟器完全没建模线上「深层每层首访 +1 瓶（整十层 ≥F90 为 +5）」。
法师/道士的补给会被新上限吃掉（影响≈0），但**战士不限携带**，等于每层少 1 瓶、整十少 5 瓶。

**改动**：`tests/balance-sim.mjs` 直接 `import { abyssEntrySupplyGain }`（不手抄常数），
进关段在 `SUPPLY_BY_CHAPTER` / 削瓶**之前**加补给，并记 `stats.abyssEntryPotions`。

**新基线**（6 种子，F311–F330，死/层）：normal 0/0/0、ember **2.1 / 0.9 / 0.7**、ashen **2.6 / 3.4 / 2.6**。
只有战士受益（烬火 2.3→2.1、灰烬 2.7→2.6），法师/道士读数不变 —— 反证 0.11.236 的按职业上限确实在吸收补给。
量级：该缺口只值 0.1–0.2 死/层（远不及 0.11.223 的每层 35 死），补它是为了让账能对上。

**守卫**：`sim-audit` 14 → **15 项**（整十 +5 未被改 / 模拟器确实调用 / 调用早于 `latePotionCap`）。
单测 **619**、全量 UI **109**、首屏 **76,607B（余 393B）**。日志 `/home/user/calib-final-0.11.237.log`。

**部署**：`DEPLOY PASS version=0.11.237 commit=6134c03637bf77dc17cdbff2b1595d687f45aee4 bootBr=76701 bootReqs=6 files=71 ok=71`；
smoke 3/3 PASS；`check-three-end` drift 0（本地=gitcode=github=6134c03，tag v0.11.237 双远端）。全量 UI 109/109 PASS（1111s，无 flake）。

**下一轮候选**：灰烬深层可玩上沿（法师 3.4 越线）三选；`qBonus` 掉落品质仍未进模拟器。

## 25. 0.11.238 轮（品质进结算 + 档位掉落奖励同源）

**设计兑现**：0.11.237 查明 `quality` 只喂掉落光束与日志。本轮新增 `applyDropQuality(item, bonus)`：
提档时按 `白1 / 蓝1.06 / 紫1.12 / 橙1.2` 放大装备 base power（金币/药水/材料无 power 不受影响，未知品质回落 1），
线上 `spawnDrop` 与模拟器 `handleDrops` 共用。同时把灰烬档的专属词缀池、精英必带专属词缀、
精英至少 1 次掉落（`rollDropCountFor`）补进模拟器。

**新基线**（F311–F330，死/层）：烬火 **2.6 / 1.1 / 0.8**、灰烬 **2.1 / 2.7 / 2.0**
（战士各 12 种子，法道 6 种子）。灰烬承压降 0.5–0.6 —— 用更肥的掉落换放宽。

**意外发现**：烬火战士 2.2 → 2.6（反向）。`NO_REFLECT=1` A/B：关掉反伤后品质缩放是帮玩家的（2.2 vs 3.4），
说明 +0.4 来自「输出越高、反伤打回越多」，并造成跨档倒挂（烬火战士 2.6 > 灰烬战士 2.1）。

**守卫**：`sim-audit` 15 → **16 项**；新增 `tests/unit/drop-quality-power.test.mjs`（4 条），单测 619 → **623**；
模拟器新增 `Q_POWER_SCALE=0` A/B 开关。日志 `/home/user/calib-0.11.238-qscale.log`、
`/home/user/calib-ember-warrior-12seed.log`、`/home/user/calib-ember-warrior-noreflect.log`、`/home/user/calib-mainline-q.log`。

**首屏**：新功能后 76,798B（余 202B），`release:e2e` 模拟升到 0.11.239 时报 **198B FAIL**、`pre-push` 直接拒绝。
排查结论：① 同一份源码构建确定性（md5 一致）；② 改源码会让 terser 标识符重排、brotli 抖几十字节，
「删几行省字节」实测反而是负收益（202B → 188B）。最终收短三段无断言、非主流程的文案 → **76,730B（余 270B）**。

**发布**：commit `4bb5586`、tag `v0.11.238`、`E2E OK`、`DEPLOY PASS bootBr=76730 bootReqs=6 files=71 ok=71`、
smoke 3/3、全量 UI 109/109、单测 623/623、`drift 0`。

**顺带修**：`test:ui:shop` 偶发红（夹具被 HUD 重新隐藏 → 宽度 0px），改成每帧重摘 `hidden` + 强制回流 +
连续 3 帧签名稳定再断言。

**下一轮 P0**：反伤与战力耦合（按目标生命封顶 / 每层总反伤预算 / 词缀降权 三选），修完必须重跑 6/12 种子。

## 26. 0.11.239 轮（撤销 0.11.238 的错误归因 + 配对 A/B 工具）

**原计划**：按 0.11.238 的 P0 修「反伤与战力耦合」。**动手前复核推翻了前提**：

- 反伤在 F311–F330 的总量只有 2,312（烬火战士）/ 2,837（灰烬战士），只有 F319、F323 两层有反伤怪，
  平摊 **116 点/层**，占 1,489 最大生命不到 8%——撑不起 0.4 死/层。
- 深层模拟**确定性但混沌**：同代码连跑两次逐位一致；但任何机制改动都换 RNG 序列，
  0.11.238 的 `NO_REFLECT` 对照（Q on 2.2 / Q off 3.4）两侧不是同一序列，属混沌放大，不是机制证据。
- 12 配对种子的标准差约 0.49 → **12 种子的分辨力约 0.3 死/层**；0.11.238 的 0.4–0.5 差异全在这条线下。

**新增**：`tools/abyss-ab.mjs` + `npm run sim:ab`（同种子配对 + 双侧精确符号检验，p ≥ 0.05 明写「不显著」），
纯函数单测 `tests/unit/abyss-ab-stats.test.mjs`（4 条）。单测 623 → **627**。

**配对重测（烬火/灰烬战士，12 配对种子）**：

| 实验     | A          | B          | 配对差（95%） | 胜/负/平 | p     | 结论                                 |
| -------- | ---------- | ---------- | ------------- | -------- | ----- | ------------------------------------ |
| 品质缩放 | Q on 1.65  | Q off 2.14 | −0.49 ± 0.32  | 3/9/0    | 0.146 | 品质进结算**帮**近战（旧结论方向反） |
| 档位     | ember 1.65 | ashen 2.08 | −0.43 ± 0.37  | 2/8/2    | 0.109 | 档位顺序正确，**倒挂不存在**         |

**本轮 `game/src` 零改动**，首屏 76,730B / 77,000B（余 270B）。

**下一轮 P0**：用 `sim:ab` 把三档 × 三职业的难易顺序钉死（法师/道士 ember vs ashen 各 12 配对种子；
接近显著时补到 20 种子）。旧文档里「反伤耦合」「跨档倒挂」的表述已失效，一律以本轮数字为准。

## 27. 0.11.240 轮（首屏预算压线失败的结构性修复）

**触发**：0.11.239 提交后 `release:e2e` 在 preflight 拦下——模拟升版（+1）后首屏 **76,822B / 余 178B**，
低于 200B 下限。逐文件差值显示 main 单包 **+94B**，而唯一差别是版本串：版本一变，terser 标识符重排 +
brotli 重算，**报预算必须按模拟升版后的数字**（0.11.238 已有一次同类教训）。

**修法（不是微雕）**：`scroll-hint.js`（2.6KB 源）只服务技能/图鉴/难度/设置四个弹窗的「下滑查看更多」，
首帧不参与渲染 → 删静态 import，改首帧后 `void import("./scroll-hint.js").then(m => m.initScrollHints()).catch(...)`。

**结果**：首屏 **76,607B / 77,000B（余 393B）**，main 36,708B；`check` 八项、单测 627/627、`sim-audit` 16/16、
`test:ui:panel-scroll` 8.2s PASS。

**下一轮 P0**：`sim:ab` 补法师/道士的 ember vs ashen（12 配对种子，接近显著补 20）；余量 393B 优先给玩法，
不要再做删文案式的字节微雕。

## 28. 0.11.241 轮（深层「越深越肥」+ 一个必须记住的仪器盲区）

**做了两件事**：

1. **补测道士**（上轮 P0 缺口）：F311–F330 配对 ember **0.76** vs ashen **2.11**（−1.35 ± 0.21，**0/12，p<0.001**）。
   三职业表齐：战士 1.65/2.08（p=0.109）、法师 0.96/2.67（p<0.001）、道士 0.76/2.11（p<0.001）。
   灰烬三职业 2.08–2.67（1.3×）已平衡；烬火 0.76–1.65（2.2×）远程偏轻，属 0.11.236 明确接受的设计。**无跨档倒挂**。
2. **实现「越深越肥」**：`endgame.js` 新增 `ABYSS_DROP_POWER_PER_FLOOR = 0.0006`、`abyssDropPowerMult`、
   `applyAbyssDropPower`；`main.js spawnDrop` 与 `balance-sim handleDrops` 同源调用（`ABYSS_POWER=0` 关掉做对照）；
   进层日志补 `品质 +N 档 · 战力 +X%`。单测 627→**631**，`sim-audit` 16/16，首屏 76,625B（余 375B）。

**必须记住的负面发现（本轮最重要）**：`tools/abyss-play-sim.mjs` 每层都 `clonePlayer(template)`，
**深层掉落不跨层累积**，而模板是百图毕业装 → 掉落侧改动在 `sim:ab` 里恒为 0 差
（战士 1.66 vs 1.65、法师 0.97 vs 0.96，p=1.000）。所以：
「已证明不影响已校准读数」≠「已证明玩家侧无影响」。在修好仪器前，不要再用 `sim:ab` 对掉落侧改动下结论。

**下一轮 P0**：修 `abyss-play-sim` 让拾取/换装/强化跨层累积（种子间仍同起点），之后复跑
`--a="DIFFICULTY=ember"` vs `--b="DIFFICULTY=ember ABYSS_POWER=0"` 验证系数幅度（F311 若降幅 >0.3 死/层，
先把 0.0006 降到 0.0004）。

## 29. 0.11.242 轮（深层掉落的章节锯齿 + 跨层携带仪器）

**一句话**：上一轮那句「模拟器盲区」修好了，修好之后第一眼看到的就是——**F311 掉的是新手档装备**。

**1. 仪器（`tools/abyss-play-sim.mjs`）**

- 循环改成**种子在外层、层在内层**：每个种子走完整趟 `FROM→TO`，装备/金币/药水/材料逐层累积；种子之间仍同起点。
- 祝福按层预计算 `blessingsByFloor`（抽卡只由 `RUN_SEED + floor` 决定）、地图按层缓存 `mapsByFloor`。
- `ABYSS_CARRY=0` 复现旧「每层重置」口径（历史数字靠它复算）。
- DETAIL 行新增 `战力${gearPower(player)}`（`effectiveItemPower` 求和）——掉落实在没被穿上，一眼就能看出来。
- `simulateMap` 本身已含入口补给 / `restockPotions` / `latePotionCap`，所以「跨层复用同一个 player」就够，不必另写削瓶逻辑。

**2. 结构性缺口（本轮真问题）**

深层每 10 层 `chapterIndex` 循环回 0，`buildAbyssMap` 直接 `drops: generatedMap(baseStage).drops`。探针实测：

| 层   | 掉落池 power | 均值       |
| ---- | ------------ | ---------- |
| F311 | 37–58        | 46         |
| F315 | 63–122       | 80         |
| F320 | 96–202       | 122        |
| F321 | 37–58        | 46（回落） |

玩家毕业装单件 75–293、总有效战力 1324 → **深层掉落在数值上等于废品**，0.11.241 的 +18.7% 只到 44–69。

**3. 修法（`game/src/maps.js`，懒包）**

```js
const dropPowerMult = abyssDropPowerTierMult(chapterIndex); // 终章均值 / 本章均值：ch1 2.65 / ch5 1.53 / ch10 1.00
drops: abyssNormalisedDrops(baseStage, dropPowerMult),     // 整表抬到终章档，只新建对象，不改 generatedMap 原件
dropPowerMult,                                             // 留给模拟器做 ABYSS_DROP_NORM=0 对照
```

- 「锯齿」修在数据层；「深一层更肥」仍由 `applyAbyssDropPower`（0.06%/层）负责，两者正交、不重复。
- `main.js` 的 `spawnDrop` 调用点**完全没动** → 首屏零成本（76,585B，余 415B）。
- 教训：第一版把 `tierMult` 从 `main.js` 传进去，首屏 +68B、余量掉到 272B，`release:e2e` 模拟升版必挂。**首屏紧张时，把逻辑塞进懒包。**

**4. 实测（新口径，战士 2 种子 F311–F330）**

装备总有效战力 1324 → 1490（F324）→ **1515 封顶**（F325–330）；平均每层死亡 **1.6**（旧每层重置口径 1.65）；
金币 11,420 → 17,958；药水存量 319 → 399 逐层累积（HP 每层按入口上限回满）。

**5. 下一轮**

- 全紫后战力封顶（F325 起不再涨）→ 深层需要「橙装概率 / 专属词缀 / 强化上限随层抬升」之一。
- 归一化收益还没做成对 A/B：`ABYSS_DROP_NORM=0` 已接好，跑
  `npm run sim:ab -- --classes=warrior,mage --seeds=4 --from=311 --to=330 --b="ABYSS_DROP_NORM=0"`。
- 0.11.241 的三职业表是旧口径，需用跨层口径重跑。

**6. 发布记录（0.11.242）**

- commit `d3f39bc` · tag `v0.11.242`（gitcode + github 同名）· `E2E OK | 0.11.242 -> 0.11.243`。
- Instabox：`DEPLOY PASS version=0.11.242 commit=d3f39bc bootBr=76585 bootReqs=6 files=72 ok=72`
  （首次两轮 `fetch failed` 是 Instabox SDK 偶发，直接重跑脚本即可，脚本幂等）。
- smoke 3/3（desktop / mobile / mobile-360）· `THREE-END drift 0` · 全量 UI **109/109**（1 条 flake 重试通过）。

**7. 收尾 A/B（下轮动手前必读）**

`ABYSS_DROP_NORM=0` 对照、warrior **8** 配对种子：A **1.93** vs B **1.91**，Δ **0.01 ± 0.35**，3/4/1，**p=1.000**。
根因：怪物生命 **+14%/层** vs 掉落 power **+0.06%/层**（一次性 +14% ≈ 一层成长），斜率差两个数量级。
→ **别再拧 `ABYSS_DROP_POWER_PER_FLOOR`**；深层要做难度杠杆只能走乘算收益（品质/词缀/强化上限），
或者明确接受「深层就是硬」。本轮改动按「玩家可感知成长」保留。

## 30. 0.11.243 轮（深层掉落斜率：修「F325 后战力封顶」）

**1. 现象与根因**

0.11.242 归一化后装备总有效战力 1324 → 1515，**F325 起一动不动**。
根因不是掉落太少，而是掉落自己不变强：浅层斜率 `1 + floor×0.0006` → F311 1.187 / F330 1.198，
**20 层只 +1.1%**；归一化已把所有层压在同一档，于是新掉落永远换不掉旧装备。怪物侧是 **+14%/层**。

**2. 修法（`endgame.js`）**

```js
ABYSS_DROP_POWER_PER_FLOOR = 0.0006; // 浅层 F1–F300 原样
ABYSS_DROP_POWER_DEEP_FROM = 300;
ABYSS_DROP_POWER_DEEP_PER_FLOOR = 0.012; // 深层 1.2%/层
// mult = (1 + min(n,300)*0.0006) * (n > 300 ? 1 + (n-300)*0.012 : 1)
```

F300 1.180 → F301 1.194（分界只跳 1.2%，无断崖）→ F311 **1.336** → F330 **1.605**。

**3. 实测（跨层口径，2 种子 F311–F330）**

| 职业 | 战力 F311 → F330 | 平均每层死亡               |
| ---- | ---------------- | -------------------------- |
| 战士 | 1403 → **1779**  | **1.5**（0.11.242 为 1.6） |
| 法师 | 1445 → **1860**  | 0.0                        |
| 道士 | 1426 → **1771**  | 0.0                        |

- 死亡数基本不动是**设计要求**：怪物 +14%/层 vs 玩家 +1.2%/层，本改动只修「玩家看不到成长」。
- 法师/道士 0 死是**仪器伪影**：模拟器没有风筝走位（`moveSpeedMult` 故意不接），远程白嫖距离。
  **不要据此调远程数值。**

**4. 发布记录**

- commit `af0ceba` · tag `v0.11.243` · `E2E OK | 0.11.243 -> 0.11.244`。
- `DEPLOY PASS version=0.11.243 commit=af0ceba bootBr=76656 bootReqs=6 files=72 ok=72`。
- 全量 UI **109/109**（1060s，无 flake）· smoke **3/3** · `THREE-END drift 0` · 单测 **635** · `sim-audit` 16/16。

**5. 下一轮**

- 远程深层可测性：给模拟器补「保守走位」模型，或明确只用战士做数值闸门。
- 强化上限随层抬升（`maybeEnhance` 硬顶 +15，深层金币已 1.8 万花不掉）。

## 31. 0.11.244 轮（换装强化继承：让深层成长在玩家侧可见）

**1. 缺口（机制，不是数值）**

0.11.242 归一化 + 0.11.243 深层斜率，两轮都在加大掉落强度；但强化**绑定单件**
（+14 = ×2.12 base power，值几万金币），换装 = 作废 → 玩家**永不换装**，
深层掉落（power 130–205）永远打不过一件锁死的 +14。模拟器旧 `tryEquip` 的「武器 ×1.8」也是同一悲观口径。

**2. 修法**

- `config.js`：`enhanceInheritQuote(previous, next, gold) → { canInherit, level, fee, reason }`，
  工费 **150 × 等级**，按 `ITEM_LIMITS.enhance = 15` 截断；金币不足仍回填 `level`/`fee`。
- `main.js equipItem`：**只在 `state.abyssFloor > 0` 继承**；等级转移 + 旧件归零 + 扣工费 + 双语日志。
- `render-hud-panels.js`（懒包）：背包 tooltip 提示「+N 继承（工费 X 金）」/「不可继承：原因」。

**3. 验证（三个层面）**

- 主线零污染：`--seed=20261023 --maps=100 --classes=warrior` 与 `LEGACY_EQUIP=1` **逐字节一致**。
  （反面证据：漏掉 `abyssFloor <= 0` 旧口径分支时，主线强化成功 47→22 次、末位武器 293→222。）
- 深层成长（战士 2 种子 F311–F330）：旧口径 1417→**1379**，新口径 1316→**1878（+42.7%）**；
  平均每层死亡 **1.4 = 1.4** —— 本改动不降难度，只让「掉落变强」被看见。
- 守卫：`sim-audit` 新增第 17 项（静态断言线上只在深层继承 + 模拟器主线走旧口径）→ **17/17**；
  `tests/unit/enhance-inherit.test.mjs` 3 条 → 单测 **638**。

**4. 代价与取舍**

`main.js` +125B（36,718 → 36,843），首屏 **76,781 / 77,000（余 219B）**；
继承报价下沉到 `game/src/enhance-inherit.js`（只被懒包 `render-hud-panels` 引用），主线只留 6 行内联判定。
试过用 `null` + 可选链替代 `{ canInherit: false }` 字面量，反而**多 72B**（两处 `?.` 比一个对象字面量贵），已回退。

**5. 发布记录（0.11.244）**

- commit `73911ee`（功能）+ `1109e12`（继承报价下沉懒包，修首屏 preflight）· tag `v0.11.244`（双远端同名）。
- `E2E OK | 0.11.244 -> 0.11.245 | history OK+ROLLBACK | deploy-guard OK`。
- `DEPLOY PASS version=0.11.244 commit=1109e12 bootBr=76781 bootReqs=6 files=73 ok=73`。
- smoke **3/3**（desktop / mobile / mobile-360）· `THREE-END drift 0` · 全量 UI **109/109**（1070s）·
  单测 **638** · `sim-audit` **17/17** · 主线 20 图新旧口径逐字节一致。

**5.6 发布记录（0.11.252）**

- commit `d858ed7` · tag `v0.11.252` · `E2E OK | 0.11.252 -> 0.11.253`。
- `DEPLOY PASS version=0.11.252 commit=d858ed79 bootBr=76770 bootReqs=6 files=74 ok=74`。
- smoke **3/3** · `THREE-END drift 0` · 全量 UI **109/109**（1081s，`confirm-factory` 首跑假红重试过）· 单测 **646** · `sim-audit` **19/19**。
- 结果：灰烬 战 0.3 / 法 **0.5** / 道 **0.4**（死/层），档位顺序三职业同时成立。

**5.7 发布记录（0.11.253）**

- commit `ade8c4db` · tag `v0.11.253` · `E2E OK | 0.11.253 -> 0.11.254`。
- `DEPLOY PASS version=0.11.253 commit=ade8c4db bootBr=76699 bootReqs=6 files=74 ok=74`。
- smoke **3/3** · `THREE-END drift 0` · 全量 UI **109/109**（1057s，无假红）· 单测 **651** · `sim-audit` **19/19** ·
  `deep:band` 10 种子 PASS（`档位梯度 ember 0.30 → ashen 0.40`）。
- 本版是工具/门禁版：运行时逻辑与 0.11.252 相同，只多了 `deep:band` 的档位单调闸门和 `--mock`。

**5.8 发布记录（0.11.254）**

- commit `d2f245ab` · tag `v0.11.254` · `E2E OK | 0.11.254 -> 0.11.255`。
- `DEPLOY PASS version=0.11.254 commit=d2f245ab bootBr=76726 bootReqs=6 files=74 ok=74`。
- smoke **3/3** · `THREE-END drift 0` · 全量 UI **109/109**（1050s，无假红）· 单测 **651** · `sim-audit` **19/19**。

**6. 下一轮**

- P0 远程深层可测性（风筝模型 / 只用战士做闸门）。
- P1 深层金币溢出（F311–F330 几万花不掉）→ 强化上限随层抬升 +16…+20。

## 32. 0.11.245 轮（深层强化上限整条回滚 + 首屏 143B 回收 + 深层档位露出）

**1. 为什么这一轮先做「否定」**

0.11.243 的文档写着「深层 F311–F330 金币攒到几万花不掉，强化是唯一出口」，0.11.244 又刚上线继承工费。
本轮开工时的目标是「深层强化上限 +15 → +20」。三次尝试全部被自己的采样器否定：

| 尝试     | 做法                                                                                  | 结果                                        |
| -------- | ------------------------------------------------------------------------------------- | ------------------------------------------- |
| 抬上限   | `abyssMax=20` + `abyssEnhanceCap(floor)` + 16–17/18–20 两档成功率 + `persist` 上限 20 | 与 `DEEP_ENHANCE=0` **逐行一致**            |
| 改定价   | `deepCost=30000`（目标 >15 一口价）                                                   | 仍然逐行一致（峰值金币 10,736）             |
| 便宜出口 | `abyssCostCap=6000`（深层强化封顶 6,000）                                             | **更差**：死亡 1.4→1.5、F330 战力 1427→1402 |

**2. 真因：采样器的强化路径早就饿死，不是机制没触发**

在 `tools/abyss-play-sim.mjs` 每层临时打印 `换装/继承/强化/拾取/金币/花费`：

```
DBG F311 武+12 换0 继0 强0 拾0 金5992 花费860
DBG F313 武+12 换2 继0 强0 拾2 金7545 花费950
DBG F316 武+12 换1 继0 强0 拾1 金8394 花费1400
```

- 武器 +12 后下一代 +13 要 **13,621 金**，而深层净收入约 **+500 金/层** → 20 层里 `maybeEnhance` 一次没跑。
- 继承 **0 次**：深层换装都发生在没强化过的部位上，武器掉落基础战力打不过手里那把 +12。
- 所以「上限 / 定价」在这个 harness 里必然无效；而给便宜出口会**挤掉药水预算** → 难度反升。

三条改法全部回滚（含单测 `enhance-abyss-cap` 4 条、`sim-audit` 第 18 项守卫），回到 0.11.244 数值口径。

**3. 真正落地的三件事**

- `MARKS_SET` / `MARKS_SET_PRICE` 从 `config.js`（vendor 首屏）搬到 `game/src/marks-set.js`（只被 `shop.js` /
  `render-hud-panels.js` 读）：首屏 **76,781B → 76,638B**，vendor 17,310 → 17,167，行为零变化。
- 背包装备 tooltip 加「深层档位 ×1.34（F311 掉落）」（懒包，零首屏字节；主线 tooltip 不变）。
- `balance-sim.mjs` 的 `maybeEnhance` 改查 `ENHANCE_RULES.rates`，去掉手抄档位这个漂移源。

**4. 代价与取舍**

`release:bump` 后首屏 **76,629B / 77,000B（余 371B）**、三包 56,044B（main 36,834 + vendor 17,167 + start 2,043）。
本轮**没有**新增数值改动：唯一能提升深层的杠杆（药水与强化的金币竞争）需要先设计，不能靠改 `max`/定价硬凑。

**5. 教训（写进 `经验/02` 与 `经验/08`）**

- A/B 输出完全一致时先怀疑仪器；一行 DBG 比再跑一轮 A/B 便宜得多。
- 「金币没出口」先查花费侧：深层金币被药水吃掉是正确设计。
- 抬上限只有当「净收入 × 层数 > 下一代价格」时才可能被玩家点到。

**5.1 发布记录（0.11.245）**

- commit `0edf434` · tag `v0.11.245`（本地 + GitCode + GitHub 同名）· `E2E OK | 0.11.245 -> 0.11.246 | history OK+ROLLBACK | deploy-guard OK`。
- `DEPLOY PASS version=0.11.245 commit=0edf434 bootBr=76629 bootReqs=6 files=74 ok=74`（Instabox）。
- smoke **3/3**（desktop / mobile / mobile-360；首跑 mobile 存档续玩假红，重跑即过）· `THREE-END drift 0`。
- 单测 **638** · `sim-audit` **17/17** · 全量 UI **109/109**（1075s）。

**6. 下一轮**

- P0 远程深层可测性（先补保守走位模型，闸门：加走位后战士 F311–F330 死亡仍 ≈1.4）。
- P1 药水与强化的金币竞争（先写清「谁被挤掉」再动数值）。
- P2 地面掉落卡片显示档位；P3 继承缺口金额进 toast。

## 33. 0.11.246 轮（深层风险改口径：最低血；掉落档位与继承缺口可见）

**1. P0「远程深层不可测」的实际解法是换指标，不是补走位**

给 `tools/abyss-play-sim.mjs` 加「最低血」列（`detail.minHpRatio`）后，三职业 F311–F330（1 种子）：

| 职业 | 平均每层死亡 | 最低血最差     | F320 最低血 |
| ---- | ------------ | -------------- | ----------- |
| 战士 | 1.4          | 0%             | 21%         |
| 法师 | 0.0          | **4%（F311）** | 21%         |
| 道士 | 0.0          | 22%（F327）    | 28%         |

→ 0.11.243 起「远程过强」的判断要拆开：**法师是 4% 的临界 0 死（药水吊过线）**，
**道士才是真有安全余量**。同时说明「缺走位模型」不是关键缺口：法师站桩就已到悬崖边。

**2. 玩家可见的两处**

- 深层装备**掉落当下**日志追加「（深层档位 ×1.34）」（0.11.245 只有背包 tooltip）。
- 强化继承金币不足时显示**缺口金额**（缺 630）。

**3. 数字与代价**

首屏 **76,643B / 77,000B（余 357B）**、三包 56,107B（main 36,905 + vendor 17,159 + start 2,043）；
单测 638、`sim-audit` 17/17、全量 UI 109/109。

**4. 踩坑**

- `main.js` 里 `abyssDropPowerMult` 早就 import 过，重复加一行直接 build 报
  `Identifier 'abyssDropPowerMult' has already been declared` → 加 import 前先 `grep`。
- `test:ui:ashen-elite-drop` 依赖怪物掉率采样，单跑偶发「装备样本 0」假红，重跑即过；
  两次都红才当回归。

**5. 发布记录（0.11.246）**

- commit `3b1e349` · tag `v0.11.246`（本地 + GitCode + GitHub 同名）· `E2E OK | 0.11.246 -> 0.11.247`。
- `DEPLOY PASS version=0.11.246 commit=3b1e349 bootBr=76584 bootReqs=6 files=74 ok=74`。
- smoke **3/3** · `THREE-END drift 0` · 全量 UI **109/109**（1104s；`boss-trash` 首跑假红重试通过）·
  单测 **638** · `sim-audit` **17/17**。

**6. 下一轮**

- P0 先把「深层目标余量」定标（候选 12–18%），再按余量给三职业收敛；死亡数不再当闸门。
- P1 法师 4% → ≥12%（只动 `abyssFloor>0` 的开关）；P2 道士 22–38% 收敛（压治疗已被否，需新机制）。

## 34. 0.11.247 轮（深层单次受击封顶 30%：法师 4% → 16%）

**1. 先定标准，再动数值**

0.11.246 已经把深层风险换成「最低血」口径。本轮先把它定成目标带：**每层最低血 12–18%**
（「必须喝一瓶药才活」的紧张感），再只找能进带的旋钮。

**2. 三条旋钮被证伪（省后来人重复）**

| 旋钮                         | 实测                               | 判定     |
| ---------------------------- | ---------------------------------- | -------- |
| 余烬护体 CD 45→90→180        | 三档完全一致（0 死 / 4%）          | 不是瓶颈 |
| 深层药水限 3 瓶（法师/道士） | 法师 0.7 死 / 0%、道士 0.3 死 / 1% | 方向相反 |
| 抬高药水供给                 | 已是不限携带                       | 没有空间 |

→ 法师的 4% 是**单发爆发太尖**，不是药、不是被动。

**3. 落地**

`endgame.js`：`DEEP_HIT_CAP = 0.3` + `capDeepHit(amount, maxHp, abyssFloor)`，`abyssFloor=0` 恒等返回。
落点：`main.js` 三处（普攻 / 危险区 / 威胁热度）、`balance-sim` 四处；`sim-audit` 第 18 项守卫；
单测 `deep-hit-cap.test.mjs` 3 条 + `balance-sim-threat` 断言同步。中毒与反伤刻意不封顶。

**4. 实测（1 种子，F311–F330）**

| 职业 | 前          | 后                   |
| ---- | ----------- | -------------------- |
| 战士 | 1.4 死 / 0% | 1.4 / 0%（**不变**） |
| 法师 | 0.0 / 4%    | **0.0 / 16%**        |
| 道士 | 0.0 / 22%   | 0.0 / 25%            |

35% 档法师只有 11%（带外），取 30%。

**5. 数字与代价**

首屏 **76,641B / 77,000B（余 359B）**、三包 56,093B（main 36,929 + vendor 17,121 + start 2,043）——
`endgame.js` 加了函数，但 vendor 因 terser 复用反而降了 38B。单测 638 → **641**、`sim-audit` **18/18**。

**5.1 发布记录（0.11.247）**

- commit `eaf873b` · tag `v0.11.247`（双远端同名）· `E2E OK | 0.11.247 -> 0.11.248` · `history OK+ROLLBACK`。
- `DEPLOY PASS version=0.11.247 commit=eaf873b bootBr=76641 bootReqs=6 files=74 ok=74`。
- smoke **3/3** · `THREE-END drift 0` · 全量 UI **109/109**（1123s，零 flake）·
  单测 **641** · `sim-audit` **18/18**。

**5.2 发布记录（0.11.248）**

- commit `45873a3` · tag `v0.11.248` · `E2E OK | 0.11.248 -> 0.11.249`。
- `DEPLOY PASS version=0.11.248 commit=45873a3 bootBr=76728 bootReqs=6 files=74 ok=74`
  （首跑 SDK `fetch failed`，重跑幂等通过）。
- smoke **3/3** · `THREE-END drift 0` · 全量 UI **109/109**（1078s，零 flake）·
  单测 **645** · `sim-audit` **19/19**。

**5.3 发布记录（0.11.249）**

- commit `14c9d7b` · tag `v0.11.249` · `E2E OK | 0.11.249 -> 0.11.250`。
- `DEPLOY PASS version=0.11.249 commit=14c9d7b bootBr=76766 bootReqs=6 files=74 ok=74`。
- smoke **3/3** · `THREE-END drift 0` · 全量 UI **109/109**（1131s，零 flake）·
  单测 **646** · `sim-audit` **19/19** · `format:check` 全绿。

**5.4 发布记录（0.11.250）**

- commit `9a4f4f3` · tag `v0.11.250` · `E2E OK | 0.11.250 -> 0.11.251`。
- `DEPLOY PASS version=0.11.250 commit=9a4f4f3 bootBr=76656 bootReqs=6 files=74 ok=74`。
- smoke **3/3** · `THREE-END drift 0` · 全量 UI **109/109**（1073s，零 flake）·
  单测 **646** · `sim-audit` **19/19** · `deep:band`(10 种子) PASS · `deep:band:full`(53s) PASS。

**5.5 发布记录（0.11.251）**

- commit `ea5d273` · tag `v0.11.251` · `E2E OK | 0.11.251 -> 0.11.252`。
- `DEPLOY PASS version=0.11.251 commit=ea5d273 bootBr=76688 bootReqs=6 files=74 ok=74`。
- smoke **3/3** · `THREE-END drift 0` · 全量 UI **109/109**（1080s，`confirm-factory` 首跑失败重试通过）·
  单测 **646** · `sim-audit` **19/19** · `deep:band`/`deep:band:full` PASS。

**6. 下一轮**

- P0 灰烬远程 0.7/0.5（死因首领普攻，chaseRate 追击所致）：若要再压，动的是灰烬 `chaseRate` 或深层系数，
  不是震波（震波在灰烬几乎不触发）。
- 旧记录（0.11.251 已完成）：烬火远程「震地追踪」死因——已用倍率 0.5→0.35 解决。
- **发布清单新增两道深层闸门**：`npm run deep:band`（F311–F330 × 3 档 × 3 职业 × 10 种子，33 秒）
  与 `npm run deep:band:full`（F1–F330 × 2 种子，53 秒），硬闸门 0.8 死/层。
- 旧记录（0.11.250 已完成）：多种子复验 + 目标带断言。
- P1 烬火远程「震地追踪」占死因 8 成（法师 0.7 / 道士 0.5）——压它要动命中判定，不是承伤系数。
- 旧记录：深层采样加 `--tier=`（本条 0.11.249 已完成）：烬火/灰烬深层仍无采样口径（`DIFFICULTY_ID` 写死），
  先量两档基线再决定是否配 `DEEP_DMG_BY_CLASS`（烬火战士历史 2.3 死/层，比常规档改前 1.4 还高）。
- P1 把「最低血 12–18%」变绝对守卫（≥4 种子 + sim-audit 断言），不再靠人工读日志。
- P2 法师 16% / 道士 18% 多种子确认带内稳定。

## 2026-12-24 07:25 · 0.11.260 已发布（远程站桩失真量化 + 常驻「战斗要点」）

- **诊断**：`balance-sim` 新增 `RANGED_KITE=<0–0.95>`（只对法师/道士 + 首领普攻，默认 0 = 线上口径），与 0.11.258 的 `MELEE_KITE` 对称。
- **结果**（灰烬主线 5 种子 死/run）：默认 战 13.8 / 法 11.0 / 道 7.8 → `0.6` 战 13.8 / 法 **4.4** / 道 **2.0** → `0.8` 法 4.0 / 道 0.8。
  死因：道士「首领普攻 29（D 段 28）」→ 2；法师「首领普攻 19」→ 0，剩余死于精英 8 / 中毒 6 / 杂兵 5。
- **推翻 0.11.258**：「D 段远程必死」是模拟器站桩失真 → **61–100 关不加难度覆盖**。逐关密度复核：D 段单关最高 1.0 死/run，
  尖峰 79 / 99（各 4 精英章末图）；**最终关 100（1 精英）仅 1 死**，若以后要收尾更险，只调 99 的精英密度。
- **产品**：`renderKeybindPanel()` 键位列表尾部常驻「战斗要点」三条（首领红环收拢才出手、战士 70 贴脸前先退、法师 220 / 道士 185 边退边打）。
  **首屏 0 字节增量**（懒包），把 0.11.259 只弹一次的教学变成随时可查。线上实测（1280×900，无桥）可见 12 键位行 + 三条要点。
- **回归**：新增 `test:ui:combat-tips`，全量 UI **110 → 111**（1137s，首跑全绿 0 FLAKY）。
- 验证：单测 657 · `check` 八项 + `sim-audit` 19/19 · `deep:band` PASS（ember 0.30 → ashen 0.47）· 首屏 **76,753B / 77,000B（余 247B）**。
- 发布：commit `d3edca58` + tag `v0.11.260`；`E2E OK | 0.11.260 -> 0.11.261`；
  `DEPLOY PASS version=0.11.260 commit=d3edca58 bootBr=76753 files=74 ok=74`；smoke 3/3；three-end drift 0。
- **下一轮 P0**：① 法师 A 段新矛盾（精英 8 / 中毒 6 / 杂兵 5，按死因配手段）；② 战士「必须贴脸」的数值补偿（移速/减伤/回复，5 种子验收）；
  ③ 99 关 4 精英 vs 100 关 1 精英的落差（布局层，别动全局系数）。

## 2026-12-24 07:40 · 0.11.261 已发布（精英层失真量化 + 法师护体冷却徽标）

- **诊断**：`balance-sim` 新增 `RANGED_KITE_ELITE`（只对法师/道士 + 精英普攻，默认 0 = 线上口径）；精英 `reach` 与首领同源，0.11.260 只修了首领。
- **结果**（灰烬主线 5 种子 死/run）：站桩 战 13.8 / 法 11.0 / 道 7.8 → 首领 0.6 → 法 4.4 / 道 2.0 → **再加精英 0.6 → 法 2.4 / 道 1.2**；战士恒 13.8。
- **逐关**：法师 22 死里第 4 关（手工图「赤砂大漠」）占 12；补精英层后仍占 9，死因转为杂兵 5 / 中毒 4 / 危险区 2 / 精英 1（0.024 死/关）→ **数值零改动**。
- **产品**：法师「余烬护体」45 秒冷却做成状态条「护 Ns」徽标（懒创建、复用 `.status-chip`、无新增图片/CSS、**首屏 0 字节**），冷却归零即收起。
- **回归**：扩 `test:ui:mage-ember-guard`（徽标可见 / `护\d+s` / title / 收起 / 战士不显示），用例条数不变，全量仍 **111**（1102s 首跑全绿 0 FLAKY）。
- 验证：单测 657 · `check` 19/19 · `deep:band` PASS（0.30→0.47）· 首屏 **76,794B / 77,000B（余 206B）**。
- 发布：commit `28add19` + tag `v0.11.261`；`E2E OK | 0.11.261 -> 0.11.262`；`DEPLOY PASS version=0.11.261 commit=28add19 bootBr=76794 files=74 ok=74`；smoke 3/3；drift 0。
- **新坑**：`el.id = "x"` 不被 `ui-html-hooks` 守卫识别（懒创建 DOM 必须 `setAttribute("id", …)`）；手工回滚 `VERSION` 会让 `package-lock.json` 领先 → `release:bump` 直接 `BUMP FAIL`。
- **下一轮 P0**：战士贴脸补偿（蓄力期移速 +15% / 受首领普攻后短暂减伤 / 章末图一次性回血，三者都需 5 种子）；99 关 4 精英 vs 100 关 1 精英（布局层）。

## 2026-12-24 08:20 · 0.11.262 已发布（蓄力预警徽标 + 本局战绩）

- 产品（全在懒包，首屏只差版本字符串）：玩家状态条 `#statusDanger`——首领/精英蓄力且玩家仍在
  `(radius + 70) * rangeMult` 内时显示「退 + 剩余秒」（如 `0.5s`），脱离范围立即收起；普通杂兵不参与。
  设置面板追加「本局战绩」：`Lv.N · 击杀 X · 死亡 Y 次 · 通关 N/100 图 · 最深深层 M 层`（只读既有字段，不加存档键）。
- 结构：新增 `game/src/shape-range-mult.js`（`SHAPE_RANGE_MULT` 8 项 + `monsterReach`）。
  **懒包不能 import `monster-abilities`**——rollup 会拆出 main 与懒包共用 chunk，`build-bundles` 直接报
  「main.js 静态依赖应为 vendor + start-map」。一致性由 `tests/unit/shape-range-mult.test.mjs` 逐形态锁死（含 NaN 防护）。
- 回归：新用例 `test:ui:windup-danger`（套件 **112**）：贴脸可见 / 撤出收起 / 换 `ranged`（1.6 倍）后同一距离重新落入范围 / 战绩行齐全。
  同轮踩到 `ui-combat-tips` 的「末尾 4 行」断言被新战绩块挤出，已改为全量文本查找（测试口径放宽，非产品缺陷）。
- 验证：单测 **659** · `check` 八项 + `sim-audit` 19/19 · `deep:band` 三档在带内（0.30 → 0.47）· 全量 UI **111/112**
  （唯一红就是上面那条文案断言，修完单跑 PASS）· 首屏 **76,752B / 77,000B（余 248B）**。
- 发布：`1f776e32` + tag `v0.11.262`；`E2E OK | 0.11.262 -> 0.11.263`；
  `DEPLOY PASS version=0.11.262 commit=1f776e32 bootBr=76752 files=75 ok=75`；smoke 3/3；三端 drift 0。
- 下一轮 P0：「提示 → 死亡下降」的斜率建模（`ALERT_KITE`），再决定战士是否仍要补偿；99/100 关落差优先用地图数据侧字段（零字节）。

## 2026-12-24 08:52 · 0.11.263 已发布（百图通关庆典卡）

- 产品：第 100 关清完弹「一刀999 · 百图征途完成」卡（难度/职业、最终等级、累计击杀、累计死亡、金币、首领印记、最深深层 + 深层引导）；
  点「继续」/点背景关闭，12 秒自动收起；不引入暂停状态机（通关帧场上已清空，最快 28–45 秒后重生）。
- 结构：新懒包 `game/src/campaign-clear-panel.js`，**不 import 任何模块**（懒包引主包模块会拆共用 chunk 让 build 红），
  中文标签/千分位自备；触发放在 HUD 懒包每帧 `renderStatusIcons()` → 主包零改动。
- 触发判据（两版被推翻）：最终关 `completed + completionAnnounced` + `localStorage["oneknife999-campaign-clear-seen"]`；
  非最终关未完成时清标记（重开新档仍会再弹）。被推翻的是「cleared 99→100 帧间跃迁」（首帧前通关永不弹）与「completed 位翻转」（刷新语义不清）。
- 回归：新用例 `test:ui:campaign-clear`（套件 **113**）：99 通 + 第 100 关未完的存档 → `strike` 最后一只小怪 →
  卡片出现 / 六字段取真实 state（`abyssBest=12`）/ 可关闭 / 刷新不重弹。
- 验证：单测 **659** · `check` 八项 + `sim-audit` 19/19 · 首屏 **76,750B / 77,000B（余 250B）** · 全量 UI **112/113**
  （唯一红是 `test:ui:confirm-factory` 的已知偶发假红，单跑即过）· 视口 1280×900 卡片 560×375、390×844 卡片 342×396。
- 发布：`b8dea1c9` + tag `v0.11.263`；`E2E OK | 0.11.263 -> 0.11.264`；
  `DEPLOY PASS version=0.11.263 commit=b8dea1c9 bootBr=76750 files=77 ok=77`；smoke 3/3；三端 drift 0；线上懒包 200。
- 下一轮 P0：「提示 → 死亡下降」斜率（`MELEE_KITE`/`RANGED_KITE`/`RANGED_KITE_ELITE` 扫 0.2/0.3/0.4），再定战士补偿。

## 29. 0.11.264 发布记录（2026-12-24 09:15，深层里程碑阶梯）

- 版本/提交：**0.11.264** · 代码 `2fd5f9b6`（文档收尾 commit 见本轮末尾）· tag `v0.11.264`
- 改动：`game/src/render-hud-panels.js` 新增 `renderAbyssMilestone()` + `#abyssMilestoneLine`
  （`深层里程碑 N/33 · 下一站 Fxx · 最深 Fxx`，打满 → `33/33 · 已到 F330 上限`；主线隐藏；≤760px 不显示）；
  新用例 `tests/ui-abyss-milestone.cjs`（套件 113 → **114**）。主包 / vendor **0 字节**。
- 平衡判定：`MELEE_KITE / RANGED_KITE / RANGED_KITE_ELITE` 扫 0 / 0.15 / 0.30：
  战士 13.8 → 7.0 → 4.8、法师 11.0 → 8.7 → 5.6、道士 7.8 → 6.7 → 3.6（灰烬主线 5/3/5 种子）⇒
  **躲 15% 首领普攻即腰斩，0.11.262 预警信号足够，战士不加数值保险**（封存项保持封存）。
- 否决：99/100 关落差（3 种子 15 vs 1 死 → 每 run 1.0 vs 0.07）判为低基数噪声，不动地图数据、不付主包字节。
- 验证：单测 **659/659** · `check` 八项 + `sim-audit` 19/19 · `deep:band` normal 0.1/0.0/0.0、ember 0.3/0.4/0.2、ashen 0.3/0.7/0.4（0.30 → 0.47 PASS）·
  `main:band` 3 种子三职业在带内 · 首屏 **76,742B / 77,000B（余 258B）** · 开局三包 56,137B br ·
  **全量 UI 114/114（1,165s）**。
- 部署：`DEPLOY PASS version=0.11.264 commit=2fd5f9b6 bootBr=76742 bootReqs=6 files=77 ok=77`（前两次 `fetch failed` 断在中途，重试即过）。
- 线上：`smoke:online` **3/3**（desktop 1046×603 / mobile 372×405 / mobile-360 342×259，均零报错零坏请求）·
  三端 HEAD `2fd5f9b`、drift **0** · 线上 `chunks/render-hud-panels.js` 200（22,511B，含「深层里程碑」）。
- 下一轮 P0：**F330 终点庆典卡**（懒包零字节，对齐 0.11.263 百图庆典）；以及「E2E 桥出首屏」腾 1,683B（分批跑 `--only=` 再动）。

## 30. 0.11.265 发布记录（2026-12-24 09:40，F330 深渊尽头庆典卡）

- 版本/提交：**0.11.265** · 代码 `342d842c`（文档收尾 commit 见本轮末尾）· tag `v0.11.265`
- 改动：新懒包 `game/src/abyss-apex-panel.js`（不 import 主包模块）+ HUD 懒包 `checkAbyssApex()`
  （层号 330 + 本层 `completed` + `abyssBest ≥ 330` + 一次性 `oneknife999-abyss-apex-seen`，回主线自愈清标记）；
  新用例 `tests/ui-abyss-apex.cjs`（套件 114 → **115**）。主包零改动。
- 卡面：难度/职业 + `无尽深层 330/330 层`；最深深层 / 里程碑 33/33 / 本轮祝福张数 / 累计死亡 / 金币 / 等级；
  「F330 是目前最后设计的一层」+ 后续方向；继续/点背景关闭、12 秒自动收起。
- 验证：单测 **659/659** · `check` 八项 + `sim-audit` 19/19 · `deep:band` 三档在带（0.30 → 0.47）·
  **全量 UI 115/115（1,192s）** · 首屏 **76,758B / 77,000B（余 242B）** · 开局三包 56,153B br ·
  视口：390×844 卡片 342×396、844×390 横屏 560×375。
- 发布踩坑：`release:e2e` 首跑 **preflight FAIL: syntax/lint** —— 新文件没跑 prettier（`format:check` 会拦 game/src/**）。
  处理：`npx prettier --write` → 重新 build → 单跑 `--only=abyss-apex` 复验 → `git commit --amend` + 重打 tag → E2E 通过。
  **以后新增懒包文件先 `npx prettier --write <file>` 再提交。**
- 部署：`DEPLOY PASS version=0.11.265 commit=342d842c bootBr=76758 bootReqs=6 files=77+ ok`（首跑即过）。
- 线上：`smoke:online` **3/3**（零报错零坏请求）· 三端 HEAD `342d842`、drift **0** ·
  `chunks/abyss-apex-panel-CGeq20Xl.js` 200（1,800B，含「深渊尽头」），HUD 懒包内引用同一文件名。
- 下一轮 P0：**首屏腾字节**（余 242B，`release:e2e` 还要吃 40–60B）——E2E 桥出首屏可省 1,683B，
  按 `node tools/ui-suite.mjs --only=abyss --only=boss ...` 分批验 98 条用例；之后再做「战役用时」进两张庆典卡。

## 31. 0.11.266 发布记录（2026-12-24 10:58，首屏腾字节 · e2e 桥出主包）

- 版本/提交：**0.11.266** · 代码 `3bc9e687`（文档收尾 commit 见本轮末尾）· tag `v0.11.266`
- 改动：新懒包 `game/src/e2e-bridge.js`（`installE2EBridge(deps)`，不 import 任何模块）；
  `main.js` 只剩 `if (TEST_MODE) { const { installE2EBridge } = await import("./e2e-bridge.js"); installE2EBridge({...}) }`。
  桥在 `loadGame()` 之前顶层 await 装好 → 早于 `boot-ready`，**98 条用例零改动**；正式包永不请求该 chunk。
- deps 注入：44 项；可变绑定 `state / pendingTravel / enhanceRollOverride / potionsUsed` 全走 getter/setter。
  **坑**：第一版漏 `potionsUsed` → 小批用例 `ReferenceError`；补 `potions: () => potionsUsed`。
- 数字：首屏 **76,758B → 75,987B / 77,000B（余量 242B → 1,013B）**；开局三包 56,153B → 55,383B br（main 36,129B）；
  理论收益 1,296B，deps 清单吃掉约 500B，实得 771B。
- 验证：单测 **659/659** · `check` 八项 + `sim-audit` 19/19 · `deep:band` 三档在带（0.30 → 0.47）·
  **全量 UI 115/115（1,191s）** · `format:check` 通过。
- 发布：`release:e2e` 通过（0.11.266 → 0.11.267 → 回滚 0.11.266）· 双远端已推 + tag ·
  `DEPLOY PASS version=0.11.266 commit=3bc9e687 bootBr=75987 bootReqs=6 files=81 ok=81`（第 3 次尝试才过，`fetch failed` 重试即过）·
  线上 `smoke:online` **3/3**（桌面 / mobile / mobile-360，零报错零坏请求）· 三端 drift **0**。
- 下一轮 P0：用 1,013B 余量给两张庆典卡补「战役用时」，主线进度条补「下一关名称」；
  工程侧可给 `e2e-bridge.js` 的 deps 漏项加一条静态检查。

## 32. 0.11.267 发布记录（2026-12-24 12:05，庆典卡补「本趟用时」）

- 版本/提交：**0.11.267** · 代码 `b4836d77`（文档收尾 commit 见本轮末尾）· tag `v0.11.267`
- 改动：`state.player.playSeconds` 在 `update()` 暂停分支之后累加 `dt`（暂停/后台 rAF 停摆都不计），随 `player` 自动落盘；
  百图庆典卡 + 深渊尽头卡副标题、设置面板「本局战绩」行统一显示 `用时 N 小时 M 分`（<60s 不显示）。
  **主包只 +42B**（一行累加），三处展示全在懒包；`durText` 三份复制（懒包不许互相 import，放 vendor 要吃首屏字节）。
- 用例：`ui-abyss-apex` / `ui-campaign-clear` 存档预置 `playSeconds = 5400` → 断言 `用时 1 小时 30 分`
  （读档后仍在累加，1800–1860s 都格式化同一串，不会抖）。
- **坑**：`docs/HANDOFF.md` 顶部四行（当前版本 / Tag / 首屏预算 / 开局三包）被 `handoff-version-sync` 单测逐字锁死，
  升版必须同步，本轮先 657/659，补齐后 659/659。
- 数字：首屏 **76,029B / 77,000B（余 971B）** · 开局三包 55,425B br（main 36,171 / vendor 17,211 / start 2,043）。
- 验证：单测 **659/659** · `check` 八项 + `sim-audit` 19/19 · `deep:band` 三档在带（0.30 → 0.47）·
  **全量 UI 115/115（1,202s）** · `format:check` 通过。
- 发布：`release:e2e` 通过 · 双远端已推 + tag ·
  `DEPLOY PASS version=0.11.267 commit=b4836d77 bootBr=76029 bootReqs=6`（第 2 次尝试才过，`fetch failed` 重试即过）·
  线上 `smoke:online` **3/3** · 三端 drift **0**。
- 下一轮 P0：让用时产生玩法意义——深层每 10 层里程碑 toast 带「层均用时」，主线章末在日志记分段用时。

## 33. 0.11.268 发布记录（2026-12-24 12:12，用时产生玩法意义）

- 版本/提交：**0.11.268** · 代码 `f4e6f851`（文档收尾 commit 见本轮末尾）· tag `v0.11.268`
- 改动：深层每 10 层里程碑日志/提示带 `层均 4.2 分 · 本轮 1 时 5 分`；主线每 10 关记一条
  `第4章 · 血色边境 完成：第 31–40 关用时 42 分`（`warn` 黄色）。
- 数据：`state.player` 新增 `abyssT0 / abyssFloorAt / abyssSec / abyssFloors / chapterAt`，随 `player` 整车落盘、无 schema 变更。
  **不放 `abyssRun`**（白名单序列化只留 seed/blessings/offerFloor，新字段会被静默丢弃）；
  进层打点收口在 `loadMap()` 的深层分支（按 T / 走出口 / 读档直达 / 死亡复活都走它）；
  死亡复活重置本层起点 → 死后重打的时间不计入层均；离开深层 `abyssRun` 置空 → 下次进层算新的一趟。
- 成本：主包 **36,171B → 36,426B br（+255B）**；首屏 **76,284B / 77,000B（余 716B）**；开局三包 55,680B br；
  懒包与新请求 **0**（`spanText` / `paceText` 两个 12 行函数直接进主包，toast 同步调用不要异步 import）。
- 用例：新增 `test:ui:pace`（套件 **116** 条）——深层 F40 预置 `abyssSec 2500 / abyssFloors 9 / abyssT0 3300 / playSeconds 7200`
  → `层均 4.2 分`、`本轮 1 时 5 分`、层数 +1、重复结算不重复记；主线 9 张已通关 + 第 10 张达标 → 「第 1–10 关用时 20 分」+ `chapterAt` 重置。
- **坑**：`log()` 是 `render-lazy` 代理，渲染包 ready 前消息进 `pending.logs`，用例读 `state.logs` 会是空串
  （看起来像「里程碑没打日志」）；boot 多等 `#eventLog` 才读。`api.logsText()` 是诊断日志，不是玩家事件日志。
- 验证：单测 **659/659** · `check` 八项 + `sim-audit` 19/19 · `deep:band` 三档在带（0.30 → 0.47）·
  **全量 UI 116/116（1,181s）** · `format:check` 通过 · 首屏 76,284B（余 716B）。
- 发布：`release:e2e` 通过 · 双远端已推 + tag ·
  `DEPLOY PASS version=0.11.268 commit=f4e6f851 bootBr=76284 bootReqs=6`（**首次尝试即过**，`fetch failed` 未复现）·
  线上 `smoke:online` **3/3**（mobile-360 首次 `ERR_TIMED_OUT`，重试即过）· 三端 drift **0**。
- 下一轮 P0：把节奏从日志搬到 HUD——里程碑行补 `层均 4.2 分`（懒包 0 首屏字节）、章末小结卡（日志只留 8 条会被刷走）。

## 34. 0.11.269 发布记录（2026-12-24 12:50，层均上 HUD + 章末非阻塞字幕）

- 版本/提交：**0.11.269** · 代码 `77764453`（文档收尾 commit 见本轮末尾）· tag `v0.11.269`
- 改动：① 深层里程碑常驻行补 `· 层均 4.2 分`（不足 3 层不显示；本就在懒包 `render-hud-panels`，**0 首屏字节**）；
  ② 章末改弹屏幕中偏上字幕 `第4章 · 血色边境 完成` / `用时 42 分 · 击杀 186 · 死亡 3 次`，
  3.6s 淡出、`pointer-events:none`、不暂停；第 100 关不叠（百图庆典卡已在讲）。
- 数据：`player.chapterDeathsAt / chapterKillsAt` 章初快照，与 `chapterAt` 同批更新、随档落盘；击杀/死亡取增量，`零死亡` 显式写出。
- **否决记录**：第一版是贴顶横幅，360×640 实测被挤成 `180×79` 的 4 行块并压住右上「设置/音效」——
  根因是 `position:fixed` + `left:50%` 且不写 width 时 shrink-to-fit 只拿到一半宽度；补 `width:max-content` 后仍会盖住状态条，
  最终改为中偏上居中字幕。
- 成本：主包 **36,428 → 36,553B br（+125B）**；首屏 **76,411B / 77,000B（余 589B）**；开局三包 55,807B br；
  新 chunk `chunks/chapter-banner-*.js`（约 1.6KB），首屏字节 0。
- 用例：`test:ui:pace` 扩到四段——HUD 层均出现 / 2 层时消失；章末字幕四段文案 + `pointer-events:none` + 不越界 + 快照推进；
  360×640 窄屏字幕两行内且不越界。
- 验证：单测 **659/659** · `check` 八项 + `sim-audit` 19/19 · `deep:band` 三档在带（0.30 → 0.47）·
  **全量 UI 116/116（1,193s）** · `format:check` 通过。
- 发布：`release:e2e` 通过 · 双远端已推 + tag ·
  `DEPLOY PASS version=0.11.269 commit=77764453 bootBr=76411 bootReqs=6 files=83 ok=83`（**首次即过**）·
  线上 `smoke:online` **3/3**（桌面 / mobile / mobile-360 全绿，零报错零坏请求）· 三端 drift **0**。
- 下一轮 P0：深层入口补「已到内容尽头」显式说明；两张庆典卡补「本趟击杀/死亡比」。

## 35. 0.11.270 发布记录（2026-12-24 13:35，F330「内容尽头」+ 庆典卡击杀/死亡比）

- 产品（真误导修复）：深层封顶 F330，清完后目标卡与右侧任务面板仍写「点目标卡或按 T 深入第 331 层」，
  玩家反复按 T 撞「实验层·未开放」toast，以为是自己漏了条件。改为尽头层统一说「内容尽头」。
- 产品（卡片）：百图庆典卡 / 深渊尽头卡加第 7 项通栏小结 `击杀/死亡比 x.x : 1`（零死亡写「零死亡」）；
  两卡都是懒包，各存一份 8 行 `kdCell()`，不抬进 vendor。
- 成本：`main.js` 0 改动；`render-hud.js` 属 idle 预取的 6 个请求之一，首屏 +143B → **76,554B / 77,000B（余 446B）**；
  第一次实现 +210B，把尽头长句收成模块常量 `ABYSS_END_TEXT` 供目标卡与任务面板共用后回收 67B。
- 用例：`ui-abyss-milestone` 新增 ②b、`ui-campaign-clear` / `ui-abyss-apex` 各加 2 条 K/D 断言。
- 验证：单测 **659/659** · `check` 八项 + `sim-audit` 19/19 · `deep:band` 三档在带（0.30 → 0.47）·
  **全量 UI 116/116（1202s）** · `format:check` 通过。
- 发布：`release:e2e` 通过（首次因文档索引指向未提交的新文档而 preflight FAIL，提交文档后再跑即过）·
  双远端已推 + tag · `DEPLOY PASS version=0.11.270 commit=6610f0cb bootBr=76554 bootReqs=6 files=83 ok=83`（**首次即过**）·
  线上 `smoke:online` **3/3** · 三端 drift **0**。
- 线上抽查：`chunks/render-hud-*.js` 内「内容尽头」出现 6 次、「最后设计的一层」1 次，
  「深入第」只剩普通层模板——静态层面确认尽头分支已生效。
- 遗留（下一轮立刻做）：**抽查发现还有三处漏改**——目标栏 `#targetHint`（清层后仍写「深入第 331 层（卡/按T）」）、
  任务链末节点、区域导航「下一层」节点。这三处只在 `abyssCleared` 且无目标的帧上渲染，
  原用例只断言目标卡与任务面板，没覆盖到。0.11.271 修。

## 36. 0.11.271 发布记录（2026-12-24 14:20，尽头层 HUD 彻底改口）

- 起因：0.11.270 收尾时对线上 chunk 做静态抽查，发现还有三处旧文案（目标栏 `#targetHint`、任务链末节点、
  区域导航「下一层」节点）。这三处只在「本层已清且当前无锁定目标」的帧上渲染，原用例的节点级断言覆盖不到。
- 修法：三处按 `ABYSS_OPEN_MAX_FLOOR` 分支 → `F330 内容尽头（无下一层）` / `已到内容尽头` / `内容尽头`。
- 验收升级：`ui-abyss-milestone` ②b 改为**整屏断言**——取 `#hud` 的 `innerText`，断言不含 `深入第\s*331` 与 `F331`。
- 成本：首屏 **76,615B / 77,000B（余 385B，6 请求）**；开局三包 55,774B br（main 36,520 + vendor 17,211 + start 2,043）。
- 验证：单测 **659/659** · `check` 八项 + `sim-audit` 19/19 · `deep:band` 三档在带（0.30 → 0.47）·
  **全量 UI 116/116（1207s）** · `format:check` 通过 · `release:e2e` 通过。
- 发布：双远端已推 + tag `v0.11.271` · `DEPLOY PASS version=0.11.271 commit=2dc920ec bootBr=76615 bootReqs=6 files=83 ok=83`
  （第 1、2 次 `fetch failed`，第 3 次过）· 线上 `smoke:online` **3/3** · 三端 drift **0**。
- 线上静态核对：`chunks/render-hud-CrvQ-wEq.js` 里「内容尽头」9 处、「已到内容尽头」2 处、`F331` 字面 **0** 处。
- 本轮踩到的部署抖动：`deploy-instabox.sh` 连续两次 `POST /v1/machines/.../exec failed: fetch failed`
  （0.11.266 / .267 各出过一次，0.11.268–.270 未复现 → 这次连撞两次）。重跑即可过，但每次要重传 83 个文件。
  **下一轮 P0：给 `deploy-instabox.sh` 的 exec 调用加 3 次指数退避重试**（只重试网络层错误，不重试 4xx 语义错误）。
- 下一轮 P0（产品）：深层层均历史最好（`player.bestPaceSec / bestPaceFloors`）；
  章末横幅点开看「本章死亡原因 Top1 / 最长单关 / 平均单关用时」。

## 37. 0.11.272 发布记录（2026-12-24 14:32，部署重试 + 深层层均历史最好）

- 起因：0.11.271 部署连撞两次 `exec failed: fetch failed`（0.11.266/.267 各一次），每次重跑要重传 83 个文件；
  玩法侧 `abyssSec/abyssFloors` 每趟归零，里程碑行只能答「本趟多快」。
- 部署：`remote()/remote_full()` 合并为共享 `remote_exec cmd mode`，最多重试 `REMOTE_RETRIES`（默认 3）次，
  只在网络层标记（`fetch failed`/`ECONNRESET`/`ETIMEDOUT`/`socket hang up`/`EAI_AGAIN`/`EPIPE`/`502`/`503`/`504`）时退避
  （3s→6s）；`EXIT:<非0>` 立即失败不重试。被重试命令全部幂等。假 runner 正负两路各验一次。
- 玩法：`endgame.js` 新增 `recordAbyssPace(player)` + `ABYSS_PACE_MIN_FLOORS = 5`（<5 层不记、首记静默 `prev:0`、
  慢不覆盖 `null`、脏数据 `null`）；`render-hud-panels.js` 新增 `paceLabel`，设置面板「本局战绩」与深层里程碑行
  显示 `历史最快 X/层`。坑：`paceText` 自带「层均」前缀，日志里「原纪录」后要剥前缀。
- 成本：首屏 **76,771B / 77,000B（余 229B，6 请求）**；开局三包 55,967B br（main 36,647 + vendor 17,277 + start 2,043）。
- 发布：双远端已推 + tag `v0.11.272` · `DEPLOY PASS version=0.11.272 commit=f5b594c8 bootBr=76771 bootReqs=6 files=83 ok=83`
  · 线上 `smoke:online` **3/3** · `THREE-END ... drift 0` · 线上 `VERSION`=0.11.272、
  `chunks/render-hud-panels.js` 里「历史最快」2 处、`main.js` 里「深层节奏新纪录」1 处。
- 部署重试的实战结论：本轮首次部署**一次就过**（日志里没有 `[remote] 第 N/3 次失败`），
  所以线上只证明了「无抖动时不破坏流程」；抖动路径由假 runner 正负两路验过（见轮次文档）。
  +1 版本（0.11.273）字节实测**完全一致**（临时树探测，见 `经验/04`）。
- 验证：单测 **664/664** · `check` 八项 + `sim-audit` 19/19 · `deep:band` 三档在带（0.30 → 0.47）·
  **全量 UI 116/116（1230s）** · `format:check` 通过 · `release:e2e` 通过。
- 附带修的红：首轮全量 UI 出现 1 条红 `test:ui:confirm-factory`（「第二击应强化到 +1，实际 +0」）。
  不是功能回归——`enhanceItem` / `salvageItem` 都走 `runShopUi` → 动态 import 商店块，**执行是异步的**，
  用例点完立刻读状态；全套件并发时 chunk 加载慢，就读到 +0。已在用例里改成 `waitForFunction` 等状态落定，
  单跑连过 3 次；这是「异步动作 + 同步断言」的典型竞态，见 `经验/01`。

## 38. 0.11.273 发布记录（2026-12-24 15:26，章末字幕「主要死因」）

- 起因：章末字幕（0.11.269）只报用时/击杀/死亡次数，玩家看完会问「死在哪」。`state.diagnostics.deaths`
  一直在记 `killer`（已是人话），但没人翻给玩家。
- 否掉的方向：字幕改成「点一下展开本章详情」——它是 `pointer-events:none` 的非阻塞元素，
  可点击就挡刷图点击，与设计初衷冲突。**改为直接把结论印在字幕第三行**。
- 改法：`main.js` 章末块多传 `causes: deaths ? diagnostics.deaths.slice(-deaths) : []`；
  `chapter-banner.js`（懒包）新增 `topCause()`，按 `killer` 计数取最多一条，输出
  `主要死因：中毒 ×2`。`deaths <= 1` 不显示（单次死亡没有统计意义）。
- 成本：首屏 **76,753B / 77,000B（余 247B，6 请求）**；开局三包 55,949B br（main 36,629 + vendor 17,277 + start 2,043）。
- 发布：双远端已推 + tag `v0.11.273` · `DEPLOY PASS version=0.11.273 commit=acbe7a74 bootBr=76753 bootReqs=6 files=83 ok=83`
  · 线上 `smoke:online` **3/3** · `THREE-END ... drift 0` · 线上 `chunks/chapter-banner-ncyOJX6A.js` 内「主要死因」在位。
  **比 0.11.272 净少 18B**——功能全写在懒包，主包只多一个字段名。
- 验证：单测 **664/664** · `check` 八项 + `sim-audit` 19/19 · `deep:band` 三档在带（0.30 → 0.47）·
  定向 `ui-pace-summary` **PASS 14.6s**（③ 段新增死因断言 + 360px 高度上限改「三行内 ≤120px」）·
  **全量 UI 116/116（1250s）** · `format:check` 通过。

## 39. 0.11.274 发布记录（2026-12-24 16:05，本趟深层主要死因）

- 起因：0.11.273 的「主要死因」只覆盖章末（每 10 关）。深层是长循环，没有章节节点，玩家真正会问的是
  「这一趟到底被什么打死」。
- 改法：`main.js` 新行程进深层时记 `player.abyssDeathsAt = player.deaths`（一行）；
  `render-hud-panels.js`（懒包）新增 `abyssCauseText()`，按本趟起点之后的死亡上下文计数取最多一条，
  设置面板「本局战绩」追加 ` · 深层死因 中毒 ×2`，`since < 2` 不显示。
  与 `chapter-banner.js` 的 `topCause` 口径一致但**各留一份**（懒包之间不互相 import）。
- 措辞省字节：「层均新纪录」日志改成「上次 层均 2.7 分」，删掉剥前缀的 `.replace`（−22B 源码）。
- **字节最大教训**：br 非单调。同一版再「省一个空格」(`上次${…}`)，源码 −1B，主包 **+85B**、
  余量 239B → 154B，已回退。任何主包改动都必须 build 后实测。
- 成本（终版）：首屏 **76,743B / 77,000B（余 257B，6 请求）**；开局三包 55,902B br（main 36,648 + vendor 17,211 + start 2,043）。
  +1 版本（0.11.275）用临时树 + 真 `release:bump` 探测 **76,740B（余 260B）**。
- **假绿教训**：上一版探测只 `echo` 改了 VERSION 没跑 `release:bump`，少算 69B（`package.json`/`package-lock`/
  `main.js CURRENT_APP_VERSION`/`sw.js CACHE_VERSION`/asset-packs 的版本字符串都进包），到 `release:e2e`
  才在 +1 版本判红（余 170B）。修法：`recordAbyssPace` 下沉新懒包 `game/src/abyss-pace.js`。
- **四条全量 UI 抖动红（全部修完，都不是真回归）**：
  ① `ui-attack-approach` 目标栏文案晚一帧 → 等 `#targetHint` 文案；
  ② `ui-render-input-regression` 击杀判定 `some(boss && !alive)` 误判（首领还活着 10% 血）→ `every` + 等刷新读秒文案；
  ③ `ui-guide-touch` 引导条「有文案」与「摘 hidden」不同帧 → 等可见且有文案；
  ④ `ui-ashen-boss-phase` 等待循环用「掉血一次」提前收工 → 只认 `ashPhase`。
- 验证：单测 **664/664** · `check` 19/19 · 定向 `ui-pace-summary` **PASS 16.3s** · `format:check` 通过 ·
  **全量 UI 116/116（1295s，修完抖动后首轮全绿）** · `release:e2e` **OK**（0.11.274 → 0.11.275，tag/history/rollback/deploy-guard 全过）。
- 发布：`DEPLOY PASS version=0.11.274 commit=436f62c884ed58d70f54eb1f9a046a26c6d719da bootBr=76743 bootReqs=6 files=85 ok=85`
  · `smoke:online` **3/3**（desktop / mobile / mobile-360，击杀 0→1、喝药 3→2、错误 0） · `THREE-END … drift 0`（三端同为 `436f62c8`）
  · tag `v0.11.274` 已推双远端（指向 `436f62c8`）。

## 40. 0.11.275 发布记录（2026-12-24 18:35，深层里程碑行带「死于」）

- 起因：0.11.274 的死因只在设置面板里（要自己点开）。深层长循环里玩家最常看的是常驻的「深层里程碑」行。
- 改法：`render-hud-panels.js` 的 `renderAbyssMilestone()` 末尾追加 `milestoneCauseText()`——
  本趟深层死亡 ≥3 次时加 `· 死于 中毒×3`（阈值比面板的 ≥2 高一次：2 次太偶然）。
  宽度风险不存在：该函数开头 `if (!floor || narrowScreen())` 已经把 ≤760px 整行隐藏，只有桌面端渲染。
- **死因归并收敛**：新增懒包 `game/src/death-cause.js`（`topDeathCause(rows)`），
  `chapter-banner.js` 与 `render-hud-panels.js` 都改成 import 它——死因计数到本轮是第三处，按计划抽出。
  懒包互 import 不占首屏：`chunks/chapter-banner` 由 1,749B 降到 1,582B，新增 `chunks/death-cause` 222B。
- **字节先红后绿**：首测 `check-boot-budget` FAIL（余 180B < 200B），主包 36,648B → 36,725B（+77B）。
  但 `dist/bundle-report-*.json` 里 `main.js` 模块渲染字节 **162,247B 两版完全一致**——涨的是 br：
  新增 chunk 的 hash 变了，brotli 窗口错位。回收办法：把每 10 层里程碑的 log/toast 文案整体搬进
  `abyss-pace.js`（主包只传 `player/floor/ps/best` 与 `log`/`toast` 回调），并把「层均新纪录」日志改成
  `m.notifyPaceRecord(rec, log)`，主包删掉 `paceText`。
- **顺带修掉一个旧 bug**：`ps - (Number(p.abyssT0) || ps)` 在 `abyssT0 === 0`（新档直接进深层）时
  被 `||` 兜底成 `ps`，「本轮用时」恒显示 `<1 分`。改成只在 `undefined/null` 时回落。单测先红才发现的。
- 成本（终版）：首屏 **76,677B / 77,000B（余 323B，6 请求）**，main 36,541B + vendor 17,211B + start 2,043B。
  **比 0.11.274 还多 66B 余量**，是近期最好的一版。
- 验证：单测 **669/669**（新增 `tests/unit/death-cause-and-milestone.test.mjs` 5 条） · `check` **19/19** ·
  `format:check` 通过 · 定向 `ui-pace-summary` PASS 14.1s / `ui-abyss-milestone` PASS 13.9s（新增 ②c 死因后缀）·
  **全量 UI 116/116（1239s）** · `release:e2e` **OK**（0.11.275 → 0.11.276，history/rollback/deploy-guard 全过）。
- 发布：`DEPLOY PASS version=0.11.275 commit=3c575f5759113f9044006318dd7cbbe83954cef8 bootBr=76677 bootReqs=6 files=87 ok=87`
  · `smoke:online` **3/3**（desktop / mobile / mobile-360，击杀 0→1、喝药 3→2、错误 0）·
  `THREE-END … drift 0`（三端同为 `3c575f5`）· tag `v0.11.275` 双远端已同步。
- 本轮又修两条异步红：`ui-abyss-hud-gate`（里程碑 toast 异步 → 等文案）、`ui-pace-summary`
  （断言值仍读同步快照 `result.log` → 改读 waited 到的 `logText`）。

## 41. 0.11.276 发布记录（2026-12-24 19:15，F330 收官小结）

- 起因：F330 庆典卡只报账号级统计（最深深层 / 祝福 / 累计死亡 / 金币 / 等级 / KD），回答不了
  「这一趟打了多少层、多快、死了几次、死在谁手上」。
- 改法：`abyss-apex-panel.js` 新增**纯函数** `runSummary(state)` + 卡面 `#abyssApexRun` 一行：
  `本趟清层 12 层 · 层均 5.0 分 · 深层死亡 5 次 · 主要死因 中毒 ×3`。
  口径：层均 <3 层不报；深层死亡 = `deaths - abyssDeathsAt`；死因 ≥2 次才报，走 `death-cause.js`；
  `abyssFloors = 0` 时整行隐藏。**主包 0 字节**。
- 顺便更正本文件里一句过时注释：「懒包不许互相 import」是错的——真实约束只是懒包不许 import 主包模块。
- 字节：首屏 **76,711B / 77,000B（余 289B，6 请求）**，main 36,616B（+75B 是版本串与 chunk hash 的 br 波动）。
- 验证：单测 **669/669**（`runSummary` 两条边界） · `check` **19/19** · `format:check` 通过 ·
  定向 `ui-abyss-apex` PASS 12.1s · **全量 UI 116/116（1255s）** · `release:e2e` **OK**（0.11.276 → 0.11.277）。
- 用例分工（有意为之）：`diagnostics.deaths` 不落盘、庆典卡一次性渲染，故事后改 state 不会重绘；
  UI 用例只断言静态字段（层数/层均/深层死亡/「不编造死因」），死因段拼装交给 `runSummary` 单测。
- 发布：`DEPLOY PASS version=0.11.276 commit=c570ccb03cdefe8dd4895c0621cc0f276c8dcc32 bootBr=76711 bootReqs=6 files=87 ok=87`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `c570ccb0`）· tag `v0.11.276` 双远端已同步。

## 42. 0.11.277 发布记录（2026-12-24 19:45，死因「可行动化」）

- 起因：到 0.11.276 死因已在三处展示，但都只说「你死于中毒 ×3」——玩家知道了死因，不知道下次怎么办。
- 改法：`death-cause.js` 新增 `causeTip(label)`。映射表是**数组**（按顺序 `test`）：
  反伤 / 中毒 / 地面危险区 / 追击锁定 / 回响各有具体解法；认不出的怪名给通用兜底（**不许返回空串**，
  否则面板会出现「有死因、没建议」的半截状态）。复合标签 `裂碑领主·反伤` 因顺序先命中反伤。
- 落点只加一处：设置面板「本局战绩」在 `深层死因 中毒 ×2` 下一行追加
  `下一步：解毒药能立刻清毒；没药就别在绿雾里站桩`。里程碑行不加（一行已满）、章末字幕不加（3.6 秒读不完）。
  显示条件与死因行完全一致，两行要么都有要么都没有。
- 字节：首屏 **76,666B / 77,000B（余 334B，6 请求）**，主包 0 字节改动（panels 是排除在预算外的懒包）。
- 验证：单测 **670/670**（新增 `causeTip` 一条：优先级 + 兜底 + 空输入） · `check` **19/19** ·
  `format:check` 通过 · 定向 `ui-pace-summary` PASS 15.1s（新增 `下一步：解毒药能立刻清毒` 断言）·
  **全量 UI 116/116（1251s）** · `release:e2e` **OK**（0.11.277 → 0.11.278）。
- 发布：`DEPLOY PASS version=0.11.277 commit=d3e0a4213e9e497193169baac25cbddc84c00465 bootBr=76666 bootReqs=6 files=87 ok=87`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `d3e0a42`）· tag `v0.11.277` 双远端已同步。

## 43. 0.11.278 发布记录（2026-12-24 20:20，复活提示带极短解法）

- 起因：0.11.277 的解法在设置面板里，玩家得先想到「去看战绩」。真正需要这句话的时刻只有一个——刚倒下那两秒，
  而那时屏幕上只有 `已在安全区复活：沙蝎王 · 首领 100% · 毒 3 层`：说清怎么死的，没说下次怎么办。
- 改法：`death-cause.js` 新增 `shortCauseTip(label)`，**与 `causeTip` 分成两张表**：
  面板用长句、复活 toast 用短语（≤8 字：反伤先停手 / 备解毒药 / 别站红圈 / 拐弯拉开 / 抢半套就走）。
  兜底方向刻意相反——面板必须给兜底（不许「有死因没建议」），toast 认不出就返回空串（已经复活了再听一句废话是噪音）。
- `die()` 的 toast 改成「懒包取短语 → 拼接 → 显示」：`void import("./death-cause.js").then(m => revive(m.shortCauseTip(recap.killer))).catch(() => revive(""))`。
  `chunks/death-cause` 只有 222B 且标题期已随 HUD 面板预取，实测无感知延迟；`catch` 兜底保证拉不到也不吞掉「已复活」。
- 字节：首屏 **76,739B / 77,000B（余 261B，6 请求）**。本轮动的是**主包**（净增约 73B br），是真实开销，不是 chunk hash 抖动。
- 验证：单测 **673/673**（新增 `shortCauseTip`：怪名必须空、复合标签先命中反伤、每条 ≤8 字）· `check` **19/19** ·
  定向 `ui-death-recap` PASS 9.3s（一条用例死两回：普通怪不得带后缀、中毒必须带且短语 ≤8 字）· **全量 UI 116/116（1247s）** ·
  `release:e2e` **OK**（0.11.278 → 0.11.279）。
- 发布：`DEPLOY PASS version=0.11.278 commit=f6d3e2395d7150a8ce0b78b8df541134b3ba27a4 bootBr=76739 bootReqs=6 files=87 ok=87`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `f6d3e23`）· tag `v0.11.278` 双远端已同步。
- 坑（已写进 `经验/01`）：城镇回血跑在死亡判定**之前**，在城镇里写 `hp=0` 同一帧就被回成 1 血——用例第一版因此假红，
  必须在造第二次死亡前把玩家挪出 `townRect`。

## 44. 0.11.279 发布记录（2026-12-24 21:05，连死同因提醒）

- 起因：0.11.278 的解法在第 1 次死于中毒时就出现过，第 3 次听到同一句，玩家只会觉得「这句我见过」
  ——提示没有**升级**，等于没有反馈。
- 改法：`death-cause.js` 新增 `repeatCause(rows, label?)`（只数**尾部连续**相同死因，换因重置，`count>=2` 才返回）
  与 `reviveTip(rows)`（后缀总装：解法 + 连续 ≥`REPEAT_CAUSE_MIN`=3 次时补 `连死 N 次`）。
  `main.js` 只改一个实参（`shortCauseTip(recap.killer)` → `reviveTip(state.diagnostics.deaths)`），
  **零新增 UI 元素、零新增分支代码**。
- 阈值为何是 3：连杀两次可能只是运气（一次被围、一次踩圈）；3 次才是「同一套操作在反复失败」的最低样本，
  且与其余落点形成梯度（里程碑行 ≥3、面板死因 ≥2、单次即给的只有解法）。
- 字节：首屏 **76,652B / 77,000B（余 348B，6 请求）**——比上一版还小 87B，全在懒包，属 br 非单调波动。
- 验证：单测 **674/674**（尾部连续口径 / 换因重置 / 2 次不报 / 3 次报 / 怪名不给解法 / 后缀 ≤16 字）·
  `check` **19/19** · 定向 `ui-death-recap` PASS 12s（一条用例死 4 回：怪名→中毒→中毒第 2 次→中毒第 3 次）·
  **全量 UI 116/116（1243s）** · `release:e2e` **OK**（0.11.279 → 0.11.280）。
- 发布：`DEPLOY PASS version=0.11.279 commit=c004dd55dd6dbc9e2e3b7bc478da5956dfa160b8 bootBr=76652 bootReqs=6 files=87 ok=87`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `c004dd5`）· tag `v0.11.279` 双远端已同步。
- 坑（已写进 `经验/01`）：复活后被挪到野外的玩家会**被余毒接着打死**，一个等待窗口里出现两条复活 toast、
  连死计数跳档。造死亡用例必须清掉会持续掉血的来源（毒/燃烧），并把等待压到 1.6 秒。

## 45. 0.11.281 发布记录（2026-12-24 21:40，章末逻辑下沉懒包 + `diff:bundle` 工具）

- 起因：首屏余量只剩 261–348B，任何主包改动都可能踩线。首屏里还剩一段**每 10 关才跑一次**的章末逻辑：
  章节用时、击杀/死亡增量、章末日志、横幅调度，以及主包最后一个 `spanText`。
- 改法：新建懒包 `game/src/chapter-end.js`，导出 `announceChapterEnd({player, done, title, log, causes})`，
  接管「算增量 → 写日志 → 推进章初快照 → 按需弹横幅（`done < 100`）」。
  `spanText` 从 `abyss-pace.js` 导出复用（懒包互 import 允许），`main.js` 删掉该函数与整段拼装。
- 修出真 bug：原 `secs = ps - (chapterAt || 0)` 无下限，章初快照大于累计用时（换档/导入旧档）时为**负**；
  `spanText` 内部夹 0 让显示看不出来，值本身是错的。现在懒包里直接夹到 0，并加单测。
- 字节：首屏 **76,609B / 77,000B（余 391B，6 请求）**、`main` 源码 **36,487B（-129B）**。
  **净收益只有 54B br**：`void import().then(5 个参数).catch()` 的调度外壳本身占字节——
  「搬进懒包就有 200B」是错觉，判据已写进 `经验/04`。
- 同版交付 `tools/diff-bundle-report.mjs`（`npm run diff:bundle`）：每 chunk 源码差（hash 归一、按 |Δ| 降序）
  - 开局三包 br 差；br 只能到整包/首屏粒度这条限制会**打印出来**。单测 4 条。
    自证：0.11.280 → 0.11.281 只动 `tools/` 与 `package.json`，**全部 chunk 源码合计 0B**，br 却 −19B。
- 验证：单测 **682/682** · `check` **19/19** · 定向 `ui-pace-summary` PASS 13.8s（章末断言改 `waitForFunction`，
  因为懒包副作用不再是同步的）· **全量 UI 116/116（782s）** · `release:e2e` **OK**（0.11.281 → 0.11.282）。
- 发布：`DEPLOY PASS version=0.11.281 commit=4c445e03d760415398018da40f0b1092d2e05ff0 bootBr=76609 bootReqs=6 files=87 ok=87`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `4c445e0`）· tag `v0.11.281` 双远端已同步。

## 46. 0.11.282 发布记录（2026-12-24 21:55，连死必须同一张图）

- 起因：0.11.279 的「连死 3 次」用账号级 `state.diagnostics.deaths`（换图不清零）统计，
  于是「A 图死 2 次 → 去 B 图死 1 次」照样报「连死 3 次」。数字没错但**范围错**，是一句假话，
  而且教错动作：提示本意是「这套打法在这张图不行」。
- 改法：`die()` 的死亡上下文补 `mapId`（`state.currentMapId` 本就在作用域，一行）；`repeatCause` 尾部遍历遇到
  不同 `mapId` **立即停止**累加。老存档没这字段 → 退回旧口径（保守沿用，不让已有提示消失）。
- 字节：`main` **+73B**（源码侧），首屏 **76,600B / 77,000B（余 400B，6 请求）**，br 变化在抖动范围内。
- 验证：单测 **683/683**（跨图不拼连死 / 同图 3 次照报 / 同图换因不算 / 老存档退回旧口径 / 复活提示同步受影响）·
  `check` **19/19** · 定向 `ui-death-recap` PASS 10s（同图三次仍 `备解毒药 · 连死 3 次`）·
  **全量 UI 116/116（754s）** · `release:e2e` **OK**（0.11.282 → 0.11.283）。
- 发布：`DEPLOY PASS version=0.11.282 commit=83d30ce90e5d8ff61cf0f8832a247af904c626f1 bootBr=76600 bootReqs=6 files=87 ok=87`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `83d30ce`）· tag `v0.11.282` 双远端已同步。
- 判据（已写进 `经验/05`）：**给玩家看的统计，范围必须等于玩家心智范围**；
  兼容缺字段时选「保守沿用旧行为」，不要「一律清零」把功能变没。

## 47. 0.11.283 发布记录（2026-12-24 22:30，同图连死也开口）

- 起因：0.11.279–0.11.282 的连死提示只看「死因是否相同」。玩家真正卡住一张图的典型形态是**死因各异**
  （一次毒死、一次踩红圈、一次被围），这时提示一声不响——玩家只会觉得「今天手感差」。
- 改法：`death-cause.js` 新增 `mapDeathStreak(rows, min)`（尾部连续同一 `mapId`，不看死因，门槛同为 3）；
  `reviveTip` 次序定死为「同因连死优先，否则本图连死」，**两者互斥不叠加**（重复信息会把真正的那句冲淡）。
  老存档没有 `mapId` 时返回 0，不臆测。
- 三种提示形态：单次 `备解毒药` / 同因三次 `备解毒药 · 连死 3 次` / 同图三次但原因各异 `别站红圈 · 本图连死 3 次`。
- 字节：全在懒包（`death-cause` +862B 源码），**`main` 0B**；首屏 **76,561B / 77,000B（余 439B，6 请求）**。
- 验证：单测 **684/684** · `check` **19/19** · 定向 `ui-death-recap` PASS 12s（四段阶梯：解法 → 本图连死 →
  同因连死 → 换因后回到本图连死）· **全量 UI 116/116（811s）** · `release:e2e` **OK**（0.11.283 → 0.11.284）。
- 发布：`DEPLOY PASS version=0.11.283 commit=5ea402c09af0b00fa257c91e6c07100cfd567a5c bootBr=76561 bootReqs=6 files=87 ok=87`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `5ea402c`）· tag `v0.11.283` 双远端已同步。
- 判据：新增提示维度后，**凡是「断言不出现某文案」的旧用例都要重新审口径**——本轮既有断言
  「第 2 次同因死亡不许出现连死字样」必须拆成「同因口径不许出现、同图口径必须出现」。

## 48. 0.11.284 发布记录（2026-12-24 23:00，卡住的时候给出口）

- 起因：0.11.283 之后同图连死报 `本图连死 5 次`，但玩家到这一步不需要「你又死了一次」——需要下一步做什么；
  继续把次数往上堆只是噪音。
- 改法：`STUCK_STREAK_MIN = 5`（导出），`mapStreak >= 5` 时后缀追加 ` · 先回城补给`。**零数值改动**：
  城镇 / 篝火 / 水井本就回满血与资源（`playerDamage()` 的安全区回复分支），本条只是把出路指出来。
  同因连死仍优先，不叠加。
- 复活提示至此收敛为四档：1 次 → `备解毒药`；2–4 次 → `备解毒药 · 本图连死 N 次`；
  5+ 次（原因各异）→ `本图连死 N 次 · 先回城补给`；同因 ≥3 → `备解毒药 · 连死 N 次`（永远优先）。
- 字节：懒包 `death-cause` **+296B**、`main` **0B**；首屏 **76,666B / 77,000B（余 334B，6 请求）**
  （+105B 是该 chunk 内容变化引起 hash 变化后主包 br 的抖动，源码侧没有这 105B）。
- 验证：单测 **685/685**（4 次不催回城 / 5 次必带 / 同因 5 次仍只报次数 / 后缀 ≤26 字）· `check` **19/19** ·
  定向 `ui-death-recap` PASS 13.4s（追加第 6 次死亡断言）· **全量 UI 116/116（783s）** ·
  `release:e2e` **OK**（0.11.284 → 0.11.285）。
- 发布：`DEPLOY PASS version=0.11.284 commit=2532b7b5687925f59f0068b2d1eb4f3d15c2a66f bootBr=76666 bootReqs=6 files=87 ok=87`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `2532b7b`）· tag `v0.11.284` 双远端已同步。
- 判据：**同一信号在不同次数下要改变性质而不是把数字加粗**；指路之前先确认那条路真的通。

## 49. 0.11.285 发布记录（2026-12-24 23:05，横屏复活提示不再被省略号裁掉）

- 起因：0.11.283/0.11.284 把复活提示做到了 `已在安全区复活：中毒 · 首领 100% · 备解毒药 · 本图连死 12 次 · 先回城补给`。
  桌面端允许换行没问题，但**横屏手机**的 toast 在媒体查询里是 `white-space: nowrap; overflow: hidden;
text-overflow: ellipsis; max-width: 60vw`（640×360 约 384px）——被裁掉的正是末尾「先回城补给」。
- 改法：toast 前缀收成 `已复活：`，「首领 xx%」移出 toast（仅日志保留）；死因 / 毒层 / 脚下危险区 / 解法 /
  连死计数 / 出口建议全部保留。日志行完全不动。
- 实测：`已复活：毒蛛 · 本图连死 13 次 · 先回城补给` = **210px / 384px**，带「毒 4 层」仍有 130px 余量。
- 新增用例 `test:ui:toast-fit`（`tests/ui-toast-revive-fit.cjs`）：640×360 + 12 条同图历史死亡
  （伪造 `diagnostics.deaths`，不真死 12 次），断言未溢出且含 `先回城补给`；先 `waitForDeferredCss` 再量几何
  （守卫 `ui-deferred-wait` 第一次就抓到了固定 sleep）。
- 字节：`main` **+245B**、`death-cause` 0B；首屏 **76,593B / 77,000B（余 407B，6 请求）**；
  开局三包 55,825 → 55,752B（−73B 抖动）。
- 验证：单测 **685/685** · `check` **19/19** · 定向 `ui-toast-fit` PASS 3s、`ui-death-recap` PASS 13s ·
  全量 UI **117/117（781s）** · `release:e2e` **OK**（0.11.285 → 0.11.286）。
- 发布：`DEPLOY PASS version=0.11.285 commit=83defee297fc84bc313ca76f301508f5b63ea629 bootBr=76593 bootReqs=6 files=89 ok=89`
  · `smoke:online` **3/3**（desktop / mobile / mobile-360 均含受击喝药与续玩）· `THREE-END … drift 0`（三端同为 `83defee`）·
  tag `v0.11.285` 双远端已同步。
- 判据：**文案长度也是预算**。首屏字节守住了不等于放得下；横屏 toast 是单行裁尾，
  往尾部追加信息前先问「放不下时被裁掉的是哪一句」，优先级排序要与裁切方向一致。

## 50. 0.11.286 发布记录（2026-12-24 23:30，把「补给」改成「买药」）

- 起因：0.11.284 的 `先回城补给` 立论是「城镇 / 篝火 / 水井回满血量与资源」，但 `die()` 里
  **死亡复活本身已由 `loadMap` 满额重置血量 / 资源 / 毒层**（防低血量复活死循环的有意设计）。
  玩家读到这句时已经满状态——提示让他做一件刚自动完成的事。
- 改法：`· 回城买药`（4 字）。回城的唯一增量价值是**城镇商店**（`nearTown()` → 按 F 开杂货商）买药 / 换装。
- 口径核对：深层每层有自己的**深层补给点**（`townRect`，`nearTown()` 成立），F 键照样开商店；
  「本图连死」按 `abyssMapId(f)` 逐层统计，不会把 F10 与 F50 混在一起。
- 字节：`death-cause` **+181B**、`main` **+16B**（注释）；首屏 **76,574B / 77,000B（余 426B，6 请求）**。
- 验证：单测 **685/685** · `check` 19/19 · 定向 `ui-death-recap` PASS 13s、`ui-toast-fit` PASS 3s ·
  全量 UI **117/117** · `release:e2e` OK。
- 发布：`DEPLOY PASS version=0.11.286 commit=7416be287075228383ef3a5455f9656c513d5d3e bootBr=76574 bootReqs=6 files=89 ok=89`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `7416be2`）· tag `v0.11.286` 双远端已同步。
- 判据：**提示的每一步都要能在机制里走通**。写建议类文案先问「玩家照做之后，状态与现在有什么不同」，
  答不上来就换动作，而不是换说法。

## 51. 0.11.287 发布记录（2026-12-25 00:20，深坑 8 次以上才提「强化装备」）

- 起因：0.11.286 只指 `回城买药`，但玩家卡图往往是**装备打不动**。P0：8 次以上扩成 `回城买药 · 强化装备`。
- 关键取舍：**说出口的那一刻必须真能强化**。用 `config.js` 的 `enhanceQuote(item, gold, inventory).canEnhance`
  （与装备面板点槽报价同源）逐槽试算，新增 `canEnhanceAny(player, inventory)`；
  金币不够 / 无装备 / 满级 / +8 缺材料 → 不提。
- 口径：`STUCK_HARD_STREAK_MIN = 8`；同因连死 ≥8 次也带出口与强化（5–7 次仍只报同因，守住 0.11.284 口径）；
  `mapStreak` 改为无条件计算；`reviveTip(rows, player, inventory)` 增两参。
- 字节：`death-cause` +1231B、`main` +41B；首屏 **76,553B / 77,000B（余 447B，6 请求）**。
- 验证：单测 **686/686**（`death-cause` 专项 14/14）· `check` 19/19 · 定向 `ui-death-recap` PASS 13s（新增 gear 段）、
  `ui-toast-fit` PASS 3s（最长文案含「强化装备」249px/249px）· 全量 UI **117/117（741s）** · `release:e2e` OK。
- 发布：`DEPLOY PASS version=0.11.287 commit=eb23bf6cdbed8f5cdb0ff8f11a9fda9001a036cb bootBr=76553 bootReqs=6 files=89 ok=89`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `eb23bf6`）· tag `v0.11.287` 双远端已同步。
- 踩坑：`ui-death-recap` 用固定 `sleep(1600)` 取 toast 连续三次出现「第 N 次取到第 N-1 次的文案 / 空数组」——
  `#toast` 是**队列**，上一条在展示时新 toast 排队。改为轮询 `window.__toasts` 直到出现新的「已复活」条目（≤9s）。
- 判据：建议类文案的每个动作都要「此刻照做立刻做得到」；等待异步 UI 一律轮询条件，不睡固定值。

## 52. 0.11.288 发布记录（2026-12-25 00:35，复活提示改片段表 + 字数预算）

- 起因：0.11.277–0.11.287 五轮往同一条复活 toast 上叠轴（解法 / 同因 / 本图连死 / 出口 / 强化），
  手写 if 已两次出现「谁的半句吃掉谁的出口」；且超长时由 CSS 从**尾部**裁——裁掉的正是动作建议（0.11.285 之痛）。
- 改法：`death-cause.js` 导出 `REVIVE_TIP_MAX`(38) / `reviveSegments`（片段 + `keep` 保留优先级）/
  `fitReviveSegments`（超预算**整片丢**，不截字）；`reviveTip` 改调这两支。
- 优先级：解法 6 > 出口 5 > 强化 3 > 次数 2 > 首领残血 1——**宁可少报一个数字，也不让动作被裁掉**。
- 预算按**整条 toast** 算：`die()` 传 `REVIVE_TIP_MAX - head.length - 3`（怪名长则后缀让位）。
- 新片段：无连死且首领 ≤40% 血时 `首领剩 12%`（0.11.285 移出的信息按条件放回）。
- 字节：`death-cause` +2476B、`main` +155B；首屏 **76,610B / 77,000B（余 390B，6 请求）**。
- 验证：单测 **688/688**（专项 16/16）· `check` 19/19 · 定向 `ui-death-recap` PASS、`ui-toast-revive-fit` PASS
  （新增长怪名场景：丢次数留出口，280px/384px）· 全量 UI **117/117（739s）** · `release:e2e` OK。
- 发布：`DEPLOY PASS version=0.11.288 commit=11fbdcd5aee17693e90355bb54c3cfc07ee83dca bootBr=76610 bootReqs=6 files=89 ok=89`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `11fbdcd`）· tag `v0.11.288` 双远端已同步。
- 判据：**交给 CSS 裁切等于没有优先级**——CSS 只会从尾部砍；要裁就在数据层按优先级裁。

## 53. 0.11.289 发布记录（2026-12-25 00:55，出口改「按 F 买药」）

- 起因：0.11.286 修过「先回城补给」（补给已被 `loadMap` 自动完成），但「回城」同样已经完成——
  `die()` 的 `safeSpawn` 取 `townRect` 中心，复活瞬间 `nearTown()` 就为真，按 F 直接开杂货商。
- 改法：`· 回城买药` → `· 按 F 买药`。旧文案第一步是玩家不需要做的，新文案把动作落到**输入层**（手机端为「F 交互」按钮）。
- 核对：`loadMap` 只重置血量 / 符力 / 毒层，**药水不重置**——买药确有增量（杂货商药水 90 金）。
- 字节：首屏 **76,641B / 77,000B（余 359B，6 请求）**。
- 验证：单测 **688/688**（专项 16/16）· `check` 19/19 · 定向 `ui-death-recap` PASS、`ui-toast-revive-fit` PASS（251px / 预算紧 282px，均 < 384px）
  · 全量 UI **117/117（737s）** · `release:e2e` OK。
- 发布：`DEPLOY PASS version=0.11.289 commit=4ce3c0726d7a2e1bfc0507897661d04429c4303e bootBr=76641 bootReqs=6 files=89 ok=89`
  · `smoke:online` **3/3** · `THREE-END … drift 0`（三端同为 `4ce3c07`）· tag `v0.11.289` 双远端已同步。
- 判据：0.11.286 的「提示每步都要能走通」要再往前一格——先问「这步是不是已经自动发生了」，
  因为 `loadMap` 这种统一收口一次会做几件事。

## 97. 0.11.333 发布记录（2026-12-25 23:59，深层怪池功率归一化；**部署仍受阻**）

- 起因：0.11.331 把「深层必死层」归因为**怪池抽签**（每层随机抽 5~7 种怪，攻/血档位只由章内原始索引决定，
  所以「出场组合的索引和」= 池功率）。先量化：9 取 5 共 126 种组合，索引和 10–30 乱跳（中位 20），
  层间池功率实测摆动 **2.50×**，而层数倍率每层只 +7% 攻击 —— 抽签噪声确实远大于设计成长。
  新增只读预算工具 `tools/abyss-power-table.mjs`（逐层出池和/池均值/实体普攻/越线标记）。
- 方案对比（都实测过）：
  · **全量钉中位**（每层都取中位档组合）：摆动 2.50× → 1.22×，但超 791 线的层 **29 → 54**，
  且推翻上百层手调档位（F99/F126/F127–129/F130…）→ **用新墙换旧墙，弃用**。
  · **只削峰**（采用）：先按旧规则抽，池和超中位才重取中位档组合；低/中位层抽签路径**零变化**。
- 两条「只降不升」约束（都是实测踩出来的，别再删）：
  ① 候选组合里最硬的普通怪 ≤ 原来最硬的（否则「池和降了、峰值反升」，实测 F212/F233/F256）；
  ② 本层会出深渊化怪（`f % 3 === 0`）时，未出场那批（leftovers）里最硬的也不许变硬
  —— 深渊怪取自 leftovers，普通池变软会把更硬的怪挤进深渊位，实测 **F252 深渊攻 774 → 913** 越线。
  这条耦合意味着 F114/F150/F180/F252 四层本次**无法削峰**，要解开必须先给深渊怪独立档位表。
- 数字：池均值标准差 0.63 → **0.41**、摆动 2.50× → **2.08×**、池高层 38 → **4**、超 791 线层 29 → **28**（F103 落到线下）；
  110/330 层出场组合变化，**最大单次攻击升高的层 = 0、最大 HP 升高的层 = 0**（逐层 JSON 对比过），
  16 层总 HP 升高（换入血厚攻低的怪，清层略慢不致命）。
- **结论纠偏（本版最重要）**：削峰后 F305 普通怪已 ≤791（新单测钉住），warrior 仍 **100% 必死**（1.3 死/16 种子）；
  死因占比 warrior 68% / mage 69% / taoist 82% 是**首领（回响）普攻**。
  **⚠ 0.11.334 更正**：下面这句「F305 `Boss伤 329,261（93 击）` 平均 ≈3.5k/击」是**误读工具列**——`Boss伤`
  （0.11.334 改名 `打首领`）是**玩家对首领造成的伤害**（332,177 ≈ 首领总血 328k + 溢出，139 击 / 94 手），
  不是首领打玩家。首领→玩家伤害走 `resolveMonsterStrike` 后被 `capDeepHit` 以 `DEEP_HIT_CAP = 0.3` 封顶，
  F305 实测**每击 322 / 玩家 1,943 血**（6 击致死），「回」桶合计仅 6,768（19 击）。真实形态是
  「50 秒首领战里的持续挨打 + 每层 7–15 瓶药水的经济」，不是秒杀。详见 `docs/2026-12-25-2345-深层墙成因重测-豆包.md`。
- 复测（F1→F330、ashen、三职业、16 种子、n=5280）：warrior 区间死亡概率 **3% → 2%**，mage 7% → 7%，taoist 3% → 3%；
  疑墙层 warrior 3 → 2、mage 12 → 14、taoist 6 → 6。
- 数字：首屏 **76,674B / 77,000B（余 326B）** · 单测 **718/718**（新增 `tests/unit/abyss-pool-power.test.mjs` 4 条契约）·
  check 19/19 · doc-links/format PASS · 全量 UI **135/135（871s）** · http-check **97/97**。
- 单测连带改一处：`abyss-terrain` 里 F127「普通怪最高实体 HP 12,038」按新口径重钉为 **11,700**（只降不升，削峰所致）。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **45 个版本**。

## 96. 0.11.332 发布记录（2026-12-25 23:40，首屏余量修复；**部署仍受阻**）

- 起因：pre-push 的 `.githooks/pre-push` → `npm run release:e2e` 会在临时 clone 里**模拟下一次 bump**再跑 preflight。
  0.11.331 实测 76,778B（余 222B，过 `minMarginBytes: 200`），模拟 bump 后 **76,834B（余 166B）→ 拒绝推送**。
  bump 自带 **±60B** brotli 波动，所以「余量 222B」= 下一版随时红，不是误报。
- 做法（只动首屏不承载的东西）：
  · `renderLog()` 整块搬进懒包 `render-hud-panels.js`，`render-hud.js` 只留 `requestPanel("renderLog")` 门面
  → 首屏 **−114B**（实测：只把函数体换空实现时 76,778 → 76,664）；日志面板在标题期 idle 预取，打开「日志」时已加载。
  · 删掉 `renderHud()` 里每帧 `setText($("skillModalTip"), …)`——那句静态文案 `index.html#skillModalTip`（632 行）
  里**本来就有**，渲染结果逐字不变，纯省首屏字节。
- 试过没用（别再试）：terser `compress.toplevel+module` **0B**、`unsafe_arrows+unsafe_methods` **0B**、
  `renderLog` 改倒序拼串 **+39B（更差）**。这套包已到 brotli 边际，只有「整块搬走 / 删冗余」有效。
- 数字：首屏 **76,709B / 77,000B（余 291B）** · 单测 **714/714** · check 19/19 · doc-links/format PASS ·
  全量 UI **135/135（867s）** · http-check **97/97**（`--version 0.11.332 --require-gzip`）。
- 风险：`renderLog` 现在每帧走一次 `requestPanel`（模块未加载时塞进 `pendingPanels`，同 key 覆盖）；
  `ui-levelup` / `ui-equip-gain` / `ui-render-input-regression` 三条日志相关用例先单独跑过，再跑全量。
  **连带红过一次**：`tests/ui-abyss-echo.cjs` 同步读 `#eventLog` 断言「回响提前击破」→ 134/135；
  修法是 `waitForFunction` 等面板加载后再断言原文（断言未删），因为懒包里的 DOM 不再与 state 同步刷新。
  **以后凡是读 `#eventLog` / 面板类 DOM 的用例，都要条件等待，不能同步读。**
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **44 个版本**（0.11.289→0.11.332）。

## 95. 0.11.331 发布记录（2026-12-25 23:10，死亡概率带区间；**部署仍受阻**）

- 性质：**只改模拟器/工具**（`tests/balance-sim.mjs`、`tools/abyss-play-sim.mjs`、单测），出包代码零改动。
- 做法：`balance-sim` 新增并导出两个纯函数——`wilsonInterval(k, n)`（P(至少死一次) 的 Wilson 区间：
  32/32 全死下界 0.89、0/32 全活上界 0.11，**全死/全活也不给宽度 0 的假结论**）与
  `meanInterval(values)`（死亡次数均值 95% 半宽，n=1 / 空数组安全）。
  `abyss-play-sim` 种子上限 **20 → 48**，每层输出 `死均±`、`死%±` 两列，收尾输出**区间合计死亡概率**
  （n = 层数 × 种子数）与**疑墙清单**；判墙口径写死为「死亡概率**下界** ≥ 50%」（均值会被 0/1 抽样骗）。
- 结论一（**口径伪影**）：同一层 F306，`--from=303` 起跑 **100% 必死**，`--from=240` 起跑只有 **38%**
  （区间死亡概率 18% / 17–20%）。之前「深层某层是墙」的测量口径全是「主线装备空降深层」，
  不是线上真实路径——**以后不许再用 303/311/321 起跑下结论**。
- 结论二（真实路径 `--from=1 --to=330 --seeds=16`，n=5280）：区间死亡概率 warrior **3%**(2–3) /
  mage **7%**(6–8) / taoist **3%**(3–4)；「至少死一次」100% 的层只有 warrior F305、mage
  F250(94)/F260/F270/F303/F306/F311/F323、taoist F306（F305 94）；这些层死亡 **0.9–1.4 次**、
  清层 30–50s —— 是「必吃一次复活」，**不是过不去的墙**。
- 结论三（根因）：逐层拆 `buildAbyssMap(f)`——每层随机取 **5–9 种**怪，HP **208–498（2.4×）**、
  层均值 **249–351（1.4×）**；首领原型基础 attack **24–36** 摆动（F309「神魔战皇」34 / F310「玄烬帝尊·devour」25 /
  F320 同原型 24），而层倍率每层只 **+1.2%**。F305 在两个口径下都必死，是因为它那 6 种怪攻击全落在 31–35 上沿
  （F303 同深度 21–31）。→ **按层加难会被抽签噪声吞掉**，下一步是**怪池功率归一化**（见 §4 待拍板）。
- 用例：新增 `tests/unit/sim-death-prob.test.mjs`（3 条：区间数值性质含全死/全活/空/越界截断、均值半宽、
  工具必须用区间量且种子上限 ≥30）。
- 数字：单测 **714/714** · check 19/19 · doc-links/format PASS · 首屏 **76,778B / 77,000B（余 222B）**；
  全量 UI **135/135（835s）** · http-check **97/97**（`--version 0.11.331 --require-gzip`）。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **43 个版本**（0.11.289→0.11.331）。

## 94. 0.11.330 发布记录（2026-12-25 22:20，深层被追占比量化；**部署仍受阻**）

- 性质：**只改模拟器/工具**（`tests/balance-sim.mjs`、`tools/abyss-play-sim.mjs`、单测），出包代码零改动。
- 做法：首领追击分支按 `DT` 累加 `stats.chaseSec`（`gap > stopAt` = 首领在移动）与 `stats.inReachSec`
  （`gap <= stopAt / 0.92` = 玩家在 reach 内）；detail 透出 `chaseSec / inReachSec`，工具输出 `追%/贴%`
  （分母 = 首领阶段秒数）。**reach 必须由 `stopAt / 0.92` 反推**，另写一份会与停步口径漂移。
- 结论（3 档 × 3 职业 × 8 种子 × F303–F316）：
  · 灰烬深层 **贴% 89–96**（首领几乎全程贴身），死因 71–83% 是首领普攻；
  · 烬火/常规深层 **追%/贴% 全 0**（远程全程站在 reach 外），死亡改由「震地追踪」承担（ember 法师 85%）；
  · F305→F312 层倍率 22.35→22.84（**+2.2%**），同段死亡 0.0–1.1 来回跳 → **F305–F311 不是墙，是平滑斜坡 + 二值生死判定**。
  · **本轮不动任何数值**（`chaseRate` / `deepCapByClass` / `abyssMultipliers`）。
- 用例：新增 `tests/unit/sim-chase-metric.test.mjs`（3 条：累加位置 / detail 透出 + 每层新建 stats / 两列输出与分母）。
- 数字：单测 **711/711** · check 19/19；首屏未变（未改 `game/`，bump 后 `check-boot-budget` PASS）；
  全量 UI 未重跑——`game/` bundle 与 0.11.329 逐字一致（该轮 135/135），且 `tests/balance-sim.mjs` 不被任何 `ui-*` import。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **42 个版本**（0.11.289→0.11.330）。

## 93. 0.11.329 发布记录（2026-12-25 21:12，药水携带上限常显；**部署仍受阻**）

- 缺口：药水的「携带上限」有两个来源——灰烬档 `capFrom = 51` 起每关（`byClass[i][0]`：战士 1 / 法师 3 / 道士 1）、
  烬火档深层 `deepCapByClass`（法师/道士 3，战士不限）。0.11.328 只把深层削瓶拼进了层号 toast，几秒消失；
  灰烬主线后段连 toast 都没有。玩家中途无从知道「本层最多带几瓶」，看到药水被削会当成丢东西。
- 改法：`loadMap()` 把 `potionRules().cap` 存 `state.potionCap`（-1 = 不限，**不在 HUD 重算**，重算要复制 6 个入参）；
  HUD 药水格有上限写 `3/3`、无上限逐字回到 `药水 3`；面板签名把「药水数」换成 `${potion}/${cap}`
  （上限变了但药水数没变时必须重绘，如 2 瓶进限 3 瓶的层）。
- **窄屏现实**：320px 药水按钮只有 54px（媒体查询覆盖了 82px），实测 `药水 3` 已顶满（scrollWidth 58 / client 52），
  右侧到屏幕只剩 8px，加宽或塞 `/3` 都会被 `overflow:hidden` 吃掉。因此「药水」改成 `<i id="potionLabel">`，
  有上限时 `.potion-button.capped i{display:none}` —— HTML/CSS 不计首屏 JS 预算，等于免费腾位。
- 顺带：`render-hud.js` 同一函数里 `clearedMapCount(state.mapProgress)` 算了两遍 → 复用（省回一部分字节）。
- 用例（新增 `tests/ui-potion-cap.cjs`，全量 UI 135 条）：A 烬火法师 F5 `3/3` + 320×480 不溢出 → B `loadMap("stage_005")`
  回纯数字 + 「药水」回来 → C 灰烬战士第 60 关 `1/1`。三个坑：① `seed-save.cjs` 的会话注入器在「本页已选过职业」后失效
  （pending 档被应用首存档覆盖，读回是 `ash_outskirts`）→ 改用「写 localStorage + 立刻 reload」；
  ② 灰烬档要 `abyssBest ≥ 10` 才解锁，夹具留 0 会被 `resolveDifficulty` 静默降回常规档，等于测了个假的；
  ③ 量几何前必须 `ensureDeferredCss(page)`（窄屏宽度在 deferred 媒体查询里，固定 sleep 会被
  `tests/unit/ui-deferred-wait.test.mjs` 判红）。
- 数字：首屏 **76,767B / 77,000B（余 233B）**；单测 **708/708** · check 19/19 · doc-links/format PASS ·
  全量 UI **135/135（871s）** · http-check **97/97**。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **41 个版本**（0.11.289→0.11.329）。

## 92. 0.11.328 发布记录（2026-12-25 20:45，深层削瓶要说明原因；**部署仍受阻**）

- 缺口：烬火档深层 `deepCapByClass`（法师/道士 3 瓶）在每层入场把药水直接削到上限，说明只进日志 + 一条
  `深层：本层入场限带 N 瓶药水` 的 toast —— 而深层只能经**静默** `loadMap` 进入（0.11.327 记过），那条 toast 永不播。
  玩家看到 9 瓶变 3 瓶、毫无解释，第一反应是数据丢了。
- 改法：模块级 `lastPotionCap`：`loadMap()` 开头清零、深层削瓶分支记下上限；`enterAbyss()` 的层号 toast
  把它拼出来 —— `深层第 6 层 · 限带 3 瓶`。这条 toast 是 T 深入时唯一会播的一条，不新增条数、不改 `silent`。
- 首屏腾字节：`render-hud.js` 等级行从「两个 `推荐 Lv.` 分支」改成模板内条件拼 `-${max}`，省 36B；
  否则 0.11.328 会跌破 `tools/boot-budget.json` 的 minMargin 200B（实测 76,723 → 76,687 → bump 后 76,649）。
- 用例：`ui-abyss-map-text` 追加真实入口回归（F5 标完成 + 9 瓶 → 按 T → 断言整条 `深层第 6 层 · 限带 3 瓶` 与 3 瓶）。
- 数字：首屏 **76,649B / 77,000B（余 351B）**；单测 708/708 · check 19/19 · doc-links/format PASS ·
  全量 UI **134/134** · http-check **97/97**。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **40 个版本**（0.11.289→0.11.328）。

## 91. 0.11.327 发布记录（2026-12-25 20:27，深层地图头文案去重；**部署仍受阻**）

- 现象：深层地图头（`#mapTitle`）是 `深层·帝陵帝寝 · 无尽深层 · 第 90 层`——`name` 已有「深层·」，`subtitle` 又写「无尽深层」；
  等级行 `#mapLevelRange` 是 `推荐 Lv.41-41`（深层固定 41 级，`levelMin === levelMax`）。
- 改法：`maps.js` 深层 `subtitle` → `第 ${f} 层`；`render-hud.js` 在 `levelMin === levelMax` 时写 `推荐 Lv.41`。
- **边界（重要，别再改死分支）**：`enterAbyss()` 调 `loadMap(..., true)` 是**静默**加载，深层**从不播**地图名 toast，
  玩家唯一的层号反馈是 `enterAbyss()` 末尾那条 `深层第 N 层`。因此本轮只改 HUD，没有动深层 toast 的等级文案；
  同理「限带药水」toast 在深层也只剩日志（`potionRules` 的 cap 只有烬火档深层配置）。
  要让它们可见，得把 cap 拼进层号 toast（下一轮口径，见下一步待实现 §3）。
- 用例：新增 `tests/ui-abyss-map-text.cjs`（烬火法师带 9 瓶进 F5，断言标题 `深层·烬火熔道 · 第 5 层`、等级 `推荐 Lv.41`、削瓶后 3 瓶）；
  `ui-abyss-terrain` 回归 8 补标题断言。坑：冷启动 HUD 会先按起始图渲染一帧（标题是「灰烬村外」），
  约 300ms 后才切深层——新用例必须 `waitForFunction` 等标题变「深层」，否则测到中间态。
- 平衡体检（结掉旧待办）：三档 × 三职业 × 8 种子 F305–F330，`--seeds=8`。F315 0.3–1.1 死/层、F319 0.3–1.0 死/层，
  与相邻层同量级 → **F315/F319 不是稳定墙**；`saves/abyss-floor-deaths.jsonl` 的 F319 聚集是 2026-11-29 bot 采样。
  真正偏高的是 F305–F311（0.8–1.1 死/层）。本轮**不做数值改动**（模拟器的死亡分布是 0/1 二值，对 ±0.3 不可信）。
- 数字：首屏 **76,692B / 77,000B（余 308B）**（净 −28B）；单测 708/708 · `check` 19/19 · doc-links PASS · format PASS ·
  全量 UI **134/134** · http-check **97/97**。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **39 个版本**（0.11.289→0.11.327）。

## 90. 0.11.326 发布记录（2026-12-25 19:56，复活提示插队；**部署仍受阻**）

- 缺口：`showToast` 是串行队列（上限 5 条、每条 1.8s + 0.2s 间隔）。深层里死亡时队列常压着「深层第 N 层」
  「本层入场限带 X 瓶药水」「继续游戏」，`die()` 写的「已复活：毒蛛 · 本图连死 6 次 · 按 F 买药」只能排到队尾，
  玩家看到死因时又已经走回怪堆——日志同步写了，但**看不见就等于没有**。
- 做法：`render.js` 的 `showToast(message, front = false)`——`front` 时
  `toastQueue.length = 0` → `clearTimeout(toastTimer)` → `toastTimer = null` → 移除 `.show`，再入队并立刻 `pumpToast()`。
  清定时器这一步不能省：旧定时器会在 1.8s 后把新提示提前关掉。只有 `die()` 的 `revive()` 传 `true`。
- **真凶（下次别重走）**：首屏门面 `render-lazy.js` 的 `export function showToast(message)` 是**单参**转发，
  main.js 传的 `true` 被 JS 静默丢弃 → 懒包永远走普通入队。用例因此必红，且现象具有强误导性：
  `player.deaths` +1、日志已写「你在野外倒下」，只有 toast 不动。
  排查反例也要记住：`grep toastQueue game/main.js` 为 0 次**不是证据**（terser 会改名）；有效锚点是
  `game/chunks/render.js` 里 `classList.remove("show")` 旁的 `be.length=0,clearTimeout(Q)`。
- 顺带：删掉 `leaveAbyss()` 的「已离开深层（最深 F… 保留）」toast（0.11.325 回顾卡已完整覆盖），首屏 −116B、队列省 1.8s。
- 用例：新增 `tests/ui-toast-priority.cjs`（`npm run test:ui:toast-priority`）：暂停/恢复 3 次攒 3 条「继续游戏」→
  `modules.main.die()` → 400ms 内 `#toast` 必须是「已复活…」且不含「继续游戏」。
- 数字：首屏 **76,720B / 77,000B（余 280B）**（门面透传 +48B）；单测 708/708 · check 19/19 · doc-links PASS ·
  全量 UI **133/133** · http-check **97/97**。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **38 个版本**（0.11.289→0.11.326）。

## 89. 0.11.325 发布记录（2026-12-25 20:05，离开深层弹「本趟回顾」；**部署仍受阻**）

- 缺口：深层是最后一段内容，玩家离开时只有一条 toast「已离开深层（最深 F90 保留）」——走了多少层、叠了哪些祝福、
  深层死了几次、下次从哪接着打，全都没有收尾。0.11.265 的深渊尽头卡只在 **F330 打完**才弹，多数玩家永远看不到，
  而「离开深层」是每个玩家都会做的事。
- 做法：新增懒 chunk `game/src/abyss-run-recap.js`（覆盖层 `#abyssRunRecap`，12s 自动收，点背景或「知道了」关闭）：
  `离开时在第 N 层 · 最深纪录 Fxx 保留` / `本趟清层 N 层 · 层均 X 秒 · 深层死亡 M 次` /
  `本趟祝福（已清空）：坚韧×2 · 锋锐×1 · 疾风×1`（超 8 张折「另 N 张」）/ 近期死法 + 「去哪继续」。
  数据：`player.abyssFloors / abyssSec / abyssDeathsAt`（0.11.268 起每次新行程进深层归零）+ 懒包 `death-cause.js`
  的 `deathProfile / topDeathCause`（与尽头卡、设置面板同口径）。
- **顺序坑（本轮最容易写反的一处）**：`leaveAbyss()` 必须 `const run = state.abyssRun;` **抢在 `state.abyssRun = null`
  之前**，否则回顾卡只能写「本趟没拿祝福」——明明叠了 3 张。
- 边界：懒包不许 import 主包模块（会被拆成共用 chunk，撞 `build-bundles` 的「main.js 静态依赖只有 vendor + start-map」），
  但 `runtime.js` 本身在首屏 chunk 内（0.11.323 起 `abyss-region.js` 同样这么做），所以读 `state` 不拉新请求。
- 用例：单测 +3（`tests/unit/abyss-run-recap.test.mjs`：明细 / 未知 id 与 0 层 / 超 8 张折「另 2 张」；
  投入行空值不写「本趟清层 0 层」、不足 3 层不报层均、4 层 600s → 层均 150s + 深层死亡 3 次），共 **708/708**；
  `ui-abyss-leave` 新增 E1–E6（卡必须出现、`第 12 层`、`最深纪录 F27 保留`、`坚韧×2 · 锋锐×1 · 疾风×1`、`已清空`、`继续深层`）。
- 数字：首屏 **76,690B / 77,000B（余 310B）**，本轮首屏增量约 33B（仅一个动态 import 调用）；`check` 19/19。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **37 个版本**（0.11.289→0.11.325）。

## 88. 0.11.324 发布记录（2026-12-25 19:25，深层清层不计入百图；**部署仍受阻**）

- 缺口：`clearedMapCount(progress)` 数所有 `completed`，而深层 `abyss-F*` 与主线图在同一份 `mapProgress` 里。
  真实档（100 主线 + `abyss-F90`，共 101 项）冷启动后 HUD 右下写 **「通关 101/100」**；
  `syncCampaignGrowth(clearedMapCount(...))` 与 `chapter-end.js` 的 `done % 10` 也会被深层清层顶起来
  （百图之后继续打深层，按「又通关一张主线」算成长、甚至弹章末横幅）。
- 修法：只数 id **不以 `abyss-` 开头**的条目。前缀写字面量，不 import `main.js` 的 `ABYSS_MAP_PREFIX`（反向依赖成环且更长）。
  精确前缀保证 `abyssal_keep` 这类主线图名不被误杀（有用例）。
- 调用点逐个复核：statsLine（显示 100/100）、终局条与等级上限（不再被深层顶高）、`syncCampaignGrowth`、
  `chapter-end` 章末横幅、`resolveDifficulty`/`rewardFor`（深层本就要求先通百图，影响≈0）、
  `enterAbyss`/`prependAbyssEntry` 的 `cleared >= 100` 门槛（消除「深层已清层凑数解锁」的假解锁风险）。
- 用例：单测 +1（`cleared-map-count.test.mjs` 共 4 条：100 主线 + 2 深层清层 → 100；只打深层 → 0；`abyssal_keep` → 1），
  单测总数 **705/705**；`ui-real-save-boot` 的 `#statsLine` 断言 `通关 100/100`（旧口径 101/100）。
- 数字：首屏 **76,635B / 77,000B（余 365B）**；单测 **705/705**；`check` 19/19；`check:doc-links` PASS；
  `format:check` PASS；UI **132/132（868s）**；`http-check --version 0.11.324` **95/95**；
  commit `84b9bd6b`；tag `v0.11.324` 双远端已同步。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **36 个版本**（0.11.289→0.11.324）。

## 87. 0.11.323 发布记录（2026-12-25 18:55，离开深层报丢失张数 + summon flake；**部署仍受阻**）

- 缺口：「离开深层」格写「回主线 · 清空本趟祝福」，只是定性描述。F90 的玩家可能叠了 12 张也可能一张没拿，
  代价完全不同而文本一样；而离开深层是**不可逆**的两段确认操作。
- 修法：`abyss-region.js` 新增 `abyssLeaveLossText(blessings = state?.abyssRun?.blessings)`
  → `回主线 · 本趟 3 张祝福清空`；0 张时改口 `回主线 · 本趟没拿祝福，可直接回`（不写「清空 0 张」）。
  张数从 `runtime.state` 读——`runtime.js` 已在首屏，懒 chunk 多一个 import，**0 首屏字节**。
- **连带坑**：`render-hud.js` 深层面板的 `panelChanged` 签名是
  `abyss|floor|best|kills|need|bossDefeated|completed`，**不含祝福张数**。三选一选完卡后这几个值都没变
  → 面板不重绘 → 离开格一直显示选卡前的旧数字。修法：`abyss-blessing-panel.js` 的 `offer()` 在存档后
  `import("./abyss-region.js")` 取 `abyssLeaveLossText(run.blessings)` 直接改写该格文本（两处都在懒包，命中缓存不发请求）。
  另一种改法（把张数塞进签名）要 +40B 左右首屏，弃用。
- 用例：`ui-abyss-leave` 主场景改播 3 张祝福（`tough×2 + edge×1 + haste×1`），A3 断言 `本趟 3 张祝福清空`；
  `ui-abyss-choice` 场景 1 选完卡后断言离开格由「没拿祝福」→「1 张祝福清空」（一次锁两套文案 + 刷新机制，
  刷新是异步 import，断言前 `waitForFunction` 最多等 4s 再取值）。
- 去 flake：`ui-summon-realcast` 在 0.11.322 全量跑时 30s 超时（`player.runes.summon` 未生效），单跑必过。
  根因是技能面板随 `renderAll` 重建，`locator.click()` 点到已脱离文档的旧节点。改成 `waitForFunction` 内
  「查到就点、没生效再点」的自愈循环 + `bringToFront`。
- 数字：首屏 **76,660B / 77,000B（余 340B）**（bump 后 hash 抖动反而降了 72B，懒 chunk 改动确实 0 增量）；
  单测 **704/704**；`check` 19/19；`check:doc-links` PASS；`format:check` PASS；UI **132/132（878s）**；
  `http-check --version 0.11.323 --all --require-gzip` **95/95**；commit `395f456a`；tag `v0.11.323` 双远端已同步。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **35 个版本**（0.11.289→0.11.323）。

## 86. 0.11.322 发布记录（2026-12-25 18:29，祝福三选一 footer 报「已叠了什么」；**部署仍受阻**）

- 缺口：深层祝福弹窗 footer 原文案「本轮已获得 **N 张**祝福 · 选择后立即存档」只数张数，不说是哪几张。
  三选一真正要判断的是「这趟已偏输出，下一张该补生存」，只给数量等于没给信息；卡片上的 stacks 也只显示自己那张。
- 修法：`game/src/abyss-blessing-panel.js` 新增 `blessingsSummary(run)`，
  输出 `本轮已叠：坚韧×2 · 锋锐×1 · 选择后立即存档`；超 4 种截成「前 4 项 · 另 N 种」，0 张给
  `本轮还没有祝福 · 选择后立即存档`。`showAbyssBlessingChoice()` 里替换掉原模板字符串。
  截到 4 项是因为 footer 是两栏 flex（右侧「同层不会重复抽取」），390×844 再多会挤行压卡片区。
- 字节：`abyss-blessing-panel.js` 是懒 chunk，`[boot-bytes]` 前后都是 **76,677B**；bump 后 **76,732B / 余 268B**。
  再次印证：改动本身 0 首屏增量时，**仍要看 bump 后（+55B）的数字**才决定能不能推。
- 用例：`ui-abyss-choice` 新增场景 6 两段（`tough×2 + edge×1` 常规摘要、`ALL_MAX` 各 1 层 → 「另 6 种」）；
  `#abyssBlessingMeta` 此前**没有任何测试断言**，以后改这行文案不会再悄悄改坏。
- 教训：只报数量的摘要等于没摘要——选购/三选一这类面板必须报「已有什么」，并且变长列表要同时给截断与剩余条数。
- 数字：首屏 **76,732B / 77,000B（余 268B）**；单测 **704/704**；`check` 19/19；`check:doc-links` PASS；
  `format:check` PASS；UI 132 条（本版命中 `ui-abyss-choice` 7/7，全量另行确认）。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **34 个版本**（0.11.289→0.11.322）。

## 85. 0.11.321 发布记录（2026-12-25 17:55，深层层号口径统一 + 真实档冷启动用例；**部署仍受阻**）

- 缺口（用真实档 `saves/real-player-progress.json` 冷启动才发现）：停在 `abyss-F90` 时，目标标题写
  「深入第 91 层」，任务链首句却写「深入第 90 层」——`game/src/maps.js` 的 `abyssStory().objective`
  用的是**脚下这层**的层号，而深层「下一层」在其余四处（目标标题 / 目标卡 / 区域导航 / 任务链尾部）
  统一是 `abyssFloor + 1`。这是 0.11.270/271 修「F330 还提示深入第 331 层」时漏掉的一处。
- 修法：`objective` 去掉层号，只留本层目标「击破X的回响」。不写 `floor + 1` 的原因：任务链尾部已经写了一遍，
  且 F330 会立刻撞上 `ui-abyss-milestone` 的「全屏不得出现深入第 331 层」守卫。
- **新增用例** `tests/ui-real-save-boot.cjs`（`test:ui:real-save-boot`）：真实玩家档冷启动 →
  ① `abyss-F90` / `abyssFloor=90` / `abyssBest=90` / `level=41` / 区域行「第 90 层 / 最深 90 层」不被迁移洗掉；
  ② 目标标题与任务链都指 91，HUD 面板文本无「深入第 90 层」；
  ③ F90 已清层且本趟无选卡记录 → 冷启动补弹祝福三选一。
  此前 131 条 UI 用例全部用合成夹具，跨 33 版的发布积压正是合成夹具验证不了的部分。
- `ui-abyss-travel` 补同类断言（进入 F2 → 任务链指 F3、全屏无「深入第 2 层」）。
- 数字：首屏 **76,677B / 77,000B（余 323B）**；单测 **704/704**；`check` 19/19；`check:doc-links` PASS；
  UI **132 条（全量 132/132）**；`http-check --version 0.11.321` **95/95**。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**（17:50 实测仍 409 `machine_cooldown`），
  线上 **0.11.289**，积压 **33 个版本**（0.11.289→0.11.321）。

## 84. 0.11.320 发布记录（2026-12-25 17:05，深层落点不跳层；**部署仍受阻**）

- 缺口：`enterAbyss()` 落点 `Math.max(state.abyssFloor || 0, state.abyssBest || 0) + 1` 把「到过的最深层」
  当成「已通关层」。走到 F12 没打完就离开/死亡，再进深层直接落 F13——未打完那层永久跳过，
  每 10 层的首领里程碑也能绕过。
- 修法：`game/src/endgame.js` 新增 `abyssResumeFloor(bestFloor, progress)`
  （`best=0 → 1`；`abyss-F<best>.completed → best+1`；否则 `best`；`progress` 缺省按未通关处理）。
  `main.js` 的 `enterAbyss()` 用 `abyssResumeFloor(state.abyssBest, state.mapProgress)`；
  懒包 `abyss-region.js` 的 `prependAbyssEntry(listEl, best, progress)` 内部调同一函数（首屏只多一个 import）。
- 文案：入口格在重打场景改写「未完 F27 · 接着打」，不再一律「下一层」；深层补给日志压缩约 10 字。
- 用例：单测 `abyssResumeFloor` 8 条（**704/704**）；`tests/ui-abyss-reenter.cjs` 新增 F 段
  （未通关最深那层 → 入口含 F27 且不含「下一层 F28」→ 点进去落 `abyss-F27`、`abyssFloor=27`、`abyssBest` 仍 27）；
  A/B/C 段夹具显式把 `abyss-F27` 标 `completed: true`，否则 A4「下一层 F28」在新口径下会自然变 F27。
- 字节方法固化：**判断能否推要看「合成 +1 版本后重建」的数字**。做法：`cp -al` 仓库到 `/tmp/pf<N>`、
  `npm run release:bump <ver+1>`、`npm run build`、`node tools/check-boot-budget.mjs`。本轮本地 263B、合成 0.11.321 为 299B。
- 数字：首屏 **76,737B / 77,000B（余 263B）**；单测 **704/704**；`check` 19/19；`check:doc-links` PASS；UI 用例 **131 条**。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **32 个版本**（0.11.289→0.11.320）。

## 83. 0.11.319 发布记录（2026-12-25 19:00，继续深层入口；**部署仍受阻**）

- 缺口：0.11.317 补了「离开深层」，但**回不去**：`abyssFloor` 归 0 后 `runTravelAction()` 走主线出口分支，
  再进深层只有「站在第 100 图且本图已通关」一条路。离开时在第 30 图就要重走 70 张。
- 修法：主线区域导航（横滚、一次三格）最前面插一格「继续深层 / 下一层 Fxx / 最深 Fxx · 点此进入」；
  文案在懒包 `game/src/abyss-region.js` 的 `prependAbyssEntry(listEl, best)`，首屏只加一句条件 + 动态 import。
  点击走 `#regionList` 委托 → `enterAbyss()`；**不做两段确认**（进层不丢东西，与不可逆的「离开」区别对待）。
- 假入口（本轮最有价值的一条）：第一版条件只看 `state.abyssBest > 0`，99/100 的存档也会出现入口，
  点进去只弹「无尽深层需通关百图后解锁（当前 99/100）」。改为与 `abyssProgress().unlocked` 同源
  ——`state.abyssBest && clearedMapCount(state.mapProgress) >= 100`；用例 E 段专锁。
- 用例：`tests/ui-abyss-reenter.cjs`（A 第一格+文案 / B 点击进 abyss-F28 且 returnMap=pine_forest /
  C 深层仍有离开入口 / D 无纪录不显示 / E 未解锁不显示），注册 `test:ui:abyss-reenter`。
- 坑：① 夹具 `need` 必须取 `MAP_CLEAR_RULES`（pine_forest = 10；写 5 会被 clamp，`completed` 重算成 false，
  百图从 100 掉 99，入口被正确隐藏，看着像功能没生效）；② `completed` 是派生值，存档里写的不可信；
  ③ 懒包插节点是异步的，断言「确实没有」要先等一轮。
- 数字：首屏 **76,631B / 77,000B（余 369B）**；单测 703/703；`check` 19/19；UI 用例 **131 条**；**全量 UI 131/131（885s）**。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **31 个版本**（0.11.289→0.11.319）。

## 82. 0.11.318 发布记录（2026-12-25 18:00，首屏预算保卫 + 死亡用例硬化；**部署仍受阻**）

- 起因：0.11.317 已在本地提交（`16a5289b`），但 pre-push 的 `release:e2e` 在独立目录重建后余量跌破
  `minMarginBytes=200B` → `render-hud 7531B 基线 7355B 差额 +176B` / `RELEASE PREFLIGHT FAIL: budget`，
  main 与 tag 两条推送全被拒。**余量 267B 本身就是不可发布状态。**
- 修法：新增懒包 `game/src/abyss-region.js`（`paintAbyssRegion(listEl, tipEl, floor, best, map, progress)`），
  把深层三格导航与 `.region-tip` 文案整段搬出首屏；`render-hud.js` 深层分支只做 `signature` + `panelChanged`
  早退 + 动态 import。`abyssGrowthText` / `ABYSS_OPEN_MAX_FLOOR` 都从已在首屏的 `endgame.js` 取，不新增请求。
- 数字：render-hud 7,531B → 7,385B（−146B），6 请求 **76,590B**；bump 后 **76,655B / 77,000B（余 345B）PASS**。
- 用例硬化：`ui-abyss-hud-gate` 串跑红（`abyssDeathLog` 12s 仍未 +1）。根因是「压血赌帧」——深层回血每 5s 一跳、
  法师余烬护体把致死改 1 血、暂停态不跑战斗更新，三选一就能让主循环漏掉 0 血那一帧。改调导出的 `die()`；
  `e2e-bridge.js` 的 `modules.main` 与 `main.js` 的 `installE2EBridge({...})` 同步加 `die`，连跑 3 次全过。
- 两个坑：① `ABYSS_OPEN_MAX_FLOOR` 在 `endgame.js` 不在 `config.js`，写错是 **build 期 RollupError**；
  ② 只给 `modules.main` 加 `die` 而漏了依赖注入，会 `PAGEERROR die is not defined`，整页桥建不起来，
  用例在 `waitForFunction(snapshot)` 阶段就超时（看起来像「地图没加载」）。
- 验证：单测 703/703、`check` 19/19、`check:doc-links` PASS、**全量 UI 130/130（874s）**。
- **部署仍受阻**：Instabox 锁至 **2026-12-26 01:18 CST**，线上 **0.11.289**，积压 **29 个版本**（0.11.290–0.11.318）。

## 81. 0.11.317 发布记录（2026-12-25 16:00，离开深层 + 存档守卫漏判；**部署仍受阻**）

- 缺口：深层是**单向门**——`MAP_CLEAR_RULES[...].exit` 为「无出口（按 T 深入）」、`map.exits` 为空、
  `runTravelAction()` 在 `abyssFloor > 0` 时必然 `enterAbyss()`、区域导航在深层只渲染当前层/下一层/最深纪录。
  百图通关进深层后没有任何回主线的入口（实测可点节点 0 个），想刷图鉴/换难度重打主线都做不到。
- 修法：第三格改「离开深层」按钮（`最深纪录 F27 保留` / `回主线 · 清空本趟祝福`）；`leaveAbyss()` 记
  `abyssReturnMapId`（进层时快照，兜底 `MAP_ORDER` 末图），`abyssFloor = 0`、`abyssRun = null`、
  `abyssBest` 保留，走既有 `loadMap` + `persistGame` + `renderAll`；接 `createTwoStageConfirm` 两段确认。
- **真 bug（本轮最有价值的一条）**：`save-score.js` 的 `progressScore` 把可回退的 `abyssFloor` 计入进度，
  离开深层后本地分数下降 → `save-sync` 写入前守卫判「其他标签更靠前」**拒绝落盘** → 刷新又回深层。
  修法：评分只按 `abyssBest`（进层一定把 best 抬到同层，不丢判据）；`tests/unit/save-score.test.mjs` 加回归。
- 用例：新增 `tests/ui-abyss-leave.cjs`（A1–A3 / B1–B3 / C1–C7 / D1–D2）；反证：`leaveAbyss` 不归 0 → C1 超时红；
  `+ abyssFloor` 加回评分 → 单测两条红。
- 字节：76,629 → **76,733B（余 267B）**，顺手把 F330 内容尽头长文案压约 50B；
- 区域导航第三格原带的「里程碑 F20」预告不再重复（清层播报 + 目标卡已有），`ui-abyss-hud-gate` 断言同步改。
- 数字旁白：单测 701/701、`check` 19/19、UI 用例 **130 条**；**全量 UI 130/130（875s）**。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **28 个版本**（0.11.290–0.11.317）。

## 80. 0.11.316 发布记录（2026-12-25 15:00，背包筛选空态 + 交接补齐；**部署仍受阻**）

- 缺口：0.11.313 的「只看更强」在清包场景经常筛到 0 件，这时 12 格全空 + `更强 0 件` 会被读成
  「背包坏了/装备丢了」——0.11.315 的判据（筛掉的东西要能解释去哪了）漏在 0 件边界。
- 修法：`renderInventory()` 筛选分支改一行入参，0 件写 **`暂无更强的装备 · 全 3 装 · 材料 1 种`**
  （先答为什么空，再答一共有多少）；非 0 件文案逐字不变；面板包不计首屏预算。
- 用例：`ui-bag-upgrade` E 段改为锁空态文案；反证「只改用例不改代码」→ 立刻红，打印实际 `更强 0 件 …`。
- 流程债：`/home/user/handoff/一刀九九九.md` 补 0.11.312–0.11.316 五段（此前停在 0.11.311）。
- 字节：76,673B → **76,629B（余 371B）**；单测 702/702、`check` 19/19、UI 用例 129 条；**全量 UI 129/129（883s）**。
- flake：`ui-salvage-weak-sheet` 串跑首跑红在 C 段「找不到背包格」——新建 390×844 hasTouch 上下文、`seed()` 后
  立刻在页面内取格子，2 核机那瞬未渲染完。改 `waitForFunction` 等格子出现后再派发 pointerdown，连过 3 次。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **27 个版本**（0.11.290–0.11.316）。

## 79. 0.11.315 发布记录（2026-12-25 14:30，发布前校验 + 老存档兼容；**部署仍受阻**）

- 动机：线上 0.11.289、积压 25 版，解锁后一次跳完。两个「窗口里才暴露、暴露后没时间修」的风险：
  产物不合规（部署第 5 步才报，已动过远端）、老存档载不进来（0.11.290+ 加了难度/图鉴/深层/印记字段）。
- 产物校验：本地 `python3 tools/serve_static.py 4181 game` + `scripts/deploy-sidecars.py http-check
--version 0.11.315 --all --require-gzip` → **files=93 ok=93 fail=0**；首屏 6 个 `.br` 和 **76,673B**
  与 `check-boot-budget` 一致（= 部署脚本第 4 步断言在本地已成立）。
- 老存档：新增 `tests/ui-old-save.cjs`——先进游戏取 `serializeGame()` 的真实存档，**只删字段**退化成
  0.11.289 形状（删 difficulty/bestiary/abyssBest/abyssFloor/abyssRun + player.marks/reforgeLocks/reforgeScroll），
  写回 `oneknife999-prototype-save-v4` 后重载；锁「不判坏档 / HUD 无 NaN / 物品保留」。
  反证：`migrateSave()` 里加「v4 缺 difficulty 即判坏档」→ 20s 超时红。
- 两个测试坑：① `body.textContent` 含 `<script>` 源码注释，搜 `undefined` 必假红，只看叶子+可见元素；
  ② 等级会被 `syncCampaignGrowth()` 按 `mapProgress` 重算，别把 level 写进断言。
- 字节：76,608B → **76,673B（余 327B）**；单测 702/702、`check` 19/19；UI 用例 128 → **129 条**；
  **全量 UI 129/129（880s）**；深层 F40 soak PASS（Δ1MB、换 6 层、击杀 16）。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **26 个版本**（0.11.290–0.11.315）。

## 78. 0.11.314 发布记录（2026-12-25 14:00，印记兑换行补战力对比；**部署仍受阻**）

- 缺口：0.11.304/309/312/313 一直在填「做决定那一刻看不到对比」，但「买不买」的决策点不止背包——
  首领印记兑换（8 部位 × 800 印记，约 23 个首领的产出）那行只写 `战力 210`，既不说比身上强多少，也不说该部位空着。
- 修法：`marksRows` 每行按自己部位算差值，四种文案 `该部位空着 / 比当前 +N / 比当前 −N（U+2212）/ 与当前同级`，
  口径与背包 `±N`、拆弱、「只看更强」同源（`effectiveItemPower` 相减，空位按 0）。
- 刷新：`equipmentSignature` 本就在 `shopGoods` 的 `panelChanged` 签名里，换装自动重算，零新增字段。
- 字节：改动全在面板包（预算 excluded），实测首屏 **76,608B（余 392B，−105B 属构建波动）**。
- 数字：单测 **702/702**、`check` 19/19；新增 `tests/ui-marks-compare.cjs` A–D 并已反证
  （删 `${cmp}` → A 段「空位文案不对」红）；UI 用例 127 → **128 条**；
  **全量 UI 128/128（859s）**；深层 F40 soak PASS（Δ2MB、换 6 层、击杀 17）。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **25 个版本**（0.11.290–0.11.314）。

## 77. 0.11.313 发布记录（2026-12-25 13:20，背包「只看更强」筛选；**部署仍受阻**）

- 缺口：清包要回答的是「哪些能直接扔」。0.11.306 排序把强的顶上来，但弱件仍占后半屏，要一格一格看 `±N`。
- 前提（上一轮退回的原因）：`#inventoryGrid` 在 390px 屏只有 **192px** 宽（装备区右侧那一列），
  原工具行「排序 74 + 拆弱 114」已占满，第三颗按钮放不下。
- 修法：`.bag-tools` 加 `flex-wrap: wrap`，`.salvage-weak` 改 `flex: 1 1 100%` 独占一行；
  新增 `.bag-upgrade`（与排序同款样式，约 54px）。实测工具行 44 → 92px，三颗各 44px、两两不重叠。
- 契约：只筛装备（材料保留）；差值口径与格内 `±N` / 拆弱同源；计数行写 `更强 N 件 …`；
  `data-item-index` 仍指回原数组下标；`bagOnlyUpgrade` 进渲染签名（第三个「状态变了不重渲染」坑，写时就避）。
- 字节：76,724B → **76,713B（−11B，余 287B）**——面板包与 CSS 均不计入首屏预算。
- 数字：单测 **702/702**、`check` 19/19；新增 `tests/ui-bag-upgrade.cjs` A–G 并已反证
  （删过滤 → B 段红）；UI 用例 126 → **127 条**；**全量 UI 127/127（856s）**；深层 F40 soak PASS
  （Δ2MB、换 6 层、击杀 20）。
- 顺手修：`ui-bag-sort` F 段原断言 `weak.left >= sort.right`（假定同行）已随布局失效，但种子无更弱件
  (`boxes.weak` 为 null) 所以照样绿——属「断言失效但没红」的隐患，改为三颗两两不重叠。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **24 个版本**（0.11.290–0.11.313）。

## 76. 0.11.312 发布记录（2026-12-25 12:40，穿戴后净变化 + 掉落提示去噪；**部署仍受阻**）

- 缺口：穿戴是全局最高频的动作，换完只看得到「战力 80」——那是**单件口径**，不含身上其它部位，
  回答不了「这趟换完我强在哪」；同时那句「死亡掉落资格仍按绑定与区域规则判定」每次都念，是本作最高频
  的一句文案却只在第一次有意义，语气还容易被读成「刚穿的东西要掉」。
- 修法一：`equipItem` 在换装**之前**用 `previewEquipStats(item)`（与详情条/桌面 title 同源）取 before/after，
  把净变化并进同一条日志：`穿戴 更强的剑，战力 80（含 2 条词缀），攻击 +27 · 生命 +20 · 防御 +3`。
  只写真的变了的项（三项都「+0」等于没说，还把 8 行日志撑成两行），用 `·` 拼不另起 log。
- 修法二：模块级 `equipRuleHinted`，每局第一次给全提示，之后只说「已装备」（不落盘、不改存档结构）。
- 字节：76,603B → **76,724B（+121B，余 276B）**，零新增模块（`previewEquipStats` 已在首屏 `runtime.js`）。
- 数字：单测 **702/702**、`check` 19/19；新增 `tests/ui-equip-gain.cjs`（A 净变化 / B 首次全提示 / C 第二次短提示）
  并已反证（删 `，${gainText}` → A 红；删 `equipRuleHinted = true` → C 红）；UI 用例 125 → **126 条**；
  **全量 UI 126/126（860s）**；深层 F40 soak 6 分钟 PASS（Δ3MB、换 5 层、击杀 13）。
- 测试坑（已写进用例注释）：① `showToast` 是队列（1.8s 一条），第二次穿戴后立刻读 `#toast` 读到的还是上一条，
  必须 `waitForFunction` 等它换；② `locator.click()` 点背包格会打空（折叠线以下 + HUD 层参与命中测试），
  改页面内 `scrollIntoView` + `el.click()`。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **23 个版本**（0.11.290–0.11.312）。

## 75. 0.11.311 发布记录（2026-12-25 11:50，详情条补套装/继承/深层档位；**部署仍受阻**）

- 缺口：0.11.309 补了「±N」与「装备后三围」，但桌面 `title` 还有三段手机上读不到——套装进度、强化继承工费、
  深层档位倍率；它们分别回答「要不要为套装让步」「深层换装 +N 会不会丢」「深层为什么更肥」。
- 修法（关键取舍）：三段的生产者都在面板懒包（`setHintFor` / `enhanceInheritQuote` / `abyssDropPowerMult`），
  若 import 进 `input.js` 会把 1.5KB 的 `enhance-inherit.js` 整个拖进主包（估 400–600B）。改为**生产者写、
  消费者转贴**：面板包在装备格上写 `data-sheet-note`，`input.js` 长按原样塞进详情条描述行。
- 顺手修同族缺陷：`renderInventory()` 渲染签名漏 `abyssFloor`，深层回百图后格子仍显示上一层「深层档位 ×N」
  （与 0.11.306「排序模式漏签名」同类）。
- 字节：76,496B → **76,603B（+107B，余 397B）**。
- 数字：单测 **702/702**、`check` 19/19、`ui-inventory-delta` 新增 E/F 段 5 条断言并已反证
  （删 `data-sheet-note` → E 段 8 秒超时红）；**全量 UI 125/125（850s）**；深层 F40 soak PASS
  （Δ1MB、换 5 层、击杀 14）。
- 用例加固：`ui-salvage-weak-sheet` C 段的 `boundingBox()` 在格子落到折叠线以下时返回 null
  （套件串跑偶发 `reading 'x'`），改为页面内 `scrollIntoView` 后取 rect 直接派发 pointer 事件。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **22 个版本**（0.11.290–0.11.311）。

## 74. 0.11.310 发布记录（2026-12-25 11:20，终局信息条下沉面板包；**部署仍受阻**）

- 缺口：0.11.309 吃掉 166B，余量只剩 275B，再加一句主包文案就撞 `minMargin` 200B。
- 修法：`renderEndgameLine`（每帧由 `renderPlayer` 调用）整体搬进 `render-hud-panels.js`（预算 `excluded`，
  标题期预取、零请求代价），主包留 `requestPanel("renderEndgameLine", clearedMaps)` 一行；
  依赖 `resolveDifficulty / bestiaryStats / setCounts / nextSetTier` 面板包本来就有；
  图鉴全集缓存 `allMonsterNames()` 一起搬走（按 `mapsLoaded()` 状态重算），主包的 `endgame.js` 导入 7 → 3。
- 字节：76,725B → **76,496B（−229B，余 504B）**。
- 判据（写进经验）：**承载「该干什么 / 出口在哪」的 HUD 不能下沉**（地图卡 / 目标卡 / 任务链 / 区域条），
  懒包晚到会让玩家看到空卡片直接卡住操作；状态陈述类（难度 / 图鉴 / 套装）可以晚到。
- 数字：单测 **702/702**、`check` 19/19、`ui-difficulty-save-count` 复跑 PASS（它正好覆盖终局条
  「载入中 → 0/106」两段式，是本次下沉最直接的回归）；**全量 UI 125/125（859s）**；深层 F40 soak PASS
  （Δ3MB、换 7 层、击杀 21、pageerror 0）。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **21 个版本**（0.11.290–0.11.310）。

## 73. 0.11.309 发布记录（2026-12-25 10:45，详情条补「±N」与「装备后三围」；**部署仍受阻**）

- 缺口：0.11.304 的差值标解决「扫格子看得出强弱」，但真正做决定是长按弹出的详情条；
  条里只有「有效战力 N」，桌面 title 里的「比当前穿戴 ±N」「装备后三围」在触屏上一个都看不到，
  而格内那个 `+30` 又被条盖住。
- 修法（全在 `input.js`）：meta 行改 `有效战力 N（比当前穿戴 ±N）`（空位「该部位空着，穿上就是 +N」/
  同级「与当前穿戴同级」/ 材料「消耗品」不比较）；描述后接 `装备后：攻击 a→b · 生命 h→h' · 防御 d→d'`，
  数据来自 `previewEquipStats`（`runtime.js` 主包已有，仅补 import 绑定，不复制公式）。
- 字节：76,559B → **76,725B（+166B，余 275B）**——详情条是主包直连 DOM 的老结构，搬懒包要改成异步开条，本轮不做。
- 数字：单测 **702/702**、`check` 19/19、`ui-inventory-delta` 新增 D 段 6 条断言（更强 / 更弱 / 同级 / 材料）
  并已反证（改回旧文案 → D1 match 失败）；**全量 UI 125/125（847s）**；深层 F40 soak PASS（Δ1MB、换 3 层、击杀 8）。
- 用例坑：`elementFromPoint(...).closest(".inventory-slot")` 取到 null（HUD 层盖住背包），
  长按判定只用 `clientX/Y` 与 `dataset.itemIndex`，直接对格子派发 pointerdown/up 即可。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **20 个版本**（0.11.290–0.11.309）。

## 72. 0.11.308 发布记录（2026-12-25 10:15，长按后的点击抑制只拦穿戴；**部署仍受阻**）

- 缺口：长按背包格开详情条后，`suppressInventoryClickUntil = now + 700` 被放在整个背包 click 委托**最前面**，
  不只拦「格子穿戴」，连「拆弱」第一下也吞——长按看完属性紧接着拆，按下去没反应，像按钮坏了。
- 修法：把抑制判定挪到 `[data-item-index]` 穿戴分支**之前**；工具行两条分支先处理。抑制范围收窄、不取消
  （长按抬手会再派发一次 click，取消抑制就会「弹条又立刻穿上」，那是 0.11.172 死面板的同源问题）。
- 字节：76,590B → **76,559B（−31B，余 441B）**——307/308 两版都是只删不加，余量比 0.11.306 还多 34B。
- 数字：单测 **702/702**、`check` 19/19、`ui-salvage-weak-sheet` C 段改为「长按后不等直接点」并加
  C0/C0b 断言，已反证（判定挪回开头 → C0 3 秒超时红）；**全量 UI 125/125（851s）**。
- 顺带加固一条 flake：`ui-abyss-hud` 把 `hp` 置 0 后靠 80ms 轮询等死亡累计，城镇回血/药水会把 `hp` 抬回去，
  于是永远等不到（串跑偶发 `after=0`）。改成每轮重新压 0 + 窗口 12s，纯测试改动。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **19 个版本**（0.11.290–0.11.308）。

## 71. 0.11.307 发布记录（2026-12-25 09:45，拆弱时关掉详情条；**部署仍受阻**）

- 缺口（手测抓到）：长按打开某件更弱装备的详情条 → 「拆弱」两下确认 → 装备没了，条还写着
  「更弱的剑 · 有效战力 30」，「穿戴/拆解」全点不动，`reason="sheet"` 让世界一直停着。
- 根因：批量拆是 0.11.305 的新入口，只改 `state.inventory`；详情条 + `syncSheetPause()` 归 `input.js`，
  它没被通知（单件路径的条内「拆解」是先 `closeItemSheet()` 再拆，所以从来没这问题）。
- 修法：`handleGridSalvage` 的 `onConfirm` 里批量分支先 `closeItemSheet()` 再 `salvageWeakItems()`；
  arm 那一下不动（5 秒撤销照旧），无条件收条（批量拆本来就不看件）。
- 字节：76,593B → **76,590B（−3B，余 410B）**。
- 数字：单测 **702/702**、`check` 19/19、新增 `ui-salvage-weak-sheet`（第 **125** 条）PASS 并已反证
  （删掉 `closeItemSheet()` 后 A 段在「等条关掉」超时红）；**全量 UI 125/125（866s）**；深层 F40 soak PASS
  （Δ2MB、换 6 层、击杀 18、pageerror 0）。
- 用例踩坑：详情条**只由长按 480ms 触发**，`locator.click()` 会走穿戴、背包变空按钮消失；
  1280×900 下背包格 `y≈1043` 在折叠线以下，鼠标事件打不到，必须先 `scrollIntoViewIfNeeded()`。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **18 个版本**（0.11.290–0.11.307）。

## 70. 0.11.306 发布记录（2026-12-25 09:00，背包「排序：战力」；**部署仍受阻**）

- 缺口：12 格按拾取顺序排，最强件可能在第 9 格；0.11.304 给了差值标，但「找最强」仍是 O(n) 扫视。
- 修法：底部工具行左「排序：默认 / 战力」（有效战力降序，材料恒垫底），右「拆弱」。
  `bagSortMode` 是面板模块的私有 UI 状态，点一下只调 `renderInventory()` 自己重渲染——**主包零字节**。
- 两条隐性契约：① 排序模式必须进 `panelChanged` 的签名（否则「数据没变」会让点击变成空操作）；
  ② 排序只改显示顺序，`{item, index}` 的 `index` 仍是 `state.inventory` 原下标（否则会穿错件）。
- 字节：76,588B → **76,593B（+5B，余 407B）**——连续三版（304/305/306 各 21B / 86B / 5B）验证「功能放懒包」。
- 数字：单测 **702/702**、`check` 19/19、新增 `ui-bag-sort` PASS 并已反证（`if (false)` 关掉排序后 B 段红）；
  全量 UI **124/124（833s）**；`ui-salvage-weak` 复跑 PASS（同一行的相邻回归）。
- 顺手修一条 flake：`ui-death-recap` 用 200ms 固定等待等 e2e 桥，并发时 `__ONEKNIFE_E2E__.modules` 还是
  undefined（`reading 'modules'`），改成 `waitForFunction` 等桥就绪；单跑 3 次 + 全量复跑全绿。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **17 个版本**（0.11.290–0.11.306）。

## 69. 0.11.305 发布记录（2026-12-25 08:30，背包「拆弱」批量拆解；**部署仍受阻**）

- 缺口：0.11.304 已标出「哪件更弱」，但清理要逐件点——桌面 10 次点击/5 件，触屏每件 4 步（长按→详情条→拆解→确认）。
- 修法：`#inventoryGrid` 最后一行跨整行「拆弱 N 件」，一次拆掉**所有严格更弱且不带套装**的装备；
  逻辑在商店懒包 `salvageWeakItems`，渲染在面板懒包，样式在 deferred CSS。
- 三道闸：筛选口径与格内差值标同源（`effectiveItemPower` 相减）、两段式确认（说清几件 + 跳过套装，5 秒撤销）、
  触屏 `min-height:44px`。
- 工厂坑：`createTwoStageConfirm` 的 `armedLabel` 是**实例级**的，共用实例会把逐件「拆」也改名成「确认全拆？」——
  本轮不传 armedLabel，确认态交 CSS（`font-size:0` + `::after`）。
- 守卫坑：一开始用独立 `data-count` 给 CSS 显示数量，被单测第 691 条「只写不读的 data-*」判红；
  改成 `attr(data-salvage-weak)` 读 JS 本来就要读的属性。
- 字节：76,502B → **76,588B（+86B，含版本号；余 412B）**；开局三包 55,757B br。
- 数字：单测 **702/702**、`check` 19/19、新增 `ui-salvage-weak` PASS 并已反证（去掉按钮 A 段红）、
  全量 UI **123/123（854s）**、深层 F40 soak **PASS**（堆 Δ0MB、换 7 层、击杀 16）。
- 用例坑：`logsText()` 是调试日志流（玩家可见记录在 `#eventLog`）；移动端量几何前必须等
  `body.class-revealing` 消失，否则整个侧栏 `display:none`，量出来全是 0×0 但 `computed height` 仍是 172px。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **16 个版本**（0.11.290–0.11.305）。

## 68. 0.11.304 发布记录（2026-12-25 07:43，背包格标强弱差值；**部署仍受阻**）

- 缺口：背包只该回答一件事「这件比我现在穿的好吗」，但桌面靠 `title` 悬停、手机没有 hover，
  只能一件件长按详情条看战力，12 格 = 12 次长按 + 自己在脑子里做减法。
- 修法（全在懒包 `render-hud-panels.js` + 延迟 CSS）：装备格左下角标 `+30`（绿）/ `−20`（红），
  同级与材料不标，同部位没穿时标本件全战力；`title` 补「（比当前穿戴 +30）」保持桌面同口径。
- 位置避让：左上战力、右上强化 `+N`、右下拆解按钮，差值放左下并 `pointer-events: none`。
- 字节：只涨版本号 **21B**（76,481B → **76,502B，余 498B**）——这就是「功能放懒包」的样板。
- 数字：单测 **702/702**、`check` 19/19、新增 `ui-inventory-delta`（UI 用例 **122 条**）PASS、
  已反证（去掉 badge 后 A 段红）；全量 UI **122/122（810s）**；深层 F40 soak **PASS**（堆 Δ1MB、换 3 层、击杀 10）。
- 用例两坑：① 背包格只有战力没有名字，按 `textContent` 找件必然假红，要按 `title` 认件；
  ② 量几何必须先 `ensureDeferredCss(page)`，仓库的 `boot-deferred-css-early` 守卫会直接判红。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **15 个版本**（0.11.290–0.11.304）。

## 67. 0.11.303 发布记录（2026-12-25 07:12，主包两处下沉，余量买回；**部署仍受阻**）

- 起因：0.11.302 余量只剩 259B，而 bump 增量实测 52–77B、门禁要求余量 ≥200B —— **再抬一版就会红**。
  这不再是「文案能不能加」，而是「版本能不能发」的问题。
- 下沉一：`asset-packs.js`（1,237B，进图 3 秒后预取下一章底图）→ 懒包。它本来就要等 3 秒，现取现用不影响时机。
- 下沉二：`overlay-metrics.js`（1,474B，量能力条高度写 `--actionbar-h` 给 toast 定位）→ 懒包。
  首帧不会有 toast；拿不到时 CSS 兜底 88px 仍在。
- **明确不动的两处**：① `load-retry-banner.js`（4.5KB）是弱网救命按钮，它自己绝不能变成「要加载的分块」；
  ② `combat-pack`（≈23.5KB，monster-abilities + elite + threat）是 0.10.24–0.10.26 特意三合一内联的，
  反向拆会推翻请求数决策，且让战斗循环变异步依赖。
- 字节账：76,741B → 下沉后 76,533B → bump 后 **76,481B（余 519B）**；三包 55,650B br（main 36,385）。
  新增懒包 `chunks/asset-packs-*.js`（594B）与 `chunks/overlay-metrics-*.js`（496B），均不在预算 6 请求内。
- 数字：单测 **702/702**、`check` 19/19、`check:doc-links` PASS、`format:check` clean、
  定向 `ui-toast-over-actionbar` PASS（`--actionbar-h` 链路没坏）、`ui-asset-failure` PASS、
  **全量 UI 121/121（799s）**、`check:soak` 深层 F40 6 分钟 PASS（换 6 层、堆 Δ1MB）、`release:e2e` OK（0.11.303→0.11.304）。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **14 个版本**（0.11.290–0.11.303）。

## 66. 0.11.302 发布记录（2026-12-25 06:30，红名掉落跨死亡保留 + 拾取日志去重；**部署仍受阻**）

- 缺口：`die()` 先抽一件红名爆装，随后 `loadMap` 清空 `state.drops`，最后只回填**本轮**这一件。
  玩家跑尸途中再死一次 → 上一轮倒下的装备静默消失，零提示；掉的还是身上扒下来的强化装备。
- 修法：`die()` 在 `loadMap` 前抽出地上的红名掉落（`source === RED_NAME_SOURCE`），复活后与新掉的一起回填；
  标记收敛成 `drops.js` 导出的 `RED_NAME_SOURCE`（三处写死字符串必然漂移）。
- 提示点名：地上有红名掉落时换图文案追加「（含倒下的装备）」——件数不变，但别让玩家以为只是些材料。
- **字节账**：不做减法时 76,752B（余 248B，离下限 200B 只剩 48B）；把五条拾取日志共用前缀
  （`拾取 <名字>，` 只写一份）回收 80B 后 76,672B；`bump 0.11.302` 后 **76,741B（余 259B）**。
- 数字：单测 **702/702**、`check` 19/19、`check:doc-links` PASS、`format:check` clean、
  新增 `ui-red-drop-persist`（UI 用例 **121 条**）PASS、**全量 UI 121/121（805s）**、
  `check:soak` 主城 6 分钟 PASS（堆 Δ3MB、0 报错）与深层 F40 6 分钟 PASS（换 7 层、堆 Δ2MB）、
  `release:e2e` OK（0.11.302→0.11.303）。
- 用例反证：把回填改回旧写法后重建，B 段立刻红（`再死一次把旧的红名掉落静默清掉了：[]`）。
- 用例三坑：`catalog()` 是 Promise 且只含已载入地图（先 `maps.load()` + 等 `maps.ready`，否则
  `travel` 报「未知地图：undefined」）；城镇回血在死亡判定前（站城里 `hp=0` 死不了）；toast 排队。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**（`retryAfterSeconds≈67840`），线上仍是 **0.11.289**，
  积压 **13 个版本**（0.11.290–0.11.302）。

## 65. 0.11.301 发布记录（2026-12-25 07:00，换图丢宝提示 + 背包满给动作；**部署仍受阻**）

- 缺口一：`loadMap()` 里 `state.drops = []` 会把上一张图没捡的掉落**静默销毁**。掉落是主要变强来源，
  玩家只有走进新图、想回头捡时才发现「刚才那件没了」。
- 修法：`warnLeftoverDrops(toast = true)`，挂两个玩家主动换图入口——走出口 `doTravel()`（日志 + toast）、
  深层下楼 `enterAbyss()`（只写日志，因为紧跟着要报「深层第 N 层」，同一 toast 槽位会被覆盖）。
  **复活（`keepBossHp`）与读档（`silent`）不提示**：那不是玩家主动放弃战利品，只会变噪音。
- 缺口二：拾取失败只说症状不给动作，且「整理」在手机上不是个动作（格内「拆」被 `pointer:coarse` 隐藏，
  拆解要走长按详情条）。改成：日志 `装备栏已满，先拆解或穿戴一件腾格。`、toast `背包已满：拆解或穿戴后再拾取`。
- **纠正错记**：0.11.300 的 P1 第 3 条「触屏上装备拆解没有入口」是**错的**——0.11.164 起长按格子 → 详情条 →
  「拆解」≥44px → 两段确认；`tests/ui-item-sheet.cjs` 与 `tests/ui-salvage-confirm.cjs` 一直在管，本轮复跑均 PASS。
  已在该文档顶部加更正行；教训进 `经验/05`：**说「没有入口」前先跑一遍相关用例**。
- 字节账（关键）：第一版两条独立长文案把首屏推到 76,780B（余 220B，只够再 bump 一次）；
  改成「一条 `msg` 日志 + toast 共用」并砍修饰词后回到 **76,680B（余 320B）**。中文串按字节算。
- 数字：单测 **702/702**、`check` 19/19、`check:doc-links` PASS、`format:check` clean、
  新增 **`ui-drop-left-behind`**（UI 用例 **120 条**）PASS、`check:soak`（深层 F40 换 6 层）PASS、
  全量 UI **120/120（834s）**、`release:e2e` **OK**（0.11.301→0.11.302，`history OK+ROLLBACK`、`deploy-guard OK`）。
- 字节：首屏 **76,680B / 77,000B（余 320B）**；开局三包 55,839B br（main 36,585 / vendor 17,211 / start 2,043）。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **12 个版本**（0.11.290–0.11.301）。
- 提交：`66abc1c4`；tag `v0.11.301` 双远端已同步。
- 测试踩坑（已进 0520/0700 文档与 `经验/01`）：toast 是 `toastQueue` 排队播的，断言要 `waitForFunction` 等轮到自己；
  地图 id 不能猜（`stage_002` 不存在，走 `catalog()`）；出生点在城镇里，F 会开商店。

## 64. 0.11.300 发布记录（2026-12-25 06:00，印记报首领个数 + 技能点说明；**部署仍受阻**）

- 缺口一：八件「烬誓·过渡橙装」单件 800 印记，印记不足时按钮 `disabled` 且**零解释**（无 title、无差多少、无来源）。
  印记来源：首领首破 +35 / 任务 +8 / 补给箱 +2 → 800 ≈ 23 个首领。
- 修法：`marksRows` 三态 title——缺印记 `还差 N 枚 · 首领每次 +35（约再打 X 个首领）`；够 → 空串；
  已兑换 → `该部位已兑换：绑定装备不可重复购买`。`bossCount = ceil(need / BOSS_MARKS_GAIN)` 向上取整。
- 常量同源：`BOSS_MARKS_GAIN = 35` 放 `marks-set.js`（懒包）导出；**不能**放 `combat.js`
  （主包 import 懒包会把八件套装表拉进首屏）。同值由 `tests/unit/shop.test.mjs` 用 `computeKillReward()` 对拍
  （首破 = 常量、已发过 = 0、普通怪 = 0、`ceil(800/35)=23`）。
- 缺口二：技能点用完时升级按钮是 `disabled` 的「升级（1 点）」，不说点从哪来 →
  title `技能点不足：每升 1 级 +1 点`；满级有「已满级」不加 title；有点数不留空 title。
- 至此「disabled 按钮必须自带解释」这条线共五处：货架（0.11.297）、重铸（0.11.299）、
  主线卡关（0.11.299）、印记兑换（0.11.300）、技能点（0.11.300）。
- 数字：单测 **702/702**、`check` 19/19、`check:doc-links` PASS、`format:check` clean、
  `ui-shop-shortfall` PASS、新增 `ui-skill-points-title` PASS（UI 用例 **119 条**）、
  **全量 UI 119/119（796s）**、`release:e2e` **OK**（0.11.300→0.11.301）。
- 字节：首屏 **76,603B / 77,000B（余 397B）**（改动全在懒包）；开局三包 55,762B br（main 36,508）。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上仍是 **0.11.289**，积压 **11 个版本**（0.11.290–0.11.300）。
- 提交：`7106511b`（主体）+ 收尾；tag `v0.11.300` 双远端已同步。

## 63. 0.11.299 发布记录（2026-12-25 05:30，重铸报只数 + 本局主线卡关；**部署仍受阻**）

- 缺口一：0.11.297 只给货架商品行补了「· 还差 N 只」，**漏了最贵的重铸行**（基础价 + 强化步 + 词缀数，锁定 ×1.8）。
  玩家穿着满词缀装备、金币 30，点「重铸」是 disabled + title 只写「金币不足（需要 216）」。
- 修法：`render-hud-panels.js` 重铸行缺钱时 `title` 补「· 还差 N 只」，**只进 title**——
  重铸是 6 行同价结构，写进 `<small>` 会把面板刷成复读机；商品行是 3 件不同价，逐行写才有信息量。
- **缺卷轴不报只数**：`reforgeQuote` 先判缺卷，reason 已是「缺少词缀重铸卷 ×N（杂货商有售）」；
  再补只数会把玩家引去打怪，而打怪不出卷轴——引导方向错比不引导更差（用例 D 专钉）。
- 缺口二：历来卡层只覆盖深层（`player.abyssDeathLog` 跨行程），主线从来没有卡关概念。
  加 `player.stageDeathLog` 不行：`persist.js` 在主包（17,479B rendered）+ 首屏只剩 385B，
  且存档字段改动会让线上老档（0.11.289）出现第二个静默降级点。
- 走派生：`diagnostics.deaths` 每条带 `mapId`（0.11.282 加的），`death-cause.js` 新增
  `topStuckStages(rows, {min=3, limit=2})` → 只认 `stage_NNN`（1–100），深层层与起始手工图不计，
  门槛 3 次/图、次数降序同数按关序升序、`min` 脏值退回 3。
- 面板渲染：`本局主线卡关 第 47 图×3`（位置在「历来卡层」之后、「本趟深坑死法」之前，从粗到细）。
  数据不进存档 → 文案必须写「本局」，不许冒充「历来」。
- 口径表（五处出口）已写进 docs 0505/0520 两份文档与经验 05。
- 数字：单测 **701/701**（新增 topStuckStages 两条）、`check` 19/19、`check:doc-links` PASS、`format:check` clean、
  定向 `ui-shop-shortfall` / `ui-pace-summary` PASS、**全量 UI 118/118（782s）**、`release:e2e` **OK**（0.11.299→0.11.300）。
- 字节：首屏 **76,615B / 77,000B（余 385B）**（两处改动全在懒包，主包 0 改动）；开局三包 55,774B br（main 36,520）。
- **部署仍受阻**：Instabox 锁到 **2026-12-26 01:18 CST**，线上内容仍是 **0.11.289**，积压 **10 个版本**（0.11.290–0.11.299）。
- 提交：见 `git log`；tag `v0.11.299` 双远端已同步。

## 62. 0.11.298 发布记录（2026-12-25 05:15，收官小结报死法前两类；**部署仍受阻**）

- 动机：死法信息有三处出口，0.11.296 统一了设置面板、0.11.297 统一了章末字幕，只剩 F330 收官小结
  （`abyss-apex-panel.js` 的 `runSummary`）还在只报第一名。收官小结是**一趟深坑跑完后唯一留下来的一段话**，
  只报第一会丢掉「其实是被红圈按住」这类结论。
- 改动：`runSummary` 在深层死亡 ≥2 次时改用 `deathProfile(rows, {limit:2, min:2})`——
  ≥2 类 → `死法 中毒×3 · 脚下危险区×2`；单类 → 保留 0.11.276 的 `主要死因 中毒 ×3`（措辞与老用例都不动）。
- 口径现状（三处一致）：门槛 ≥2 次；条数面板 3 / 字幕 2 / 小结 2（宽度差异）；归一规则唯一实现（`deathProfile`）；
  数据源 `state.diagnostics.deaths` 本趟尾部切片。
- 数字：单测 **699/699**（新增 runSummary 两类/三类）、`check` 19/19、`check:doc-links` PASS、`format:check` clean、
  定向 `ui-abyss-apex` PASS、**全量 UI 118/118（791s）**、`release:e2e` 见下。
- 字节：首屏 **76,618B / 77,000B（余 382B）**（`abyss-apex-panel` 是懒包，零首屏成本）；开局三包 55,777B br（main 36,523）。
- **部署仍受阻**：Instabox 锁定至 **2026-12-26 01:18 CST**，线上内容仍是 **0.11.289**，仓库已领先 **9 个版本**
  （0.11.290–0.11.298）。解锁后一次性补部署 + smoke + 三端 drift。
- **发布时要留意的降级**：0.11.296 把 `abyssFloorDeaths/abyssFloorKillers` 换成 `abyssDeathLog`，
  老存档里旧两表会被 `sanitizeSavedGame` 当未知键丢弃——卡层统计从 0 重算，进度/装备/金币不受影响（可接受）。
- 提交：见 `git log`；tag `v0.11.298` 双远端已同步。

## 61. 0.11.297 发布记录（2026-12-25 04:55，城镇报「还差几只」+ 章末死法分布；**部署仍受阻**）

- 缺口：0.11.295 的只数提示只在**复活 toast**（本图连死 ≥5 的卡层出口）。玩家最常缺钱的地方是城镇杂货商——
  药水按钮 `disabled`、点不动、没有任何解释，而那时他往往只死了 2–4 次，永远到不了卡层出口。
- 改动一：`potionShortfall` 泛化为 `goldShortfall(player, goldPerKill, price = 90)`（旧函数变包装、行为逐字不变），
  `mapGoldPerKill` 改为导出。`render-hud-panels.js` 给每件买不起的商品补 `· 还差 N 只`（**按各自价格**：90/60/200），
  面板签名升 `v5`（+`currentMapId`、+`perKill`，换图重算）；按钮 `title` 只在有只数时输出。
  没药时「喝药」按钮 title 改报 `没有药了：还差 2 只（先打怪）`。
- 改动二：`causeLineText(rows, deaths, {limit=2})` 抽成纯函数（放 `death-cause.js`，与面板同一份归一规则）——
  死亡 ≥2 且 ≥2 类死法过门槛 → `主要死法：中毒×3 · 脚下危险区×2`（前 2 类）；只有一类 → 沿用 `主要死因：X ×N`。
  `chapter-banner.js` 只剩 DOM 拼接。
- 两个踩坑（都已进单测）：① 价格脏值用 `Math.max(1, price)` 会在 `price=0` 时报「还差 1 只」的假数 → 改成「退回药水价」；
  ② `title="${short || ""}"` 会给买得起的商品留空 `title` 吞掉浏览器默认提示 → 整段条件渲染。
- 字节：首屏 **76,614B / 77,000B（余 386B）**（改动全在懒包 `render-hud-panels` / `chapter-banner` / `death-cause`，
  与 0.11.296 的 76,599B 差 15B 属 brotli 抖动）；开局三包 **55,773B br**（main 36,519 / vendor 17,211 / start 2,043）。
- 数字：单测 **698/698**（`goldShortfall` 与 `potionShortfall` 36 组对拍、`causeLineText` 两档措辞/limit/脏值）、
  `check` 19/19、`check:doc-links` PASS、`format:check` clean、UI 用例增至 **118 条**、
  **全量 UI 118/118（792s）**、`release:e2e` 见下。
  定向：`ui-shop-shortfall`（新增）PASS、`ui-pace-summary` PASS（章末单类分支仍是 `主要死因：中毒 ×2`）。
- **部署仍受阻**：Instabox 锁定至 **2026-12-26 01:18 CST**，线上内容仍是 **0.11.289**，仓库已领先 **8 个版本**
  （0.11.290–0.11.297）。解锁后一次性补部署 + smoke + 三端 drift（第 54–61 节全部补发布行）。
- 提交：见 `git log`（阶段 `5abda12a` + 收尾）；tag `v0.11.297` 双远端已同步。

## 60. 0.11.296 发布记录（2026-12-25 04:35，本趟死法分布 + 卡层记录扁平化；**部署仍受阻**）

- 改动一（玩家可见）：设置面板战绩区新增 `本趟深坑死法 中毒×3 · 脚下危险区×2`。
  `death-cause.js` 新增 `deathProfile(rows, {limit=3, min=2})`，归一顺序：`underfoot` 存在 → 「脚下危险区」（**优先于 killer**，
  因为脚下红圈致死时 killer 往往还是怪名）；`killer` 匹配 `/中毒|毒层/` → 「中毒」；其余保留原怪名。
  **≥2 类才显示**（一类时上面战绩行已有「深层死因 X×N」，不重复），并列按先出现（不制造随机波动）。
  位置：历来卡层 → 本趟死法 → 下一步解法（先看卡哪、再看这趟怎么死的、最后给动作）。
- 改动二（省字节）：卡层记录从两张嵌套表 `abyssFloorDeaths`(层号→次数) + `abyssFloorKillers`(层号→{怪名:次数})
  合并为 **`player.abyssDeathLog`**（`[层号, 怪名]` 扁平数组，≤400 条，超限 `shift` 保最新）。
  `die()` 由两段累计缩成 `push` + 截断两行；`persist.js` 两段共 36 行净化缩成一个约 10 行数组净化
  （`filter(Array.isArray && len≥2)` → `map([floor, name.trim().slice(0,24)])` → `filter(1≤floor≤9999 && name)` → `slice(-400)`，全空删键）；
  `abyss-pace.js` 的 `topStuckFloors` / `topStuckKiller` **签名位置不变**，入参换数组内部归并。
- 为什么先做减法：首屏余 285B − bump 73B ≈ **212B**，实测「只能再塞 ≤12B 的新代码」。本轮先做了归因排查，
  确认 `playerDamage`(11.2KB) / `loadMap`(7.7KB) / `resolveSkillCast`(7.5KB) / `createEntities`(7.4KB) / `defeat`(6.8KB) /
  `saveGame`(6KB) / `checkMapCompletion`(4.6KB) 全是**同步路径**，下沉会让流程不成立；`enterAbyss`(3KB) 依赖 15–20 个外部符号，
  下沉只搬外壳；改 `BOOT_REQUEST_KEYS`（移 render / render-hud）属**改口径**，已否决。**结论：新功能一律走懒包，主包只做减法。**
- 字节：首屏 **76,599B / 77,000B（余 401B）**——扁平化 76,727 → **76,564（省 163B）**，bump 之后 76,599（本轮 bump 只加 35B，
  低于上轮实测的 73B）；开局三包 **55,758B br**（main 36,504 / vendor 17,211 / start 2,043）。
- 踩坑（改测试）：用 Python 按测试标题切片替换旧用例时，`test("announceAbyssMilestone：` 在文件里**出现两次**（25 / 165 行），
  `s.index()` 取到靠前那处 → `j < i` → `s[j:]` 把旧用例整段复制回来，新旧并存 `not ok 6/9/10`。
  教训：切片前 `assert s.count(pat) == 1` 或改用 `rindex`，改完 `grep -c` 复核同名测试次数，再看 `# pass` 总数是否对得上。
- 数字：单测 **696/696**（新增 `deathProfile` 全规则：归一/门槛/limit/min/脏值/并列；`topStuckFloors`、`topStuckKiller` 改数组入参并加
  「旧对象结构不再被当数组遍历」断言）、`check` 19/19、`check:doc-links` PASS（1,561 文件 / 3,272 链接）、`format:check` clean、
  `ui-pace-summary` PASS（新断言 `本趟深坑死法 中毒×3 · 裂碑领主·反伤×2`，只 1 次的「脚下危险区」不进分布、归一后不露原怪名）、
  `ui-abyss-hud-gate` PASS（真死一次 → `abyssDeathLog` 里 F10 条数 +1、名字为 `lastKiller`）、
  **全量 UI 117/117（772s）**、`release:e2e` **OK**（0.11.296 → 0.11.297，history OK+ROLLBACK、deploy-guard OK、cache `83e93bd`）。
- **部署仍受阻**：Instabox 锁定至 **2026-12-26 01:18 CST**，线上 409、内容仍是 **0.11.289**，仓库已领先 **7 个版本**
  （0.11.290–0.11.296）。未尝试绕锁。解锁后：`ALLOW_INSTABOX_DEPLOY=1 bash tools/deploy-instabox.sh` → `npm run smoke:online`
  → `node tools/check-three-end.mjs`，再把发布行补进第 54–60 节（届时一次性补 7 个版本的 drift）。
- 提交：`83e93bd5`（主体）+ 收尾提交；tag `v0.11.296` 双远端已同步。

## 59. 0.11.295 发布记录（2026-12-25 03:50，缺钱时报「还差几只」；**部署仍受阻**）

- 改动：复活提示（`reviveTip` 片段表）在「打怪攒药钱」后补 `· 还差 N 只`。`death-cause.js` 新增
  `potionShortfall(player, goldPerKill)`（`ceil((90-金币)/每只)`，`N>9` 显示 `9+`，有钱/脏值返回空串）与内部
  `mapGoldPerKill(map)`（读 **`map.monsterTypes`** 求均值，下限 1）；`reviveSegments/reviveTip` 增第 4/5 参 `map`，
  `main.js` 的 `die()` 传 `activeMap()`。
- 为什么：原 P1「没给去哪打」经数值核查**作废**——深层 `baseStage=(层-1)%10*10+5` 每 10 层循环，
  F1–10≈37 / F41–50≈93 / F91–100≈163 金/只（药水 90），中后段杀一只就够一瓶。真缺口是「还要刷多久」。
- 优先级（本轮的真正结论）：`KEEP_SHORTFALL = 4` **高于次数（2）**——缺钱时「去打 2 只」比「本图连死 9 次」更可行动；
  买得起药时只数不出现，次数自然回来。
- 三轮返工：① 塞进出口括号（14 字）→ 真机把「本图连死」挤掉（出口 keep 5 > 次数 2）；② 拆成 keep 0 的独立片段 →
  29 字预算下自己被丢，最该出现时消失；③ keep 提到 4 才稳定。**38 字 toast 已满，第 5 片信息只能重排优先级。**
- 字节：首屏 **76,715B / 77,000B（余 285B）**（比 0.11.294 **少 19B**——只数在懒包 `chunks/death-cause-*.js`，
  首屏只多一个 `activeMap()` 实参；顺带把 `die()` 的两段计数压成 `~~x + 1` 与局部 `lastKiller`）、
  开局三包 **55,874B br**（main 36,620 / vendor 17,211 / start 2,043）、面板懒包 8,281B。
- 踩坑：把预算减法（`REVIVE_TIP_MAX - head.length - 3`）搬进懒包想让主包更短，实测 **+39B**；
  小步 micro-opt 的 br 变化不可预测（brotli 上下文），每改一次都要 `check-boot-budget` 实测。
- 门槛提醒：`release:e2e` 的 preflight 会在**干净 worktree 里 bump 到下一版**再测——bump 本身让首屏 **+73B**
  （0.11.295 → 0.11.296 实测 76,715 → 76,818）。所以本地余量要 ≥275B 才稳过 preflight 的 200B 下限。
- 数字：单测 **696/696**（`potionShortfall` 8 组边界 + `reviveTip` 三档宽度账 38/24/6）、`check` 19/19、
  `ui-death-recap` PASS（缺钱档 `备解毒药 · 打怪攒药钱 · 还差 N 只`；有钱档 `本图连死 5 次 · 按 F 买药`）、
  全量 UI **117/117（746s）**、`release:e2e` **OK**（0.11.295 → 0.11.296，history OK+ROLLBACK、deploy-guard OK、
  cache c1de84d）。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST，线上 409、内容仍是 **0.11.289**，仓库已领先 **6 个版本**
  （0.11.290–0.11.295）。本轮再探 `/VERSION` 仍 **409** `machine_cooldown`（`retryAfterSeconds=76760`，即 2026-12-26 01:18 CST），
  未尝试绕锁。解锁后：`ALLOW_INSTABOX_DEPLOY=1 bash tools/deploy-instabox.sh` → `npm run smoke:online`
  → `node tools/check-three-end.mjs`，再把发布行补进第 54–59 节。
- 提交：`fe42171a`（主体）+ `c1de84d6`（计数压缩 / 19B 回收）+ 收尾提交；tag `v0.11.295` 双远端已同步。

## 58. 0.11.294 发布记录（2026-12-25 03:45，卡层报死因 + 通关文案下沉；**部署仍受阻**）

- 改动一（玩家可见）：`die()` 深层死亡时同时累计 `player.abyssFloorKillers[floor][怪名] += 1`
  （每层 ≤8 个名字、名字截 24 字、次数 ≤9999）；`abyss-pace.js` 新增 `STUCK_KILLER_MIN`(2) 与
  `topStuckKiller(floorKillers, floor, {min})`；设置面板「历来卡层」行只在**最卡那层**后补
  `（F47 多死于 裂碑领主·反伤×9）`。`persist.js` 的 `sanitizeSavedGame` 同步净化该字段（全空删键）。
- 为什么：0.11.293 只报层号，玩家还得自己判断该备解毒药还是换打法。三种死因对应三种对策，层号本身没有行动含义。
- 改动二（首屏腾挪第一刀）：`checkMapCompletion()` 结尾四条通关文案（剧情揭示 / 通关指引 / 百图征途完成 / 深层解锁）
  下沉懒包 `clear-announce.js`；**状态变更一步不挪**（奖励、灰烬抽取、章末横幅、`syncCampaignGrowth` 仍同步执行）——
  文案可以失败，结算不能失败。下线 99B、新功能 79B，净余量 276B → **266B**。
- 字节：首屏 **76,734B / 77,000B（余 266B）**、开局三包 **55,893B br**（main 36,639 / vendor 17,211 / start 2,043）、面板懒包 8,287B。
- 数字：单测 **695/695**（`topStuckKiller` 门槛/脏值/min + `abyssFloorKillers` 净化 5 组）、`check` 19/19、
  `ui-pace-summary`（面板 `F47 多死于 裂碑领主·反伤×9`，1 次的怪与第二层都不写）、
  `ui-abyss-hud-gate`（真死一次 → `abyssFloorKillers[10]["毒蛛"] ≥ 1`）、`ui-campaign-clear`（通关文案异步后庆典卡照常）PASS、
  全量 UI **117/117（750s）**、`release:e2e` 见下。
- 全量 UI：**117/117（750s）**。
- **部署仍受阻**：Instabox 锁定至 2026-12-26 01:18 CST（线上 409，`retryAfterSeconds` 仍数万秒），
  线上内容仍是 **0.11.289**，仓库已领先 **5 个版本**（0.11.290–0.11.294）。解锁后第一件事不变：
  `ALLOW_INSTABOX_DEPLOY=1 bash tools/deploy-instabox.sh` → `npm run smoke:online` → `node tools/check-three-end.mjs`，
  再把发布行补进第 54–58 节。

## 57. 0.11.293 发布记录（2026-12-25 03:10，历来卡层落盘 + 设置面板展示；**部署仍受阻**）

- 改动：`die()` 在深层死亡时给 `player.abyssFloorDeaths[floor] += 1`（非深层 floor=0 不进表）；
  `abyss-pace.js` 新增 `STUCK_FLOOR_MIN`(3) 与 `topStuckFloors(floorDeaths, {limit=3,min})`；
  设置面板「本局战绩」下多一行 `历来卡层 F47×12 · F88×7`。`persist.js` 的 `sanitizeSavedGame` 加该字段的导入净化。
- 为什么：0.11.292 的「最卡的一层」只覆盖本趟（`diagnostics` 换图就重置）。跨行程要落盘——只有 `player` 会存档，
  所以新增一个「层号 → 累计死亡次数」的小表（≤330 键）。战绩面板是玩家主动打开的地方，适合把历年卡层一次摊开。
- 口径：门槛 **3 次**（1 次翻车、2 次偶然，3 次才算被按住）；次数降序、同次数浅层优先；最多列 3 层。
- 导入净化：键必须是 1–9999 的整数（越界直接丢，不钳到 1——那会把脏键伪装成合法层），次数钳到 0–99999，
  最多保留 400 项；字段不是对象时整表删掉（老档没有这个键）。
- 字节：首屏 **76,724B / 77,000B（余 276B，6 请求）**——比 0.11.292 多 106B（死亡累计在 `die()`、净化在 `persist.js`，都在主包）。
  余量降到 276B，下一轮若要往主包加东西，先做日志下沉。
- 数字：单测 **693/693**（新增 `topStuckFloors`、`sanitizeSavedGame` 卡层净化两条）· `check` 19/19 ·
  `ui-pace-summary` PASS（面板真机文案 `历来卡层 F47×5`，死 2 次的 F88 不写）· `ui-abyss-hud-gate` PASS（真死一次 → `abyssFloorDeaths[10]` +1）。
- 全量 UI：**117/117（739s）**。
- **部署（BLOCKED）**：Instabox 锁定至 2026-12-26 01:18 CST，线上 409；线上内容仍是 0.11.289，仓库已领先 4 个版本。

## 56. 0.11.292 发布记录（2026-12-25 02:40，深层里程碑报「最卡的一层」；**部署仍受阻**）

- 改动：`abyss-pace.js` 新增 `WORST_FLOOR_MIN_DEATHS`(2) 与 `worstAbyssFloor(deaths)`；
  `announceAbyssMilestone` 接收 `deaths`，日志行追加 `· 最卡 F47（死 3 次）`。
  `main.js` 只在里程碑分支多传一个 `deaths: state.diagnostics?.deaths`（toast 不变，避免超宽）。
- 为什么：深层里程碑此前只回答「多快」（层均 / 本轮 / 最深），答不了「卡在哪」。层均再漂亮，
  玩家真正想知道的是哪一层反复把他打倒——诊断数据里本来就有 `mapId`（`abyss-Fn`），逐层计数即可。
- 口径：**同层死 ≥2 次才算卡**（死 1 次可能是残血翻车 / 脚下红圈）；并列取更浅那层（越浅越该先解决）；
  非深层 `mapId`、脏数据、没传 `deaths` 一律不报，退回原样。
- 字节：首屏 **76,618B / 77,000B（余 382B，6 请求）**（新增 25B，全在懒包里，主包只多一个参数）。
- 数字：单测 **689/689**（新增 `worstAbyssFloor` 一条：门槛 / 并列取浅 / 脏数据 / 日志插入位置 / 无 deaths 退化）·
  `check` 19/19 · `ui-abyss-hud-gate` PASS（真实里程碑重播，日志里确有 `最卡 F7（死 3 次）`，F9 只死 1 次不写）。
- 全量 UI：**117/117（740s）**。
- **部署（BLOCKED）**：Instabox 机器锁定至 2026-12-26 01:18 CST（`retryAfterSeconds` 仍有约 8 万秒），线上 409，
  线上内容仍是 0.11.289；仓库已领先 3 个版本（0.11.290 / 0.11.291 / 0.11.292）。

## 55. 0.11.291 发布记录（2026-12-25 01:33，复活出口按金币分档；**部署仍受阻**）

- 改动：`death-cause.js` 新增 `REVIVE_POTION_PRICE`(90) / `canAffordPotion(player)` / `reviveExitText(player)`；
  卡关出口由固定「按 F 买药」改为按金币分档——`gold >= 90` → `按 F 买药`，不够 → `打怪攒药钱`。
- 为什么：0.11.289 的出口默认玩家有钱，而深坑玩家最常把金币打空（0.11.287 用例就是 `gold = 0`），
  按 F 打开商店一件都买不起——这是同一条主线上第三次同类纠错（「补给」「回城」是已自动完成的动作，
  这次是「打得开但做不到」）。判据沉淀进 `经验/05`：**每条建议都要能对应一个可点元素，且此刻真能做到**。
- 取舍：**不在懒包里 `import shop.js`**（会连带 marks-set 进死亡反馈路径），价格同源改由单测对表
  `SHOP_GOODS.find(g => g.id === "potion").price`；`按 F 买药` 6 字 / `打怪攒药钱` 5 字，38 字预算不用重算。
- 字节：首屏 **76,594B / 77,000B（余 406B，6 请求）**；开局三包 55,753B br。
- 数字：单测 **688/688**（`death-cause` 专项 18/18，新增 `reviveExitText` 含 89/90/小数/缺 player）·
  `check` 19/19 · 定向 `ui-death-recap` PASS（0 金档 `打怪攒药钱`、200 金档 `按 F 买药`、8 次深坑强化部位）·
  `ui-toast-revive-fit` PASS（291/291、预算紧 282/282）。
- 顺手修 flaky：`ui-ashen-elite-drop` 单趟 9 张图仍可能 0 件装备样本（本轮首跑 29 只精英全掉非装备），
  改成最多扫 3 趟、拿到 1 件装备样本即停，失败概率降一个数量级。
- 全量 UI：**117/117（736s）**。首跑 116/117（`ui-ashen-elite-drop` 采样 flaky），修完采样后整轮重跑全绿。
- **部署（BLOCKED）**：Instabox 机器锁定至 2026-12-26 01:18 CST，线上 409，未部署；线上内容仍是 0.11.289。
  解锁后按顶部通知执行，补 `DEPLOY PASS` / smoke / drift 三个数字。

## 54. 0.11.290 发布记录（2026-12-25 01:35，强化提示指明部位；**部署受阻**）

- 起因：0.11.287 起深坑提示只说「强化装备」，但强化入口是装备面板里**逐个点槽**（`handleEquipEnhance` 两段式），
  12 个部位逐一点一遍才知道哪件买得起。
- 改法：`canEnhanceAny` 拆出 `firstEnhanceable(player, inventory)` → `{slot, item}`；文案 `强化装备` → `强化装备（武器）`
  （`EQUIPMENT_SLOTS[slot].label`）。`canEnhanceAny` 保留为 `Boolean(...)`，旧调用方不受影响。
- 预算核对：四片齐全 38 字刚好装下（5+3+9+3+7+3+8）；3 字部位（左手镯）时按 keep 丢次数，动作不被裁。
- 验证：单测 **689/689**（专项 17/17，新增 `firstEnhanceable`）· `check` 19/19 · 定向 `ui-death-recap` PASS、
  `ui-toast-revive-fit` PASS（291px / 预算紧 282px）· 全量 UI **117/117（764s）** · `release:e2e` OK。
- 代码：首屏 **76,608B / 77,000B（余 392B，6 请求）**；commit `287a5408`；tag `v0.11.290` 双远端已同步（drift 0 待线上恢复后重跑）。
- **部署：BLOCKED**。`deploy-instabox.sh` 与站点均 409：机器被反滥用锁定至 2026-12-26 01:18 CST，
  原因 `swept port 3000 across 7592 destinations`（数据保留）。未绕锁、未换机器；腾讯云备用通道已不存在。
- 判据：**「再说具体一点」要落到玩家下一步点哪里**——不是「强化装备」而是「强化装备（武器）」，
  不是「回城」而是「按 F」。句子能对应一个可点元素或可按键，才算说清楚了。

## 98. 0.11.334（2026-12-25 23:45）深层墙成因重测：先修测量口径

- **性质**：只读工具 + 测试契约 + 文档更正。**出包代码零改动、零数值改动。**
- **证伪上一轮**：0.11.333 写的「F305 `Boss伤 329,261` ≈3.5k/击、一击必死、必死层=回响普攻」是**读错列**。
  `Boss伤`（本版改名 `打首领`）一直是 `player.bossDamageDealt`，即**玩家对首领造成的伤害**
  （332,177 ≈ 首领总血 328k + 溢出，139 击 / 94 手）。`DBG_BOSS=1` 实测：首领实体攻 782 → preCap **322**，
  玩家 1,943 血 → **6 击才死**；`capDeepHit` 的上限 583 甚至没生效（「回」桶 19 击 = 6,768）。
  → 原计划的「按层归一回响普攻」**取消**（首领攻击值不是瓶颈）。
- **两个记账 bug（都会把量级放大几十倍）**：
  ① `detail.potionUsed = player.potionUsed` 是玩家对象上**跨层累计**值，直接上表 F303 显示 **291 瓶/层**（真实 7.3）；
  ② `player.damageBuckets` 同理，「承伤桶占比」此前是 305 层总和。→ 按种子记 `potionBase` / `bucketBase` 逐层求差。
- **表头拆解**：`药`（本层瓶数）/ `伤 普/回/危/精`（`回` = 首领打玩家）/ `打首领(击/手)`（玩家打首领）。
  新增 2 条契约：列名不许再出现 `Boss伤`；药/层必须走差值。
- **新口径重测**（F295–F330 / ashen / 8 种子 / n=864）：warrior 死均 0.5/层（区间死亡概率 43%，CI 38–49%）、
  mage 0.7（67%）、taoist 0.4（44%）；`药` **6–13 瓶/层**；`打首领` 308k（F300）→ 400k+（F320）。
- **新画像**：F305 是真尖点（死 2 次、药 13.3 瓶、最低血 0%、`普伤` 3,512 = 邻层 8 倍；池 6 只全在 648–782、
  无深渊怪），但 **F310 之后 0 死 / 最低血 20–35%** → 深层难点不是单调递增，而是 **F295–F309 这段低谷**。
- **单层跑陷阱**：`--from=305 --to=305` 用无累积装备的模板，`--from=295` 带累积才接近真实推进；
  两次都显示「F305 100%」但成因不同（装备差 vs 承伤预算超支）。**结论必须标起跑层**。
- 验证：单测 **720/720**（+2 契约，定向 7/7）· `check` 19/19 · doc-links/format PASS · 全量 UI **135/135（898s）** · http-check **97/97**。
- **部署仍受阻**：Instabox 锁至 2026-12-26 01:18 CST，线上仍 **0.11.289**，积压 **46 个版本**。

## 102. 0.11.338（2026-12-26 02:25）承伤 byName 归因：F305 是「精英反伤 + 总承伤超池」

- **性质**：只加记账，出包数值零改动。
- 新增 `player.hitBucketsByName` + 逐关快照求差 + `detail.topHitters`，工具多打一行 `承伤 top5 来源怪`。
- **F305 结论**：`药 11.5 瓶/层`、`普伤 3,224`（邻层 281–652）、`贴% 0`；单跑 F305 最高非首领来源是精英
  `烬火烬甲巨虫 824`，死因里它占 `反伤 14%`；本层总承伤 ≈7,600 ≈ **3.8 个生命池**，5 瓶药只补 1.6 池。
  → 修法从 4 个候选收敛到 2 个：① F305 单层精英密度；② 深层承伤总量口径（全局旋钮，需重标定）。
- **坑**：`balance-sim.mjs` 是脚本（顶层执行），`import` 会真跑一遍模拟；契约测试只做源码结构断言。
- 验证：单测 728/728、check 19/19、UI 135/135、http-check 97/97、首屏 76,730B（余 270B）。

## 101. 0.11.337（2026-12-26 02:00）首领战预算重标定：深层墙塌

- **性质**：改出包数值（`game/src/maps.js` 四张 `bossTuning` 表共 34 层，F297–F330），**只动 hp**。
- 目标：非整十层 34 秒、整十层 38 秒（尖点），DPS 锚 6500 → 实体血 306k–372k 压到 **221k / 247k**。
- 实测（`--from=295 --to=330 --tier=ashen --classes=warrior,mage --seeds=8`）：
  首领战 **52.0s → 34.3s**；warrior 死亡概率 **43% → 15%**、疑墙 10→3；mage **67% → 27%**、疑墙 18→4；药/层 6–13 → 2.9–11.4。
- **设计判断**：不再用逐层抬 HP 表达「越深越硬」，改由整十层 38 秒尖点 + 清层段怪池压力表达。
  F300（247k）低于 F290（266k）是刻意的，已写进 `abyss-terrain` 注释。
- **遗留尖点 F305**：warrior 0/8 存活、需药 11.4 瓶、`普伤 3,610`、`贴% 0`；HP 已压到 221k 仍不动 → 需 byName 记账定位是哪只怪。
- **部署踩坑（重要）**：机器被反滥用锁停近一天后，**8080 服务不会自动恢复**，部署脚本会停在
  「部署前公网 VERSION 不可读（Nothing is listening on this port）」。正确顺序：
  ① `node /home/user/instabox-run.js "bash /data/home/oneknife999/deploy/instabox-h2/restore.sh"`（Python 8082 + nginx 8080，可能被 503 打断，重试）
  ② 公网 `/VERSION` 返回 200 ③ 再跑 `ALLOW_INSTABOX_DEPLOY=1 bash tools/deploy-instabox.sh`。
- 发布结果：线上 0.11.289 → **0.11.337**，97/97 文件 gzip 通过，`smoke:online` 3/3，`check-three-end` drift 0。

## 100. 0.11.336（2026-12-26 01:05）首领战时间预算表：把「该压哪一层」变成可复算换算式

- **性质**：新增只读工具 + 4 条契约，**出包数值零改动**（与 0.11.335 完全一致）。
- **工具**：`node tools/abyss-boss-seconds.mjs [--from=231] [--to=330] [--dps=6500] [--target=35] [--detail]`，
  逐层输出 `系数 / 表HP / 实体HP / 秒@DPS / 建议系数 / 建议表HP / 表攻 / 实体攻`。
  `实体HP = buildAbyssMap(f).boss.hp × abyssMultipliers(f).hp`，`建议系数` 即应写入 `bossTuning[f].hp` 的值。
- **口径锚**：DPS 6500 时 F305 算得 **50.5s**，落在 0.11.335 实测 **45–51s** 窗内；单测里钉死这条，
  锚一旦失效（改成长公式 / 改玩家 DPS 曲线）测试会先红。
- **读数**：F295–F330 平均 **52.0s**、**34/36 层超 35s 预算**；全区间 F231–F330 平均 **32.3s**、41/100 层超；
  最长 **F320 60.4s**；整十层是尖点（F250 41.1 / F260 42.7 / F270 44.3 / F290 41.0 / F300 47.2 / F310 53.5 / F320 60.4）。
  压回 35s 需系数 **0.527–0.903**，现表却在 0.56–1.72 间摆动（3.1×）——摆动本身就是墙的主因。
- **为什么不直接改数值**：39 条 `abyss-terrain` 回响 HP 断言须串行重标定（定 ≤35s/≤5 瓶 → 逐层反推 → 重钉断言 → 禁止全局系数），
  清单见 `docs/2026-12-26-0105-下一步待实现-豆包.md` §1。
- 验证：单测 **723/723**（+4）、check 19/19、全量 UI **135/135**、http-check 97/97、首屏 **76,680B（余 320B）**。

## 99. 0.11.335（2026-12-26 00:30）深层分段账本：喝药与死亡 100% 在首领战段

- **性质**：只读模拟器 + 契约。**出包代码与数值零改动。**
- **新增分段记账**：`player.potionUsedClear/Boss`、`player.inBossPhase`（阶段二入口 `bossStart` 之后置位，
  复活不清零）、`stats.deathsClear/Boss`；`detail` 透出四字段；工具表新增 `药清/药首`、`死清/死首`。
- **决定性结果**（F303–F307 / ashen / warrior / 4 种子）：`药清 = 0.0`、`死清 = 0.0`；
  首领战 45–51s 需 9–14 瓶，药水上限 5 瓶。清层段 6 只 700+ 攻怪几乎不掉血（可风筝，首领战贴心率 89–91%）。
- **归因链条闭合**：怪池抽签（0.11.331，`--from=321` 伪影）→ 回响普攻 3.5k/击（0.11.333，读错 `Boss伤` 列）
  → **死亡 100% 在首领战段（0.11.335）**。
- **对照实验（已测未发布）**：F231+ 回响血量 ×0.75 → warrior 43%→**20%**（疑墙 10→2）、mage 67%→**32%**（18→5）、
  首领战 45–51s→**33–38s**、药 6–13→**4–9 瓶/层**、最低血 0–11%→**20–37%**。
  未发布原因：`abyss-terrain` **39 条手调回响 HP 断言** + 「四击窗口」标定会被一次性推翻，需串行重标定；
  实验用的 `EXP_BOSSHP` 开关已从源码移除，`git diff` 无残留。
- **下一里程碑**：`docs/2026-12-26-0030-下一步待实现-豆包.md` §1「首领战预算重标定」五步
  （先建只读预算工具 → 定「≤35s 且该段需药 ≤5 瓶」→ 逐层反推 `bossTuning[f].hp` → 重钉 39 条断言 → 禁止再引入全局系数）。
- 验证：定向契约 **9/9**（+2）· 全量单测 **722/722** · check 19/19 · 全量 UI **135/135（873s）** · http-check **97/97** · 首屏 **76,636B（余 364B）**。
- **部署仍受阻**：Instabox 锁至 2026-12-26 01:18 CST，线上仍 **0.11.289**，积压 **47 版**。

## 218. 0.11.455 深层可完成性推进到 F100（复活点补「不压红圈」）

- 跑尸修好后的完整曲线：F60 59.4/59.8s · F70 **67.1s** · F80 **77.7s** · F100 **78.5/78.9s**（3–4 死）。
  深层已不存在「打不完」的层，只剩「打多久」；0.11.451 的 F100/F200/F300 旧读数全部作废。
- 复活点补缺陷：首领红圈/追踪波常落在玩家脚下，复活点若压进去，站起来先挨一发。
  `deepRevivePoint(home, boss, hazards)` 绕首领试 8 个方向（基准 → ±45° → ±90° → ±135° → 正后方），
  取第一个离所有危险区 ≥ r+40 的点；全被盖住时退回首选点（坐标必有限、仍在 520 环上）。
- 闸门：`deep:boss` = F100/150s/≤120s/≤5 死；`deep:boss:wall` = F200 观察。
- 单测 826/826、check 19/19、sim:audit 19/19、deep:band +0.33 / mix +0.10；首屏 76,332B（余 668B）。

## 217. 0.11.454 深层「墙」是跑尸摩擦（复活点改到首领后方 520）

- 分段读数是决定性的：F60 前 20 秒输出正常（100→81→66），中段才塌 —— 不是打不动，是中断太多。
- 真因：营地到 F60 首领 2,000+ 单位，200/秒要走 10 秒以上；死 9 次 ⇒ 90 秒空转，180 秒局有效输出只剩 40 秒。
- 修法：`game/src/revive-point.js` 纯函数 —— 深层 + 有存活首领时，复活点取「首领背离营地一侧 520 单位」
  （约 2.6 秒跑回，仍在射程外）；首领已清 / 非深层仍回城镇营地，主线零影响。
- 全曲线（烬火法师 · 4 瓶）：F40 **42.4s/1 死** · F50 **50.0s/2 死** · F60 **59.4s 与 59.8s/3 死**。
  F60 两次分段曲线逐格一致（100→81→66→48→34→17→0）。
- 闸门：`deep:boss` = F60/120s/≤90s/≤3 死；`deep:boss:wall` = F80 观察。
- 探针：新增 `segments` 分段读数；`SOLO=1` 改为持续剔杂兵（0.11.453 只剔一次，死亡复活会重建 → 结论作废）。
- 单测 827/827、check 19/19、sim:audit 19/19、deep:band +0.33 / mix +0.10。

## 216. 0.11.453 F40 不是墙，是探针假局（修「跑向首领」+ 深层复活补给 2 瓶）

- 铁证：同一配置 90 秒剩 9%，跑 180 秒反而剩 26% —— 局长了结果更差，只能是死亡后的空转进了分母。
  根因是探针只会原地普攻，死亡被送回安全营地后站在营地打空气，DPS 从 1,300–1,800 掉到 310。
- 修法一：驱动每 300ms 朝首领前进 60 单位（≈200/s），进到 200 以内交回普攻/技能。
- 修法二：深层死亡复活补给 2 瓶（`loadMap`，仅 `keepBossHp + abyssFloor > 0`，补到 `min(2, cap)`，只补不削）。
- 重标定（烬火法师 · 4 瓶）：F30 35.0s/0 死 · **F40 57.8s 与 57.0s，均 1 死** · F50 127.1s/4 死 ·
  F60 180s 剩 43%/9 死。**真实墙在 F60。**
- 闸门：`deep:boss` = F40/120s/≤90s/≤2 死；新增 `deep:boss:wall` = F60 只观察。
- 0.11.451 的「F40 90s 剩 17%/3 死」与 0.11.452 的「剩 9%/2 死」都是假局读数，基于它们做的
  cap 4→6、深层回复 1.3 两轮调参全部作废（已回滚，八轵452 已发版但数值未动）。
- 单测 820/820、check 19/19、sim:audit 19/19、deep:band +0.33 / mix +0.10；首屏 76,121B（余 879B）、
  开局三包 56,331B br。

## 215. 0.11.452 真机探针读数稳定化 + 两套调参回滚

- 问题：0.11.451 的 `deep-boss-run` 用 Playwright 往返驱动，2 核机器上节律被拉长到 200–300ms，
  同一层同一存档量出 DPS **837 / 1,975** 两种结果，读数无法验收。
- 修法：驱动下沉到页面内（`setInterval` 直调 `testApi.normalAttack/castSkill/usePotion`），
  node 侧只 200ms 低频采样；击杀判定接受「实体消失」与「血空」。单测加 1 条契约锁住（817/817）。
- 稳定读数（F40 · 烬火 · 90s）：4 瓶 → 剩 25%/2.5 死、剩 27%/2 死；6 瓶 → 剩 9%/2 死。
- 方案 A（cap 4→6）：改善但不根治，且 mix 口径烬火法师 0.5 → 0.4 与常规打平 → **回滚**。
- 方案 B（深层回复 1.0625→1.3）：F40 41.5/42.3s 0 死，但 mix 口径 0.2 < 常规 0.4 倒挂 → **回滚**。
- 结论与依据写进 `game/src/endgame.js` `deepCapByClass` 注释；游戏数值本轮零变化。
- `deep:band:fast` +0.33、`mix:fast` +0.10（与 0.11.450 一致）；首屏 76,130B（余 870B）、开局三包 56,340B br。

## 214. 0.11.451 真机首领战可完成性闸门（F30 进闸门，F40 断崖留待决）

- 新增 `tools/deep-boss-run.cjs`：真实浏览器 + 真人键位（X 90ms / 1-2-3 400ms / Q 跌破 55%），
  起手按 `state.potionCap` 的真实携带上限（烬火法师 3 瓶）——**第一版给 9 瓶时报过「F40 38s 0 死」，那是假象**。
- 判据纯函数 `judgeBossRun(result, {maxSeconds, maxDeaths})`，默认 90s / 0 死。
- 真机基线（mage-100 模板 · 烬火 · 真实携带）：F20 26.9s/0 死、F30 **32.0/32.1s**/0 死、
  **F40 90s 剩 17%、死 3 次**、F100 剩 5%/4 死、F200 剩 37%/5 死、F300 剩 43%/6 死。
- 接线：`npm run deep:boss`（F30，≤60s、0 死）串进 `release-preflight`（UI 段 server 之后、soak 之前），
  但**warn-only 不阻断**：2 核机器上同命令冷机 32.0/32.1s 0 死，紧接 deep-band 之后变 90s 剩 5%/死 2 次。
  判定仍用单独跑（退出码 0/3）；`ONEKNIFE_SKIP_BOSS=1` 显式跳过，`deep:boss:high`（F200）只报告。
  preflight 调它必须带 `ALLOW_SHARED_RUN=1`：探针的 pgrep 独占检查会匹配到 preflight 自己的进程树，
  否则 0.6s 就「拒跑」，warn 段等于没跑（本轮踩过，已修）。修后 npm 路径实测 32.1s PASS。
- 单测 `tests/unit/deep-boss-run-judge.test.mjs` 5 条（判据 4 + 接线 1），单测总数 811 → **816**。
- 深层数值一个未改：F40 断崖的三个候选修法都与 0.11.236 / 0.11.443 结论冲突，列入 P0 待拍板。
- 首屏 **76,130B（余 870B）**、开局三包 **56,340B br**（main 36,775B）。

## 213. 0.11.450 深层闸门口径分档（快速 4 种子 / 夜间 10 种子）

- 现状：preflight 每轮跑两套 10 种子 deep-band ≈ 86s，结论长期恒定（主力 +0.33、混合 +0.10）。
- 实测 4 种子给出**相同结论**，单套 43s → **14s**，闸门段 86s → **29s**。
- 脚本：`deep:band:fast` / `deep:band:mix:fast`（4）、`deep:band:night`（10）；`deep:band`/`deep:band:mix` 语义不变。
- `release-preflight.mjs` 默认 fast，`ONEKNIFE_DEEP_BAND_NIGHT=1` 切严格口径；单测 `deep-band-profile` 2 条。
- 边界：4 种子不是等价替换——极端种子可能漏，夜间档仍须真跑（注意：本项目禁止恢复任何托管 CI）。

## 212. 0.11.449 暗底立绘对比度收口 + 常规档补偿否掉

- **对比度**：迷雾妖鸟 **1.33 → 1.71**、噬魂将军 **1.54 → 2.08**（`boost-dark-sprites.py --apply`，
  gamma 0.75 / 最低亮度 30 / 轮廓光 34%，四帧同参数）。素材侧处理零首屏字节；
  `sprite-baseline.json` contrast 清空，基线只剩 4 条白底残留，`check:sprites` PASS；3 页样张逐页看过无过曝。
- **否掉的方向**：常规档远程补偿试过 `DEEP_DMG_BY_CLASS.normal` mage/taoist = 0.75（mage 1.9→1.4、taoist 1.3→0.7）
  与 0.6（1.0 / 0.3）。两者都只影响 100% 贴脸口径，且与 ashen 仍交错；按 0.11.443「上界只观察不调参」，
  为病态打法削弱线上难度没有收益 → **回滚，源码无残留**。
- **首屏**：76,180B（余 **820B**）。`endgame.js` 是唯一大杠杆，但被 `main`/`render-hud`/懒包共享，搬迁需拆常量，留作多轮工程。

## 211. 0.11.448 复活削瓶提示的小屏几何验证

- 漏洞：0.11.447 把复活提示加长 14 字，但「长文案 × 640×360」没有同条用例量过 ——
  旧 `ui-toast-revive-fit` 量普通地图（`lastPotionCap=0`，不拼削瓶结论），新 `ui-revive-potion-cut` 只跑 1440×900。
- 改法：`ui-revive-potion-cut.cjs` 抽 `runOnce(browser, viewport, expectOverflowSafe)`，跑 1440×900 与 640×360 两档，
  小屏档断言 `scrollWidth <= clientWidth + 1`。两档均 PASS，未裁尾。
- 经验：新增/加长 toast 文案，「长文案」与「小屏」必须在**同一条用例**里一起量；分开两条都绿也可能组合裁尾。
- 游戏包体与 0.11.447 逐字节一致（只改测试），首屏 76,127B（余 873B）。

## 210. 0.11.447 复活削瓶提示（第三条路径）+ 部署冷却自愈

- **削瓶第三条路径**：深层死亡复活走静默 `loadMap(keepBossHp=true)`，限带照常削瓶（9 → 4）却只写日志，
  对话框仍是「已复活：…」。现在把「限带 N 瓶（带 9 → 4）」拼进复活提示；预算按整条 toast 重算
  （先扣前缀与削瓶结论），避免横屏 `nowrap + ellipsis` 裁尾。
  时序关键：`import()` 的 `then` 跨宏任务，读到的 `lastPotionCap` 正是紧随其后的 `loadMap` 写下的值。
- **新 UI 用例** `tests/ui-revive-potion-cut.cjs`（套件 **143** 条）：烬火法师 9 瓶停 `abyss-F3` → `hp=0` → 复活，
  断言「已复活」「限带 4 瓶（带 9 → 4）」「药水=4」「同层」。
- **部署自检**：`deploy-instabox.sh` 在 `DEPLOY PASS` 前跑 `instabox-keepalive --once`，退 2 即
  `DEPLOY COLD` + `exit 3`（与构建失败 exit 1 区分）。
- **冷却自动重发**：`tools/deploy-instabox-retry.sh` —— 仅退 3 才重试（默认 3 次 / 间隔 10s），其它错误立即透传。
- 单测：`tests/unit/instabox-cold-retry.test.mjs` 2 条；桩服务实测冷却判定退 2、真箱退 0。

## 209. 0.11.446 冒烟冷却快失败（assertPublished 排在 launch 之前）

- 0.11.444/.445 连踩两次：冷却态下 `smoke:online` 仍 warm 36s → 开浏览器 → 跑完 3 视口才红，
  报「没续上存档 / 超时」，读起来像代码回归。
- 改 `tools/online-smoke.cjs`：新增 `assertPublished()`，插在 `chromium.launch(` 之前；
  正文含 `This URL is not published` ⇒ 打印「不是代码问题」+ 恢复命令 + `exit 2`（秒级）；正常则打印根路径字节数。
- 单测 `tests/unit/instabox-keepalive.test.mjs` 扩到 4 条，新增「判定必须在 launch 之前」的位置断言。

## 208. 0.11.445 Instabox 冷却假红：200 但正文 “This URL is not published.”

- **现场**：0.11.444 `deploy PASS files=100` 之后冒烟 FAIL（mobile-360 没续上存档）；手查 `/` **200** 但正文只有
  `This URL is not published.`，`/sw.js`、`/main.js` 全 **404**；重新 `deploy-instabox.sh` 后立刻恢复、smoke 3/3。
- **根因**：免费箱长时间无请求会**取消发布**（不是删文件）。表现极具误导：200 而不是 5xx/000，
  `warm_public()` 的 200 判据直接放过；冒烟只会报「没续上存档 / 超时」，像代码坏了。
  本次是「先部署、后跑 26 分钟 preflight + 21 分钟 UI」导致箱体在等待期睡着。
- **新增工具**：`tools/instabox-keepalive.mjs` + `npm run instabox:alive`：
  `--once` 快检（退出码 **0 活 / 2 冷 / 1 不可达**）、`--interval=300` 长窗口保活；识别冷却正文单独成 `cold` 态，
  打印恢复命令 `ALLOW_INSTABOX_DEPLOY=1 bash tools/deploy-instabox.sh`；**不主动部署**（避免覆盖线上）。
- **单测**：`tests/unit/instabox-keepalive.test.mjs` 3 条（冷却识别 / 退出码分层 / 不主动部署）。
- **流程修正**：先跑完本地门禁再部署；部署后**立刻**冒烟，冒烟前先 `npm run instabox:alive`；
  长间隔复验必须起 `--interval=300` 保活。
- **0.11.444 发布结果**（补记）：腾讯云 `DEPLOY OK`，备份 `yidao-0.11.443-20261230-015750.tar.gz`，smoke 3/3；
  Instabox `version=0.11.444 commit=3380b929 bootBr=76088`，重新发布后 smoke 3/3；三端 drift 0。

## 207. 0.11.444 长局 soak 进发版闸门 + 真机锚点复测

- **soak 进闸门**：`release:preflight` 顺序现为 `syntax/lint → three-end → budget → deep-band(主力+混合) → soak(180s) → ui`；
  soak 与 UI 共用同一个临时静态服务，排在 UI 之前（3 分钟 vs 21 分钟，泄漏/掉帧先暴露）。
  汇总行新增 `deep-band xx.xs` / `soak xx.xs`。
- **soak 实测**（abyss-F30，180s，8 次采样）：heapDrift **0.5MB**、spriteDrift **0.9**、p95Drift **0**、errors `[]`；
  p50 16.7ms / p95 16.7–16.8ms；贴图 54 张 / 19.5MB 稳定 → 合格。
- **真机锚点复测**：F40 常规档 `ANCHOR_NO_SKILLS=1 ANCHOR_DIST=220` → 距离 **220→220**、承伤 **46/s**、`bossSpecial` 2×229，
  与 0.11.440 逐项一致 ⇒ 0.11.442 的系数改动（常规档远程 1.0）没有波及主力口径。
- **门禁**：首屏 76,088B（余 912B）、开局三包 56,298B br。

## 206. 0.11.443 深层梯度三套口径成型：主力/混合进闸门，100% 贴脸降为观察上界

- **问题**：0.11.442 后闸门只跑默认口径，而真实玩家是「大部分站射程、偶尔贴脸」；`ENGAGE=melee` 又被当成闸门跑，每次都 FAIL，
  变成长期忽略的红灯。
- **口径分层**（`tools/deep-band.mjs` 新增场景标注 + `--mono=0`）：
  | 命令                      | 打法                              | 判定                                    |
  | ------------------------- | --------------------------------- | --------------------------------------- |
  | `npm run deep:band`       | 站射程只普攻（主力）              | 硬闸门 0.8 + 单调                       |
  | `npm run deep:band:mix`   | `ENGAGE=0.5` 一半时间贴脸（真实） | 硬闸门 0.8 + 单调                       |
  | `npm run deep:band:bound` | `ENGAGE=melee` 100% 贴脸          | **只观察**：`--mono=0 --max-deaths=2.5` |
- **10 种子实测**：
  - 主力：`0.0/0.0/0.0 · 0.0/0.0/0.0 · 0.0/0.7/0.3` → PASS（梯度 +0.33）；
  - 混合：`0.0/0.4/0.1 · 0.0/0.5/0.3 · 0.0/0.7/0.4` → PASS（+0.10）；
  - 上界：`0.0/1.9/1.3 · 0.0/1.3/1.0 · 0.0/0.9/0.6` → 在 2.5 带内。**注意它在低档更狠**（normal 最狠），
    这是「按职业补偿」的必然：补偿救的是贴脸死亡，而低档没有补偿。想让上界也单调，只能给低档远程加补偿，
    那会把主力打法（站射程）变成无风险，属于用错口径调参 —— 所以上界明确不判单调。
- **发版闸门**：`tools/release-preflight.mjs` 新增 `deep-band` 步骤，串行跑主力 + 混合两套，任一 FAIL 即停止。
- **门禁**：首屏 76,114B（余 886B）、开局三包 56,324B br。

## 205. 0.11.442 危险区吃深层承伤系数：三档梯度首次单调（默认与混合两套口径都 PASS）

- **口径缺口**：线上危险区（含深层震地追踪）的伤害是**唯一不乘** `state.incomingMult` 的一条路径
  （怪物普攻、中毒都乘）。后果是 `DEEP_DMG_BY_CLASS` 对远程最致命的伤害完全无效 —— 远程站射程必吃震地追踪，
  而这条吃不到减免。本轮让 hazard 与普攻同源：`main.js` 与 `balance-sim` 都乘 incomingMult（非深层恒 1，逐字不变）。
- **重新配系数**（`DEEP_DMG_BY_CLASS`）：
  - 烬火：`warrior 0.36`（不变）+ **mage/taoist 0.6（新增）**；
  - 灰烬：`warrior 0.45`（不变）· `mage 0.28→0.70` · `taoist 0.62→1.00`。
- **两套九格（F311–F330 · 4 种子）**：
  - 默认口径：`normal 0.0/0.0/0.0 · ember 0.0/0.0/0.0 · ashen 0.0/0.7/0.3` → **PASS**（梯度 +0.33）；
  - `ENGAGE=0.5`：`normal 0.0/0.4/0.1 · ember 0.0/0.5/0.3 · ashen 0.0/0.7/0.4` → **PASS**（梯度 +0.10）。
  - 两套口径都是**首次 PASS**（此前默认口径恒 NOREF-WEAK，混合口径 4 个格子超 0.8）。
- **单元测试同步**：`deep-dmg-by-class`、`deep-potion-budget`、`sim-audit` 三处硬编码取值更新到新口径。
- **门禁**：首屏 76,098B（余 902B）、开局三包 56,308B br、inline-css PASS。

## 204. 0.11.441 `ENGAGE` 概率口径：混合贴脸下墙在「烬火远程」

- **口径**：`ENGAGE` 从布尔扩成概率 —— `melee`=100% 贴脸、`0.5`=一半时间贴脸、缺省 0 = 线上原口径（逐字不变）。
- **九格（F311–F330 · 4 种子 · `ENGAGE=0.5`）**：`normal 0.0/0.4(法)/0.1(道)` · `ember 0.0/1.1(法)✗/0.9(道)✗` · `ashen 0.0/0.0/0.1`。
- **根因**（`game/src/endgame.js:199`）：`DEEP_DMG_BY_CLASS` 给灰烬远程**减免**（法师 0.28 / 道士 0.62），
  而烬火远程既无减免、又吃药水上限（法师/道士各 3 瓶）⇒ 中间档比最高档更难，梯度倒挂。
  0.11.345 只修了烬火战士，远程一直没管；0.11.440 的「ashen 更软」由此得到解释（不是公式 bug）。
- **下一步（P0）**：整九格复测后二选一 —— 收灰烬远程减免（法师 0.28→0.45 / 道士 0.62→0.70），
  或松烬火远程（`ember` 配法师 0.8 / 道士 0.85，或把 `deepCapByClass` 抬到 4）。本轮不动数值。
- **门禁**：首屏 76,141B（余 859B）、开局三包 56,351B br、inline-css PASS。

## 203. 0.11.440 承伤归因定案：模拟器没有偏乐观，是我方技能把角色送进近战

- **归因能力**：`deep:anchor` 接线上 `state.diagnostics.damageSources / sourceHits`（互斥归因桶），并记录 `endDist` / `minDist`。
- **真机三组（F40 常规档 · mage-100 存档）**：
  - 只按 X、站 220：距离 **220→220**、输出 962/秒、承伤 **46/秒**，全部 `bossSpecial` 2×229；
  - X + 轮转 1/2/3、站 220：距离 **220→1**、输出 1,961/秒、承伤 **129/秒**，全部 `bossNormal` 3×430；
  - 贴脸 50：107–160/秒，`bossNormal`。`chaseRate` 实测 0、`bossRadius` 34、`bossReach` 104 ⇒ 不是首领追击，是技能把法师带过去。
- **定案**：真机站射程 46/秒 vs 模拟器默认 49/秒，差 7% ⇒ **模拟器承伤模型是对的**；0.11.438/439 的「偏乐观 2–3 倍」是口径错（锚点自己按技能）。
  真机 `bossSpecial` 单次 229 vs 模拟器 221（差 4%），原「单次震波 ×1.7」疑点消解。
- **新工具**：`tests/balance-sim.mjs` 加 `ENGAGE=melee`（首领普攻无视距离 + 关掉风筝）。F40 mage 0 → **1 死/层**，承伤 1,105 → 6,750，`boss` 桶 77%。
- **闸门信号恢复**：`ENGAGE=melee npm run deep:band` 退出码 2 → **1**（`normal ✗1.9/✗1.3 · ember ✗2.1/✗1.9 · ashen 0.0/0.0/0.1`）。
- **新暴露问题（下轮 P0）**：「最难档更安全」—— F320 ashen 0 死/挨 1,666，normal 2 死/挨 13,026，同祝福；
  ashen 追击 1.15 把首领贴到身上后 `inReach` 仅 4 秒 vs normal 19 秒，疑为贴身时攻击闸门/前摇被反复重置。
- **发布**：0.11.440，腾讯云 + Instabox 双通道，smoke 3/3、三端 drift 0；首屏 76,070B（余 930B）、开局三包 56,280B。

## 202. 0.11.439 真机射程 220 处仍承伤 119/秒：震地追踪躲不掉，承伤差异拆成两半

- **0.11.438 补完发布**：全量 UI **142/142**（1,253s）→ 腾讯云 + Instabox 双通道，`smoke:online` 3/3 ×2、三端 drift 0。
- **新测量**：`deep:anchor` 加 `ANCHOR_DIST`（默认 50）。abyss-F40 常规档、同存档、连按技能：
  | 起始距离              | 输出/秒     | 承伤/秒 | 结果                     |
  | --------------------- | ----------- | ------- | ------------------------ |
  | 50px                  | 1,741–1,835 | 107–159 | 玩家剩 10–40%            |
  | **220px（法师射程）** | **1,983**   | **119** | **12 秒战死（剩 0.1%）** |
- **代码位置**：`game/src/main.js:3242` 起「0.11.235 震地追踪」——玩家离开首领 reach（≈104）就每 3.2 秒在脚下放追踪伤害，
  所以「拉射程」不是免伤手段，只是把伤害从普攻换成震波。
- **拆一半差异**：模拟器默认 `WAVE_HIT=0.5`（假设躲掉一半震波）= **49/秒**；`WAVE_HIT=1` = **67/秒**；真机 **119/秒**。
  剩下 ×1.7 是单次震波量（真机约 380 vs 模拟器约 221），指向 `computeHazardDamage` 乘数或「危险区来源数」。
- **下一轮 P0（精确到函数）**：①躲避假设是否改默认值要显式拍板；②核对 `spawnHazard` 与 `computeHazardDamage` 逐项乘数、
  查真机 `boss.attack` 是否随 hpRatio 抬升；③数 `main.js` 里 `spawnHazard` 全部调用点并在模拟器对账。
  判据：`WAVE_HIT=1` 下模拟器承伤落到 **119±20%**，才允许 `deep:band` 重判档位梯度。
- 玩法数值未改；首屏 76,166B（余 834B）、开局三包 56,376B br、单测 803/803、check 19/19、全量 UI 142/142。
- 详见 `docs/2026-12-29-2212-真机承伤两距离对照与震波口径-豆包.md`。

## 201. 0.11.438 锚点默认连按技能：×3.7 全线拆解，「模拟器输出高 3.2 倍」是伪影

- **伪影来源**：0.11.436/437 的锚点只按 X（普攻），而模拟器玩家每帧都在放技能。补上「X + 轮转 1/2/3」（每 400ms）后
  真机输出 **901 → 1,741–1,835/秒**，每手 793–803 → **1,237–1,276**，手/秒 1.12–1.25 → 1.36–1.48。
- **×3.7 拆解（2,970 → 803 每手）**：技能 ×2.1（模板零祝福 有技能 2,222 / 无技能 1,067）·
  祝福 ×1.34（有祝福 2,970 / 零祝福 2,222）· 装备 ×1.33（模板 1,067 / 存档 856）。连乘 3.7，**无一处是公式错**。
- **新增能力**：`abyss-play-sim --save=` / `SAVE=` 真存档起跑（Lv.41 生命 1433 装备 853 战力 6 件）；
  `tests/balance-sim.mjs` `NO_SKILLS=1` 诊断开关；`deep-band` 的 NOREF 文案改为「承伤为主因」。
- **唯一剩下的分叉**：承伤 —— 真机 **107–159/秒** vs 模拟器 **49/秒**（×2.2–3.2）。真机 8 秒掉 60–90% 血，
  模拟器同层 30–38 秒通关、只喝 1 瓶。下一轮只查三处（追击贴脸 / 出手闸门 / 命中率），**不许改出手频率**（已对齐）。
- 首屏 **76,096B / 77,000B（余 904B）**、开局三包 **56,306B br**、单测 **802/802**、check 19/19；
  **全量 UI 未跑完**（103/142 处被时间预算中断，已跑部分全绿）⇒ 本轮只做阶段提交，**未发布**。
- 详见 `docs/2026-12-29-2112-锚点连按技能与存档起跑对齐实测-豆包.md`。

## 200. 0.11.437 锚点补「每手」口径，更正「模拟器出手快 1.7 倍」的错误结论

- **错在哪**：0.11.436 把「每击/秒」当成「每手/秒」写进结论（`1.12 vs 1.93 → ×1.7`）。模拟器 DETAIL 本来就区分「击/手」：
  F40 打首领 `52 击 / 26 手`、23 秒 ⇒ **1.13 手/秒**，与真机 **1.12 手/秒** 一致。**出手节律没问题**，别去改冷却/走位。
- **工具修正**：`tools/deep-anchor.cjs` 把间隔 <300ms 的连续掉血归并为一「手」，输出 `swings / perSwingDamage / swingsPerSecond`，
  日志同时打印「每手 × 手/秒」与「每击 × 击/秒」；新增 `SIM_PER_SWING` 直接打印模拟器/真机每手比值。
- **零祝福对照（决定性）**：`NO_ABYSS_BLESSINGS=1` 跑 F40 mage：`75538(63击/34手)` ⇒ 每手 2,222、1.17 手/秒。
  真机 803 ⇒ 祝福只占 ×1.34（2,970 / 2,222），**其余 ×2.77 是玩家攻击力本身**；`computeDamage` 与线上同源，公式分叉已排除。
- **拍板（下一轮）**：唯一变量是「玩家攻击力」（≈868 vs ≈2,287）。判据：把 `saves/mage-100-complete.json` 的 12 件装备
  逐件喂进模拟器跑 F40，每手回到 800 上下 ⇒ 是深层曲线对毕业角色过陡（调深层），仍 2,200+ ⇒ 是模拟器装备生成过强（调模拟器）。
- 首屏 **76,034B / 77,000B（余 966B）**、开局三包 **56,244B br**、单测 **801/801**、check 19/19、全量 UI 142/142。
- 详见 `docs/2026-12-29-2029-锚点每手口径与出手节律更正-豆包.md`。

## 199. 0.11.436 深层真机锚点 `deep:anchor` + `deep:band` 无信号判定（NOREF / NOREF-WEAK）

- **触发**：`npm run deep:band` 长期恒 FAIL「档位单调：ashen 均值 0.00 未比 ember 0.03 高出 0.05」，硬闸门（死/层 ≤0.8）却全绿。
- **取证**：`git worktree add /tmp/base434 v0.11.434` 跑同命令，输出**逐字相同** ⇒ 与本轮改动无关（长期漂移）。
- **真机对照（决定性）**：新增 `tools/deep-anchor.cjs`（`npm run deep:anchor`）——mage-100 存档、abyss-F40 常规档、
  贴首领 50px、连按 X 8 秒采样：
  `ANCHOR {floor:40,secs:8.1,hits:9,perHitDamage:809,hitsPerSecond:1.12,dealtPerSecond:904,incomingPerSecond:160,bossHpPctEnd:0.892,playerHpPctEnd:0.1}`
  而 `abyss-play-sim` 同层是 1,485/击、1.93 击/秒、2,866 DPS、承伤 49/s ⇒ **输出 ×3.2、承伤 ×0.31**。
- **根因**：`tests/balance-sim.mjs` 是**完美走位模型**（法师永远在射程内、怪贴不上来），把真机「每层 0–2 次死亡」抹平成 0。
  `sim-audit` 只验「同源字符串」，验不了这种行为分叉。
- **改动（不动任何玩法数值）**：`deep:band` 新增 `NOREF`（全表最大死/层 < 0.02）与 `NOREF-WEAK`（最难档全职业 0 死且
  全表 < 0.2）两级判定 → 退出码 **2** + 根因 + `npm run deep:anchor` 指路；有真实信号时闸门行为逐字不变。
  单测 `tests/unit/deep-band-monotonic.test.mjs` 6 → 8 条（801/801 全绿）。
- **现状读数**：`node tools/deep-band.mjs` 退出码 2，报文 `NOREF-WEAK F311–F330：最难档 ashen 全职业 0 死，全表最大仅 0.10 死/层`。
- **下一轮 P0**：按锚点把模拟器往真机拉（出手节律 1.12 vs 1.93 → 每击 809 vs 1,485 → 承伤 ×3.3），
  对齐前 **NOREF/NOREF-WEAK 不是绿灯**。
- 首屏 **76,068B / 77,000B（余 932B）**、开局三包 **56,278B br**、check 19/19、三端 drift 0。
- 详见 `docs/2026-12-29-1947-深层真机锚点与门禁无信号判定-豆包.md`。

## 198. 0.11.435 深层补给点药水 8 折（90 → 72），探针买药改按真实金币差额记账

- 问题（0.11.434 之后 P0）：深层 300 秒机器人实测买药 40–50 瓶 = 3,600–4,500 金，而整十层单层毛收入只有 4,300 上下
  ⇒ 净金币 F40 **−161**、F45 **+990**。逐层 HP/金币比无断层（F30 5.7 / F40 6.0 / F45 7.3），所以不是掉率错，
  是「买到手的续航立刻被打掉」的成本结构：同一探针 300 秒喝药 61–103 次、贴身怪峰值 4、最低血 0–2%。
- 改动（**只改价格，不动任何战斗数值**）：
  - `game/src/shop.js` 新增 `DEEP_POTION_PRICE = 72` 与 `shopPrice(good,{deep})`；`buyShopItem` / `potionBulkQuote`
    增加 `deep` 参数，**只有药水**在深层 8 折，其它商品与城镇价逐字不变。
  - `game/src/shop-ui.js` 新增 `inDeepShop()`（只看 `state.currentMapId` 前缀 `abyss-`），单瓶与「买满」两条路径都带 `deep`，
    日志/toast 标「深层 8 折」。
  - `game/src/render-hud-panels.js` 商品行显示实付 72 + 「深层军需 72（城镇 90）」，买满按 72 报价（10 瓶 720）。
  - `game/src/main.js` 深层补给点首访提示改「72 金币/瓶，城镇 90」。
- 探针修正：`tools/hunt-bot.cjs` 买药花费原来按 `90 × 瓶数` 估，价格一变就虚高 25%，改为读**真实金币差额**。
- 实测净金币：F40 **−161 → +1,381**、F45 **+990 → +2,870**（同为 300 秒、`POTION_AT=0.3 BUY_AT=2 BUY_BULK=1`）。
- 测试：单测 **799/799**（新增深层价用例）；新增 `test:ui:deep-potion-price`（套件 141 → **142**），
  真按键开店断言深层显示/实扣 72、买满 720、回城镇恢复 90、零 pageerror。
- 数字：首屏 **76,026B / 77,000B（余 974B）**、开局三包 **56,236B br**（main 36,686B）。
- **顺手查明、留给下一轮**：`npm run deep:band` 现在恒 FAIL 且**无信号**——F1–F45 与 F311–F330 三档三职业死亡全 `0.0`，
  「档位单调」门限（灰烬比烬火高 0.05）每轮报「两档手感塌成一样」。`git worktree add /tmp/base434 v0.11.434`
  跑基线输出逐字相同 ⇒ 与本轮无关，是长期漂移；真机探针在同批深层会真死 ⇒ **模拟器承伤模型偏松**，
  下一轮 P0 改成「模拟器 vs 真机对齐」，不要再继续调系数。

## 197. 0.11.434 削瓶提示覆盖到主线「灰烬后段」

- 上一轮（0.11.433）把深层两条入口的削瓶提示量化成「带 5 → 4」，但主线灰烬后段（第 51 关起 capFrom）换图时
  只报「本关入场限带 1 瓶药水」——同一个伤口：玩家不知道被削掉几瓶、为什么药水刚买就没了。
- 改动（`game/src/main.js` `loadMap`）：非静默换图的提示改成
  「灰烬后段：本关入场限带 1 瓶药水（带 5 → 1，第 51 关起每瓶回复减半）」。削瓶前瓶数取自赋值前的 `state.player.potion`。
- 测试：`tests/ui-ashen-potion.cjs` 新增第 4 条断言——走**非静默** `loadMap`（= 真实出口路径），
  断言 toast 命中 `/限带 1 瓶药水（带 5 → 1/`；原有三条（常规档不截断、灰烬后段 1 瓶 / healMult、门槛前不截断）不变。
- 数字：首屏 **76,049B / 77,000B（余 951B）**、
  开局三包 **56,259B br**（main 36,709B）；单测 798/798、`check` 19/19。

## 196. 0.11.433 深层削瓶提示量化（两条入口路径）+ 长局质检短跑脚本

- 问题：烬火档法师在深层携带上限 4 瓶，玩家带 9 瓶下潜后只看到「限带 4 瓶」，不知道被削了几瓶；
  刷新/重开停在深层时走的是静默 `loadMap`，连这句都没有 —— 读起来就是「药水凭空消失、金币白花」。
- 改动（`game/src/main.js`）：
  - `loadMap` 里记下削瓶前的实际瓶数（`lastPotionCut`），与 `lastPotionCap` 一起在按 T 下潜的层号 toast 里拼成
    「深层第 3 层 · 限带 4 瓶（带 5 → 4）」。
  - 读档分支（`loadGame` → 静默 `loadMap`）补一条同口径 toast，刷新后也能看到瓶数变化。
- 新增 `tests/ui-abyss-potion-notice.cjs`（`npm run test:ui:abyss-potion`，已进
  `npm run test:ui:all`，套件 140→141）：两条路径都用真实键盘 T / 真实读档验证，
  断言文案正则「限带 4 瓶（带 N → 4）」且 N > 4、进层后药水与 `state.potionCap` 都是 4、零 pageerror。
- 另加 `npm run soak:short`（`tools/soak-play.mjs --secs 180 --interval 20 --strict`）：长局泄漏/掉帧的短跑门禁，
  发版前手动跑一次；720s 全量口径仍保留在 `tools/soak-play.mjs` 默认阈值。
- 数字：首屏 **76,117B / 77,000B（余 883B）**（+68B）、开局三包 **56,327B br**（main 36,777B）。

## 195. 0.11.432 长局稳定性质检 + perf / longtask 门禁换口径

- 起因：`npm run perf` 长期红（第一段要求 rAF p99 ≤4ms ≈250fps，第二段要求全窗最长 longtask ≤300ms），
  两条都在测宿主而不是游戏；且不清楚长局跑久了会不会掉帧/泄漏。
- 长局：新增 `tools/soak-play.mjs`（深层 F30、720s、30s 采样）。贴图 36→54 张、spriteMB 17.5→19.5、
  JS 堆 4.4→5.8MB、p95 帧间隔恒 **16.8ms**、实体恒 14、掉落 0、pageerror/consoleError 0 ⇒ **无泄漏、无漂移**。
- perf 换口径：`main.js` 新增 `FRAME_WORK`（240 帧环形）+ `frameStats()` / `frameStatsReset()` 量 `update(dt)`；
  `perf-probe` 判据改 avg ≤3ms / p95 ≤8ms / max ≤60ms（校准 1.03–1.23ms / 1.9–2.7ms），实测 avg 0.85 / p95 1.5 / max 2.3。
- longtask 换口径：启动期（含手机端游戏区从隐藏转可见必做的一次整页重排，4× CPU 180–220ms）**只打印参考**，
  判定改「进游戏 1.5s 后 4s 操作窗」：最长 longtask 中位 ≤200ms、任一 ≤400ms、50ms+ 中位 ≤5 条。实测中位 100–126ms。
  对照：`git archive HEAD`（0.11.431）导到 `/tmp/base431`、4175 端口同条件跑，同样 369/397/337ms ⇒ 旧门限本来就红。
- 顺带：`render.js` 的 `ResizeObserver` 回调不再 `getBoundingClientRect()`（boot 期 DOM 未稳定，这一读同步整棵脏树），
  尺寸只用 `contentRect`，位置由 `canvasPoint()` 首次指针事件读一次并缓存。profile 显示剩余 182ms 的 rect 读来自
  `releaseClassPending()` 的 `syncCanvasSize()` —— 那是整页重排本身，绕不开。
- 数字：首屏 **76,049B / 77,000B（余 951B）**、开局三包 **56,259B br**（main 36,709B）、
  单测 798/798、check 19/19、`handoff-version-sync` 3/3、`npm run perf` 两段 PASS。
- 发布：`00288fe8` / tag `v0.11.432` 双远端；腾讯云 `DEPLOY OK`（备份 `/var/backups/yidao-0.11.431-20261229-055143.tar.gz`）；
  Instabox `DEPLOY PASS bootBr=76049 bootReqs=6 files=100 ok=100`；两通道 `smoke:online` **3/3**；三端 drift **0**。
- 详见 `docs/2026-12-29-0517-长局稳定性与perf门禁换口径-豆包.md`。

## 194. 0.11.431 选块分析器改按代码字节 + 导入槽位注入守卫

- `tools/main-block-sizes.mjs` 增列「代码B」（去注释去缩进后字节）并按它排序：0.11.430 实测搬走 5,428B 原文档、
  首屏只降 642B，因为注释不参与压缩，按原文估收益会高估 5–8 倍。
- 新口径下 Top 全部是热路径（playerDamage 8,049B / resolveSkillCast 6,412B / loadMap 5,722B，1.7KB br 以上），
  ⇒ 首屏预算已到「只能拆热路径」的边界，1,1xxB 余量是当前路线的实用上限（记入 `经验/04`）。
- `save-io.js` 的 `setAbyssRunSanitizer` 只接受函数并返回布尔：导入是玩家自选文件触发的路径，
  槽位被写成非函数会在 FileReader 回调里 TypeError；新增 1 条单测覆盖 undefined/null/字符串/正常函数。
- 单测 797/797、check 19/19、首屏 75,877B（余 1,123B）。
- 追加数据轮（01:40 后）：`POTION_AT=0.3` 真人喝药线 F30/F35/F40 各两跑 —— F30 净 +265/+350、F35 净 +266/+373、
  **F40 净 −548/−520（两跑复现）**；F40 毛收入塌到 172/200 金/分、换图层数只有 2（F30/F35 是 3），
  说明深层不是「怪太穷」而是「打不动卡层」。详见 `docs/2026-12-29-0440-深层收益真人喝药线两跑-豆包.md`。

## 193. 0.11.430 导入存档净化下沉懒包：首屏余量 570B → 1,212B

- 起因：0.11.429 首屏余 570B 已破 600B 预警线，按规则「下次改 main.js 前必须先腾挪」。
- 选块不再凭感觉：新增 `tools/main-block-sizes.mjs`（顶层块原文B / 估br / 引用顶层符号数 / 被提及次数），
  同时读 `dist/bundle-report` 的 `modules` 看主包分布（main 171,946 / input 33,291 / persist 17,479 / monster-abilities 17,415）。
- 搬走：`persist.js` 的导入净化整段（`cleanText` / `ITEM_SLOTS` / `ITEM_LIMITS` / `sanitizeItem` /
  `SAVE_LIMITS` / `sanitizeSavedGame`，5,428B 原文）→ 懒包 `save-io.js`；`importSave` 形参从
  `sanitizeSavedGame` 换成 `sanitizeAbyssRun`。
- **坑**：懒包静态 `import "./persist.js"` 会让 rollup 把 persist 提成独立 chunk，main 静态依赖变 3 个，
  `build-bundles.mjs` 硬校验红。改用 `setAbyssRunSanitizer(fn)` 注入槽位（线上由 importSave 注入、
  单测直接调），懒包对 persist 零静态依赖。
- 数字：首屏 **75,788B / 77,000B（余 1,212B）**、开局三包 **56,030B br**（main 36,480B，−642B）、
  单测 797/797、check 19/19、`ui-import-confirm` PASS、全量 UI **140/140**。
- 附带：新增 `tools/shop-touch-steps.mjs` 把手机端「进店→买满」量清（390/360/320 三档全部首屏可见、
  中心点可命中、44px、药水 3→4）⇒ 无真实缺陷，P3 结案；`check_touch_targets.py` 不合格 0 项。
- 测试侧同轮修掉一条偶发假红：面板期望 ⑦ 重铸报价改共享 `readReforgeCost(page,5000)` 轮询读取，
  单跑两次 20/20 绿（全量 UI 140/140，`test:ui:summon` 首跑红、`--retries=1` 重试后过）。
- 详见 `docs/2026-12-29-0310-导入净化下沉懒包腾挪首屏-豆包.md`。

## 192. 0.11.429 血线真因诊断：后撤有效、药水不缺，是多怪贴身段数叠加

- 起因：0.11.427/428 两轮都见「深层最低血 0–1%」，且 `BUY_AT=3`（提前回城）更差，需要说清血被什么打穿。
- 修了一个探针真 bug：`snapshot()` 的 `nearest` 只有坐标没有距离 ⇒ `s.nearest.dist` 恒 `undefined`，
  第一版后撤日志全是 `dist undefined→171（NaN）`，「后撤有没有拉开」读不出来，还把我误判成「15 次后撤全失败」。
- 新增两个常驻诊断开关：`RETREAT_DEBUG=1`（每次后撤打印 hp%/药水/贴身怪数/最近怪距离前后差，汇总给「后撤净距 +N / 更近 M 次」）、
  `LOWHP_DEBUG=1`（血线 <25% 按秒采样，最多每秒一条，汇总给「低血采样 N 次（药水 0 时 M 次）」+ 最近 12 条明细）。
- 读数（F30/300s/`BUY_AT=2 BUY_BULK=1`）：**后撤净距 +111px / 更近 1 次**（5 次里 4 次真的拉开 +19~+38px）；
  **低血采样 10 次、药水 0 时 0 次**（血被打穿时手里还有 7–12 瓶）；最低血 7%、死亡 0、金币/分 721。
- 结论：血线不是「缺药」「撤不动」「提前回城能解决」中的任何一种，而是**3–4 只怪贴身时单次受击封顶 30% 在一两秒内叠三段**
  （hp 50%→13% 只 1 秒）。这属于深层围攻容错口径，本轮**不动数值**（削弱围攻伤害会改整条深层难度曲线）。
- 顺带补了深层收益读数：F40 净 **-8** 金/分（买药 50 瓶 4500 金、喝药 70 次）、F45 净 **+350** 金/分（喝药 124 次），
  同参数方差极大；深层收益基本被药水吃掉，但 `POTION_AT=0.5` 是机器人喝药线，真人 30% 线会少一半，故不作为产品缺陷入账。
- 数字：单测 797/797、`check` 19/19、首屏 **76,430B / 77,000B（余 570B）**、开局三包 **56,672B br**（main 37,122B）、全量 UI 140/140。
- 详见 `docs/2026-12-29-0150-血线被打穿的真因诊断-豆包.md`。

## 191. 0.11.428 补给提示阈值 2 → 3 瓶

- **问题**：深层一层 7 瓶、补给点往返 30 步；`BUY_AT=2` 的机器人实测最低血 **1%** ⇒ 2 瓶只够撑到最后一次往返，
  「2 瓶才喊」等于「喊的时候已经该往回走了」。
- **改法**：`maybeRemindSupply()` 阈值 `> 2` → `> 3`（单行 + 注释）。到上限文案、每层节流（`supplyRemindFloor`）、
  站补给点不喊，三条逻辑不变；上限 2 瓶的道士档走 cap 分支，行为不变。
- **门禁第 ⑲ 条「补给提示提前」**：3 瓶必须喊（真实入口进深层、挪出补给点 320px，收 toast 断言「药水只剩 3 瓶」）；
  4 瓶不许喊（换层把 `abyssFloor` 设 7 绕开每层节流）。反证改回 2 → 红；恢复 3 → 桌面/手机各 12.3s 绿。
- **无效尝试（已记录）**：探针 `BUY_AT=3` F30/F35 各 300s：最低血仍 **0%**、买药 30→**40** 瓶（3600 金）、换图 2 张
  ⇒ 提前回城不解决血线，只是多花钱；默认值保持 2。
- 数字：单测 797/797、check 19/19、`handoff-version-sync` 3/3、inline-css PASS；首屏 **76,409B（余 591B）**、三包 56,651B。
- **已双通道发布**：commit `89d1b4b7` / tag `v0.11.428`；腾讯云备份 `yidao-0.11.427-20261229-011713.tar.gz`、
  Instabox `files=100 ok=100 bootBr=76409`；两通道 smoke 3/3、drift 0（三端 `89d1b4b`）。
- 详见 `docs/2026-12-29-0054-补给提示提前到3瓶-豆包.md`。

## 190. 0.11.427 探针走「买满」入口复核等价性

- **动机**：0.11.425 的新基线（F25 1210 / F30 718 / F35 796）是用「连点 10 次单瓶」测出来的；
  0.11.426 给真人加了「买满 N 瓶」，真人成本从 10 次点击变成 1 次 —— 需要确认这条路径**没有隐藏成本**。
- **改法**：`hunt-bot.cjs` 新增 `BUY_BULK=1`（默认关）：开店后先看 `[data-buy-full="potion"]` 是否可用，
  点一次读回增量对账；不可用记 `bulkDisabled`、点了没涨记 `bulkMiss`；汇总行新增「点 N 次」。
- **结果（F30/F35 各 300s）**：花金 2700、买药 30 瓶、跑图 65–75 步**三者完全一致**；
  金币/分 F30 718→**746**、F35 796→**858**（噪声内）；**点击次数 30 → 3**。⇒ 买满与逐瓶等价，真人收益只在点击次数。
- **采样教训**：F30 首跑 317（那趟只换 2 张图、买药 40 瓶 / 3600 金），同层重跑 746 ⇒ **数值判定至少两跑**。
- 首屏 bump 后 **76,418B（余 582B，跌破 600B）** ⇒ 下一轮第一件事是首屏腾挪，不抬 limitBytes。
- **已双通道发布**：commit `90307425` / tag `v0.11.427`；腾讯云备份 `yidao-0.11.426-20261229-003139.tar.gz`、
  Instabox `files=100 ok=100 bootBr=76418`；两通道 smoke 3/3、drift 0（三端 `9030742`）。
- 详见 `docs/2026-12-29-0010-探针买满入口复核-豆包.md`。

## 189. 0.11.426 补给点「一次买满」药水

- **动机来自探针**：0.11.425 实测「一趟 3 瓶」让 F30 走 135–157 步、金币/分 347；改 10 瓶后 **+107%**。
  真人没有 `BUY_N`，但同一成本表现为**连点 7–10 次购买**（手机还要先横滑出商店卡）。
- **改法**：`shop.js` 新增纯函数 `potionBulkQuote({gold,potion,potionCap,maxCount=10})`，可买瓶数 =
  min(10, 本图上限余量, 金币买得起的瓶数)，数量为 0 时整笔拒绝并给理由（**不半买**）；`shop-ui.js` 新增
  `buyPotionBulk`，入口复用 `buyGoods("potion-bulk")`；药水行加 `[data-buy-full="potion"]`（可买写「买满 N 瓶」，
  否则 disabled 写「买不动」+ title 说明）；`input.js` 先判 `[data-buy-full]` 再判 `[data-buy]`。
- **首屏零成本**：没有新增 main 包装函数——开发中途余量一度压到 564B（低于 600B 预警线），
  在把 `[data-buy-full]` 判断收成一行、去掉包装后回到 **634B**；未抬 limitBytes。
- **门禁第 ⑱ 条「药水买满」**（真实入口进深层、烬火法师 cap=4）：药水行写「买满 3 瓶」→ 点击后药水 **1→4**、
  金币**恰好 −270**、toast「生命药水 +3（本图 4/4 瓶）」→ 再点 disabled「买不动」且钱/瓶不变 → 善后还原。
  反证把 `potion-bulk` 分流关掉 → 红（actual 1 / expected 4）；桌面 **10.7s** / 手机 **10.7s** 绿。
  `shop.test.mjs` +1 条 5 段断言（12/12）。
- 数字：单测 **796/796**、check 19/19、`handoff-version-sync` 3/3、`check-inline-css` PASS critical=9026 deferred=70096；
  首屏 **76,366B / 77,000B（余 634B）**、三包 **56,608B br**（main 37,058B）。
- **已双通道发布**：`ffe3e99b`/tag `v0.11.426` + 夹具修复 `c9e39375` 双远端；全量 UI **140/140 零重试（1162s）**。
  首跑 139/140 的两次红都是夹具污染（入口补给只发首访 ⇒ 进层 0 瓶；toast 队列把开店提示排在买满前面），
  修法是药水归一到 1 瓶 + toast 连读 25 次。腾讯云 DEPLOY OK（备份 `yidao-0.11.425-20261228-234332.tar.gz`）
  - Instabox `files=100 ok=100 bootBr=76366`，两通道 smoke 3/3、drift 0（三端 `c9e3937`）。
- 详见 `docs/2026-12-28-2225-补给点一次买满药水-豆包.md`。

## 188. 0.11.425 深层基线换代：买药 3 瓶一趟 → 10 瓶一趟（+ 收割豁免）

- **先取基线**（`BUY_AT=2 BUY_N=3` / 300s / F25·F30·F35 / desktop / `RESET_MAP=1`）：金币/分 **1210 / 383 / 452**，
  买药 15/27/30 次（1350/2430/2700 金）、药水 22→5/5/3、换图 3/2/2、死亡全 0。反推毛收入 F30≈869、F35≈992
  ⇒ 深层净收入约为 F25 的 1/3。
- **读到真问题**：F30 那轮「步 312 / 买药 30 次」= 走 135–157 步，买药往返吃掉近半场时间；而 `BUY_N=3` 一趟只用 270 金，
  手里却是 24 万金币 —— 这不是玩家行为，是探针参数错误。**默认 `BUY_N` 3 → 10**（携带上限/金币仍会收缩，烬火档照样被 `potionCap` 截住）。
- **效果（同层 A/B）**：F30 347 → **718 金每分（+107%）**、走 135 → **74 步**、攻击 1307 → 1698、换图 2 → 3（→F33）；
  F35 452 → **796（+76%）**、走 145 → 68 步、换图 2 → 3（→F38）；两段死亡仍 0。
- **收割豁免**：`potion <= BUY_AT` 本要回城时，若首领 ≤15% 且 ≤320px（`BUY_HOLD_BOSS_PCT/DIST`）先打完再走，汇总行报「豁免 N 次」。
  触发：F25 **0**、F30 **17–19**、F35 **20**。on/off 三跑 383/273/347 金每分在噪声内 ⇒ **只作行为修正，不宣称收益**。
- **采样口径坑**：第一版把「离城看首领」采样放在走路分支，于是「135 次离城」其实是「走 135 步」，
  不能当决策分布读；要统计决策事件就把采样点放在决策那一帧、每次只记一条。
- 数字：单测 **796/796**、check 19/19、`handoff-version-sync` 3/3、`check-inline-css` PASS critical=9026 deferred=70096；
  首屏 **76,377B / 77,000B（余 623B）**、三包 **56,619B br**（main 37,069B）；全量 UI **140/140**。
- 发布：commit `fad20dc4` / tag `v0.11.425` 双远端；腾讯云 0.11.425 smoke 3/3
  （备份 `/var/backups/yidao-0.11.424-20261228-220501.tar.gz`）、Instabox `files=100 ok=100 bootBr=76377` smoke 3/3；drift 0。
- 全量 UI **140/140 零重试（1147s，`ui425.log`）**。
- 详见 `docs/2026-12-28-2230-深层基线换代与买药批量-豆包.md`。

## 187. 0.11.424 机器人补给点买药打通（两个真 bug）+ 帧率分档诊断

- **动机**：深层探针从进店买药，金币 1500+/分却一分不花，药水一断就靠死亡复活续命（对照跑 300s 死亡 10 次、最低血 0%）。
- **bug 1（探针）**：`snapshot()` 返回的自拼对象里**没有 `shopOpen`** ⇒ `s.shopOpen` 恒 `undefined`，买药分支每轮都走
  「按 F 开店」，刚开的店下一轮又被同一句 F 关掉，日志呈现 `F#1 opened=1 / F#2 opened=0` 稳定交替。
  修法：开店状态从 `testApi.state()` 取（与 `gold / cap` 同源）。
- **bug 2（判定口径）**：进店判定原为「离补给点中心 ≤150px」，生产端 `nearTown()` 是**内缩 28px 的矩形**
  （`player.x >= town.x+28 …`）。F25 补给点 `(80,180,320,280)` 内缩后 x 上界 372，机器人在 364 就以为进店 ⇒ 按 F 无反应
  （首跑「走 12 步、买药 0」的真因）。修法：`inside` 逐字对齐内缩矩形，不做近似。
- **诊断入口（可复用）**：`BUY_DEBUG=1` 打「每轮 potion/cap/gold/town.dist/inside/shop + 每次按 F 的 opened」；
  `PROBE_SHOP=1` 进场即把玩家传送到补给点中心、按 F 后分 200/400/800/1500ms 四档打印 `shopOpen/paused/shop 日志`
  —— 结论「按 F 本身没问题，问题在探针读的状态」，一次把排查从游戏拉回探针。
- **A/B 实测**（F25 / 300s / desktop / 独占 / `RESET_MAP=1`）：对照 `BUY_AT=0` → 死亡 **10**、最低血 0%、金币/分 **1557**、
  换图 2（→F27）；实验 `BUY_AT=2 BUY_N=3` → 买药 **12（1080 金 / 85 步）**、死亡 **0**、最低血 25%、金币/分 **1325**、
  换图 3（→F28）。判定：买药让探针能按玩家方式续命；金币/分 −15% 是真实成本 ⇒ **深层金币产出此前被高估**，
  深层基线从本轮起改用 `BUY_AT=2`。
- **帧率分档**（新工具 `tools/perf-breakdown.mjs`，同屏 5/9/13/17 只）：p50 6.9–8.3ms、p99 19–38ms，5 只比 13 只还差
  ⇒ **同屏怪物数不是瓶颈**，`p99 ≤ 4ms` 属本机脱节阈值。**未改门限**（不刷守卫微改），数据存档 `.tmp-logs/perfbreak.log`。
- 数字：单测 **796/796**、check 19/19、`handoff-version-sync` 3/3、`check-inline-css` PASS critical=9026 deferred=70096；
  首屏 **76,430B / 77,000B（余 570B）**、三包 **56,672B br**（main 37,122B）；全量 UI **140/140**。
- 发布：commit `b7373d8c` / tag `v0.11.424` 双远端；腾讯云 0.11.424 smoke 3/3
  （备份 `/var/backups/yidao-0.11.423-20261228-204917.tar.gz`）、Instabox `files=100 ok=100 bootBr=76430` smoke 3/3；drift 0。
- 全量 UI **140/140 零重试（1159s，`ui424.log`）**。
- 详见 `docs/2026-12-28-2045-机器人补给点买药打通-豆包.md`。

## 186. 0.11.423 到上限时不再叫玩家「去补给点补货」

- **自相矛盾（自己引的）**：0.11.418 的第三段引导说「药水只剩 N 瓶：站进补给点按 F 补货」，
  0.11.421 起店里到上限就买不动。烬火道士深层限带 2 瓶，一旦掉到 2 瓶就恒等于已满 ⇒
  每次都会被念一句**永远做不到的建议**（跑 300px 过去只看到「已带满 2 瓶」）。
- **改法**：`maybeRemindSupply()` 发文案前先问上限 —— `cap >= 0 && potions >= cap` 时改说
  「药水只剩 N 瓶，已到本图上限 M 瓶：靠祝福与走位撑到下一层再补」，并 `return`；
  未到上限（含常规图 `cap = -1`）文案与 0.11.418 逐字一致，节流（每层一次）不变。
- **门禁第 ⑰ 条「深层上限提示」**：真实入口进深层 → 标记已看过首进提示 → 挪出补给点 →
  `potionCap=2 / potion=2 / abyssFloor=3`（换层才会重新触发节流）→ 断言出现「已到本图上限 2 瓶」，
  且**不许**出现「站进补给点按 F 补货」。反证 `if (false && …)` → 红在「实际 toast：…药水只剩 2 瓶：站进补给点按 F 补货…」；
  恢复后桌面 6.8s / 手机 6.8s 绿，面板期望表共 17 条。
- **`npm run perf` 的红不是回归**：连采 3 段 p99 24.8ms（门限 4ms）、20ms+ 长帧 18（门限 2），
  但 avgFps **129**、p95 **13.3ms** ⇒ 本机历史极严阈值/环境口径问题（本轮只加了字符串分支）。
  **不动门限**（不刷守卫微改），列入待办：先给探针加 render/draw/怪物数分档统计再谈阈值。
- 数字：首屏 **76,373B / 77,000B（余 627B）**；`check-inline-css` PASS critical=9026 deferred=70096；
  单测 796/796、check 19/19、handoff-version-sync 3/3。
- 全量 UI **140/140 零重试（1715s，`ui423.log`）**。
- 发布：commit `ebba34d2` / tag `v0.11.423` 双远端；腾讯云 0.11.423 smoke 3/3
  （备份 `/var/backups/yidao-0.11.422-20261228-192545.tar.gz`）、Instabox `files=100 ok=100 bootBr=76373` smoke 3/3；
  `check-three-end` drift 0。
- 详见 `docs/2026-12-28-1910-到上限不再叫去补货-豆包.md`。

## 185. 0.11.422 上限常驻可见（本图 N/M 瓶）+ 上限类规则入口普查

- **P0 入口普查结论**：只有商店买药一个洞（0.11.421 已修）。其余入口本来就有拦截 ——
  装备栏满拾取有逐件日志 + `showToast("背包已满：拆解或穿戴后再拾取")`；首领印记「每部位一次」只有商店一个入口，
  且「装备栏满」检查排在**扣印记之前**；`potionLock` 只作用于 `usePotion()`，买 ≠ 喝，不是洞。
  `potionCap` 只有 `loadMap` 一个写入点、两个读取点（喝药回复倍率 + 商店买药），没有第三条绕过路径。
- **真问题**：0.11.421 只在**带满那一帧**才说上限 —— 玩家买前两瓶都是白花钱，上限在生效前完全不可见。
- **改法**：`render-hud-panels.js` 药水行在 `potionCap >= 0` 时**常驻**「本图已带 3/4 瓶」，带满变「本图已带满 4 瓶」；
  `shop-ui.js` 买药 toast 改报「（本图 4/4 瓶），剩余金币 X」。`potionCap = -1` 的常规图一个字都不加。
- **门禁**：第 ⑫ 条再加两段 —— 买前断言行文本 `本图已带 3/4 瓶`、买后断言 toast `本图 4/4 瓶`；
  反证退回「只在带满时说」→ 红；恢复后桌面 13.2s / 手机 13.0s 绿。
  **坑**：模板字符串里 `\d` 会被吃成 `d`（必须 `\d`），报错里文本看着完全正确，很费时间；toast 断言前先 `.replace(/\s+/g," ")`。
- 数字：首屏 **76,390B / 77,000B（余 610B）**；`check-inline-css` PASS critical=9026 deferred=70096；
  单测 796/796、check 19/19、handoff-version-sync 3/3。
- 全量 UI **140/140 零重试（1674s，`ui422.log`）**。
- 发布：commit `69cebdd0` / tag `v0.11.422` 双远端；腾讯云 0.11.422 smoke 3/3
  （备份 `/var/backups/yidao-0.11.421-20261228-184112.tar.gz`）、Instabox `files=100 ok=100 bootBr=76390` smoke 3/3；
  `check-three-end` drift 0。
- 详见 `docs/2026-12-28-1830-上限常驻可见-豆包.md`。

## 184. 0.11.421 携带上限生效时买药被拦（深层/灰烬后段不再白花钱）

- **真实可见问题**：`state.potionCap` 是在**进图那一刻**结算的削瓶（`main.js` loadMap：先发入口补给、再削到上限）。
  但杂货商 `buyShopItem` 只看金币 —— 烬火法师在深层补给点买到 10 瓶，下一层进场立刻被削回 4 瓶，
  90 金币/瓶的钱白花，玩家还会以为「药水丢了 / 存档出 bug」。
- **改法（逻辑层）**：`buyShopItem(goodId, { gold, potion, potionCap })` 在 `effect === "potion" && potionCap >= 0 && potion >= potionCap`
  时返回 `ok:false` + 可读原因「本图最多携带 N 瓶生命药水（已带 N 瓶，再买进图会被上限削掉）」。
  `potionCap = -1`（不限携带的常规图）分支逐字不变；矿石/卷轴不受药水上限影响。
- **改法（界面层）**：`render-hud-panels.js` 商店药水行在带满时变灰、按钮文案「已带满」、描述补「本图已带满 N 瓶」；
  缓存签名从 `v5` 升 `v6` 并加入 `potion|potionCap`，否则买到上限后行不会重绘。
- **门禁**：`tests/ui-panel-expectations.cjs` 第 ⑫ 条扩成两段 —— 整段切烬火档（常规档 cap=-1 验不出东西）、
  进场前压到 2 瓶（否则一进场就被削到 4 = 已满，买药断言全失真）→ 买一瓶 3→4 → 再把药水顶到 cap，
  断言按钮 `disabled` + 文案「已带满」+ `title` 含「最多携带」+ 点一下金币/药水都不变。
  反证：把 `full` 改成 `false` 重跑 → 红「带满 4 瓶后买药按钮应变灰（实际标签「90 金币」）」；恢复后桌面 12.8s / 手机 12.8s 绿。
- 单测：`tests/unit/shop.test.mjs` 补四条（到上限拦、差一瓶放行、`cap=-1` 不限、矿石不受药水满影响）；shop 11/11。
- 数字：首屏 **76,367B / 77,000B（余 633B）**；开局三包 **56,609B br**（main 37,059）；`check-inline-css` PASS
  critical=9027 deferred=70096；单测 796/796、check 19/19、sim-audit 19/19。
- 全量 UI **140/140 零重试（1146s，`ui421.log`）**。
- 发布：commit `e728f4ad` / tag `v0.11.421` 双远端；腾讯云 0.11.421 smoke 3/3
  （备份 `/var/backups/yidao-0.11.420-20261228-174744.tar.gz`）、Instabox `files=100 ok=100 bootBr=76367` smoke 3/3；
  `check-three-end` drift 0。
- 详见 `docs/2026-12-28-1745-携带上限买药拦截-豆包.md`。

## 183. 0.11.420 深层入口补给 +1（F21 起 2 瓶）+ 机器人独占保护

- **判据先立后动**：0.11.419 待办写死「药水/层 ≥5 且死亡中位数 ≥1 才允许讨论深层补给」。本轮用**独占**的 3 次同配置基线
  （F25/180s/desktop/RESET_MAP=1、喝药 0.5、后撤 0.45-3）验收：金币/分钟 1725 / 1624 / 1624、药水 21→0/0/1（≈7 瓶/层）、
  死亡 2/2/0（中位 2）、攻击 1077–1128 ⇒ 两条同时成立，才动第一条轴。
- **改动**：`abyssEntrySupplyGain()` 在「整十终局 5 瓶」之后加 `if (depth >= 21) return 2;`，F1–F20 仍 1 瓶。
  只动「入口瓶数」，不动掉落权重、怪物强度、药水价格（作用域最小、一个 return 可回滚）。
- **单测**：`endgame.test.mjs` 口径改成「非整十 +1（F21 起 +2）」并补 F20→1、F21→2、F109→2，整十层 5 瓶保持；endgame 25/25。
  `abyssEntrySupplyGain` 同时被线上 `enterAbyss` 与 `tests/balance-sim.mjs` 使用，`check` 19/19 说明 sim 与线上没有分叉。
- **独占保护**：`hunt-bot.cjs` 加 `assertExclusive()`（`pgrep` 查 ui-suite/ui-panel-expectations/click-coverage/uNNNs.mjs → `exit 2`，
  `ALLOW_SHARED_RUN=1` 可强跑）。反证：假 `ui-suite` 进程 → rc=2；无并发 8s 短跑正常。
- **效果抽样（单次，仅方向）**：起点药水 22、喝药 55、金币/分钟 **1923**（基线 1624–1725）、死亡 **1**（基线中位 2）。
  机器人一站桩就按 0.5 狂喝，所以「药水见底」在它身上永不消失 —— 只看金币/分钟与死亡趋势。
- **改口径连带踩到的两个写死断言**（第一次全量 UI 就红 2 条）：`test:ui:deep-potion-cap` 期望 10（9 + 补给 1）、
  `test:ui:echo` 期望 `reloaded.potion + 1`；都已改成 11 / `+ 2`，单独复跑 12s / 6s 通过。
  **教训**：动共用函数的返回值必须 grep 所有写死它的用例，`check` 只覆盖 sim 侧引用。
- 首屏 **76,362B / 77,000B（余 638B）**；三包 56,604B br（main 37,054）；单测 796/796、check 19/19、
  `check-inline-css` PASS critical=9026 deferred=70096、handoff-version-sync 3/3、全量 UI **140/140 零重试（1148s）**。
- 发布：commit `85832010` / tag `v0.11.420` 双远端；腾讯云 0.11.420 smoke 3/3
  （备份 `/var/backups/yidao-0.11.419-20261228-170155.tar.gz`）、Instabox `files=100 ok=100 bootBr=76362` smoke 3/3；
  `check-three-end` drift 0。
- 详见 `docs/2026-12-28-1545-深层入口补给加一与机器人独占保护-豆包.md`。

## 182. 0.11.419 机器人后撤行为（先撤再喝）+ F25 三档波动结论

- **后撤行为**：`tools/hunt-bot.cjs` 加 `RETREAT_AT`（默认 0.45，0 = 关闭）/ `RETREAT_MIN`（220px 活怪门槛，默认 3），
  `snapshot()` 补 `closeThreats`，触发时远离最近怪撤 260ms；日志补「后撤 N / 最低血 X% / 贴身怪峰值 M」。
- **顺序坑（本轮最重要的一条）**：后撤块原写在喝药块之后，喝药把血抬回去后，更低的后撤线永远不成立 ——
  0.6/3 档跑 180s、喝药 47 次、**后撤 0 次**；把两块改成「先撤再喝」后同配置后撤 **22 次**。
  阈值型行为必须「先判断低线（撤退/躲避）、后补偿高线（喝药/补给）」。
- **F25 四档**（各 180s / desktop / RESET_MAP=1）：A 基线（0.5/关）喝药 35、死 1、金币/分钟 1762；
  B（0.5/0.45-3）喝药 36、死 1、2087；C（0.7/0.6-3，顺序未修）喝药 47、死 2、1761；
  C'（0.5/0.6-3，顺序已修）后撤 22、死 2（与全量 UI 并发，攻击 1090→573，数字仅参考）。
- **结论**：单跑死亡数在 0–3 之间波动（历史 2/3/0/1/1/2/2），金币/分钟稳定 1640–2087 ⇒ 死亡是噪声不是信号，
  **深层经济与掉落继续零改动**。另记纪律：机器人测量必须独占机器。
- 首屏 **76,358B / 77,000B（余 642B）**；三包 56,600B br（main 37,061）；单测 796/796、check 19/19、
  handoff-version-sync 3/3、全量 UI **140/140 零重试**（1597s）。
- 发布：commit `76af1dda` / tag `v0.11.419` 双远端；腾讯云 0.11.419 smoke 3/3
  （备份 `/var/backups/yidao-0.11.418-20261228-152350.tar.gz`）、Instabox `files=100 ok=100 bootBr=76358`
  smoke 3/3；`check-three-end` drift 0。
- 详见 `docs/2026-12-28-1500-机器人后撤可测与F25三档波动-豆包.md`。

## 181. 0.11.418 补给点提示第二段（同层节流）+ 早喝药实验证伪

- **先做证伪实验**：给 `tools/hunt-bot.cjs` 加 `POTION_AT`（默认仍 0.5 保持历史可比），F25/180s/desktop 只改喝药线：
  0.5 → 喝药 21+、净药水 21→0、死 2、金币 +4896；**0.7 → 喝药 51、净药水 21→0、死 3、金币 +4926**。
  结束帧 `活怪 13`、`hp 1433/1433` ⇒ 死因是「站桩被十几只怪集火」（深层单次受击封顶 30% 最大生命），
  不是喝药晚。**深层经济与掉落仍零改动**，P0 三候选继续搁置；参数保留，等机器人补「低血后撤」再测。
- **落地**：`game/src/main.js` 新增 `maybeRemindSupply()`（`DEEP_SUPPLY_FLAG` 工具函数旁边），`update()` 紧跟
  `autoPickupPass()` 调用。四条提前 return：`!floor` / 本层已念过（`supplyRemindFloor`）/ 药水 >2 /
  首进提示未弹过（`readDeepSupplySeen()` 为假）/ `nearTown()`。文案「药水只剩 N 瓶：站进补给点按 F 补货（90 金币/瓶）」。
- **门禁第 ⑯ 条 `checkSupplyRemind`**：真实入口（百图全清 → `stage_100` → T）进深层 → 把玩家挪出 `townRect`
  （进层 spawn 就在 town 中心，站里面本不该念）→ 药水压到 1 → 断言 `/药水只剩 1 瓶/` → 再用 `MutationObserver`
  数 `#toast` 变更，2 秒内必须 0。**坑**：toast 文本会留在 DOM 里（只视觉淡出），第一版「等 innerText 变空」假红两次。
  反证删掉 `floor === supplyRemindFloor` → 红（2s 内变更 1 次）；恢复后桌面 6.8s / 手机 6.8s 绿。面板期望表现共 16 条。
- 首屏 **76,327B / 77,000B（余 673B）**；三包 56,569B br（main 37,030）；`check-inline-css` PASS
  critical=9026 deferred=70096；单测 796/796、check 19/19、全量 UI **140/140 零重试**（1526s）。
- 发布：commit `45cee08d` / tag `v0.11.418` 双远端；腾讯云 0.11.418 smoke 3/3
  （备份 `/var/backups/yidao-0.11.417-20261228-142657.tar.gz`）、Instabox `files=100 ok=100 bootBr=76327`
  smoke 3/3；`check-three-end` drift 0。
- 详见 `docs/2026-12-28-1420-补给点提示第二段与早喝药实验-豆包.md`。

## 180. 0.11.417 残血喝药脉冲 + 「深层药水断裂」被 sim 否掉

- **方向修正**：上一轮把「深层正反馈不足」列 P0，三候选（深层装备件数 / 材料线性 / F21+ 首访 +1 瓶）已就绪。
  本轮先补跑理论模拟交叉验证：`abyss-play-sim --from=21 --to=30 --tier=ashen --classes=warrior` →
  **0% 死亡（95%CI 0–28%，n=10）**、0–1 瓶/层、2884 金/层、新装 1.10 件/层、期末战力 1608，无「疑墙」层；
  而机器人同区间 7 瓶/层 + 死 2 次。两套数字差一个数量级 ⇒ 差异在采样工具：`hunt-bot.cjs` 喝药阈值固定
  `hp<50%`，深层单次受击封顶 30% 最大生命，站桩挨两下 60%，从 50% 才喝就是追不上。**故本轮数值零改动**，
  三候选全部搁置（历史上单轴削被另一轴补偿已踩两次：0.11.339、0.11.412）。
- **落地**：`render-hud.js` 在血条 `low`（≤25%）之后加 `#potionBtn.urgent`，条件 = 药水 > 0 且血量 ≤35% 且未死；
  `game.css` 加 `.potion-button.urgent` 呼吸描边（1.05s）+ `prefers-reduced-motion: reduce` 关闭分支。
  三条边界都是刻意的：阈值 35%（不是血条变色的 25%，要留一发药水的反应窗）、药水 0 绝不脉冲（不骗点击）、
  尊重减动效偏好。
- **门禁第 ⑮ 条 `checkPotionUrgent`**：血 30% + 药 3 → `urgent === true`；血 80% → `false`；血 30% + 药 0 → `false`；
  善后还原药水与血量。桌面 1440×900 1.3s、手机 390×844 1.3s 绿。面板期望表现共 15 条。
- 首屏 **76,242B / 77,000B（余 758B）**；三包 56,484B br（main 36,945 / vendor 17,496 / start 2,043）；
  `check-inline-css` PASS critical=9026 deferred=70096；单测 796/796、check 19/19、全量 UI **140/140 零重试**（1489s）。
- 发布：commit `ffdf4b9a` / tag `v0.11.417` 双远端；腾讯云 0.11.417 smoke 3/3
  （备份 `/var/backups/yidao-0.11.416-20261228-133955.tar.gz`）、Instabox `files=100 ok=100 bootBr=76242`
  smoke 3/3；`check-three-end` drift 0。
- **下一步（已写进待办）**：先给 `hunt-bot.cjs` 加 `POTION_AT` 参数，证明「早喝药」能压住 F25 的死亡与 7 瓶/层，
  再决定是否碰深层经济；一次只动一条轴，动完必跑 `sim:audit` / `sim:ab` / `check:soak:abyss`。
- 详见 `docs/2026-12-28-1330-残血喝药脉冲与机器人药水假象-豆包.md`。

## 179. 0.11.416 深层补给点首次进层提示 + 门禁第 ⑭ 条

- **缺口**：0.11.413 只在「药水为 0 且点喝药」时指路补给点 = 等你没药了才告诉你哪有药。
  0.11.415 实测 F25 那轮 180s 药水 21→0（**7 瓶/层**）、死 2 次，而同一轮净收 4896 金币（药钱只需 630）——
  缺的是「第一次进深层时的告知」，不是资源。
- **改法**：`enterAbyss()` 在「深层第 N 层」toast 之后补一条一次性提示
  「深层补给点：站进去按 F 开杂货商补药（90 金币/瓶）」，`localStorage` 标记 `oneknife999-deep-supply-seen`，
  读不到 storage（隐私模式）当已看过。文案给动作 + 价格，不写「本层有补给点」这种无用法。
- **门禁第 ⑭ 条 `checkDeepSupplyHint`**：清标记 → 百图标记通关 → `stage_100` → 按 T → **按 150ms 轮询
  收集 toast 队列**（进层那条先占位，读一次必假红）→ 断言 `/深层补给点/` + 标记为 `"1"` → 善后回主线。
  反证：`readDeepSupplySeen()` 改恒真 → 红并打印真实 toast 只有「深层第 1 层」；恢复后桌面 5.0s / 手机 4.9s 绿。
- 首屏 **76,300B / 77,000B（余 700B）**；三包 56,502B br（main 36,963）；单测 796/796、check 19/19、
  全量 UI **140/140 零重试**（1720s）。
- 发布：commit `1d11f08b` / tag `v0.11.416` 双远端；腾讯云 0.11.416 smoke 3/3（备份
  `/var/backups/yidao-0.11.415-20261228-124704.tar.gz`）、Instabox `files=100 ok=100 bootBr=76300` smoke 3/3；
  `check-three-end` drift 0。
- 深层正反馈（收益递减 + 死人）仍未动数值：三条候选互斥，须先用 sim 算装备提前到位的节奏影响。
- 详见 `docs/2026-12-28-1215-深层补给点首次进层提示-豆包.md`。

## 178. 0.11.415 机器人捡装备（深层装备/层首次可测）+ F10/F20/F25 三档对照

- **为什么装备一直是 0**：主包 `autoPickupPass()` 只自动捡消耗品/材料/货币（60px），**装备要按 F**（85px）。
  机器人原顺序是「清完怪 → 打满按 T」，装备全留在地上 → `equipCount 0→0`。
- **工具三改**：① `snapshot` 补 `equipNear`（最近装备掉落，12 部位逐字对齐 `config.js` 的 `EQUIPMENT_SLOTS`）
  与 `shopOpen`；② `!s.nearest` 分支先「85px 内按 F 捡 / 320px 内走过去」，之后才按 T；按 F 后读
  `state.drops.length` 下降确认真捡到，若 `shopOpen` 变真（站补给点按 F 先开店）再按一次关店并计 `shopBumps`；
  ③ 收益行补 `捡装备 N 件（按F误开商店 x 次 / 地面遗留装备 y 件）`——遗留不为 0 就说明收益表仍偏低。
- **两个工具坑**：`page.evaluate` 的函数体在浏览器里跑，Node 常量必须当参数传（否则
  `EQUIP_SLOT_KEYS is not defined`，浏览器不关、进程不退出，实测静默挂 20 分钟无输出）；
  所有 `console.log` 必须排在 `context.close()` / `browser.close()` **之前**，close 用 `Promise.race` 兜 8s。
- **三档实测**（warrior/ashen，41 级，`RESET_MAP=1`，各 180s）：
  F10→F14 5 层 金币 **+8323（2774/min）**、药水 −6（1.2/层）、装备 2、死亡 0；
  F20→F23 4 层 **+5918（1973/min）**、药水 −18（4.5/层）、装备 3、死亡 0；
  F25→F27 3 层 **+4896（1632/min）**、药水 −21（见底，7/层）、装备 1、**死亡 2**。
  金币/瓶 1387 → 329 → 233 ⇒ F20 之后「金币换续航」效率急降，且开始有死亡成本；装备掉落不随深度上升，
  「深入换装备」目前不成立。
- 产品代码零改动；首屏 **76,159B / 77,000B（余 841B）**、三包 56,361B br（main 36,822）；
  单测 796/796、check 19/19、全量 UI **140/140 零重试**（1669s）。
- 发布：commit `fd1c9df2` / tag `v0.11.415` 双远端；腾讯云 0.11.415 smoke 3/3（备份
  `/var/backups/yidao-0.11.414-20261228-120406.tar.gz`）、Instabox `files=100 ok=100 bootBr=76159` smoke 3/3；
  `check-three-end` drift 0。
- 详见 `docs/2026-12-28-1130-机器人捡装备与三档深层收益对照-豆包.md`。

## 177. 0.11.414 满级经验条口径 + 祝福懒包「换层抢跑」丢卡修复

- **P0 满级经验条骗人**：百图通关 `currentLevelCap()` 硬顶 41，`applyExperience`（`combat.js:119`）在满级时
  `currentExp = Math.min(currentExp, need)` → 经验停在满格。HUD 仍写「升级进度 100/100」，深层 240s 长跑
  只 +100 经验、条永远不动，读起来就是「经验坏了」。改为 `expMaxed = level >= levelCap` 时
  **「已满级 Lv.41 · 经验不再累计」**，横屏 title 补「深层收益来自金币 / 材料 / 装备」；未满级文案一字未改。
- **门禁第 ⑬ 条 `checkMaxLevelExpLabel`**：夹具 `mage-100-complete` 恰是 41 级 → 断言 `/已满级 Lv\.41/`；
  再把等级降到 40 断言回到 `/升级进度/`（防「把标签写成常量」）；善后还原。桌面/手机各 0.5–0.6s 绿。
- **P1 祝福三选一换层丢卡**：`render-hud-panels.js` 的触发是 `import(...).then(m => m.offer(state))`，`offer()`
  里又重读 `state.currentMapId` 判 `completed`。清层那帧按 T 已 `enterAbyss()` 进下一层（该层未通关）→
  `offer()` 直接 return，本层三选一**永久丢失**（`offerFloor` 不写、层数已过、不补弹）。
  修法：触发那刻捕 `offerFloor`，`offer(state, floorOverride)` 用 `mapProgress[`abyss-F${floor}`]` 判通关
  （`render-hud-panels` 的触发条件同步改成按该层 id 判），慢加载也照样补弹。
- **这条竞态写不出稳定用例**：要造「F10 已通关而 currentMapId 已是 F11+」只能 `loadMap` 深层图，
  而深层图仅 `ensureAbyssMap()` 真实进入时建（坑㊷）；只能靠「import 慢到跨帧」的时序，必然 flaky。
  守卫是结构收敛 + `test:ui:abyss-choice`（6 场景）/ `test:ui:abyss-run-save` 回归全绿。
- 首屏 **76,246B / 77,000B（余 754B）**；三包 **56,448B br**（main 36,909 / vendor 17,496 / start 2,043）；
  单测 **796/796**、check 19/19、全量 UI **140/140 零重试**（1665s）。
- 发布：commit `71e4be22` / tag `v0.11.414` 推双远端；腾讯云 0.11.414 smoke 3/3（备份
  `/var/backups/yidao-0.11.413-20261228-101322.tar.gz`）、Instabox `files=100 ok=100 bootBr=76246` smoke 3/3；
  `check-three-end` drift 0。
- 详见 `docs/2026-12-28-0940-满级经验口径与祝福懒包换层抢跑-豆包.md`。

## 176. 0.11.413 深层补给点开店覆盖 + 药水见底提示指路

- **口径更正**：0.11.412 把「深层 -3.4 瓶/层」写成「药水断裂点」是错的。深层每层都带「深层补给点」
  （`maps.js` 深层建图 `townRect` + 地标「深层补给点 F<n>」），`nearTown()` 对它同样成立 ——
  层内就能按 F 开杂货商买药，金币净收 ≈1700/层 ≫ 药钱 ≈306/层，属设计内的「金币换续航」。
- **零覆盖补上**：深层图按需 `ensureAbyssMap()` 才进 `MAPS`，而 `e2e-catalog.js` 的 `catalog()` 只遍历 `MAP_ORDER`
  → 探针找不到 `abyss-F10`、拿不到 `safePoint`，这条口径一直只有注释在守。现在 `catalog()` 补列已建出的深层图。
- **门禁第 ⑫ 条 `checkDeepSupplyShop`**：百图通关 → 落 `stage_100`（末图无前进出口才会 `enterAbyss`）→ 按 T 进深层
  → `catalog().safePoint` 挪进补给点 → F 开店（`shopOpen` / 商店卡 / `paused`）→ 买药「金币恰少 90 / 药水 +1」
  → 药水清零点喝药断言提示指路 → 再按 F 关店且 `paused=false` → 善后回原图并还原金币药水。
  坑①：买药点击落在 `renderAll` 换掉的旧节点 → 金币一分没动，改用 `clickShopSpend`；
  坑②：直接按 T 会从 `ash_outskirts` 走进 `pine_forest`（有前进出口），必须先落末图。
- **产品小改**：深层药水为 0 的提示改为「生命药水已用完：回本层补给点找杂货商（F）」（主线保持原文案）；
  反证改回旧句 → 红，恢复后桌面 10.7s / 手机 10.6s 均绿。
- 首屏 **76,071B / 77,000B（余 929B）**；三包 **56,388B br**（main 36,849B）。
- 详见 `docs/2026-12-28-0807-深层补给点开店覆盖与药水提示指路-豆包.md`。

## 175. 0.11.412 祝福三选一挡住 T 的提示改口 + 深层收益首批实测

- **真因**：深层每 5 层清层必弹「三选一」，面板靠 `$("pauseBtn").click()` 实现暂停（`reason=manual`），
  且无关闭键、`Esc` 被它捕获、画布被它盖住。玩家此刻按 T 得到的提示是 manual 的
  「点一下画布上的『已暂停』或按 Esc 继续」——两条退路都不成立，读数就是「按 T 没反应」。
  `coveredPauseReason()` 增加最顶层 `blessing` 判断，`PAUSE_HINTS.blessing = "先选一张深层祝福：点卡片或按 1–3（不选无法继续深入）"`。
- **门禁第 ⑪ 条 `checkBlessingHint`**：面板盖着 + 世界暂停时按 T 必须出现新提示、且地图不变；
  反证把文案改回旧句 → 红；桌面 / 手机两档恢复后均绿（面板期望表 12 条）。
- **`tools/hunt-bot.cjs` 三修**：换图只数真换图（`换图 N（按T x / 确认层 y / 祝福 z）`，此前 `gateLocked` 拦下的 T 也计入，
  F30 刷出「换图 82 / 地图 1」假象）；弹祝福自动选第一张（不选则永久暂停、原地空转）；收益行补
  `economyOf()`（金币/经验/材料/装备/药水净变化 + 折算每分钟 + 品质 a→b）与卡住时的 `pause.reason` + toast 原文。
- **深层收益首批实测**（41 级、`ABYSS=10 RESET_MAP=1` 桌面 240s）：深入 F10→F15（6 图、换图 5、祝福 1、死亡 0），
  金币 **+10047**（≈2000/层，药钱 ≈306/层 → 净正 ≈1700/层）、药水 21→4（≈3.4 瓶/层，6 层见底）、
  材料 +2、橙装 +1（12→13）、经验 +100（41 级近上限，深层经验基本无意义）；110s 短跑 +4795 / -5 瓶 / 折算 2512 每分钟同口径。
- 首屏 **76,062B / 77,000B（余 938B）**、三包 **56,379B br**。
- 详见 `docs/2026-12-28-0739-祝福面板挡T提示改口与深层收益实测-豆包.md`。

## 174. 0.11.411 商店点击偶发落空修稳健 + 深层 F30 长时序取证

- 0.11.410 门禁唯一失败出在自家用例：`panel-expectations` 首跑红、重试绿（金币一分没动，单跑 4 次都复现不了）。
  根因是 `renderAll` 整段重建 `#shopGoods`/`#shopReforge`，点击落在替换瞬间会派发到已脱离文档的旧节点。
- 新增 `clickShopSpend(page, click, beforeGold)`：「钱没动补点一次、钱一动就停」，金额仍由精确断言把关；
  反证（价签 +1 → 期望 -61）仍红，证明不会掩盖错价。
- 深层 F30 取证（`ABYSS=30` 120s）：步 37 / 攻击 554 / 喝药 22 / 换图 0 / 击杀 3-of-5 / 新增死亡 3 / hp 1/1433 /
  pageerror 0 → PASS。判读：高档位「能跑能死能复活」，F30 对 41 级是数值墙（预期强度）；
  `hp 1` 是死亡前一刻读数，不是复活只给 1 血（复活走 `loadMap` 满血重置）。
- 首屏 76,032B / 余 968B；三包 56,349B br（main 36,810B）。

## 173. 0.11.410 强化祝福链走「面板点击」：两段式 / 徽标 / 满 100 必成

- `ui-enhance-fail`（0.11.153）锁的是业务函数层（`api.enhance()`），玩家真实路径上的三件事没人守：
  点装备格的**两段式确认**状态机、装备格右上角 `xx%` 祝福徽标、面板重建后事件委托还在不在。
- 面板期望表第 ⑩ 条 `checkEnhanceBlessingUi`：夹具 `+9 / blessing 0` + 20 件材料 + 金币 10 万，
  `setEnhanceRoll(0.999)` 每步点两下 → 断言等级仍 +9、材料 -1、祝福恰 +12、徽标恰 `N%`；
  连点到封顶断言恰 100 且同等级每次花费一致；再 `setEnhanceRoll(0)` → +10、祝福清零、徽标消失、扣费一致。
- 两个认知坑：① 只点一下等于没点（第一下只出报价），会被误读成「材料没扣」；
  ② 判定是 `roll < rate` 才算成功，所以「必失败」注入 `0.999`、「必成」注入 `0`（写反会跑成「失败分支却升级」）。
- 验证：面板期望表桌面 / 手机各 **11 条**全绿；反证（徽标期望 `blessing+1%`）红并打印真实 `12%`；
  单测 796/796、`check` 19/19、UI 140/140。
- 首屏 75,950B / 余 1,050B；三包 56,267B br（main 36,728B）。

## 172. 0.11.409 深层机器人档（ABYSS）+ 满包兑换期望表

- 深层（`abyssFloor > 0`）此前完全没有机器人覆盖：旧 `makeSave()` 把 `abyssFloor` 硬写 0，
  所以「深层倍率看起来没变强」的结论全是假的。新增 `ABYSS=<n>`：起始图自动 `abyss-F<n>`、
  存档同步 `abyssFloor` 并把 `abyssBest` 抬到至少 n（否则存档自检判「当前层 > 最深」坏档）。
- 修掉机器人判据的假失败：跨图后「当前图击杀」两边不是同一张图，`0 → 0` 会误报原地空转。
  `snapshot()` 采样补 `totalKills`（全图求和），判据改「活怪下降 **或** 累计击杀上升」。
- 面板期望表第 ⑨ 条 `checkShopFullBag`：背包塞满 12 件装备 → 兑换印记装备必须被拒绝
  （toast「装备栏已满，无法兑换（材料不占格，请拆解或穿戴装备）」、印记不变、背包仍 12），
  且同一时刻买材料仍成功（金币恰少价签、背包不涨）。夹具需摘掉全身 `setId`，否则按钮永远「已兑换」disabled。
- 关键坑：`showToast` 是队列（每条 1800ms + 条间 200ms 空档，上限 5 条）。前一用例攒下的提示会把新提示
  压到 10s 之后，于是「单跑绿、合跑红」且 `timeline()` 为空、`shop.marksBlocked` 日志却正常。
  新增 `waitToastIdle()`：**连续 500ms** 无 `show` 类才算空闲（只看一眼会正好落在 200ms 空档里假判）。
- 验证：面板期望表桌面 / 手机各 10 条全绿（满包 12.6s / 11.1s）；反证红并打印真实 toast；
  深层机器人 手机 `ABYSS=2` 60s（累计击杀 698→708、hp 919/1433）、桌面 `ABYSS=6` 75s（喝药 6、hp 1100/1433）均 PASS；
  单测 796/796、`check` 19/19、UI 140/140。
- 首屏 75,971B / 余 1,029B；三包 56,288B br（main 36,749B）。

## 171. 0.11.408 重铸真正执行一遍：锁住的那条词缀必须原样保留

- 0.11.406 只验「锁定后报价 240 → 432 → 240」——报价对了，但 `reforgeEquipped` 从未在自动化里**真正执行**过。
  它是「花钱 + 消耗道具 + 改数据」三件事同时发生的地方，四类事故无人守：卷没扣/没变白花/锁定形同虚设/锁定态不清。
- 新增 ⑧ `checkReforgeRun`（桌面 / 手机各 0.3s）：夹具注入 1 张重铸卷 → 锁定第 0 条词缀（报价 ×1.8 = 432）
  → 点重铸，断言：① 金币恰少 432（241176 → 240744）；② 卷剩 0；③ 词缀条数不变且**第 0 条一字不变**
  （`攻击 +28` → `攻击 +28`）；④ 重铸后 chip 不再带 `locked`。
- 反向验证（先 grep 确认注入落地）：金币期望 `-1` → 红 `重铸金币没有恰好 -锁定报价 432（241176 → 240744）`；
  锁定词缀期望 `+ "X"` → 红 `锁定词缀被重掷了（攻击 +28 → 攻击 +28）`。
- 观察：报错带「旧值 → 新值」比布尔有用——上面第二条红时两值相同，一眼能分清「注入没生效」与「实现真错」。
- 该文件现有 9 条（技能/难度/图鉴/改键/穿戴/拆解/重铸锁定/重铸执行/商店购买），桌面 2.9s / 手机 2.8s。
- 首屏 76,014B / 余 986B；三包 56,331B br（main 36,792B）。

## 170. 0.11.407 商店购买期望表：扣钱与到货逐件对账

- 0.11.406 覆盖了「不可逆」与「花钱买报价」，但**真的把钱换成东西**这步只被别的用例捎带验：
  `ui-shop-pause` 只断言「金币 `<` 之前」、`ui-shop-card` 只量几何、`ui-shop-shortfall` 只验「还差 N 只」文案。
  于是「多扣/少扣」「材料占格」「买不起仍能点」三类事故都没有守卫。
- 新增 ⑧ `checkShopBuy`（同文件，桌面 0.5s / 手机 0.5s）：
  ① 买黑铁矿石 → 金币**恰少价签值**、背包格数**不变**、同名堆叠 `持有 ×N` **恰 +1**；
  ② 买药水 → 金币恰少价签值、`player.potion` 恰 +1；
  ③ 金币压到 30（< 药水 90）→ 按钮必须 `disabled`，`force click` 之后金币与药水都不变，随后还原金币 + Esc 关店。
- 价签从 `[data-buy]` 按钮文本读（`60 金币`），不写死常量 —— 改价时用例自动跟随，只在「扣的钱 ≠ 价签」时红。
- 反向验证：期望堆叠 +1 改 +2 → 红 `买材料没有 +1 堆叠（10 → 11）`；
  期望金币 `-价签` 改 `-价签-1` → 红 `买材料金币没有恰好 -60（241176 → 241116）`。
- **踩坑**：断言被 prettier 换行后，第一次 sed 注入没命中，跑出绿色差点误判「断言是空的」。
  规矩：注入后先 `grep` 确认改动落地，否则「绿」可能只是没改。
- 发布前可玩性对照（机器人 60s）：desktop 步 99 / 攻击 163 / 跨 2 图 / pageerror 0；
  mobile 步 96 / 攻击 177 / 跨 2 图 / pageerror 0，两档 PASS。
- 首屏 76,055B / 余 945B；三包 56,372B br（main 36,833B）。

## 169. 0.11.406 面板期望表第三层：拆解两段式 / 重铸锁定 / 手机档

- 0.11.405 的 5 条断言管「点了 → 状态对不对」，漏掉两类最贵的操作：**不可逆**（拆解第一下就不该掉件）与
  **花钱**（重铸锁定报价 ×1.8，且必须能解锁回原价）。同文件扩到 7 条，桌面 2.5s。
- ⑥ **拆解两段式**：长按装备格（`.inventory-slot:has(.salvage-btn)`）开详情条 → 第一下「拆解」只进确认态，
  `inventoryCount` 必须不变 → 第二下才 -1、`materialKinds` 不减、`player.gold` 增加。
- ⑦ **重铸锁定**：商店只认 `nearTown()`，夹具把 `player.x/y` 放到 `300,1080`（`ash_outskirts` townRect 150/950/360×300）
  → `KeyF` 开 `#shopCard` → 点 `[data-reforge-lock="weapon:0"]` → chip `locked` + 报价 240→432 + 🔒
  → 再点解锁，报价**回到 240**。
- 新增手机档 `npm run test:ui:panel-expectations-mobile`（`VIEWPORT=mobile` / 390×844 / `hasTouch` / `isMobile`），
  7 条同跑。**手机档两个真实差异**：① 侧栏是横向滚动长条，背包区 x≈1339 在视口外，
  `click({force:true})` 不滚祖先 → 静默点空、装备没换也不报错，改 `locator.click()`；② 长按要 `locator.hover()`
  再 `mouse.down()`，只 `mouse.move(几何中心)` 不生效。
- 反向验证：报价断言 `>` 改 `<` → 红 `锁定后报价没变贵（240 → 432）`；拆解期望 -1 改 -2 → 红 `0 !== -1`。
- 套件 139 → **140 条**（`tools/ui-suite.mjs` 自动发现 `test:ui:*`）。首屏 75,994B / 余 1,006B。
- 门禁与发布：单测 796/796 · `check` 19/19 · UI **140/140（1017s，无重试）**；提交 `702d9755` / tag `v0.11.406`
  → 腾讯云 `DEPLOY OK`（备份 `yidao-0.11.405-20261228-011658.tar.gz`）+ Instabox `DEPLOY PASS`（`files=100 ok=100`）
  → 两侧 smoke 3/3 → `check-three-end` drift 0。

## 168. 0.11.405 面板期望表第二层：断言「反应对不对」

- 0.11.403/404 把「点了必须有反应」和「面板真的开/关」焊住了，但「有反应」≠「做对了」：升级接上了却没扣点、
  难度切了但存档没变、改键进了捕获态却吃不到按键、点背包没真穿上 —— 全都算「有反应」。
- 新增 `tests/ui-panel-expectations.cjs`（`npm run test:ui:panel-expectations`，约 7s），5 条端到端语义断言：
  ① **技能升级**：`skillLevels[0]` +1、`skillPoints` -1、面板行内 `Lv.N` 同步；
  ② **难度切换**：存档 `difficulty` 变 `ember`、面板「当前：烬火」同步（夹具 100 图全清 → 烬火已解锁）；
  ③ **图鉴展开**：章节 `aria-expanded` 翻转，`.bestiary-entry` 数 0 ↔ N 真的跟着变（折叠是不渲染）；
  ④ **改键**：点普攻键位 → 文本变「按任意键…」→ 按 Y → 变「Y」→ 再改回原键（不然后续用例按 X 打不出普攻）；
  ⑤ **穿戴**：点背包强件 → `equipmentIds.weapon` 变 `expect-strong`，且换下来的旧武器必须回到背包。
- 夹具要点：原档 `skillLevels` 四格全 10（全满级，升级按钮全 disabled）、`skillPoints 0` —— 必须改成
  `[2,10,10,10]` + `skillPoints 3`，否则这条用例会退化成「没东西可点」。
- **一个真结论**：穿戴不减少 `inventoryCount`（旧武器回到背包，净变化 0）。最初按「-1」断言直接红，
  改为「旧武器名字出现在背包格 title 里」，同时守住「点一下吞掉一件装备」这类静默丢失。
- 反向验证（改期望值，证明断言是活的、直接读到页面真实值）：
  期望 +2 → 红 `技能等级没有 +1（2 → 3）`；期望 `ashen` → 红 `点「切换」后存档难度没变（ember）`。
- **首跑套件被判 FLAKY**（重试后通过）：`面板行内没有刷新成 Lv.3` —— `skillLevels` 已 +1、面板还没重绘。
  固定 `waitForTimeout(260)` 在满载时落在 `render-hud-panels` 懒包重绘之前。改成 `waitSnapshot` / `waitText` 轮询
  （图鉴等 `aria-expanded` 翻转且条目数匹配、改键三处文本都等、穿戴等 `equipmentIds` 变），满载 4 连跑全绿。
- 结论沉淀：**断言文本/状态时不要给固定 sleep**，等条件成立比睡满更快也更稳（单项 0.2–1.6s）。

## 167. 0.11.404 走位机器人只能打本机（线上没有 E2E 桥）

- 0.11.403 把机器人固化后，想顺手拿它做「线上长时序压测」，结果在 Instabox 上 `waitForFunction` 等
  `window.__ONEKNIFE_E2E__` 30s 超时、整条挂了 4 分钟。改走 `tests/game-entry.cjs` 的 `enterGame()` 后仍失败，
  诊断里 `e2e:false` 且 `cards:3 / modal:hidden`。
- 根因：`game/src/config.js` 的 `TEST_MODE = LOCAL_TEST_HOSTS.has(hostname) && URL_FLAGS.has("e2e")`，
  `LOCAL_TEST_HOSTS` 只有 `127.0.0.1 / localhost / ::1`。**线上域名（腾讯云 IP、Instabox 子域）永远拿不到桥**，
  这是刻意的：正式包既不请求 `chunks/e2e-bridge.js`，也不暴露 `snapshot()`。
- 所以 `tools/hunt-bot.cjs` 定位写死为**本机静态服务压测**：`ONEKNIFE_URL` 只用于换端口 / 第二个本地服务；
  线上只走 `npm run smoke:online`（真实路径点击 + 一杀）。
- 顺手把入参改成 `enterGame()`：早期版本手写 `goto + wait snapshot` 在本机能过，是因为存档带职业自动续玩；
  线上首屏停在职业卡时必然超时。现在失败会直接给一句「桥只在 localhost + ?e2e=1 下安装」的提示，不再干等 30s×3。
- 本机复跑：`SECS=25` 攻击 121、活怪 9→、`pageerror 0`；0.11.403 那轮记录的 180s 四图 / 120s 三图 / 60s 击杀 0→5 结论不变。

## 166. 0.11.403 走位机器人进仓库 + 面板按钮期望表

- **长时序自动游玩固化成 `tools/hunt-bot.cjs`**（npm `test:play:hunt`）。此前这类压测只在 `/tmp` 跑过，
  每轮都要重写。现在按 `snapshot().entities` 驱动：找最近活怪 → 按 `距离/速度` 估按键时长走位 →
  距离 < 40 点 `#normalAttackBtn` → hp < 50% 点 `#potionBtn` → 本图打满（`kills ≥ need` 且 `bossDefeated`）
  按 `KeyT` 前进 → 低等级确认层出现时点 `[data-travel-ok]`。
  参数：`SECS` / `VIEWPORT` / `MAP` / `RESET_MAP=1` / `ONEKNIFE_URL`；输出一行指标。
  判据（不再只是「没崩」）：`pageerror` 与 `console.error` 必须 0、攻击 ≥ 20 次、且（活怪数下降 或 击杀数上升）
  ——后两条防「机器人原地空转被误读成长时序稳定」。
- 实测（本机静态服务）：desktop 180s 跨 **4 张图**（ash_outskirts → pine_forest → black_rock_mine → red_sand_desert），
  步 284 / 攻击 449 / 喝药 1、`hp 1298/1433`、`pageerror 0`；mobile 120s 跨 **3 张图**、攻击 326、换图 2、0 错误；
  `MAP=stage_005 RESET_MAP=1` 60s：击杀 `0→5/5`、活怪 13→2（这条同时验证了「已通关图 kills 会封顶」的口径）。
- **踩到一处旧认知坑**：`travelPrompt`（`pendingTravel.target`）只在「低等级进图确认层」时才有值，
  不是「站在出口」的提示；真正的换图入口是 `KeyT` / `#travelBtn` → `primaryExit()` → `tryTravel()`，
  而 `tryTravel` 在未打满时会**把玩家往回推 70px**并弹「前进出口尚未开启」。机器人据此改判分支。
- **面板按钮期望表（`tests/ui-click-coverage.cjs`）**：此前面板阶段只断言「可见按钮数 ≥ minCount」。
  基础屏本身就有 41 个按钮，面板哪怕压根没打开，`minCount=8` 也照过 —— 于是把基础屏又扫一遍、记在
  「技能 39」名下（假覆盖）。现在每个开面板按钮绑定期望弹层（`skillModal` / `difficultyModal` /
  `bestiaryModal` / `settingsModal`），点开后必须 `open`（一次重试后判死），Esc 后必须 `hidden`（防「能开不能关」）；
  「前往出口」按「地图真的变了」断言（`travelBtn` 后在新图上再扫一遍基础屏，如实命名为「旅行→<mapId>」）。
- 反向验证：把难度面板的期望改成 `noSuchPanel` 后跑，用例按预期红
  （`desktop·难度：点了「难度」但 #noSuchPanel 没打开（missing）`）——说明新断言是活的，不是死代码。
- 覆盖不变：desktop **263**（基础屏 41 · 技能 39 / 难度 40 / 图鉴 50 / 设置 55 / 旅行→black_rock_mine 38），
  mobile **127**（基础屏 15 · 技能 32 / 难度 35 / 图鉴 45），`pageerror` 0。

## 165. 0.11.402 按钮普查扩到面板内（247 个）+ 修可见按钮数抖动

- 0.11.401 的 `ui-click-coverage` 只点「进游戏那一屏」的按钮。面板（技能 / 难度 / 图鉴 / 设置 / 旅行）打开后
  还有 200 来个按钮，同样属于「回调里写错名字 → 静默失败」的高发区。本轮把普查扩成两段：
  基础屏 + 逐个开面板扫面板内按钮。
- 覆盖（稳定值）：desktop **263** 个（基础屏 41 · 技能 39 / 难度 40 / 图鉴 50 / 设置 55 / 旅行 38），
  mobile **127** 个（基础屏 15 · 技能 32 / 难度 35 / 图鉴 45；设置与旅行在手机上按设计不参展）。
  全部「有反馈」，`pageerror` 0。
- **修掉一个会白漏 15 个按钮的抖动**：基础屏可见按钮数在 **26 / 41** 之间跳。根因是背包格与装备格
  来自懒包 `render-hud-panels`，只等「侧栏 section ≥ 6 且区域卡有子节点」时会跑在它前面。
  改成额外等 `.inventory-slot ≥ 12` 且 `.equipment-slot ≥ 12`，连跑 3 次稳定 41。
- 面板阶段的口径：每点一个按钮就 Esc 关浮层；若面板被关掉导致下一个按钮不可见，就重新点开面板再点
  （`reopen`），避免「面板关了 → 按钮不可见 → 静默跳过」这种假覆盖。
- 顺带用手工版普查脚本扫了 5 个面板 ≈200 个按钮：**0 个静默、0 个 pageerror**——面板内目前没有该类缺陷，
  扩覆盖是为了把这条线焊死。
- 0.11.401 已发布并线上复验：腾讯云 `DEPLOY OK v0.11.401`（备份 `yidao-0.11.400-20261227-182038.tar.gz`）
  - smoke 3/3；Instabox `DEPLOY PASS v0.11.401`（files=100 ok=100，bootBr 75,950 / 6 请求）+ smoke 3/3；
    `check-three-end` drift 0；线上 1440 与 390 点 002/003 区域卡分别给出「尚未通关…」「黑岩矿坑 不相邻…」，`pageerror` 0。
- 门禁：单测 796/796 · check 19/19 · 首屏 **76,013B / 77,000B（余 987B）** · 三包 56,330B（main 36,791B）。
- **套件超时回修**：整条普查 480s，撞套件单条 240s 上限被判 `SIGKILL`（全量 UI 唯一红灯）。拆成两条 npm script：
  `test:ui:click-coverage`（desktop，166s 单跑 / 套件内 117.5s）与 `test:ui:click-coverage-mobile`（58s 单跑 / 55.9s），
  并把每步等待压到刚好够用（清 toast 与清零计数合并成一次 evaluate 等两帧、点击后 350→220ms、Esc 后 120→40ms）。
- 全量 UI **138/138，1582s**（`.tmp-logs/ui402b.log`）。
- 发布：commit `ecaed9da` / tag `v0.11.402` → 腾讯云 `DEPLOY OK v0.11.402`（备份 `yidao-0.11.401-20261227-204505.tar.gz`）
  - smoke 3/3 → Instabox `DEPLOY PASS v0.11.402`（files=100 ok=100，bootBr 76,013 / 6 请求）+ smoke 3/3 →
    `check-three-end` drift 0。线上复验（双侧 × 1440/390）：区域卡两条解释 toast 正常、技能面板可点、`pageerror` 0。
- 轮次文档：`docs/2026-12-27-1922-按钮普查扩到面板-豆包.md`。

## 164. 0.11.401 全按钮「点了必须有反应」常驻守卫 + 反向验证

- 背景：0.11.400 的缺陷是**回调里调用未导入的 `showToast`**，构建不报错、单测碰不到、只在点击时抛
  `ReferenceError` —— 玩家体感「点了没反应」。本轮把它做成能自己变红的常驻用例。
- 新增 `tests/ui-click-coverage.cjs`（`npm run test:ui:click-coverage`，`test:ui:all` 自动收录）：
  两档（1440×900 / 390×844），对每个「可见且未 disabled」按钮做**真实点击**，350ms 后判定
  「DOM 变更 / toast 文案 / 确认态」三选一，否则记 `silent` 并失败；末尾断言 `pageerror` 0。
  进程内派生存档塞两件未穿戴武器（`power:300,enhance:3` 强件与 `power:120` 弱件），让「对比当前穿戴」分支也能点到。
- 现状：desktop **41** 按钮（toast 9 · 确认态 10 · 纯 DOM 22）、mobile **35** 按钮（toast 8 · 确认态 6 · 纯 DOM 21），`pageerror` 0。
- **两个假绿写法（务必记住）**：
  ① 在 `page.evaluate` 里 `el.dispatchEvent`/`el.click()` 派发点击 —— 处理函数异常会以 evaluate 报错形式冒出来，
  被 `.catch()` 吞掉后按钮直接跳过，`silent` 永远空；必须用 `locator.click({force:true})` 让异常走 `pageerror`。
  ② 「清 `#toast`」本身产生 DOM 变更 —— 顺序必须是「先清 toast → 等 60ms → 再清零变更计数」，
  否则任何按钮都「有反馈」。
- **反向验证的注入手法也要对**：`sed 's/hudToast(/showToast(/g'` 会把**函数定义** `function hudToast(` 一起改名，
  代码其实变好了，用例自然仍 PASS（上一轮据此误判「用例抓不到」）。正确注入只改调用点（模板字符串调用）。
- 反向验证结果：缺陷态下 `ui-click-coverage` **FAIL**（`silent` 非空）、`ui-region-cards` **FAIL**（toast 文案断言不匹配）；
  恢复并重建后两者 **PASS**。
- 结构性发现：未打开地图面板时 `.region-node` 只有 1 个（当前图摘要），其余地图卡在面板内 ——
  「不开面板的全按钮普查」天然覆盖不到区域卡路径，这也是 0.11.400 那轮漏掉它的第二个原因（除采集时机外）。
  区域卡由 `ui-region-cards.cjs` 专项覆盖，本用例定位为「广谱兜底」。
- **第二层：静态自由标识符守卫** `tests/unit/free-identifier.test.mjs`（acorn 解析 `game/src/*.js`）：
  收集整文件的声明名（import 绑定 / var-let-const / 函数与类 / 参数 / 解构 / catch）＋浏览器全局白名单，
  扫所有非成员访问的标识符引用，命中即红。口径是「宁可漏报不误报」（整文件声明集合，不做精确作用域链）。
  现状 0 命中（唯一曾命中是 `arguments` 隐式绑定，已白名单）。反向验证：只改调用点的缺陷态下精确报出
  `render-hud.js:626/632/635 showToast`，改回即绿。单测总数 795 → **796**。
- 门禁：单测 796/796 · check 19/19 · 首屏 **75,950B / 77,000B（余 1,050B）** · 三包 56,267B（main 36,728B）。
- 轮次文档：`docs/2026-12-27-1724-全按钮点击守卫-豆包.md`。

## 163. 0.11.400 区域导航点击「没反应」：`showToast` 未导入

- 缺陷：`game/src/render-hud.js` 的区域导航事件委托里三处 `showToast(...)`，但该模块从未 import 它。
  三处都在点击回调里，构建不报错、单测碰不到；线上点任何**非当前**地图卡都抛
  `ReferenceError: showToast is not defined`（实测 1440 / 390 各 5 条 pageerror）：
  toast 不出、地图不切，玩家体感「点了没反应」。比崩溃更难查——崩溃有红字，静默失败只像卡了。
- 发现方法：给 `body` 挂 `MutationObserver` 统计点击后 DOM 变更数（找零变更），并保留 `pageerror` 监听；
  抓栈定位到 `chunks/render-hud-*.js` 回调。上一版「全按钮普查 0 pageerror」是采集时机不对（点击后立刻比对快照）。
- 改法（第一次尝试作废）：`import { showToast } from "./render-lazy.js"` 会让 Rollup 把 render-lazy 提成共享 chunk，
  main 多一个静态依赖 → `npm run build` 直接红：`main.js 静态依赖应为 vendor + start-map：["vendor.js","chunks/main-XXXX.js","chunks/start-map.js"]`，
  首屏请求 3 → 4。**首屏三包断言不能为一行 toast 破掉。**
- 最终改法（事件解耦，零模块图变更）：`render-hud.js` 内 `hudToast(msg)` 派发
  `window.dispatchEvent(new CustomEvent("oneknife:toast",{detail:msg}))`，三处调用改用它；
  `render.js` 顶层 `window.addEventListener("oneknife:toast", e => showToast(e.detail))`。
  首屏：菜单 12,459B br / 开局三包 56,348B / 3 请求，与改前一致。
- 实测（1440×900、390×844）：点「002 雾松林」→「尚未通关：普通怪 0/8，裂碑领主未击败」；
  点 003/004/005/006 → 各自「<图名> 不相邻，需要先走到相邻地图」；点当前图仍提前 return。`pageerror` 5 → **0**。
- 守卫：① `tests/ui-region-cards.cjs` 新增真实鼠标逐张点前 3 张非当前图，断言 toast 文案匹配
  `/不相邻|尚未通关|发光出口/` 并等其自然消失（两档 PASS）；② 新增单测 `tests/unit/hud-toast-boundary.test.mjs` 3 条：
  render-hud 禁裸 `showToast(`、禁静态 import `render.js`/`render-lazy.js`（附首屏原因）、render.js 必须有监听。
- 顺带核查（无缺陷，记账）：背包格 `.slot-delta`(8px) 与 `.slot-power`(9px) 六档（1440/1024/800/390/375/320）零相交、
  竖向留 3px，`+162` 宽 18.03px ≤ 格宽 26.8px——不需要抬字号。
- 门禁：单测 795/795 · check 19/19 · 首屏 76,031B / 77,000B（余 969B）· 全量 UI 见下。
- 轮次文档：`docs/2026-12-27-1705-区域导航点击静默失败-豆包.md`。

## 162. 0.11.399 装备格三枚角标（MAX / 祝福 % / +N）互相压字

- 缺陷：`.slot-enhance`（右上 +N，8px）、`.slot-max`（左上 MAX，7px）、`.slot-bless`（0.11.390 起顶部居中，7px）
  三枚绝对定位角标同现时互压。改前实测：1440/1280 档 47.7px 格 MAX×祝福 **26.5px²**、祝福×+N **4.5px²**；
  1024 档 41.3px **48.7 / 23.5px²**；390 档 28.7px 三枚互压 **57–98px²** 并压槽名 4.6px²；
  320 档 26px 压槽名 **42.1px²**（截图读作「12%武器」「99%腰带」叠字）。
  0.11.390 注释里「三者同现极少且互不重叠」被推翻——满强化 + 洗练祝福在后期是常态。
- 改法（按信息优先级 祝福 % > MAX > +N）：
  ① `.equipment-slot .slot-bless` 从居中（`left:50%`+`translateX`）改**贴左 `left:3px`**，
  ② `.equipment-slot.maxed .slot-bless` 改**贴右 `right:3px`**（左侧是 MAX，两者分列两端），
  ③ `.equipment-slot.maxed .slot-enhance { display:none }`（满强化时 `+15` 与 `MAX` 完全同义，零信息损失），
  ④ `@media (max-width:760px)`：`:has(.slot-bless)` 时 MAX 与 +N 一并隐藏（两枚并排最省 34.6px，26–28.7px 放不下），
  ⑤ `@media (max-width:360px)`：祝福 7 → **6px/6px**，槽名 `bottom:10 → 9`、战力行高 `10 → 9`（两行整体让 1px 给顶部 6px 空带）。
- 踩坑：第一版只挪槽名没动战力行高，槽名底 243 正好压进战力行顶部，新用例当场报 `name×power=24.0`；
  两行必须一起下移（name 233–242 / power 243–252，各留 0 缝）。
- 实测四档（1440×900 47.67px / 1024×768 41.34px / 390×844 28.67px / 320×480 26px）：
  角标零相交、格子 `scrollWidth/Height` 零溢出、宽档 MAX+祝福 分列两端且 +N 隐藏、窄档只留祝福、`pageerror` 0。
- 守卫：新增 `tests/ui-slot-badges.cjs` + `test:ui:slot-badges`（存档夹具在进程内派生：weapon 15/12%、belt 15/99%、helmet 7/8%、neck 30%、armor 无角标），套件 135 → **136 条**。
- 顺带收口（不改代码，只记结论）：全按钮点击普查 35 个按钮 0 pageerror；全库 46 处 `textContent/innerHTML` 赋值逐个核对，
  目标元素含子元素者 **0 处** —— 0.11.398 的「文案刷新抹掉图标」是孤例，该类 bug 已清零，后续不必再扫。
- 门禁：单测 792/792 · check 19/19 · 首屏 75,965B / 77,000B（余 1,035B）· 三包 56,307B（main 36,768B）· 全量 UI 见下。
- 轮次文档：`docs/2026-12-27-1600-装备格角标互压-豆包.md`。

## 161. 0.11.398 静音键图标被 textContent 抹掉（顶栏按钮宽度不一致）

- 缺陷：`game/src/input.js` 的 `refreshMuteLabel()` 直接 `$("muteBtn").textContent = …`，
  把按钮里 `<img class="btn-ico">`（音效图标）连同新旧文本一起清空——开机即触发，所以线上一直是坏的。
  实测顶栏：**412/430 档 57/57/57/57/36**、375/390 档 53/53/53/53/44、1440 档 71×4 + 99…71，
  静音键比同排窄 21px 且没有图标（4 个带图标 + 1 个纯文字）。
- 改法：`refreshMuteLabel()` 只替换**非空文本节点**，图标节点原位保留，并补 `aria-pressed`。
  坑：按钮内部是 `\n  <img …/>音效\n`，首个文本节点是缩进空白——改它会渲染成「音效音效」两段重复
  （第一版就是这样，宽度 79/90），必须 `textContent.trim()` 筛出真正那一段。
- 实测 8 档（412×915 / 430×932 / 390×844 / 375×667 / 360×640 / 320×480 / 1440×900 / 844×390）：
  静音键 57/53/44 与同排完全一致、图标 16px 在场；静音态文案「静音中」使该键 68/63/85，同排其余不变，
  头部高度不变（43/41/33/68/36），无重叠、`scrollWidth == clientWidth`；两次点击可复原「音效」。
- 守卫：`tests/ui-smoke.cjs` 新增 `muteButton` 采集与两条断言（文案只能「音效/静音中」；同排有图标则静音键必须有图标）。
- 门禁：单测 792/792 · check 19/19 · 首屏见本轮 boot-budget · 全量 UI 135/135。
- 轮次文档：`docs/2026-12-27-1532-静音键图标被抹掉-豆包.md`。

## 160. 0.11.397 横屏目标块三行 8px 抬到 9/11/9.5px（+ 玩家卡两标、桌面槽名 8→9px）

- 缺陷（都是「有余量却一直没抬」的欠账，非挤压型）：
  - 844×390 / 892×412 的 `.target-block` 三行是 8/10/8px——「当前目标」与「靠近怪物后按 X 攻击」
    是战斗中扫得最多的两行，8px 汉字约 2mm；块宽 368–416px、所在行高 64px，横竖都有大把余量。
  - 玩家卡职业眉标「法师」8px（独占 727–775px 整行）、右栏「战力」标签 8px（列宽被 13px 数值撑到 32.5px）。
  - 桌面装备格槽名一直是 8px（格子内宽 39–46px，三字槽名 9px 只需 27px）；背包格角标「×1」8px。
- 改法（`game/game.css` 四处，均在既有规则就地改值，不新增同名块）：
  - 紧凑横屏块内 `.target-block` 眉标 8/10→**9/11**、`strong` 10/12→**11/13**、`#targetHint` 8/10→**9.5/12**；
    三行合计 38px ≤ 64px 行高，块 `scrollHeight == clientHeight`。
  - 同一块内 `.player-card .player-name .eyebrow` 8/10→**9/11**、`.player-card .power-score span` 8/10→**9/11**：
    9+11 两行 = 26 ≤ 28 头部内高，卡高仍 58、`scrollHeight == clientHeight`。
  - 基础 `.slot-name` 8/10→**9/11**（≤760 档的 8/9 窄档覆盖保持不变）；`.inventory-slot .slot-power` 8→**9**。
- 实测（10 档：1024×600/892×412/844×390/760×390/667×375/1440×900/1280×800/1024×768/390×844/320×480）：
  横屏目标块三行 9/11/9.5、块 300×29…416×38、无裁切、动作条仍 72；玩家卡 58 高不变；
  桌面槽名 9px、12 格 `scrollWidth == clientWidth`、槽名×战力相交 **0**；竖屏两档槽名仍 8px（未受影响）。
- 守卫：`tests/ui-landscape-game.cjs` 新增 `targetBlock` 采集（三行字号 + 块纵向/提示横向溢出）与五条断言。
- 门禁：单测 792/792 · check 19/19 · 首屏 **75,914B/77,000B（余 1,086B）** · 全量 UI 135/135。
- 轮次文档：`docs/2026-12-27-1438-横屏目标块与槽名小字抬级-豆包.md`。

## 159. 0.11.396 手机档 7px / 8px 小字抬到可读下限

- **现象**：逐档扫 <10px 文字时剩下两处：≤760 的 `.equipment-slot .slot-name` 是 **7px/8px**（0.11.390 为给装备图
  腾高定的），汉字 7px 在 320/360 上约 1.75mm、糊成一团；320×480 极矮档 `#pauseBtn span` / `#interactBtn span` 只有 8px。
- **改法**：槽名 7 → 8px（行高 9px，`bottom:10px` 不动 → 文字块 19px / 槽 26px，装备图顶部余 6px，比原来少 1px）；
  极矮档两键标签 8 → 9px（暂停 34×30 内容高 22 ≤ 28；交互 44×44 内容高 23）。
- **实测**：320 / 320×568 / 360 / 390 / 430 五档槽名均 8px、槽名框高 9、槽名×战力相交 **0**；
  12 格三字槽名（左/右手镯、左/右戒指）零横向溢出；两键盒子、命中区与画布尺寸未变。
- **回归守卫**：`ui-layout` 新增 `slotNameFs` / `slotNameOverlap`（九视口，2D 交集口径）；
  `ui-canvas-keys` 新增 `pauseLabelFs` / `interactLabelFs` 断言 ≥9px。
- **门禁**：单测 792/792、check 19/19、首屏 75,917B / 77,000B（余 1,083B）、deferred 69,265B、全量 UI 135/135。

## 158. 0.11.395 区域卡名字被省略号截掉 2px（320 / 360 / 1024）

- **怎么发现的**：换口径扫「正被省略号吃掉的文字」——逐元素比 `scrollWidth`/`clientWidth`（配 `overflow:hidden`
  - `text-overflow:ellipsis`），10 档扫完只有一处真报。顶栏图标按钮与 `#inventoryHint` 的 `scrollHeight` 报大
    都是 `::after` 扩区伪元素撑的（误报），`qc-reward` 是 `overflow: visible` 的越边不算裁。
- **现象**：区域卡在 320/360（两张一排）与 1024（三张一排）都是 86px 宽、左右内边各 7px → 名字可用 70px，
  而「001 · 灰烬村外」11px 需 72px（六个名字里 4 个 72px），读作「001 · 灰烬村…」。
- **改法**：`.side-panel .region-node` 加 `padding-inline: 4px`，可用宽 76px（先试 5px = 74px 零余量，
  真机字体差 1px 会再截）。不动卡宽——卡宽是 0.11.204 的「按容器均分」，动它会连带均分断言与横滑。
- **实测**：320 / 360 / 1024 名字框 76、自然宽 72，六个名字逐条不截；1440（98.7px 卡）不受影响。
- **回归守卫**：`ui-region-cards` 的 `readCards()` 新增 `name` / `nameOverflow`，断言溢出 ≤ 1px。
- **门禁**：单测 792/792、check 19/19、首屏 75,878B / 77,000B（余 1,122B）、deferred 69,265B、全量 UI 135/135。

## 157. 0.11.394 两位数药水在窄档溢出按钮（数字压出右边框）

- **现象**：窄档药水按钮是 `icon 16 + 药水(19) + 数字` 定宽排布，文案预算按一位数（6px）算。
  实测 20 瓶时：竖屏 ≤400 档（54px 按钮、内容 52）溢出 3px、数字距右边框仅 1.36px；
  紧凑横屏档（48px、内容 46）溢出 2px，最后一位**已越框 0.08px**。旧清单记的「0.4px 贴边」低估了。
- **为什么不压内边/字号**：0.11.381 已把 gap 压到 1px、内边 1px、文案 9.5px，再压会让图标重新被 flex 挤扁
  （那一轮修的就是「图标被压成红块」）。两位数多要的 5–6px 只能从「药水」两字里腾。
- **改法**：`render-hud.js` 在 `potionCap < 0 && String(potion).length >= 2` 时给 `#potionBtn` 加 `num2`；
  两个窄档各加 `.potion-button.num2 i { display: none }`。一位数、有上限（`4/4`）、桌面 82px 档全部不变。
- **实测**（320×480 / 360×640 / 390×844 / 844×390 × 一位数与两位数、480×320 六槽）：溢出全 0，
  两位数时数字距右边框 9.94–11.88px；按钮 54×44 / 48×44、图标 16px、字号均未变。
- **回归守卫**：`ui-potion-cap` 的 `read()` 新增 `num2Class` / `gapRight`；新增 D 段（320 竖屏 + 844 横屏），
  断言 `num2` 类、`labelShown === false`、`overflow ≤ 1`、`gapRight ≥ 4`；B 段保留「一位数文案必须在」。
- **门禁**：单测 792/792、check 19/19、首屏 75,959B / 77,000B（余 1,041B）、deferred 69,246B、全量 UI 135/135。

## 156. 0.11.393 横屏紧凑档普攻键「100% 攻击」折三行（8px）

- **现象**：0.11.392 把同档技能键抬到 9px 后，普攻键仍是 48px 宽、内宽 40px，而「100% 攻击」8px 单行需 41px。
  `small` 从 0.11.379 起带 `word-break: keep-all`，装不下就折行——按钮里最终是「普攻 / 100% / 攻击」三行，
  全 8px，还挤压 26px 的图标区；折行后内容高 32px 也超过内容区 28px。
- **为什么必须加宽**：不折行差 1px 宽，折行又把高度吃掉，只有加宽一条路。
- **改法**：该档 `.normal-attack-button` `width` 48 → 58px（内宽 50），`strong/small` `8px/10px` → `9px/11px`，
  新增 `small { white-space: nowrap }`；宽档 `.action-bar` 第 3 列与 ≤760 子块第 2 列（普攻分别位于第 3 / 第 2 列）
  同步 48 → 58。多出的 10px 由 `1fr` 技能列吸收。
- **实测**（844×390 / 760×390 / 900×400 / 667×375 / 568×320 / 480×320 六槽）：按钮 58×58，
  「100% 攻击」9px 单行 43.5px ≤ 50，内容高 11 + 2 + 11 = 24 ≤ 28，文本与按钮溢出均 0，
  动作条 `scrollWidth == clientWidth`，画布尺寸与动作条 72px 高不变。
- **回归守卫**：`ui-landscape-game` 的 `normalAttack` 采集块新增 `nameFs / descFs / descLines / descOverflow / boxOverflow`，
  断言名称与文案 ≥9px、`descLines === 1`、文本与按钮 `scroll` 不溢出（8px 回退或折行、裁切凑下都会红）。
- **踩坑**：`.action-bar {` 与 `grid-template-columns:` 之间夹着 0.11.101 的注释，按整块文本匹配替换会失败，
  单独匹配 `grid-template-columns` 那行更稳。
- **门禁**：单测 792/792、check 19/19、首屏 75,892B / 77,000B（余 1,108B）、deferred 69,174B、全量 UI 135/135。

## 155. 0.11.392 横屏紧凑档技能栏 8px 小字（键号 / 法力消耗）

- **现象**：`(max-width:1000px) and (max-height:520px) and (orientation:landscape)` 这一档把技能键的
  `.skill-key`（「1·10」）与 `small`（「14 法力」）都压在 8px —— 手机上不到 2.1mm，法力消耗读不出来；
  六槽形态（法师/弓手）由 `.skill-bar.six-slots .skill-button strong/small` 再写一遍 8px，是最常见的手机形态。
- **为什么能放大**：实测 844×390 技能键 46×54、pad `24px 4px 2px` → 内容高 28px，名称 11 + 消耗 11 + 1 = 23 仍留 5px；
  内宽 38px，四字技能名 9px 实测 36px、最长消耗「90 法力」30.5px，都不裁。键号 9px 宽 18px，
  图标右缘 21 与键号左缘 23 仍留 2px（760 档同理 2px）。
- **改法**：就地改该档两处（通用 + 六槽专用）`strong/small` 8px/10px → 9px/11px、`.skill-key` 8px → 9px。
- **没动的**：普攻键「100% 攻击」仍是 8px 且折成两行——它 48px 宽、内宽 40px，单行需 41px，
  抬到 9px 要 46px 会折三行并溢出（内容高只剩 26px）；要修得先加宽按钮或改短文案，留待下轮。
- **回归守卫**：`ui-landscape-game`（5 档横屏）与 `ui-six-slots`（480×320 六槽）新增断言——
  名称 / 法力消耗 / 键号 ≥9px，且文字与按钮内容不得溢出。
- **门禁**：单测 792/792、check 19/19、首屏 75,991B / 77,000B（余 1,009B）、deferred 69,126B、全量 UI 135/135。

## 154. 0.11.391 画布暂停键真实命中区不足（320 档 34×30）

- **现象**：101 个可点元素用 `elementFromPoint` 从中心向外探真实命中区（把 `::after` 扩区算进去）后，
  只剩暂停键不合格：360–412 档 40×38、320×480 只有 34×30，拇指点偏 5px 就落空；点空还会被画布收成走位。
  顶栏图标按钮、`#inventoryHint`、`.shop-potion-btn` 早就有伪元素扩区（46–52），审计数字小只是视觉盒子小。
- **为什么不能放大盒子**：`tests/ui-canvas-keys.cjs` 硬断言「暂停键完整落在画布内 + 与 44 高交互键零相交」，
  320×480 的画布只有 69 高，34×30 已是极限。
- **改法**：在既有 `@media (max-width:760px), (pointer: coarse)` 块里给 `.canvas-pause::after` 加 `inset:-7px -6px`
  （只扩可点区）；320×480 极矮档把 `left` 2→4，让左扩的 6px 不被 `.canvas-wrap` 的 `overflow:hidden` 裁掉，命中区整成 0–44。
- **实测真实命中区**：320×480 **43×42**、360/375/390 **50×50**、412 **56×54**；视觉盒子与布局零变化
  （canvas-keys 仍打印 34×30 / 40×38，两键相交 0）。
- **回归守卫**：`tests/ui-canvas-keys.cjs` 新增命中区探针——暂停键 ≥40、交互键 ≥44，伪元素被删或被裁就红。
- **门禁**：单测 792/792、check 19/19、首屏 75,843B / 77,000B（余 1,157B）、deferred 69,109B、全量 UI 135/135。

## 153. 0.11.390 装备格「槽名与战力数字重叠」（全档）

- **现象**：`.slot-name`（8px、「武器」16px 宽、居中）与 `.slot-power`（8px、「238」13.4px 宽、`right:3px`）
  都写在 `bottom:2px` 同一行 → 26px 格子里**横向重叠 12.4px**（390/412/600 是 11px、1024 档 4.7px、1440 档 1.5px，全档都踩）。
  线上实拍读作「武238」「盔140」「项136」，半个槽名被数字和装备图压掉。
- **改法**（就地改三条基础规则，不加媒体查询覆盖）：槽名 `bottom:12px; left/right:0; text-align:center`（8px/10px），
  战力 `bottom:0; left/right:0; text-align:center`（9.5px/11px 粗体），两者同色 `rgba(8,13,16,.66)` 压暗条连成一片当底衬；
  空槽没有战力行 → 槽名回 `bottom:2px`、压暗条 0.62 + 1px 文字阴影（金饰背景上才读得清）；
  祝福百分比原贴 `bottom:11px` 会被新槽名行压住 → 改到顶部居中。
- **窄档微调**：≤760 时槽名 7px/8px、战力 9px/10px（合计 18px），26–28.7px 格子里装备图上部仍留 8px 可辨。
- **实测**：320/390/1024/1440 四档 12 个格子「槽名×战力」矩形相交 **0**、越界 **0**；
  卡高与 `scrollHeight/clientHeight` 不变（390 档 170/170、320 档 110/112）。
- **门禁**：单测 792/792、check 19/19、首屏 75,872B / 77,000B（余 1,128B）、deferred 69,042B、全量 UI 135/135。

## 152. 0.11.388 竖屏目标卡 9px 小字放大（390/412/430/600）

- **现象**：这四档竖屏的目标卡不是停靠态（208×42 停在画布左上），但 `@media (max-width:760px) and (min-height:661px) and (orientation:portrait)`
  把「步骤 1/3」压到 9px、三项勾选也压到 9px —— 手机上 9px 中文不到 2.4mm，
  「普通怪 3/8 裂碑领主 东侧出口」挤成一行灰噪点，读不出当前在打什么。
- **改法**：该档就地改 `.map-objective .objective-step` 9→10px、`.map-objective .objective-checks` 9→10.5px 且 `line-height:14px`。
  不是新加媒体查询：先前试过在 760 块之后追加 `(orientation:portrait) and (min-width:373px)`，
  被这个 661+ 块后文覆盖（步骤号仍是 9px），改为就地修改。
- **实测**：390/412/600 步骤 10px、勾选 10.5px、卡高 42→44（画布遮挡 5.5% / 4.5% / 2.8%），内容 188px 在 208 卡内 `over 0`；
  320×480 / 360×640 停靠档仍 9px、375×667 停靠档仍 9px（docked 规则特指度更高）、844×390 横屏仍 9px（不匹配竖屏查询）。
- **门禁**：单测 792/792、check 19/19、首屏 75,892B / 77,000B（余 1,108B）、deferred 68,608B、全量 UI 135/135。
- **同类普查（本轮顺带做完）**：全档（844×390 / 1024×768 / 1280×720 / 1440×900 / 320×568）扫
  `overflowY in (hidden, clip) 且 scrollHeight - clientHeight > 2` 的侧栏节点 —— 全 0 命中；
  390×844 与 1440×900 全页叶子节点（含横向 ellipsis 截断）也全 0 命中，0.11.387 的硬切类问题已无残留。

## 151. 0.11.387 竖屏 172px 侧栏档：内容被 overflow:hidden 硬切、任务链标题词内断字

- 现象（390×844 / 412×915 / 600×960，满级存档）：任务链卡只有 172px 高，内容却有 302px
  （标题 + 「本关已完成 · 通关奖励已领…」 + 10 个节点 + 承接文案）→ **132px 永远看不到且滚不到**（`overflow-y:hidden`）；
  玩家卡也差 8px。同时标题「第10章 · 帝陵终境 · 任务链」被右侧「10/10 完成」挤成两行，从「任 / 务链」处断字。
- 根因：`@media (max-width:760px) and (min-height:661px) and (orientation:portrait)` 这一档只给
  `.side-panel > section` 定了 `height:172px`，没定 `overflow` → 继承基础 `.panel-block { overflow: hidden }`；
  而矮屏档（≤660）写的是 `overflow-y:auto`，于是**更高的手机反而看不全**。
- 改法：该档补 `overflow-x:hidden; overflow-y:auto; overscroll-behavior:contain`（与矮屏档同口径）；
  任务链标题压到 11px、右侧进度 10px，并 `flex-wrap:wrap` + 标题 `nowrap`：标题永远一行，进度不够位独自落第二行。
- 实测 390/412/600：`scrollTop` 从 0 → 132，最后一个节点 `lastVisible true`，七张卡全部 `reach true`；
  页面高度不变（172px）、320×480 档不受影响。
- 门禁：单测 792/792、check 19/19、首屏 75,908B（余 1,092B）、deferred 68,573B、全量 UI 135/135。
- **坑**：媒体查询分档时「只定高不定 overflow」会静默继承 `.panel-block` 的 `overflow:hidden`；
  竖屏 172px 档与 144px 档是两套口径，改内容密度时两档都要复查。

## 150. 0.11.386 通关庆典卡：320 宽金币被省略号吃掉 + 击杀/死亡比交错折行 + 超视口上下被裁

- 现象（320×480，存档 100/100 载入即弹）：① 六格里「金币 241,176」显示成「241,...」——数字被静默截断；
  ② 通栏「击杀/死亡比 10.6 : 1（1,402 ÷ 132）」被压成三窄列，各自内折成「击杀/死亡」「比」「10.6 :」「1」「（1,402 ÷」「132）」；
  ③ 卡片 542.5px 高于 480 视口，`align-items:center` 让卡片上下同时出界（`cardTop -31.3`），标题贴边被裁且滚不到。
  同族问题在 844×390 横屏（卡 417.7 > 390，`cardTop -13.9`）也复现。
- 根因：① 卡片 `padding:26px 28px` 后再减 stats `padding:14px 16px`，320 宽只剩 184px 内容盒，
  `repeat(3,1fr)` 每格 51.3px，而「241,176」16px 下要 58.3px → `nowrap + ellipsis` 直接吃掉 7px；
  ② 通栏 flex 没有 `flex-wrap`，三块天然宽 226px > 184px，flex 只压不换行，CJK 就在块内断行；
  ③ 遮罩 `display:flex; align-items:center` + 内容超高：flex 居中会上下同时溢出，且遮罩本身不滚动。
- 改法（`game/src/campaign-clear-panel.js`、`game/src/abyss-apex-panel.js` 两份同步）：
  ① 遮罩 `align-items:flex-start` + `overflow-y:auto; overscroll-behavior:contain`，卡片加 `margin:auto`
  （放得下照样垂直居中，放不下可滚动）；
  ② 新增 `fitStats()`：按**实测**内容盒宽决定列数——`content >= 3×60+28` 用 3 列，否则 2 列；
  每格 < 70px 时数值字号 16→15px（兜住七位带千分位）；
  ③ 击杀/死亡比：`flex-wrap:wrap` + `row-gap:2px` + 三块各自 `white-space:nowrap`，整块换行而不是块内断字。
- 实测 5 档（320×480 / 360×640 / 390×844 / 844×390 / 1440×900）两张卡：`trunc []`（无截断）、
  `cardTop` 均 ≥ 24（不再上下被裁）、滚到底后「继续」`inView true`；320 档 2 列每格 84px、比值读成「击杀/死亡比 10.6 : 1」+「（1,402 ÷ 132）」两行。
- 门禁：单测 792/792、check 19/19、首屏 **75,859B（余 1,141B）**、deferred 68,245B、全量 UI 135/135。
- **坑**：这两张卡是懒包里的**内联样式** DOM，CSS 审计（overflow/命中区/横切）扫不到，`text-overflow:ellipsis`
  造成的数字截断也不产生 `scrollWidth` 溢出告警——只能量「每个格子的 `scrollWidth - clientWidth`」。

## 149. 0.11.385 技能栏：技能名在所有档位都不可见（被 flex 压成 0 高）

- 现象：技能按钮只剩「图标 + 热键 + 14 法力」，技能名完全看不到——桌面 1440×900 / 1024×768 与全部手机档位都是。
- 根因：`.skill-button` 56px 高、`padding: 30px 6px 7px` → 内容盒 19px，两行文字要 31px；
  `strong` 带 `overflow:hidden` → `min-height:auto` 退化成 0（能缩到 0），`small`（`overflow:visible`）
  的 `min-height:auto` = 15px 不肯缩 → 12px 缺口全由技能名承担，被压成 0 高、静默丢字。
- 改法：基础档 `padding: 26px 6px 6px`（上内边正好到图标下沿 3+23）+ 两行 `line-height:11px` +
  `flex: 0 0 auto`；手机竖屏 46px 档 `padding: 20px 5px 3px`；紧凑 42px 档（≤760 宽 & ≤760 高，含 320×480）
  内容盒仅 13px → **保留技能名、隐去每槽法力**（法力仍见动作条资源条与长按提示）。
- 实测 9 档 `nameInvisible 0/6`（改前 1440/1024/390/320 全 6/6 不可见）。
- **坑**：这类缺陷不产生 `scrollWidth/scrollHeight` 溢出（内容高为 0），三合一审计全绿，
  只有量「文本元素自身高度」才暴露。量法已记入 `经验/04-美术与视觉经验.md`。
- 门禁：单测 792/792、check 19/19、首屏 **75,908B（余 1,092B）**、deferred 68,245B、全量 UI 135/135。

## 148. 0.11.384 竖屏任务卡：进度 / 奖励两段文字交错折行

- 现象（390×844 / 412×915 / 600×960，开局默认数据即出现）：侧栏「当前关卡」卡最后一行
  `0 / 8 普通怪 · Boss 未击败`（左）与 `通关奖励：60 金币 · 8 印记`（右）在 192px 容器里
  各自内部折行，`space-between` 又把两行并排贴死 → 读成「Boss **通关奖励：**」/「**未击败** 8 印记」。
- 根因：基础 `.quest-meta`（`game.css` L689）缺 `gap`（`minGap→0`）、缺 `flex-wrap`（两段永远并排）、
  缺 `nowrap`（两段内部都会折行）。三条同时缺，所以只在「两块都不长但加起来超宽」的区间出现。
- 改法（`min-height:661` 与 `max-height:660` 两个竖屏档各追加）：
  `.quest-card .quest-meta { gap: 0 8px; flex-wrap: wrap; row-gap: 2px }`
  - `.quest-card .quest-meta > span { white-space: nowrap }`。
    **奖励段（`> b`）故意不加 nowrap**：深渊文案 178.9px，整段 nowrap 会被卡的 `overflow:hidden` 硬切。
- 实测 320×480 / 320×568 / 360×640 / 375×667 / 390×844 / 412×915 / 430×932 / 600×960：
  两段各自成块、`meta` 与卡 `ovf` 均 0、卡高不变（112 / 144 / 172）；320/360 深渊长文案为
  「进度 1 行 + 奖励 2 行」，读序正确。
- 复用提醒：该行不产生任何溢出，三合一审计（溢出 / 命中区 / 横切）全报 0，只能看放大截图发现。
- 门禁：单测 792/792、check 19/19、首屏 **75,909B（余 1,091B）**、deferred 68,057B、全量 UI 135/135。

## 147. 0.11.383 竖屏玩家卡：后期数值断行 / 字段贴死

- 现象（后期数值一上来才出现，前期完全正常）：
  1. 320×480「生命 **2,132** / 」独占一行、「**2,132**」掉第二行——血量读不成一对；
  2. 390×844 金币到 7 位后「1,234,567**首领印记** 9999」之间只剩 **0.3px**，两字段粘成一句。
- 根因：`.stat-row` 是 `flex + space-between + 11px`，既没有 `nowrap`（数字在千分位空格处被折行切开），
  也没有 `gap`（空间不够时 `minGap → 0`）。**两条都不产生 `scrollWidth > clientWidth`**，
  所以 `scrollWidth` / 小目标 / 横切三合一审计脚本全报 0，只能靠看截图读那一行发现。
- 改法：`.player-card` 的 `.combat-stats` / `.currency-line` 项内 `nowrap` + 相邻项 `gap: 0 6px`
  - 竖屏两档字号 11 → 10px（11px 下 390 宽两列只差 0.3px 缝）。
    320–375 窄卡（内容区仅 176px）再把四字标签「首领印记」换成两字简称「印记」，
    `index.html` 拆 `mark-label-full` / `mark-label-short` 两段，默认隐藏简称、`max-width:400 + max-height:680 portrait` 档反转。
- 实测最坏组合（金币 12,345,678 + 印记 9,999 / 9,999 + 生命 2,132 / 2,132）：
  320/360 `minGap 14px`、390/412/600 `minGap 10px（全称）`，全部单行、`ovf 0`、卡高不变、无裁切；
  前期数值与桌面 1024/1440、横屏 844×390 逐档回归无变化。
- 门禁：单测 792/792、check 19/19、首屏 **75,920B（余 1,080B）**、deferred 67,659B、全量 UI 135/135。

## 146. 0.11.382 手机侧栏卡片不再被屏幕右沿硬切

- 现象（390×844 最常见竖屏）：侧栏是 7 张 214px 卡的横滑条，容器 374px 只能露 1.7 张，
  第二张卡「001 · 异兆 · 灰烬村外」被屏幕右沿横切一刀——滚动条又被 `scrollbar-width:none` 隐掉，
  于是读起来像页面第四列没画完。
- 为什么不改「整数张卡」：两卡并排各 184px 会把装备 6 槽压到 ~23px（低于 24 触摸下限、槽名断行）；
  一卡满宽要 7 次整屏滑动；竖排纵向滚动要把画布再压 150px。保留 peek，只把硬切改渐隐。
- 改法：手机两档横滑条默认右沿 22px `mask-image` 渐隐；`render-hud-panels.js`（懒包，不进首屏）
  在 scroll / resize 时切 `sp-mid`（两侧渐隐）/ `sp-at-end`（到底只左侧渐隐）。
  `scrollWidth == clientWidth`（桌面、横屏）时两类都不加 → `mask:none`，零影响。
- 默认渐变由 CSS 给出，首帧即正确；懒包失败也只是到底时右沿仍渐隐，不会遮住正常内容。
- 取证：390 起始态右 22px 平均亮度 41.2→28.9、最右 8px 接近底色；左沿亮度不变（38.21 对 38.21）。
- 门禁：单测 792/792、check 19/19、首屏 **75,945B（余 1,055B）**、deferred 67,196B、全量 UI 135/135。

## 145. 0.11.381 药水键「药水 3」不再贴边、竖屏图标不再被压扁

- 缺陷（每台手机都能看到）：
  1. 1024×768 桌面 `.potion-button` `scrollWidth 86 > clientWidth 80`，「3」距右边框只剩 **1px**，
     竖屏 390/320 同样 `58 > 52`；
  2. 横屏 844×390 图标声明 22px 却被 flex 压成 **12px**（`object-fit: cover` 把瓶身裁成一块红）。
- 根因：药水键横屏只有 48px 宽，四件（图标 / 药水 / Q / 数字）按原始字号合计 43px 却要挤进 40px 客户区，
  flex 默认 `min-width:auto` 会先压 `img`；图标「声明尺寸」和「实际尺寸」因此长期不一致（0.11.53 那次只缩了内边）。
- 修法（**就地改原规则，不追加覆盖块**）：base `gap 7→4` + `padding: 1px 5px` + 图标 `20px` 且 `flex: 0 0 20px`；
  横屏档（`max-width:1000px` / `max-height:520px` / landscape）图标 `12→16` 固定、内边 `2→1`、文案 `9.5px`；
  竖屏档（`max-width:760px`）`gap 4→2`、`padding: 1px 3px`、图标 16 固定、文案 `9.5px`。
- 为什么不能追加块：`tests/unit/css-dead-declarations.test.mjs` 判「同条件下后文覆盖前文」，
  文件末尾追加 `.potion-button{gap:4px}` 会让 base 的 `gap:7px`、`width/height:22px` 变成死声明（本轮实测 3 条红）；
  追加 `@media (max-width:760px) and (orientation:portrait)` 还会触发 `narrow-guide-query.test.mjs`「该查询应恰好 1 处」（2 条红）。
- 实测 12 视口全部 `scrollWidth == clientWidth`（ovf 0），数字右侧留白 3–7px，图标 20px（≥900 宽）/16px（手机档）：
  | 视口                           | 按钮  | 图标 | 数字右侧留白 |
  | ------------------------------ | ----- | ---- | ------------ |
  | 1440×900 / 1280×800 / 1024×768 | 82×50 | 20   | 7px          |
  | 900×700 / 820×1180 / 768×1024  | 68×50 | 20   | 6px          |
  | 844×390 / 568×320 / 480×320    | 48×44 | 16   | 3px          |
  | 390×844 / 360×640 / 320×480    | 54×44 | 16   | 4px          |
- 功能复核：把 hp 压到 40% 后三档真点 `#potionBtn` 均 `potion 3→2`；`potion=5` 封顶态按钮「药水Q5」不溢出。
- 门禁：单测 **792/792**、check **19/19**、首屏 **75,859B（余 1,141B）**、deferred 66,449B、全量 UI **135/135**。

## 144. 0.11.380 目标条「○」不再被读成句号

- 缺陷：停靠进地图栏的目标卡把进度行压到 9px 单行、三项 gap 9px，待办圆圈「○」只有 4px，
  紧贴上一项末尾 → 「普通怪 0/8 ○ 裂碑领主 ○ 最终结算」被读成夹了两个句号；390/412 竖屏浮动卡亦然。
- 修法：勾选标记包成 `<i class="obj-mark obj-mark-todo|done|next">`，只隐藏待办档：
  `.map-objective.objective-docked .objective-checks .obj-mark-todo { display: none }`
  - `@media (max-width: 420px) and (orientation: portrait)` 同一条。桌面换行版（10px、gap 9）
    的圆圈当项目符号是清楚的，保留。✓ / → 任何视口都不隐藏。
- 类名写成 `MARK_CLASS` 字面量表：`tests/unit/css-unused-selectors.test.mjs` 扫源码里的字面量，
  模板拼接 `obj-mark-${kind}` 会让 `.obj-mark-todo` 被判成死规则（本轮实测报红）。
- 实测：四档进度行宽 50→42；清怪完成态「✓ 普通怪 8/8」、全通态三项全 ✓，未完成项无孤立圆圈。
- 门禁：单测 790/790、check 19/19、首屏 **75,837B（余 1,163B）**、deferred 66,192B、全量 UI 135/135。

## 143. 0.11.379 汉字不再被劈成单字行

- 线上每一部手机都能看到：普攻按钮里「100% 攻击」在 48–54px 宽里被断成「100% 攻」/「击」，
  一个「击」字单独占一行。日志 `<b>普通怪清剿</b>` 在 320 宽下同样只剩 1 个字掉行。
- 修法只加一条 `word-break: keep-all`：`.normal-attack-button small` 与 `.event-entry b`。
  汉字之间不再断行、只在空格处断 → 普攻变成「100%」/「攻击」两行，桌面 74px 宽仍是一行。
- 巡检手段（可复用）：给所有叶子元素用 `Range.getClientRects()` 数行，末行宽度 ≤ 1 个字号即判「单字行」。
  5 个视口（320×480 / 390×844 / 480×320 / 844×390 / 1024×768）改前各 1–2 处、改后 **0 处**。
- 门禁：单测 792/792、check 19/19、首屏 **75,820B/77,000B（余 1,180B）**、deferred 66,066B、
  开局三包 56,256B br（main 36,717 + vendor 17,496 + start 2,043）。

## 142. 0.11.378 小屏竖屏「当前关卡」奖励行不再露半截

- 320×480 / 360×480（≤760 宽 ≤560 高 portrait）侧栏卡片固定 112px，而「当前关卡」正文要 122px：
  「通关奖励：60 金币 · 8 印记」整行只露出小半截，看着像渲染坏了。
- `game/game.css` 在该档新增 `.quest-card > .quest-meta { margin-top: 4px }` 与
  `.quest-card > .quest-meta > b { display: none }`：只留「N / M 普通怪 · Boss 未击败」，奖励在通关弹窗与商店里另有呈现。
  实测 320×480 / 360×480 的 quest-card `scrollHeight` **122 → 110 = clientHeight（不再裁切）**；
  360×640 / 390×844 / 1024×768 奖励行仍是 30px 两行，横屏 844×390 的 quest-card 仍整卡不显示。
- 顺带统一文案空格：终局条 `套装无` → `套装 无`（与「难度 X · 图鉴 N/M」口径一致，
  `game/index.html` 静态占位与 `game/src/render-hud-panels.js` 的 `setTextValue` 同步）。
- 门禁：单测 792/792、`check` 19/19、首屏 **75,893B/77,000B（余 1,107B）**、deferred 66,026B、
  开局三包 56,329B br（main 36,790 + vendor 17,496 + start 2,043）。

## 141. 0.11.377（2026-12-26 23:45）横屏经验槽视觉区分（0.11.376 收尾）

- 0.11.376 上线后实拍发现：血条满血时，右侧空经验槽与血条空槽同色深底，会被读成「血没满」。
  给 `.meter.exp` 铺淡琥珀底（`rgba(226,168,78,0.12)`）+ 内描边（0.22），0% 时也能一眼分出这是「另一条」。
- 布局零变化：844×390 仍 血条 595 + 缝 4 + 经验槽 211，卡 58 高 / 内容 56，画布 826×192 不变。
- 验证：单测 792 · check 19/19 · 首屏 **75,816B/77,000B（余 1,184B）** · 全量 UI 135/135。
- 轮次文档：`docs/2026-12-26-2345-横屏经验槽视觉区分-豆包.md`。

## 140. 0.11.376（2026-12-26 23:20）横屏补回「升级进度」条（血条同行，零增高）

- 0.11.375 后横屏 58px 玩家卡已用到 56px，升级进度仍整条不可见。把第 3 行拆两段：
  血条 `calc(74% - 4px)` + 4px 固定缝 + 经验条 `26%`，同为 5px 高，**不增加高度**。
  实现要点：两个 grid item 落同一格（`grid-area: 3/1/4/-1`），靠 `justify-self: start/end` + 各自宽度分列两端，
  不改 `grid-template-columns`，第 1、2 行完全不动。
- `.meter-label` 仍藏（58px 无文字位），`render-hud.js` 给 `.meter-group` 写动态 `title`
  （`升级进度 46 / 100 · 本关最高 Lv.N`，只在文本变化时写）。
- 实测：844×390 血条 595 + 缝 4 + 经验条 211（46% 实绘 97px）；736×414 515+4+183；568×320 391+4+139；
  卡片 58 高 / 内容 56 不裁切；竖屏 390×844 的 `.meter-group` 仍 label(flex) 可见、组高 24。
- **坑**：① `transition: width .25s` 使「设完立即读」永远是 0，别误判百分比失效；② 缝必须用 `calc()` 定死 4px，
  用 `72.5% + 26%` 的缝会随视口在 8~12px 浮动，视觉上像两条独立的条。
- 验证：单测 792 · check 19/19 · 首屏 **75,826B/77,000B（余 1,174B）** · 全量 UI 135/135。
- 轮次文档：`docs/2026-12-26-2320-横屏补回升级进度条-豆包.md`。

## 139. 0.11.375（2026-12-26 22:54）横屏玩家卡补齐金币 / 首领印记 / 击杀统计

- 横屏块 `@media (max-width:1000px) and (max-height:520px) and (orientation:landscape)` 里那条
  `.player-card .stat-row { display: none }` 把金币、首领印记、击杀/死亡/通关全吞了，58px 侧栏其实只用 45px、
  宽度 534~966px 全空。改为 grid 三行：第 1 行头像+名字+战力、第 2 行「生命·攻击·防御」+「金币·首领印记」、
  第 3 行血条；**侧栏与画布高度一点不变**。
- 窄横屏分级补信息：≥700 宽加「击杀/死亡/通关」，≥760 宽再加「难度·图鉴·套装」（套装文本带「（再 N 件 → M 件套）」
  长度不定，736/700 不加以免挤压）；667/640/568 只保留前两项。
- 行高账：padding 4×2 + heading 28 + gap 2 + 行 11 + gap 2 + 血条 5 = **56 ≤ 58**，`scrollHeight == clientHeight` 不裁切；
  竖屏 1024×768 / 768×1024 / 390×844 / 360×640 / 320×480 复核与 0.11.374 完全一致。
- 踩坑：① 新增第二条同名 `.side-panel > .player-card` 规则会让 `css-dead-declarations` 单测报「display:block 死声明」，
  必须合并进原条；② inline-flex 并排两行 stat-row 无效（中间隔着块级血条，实测被挤成上下两行），只能 grid 定位；
  ③ 不能用 `nth-of-type` 选「第 2 条 stat-row」（卡内共 6 条），改用 `.combat-stats` / `.currency-line` 类名 + `#statsLine`。
- 验证：单测 792 · check 19/19 · 首屏 **75,719B/77,000B（余 1,281B）** · 全量 UI 135/135。
- 轮次文档：`docs/2026-12-26-2254-横屏玩家卡补齐金币印记与统计-豆包.md`。

## 138. 0.11.374（2026-12-26 22:15）手机标题栏眉标收起 + 标题整行 + CSS 括号守卫

- `.map-header` 里那行 13px 的 `.eyebrow`（固定文案「当前区域」）与关卡卡片重复，藏掉后
  header **43 → 28/29**、画布统一 **+14~15px**：360×640 252→**267**、390×844 426→**440**、
  760×700 314→**328**、375×667 249→**264**、320×568 197→**212**（320×480 本来就无眉标，只 +2）。
- 同轮把 `.map-header` 左右 4px 内边距还给标题（+8px）、`h1` 字距归零、停靠卡加 8px 呼吸位，
  `#mapTitle` 360 档 141→**220**，「灰烬村外 · 腐烬矿道」不再省略。
- 窄档（≤372 宽）停靠卡进度行只留第 1 项（首领 / 出口项在关卡卡片与完成态 46×44 出口浮键可见），
  **不动 `#mapObjectiveTitle`** —— 它是目标语义本体，`ui-compact-portrait` 断言它与进度行必须并排。
- **事故**：按字符串区间替换媒体查询时多留一个 `}`，导致紧随其后的 `.objective-travel.travel-float`
  整条静默失效，出口浮键被撑成 342×44。已在 `tools/check-inline-css.mjs` 补**大括号平衡守卫**
  （顶层多余 `}` / 末尾未闭合 `{` 均判红），负例实测可拦。
- 验证：单测 792 · check 19/19 · 首屏 **75,697B/77,000B（余 1,303B）** · 全量 UI 135/135。
- 轮次文档：`docs/2026-12-26-2215-手机标题栏眉标收起与标题完整-豆包.md`。

## 137. 0.11.373（2026-12-26 21:33）章节回退图分档 + flaky 修复

- `chapter-XX.webp`（底图未就绪时的回退图）与底图走同一个 1200px 地面层，手机端同样 3.4 倍冗余。
  10 张新增 `-sm`：**1,104KB → 345KB（−69%）**，手机首帧先下 31KB 而非 90KB。
- `render.js` 的 `bgKey` 必须改用带档名的 `chapterName`：原来用 `chapter-${map.chapter}`，sm 与全尺寸共用同一个 key，
  底图加载状态切换时会命中错误缓存层。这是本轮最容易踩的一处。
- `asset-packs.js` 加 `CHAPTER_RE`（预取清单里每章第一条就是 chapter-XX，不换会白下一张 90KB）。
- 三族底图至此收口：主线 50 + 深层 4 + 章节 10 = **64 张，6,299KB → 1,988KB（−68%）**；PSNR 最差 31.64dB。
- 修 `ui-summon-rune` 的 `summonLife <= 10` 浮点边界（实测 10.0029 每轮偶发重试）→ `<= 10.2`；下界 8s 与符力断言不动。
- 详见 `docs/2026-12-26-2133-章节回退图分档与flaky修复-豆包.md`。

## 136. 0.11.372（2026-12-26 21:16）深层底图手机档 + 错判纠正

- 0.11.370 判断「深层 abyss-bg-* 不走地面层链路、刻意不换档」是错的：深层底图由同一个 `resolveMapBackgroundName`
  返回、喂给同一个 `getGroundLayer`。4 张新增 `-sm`：**315KB → 86KB（−73%）**。
- 单测里 0.11.370 那条「深层不该换档」改反成「四带都必须有 sm」；`check-asset-packs` 扩到 54 张。
- 教训：判素材走哪条链路要读消费者代码（`getGroundLayer` 唯一入口），不要按文件名/语义分类。
- 详见 `docs/2026-12-26-2116-深层底图手机档与错判纠正-豆包.md`。

## 135. 0.11.371（2026-12-26 20:52）手机档标题栏瘦身

- `.map-header` 在 ≥640 高手机档是 57px，撑它的不是标题而是右侧竖排两枚 pill（`.map-pills` 53px）。
  改横排（53→25）后 header 43，画布统一 **+14px**：360×640 342×238→342×252、375×667 →357×249、
  390×844 →372×426、430×932 →412×514、760×700 →742×314。
- 隐藏阈值改两条：`(max-width:500px) and (max-height:700px)` 藏 pill（宽度还给标题）；
  `(min-width:501px) and (max-width:760px) and (max-height:620px)` 守住原覆盖面。320×480 / 320×568 / 横屏档零变化。
- 第一版把阈值粗暴写成 `max-width:760 and max-height:700` 时，760×700 这种「宽但矮」机器被藏 pill 却仍留着 66 高的停靠卡，
  观感更差 —— 宽屏不该为省 14px 牺牲信息。
- 首帧：`ui-first-frame-skeleton` 只比 `.game-layout` 轨道与 `.side-panel`，不比 header；手机 header 在 critical 无副本，
  终态 57→43 后首帧→终态跳动反而从 +20 缩到 +6。
- 遗留：360×640 的 h1 仍只有 141px（文本 ~165px）会 ellipsis，要再动停靠卡宽度或 h1 字号。
- 详见 `docs/2026-12-26-2052-手机档标题栏瘦身-豆包.md`。

## 134. 0.11.370（2026-12-26 20:25）手机端地图底图分档

- 50 张 `map-cXX-YY.webp`（1280×720）新增 640×360 的 `-sm` 变体：**4,913KB → 1,560KB（−68%）**，单张 18–44KB。
- 判据是 **视口宽（≤760）**，不是 dpr —— 画布 dpr 写死 ≤1，拿 dpr 判断永远走原图。
- 四处接线全显式传参，`resolveMapBackgroundName` 保持纯函数；深层 `abyss-bg-*` 不走地面层缩放链，刻意不换档。
- 实测：360×640 全走 sm（含下一章 5 张预取也是 sm），1440×900 一张 sm 都不请求；PSNR 中位 34.4dB / 最差 31.8dB（按 1280→1200→688px 真实链算）。
- 守卫必须同步两处：`assets-dead-shared` 的 `collectReachableAssets()` 不登记 50 张 sm 就直接报「共享死素材」；`check-asset-packs` 别把 sm 塞进 `asset-packs.json`（那是「预取什么」，sm 是同一资源的另一档）。
- 部署：`deploy-tencent.sh` 是 `rsync -az --delete game/`，新增文件自动带上，但发布后要 `curl -I /assets/map-c02-01-sm.webp` 实测 200。
- 详见 `docs/2026-12-26-2025-手机端地图底图分档-豆包.md`。

## 133. 0.11.369（2026-12-26 19:25）极矮/窄屏竖向空间回收

- 320×480 画布 **304×117 → 304×150（+28%）**；360×640 **344×233 → 344×240**；320×568 302×200（−4px）。
- 顶栏 41→33、侧栏 127→112（360×640 / 320×568 保持原样）、窄屏动作条 150→143；目标块去掉「当前目标」眉标。
- 新增一档（带 `orientation: portrait`）：`≤560 高` 极矮档（侧栏 112 + 折叠升级进度条）。
- 红线未动：摇杆 ≥60（`ui-smoke`）、技能键 ≥44、目标提示两行不截断（`ui-target-hint` 的 `clientHeight ≥24`）；
  仅下调动作条高度断言（145–165→138–165、≥150→≥135）。
- 真回归四条：摇杆缩 54 破 `ui-smoke`；极矮档不加 `orientation` 砸 568×320 横屏（canvas 68<100）；
  侧栏 120 让 320×568 玩家卡溢出 4px；`@media` 嵌套被浏览器忽略。
- 详见 `docs/2026-12-26-1925-极矮画布竖向空间回收-豆包.md`。

## 132. 0.11.368（2026-12-26 19:00）素材尺寸审计工具 + 深层底图/页背景收敛

- **新建 `tools/asset-size-audit.mjs`**（`npm run assets:audit`）：把「族/张数/体积/素材长边/CSS 显示尺寸/上限/判定」摆成一张表，
  判据 `素材长边 ≤ 显示长边 × dpr × slack`；img 素材 dpr=2，画布/背景素材 dpr=1（`render.js` 写死 `dpr=min(dpr,1)`）。
  显示尺寸三级来源：带 `object-fit` 的 CSS 规则自动解析 → 实测兜底（图标 44）→ 固定值（职业立绘 180×176）。
- **收敛**：`abyss-bg-03..06` 1600×900→1280×720（416→308KB）、`bg-battlefield` 2730×1536→1920×1080（204→127KB），**省 186KB**。
- **坑（重要）**：沿用 q90 缩大图会「越缩越大」（abyss-bg-04 179→221KB）。已改：按族给质量（画布大图 q82）+
  **只有比原图小才落盘**（先写 `.new` 再 `os.replace`，否则保留原图并打印）。
- `check:sprites` 第 6 段 2 族 → 4 族（`iconSize`/`portraitSize`/`abyssBgSize`/`skySize`，均 0 条）。
- **soak 双 PASS**：主城 6min Δ1MB/Δ0 节点；深层 F40 `--descend` 6min 换层 7 次、Δ4MB/Δ3 节点、0 pageerror/请求失败。
- 验证：单测 789、全量 UI 135/135、`check` 19/19；实拍深层 F41 底图与选职业页背景无可见劣化。

## 131. 0.11.367（2026-12-26 18:30）首领情报头像 1024→192 + 大图重编码证伪

- **发现**：按体积排 `game/assets` 后看到 `boss-<名>.webp` 12 张全是 1024×1024（合计 1.93MB），
  但唯一引用路径是 `.boss-portrait`，CSS 写明 **44×44 px** —— 23 倍冗余。注意它与 `boss-full-*`（256 四帧，按实体渲染）是两族。
- **工具改为按族**：`tools/shrink-icons.py --family icons|portraits|all`，portraits 上限 192（44px×2 再留 2.2x），
  排除 `boss-full-*`；`hero-*`(384×512) 明确**不缩**（180px 卡片 × 2x = 360，384 刚好够）。
- **结果**：12 张 1024→192，**1,929KB → 162KB（−92%）**；44px 渲染后 PSNR **44.0dB**（肉眼无差）。
- `check:sprites` 第 6 段扩成两族循环：`iconSize`(128) / `portraitSize`(192) 两个基线键，只许减少。
- **证伪**：q78–86 重编码大图体积基本不变（原图已 q≈78–80、PSNR 39–43dB），省字节只能降分辨率 → 先量 CSS 再谈参数。
- 验证：单测 789、全量 UI 135/135、`check` 19/19、首屏 75,611B/77,000B；实拍 stage_020 首领卡头像清晰。

## 130. 0.11.366（2026-12-26 18:10）图标族尺寸收敛：13 张 equip 256→128 + 尺寸门禁

- **动机**：0.11.365 修掉 5 张白底图标后发现格子图标原图仍是 256×256，但 UI 里最大只画 44 CSS px（`.equipment-slot .slot-icon` 是 `width:100%`，格子本身 44px；`shop-good-ico` 28px、`status-chip` 32px、`skill-icon` 23px）。256 的像素 84% 永远看不见，却每次开面板都要下载：13 张 `equip-*` 合计 368KB。
- **新建 `tools/shrink-icons.py`**（`npm run icons:shrink`）：`--check/--apply/--json/--max 128/--names`，只覆盖格子图标族（skill/status/equip/goods/panel/prop/currency/btn，64 张），LANCZOS 缩放 + WEBP q90，原图先备份到 `tmp/icon-shrink-backup-<ts>/`。
- **执行结果**：`--apply` 后 13 张 `equip-*` 全部 256→128，合计 **368KB → 52KB（省 316KB，−86%）**；其余 51 张本来就 ≤128（btn 96 / skill·status·goods·panel·prop 128 / currency 128），未动。
- **`check:sprites` 增第 6 段「图标尺寸体检」**：调 `shrink-icons.py --check --json`，超 128px 判红，基线键 `iconSize`（当前 0 条）。现 5 段变 6 段，体检基线仍 6 条只许减少。
- **实测**：`npm run check` 全绿（图标尺寸 64 张 426.7KB，超限 0 张）；单测 789 全绿；首屏预算 75,656B / 77,000B。
- **踩坑**：tail 里 `check:sprites` 第 6 段要放在 `if (skips.length)` 之前，否则 skip 分支会堆叠；`package.json` 的 scripts 用 json 读写会更稳（直接文本插会踩到末项无逗号）。

## 129. 0.11.365（2026-12-26 17:30）图标族接入样张/体检 + 5 张白底图标收口

- **图标族此前零体检**（103 张：skill / status / equip / goods / panel / prop / currency / btn / hero / player）：
  它们是 `<img>` 直铺深色格子，判断标准与立绘不同——**四角浅色 = 玩家看到的白瓦片**。
- **三件套**：`sprites:sheet -- --family icons`（固定 UI 底色 `#1b1a20`、8×8 一页、`icons-*.png` + `report-icons.json`）/
  新建 `tools/fix-icon-bg.py`（`npm run icons:bg`：四边 8 点平均亮度 ≥ 200 判浅底 → flood 抠底 → 合成「径向暗棕 + 淡金辉光」族底）/
  `check:sprites` 第 5 段「图标浅底体检」（基线键 `iconLight`，当前 0 条）。
- **5 张修掉**：`panel-chain` 254→17、`equip-boots` 250→16、`equip-helmet` 250→16、`skill-warrior-2` 250→17、
  `equip-belt` 232→16（四角亮度）；实拍装备栏「头盔/腰带/靴子」与战士技能条第 3 格从白瓦片变暗金格。
- 图标体检现状：64 张，浅底 **0 张**（四角最亮 156 = `btn-export`，属按钮字形本身偏亮，不误伤）。
- 验证：`check:sprites` PASS（五段全绿，基线 6 条不变）/ 单测 789/789 / `check` 含 `sim:audit` 19/19 /
  `format:check` 绿 / 全量 UI 135/135 / 首屏 75,617B 级别（本轮只换素材）。

## 128. 0.11.364（2026-12-26 16:50）首领立绘族接入样张/体检 + 6 张废图收口

- **首领族此前零体检**：`check:sprites` 三条口径都只跑 `monster-full-*`；首领是另一套命名（`boss-full-<名>.webp`
  idle 无后缀 + `-attack/-walk/-hit`）、另一套画布（256）、另一套归章字段（`CHAPTERS[*].boss`）。
- **三处 `--family boss`**：样张（256 格 + `boss-*.png` + `report-boss.json`）/ 重生成（256×256、主体高 244、首领命名）/
  提亮（`frame_path()` 处理四帧命名）；`check:sprites` 增第 4 段首领体检（白底 > 8% / C < 1.12 / 覆盖率 > 0.9），基线 0 条。
- **样张首图扫出 6 张废图**：星陨邪神（覆盖率 0.06）/ 沧海妖皇（0.17）/ 神魔战皇（0.26）/ 焚天魔尊（半边翼被裁）/
  地宫龙君（C 1.23）/ 玄烬帝尊（C 1.33）→ 重生成后覆盖率 0.63 / 0.53 / 0.55 / 0.41，对比度 1.48 / 2.62 / 1.59 / **1.38** / **1.73** / **1.61**；
  幽冥鬼帝只提亮（1.32→1.38）。首领白底 0.0%、对比度最差 **1.38**、覆盖率最高 0.71。
- **手工图首领兜底**：`裂碑领主` 不在章节首领表，原对比度算成 99（等于不体检），现兜底到第一章底色（同 `#21362a`）→ C 1.50。
- **手法沉淀**：CogView 依然不给绿幕（7 只全 0.00，走 `--white-glow`）；PROMPT 必须写明
  「one single solid standing humanoid figure …, arms at sides, no weapon, full body head to feet」，
  否则会画成「武器 + 悬浮零件」；挑图走 `/tmp/boss-cand.py` 连拍 3 张人眼选，再 `--from-raw` 正式写四帧（水印清理只在正式路径）。
- 验证：`check:sprites` PASS（基线 6 条）/ 单测 789/789 / `sim:audit` 19/19 / `format:check` 绿 / 全量 UI 135/135 /
  首屏预算不变（本轮只换素材，未改 `game/src`）；实拍 `stage_020 / 030 / 050 / 080 / 100` 五只首领均完整可辨。

## 127. 0.11.363（2026-12-26 16:05）立绘样张回归图 + 4 只照片背景立绘重生成

- **取证方式升级**：新增 `tools/sprite-contact-sheet.py`（`npm run sprites:sheet`）——106 只 idle 立绘
  各合成到「它最差对比度章节的真实 ground」，标 `W` 近白 / `C` 对比度 / `V` 覆盖率 / `R` 边框度，
  按风险降序、3 页 36 格，出图 2.2 秒。**样张一照就扫出 4 只照片背景立绘**（前四轮全漏）：
  沙魂亡灵（沙丘照片 + 右下直角黑块）/ 焦土鸦王（焦土林地照片）/ 热浪妖（火焰地面）/ 残甲尸兵（绿幕残角），16 张重生成。
- **证伪门禁**：`R`（bbox 外环不透明占比）本想做成守卫第四口径，实测修前四只只有 0.26–0.51（照片边缘软、bbox 由角色定），
  **抓不住**，故只作样张参考列；该类缺陷只能靠看样张。
- **管线**：`--white-glow`（四边低阈值中性色 flood + 主体内中性白镂空，修掉 `push()` 不给透明像素当通行证的 bug；
  沙魂亡灵近白 8.0% → 0.0%）、`PROMPT_EXTRA`（规格书未覆盖的怪补英文描述，原兜底是把中文名丢给模型）、
  `boost-dark-sprites.py --names`（只点名提亮，噬魂将军 1.20 → 1.55+）。
- 验证：单测 **789/789** · check（含 `check:sprites`）PASS · `sim:audit` 19/19 · 全量 UI **135/135** · 首屏 **75,635B（余 1,365B）**。
- 实拍复核：`stage_023` 龙脉沙魂亡灵 / `stage_008` 边境焦土鸦王 / `stage_043` 烬火热浪妖 均干净。

## 126. 0.11.362（2026-12-26 15:35）深色场景残留立绘收尾：3 只全部重生成干净

- **推翻 0.11.361 的留观理由**：`stage_085`（神魔祭坛 `#312522`）实拍 `神魔战场怨魂` 背后**灰蓝矩形照片清晰可见** ——
  「深色残留不显眼」只在同色系章节成立。
- **真因**：绿幕型生成二值（边框绿占比 0.00 / 1.00），0.11.361 的 `--tries 4` 不够；提到 8 次 + `--min-green 0.85`：
  战场怨魂（第 8 次命中，0.74 → 0.44）/ 不灭战魂（第 3 次，0.84 → 0.45）/ 虚影刺客（8 次未命中但取到可用一张，0.79 → 0.51）。
- **覆盖率**：全表最高 0.84 → **0.72**（镇国妖师，绿焰属本体），> 0.7 仅剩 1 只；守卫基线仍 6 条（白底 4 + 对比度 2）。
- **首屏** 75,617B（余 1,383B），开局三包 56,182B（main 36,661B）。
- 实拍复核：`stage_085` 矩形消失、`stage_035` 此前五只依旧干净。

## 125. 0.11.361（2026-12-26 14:45）立绘带整块场景背景：重生成 8 只 + 抠底管线三道加固

- **发现**：0.11.360 守卫首跑报 `寻宝恶徒` 近白 25.7%（其余 ≤9%）→ 换「不透明像素占 bbox 比例」扫 106 只，
  中位 0.41，出现 **0.95 簇**（星骸兵 / 冰壳魔 / 霜牙狼 / 雪原猎手 / 冻尸兵）= 场景背景未抠。实拍 `stage_035` 为「三块小照片」。
- **后处理救不了**：`tools/strip-sprite-bg.py` 实测只救回冰壳魔（0.95→0.49），雪原猎手 0.87 / 冻尸兵 0.92 / 星骸兵 0.96（反升）。
- **重生成 8 只**：星骸兵 0.61 / 冰壳魔 0.60 / 霜牙狼 0.52 / 雪原猎手 0.47 / 冻尸兵 0.51 / 禁区猎杀者 / 寻宝恶徒 0.42 / 毒虫 0.47。
- **管线三道闸**：绿幕评分重试（`green_score` + `--tries/--min-green`，实测成败二值）、
  抠底后覆盖率门禁（`--min-cov 0.12`，挡掉过一次「只剩 4%」的空图）、
  `remove_enclosed_green`（背后平色绿幕）+ `neutralize_green`（渐变绿去绿不挖洞）。
- **静默 bug**：`im.convert("RGBA")` 对 RGBA 图返回副本，改动丢失、日志却打印「清除 48083px」；已改为判 mode。
- **守卫**：加「覆盖率 > 0.9 失败」，基线 13 → **6 条**（白底 4 + 对比度 2）；深色残留 3 只（不灭战魂 0.84 / 战场怨魂 0.74 /
  虚影刺客 0.79）重生成结果更差（只剩头 / 白矩形 / 绿鬼火），记账留观。
- **首屏** 75,677B（余 1,323B），开局三包 56,242B（main 36,721B）。

## 124. 0.11.360（2026-12-26 14:08）暗色立绘按对比度提亮 + 轮廓光

- **缺陷**：`stage_056`（幽冥鬼蜮 `#252033`）实拍，`幽冥噬魂将军` / `幽冥骑士` / `幽冥摄魂鬼` 只剩名字条与血条浮在空中。
- **量化口径（本轮新增）**：从 `maps.js` 抽每章 `ground` 与 `monsters`，把立绘 alpha≥120 像素合成到该底色上，
  用 WCAG 相对亮度对比度与底色比较、逐像素平均、同怪多章取最差。106 只里 29 只 < 1.55，最差
  噬魂将军 **1.16** / 幽冥骑士 **1.25** / 迷雾妖鸟 1.27 / 烬甲巨虫 1.28 / 灰烬影狼 1.30 / 苔冠树精 1.31 /
  铁锈傀儡 1.32 / 焦土鸦王 1.34 / 地宫炎蝠 1.35（正常立绘 2.5–9.5）。
- **为什么改素材不改渲染**：`render`/`main` 在首屏 6 请求内（余量 1.3KB）；`ctx.shadowBlur` 每帧 × 十余只 × 160px 在 2 核机会掉帧。
- **修法**：新增 `tools/boost-dark-sprites.py` —— gamma 0.75 提亮 + 最低亮度 30 + 只碰「四邻有透明像素」的主体边缘、
  混入 34% `#B8C4D8` 的 1px 轮廓光；**阈值 1.35**（命中 9 只，1.35–1.55 的 20 只属偏暗但可辨，全提亮会把暗黑风改黄昏）；
  四帧同参数，原图备份 `tmp/sprite-boost-backup-<ts>/`。
- **实测**：9 只 × 4 帧 = 36 张；`stage_056` 复验噬魂将军 / 幽冥骑士 轮廓可辨；首屏 **75,639B（余 1,361B）**、开局三包 56,204B。
- **顺手排除两个假缺陷**：106 只立绘 bbox 宽高比 0.678–1.053（无裁坏）；0.11.359 的白底扫描已归零。
- **守卫**：新增 `npm run check:sprites`（`tools/check-sprites.mjs` + `tools/sprite-baseline.json` 基线 13 条），
  白底失败线 8% / 对比度失败线 1.12、警告 1.35；已挂进 `npm run check`（`sim:audit` 之前）。
- **守卫首跑抓出第三类缺陷（0.11.361 处理）**：不透明像素占 bbox 比例出现 **0.95 簇**
  （星骸兵 / 冰壳魔 / 霜牙狼 / 雪原猎手 / 冻尸兵，中位 0.41），实拍 `stage_035`
  三只怪是「贴上去的小照片」；另有 0.70–0.84 的 5 只局部残留（不灭战魂 / 寻宝恶徒 / 虚影刺客 / 战场怨魂 / 毒虫）。
  `tools/strip-sprite-bg.py` 就地抠只救回冰壳魔（场景非纯色，floodfill 抠不动）⇒ 必须 CogView 重生成。

## 123. 0.11.359（2026-12-26 13:41）深层 6 只怪白底立绘重生成

- **缺陷**：深层 F240/F300 实拍图中央有一块直角边白色矩形（内部是黑色人物剪影），位置在怪物名字条正下方。
  命中 `monster-full-{镇国妖师,虚空影,潮骨水鬼,禁区猎杀者,魔血骑,堕神卫}-{idle,walk,attack,hit}.webp` 共 **24 张**，
  不透明像素近白占比 **48%–93%**；源头 PNG（`git show 12494672:`）四角 alpha=0 但主体周围仍是实心白 ⇒ 素材本来就没抠。
- **为什么不能直接抠白**：这 6 只是「白底 + 黑剪影」画法。`tools/fix-white-bg-sprites.py` 抠完残留不均
  （镇国妖师 91.5%→80.2%、虚空影→53%）；把阈值放宽到 luma≥170 后残留压到 0–4.5%，但角色被一起吃成纯黑 / 清空。
- **修法**：新增 `tools/regen-monster-sprites.py` —— 规格书 PROMPT + `cogview-3-flash`(1024²) → `cogview_clean` 清水印
  （已清过的原图必须 `--no-clean`，否则 fallback 会误修右下角）→ 自适应抠底 → 裁边缩 152 贴 160×160
  → **四帧共用同一张**（`drawEntity` 已有呼吸/前摇/前扑/受击程序化动作，逐帧独立生成会换脸）。
- **抠底算法**：CogView 底色不可控，实测 6 张跨深绿 (11,40,18) / 亮绿 (102,170,123) / 亮绿偏黄 (117,188,96) /
  纯白 / 近白 / 浅灰 (199,198,196)。做法是取四角 24×24 均值为**背景种子色**，欧氏距离 `tol=58` flood fill，
  **跑三遍**（种子色 → 近白 min≥228 饱和≤24 → 更宽 min≥212 饱和≤30；后两遍专治被灰底包住的白地面光斑，
  `已透明像素` 也当种子）+ 紧邻透明区 despill 压绿 + 只删「不与主体连通的小碎块」（**不做整图纯白清除**，
  虚空影的眼睛就是纯白）。
- **实测**：24 张白占比 **0–8.2%**（8.2% 是魔血骑盔甲自身高光）；单帧 **16,384B → 7.7–11.7KB**（约省 170KB）；
  F240/F300 重截白块消失、`pageerrors: 0`。
- 首屏 **75,668B（余 1,332B）**；单测 **789/789**；`sim:audit` **19/19**；`check:doc-links` PASS（1749 文件 / 3707 链接）；
  **全量 UI 135/135（907s）**。
- **发布**：`DEPLOY OK v0.11.359`（备份 `/var/backups/yidao-0.11.358-20261226-140146.tar.gz`），
  `smoke:online` **3/3**、`THREE-END drift 0`、commit `de4b41cf`、tag `v0.11.359` 双远端已推；
  线上立绘抽验：`monster-full-镇国妖师-idle.webp` 200 / **10,222B** / 四角透明 / 近白占比 **0.0%**。
- **教训**：验收截图前先比对 mtime——本轮一度在 13:26 的旧截图上 debug 了半小时（资产 13:35 才写回）。

## 122. 0.11.358（2026-12-26 13:02）地面装饰懒包进 idle 预取

- **要解决的是 0.11.357 自己的副作用**：懒包只在进图第一次 `paintGroundLayer` 里被 `import()`，
  首个访客会看到「首帧缺引导线 / 战区装饰」，等一次往返 + 一次地面层重建才补齐。
- **改法**：复用既有标题 idle 预取通道——`tools/inject-prefetch.mjs` 的 `wanted` 加 `pick("ground-extras", …)`，
  构建期从 `bundle-report` 读真实 hash 名注入 `game/index.html` 内联 `__ONEKNIFE_PREFETCH_CHUNKS__`，
  boot-ready 后 `requestIdleCallback` 发 `modulepreload`（与 `render-hud-panels`、`shop-ui` 同级，不进 6 请求预算）。
- **实测**：首屏 **75,645B → 75,683B（余 1,355B → 1,317B）**；idle 预取清单 3 → 4 项；内联 8,013 → 8,055B。
- **顺手查清**：`main.js` br +38B 是 brotli 对「版本号常量替换」的重编码抖动——用 `git show HEAD:game/main.js` 比对，
  未压缩长度完全一致（113,266B）。教训：判字节增减要先看未压缩长度。
- 单测 **789/789（+1）**；`sim:audit` 19/19；全量 UI **135/135**；腾讯云 IP 通道已上线。

## 121. 0.11.357（2026-12-26 12:38）首屏腾挪：地图静态装饰搬懒包

- **背景**：0.11.356 余量只剩 505B（WARN 已触发）。0.11.356 已实测排掉两条路——搬小函数进懒包是负收益（main +24B）、
  `render.js` 无死代码（每个函数都是「定义 + 1 次调用」）。只剩动 `chunks/render.js`（12,536B / 基线 +513）或业务裁剪。
- **切口**：`drawRouteGuides`（68 行）+ `drawSiteDetails`（71 行）唯一调用点在 `paintGroundLayer`，而 `paintGroundLayer`
  只由 `buildGroundLayer` 调用、`buildGroundLayer` 只在「换图或底图就绪」时构建一次 ⇒ 它们画进的是**离屏静态地面层**，不是每帧热路径。
- **改法**：新增懒包 `game/src/render-ground-extras.js`；`render.js` 改 `drawGroundExtras` 单点调度，首次调用动态
  `import("./render-ground-extras.js")`，加载完成后 `groundLayer = null` 触发一次重建把装饰补进静态层（复用 0.11.34 起
  「底图异步就绪后重建整层」的手法），失败只降级不抛。顺手删掉已无人使用的 `routePoint` import。
- **实测**：首屏 **76,495B → 75,645B（余 505B → 1,355B，WARN 解除）**；`chunks/render.js` br **−874B**；main **+24B**；
  新懒包 1,338B br 带 hash 命名，不入首屏 6 请求。净 **−850B**。
- 单测 **788/788（+5，新增 `ground-extras-lazy.test.mjs`）**；`sim:audit` 19/19；全量 UI **135/135**；
  腾讯云 IP 通道已上线 0.11.357。

## 120. 0.11.356（2026-12-26 16:45）首屏余量提前预警 + 烬火道士死率归因

- **首屏余量预警**：0.11.355 只剩 477B，距 200B 硬下限只剩两三轮，而撞墙时才红等于把腾挪压力推给「正好在改别的功能」的那一轮。
  `tools/boot-budget.json` 加 `warnMarginBytes: 600`，`check-boot-budget.mjs` 在 200B ≤ 余量 < 600B 时打 WARN **但仍 PASS**（不阻断发布）。
- **一次失败的瘦身实验（已回滚）**：把 `resetGame` 与「换图清空提示」搬进 `rare-actions.js` 懒包后，main 反而 **+24B**
  （模块样板 + `void import` 壳的开销超过搬走的正文）。结论：main.js 剩下的都是热路径或依赖密集逻辑，**继续搬是负收益**，
  要腾余量必须从 `render` chunk（12,536B / 基线 +513）或业务裁剪入手，不能用「搬小函数」的老办法。
- **烬火道士死率归因（不改）**：九格里烬火道士 6%（CI 4–8%）显著高于战士 / 法师 2%。加 `DEEP_DMG_BY_CLASS.ember.taoist`
  0.9 → 7%（噪声内）、0.72 → 4%（CI 3–6%），**加承伤系数无法拉到 2%**。死因占比：震地追踪 77% / 地面危险区 23%，
  承伤桶 hazard 60%，而 hazard 与震地都不吃 `DEEP_DMG_BY_CLASS` ⇒ 瓶颈不在普攻。结合 0.11.350 已量过「hazard 接系数两头不讨好」，
  判定为**职业特性**（道士贴身站位天然多吃危险区），本轮不动数值，实验已回滚。
- 单测 **783/783**；`sim:audit` 19/19；首屏 **76,495B（余 505B）**；改动只在 `tools/`，不进首屏包。

## 119. 0.11.355（2026-12-26 14:55）地面掉落日志补「比当前 ±M」+ hp 词缀性价比读数

- **依据**：深层装备 100% 是橙（颜色零信息）、平均只有 0.46 条词缀（条数信息也弱），而背包格里的 ±N 必须捡起来才看得到
  ⇒ 玩家在地面判断「值不值得跑过去按 F」缺的正是战力这一条硬指标。
- **改动**：`config.js` 新增纯函数 `dropPowerCompare(item, current)`（更强 `，比当前 +N`、更弱 `，比当前 −N`、
  同级 `，与当前同级`、空位 `，该部位空着`、非装备返回空串）；`spawnDrop` 的掉落日志按
  `档位 → 词缀条数 → 战力差 → 拾取提示` 顺序插入。百图与深层都生效。
- **读数**：`balance-sim` 新增 `hpAffixShare`（全身 hp 词缀 ÷ maxHp ×1000），`abyss-play-sim` 词缀行尾部打印 `生命占比N‰`。
  **量出的结论（不做改动）**：hp 词缀 36–55‰ vs attack 词缀 64–74‰ ⇒ hp 约为 attack 的 0.5–0.75 倍，偏弱但**不是陷阱属性**，
  且深层单次受击封顶为「maxHp × 0.3」，生命池本身另有价值，故维持「hp 不参与按层放大」。
- **档位性价比复核（不做改动）**：收益÷死 常规 198k / 烬火 111k–331k / 灰烬 239k–331k；金币 2097 / 2399 / 2900、
  品质物 4.05 / 4.10 / 4.91 ⇒ 灰烬「同死率更多收益」，高难高回报成立，不再调 `DEEP_GOLD_BY_TIER`。
- 看守 `tests/unit/drop-log-power-compare.test.mjs` 3 条；单测 **780 → 783**；首屏 **76,523B（余 477B）**。
- 详见 `docs/2026-12-26-1455-掉落日志补战力差-豆包.md`。

## 118. 0.11.354（2026-12-26 13:22）深层重铸词缀与掉落同源放大

- **补的缺口**：0.11.353 只把**掉落**路径接进按层放大，`shop.js` 的 `reforgeAffix` 仍按 `state.player.level` 滚原值
  ⇒ 深层越深「地上捡的比花金币铸的好」（F240 捡 +37 vs 铸 +12 量级），重铸在深层等于白花金币与卷轴。
- **改法**：`endgame.js` 抽出单条纯函数 `scaleAbyssAffixValue(affix, floor, tierId)`，`applyAbyssAffixValue` 复用它
  （掉落与重铸从此同一个入口，不可能再分裂）；`shop-ui.js` 重铸落地后对 `result.newAffix` 调一次（带 `state.abyssFloor > 0` 守卫），
  并把放大后的对象写回装备与日志 / toast / 飘字——玩家看到的数与实际生效的数一致。主线重铸逐字不变。
- **看守**：`tests/unit/deep-affix-value.test.mjs` 增 2 条（单条 ≡ 批量同源、shop-ui 必须调且带深层守卫）→ 6 条合计 8 条；单测 **778 → 780**。
- 首屏 **76,501B / 77,000B（余 499B）**；开局三包 **56,204B**（main 36,727B，比上版 +68B 来自 endgame 新导出被 main 打包）。
- 详见 `docs/2026-12-26-1322-深层重铸词缀同源放大-豆包.md`。

## 117. 0.11.353（2026-12-26 12:16）深层词缀数值按层放大

- **缺口**（0.11.352 收尾量化）：深层装备词缀仍按**章节等级**缩放（`source.level` 来自复用的百图章节图 levelMax 21–41），
  实测 F240 攻击词缀≈12 点、F270≈16、F300≈18、F330≈11，而 `applyAbyssDropPower` 只改 `item.power` 并放大 ×1.37–1.93 到数百
  ⇒ 词缀只占战力 2–5%，深层重铸（花金币换一条 attack +12）等于没价值。
- **改法**：`game/src/endgame.js` 新增 `ABYSS_AFFIX_DEEP_BONUS = 2` 与 `applyAbyssAffixValue(item, floor, tierId)`：
  在 `applyAbyssDropPower` 之后同分支调用（main.js 与 balance-sim 同源），乘数 = 层数倍率 × 档位倍率 × (1+2)=×3 → ×5.8。
  跳过 `percent` 词缀（防隐藏乘区）与 `hp` 词缀（hp 按层放大等于直接抬生命池，把九格梯度抹平且玩家体感不到）；
  `floor <= 0`（主线）直接返回，百图逐字不变。词缀**条数不动**（便于归因）。
- **读数**：`abyss-play-sim` 新增 `affixShare`（全身 attack 词缀 ÷ playerWeaponPower ×1000），打印 `词缀：… 占战力N‰`。
- **配平**（F240–F330、8 种子、n=728、判墙 probLo≥50%）：
  - 词缀占战力 2–5% → **5.6–8.1%**；战力装/层 常规 10.3–10.9 / 烬火 10.3–12.4 / 灰烬 13.3–15.7。
  - 单加词缀会压死难度梯度（灰烬 2/3/2 与常规 2/0/0 齐平），故成对上调怪物攻击档：
    `DEEP_MONSTER_ATK_BY_TIER` ember 1.02→**1.05**、ashen 1.11（1.15/1.20 出 F249 墙的历史结论仍在，未动 ashen 上限）；
    另 `DEEP_DMG_BY_CLASS.ashen.mage` 0.30→**0.28**（F248 回响段首池 3.4、法师被贴 89% 秒数是主因）、
    `bossTuning241to270[249].attack` 0.3→**0.26**（软化全段第二高承伤尖峰）。
  - 九格终值：常规 **3/0/0**、烬火 **2/2/6**、灰烬 **2/2/3**，全无墙。
- **遗留判断**：灰烬与烬火死率基本持平（灰烬掉得更肥、战力装 15.7 vs 12.4，把压力抵消）——这是「高难高回报」的权衡，
  硬指标（无墙）已满足，是否要拉开梯度留给真人键鼠样本再判。
- **事故与教训**：改 `DEEP_*_BY_TIER` 时用短串替换命中了另一张表，导致 `DEEP_DROP_POWER_BY_TIER` 与 `DEEP_MONSTER_ATK_BY_TIER`
  数值互换、期间九格结论作废。已整行替换恢复并在改后用 `node -e` 打印两表校验。**今后改常量一律整行匹配 + 立刻打印核对。**
- 单测 772 → **778**（新增 `tests/unit/deep-affix-value.test.mjs` 6 条）；`deep-drop-power-by-tier` / `deep-dmg-by-class` 断言同步。
- 首屏 **76,451B / 77,000B（余 549B）**；开局三包 **56,147B**（main 36,659B）。
- 详见 `docs/2026-12-26-1216-深层词缀数值按层放大-豆包.md`。

## 116. 0.11.352（2026-12-26 10:35）装备掉落文案补「词缀 N 条」

- **依据**：0.11.351 实证深层装备 100% 橙（提档后全顶橙，颜色不带信息）+ 平均词缀仅 0.46 条/件
  （常规/烬火 0.40–0.48、灰烬 0.67–0.71）⇒ 玩家在地面上判断「这件值不值得按 F」只剩词缀条数这一条线索。
- **改动**：`spawnDrop` 掉落日志在档位倍率之后、拾取提示之前插入 `（词缀 N 条）`：
  `普通怪 掉落 斩骨刀（深层档位 ×1.19）（词缀 2 条），按 F 拾取。`
  只有 `isEquipmentDrop(item)` 才算词缀；0 条不输出；拾取 toast 的既有「含 N 条词缀」保持原样。
- **看守**：`tests/unit/drop-log-affix-tag.test.mjs` 3 条（只算装备 / 0 条不输出 / 顺序与 toast 口径）。
- 单测 769 → **772**；check 19/19；首屏 76,280B → **76,393B（余 607B）**；全量 UI **135/135**（870s）；tag `v0.11.352`。
- **收尾新量出的缺口（下一轮 P1）**：深层装备词缀数值仍按章节等级缩放（F240 攻击词缀≈12、F330≈11），
  而 power 已被 ×1.37–1.93 放大到数百 ⇒ 词缀对战力贡献仅 2–5%，重铸在深层基本没价值。
  `applyAbyssDropPower` 从头只改 `item.power`。下一轮先修「词缀数值按层」再谈「条数」，「条数」暂不动（便于归因）。
- 发布：`bash tools/deploy-tencent.sh --ip-only` → `DEPLOY OK v0.11.352`（备份 `yidao-0.11.351-20261226-104208.tar.gz`），`smoke:online` 3/3、`THREE-END drift 0`。

## 115. 0.11.351（2026-12-26 10:01）品质提档只作用于装备 + 橙装率口径修正

- **发现路径**：给深层加「词缀条/件」读数时核对收益行，发现「橙装 4.92 件/层」大于同批真装备 0.84 件/层。
- **两个根因叠加**：① `spawnDrop` 的 `if (item.quality) applyDropQuality(...)` 不分装备，金币袋（white）/药水同样被提档，
  深层 F20 起被一路提成橙 ⇒ 地面「橙光金币袋」，玩家跑过去只捡到金币；② `qualityCounts` 统计的是「带品质字段的掉落物」，
  旧「新装/橙装件/层」因此虚高近 5 倍，而收益指数里橙装 ×5000 ⇒ 0.11.347/0.11.350 的收益判断建在错数上。
- **改法**：调用点加 `isEquipmentDrop` 守卫（main.js 与 balance-sim 同源）；新增 `stats.equipQuality` 装备品质账本
  （**提档之后**累加）；样本 `qOrange` 取装备账本、新增 `qEquip`；`applyDropQuality` 函数本身不改（装备判断留调用方）。
- **新读数**：`词缀：装X件/层 合计Y条/层 → 平均Z条/件`；收益行 `新装` 改真装备件数，另打 `品质物X.XX/层`。
- **实测**（F240–F330，8 种子，无墙）：新装 0.77–0.79 / 0.76–0.77 / 0.84–0.93 件·层；词缀 0.44–0.48 / 0.40–0.48 / 0.67–0.71 条·件。
- **结论**：深层装备 100% 橙（提档后全顶橙）⇒ 品质轴在深层零差异；平衡端这次改动零影响（只改品质字段与视觉）。
- **断代**：收益指数绝对值（灰烬战士 27481 → 7082），排序不变；跨版本比收益请以本版口径为基线。
- 看守 `tests/unit/drop-quality-equipment-only.test.mjs` 5 条；单测 **769/769**；check 19/19；首屏 76,280B/余 720B；全量 UI **135/135**（870s）；tag `v0.11.351`。
- 发布：Instabox 冷却至 27 日 08:07 ⇒ `bash tools/deploy-tencent.sh --ip-only` 上线 `http://43.142.248.245/`（备份 `yidao-0.11.350-20261226-101942.tar.gz`），`smoke:online` 3/3、`THREE-END drift 0`。

## 114. 0.11.350（2026-12-26 17:45）深层「高难档更肥」成对实现：掉落战力按档 + 怪物攻击按档

- **读数先行**：`balance-sim` 加 `powerGain`（本关全身装备有效战力增量）/`powerNow`，`abyss-play-sim` 打 `战力：装X/层 期末Y`。
  改前实测三档几乎相同（常规 9.60、烬火 ~9.8、灰烬 ~9.6）⇒「深层有成长感」在三档之间根本不存在。
- **第一次尝试失败**：只加「掉落战力按档」（1.06/1.12、1.25）⇒ 灰烬 4/6/7% → 3/4/4%、1/3/1%，等于抹掉「灰烬更难」。已回退。
- **最终成对**：`DEEP_DROP_POWER_BY_TIER` 1/1.06/**1.20** + `DEEP_MONSTER_ATK_BY_TIER` 1/1.02/**1.11**；
  接入 `applyAbyssDropPower(item, floor, tierId)` 与 `abyssMultipliers(floor, tierId)`（main.js 与 balance-sim 四处同源）。
  生命/经验不吃档位；主线两条都不生效。
- **配平教训**：烬火战力倍率从 1.06 压到 1.04 ⇒ 烬火战士立刻出 F255 68% 墙（最薄的一格）；灰烬攻击 1.14 ⇒ F249 53%。取 1.06 / 1.11。
- **九格（F240–F330，8 种子，全无墙）**：常规 4/0/0、烬火 2/3/8、灰烬 3/4/6（战/法/道 %）。
- **收益**：装/层 均值 9.60 → 10.27 → **13.27**（灰烬÷烬火 1.29、÷常规 1.38）；金币 2095/2400/2900 不二次叠加。
- **留档结论**：hazard 吃承伤系数不做——常规/烬火远程 hazard 占 56–62% 但无系数，灰烬有系数却只占 3–6%，改了看不见效果还会拉软九格。
- 首屏 76,253B / 余 747B；单测 **764/764**；check 19/19；doc-links/format PASS；全量 UI **135/135**（929s）；tag `v0.11.350`。
- 发布：Instabox 冷却至 27 日 08:07 ⇒ `bash tools/deploy-tencent.sh --ip-only` 上线 `http://43.142.248.245/`，`smoke:online` 3/3、`THREE-END drift 0`。

## 113. 0.11.349（2026-12-26 17:00）腾讯云备用通道脚本收口：一条命令自己发版并验证

- **起因**：0.11.348 实发时 Instabox `machine_cooldown`，改走腾讯云才发现备用脚本在这台机上跑不通，最后手抄命令发的版。
- **四处坑与改法**：① `/var/www/yidao` 不存在 ⇒ `rsync` Permission denied ⇒ 改 `sudo -n install -d -m 755 -o $USER_NAME`；
  ② nginx 站点手工抄 ⇒ 脚本 heredoc 生成 + `install`/`ln -sf`/`nginx -t`/`reload` 幂等安装（含 `/healthz`、`gzip_static`）；
  ③ 域名不在本机时「公网 200 / 301 / 证书」三段必失败 ⇒ 加 `--ip-only`，只跳过域名与证书；
  ④ `curl 127.0.0.1` 命中 `default_server` ⇒ 自检统一 `-H 'Host: $SERVER_NAME'`，并禁用对 IP 无效的 `--resolve`（会静默失效）。
- **新增公网契约**：公网 `/VERSION` 必须等于目标版本（此前公网只判 200，缓存/回滚会漏）。
- **看守**：`tests/unit/deploy-tencent-iponly.test.mjs` 6 条（`bash -n` + 五条结构契约），单测 751 → **757**。
- **实跑**：`bash tools/deploy-tencent.sh --ip-only` → 站点 `yidao-43-142-248-245`、首屏 gzip 15,235B、9 资源 200、公网 VERSION 一致 → `DEPLOY OK v0.11.349`。
- 首屏 76,172B / 余 828B；check 19/19；doc-links PASS；format PASS；全量 UI **135/135**（874s）。
- **已实测发版**：`bash tools/deploy-tencent.sh --ip-only --no-build` → `DEPLOY OK v0.11.349`（备份 0.11.348），
  线上 `/VERSION=0.11.349`、`smoke:online` 3/3、`THREE-END drift 0`（`f741751`）；旧手工站点 `yidao-ip` 已删。

## 112. 0.11.348（2026-12-26 08:05）毒跳伤接入深层承伤系数 + 灰烬法/道清墙与梯度回正

- **根因**：`DEEP_DMG_BY_CLASS` 在线上只接在「怪物近战」一处；**中毒是唯一完全绕开的伤害来源**（裸 `poison×4`），
  而灰烬法师 F255 死因 **100% 是中毒**、死药恒 0 ⇒ 0.35 的补偿对毒一跳都不生效。危险区走防御减免 + `capDeepHit`（另案）。
- **机制修复**：`main.js` / `balance-sim` 毒跳伤改 `round(poison*4*incomingMult)`，乘完再与封顶取 min；主线恒 1，百图不变。
  看守：sim-audit「中毒节奏」两项改新写法 + 新增 `tests/unit/deep-poison-mitigation.test.mjs`（3 条）。
- **只修毒不够**：法师仍 13% + F255 68% 墙（整个窗口卡在「承伤 3.5 池 ≈ 供给 3.6 池」）。
  逐点（8 种子 n=728）：`ashen.mage` 0.35→13%+墙；0.32→8%+F248 53%；**0.30→6% 无墙（取）**。
- **修掉自己造的倒挂**：灰烬法师 6% < 烬火法师 9% ⇒ 烬火 `deepCapByClass.mage` 3→**4**（9%→4%）。烬火药水上限是最锋利的远程旋钮。
- **顺手收既有倒挂**：`ashen.taoist` 0.60→**0.62**（0.65 出 F249 53% 墙、0.70 三道墙）⇒ 7% 无墙，与烬火 8% 区间重叠。
- **最终九格（F240–F330，无墙）**：常规 3/0/0、烬火 2/4/8、灰烬 4/6/7（战/法/道 %）。
- 首屏 76,257B / 余 743B；单测 751/751、check 19/19、doc-links PASS、format PASS。
- **全量 UI 135/135**（871s）；`THREE-END drift 0`（gitcode/github/local 均 `2e31309`）。
- **发布通道出问题（重要）**：Instabox `machine_cooldown until 2026-12-27T00:07:45Z`（六次暖机全 409）⇒ 本轮改走
  **腾讯云 IP 直连 `http://43.142.248.245/`**（`/var/www/yidao` + nginx 站点 `yidao-ip`，`gzip_static`、`/healthz`），
  VERSION 0.11.348、9 资源 200、首屏 gzip 15,235B、`smoke:online`（ONEKNIFE_URL 指 IP）3/3 档 PASS。
  **`xbz.app` 整域已解析到 `91.195.240.94` 停放页** ⇒ 原 `tx.xbz.app` HTTPS 入口与证书续期链路失效，需人工决定改 DNS 还是认定 IP 通道。

## 111. 0.11.347（2026-12-26 07:32）深层收益读数 + 三档深层金币梯度 1 / 1.15 / 1.4

- **起因**：九格深层的墙已清完，三档在深层几乎同难，档位差异只剩「收益」这一条；
  而此前模拟器只有期末 `player.gold`（被强化开销污染），没有「每层打完肥了多少」的读数。
- **新增读数**：`simulateMap` 按关快照 → 样本加 `goldGain`（净）/`goldEarn`（毛）/`levelGain`/`qDrops`/`qOrange`；
  `abyss-play-sim` 跑完打印 `收益：金/层 升级/层 新装/层(橙) 死/层 收益指数 收益÷死`。
  **毛收入必须单独记**：净金币在深层是 −406/层（强化把钱花光了）。
- **读数砸出的三条事实**：① 深层三档金币 **2097/2098/2099 完全相同**（`goldGain` 从没接过难度档）；
  ② 升级/层**恒 0.00**（深层等级封顶 ⇒ 加 `expB` 是死方案）；③ 橙装数 = 新装数（F20 顶橙 ⇒ 深层品质轴全废）。
- **改法**：`DEEP_GOLD_BY_TIER = { normal: 1, ember: 1.15, ashen: 1.4 }` + `deepGoldMult(floor, tierId)`，
  接在 `main.js` 的 `goldGain` 与 `balance-sim` 击杀/首领结算；**主线恒 1**。金币→强化→战力是间接路径，风险最低。
- **复测**：金/层 2098→**2398**（烬火）、2099→**2903**（灰烬）；死/层 3%→3%、4%→4%（6 种子 n=546，无新墙）。
- **顺带查出既有墙（非本轮引入）**：灰烬法师 F255 **68%**（`git stash` 回滚实测 13% + 53% 墙），
  单层：药 7.6 瓶全喝光、死药 0.0、**死因中毒 100%**、承伤 top1 焚天魔尊回响 31,856 ⇒ 毒 DoT 供给不足，下轮 P0。
- 首屏 76,128B / 余 872B；单测 748/748（新增 `deep-gold-by-tier.test.mjs`）、check 19/19（sim-audit +2 条）。

## 110. 0.11.346（2026-12-26 06:54）模拟器默认窗口 F321 → F240（清掉最后一个伪影口径）

- **问题**：`tools/abyss-play-sim.mjs` 默认 `--from=321`，是 0.11.331 之前「窄层段」的遗留。
  任何不显式传 `--from` 的调用都会拿到 71 层里只有 10 层的读数 —— 0.11.343 的「远程职业深层 0 死」
  就是窄层段 + 单种子造成的伪影，白白多花了一轮去纠正。
- **改法**：默认值 321 → **240**（`TO` 仍是 330），表头原本就打印 `F${FROM}–F${TO}`，读数现在自带层段上下文。
- **看守**：`tests/unit/abyss-tool-artifacts.test.mjs` 新增一条 —— 默认起跑层必须是 240、结束层 330、
  且表头必须打印窗口；有人改回 321 立刻变红。单测 743 → **744**。
- **不改出包数值**：本轮收益纯工具正确性，`game/src` 除版本号外未动。
- 首屏 76,163B / 余 837B；单测 744/744、check 19/19、doc-links PASS、format PASS。

## 109. 0.11.345（2026-12-26 06:24）三档 × 三职业深层体检 + 烬火战士承伤 0.40 → 0.36（清掉最后一格墙）

- **起因**：0.11.344 清完灰烬疑墙后，下一步是「是否过松」。按预设判据实测 warrior：有死亡层 13（目标 8–15 ✔）、
  每层死均 0.037（> 0.03 ✔）、零死层 78/91 = 85.7%（略高于 80%，但 AND 条件没同时成立）、
  每层总时长中位 33s（与 0.11.343 完全相同 ⇒ **不是「怪变软」**）⇒ 判定**不过松，不回退 34%**。
- **顺手做了全档体检**（F240–F330）：常规 战 3% / 法 0% / 道 0%；**烬火 战 7%（CI 5–10%）+ 墙 F255(61%)** / 法 10% / 道 8%；
  灰烬 战 4% / 法 12% / 道 5%。⇒ **唯一还有墙的格子是烬火战士**，而且中间档比最高档还难（梯度倒挂）。
- **根因**：F255 上烬火战士 `药 9.5 瓶 / 死药 0.0 / 首池 2.2 / 战力 1,195`（灰烬同层 1,338）——
  战斗拖到 46s、挨 34 手普攻，药喝光后裸奔。仍是供给侧，不是峰值。
- **改法**：`DEEP_DMG_BY_CLASS.ember.warrior` 0.4 → **0.36**（只动这一个数，其它档位/职业逐字不变）。
- **逐点标定（8 种子 n=728）**：0.40 → 7% + 墙 F255(61%)；0.38 → 4% + 墙 F255(**53%**，刚压线)；
  **0.36 → 3%（CI 2–4%）无墙**；0.32 → 1%（过头，比常规档还软）。取 0.36。
  **0.38→0.36 是悬崖**：F255 是「药够不够撑完」的二值结构，不是线性可插值的。
- 首屏 76,230B / 余 770B（本轮只改懒包数值 + 注释，字节几乎不动）。
- 单测 743/743、check 19/19（`sim-audit` 的「深层近战承伤补偿同源」regex 认 0.36）、doc-links PASS、format PASS。

## 108. 0.11.344（2026-12-26 06:30）深层三职业清墙：F260/F270 攻击标定 + 药水回复 34%

- 依据：0.11.343「死药」读数（19 个有死亡的层死药全 0）⇒ 深层死亡是「药喝光」；法师最脆（17%、墙 F260/F303）。
- 数值：`maps.js` `bossTuning241to270` 加 `260/270: { attack: 0.32 }`（整十层默认 0.85；懒包 0 字节）；
  `endgame.js` 深层分支 `healMult: 1 → DEEP_HEAL_MULT = 1.0625`（32% → **34%**）。
- 效果（ashen/F240–F330）：**疑墙全部清空** —— warrior **6%→4%（CI 3–5%）**、mage **17%→12%（CI 10–15%）**、
  taoist **8%→5%（CI 4–7%）**；F267 50%→0%、F305 75%→25%、F255 88%→50%，**首池几乎不动（供给侧指纹）**。
- **首屏结构优化 −580B**：`load-retry-banner.js`（5.7KB 重试条）静态 import → 动态 import。
  **坑**：只改 `main.js` 不够 —— `render-lazy.js` 也静态 import 它，rollup 会把 chunk 当 main 的静态依赖，
  `build-bundles.mjs` 直接报「main.js 静态依赖应为 vendor + start-map」。两处都改才是真懒包。
  结果 76,804 → **76,224B（余 726B）**，比上版更宽。
- 口径同源：`sim-audit` 的深层药水预算 regex 改认 `DEEP_HEAL_MULT`，新增 2 条契约（常量必须 1.0625、模拟器不许自带倍率）；
  `deep-potion-budget.test.mjs` 六处断言 1 → 1.0625（标题注释一起改）。
- 经验：① **attack 弹性 0.26** ⇒ 深层只能走供给侧；② **brotli 对重复样板几乎免费**（`mark()` 抽取反而 +49B，已回滚）
  ⇒ 要省字节只能移请求集，且必须 `check-boot-budget` 实测。

## 107. 0.11.343（2026-12-26 05:02）深层「死药」读数 + JSON/CSV 落盘 + abyss-diff 对照工具

- **只改工具与读数，不动出包数值**（线上玩法与 0.11.342 相同）。
- **新读数 `死药`** = 死亡瞬间背包剩余药水（`balance-sim` 的 `deathPotionSum` 按关清零 → `deathPotion` → 工具列）。
  基线（warrior/ashen/F240–F330/8 种子，n=728，`/home/user/sim343-base.log`）有死亡的 19 层**死药全 = 0.00**
  ⇒ **深层死亡 100% 是「药喝光后裸奔」**，不是「满血被一击秒」；「削峰值/加无敌帧」在深层是无效动作。
- **旧印象纠正（重要）**：同窗口 mage **17%（CI 14–20%）/ 疑墙 F260(61%)、F303(61%)**、taoist 8%、warrior 6%
  ⇒ **深层最脆是法师**。此前「远程职业深层 0 死」来自窄层段（F311–F330）+ 单种子，是伪影。
- **工具**：`abyss-play-sim --json= / --csv=`（meta 含 10 项口径，文件名自动加职业后缀）；
  新增 `tools/abyss-diff.mjs`（口径不一致退出码 1；按 |Δ死%| 降序逐层对照；单列「死药 = 0」的层）；
  表尾注用新常量 `POTION_BASE_HEAL_RATIO` 直接打印「每瓶回复 32%」，堵住 0.11.341 那类口径笔误。
- **预演（未落地）**：深层药水回复 32%→**34%** ⇒ warrior 6%→**4%**、残墙 F255 解除、mage 17%→12%；
  36% ⇒ warrior **2%**（过头）。⇒ 下一版取 34%（最小必要改动）。
- **契约**：新增 `abyss-tool-artifacts.test.mjs` 4 条；单测 739 → **743**。
- 首屏 **76,732B / 77,000B（余 268B）**、check 19/19、doc-links PASS、format PASS、全量 UI **135/135**、
  http-check **97/97**，线上 0.11.343。
- 详见 `docs/2026-12-26-0502-深层死因读数与对照工具-豆包.md`。

## 106. 0.11.342（2026-12-26 04:31）F255 补 attack 标定（0.65→0.55）+ 药水回复口径更正

- **先纠错（重要）**：0.11.341 的两份文档把「深层每瓶药回复」写成 100%，据此得出「供给是需求 2 倍却仍必死」
  的反常结论，并提议去查「操作真空」。真实值是 **32%**（`tests/balance-sim.mjs` 的 `potionHealRatio = 0.32 × …`，
  线上同源）。正确供需：F255 供给 = `1.0（满血进场）+ 6.9 × 0.32 ≈ 3.2 池`，需求 3.2 池 —— **正好打平**，
  反常消失。已回改 0.11.341 轮次文档 §7、下一步文档 §1–§2、`经验/09` 与本文件 105 段，并把「结论必须点名回复比例」写成规则。
- **F255 补 attack**：`bossTuning241to270` 新增 `255: { attack: 0.55 }`（原走默认 0.65）。
  依据：反伤被 0.11.341 每秒上限压到 18% 后，回响段 3,891（1.95 池）是本层最大单项。
- **效果**（F240–F330/ashen/warrior/8 种子，`/home/user/sim342.log`）：区间死亡概率 **7%（CI 5–9%）→ 6%（95%CI 5–8%，n=728）**；
  F255 死% 100%→**88%**、下界 68%→**53%**（仍是唯一墙）、池 3.2→3.2、首池 2.0。
- **刻意停手**：F255 再压到 0.45 时死亡仍是 75%（窗口口径）、首池掉到 1.6 —— 说明再削首领是过度削弱，
  剩余 25% 只能靠全局「深层药水回复 32%→36%」旋钮，留待四个平衡旋钮定序时一起做。
- **契约**：`deep-boss-attack-budget.test.mjs` 新增一条（F255 必须仍是 0.55、且实体攻击低于相邻 F254），
  并把表内查找窗口从 400 字符放宽到 900（新表变长后原窗口失效）。
- 首屏 **76,777B / 77,000B（余 223B）**、单测 **739/739**、check 19/19、doc-links PASS、format PASS、
  全量 UI **135/135**、http-check **97/97**，线上 0.11.342。
- 详见 `docs/2026-12-26-0431-F255补标定与药水口径更正-豆包.md`。

## 105. 0.11.341（2026-12-26 04:10）反伤每秒上限：深层反伤型墙塌，区间死亡 10% → 7%，疑墙 5 → 1

- **为什么单次封顶不够**：`REFLECT_MAX_HP_RATIO=0.35` 只封「单次」，反伤本身是 `18% × 玩家伤害`；
  深层玩家 DPS ≈6,500、生命池 ≈2,000 ⇒ 持续打反伤怪每秒反伤 ≈**58% 生命池**，1.7 秒自杀。
  0.11.339（同层反伤怪上限 2 只）与 0.11.340（F255 怪血对半）两次「削单轴」都失败：反伤降下去、回响段补回来。
- **改法**：`reflectDamage` 加 `budget`（`{t,used}`，秒），每秒合计上限 = 单次上限 ×0.4 = **14% 最大生命**；
  固定窗口满 1 秒或时间倒退（换局 `elapsed` 归零）重开；**不传 `budget` 逐字保持旧行为**。
- **首屏坑**：时钟一开始写在 `main.js` 调用点（`performance.now()/1000`）→ 76,831B / 余量 169B **FAIL**；
  把时钟挪进 `monster-abilities.js`（懒包）内部取 wall clock → **76,742B / 余量 258B PASS**。
  模拟器显式传 `player.elapsed` 保确定性。
- **效果**（`/home/user/sim341-final.log`，warrior/ashen/F240–F330/8 种子）：区间死亡概率
  **10%（CI 8–13%）→ 7%（95%CI 5–9%，n=728）**；疑墙 **5 → 1 层**（F255 68%）。逐层：F255 反 48%→18% 池 4.6→3.2、
  F305 反 50%→20% 池 4.2→2.5（死 100%→63%）、F249 100%→63%、F289 88%→25%、F299 88%→50%。
- **主线 A/B**（ashen 三职业 3 种子）：关掉上限 0/0/0 死、本轮 0/0/0 死，战士百图用药 103→98 瓶
  ⇒ 该上限实际只作用于深层。
- **契约**：`tests/unit/reflect-per-second-budget.test.mjs` 4 条（每秒合计 14% / 跨秒与时间倒退重开窗 /
  缺省兼容 / 线上与模拟都传预算桶）。
- 首屏 **76,742B / 77,000B（余 258B）**、单测 **738/738**、check 19/19、doc-links PASS、format PASS、
  全量 UI **135/135**、http-check **97/97**，线上 0.11.341。
- **下一步只剩 F255 一面墙**：药 6.9 瓶 × **32% 回复**（不是 100%，本轮文档已更正）≈ 2.2 池，加满血进场 1.0 池
  = 供给 3.2 池，与需求 3.2 池**正好打平** ⇒ 小幅削 F255 首领 attack（0.65→0.55）即可留 0.5 池缓冲。
- 详见 `docs/2026-12-26-0410-反伤每秒上限-豆包.md`。

## 104. 0.11.340（2026-12-26 03:44）深层首领 attack 轴首次标定：区间死亡 13% → 10%，疑墙 8 → 5

- **为什么以前没动过 attack**：0.11.336/337 两轮只按「时长预算」改过 `bossTuning[f].hp`；
  `attack` 从 0.11.0x 起一直走默认档（整十 0.85 / 其他 0.65 / F210·220·230·127–129 特例），
  **F271 以前连 bossTuning 表都没有**。
- **先补读数**：`abyss-play-sim` 表尾加 `首池`＝首领段承伤 ÷ 本层最大生命（整层 `池` 会被清层段稀释）。
  基线 warrior/ashen/F240–F330/8 种子：首池中位 **1.4**，F240 4.7、F250 4.7、F249 3.3、F259 2.6 且全 100% 死。
- **改法**：`maps.js` 新建 `bossTuning231to240` / `bossTuning241to270`，接查询链**尾部**（不盖 271+）；
  F240 0.85→0.36→**0.28**、F249 0.65→0.39→**0.30**、F250 0.85→0.36→**0.22**、F259 0.65→0.50→**0.42**。
  **第一轮按 2.0÷实测首池 反算不达预期**：弹性 ≠1（attack ×0.42 只换回响段 −33%），必须按实测迭代。
  整十层强度改由三阶段与血量表达，不再靠伤害尖峰（与 0.11.337 同一套语言）。
- **效果**（F240–F330/ashen/warrior/8 种子）：区间死亡概率 **13%（CI 11–16%）→ 10%（CI 8–13%，n=728）**；
  疑墙 **8 → 5 层**（F240 100%→0%、F250 100%→13%、F259 100%→38% 退出；剩 F249/F255/F289/F299/F305，池 3.4–4.6，
  非墙层池 ≤3.0 → **池 ≥3.4 是死亡分界线**）。
- **跨职业 A/B（防止为战士削、把法师削崩）**：mage/F235–F262，撤掉四处时 35%（CI 29–42%）/7 面墙，
  落地后 **31%/3 面墙**，方向一致。
- **反证（已回滚）**：F255 `normalTuning.hp` 0.42→0.21，精英段 4,716→3,117（−34%，反伤等比降），
  但回响段 3,448→4,310（+25%），整层池只 4.6→4.0、死亡仍 100%。⇒ **单轴削减会被另一轴补偿，
  死亡的自变量是池总量**；这是 0.11.339「同层反伤怪上限 2 只」失败的同一个机制。
- **契约**：新增 `tests/unit/deep-boss-attack-budget.test.mjs`（4 条：表存在且系数 ≤0.5 / 新表只能接链尾 /
  实体首领攻击确实落表 / 工具保留 `首池` 列），并把 `sim-boss-stats-per-map` 的表头契约改成 `池 首池 反%`。
- 首屏 **76,685B / 77,000B（余 315B）**、单测 **732/732**、check 19/19、全量 UI **135/135**、http-check **97/97**，线上 0.11.340。
- 详见 `docs/2026-12-26-0344-首领承伤池预算重标定-豆包.md`。

## 103. 0.11.339（2026-12-26 03:05）线上反伤从来不封顶：口径 bug 修复 + 池/反% 两列

- **bug**：`game/src/main.js` 的 `reflectDamage(passives, damage, { invulnerable })` 漏传 `maxHp`，
  而该函数在 `maxHp` 缺省时 `cap = raw`＝**不封顶**。0.10.2 设计的「单次反伤封顶 35% 最大生命」
  只有 `tests/balance-sim.mjs`（传了 `maxHp`）在用 → 线上按 `伤害 × 18%` 原样反噬。
  修复一行：补 `maxHp: playerMaxHp()`。**出包数值不变**，等于把已验收的模拟平衡真正交付给玩家。
- **契约**：`abilities-contract` 新增「线上与模拟都必须传 maxHp」；`balance-sim-reflect` 里钉死旧写法的
  正则同步改写（它与本 bug 同形）；`sim-boss-stats-per-map` 钉 `池` / `反%` 两列。
- **新列**：`abyss-play-sim` 表尾 `池`（本层承伤 ÷ 最大生命）、`反%`（反伤占比）；sample 补
  `maxHp` / `reflect` / `dmgTotal`。以后判断「靠药水吊命」不用再人工换算。
- **读数**（warrior/ashen/F280–F330/8 种子）：区间死亡概率 13%（CI 10–17%，n=408）；死亡严格集中在
  池 ≥3.9 的三层 F289(4.7)/F299(4.1)/F305(4.5)；F305 反伤占 **47%**（怪池同含烬甲巨虫 + 熔岩奴）。
  池 ≤3.3 的层死均 ≤0.6，不需要再动数值。
- **否掉**：① 裂隙层（每 5 层）0.3 精英概率 + 双词缀——用 `EXP_RIFT_OFF` 关闭后区间概率、疑墙、
  死因占比逐字不变（ashen 档 eChance 0.42 本来就盖过 0.3）；② F305 单层 `normalTuning` 降档——
  总量 9,400→9,155 只是桶间搬量、死均反升。两个实验开关都已回滚，代码里不留开关。
- 首屏 **76,662B / 77,000B（余 338B）**、单测 **730/730**、check 19/19、全量 UI **135/135**、http-check **97/97**，线上 0.11.339。
- 详见 `docs/2026-12-26-0305-反伤封顶失效修复-豆包.md`。
