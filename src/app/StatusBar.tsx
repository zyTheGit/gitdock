import { Icon } from "../assets/icons";
import { useI18n } from "../i18n";
import { useUpdateDownload } from "./useUpdateDownload";
import type { useRemoteActions } from "./useRemoteActions";
import { StatusBarSync } from "./StatusBarSync";
import type {
  AppInfoDto,
  RepoStateDto,
  SettingsDto,
  UpdateDownloadState,
} from "../shared/types";

export interface StatusBarProps {
  busy: boolean;
  repo: RepoStateDto | null;
  /** HEAD 展示名（分支 / detached / unborn）。 */
  headLabel: string;
  /** 当前仓库远程操作状态；左下角分支同步菜单与顶栏/图谱不再重复入口。 */
  remote: ReturnType<typeof useRemoteActions>;
  onFetchPrune: () => void;
  info: AppInfoDto | null;
  settings: SettingsDto | null;
  fontScale: number;
  /** 底部面板打开且终端标签活动；按钮按下则收起面板，否则切到终端标签。 */
  terminalActive: boolean;
  terminalRunning: boolean;
  terminalShortcut: string;
  /** 左侧引用栏当前是否展开（窄窗口为引用浮层）。 */
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  updateVersion: string | null;
  onToggleTerminal: () => void;
  onOpenUpdate: () => void;
}

type UpdateChipMeta =
  | { kind: "ready" }
  | { kind: "verifying" }
  | { kind: "downloading"; pct: number | null }
  | { kind: "available" };

function resolveUpdateChip(
  updateVersion: string | null,
  download: UpdateDownloadState,
): UpdateChipMeta | null {
  if (!updateVersion) {
    return null;
  }
  const active =
    download.version === null || download.version === updateVersion ? download : null;
  if (active?.status === "ready" && active.result) {
    return { kind: "ready" };
  }
  if (active?.status === "verifying") {
    return { kind: "verifying" };
  }
  if (active?.status === "downloading") {
    const total = active.totalBytes;
    const pct =
      total && total > 0
        ? Math.min(100, Math.round((active.downloadedBytes / total) * 100))
        : null;
    return { kind: "downloading", pct };
  }
  return { kind: "available" };
}

/**
 * 状态栏：左侧当前分支与同步数字（紧凑），右侧环境信息（Git 版本 / 平台 / 监听 / 缩放）、
 * 更新 chip 与终端开关。命令面板入口在窗口条右上角，不在此重复。
 */
export function StatusBar({
  busy,
  repo,
  headLabel,
  remote,
  onFetchPrune,
  info,
  settings,
  fontScale,
  terminalActive,
  terminalRunning,
  terminalShortcut,
  sidebarOpen,
  onToggleSidebar,
  updateVersion,
  onToggleTerminal,
  onOpenUpdate,
}: StatusBarProps) {
  const { t } = useI18n();
  const download = useUpdateDownload();
  const updateChip = resolveUpdateChip(updateVersion, download);
  const updateLabel =
    updateChip?.kind === "ready"
      ? t("shell.updateReadyToRestart")
      : updateChip?.kind === "verifying"
        ? t("shell.updateVerifying")
        : updateChip?.kind === "downloading"
          ? updateChip.pct !== null
            ? t("shell.updateDownloadingPct", { pct: updateChip.pct })
            : t("shell.updateDownloading")
          : t("shell.updateAvailable");
  const updateTitle =
    updateChip?.kind === "ready" && updateVersion
      ? t("shell.updateReadyToRestartTitle", { version: updateVersion })
      : updateVersion
        ? t("shell.updateAvailableTitle", { version: updateVersion })
        : "";
  return (
    <footer className="statusbar">
      <div className="sb-l">
        <button
          type="button"
          className="sb-sidebar-button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? t("shell.hideSidebarTitle") : t("shell.showSidebarTitle")}
          aria-expanded={sidebarOpen}
          title={sidebarOpen ? t("shell.hideSidebarTitle") : t("shell.showSidebarTitle")}
        >
          <Icon name={sidebarOpen ? "sidebar" : "sidebarCollapsed"} />
        </button>
        {repo ? (
          <>
            <StatusBarSync headLabel={headLabel} remote={remote} onFetchPrune={onFetchPrune} />
            {busy && <span className="sb-item sb-busy">{t("shell.busy")}</span>}
          </>
        ) : (
          <span className="sb-item">{busy ? t("shell.busy") : t("shell.noRepository")}</span>
        )}
      </div>
      <span className="statusbar-right sb-r">
        <span className="mono sb-env">
          {info ? `git ${info.git_version ?? t("shell.unknown")} · ${info.platform}` : ""}
          {repo && settings ? ` · ${settings.watch_enabled ? t("shell.watchEnabled") : t("shell.watchDisabled")}` : ""}
          {` · ${t("shell.zoomLevel", { n: Math.round(fontScale * 100) })}`}
        </span>
        {updateChip && (
          <button
            type="button"
            className={updateChip.kind === "ready" ? "update-status-chip is-ready" : "update-status-chip"}
            onClick={onOpenUpdate}
            aria-label={updateTitle}
            title={updateTitle}
          >
            <span className="update-status-dot" aria-hidden="true" />
            {updateLabel}
          </button>
        )}
        {repo && (
          <button
            type="button"
            className={terminalActive ? "terminal-status-button active" : "terminal-status-button"}
            onClick={onToggleTerminal}
            aria-label={terminalActive ? t("shell.collapseTerminal") : t("shell.openTerminal")}
            aria-pressed={terminalActive}
            title={
              terminalActive
                ? t("shell.collapseTerminalTitle", { shortcut: terminalShortcut })
                : t("shell.openTerminalTitle", { shortcut: terminalShortcut })
            }
          >
            <Icon name="terminalStatus" />
            {terminalRunning && <span className="terminal-status-dot" aria-hidden="true" />}
          </button>
        )}
      </span>
    </footer>
  );
}
