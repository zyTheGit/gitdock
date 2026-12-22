import { useCallback, useEffect, useRef, useState } from "react";
import { outcomeMessage } from "../features/write/messages";
import { errorText, outcomeText } from "../shared/error";
import { activeIpcRepoId, ipc } from "../shared/ipc";
import type {
  AppInfoDto,
  CommitSummaryDto,
  GateReportDto,
  RepoStateDto,
  WorkspaceStatusDto,
  WriteKind,
  WriteRequest,
} from "../shared/types";
import {
  acquireWriteFlowLock,
  nextBatchPromptState,
  prepareBatchCommits,
  releaseWriteFlowLock,
  shouldSkipWriteConfirm,
  type InterruptionWriteKind,
  type PromptWriteKind,
  type SingleInterruption,
  type WriteFlowRefLock,
  type WritePrompt,
} from "./writeFlowState";

export {
  acquireWriteFlowLock,
  nextBatchPromptState,
  prepareBatchCommits,
  releaseWriteFlowLock,
  shouldSkipWriteConfirm,
};
export type {
  InterruptionWriteKind,
  PromptWriteKind,
  SingleInterruption,
  WriteFlowRefLock,
  WritePrompt,
};

interface WriteFlowOptions {
  repo: RepoStateDto | null;
  info: AppInfoDto | null;
  appBusy: boolean;
  reload: (options?: { keepRows?: boolean }) => Promise<void>;
  readSnapshot: () => Promise<[RepoStateDto, WorkspaceStatusDto]>;
  applySnapshot: (state: RepoStateDto, status: WorkspaceStatusDto) => void;
  setError: (message: string | null) => void;
  setDiagnostic: (text: string | null) => void;
  setToast: (message: string | null) => void;
  onConflicted?: () => void;
}

