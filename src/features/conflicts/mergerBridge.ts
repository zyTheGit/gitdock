/** Bridge from the active center view to workspace-level guards and shortcuts. */
export interface ActiveEditorBridge {
  isDirty: () => boolean;
  save: () => Promise<boolean>;
  saveAndMark?: () => void;
  goBlock?: (delta: -1 | 1) => void;
  acceptCurrent?: (side: "ours" | "theirs") => void;
  undo?: () => void;
  redo?: () => void;
}
