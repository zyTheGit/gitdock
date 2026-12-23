import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "../../styles/conflicts.css";
import { useI18n } from "../../i18n";
import { interruptionText } from "../../shared/error";
import type { InterruptionKind, StagingStatusDto } from "../../shared/types";
import { conflictSideLabels } from "../staging/conflictSides";
import { FileLevelConflictView } from "./FileLevelConflictView";
import { FileSwitcherBar } from "./FileSwitcherBar";
import {
  IconCheck,
  IconClose,
  IconMerge,
  IconPanel,
} from "./ConflictIcons";
import { ConflictSidebar } from "./ConflictSidebar";
import { MergerDialogHost } from "./MergerDialogHost";
import { TextMergerView } from "./TextMergerView";
import type { FileStatusSnapshot } from "./conflictDisplayState";
import type { ActiveEditorBridge } from "./mergerBridge";
import { useConflictSession } from "./useConflictSession";
import { useDialogs } from "./useDialogs";
import { useResolutionFlow } from "./useResolutionFlow";
import { useWorkspaceShortcuts } from "./useWorkspaceShortcuts";

export interface ConflictWorkspaceProps {
  initialPath?: string | null;
  kinds: InterruptionKind[];
  disabled?: boolean;
  reload: () => Promise<StagingStatusDto | null>;
  onMutated: (message: string) => Promise<void>;
  onClose: () => void;
}

