import type {
  CommitSummaryDto,
  GateReportDto,
  InterruptionKind,
  WriteKind,
  WriteRequest,
} from "../shared/types";

export type PromptWriteKind = Extract<
  WriteKind,
  | "cherry_pick"
  | "revert"
  | "switch_branch"
  | "merge"
  | "rebase"
  | "continue_operation"
  | "abort_operation"
  | "quit_operation"
  | "skip_operation"
>;
export type InterruptionWriteKind = Extract<
  WriteKind,
  "continue_operation" | "abort_operation" | "quit_operation" | "skip_operation"
>;
export type SingleInterruption = Extract<
  InterruptionKind,
  "cherry_pick" | "revert" | "merge" | "rebase" | "sequencer"
>;

export interface WriteFlowRefLock {
  current: symbol | null;
}

/** 同步占锁：同一 tick 的后续调用在 React 渲染前就会被拒绝。 */
export function acquireWriteFlowLock(lock: WriteFlowRefLock): symbol | null {
  if (lock.current !== null) {
    return null;
  }
  const token = Symbol("write-flow-lock");
  lock.current = token;
  return token;
}

export function releaseWriteFlowLock(lock: WriteFlowRefLock, token: symbol): void {
  if (lock.current === token) {
    lock.current = null;
  }
}

/**
 * 仅对无破坏性且工作区干净的切换/继续操作跳过二次确认弹窗；
 * 单个非 merge 的 revert / cherry-pick 只在当前分支新建提交、不改写历史，同样免确认；
 * 存在本地改动警告、受影响文件、Gate 拒绝或高危/历史改写操作时仍弹出确认框。
 */
export function shouldSkipWriteConfirm(
  kind: PromptWriteKind,
  gate: GateReportDto,
  isBatch = false,
): boolean {
  const isCleanSingleCommitOp =
    (kind === "revert" || kind === "cherry_pick") && !isBatch && !gate.is_merge_commit;
  if (kind !== "switch_branch" && kind !== "continue_operation" && !isCleanSingleCommitOp) {
    return false;
  }
  return (
    gate.ok &&
    gate.warnings.length === 0 &&
    gate.affected_paths.length === 0 &&
    (gate.affected_total ?? 0) === 0
  );
}

export interface WritePrompt {
  kind: PromptWriteKind;
  commit?: CommitSummaryDto;
  /** 批量 cherry-pick / revert 的目标列表；与 commit 互斥。 */
  commits?: CommitSummaryDto[];
  /** 发起批量操作时自动跳过的 Merge 提交数量，用于在确认框内提示。 */
  skippedMergeCount?: number;
  branch?: string;
  /** 继续/中止/结束序列对应的中断类型；必须与后端探测结果严格一致。 */
  interruption?: SingleInterruption;
  gate: GateReportDto | null;
  gateError?: string;
}

/**
 * 为批量 cherry-pick / revert 整理执行列表：
 * - 若同时存在普通提交与 Merge 提交，自动剔除 Merge 提交并记录被跳过数量；
 * - 多选输入约定为从旧到新：cherry-pick 保持从旧到新，revert 反转为从新到旧。
 */
export function prepareBatchCommits(
  kind: "cherry_pick" | "revert",
  commits: CommitSummaryDto[],
): { commits: CommitSummaryDto[]; skippedMergeCount: number } {
  const nonMerge = commits.filter((item) => item.parents.length <= 1);
  const hasMixedMerge = nonMerge.length > 0 && nonMerge.length < commits.length;
  const base = hasMixedMerge ? nonMerge : commits;
  const skippedMergeCount = hasMixedMerge ? commits.length - nonMerge.length : 0;
  return {
    commits: kind === "revert" ? [...base].reverse() : [...base],
    skippedMergeCount,
  };
}

/** 批量确认框内调整条目后计算下一状态：剩余 1 条切回单提交模式，2 条以上继续批量检查。 */
export function nextBatchPromptState(
  kind: "cherry_pick" | "revert",
  commits: CommitSummaryDto[],
  skippedMergeCount = 0,
): { prompt: WritePrompt; request: WriteRequest } | null {
  if (commits.length === 0) {
    return null;
  }
  const skipped = skippedMergeCount > 0 ? skippedMergeCount : undefined;
  if (commits.length === 1) {
    const commit = commits[0];
    return {
      prompt: {
        kind,
        commit,
        ...(skipped !== undefined ? { skippedMergeCount: skipped } : {}),
        gate: null,
      },
      request: { kind, oid: commit.oid },
    };
  }
  return {
    prompt: {
      kind,
      commits,
      ...(skipped !== undefined ? { skippedMergeCount: skipped } : {}),
      gate: null,
    },
    request: { kind, oids: commits.map((item) => item.oid) },
  };
}
