# BOOT BREAKDOWN：首屏 3.94s 的真实构成（0.10.64）

日期：2026-12-06 07:53（Asia/Shanghai）
模型：豆包
版本：0.10.64（本轮为只读测量 + 工具入仓，未改产品代码，不升版）

## 结论行

```text
BOOT BREAKDOWN | tcp 854 | html 1860 | js-exec 28 | render 125 | playable 3936 | bottleneck resource-load 1998ms
```

`playable` 的口径不是“画布出现”，而是**真实按下 `KeyD` 后角色存档坐标发生变化**。上一轮缓存文档里的 3.4s 是“画布可玩”口径；真实可操作要晚约 0.5s。

## 六轮原始数据（两批各 3 轮；公网 Instabox，桌面 1440×900，headless Chromium）

| 轮次 | tcp | html | js-exec | render | playable | resource-load |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 823 | 1819 | 27 | 123 | 3941 | 1972 |
| 2 | 737 | 1684 | 23 | 135 | 3696 | 1854 |
| 3 | 800 | 1754 | 29 | 125 | 3931 | 2023 |
| 4 | 885 | 2454 | 29 | 119 | 5041 | 2439 |
| 5 | 1066 | 1900 | 30 | 134 | 4222 | 2158 |
| 6 | 1003 | 2006 | 26 | 125 | 3870 | 1713 |
| 中位 | **854** | **1860** | **28** | **125** | **3936** | **1998** |

## 时间轴拆分（中位）

| 阶段 | 数值 | 说明 |
| --- | ---: | --- |
| DNS | 0ms | 同一主机名，无额外解析 |
| TCP 建连 | 854ms | 含 TLS；TLS 单独约 **590ms** |
| TTFB | 582ms | `requestStart → responseStart` |
| HTML 完成 | 1860ms | `navigationStart → responseEnd`，包含上面的建连 |
| FCP | 1872ms | 首个内容绘制 |
| 首帧 | 3886ms | `boot:first-frame` |
| 可玩 | 3936ms | 键盘按下并验证角色坐标变化 |
| JS 执行 | 28ms | 选职业后、按键前的 `Performance.getMetrics.ScriptDuration` |
| 布局 + 样式 | 125ms | `LayoutDuration + RecalcStyleDuration`（119.5 + 5） |

## 3.94s 里各占多少

| 类别 | 毫秒 | 占可玩时长 |
| --- | ---: | ---: |
| HTML 到达（含建连） | 1860 | 45.9% |
| 选职业后的模块/资源加载 | 1998 | 50.1% |
| JS 解析执行 | 28 | 0.7% |
| 浏览器布局/样式 | 125 | 3.2% |

HTML 段包含 TCP，和资源加载段不能简单相加当成互斥四段；但结论不变：**代码执行与浏览器渲染合计只有约 152ms（3.9%），95% 的时间在等网络/资源。**

## 最长的一段：resource-load 1998ms

六轮的资源瀑布中位：

| 波次 | 六轮中位耗时 | 传输字节 | 典型起止（第 1 轮） |
| --- | ---: | ---: | --- |
| 主包 `main + vendor + start-map` | **873ms** | 57,899B | 1844 → 2726（第 1 轮） |
| 职业 chunk `warrior-*.js` | **355ms** | 948B | 2740 → 3076（第 1 轮） |
| 绘制链 `render.js → monster-data` | **778ms** | 19,567B | 3078 → 3836（第 1 轮） |

关键异常：`warrior` 只有 **948B**，却要 **355ms**；`render.js` 13,450B 约 **385ms**、`monster-data` 6,117B 约 **389ms**；主包三个文件并行也要 **873ms**。这说明瓶颈不是“文件太大”，而是**每个请求约 330–400ms 的固定等待**（个别轮次 500ms+），以及 `render.js → monster-data` 的串行依赖把等待叠成 778ms。

JS 执行只有 27ms、V8 编译约 0–1ms、长任务数组为空；没有证据表明主线程被解析/执行卡住。`longTasks=[]` 不能单独证明“绝对没有长任务”，但和 `ScriptDuration`、`TaskDuration` 对得上，足以排除 JS 执行是主因。

## 回答“是解析执行 JS、初始化资源包，还是等网络”

- **不是 JS 解析执行**：27ms，占 0.7%。
- **不是浏览器渲染**：布局 + 样式 125ms，占 3.2%。
- **是等网络/资源**：HTML 1.75s + 资源瀑布 1.97s；其中主包、职业 chunk、绘制链三波串行，单请求固定延迟 330–400ms（个别轮次到 500ms+）。
- 下一轮若继续优化，方向应是**减少串行波次、合并首屏模块、查代理/边缘节点单请求延迟**，不是继续裁 JS 字节或改渲染代码。

## 测量方法

- 工具：`tools/boot-breakdown.mjs`；命令 `npm run audit:boot-breakdown`。
- 每轮新开浏览器进程，避免连接复用与磁盘缓存污染；URL 带随机 `bootbreakdown` 查询串。
- 选职业后、按键前取 `Performance.getMetrics`，确保 `ScriptDuration` 不混入游戏主循环与保存点击。
- 可玩判定：按下 `KeyD` 420ms，点 `#saveBtn`，读取 `localStorage['oneknife999-prototype-save-v4']` 的 `player.x/y`；位移 >5 才算可玩。三轮均一次通过。
- 页面自身 marks 与 Resource Timing 交叉核对；`probe:render-ready`、`probe:first-frame` 由测试在选职业前挂监听补打。

## 局限

- 单宿主、单地域、桌面 headless；不代表移动网络/低端机。
- 本机到 Instabox 的链路本身有约 0.8s 建连、0.56s TLS；这是当前测量环境的一部分，换网络后绝对值会变，但“资源瀑布占比最高”的结构应复测确认。
- 没有做 4G/3G 限速；弱网下资源等待只会更重，不会变成 JS 瓶颈。
