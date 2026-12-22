import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { Icon } from "../assets/icons";
import { useI18n } from "../i18n";
import { consumeEsc } from "../shared/esc";
import type { PullMode } from "../shared/types";
import type { GraphMessages } from "../i18n/locales/zh-CN/graph";
import { refreshAction } from "./syncRefresh";
import type { useRemoteActions } from "./useRemoteActions";

type RemoteState = ReturnType<typeof useRemoteActions>;
type SyncAction =
  | { kind: "fetch" }
  | { kind: "fetch_prune" }
  | { kind: "pull"; mode: PullMode }
  | { kind: "push" };

type GraphMessageKey = `graph.${Extract<keyof GraphMessages, string>}`;

interface SyncMenuItem {
  id: string;
  labelKey: GraphMessageKey;
  titleKey: GraphMessageKey;
  action: SyncAction;
}

const SYNC_MENU_ITEMS: readonly SyncMenuItem[] = [
  {
    id: "fetch",
    labelKey: "graph.fetch",
    titleKey: "graph.fetchTitle",
    action: { kind: "fetch" },
  },
  {
    id: "fetch-prune",
    labelKey: "graph.fetchPrune",
    titleKey: "graph.fetchPruneTitle",
    action: { kind: "fetch_prune" },
  },
  {
    id: "pull-ff-only",
    labelKey: "graph.pullFfOnlyOption",
    titleKey: "graph.pullFfOnlyTitle",
    action: { kind: "pull", mode: "ff_only" },
  },
  {
    id: "pull-merge",
    labelKey: "graph.pullMergeOption",
    titleKey: "graph.pullMergeTitle",
    action: { kind: "pull", mode: "merge" },
  },
  {
    id: "pull-rebase",
    labelKey: "graph.pullRebaseOption",
    titleKey: "graph.pullRebaseTitle",
    action: { kind: "pull", mode: "rebase" },
  },
  {
    id: "push",
    labelKey: "graph.push",
    titleKey: "graph.pushTitle",
    action: { kind: "push" },
  },
];

function separatorBefore(id: string): boolean {
  return id === "pull-ff-only" || id === "push";
}

/**
 * 左下角分支同步入口（Zed 风格）：分支与领先/落后状态常驻，远程操作收进向上弹出的菜单。
 * 多远程选择也放在菜单内，避免为了选 remote 再去图谱工具栏寻找入口。
 */
