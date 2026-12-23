import { useCallback, useRef, useState } from "react";

interface HistoryState {
  past: string[];
  present: string;
  future: string[];
}

const MAX_HISTORY = 100;
const COALESCE_MS = 350;

/** String undo/redo stack with burst coalescing for continuous typing. */
export function useUndoRedo(initial: string) {
  const [state, setState] = useState<HistoryState>({ past: [], present: initial, future: [] });
  const ref = useRef(state);
  ref.current = state;
  const lastEditRef = useRef(0);

  const commit = (next: HistoryState) => {
    ref.current = next;
    setState(next);
  };

  const reset = useCallback((value: string) => {
    lastEditRef.current = 0;
    commit({ past: [], present: value, future: [] });
  }, []);

  /** Push immediate change; coalesce=true groups rapid keystrokes into one undo step. */
  const update = useCallback((value: string, coalesce = false) => {
    const prev = ref.current;
    if (prev.present === value) return;
    const now = Date.now();
    const mergeWithPrevious = coalesce && now - lastEditRef.current < COALESCE_MS;
    lastEditRef.current = coalesce ? now : 0;
    const past = mergeWithPrevious ? prev.past : [...prev.past.slice(-(MAX_HISTORY - 1)), prev.present];
    commit({ past, present: value, future: [] });
  }, []);

  const undo = useCallback((): string | undefined => {
    const prev = ref.current;
    if (prev.past.length === 0) return undefined;
    lastEditRef.current = 0;
    const restored = prev.past[prev.past.length - 1];
    commit({
      past: prev.past.slice(0, -1),
      present: restored,
      future: [prev.present, ...prev.future],
    });
    return restored;
  }, []);

  const redo = useCallback((): string | undefined => {
    const prev = ref.current;
    if (prev.future.length === 0) return undefined;
    lastEditRef.current = 0;
    const restored = prev.future[0];
    commit({
      past: [...prev.past, prev.present],
      present: restored,
      future: prev.future.slice(1),
    });
    return restored;
  }, []);

  return {
    present: state.present,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    update,
    undo,
    redo,
    reset,
  };
}
