import { useCallback, useRef, useState } from "react";

interface BaseDialog {
  title: string;
  body: string;
}

export type DialogData =
  | (BaseDialog & { kind: "confirm"; confirmLabel?: string; danger?: boolean })
  | (BaseDialog & { kind: "encoding"; confirmLabel?: string })
  | (BaseDialog & { kind: "markers" })
  | (BaseDialog & { kind: "unsaved"; saveLabel: string; discardLabel: string })
  | (BaseDialog & { kind: "allResolved"; backLabel: string; stayLabel: string })
  | (BaseDialog & { kind: "nextPrompt"; nextLabel: string; stayLabel: string });

export type DialogResultForKind<K extends DialogData["kind"]> = K extends "unsaved"
  ? "save" | "discard" | "cancel"
  : K extends "allResolved"
    ? "back" | "close"
    : K extends "nextPrompt"
      ? "next" | "stay"
      : boolean;

/** Promise-based modal queue of one dialog at a time (workspace scope). */
export function useDialogs() {
  const [dialog, setDialog] = useState<DialogData | null>(null);
  const pendingRef = useRef<{
    resolve: (value: unknown) => void;
    cancelValue: unknown;
  } | null>(null);

  const ask = useCallback(
    <T extends DialogData>(spec: T): Promise<DialogResultForKind<T["kind"]>> =>
      new Promise((resolve) => {
        // If a newer dialog replaces an old one, release the old caller safely.
        const previous = pendingRef.current;
        previous?.resolve(previous.cancelValue);
        const cancelValue = cancelDefault(spec);
        pendingRef.current = { resolve: resolve as (value: unknown) => void, cancelValue };
        setDialog(spec);
      }),
    [],
  );

  const settle = useCallback((value: unknown) => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    setDialog(null);
    pending?.resolve(value);
  }, []);

  const cancelDialog = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    settle(pending.cancelValue);
  }, [settle]);

  return { dialog, ask, settle, cancelDialog, isOpen: dialog !== null };
}

function cancelDefault(spec: DialogData): unknown {
  switch (spec.kind) {
    case "unsaved":
      return "cancel";
    case "allResolved":
      return "close";
    case "nextPrompt":
      return "stay";
    default:
      return false;
  }
}