export function StatusBarSync({
  headLabel,
  remote,
  onFetchPrune,
}: {
  headLabel: string;
  remote: RemoteState;
  onFetchPrune: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = `status-sync-menu-${useId().replace(/:/g, "")}`;
  const info = remote.syncInfo;
  const ahead = info?.ahead ?? 0;
  const behind = info?.behind ?? 0;
  const needsRemote = remote.remotes.length > 1 && remote.selectedRemote === null;
  const busy = remote.busy !== null;
  const triggerDisabled = busy || remote.upstream !== null || (remote.disabled && !needsRemote);
  const itemDisabled = triggerDisabled || needsRemote;
  const synced = Boolean(info && ahead === 0 && behind === 0);
  const syncTitle =
    info && ahead > 0 && behind > 0
      ? t("shell.syncBothTitle", { upstream: info.upstream, ahead })
      : info && ahead > 0
        ? t("shell.syncPushTitle", { n: ahead, upstream: info.upstream })
        : info && behind > 0
          ? t("shell.syncPullTitle", { n: behind, upstream: info.upstream })
          : synced
            ? t("shell.synced")
            : headLabel;
  // 刷新按钮：仅落后上游时 pull --ff-only 把远程提交快进到本地，其余状态保留 fetch。
  const refresh = refreshAction(info);
  const refreshLabel =
    refresh === "pull"
      ? t("shell.syncPullTitle", { n: behind, upstream: info?.upstream ?? "" })
      : t("graph.fetchTitle");
  const refreshBusy = remote.busy === "fetch" || (refresh === "pull" && remote.busy === "pull");
  const refreshTitle = refreshBusy
    ? remote.busy === "pull"
      ? t("shell.syncBusy")
      : t("graph.fetching")
    : refreshLabel;
  const triggerRefresh = () => {
    if (refresh === "pull") {
      remote.run("pull", "ff_only");
    } else {
      remote.run("fetch");
    }
  };

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    setActiveIndex(0);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    menuRef.current
      ?.querySelector<HTMLButtonElement>(`[data-sync-menu-index="${activeIndex}"]`)
      ?.focus();
  }, [activeIndex, open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        close(false);
      }
    };
    const onResize = () => close(false);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onResize);
    };
  }, [close, open]);

  useEffect(() => {
    if (triggerDisabled) {
      setOpen(false);
    }
  }, [triggerDisabled]);

  const choose = (item: SyncMenuItem) => {
    if (itemDisabled) {
      return;
    }
    close(true);
    if (item.action.kind === "fetch_prune") {
      onFetchPrune();
    } else if (item.action.kind === "pull") {
      remote.run("pull", item.action.mode);
    } else {
      remote.run(item.action.kind);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      consumeEsc(event.nativeEvent);
      close(true);
      return;
    }
    if (event.key === "Tab" && open) {
      close(false);
      return;
    }
    const target = event.target as HTMLElement;
    if (target.tagName === "SELECT") {
      return;
    }
    if (!open) {
      if (!triggerDisabled && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        setActiveIndex(event.key === "ArrowDown" ? 0 : SYNC_MENU_ITEMS.length - 1);
        setOpen(true);
      }
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((index) => (index + delta + SYNC_MENU_ITEMS.length) % SYNC_MENU_ITEMS.length);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setActiveIndex(event.key === "Home" ? 0 : SYNC_MENU_ITEMS.length - 1);
      return;
    }
    if (event.key === "Enter" && menuRef.current?.contains(target)) {
      event.preventDefault();
      choose(SYNC_MENU_ITEMS[activeIndex]);
    }
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (open && !rootRef.current?.contains(event.relatedTarget as Node | null)) {
      close(false);
    }
  };

  return (
    <div className="sb-sync-menu" ref={rootRef} onKeyDown={onKeyDown} onBlur={onBlur}>
      <button
        ref={triggerRef}
        type="button"
        className="sb-item sb-branch sb-sync-trigger"
        disabled={triggerDisabled}
        aria-label={`${headLabel} ${syncTitle}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-busy={busy}
        title={`${syncTitle} · ${t("shell.syncMenuTitle")}`}
        onClick={() => {
          if (open) {
            close(true);
          } else {
            setActiveIndex(0);
            setOpen(true);
          }
        }}
      >
        <Icon name="gitBranch" className="sb-branch-icon" />
        <span className="sb-branch-name">{headLabel}</span>
        {ahead > 0 && <span className="sb-sync-up">↑{ahead}</span>}
        {behind > 0 && <span className="sb-sync-down">↓{behind}</span>}
        {synced && <Icon name="check" className="sb-synced-icon" />}
        <Icon name="chevronDown" className="sb-sync-caret" />
      </button>
      <button
        type="button"
        className={refreshBusy ? "sb-fetch-button is-busy" : "sb-fetch-button"}
        onClick={triggerRefresh}
        disabled={remote.busy !== null || remote.disabled}
        aria-label={refreshLabel}
        title={refreshTitle}
      >
        <Icon name="refresh" />
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          className="sb-sync-popover"
          role="menu"
          aria-label={t("shell.syncMenuAria")}
        >
          <div className="sb-sync-head">
            <strong title={headLabel}>{headLabel}</strong>
            <span title={info?.upstream ?? headLabel}>
              {busy
                ? t("shell.syncBusy")
                : info?.upstream
                  ? synced
                    ? t("shell.synced")
                    : `${info.upstream} ↑${ahead} ↓${behind}`
                  : t("shell.noUpstream")}
            </span>
          </div>
          {remote.remotes.length > 1 && (
            <label className="sb-sync-remote">
              <span>{t("graph.remoteSelectAria")}</span>
              <select
                aria-label={t("graph.remoteSelectAria")}
                value={remote.selectedRemote ?? ""}
                disabled={busy}
                onChange={(event) => remote.setSelectedRemote(event.target.value || null)}
              >
                <option value="">{t("graph.remoteSelectPlaceholder")}</option>
                {remote.remotes.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
          )}
          <div className="sb-sync-items" role="none">
            {SYNC_MENU_ITEMS.map((item, index) => (
              <div key={item.id} role="none">
                {separatorBefore(item.id) && <div className="sb-sync-separator" role="separator" />}
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  data-sync-menu-index={index}
                  title={t(item.titleKey)}
                  disabled={itemDisabled}
                  onFocus={() => setActiveIndex(index)}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(item)}
                >
                  <span>{t(item.labelKey)}</span>
                  {remote.busy === item.action.kind && <span className="sb-sync-item-busy">…</span>}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
