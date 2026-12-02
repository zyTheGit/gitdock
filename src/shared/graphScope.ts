import type { GraphScope, RefBadgeDto } from "./types";

/** 规范化引用名称列表：去空、去重并按字典码点排序，与 Rust 侧 BTreeSet 顺序一致。 */
export function normalizeScopeRefs(refs: readonly string[]): string[] {
  const unique = new Set<string>();
  for (const name of refs) {
    if (name.length > 0) {
      unique.add(name);
    }
  }
  return Array.from(unique).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** 读取当前图谱范围中显式选中的分支/标签名列表。 */
export function selectedScopeRefs(scope: GraphScope): string[] {
  if (scope.kind === "branch") {
    return scope.value ? [scope.value] : [];
  }
  if (scope.kind === "branches") {
    return normalizeScopeRefs(scope.value);
  }
  return [];
}

/** 根据选中的分支/标签数量折叠为对应的 GraphScope（0 回退 head，1 为 branch，2+ 为 branches）。 */
export function scopeFromRefs(refs: readonly string[]): GraphScope {
  const unique = normalizeScopeRefs(refs);
  if (unique.length === 0) {
    return { kind: "head" };
  }
  if (unique.length === 1) {
    return { kind: "branch", value: unique[0] };
  }
  return { kind: "branches", value: unique };
}

/** 在现有过滤范围中切换单个分支/标签的勾选状态。 */
export function toggleScopeRef(scope: GraphScope, refName: string): GraphScope {
  const current = selectedScopeRefs(scope);
  const exists = current.includes(refName);
  const next = exists ? current.filter((item) => item !== refName) : [...current, refName];
  return scopeFromRefs(next);
}

/** 把图谱范围折叠成稳定字符串键：与 Rust 侧 `GraphScope::view_key` 保持一致。 */
export function scopeKey(scope: GraphScope): string {
  if (scope.kind === "branch") {
    return `branch:${scope.value}`;
  }
  if (scope.kind === "branches") {
    const unique = normalizeScopeRefs(scope.value);
    if (unique.length === 1) {
      return `branch:${unique[0]}`;
    }
    return `branches:${unique.join("\n")}`;
  }
  return scope.kind;
}

/** 按当前图谱过滤范围裁剪提交行显示的分支/标签徽章：非过滤模式全显，过滤模式仅保留目标引用。 */
export function visibleRowBadges(
  refs: readonly RefBadgeDto[],
  scope: GraphScope | null,
): RefBadgeDto[] {
  if (!scope || scope.kind === "all" || scope.kind === "head") {
    return refs as RefBadgeDto[];
  }
  if (scope.kind === "local_branches") {
    return refs.filter((badge) => badge.kind === "local_branch");
  }
  const selected = new Set(selectedScopeRefs(scope));
  return refs.filter((badge) => selected.has(badge.name));
}
