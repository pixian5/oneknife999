// 0.10.93：目标控制等级统一入口。
// 此前麻痹时长同时读 `boss` / `elite` 两个布尔/对象字段，内容侧漏标就会把精英当普通。
// 现在统一为 `controlTier`：`normal` / `elite` / `boss`，所有控制技能只读这一处。
export const CONTROL_TIERS = Object.freeze({
  normal: "normal",
  elite: "elite",
  boss: "boss"
});

const CONTROL_TIER_SET = new Set(Object.values(CONTROL_TIERS));

// 只把合法值当作显式分级；空值 / 拼错 / 旧字段统一走回退，避免一个脏字符串把目标变成普通。
export function normalizeControlTier(value) {
  return CONTROL_TIER_SET.has(value) ? value : null;
}

// 判定顺序：
// 1. `boss` 标记是行为层硬约束，先保底，避免首领被错误模板降成普通。
// 2. 显式 `controlTier` 优先于旧的 `elite` 对象，这是实体创建时写入的唯一事实源。
// 3. 旧实体没有合法字段时，回退到 `elite`，保证 0.10.92 及更早的测试夹具仍可读。
// 4. 其余一律普通。
export function controlTierFor(target) {
  if (target?.boss) return CONTROL_TIERS.boss;
  const explicit = normalizeControlTier(target?.controlTier);
  if (explicit) return explicit;
  if (target?.elite) return CONTROL_TIERS.elite;
  return CONTROL_TIERS.normal;
}
