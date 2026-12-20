# 首屏回收 212B：terser 只开 pure_getters（0.11.73）

## 起因

0.11.72 收尾时首屏只剩 **47B**（76,953B / 77,000B），而待办里还压着一批必须动首屏文件的事（升级提示类文案、深层「卡/按T」双口径、
`render-hud.js` 里的键位口径）。不先回收字节，下一轮连 bump 版本号都可能把预算顶爆。

## 试了哪些、各回收多少

统一在 `tools/build-bundles.mjs` 的 terser `compress` 上加单开关，每次 `npm run build` 后读 `check:boot-budget`（基线 76,953B / 余 47B）：

| 开关 | 实测 | 相对基线 |
|---|---:|---:|
| `unsafe: true`（全家桶） | 76,847B | **-106B** |
| `unsafe_comps: true` | 76,940B | -13B |
| `unsafe_math: true` | 76,953B | 0 |
| `unsafe_proto: true` | 76,953B | 0 |
| `unsafe_arrows + hoist_props + inline:3` | 76,953B | 0 |
| `pure_getters + unsafe_comps` | 76,826B | -127B |
| **`pure_getters: true`（单开）** | **76,741B** | **-212B** |
| 早前试过：`ecma:2020` | 76,938B | + |

结论：**单开 `pure_getters` 收益最大**，而且两个「组合」都比它差（`pure_getters+unsafe_comps` 只回收 127B）——terser 的优化之间会互相牵制，
不要凭直觉叠加。

## 为什么敢开

- `pure_getters: true` 的语义是「断言读对象属性没有副作用、也不会抛异常」。本项目所有运行时状态（`state`、`config` 表、地图数据）都是
  **普通对象字面量**，没有 `get` 访问器、没有 Proxy；存档读回也是 `JSON.parse` 出来的纯数据。
- 风险面相对 `unsafe: true`（还含 `unsafe_proto`/`unsafe_methods`/`unsafe_symbols` 等）小得多，属于「项目里可以证明为真」的假设，
  而不是「赌它不出事」。
- 开完跑了 **单测 422/0** + **全量 UI 58/58**（302s，改前一轮）与 bump 后再跑的 58/58，两轮都绿。

## 结果

- build 后首屏 **76,741B / 77,000B（余 259B）**；`release:bump 0.11.73` 之后再量 **76,760B（余 240B）**——版本号本身波动 +19B。
- 相对 0.11.72 的 47B 余量，**净回收 193B**（含 bump 波动）。
- 单测 **422/0**；`npm run check` PASS（962 文档 / 1,941 链接）；全量 UI **58/58**（300s）。

## 经验

1. 预算见底时，**先扫一遍 terser 单开关的收益/语义面**，比去砍文案高效得多：一次 `pure_getters` 抵得上删几十条中文提示。
2. 开关要**单独测**：本轮 `unsafe` 全家桶 -106B，但单开 `pure_getters` -212B；组合反而更差。
3. 开压缩开关属于「改构建语义」，必须配 **单测 + 全量 UI 双绿**再发布，并在 CHANGELOG/HANDOFF 里写明「为什么这个假设在本项目成立」。

## 遗留

- 0.11.65–73 仍未部署（巡检轮禁部署，线上 0.11.8）；
- 首屏余量回到 **240B**，下一轮可以开始动那批首屏文案（升级提示之外的深层「卡/按T」、`render-hud.js` 键位口径），一动一批、量一次；
- 320 装备格 26×26、商店竖屏真弹层、深层底图变体、真机 hazards、六项线上玩法仍待拍板。
