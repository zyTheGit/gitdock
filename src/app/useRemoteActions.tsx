import { useCallback, useEffect, useRef, useState } from "react";
import {
  publishOperationNotice,
  writeErrorNotice,
  writeOutcomeNotice,
} from "./operationNotice";
import { useConfiguredRemotes } from "../features/repository/useConfiguredRemotes";
import { autoPushRemote } from "./quickActionPolicy";
import { errorText, issueText, outcomeText } from "../shared/error";
import { ipc } from "../shared/ipc";
import type {
  GateIssueDto,
  PullMode,
  RemoteSyncKind,
  RepoStateDto,
  WriteRequest,
} from "../shared/types";

interface UseRemoteActionsParams {
  repo: RepoStateDto | null;
  writeDisabled: boolean;
  onMutated: (message: string) => Promise<void>;
}

/** 首次推送确认框的目标：当前本地分支 + 已配置的 remote（ADR-0028）。 */
export interface UpstreamPrompt {
  branch: string;
  remotes: string[];
}

export interface RemoteSyncInfo {
  branch: string;
  ahead: number;
  behind: number;
  upstream: string;
}

export interface RemoteActions {
  disabled: boolean;
  busy: RemoteSyncKind | null;
  error: string | null;
  clearError: () => void;
  /** Pull 模式由当次菜单选择显式传入，避免 setState 后执行读到旧模式。 */
  run: (kind: RemoteSyncKind, pullMode?: PullMode) => void;
  /** 当前分支上游领先/落后；无上游或非分支时为 null。 */
  syncInfo: RemoteSyncInfo | null;
  /** 一键同步：落后拉取 ff-only、领先推送、分叉按 pullMode 整合后推送。 */
  sync: (pullMode?: PullMode) => void;
  /** push 因「没有上游」被拒时的替代流程；非 null 时展示设置上游确认框。 */
  upstream: UpstreamPrompt | null;
  closeUpstream: () => void;
  /** 已配置 remote 列表（ADR-0041）；多于一个时要求显式选择后才允许同步。 */
  remotes: string[];
  selectedRemote: string | null;
  setSelectedRemote: (remote: string | null) => void;
}

