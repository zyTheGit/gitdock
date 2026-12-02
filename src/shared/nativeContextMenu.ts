const TEXT_INPUT_TYPES = new Set([
  "",
  "text",
  "search",
  "url",
  "tel",
  "email",
  "password",
  "number",
]);

interface EditableElementLike {
  nodeType?: number;
  tagName?: string;
  parentElement?: EditableElementLike | null;
  closest?: (selector: string) => EditableElementLike | null;
  getAttribute?: (name: string) => string | null;
  disabled?: boolean;
  readOnly?: boolean;
  isContentEditable?: boolean;
  type?: string;
}

function resolveElement(target: EventTarget | null): EditableElementLike | null {
  if (!target || typeof target !== "object") {
    return null;
  }
  const candidate = target as EditableElementLike;
  if (candidate.nodeType === 1) {
    return candidate;
  }
  return candidate.parentElement ?? null;
}

/**
 * 判断右键目标是否应放行系统原生上下文菜单。
 * 仅可编辑且未禁用/未只读的文本输入控件放行（保留剪切/复制/粘贴）；
 * 其余页面区域（含终端 `.xterm` 及辅助隐藏输入）一律拦截浏览器「另存为/打印/检查」等菜单。
 */
export function shouldAllowNativeContextMenu(target: EventTarget | null): boolean {
  const el = resolveElement(target);
  if (!el || typeof el.closest !== "function") {
    return false;
  }
  if (el.closest(".xterm")) {
    return false;
  }

  const editable = el.closest("textarea, input, [contenteditable]");
  if (!editable) {
    return false;
  }
  if (editable.disabled || editable.readOnly) {
    return false;
  }

  const tag = (editable.tagName ?? "").toUpperCase();
  if (tag === "TEXTAREA") {
    return true;
  }
  if (tag === "INPUT") {
    const inputType = (editable.type ?? editable.getAttribute?.("type") ?? "text").toLowerCase();
    return TEXT_INPUT_TYPES.has(inputType);
  }

  const attr = editable.getAttribute?.("contenteditable")?.toLowerCase();
  if (attr === "false") {
    return false;
  }
  return (
    editable.isContentEditable === true ||
    attr === "" ||
    attr === "true" ||
    attr === "plaintext-only"
  );
}

type ContextMenuEventLike = Pick<Event, "defaultPrevented" | "target" | "preventDefault">;

interface ContextMenuTargetDoc {
  addEventListener: (type: "contextmenu", listener: (event: ContextMenuEventLike) => void) => void;
  removeEventListener: (
    type: "contextmenu",
    listener: (event: ContextMenuEventLike) => void,
  ) => void;
}

/**
 * 注册全局原生右键菜单拦截器（冒泡阶段），放过已由应用自定义菜单处理或处于文本输入框的事件。
 */
export function installNativeContextMenuGuard(
  doc: ContextMenuTargetDoc = document,
): () => void {
  const handleContextMenu = (event: ContextMenuEventLike) => {
    if (event.defaultPrevented) {
      return;
    }
    if (!shouldAllowNativeContextMenu(event.target)) {
      event.preventDefault();
    }
  };
  doc.addEventListener("contextmenu", handleContextMenu);
  return () => doc.removeEventListener("contextmenu", handleContextMenu);
}
