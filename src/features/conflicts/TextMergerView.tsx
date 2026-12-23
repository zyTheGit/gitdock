import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../i18n";
import {
  IconAlert,
  IconCheck,
  IconDown,
  IconSave,
  IconUp,
} from "./ConflictIcons";
import { DiffBlockCard } from "./DiffBlockCard";
import { FlowCompareView } from "./FlowCompareView";
import { MergerMenu, type MergerMenuEntry } from "./MergerMenu";
import { ResultEditor } from "./ResultEditor";
import { ResultSplitter } from "./ResultSplitter";
import { useTextMerger } from "./useTextMerger";
import { deriveFileDisplayState, type FileStatusSnapshot } from "./conflictDisplayState";
import type { ActiveEditorBridge } from "./mergerBridge";
import type { useDialogs } from "./useDialogs";

interface TextMergerViewProps {
  path: string;
  sides: { ours: string; theirs: string; inverted: boolean };
  disabled?: boolean;
  isResolved: boolean;
  autoNext: boolean;
  onAutoNextChange: (value: boolean) => void;
  dialogs: ReturnType<typeof useDialogs>;
  markBusy: boolean;
  hasUnresolvedOthers: boolean;
  onMarkResolved: (beforeMark?: () => Promise<boolean>) => void;
  onFileState: (path: string, state: FileStatusSnapshot) => void;
  onToast: (message: string) => void;
  onRefreshSession: () => void;
  onNextUnresolved: () => void;
  registerBridge: (bridge: ActiveEditorBridge | null) => void;
}

