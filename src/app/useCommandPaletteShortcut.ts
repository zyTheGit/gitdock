import { useEffect } from "react";
import { getBindings, isCapturing, matchesBinding } from "../shared/keybindings";

/**
 * 命令面板兼容别名：主入口改为 Ctrl/Cmd+K 后仍保留旧键位 Ctrl/Cmd+Shift+P。
 * macOS 上 Cmd 经 comboFromEvent 并入 ctrl，因此同一规范串覆盖两种平台。
 * 别名不占用用户可改键位，也无法被设置页清掉。
 */
const LEGACY_PALETTE_SPEC = "Ctrl+Shift+p";

export function useCommandPaletteShortcut(onOpen: () => void): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || isCapturing()) {
        return;
      }
      if (
        !matchesBinding(getBindings()["app.commandPalette"], event) &&
        !matchesBinding(LEGACY_PALETTE_SPEC, event)
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onOpen();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onOpen]);
}