/** 写操作两步流程：先取 Gate 结论展示在确认框中，Gate 通过后才允许执行。 */
export function useWriteFlow({
  repo,
  info,
  appBusy,
  reload,
  readSnapshot,
  applySnapshot,
  setError,
  setDiagnostic,
  setToast,
  onConflicted,
}: WriteFlowOptions) {
  const [prompt, setPrompt] = useState<WritePrompt | null>(null);
  // 重置（ADR-0029）有独立的模式选择与 Gate 预览，这里只持有目标提交；
  // ResetDialog 自己负责 validate/execute 与写后刷新，避免把模式塞进 WritePrompt。
  const [resetTarget, setResetTarget] = useState<CommitSummaryDto | null>(null);
  const [mainline, setMainline] = useState(1);
  const [validating, setValidating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stashing, setStashing] = useState(false);
  const busyRef = useRef(false);
  const validationLockRef = useRef<symbol | null>(null);
  const validatingCountRef = useRef(0);
  const repoPath = repo?.path ?? null;
  const repoPathRef = useRef(repoPath);
  repoPathRef.current = repoPath;
  // Gate 请求序号：改选父提交会连发多次检查，只允许最后一次的结论落到确认框。
  const gateSeq = useRef(0);

  useEffect(() => {
    gateSeq.current += 1;
    setPrompt(null);
    setResetTarget(null);
    setValidating(false);
  }, [repoPath]);

  const fetchGate = useCallback(
    async (
      request: WriteRequest,
      options?: { updatePrompt?: boolean },
    ): Promise<{ gate: GateReportDto | null; gateError?: string; stale?: boolean }> => {
      const updatePrompt = options?.updatePrompt ?? true;
      const seq = ++gateSeq.current;
      const targetRepoId = activeIpcRepoId() ?? undefined;
      validatingCountRef.current += 1;
      setValidating(true);
      try {
        const gate = await ipc.validateWrite(request, targetRepoId);
        if (gateSeq.current !== seq) {
          return { gate: null, stale: true };
        }
        if (
          gate.repo_id !== undefined &&
          activeIpcRepoId() !== null &&
          gate.repo_id !== activeIpcRepoId()
        ) {
          return { gate: null, stale: true };
        }
        if (updatePrompt) {
          setPrompt((current) => (current ? { ...current, gate, gateError: undefined } : current));
        }
        return { gate };
      } catch (err) {
        if (gateSeq.current === seq) {
          const gateError = errorText(err);
          if (updatePrompt) {
            setPrompt((current) =>
              current ? { ...current, gate: null, gateError } : current,
            );
          }
          return { gate: null, gateError };
        }
        return { gate: null, stale: true };
      } finally {
        validatingCountRef.current -= 1;
        if (validatingCountRef.current === 0) {
          setValidating(false);
        }
      }
    },
    [],
  );

  const validatePrompt = useCallback(
    async (request: WriteRequest): Promise<void> => {
      const { gate } = await fetchGate(request);
      // merge commit 的 Gate 要求显式 mainline：用默认第 1 父再查一次，让摘要直接显示基线父。
      if (gate?.is_merge_commit && !request.mainline) {
        await fetchGate({ ...request, mainline: 1 });
      }
    },
    [fetchGate],
  );

  const executeRequest = useCallback(
    async ({
      kind,
      commit,
      commits,
      branch,
      interruption,
      gate,
      mainlineValue,
      lockHeld = false,
    }: {
      kind: PromptWriteKind;
      commit?: CommitSummaryDto;
      commits?: CommitSummaryDto[];
      branch?: string;
      interruption?: SingleInterruption;
      gate: GateReportDto;
      mainlineValue: number;
      lockHeld?: boolean;
    }) => {
      if (!repoPath) {
        if (lockHeld) {
          busyRef.current = false;
        }
        return;
      }
      const requestedRepoPath = repoPath;
      const targetRepoId = gate.repo_id;
      if (
        targetRepoId !== undefined &&
        activeIpcRepoId() !== null &&
        targetRepoId !== activeIpcRepoId()
      ) {
        if (lockHeld) {
          busyRef.current = false;
        }
        return;
      }
      const request: WriteRequest = {
        kind,
        oid: commit?.oid,
        oids: commits?.map((item) => item.oid),
        branch,
        interruption,
        // 非 merge commit 不得携带 mainline，否则 Gate 会拒绝。
        mainline: gate.is_merge_commit ? mainlineValue : undefined,
      };
      // 先同步占锁，再触发渲染；同一事件循环内的快速连点也不能重复执行。
      if (!lockHeld) {
        busyRef.current = true;
      }
      setBusy(true);
      setError(null);
      setDiagnostic(null);
      try {
        const outcome = await ipc.executeWrite(request, targetRepoId);
        if (repoPathRef.current !== requestedRepoPath) {
          return;
        }
        setPrompt(null);
        setToast(outcomeMessage(kind, outcome, branch, interruption));
        if (outcome.status === "failed") {
          // 切换分支与继续/中止失败时直接展示 stderr，用户需要看到 Git 点名的路径或拒绝原因。
          const showStderr =
            Boolean(outcome.stderr) &&
            (kind === "switch_branch" ||
              kind === "continue_operation" ||
              kind === "abort_operation" ||
              kind === "quit_operation" ||
              kind === "skip_operation" ||
              kind === "merge" ||
              kind === "rebase" ||
              kind === "revert" ||
              kind === "cherry_pick");
          const headline = outcomeText(outcome);
          setError(showStderr ? `${headline}\n\n${outcome.stderr!.trim()}` : headline);
          setDiagnostic(outcome.stderr ?? headline);
        }
        if (outcome.status !== "rejected") {
          const [state, status] = await readSnapshot();
          // generation 是 refs/HEAD 指纹（随机 64 位），不具备单调性，不能做大小比较；
          // 写后状态是重新探测的，只需确认仓库未被切换，避免旧仓库结果覆盖新界面。
          if (!repoPath || state.path === repoPath) {
            applySnapshot(state, status);
            await reload({ keepRows: true });
            if (outcome.status === "conflicted" || outcome.conflict_files.length > 0) {
              onConflicted?.();
            }
          }
        }
      } catch (err) {
        if (repoPathRef.current === requestedRepoPath) {
          setPrompt(null);
          setError(errorText(err));
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [repoPath, readSnapshot, applySnapshot, reload, setDiagnostic, setError, setToast, onConflicted],
  );

  const start = useCallback(
    async (
      kind: Extract<WriteKind, "cherry_pick" | "revert" | "switch_branch" | "merge" | "rebase">,
      target: { commit?: CommitSummaryDto; branch?: string },
    ) => {
      if (busyRef.current || validationLockRef.current !== null || validatingCountRef.current > 0) {
        return;
      }
      const lock = acquireWriteFlowLock(validationLockRef);
      if (!lock) {
        return;
      }
      try {
        setError(null);
        setDiagnostic(null);
        setMainline(1);
        const isMerge = Boolean(
          (kind === "revert" || kind === "cherry_pick") &&
            target.commit &&
            target.commit.parents.length > 1,
        );
        const request: WriteRequest = {
          kind,
          oid: target.commit?.oid,
          branch: target.branch,
          ...(isMerge ? { mainline: 1 } : {}),
        };
        if (
          kind === "switch_branch" ||
          ((kind === "revert" || kind === "cherry_pick") && !isMerge)
        ) {
          const result = await fetchGate(request, { updatePrompt: false });
          if (result.stale) {
            return;
          }
          if (result.gateError) {
            setError(result.gateError);
            return;
          }
          if (result.gate && shouldSkipWriteConfirm(kind, result.gate, false)) {
            busyRef.current = true;
            releaseWriteFlowLock(validationLockRef, lock);
            await executeRequest({
              kind,
              commit: target.commit,
              branch: target.branch,
              gate: result.gate,
              mainlineValue: 1,
              lockHeld: true,
            });
            return;
          }
          setPrompt({ kind, ...target, gate: result.gate });
          return;
        }
        setPrompt({ kind, ...target, gate: null });
        await validatePrompt(request);
      } finally {
        releaseWriteFlowLock(validationLockRef, lock);
      }
    },
    [executeRequest, fetchGate, setDiagnostic, setError, validatePrompt],
  );

  /** 批量 cherry-pick / revert：自动剔除混合选区中的 Merge 提交，并按操作语义排好顺序。 */
  const startBatch = useCallback(
    async (kind: "cherry_pick" | "revert", commits: CommitSummaryDto[]) => {
      if (
        commits.length < 2 ||
        busyRef.current ||
        validationLockRef.current !== null ||
        validatingCountRef.current > 0
      ) {
        return;
      }
      const prepared = prepareBatchCommits(kind, commits);
      const nextState = nextBatchPromptState(kind, prepared.commits, prepared.skippedMergeCount);
      if (!nextState) {
        return;
      }
      const lock = acquireWriteFlowLock(validationLockRef);
      if (!lock) {
        return;
      }
      try {
        setError(null);
        setDiagnostic(null);
        setMainline(1);
        setPrompt(nextState.prompt);
        await validatePrompt(nextState.request);
      } finally {
        releaseWriteFlowLock(validationLockRef, lock);
      }
    },
    [setDiagnostic, setError, validatePrompt],
  );

  /** 在批量确认框内移除/反序条目后重跑 Gate，剩 1 条时自动切换回单提交模式。 */
  const updateBatchCommits = useCallback(
    async (next: CommitSummaryDto[]) => {
      if (
        busyRef.current ||
        validationLockRef.current !== null ||
        validatingCountRef.current > 0 ||
        !prompt?.commits ||
        (prompt.kind !== "cherry_pick" && prompt.kind !== "revert") ||
        next.length === 0
      ) {
        return;
      }
      const nextState = nextBatchPromptState(prompt.kind, next, prompt.skippedMergeCount ?? 0);
      if (!nextState) {
        return;
      }
      const lock = acquireWriteFlowLock(validationLockRef);
      if (!lock) {
        return;
      }
      try {
        setError(null);
        setDiagnostic(null);
        setMainline(1);
        setPrompt(nextState.prompt);
        await validatePrompt(nextState.request);
      } finally {
        releaseWriteFlowLock(validationLockRef, lock);
      }
    },
    [prompt, setDiagnostic, setError, validatePrompt],
  );

  /** 继续/中止没有提交目标，只带中断类型；是否可用仍由 Gate 决定。 */
  const startInterruption = useCallback(
    async (kind: InterruptionWriteKind, interruption: SingleInterruption) => {
      if (busyRef.current || validationLockRef.current !== null || validatingCountRef.current > 0) {
        return;
      }
      const lock = acquireWriteFlowLock(validationLockRef);
      if (!lock) {
        return;
      }
      try {
        setError(null);
        setDiagnostic(null);
        if (kind === "continue_operation") {
          const result = await fetchGate({ kind, interruption }, { updatePrompt: false });
          if (result.stale) {
            return;
          }
          if (result.gateError) {
            setError(result.gateError);
            return;
          }
          if (result.gate && shouldSkipWriteConfirm(kind, result.gate)) {
            busyRef.current = true;
            releaseWriteFlowLock(validationLockRef, lock);
            await executeRequest({
              kind,
              interruption,
              gate: result.gate,
              mainlineValue: 1,
              lockHeld: true,
            });
            return;
          }
          setPrompt({ kind, interruption, gate: result.gate });
          return;
        }
        setPrompt({ kind, interruption, gate: null });
        await fetchGate({ kind, interruption });
      } finally {
        releaseWriteFlowLock(validationLockRef, lock);
      }
    },
    [executeRequest, fetchGate, setDiagnostic, setError],
  );

  /** 打开重置确认框：只记录目标提交，模式与 Gate 由 ResetDialog 内部维护。 */
  const startReset = useCallback(
    (commit: CommitSummaryDto) => {
      if (busyRef.current || validationLockRef.current !== null || validatingCountRef.current > 0) {
        return;
      }
      setError(null);
      setDiagnostic(null);
      setResetTarget(commit);
    },
    [setDiagnostic, setError],
  );

  const closeReset = useCallback(() => setResetTarget(null), []);

  const changeMainline = useCallback(
    (next: number) => {
      const value = Number.isInteger(next) && next >= 1 ? next : 1;
      setMainline(value);
      if (!prompt?.gate?.is_merge_commit) {
        return;
      }
      // 改选父提交后必须重跑 Gate，替换显示中的基线摘要。
      void fetchGate({
        kind: prompt.kind,
        oid: prompt.commit?.oid,
        oids: prompt.commits?.map((commit) => commit.oid),
        branch: prompt.branch,
        interruption: prompt.interruption,
        mainline: value,
      });
    },
    [fetchGate, prompt],
  );

  const run = useCallback(async () => {
    if (
      busyRef.current ||
      validationLockRef.current !== null ||
      validatingCountRef.current > 0 ||
      !repoPath ||
      !prompt?.gate?.ok
    ) {
      return;
    }
    const { kind, commit, commits, branch, interruption, gate } = prompt;
    await executeRequest({
      kind,
      commit,
      commits,
      branch,
      interruption,
      gate,
      mainlineValue: mainline,
    });
  }, [executeRequest, mainline, prompt, repoPath]);

  const stashAndRetry = useCallback(async () => {
    if (busyRef.current || stashing || !repoPath || !prompt) {
      return;
    }
    const targetRepoId = prompt.gate?.repo_id ?? activeIpcRepoId() ?? undefined;
    setStashing(true);
    setError(null);
    setDiagnostic(null);
    try {
      const outcome = await ipc.executeWrite(
        { kind: "stash_save", include_untracked: true },
        targetRepoId,
      );
      if (outcome.status !== "succeeded") {
        setError(outcomeText(outcome));
        setDiagnostic(outcome.stderr ?? outcomeText(outcome));
        return;
      }
      const [state, status] = await readSnapshot();
      if (!repoPath || state.path === repoPath) {
        applySnapshot(state, status);
      }
      await validatePrompt({
        kind: prompt.kind,
        oid: prompt.commit?.oid,
        oids: prompt.commits?.map((c) => c.oid),
        branch: prompt.branch,
        interruption: prompt.interruption,
        mainline: prompt.gate?.is_merge_commit ? mainline : undefined,
      });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setStashing(false);
    }
  }, [
    applySnapshot,
    mainline,
    prompt,
    readSnapshot,
    repoPath,
    setDiagnostic,
    setError,
    stashing,
    validatePrompt,
  ]);

  const cancel = useCallback(() => {
    if (busyRef.current) {
      return;
    }
    // 允许在 Gate 检查中取消：立即使旧结论失效，占锁由 start 的 finally 释放。
    gateSeq.current += 1;
    setPrompt(null);
    setValidating(false);
  }, []);

  const disabled =
    appBusy ||
    busy ||
    !repo ||
    repo.is_bare ||
    repo.interruption.kinds.length > 0 ||
    !info?.git_version_supported;
  // 普通写操作在中断态仍然禁用；继续/中止是解除中断态的唯一入口，因此不受该条件限制。
  const interruptionDisabled =
    appBusy || busy || !repo || repo.is_bare || !info?.git_version_supported;

  // 右键菜单的写动作集合：App 组装菜单时整体展开，避免逐项传参。
  const menuWriteActions = {
    onCherryPick: (commit: CommitSummaryDto) => void start("cherry_pick", { commit }),
    onRevert: (commit: CommitSummaryDto) => void start("revert", { commit }),
    onBatchCherryPick: (commits: CommitSummaryDto[]) => void startBatch("cherry_pick", commits),
    onBatchRevert: (commits: CommitSummaryDto[]) => void startBatch("revert", commits),
    onMergeBranch: (branch: string) => void start("merge", { branch }),
    onRebaseBranch: (branch: string) => void start("rebase", { branch }),
    onResetHere: startReset,
  };

  return {
    prompt,
    resetTarget,
    closeReset,
    menuWriteActions,
    busy,
    stashing,
    validating,
    mainline,
    start,
    startBatch,
    updateBatchCommits,
    startInterruption,
    changeMainline,
    run,
    stashAndRetry,
    cancel,
    disabled,
    interruptionDisabled,
  };
}
