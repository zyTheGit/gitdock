import { useI18n } from "../../i18n";
import { IconChevronLeft, IconChevronRight } from "./ConflictIcons";
import { itemDisplayState } from "./ConflictSidebar";
import type { FileStatusSnapshot } from "./conflictDisplayState";
import { statusLabel } from "./mergerLabels";
import type { TrackedFileItem } from "./useConflictSession";

interface FileSwitcherBarProps {
  tracked: TrackedFileItem[];
  fileStates: Record<string, FileStatusSnapshot>;
  currentPath: string | null;
  onSelect: (path: string) => void;
  onStepFile: (delta: -1 | 1) => void;
}

/** Shared dropdown + previous/next file bar used by text and file-level views. */
export function FileSwitcherBar({
  tracked,
  fileStates,
  currentPath,
  onSelect,
  onStepFile,
}: FileSwitcherBarProps) {
  const { t } = useI18n();
  const active = tracked.filter((item) => !item.isResolved);
  const activeIndex = active.findIndex((item) => item.summary.path === currentPath);
  const positionIndex = activeIndex >= 0 ? activeIndex + 1 : 0;

  return (
    <div className="cr-switcher-bar">
      <button
        type="button"
        className="cr-icon-btn"
        disabled={active.length === 0}
        onClick={() => onStepFile(-1)}
        title={t("staging.mergerPrevFile")}
        aria-label={t("staging.mergerPrevFile")}
      >
        <IconChevronLeft size={14} />
      </button>
      <select
        className="cr-file-select mono"
        value={currentPath ?? ""}
        aria-label={t("staging.mergerFileSwitcherLabel")}
        onChange={(event) => {
          if (event.target.value) onSelect(event.target.value);
        }}
      >
        {currentPath && !tracked.some((item) => item.summary.path === currentPath) && (
          <option value={currentPath}>{currentPath}</option>
        )}
        {tracked.map((item) => {
          const state = itemDisplayState(item, fileStates[item.summary.path]);
          return (
            <option key={item.summary.path} value={item.summary.path}>
              {`${item.summary.path} — ${statusLabel(t, state)}`}
            </option>
          );
        })}
      </select>
      <button
        type="button"
        className="cr-icon-btn"
        disabled={active.length === 0}
        onClick={() => onStepFile(1)}
        title={t("staging.mergerNextFile")}
        aria-label={t("staging.mergerNextFile")}
      >
        <IconChevronRight size={14} />
      </button>
      <span className="cr-position-tag">
        {t("staging.mergerUnresolvedPosition", { index: positionIndex, total: active.length })}
      </span>
    </div>
  );
}
