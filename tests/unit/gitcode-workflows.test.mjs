// GitCode Actions 工作流 step.name 规则单测。
// 平台只接受半角标点；全角括号/逗号会让 workflow 在创建 stage 前就失败。
import test from "node:test";
import assert from "node:assert/strict";
import { extractStepNames, validateStepName } from "../../tools/gitcode-workflows.mjs";

test("validateStepName：中文、数字、空格与半角标点合法", () => {
  assert.equal(validateStepName("三端门禁 - 等 tag/镜像/VERSION 追平, 最多 75s"), null);
  assert.equal(validateStepName("Install Node.js 22"), null);
  assert.equal(validateStepName("a_b,c;d:e.f/g(h)"), null);
});

test("validateStepName：全角括号与全角逗号不合法", () => {
  assert.match(validateStepName("三端门禁（等待）"), /只允许/);
  assert.match(validateStepName("三端门禁，等待"), /只允许/);
});

test("validateStepName：空名称与超长名称不合法", () => {
  assert.equal(validateStepName(""), "不能为空");
  assert.equal(validateStepName("   "), "不能为空");
  assert.match(validateStepName("字".repeat(129)), /最多 128/);
  assert.equal(validateStepName("字".repeat(128)), null);
});

test("extractStepNames：只抓 steps 下的 name，忽略 job 名称和后续字段", () => {
  const text = `name: Demo
jobs:
  build:
    name: 构建任务
    runs-on: [ubuntu-latest, x64, small]
    steps:
      - name: 第一步
        run: echo hi
      - name: "第二步"
        run: echo hi
    timeout-minutes: 5
`;
  assert.deepEqual(extractStepNames(text), [
    { line: 7, name: "第一步" },
    { line: 9, name: "第二步" }
  ]);
});
