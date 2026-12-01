import { Suspense, lazy, useCallback, useState } from "react";

const StashDialog = lazy(() =>
  import("../features/staging/StashDialog").then((m) => ({ default: m.StashDialog })),
);

interface UseStashActionsParams {
  writeDisabled: boolean;
  onMutated: (message: string) => Promise<void>;
}

/** stash 面板的全局入口：StagingView 与分支切换确认框共用同一个对话框。 */
export function useStashActions({ writeDisabled, onMutated }: UseStashActionsParams) {
  const [open, setOpen] = useState(false);

  const openStash = useCallback(() => {
    if (!writeDisabled) {
      setOpen(true);
    }
  }, [writeDisabled]);

  const closeStash = useCallback(() => setOpen(false), []);

  const dialog = open ? (
    <Suspense fallback={null}>
      <StashDialog
        writeDisabled={writeDisabled}
        onClose={closeStash}
        onMutated={onMutated}
      />
    </Suspense>
  ) : null;

  return { openStash, closeStash, dialog };
}