import type { RefObject } from "react";
import { Icon } from "../assets/icons";
import { useI18n } from "../i18n";
import { RepositorySwitcher } from "../features/repository/RepositorySwitcher";
import type { RecentRepository, RepoId, RepoStateDto, RepoTabDto } from "../shared/types";

function ActionIcon({ name }: { name: "search" | "settings" | "gitBranch" | "palette" }) {
  return <Icon name={name} className="topbar-action-icon" />;
}

interface TopBarProps {
  repo: RepoStateDto | null;
  tabs: RepoTabDto[];
  activeRepoId: RepoId | null;
  recent: RecentRepository[];
  busy: boolean;
  /** 提交搜索键位展示文案（Ctrl+/ / ⌘+/）。 */
  searchShortcut: string;
  /** 命令面板键位展示文案（Ctrl+K / ⌘+K）。 */
  commandPaletteShortcut: string;
  /** ≤640px 时打开引用浮层；宽窗口时切换普通侧栏。 */
  narrow: boolean;
  refsOpen: boolean;
  sidebarVisible: boolean;
  onToggleRefs: () => void;
  refsButtonRef: RefObject<HTMLButtonElement>;
  refsPopoverId: string;
  onActivateRepo: (repoId: RepoId) => void;
  onOpenRepo: (path: string) => void;
  onForgetRepo: (path: string) => void;
  onPickRepo: () => void;
  settingsOpen: boolean;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  searchOpen: boolean;
  onToggleSearch: () => void;
  onOpenCommandPalette: () => void;
}

/**
 * 窗口条 hdr：只保留「仓库切换 + 搜索 + 命令面板 + 设置」。
 * 全局入口统一收在右上角动作组；上下文条只负责当前仓库上下文与视图切换。
 * 当前分支与上传（↑）/ 更新（↓）提交数收进左下角状态栏同步菜单；
 * 刷新走 F5 / 命令面板，引用侧栏在宽窗口常显、窄窗口保留一个图标入口。
 * 终端入口收进底部状态栏，不在窗口条重复放置。
 */
export function TopBar({
  repo,
  tabs,
  activeRepoId,
  recent,
  busy,
  searchShortcut,
  narrow,
  refsOpen,
  sidebarVisible,
  onToggleRefs,
  refsButtonRef,
  refsPopoverId,
  onActivateRepo,
  onOpenRepo,
  onForgetRepo,
  onPickRepo,
  settingsOpen,
  onOpenSettings,
  onCloseSettings,
  searchOpen,
  onToggleSearch,
  commandPaletteShortcut,
  onOpenCommandPalette,
}: TopBarProps) {
  const { t } = useI18n();
  const refsExpanded = narrow ? refsOpen : sidebarVisible;
  const refsTitle = narrow
    ? t("shell.openRefsTitle")
    : sidebarVisible
      ? t("shell.hideSidebarTitle")
      : t("shell.showSidebarTitle");
  const shortcutLabel = searchShortcut;
  const paletteTitle = `${t("commands.title")} (${commandPaletteShortcut})`;
  return (
    <header className="topbar hdr">
      <RepositorySwitcher
        currentPath={repo?.path ?? null}
        tabs={tabs}
        activeRepoId={activeRepoId}
        recent={recent}
        busy={busy}
        onActivate={onActivateRepo}
        onOpen={onOpenRepo}
        onForget={onForgetRepo}
        onPick={onPickRepo}
      />
      <div className="topbar-right">
        <div className="topbar-actions">
          {repo && (
            <>
              {narrow && (
                <button
                  type="button"
                  ref={refsButtonRef}
                  className={refsExpanded ? "icon-only active" : "icon-only"}
                  onClick={onToggleRefs}
                  title={refsTitle}
                  aria-label={t("shell.refsLabel")}
                  aria-expanded={refsExpanded}
                  aria-controls={refsPopoverId}
                >
                  <ActionIcon name="gitBranch" />
                </button>
              )}
              <button
                type="button"
                className={searchOpen ? "hdr-search active" : "hdr-search"}
                onClick={onToggleSearch}
                title={t("shell.searchButtonTitle")}
                aria-label={t("shell.search")}
                aria-pressed={searchOpen}
              >
                <ActionIcon name="search" />
                <span className="hdr-btn-label">{t("shell.search")}</span>
                <kbd>{shortcutLabel}</kbd>
              </button>
            </>
          )}
          <button
            type="button"
            className="hdr-palette"
            onClick={onOpenCommandPalette}
            title={paletteTitle}
            aria-label={t("commands.title")}
          >
            <ActionIcon name="palette" />
            <span className="hdr-btn-label">{t("commands.title")}</span>
            <kbd>{commandPaletteShortcut}</kbd>
          </button>
          <button
            type="button"
            className={settingsOpen ? "icon-only active" : "icon-only"}
            onClick={settingsOpen ? onCloseSettings : onOpenSettings}
            title={t("shell.settingsButtonTitle")}
            aria-label={t("shell.settings")}
            aria-pressed={settingsOpen}
          >
            <ActionIcon name="settings" />
          </button>
        </div>
      </div>
    </header>
  );
}
