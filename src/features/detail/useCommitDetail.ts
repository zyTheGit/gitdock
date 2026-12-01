import { useEffect, useState } from "react";
import { useIgnoreWhitespace } from "../diff/diffOptions";
import { activeIpcRepoId, ipc } from "../../shared/ipc";
import { useIpcResource } from "../../shared/useIpcResource";
import type { CommitDetailDto, FileDiffDto } from "../../shared/types";

export interface DetailLoader<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

const DETAIL_CACHE_LIMIT = 24;
const detailCache = new Map<string, CommitDetailDto>();

function detailCacheKey(oid: string, generation: number): string {
  return `${activeIpcRepoId() ?? "none"}:${generation}:${oid}`;
}

function getCachedDetail(key: string): CommitDetailDto | null {
  const hit = detailCache.get(key);
  if (!hit) {
    return null;
  }
  detailCache.delete(key);
  detailCache.set(key, hit);
  return hit;
}

function setCachedDetail(key: string, detail: CommitDetailDto): void {
  if (detailCache.has(key)) {
    detailCache.delete(key);
  } else if (detailCache.size >= DETAIL_CACHE_LIMIT) {
    const oldest = detailCache.keys().next().value;
    if (oldest !== undefined) {
      detailCache.delete(oldest);
    }
  }
  detailCache.set(key, detail);
}

// generation 参与依赖：仓库刷新后旧请求结果无法覆盖新视图。
export function useCommitDetail(
  oid: string | null,
  generation: number,
): DetailLoader<CommitDetailDto> {
  const key = oid ? detailCacheKey(oid, generation) : null;
  const cachedData = key ? getCachedDetail(key) : null;
  return useIpcResource(
    [oid],
    () =>
      ipc.readCommit(oid!).then((dto) => {
        if (dto.generation === generation && key) {
          setCachedDetail(key, dto);
        }
        return dto;
      }),
    {
      enabled: oid !== null,
      expectedGeneration: generation,
      keepPreviousData: true,
      cachedData,
    },
  );
}

export function useBranchesContaining(oid: string | null, generation: number): string[] {
  const [branches, setBranches] = useState<string[]>([]);

  useEffect(() => {
    setBranches([]);
    if (!oid) {
      return;
    }
    let cancelled = false;
    ipc
      .branchesContaining(oid)
      .then((names) => {
        if (!cancelled) {
          setBranches(names);
        }
      })
      .catch(() => {
        // 分支归属只是辅助信息，查询失败不影响详情主体。
      });
    return () => {
      cancelled = true;
    };
  }, [oid, generation]);

  return branches;
}

export function useFileDiff(
  oid: string | null,
  path: string | null,
  generation: number,
): DetailLoader<FileDiffDto> {
  const [ignoreWhitespace] = useIgnoreWhitespace();
  return useIpcResource(
    [oid, path, ignoreWhitespace],
    () => ipc.readFileDiff(oid!, path!, ignoreWhitespace),
    { enabled: oid !== null && path !== null, expectedGeneration: generation, keepPreviousData: true },
  );
}
