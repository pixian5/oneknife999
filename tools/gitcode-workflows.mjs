// GitCode Actions 工作流的纯规则区。
// GitCode 对 step.name 有平台侧字符限制，PyYAML/Prettier 都不会发现；
// 拆成纯函数后可以在推送前由 npm run check 拦住，并直接单测。
const STEP_NAME_ALLOWED = /^[\p{L}\p{N} _\-,;:./()]*$/u;
const STEP_NAME_MAX = 128;

// 校验单个 step 名称；合法返回 null，不合法返回可读原因。
export function validateStepName(name) {
  if (typeof name !== "string" || name.trim() === "") return "不能为空";
  if ([...name].length > STEP_NAME_MAX) return `最多 ${STEP_NAME_MAX} 个字符（当前 ${[...name].length}）`;
  if (!STEP_NAME_ALLOWED.test(name)) {
    return "只允许字母、数字、空格和 - _ , ; : . / ( )";
  }
  return null;
}

// 从 workflow 文本中提取 steps 下的 name 行，返回 { line, name }。
// 只做轻量缩进扫描，不引入 YAML 依赖；当前仓库的 workflow 都是 "- name:" 开头。
export function extractStepNames(text) {
  const lines = String(text).split(/\r?\n/);
  const entries = [];
  let stepsIndent = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = line.length - line.trimStart().length;
    if (stepsIndent >= 0 && indent <= stepsIndent) stepsIndent = -1;
    if (/^steps:\s*$/.test(trimmed)) {
      stepsIndent = indent;
      continue;
    }
    if (stepsIndent < 0 || indent <= stepsIndent) continue;
    const match = /^-\s+name:\s*(.*)$/.exec(trimmed);
    if (!match) continue;
    let name = match[1].trim();
    if ((name.startsWith('"') && name.endsWith('"')) || (name.startsWith("'") && name.endsWith("'"))) {
      name = name.slice(1, -1);
    }
    entries.push({ line: index + 1, name });
  }
  return entries;
}
