import { useEffect, useMemo, useState } from "react";
import { ipc } from "../../shared/ipc";
import type { RemoteDto, RepoStateDto } from "../../shared/types";
import { remoteNamesFromRefs } from "./remotes";

/**
 * 仓库已配置的 remote（ADR-0041）：打开仓库 / 写后 generation 变化时读取 `read_remotes`；
 * 接口失败或旧数据为空时回落为从远程跟踪引用推断的名称，保持界面可用。
 */
export function useConfiguredRemotes(repo: RepoStateDto | null) {
  const [remotes, setRemotes] = useState<RemoteDto[]>([]);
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
  }, [repoPath, generation]);

  const names = useMemo(() => {
    if (remotes.length > 0) {
      return remotes.map((remote) => remote.name).sort();
    }
    return remoteNamesFromRefs(repo?.refs ?? []);
  }, [remotes, repo?.refs]);

  return { remotes, names };
}
