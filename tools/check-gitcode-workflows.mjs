// 推送前校验 .gitcode/workflows/*.yml 的 step 名称。
// GitCode Actions 首次运行曾因全角括号直接 FAILED，且 jobs 为空；
// 这里把平台侧规则前移到本地 npm run check，避免再靠真实 CI 才发现。
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { extractStepNames, validateStepName } from "./gitcode-workflows.mjs";

const DIR = ".gitcode/workflows";
if (!existsSync(DIR)) {
  console.log("[gitcode-workflows] SKIP 无 .gitcode/workflows");
  process.exit(0);
}
const files = readdirSync(DIR)
  .filter((name) => /\.ya?ml$/.test(name))
  .sort();
let steps = 0;
const errors = [];
for (const file of files) {
  const text = readFileSync(join(DIR, file), "utf8");
  for (const entry of extractStepNames(text)) {
    steps += 1;
    const reason = validateStepName(entry.name);
    if (reason) errors.push(`${DIR}/${file}:${entry.line} step.name "${entry.name}"：${reason}`);
  }
}
if (errors.length > 0) {
  for (const error of errors) console.error(`[gitcode-workflows] FAIL ${error}`);
  process.exit(1);
}
console.log(`[gitcode-workflows] PASS workflows=${files.length} steps=${steps}`);
