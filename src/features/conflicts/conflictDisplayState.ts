/** Pure derivation of the five file display states (ADR-0048 §2.4). */

export type ConflictDisplayState =
  | "unresolved"
  | "dirty"
  | "saved"
  | "resolved"
  | "external";

export interface FileStatusSnapshot {
  dirty: boolean;
  savedOnce: boolean;
}

export interface FileDisplayStateInput {
  isText: boolean;
  isResolved: boolean;
  /** Current editor text differs from last saved baseline. */
  dirty: boolean;
  /** A successful worktree save has happened in this session. */
  savedOnce?: boolean;
  /** Result equals last saved baseline (defaults to !dirty when omitted). */
  resultEqualsSaved?: boolean;
}

export function deriveFileDisplayState(input: FileDisplayStateInput): ConflictDisplayState {
  if (input.isResolved) return "resolved";
  if (!input.isText) return "external";
  if (input.dirty) return "dirty";
  const equalsSaved = input.resultEqualsSaved ?? true;
  if (input.savedOnce && equalsSaved) return "saved";
  if (input.resultEqualsSaved === true && input.savedOnce !== false) return "saved";
  return "unresolved";
}
