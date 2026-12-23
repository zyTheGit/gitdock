import { useCallback, useEffect, useRef, useState } from "react";

/** 暂存区左列（未暂存 / 已暂存 / 提交表单）宽度。 */
export const STAGING_LIST_WIDTH = { min: 220, max: 640, reset: 360 } as const;

const STORAGE_KEY = "git-graph.staging-lists-width";
// 右侧 diff 至少保留的宽度：左列再宽也不能把 diff 挤没。
const DIFF_MIN_WIDTH = 360;

function readStored(): number | null {
  const raw = Number(localStorage.getItem(STORAGE_KEY));
  if (!Number.isFinite(raw) || raw <= 0) {
    return null;
  }
  return Math.min(STAGING_LIST_WIDTH.max, Math.max(STAGING_LIST_WIDTH.min, raw));
}

/**
 * 暂存区左列宽度：本地持久化用户偏好，未拖拽前沿用当前界面方案的 --stg-left-w 默认值，
 * 实际宽度按容器宽度夹取且不把夹取结果写回。
 */
export function useStagingListWidth(bodyEl: HTMLDivElement | null) {
  const [preferred, setPreferred] = useState<number | null>(readStored);
  const [schemeDefault, setSchemeDefault] = useState<number>(STAGING_LIST_WIDTH.reset);
  const [maxWidth, setMaxWidth] = useState<number>(STAGING_LIST_WIDTH.max);

  const preferredRef = useRef(preferred);
  preferredRef.current = preferred;
  const dirtyRef = useRef(false);
  const pointerDownRef = useRef(false);

  const flush = useCallback(() => {
    if (dirtyRef.current && preferredRef.current !== null) {
      dirtyRef.current = false;
      localStorage.setItem(STORAGE_KEY, String(preferredRef.current));
    }
  }, []);

  const setWidth = useCallback(
    (next: number) => {
      const clamped = Math.min(
        STAGING_LIST_WIDTH.max,
        Math.max(STAGING_LIST_WIDTH.min, Math.round(next)),
      );
      preferredRef.current = clamped;
      dirtyRef.current = true;
      setPreferred(clamped);
      // 键盘微调、双击复位等非拖拽来源没有后续 pointerup，直接落盘。
      if (!pointerDownRef.current) {
        flush();
      }
    },
    [flush],
  );

  // 拖动中只进内存，抬手 / 卸载统一落盘（与 usePaneWidths 相同约定）。
  useEffect(() => {
    const onPointerDown = () => {
      pointerDownRef.current = true;
    };
    const onPointerEnd = () => {
      pointerDownRef.current = false;
      flush();
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      flush();
    };
  }, [flush]);

  // 容器尺寸或界面方案变化时同步：方案默认宽度取 --stg-left-w，最大宽度随容器收缩。
  useEffect(() => {
    if (!bodyEl) {
      return;
    }
    const sync = () => {
      const raw = parseFloat(getComputedStyle(bodyEl).getPropertyValue("--stg-left-w"));
      if (Number.isFinite(raw) && raw > 0) {
        setSchemeDefault(Math.round(raw));
      }
      if (bodyEl.clientWidth > 0) {
        setMaxWidth(
          Math.max(
            STAGING_LIST_WIDTH.min,
            Math.min(STAGING_LIST_WIDTH.max, bodyEl.clientWidth - DIFF_MIN_WIDTH),
          ),
        );
      }
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(bodyEl);
    return () => observer.disconnect();
  }, [bodyEl]);

  const width = Math.min(preferred ?? schemeDefault, maxWidth);
  return {
    width,
    max: maxWidth,
    defaultValue: schemeDefault,
    /** 是否已有用户偏好：有则用内联变量覆盖方案默认宽度。 */
    custom: preferred !== null,
    setWidth,
  };
}
