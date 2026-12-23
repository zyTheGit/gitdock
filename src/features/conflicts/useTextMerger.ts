import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../i18n";
import { errorText, outcomeText } from "../../shared/error";
import { ipc } from "../../shared/ipc";
import type { ConflictFileDto } from "../../shared/types";
import type { FileStatusSnapshot } from "./conflictDisplayState";
import {
  assembleResult,
  buildInitialResult,
  buildMergeSegments,
  countMergeBlocks,
  countPendingBlocks,
  shouldDegradeBlocks,
  type BlockChoice,
  type BlockResolutions,
  type MergeBlock,
  type MergeSegment,
} from "./mergeBlocks";
import { useUndoRedo } from "./useUndoRedo";
import type { useDialogs } from "./useDialogs";

interface UseTextMergerOptions {
  path: string;
  dialogs: ReturnType<typeof useDialogs>;
  onFileState: (path: string, state: FileStatusSnapshot) => void;
  onToast: (message: string) => void;
  onRefreshSession: () => void;
}

export function useTextMerger({ path, dialogs, onFileState, onToast, onRefreshSession }: UseTextMergerOptions) {
  const { t } = useI18n();
  const [dto, setDto] = useState<ConflictFileDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [segments, setSegments] = useState<MergeSegment[]>([]);
  const [resolutions, setResolutions] = useState<BlockResolutions>({});
  const undoHistory = useUndoRedo("");
  const resultText = undoHistory.present;
  const [savedText, setSavedText] = useState("");
  const [savedOnce, setSavedOnce] = useState(false);
  const [handEdited, setHandEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [externalMismatch, setExternalMismatch] = useState(false);
  const [currentBlock, setCurrentBlock] = useState<number>(0);
  const [contextLines, setContextLines] = useState<number>(3);
  const [viewMode, setViewMode] = useState<"focus" | "flow">("focus");
  const [expandedCtx, setExpandedCtx] = useState<Record<number, boolean>>({});
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const seqRef = useRef(0);
  const callbacksRef = useRef({ onFileState, onToast, onRefreshSession });
  callbacksRef.current = { onFileState, onToast, onRefreshSession };
  const savedTextRef = useRef(savedText);
  savedTextRef.current = savedText;
  const resultTextRef = useRef(resultText);
  resultTextRef.current = resultText;

  const applyLoaded = useCallback(
    (loaded: ConflictFileDto) => {
      const segs = buildMergeSegments(
        loaded.base?.text ?? "",
        loaded.ours?.text ?? "",
        loaded.theirs?.text ?? "",
      );
      const initial = buildInitialResult(segs);
      setDto(loaded);
      setSegments(segs);
      setResolutions({});
      undoHistory.reset(initial);
      setSavedText(initial);
      setSavedOnce(false);
      setHandEdited(false);
      setSaveError(null);
      setExternalMismatch(false);
      setExpandedCtx({});
      const firstBlock = segs.find((seg) => seg.type === "block");
      setCurrentBlock(firstBlock && firstBlock.type === "block" ? firstBlock.block.id : 0);
      callbacksRef.current.onFileState(loaded.path, { dirty: false, savedOnce: false });
    },
    [undoHistory.reset],
  );

  useEffect(() => {
    const seq = ++seqRef.current;
    setLoading(true);
    setLoadError(null);
    ipc
      .readConflictFile(path)
      .then((loaded) => {
        if (seq !== seqRef.current) return;
        applyLoaded(loaded);
      })
      .catch((err) => {
        if (seq !== seqRef.current) return;
        setDto(null);
        setLoadError(errorText(err));
      })
      .finally(() => {
        if (seq === seqRef.current) setLoading(false);
      });
    return () => {
      seqRef.current++;
    };
  }, [path, applyLoaded]);

  const dirty = resultText !== savedText;
  const blocks = useMemo(
    () =>
      segments
        .map((seg) => (seg.type === "block" ? seg.block : null))
        .filter((b): b is MergeBlock => b !== null),
    [segments],
  );
  const blockCounts = useMemo(() => countMergeBlocks(segments), [segments]);
  const pendingCount = useMemo(
    () => countPendingBlocks(segments, resolutions),
    [segments, resolutions],
  );
  const degraded = useMemo(() => shouldDegradeBlocks(segments), [segments]);

  const rebuildFromBlocks = useCallback(
    async (nextResolutions: BlockResolutions, focusBlockId?: number): Promise<boolean> => {
      if (handEdited) {
        const ok = await dialogs.ask({
          kind: "confirm",
          title: t("staging.mergerHandEditedOverwriteTitle"),
          body: t("staging.mergerHandEditedOverwriteBody"),
          confirmLabel: t("staging.mergerConfirm"),
        });
        if (!ok) return false;
      }
      const nextText = assembleResult(segments, nextResolutions);
      setResolutions(nextResolutions);
      setHandEdited(false);
      undoHistory.update(nextText, false);
      if (focusBlockId !== undefined) setCurrentBlock(focusBlockId);
      return true;
    },
    [handEdited, dialogs, segments, undoHistory.update, t],
  );

  const applyChoice = useCallback(
    async (block: MergeBlock, choice: BlockChoice): Promise<boolean> => {
      if (choice === "manual") {
        // Seed manual entry with the block's currently assembled text (markers included
        // for pending conflicts) so nothing is dropped and the user edits right away.
        const existing = assembleResult([{ type: "block", block }], resolutions);
        const previousInResult = existing || block.ours;
        const cursorHint = resultTextRef.current.indexOf(previousInResult);
        const ok = await rebuildFromBlocks(
          { ...resolutions, [block.id]: { choice: "manual", manual: existing } },
          block.id,
        );
        if (ok) {
          setTimeout(() => {
            const el = textareaRef.current;
            if (!el) return;
            el.focus();
            if (cursorHint >= 0) {
              el.setSelectionRange(cursorHint, cursorHint + existing.length);
            }
          }, 0);
        }
        return ok;
      }
      return rebuildFromBlocks({ ...resolutions, [block.id]: { choice } }, block.id);
    },
    [rebuildFromBlocks, resolutions],
  );

  const bulkAccept = useCallback(
    async (side: "ours" | "theirs"): Promise<void> => {
      const sideText = side === "ours" ? t("staging.mergerBulkAcceptOurs") : t("staging.mergerBulkAcceptTheirs");
      const ok = await dialogs.ask({
        kind: "confirm",
        title: t("staging.mergerBulkConfirmTitle"),
        body: t("staging.mergerBulkConfirmBody", { side: sideText }),
        confirmLabel: t("staging.mergerConfirm"),
      });
      if (!ok) return;
      const next: BlockResolutions = { ...resolutions };
      for (const block of blocks) {
        if (block.nonConflict === "none") next[block.id] = { choice: side };
      }
      // Bulk accept replaces all block choices and bypasses the per-block confirm (already confirmed above).
      const nextText = assembleResult(segments, next);
      setResolutions(next);
      setHandEdited(false);
      undoHistory.update(nextText, false);
    },
    [blocks, dialogs, resolutions, segments, t, undoHistory.update],
  );

  const handleEditorChange = useCallback(
    (value: string) => {
      setHandEdited(true);
      undoHistory.update(value, true);
    },
    [undoHistory.update],
  );

  const performUndo = useCallback(() => {
    const restored = undoHistory.undo();
    if (restored !== undefined) setHandEdited(true);
  }, [undoHistory.undo]);

  const performRedo = useCallback(() => {
    const restored = undoHistory.redo();
    if (restored !== undefined) setHandEdited(true);
  }, [undoHistory.redo]);

  const save = useCallback(async (): Promise<boolean> => {
    if (!dto || saving) return false;
    const text = resultTextRef.current;
    const contentMeta = dto.worktree ?? dto.ours;
    if (contentMeta && !contentMeta.lossless_utf8) {
      const ok = await dialogs.ask({
        kind: "encoding",
        title: t("staging.mergerEncodingConfirmTitle"),
        body: t("staging.mergerEncodingConfirmBody", {
          encoding: contentMeta.encoding,
          lineEnding: contentMeta.line_ending,
        }),
        confirmLabel: t("staging.mergerSave"),
      });
      if (!ok) return false;
    }
    if (text.length === 0) {
      const ok = await dialogs.ask({
        kind: "confirm",
        title: t("staging.mergerEmptySaveConfirmTitle"),
        body: t("staging.mergerEmptySaveConfirmBody"),
        confirmLabel: t("staging.mergerSave"),
      });
      if (!ok) return false;
    }
    const payload =
      dto.worktree?.line_ending === "crlf" && !text.includes("\r\n") ? text.replace(/\n/g, "\r\n") : text;
    setSaving(true);
    setSaveError(null);
    try {
      const outcome = await ipc.saveConflictResolution({
        path: dto.path,
        content: payload,
        version_token: dto.version_token,
      });
      if (outcome.status !== "succeeded") {
        const msg = outcomeText(outcome);
        setSaveError(msg);
        if (outcome.key === "errors.conflictSaveVersionMismatch") setExternalMismatch(true);
        callbacksRef.current.onToast(msg);
        return false;
      }
      setSavedText(text);
      setSavedOnce(true);
      setHandEdited(false);
      setExternalMismatch(false);
      callbacksRef.current.onFileState(dto.path, { dirty: false, savedOnce: true });
      callbacksRef.current.onToast(outcomeText(outcome));
      try {
        const freshDto = await ipc.readConflictFile(dto.path);
        setDto((prev) =>
          prev ? { ...prev, version_token: freshDto.version_token, worktree: freshDto.worktree } : freshDto,
        );
      } catch {
        // Token refresh failure will be caught on next save; keep current editor content intact.
      }
      callbacksRef.current.onRefreshSession();
      return true;
    } catch (err) {
      const msg = errorText(err);
      setSaveError(msg);
      callbacksRef.current.onToast(msg);
      return false;
    } finally {
      setSaving(false);
    }
  }, [dialogs, dto, saving, t]);

  const reloadFromDisk = useCallback(
    async (skipConfirm = false): Promise<boolean> => {
      if (!skipConfirm && resultTextRef.current !== savedTextRef.current) {
        const ok = await dialogs.ask({
          kind: "confirm",
          title: t("staging.mergerReloadConfirmTitle"),
          body: t("staging.mergerReloadConfirmBody"),
          confirmLabel: t("staging.mergerReload"),
        });
        if (!ok) return false;
      }
      try {
        const loaded = await ipc.readConflictFile(path);
        applyLoaded(loaded);
        callbacksRef.current.onToast(t("staging.mergerReloadTitle"));
        return true;
      } catch (err) {
        setLoadError(errorText(err));
        callbacksRef.current.onToast(errorText(err));
        return false;
      }
    },
    [applyLoaded, dialogs, path, t],
  );

  const goBlock = useCallback(
    (delta: -1 | 1) => {
      if (blocks.length === 0) return;
      const idx = blocks.findIndex((block) => block.id === currentBlock);
      const nextIdx = idx < 0 ? 0 : (idx + delta + blocks.length) % blocks.length;
      const nextId = blocks[nextIdx].id;
      setCurrentBlock(nextId);
      requestAnimationFrame(() => {
        document.getElementById(`cr-block-${nextId}`)?.scrollIntoView({ block: "center" });
      });
    },
    [blocks, currentBlock],
  );

  const beforeMark = useCallback(async (): Promise<boolean> => {
    if (dirty || !savedOnce) return save();
    return true;
  }, [dirty, savedOnce, save]);

  return {
    dto,
    loading,
    loadError,
    segments,
    resolutions,
    resultText,
    dirty,
    savedOnce,
    handEdited,
    saving,
    saveError,
    externalMismatch,
    currentBlock,
    setCurrentBlock,
    contextLines,
    setContextLines,
    viewMode,
    setViewMode,
    expandedCtx,
    setExpandedCtx,
    textareaRef,
    blocks,
    blockCounts,
    pendingCount,
    degraded,
    applyChoice,
    bulkAccept,
    handleEditorChange,
    performUndo,
    performRedo,
    undoHistory,
    save,
    beforeMark,
    reloadFromDisk,
    goBlock,
  };
}
