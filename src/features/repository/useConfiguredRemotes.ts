import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ipc } from "../../shared/ipc";
import type { RemoteDto, RepoStateDto } from "../../shared/types";
import { remoteNamesFromRefs } from "./remotes";

// remote 配置变更不会改变仓库 fingerprint/generation，因此用轻量外部版本号
// 通知所有订阅者（工具栏、右键菜单、推送对话框）在管理弹窗写后重新读取。
let remotesRevision = 0;
const remotesListeners = new Set<() => void>();

export function notifyConfiguredRemotesChanged(): void {
  remotesRevision += 1;
  for (const listener of remotesListeners) {
    listener();
  }
}

function subscribeRemotes(listener: () => void): () => void {
  remotesListeners.add(listener);
  return () => {
    remotesListeners.delete(listener);
  };
}

function getRemotesRevision(): number {
  return remotesRevision;
}

/**
 * 仓库已配置的 remote（ADR-0041）：打开仓库 / generation 变化 /
 * 远程管理写后读取 `read_remotes`；接口失败或旧数据为空时回落为从远程跟踪引用推断的名称。
 */
export function useConfiguredRemotes(repo: RepoStateDto | null) {
  const [remotes, setRemotes] = useState<RemoteDto[]>([]);
  const revision = useSyncExternalStore(subscribeRemotes, getRemotesRevision, getRemotesRevision);
  const repoPath = repo?.path ?? null;
  const generation = repo?.generation ?? 0;

  useEffect(() => {
    if (!repoPath) {
      setRemotes([]);
      return;
    }
    let cancelled = false;
    ipc
      .readRemotes()
      .then((list) => {
        if (!cancelled) {
          setRemotes(list);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRemotes([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [repoPath, generation, revision]);

  const names = useMemo(() => {
    if (remotes.length > 0) {
      return remotes.map((remote) => remote.name).sort();
    }
    return remoteNamesFromRefs(repo?.refs ?? []);
  }, [remotes, repo?.refs]);

  return { remotes, names };
}
