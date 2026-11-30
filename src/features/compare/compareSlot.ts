import type { RepoStateDto } from "../../shared/types";

export interface CompareSlot {
  oid: string;
  label: string;
  /** 由分支/标签选中时记录引用全名；仓库刷新后自动跟随该引用的最新提交 OID。 */
  refFullName?: string;
}

/**
 * 将带 `refFullName` 的分支/标签对比槽位对齐到最新 `repo.refs`；
 * 引用已从 `repo.refs` 移除时返回 `null`，避免保留已删除分支/标签的过期对比槽位；
 * 直接按提交 OID 创建的槽位保持固定，不受分支前移影响。
 */
export function resolveCompareSlot(
  slot: CompareSlot | null,
  repo: RepoStateDto | null,
): CompareSlot | null {
  if (!slot?.refFullName || !repo) {
    return slot;
  }
  const ref = repo.refs.find((item) => item.full_name === slot.refFullName);
  const latestOid = ref?.commit_oid ?? ref?.target_oid;
  if (!ref || !latestOid) {
    return null;
  }
  if (latestOid === slot.oid && ref.short_name === slot.label) {
    return slot;
  }
  return {
    ...slot,
    oid: latestOid,
    label: ref.short_name,
  };
}