export function TextMergerView({
  path,
  sides,
  disabled,
  isResolved,
  autoNext,
  onAutoNextChange,
  dialogs,
  markBusy,
  hasUnresolvedOthers,
  onMarkResolved,
  onFileState,
  onToast,
  onRefreshSession,
  onNextUnresolved,
  registerBridge,
}: TextMergerViewProps) {
  const { t } = useI18n();
  const m = useTextMerger({ path, dialogs, onFileState, onToast, onRefreshSession });
  const currentBlockId = m.currentBlock;
  const defaultResultHeight = Math.max(110, Math.round(window.innerHeight * 0.18));
  const [resultHeight, setResultHeight] = useState(defaultResultHeight);

  // Keep the latest closures in a render-scoped ref; register a stable bridge once so
  // guards (dirty check / save on switch) never read stale state from the mount render.
  const latestBridgeRef = useRef<ActiveEditorBridge | null>(null);
  latestBridgeRef.current = {
    isDirty: () => m.dirty,
    save: m.save,
    saveAndMark: () => onMarkResolved(m.beforeMark),
    goBlock: m.degraded ? undefined : m.goBlock,
    acceptCurrent: (side) => {
      if (m.degraded) return;
      const target =
        m.blocks.find((block) => block.id === currentBlockId) ?? m.blocks[0];
      if (target) void m.applyChoice(target, side);
    },
    undo: m.performUndo,
    redo: m.performRedo,
  };

  useEffect(() => {
    const bridge: ActiveEditorBridge = {
      isDirty: () => latestBridgeRef.current?.isDirty() ?? false,
      save: () => latestBridgeRef.current?.save() ?? Promise.resolve(false),
      saveAndMark: () => latestBridgeRef.current?.saveAndMark?.(),
      goBlock: (delta) => latestBridgeRef.current?.goBlock?.(delta),
      acceptCurrent: (side) => latestBridgeRef.current?.acceptCurrent?.(side),
      undo: () => latestBridgeRef.current?.undo?.(),
      redo: () => latestBridgeRef.current?.redo?.(),
    };
    registerBridge(bridge);
    return () => registerBridge(null);
  }, [registerBridge]);

  const beforeCommonMap = useMemo(() => {
    const map = new Map<number, string>();
    let lastCommon = "";
    for (const segment of m.segments) {
      if (segment.type === "common") lastCommon = segment.text;
      else map.set(segment.block.id, lastCommon);
    }
    return map;
  }, [m.segments]);

  const tailCommon =
    m.segments.length > 0 && m.segments[m.segments.length - 1].type === "common"
      ? (m.segments[m.segments.length - 1] as { type: "common"; text: string }).text
      : "";

  const displayState = deriveFileDisplayState({
    isText: true,
    isResolved,
    dirty: m.dirty,
    savedOnce: m.savedOnce,
  });
  const contentMeta = m.dto ? (m.dto.worktree ?? m.dto.ours) : null;
  const missingOurs = m.dto?.ours == null;
  const missingTheirs = m.dto?.theirs == null;
  const currentIndex = Math.max(1, m.blocks.findIndex((b) => b.id === m.currentBlock) + 1);
  const canBulk = !disabled && !isResolved && m.blocks.length > 0 && !m.degraded;
  const saveDisabled = disabled || m.saving || m.loading || isResolved;

  const viewEntries: MergerMenuEntry[] = [
    { type: "section", label: t("staging.mergerContextControl") },
    ...[0, 3, 8, -1].map((n) => ({
      type: "button" as const,
      label: n === -1 ? t("staging.mergerContextAll") : String(n),
      active: m.contextLines === n,
      onClick: () => m.setContextLines(n),
    })),
    { type: "section", label: t("staging.mergerMenuLayoutGroup") },
    {
      type: "button",
      label: t("staging.mergerViewFocus"),
      active: m.viewMode === "focus",
      onClick: () => m.setViewMode("focus"),
    },
    {
      type: "button",
      label: t("staging.mergerViewFlow"),
      active: m.viewMode === "flow",
      onClick: () => m.setViewMode("flow"),
    },
  ];

  const moreEntries: MergerMenuEntry[] = [
    { type: "section", label: t("staging.mergerMenuBulkGroup") },
    {
      type: "button",
      label: t("staging.mergerBulkAcceptOurs"),
      disabled: !canBulk,
      onClick: () => void m.bulkAccept("ours"),
    },
    {
      type: "button",
      label: t("staging.mergerBulkAcceptTheirs"),
      disabled: !canBulk,
      onClick: () => void m.bulkAccept("theirs"),
    },
    { type: "section", label: t("staging.mergerMenuFileGroup") },
    {
      type: "checkbox",
      label: t("staging.mergerAutoNext"),
      checked: autoNext,
      onChange: onAutoNextChange,
    },
    {
      type: "button",
      label: t("staging.mergerReload"),
      onClick: () => void m.reloadFromDisk(),
    },
  ];

  return (
    <div className="cr-text-view">
      <div className="cr-compare-toolbar">
        <div className="cr-tool-group">
          <button type="button" className="cr-icon-btn" disabled={m.blocks.length === 0} onClick={() => m.goBlock(-1)} title={t("staging.mergerPrevBlock")} aria-label={t("staging.mergerPrevBlock")}>
            <IconUp />
          </button>
          <button type="button" className="cr-icon-btn" disabled={m.blocks.length === 0} onClick={() => m.goBlock(1)} title={t("staging.mergerNextBlock")} aria-label={t("staging.mergerNextBlock")}>
            <IconDown />
          </button>
          <span className="cr-toolbar-text">
            {t("staging.mergerBlockProgress", { current: m.blocks.length ? currentIndex : 0, total: m.blocks.length })}
          </span>
          <span className="cr-badge cr-status-unresolved">{t("staging.mergerPendingCount", { count: m.pendingCount })}</span>
        </div>
        <div className="cr-tool-group cr-push-end">
          <MergerMenu
            label={t("staging.mergerViewMenu")}
            ariaLabel={t("staging.mergerViewMenuAria")}
            entries={viewEntries}
            align="left"
          />
          <button
            type="button"
            className="cr-icon-btn"
            disabled={saveDisabled}
            onClick={() => void m.save()}
            title={t("staging.mergerSaveOnlyTip")}
            aria-label={t("staging.mergerSaveOnlyTip")}
          >
            <IconSave />
          </button>
          <button
            type="button"
            className="primary cr-mark-btn"
            disabled={saveDisabled || markBusy}
            onClick={() => onMarkResolved(m.beforeMark)}
            title={`${t("staging.mergerSaveAndMark")} (Alt+Enter)`}
          >
            <IconCheck size={14} />
            <span>{t("staging.mergerSaveAndMark")}</span>
          </button>
          <MergerMenu
            label={t("staging.mergerMoreMenu")}
            ariaLabel={t("staging.mergerMoreMenuAria")}
            entries={moreEntries}
          />
        </div>
      </div>

      <div className="cr-mini-legend">
        <span className="cr-side-chip cr-side-ours">
          <span className="cr-side-mark" aria-hidden="true">−</span>
          <span>{sides.ours} · {t("staging.mergerOursStageTag")}</span>
        </span>
        <span className="cr-side-chip cr-side-theirs">
          <span className="cr-side-mark" aria-hidden="true">+</span>
          <span>{sides.theirs} · {t("staging.mergerTheirsStageTag")}</span>
        </span>
        <span>{t("staging.mergerLegendContext")}</span>
        <span>{t("staging.mergerLegendHighlight")}</span>
      </div>

      <div className="cr-banners">
        {isResolved && (
          <div className="cr-banner cr-banner-ok">
            <IconCheck size={15} />
            <span>{t("staging.mergerResolvedCardTitle")}</span>
            {hasUnresolvedOthers && (
              <button type="button" className="cr-inline-btn" onClick={onNextUnresolved}>
                {t("staging.mergerGoNextUnresolved")}
              </button>
            )}
          </div>
        )}
        {m.externalMismatch && (
          <div className="cr-banner cr-banner-error" role="alert">
            <IconAlert size={16} />
            <span>{t("staging.mergerExternalBanner")}</span>
            <button type="button" onClick={() => void m.reloadFromDisk()}>
              {t("staging.mergerExternalReload")}
            </button>
          </div>
        )}
        {!m.externalMismatch && m.saveError && (
          <div className="cr-banner cr-banner-error" role="alert">
            <IconAlert size={15} />
            <span>{m.saveError}</span>
          </div>
        )}
        {contentMeta && !contentMeta.lossless_utf8 && (
          <div className="cr-banner cr-banner-warn">
            <IconAlert size={15} />
            <span>
              {t("staging.mergerEncodingBanner", {
                encoding: contentMeta.encoding,
                lineEnding: contentMeta.line_ending,
              })}
            </span>
          </div>
        )}
        {m.dto && !m.dto.base && (
          <div className="cr-banner cr-banner-warn">
            <span>{t("staging.mergerNoCommonBase")}</span>
          </div>
        )}
        {m.degraded && !m.loading && (
          <div className="cr-banner cr-banner-warn">
            <span>{t("staging.mergerDegradeBanner")}</span>
          </div>
        )}
        {sides.inverted && (
          <div className="cr-banner cr-banner-info">
            <span>{t("staging.mergerRebaseInvertedNote", { ours: sides.ours, theirs: sides.theirs })}</span>
          </div>
        )}
      </div>

      <div className="cr-compare-scroll">
        {m.loading ? (
          <div className="cr-state-card">{t("staging.mergerLoadingFiles")}</div>
        ) : m.loadError ? (
          <div className="cr-state-card cr-state-error" role="alert">
            <p>{m.loadError}</p>
            <button type="button" onClick={() => void m.reloadFromDisk(true)}>
              {t("staging.mergerRetry")}
            </button>
          </div>
        ) : m.degraded ? (
          <div className="cr-state-card">{t("staging.mergerResultTitle")}</div>
        ) : m.blocks.length === 0 ? (
          <div className="cr-flow-common cr-tail-common">
            <pre>{m.resultText || t("staging.mergerBaseEmpty")}</pre>
            <pre>{m.resultText || t("staging.mergerBaseEmpty")}</pre>
          </div>
        ) : m.viewMode === "focus" ? (
          <>
            {m.segments.map((segment) => {
              if (segment.type !== "block") return null;
              const block = segment.block;
              const applied = m.resolutions[block.id];
              return (
                <DiffBlockCard
                  key={block.id}
                  block={block}
                  beforeCommonText={beforeCommonMap.get(block.id) ?? ""}
                  contextLines={m.contextLines}
                  expandedContext={Boolean(m.expandedCtx[block.id])}
                  onExpandContext={(id) => m.setExpandedCtx((prev) => ({ ...prev, [id]: true }))}
                  onCollapseContext={(id) => m.setExpandedCtx((prev) => ({ ...prev, [id]: false }))}
                  isCurrent={m.currentBlock === block.id}
                  onSelect={m.setCurrentBlock}
                  choice={applied ?? (block.nonConflict !== "none" ? { choice: block.nonConflict } : undefined)}
                  onChoice={(b, c) => void m.applyChoice(b, c)}
                  sides={sides}
                  missingOurs={missingOurs}
                  missingTheirs={missingTheirs}
                />
              );
            })}
            {tailCommon && (
              <div className="cr-context-box cr-tail-context">
                <div className="cr-context-meta"><span>{t("staging.mergerContextLabel")}</span></div>
                <pre className="cr-context-pre">{tailCommon}</pre>
              </div>
            )}
          </>
        ) : (
          <FlowCompareView
            segments={m.segments}
            resolutions={m.resolutions}
            currentBlock={m.currentBlock}
            onSelectBlock={m.setCurrentBlock}
            onChoice={(b, c) => void m.applyChoice(b, c)}
            sides={sides}
            missingOurs={missingOurs}
            missingTheirs={missingTheirs}
          />
        )}
      </div>

      <ResultSplitter
        height={resultHeight}
        min={100}
        max={Math.max(220, Math.round(window.innerHeight * 0.6))}
        defaultValue={defaultResultHeight}
        onChange={setResultHeight}
      />
      <ResultEditor
        resultText={m.resultText}
        onChange={m.handleEditorChange}
        textareaRef={m.textareaRef}
        displayState={displayState}
        handEdited={m.handEdited}
        canUndo={m.undoHistory.canUndo}
        canRedo={m.undoHistory.canRedo}
        onUndo={m.performUndo}
        onRedo={m.performRedo}
        expanded={m.degraded}
        height={m.degraded ? undefined : resultHeight}
      />
    </div>
  );
}
