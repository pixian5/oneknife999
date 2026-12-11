# HANDOFF：一刀999 交接文档

> 更新时间：2026-12-08  
> 适用仓库：`/home/user/repo-local`（Linux 云主机）；macOS 本机目录 `/Users/x/code/oneknife999` 不要与 VM 混用。  
> 接手后先读本文件，再读 `README.md` 的【当前开发进度】【下一步待实现】。

## 1. 当前版本与状态

| 项 | 值 |
|---|---|
| 当前版本 | **0.11.7** |
| 代码提交 | `69f02af`（0.11.7 法师降身板） |
| 最新文档提交 | 以 `git log -1 --oneline` 为准（本文件提交后即最新） |
| Tag | `v0.11.7` |
| 线上入口 | https://tx.xbz.app |
| 线上版本 | **0.11.7** |
| 线上回读 | `/VERSION=0.11.7`、`/healthz=ok`、`/asset-packs.json=0.11.7`、SW `oneknife999-v0.11.7` |
| 首屏 gzip | **16,019B** |
| `main.js` | **109,803B**，SHA-256 `db5fe3dbcadbd8ac1309383a501369f0091f079cc318ba9b32901fd02ac41058` |
| 线上 0.11.6 备份 | `/var/backups/yidao-0.11.6-20261208-143410.tar.gz` |
| 三端状态 | GitCode HEAD = 本地；GitHub orphan 镜像已同步；`check:three-end` drift 0 |

## 2. 0.11.7 本轮改了什么

只改法师，不动战士、道士、怪物、地图、技能、掉落和药水规则。

| 项 | 0.11.6 | 0.11.7 |
|---|---:|---:|
| 法师基础生命 | 235 | **90** |
| 法师基础防御 | 10 | **0** |
| 等级生命成长 | 每级 +18 | 不变 |
| 装备生命/防御 | 正常计入 | 不变 |
| 药水回复 | 32% 最大生命 | 不变 |

同步修改：

- `game/src/classes/mage.js`：`hp: 90`、`defense: 0`，带中文注释。
- `game/src/config.js`：职业卡文案改为 `生命 90 · 法力 240`。
- 三份测试的 `BASE_HP.mage` 改为 90：`tests/difficulty-probe.cjs`、`tests/e2e-100-shots.cjs`、`tests/e2e-ten-clear-runs.cjs`。

结果：

- seed 1–100：**7 死 / 7 个种子**。
- seed 101–200：**2 死 / 2 个种子**。
- 合并：**9 死 / 200 种子 = 4.5%**。
- 死亡分布：第 5 关 1 次、第 6 关 5 次、第 8 关 3 次；第 1–4 关 0 死。
- 战士 50 种子：**192 死**，与 0.11.6 完全一致。
- 道士 50 种子：**0 死**，与 0.11.6 完全一致。

## 3. 未完成项

### P0：真人试玩

模拟 AI 会稳定走位、按 45% 自动喝药；真人可能明显更脆。重点试玩第 5、6、8 关，记录：

- 死亡次数、死亡时等级/装备/药水数量；
- 死亡来源（普通怪/精英/Boss/危险区）；
- 第 1–4 关是否因为 90 基础生命频繁回城。

### P1：决定是否回调

- 如果真人觉得太脆：按 **90 → 100 或 105** 回调，保持防御 0，重跑 200 种子，目标死亡回到 **2–5 死 / 200 种子**。
- 不要直接回到 120 以上：120/10 在模拟里只有 1 死，等于接近零死。

### P2：如果真人仍觉得太硬

不要再砍生命。75/0 是 **21 死 / 100 种子**，60/0 是 **1,033 死 / 100 种子**，再往下是断崖。下一步改：

1. 第 5–10 关怪物命中/攻击闸门，让高威胁单位能绕过 `attackGate=3.1s` 或 `MAX_WINDUP_ATTACKERS=1`；
2. 第 5–10 关药水掉落或自动喝阈值；
3. 远程/冲锋怪，给法师制造必须走位的压力。

任何全局改动必须先过战士红线：战士 50 种子 192 死，已经是主要死亡职业。

### P3：发布收尾

0.11.7 已部署，无需重复发版。后续若只改文档，不升版本；若改源码，按规则 **+0.0.1**，并同步 `VERSION`、`package.json`、`package-lock.json`、`game/src/main.js`、`game/sw.js`、`game/asset-packs.json`、README、CHANGELOG、文档索引、经验文档。

