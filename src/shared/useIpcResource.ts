import { useEffect, useRef, useState } from "react";
import { errorText } from "./error";

/** 统一封装「单请求 IPC 资源」的三态加载结果。 */
export interface IpcResource<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

/** useIpcResource 的可选项。 */
export interface UseIpcResourceOptions<T = unknown> {
  /** false 时清空三态且不发请求；默认 true。 */
  enabled?: boolean;
  /**
   * 期望的仓库 generation。提供时校验响应 DTO 的 generation 字段，
   * 不一致视为过期数据静默丢弃（不落 data、不报错），避免旧视图数据覆盖新视图。
   */
  expectedGeneration?: number;
  /** 同一 generation 下依赖变更时保留上一份 data 过渡，不先置空导致白屏。 */
  keepPreviousData?: boolean;
  /** 同代际缓存命中时直接返回并跳过 IPC 请求。 */
  cachedData?: T | null;
}

/** 响应自带 generation 的 DTO（如 CommitDetailDto / FileDiffDto）。 */
interface Generational {
  generation: number;
}

/**
 * 单请求 IPC 资源的统一加载骨架：data/loading/error 三态 + cancelled 竞态防护。
 *
 * - deps、enabled、expectedGeneration 任一变化时按配置清空或保留旧数据并重新请求；
 * - 响应到达时组件已卸载或依赖已变（cancelled）则整份丢弃，不覆盖新状态；
 * - loading 初始值取 enabled：挂载即可请求的视图首帧就处于加载中；
 * - deps 长度必须恒定（与 useEffect 依赖数组同约束），元素按位置比较。
 */
export function useIpcResource<T extends Generational>(
  deps: unknown[],
  fetcher: () => Promise<T>,
  options: {
    expectedGeneration: number;
    enabled?: boolean;
    keepPreviousData?: boolean;
    cachedData?: T | null;
  },
): IpcResource<T>;
export function useIpcResource<T>(
  deps: unknown[],
  fetcher: () => Promise<T>,
  options?: {
    enabled?: boolean;
    keepPreviousData?: boolean;
    cachedData?: T | null;
  },
): IpcResource<T>;
export function useIpcResource<T>(
  deps: unknown[],
  fetcher: () => Promise<T>,
  options: UseIpcResourceOptions<T> = {},
): IpcResource<T> {
  const { enabled = true, expectedGeneration, keepPreviousData = false, cachedData } = options;
  const [data, setData] = useState<T | null>(() => cachedData ?? null);
  const [loading, setLoading] = useState(enabled && cachedData == null);
  const [error, setError] = useState<string | null>(null);
  const prevScopeRef = useRef({ enabled, expectedGeneration });

  useEffect(() => {
    const prevScope = prevScopeRef.current;
    const sameScope =
      keepPreviousData &&
      prevScope.enabled &&
      enabled &&
      prevScope.expectedGeneration === expectedGeneration;
    prevScopeRef.current = { enabled, expectedGeneration };

    if (!enabled) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    if (cachedData != null) {
      setData(cachedData);
      setError(null);
      setLoading(false);
      return;
    }
    if (!sameScope) {
      setData(null);
    }
    setError(null);
    let cancelled = false;
    setLoading(true);
    fetcher()
      .then((next) => {
        const stale =
          expectedGeneration !== undefined &&
          (next as Partial<Generational>).generation !== expectedGeneration;
        if (!cancelled && !stale) {
          setData(next);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null);
          setError(errorText(err));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [...deps, enabled, expectedGeneration, keepPreviousData, cachedData != null]);

  if (enabled && cachedData != null) {
    return { data: cachedData, loading: false, error: null };
  }
  return { data, loading, error };
}