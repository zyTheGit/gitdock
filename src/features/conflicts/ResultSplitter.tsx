import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useI18n } from "../../i18n";

interface ResultSplitterProps {
  height: number;
  min: number;
  max: number;
  defaultValue: number;
  onChange: (height: number) => void;
}

/** 上下拖拽分隔条：调整底部结果编辑区高度，双击恢复默认。 */
export function ResultSplitter({
  height,
  min,
  max,
  defaultValue,
  onChange,
}: ResultSplitterProps) {
  const { t } = useI18n();
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ startY: number; startHeight: number } | null>(null);
  const clamp = (value: number) => Math.min(max, Math.max(min, Math.round(value)));

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startY: event.clientY, startHeight: height };
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (state) onChange(clamp(state.startHeight - (event.clientY - state.startY)));
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const step = (event.shiftKey ? 40 : 16) * (event.key === "ArrowDown" ? -1 : 1);
    onChange(clamp(height + step));
  };

  return (
    <div
      className={dragging ? "cr-result-splitter dragging" : "cr-result-splitter"}
      role="separator"
      aria-orientation="horizontal"
      aria-label={t("staging.mergerResizeResult")}
      aria-valuenow={height}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onChange(clamp(defaultValue))}
    />
  );
}
