import { useCallback, useMemo, useRef, useState } from "react";
import { errorText } from "../../shared/error";
import { ipc } from "../../shared/ipc";
import type { ConflictFileSummaryDto, ConflictSessionDto } from "../../shared/types";

export interface TrackedFileItem {
  summary: ConflictFileSummaryDto;
  isResolved: boolean;
}

/** Owns list_conflicts session tracking, out-of-order protection and resolved retention. */
export function useConflictSession() {
  const [session, setSession] = useState<ConflictSessionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvedPaths, setResolvedPaths] = useState<string[]>([]);
  const knownRef = useRef<Map<string, ConflictFileSummaryDto>>(new Map());
  const resolvedSetRef = useRef<Set<string>>(new Set());
  const reqSeqRef = useRef(0);
  const acceptedGenRef = useRef(-1);

  const applySession = useCallback((next: ConflictSessionDto) => {
    const present = new Set(next.files.map((file) => file.path));
    const newlyGone: string[] = [];
    // Paths seen in an earlier list that disappeared are confirmed resolved.
    for (const path of knownRef.current.keys()) {
      if (!present.has(path) && !resolvedSetRef.current.has(path)) {
        resolvedSetRef.current.add(path);
        newlyGone.push(path);
      }
    }
    for (const path of present) {
      resolvedSetRef.current.delete(path);
    }
    for (const file of next.files) knownRef.current.set(file.path, file);
    acceptedGenRef.current = Math.max(acceptedGenRef.current, next.generation);
    setSession(next);
    if (newlyGone.length > 0) {
      setResolvedPaths((prev) => {
        const merged = [...prev];
        for (const path of newlyGone) if (!merged.includes(path)) merged.push(path);
        return merged;
      });
    }
  }, []);

  const refresh = useCallback(
    async (withSpinner = false): Promise<ConflictSessionDto | null> => {
      const seq = ++reqSeqRef.current;
      if (withSpinner) setLoading(true);
      try {
        const next = await ipc.listConflicts();
        if (seq !== reqSeqRef.current) return null;
        if (next.generation < acceptedGenRef.current) return null;
        setError(null);
        applySession(next);
        return next;
      } catch (err) {
        if (seq === reqSeqRef.current) setError(errorText(err));
        return null;
      } finally {
        if (seq === reqSeqRef.current) setLoading(false);
      }
    },
    [applySession],
  );

  const markResolvedLocal = useCallback((path: string, summary?: ConflictFileSummaryDto) => {
    if (summary) knownRef.current.set(path, summary);
    if (!resolvedSetRef.current.has(path)) {
      resolvedSetRef.current.add(path);
      setResolvedPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
    }
  }, []);

  const tracked = useMemo<TrackedFileItem[]>(() => {
    const active = (session?.files ?? [])
      .filter((file) => !resolvedSetRef.current.has(file.path))
      .map((summary) => ({ summary, isResolved: false }));
    const done = resolvedPaths
      .filter((path) => resolvedSetRef.current.has(path))
      .map((path) => ({
        summary:
          knownRef.current.get(path) ??
          ({
            path,
            kind: "other",
            stage_base: false,
            stage_ours: false,
            stage_theirs: false,
            size_bytes: 0,
          } satisfies ConflictFileSummaryDto),
        isResolved: true,
      }));
    return [...active, ...done];
    // resolvedPaths identity changes whenever the resolved set changes.
  }, [session, resolvedPaths]);

  return {
    session,
    loading,
    error,
    tracked,
    resolvedPaths,
    refresh,
    markResolvedLocal,
  };
}
