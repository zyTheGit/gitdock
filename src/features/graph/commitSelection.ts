export interface CommitSelectionState {
  oids: string[];
  anchor: string | null;
}

export interface ToggleCommitOptions {
  /** 是否在从空选择起步时把已有普通点击锚点一起纳入（Alt/Option+点击语义）。 */
  includeAnchor?: boolean;
}

/** 按当前视图列表从下往上（从旧到新）重排所选 OID。 */
function sortOidsOldestFirst(oids: string[], orderedOids: string[]): string[] {
  const indexByOid = new Map(orderedOids.map((item, idx) => [item, idx]));
  return [...oids].sort((a, b) => {
    const ia = indexByOid.get(a) ?? -1;
    const ib = indexByOid.get(b) ?? -1;
    return ib - ia;
  });
}

/**
 * 切换单个提交的批量选中状态；保留从旧到新排序并同步更新锚点。
 */
export function toggleCommitSelection(
  state: CommitSelectionState,
  oid: string,
  orderedOids: string[],
  options?: ToggleCommitOptions,
): CommitSelectionState {
  if (state.oids.includes(oid)) {
    const nextOids = state.oids.filter((item) => item !== oid);
    const nextAnchor =
      state.anchor === oid ? (nextOids[nextOids.length - 1] ?? null) : state.anchor;
    return { oids: nextOids, anchor: nextAnchor };
  }
  if (
    options?.includeAnchor &&
    state.oids.length === 0 &&
    state.anchor &&
    state.anchor !== oid &&
    orderedOids.includes(state.anchor)
  ) {
    return {
      oids: sortOidsOldestFirst([state.anchor, oid], orderedOids),
      anchor: oid,
    };
  }
  return {
    oids: sortOidsOldestFirst([...state.oids, oid], orderedOids),
    anchor: oid,
  };
}

/**
 * 按当前视图顺序选择锚点到目标提交的连续区间，并与已选提交去重后按从旧到新合并。
 */
export function selectCommitRange(
  state: CommitSelectionState,
  oid: string,
  orderedOids: string[],
): CommitSelectionState {
  const target = orderedOids.indexOf(oid);
  if (target < 0) {
    return state;
  }
  const anchor = state.anchor;
  const start = anchor ? orderedOids.indexOf(anchor) : -1;
  if (start < 0) {
    const nextOids = state.oids.includes(oid)
      ? state.oids
      : sortOidsOldestFirst([...state.oids, oid], orderedOids);
    return {
      oids: nextOids,
      anchor: oid,
    };
  }
  const from = Math.min(start, target);
  const to = Math.max(start, target);
  const range = orderedOids.slice(from, to + 1);
  const merged = [...state.oids];
  for (const item of range) {
    if (!merged.includes(item)) {
      merged.push(item);
    }
  }
  return { oids: sortOidsOldestFirst(merged, orderedOids), anchor };
}
