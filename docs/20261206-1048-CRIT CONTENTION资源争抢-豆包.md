# CRIT CONTENTION 资源争抢拆解（2026-12-06 10:48）

## 结论

- 主包 **643ms 发出**，**646ms 首字节（TTFB 5ms）**，**3282ms 下载完**，**3292ms 执行完**（`boot:state-ready` 代理）。2.7s 的第二道门里，**下载占 2635ms**，执行只占 10ms；不是 TTFB，也不是初始化。
- 5 个 critical 与主包重叠 **1977ms**；critical 传输 **53,586B**，主包 **102,125B**，critical 占两者字节 **34.4%**。`render.js` 一项 37,216B，占 critical 的 **69.4%**，是最大的争抢源。
- `fetchPriority="low"`（5 轮）`click-load 2702→2711ms`（+9ms，噪声），FCP 544→540ms；减到 3 个 critical（5 轮）`2692ms`（-10ms，噪声），FCP 540ms。**降优先级/减并发都没有可归因收益**；主包与 `render + monster` 的字节才是主体。
- 本地服务发的是 **identity**，不是 br：`main.js` 102KB，而 `main.js.br` 只有 **30,654B**；`render.js` 37,216B / br 11,757B；`monster-data` 12,600B / br 5,085B。**2.64s 下载是本地 identity 口径，不能当公网预算**；公网必须用 br 复测后再决定砍谁。

## 时刻表（5 轮中位，4G 假网，identity）

| 资源          | 请求 | 首字节 | 完成 | 传输字节 |
| ------------- | ---: | -----: | ---: | -------: |
| main.js       |  643 |    646 | 3282 |  102,125 |
| warrior chunk |  637 |    640 | 1131 |    1,253 |
| mage chunk    |  638 |    642 | 1136 |    1,280 |
| taoist chunk  |  638 |    644 | 1144 |    1,237 |
| render.js     |  640 |    644 | 2624 |   37,216 |
| monster-data  |  640 |    644 | 1957 |   12,600 |

- 主包与 critical 几乎同时起跑（critical 早 3–6ms），重叠窗 **1977ms**；`render.js` 到 2624ms，主包到 3282ms，两者都在点击后 2s 左右，属于同一段带宽争抢。
- `mainExecStartAt` 3287、`mainExecDoneAt` 3292，说明下载完后 5ms 进入主包体、10ms 到 `boot:state-ready`；`load-play` 13ms。**下载完 = 基本可用**，没有额外的执行/初始化黑洞。
- 字节占比 34.4% 是按传输字节算的代理值，不是 H2 带宽的精确积分；H2 多流共享，实际每流分配还会受流控影响。

## 降优先级 / 减并发实验

| 版本                                  | click-load（5轮中位） | 菜单 | FCP | critical 重叠 | critical 字节 |
| ------------------------------------- | --------------------: | ---: | --: | ------------: | ------------: |
| 基线：5 个 critical，high             |                  2702 |  667 | 544 |          1977 |        53,586 |
| critical 全部 low                     |      2711（+9，噪声） |  668 | 540 |          1985 |        53,586 |
| 只留 3 个：warrior + render + monster |     2692（-10，噪声） |  668 | 540 |          1966 |        51,069 |

- low 没有改变 `render.js` 的完成时刻（仍在 2.6s 左右）；`fetchpriority` 对 `modulepreload` 的 H2 流分配没有可见效果。
- 3 个 critical 只去掉 mage/taoist 两个 1.2KB 小请求，字节只少 2,517B；主包下载仍 2.62s，说明不是“并发数”而是“大块字节”。
- 3 个 critical 对 mage/taoist 玩家意味着职业 chunk 改到点击后加载，不能算完全免费；本轮只验证 warrior 路径。

## 可砍部分（不砍功能，先拆懒）

`dist/bundle-report-0.10.65.json` 的 main 包 rendered 体积：

| 模块                     |            rendered | 处理建议                                  | 风险                                       |
| ------------------------ | ------------------: | ----------------------------------------- | ------------------------------------------ |
| `monster-abilities.js`   |             16,644B | 与首个精英/Boss 的怪物技能一起懒加载      | 首图若有带技能怪，必须确保技能在刷怪前到达 |
| `persist.js`             |              9,508B | 启动只留读档；导入/导出/重置 UI 懒加载    | 不能影响开局读档                           |
| `render-lazy.js`         |              7,084B | 首帧后加载                                | 与绘制层时序耦合，需回归                   |
| `elite.js` + `threat.js` |     3,849B + 2,990B | 后续地图/精英出现前加载                   | 首图若已启用精英/威胁，不能移              |
| `render.js`              | 37,216B（critical） | 拆核心绘制与特效/面板，比继续切 main 更值 | 绘制是第二道门必需，拆分不能增加串行等待   |
| `input.js` / main 核心   |     16,525B / 134KB | 不动                                      | 移动与开局必需                             |

- 这些都是“移动加载时机/拆包”，不是删功能；但必须按首图实际用到的系统验证，不能盲移。
- **优先级判断要等 br 口径**：本地 identity 下 main 102KB 看起来最大；br 后 main 30.6KB、render 11.8KB、monster 5.1KB，排序和占比会变。先在 `second-gate` 加 br 协商复测，再决定砍 main 还是 render。

## 复现

```bash
# 基线 5 轮
node tools/second-gate.mjs --root /tmp/oneknife-065-game --rounds 5 --json /tmp/crit-before5.json
# critical low 5 轮
node tools/second-gate.mjs --root /tmp/oneknife-065-critlow --rounds 5 --json /tmp/crit-low5.json
# 3 critical 5 轮
node tools/second-gate.mjs --root /tmp/oneknife-065-crit3 --rounds 5 --json /tmp/crit-3.json
```

## 产物与边界

- `tools/second-gate.mjs` 新增 `mainTtfbMs/mainDownloadMs/mainExecStartAt/mainExecDoneAt/criticalOverlapMs/criticalBytes/mainBytes/criticalByteSharePct/criticalTimeline`，可复现上述时刻表。
- 本轮未改 `game/index.html`，仍是 0.10.65；low/3 只存在 `/tmp` 副本，不发布。
- 本地 H2 服务未做 br 协商，`mainBytes` 是 identity；公网结论必须用 br 与 `--no-throttle` 复测。