/** fetch / fetch_prune / pull / push 的直执入口（ADR 0010 / ADR 0045）；唯一例外是 push 缺上游且无法确定目标时转入确认框（ADR-0028）。 */
export function useRemoteActions({ repo, writeDisabled, onMutated }: UseRemoteActionsParams) {
  const [busy, setBusy] = useState<RemoteSyncKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [upstream, setUpstream] = useState<UpstreamPrompt | null>(null);
  const [selectedRemote, setSelectedRemote] = useState<string | null>(null);
  const busyRef = useRef(false);
  const configured = useConfiguredRemotes(repo);
  const remotes = configured.names;

  const repoPath = repo?.path ?? null;
  const repoPathRef = useRef(repoPath);
  repoPathRef.current = repoPath;
  const branch = repo && repo.head.kind === "branch" ? repo.head.branch ?? null : null;
  const closeUpstream = useCallback(() => setUpstream(null), []);

  const clearError = useCallback(() => setError(null), []);

  // 切换仓库时清掉旧仓库的远程报错与待确认流程，避免横幅跨仓库残留。
  useEffect(() => {
    setError(null);
    setUpstream(null);
    setSelectedRemote(null);
  }, [repoPath]);

  // 选中的远程被删除后清空选择，保证多远程再次要求显式选择。
  useEffect(() => {
    if (selectedRemote && !remotes.includes(selectedRemote)) {
      setSelectedRemote(null);
    }
  }, [remotes, selectedRemote]);

  /**
   * 只有「唯一阻塞原因是没有上游」且当前在本地分支、仓库有远程时才转入设置上游流程；
   * 其余拒绝原因（detached / unborn / 无远程等）保持原有报错行为。
   */
  const upstreamPrompt = useCallback(
    (issues: GateIssueDto[]): UpstreamPrompt | null => {
      if (issues.length !== 1 || issues[0].code !== "gate_remote_no_upstream") {
        return null;
      }
      const args = issues[0].args ?? {};
      const remotes = args.remote
        ? [args.remote]
        : args.options?.split("、").filter(Boolean) ?? [];
      if (!repo || !branch || remotes.length === 0 || repo.is_bare) {
        return null;
      }
      return { branch, remotes };
    },
    [repo, branch],
  );

  const needsRemoteSelection = remotes.length > 1 && selectedRemote === null;

  const syncInfo = (() => {
    const head = repo?.refs.find((ref) => ref.kind === "local_branch" && ref.is_head);
    if (!head?.upstream) {
      return null;
    }
    return {
      branch: head.short_name,
      ahead: head.ahead ?? 0,
      behind: head.behind ?? 0,
      upstream: head.upstream,
    };
  })();

  const runSteps = useCallback(
    async (
      requestedRepoPath: string,
      steps: { kind: RemoteSyncKind; pullMode?: PullMode }[],
    ) => {
      for (const step of steps) {
        setBusy(step.kind);
        let request: WriteRequest = {
          kind: step.kind,
          pull_mode: step.kind === "pull" ? step.pullMode ?? "ff_only" : undefined,
          remote: selectedRemote ?? undefined,
        };
        let gate = await ipc.validateWrite(request);
        if (repoPathRef.current !== requestedRepoPath) {
          return;
        }
        if (!gate.ok) {
          // 首次推送（ADR-0028 / ADR-0045）：远程唯一或用户已选定远程时内部直接 push -u，
          // 只有多远程且无法确定目标时才弹确认框让用户选择。
          const prompt = step.kind === "push" ? upstreamPrompt(gate.issues) : null;
          if (prompt) {
            const auto = selectedRemote
              ? { auto: true as const, remote: selectedRemote }
              : autoPushRemote(prompt.remotes);
            if (!auto.auto) {
              setUpstream(prompt);
              return;
            }
            request = {
              kind: "push_set_upstream",
              branch: prompt.branch,
              ...(auto.remote ? { remote: auto.remote } : {}),
            };
            gate = await ipc.validateWrite(request);
            if (repoPathRef.current !== requestedRepoPath) {
              return;
            }
          }
          if (!gate.ok) {
            const message = gate.issues.map(issueText).join("\n");
            setError(message);
            publishOperationNotice(writeErrorNotice(request.kind, message), requestedRepoPath);
            return;
          }
        }
        const outcome = await ipc.executeWrite(request);
        if (repoPathRef.current !== requestedRepoPath) {
          return;
        }
        if (outcome.status !== "succeeded") {
          const message = outcomeText(outcome);
          setError(message);
          publishOperationNotice(
            writeOutcomeNotice(request.kind, outcome, { summary: message }),
            requestedRepoPath,
          );
          return;
        }
        publishOperationNotice(writeOutcomeNotice(request.kind, outcome), requestedRepoPath);
        await onMutated(outcomeText(outcome));
      }
    },
    [onMutated, selectedRemote, upstreamPrompt],
  );

  const run = useCallback(
    async (kind: RemoteSyncKind, selectedPullMode?: PullMode) => {
      if (busyRef.current || writeDisabled || !repoPath || needsRemoteSelection) {
        return;
      }
      const requestedRepoPath = repoPath;
      // 先同步占锁，再触发渲染；同一事件循环内的快速连点也不能提交第二个请求。
      busyRef.current = true;
      setBusy(kind);
      setError(null);
      try {
        await runSteps(requestedRepoPath, [{ kind, pullMode: selectedPullMode }]);
      } catch (err) {
        if (repoPathRef.current === requestedRepoPath) {
          const message = errorText(err);
          setError(message);
          publishOperationNotice(writeErrorNotice(kind, message), requestedRepoPath);
        }
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [needsRemoteSelection, repoPath, runSteps, writeDisabled],
  );

  const sync = useCallback(
    async (pullMode?: PullMode) => {
      if (
        !syncInfo ||
        busyRef.current ||
        writeDisabled ||
        !repoPath ||
        needsRemoteSelection
      ) {
        return;
      }
      const { ahead, behind } = syncInfo;
      let steps: { kind: RemoteSyncKind; pullMode?: PullMode }[];
      if (ahead > 0 && behind > 0) {
        if (!pullMode || pullMode === "ff_only") {
          return;
        }
        steps = [
          { kind: "pull", pullMode },
          { kind: "push" },
        ];
      } else if (behind > 0) {
        steps = [{ kind: "pull", pullMode: "ff_only" }];
      } else if (ahead > 0) {
        steps = [{ kind: "push" }];
      } else {
        return;
      }
      const requestedRepoPath = repoPath;
      busyRef.current = true;
      setBusy(steps[0].kind);
      setError(null);
      try {
        await runSteps(requestedRepoPath, steps);
      } catch (err) {
        if (repoPathRef.current === requestedRepoPath) {
          const message = errorText(err);
          setError(message);
          publishOperationNotice(
            writeErrorNotice(steps[0].kind, message),
            requestedRepoPath,
          );
        }
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [needsRemoteSelection, repoPath, runSteps, syncInfo, writeDisabled],
  );

  return {
    disabled: writeDisabled || needsRemoteSelection,
    busy,
    error,
    clearError,
    run,
    syncInfo,
    sync,
    upstream,
    closeUpstream,
    remotes,
    selectedRemote,
    setSelectedRemote,
  };
}
