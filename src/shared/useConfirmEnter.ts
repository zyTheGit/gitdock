import { useEffect, useRef } from "react";
import { shouldConfirmOnEnter } from "./enterConfirm";
import { isCapturing } from "./keybindings";

interface ConfirmEnterLayer {
  confirm: () => void;
  disabled: () => boolean;
}

const layers: ConfirmEnterLayer[] = [];
let listening = false;

function isTextEntryTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== "function") {
    return false;
  }
  return (
    el.closest(
      "textarea, [contenteditable='true'], input:not([type='radio']):not([type='checkbox'])",
    ) != null
  );
}

function inTopModal(target: EventTarget | null): boolean {
  const backdrops = document.querySelectorAll(".modal-backdrop");
  const top = backdrops[backdrops.length - 1];
  if (!top) {
    return false;
  }
  const node = target as Node | null;
  return !node || top.contains(node);
}

function onKeyDown(event: KeyboardEvent) {
  const layer = layers[layers.length - 1];
  if (!layer) {
    return;
  }
  const matched = shouldConfirmOnEnter(event, {
    capturing: isCapturing(),
    textEntry: isTextEntryTarget(event.target),
    inTopModal: inTopModal(event.target),
  });
  if (!matched) {
    return;
  }
  // 始终拦下默认行为：Modal 初始焦点在右上角关闭按钮上，不拦截会把 Enter 变成取消；
  // 确认按钮处于 disabled（如 Gate 校验中）时只拦不执行，等就绪后再按回车即可确认。
  event.preventDefault();
  if (!layer.disabled()) {
    layer.confirm();
  }
}

function ensureListener() {
  if (!listening) {
    window.addEventListener("keydown", onKeyDown, true);
    listening = true;
  }
}

function releaseListener() {
  if (listening && layers.length === 0) {
    window.removeEventListener("keydown", onKeyDown, true);
    listening = false;
  }
}

/**
 * 二次确认弹框回车确认：与 useEscClose 相同的层栈模型，只让最后挂载的一层响应，
 * 并复用确认按钮自身的 disabled 条件，绝不绕过 Gate / busy / 二次确认锁定。
 */
export function useConfirmEnter(onConfirm: () => void, disabled = false) {
  const stateRef = useRef({ onConfirm, disabled });
  stateRef.current = { onConfirm, disabled };

  useEffect(() => {
    const layer: ConfirmEnterLayer = {
      confirm: () => stateRef.current.onConfirm(),
      disabled: () => stateRef.current.disabled,
    };
    layers.push(layer);
    ensureListener();
    return () => {
      const index = layers.lastIndexOf(layer);
      if (index >= 0) {
        layers.splice(index, 1);
      }
      releaseListener();
    };
  }, []);
}
