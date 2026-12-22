import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckoutRemoteBranchDialog } from "../features/repository/CheckoutRemoteBranchDialog";
import { CreateBranchDialog, type CreateBranchStart } from "../features/repository/CreateBranchDialog";
import { CreateTagDialog } from "../features/repository/CreateTagDialog";
import { DeleteRefDialog, type DeleteKind } from "../features/repository/DeleteRefDialog";
import { ForcePushDialog } from "../features/repository/ForcePushDialog";
import { PushTagDialog } from "../features/repository/PushTagDialog";
import { PushUpstreamDialog } from "../features/repository/PushUpstreamDialog";
import { remoteTrackingOids, suggestedLocalBranch } from "../features/repository/remotes";
import { RemoteManagerDialog } from "../features/repository/RemoteManagerDialog";
import { RenameBranchDialog } from "../features/repository/RenameBranchDialog";
import { useConfiguredRemotes } from "../features/repository/useConfiguredRemotes";
import { autoPushRemote } from "./quickActionPolicy";
import { publishDirectFailure, useDirectWrite } from "./useDirectWrite";
import type { CommitSummaryDto, GateIssueDto, RefDto, RepoStateDto, WriteRequest } from "../shared/types";

interface UseRefActionsParams {
  repo: RepoStateDto | null;
  writeDisabled: boolean;
  onMutated: (message: string) => Promise<void>;
}

interface DeleteTarget {
  kind: DeleteKind;
  name: string;
  /** 分支删除时同时删除远程同名分支（ADR 0022）；两段执行由 DeleteRefDialog 处理。 */
  remote?: boolean;
  /** 只删除远程引用（远程分支右键菜单）。 */
  remoteOnly?: boolean;
  /** 远程删除的目标 remote；缺省由后端按 origin → 唯一 remote 解析。 */
  remoteName?: string;
  /** 安全删除被拒/失败后回退到确认框时预填的问题与错误。 */
  issues?: GateIssueDto[] | null;
  error?: string | null;
}

function parseRemoteBranch(ref: RefDto): { remote: string; branch: string } | null {
  const prefix = "refs/remotes/";
  if (ref.full_name.startsWith(prefix)) {
    const rest = ref.full_name.slice(prefix.length);
    const slash = rest.indexOf("/");
    if (slash > 0) {
      return { remote: rest.slice(0, slash), branch: rest.slice(slash + 1) };
    }
  }
  const slash = ref.short_name.indexOf("/");
  if (slash > 0) {
    return {
      remote: ref.short_name.slice(0, slash),
      branch: ref.short_name.slice(slash + 1),
    };
  }
  return null;
}

/**
 * 分支/标签写操作的入口与对话框状态（ADR 0008）：入口由侧栏和右键菜单触发，
 * 对话框统一挂在 App 底部，写后刷新复用 onMutated 的 generation 通道。
 */
