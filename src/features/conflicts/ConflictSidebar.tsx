import { useMemo, useState } from "react";
import { useI18n } from "../../i18n";
import type { ConflictKind } from "../../shared/types";
import {
  IconCheck,
  IconChevronRight,
  IconSkipNext,
  IconSkipPrev,
} from "./ConflictIcons";
import type { TrackedFileItem } from "./useConflictSession";
import { kindLabel, statusLabel } from "./mergerLabels";
import {
  deriveFileDisplayState,
  type ConflictDisplayState,
  type FileStatusSnapshot,
} from "./conflictDisplayState";

interface ConflictSidebarProps {
  tracked: TrackedFileItem[];
  fileStates: Record<string, FileStatusSnapshot>;
  currentPath: string | null;
  disabled?: boolean;
  markBusyPath: string | null;
  onSelect: (path: string) => void;
  onQuickMark: (path: string) => void;
  onStepUnresolved: (delta: -1 | 1) => void;
}

type FilterChip = "all" | "unresolved" | "saved" | "resolved" | "external";

export function itemDisplayState(
  item: TrackedFileItem,
  snapshot: FileStatusSnapshot | undefined,
): ConflictDisplayState {
  return deriveFileDisplayState({
    isText: item.summary.kind === "text",
    isResolved: item.isResolved,
    dirty: snapshot?.dirty ?? false,
    savedOnce: snapshot?.savedOnce ?? false,
  });
}

export function ConflictSidebar({
  tracked,
  fileStates,
  currentPath,
  disabled,
  markBusyPath,
  onSelect,
  onQuickMark,
  onStepUnresolved,
}: ConflictSidebarProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<FilterChip>("all");

  const states = useMemo(() => {
    const map = new Map<string, ConflictDisplayState>();
    for (const item of tracked) map.set(item.summary.path, itemDisplayState(item, fileStates[item.summary.path]));
    return map;
  }, [tracked, fileStates]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return tracked.filter((item) => {
      if (needle && !item.summary.path.toLowerCase().includes(needle)) return false;
      const state = states.get(item.summary.path);
      if (chip === "all") return true;
      if (chip === "unresolved") return state === "unresolved" || state === "dirty";
      if (chip === "saved") return state === "saved";
      if (chip === "resolved") return state === "resolved";
      return state === "external";
    });
  }, [tracked, query, chip, states]);

  const chips: Array<{ id: FilterChip; label: string }> = [
    { id: "all", label: t("staging.mergerFilterAll") },
    { id: "unresolved", label: t("staging.mergerFilterUnresolved") },
    { id: "saved", label: t("staging.mergerFilterSaved") },
    { id: "resolved", label: t("staging.mergerFilterResolved") },
    { id: "external", label: t("staging.mergerFilterExternal") },
  ];

  return (
    <aside className="cr-sidebar" aria-label={t("staging.mergerSidebarTitle")}>
      <div className="cr-sidebar-head">
        <strong>{t("staging.mergerSidebarTitle")}</strong>
        <span className="cr-muted">{tracked.length}</span>
      </div>
      <div className="cr-sidebar-tools">
        <input
          type="search"
          className="cr-search"
          value={query}
          maxLength={260}
          placeholder={t("staging.mergerSearchPlaceholder")}
          aria-label={t("staging.mergerSearchAria")}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="cr-chips" role="group" aria-label={t("staging.mergerFilterAll")}>
          {chips.map((item) => (
            <button
              type="button"
              key={item.id}
              className={`cr-chip${chip === item.id ? " is-active" : ""}`}
              onClick={() => setChip(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="cr-step-row">
          <button type="button" onClick={() => onStepUnresolved(-1)} disabled={tracked.every((i) => i.isResolved)}>
            <IconSkipPrev size={14} />
            <span>{t("staging.mergerPrevUnresolved")}</span>
          </button>
          <button type="button" onClick={() => onStepUnresolved(1)} disabled={tracked.every((i) => i.isResolved)}>
            <span>{t("staging.mergerNextUnresolved")}</span>
            <IconSkipNext size={14} />
          </button>
        </div>
      </div>

      <ul className="cr-file-list">
        {visible.map((item) => {
          const { summary, isResolved } = item;
          const state = states.get(summary.path) ?? "unresolved";
          const selected = summary.path === currentPath;
          return (
            <li
              key={summary.path}
              className={`cr-file-item${selected ? " is-selected" : ""}`}
              onClick={() => onSelect(summary.path)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(summary.path);
                }
              }}
              role="button"
              tabIndex={0}
              title={summary.path}
            >
              <div className="cr-file-top">
                {isResolved ? <IconCheck size={14} /> : <IconChevronRight size={13} />}
                <span className="cr-file-path mono">{summary.path}</span>
              </div>
              <div className="cr-file-meta">
                <span className="cr-kind-tag">{kindLabel(t, summary.kind as ConflictKind)}</span>
                <span className={`cr-badge cr-status-${state}`}>{statusLabel(t, state)}</span>
              </div>
              {!isResolved && (
                <button
                  type="button"
                  className="cr-row-mark"
                  disabled={disabled || markBusyPath !== null}
                  title={t("staging.mergerQuickMarkAria", { path: summary.path })}
                  aria-label={t("staging.mergerQuickMarkAria", { path: summary.path })}
                  onClick={(event) => {
                    event.stopPropagation();
                    onQuickMark(summary.path);
                  }}
                >
                  <IconCheck size={13} />
                  <span>{markBusyPath === summary.path ? "…" : t("staging.mergerQuickMark")}</span>
                </button>
              )}
            </li>
          );
        })}
        {visible.length === 0 && (
          <li className="cr-empty-list">{t("staging.mergerFilterNoMatch")}</li>
        )}
      </ul>
    </aside>
  );
}
