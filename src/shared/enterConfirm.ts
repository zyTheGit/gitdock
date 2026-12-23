/**
 * 二次确认弹框「Enter 触发主确认按钮」的纯判定逻辑。
 * 抽成无 DOM / React 依赖的纯函数，供 Node 原生测试直接验证。
 */
export interface ConfirmKeyEventLike {
  key: string;
  keyCode?: number;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
}

export interface EnterConfirmContext {
  /** 设置里正在录制改键。 */
  capturing: boolean;
  /** 焦点在多行文本框或文本输入框（保留其自身回车语义）。 */
  textEntry: boolean;
  /** 事件目标位于当前最上层模态框内。 */
  inTopModal: boolean;
}

export function shouldConfirmOnEnter(
  event: ConfirmKeyEventLike,
  ctx: EnterConfirmContext,
): boolean {
  if (event.key !== "Enter" || event.defaultPrevented || event.repeat) {
    return false;
  }
  if (
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.shiftKey ||
    event.isComposing ||
    event.keyCode === 229
  ) {
    return false;
  }
  return !ctx.capturing && !ctx.textEntry && ctx.inTopModal;
}
