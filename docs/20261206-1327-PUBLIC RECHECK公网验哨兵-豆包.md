# 0.10.70 PUBLIC RECHECK 公网验哨兵

## 结论

`PUBLIC RECHECK | dry pass | rounds 5 | p50 2175 | max 2405 | baseline 2948 | alert n | exit 0`

`tools/public-recheck.mjs` 已完成第一次真实公网验证：dry 零请求、5 轮有效采样、每轮 main.js 均 200、CSS 全内联、无 ALERT、退出 0；另用复用报告 + `--baseline 1` 验证了 ALERT 红字与退出 2。

## dry-run

- 正确 URL：`https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech`
- 输出 `DRY | 8 visits | 3 warmup + 5 samples | no request sent`，并列出 8 个带 `publicrecheck` 查询参数的 URL，退出 0。
- 为确认“零请求”不是只靠文案：本地起计数 HTTP 服务，指向它跑 dry，服务端 `GET` 命中 `0`，dry 退出 0。
- 参数/路径检查：缺 `--url` 退出 1；`--help` 退出 0；`--dry` 在创建报告目录/启动 second-gate 之前返回。

## 真公网 5 轮

3 轮 warmup 丢弃（total 1906 / 2348 / 1832ms），5 轮采样：

| 轮次 |  total | doc TTFB | main.js | CSS    |
| ---- | -----: | -------: | ------: | ------ |
| 1    | 2056ms |    660ms |     200 | inline |
| 2    | 2405ms |   1163ms |     200 | inline |
| 3    | 2218ms |   1092ms |     200 | inline |
| 4    | 2120ms |    754ms |     200 | inline |
| 5    | 2175ms |    776ms |     200 | inline |

- p50 **2175ms**，max **2405ms**；baseline 2948ms，p50 偏离 **-26.2%**（-773ms），max 偏离 **-18.4%**（-543ms）。
- `click-load` p50 2148ms、max 2396ms；`load-play` p50 11ms、max 27ms；click→可操作几乎全在等主包/首屏，初始化只占十几毫秒。
- 文档 TTFB 中位 **776ms**，范围 660–1163ms；5 次 main.js 全 200；页面 CSS 全部内联，没有外部 CSS 请求，因此工具输出 `css=inline`。
- 无 ALERT，退出 **0**。

## ALERT 负例

- `node tools/public-recheck.mjs ... --reuse-json dist/measure/public-recheck.json --baseline 1`
- 复用已有报告，不再发请求；输出 `ALERT` 带 ANSI 红字（日志中为 `\x1b[31mALERT ... \x1b[0m`），退出 **2**。
- 这同时验证了 `--baseline` 覆盖和 `--reuse-json` 无网络路径；正式默认 baseline 仍是 2948ms。

## 工具改动

- `tools/second-gate.mjs`：每轮记录文档 TTFB（navigation timing）、main.js HTTP 状态/TTFB、所有 `.css` 响应状态；CSS 内联时自然为空。
- `tools/public-recheck.mjs`：新增 `--baseline MS`、`--reuse-json PATH`；输出每轮 total / doc-ttfb / main / css；ALERT 行加 ANSI 红色；增加 p50 相对 baseline 的百分比。
- 默认行为不变：3 轮 warmup + 5 轮采样、baseline 2948ms、超 10% 退出 2、报告写 `dist/measure/public-recheck.json`。

## 边界

- 本次打的是公网 **0.10.64**，不是 0.10.69/0.10.70；结果只证明工具链和当前线上，不代表新版本已部署。
- baseline 2948ms 来自旧版公网估算；本次 p50 2175ms 低 26.2%，样本只有 5 轮且受网络时段影响，不能据此直接把门限收紧。部署 0.10.70 后应在同一 URL、同一时段复跑，再决定是否重设 baseline。
- CSS 目前全部内联；以后若拆出外链 CSS，工具会自动采集其状态码，不需要改命令。
