import { useEffect } from "react";
import { filterableRefNames, reconcileScopeRefs } from "../shared/graphScope";
import type { GraphScope, RepoStateDto } from "../shared/types";

function samePath(a: string, b: string): boolean {
  return a.replace(/\\/g, "/").toLowerCase() === b.replace(/\\/g, "/").toLowerCase();
}

/**
 * 图谱过滤引用失效回落：分支/标签被删除（或重命名）后，过滤若仍指向旧引用，
 * 图谱查询会报「找不到引用 xxx」；引用刷新后自动剔除已消失的过滤项，
 * 全部消失时切回当前分支（head），部分消失保留剩余引用。
 * 只在 repo 确实属于活动标签时生效，避免切标签瞬间用旧仓库引用误判新标签的过滤。
 */
export function useScopeRefGuard(
  repo: RepoStateDto | null,
  activeTabPath: string | null,
  scope: GraphScope,
  setScope: (scope: GraphScope) => void,
) {
  const matchesActiveTab = repo !== null && activeTabPath !== null && samePath(repo.path, activeTabPath);
  useEffect(() => {
    if (!repo || !matchesActiveTab) {
      return;
    }
    const next = reconcileScopeRefs(scope, filterableRefNames(repo.refs));
    if (next) {
      setScope(next);
    }
  }, [repo, matchesActiveTab, scope, setScope]);
}