## 4. 已否决方案

| 方案 | 结果 | 结论 |
|---|---|---|
| 第 5–10 关 `aggroMult` 1.5 / 2.0 | 50/30 种子仍 0 死 | 目标怪 1.3s 才能从 220 跑到 46px，法师 0.76s 一发，通常 2–3 发击杀；不要再加仇恨 |
| 怪群密度 2 倍 / 3 倍 | 法师 100 种子仍 0 死 | 全局攻击闸门 3.1s + 同时前摇 1 只，密度只增加目标数，不增加承伤 |
| 2 倍密度 + 清怪 5→8 | 法师仍 0 死 | 多打几个营位也突破不了单次伤害与回复 |
| 临时允许 2 只同时前摇 | 法师仍 0 死 | 闸门在第一次出手时就锁住后续起手，临时放宽不够 |
| 隐藏 `potionPower` 0.5 / 0.2 / 0.1 | 0 / 2 / 3 死 | 商店仍写“恢复 32%”，UI 与实际不一致，属于隐藏削弱；已放弃 |
| 继续降法师生命到 75 / 60 | 21 死 / 1,033 死 | 90/0 已是窄带膝点，再降是断崖，不允许 |
| 全局 `attackMult` 加压 | 先打穿战士 | 战士 192 死是红线，任何全局攻击加压先过战士回归 |

## 5. 关键路径

### 游戏源码

- `game/src/classes/mage.js`：法师完整配置（生命、防御、技能、射程、攻速）。
- `game/src/config.js`：职业元数据与职业卡 `statLabel`。
- `game/src/runtime.js`：`playerMaxHp()`，包含 `hero.hp + level*18 + 装备生命 + 套装生命`。
- `game/src/combat.js`：承伤公式、攻击闸门 `attackGate=3.1s`、`MAX_WINDUP_ATTACKERS=1`。
- `game/src/maps-core.js` / `game/src/maps.js`：关卡难度、`aggroMult`、第 8 关禁门力场。
- `game/src/main.js`：战斗主循环、药水使用、死亡/复活。
- `game/sw.js`、`game/asset-packs.json`、`game/index.html`、`game/main.js`、`game/vendor.js`：构建产物，不要手改。

### 模拟与测试

- `tests/balance-sim.mjs`：三职业 10 关平衡模拟器。
- `tests/unit/`：365 条单测。
- `tests/difficulty-probe.cjs`：难度探针，内含 `BASE_HP.mage`。
- `tests/e2e-100-shots.cjs`、`tests/e2e-ten-clear-runs.cjs`：端到端跑图，内含 `BASE_HP.mage`。
- `tests/ui-smoke.cjs`、`tests/ui-lazy-render-race.cjs`：UI 冒烟与懒加载回归。

### 文档

- `README.md`：版本、部署表、【当前开发进度】【下一步待实现】。
- `CHANGELOG.md`：版本变更。
- `文档索引.md`：docs 全量索引。
- `docs/20261208-1428-法师降身板-豆包.md`：0.11.7 完整实验记录。
- `docs/20261208-1428-当前开发进度-豆包.md`：0.11.7 进度与数字。
- `docs/20261208-1428-下一步待实现-豆包.md`：后续方案与边界。
- `docs/20261208-1400-怪群密度试验-豆包.md`：密度试验否决记录。
- `docs/11-数值配置基线.md`：数值单一事实源；0.6.6 的 235/10 表已标注为历史。
- `经验/02-战斗与数值经验.md`：战斗/数值避坑经验。

### 发布脚本

- `tools/deploy-tencent.sh`：腾讯云部署，自动备份上一版。
- `tools/release-mirror.mjs`：GitHub orphan 镜像同步（过滤 workflow 文件）。
- `tools/check-three-end.mjs`：本地/GitCode/GitHub 版本与 tag 校验。
- `tools/release-bump.mjs`：版本号与构建产物版本同步。

## 6. 环境依赖