export function useRefActions({ repo, writeDisabled, onMutated }: UseRefActionsParams) {
  const [createBranchOpen, setCreateBranchOpen] = useState(false);
  const [createBranchStart, setCreateBranchStart] = useState<CreateBranchStart | null>(null);
  const [renameBranch, setRenameBranch] = useState<string | null>(null);
  const [createTagOpen, setCreateTagOpen] = useState(false);
  const [createTagStart, setCreateTagStart] = useState<CommitSummaryDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [checkoutRemote, setCheckoutRemote] = useState<string | null>(null);
  const [pushTag, setPushTag] = useState<string | null>(null);
  const [forcePushBranch, setForcePushBranch] = useState<RefDto | null>(null);
  const [pushBranchPrompt, setPushBranchPrompt] = useState<string | null>(null);
  const [manageRemotesOpen, setManageRemotesOpen] = useState(false);

  const repoPath = repo?.path ?? null;
  useEffect(() => {
    setCreateBranchOpen(false);
    setCreateBranchStart(null);
    setRenameBranch(null);
    setCreateTagOpen(false);
    setCreateTagStart(null);
    setDeleteTarget(null);
    setCheckoutRemote(null);
    setPushTag(null);
    setForcePushBranch(null);
    setPushBranchPrompt(null);
    setManageRemotesOpen(false);
  }, [repoPath]);

  const available = Boolean(repo) && !writeDisabled;
  const directWrite = useDirectWrite(onMutated);
  const localBranches = useMemo(
    () =>
      (repo?.refs ?? [])
        .filter((ref) => ref.kind === "local_branch")
        .map((ref) => ref.short_name),
    [repo?.refs],
  );
  // 已配置 remote（ADR-0041）：优先 read_remotes，失败时回落远程跟踪引用推断。
  const configured = useConfiguredRemotes(repo);
  const remoteNames = configured.names;
  // 安全强推的期望值来源：本地远程跟踪引用（ADR-0043）。
  const forceTrackingOids = useMemo(() => {
    const branch = forcePushBranch?.short_name;
    return branch ? remoteTrackingOids(repo?.refs ?? [], branch) : {};
  }, [forcePushBranch, repo?.refs]);
  const forcePushUpstream = forcePushBranch?.upstream;
  const forcePushInitialRemote = forcePushUpstream?.includes("/")
    ? forcePushUpstream.slice(0, forcePushUpstream.indexOf("/"))
    : null;

  const openCreateBranch = useCallback(
    (commit?: CommitSummaryDto) => {
      if (!available) {
        return;
      }
      setCreateBranchStart(commit ? { oid: commit.oid, shortOid: commit.short_oid } : null);
      setCreateBranchOpen(true);
    },
    [available],
  );

  const openCreateBranchFromRef = useCallback(
    (branch: RefDto) => {
      if (!available) {
        return;
      }
      const oid = branch.commit_oid ?? branch.target_oid;
      if (!oid) {
        return;
      }
      setCreateBranchStart({
        oid,
        shortOid: oid.slice(0, 7),
        branchLabel: branch.short_name,
        checkout: true,
      });
      setCreateBranchOpen(true);
    },
    [available],
  );

  const openRenameBranch = useCallback(
    (branch: string) => {
      if (available) {
        setRenameBranch(branch);
      }
    },
    [available],
  );

  const openCreateTag = useCallback(
    (commit?: CommitSummaryDto) => {
      if (!available) {
        return;
      }
      setCreateTagStart(commit ?? null);
      setCreateTagOpen(true);
    },
    [available],
  );

  /** 删除本地分支（ADR-0045）：安全删除无影响时直执；仅未完全合并被拒时回退确认框提供强制删除。 */
  const openDeleteBranch = useCallback(
    (name: string) => {
      if (!available) {
        return;
      }
      void directWrite({ kind: "delete_branch", branch: name }).then((result) => {
        if (result.status === "failed") {
          setDeleteTarget({ kind: "delete_branch", name, error: result.message });
          return;
        }
        publishDirectFailure("delete_branch", result);
      });
    },
    [available, directWrite],
  );

  const openDeleteBranchRemote = useCallback(
    (name: string) => {
      if (available) {
        setDeleteTarget({ kind: "delete_branch", name, remote: true });
      }
    },
    [available],
  );

  const openDeleteTag = useCallback(
    (name: string) => {
      if (available) {
        setDeleteTarget({ kind: "delete_tag", name });
      }
    },
    [available],
  );

  const openDeleteTagRemote = useCallback(
    (name: string) => {
      if (available) {
        setDeleteTarget({ kind: "delete_tag", name, remote: true });
      }
    },
    [available],
  );

  const openDeleteRemoteBranch = useCallback(
    (branch: RefDto) => {
      if (!available) {
        return;
      }
      const parsed = parseRemoteBranch(branch);
      if (!parsed) {
        return;
      }
      setDeleteTarget({
        kind: "delete_branch",
        name: parsed.branch,
        remoteOnly: true,
        remoteName: parsed.remote,
      });
    },
    [available],
  );

  /** 远程分支检出处（ADR-0028 / ADR-0045）：预填本地名可用且 Gate 无 warning 时直执；
   * 本地同名分支已存在或工作区改动与目标路径重叠时打开确认框。 */
  const openCheckoutRemote = useCallback(
    (remoteBranch: string) => {
      if (!available) {
        return;
      }
      const suggested = suggestedLocalBranch(remoteBranch);
      if (!suggested || localBranches.includes(suggested)) {
        setCheckoutRemote(remoteBranch);
        return;
      }
      const request: WriteRequest = {
        kind: "checkout_remote_branch",
        branch: remoteBranch,
        new_name: suggested,
      };
      void directWrite(request, { confirmOnWarnings: true }).then((result) => {
        if (result.status === "confirm") {
          setCheckoutRemote(remoteBranch);
          return;
        }
        publishDirectFailure("checkout_remote_branch", result);
      });
    },
    [available, directWrite, localBranches],
  );

  /** 推送标签：远程唯一时直执；多远程才打开选择确认框（ADR-0041 / ADR-0045）。 */
  const openPushTag = useCallback(
    (tag: string) => {
      if (!available) {
        return;
      }
      const auto = autoPushRemote(remoteNames);
      if (!auto.auto) {
        setPushTag(tag);
        return;
      }
      const request: WriteRequest = {
        kind: "push_tag",
        branch: tag,
        ...(auto.remote ? { remote: auto.remote } : {}),
      };
      void directWrite(request).then((result) => publishDirectFailure("push_tag", result));
    },
    [available, directWrite, remoteNames],
  );

  const openForcePush = useCallback(
    (branch: RefDto) => {
      if (available) {
        setForcePushBranch(branch);
      }
    },
    [available],
  );

  /** 推送指定分支（ADR-0046）：有上游直接推；无上游按远程唯一直执或弹选择框，全程不切换分支。 */
  const openPushBranch = useCallback(
    (branch: RefDto) => {
      if (!available) {
        return;
      }
      const name = branch.short_name;
      if (branch.upstream) {
        const request: WriteRequest = { kind: "push_branch", branch: name };
        void directWrite(request).then((result) => publishDirectFailure("push_branch", result));
        return;
      }
      const auto = autoPushRemote(remoteNames);
      if (!auto.auto) {
        setPushBranchPrompt(name);
        return;
      }
      const request: WriteRequest = {
        kind: "push_branch",
        branch: name,
        ...(auto.remote ? { remote: auto.remote } : {}),
      };
      void directWrite(request).then((result) => publishDirectFailure("push_branch", result));
    },
    [available, directWrite, remoteNames],
  );

  const openManageRemotes = useCallback(() => {
    if (repo) {
      setManageRemotesOpen(true);
    }
  }, [repo]);

  const dialogs = (
    <>
      {repo && createBranchOpen && (
        <CreateBranchDialog
          start={createBranchStart}
          hasHead={Boolean(repo.head.oid)}
          onCancel={() => setCreateBranchOpen(false)}
          onMutated={onMutated}
        />
      )}
      {repo && renameBranch !== null && (
        <RenameBranchDialog
          branch={renameBranch}
          onCancel={() => setRenameBranch(null)}
          onMutated={onMutated}
        />
      )}
      {repo && createTagOpen && (
        <CreateTagDialog
          start={createTagStart}
          hasHead={Boolean(repo.head.oid)}
          onCancel={() => setCreateTagOpen(false)}
          onMutated={onMutated}
        />
      )}
      {repo && deleteTarget !== null && (
        <DeleteRefDialog
          kind={deleteTarget.kind}
          name={deleteTarget.name}
          remote={deleteTarget.remote}
          remoteOnly={deleteTarget.remoteOnly}
          remoteName={deleteTarget.remoteName}
          initialIssues={deleteTarget.issues}
          initialError={deleteTarget.error}
          onCancel={() => setDeleteTarget(null)}
          onMutated={onMutated}
        />
      )}
      {repo && checkoutRemote !== null && (
        <CheckoutRemoteBranchDialog
          remoteBranch={checkoutRemote}
          localBranches={localBranches}
          onCancel={() => setCheckoutRemote(null)}
          onMutated={onMutated}
        />
      )}
      {repo && pushTag !== null && (
        <PushTagDialog
          tag={pushTag}
          remotes={remoteNames}
          onCancel={() => setPushTag(null)}
          onMutated={onMutated}
        />
      )}
      {repo && forcePushBranch !== null && (
        <ForcePushDialog
          branch={forcePushBranch.short_name}
          remotes={remoteNames}
          initialRemote={forcePushInitialRemote}
          trackingOids={forceTrackingOids}
          onCancel={() => setForcePushBranch(null)}
          onMutated={onMutated}
        />
      )}
      {repo && pushBranchPrompt !== null && (
        <PushUpstreamDialog
          kind="push_branch"
          branch={pushBranchPrompt}
          remotes={remoteNames}
          onCancel={() => setPushBranchPrompt(null)}
          onMutated={onMutated}
        />
      )}
      {repo && manageRemotesOpen && (
        <RemoteManagerDialog
          onClose={() => setManageRemotesOpen(false)}
          onMutated={onMutated}
        />
      )}
    </>
  );

  return {
    openCreateBranch,
    openRenameBranch,
    openCreateTag,
    openDeleteBranch,
    openDeleteBranchRemote,
    openDeleteTag,
    openDeleteTagRemote,
    openCheckoutRemote,
    openPushTag,
    openManageRemotes,
    openForcePush,
    openPushBranch,
    menuActions: {
      onNewBranch: openCreateBranch,
      onCreateBranchFromRef: openCreateBranchFromRef,
      onNewTag: openCreateTag,
      onRenameBranch: openRenameBranch,
      onDeleteBranch: openDeleteBranch,
      onDeleteBranchRemote: openDeleteBranchRemote,
      onDeleteTagRemote: openDeleteTagRemote,
      onCheckoutRemote: (branch: RefDto) => openCheckoutRemote(branch.short_name),
      onDeleteRemoteBranch: openDeleteRemoteBranch,
      onPushTag: (tag: RefDto) => openPushTag(tag.short_name),
      onForcePush: openForcePush,
      onPushBranch: openPushBranch,
    },
    dialogs,
  };
}