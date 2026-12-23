import { useCallback, useRef, useState } from "react";
import { useI18n } from "../../i18n";
import { errorText, issueText, outcomeText } from "../../shared/error";
import { ipc } from "../../shared/ipc";
import type { StagingStatusDto, WriteRequest } from "../../shared/types";
import type { useConflictSession } from "./useConflictSession";
import type { useDialogs } from "./useDialogs";

interface ResolutionFlowOptions {
  sessionState: ReturnType<typeof useConflictSession>;
  dialogs: ReturnType<typeof useDialogs>;
  autoNext: boolean;
  disabled?: boolean;
  reload: () => Promise<StagingStatusDto | null>;
  onMutated: (message: string) => Promise<void>;
  onRequestSwitch: (path: string) => void;
  onRequestClose: () => void;
  onToast: (message: string) => void;
}

const MARKERS_WARNING = "conflict_markers_present";

/** Shared mark-as-resolved flow with ADR-0033 Gate validation, confirmation and Git recheck. */
export function useResolutionFlow(options: ResolutionFlowOptions) {
  const { t } = useI18n();
  const { sessionState } = options;
  const optsRef = useRef(options);
  optsRef.current = options;
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const runningRef = useRef(false);

  const showNotice = useCallback(
    async (title: string, body: string, danger = false) => {
      await optsRef.current.dialogs.ask({
        kind: "confirm",
        title,
        body,
        danger,
        confirmLabel: t("staging.mergerConfirm"),
      });
    },
    [t],
  );

  const runMarkResolved = useCallback(
    async (
      path: string,
      beforeMark?: () => Promise<boolean>,
      opts?: { navigate?: boolean },
    ): Promise<boolean> => {
      if (runningRef.current || optsRef.current.disabled) return false;
      runningRef.current = true;
      setBusyPath(path);
      try {
        if (beforeMark && !(await beforeMark())) return false;
        const request: WriteRequest = { kind: "mark_conflict_resolved", path };
        const report = await ipc.validateWrite(request);
        if (!report.ok) {
          const text = report.issues.map(issueText).join("\n") || t("staging.mergerMarkResolved");
          await showNotice(t("write.gateTitle"), text, true);
          return false;
        }
        if (report.warnings.some((w) => w.code === MARKERS_WARNING)) {
          const proceed = await optsRef.current.dialogs.ask({
            kind: "markers",
            title: t("staging.mergerMarkersTitle"),
            body: t("staging.mergerMarkersBody"),
          });
          if (!proceed) return false;
        }
        const outcome = await ipc.executeWrite(request);
        if (outcome.status !== "succeeded") {
          const detail = [outcomeText(outcome), outcome.stderr?.trim()].filter(Boolean).join("\n\n");
          await showNotice(t("staging.mergerMarkResolved"), detail, true);
          return false;
        }

        const fresh = await optsRef.current.sessionState.refresh(false);
        if (!fresh) {
          await showNotice(t("staging.mergerMarkResolved"), t("staging.mergerExternalStillConflicted"), true);
          return false;
        }
        if (fresh.files.some((file) => file.path === path)) {
          await showNotice(t("staging.mergerMarkResolved"), t("staging.mergerExternalStillConflicted"), true);
          return false;
        }

        optsRef.current.sessionState.markResolvedLocal(path);
        const message = t("staging.mergerMarkedToast", { path });
        await optsRef.current.reload();
        await optsRef.current.onMutated(outcomeText(outcome));

        const remaining = fresh.files.map((file) => file.path);
        if (remaining.length === 0) {
          optsRef.current.onToast(message);
          const choice = await optsRef.current.dialogs.ask({
            kind: "allResolved",
            title: t("staging.mergerAllResolvedTitle"),
            body: t("staging.mergerAllResolvedBody"),
            backLabel: t("staging.mergerAllResolvedBack"),
            stayLabel: t("staging.mergerAllResolvedStay"),
          });
          if (choice === "back") optsRef.current.onRequestClose();
          return true;
        }

        const originalOrder = optsRef.current.sessionState.tracked
          .filter((item) => !item.isResolved)
          .map((item) => item.summary.path);
        const oldIndex = originalOrder.indexOf(path);
        const after = originalOrder.slice(oldIndex + 1).find((item) => remaining.includes(item));
        const nextPath = after ?? remaining[0];
        if (opts?.navigate === false) {
          optsRef.current.onToast(message);
          return true;
        }
        optsRef.current.onToast(t("staging.mergerNextFileToast", { path: nextPath }));
        if (optsRef.current.autoNext) {
          optsRef.current.onRequestSwitch(nextPath);
        } else {
          const choice = await optsRef.current.dialogs.ask({
            kind: "nextPrompt",
            title: t("staging.mergerNextPromptTitle"),
            body: t("staging.mergerNextPromptBody", { path }),
            nextLabel: t("staging.mergerGoNextUnresolved"),
            stayLabel: t("staging.mergerStayCurrent"),
          });
          if (choice === "next") optsRef.current.onRequestSwitch(nextPath);
        }
        return true;
      } catch (err) {
        await showNotice(t("staging.mergerMarkResolved"), errorText(err), true);
        return false;
      } finally {
        runningRef.current = false;
        setBusyPath(null);
      }
    },
    [t, showNotice],
  );

  /** P03 refresh after external handling: verify Git no longer reports path as unmerged. */
  const refreshExternalStatus = useCallback(
    async (path: string): Promise<boolean> => {
      const fresh = await sessionState.refresh(false);
      if (!fresh) return false;
      const stillThere = fresh.files.some((file) => file.path === path);
      if (stillThere) {
        optsRef.current.onToast(t("staging.mergerExternalStillConflicted"));
        return false;
      }
      sessionState.markResolvedLocal(path);
      const message = t("staging.mergerExternalClearedToast", { path });
      await options.reload();
      await options.onMutated(message);
      options.onToast(message);
      return true;
    },
    [sessionState, t, options],
  );

  return { busyPath, runMarkResolved, refreshExternalStatus };
}