- 执行环境：Linux 云主机，仓库 `/home/user/repo-local`。
- Node.js **v22.23.4**，npm **10.9.9**，Python **3.12.11**。
- 无头浏览器：`/usr/local/bin/chromium`；跑浏览器测试必须带 `ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium`。
- 本项目是纯前端 + Node 工具链，不需要 MySQL/Docker。
- 腾讯云：`tx.xbz.app`（`43.142.248.245`），SSH 凭据已配置在环境外，不要写进仓库。
- Git 远端：
  - `gitcode`：GitCode 主仓库，`main` + tag；
  - `github`：GitHub orphan 镜像，只同步 `main`，不推 workflow。
- 部署/发布凭据、SSH key、GitCode token 均不在仓库内；换机器时需单独注入。

## 7. 验证命令

### 日常全量验证

```bash
cd /home/user/repo-local
ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium npm run verify
```

覆盖：maps seed 校验、构建、`check`、首屏预算、格式、365 单测、素材预算、UI 懒加载回归。

### 分项检查

```bash
npm run check
npm run check:boot-budget
npm run test:unit
npm run test:assets
ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium npm run test:ui
```

### 法师 100 种子模拟

```bash
rm -f /tmp/mage-*.csv
seq 1 100 | xargs -P 8 -I{} sh -c 'node tests/balance-sim.mjs \
  --classes=mage --maps=10 --seed={} --out=/tmp/mage-{}.csv \
  --no-supply --no-guarantee --no-cooldown \
  --stage7-guarantee=30 --stage7-potions=2 >/tmp/mage-{}.log 2>&1'
```

聚合死亡与伤害：

```bash
python3 - <<'PY'
import csv, glob
rows = [r for f in glob.glob('/tmp/mage-*.csv') for r in csv.DictReader(open(f))]
print('runs', len(rows), 'deaths', sum(int(r['deaths']) for r in rows))
PY
```

### 线上回读

```bash
curl -fsS https://tx.xbz.app/VERSION
curl -fsS https://tx.xbz.app/healthz
curl -fsS https://tx.xbz.app/asset-packs.json
curl -fsS https://tx.xbz.app/sw.js | grep -o 'oneknife999-v[0-9.]*' | head -1
```

## 8. 发布顺序

```bash
cd /home/user/repo-local
# 1. 源码改动后先升版（当前 0.11.7，下一版 0.11.8）
npm run release:bump -- 0.11.8

# 2. 构建与验证
npm run build
ONEKNIFE_CHROMIUM_PATH=/usr/local/bin/chromium npm run verify

# 3. 提交代码与文档，打 tag
git add -A
git commit -m "0.11.8 ..."
git tag -a v0.11.8 -m "0.11.8 ..."

# 4. 推 GitCode
git push gitcode main
git push gitcode v0.11.8

# 5. 同步 GitHub orphan 镜像并推 tag
npm run release:mirror
git push github v0.11.8

# 6. 部署腾讯云
npm run deploy:tencent

# 7. 三端校验
npm run check:three-end
```

注意：`git push` 会触发 pre-push 的 `release:e2e`，它会临时升到下一版做 dry-run/rollback，不要在工作区有未提交的已跟踪改动时推送。

## 9. 回滚

```bash
cd /home/user/repo-local
npm run release:rollback -- --help
```

线上 0.11.6 备份：`/var/backups/yidao-0.11.6-20261208-143410.tar.gz`。回滚前先确认备份存在，回滚后回读 `/VERSION`、`/healthz`、`/asset-packs.json` 和 SW 版本。

## 10. 接手注意事项

1. **不要混用 macOS 本机与 VM**：VM 仓库是 `/home/user/repo-local`；本机 `/Users/x/code/oneknife999` 不参与本次部署。
2. **不要手改构建产物**：`game/main.js`、`game/vendor.js`、`game/index.html`、`game/sw.js`、`game/asset-packs.json` 由 `npm run build` 生成。
3. **改源码必须升版**：+0.0.1，满十进一；只改文档不升版。
4. **每轮必须验证后再停**：至少 `npm run check`；改战斗/数值必须跑 200 种子 + 战士/道士回归。
5. **法师 90/0 是刻意砍到窄带膝点**：不要因为“看起来太低”直接改回 235；先看真人试玩。
6. **任何加压先过战士红线**：战士 50 种子 192 死，是当前最脆弱的职业基线。
7. **文档必须同步**：README 的【当前开发进度】【下一步待实现】、`CHANGELOG.md`、`文档索引.md`、`经验/` 对应分类。
