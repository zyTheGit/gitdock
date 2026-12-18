import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../assets/icons";
import { useI18n } from "../../i18n";
import {
  scopeFromRefs,
  selectedScopeRefs,
  toggleScopeRef,
} from "../../shared/graphScope";
import { useEscClose } from "../../shared/useEscClose";
import type { GraphScope, RefDto } from "../../shared/types";

type RefCategory = "all" | "local" | "remote" | "tag";

interface BranchFilterPickerProps {
  scope: GraphScope;
  compareRefs?: [string, string] | null;
  localBranches: RefDto[];
  remoteBranches: RefDto[];
  tags: RefDto[];
  onScopeChange: (scope: GraphScope) => void;
}

/** 可搜索多选分支/标签范围选择器：支持按本地/远程/标签筛选并多选同屏对照。 */
export function BranchFilterPicker({
  scope,
  compareRefs = null,
  localBranches,
  remoteBranches,
  tags,
  onScopeChange,
}: BranchFilterPickerProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<RefCategory>("all");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEscClose(() => setOpen(false), !open);

  useEffect(() => {
    if (!open) {
      return;
    }
    setQuery("");
    setCategory("all");
    const timer = window.requestAnimationFrame(() => inputRef.current?.focus());
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.cancelAnimationFrame(timer);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  const selectedRefs = useMemo(() => selectedScopeRefs(scope), [scope]);
  const selectedSet = useMemo(() => new Set(selectedRefs), [selectedRefs]);
  const normalized = query.trim().toLowerCase();

  const categoryTabs: { key: RefCategory; label: string; count?: number }[] = [
    { key: "all", label: t("graph.branchFilterTabAll") },
    { key: "local", label: t("graph.branchFilterTabLocal"), count: localBranches.length },
    { key: "remote", label: t("graph.branchFilterTabRemote"), count: remoteBranches.length },
    { key: "tag", label: t("graph.branchFilterTabTags"), count: tags.length },
  ];

  const groups = useMemo(
    () =>
      [
        { key: "local" as const, label: t("shell.localBranches"), refs: localBranches },
        { key: "remote" as const, label: t("shell.remoteBranches"), refs: remoteBranches },
        { key: "tag" as const, label: t("repository.tags"), refs: tags },
      ]
        .filter((group) => category === "all" || group.key === category)
        .map((group) => ({
          label: group.label,
          refs: normalized
            ? group.refs.filter((ref) => ref.short_name.toLowerCase().includes(normalized))
            : group.refs,
        }))
        .filter((group) => group.refs.length > 0),
    [category, localBranches, remoteBranches, tags, normalized, t],
  );

  const triggerText =
    selectedRefs.length === 0
      ? t("graph.branchFilterPlaceholder")
      : selectedRefs.length === 1
        ? selectedRefs[0]
        : t("graph.branchFilterSelectedCount", { n: selectedRefs.length });
  const triggerTitle =
    selectedRefs.length > 0
      ? selectedRefs.join(", ")
      : t("graph.branchFilterPlaceholder");

  return (
    <div className="branch-filter-picker" ref={rootRef}>
      <button
        type="button"
        className={selectedRefs.length > 0 ? "branch-filter-trigger active" : "branch-filter-trigger"}
        aria-label={t("graph.branchFilterAria")}
        aria-expanded={open}
        title={triggerTitle}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="branch-filter-value">{triggerText}</span>
        <Icon name="chevronDown" className="branch-filter-caret" />
      </button>

      {open && (
        <div
          className="branch-filter-popover"
          role="dialog"
          aria-label={t("graph.branchFilterAria")}
        >
          <input
            ref={inputRef}
            className="branch-filter-search"
            type="text"
            value={query}
            placeholder={t("graph.branchFilterSearchPlaceholder")}
            aria-label={t("graph.branchFilterSearchPlaceholder")}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="branch-filter-tabs" role="tablist" aria-label={t("graph.branchFilterAria")}>
            {categoryTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={category === tab.key}
                className={category === tab.key ? "branch-filter-tab active" : "branch-filter-tab"}
                onClick={() => setCategory(tab.key)}
              >
                {tab.count !== undefined ? `${tab.label} ${tab.count}` : tab.label}
              </button>
            ))}
          </div>
          {compareRefs && (
            <button
              type="button"
              className="branch-filter-shortcut"
              title={`${compareRefs[0]} · ${compareRefs[1]}`}
              onClick={() => {
                onScopeChange(scopeFromRefs(compareRefs));
                setOpen(false);
              }}
            >
              {t("graph.branchFilterCompareRefs", {
                base: compareRefs[0],
                compare: compareRefs[1],
              })}
            </button>
          )}
          {selectedRefs.length > 0 && (
            <div className="branch-filter-selected">
              <div className="branch-filter-chips">
                {selectedRefs.map((name) => (
                  <span key={name} className="branch-filter-chip" title={name}>
                    <span className="branch-filter-chip-label">{name}</span>
                    <button
                      type="button"
                      className="branch-filter-chip-remove"
                      aria-label={t("graph.branchFilterRemoveRefAria", { name })}
                      onClick={() => onScopeChange(toggleScopeRef(scope, name))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <button
                type="button"
                className="branch-filter-clear"
                onClick={() => {
                  onScopeChange({ kind: "head" });
                  setOpen(false);
                }}
              >
                {t("graph.branchFilterClear")}
              </button>
            </div>
          )}
          <div className="branch-filter-list">
            {groups.length === 0 ? (
              <p className="branch-filter-empty muted">{t("graph.branchFilterEmpty")}</p>
            ) : (
              groups.map((group) => (
                <div key={group.label} className="branch-filter-group">
                  <div className="branch-filter-group-label">{group.label}</div>
                  {group.refs.map((ref) => {
                    const checked = selectedSet.has(ref.short_name);
                    return (
                      <button
                        key={`${group.label}:${ref.short_name}`}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        className={
                          checked ? "branch-filter-option active" : "branch-filter-option"
                        }
                        title={ref.short_name}
                        onClick={() => onScopeChange(toggleScopeRef(scope, ref.short_name))}
                      >
                        <span
                          className={
                            checked ? "branch-filter-check checked" : "branch-filter-check"
                          }
                          aria-hidden="true"
                        >
                          {checked ? <Icon name="check" /> : null}
                        </span>
                        <span className="branch-filter-option-name">{ref.short_name}</span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
