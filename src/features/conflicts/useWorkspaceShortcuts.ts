import { useEffect, useRef, type RefObject } from "react";
import { consumeEsc, isEscConsumed } from "../../shared/esc";
import type { ActiveEditorBridge } from "./mergerBridge";

interface ShortcutOptions {
  dialogsOpen: boolean;
  currentPath: string | null;
  activePaths: string[];
  bridgeRef: RefObject<ActiveEditorBridge | null>;
  requestSwitch: (path: string) => void;
  requestClose: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "TEXTAREA" ||
    target.tagName === "INPUT" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

/** Workspace-level keyboard shortcuts in capture phase (WebView2 safe). */
export function useWorkspaceShortcuts(options: ShortcutOptions) {
  const ref = useRef(options);
  ref.current = options;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const state = ref.current;
      // Dropdown menus handle Escape and other keys first; never close the workspace behind them.
      if (document.documentElement.dataset.crMenuOpen === "1") return;
      if (event.key === "Escape") {
        if (isEscConsumed(event) || state.dialogsOpen) return;
        consumeEsc(event);
        event.preventDefault();
        state.requestClose();
        return;
      }
      if (state.dialogsOpen) return;
      const bridge = state.bridgeRef.current;
      const key = event.key;
      const lower = key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;

      if (mod && !event.shiftKey && lower === "s") {
        event.preventDefault();
        if (bridge) void bridge.save();
        return;
      }
      if (event.altKey && key === "Enter") {
        event.preventDefault();
        bridge?.saveAndMark?.();
        return;
      }
      if (event.altKey && (key === "," || key === ".")) {
        event.preventDefault();
        const paths = state.activePaths;
        if (paths.length === 0) return;
        const idx = state.currentPath ? paths.indexOf(state.currentPath) : -1;
        const delta = key === "." ? 1 : -1;
        const next = idx < 0 ? 0 : (idx + delta + paths.length) % paths.length;
        state.requestSwitch(paths[next]);
        return;
      }

      const target = event.target;
      const inResultArea =
        target instanceof HTMLTextAreaElement && target.closest(".cr-result-panel") !== null;
      if (inResultArea && mod) {
        if (lower === "z") {
          event.preventDefault();
          if (event.shiftKey) bridge?.redo?.();
          else bridge?.undo?.();
          return;
        }
        if (lower === "y") {
          event.preventDefault();
          bridge?.redo?.();
          return;
        }
      }

      if (event.altKey && (key === "ArrowLeft" || key === "ArrowRight")) {
        // Always prevent WebView2 back/forward navigation, even from inputs.
        event.preventDefault();
        if (!isEditableTarget(target)) bridge?.acceptCurrent?.(key === "ArrowLeft" ? "ours" : "theirs");
        return;
      }
      if (event.altKey && !isEditableTarget(target) && (key === "ArrowUp" || key === "ArrowDown")) {
        event.preventDefault();
        bridge?.goBlock?.(key === "ArrowUp" ? -1 : 1);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
}
