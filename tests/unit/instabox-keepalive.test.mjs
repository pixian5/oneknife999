// 0.11.445：Instabox 长窗口保活工具的契约。
// 记这几条是因为「沙箱冷却」会造成稳定假红：部署成功、箱体睡着、根路径返回
// `This URL is not published.` + 全资源 404，而冒烟只报「没续上存档」，很容易误判成代码坏了。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../tools/instabox-keepalive.mjs", import.meta.url), "utf8");

test("能识别「not published」冷却态，并给出重新部署的处理指引", () => {
  assert.match(source, /This URL is not published/, "必须显式匹配冷却正文");
  assert.match(source, /state: "cold"/, "冷却要单独成一种状态，不能混成 down");
  assert.match(source, /ALLOW_INSTABOX_DEPLOY=1 bash tools\/deploy-instabox\.sh/, "要打印可执行的恢复命令");
});

test("退出码分层：活着 0 / 冷却 2 / 不可达 1（调用方可以据此分支）", () => {
  assert.match(
    source,
    /process\.exit\(first\.state === "alive" \? 0 : first\.state === "cold" \? 2 : 1\)/,
    "退出码必须能区分「冷却」与「真不可达」"
  );
});

test("保活默认 5 分钟一轮且不主动部署（避免意外覆盖线上）", () => {
  assert.match(source, /argValue\("interval", "300"\)/, "默认间隔应为 300 秒");
  assert.doesNotMatch(source, /deploy-instabox\.sh`?\s*\)/, "保活脚本不应自己发起部署");
  assert.match(source, /本脚本不主动部署/, "要在注释里写清这个边界");
});

// 0.11.446：冒烟脚本必须在开浏览器前先判「未发布」，否则冷却会伪装成代码回归。
const smokeSource = readFileSync(new URL("../../tools/online-smoke.cjs", import.meta.url), "utf8");

test("online-smoke 开浏览器前先卡「not published」，并给恢复命令、退出码 2", () => {
  assert.match(smokeSource, /assertPublished/, "要有独立的已发布判定");
  assert.match(smokeSource, /This URL is not published/, "必须识别冷却正文");
  assert.match(smokeSource, /process\.exit\(2\)/, "冷却要走快失败退出码");
  const assertIdx = smokeSource.indexOf("assertPublished(BASE_URL)");
  const launchIdx = smokeSource.indexOf("chromium.launch(");
  assert.ok(assertIdx > 0 && launchIdx > assertIdx, "判定必须排在 launch 之前");
});