/** Full-screen three-way conflict resolution workspace overlay (ADR-0048). */
export function ConflictWorkspace({
  initialPath,
  kinds,
  disabled,
  reload,
  onMutated,
  onClose,
}: ConflictWorkspaceProps) {
  const { t } = useI18n();
  const sessionState = useConflictSession();
  const dialogs = useDialogs();
  const [currentPath, setCurrentPath] = useState<string | null>(initialPath ?? null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [fileStates, setFileStates] = useState<Record<string, FileStatusSnapshot>>({});
  const [autoNext, setAutoNext] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const bridgeRef = useRef<ActiveEditorBridge | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const registerBridge = useCallback((bridge: ActiveEditorBridge | null) => {
    bridgeRef.current = bridge;
  }, []);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = setTimeout(() => setToast(null), 4500);
  }, []);

  useEffect(() => {
    void sessionState.refresh(true);
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
    // Mount once; refresh handles its own sequence guards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tracked = sessionState.tracked;
  const activeItems = useMemo(() => tracked.filter((item) => !item.isResolved), [tracked]);

  // Keep a valid selected path once list_conflicts arrives or paths change.
  useEffect(() => {
    if (tracked.length === 0) return;
    if (currentPath && tracked.some((item) => item.summary.path === currentPath)) return;
    const preferred =
      (initialPath && activeItems.find((item) => item.summary.path === initialPath)?.summary.path) ||
      activeItems[0]?.summary.path ||
      tracked[0].summary.path;
    setCurrentPath(preferred);
  }, [tracked, currentPath, initialPath, activeItems]);

  const handleFileState = useCallback((path: string, snapshot: FileStatusSnapshot) => {
    setFileStates((prev) => {
      const old = prev[path];
      if (old && old.dirty === snapshot.dirty && old.savedOnce === snapshot.savedOnce) return prev;
      return { ...prev, [path]: snapshot };
    });
  }, []);

  const switchFileRaw = useCallback((path: string) => {
    setCurrentPath(path);
  }, []);

  const requestSwitch = useCallback(
    async (path: string) => {
      if (path === currentPath) return;
      if (bridgeRef.current?.isDirty()) {
        const choice = await dialogs.ask({
          kind: "unsaved",
          title: t("staging.mergerUnsavedTitle"),
          body: t("staging.mergerUnsavedBodySwitch"),
          saveLabel: t("staging.mergerUnsavedSaveSwitch"),
          discardLabel: t("staging.mergerUnsavedDiscard"),
        });
        if (choice === "cancel") return;
        if (choice === "save") {
          const ok = (await bridgeRef.current?.save()) ?? false;
          if (!ok) return;
        } else if (currentPath) {
          handleFileState(currentPath, { dirty: false, savedOnce: fileStates[currentPath]?.savedOnce ?? false });
        }
      }
      switchFileRaw(path);
    },
    [currentPath, dialogs.ask, dialogs, handleFileState, fileStates, switchFileRaw, t],
  );

  const stepActive = useCallback(
    (delta: -1 | 1) => {
      const paths = activeItems.map((item) => item.summary.path);
      if (paths.length === 0) return;
      const idx = currentPath ? paths.indexOf(currentPath) : -1;
      const next = idx < 0 ? (delta > 0 ? 0 : paths.length - 1) : (idx + delta + paths.length) % paths.length;
      void requestSwitch(paths[next]);
    },
    [activeItems, currentPath, requestSwitch],
  );

  const requestClose = useCallback(async () => {
    if (bridgeRef.current?.isDirty()) {
      const choice = await dialogs.ask({
        kind: "unsaved",
        title: t("staging.mergerUnsavedTitle"),
        body: t("staging.mergerUnsavedBodyClose"),
        saveLabel: t("staging.mergerUnsavedSaveSwitch"),
        discardLabel: t("staging.mergerUnsavedDiscard"),
      });
      if (choice === "cancel") return;
      if (choice === "save") {
        const ok = (await bridgeRef.current?.save()) ?? false;
        if (!ok) return;
      }
    }
    await reload();
    onClose();
  }, [dialogs.ask, dialogs, onClose, reload, t]);

  const resolutionFlow = useResolutionFlow({
    sessionState,
    dialogs,
    autoNext,
    disabled,
    reload,
    onMutated,
    onRequestSwitch: (path) => void requestSwitch(path),
    onRequestClose: () => void requestClose(),
    onToast: showToast,
  });

  useWorkspaceShortcuts({
    dialogsOpen: dialogs.isOpen,
    currentPath,
    activePaths: activeItems.map((item) => item.summary.path),
    bridgeRef,
    requestSwitch: (path) => void requestSwitch(path),
    requestClose: () => void requestClose(),
  });

  const effectiveKinds = sessionState.session?.kinds?.length ? sessionState.session.kinds : kinds;
  const sides = conflictSideLabels(t, effectiveKinds);
  const currentItem = currentPath ? tracked.find((item) => item.summary.path === currentPath) : undefined;
  const currentKind = currentItem?.summary.kind ?? "text";
  const currentIsResolved = currentItem?.isResolved ?? false;
  const selectedSummary = currentItem?.summary;

  const handleQuickMark = (path: string) => {
    const isCurrentDirty = path === currentPath && (bridgeRef.current?.isDirty() ?? false);
    const beforeMark = isCurrentDirty ? bridgeRef.current?.save : undefined;
    void resolutionFlow.runMarkResolved(path, beforeMark, { navigate: path === currentPath });
  };

  return (
    <div className="cr-workspace" role="region" aria-label={t("staging.mergerWorkspaceTitle")}>
      <header className="cr-topbar">
        <button
          type="button"
          className="cr-icon-btn"
          onClick={() => setSidebarOpen((prev) => !prev)}
          title={sidebarOpen ? t("staging.mergerCollapseSidebar") : t("staging.mergerExpandSidebar")}
          aria-label={sidebarOpen ? t("staging.mergerCollapseSidebar") : t("staging.mergerExpandSidebar")}
        >
          <IconPanel size={18} />
        </button>
        <div className="cr-title-block">
          <div className="cr-title-line">
            <IconMerge size={19} />
            <h1>{t("staging.mergerWorkspaceTitle")}</h1>
            {sessionState.session && (
              <span className="cr-generation mono">
                {t("staging.mergerGeneration", { n: sessionState.session.generation })}
              </span>
            )}
          </div>
          <div className="cr-context-line">
            <span className="cr-interruption-label">{interruptionText(effectiveKinds)}</span>
            <span className="cr-side-chip cr-side-ours">ours: {sides.ours}</span>
            <span className="cr-side-chip cr-side-theirs">theirs: {sides.theirs}</span>
            {sides.inverted && (
              <span className="cr-invert-note">
                {t("staging.mergerRebaseInvertedNote", { ours: sides.ours, theirs: sides.theirs })}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          className="cr-icon-btn cr-top-close"
          onClick={() => void requestClose()}
          title={t("common.close")}
          aria-label={t("staging.mergerCloseWorkspaceAria")}
        >
          <IconClose size={18} />
        </button>
      </header>

      <div className="cr-body">
        {sidebarOpen && (
          <ConflictSidebar
            tracked={tracked}
            fileStates={fileStates}
            currentPath={currentPath}
            disabled={disabled}
            markBusyPath={resolutionFlow.busyPath}
            onSelect={(path) => void requestSwitch(path)}
            onQuickMark={handleQuickMark}
            onStepUnresolved={stepActive}
          />
        )}

        <main className="cr-main">
          {tracked.length > 0 && (
            <FileSwitcherBar
              tracked={tracked}
              fileStates={fileStates}
              currentPath={currentPath}
              onSelect={(path) => void requestSwitch(path)}
              onStepFile={stepActive}
            />
          )}

          {sessionState.loading && !sessionState.session ? (
            <div className="cr-state-card">{t("staging.mergerLoadingFiles")}</div>
          ) : sessionState.error && tracked.length === 0 ? (
            <div className="cr-state-card cr-state-error" role="alert">
              <p>{sessionState.error}</p>
              <button type="button" onClick={() => void sessionState.refresh(true)}>
                {t("staging.mergerRetry")}
              </button>
            </div>
          ) : currentIsResolved && currentPath ? (
            <div className="cr-resolved-view">
              <section className="cr-state-card cr-resolved-card">
                <IconCheck size={28} />
                <h2>{t("staging.mergerResolvedCardTitle")}</h2>
                <p>{t("staging.mergerResolvedCardBody", { path: currentPath })}</p>
                <div className="cr-resolved-actions">
                  {activeItems.length > 0 && (
                    <button type="button" className="primary" onClick={() => void requestSwitch(activeItems[0].summary.path)}>
                      {t("staging.mergerGoNextUnresolved")}
                    </button>
                  )}
                  <button type="button" onClick={() => void requestClose()}>
                    {t("staging.mergerBackToStaging")}
                  </button>
                </div>
              </section>
            </div>
          ) : currentItem && currentKind !== "text" ? (
            <FileLevelConflictView
              path={currentItem.summary.path}
              summary={selectedSummary}
              isResolved={false}
              disabled={disabled}
              markBusy={resolutionFlow.busyPath !== null}
              hasUnresolvedOthers={activeItems.length > 0}
              onMarkResolved={() => void resolutionFlow.runMarkResolved(currentItem.summary.path)}
              onRefreshExternal={() => resolutionFlow.refreshExternalStatus(currentItem.summary.path)}
              onNextUnresolved={() => stepActive(1)}
              onToast={showToast}
            />
          ) : currentPath ? (
            <TextMergerView
              key={currentPath}
              path={currentPath}
              sides={sides}
              disabled={disabled}
              isResolved={false}
              autoNext={autoNext}
              onAutoNextChange={setAutoNext}
              dialogs={dialogs}
              markBusy={resolutionFlow.busyPath !== null}
              hasUnresolvedOthers={activeItems.length > 0}
              onMarkResolved={(beforeMark) => void resolutionFlow.runMarkResolved(currentPath, beforeMark)}
              onFileState={handleFileState}
              onToast={showToast}
              onRefreshSession={() => void sessionState.refresh(false)}
              onNextUnresolved={() => stepActive(1)}
              registerBridge={registerBridge}
            />
          ) : (
            <div className="cr-state-card cr-empty-card">
              <h2>{t("staging.mergerEmptyAllResolved")}</h2>
              <p>{t("staging.mergerEmptyAllResolvedBody")}</p>
              <button type="button" className="primary" onClick={() => void requestClose()}>
                {t("staging.mergerBackToStaging")}
              </button>
            </div>
          )}
        </main>
      </div>

      <footer className="cr-statusbar">
        <span className="cr-remaining">
          {t("staging.mergerRemainingFooter", { count: activeItems.length })}
        </span>
        <span className="cr-footer-hint">{t("staging.mergerFooterHint")}</span>
        <span className="cr-shortcut-hint">{t("staging.mergerShortcutHint")}</span>
        <button type="button" className="primary cr-back-btn" onClick={() => void requestClose()}>
          {t("staging.mergerBackToStaging")}
        </button>
      </footer>

      {toast && (
        <div className="cr-toast-float" role="status">
          {toast}
        </div>
      )}

      <MergerDialogHost
        dialog={dialogs.dialog}
        onResolve={dialogs.settle}
        onCancel={dialogs.cancelDialog}
      />
    </div>
  );
}
