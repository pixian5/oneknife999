// 三端 tag 门禁的纯函数区。
// 单独拆出来是为了让“历史 tag 忽略、当前 tag 必须存在、未来 tag 必须同步”这些规则
// 能被单元测试直接覆盖，不必启动 git 或访问远端。
const RELEASE_TAG_RE = /^v(\d+)\.(\d+)\.(\d+)$/;
const BACKUP_PREFIX = "backup/";

// 解析 vX.Y.Z；非发布 tag（如 backup/*）返回 null。
export function parseReleaseTag(tag) {
  const match = RELEASE_TAG_RE.exec(tag);
  return match ? match.slice(1).map(Number) : null;
}

// 逐段比较版本号，返回 -1 / 0 / 1。
export function compareVersion(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

// 历史 tag 不参与门禁：backup/*、无法解析的 tag、低于当前 VERSION 的发布 tag。
// 只保留当前版本及更新版本的 tag，防止旧环境缺 tag 长期把门禁打红。
export function filterHistoricalTags(tags, currentVersion) {
  const current = parseReleaseTag(`v${currentVersion}`);
  if (!current) throw new Error(`VERSION 不是 x.y.z：${currentVersion}`);
  const kept = new Set();
  let ignored = 0;
  for (const tag of tags) {
    const version = parseReleaseTag(tag);
    if (tag.startsWith(BACKUP_PREFIX) || !version || compareVersion(version, current) < 0) {
      ignored += 1;
      continue;
    }
    kept.add(tag);
  }
  return { kept, ignored };
}

// 比较“参考集合”和“实际远端集合”，分别给出缺失与多余。
function diffTags(reference, actual) {
  const missing = [...reference].filter((tag) => !actual.has(tag)).sort();
  const extra = [...actual].filter((tag) => !reference.has(tag)).sort();
  return { missing, extra };
}

function asSet(tags) {
  return tags instanceof Set ? tags : new Set(tags);
}

// 计算三端 tag 门禁结果；tagDrift 只统计 tag 维度，主流程再叠加提交距离/版本/workflow。
export function evaluateTags({ currentVersion, localTags, gitcodeTags, githubTags }) {
  const localSet = asSet(localTags);
  const gitcodeSet = asSet(gitcodeTags);
  const githubSet = asSet(githubTags);
  const currentTag = `v${currentVersion}`;

  const local = filterHistoricalTags(localSet, currentVersion);
  const gitcode = filterHistoricalTags(gitcodeSet, currentVersion);
  const github = filterHistoricalTags(githubSet, currentVersion);
  // 参考集合始终包含当前 tag，保证两端也必须保有当前 tag。
  const referenceTags = new Set([...local.kept, currentTag]);
  // 本地自身缺当前 tag 时单独报错，不能因为“参考集合包含它”而静默放行。
  const localMissingCurrentTag = !localSet.has(currentTag);

  const gitcodeDiff = diffTags(referenceTags, gitcode.kept);
  const githubDiff = diffTags(referenceTags, github.kept);
  const missingTags = gitcodeDiff.missing.length + githubDiff.missing.length;
  const extraTags = gitcodeDiff.extra.length + githubDiff.extra.length;
  const tagsOk = !localMissingCurrentTag && missingTags === 0 && extraTags === 0;
  const tagsLabel = tagsOk
    ? "ok"
    : [localMissingCurrentTag ? "local-miss1" : "", missingTags ? `miss${missingTags}` : "", extraTags ? `extra${extraTags}` : ""]
        .filter(Boolean)
        .join("+");

  return {
    currentTag,
    local,
    gitcode,
    github,
    referenceTags,
    localMissingCurrentTag,
    gitcodeDiff,
    githubDiff,
    missingTags,
    extraTags,
    tagsOk,
    tagsLabel,
    tagDrift: (localMissingCurrentTag ? 1 : 0) + missingTags + extraTags
  };
}
