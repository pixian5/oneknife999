// 0.10.26：战斗规则合并为单一按需包。
//
// 0.10.24 的三个动态 import 会让选职业时并发 3 个请求；4G 下三笔 RTT/队头等待
// 会拖慢「可交互」。这里只做静态 re-export，Rollup 会把三个源模块收进同一个
// chunks/combat-pack.js，主入口仍只保留一次 import()。
export * from "./monster-abilities.js";
export * from "./elite.js";
export * from "./threat.js";
