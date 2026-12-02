import type { StagingStatusDto, WorkspaceStatusDto } from "../../shared/types";

/**
 * 将暂存区全量状态折算为顶栏工作区徽标所需的计数摘要，与 Rust 侧
 * `GitWriteModule::workspace_status` 保持同源语义，避免两者出现状态不一致。
 */
export function workspaceFromStaging(status: StagingStatusDto): WorkspaceStatusDto {
  const staged = status.staged.length;
  const untracked = status.unstaged.filter((file) => file.untracked).length;
  const tracked = status.unstaged.length - untracked;
  const conflicted = status.conflicted_files.length;
  return {
    dirty: staged > 0 || tracked > 0 || untracked > 0 || conflicted > 0,
    staged,
    tracked,
    untracked,
    conflicted,
    is_bare: status.is_bare,
    detached: status.detached,
  };
}
