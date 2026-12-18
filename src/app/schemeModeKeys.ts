import type { UiScheme } from "../shared/theme.ts";
import type { ViewMode } from "./useGlobalEsc.ts";

export interface SchemeModeKeyOptions {
  /** 有模态层（搜索框、设置、确认框、命令面板等）时让路。 */
  modalOpen: boolean;
  /** 焦点在输入控件内时让路，避免打断输入。 */
  editable: boolean;
  /** 未打开仓库时不切模式（与 view.graph / view.staging 口径一致）。 */
  repoOpen: boolean;
}

const SCHEME_MODE_KEYS: Record<string, ViewMode> = {
  "1": "graph",
  "2": "staging",
  "3": "compare",
};

/**
 * C 方案（指挥舱）的数字键模式切换：仅 `data-ui-scheme="c"`、无任何修饰键、
 * 非输入法组合、事件未被消费、无模态层、焦点不在输入控件且已打开仓库时生效。
 *
 * 纯函数，便于 Node 测试；方案在每次按键时现读，切换界面风格后立即生效。
 */
export function schemeModeForKey(
  scheme: UiScheme,
  event: KeyboardEvent,
  opts: SchemeModeKeyOptions,
): ViewMode | null {
  if (scheme !== "c") {
    return null;
  }
  if (event.defaultPrevented || event.isComposing) {
    return null;
  }
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) {
    return null;
  }
  if (opts.modalOpen || opts.editable || !opts.repoOpen) {
    return null;
  }
  return SCHEME_MODE_KEYS[event.key] ?? null;
}
