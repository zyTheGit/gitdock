/**
 * 分支行「空格切换分支」快捷键的纯判定逻辑（与按钮默认 Space 点击区分）。
 * 纯函数，不依赖 DOM / React，供 Node 原生测试直接验证。
 */
import type { ConfirmKeyEventLike } from "../../shared/enterConfirm";

export interface SpaceSwitchContext {
  capturing: boolean;
  modalOpen: boolean;
}

export function isBranchSwitchSpaceKey(
  event: ConfirmKeyEventLike & { code?: string },
  ctx: SpaceSwitchContext,
): boolean {
  if (event.key !== " " && event.key !== "Spacebar" && event.code !== "Space") {
    return false;
  }
  if (event.repeat || event.defaultPrevented) {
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
  return !ctx.capturing && !ctx.modalOpen;
}
