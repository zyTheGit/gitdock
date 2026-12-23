import { useCallback, useMemo, useState } from "react";
import { collectDirPaths, type FileTreeNode, type FileTreeItem } from "./fileTree";

export interface TreeCollapseActions {
  hasDirs: boolean;
  canExpandAll: boolean;
  canCollapseAll: boolean;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}

export interface TreeCollapseState {
  collapsedDirs: ReadonlySet<string>;
  toggleDir: (path: string) => void;
  actions: TreeCollapseActions;
}

/** 管理单棵文件树的折叠集合与「全部展开 / 全部折叠」能力。 */
export function useTreeCollapse<T extends FileTreeItem>(
  tree: readonly FileTreeNode<T>[],
): TreeCollapseState {
  const [collapsedDirs, setCollapsedDirs] = useState<ReadonlySet<string>>(() => new Set());
  const allDirPaths = useMemo(() => collectDirPaths(tree), [tree]);

  const toggleDir = useCallback((path: string) => {
    setCollapsedDirs((current) => {
      const next = new Set(current);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }, []);

  const expandAll = useCallback(() => {
    setCollapsedDirs(new Set());
  }, []);

  const collapseAll = useCallback(() => {
    setCollapsedDirs(new Set(allDirPaths));
  }, [allDirPaths]);

  const actions = useMemo<TreeCollapseActions>(() => {
    const hasDirs = allDirPaths.length > 0;
    // 只统计当前树中实际存在的已折叠目录，避免切提交后残留旧路径导致禁用状态误判。
    const activeCollapsedCount = hasDirs
      ? allDirPaths.reduce((count, path) => (collapsedDirs.has(path) ? count + 1 : count), 0)
      : 0;
    return {
      hasDirs,
      canExpandAll: activeCollapsedCount > 0,
      canCollapseAll: activeCollapsedCount < allDirPaths.length,
      onExpandAll: expandAll,
      onCollapseAll: collapseAll,
    };
  }, [allDirPaths, collapsedDirs, expandAll, collapseAll]);

  return { collapsedDirs, toggleDir, actions };
}
